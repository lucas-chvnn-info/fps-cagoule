# Santé des disques, d'après Windows (usure, heures de marche, température)
function Essai([scriptblock]$bloc) { try { & $bloc } catch { $null } }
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
