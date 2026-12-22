# Code signing policy / Politique de signature du code

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

Signature du code gratuite fournie par [SignPath.io](https://about.signpath.io), certificat de la [SignPath Foundation](https://signpath.org).

## What is signed / Ce qui est signé

Only the Windows installer (`FPS Cagoule_x.y.z_x64-setup.exe`) and the application executable built by the
[GitHub Actions workflow](.github/workflows) of this repository from the tagged source code.
Third-party binaries shipped with the app keep their own publisher signature (PresentMon, signed by Intel).

Seuls l'installateur Windows et l'exécutable de l'app, compilés par GitHub Actions à partir du code source de ce dépôt, sont signés.

## Team roles / Rôles

| Role | Member |
|---|---|
| Committers and reviewers | [Lucas Chavanne](https://github.com/lucas-chvnn-info) |
| Approvers | [Lucas Chavanne](https://github.com/lucas-chvnn-info) |

All team members use multi-factor authentication on GitHub and SignPath.

## Privacy policy / Confidentialité

FPS Cagoule does not collect, store or send any personal data or telemetry. Everything it measures (analysis, benchmark,
FPS statistics, settings) stays in `%APPDATA%\ch.lucas-chvnn.fps-cagoule` on the user's PC.

The app only connects to the network for these user-visible features:

- **Updates**: checks `github.com/lucas-chvnn-info/fps-cagoule/releases` for a new version (can be turned off in Settings).
- **NVIDIA driver**: asks NVIDIA's public driver lookup service for the latest driver of the installed card, when the Drivers page is opened.
- **Ping test**: sends ICMP echo requests to the user's router and to `1.1.1.1` when the user starts the test.
- **Connection check during games** (can be turned off in the settings): while a measured game is running, one ICMP
  echo request every 3 seconds to the user's router and to `1.1.1.1`, to tell where a lag came from. Results stay on the PC.
- **DNS test**: sends DNS queries for public domains to the current DNS server and to Cloudflare, Google and Quad9 when the user starts the test.
- **Windows Update drivers**: uses the Windows Update API of the system when the user searches for driver updates.
- **Game covers**: when the "My games" page is opened, covers missing from the local Steam/Epic caches are downloaded once per game from
  Steam (`store.steampowered.com` search by game name, `shared.akamai.steamstatic.com` images) or from Epic's image CDN (`cdn1.epicgames.com`),
  then kept in `%APPDATA%\ch.lucas-chvnn.fps-cagoule\images`. Only the game name is sent.
- **Discord status** (optional, Settings): during a game, the app talks to the Discord app running on the same PC through its local
  connection (no internet request from FPS Cagoule) to show the game name and FPS on the user's profile.
- **Settings backup** (off by default): when the user turns it on, the app's settings, game list and active optimizations are
  encrypted on the PC (AES-256-GCM, key derived from a 16-character code that only the user has) and sent to `r6.lucas-chvnn.ch`.
  The server only stores the encrypted text, under a hash of the code, and cannot read it. The code restores everything on another PC.
- **Play button**: opens the game through its launcher (Steam, Epic, Ubisoft Connect, Riot Client) like a desktop shortcut.
  Switching Steam accounts only edits Steam's own local files (`loginusers.vdf`, auto-login registry value) on the user's PC.

FPS Cagoule ne collecte ni n'envoie aucune donnée personnelle. Les seules connexions sont celles listées ci-dessus, toutes visibles et déclenchées par l'utilisateur (sauf la recherche de mise à jour et la vérification de la connexion pendant les parties, toutes deux désactivables).

## System changes / Modifications du système

Every Windows setting changed by the app is shown to the user before being applied, can be undone from the app
(original values are saved, "Undo all" and "Restore everything" buttons), and a Windows restore point is created first by default.
Settings that lower Windows security (Spectre/Meltdown mitigations, memory integrity, Defender exclusions) are grouped in a
separate "risky zone": never applied in batch, each one requires its own confirmation with a warning, and each one can be reverted.
The app is uninstalled from Windows Settings → Apps like any other program.
