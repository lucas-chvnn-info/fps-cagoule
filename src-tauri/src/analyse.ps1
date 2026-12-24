function Essai([scriptblock]$bloc) { try { & $bloc } catch { $null } }
function Jour($d) { if ($d) { ([datetime]$d).ToString('yyyy-MM-dd') } else { $null } }

# Trois parties lues en même temps par l'app (analyse.rs), puis réunies : les disques et les périphériques sont les plus lents à répondre
#=== partie
$os = Get-CimInstance Win32_OperatingSystem
# Sans LoadPercentage : Windows observe le processeur une bonne seconde pour la donner, et l'app la mesure déjà en direct
$cpu = Get-CimInstance Win32_Processor -Property Name, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, SocketDesignation, L2CacheSize, L3CacheSize, VirtualizationFirmwareEnabled | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  [ordered]@{
    nom = $_.Name; pilote = $_.DriverVersion; datePilote = Jour $_.DriverDate
    vram = $_.AdapterRAM; hz = $_.CurrentRefreshRate; hzMax = $_.MaxRefreshRate
    largeur = $_.CurrentHorizontalResolution; hauteur = $_.CurrentVerticalResolution
  }
})
$ram = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
  [ordered]@{
    capacite = $_.Capacity; vitesse = $_.Speed; vitesseReelle = $_.ConfiguredClockSpeed
    emplacement = "$($_.DeviceLocator)".Trim(); tension = $_.ConfiguredVoltage
    type = $_.SMBIOSMemoryType; fabricant = "$($_.Manufacturer)".Trim(); reference = "$($_.PartNumber)".Trim()
  }
})
$volumes = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
  [ordered]@{ lettre = $_.DeviceID; taille = $_.Size; libre = $_.FreeSpace }
})
$planActif = Essai { ((powercfg /getactivescheme) -join ' ') }
$planGuid = if ($planActif -match '([0-9a-fA-F-]{36})') { $Matches[1].ToLower() } else { $null }
$planNom = if ($planActif -match '\((.+)\)') { $Matches[1] } else { $null }
# Mode d'alimentation de Windows 11 (seul réglage possible sur les PC en veille moderne)
$mode = Lire 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes' 'ActiveOverlayAcPowerScheme'

[ordered]@{
  os = [ordered]@{
    nom = $os.Caption; version = $os.Version; build = $os.BuildNumber
    ramTotaleKo = $os.TotalVisibleMemorySize; ramLibreKo = $os.FreePhysicalMemory
    demarre = Jour $os.LastBootUpTime; joursAllume = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalDays, 1)
  }
  cpu = [ordered]@{
    nom = "$($cpu.Name)".Trim(); coeurs = $cpu.NumberOfCores; threads = $cpu.NumberOfLogicalProcessors
    mhz = $cpu.MaxClockSpeed
    socket = "$($cpu.SocketDesignation)".Trim(); l2Ko = $cpu.L2CacheSize; l3Ko = $cpu.L3CacheSize
    virtualisation = [bool]($cpu.VirtualizationFirmwareEnabled -or (Get-CimInstance Win32_ComputerSystem).HypervisorPresent)
  }
  gpus = $gpus; ram = $ram; volumes = $volumes
  plan = [ordered]@{ guid = $planGuid; nom = $planNom; mode = "$mode".ToLower() }
  reglages = [ordered]@{
    modeJeu = Lire 'HKCU:\Software\Microsoft\GameBar' 'AutoGameModeEnabled'
    gameDvr = Lire 'HKCU:\System\GameConfigStore' 'GameDVR_Enabled'
    hags = Lire 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' 'HwSchMode'
    accelerationSouris = Lire 'HKCU:\Control Panel\Mouse' 'MouseSpeed'
  }
  carteMere = Essai { $c = Get-CimInstance Win32_BaseBoard; "$($c.Manufacturer) $($c.Product)".Trim() }
  bios = Essai { (Get-CimInstance Win32_BIOS).SMBIOSBIOSVersion }
  dateBios = Essai { Jour (Get-CimInstance Win32_BIOS).ReleaseDate }
  emplacementsRam = Essai { [int](Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum).Sum }
  detail = 3
  portable = [bool](Essai { Get-CimInstance Win32_Battery })
  date = (Get-Date).ToString('s')
} | ConvertTo-Json -Depth 6 -Compress
#=== partie
$disques = @(Essai { Get-PhysicalDisk | ForEach-Object {
  $d = $_
  # Compteurs du disque : usure (%), heures de marche, température ; beaucoup de disques n'en donnent qu'une partie
  $c = Essai { $d | Get-StorageReliabilityCounter -ErrorAction Stop }
  [ordered]@{ nom = $d.FriendlyName; type = "$($d.MediaType)"; bus = "$($d.BusType)"; taille = $d.Size; sante = "$($d.HealthStatus)"
    numero = "$($d.DeviceId)"; usure = $c.Wear; heures = $c.PowerOnHours; temperature = $c.Temperature }
} })
$systeme = $env:SystemDrive
$disqueSysteme = Essai { (Get-Partition -DriveLetter $systeme[0] | Get-Disk | Get-PhysicalDisk | Select-Object -First 1).MediaType }

