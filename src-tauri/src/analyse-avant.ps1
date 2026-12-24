# Ancienne lecture du matériel : ne sert plus qu'aux tests, pour comparer avec materiel.rs
function Essai([scriptblock]$bloc) { try { & $bloc } catch { $null } }
function Jour($d) { if ($d) { ([datetime]$d).ToString('yyyy-MM-dd') } else { $null } }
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
