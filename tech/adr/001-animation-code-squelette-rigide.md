# ADR 001 : animation calculée en code sur un squelette rigide commun

- Date : 2026-12-01. Révision 2 : 2026-12-02 (M0-02 : 2 os de prise, axe avant vérifié, format de pose, pose de repos).
- Statut : accepté. Cet ADR fait foi sur la bible graphique pour les noms, le nombre d'os, les axes et la pose de repos (`production/DECISIONS.md`, incohérence 9). Les positions des articulations et les pièces liées restent à l'art-director.
- Auteur : technical-director

## Contexte
- Il y a 4 combattants animés : le joueur, le rétiaire, le murmillon et le boss. L'écran en montre au plus 9 à la fois (le joueur et 8 ennemis).
- Le combat repose sur des temps précis : préparation, coup, récupération, et télégraphes d'au moins 0,8 s. Le game-designer règle ces temps dans `config.json`.
- L'image doit montrer le coup exactement quand la zone de coup est active. Sinon le joueur se fait toucher par un ennemi qui n'a pas encore frappé à l'écran.
- L'équipe ne sait pas animer à la main de façon crédible, et elle doit tester les règles sans carte graphique (Vitest dans Node).
- Budget de 150 appels de dessin au plus, toutes passes comprises. Un personnage fait de 12 à 15 maillages séparés coûterait de 12 à 15 appels dans la passe principale, et autant dans la passe d'ombre. Avec 10 personnages, on dépasserait 240 appels.
- Preuve de concept réussie à l'étape 3 : Blender 5.3 sans interface exporte un GLB avec 1 skin et 5 os nommés, chaque pièce liée à un os avec un poids de 1,0 (script `rig_poc.py`).
- Vérifié dans three 0.187.0 : le GLTFLoader passe les noms de nœuds par `PropertyBinding.sanitizeNodeName`, qui retire `.`, `:`, `/`, `[` et `]`. `upperArm.L` devient donc `upperArmL`.
- **Vérifié le 2026-12-02** (Blender 5.3.0, `export_yup=True`, GLB de test lu octet par octet) : un sommet placé en −Y dans Blender sort en **+Z** dans le GLB ; un sommet en +X reste en +X. Le commentaire de `tools/blender/lib/gamedev_blender.py` (« −Y devient −Z ») est faux.
- Le boss lance son filet puis en reprend un ; à la mort, le joueur pose son bouclier et le rétiaire lâche son trident (bible §2.6). Un objet lié à la main ne peut ni disparaître ni se poser à part sans emporter la main.

## Décision
1. **Squelette commun de 17 os : les 15 os du corps et 2 os de prise.**
   - Les noms utilisent des tirets bas et aucun point. Le côté est celui du personnage (`_L` = sa gauche). La liste, dans cet ordre, fait contrat entre Blender, `data/rig.json` et le tableau de pose :

   | # | Os | Parent | Pièces liées (exemples) |
   |---|---|---|---|
   | 0 | `root` | — | aucune (rebond, fente, roulade, chute) |
   | 1 | `hips` | `root` | bassin, pagne, ceinture basse |
   | 2 | `spine` | `hips` | ventre, large ceinture |
   | 3 | `chest` | `spine` | buste, épaulières fixes, galerus, cape |
   | 4 | `head` | `chest` | cou, tête, casque, crête |
   | 5 | `upperArm_L` | `chest` | bras haut gauche |
   | 6 | `foreArm_L` | `upperArm_L` | avant-bras, brassard |
   | 7 | `hand_L` | `foreArm_L` | main gauche |
   | 8 | `upperArm_R` | `chest` | bras haut droit, épaulière du joueur |
   | 9 | `foreArm_R` | `upperArm_R` | avant-bras, manica |
   | 10 | `hand_R` | `foreArm_R` | main droite |
   | 11 | `thigh_L` | `hips` | cuisse |
   | 12 | `shin_L` | `thigh_L` | jambe, jambière, pied |
   | 13 | `thigh_R` | `hips` | cuisse |
   | 14 | `shin_R` | `thigh_R` | jambe, jambière, pied |
   | 15 | `weapon` | `hand_R` | glaive, trident |
   | 16 | `offhand` | `hand_L` | bouclier rond, scutum, filet roulé |

   - Les 4 combattants ont les 17 os. Un os sans pièce est permis : `root` toujours, `offhand` pour le rétiaire.
   - Les pieds suivent les tibias. Le pivot d'un os est l'articulation ; celui d'un os de prise est le centre de la poignée. Les positions viennent des proportions de la bible (art-director).
   - **Masques** : haut du corps = `spine`, `chest`, `head`, bras, mains, `weapon`, `offhand` ; bas du corps = `hips`, cuisses, tibias. `root` suit l'action quand elle déplace le corps (roulade, fente, chute), sinon la locomotion.
