/**
 * Scripts de PowerShell (Windows PowerShell 5.1) que consultan el sistema.
 *
 * Normas: solo leen; nunca abren claves privadas (eso pediría el PIN); escriben
 * una única línea JSON con `ConvertTo-Json -Compress`.
 * No usar comillas invertidas ni la secuencia dólar-llave: el texto va en
 * plantillas de JavaScript.
 */

/** Programas instalados relacionados con AutoFirma, el DNIe y las tarjetas. */
export const SCRIPT_PROGRAMAS = `
$claves = @(
  'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$programas = @(Get-ItemProperty -Path $claves -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and ($_.DisplayName -match 'autofirma|dnie|polic[ií]a|fnmt|smart ?card|tarjeta') } |
  ForEach-Object { [pscustomobject]@{ nombre = [string]$_.DisplayName; version = [string]$_.DisplayVersion; editor = [string]$_.Publisher } })
ConvertTo-Json -InputObject $programas -Compress -Depth 3
`;

/** Versión del ejecutable de AutoFirma (la del registro a veces no trae el último número). */
export function scriptVersionArchivo(ruta: string): string {
  return `
$ruta = '${ruta.replaceAll("'", "''")}'
if (Test-Path -LiteralPath $ruta) {
  $v = (Get-Item -LiteralPath $ruta).VersionInfo
  ConvertTo-Json -InputObject ([pscustomobject]@{ producto = [string]$v.ProductVersion; archivo = [string]$v.FileVersion }) -Compress
}
`;
}

/**
 * Lectores de tarjetas con WinSCard: nombre, estado y ATR.
 * Solo pregunta el estado del lector; no se conecta a la tarjeta ni pide PIN.
 */
export const SCRIPT_LECTORES = `
$servicio = Get-Service -Name SCardSvr -ErrorAction SilentlyContinue
$estadoServicio = 'no_encontrado'
if ($servicio) { if ($servicio.Status -eq 'Running') { $estadoServicio = 'en_marcha' } else { $estadoServicio = 'parado' } }
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class LectoresDnieMcp {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct Estado {
    public string szReader; public IntPtr pvUserData; public uint dwCurrentState; public uint dwEventState; public uint cbAtr;
    [MarshalAs(UnmanagedType.ByValArray, SizeConst = 36)] public byte[] rgbAtr;
  }
  [DllImport("winscard.dll")] static extern int SCardEstablishContext(uint alcance, IntPtr r1, IntPtr r2, out IntPtr contexto);
  [DllImport("winscard.dll")] static extern int SCardReleaseContext(IntPtr contexto);
  [DllImport("winscard.dll", CharSet = CharSet.Unicode, EntryPoint = "SCardListReadersW")]
  static extern int SCardListReaders(IntPtr contexto, string grupos, char[] lectores, ref uint longitud);
  [DllImport("winscard.dll", CharSet = CharSet.Unicode, EntryPoint = "SCardGetStatusChangeW")]
  static extern int SCardGetStatusChange(IntPtr contexto, uint espera, [In, Out] Estado[] estados, uint cuantos);
  public class Resultado { public int Codigo; public List<string> Nombres = new List<string>(); public List<uint> Estados = new List<uint>(); public List<string> Atrs = new List<string>(); }
  public static Resultado Consultar() {
    Resultado r = new Resultado(); IntPtr contexto;
    r.Codigo = SCardEstablishContext(2, IntPtr.Zero, IntPtr.Zero, out contexto);
    if (r.Codigo != 0) return r;
    try {
      uint n = 0;
      r.Codigo = SCardListReaders(contexto, null, null, ref n);
      if (r.Codigo != 0) return r;
      char[] buffer = new char[n];
      r.Codigo = SCardListReaders(contexto, null, buffer, ref n);
      if (r.Codigo != 0) return r;
      string[] nombres = new string(buffer, 0, (int)n).Split(new char[] { (char)0 }, StringSplitOptions.RemoveEmptyEntries);
      if (nombres.Length == 0) return r;
      Estado[] estados = new Estado[nombres.Length];
      for (int i = 0; i < nombres.Length; i++) { estados[i].szReader = nombres[i]; estados[i].rgbAtr = new byte[36]; }
      r.Codigo = SCardGetStatusChange(contexto, 0, estados, (uint)estados.Length);
      if (r.Codigo != 0) return r;
      for (int i = 0; i < estados.Length; i++) {
        r.Nombres.Add(nombres[i]);
        r.Estados.Add(estados[i].dwEventState);
        int largo = (int)Math.Min(estados[i].cbAtr, 36);
        r.Atrs.Add(largo > 0 ? BitConverter.ToString(estados[i].rgbAtr, 0, largo).Replace("-", "") : "");
      }
    } finally { SCardReleaseContext(contexto); }
    return r;
  }
}
'@
$r = [LectoresDnieMcp]::Consultar()
$lectores = @()
for ($i = 0; $i -lt $r.Nombres.Count; $i++) {
  $lectores += [pscustomobject]@{ nombre = $r.Nombres[$i]; estado = [uint32]$r.Estados[$i]; atr = $r.Atrs[$i] }
}
ConvertTo-Json -InputObject ([pscustomobject]@{ servicio = $estadoServicio; codigo = [int]$r.Codigo; lectores = $lectores }) -Compress -Depth 4
`;

