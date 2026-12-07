# ADR 005 : ombres du décor et boîte d'ombre fixe sur l'arène

- Date : 2026-12-02 (M0-02)
- Statut : accepté
- Auteur : technical-director. Direction du soleil : art-director (`art/palette.json` → `ambiance.sun`, recopié dans `data/config.json` → `ambiance.sun`).

## Contexte
- Le soleil est fixe (fin d'après-midi, haut-gauche de l'écran). Il a une carte d'ombre de 2048 en qualité `medium` et `high` (1024 en `low`).
- Dans le modèle, la boîte d'ombre fait ±25 m et suit le point regardé (`Graphics.follow()`) : à chaque mouvement de caméra, les bords des ombres fixes changent de texels et scintillent.
- La bible (§3.5) veut que le mur du podium, les portes et grilles, les colonnes et la tribune projettent une ombre : la bande d'ombre du mur ouest et de la tribune donne l'heure. Les gradins ne projettent pas.
- L'arène est petite : sable de 30 × 22 m, mur de 1 m, tribune au nord. Tout ce qui projette tient dans une sphère de 22 m autour du centre de l'arène.

## Décision
1. **Qui projette et qui reçoit.**

   | Objet | Projette | Reçoit |
   |---|---|---|
   | Combattants | oui | oui |
   | Mur du podium, portes et grilles, colonnes, tribune | **oui** | oui |
   | Sable, gradins, mur arrière, tours d'extrémité, bannières, dallage sud, empereur | non | oui |
   | Foule (`InstancedMesh`), télégraphes, ombres de contact, effets, ciel | non | non |
2. **Boîte d'ombre fixe** : centrée sur le centre de l'arène, demi-côté de 22 m ; le soleil est placé à 60 m du centre dans sa direction, soit (−39,8 ; 38,6 ; −23,0) avec l'élévation de 40° et l'azimut de −60° de l'art-director ; plans à 1 et 120 m. Elle ne suit plus le point regardé : un texel fait 44 m / 2048 ≈ 2,1 cm (2,4 cm avec la boîte mobile de ±25 m), et les ombres fixes ne scintillent plus.
   - Clés `ambiance.shadow.center` ([x, z], ici [0, 0]) et `ambiance.shadow.halfSize` (22) dans `config.json`. Sans ces clés (autres styles, `?style=`), `Graphics` garde le comportement du modèle.
   - `setLightRig()` (artqa) garde ses 3 directions, autour du même centre.
3. **La carte d'ombre est recalculée à chaque image** : les combattants bougent, aucune mise en cache.

## Coût estimé (à mesurer au M3 par `debug.passes()` et `npm run bench`)
- **Triangles de la passe d'ombre** : décor qui projette ≈ 15,7 k (bible §2.7 : mur 7 560, portes 2 100, grilles 450, colonnes 1 600, tribune 4 000), au plus 35 k si le décor atteint son plafond de 75 k ; combattants ≤ 30 k. Total ≈ 46 k, ≤ 65 k au pire.
- **Appels de dessin** : 6 de plus dans la passe d'ombre (un par type de module instancié et par matériau). Passe d'ombre ≈ 26, total de la scène ≈ 99 (reflets d'élan compris), pour un budget de 150.
- **Temps GPU** : écrire la profondeur de 16 k triangles dans une carte de 2048 coûte de l'ordre de 0,1 à 0,2 ms sur une carte graphique de milieu de gamme, soit environ 1 % de 16,7 ms. Le nettoyage de la carte et les combattants sont déjà payés.

## Conséquences
- \+ L'heure se lit, les colonnes et les grilles sont posées au sol.
- \+ Plus de scintillement des ombres fixes ; un peu plus de définition qu'avec la boîte mobile.
- − Le mur ouest (3 m, ombre de 3,6 m au soleil de 40°) et la tribune posent une bande d'ombre jusqu'à environ 1 m dans la zone jouable. Les combattants y sont plus sombres ; les télégraphes, non éclairés, restent lisibles. L'art-director juge sur les captures (M0-18, M3).
- − Au-delà de 22 m du centre (haut des gradins est et ouest), le décor ne reçoit plus d'ombre. Rien n'y projette.
- − Si `npm run bench` dépasse 16,7 ms au p95, on coupe dans cet ordre : (1) les portes et les grilles ne projettent plus ; (2) seuls le mur ouest, la tribune et les colonnes projettent.

## Alternatives rejetées
- **Le décor reçoit seulement** : plus d'heure lisible, colonnes qui semblent collées sur le sable.
- **Ombres cuites dans les couleurs du sable** : le sable fait en code (6 000 triangles) donne des bords trop grossiers, et les combattants ne passeraient pas dans l'ombre des murs.
- **Boîte mobile du modèle** : scintillement des ombres fixes à chaque mouvement de caméra, sauf à caler la boîte sur les texels de la lumière, plus compliqué pour une arène aussi petite.