[ordered]@{ disques = $disques; lecteurSysteme = $systeme; typeDisqueSysteme = "$disqueSysteme" } | ConvertTo-Json -Depth 6 -Compress
#=== partie
$demarrage = @(Essai { Get-CimInstance Win32_StartupCommand | ForEach-Object {
  [ordered]@{ nom = $_.Name; commande = $_.Command; emplacement = $_.Location }
} })

# Limites posées dans msconfig (Démarrer → Options avancées) : nombre de processeurs, mémoire maximale
$limites = @(Essai { bcdedit /enum '{current}' } | ForEach-Object {
  if ($_ -match '^(numproc|truncatememory|removememory)\s+(\S+)') { [ordered]@{ cle = $Matches[1]; valeur = $Matches[2] } }
})

$vbs = Essai { (Get-CimInstance -Namespace root\Microsoft\Windows\DeviceGuard -ClassName Win32_DeviceGuard).VirtualizationBasedSecurityStatus }

# Watercooling et contrôleurs de ventilateurs branchés en USB : marque et modèle seulement (jamais le numéro de série)
$refroid = @(Essai { Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE 'USB\\VID_%'" | Where-Object {
  $_.PNPDeviceID -match '^USB\\VID_(1E71|1B1C|0B05|2433|0DB0|0CF2|0416|3633|2516|1044|264A|0C70)&PID_([0-9A-F]{4})\\' } | ForEach-Object {
  $i = $_.PNPDeviceID; $null = $i -match 'VID_([0-9A-F]{4})&PID_([0-9A-F]{4})'; $id = "$($Matches[1]):$($Matches[2])"
  $n = Essai { (Get-PnpDeviceProperty -InstanceId $i -KeyName 'DEVPKEY_Device_BusReportedDeviceDesc' -ErrorAction Stop).Data }
  [ordered]@{ id = $id; nom = "$n".Trim() }
} })

$tempGpu = $null; $chargeGpu = $null
$smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
if ($smi) {
  $l = Essai { (& $smi.Source --query-gpu=temperature.gpu,utilization.gpu --format=csv,noheader,nounits | Select-Object -First 1) }
  if ($l) { $p = $l -split ','; $tempGpu = [int]$p[0].Trim(); $chargeGpu = [int]$p[1].Trim() }
}

[ordered]@{
  demarrage = $demarrage; vbs = $vbs; limitesDemarrage = $limites; refroidissement = $refroid; tempGpu = $tempGpu; chargeGpu = $chargeGpu
} | ConvertTo-Json -Depth 6 -Compress