2. **Axes.**
   - **Repère du personnage** = repère de l'objet racine de l'acteur dans Three.js : +X vers sa droite, +Y vers le haut, −Z vers l'avant. Le cap se pose par `racine.rotation.y = heading` ; un cap de 0 regarde le nord (−Z) et le cap vers une cible (dx, dz) vaut `atan2(−dx, −dz)` (code du modèle).
   - **Blender** : Z en haut, le personnage regarde −Y (vue de face), sa gauche est en +X, son origine est au sol entre les pieds.
   - **GLB** (vérifié) : avant en +Z, gauche en +X, comme le veut la norme glTF.
   - **Intégration** : `src/view/models.ts` place la scène du GLB sous un pivot tourné de π autour de Y, une seule fois au chargement. L'avant passe alors en −Z et la droite en +X : le GLB suit le repère du personnage. Le squelette de secours en `Group` (M1) est construit directement dans le repère du personnage, sans pivot.
3. **Pose de repos (pose de liaison dans Blender).**
   - Debout, jambes tendues et parallèles, pieds sous les hanches ; buste et tête droits, regard vers l'avant.
   - Bras tendus, écartés de **45°** du corps dans le plan frontal (à mi-chemin entre le long du corps et l'horizontale), paumes vers le bas, coudes et poignets droits.
   - Glaive et trident : poignée dans la main droite, lame ou dents vers l'avant, à l'horizontale. Bouclier et scutum : plan vertical, face extérieure vers l'avant, devant la main gauche. Filet roulé : dans la main gauche.
   - Au repos, les os de prise ont la même orientation que leur main.
4. **Blender livre des pièces rigides.**
   - Chaque pièce est liée à un seul os avec un poids de 1,0. Les pièces sont jointes en un seul maillage par personnage, ce qui donne un `SkinnedMesh` par matériau.
   - 2 matériaux au plus : « mat » (peau, tissu, cuir, bois) et « métal » (bronze, fer, or). Leur couleur vient des couleurs par sommet, ce qui fait 2 appels de dessin au plus par personnage et par passe. Les variantes de couleur (vétérans) passent par un 2e jeu de couleurs de sommets, sans 3e matériau (ADR 004).
   - Le GLB ne contient aucun clip d'animation.
   - Des pièces qui se chevauchent cachent les articulations : épaulières, genouillères, manches, ceinture.
5. **La pose est une fonction pure des règles.**
   - `src/game/poses.ts` calcule `poseOf(acteur, temps, out)`. `out` est un `Float32Array(POSE_SIZE)` fourni par l'appelant, avec `POSE_SIZE = 56` :
     - `out[3i]`, `out[3i+1]`, `out[3i+2]` pour l'os n° i (0 à 16 du tableau) : angles x, y, z en radians, ordre d'Euler `'XYZ'`, dans les axes du personnage au repos ;
     - `out[51..53]` : décalage de `root` en mètres (x, y, z), dans le repère du personnage ;
     - `out[54]` : échelle de `weapon`, `out[55]` : échelle de `offhand` (1 = visible, 0 = caché).
   - **Signes** (règle de la main droite, axes du personnage) : x positif bascule le haut d'un os vers l'arrière, donc un buste penché en avant de 10° s'écrit `spine.x = −10` ; y positif tourne l'os vers la gauche du personnage ; z positif penche le haut de l'os vers sa gauche.
   - Les poses-clés sont des données (`data/poses.json`, technical-artist) : angles en degrés, rangés par nom d'os, convertis une seule fois au chargement.
   - La locomotion est un cycle indexé sur la distance parcourue. Les actions (préparation, coup, récupération, blocage, roulade, touché, mort, attaques du boss) mélangent 2 poses-clés avec un amorti. Le haut du corps suit l'action et les jambes gardent la locomotion (masques du point 1).
   - Le filet lancé par le boss est un objet séparé (`net`, piloté par la vue) : pendant son vol, `offhand` est à l'échelle 0.
6. **La vue applique la pose sans allouer.**
   - `src/engine/rig.ts` trouve les 17 os par leur nom une seule fois. Il garde l'orientation de repos de chaque os, locale et dans le repère du personnage.
   - À chaque image, il convertit les angles des axes du personnage vers le repère de chaque os. La même donnée sert donc pour un os Blender, quel que soit son roulis, et pour un `Group` Three.js.
   - Il utilise des `Euler` et des `Quaternion` de travail créés une seule fois, et pose l'échelle des 2 os de prise.
7. **Au M1, le même squelette est fait de `Group`.** Ils portent les mêmes noms et sont habillés de formes en code. Un GLB absent ou cassé (`loadModel()` et son fallback) donne donc toujours un personnage animé.
8. **Pas d'`AnimationMixer` pour les combattants.** Il reste permis pour un décor animé qui n'a aucun lien avec le gameplay.
9. **Le personnage se déplace par son objet racine** (position et cap), jamais par l'os `root`. Les `SkinnedMesh` des combattants ont `frustumCulled = false` : leur sphère englobante n'est calculée qu'une fois, dans la pose de départ.

## Conséquences
- \+ Synchronisation garantie : la pose et la zone de coup lisent la même chronologie. Un test Vitest vérifie qu'à l'image où le coup devient actif, la pose de frappe pèse au moins 0,9.
- \+ Un temps changé dans `config.json` change l'animation sans rien refaire dans Blender.
- \+ Les GLB sont petits, sans clips, et un personnage ne coûte que 2 appels de dessin au plus par passe : environ 40 pour 10 personnages, ombres comprises.
- \+ Les os de prise orientent l'arme sans tordre la main (estoc, glaive vers la visée), cachent le filet lancé, posent l'arme à la mort. La traînée d'arme lit la matrice de `weapon` (base et pointe de la lame à des distances connues).
- \+ Les règles et les poses se testent dans Node, sans WebGL.
- − Le mouvement est plus raide qu'une animation faite à la main : ni mouvement secondaire ni déformation. On compense par des amortis appuyés, du dépassement sur les coups, un écrasement de `root` à l'impact et le game-feel (arrêt sur impact, tremblement).
- − Les poses-clés sont des nombres. Pour qu'on puisse les relire, l'adresse `?posebook=1` (M3) affiche chaque pose-clé de chaque personnage pour une capture, que l'art-director regarde.
- − Le blender-artist doit respecter les noms d'os, la liaison d'une pièce à un seul os, la pose de repos et les 2 matériaux au plus. `npm run blender:build` le vérifie (17 os, skin, couleurs par sommet dans le rapport). Le test `tests/unit/rig-glb.test.ts` (technical-artist) relit chaque GLB de personnage : 1 skin, 17 joints aux noms de `data/rig.json`, `hand_L` en x > 0 et sommets liés à `weapon` en z > 0 dans le GLB (avant en +Z, gauche en +X).
- − Au M1, les personnages faits de `Group` dépassent le budget d'appels de dessin, avec 8 à 12 maillages par personnage. C'est accepté jusqu'au M3, et le budget n'est mesuré qu'à partir des GLB.

## Alternatives rejetées
- **Clips Blender joués par `AnimationMixer`** (proposition de l'art-director) : l'image se désynchronise de la zone de coup dès qu'un temps change. Il faudrait refaire les clips à chaque réglage, ils pèsent plus lourd, et l'équipe n'a pas d'animateur.
- **Animations externes (bibliothèques de mouvements, packs animés)** : licences à vérifier, squelettes incompatibles, style réaliste qui jure avec les proportions exagérées, et même problème de synchronisation.
- **Une hiérarchie de maillages séparés en production** : de 12 à 15 appels de dessin par personnage et par passe, soit environ 240 appels pour 10 personnages, hors budget.
- **15 os sans os de prise** (révision 1 de cet ADR) : rien pour cacher le filet lancé ni poser l'arme sans emporter la main.
- **Os de prise seulement là où ils servent** (16 os pour le rétiaire, bible v1) : deux squelettes et deux tailles de tableau de pose à maintenir, alors qu'un os vide ne coûte rien.
- **Noms de la bible v1** (`pelvis`, `arm_upper_l`…) : l'ADR était déjà la référence du code et des tests ; un seul jeu de noms.
- **IK procédurale complète** : trop complexe pour le gain, vu de dessus en 3/4.