/** Controladores del DNIe registrados y servicio de propagación de certificados. */
export const SCRIPT_DRIVERS_DNIE = `
$base = 'HKLM:\\SOFTWARE\\Microsoft\\Cryptography\\Calais\\SmartCards'
$controladores = @(Get-ChildItem -Path $base -ErrorAction SilentlyContinue |
  Where-Object { $_.PSChildName -match 'dnie' } |
  ForEach-Object {
    $p = Get-ItemProperty -LiteralPath $_.PSPath
    $dll = [string]$p.'80000001'
    $ruta = $null; $existe = $null
    if ($dll) { $ruta = Join-Path $env:SystemRoot ('System32\\' + $dll); $existe = Test-Path -LiteralPath $ruta }
    [pscustomobject]@{ nombre = $_.PSChildName; ruta = $ruta; existe = $existe }
  })
$servicio = Get-Service -Name CertPropSvc -ErrorAction SilentlyContinue
$propagacion = 'no_encontrado'
if ($servicio) { if ($servicio.Status -eq 'Running') { $propagacion = 'en_marcha' } else { $propagacion = 'parado' } }
ConvertTo-Json -InputObject ([pscustomobject]@{ controladores = $controladores; propagacion = $propagacion }) -Compress -Depth 4
`;

/**
 * Certificados personales (almacén «Personal» del usuario y del equipo).
 * El proveedor de la clave se lee de las propiedades del certificado, sin abrir la clave.
 */
