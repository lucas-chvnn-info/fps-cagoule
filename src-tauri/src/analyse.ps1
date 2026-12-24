function Essai([scriptblock]$bloc) { try { & $bloc } catch { $null } }
function Jour($d) { if ($d) { ([datetime]$d).ToString('yyyy-MM-dd') } else { $null } }

# Deux parties lues en même temps par l'app (analyse.rs), puis réunies : les disques et les périphériques sont les plus lents à répondre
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
