# Arena Gladiatoria

*Quatre vagues, un champion, et l'empereur juge. Des duels de gladiateurs dans une arène romaine, dans le navigateur, avec une foule qui vote pour les bêtes.*

[Read in English](README.md)

Jouer en ligne : <URL à ajouter après le déploiement>

| | |
|---|---|
| ![Écran-titre](media/title.jpg) | ![Choix parmi les 5 classes d'armes](media/class-selection.jpg) |
| Écran-titre | Choix parmi les 5 classes d'armes |
| ![Combat en solo, vague 1](media/combat.jpg) | ![Lion, tigre et éléphant dans l'arène](media/beasts.jpg) |
| Combat en solo, vague 1 | Lion, tigre et éléphant dans l'arène |
| ![La foule, calme](media/crowd-calm.jpg) | ![La foule, déchaînée](media/crowd-excited.jpg) |
| La foule, calme | La foule, déchaînée |
| ![La loge impériale](media/imperial-box.jpg) | ![Salon en ligne avec 2 joueurs](media/online-lobby.jpg) |
| La loge impériale | Salon en ligne avec 2 joueurs |
| ![Un spectateur vote pour la bête, avec le compte à rebours](media/spectator-vote.jpg) | |
| Un spectateur vote pour la bête, avec le compte à rebours | |

Les captures, faites avec `tools/capture-media.mjs`, viennent d'une version antérieure : les menus et le salon actuels sont différents.

## Fonctionnalités
- Cinq classes d'armes, chacune avec sa portée, ses combos, sa garde et son attaque spéciale.
- Bloquer juste avant le coup donne une parade parfaite ; la roulade rend brièvement invulnérable et coûte de l'endurance.
- Une foule qui réagit au combat (calme à déchaînée) et un empereur dans sa loge.
- Trois bêtes que la foule peut faire entrer : lion, tigre, éléphant.
- Tous les modèles 3D sont construits par des scripts Blender et tous les sons sont synthétisés par le code du jeu : aucune ressource téléchargée.
- **Français et anglais** : la langue du navigateur par défaut, avec un sélecteur FR | EN dans le menu et le salon.
- **Mobile** : portrait et paysage, joystick et boutons de combat à l'écran, visée automatique.
- **Guide « Comment jouer »** au premier lancement du solo et de l'en ligne : on le ferme avec la croix ou Échap, on coche « Ne plus afficher », on le rouvre avec le bouton « ? ».
- **Salles privées** à code secret, et **paris des spectateurs en points virtuels** (sans valeur réelle).
- Réglages gardés (langue, volumes, pseudo, mode performance), reconnexion automatique en ligne, mode performance activé d'office sur mobile et machine faible.

## Modes de jeu
- **Solo** : cinq vagues, la dernière avec le Champion de Rome (10 à 15 minutes environ). Un bonus au choix entre les vagues.
- **En ligne, chacun pour soi** : 2 à 5 gladiateurs, **200 points de vie**, combats de **5 minutes au plus** (après un court compte à rebours). Le dernier debout gagne ; au bout du temps, la vie restante départage, et à vie égale c'est une égalité.
- **Salles publiques ou privées** : une salle publique se rejoint depuis la liste ou avec son code de 5 lettres. Une salle privée (cadenas) demande son code secret pour jouer ; tout le monde peut la regarder sans code. Après 5 codes faux en une minute, il faut attendre.
- **Spectateurs et vote** : tout le monde peut regarder un combat en cours. Un scrutin s'ouvre chaque minute (ouvert 10 secondes par défaut) ; les spectateurs, et les gladiateurs éliminés, votent pour un **lion**, un **tigre**, un **éléphant** ou **rien**. L'éléphant n'est proposé que si les acclamations ont rempli la jauge de la foule à 60 sur 100. Acclamer remplit cette jauge.
- **Paris des spectateurs** : les spectateurs (pas les combattants) parient sur un gladiateur depuis le lancement jusqu'à 5 secondes après le début, un pari par combat. Le gain est la mise multipliée par le nombre de combattants. On part avec 100 points, 50 sont rendus à zéro, 1000 au plus. **Points virtuels sans valeur réelle, aucun argent, aucun gain échangeable.** Pas de compte : les points ne sont pas conservés durablement.

## Les cinq classes
Les chiffres sont lus dans `data/config.json`. Vitesses et portées sont en unités du jeu ; les dégâts sont par coup.

| Classe | Vitesse | Arme | Dégâts du combo | Arc de garde | Spécial (E) |
|---|---|---|---|---|---|
| Glaive et bouclier | 3,75 | arc 110°, portée 1,9 | 12 · 12 · 22 | 120° | Tourbillon : 35 dégâts autour de soi, rayon 3, recharge 12 s |
| Lance | 3,75 | estoc, portée 3 | 18 · 28 | 90° | Charge : élan de 4,5, 45 dégâts, recharge 11 s |
| Marteau de guerre | 3,4 | arc 100°, portée 2,1 | 24 · 36 (étourdit 0,6 s et 1,4 s ; le second coup traverse les boucliers) | 100° | Séisme : 40 dégâts, rayon 3,4, étourdit 2 s, recharge 13 s |
| Grande hache | 3,6 | arc 170°, portée 2,3 | 18 · 28 | 90° | Tornade : deux tours de 28 dégâts, rayon 3,2, recharge 13 s |
| Trident et filet | 3,9 | estoc, portée 2,5 | 14 · 14 · 24 | 100° | Filet : lancé jusqu'à 5, 12 dégâts, rayon 2,2, immobilise 3 s, recharge 9 s |

Tous ont 100 points de vie en solo et 200 en ligne, et 100 d'endurance (qui revient de 30 par seconde après 0,6 s). Une roulade coûte 25 d'endurance (30 pour le marteau).

## Commandes
Les touches sont lues par leur position physique : ZQSD au clavier AZERTY et WASD au QWERTY fonctionnent sans réglage.

| Action | Commande |
|---|---|
| Se déplacer | ZQSD / WASD ou flèches |
| Viser | Souris |
| Attaquer (maintenu : enchaîne le combo) | Clic gauche |
| Bloquer (juste avant le coup : parade parfaite) | Clic droit maintenu |
| Roulade | Espace |
| Attaque spéciale de la classe | E |
| Pause (solo seulement ; en ligne le combat continue) | Échap ou P |
| Couper ou remettre le son | M |
| Valider, choisir une classe ou un bonus | Entrée, 1 à 5 |

Sur écran tactile : un joystick à gauche pour se déplacer, et les boutons **Frapper**, **Garde** (maintenu), **Esquive** et **Spéciale** à droite. La visée est automatique.

## Jouer en local
Il faut Node 22.12 ou plus récent.

```
npm ci
npm run launch
```

## Jouer en ligne en local
```
npm run dev:online
```
Ouvre ensuite `/online.html` dans deux fenêtres (l'une crée un salon, l'autre le rejoint avec le code). Pour d'autres appareils du même Wi-Fi, téléphones compris : `npm run host:lan`. Version de production, un seul processus pour le client et le serveur de jeu : `npm run build:prod` puis `npm start` (port 8080, réglages dans `server/config.ts`).

## Déployer
Hébergements gratuits, coûts mesurés par un test de charge et commandes pas à pas : voir [DEPLOY.md](DEPLOY.md).

## Notes techniques
- TypeScript, three.js 0.187, Vite. Le serveur en ligne est en Node.js avec `ws` ; il est **autoritaire** : les clients envoient des ordres, jamais des positions.
- Une **simulation partagée** (`shared/sim/`) tourne dans le client solo et sur le serveur, à pas fixe de 60 Hz.
- Le serveur envoie des **instantanés à 20 Hz** aux joueurs et 10 Hz aux spectateurs ; le client interpole les autres gladiateurs.
- Le joueur local utilise la **prédiction côté client** avec réconciliation. Pas de rembobinage.
- Le serveur garde les salles en mémoire : un redémarrage met fin aux combats en cours. La place d'un joueur déconnecté est gardée 15 secondes.
- Tests : Vitest pour les règles et le réseau (`npm run test:unit`), Playwright pour le navigateur (`npm test`). `npm run load` est un test de charge du serveur.

## Limites connues
- **La latence réelle d'Internet n'est pas testée.** La qualité réseau a été testée avec un délai et des pertes simulés sur un seul PC, pas entre joueurs éloignés.
- **Les machines faibles ne sont pas testées.** La performance a été mesurée en rendu logiciel et sur un seul PC de développement ; le mode performance existe mais n'a pas été essayé sur du matériel modeste.
- **Les sons des bêtes n'ont pas été écoutés** sur de vrais haut-parleurs : ils sont synthétisés et vérifiés seulement par le code.
- **Le mobile** a été testé en émulation de navigateur et à la main sur un téléphone ; les images par seconde sur téléphone n'ont pas été mesurées.
- Sur écran tactile, un spectateur n'a pas le bouton « ? » en plein combat.
- Hébergement : les offres gratuites mettent le serveur en veille quand il est inactif et perdent les salles gardées en mémoire.

## Assistance de l'IA
Ce jeu a été conçu et dirigé par Zeid-Mellouli. Le code, les modèles 3D (scripts Blender), les textures peintes et les sons générés ont été produits avec l'aide de Claude, un assistant d'IA d'Anthropic, utilisé via Claude Code. Les décisions de design, les essais et les corrections viennent du créateur. Ce projet n'est ni affilié à Anthropic ni approuvé par Anthropic.

## Licence
Le code et les ressources du jeu sont publiés sous licence MIT : voir [LICENSE](LICENSE). Les licences tierces (three.js et ws sont sous MIT) sont dans [CREDITS.md](CREDITS.md) et [assets/LICENSES.md](assets/LICENSES.md).

## Crédits
Voir [CREDITS.md](CREDITS.md) : modèles 3D et textures faits par des scripts Blender, sons synthétisés par le code, three.js et ws (MIT).