export const SCRIPT_CERTIFICADOS_PERSONALES = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ProveedorClaveMcp {
  [DllImport("crypt32.dll", SetLastError = true)]
  static extern bool CertGetCertificateContextProperty(IntPtr contexto, uint propiedad, IntPtr datos, ref uint tamano);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct InfoProveedor { public string Contenedor; public string Proveedor; public uint Tipo; public uint Opciones; public uint NumParametros; public IntPtr Parametros; public uint UsoClave; }
  public static string Leer(IntPtr contexto) {
    uint tamano = 0;
    if (!CertGetCertificateContextProperty(contexto, 2, IntPtr.Zero, ref tamano)) return null;
    IntPtr memoria = Marshal.AllocHGlobal((int)tamano);
    try {
      if (!CertGetCertificateContextProperty(contexto, 2, memoria, ref tamano)) return null;
      InfoProveedor info = (InfoProveedor)Marshal.PtrToStructure(memoria, typeof(InfoProveedor));
      return info.Proveedor;
    } finally { Marshal.FreeHGlobal(memoria); }
  }
}
'@
$resultado = @()
foreach ($almacen in @(@{ ruta = 'Cert:\\CurrentUser\\My'; nombre = 'Windows · Personal (usuario)' }, @{ ruta = 'Cert:\\LocalMachine\\My'; nombre = 'Windows · Personal (equipo)' })) {
  foreach ($c in @(Get-ChildItem -Path $almacen.ruta -ErrorAction SilentlyContinue)) {
    $proveedor = $null
    if ($c.HasPrivateKey) { $proveedor = [ProveedorClaveMcp]::Leer($c.Handle) }
    $resultado += [pscustomobject]@{ almacen = $almacen.nombre; der = [Convert]::ToBase64String($c.RawData); clave = [bool]$c.HasPrivateKey; proveedor = $proveedor }
  }
}
ConvertTo-Json -InputObject $resultado -Compress -Depth 3
`;

/** Certificados raíz e intermedios de confianza, con sus huellas. */
export const SCRIPT_RAICES = `
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$resultado = @()
$almacenes = @(
  @{ ruta = 'Cert:\\CurrentUser\\Root'; nombre = 'Raíz (usuario)' },
  @{ ruta = 'Cert:\\LocalMachine\\Root'; nombre = 'Raíz (equipo)' },
  @{ ruta = 'Cert:\\LocalMachine\\AuthRoot'; nombre = 'Raíz de terceros (equipo)' },
  @{ ruta = 'Cert:\\CurrentUser\\CA'; nombre = 'Intermedias (usuario)' },
  @{ ruta = 'Cert:\\LocalMachine\\CA'; nombre = 'Intermedias (equipo)' }
)
foreach ($almacen in $almacenes) {
  foreach ($c in @(Get-ChildItem -Path $almacen.ruta -ErrorAction SilentlyContinue)) {
    $huella = [BitConverter]::ToString($sha256.ComputeHash($c.RawData)).Replace('-', '')
    $resultado += [pscustomobject]@{ almacen = $almacen.nombre; sujeto = [string]$c.Subject; sha1 = [string]$c.Thumbprint; sha256 = $huella }
  }
}
ConvertTo-Json -InputObject $resultado -Compress -Depth 3
`;

/** Navegadores instalados y protocolo afirma://. */
export const SCRIPT_NAVEGADORES = `
function Get-RutaAplicacion([string]$exe) {
  foreach ($raiz in @('HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths', 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths')) {
    $clave = Join-Path $raiz $exe
    if (Test-Path -LiteralPath $clave) {
      $valor = (Get-ItemProperty -LiteralPath $clave).'(default)'
      if ($valor) { $ruta = $valor.Trim('"'); if (Test-Path -LiteralPath $ruta) { return $ruta } }
    }
  }
  return $null
}
$navegadores = @()
foreach ($n in @(@{ id = 'chrome'; exe = 'chrome.exe' }, @{ id = 'edge'; exe = 'msedge.exe' }, @{ id = 'firefox'; exe = 'firefox.exe' })) {
  $ruta = Get-RutaAplicacion $n.exe
  $version = $null
  if ($ruta) { $version = [string](Get-Item -LiteralPath $ruta).VersionInfo.ProductVersion }
  $navegadores += [pscustomobject]@{ id = $n.id; instalado = [bool]$ruta; version = $version }
}
$protocolo = Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\\afirma\\shell\\open\\command'
ConvertTo-Json -InputObject ([pscustomobject]@{ navegadores = $navegadores; protocolo = $protocolo }) -Compress -Depth 4
`;

/** Configuración del servicio de hora de Windows (independiente del idioma del sistema). */
export const SCRIPT_HORA = `
$parametros = Get-ItemProperty -LiteralPath 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\W32Time\\Parameters' -ErrorAction SilentlyContinue
$servicio = Get-Service -Name W32Time -ErrorAction SilentlyContinue
$estado = 'no_encontrado'
if ($servicio) { if ($servicio.Status -eq 'Running') { $estado = 'en_marcha' } else { $estado = 'parado' } }
ConvertTo-Json -InputObject ([pscustomobject]@{ tipo = [string]$parametros.Type; servidor = [string]$parametros.NtpServer; servicio = $estado }) -Compress
`;

/** Texto literal para PowerShell entre comillas simples. */
export function literal(texto: string): string {
  return `'${texto.replaceAll("'", "''")}'`;
}

