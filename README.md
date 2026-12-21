# Lumen Launcher

Un launcher Minecraft avec une interface inspirée de macOS (verre dépoli, thème clair/sombre, animations douces), et les fonctionnalités principales de Prism Launcher.

## Lancer le launcher

1. Installe **Node.js** (version LTS) depuis https://nodejs.org si ce n'est pas déjà fait.
2. Double-clique sur **`Lancer.bat`**. La première fois, il installe ce qu'il faut (1 à 2 minutes), puis ouvre le launcher.

Pour créer un vrai installateur Windows (`.exe`), double-clique sur **`Creer-installateur.bat`** : le fichier apparaît dans le dossier `dist`.

## Fonctionnalités

- **Instances** : crée autant d'installations que tu veux, chacune avec ses mods, mondes et réglages. Icône (emoji + dégradé ou image), favoris, groupes, recherche, vue grille ou liste, dupliquer, exporter/importer en `.zip`, temps de jeu.
- **Mod loaders** : Vanilla, Fabric, Quilt, Forge et NeoForge, avec choix de la version.
- **Java automatique** : le bon Java (8, 17, 21…) est téléchargé tout seul pour chaque version de Minecraft. Tu peux aussi choisir ton propre Java.
- **Comptes** : connexion Microsoft (fenêtre officielle Microsoft, jeton chiffré sur ton PC) et comptes hors ligne.
- **Modrinth intégré** : recherche et installation de mods (avec leurs dépendances), packs de ressources, shaders et modpacks complets. Vérification et installation des mises à jour en un clic. Import de fichiers `.mrpack`.
- **Gestion du contenu** : activer/désactiver un mod avec un interrupteur, glisser-déposer des fichiers, noms et icônes lus directement dans les mods.
- **Mondes et captures d'écran** de chaque instance, avec visionneuse.
- **Journal en direct** du jeu, avec filtres (alertes, erreurs), copie et arrêt forcé.
- **Réglages par instance** : mémoire, Java, arguments JVM, résolution, plein écran, connexion automatique à un serveur, notes.
- **Serveurs** : crée ton propre serveur en quelques clics (Vanilla, Paper avec plugins, Fabric, Forge, NeoForge). Console en direct avec commandes rapides, réglages simples (mode de jeu, difficulté, joueurs max, PvP, comptes hors ligne…), gestion des joueurs (op, liste blanche, expulser, bannir), plugins et mods depuis Modrinth, réinitialisation du monde, et un bouton **Rejoindre** qui lance Minecraft et te connecte directement.
- **Personnalisation** : thème auto/clair/sombre, couleur d'accentuation, fond d'écran animé.

## Raccourcis

| Raccourci | Action |
|---|---|
| Ctrl + N | Nouvelle instance |
| Ctrl + F | Rechercher |
| Ctrl + , | Réglages |
| Ctrl + 1 / 2 / 3 | Bibliothèque / Serveurs / Découvrir |
| Double-clic sur une instance | Jouer |
| Clic droit sur une instance | Menu rapide |

## Où sont les données ?

Dans `%APPDATA%\LumenLauncher` (instances, versions, bibliothèques, Java). Les fichiers du jeu sont partagés entre les instances pour économiser de la place.

## Structure du code

- `main.js` : fenêtre Electron et communication avec l'interface
- `src/main/` : le cœur (versions Mojang, loaders, Java, lancement, comptes, Modrinth, instances)
- `src/renderer/` : l'interface (HTML, CSS, JavaScript sans framework)

## Jouer avec tes amis sur ton serveur

- **Sur le même Wi-Fi** : donne-leur l'adresse affichée sous le nom du serveur (ex. `192.168.1.20`).
- **Par Internet** : il faut ouvrir le port du serveur (25565 par défaut) dans ta box, ou utiliser un service de tunnel comme playit.gg. Windows peut aussi demander d'autoriser Java dans le pare-feu au premier démarrage : accepte.
