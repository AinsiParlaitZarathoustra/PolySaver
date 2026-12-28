<div align="center">

![PolySaver on PC, Mac and Linux](./banner_polysaver.png)

# PolySaver

**Pour le refus de payer ce qui devrait être gratuit**

Téléchargeur vidéo et audio sans publicité ni abonnement et **rapide 🚀**

[![macOS](https://img.shields.io/badge/macOS-14%2B-000000?logo=apple&logoColor=white)](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_macOS_arm64.dmg)
[![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D6?logo=windows&logoColor=white)](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_Windows_x64_Setup.exe)
[![Linux](https://img.shields.io/badge/Linux-x86__64-FCC624?logo=linux&logoColor=black)](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_Linux_x64.deb)
[![Reddit](https://img.shields.io/badge/Reddit-r%2FPolySaver-FF4500?logo=reddit&logoColor=white)](https://www.reddit.com/r/PolySaver/)

[⬇ Télécharger pour macOS (ARM64)](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_macOS_arm64.dmg) · [⬇ Télécharger pour Windows](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_Windows_x64_Setup.exe) · [⬇ Télécharger pour Linux](https://github.com/AinsiParlaitZarathoustra/PolySaver/releases/latest/download/PolySaver_Linux_x64.deb) · [💬 Communauté Reddit](https://www.reddit.com/r/PolySaver/)

</div>

---

## 🆕 Version 3.1.0

La version 3.1.0 rend PolySaver plus agréable sur macOS et Windows, et plus fiable pendant vos téléchargements.

- Boutons de fenêtre natifs rétablis sur macOS, avec coins arrondis sur macOS et Windows 11
- Icône macOS redimensionnée et recentrée pour s'aligner avec les autres applications du Dock
- Les moteurs déjà installés s'affichent correctement dès l'ouverture des préférences
- Suppression du canal nightly, pour des mises à jour plus simples et plus stables
- Confirmation avant de fermer l'application pendant un téléchargement, et prévention de la mise en veille jusqu'à la fin
- Téléchargements plus rapides et plus résistants aux petites coupures réseau
- Option pour inclure les chapitres quand une vidéo en propose, avec meilleure détection des playlists

## Aperçu

| Fenêtre principale | Options de téléchargement | Qualités et sous-titres |
| --- | --- | --- |
| ![Fenêtre principale de PolySaver](./assets/screenshots/main-window.png) | ![Options de téléchargement](./assets/screenshots/download-options.png) | ![Qualités, dossier et sous-titres](./assets/screenshots/download-options-qualities.png) |

---

## Pourquoi PolySaver

Quand on veut télécharger une vidéo depuis internet, on a trois options :

- installer un « downloader » toujours payant, limité, bugué ou avec des pubs ;
- utiliser les sites de téléchargement YouTube, souvent douteux ;
- utiliser des outils complexes comme yt-dlp.

Moi, ça ne me va pas. J'ai donc créé un logiciel qui répond à mon besoin : de la puissance, mais surtout de la simplicité. La puissance de yt-dlp dans une interface très simple que n'importe qui peut comprendre. Une application sans bugs, sans pubs, sans limites et gratuite.

J'aurais adoré trouver ça il y a cinq ans. Si vous avez le même besoin que moi, téléchargez PolySaver.

## Fonctionnalités

### Deux façons de télécharger

#### ⚡️ Téléchargement rapide

Collez l'URL de la vidéo, appuyez sur le bouton vert et PolySaver s'occupe du reste. Ce mode ne fonctionne pas avec les playlists.

#### ⚙️ Téléchargement personnalisé

Collez l'URL de la vidéo : une fenêtre s'ouvre. Choisissez le format, la qualité, les sous-titres ou les chapitres lorsqu'ils sont disponibles, sélectionnez les vidéos à télécharger s'il s'agit d'une playlist, et voilà.

### Formats supportés

| Type | Formats | Options |
| --- | --- | --- |
| Vidéo | MP4 et MOV | Sélection de la résolution |
| Audio | MP3 et FLAC | Sélection du débit (MP3) |

> 💡 Depuis la version 2.0.0, PolySaver intègre un guide des formats dans le menu « Aide et support » pour vous expliquer à quoi correspond chaque format et lequel est le plus adapté à vos besoins.

### Sites supportés

yt-dlp prend en charge plus de 1 700 sites, dont YouTube, X, Facebook, Instagram, OK.ru, Dailymotion et Twitch.

## Composants utilisés dans PolySaver

Le code source étant public, vous pouvez regarder vous-même ce qui se trouve à l'intérieur de PolySaver. Voici un bref aperçu des principaux composants :

- Tauri + React + shadcn/ui pour l'interface : le meilleur choix pour la simplicité utilisateur
- yt-dlp : moteur de téléchargement
- FFmpeg : moteur de conversion, c'est grâce à lui que vous pouvez choisir le format
- Runtime JavaScript : désormais obligatoire pour télécharger correctement les vidéos YouTube. Ne pas l'installer peut rendre le téléchargement des vidéos impossible ou incomplet.

## Le reste

- Plusieurs téléchargements à la fois pour aller plus vite
- Multiplateforme : prend en charge macOS, Windows et Linux depuis la version 2.0.0
- Sous-titres et chapitres pris en charge sur les vidéos individuelles lorsqu'ils sont disponibles

## Licence

PolySaver est, comme yt-dlp qu'il intègre, distribué sous licence GPL 3.0. Consultez le fichier [LICENSE.md](./LICENSE.md) pour lire le texte complet.