/** Abre el gestor de certificados del usuario o los ajustes de Firefox. */
export function scriptAbrirGestor(gestor: 'sistema' | 'firefox'): string {
  if (gestor === 'firefox') {
    return "Start-Process -FilePath 'firefox' -ArgumentList 'about:preferences#privacy'";
  }
  // Sin barras invertidas en el texto: Join-Path construye la ruta.
  return "Start-Process -FilePath (Join-Path (Join-Path $env:SystemRoot 'System32') 'certmgr.msc')";
}

/** Ventana «Sí / No» por encima de todo, con «No» por defecto. Escribe SI o NO. */
export function scriptConfirmar(titulo: string, mensaje: string): string {
  return `
Add-Type -AssemblyName System.Windows.Forms
$dueno = New-Object System.Windows.Forms.Form
$dueno.TopMost = $true
$respuesta = [System.Windows.Forms.MessageBox]::Show($dueno, ${literal(mensaje)}, ${literal(titulo)}, [System.Windows.Forms.MessageBoxButtons]::YesNo, [System.Windows.Forms.MessageBoxIcon]::Warning, [System.Windows.Forms.MessageBoxDefaultButton]::Button2)
$dueno.Dispose()
if ($respuesta -eq [System.Windows.Forms.DialogResult]::Yes) { 'SI' } else { 'NO' }
`;
}

/**
 * Quita un certificado del almacén «Personal» del usuario. Escribe ELIMINADO o NO_EXISTE.
 *
 * Usa la API X509Store en lugar de rutas «Cert:»: así solo puede tocar un
 * certificado concreto de ese almacén, nunca el almacén entero. No borra la clave.
 */
export function scriptEliminarCertificado(huellaSha1: string): string {
  if (!/^[0-9A-F]{40}$/.test(huellaSha1)) throw new Error('Huella SHA-1 no válida.');
  return `
$almacen = New-Object System.Security.Cryptography.X509Certificates.X509Store('My', 'CurrentUser')
$almacen.Open('ReadWrite')
try {
  $encontrados = @($almacen.Certificates | Where-Object { $_.Thumbprint -eq '${huellaSha1}' })
  if ($encontrados.Count -eq 0) { 'NO_EXISTE' } else { foreach ($c in $encontrados) { $almacen.Remove($c) }; 'ELIMINADO' }
} finally { $almacen.Close() }
`;
}

/** Días de la semana en el formato de PowerShell (`DayOfWeek`). */
export const DIA_POWERSHELL = {
  lunes: 'Monday',
  martes: 'Tuesday',
  miercoles: 'Wednesday',
  jueves: 'Thursday',
  viernes: 'Friday',
  sabado: 'Saturday',
  domingo: 'Sunday',
} as const;

