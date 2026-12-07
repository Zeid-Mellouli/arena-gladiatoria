# ADR 004 : variantes de couleur (vétérans) par un 2e jeu de couleurs de sommets

- Date : 2026-12-02 (M0-02)
- Statut : accepté
- Auteur : technical-director. Couleurs des vétérans : art-director (`art/palette.json` → `factions.<type>.variants.veteran`).

## Contexte
- La variante vétéran (GDD n° 17, vague 4) change la couleur et les chiffres du rétiaire et du murmillon. Elle doit se reconnaître à l'écran.
- `production/DECISIONS.md` limite un personnage à 2 matériaux (mat et métal). La bible v1 proposait un 3e matériau `Team` (couleur du camp dans `material.color`) : 2 appels de plus par ennemi (un dans la passe principale, un dans la passe d'ombre), soit jusqu'à 16 de plus pour 8 ennemis. Un GLB par variante est refusé par le budget de 1,5 Mo (bible §2.7).
- La variante change aussi la garniture (or au lieu de fer), qui est sur le matériau métal.
- **Vérifié le 2026-12-02** :
  - Blender 5.3.0 exporte un 2e attribut de couleur en `COLOR_1` (VEC4, entiers 16 bits normalisés), alors que la couleur branchée sur Base Color sort en `COLOR_0` (VEC3, flottants dans le GLB de test). Les deux suivent la même convention de valeurs.
  - Le GLTFLoader de three 0.187 nomme `COLOR_1` `color_1` (nom glTF en minuscules).
  - three 0.187 compile un programme différent selon que `color` a 3 ou 4 composantes (`vertexAlphas` dans `WebGLPrograms`).

## Décision
1. **Le GLB du rétiaire et celui du murmillon portent 2 jeux de couleurs de sommets** : `COLOR_0` (couleurs normales, branchées sur Base Color) et `COLOR_1` (couleurs vétéran), sur les 2 primitives (mat et métal). Le script Blender peint le 2e jeu avec les mêmes règles que le premier (dégradé vertical, usure des arêtes), à partir de la variante de la palette.
2. **Au chargement**, `src/view/models.ts` crée pour chaque primitive une 2e `BufferGeometry`, la géométrie vétéran. Elle partage tous les attributs de la géométrie de base (`position`, `normal`, `skinIndex`, `skinWeight`, index, groupes), sauf `color`, construit une seule fois à partir de `color_1` avec **le même nombre de composantes et le même type** que la `color` de base. Même programme, mêmes appels de dessin.
3. **À l'apparition**, la vue pose `mesh.geometry` sur la géométrie de base ou vétéran selon `variant` (0 ou 1), pour chaque `SkinnedMesh` du combattant. Ni allocation ni compilation : les deux géométries existent dès le chargement et la sphère englobante ne sert pas (`frustumCulled = false`, ADR 001).
4. **Au M1 et au M2** (combattants faits de formes en code), la vue pose à l'apparition les couleurs de la variante par `material.color.set()` sur les matériaux propres à chaque combattant (ils existent déjà pour l'éclair de coup, bible §3.2).
5. **Attribut absent** : un `console.warn` une seule fois, et le vétéran garde les couleurs de base (ses chiffres changent quand même). Le test `tests/unit/rig-glb.test.ts` en fait un échec pour le rétiaire et le murmillon.

## Conséquences
- \+ Aucun appel de dessin ni programme en plus : 2 matériaux par personnage, comme le veut `DECISIONS.md`. Budget estimé du pire cas : environ 99 appels au lieu d'environ 115 avec `Team`.
- \+ Marche dans les 9 styles : `restyleModel()` recopie `vertexColors` (TECH §7 n° 4) et la couleur reste dans la géométrie.
- \+ Une autre variante plus tard = un `COLOR_2`, sans code de rendu nouveau.
- − Poids : environ 8 octets de plus par sommet (VEC4 sur 16 bits), soit de 25 à 35 ko par type d'ennemi et environ 60 ko au total. L'estimation de la bible passe d'environ 1,37 à 1,43 Mo pour 1,5 Mo : marge faible, surveillée au M3 (`docs/asset-report.json`).
- − Mémoire : une copie de `color` par type et par primitive (moins de 50 ko par type).
- − Le helper Blender doit peindre un 2e jeu de couleurs (`vertex_paint(..., layer=...)`, technical-artist, M1-04) sans le brancher sur Base Color.

## Alternatives rejetées
- **3e matériau `Team`** (bible v1) : 2 appels de plus par ennemi, 16 pour 8 ennemis, contraire à `DECISIONS.md`.
- **Teinte d'une copie du matériau mat** (`material.color` multiplie les couleurs de sommets) : elle teinte aussi la peau, le cuir et le bois, et ne fait pas passer la garniture du fer à l'or.
- **Recoloriage en code par reconnaissance des couleurs de la palette** : fragile, car le dégradé et l'usure mélangent les paliers, et la brique du rétiaire est proche de la peau et du cuir.
- **Masque par sommet et shader modifié (`onBeforeCompile`)** : du GLSL dans un matériau PBR, perdu par `restyleModel()` dans les autres styles, et un morceau de plus à maintenir.
- **Un GLB par variante** : hors du budget de 1,5 Mo.
