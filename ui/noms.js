// Nom lisible d'un programme à partir de son fichier
const NOMS_CONNUS = {
  'discord.exe': 'Discord', 'chrome.exe': 'Google Chrome', 'msedge.exe': 'Microsoft Edge', 'firefox.exe': 'Firefox',
  'opera.exe': 'Opera', 'brave.exe': 'Brave', 'medal.exe': 'Medal', 'steam.exe': 'Steam', 'steamwebhelper.exe': 'Steam (pages web)',
  'spotify.exe': 'Spotify', 'rainbowsix.exe': 'Rainbow Six Siege', 'rainbowsix_vulkan.exe': 'Rainbow Six Siege',
  'ubisoftconnect.exe': 'Ubisoft Connect', 'upc.exe': 'Ubisoft Connect', 'epicgameslauncher.exe': 'Epic Games',
  'memory compression': 'Compression mémoire de Windows', 'explorer.exe': 'Explorateur Windows', 'msmpeng.exe': 'Antivirus Defender',
  'nvcontainer.exe': 'NVIDIA', 'obs64.exe': 'OBS', 'teams.exe': 'Teams', 'ms-teams.exe': 'Teams',
};
export const nomProgramme = (exe) => NOMS_CONNUS[exe.toLowerCase()] || exe.replace(/\.exe$/i, '');