/** Estado de una tarea programada, en JSON. */
export function scriptEstadoTarea(nombre: string): string {
  return `
$tarea = Get-ScheduledTask -TaskName ${literal(nombre)} -ErrorAction SilentlyContinue
if (-not $tarea) { [ordered]@{ instalada = $false } | ConvertTo-Json -Compress; return }
$info = $tarea | Get-ScheduledTaskInfo
$accion = @($tarea.Actions)[0]
$ultima = $null
if ($info.LastRunTime -and $info.LastRunTime.Year -ge 2000) { $ultima = $info.LastRunTime.ToString('o') }
$proxima = $null
if ($info.NextRunTime) { $proxima = $info.NextRunTime.ToString('o') }
[ordered]@{
  instalada = $true
  programa = [string]$accion.Execute
  argumentos = [string]$accion.Arguments
  activa = ([string]$tarea.State -ne 'Disabled')
  proxima = $proxima
  ultima = $ultima
  ultimo_resultado = [int64]$info.LastTaskResult
} | ConvertTo-Json -Compress
`;
}

/**
 * Crea o sustituye una tarea semanal para el usuario actual, sin permisos de
 * administrador y solo con la sesión iniciada (para poder mostrar avisos).
 * Si existe, la lanza con «conhost --headless» para que no se abra ninguna ventana negra.
 * Si el equipo estaba apagado a esa hora, se ejecuta en cuanto se pueda.
 */
export function scriptProgramarTarea(datos: {
  nombre: string;
  descripcion: string;
  programa: string;
  argumentos: string;
  dia: (typeof DIA_POWERSHELL)[keyof typeof DIA_POWERSHELL];
  hora: string;
}): string {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(datos.hora)) throw new Error('Hora no válida.');
  return `
$programa = ${literal(datos.programa)}
$argumentos = ${literal(datos.argumentos)}
$conhost = Join-Path (Join-Path $env:SystemRoot 'System32') 'conhost.exe'
if (Test-Path -LiteralPath $conhost) {
  $accion = New-ScheduledTaskAction -Execute $conhost -Argument ('--headless "' + $programa + '" ' + $argumentos)
} else {
  $accion = New-ScheduledTaskAction -Execute $programa -Argument $argumentos
}
$disparador = New-ScheduledTaskTrigger -Weekly -DaysOfWeek ${datos.dia} -At ${literal(datos.hora)}
$ajustes = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
$usuario = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $usuario -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName ${literal(datos.nombre)} -Description ${literal(datos.descripcion)} -Action $accion -Trigger $disparador -Settings $ajustes -Principal $principal -Force | Out-Null
'PROGRAMADA'
`;
}

/** Quita una tarea programada. Escribe QUITADA o NO_EXISTE. */
export function scriptQuitarTarea(nombre: string): string {
  return `
$tarea = Get-ScheduledTask -TaskName ${literal(nombre)} -ErrorAction SilentlyContinue
if ($tarea) { Unregister-ScheduledTask -TaskName ${literal(nombre)} -Confirm:$false; 'QUITADA' } else { 'NO_EXISTE' }
`;
}

/**
 * Notificación de Windows. Se muestra en nombre de Windows PowerShell (su
 * identificador se toma de la lista de aplicaciones del menú Inicio). Si las
 * notificaciones modernas no están disponibles, usa un globo en la barra de tareas.
 */
export function scriptNotificar(titulo: string, mensaje: string): string {
  return `
$titulo = ${literal(titulo)}
$mensaje = ${literal(mensaje)}
try {
  $app = Get-StartApps | Where-Object { $_.AppID -like '*powershell.exe' } | Select-Object -First 1
  if (-not $app) { throw 'Sin identificador de aplicación' }
  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $t = [System.Security.SecurityElement]::Escape($titulo)
  $m = [System.Security.SecurityElement]::Escape($mensaje)
  $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$t</text><text>$m</text></binding></visual></toast>")
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app.AppID).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
  'NOTIFICADO'
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $icono = New-Object System.Windows.Forms.NotifyIcon
  $icono.Icon = [System.Drawing.SystemIcons]::Information
  $icono.Visible = $true
  $icono.ShowBalloonTip(10000, $titulo, $mensaje, [System.Windows.Forms.ToolTipIcon]::Info)
  Start-Sleep -Seconds 10
  $icono.Dispose()
  'NOTIFICADO_GLOBO'
}
`;
}
