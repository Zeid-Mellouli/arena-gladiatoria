# ADR 007 : jeu en ligne, serveur autoritaire Node + ws
- Date : 2026-12-03. Statut : proposé ; réponses de l'utilisateur intégrées (2026-12-03), M6 attend son feu vert. Auteur : technical-director.
- Remplace, pour le jeu en ligne, le « pas de multijoueur » de TECH.md §1.

## Contexte
- Arènes de 5 gladiateurs, spectateurs qui votent. Les règles (src/game) sont pures et à pas fixe, mais supposent un seul joueur.

## Décision
- Serveur autoritaire Node >= 22.12 + `ws` (seule dépendance ajoutée), salles en mémoire, un `World` par salle.
- Simulation partagée : le serveur importe src/game ; build avec Vite en mode SSR (pas de nouvel outil).
- 60 Hz côté serveur ; instantanés 20 Hz (joueurs) et 10 Hz (spectateurs), JSON versionné au départ.
- Les clients n'envoient que des intentions (et vote, acclamation), validées et limitées en débit.
- Prédiction du seul joueur local avec réconciliation ; interpolation pour le reste. Pas de rollback ni de rembobinage.
- Pas de base de données, pas de compte. Un seul processus.

## Réponses de l'utilisateur
- Aucun bot, 2 humains minimum ; doublons de classe permis ; pas de Faveur en chacun pour soi.
- Éliminé = spectateur votant ; égalité ou vote vide = pas de bête.
- Hébergement à coût nul, sans carte bancaire ; offres à vérifier en M8.

## Conséquences
- + Une seule source de règles ; triche limitée ; solo conservé hors ligne.
- - Refonte `World.player` vers `players[]` ; hit-stop et pause hors de la simulation en ligne.
- - Il faut un processus permanent : l'hébergement statique ne suffit pas ; offres gratuites non vérifiées. Si aucune ne convient : réseau local.
- - La latence pèse sur parade et esquive. Le déterminisme entre navigateurs n'est pas requis (le serveur corrige).
- Revoir si : débit trop élevé (binaire, deltas) ou combat injouable à 100 ms (compensation de latence).

## M6a (2026-12-03)
- Règles dans shared/ (et non src/game). Pas de `players[]` dans le monde solo : `stepGladiator` (partagé) prend ses cibles en paramètre, l'arène a son propre état (shared/sim/arena.ts). La coop (M6c) devra relier ennemis et plusieurs joueurs.
- Chacun pour soi : ni foule, ni améliorations, ni hit-stop ; invulnérabilité après coup 0,25 s (config.online) ; pas de limite de temps ni de rétrécissement.

## Alternatives rejetées
- P2P WebRTC ou hôte joueur : triche, NAT, départ de l'hôte. Lockstep : exige un déterminisme entre navigateurs.
- socket.io, Colyseus : plus lourds que le besoin.
