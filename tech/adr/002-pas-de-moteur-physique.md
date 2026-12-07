# ADR 002 : pas de moteur physique, collisions maison en 2D

- Date : 2026-12-01
- Statut : accepté
- Auteur : technical-director

## Contexte
- L'arène est un sol plat. Au plus 10 corps bougent en même temps : le joueur, 8 ennemis au plus, et le filet du boss, qui n'est qu'un effet visuel.
- Les obstacles sont fixes : le bord de l'arène (une ellipse) et 4 colonnes au plus.
- Le périmètre verrouillé exclut le ragdoll, la destruction, le sang et la simulation de tissu. Le filet est rigide (voir `production/VERDICT.md`).
- Le jeu doit être déterministe à graine égale : le test `@boot` compare deux parties avec `toEqual`. Les règles doivent aussi tourner dans Node sous Vitest, sans WebGL.
- Le JS du build est limité à 900 ko, et Three.js en prend déjà la plus grande part.

## Décision
- **Aucune bibliothèque de physique.** Un module pur `src/game/collide.ts` (gameplay-programmer) gère tout dans le plan XZ :
  - **Corps** : chaque combattant est un cercle (rayon et masse dans `config.json`), avec une position, une vitesse et une impulsion de recul.
  - **Intégration** : Euler semi-implicite au pas fixe de 1/60 s. Le recul s'amortit par `v *= exp(-k*dt)`.
  - **Cercle contre cercle** : on écarte les deux corps selon le rapport de leurs masses, en 2 passes par pas. Les paires sont parcourues dans l'ordre des indices du pool, ce qui rend le résultat déterministe.
  - **Bord** : ellipse dont les demi-axes sont dans `data/levels/arena.json`. On ramène le point au cercle unité, on le borne, puis on revient aux coordonnées de l'arène. Un ennemi qui entre par une grille est exempté jusqu'à ce qu'il ait franchi le bord.
  - **Colonnes** : cercles fixes, de masse infinie.
  - **Coups** : un secteur (portée et demi-angle) testé contre les cercles pendant les seules images actives de l'attaque. Un masque de bits garantit qu'une cible n'est touchée qu'une fois par coup.
  - **Blocage** : il réussit si l'attaquant est dans le cône de face du défenseur. Le cône vaut 60° pour le murmillon ; celui du joueur est réglé dans `config.json`.
- Pas d'effet tunnel. Le corps le plus rapide (roulade, environ 10 m/s) avance de 0,17 m par pas, ce qui est moins que le plus petit rayon (0,45 m). Aucun balayage continu n'est nécessaire.

## Conséquences
- \+ Le résultat est déterministe : un seul fil d'exécution, des opérations dans un ordre fixe, aucune dépendance.
- \+ Tout se teste dans Node : poussée, bord, colonnes, cône de blocage, coup unique par cible.
- \+ Le build ne grossit pas, et le coût est négligeable : 45 paires au plus par pas, très loin du budget de 2 ms.
- − Pas de rotation physique, pas d'empilement, pas de projectile qui rebondit. Le périmètre n'en demande pas.
- − Le recul et les chocs n'auront que le ressenti qu'on leur règle. Le game-feel (arrêt sur impact, tremblement) se fait à part, dans les règles et la vue.
- Si un ragdoll, des projectiles physiques ou des objets à renverser sont un jour demandés, il faudra un nouvel ADR et une mesure du poids ajouté au build.

## Alternatives rejetées
- **Rapier (`@dimforge/rapier3d-compat`)** : un module WASM de l'ordre du mégaoctet, qui casse à lui seul le budget de 900 ko de JS. Il demande une initialisation asynchrone, et il est bien trop puissant pour des cercles sur un plan.
- **cannon-es** : plus publié depuis 2022, donc non maintenu, ce qui suffit à l'exclure (règle du studio). Il serait aussi surdimensionné ici.
- **ammo.js et Oimo.js** : lourds, anciens et peu maintenus.
- **Navmesh et pathfinding** : inutiles dans une arène ouverte. Le steering et la séparation suffisent (voir le verdict, partie IA).
