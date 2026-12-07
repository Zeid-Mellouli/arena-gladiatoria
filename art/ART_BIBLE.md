# Bible graphique : Arena Gladiatoria

| | |
|---|---|
| Auteur | art-director |
| Version | 2 (2026-12-02), M0-03 : incohérences 9, 10, 11, 14 et 18 du plan réglées |
| Style id du moteur | `stylized-pbr` (`data/config.json` → `style`, déjà réglé) |
| Palette | `art/palette.json` (format au §1.7) |
| Sources | `design/BRIEF.md`, `design/GDD.md`, `production/VERDICT.md`, `production/DECISIONS.md`, `tech/adr/001-animation-code-squelette-rigide.md` |

Cette bible fait foi pour tout le visuel du jeu. Quand une valeur change ici, elle change dans la même tâche dans `art/palette.json`. Les valeurs d'ambiance passent dans `data/config.json` → `ambiance` par une copie du bloc `palette.json` → `ambiance`, faite par le **game-designer**, seul rédacteur de `config.json` (PLAN §2).

Arbitrages de `DECISIONS.md` appliqués partout :
- les combattants sont animés par des **poses calculées en code** sur le squelette commun de l'**ADR 001, qui fait foi** pour les noms d'os, leur nombre, les axes et la pose de repos (§2.1, §2.5). Blender livre des pièces rigides liées chacune à un seul os, sans clip de combat. Le §2.6 fixe les poses clés comme référence visuelle ;
- les **budgets de triangles des personnages** sont ceux du technical-director (§2.7) ; décor à **75 000 triangles au plus** ; empereur à **600 triangles** (confirmé) ;
- **2 matériaux par personnage au plus** (`Mat` et `Metal`), sans matériau `Team` : la couleur des vétérans est décrite au §1.6.1 ;
- la **direction du soleil** est celle de l'art-director, exprimée en élévation et azimut (§3.4).

---

## 0. Résumé

Des gladiateurs trapus, aux épaules larges et aux armes surdimensionnées, se battent sur un sable doré dans la lumière rasante d'une fin d'après-midi. Les matières sont douces et les couleurs franches. Il n'y a ni texture peinte ni contour. La caméra plonge à 55° depuis le sud, avec la tribune impériale en haut de l'écran.

| Couche | Choix |
|---|---|
| 1. Direction | Cartoon héroïque. Joueur rond, ennemis anguleux, boss pointu. Fin d'après-midi chaude, ombres bleutées. |
| 2. Géométrie | Low-to-mid poly lissé avec chanfreins, le détail est porté par la silhouette. Environ 6 têtes de haut. Pièces rigides sur le squelette commun de 17 os de l'ADR 001 (15 os du corps + 2 os de prise). |
| 3. Rendu | `stylized-pbr` sans contour, bloom seul. Couleurs posées sur les sommets en 3 paliers, 2 matériaux par personnage, ombres du soleil, ombre de contact, télégraphes orange réservés. |
| 4. Caméra | Perspective avec un angle de vue de 40°, plongée de 55°, distance de 17 m, sans rotation. Le nord est la tribune impériale. On voit environ 22 × 15 m. |

---

## 1. Direction (couche 1)

### 1.1 Intention
- **Cartoon héroïque** : lisible, chaleureux, un peu théâtral. On exagère les formes, pas le détail.
- Le détail vit dans la **silhouette** et les **couleurs de sommets**. Il n'y a jamais de texture peinte ni de carte de normales.
- Mots-clés : sable chaud, pierre claire, rouge impérial, bronze qui accroche la lumière, ombres bleutées, ombres longues.
- La lecture du combat passe avant la beauté du décor. Le décor est un cadre calme, les combattants et les télégraphes sont les seuls éléments forts.

### 1.2 La référence est un type de rendu, on ne copie rien
Le brief cite un jeu commercial comme exemple de qualité. On en retient uniquement des propriétés générales : stylisé cartoon, low-to-mid poly, surfaces douces sans texture peinte, couleurs lisibles, pas de contour noir, proportions exagérées, vue de dessus.

Interdits :
- reprendre, imiter ou décalquer un modèle, une texture, une icône, une interface, un logo ou une silhouette précise d'un jeu existant ;
- toute marque réelle. Aucun texte ni aucune lettre sur les modèles : les bannières et les boucliers portent seulement des motifs géométriques (anneaux, bandes, couronne de laurier) ;
- toute ressource externe sans licence compatible inscrite dans `assets/LICENSES.md`.

### 1.3 Langage de formes

| Qui | Forme dominante | Ce qui la porte | Lecture voulue |
|---|---|---|---|
| Joueur | **rond** | casque en dôme, panache arrondi, bouclier rond, épaulière en anneaux, bouts de membres arrondis | ami, solide, héros |
| Rétiaire | **anguleux et fin** | coudes et genoux pointus, galerus triangulaire à l'épaule gauche, trident à 3 dents, tête nue | vif, dangereux, fragile |
| Murmillon | **anguleux et massif** (rectangle) | scutum rectangulaire, casque à large bord et crête en aileron, épaules carrées | un mur, lent, à contourner |
| Boss | **pointu** (le plus aigu) | casque à 3 pointes, épaulières à pointes, cape rigide au bord dentelé, trident géant | menace maximale |
| Décor | arcs et verticales stables | arcades, colonnes, gradins en marches | cadre calme qui ne concurrence pas les combattants |
| Télégraphes | géométrie pure | bande, disque, anneau | une règle du jeu, pas un décor |

Règle : plus un élément est dangereux, plus il a d'angles aigus. Aucun angle aigu marqué sur le joueur.

### 1.4 Trois paliers de valeur
Chaque famille de couleur a 3 paliers dans `palette.json` :
- **ombre** (`shadow`) : creux, dessous, occlusion, bas du dégradé vertical ;
- **mi-ton** (`mid`) : la couleur posée sur la surface ;
- **lumière** (`light`) : chanfreins usés, arêtes, hauts.

La hiérarchie de la scène, du plus fort au plus calme :
1. **Effets de jeu** (télégraphes, éclair blanc, anneau du joueur) : extrêmes de valeur (blanc, orange saturé, fond assombri). Réservés.
2. **Combattants** : masses en sombre et en mi-ton, accents clairs (métal, peau). Ils se détachent du sable **par la valeur**, sans compter sur la couleur.
3. **Sable** : la plus claire des grandes surfaces, c'est la scène.
4. **Pierre et foule** : mi-ton avec un faible contraste interne, c'est le cadre.
5. **Ombres portées** : bleutées, jamais noires.

Luma des mi-tons (albédo, même formule que `npm run artqa` : 0,2126 R + 0,7152 G + 0,0722 B sur les valeurs sRGB) :

| Famille | Luma du mi-ton | Bande artqa |
|---|---|---|
| Sable (lumière / mi-ton / ombre) | 0,84 / 0,68 / 0,49 | clair / clair / moyen |
| Pierre | 0,61 | moyen |
| Foule | 0,40 à 0,60 | moyen |
| Joueur (bleu) | 0,40 | moyen |
| Rétiaire (brique) | 0,36 | moyen |
| Murmillon (fer / sang-de-bœuf) | 0,29 / 0,22 | sombre |
| Vétérans (zone de camp en noir de suie / garniture en or) | 0,19 / 0,70 | sombre / clair |
| Boss (pourpre) | 0,23 | sombre |
| Bannières | 0,25 | sombre |
| Danger (sur fond assombri) | 0,56 sur environ 0,25 | moyen sur sombre |

À 25 % de saturation, le joueur et le rétiaire ont presque la même valeur, et c'est voulu : ils se distinguent par la forme (rond contre anguleux), par l'anneau du joueur et par le haut du casque en bronze clair.

### 1.5 Couleurs réservées et saturation
- **Orange danger `#ff7a1a`** : télégraphes et éclats d'arme des ennemis seulement. Aucune autre surface ne combine une teinte de 18 à 38° et une saturation TSV au-dessus de 70 %. Pas de flamme, pas de brasero, pas de bannière orange en v1.
- **Blanc pur `#ffffff`** : éclair de coup, bord des télégraphes, éclair d'impact. L'albédo le plus clair d'une surface est `#f2ecdc`.
- **Noir pur** : jamais. L'albédo le plus sombre est `#1a1410` (fond des tunnels derrière les grilles).
- **Bleu saturé et cyan** (teinte de 185 à 215°, saturation au-dessus de 50 %) : joueur seulement (tunique, anneau, traînée, Tourbillon).
- **Pourpre** : le boss, et la bande de toge de l'empereur (même camp, Rome).
- **Foule** : saturation TSV de 40 % au plus.
- **Décor** : saturation de 55 % au plus, sauf les bannières (rouge) et l'or.

### 1.6 Palette par zone et par camp (résumé)

| Zone ou camp | Ombre | Mi-ton | Lumière | Notes |
|---|---|---|---|---|
| Sable | `#9c7a45` | `#d1aa66` | `#f0d59a` | sol de l'arène |
| Pierre | `#6b6158` | `#a89a86` | `#d9ccb4` | murs, gradins, colonnes |
| Pierre sombre | `#3a332d` | `#5a5048` | `#7d7266` | plinthes, intérieur des arches, dallage sud |
| Tunnel | `#1a1410` | `#2a221b` | `#3d3228` | derrière les grilles |
| Bannières | `#6e1519` | `#a8242a` | `#d4483e` | rouge alterné `#8f1d22`, bord or |
| Or (décor) | `#9a7020` | `#e0b040` | `#f6d77a` | métal 0,7 |
| Joueur | `#1d4a80` | `#2f6fb8` | `#5a96d8` | + bronze `#b07a3a`, cuir `#6a4428`, anneau cyan `#6fd6ff` à liseré `#12324d` |
| Rétiaire | `#7a2a1a` | `#b5462e` | `#d9704f` | + fer, cuir, hampe en bois |
| Murmillon | `#45180f` | `#6e2a20` | `#9a4434` | + fer `#4a4a52`, dos en peau |
| Boss | `#3a1850` | `#5b2a7a` | `#8448a8` | + or `#e8b84a`, filet en corde `#c8b08a` |
| Vétérans (rétiaire et murmillon) | `#1f1c1b` | `#34302d` | `#56504a` | noir de suie sur la zone de camp, garniture en or `gold` (§1.6.1) |
| Empereur | toge `#d8d0bc` | bande `#5b2a7a` | laurier `#e0b040` | |
| Foule | 8 couleurs ternes | | | voir `crowd.clothes` |
| Danger | fond `#2a1a10` à 45 % | remplissage `#ff7a1a` à 60 % | bord `#ffffff` | réservé |

Peau : un ton unique (`skin`) pour tous les combattants et l'empereur. Les 3 tons de `skinTones` donnent la variété de la foule. Aucun ton de peau n'est associé à un camp ni à une variante.

#### 1.6.1 Vétérans (GDD n° 17, vague 4)
Les vétérans ne changent que la couleur et les chiffres (GDD §6). Il n'y a **plus de matériau `Team`** : un personnage garde 2 matériaux (`Mat`, `Metal`). **Moyen technique (ADR 004)** : le GLB du rétiaire et celui du murmillon portent un 2e jeu de couleurs de sommets (`COLOR_1`), peint par le script Blender avec les mêmes règles que le premier (§3.3), sur les 2 primitives ; la vue choisit la géométrie de base ou vétéran à l'apparition. Au M1 et au M2 (formes en code), la vue règle `material.color` des formes concernées.

**Noir de suie et or pour tous les vétérans** : la zone de camp passe au noir de suie (`families.veteran` : ombre `#1f1c1b`, mi-ton `#34302d`, lumière `#56504a`) et la garniture de l'armure passe du fer à l'or (`gold`). Règle à apprendre : « noir et or = vétéran » ; le type se lit toujours par la forme.

| Type | Zone de camp → noir de suie | Garniture → or (au lieu du fer) | Ne change jamais |
|---|---|---|---|
| Rétiaire | tunique courte à une épaule (buste, l'épaule gauche porte le galerus), pagne et ceinture de tissu ; normal : brique `#b5462e` | galerus (épaulière gauche) | peau, brassard en cuir, hampe en bois, dents du trident (fer) |
| Murmillon | face avant du scutum (sans le bord ni l'umbo), pagne et ceinture de tissu ; normal : sang-de-bœuf `#6e2a20` | casque (bord et crête), bord et umbo du scutum | peau du dos, baudrier, manica, jambière, glaive (fer) |

- Les 3 paliers suivent les règles du §3.3 : dégradé vertical vers `#1f1c1b`, usure des chanfreins du scutum vers `#56504a` (bois peint), aucune usure sur le tissu ; l'or suit la famille `gold`.
- **Les armes restent en fer** : le reflet orange de l'élan (§2.6.1) se lit sur le fer, et l'or est réservé à l'armure.
- **La peau ne change jamais**, ni le cuir ni le bois (une teinte sur tout le matériau est écartée par l'ADR 004, et refusée au §6.3).
- **Formes simples (M1, M2)** : la capsule du rétiaire et la boîte du scutum prennent `#34302d` ; le casque du murmillon, s'il a une forme à part, passe en or `#e0b040`. La capsule du corps du murmillon ne change pas.
- **Lecture à 25 % de saturation** : rétiaire normal 0,36 contre vétéran 0,19 ; murmillon : scutum 0,22 contre 0,19 (presque pareil), mais casque en fer 0,29 contre or 0,70. Vu de dessus, l'accent clair en haut de la silhouette (casque, galerus) porte la différence, y compris pour les joueurs daltoniens.
- Pourquoi le noir et l'or : ils ne touchent à aucune couleur réservée (bleu du joueur, pourpre du boss, orange du danger) ; le noir se détache du sable par la valeur (0,19 contre 0,68) ; l'or (teinte 42°) reste hors de la zone réservée à l'orange (18 à 38°).

### 1.7 Format de `art/palette.json`
JSON simple, aucun code ne le lit encore. Il peut être importé tel quel (import JSON de Vite), par exemple pour les formes du M1 et les effets.
- `families.<nom>` : `shadow`, `mid`, `light` (hexadécimal sRGB), `rough`, `metal` (PBR de la famille), parfois `alt`. La famille `veteran` est la couleur des vétérans (§1.6.1).
- `skinTones` : 3 tons de peau (ombre, mi-ton, lumière) pour la foule.
- `factions.<camp>` : `main` (3 paliers), `zone` (où `main` est posé) et des renvois à une famille par son nom (`"trim": "bronze"`). Il contient aussi les couleurs de traînée, d'anneau, du Tourbillon (`player.special`) et les `variants` (`veteran` : `main` renvoie à la famille `veteran`, posée sur la même zone que `main` ; `trim` = `gold` remplace le fer sur `trimZone`). L'ADR 004 lit ses couleurs ici.
- `danger`, `feedback` : couleurs, opacités et intensités des effets, dont le reflet des élans (§2.6.1).
- `crowd` : saturation maximale et couleurs de vêtements.
- `ui` : couleurs de l'interface de `design/UX.md` §1.3, validées par l'art-director (dont la barre du Champion `#a066c8`, pourpre du boss éclairci, à bordure or `#e8b84a`). L'orange `#ff7a1a` n'y figure pas et n'y entre jamais (GDD §10.3).
- **`ambiance`** : le bloc **à recopier tel quel** dans `data/config.json` → `ambiance` (game-designer, M0-10). Clés de TECH §12 : `sun` (`color`, `intensity`, `elevationDeg`, `azimuthDeg`), `hemi` (`sky` = haut, `ground` = bas, `intensity`), `sky` (`top`, `bottom`), `fog` (`near`, `far`). Il ne contient aucune clé `$doc`, pour être copié sans retouche. `config.json` → `ambiance` doit toujours lui être égal. Les clés techniques `ambiance.shadow` (`center`, `halfSize`) n'y sont pas : elles viennent de l'ADR 005 (technical-director), et le game-designer les ajoute à côté.
- `lighting` : le reste de l'ambiance, que le moteur ne lit pas dans `config.json` (exposition, environnement, carte d'ombre, bloom, contour : valeurs du preset `stylized-pbr`), plus la convention du soleil et l'offset de vérification (§3.4). Rien n'y est en double avec `ambiance`.
- Les clés `$doc` sont des commentaires.

---

## 2. Géométrie (couche 2)

### 2.1 Unités et axes
- 1 unité = 1 m. Three.js : Y en haut, **nord = −Z** (haut de l'écran), est = +X. Blender : Z en haut, nord = +Y. L'export glTF standard (+Y en haut) convertit Blender (x, y, z) en Three.js (x, z, −y).
- Les objets reposent au sol, origine en bas et au centre (`origin_to_bottom`). Pour un personnage, l'origine est entre les pieds.
- **Repère du personnage (ADR 001, fait foi)** : +X vers **sa droite**, +Y vers le haut, **−Z vers l'avant**, dans Three.js. Un cap de 0 regarde vers −Z (le nord), comme le monde (TECH §4). Sa gauche est donc en −X.
- **Dans Blender** : Z en haut, le personnage **regarde −Y** (vue de face), **sa gauche est en +X**, son origine est au sol entre les pieds.
- **Dans le GLB** (vérifié par le technical-director le 2026-12-02) : avant en +Z, gauche en +X, comme le veut la norme glTF. `src/view/models.ts` pose le GLB sous un pivot tourné de π autour de Y, une fois au chargement : l'avant passe en −Z et la droite en +X, le repère du personnage. Le squelette de secours en `Group` (M1) est construit directement dans le repère du personnage.
- Les angles du §2.6 décrivent le corps (« penché en avant de 10° », « épaule avancée de 30° »). Dans `data/poses.json`, les signes suivent l'ADR 001 (règle de la main droite, axes du personnage) : un buste penché en avant de 10° s'écrit `spine.x = −10` ; y positif tourne l'os vers la gauche du personnage ; z positif penche le haut de l'os vers sa gauche.

### 2.2 Proportions

| | Joueur | Rétiaire | Murmillon | Boss |
|---|---|---|---|---|
| Hauteur au sommet du casque (ou de la tête) | 1,90 m | 1,80 m | 2,10 m | 2,50 m |
| Ornement au-dessus | panache arrondi +0,10 m | aucun (tête nue) | crête en aileron +0,18 m | 3 pointes +0,25 m |
| Hauteur en têtes | 6 | 6 | 6 | 6,5 (tête plus petite, corps plus imposant) |
| Hauteur d'une tête | 0,32 m | 0,30 m | 0,35 m | 0,38 m |
| Largeur d'épaules hors tout | 3 têtes = 0,95 m | 2,5 têtes = 0,75 m | 3,5 têtes = 1,22 m | 3,5 têtes = 1,35 m (pointes d'épaulières : 1,60 m) |
| Entrejambe | 0,90 m | 0,88 m | 0,95 m (jambes courtes) | 1,20 m |
| Mains et pieds | ×1,4 (main 0,26 m, pied 0,36 m) | ×1,4 | ×1,4 | ×1,4 |
| Arme principale | glaive 0,90 m (×1,4), lame 0,65 × 0,09 m | trident 2,00 m (×1,3), dents de 0,35 m | glaive 1,00 m (×1,5) | trident 2,60 m (×1,4), dents de 0,50 m |
| Arme secondaire | bouclier rond Ø 0,75 m (×1,3), épaisseur 0,06 m | galerus 0,30 × 0,25 m à l'épaule gauche | scutum 1,25 × 0,80 m (×1,3), courbé | filet Ø 1,60 m (roulé : 0,50 × 0,20 m) |

Le « × » est l'exagération par rapport à la taille réelle. La règle « épaules larges, armes un peu grosses » du brief est tenue par ces valeurs.

### 2.3 Tailles du décor (cadre visuel ; mesures exactes : level-designer, `data/levels/arena.json`)
- **Sable** : ellipse de 30 m (est-ouest) × 22 m (nord-sud), dont 2 m de bord non jouable. La zone jouable est une ellipse de 26 × 18 m, soit environ 1,2 écran dans chaque sens.
- **Mur du podium** : 3 m de haut partout (le mur sud ne dépasse jamais 3 m), 1 m d'épaisseur, plinthe sombre de 0,4 m, chaperon clair de 0,3 m. Il est fait de modules droits de 2 m.
- **Portes** : **3 grilles** (`arena.json`) : est (15 ; 0), ouest (−15 ; 0) et nord (0 ; −11), sous la tribune, réservée au boss ; **aucune au sud** (DECISIONS). Les budgets du §2.7 comptent ces 3 portes ; une porte de plus coûterait 850 triangles. Chaque porte est une tour de 3,6 m de haut avec une ouverture de 2,6 × 2,9 m (le boss mesure 2,75 m avec ses pointes). Derrière la grille, il n'y a qu'un tunnel sombre.
- **Gradins** : au nord, à l'est et à l'ouest (270° centrés sur le nord), rien au sud. Ils commencent sur le podium (à 3 m) et comptent 6 rangées de 0,45 m de haut sur 0,85 m de profondeur. Un mur arrière à arcades de 2,5 m les ferme ; ses arcades sont **aveugles** (fond `stoneDark`), on ne voit jamais le vide à travers. Ils finissent par une tour au sud-est et au sud-ouest.
- **Tribune impériale** : au centre du côté nord, sur le podium. C'est un balcon avancé de 1,5 m au-dessus du sable non jouable, avec 4 colonnes, un dais rouge et or et un trône. Le plancher est à 3,2 m, la tête de l'empereur à environ 4,6 m.
- **Colonnes dans l'arène** (si le level-designer en place, 4 au plus) : colonnes tronquées Ø 0,8 m, de 1,2 à 2 m de haut. Une colonne haute cacherait les combattants derrière elle (à 55°, un objet de 4 m masque 2,8 m de sol).
- **Bannières** : 1,2 × 2,2 m accrochées au mur du podium (nord, est, ouest) tous les 6 à 8 m. Deux grandes bannières de 1,6 × 3,5 m encadrent la tribune.
- **Au-delà du mur sud** : un dallage de pierre sombre sur 6 m. Il n'y a rien d'autre, la caméra n'en voit qu'une bande.

### 2.4 Construction : low-to-mid poly lissé

| Élément | Segments | Chanfrein | Lissage |
|---|---|---|---|
| Membres, buste | cylindres effilés ou boîtes à 8 côtés | 1,5 cm et 1 segment sur l'armure, aucun sur la peau | lisse, arêtes vives au-delà de 40° |
| Têtes, casques | sphère 12 × 8 | 1 cm | lisse |
| Bouclier rond | 20 côtés | bord de 1,5 cm, 2 segments | lisse |
| Lames | section en losange à 4 côtés | 0,8 cm | arêtes vives |
| Hampes (trident) | 6 côtés | aucun | lisse |
| Blocs de pierre, marches | boîtes | 4 cm, 1 segment | arêtes vives par bloc |
| Colonnes | 12 côtés | 3 cm sur la base et le chapiteau | lisse |
| Grilles | barres à 4 côtés | 1 cm | arêtes vives |
| Spectateurs | 6 côtés au plus | aucun | plat |

- **Détail minimal modélisé : 8 cm** (environ 7 px à 1080p, voir §4.2). En dessous, on passe par la couleur des sommets, ou on ne fait rien.
- Le détail va d'abord **sur les dessus** : casques, épaules, bords de bouclier, chaperons de mur. À 55°, une face horizontale est vue à 82 % de sa taille et une face verticale à 57 %.
- Pas de sculpture, pas de carte de normales, pas d'UV utiles (aucune texture). On exporte sans UV.

### 2.5 Squelette commun (ADR 001, qui fait foi)

Un seul squelette de **17 os** pour les 4 combattants : les 15 os du corps et **2 os de prise** (ADR 001 révision 2, contrat entre Blender, `data/rig.json` et le tableau de pose, dans cet ordre). Les noms et la hiérarchie sont identiques, les positions suivent les proportions de chacun. Les noms n'utilisent que des lettres, des chiffres et le tiret bas (`_L` / `_R` = côté du personnage), **jamais de point** : le GLTFLoader de three 0.187 retire les points des noms de nœuds (`upperArm.L` deviendrait `upperArmL`, DECISIONS).

Pivots donnés pour le joueur (1,9 m) dans la pose de repos, dans le repère du personnage (§2.1 : x vers sa droite, h = hauteur au-dessus du sol). Dans Blender, le signe de x s'inverse (sa gauche est en +X). Les positions et les pièces liées relèvent de l'art-director (ADR 001).

| # | Os | Parent | Pivot (joueur, au repos) | Pièces liées |
|---|---|---|---|---|
| 0 | `root` | — | au sol, entre les pieds | **aucune** (rebond, fente, roulade, chute, Tourbillon ; le déplacement passe par l'objet racine, jamais par cet os) |
| 1 | `hips` | `root` | h 0,95 | bassin, pagne, ceinture basse, jupe à lames (boss) |
| 2 | `spine` | `hips` | h 1,08 | ventre, large ceinture |
| 3 | `chest` | `spine` | h 1,28 | buste, tunique, épaulières fixes, galerus, cape (boss) |
| 4 | `head` | `chest` | h 1,55 (base du cou) | cou, tête, casque, crête, panache |
| 5 | `upperArm_L` | `chest` | épaule gauche (x −0,30, h 1,48) | bras haut gauche |
| 6 | `foreArm_L` | `upperArm_L` | coude gauche (x −0,53, h 1,25) | avant-bras, brassard |
| 7 | `hand_L` | `foreArm_L` | poignet gauche (x −0,71, h 1,07) | main gauche |
| 8 | `upperArm_R` | `chest` | épaule droite (x +0,30, h 1,48) | bras haut droit, épaulière en anneaux (joueur), manica haute (murmillon) |
| 9 | `foreArm_R` | `upperArm_R` | coude droit (x +0,53, h 1,25) | avant-bras, manica basse (murmillon) |
| 10 | `hand_R` | `foreArm_R` | poignet droit (x +0,71, h 1,07) | main droite |
| 11 | `thigh_L` | `hips` | hanche gauche (x −0,12, h 0,90) | cuisse |
| 12 | `shin_L` | `thigh_L` | genou gauche (h 0,48) | jambe, jambière, pied |
| 13 | `thigh_R` | `hips` | hanche droite (x +0,12, h 0,90) | cuisse |
| 14 | `shin_R` | `thigh_R` | genou droit (h 0,48) | jambe, jambière, pied |
| 15 | `weapon` | `hand_R` | centre de la poignée, au centre du poing (0,09 m au-delà du poignet droit, dans l'axe de la main) | **glaive, trident** |
| 16 | `offhand` | `hand_L` | centre de la poignée, au centre du poing gauche | **bouclier rond, scutum, filet roulé** (rien pour le rétiaire : un os sans pièce est permis) |

- Les coudes et les poignets sont placés dans la pose de repos (bras à 45° du corps, bras haut de 0,32 m, avant-bras de 0,26 m). Pour les autres personnages, on garde les rapports du §2.2.
- Les pieds suivent les tibias (`shin_*`) : à cette caméra, une rotation du pied ne se voit pas.
- **Os de prise** : ils orientent l'arme sans tordre la main (estoc, glaive vers la visée), cachent le filet lancé (échelle 0 de `offhand` pendant son vol, ADR 001) et posent l'arme ou le bouclier à la défaite. La traînée d'arme lit la matrice de `weapon` : distances ci-dessous.

| Arme (liée à `weapon`) | Prise (pivot) | Base de la lame ou des dents, depuis le pivot | Pointe, depuis le pivot |
|---|---|---|---|
| Glaive du joueur (0,90 m, lame 0,65 m) | à 0,10 m du pommeau | 0,15 m | 0,80 m |
| Glaive du murmillon (1,00 m, lame 0,72 m) | à 0,11 m du pommeau | 0,17 m | 0,89 m |
| Trident du rétiaire (2,00 m, dents 0,35 m) | au tiers de la hampe depuis le talon (0,67 m) | 0,98 m | 1,33 m |
| Trident du boss (2,60 m, dents 0,50 m) | à 0,87 m du talon | 1,23 m | 1,73 m |

Bouclier rond, scutum : poignée derrière l'umbo, au centre de la pièce ; la face extérieure est à 0,06 m devant le poing. Filet roulé : tenu en son milieu.
- **Armes tenues à deux mains** (trident du rétiaire, estoc et Colère de Neptune du boss) : le trident reste lié à `weapon`, et la pose place la main gauche sur la hampe. À l'angle du jeu, un écart de 5 cm au plus entre la main gauche et la hampe est toléré ; au-delà, la planche de poses est refusée (§6.2 B).

**Règle « une pièce rigide = un os »** :
1. Une pièce est un îlot de maillage lié à **un seul os, avec un poids de 1,0** sur tous ses sommets. Aucune pièce ne traverse une articulation. Une pièce qui couvre deux segments (la manica du murmillon) est coupée en deux pièces, une par os.
2. Les pièces se chevauchent de 3 à 5 cm aux articulations. Leurs bouts sont arrondis (calotte), pour qu'une rotation (coude et genou jusqu'à 130°, épaule jusqu'à 90°) n'ouvre aucun trou visible depuis la caméra du jeu.
3. L'armure cache les jointures : épaulière, brassard, ceinture, pagne, jambière.
4. Un personnage est **un seul maillage avec une seule skin**, et **2 matériaux au plus** (`Mat`, `Metal`), variantes comprises (§1.6.1, §3.2).
5. **Pose de repos = pose de liaison dans Blender (ADR 001)** : debout, jambes tendues et parallèles, pieds sous les hanches, buste et tête droits, regard vers l'avant ; **bras tendus, écartés de 45° du corps dans le plan frontal** (à mi-chemin entre le long du corps et l'horizontale), paumes vers le bas, coudes et poignets droits ; face vers l'avant (−Z dans Three.js, −Y dans Blender, §2.1). Dans cette pose :
   - glaive et trident : poignée dans la main droite, lame ou dents **vers l'avant, à l'horizontale** (prise du tableau ci-dessus) ;
   - bouclier rond et scutum : **plan vertical, face extérieure vers l'avant, devant la main gauche** ;
   - filet roulé : dans la main gauche ;
   - les os de prise ont la même orientation que leur main.
6. Il n'y a aucun clip d'animation de combat dans les GLB (`DECISIONS.md`). Au M1, le même squelette est fait de `Group` Three.js portant les mêmes noms : le code des poses sert au M1 comme au M3.

### 2.6 Poses clés : référence visuelle

Les poses sont calculées en code à partir de l'état de combat. Ce tableau fixe ce que je dois **voir** sur les captures à l'angle du jeu. Les angles sont indicatifs (±10°) et décrivent le corps : flexion vers l'avant, torsion du buste par rapport au bassin. Leurs signes dans `data/poses.json` suivent l'ADR 001 (§2.1 : penché en avant de 10° = `spine.x = −10`).

Principes de rythme :
- anticipation lente (le mouvement accélère), frappe très rapide (la pose extrême est atteinte en 2 à 4 images à 60 Hz), récupération lente ;
- chaque pose extrême est tenue au moins 3 images ;
- l'élan d'un ennemi normal dure **au moins 0,5 s** (GDD §6 et critère 3 du §13 : rétiaire 0,6 s, murmillon 0,8 s) ; sa lecture à l'image est fixée au §2.6.1. Le télégraphe du boss dure au moins 0,8 s (`DECISIONS.md`) ;
- **pas de course ni de saut** (GDD, CD-10) : le joueur a une seule allure de marche (5 m/s).

**Joueur** (glaive à droite, bouclier rond à gauche)

| Pose | Lecture voulue depuis la caméra | Buste et tête | Bras du glaive (droit) | Bras du bouclier (gauche) | Bassin et jambes | Effet lié |
|---|---|---|---|---|---|---|
| Garde | disque du bouclier devant, lame à droite pointée vers l'avant | penché en avant de 10°, torsion de 15° vers la droite | épaule avancée de 30°, coude à 70°, lame vers l'avant relevée de 15° | épaule avancée de 45°, coude à 90°, bouclier face à la visée à 0,3 m de la poitrine | pied gauche devant, écart de 0,45 m, genoux à 15° | anneau cyan |
| Marche (cycle, une seule allure) | le haut du corps reste en garde | rebond de 4 cm deux fois par cycle | balancier de ±15° | fixe (garde) | cuisses à ±30°, genoux de 0 à 45° | aucun |
| Préparation | le corps se charge, la lame passe derrière l'épaule | torsion de 45° vers l'arrière droit, penché en arrière de 5° | épaule reculée de 60° et levée de 40°, coude à 100°, lame vers l'arrière | bouclier écarté vers l'avant gauche (épaule à 60°) | poids sur la jambe arrière, genou arrière à 25° | — |
| Coup (extrême) | la lame est dans l'axe de visée, le corps en fente | torsion de 30° vers l'avant gauche | bras tendu, épaule avancée de 85°, coude à 10°, lame horizontale | bouclier ramené contre le flanc | fente : genou avant à 35°, jambe arrière tendue, `root` avancé de 0,3 m | traînée d'arme |
| Récupération | lame basse, garde ouverte : vulnérable | torsion revenue à 10°, penché en avant de 15° | lame pointée vers le sol, 30° devant | bouclier encore écarté (épaule à 30°) | genoux à 20° | — |
| Blocage | bouclier plein face devant le casque, silhouette plus basse et compacte | penché en avant de 15°, tête rentrée de 10° | glaive replié contre la hanche, lame vers l'arrière | épaule avancée de 75°, coude à 100°, bord du bouclier à hauteur des yeux | genoux à 30° (la silhouette perd 0,12 m) | étincelles quand un coup est paré |
| Roulade | une boule qui file | groupé, tête rentrée | bras serrés, lame le long du corps | bouclier collé au flanc | hanches à 110°, genoux à 130°. `root` fait un tour complet autour de l'axe gauche-droite, centre à 0,5 m du sol | poussière au départ et à l'arrivée |
| Touché | recul net | buste rejeté en arrière de 20° et tourné de 15° à l'opposé du coup, tête en arrière de 15° | bras écarté de 30° | bouclier écarté de 30° | `root` recule de 0,25 m | éclair blanc |
| Étourdi (coup reçu 0,25 s, garde brisée 0,8 s) | sonné, garde tombée | tête baissée de 20°, balancement du buste de ±5° à 3 Hz | glaive pointé vers le sol | bouclier tombé le long du corps | genoux à 20° | aucun |
| Pris au filet (1,5 s) | entravé, mais peut encore bloquer | buste penché de 20°, épaules rentrées | bras collé au corps | libre : la pose de blocage reste possible | genoux à 25°, pieds fixes | le filet (pièce rigide) repose sur la tête et les épaules |
| Défaite (vie à 0) | genou à terre, vaincu | buste penché de 25°, tête basse | glaive planté dans le sable, la main dessus | bouclier posé à plat à côté du genou | genou droit au sol, jambe gauche pliée à 90° devant, en 0,5 s | poussière au contact du genou ; l'empereur baisse le pouce |
| **Tourbillon** (E, 0,5 s, GDD §5.5) | une toupie de 3 m de rayon, glaive tendu | buste bas (flexion de 10°), torsion nulle | bras tendu à l'horizontale vers la droite, coude à 0°, lame dans l'axe du bras | bras tendu vers la gauche, bouclier en avant | genoux à 30° ; `root` fait **un tour complet autour de l'axe vertical** (360° en 0,5 s, rapide au départ, amorti sur les 0,1 s finales) | traînée et anneau au sol cyan (§3.7), jamais orange |

Combo de 3 coups (GDD §5.2) : coup 1 = taille de droite à gauche, coup 2 = revers de gauche à droite, coup 3 (coup final) = l'estoc en fente décrit à la ligne « Coup (extrême) », avec une préparation plus marquée (0,18 s). Les préparations des coups 1 et 2 ne durent que 0,10 s : la pose « Préparation » est alors atteinte à moitié.

**Rétiaire** (trident à deux mains, pas de bouclier, ne bloque pas)

| Pose | Lecture voulue | Description |
|---|---|---|
| Garde | garde basse et mobile | trident tenu bas à deux mains, dents en avant à hauteur de hanche, buste penché de 20°, jambes écartées de 0,55 m |
| Élan (estoc, 0,6 s) | le trident recule, il va piquer | trident ramené de 0,5 m vers l'arrière, buste reculé avec une torsion de 30°, poids sur la jambe arrière. **Reflet orange sur les dents**, en 2 temps (§2.6.1). |
| Coup | une ligne droite vers la cible | trident projeté de 0,8 m vers l'avant, bras tendus, longue fente (`root` +0,4 m), traînée |
| Récupération | ouvert | dents vers le sol, buste penché de 30° |
| Touché | léger, il vole | recul de 0,4 m, plus ample que les autres |
| Mort | — | tombe sur le côté, trident à côté |

**Murmillon** (glaive et scutum, bloque de face)

| Pose | Lecture voulue | Description |
|---|---|---|
| Garde = blocage permanent | un mur sombre qui fait face, un dos clair | le scutum couvre du genou au menton. Le glaive dépasse à droite du bouclier, pointe en avant. La crête du casque est visible au-dessus du bord. Le dos (peau, ceinture) reste bien visible quand on le contourne. |
| Élan (grand coup en arc, 0,8 s) | la lame monte au-dessus du casque, le mur s'ouvre | glaive levé au-dessus de l'épaule droite, pointe vers l'arrière, scutum abaissé de 0,2 m : la poitrine claire apparaît au-dessus du bord. **Reflet orange sur la lame**, en 2 temps (§2.6.1). |
| Coup | abattu en arc | glaive abattu en diagonale, de l'épaule droite vers la hanche gauche, en balayant l'arc de 100° devant lui ; buste plié de 30° |
| Récupération (1,2 s, bouclier baissé) | ouverture visible : on peut frapper de face | lame basse, scutum écarté de 25° vers la gauche et baissé de 0,3 m |
| Étourdi (1,0 s) | sonné, le mur est tombé | scutum tombé le long du corps, tête baissée, balancement de ±5° |
| Coup bloqué par le scutum | « bloqué », pas « touché » | le scutum recule de 5 cm, étincelles, **pas** d'éclair blanc |
| Touché (de dos ou de côté) | lourd | recul de 0,15 m, éclair blanc |
| Mort | — | tombe à genoux puis en avant, scutum à plat |

**Boss, Champion de Rome** (trident à droite, filet à gauche)

| Pose | Lecture voulue | Description |
|---|---|---|
| Garde | arrogant, immobile | trident vertical dans la main droite, dents en haut, filet roulé dans la main gauche, buste droit, menton levé, cape au dos |
| A. Estoc (télégraphe en bande) : élan | il se ramasse pour charger | trident à deux mains à hauteur de hanche, ramené de 0,8 m vers l'arrière, torsion de 40°, genou arrière à 30°, cape ouverte |
| A. Frappe et récupération | ligne longue | projection vers l'avant et un pas de 1 m dans la bande, puis dents plantées dans le sable pendant 0,5 s (ouverture) |
| B. Filet (télégraphe en disque sur le joueur) : élan | un cercle qui tourne au-dessus de lui | bras gauche levé au-dessus de la tête, filet ouvert (disque Ø 1,6 m) qui tourne au-dessus du casque (1,5 tour/s), buste cambré, trident tenu bas |
| B. Lancer | le filet part vers le disque | le bras s'abat vers la cible, le filet (projectile rigide) vole et se pose sur le disque |
| C. Colère de Neptune (télégraphe en anneau) : élan | il lève tout au-dessus de sa tête | trident levé à deux mains au-dessus de la tête, dents vers le bas, corps cambré en arrière, `root` +0,15 m (sur la pointe des pieds) |
| C. Impact | onde autour de lui | trident planté devant lui, genoux à 40°, onde de sable en anneau |
| Rugissement (phase 2, 1,5 s) | il appelle la foule | buste cambré, bras écartés à l'horizontale, trident levé dans la main droite, tête en arrière ; aucune forme au sol |
| Touché | rien ne l'arrête | recul de 0,1 m, pas d'interruption, éclair blanc |
| Défaite (victoire du joueur) | il s'agenouille | genou droit à terre en 0,5 s, trident planté, tête basse ; l'empereur lève le pouce. Les ennemis restants s'agenouillent aussi (GDD §10.1) |

**Empereur et foule**
- Empereur : assis derrière la balustrade de la tribune, qui cache ses jambes, les mains sur les accoudoirs. À la fin de la partie, il **se lève** (le corps monte de 0,35 m en 0,5 s, par simple translation, la balustrade cache le reste) puis tend le bras droit en 0,6 s : **victoire** = bras à la verticale, poing fermé, pouce vers le haut ; **défaite** = bras tendu à l'horizontale vers l'arène, pouce vers le bas. Le geste est tenu 2 s au moins (GDD §10.1), jusqu'à l'écran de fin.
- Foule : chaque copie a sa propre phase (graine) et rebondit de 0 à 8 cm selon la jauge de foule. La variante C lève les bras au-dessus de 60 % de jauge. À la fin de chaque vague, tout le monde lève les bras pendant 2,5 s (applaudissements de l'intermède, GDD §7).

#### 2.6.1 Élan des ennemis normaux : lecture à l'image (GDD §6, CD-03)
Les ennemis normaux n'ont pas de forme au sol : la pose, le reflet orange de l'arme et le souffle (son) portent seuls l'annonce. Tout part **à la même image**, celle où l'état d'élan commence.

| Moment (élan ≥ 0,5 s : rétiaire 0,6 s, murmillon 0,8 s) | Ce qui se voit | Lecture voulue |
|---|---|---|
| Début de l'élan | la pose quitte la garde ; reflet orange `#ff7a1a` sur l'arme (dents du trident, lame du glaive) à l'intensité `danger.glintEmissive` = 1,0, **sans halo** ; le souffle démarre | « il va frapper » |
| De 0 à 60 % de l'élan | la pose d'élan monte en accélérant (anticipation) ; la pointe de l'arme se déplace d'au moins 0,5 m (environ 43 px à 1080p) | la silhouette change, même à 25 % de saturation |
| De 60 % à 0,25 s avant le coup | la pose d'élan extrême est tenue | « c'est chargé » |
| **0,25 s avant le coup** | le reflet passe en 2 images à `danger.glintEmissivePeak` = 3,5, assez pour dépasser le seuil du bloom (halo orange) ; pour le rétiaire, c'est aussi l'instant où sa direction se fige (`trackUntil`) | « maintenant, et la direction ne bougera plus » : dernier moment pour rouler ou bloquer |
| Coup | pose de frappe atteinte en 2 à 4 images, reflet éteint, traînée `#fff1e0` | |
| Récupération | arme basse, aucune émission ; murmillon : scutum baissé | « à toi de punir » |

- Pourquoi 3,5 : le seuil du bloom (1,1) porte sur la luminance linéaire. Celle de `#ff7a1a` vaut environ 0,35 par unité d'émission : 1,0 donne un orange franc sans halo, 3,5 donne environ 1,23, donc un halo léger avec la force de 0,25. Le graphics-programmer ajuste ces deux valeurs sur capture, sans changer la règle « orange sans halo, puis halo ».
- Les 0,25 s finales valent pour le murmillon comme pour le rétiaire. Si le game-designer veut une clé à part (en plus de `trackUntil`), il la crée dans sa fiche ; la valeur visuelle reste 0,25 s.
- Le reflet ne touche que la partie métallique de l'arme (dents, lame) : jamais le casque, la hampe, le bouclier ni le corps. Avec 2 matériaux par personnage, une émission sur tout le matériau `Metal` allumerait aussi le casque et le bord du scutum : c'est refusé. Moyen tranché par le technical-director (TECH §5, §9) : une **pièce d'éclat**, copie des triangles métal liés à l'os `weapon`, émissive orange, visible seulement pendant l'élan, pour le rétiaire et le murmillon seulement (le boss a ses télégraphes) : 2 appels de dessin au plus, puisque 2 ennemis au plus attaquent, et rien à modifier dans les matériaux. Au M1, l'arme est une forme à part : son matériau porte le reflet.

### 2.7 Budgets

**Personnages** (valeurs du technical-director, `DECISIONS.md`)

| Asset | Triangles max | Matériaux | Os | Poids GLB max |
|---|---|---|---|---|
| Joueur | 3 000 | 2 (`Mat`, `Metal`) | 17 | 200 ko |
| Rétiaire | 2 500 | 2 (`Mat`, `Metal`), vétéran compris (`COLOR_1`) | 17 (`offhand` vide) | 160 ko + 30 ko |
| Murmillon | 3 000 | 2 (`Mat`, `Metal`), vétéran compris (`COLOR_1`) | 17 | 200 ko + 30 ko |
| Boss | 4 500 | 2 (`Mat`, `Metal`) | 17 | 280 ko |
| Spectateur (3 variantes) | 80 chacun, 800 copies au plus | 1 | aucun (instances) | 10 ko |
| Empereur | **600** (confirmé, DECISIONS) | 1 | aucun (bras = maillage séparé) | 40 ko |
| Filet lancé | 150 | 1 | aucun | 10 ko |

**Décor** (budgets de l'art-director, **plafond de 75 000 triangles** pour tout le décor, DECISIONS)

Le total prévu ci-dessous (≈ 34 750) laisse une marge d'environ 40 000 triangles sous le plafond. Cette marge couvre les erreurs d'estimation et les portes en plus ; ce n'est pas un budget à dépenser. Toute hausse d'un module passe par moi, et le total du décor ne dépasse jamais 75 000.

| Asset | Triangles × copies | Total |
|---|---|---|
| Sol de sable (en code, couleurs de sommets) | 6 000 × 1 | 6 000 |
| Mur du podium, module de 2 m | 180 × 42 | 7 560 |
| Porte (tour + arche) | 700 × 3 | 2 100 |
| Grille levante | 150 × 3 | 450 |
| Gradins, module de 2 m, 6 rangées | 160 × 32 | 5 120 |
| Mur arrière à arcades, module de 2 m | 120 × 32 | 3 840 |
| Tour d'extrémité des gradins | 600 × 2 | 1 200 |
| Tribune impériale | 4 000 × 1 | 4 000 |
| Colonne tronquée (si présente) | 400 × 4 | 1 600 |
| Bannière | 60 × 16 | 960 |
| Accessoires M4 facultatifs : râtelier 300 × 2, amphore 120 × 6, bouclier mural 100 × 6 | — | 1 920 |
| **Total décor** | | **≈ 34 750** (plafond 75 000) |

**Effets** (en code) : environ 1 500 triangles au total (télégraphes de 3 couches 400 au plus, anneau 128, ombres de contact 32 × 9, traînées 48 × 3, particules instanciées 128, onde 128, Tourbillon 256).

**Totaux de la scène, pire cas** (8 ennemis dont le boss, joueur près du mur nord, toute la foule) :

| Passe | Contenu | Triangles | Budget |
|---|---|---|---|
| Principale | combattants 28 500 (boss 4 500 + 7 × 3 000 + joueur 3 000), foule 64 000 (800 × 80), empereur 600, décor 34 750, effets 1 500, ciel du moteur 1 000 | **≈ 130 350** | 180 000 |
| Ombres | combattants 28 500, décor qui projette 15 710 (mur, portes, grilles, colonnes, tribune) | ≈ 44 210 | — |
| Toutes passes | principale + ombres + post-traitement | **≈ 174 600** | 300 000 |

**Appels de dessin, pire cas** :

| Poste | Appels |
|---|---|
| Combattants : 9 × (2 matériaux + 2 en passe d'ombre) ; la couleur des vétérans ne coûte aucun appel | 36 |
| Reflet orange des élans : pièce d'éclat liée à `weapon` (TECH §5, §9 ; §2.6.1) | 2 au plus |
| Foule (3 `InstancedMesh`) + empereur (corps, bras) | 5 |
| Décor : 13 en passe principale (modules instanciés, un appel par type et par matériau) + 6 en ombre | 19 |
| Effets | 15 au plus |
| Ciel | 1 |
| Bloom et sortie | ≈ 14 |
| **Total** | **≈ 90 à 92** selon ce décompte (≈ 97 selon les ADR 004 et 005), budget 150, cible 100 |

**Poids des fichiers** : personnages ≈ 840 ko + ≈ 60 ko pour le 2e jeu de couleurs des vétérans (ADR 004), foule + empereur + filet ≈ 80 ko, décor ≈ 450 ko, total **≈ 1,43 Mo pour 1,5 Mo**. La marge est faible : le blender-artist la surveille dans `docs/asset-report.json` au M3. Ce budget interdit un GLB par variante de couleur (§1.6.1).

Avis de l'art-director sur les budgets des personnages : ils **suffisent** pour la qualité promise à cette caméra, où un personnage mesure environ 95 px de haut à 1080p (§4.2). Je ne demande pas d'augmentation. L'empereur à 600 triangles est confirmé (DECISIONS).

---

## 3. Surface et rendu (couche 3)

### 3.1 Moteur
- Préréglage `stylized-pbr` : `MeshStandardMaterial`, tone mapping ACES Filmic, exposition 0,95, environnement à 0,3.
- **Sans contour** (`outline: null`). **Bloom seul** en post-traitement (force 0,25, rayon 0,5, seuil 1,1). Il ne se déclenche qu'au-dessus d'une luminance linéaire de 1,1 (reflet orange des élans dans ses 0,25 s finales, traînées, Tourbillon, pic de l'éclair d'impact, reflets du bronze au soleil). Le sable ne doit pas déclencher le bloom.
- En `stylized-pbr`, `restyleModel` ne modifie pas les GLB : matériaux, rugosité, métal et couleurs se règlent **dans les scripts Blender**. Les formes faites en code passent par `style.material()`.

### 3.2 Matériaux

| Famille | Rugosité | Métal |
|---|---|---|
| Sable | 0,95 | 0 |
| Pierre, pierre sombre, tunnel | 0,9 | 0 |
| Tissu (tunique, toge, bannière, cape), corde | 0,85 à 0,9 | 0 |
| Peau | 0,8 | 0 |
| Cuir | 0,75 | 0 |
| Bois | 0,85 | 0 |
| Bronze | 0,45 | 0,7 |
| Fer | 0,45 | 0,6 |
| Or | 0,4 | 0,7 |

Emplacements de matériaux par modèle (chaque emplacement coûte un appel de dessin, et un de plus en passe d'ombre) :
- **`Mat`** : non métallique, rugosité 0,82, couleur = couleurs de sommets. Il couvre peau, tissu, cuir et bois : à cette distance, des écarts de rugosité de 0,75 à 0,9 ne se voient pas.
- **`Metal`** : rugosité 0,45, métal 0,65, couleur = couleurs de sommets. Il couvre bronze, fer et or, c'est la couleur qui fait la différence.
- **Pas de troisième emplacement** : un personnage a 2 matériaux au plus (DECISIONS), variantes comprises. La couleur des vétérans (§1.6.1) passe par un 2e jeu de couleurs de sommets, `COLOR_1`, sur les 2 primitives (ADR 004) : même programme, mêmes appels de dessin. Le script Blender peint `COLOR_1` sans le brancher sur Base Color. Un GLB par variante reste refusé (budget de 1,5 Mo).
- Décor : `Stone` (0,9) seul. La tribune a en plus un `Metal` pour l'or.
- Éclair de coup : chaque combattant a ses propres instances de matériaux, pour régler l'émission de chacun sans toucher les autres.

### 3.3 Couleurs posées sur les sommets
Pas de texture. Toute la couleur est dans l'attribut de couleur des sommets (`COLOR_0` dans le GLB). Dans Blender, la Base Color du Principled BSDF est branchée directement sur le nœud Color Attribute, sans facteur. L'export ne garde les couleurs que si le matériau les utilise (risque relevé dans `VERDICT.md`).

1. **Base** : le mi-ton de la famille.
2. **Dégradé vertical, plus sombre vers le bas** :
   - personnages : de 55 % de leur hauteur jusqu'aux pieds, la couleur glisse vers le palier ombre (60 % du chemin aux semelles). Au-dessus de 55 %, il n'y a pas d'assombrissement. Le dégradé pose le personnage au sol et amène l'œil vers la tête, les épaules et l'arme ;
   - murs et colonnes : du pied à 1,2 m, glissement de 50 % vers l'ombre.
3. **Usure des arêtes** : les faces des chanfreins passent à 70 % vers le palier lumière, sur le métal, la pierre, le bois et le cuir, jamais sur la peau ni le tissu.
4. **Creux** (dessous de casque, intérieur de bouclier, plis, joints de pierre) : palier ombre.
5. **Ombre de contact du décor**, calculée dans Blender : occlusion ambiante cuite dans les couleurs de sommets (Cycles, distance de 1 m), mélangée à 60 %. Les personnages n'en ont pas entre leurs pièces, puisqu'elles bougent ; seul le dégradé vertical et l'ombre de contact au sol (§3.5) les posent.
6. **Variations de teinte** (rng à graine fixe) :
   - pierre : chaque bloc varie de ±5 % en valeur et de ±4° en teinte. Un bloc sur 6 est tiré de 8 % vers le chaud (ocre) ou vers le froid (gris) ;
   - sable (fait en code) : un bruit de grande échelle (6 m) à ±6 % de valeur et un bruit fin (0,8 m) à ±3 %. Il est plus sombre (25 % vers l'ombre) devant les portes, là où l'on passe, et dans une bande de 1,5 m au pied des murs (40 % vers l'ombre au contact) ;
   - bannières : deux rouges alternés (`#a8242a`, `#8f1d22`), bord or ;
   - foule : une couleur de vêtement par copie, un ton de peau par copie.

Contrôle de l'espace de couleur : à côté d'un cube de référence fait en code avec `style.material('#d1aa66')`, un cube Blender peint en `#d1aa66` doit apparaître identique sur la capture.

### 3.4 Lumière de fin d'après-midi
Les valeurs viennent de `VERDICT.md`. Celles que le moteur lit dans `config.json` sont dans `palette.json` → `ambiance` (bloc copié tel quel par le game-designer) ; les autres sont dans `palette.json` → `lighting`.

| Élément | Valeur | Clé de `ambiance` |
|---|---|---|
| Soleil | `#ffcf96`, intensité 2,4, **élévation 40°** (35° au moins), **azimut −60°** : il vient de l'ouest-nord-ouest (30° au nord de l'ouest), c'est-à-dire du haut-gauche de l'écran | `sun.color`, `sun.intensity`, `sun.elevationDeg`, `sun.azimuthDeg` |
| Effet attendu | Les dessus et les côtés ouest sont éclairés, les faces tournées vers la caméra sont à l'ombre. Les combattants paraissent plus sombres que le sable, ce qui aide la lecture. Les ombres portées sont longues (2,3 m pour le joueur) et partent vers la droite et le bas de l'écran. | — |
| Lumière d'ambiance (hémisphère) | haut (ciel) `#a9c6ea`, bas (sol) `#b08a55`, intensité 0,45. Les ombres sont bleutées, et le dessous reçoit un rebond chaud du sable. | `hemi.sky`, `hemi.ground`, `hemi.intensity` |
| Environnement | `RoomEnvironment` à 0,3 (preset) | — (`lighting.envIntensity`) |
| Ciel | dégradé de `#6f9fd8` (haut) à `#f4c98c` (horizon). **Il n'est pas visible en jeu** (§4.2) : sa couleur d'horizon sert au brouillard. | `sky.top`, `sky.bottom` |
| Brouillard | début **30 m**, fin **120 m**, couleur = horizon du ciel `#f4c98c` (le moteur prend `sky.bottom`). Il ne voile **aucun point visible en jeu** (détail plus bas). | `fog.near`, `fog.far` |
| Exposition | 0,95 (preset) | — (`lighting.exposure`) |

**Convention du soleil (elle fait foi, TECH §7 n° 2 s'y aligne)** :
- `elevationDeg` : hauteur du soleil au-dessus de l'horizon (0 = horizon, 90 = zénith). Valeur : **40**. Jamais sous 35.
- `azimuthDeg` : direction **où se trouve le soleil**, vue depuis le point suivi (d'où vient la lumière, pas où vont les ombres). Elle est mesurée sur le sol **à partir du nord** (−Z dans Three.js, haut de l'écran), **positive vers l'est** (+X, droite de l'écran) : sens des aiguilles d'une montre, vu de dessus comme à l'écran. 0 = nord (haut), 90 = est (droite), 180 = sud (bas, côté caméra), −90 = ouest (gauche). Valeur : **−60** (équivaut à 300).
- Direction unitaire vers le soleil, en Three.js : (cos e · sin a ; sin e ; −cos e · cos a) = **(−0,663 ; 0,643 ; −0,383)**.
- **Offset de vérification** : à 34,4 m du point suivi, le soleil est en (−22,8 ; 22,1 ; −13,2), soit l'ancien offset **(−23, 22, −13)** de la version 1. Le test de `sunOffset()` peut vérifier `sunOffset(40, -60, 34.4)` ≈ (−22,8 ; 22,1 ; −13,2) à 0,1 près. Seule la direction compte. L'ADR 005 place le soleil à **60 m du centre de l'arène** : il est alors en (−39,8 ; 38,6 ; −23,0) par rapport à ce centre.
- Ombres : elles partent vers l'azimut 120° (est-sud-est), soit vers le bas-droite de l'écran. Longueur = hauteur / tan 40° = 1,19 × la hauteur (2,3 m pour le joueur de 1,9 m).

**Brouillard, réglage** :
- `THREE.Fog` agit sur la **profondeur le long de l'axe de la caméra**, pas sur la distance (vérifié dans three 0.187 : `vFogDepth = −mvPosition.z`, mélange en `smoothstep(near, far)`).
- Caméra du jeu (40°, 55°, 17 m) : la profondeur du sol visible va de 13,6 m (bas de l'image) à **22,8 m** (tout le bord haut ; en distance réelle, 24,3 m au milieu du bord haut et 28,4 m dans les coins en 16:9). À 20 m, le réglage le plus loin des options : 26,8 m. Le décor visible est toujours plus proche que le sol qu'il cache.
- Avec un début à 30 m, rien de visible en jeu n'est voilé, même à 20 m de distance (3 m de marge). Le brouillard ne sert qu'à fondre le décor dans la couleur du ciel si une vue plus large (débogage) montre plus loin ; le plan de fin garde la plongée de 55° (§4.3) et ne voit pas plus loin que le jeu.
- Si un jour la distance maximale de la caméra dépasse 22 m, on remonte le début du brouillard dans la même tâche.

Repères : en plein soleil, le sable doit paraître proche du palier lumière `#f0d59a`. À l'ombre, sa valeur doit rester proche du palier ombre `#9c7a45`. Si l'ombre est plus sombre, on remonte l'hémisphère ; si elle est plus claire, on la baisse.

### 3.5 Ombres
- Le soleil a une carte d'ombre de 2048 (qualité moyenne et haute), un `normalBias` de 0,03 et une **boîte d'ombre fixe** centrée sur le centre de l'arène, de 22 m de demi-côté (ADR 005) : un texel fait environ 2,1 cm et les ombres fixes ne scintillent pas quand la caméra bouge.
- **Projettent** (ADR 005, accepté) : les combattants, le mur du podium, les portes et les grilles, les colonnes, la tribune. Le mur ouest et la tribune posent une bande d'ombre longue sur le bord de l'arène (jusqu'à environ 1 m dans la zone jouable), ce qui donne l'heure. **Les gradins ne projettent pas**, pour garder la zone jouable au soleil. Si `npm run bench` dépasse le budget, le technical-director coupe dans cet ordre : portes et grilles d'abord, puis tout sauf le mur ouest, la tribune et les colonnes.
- Dans la bande d'ombre du mur ouest, un combattant doit rester lisible sur le sable à l'ombre : je le vérifie sur la capture du M0-18 et au M3.
- **Reçoivent** : tout sauf la foule. La foule ne projette rien et ne reçoit rien.
- **Ombre de contact** sous chaque combattant : un disque d'un rayon de 0,55 fois la largeur d'épaules, `#2a1d10` à 35 %, bord adouci en dégradé radial, non éclairé, à 1 cm du sable. Les 9 disques sont instanciés. Le soleil étant à 40°, l'ombre portée part sur le côté : le disque garde les pieds collés au sol.
- Une ombre n'est jamais noire : la lumière d'ambiance la garde au palier ombre.

### 3.6 Télégraphes
Ils sont une règle du jeu : même grammaire partout, couleur réservée.

**Couches**, de bas en haut, à 2 cm au-dessus du sable :
1. **fond assombri** `#2a1a10` à 45 % d'opacité, sur toute la forme dès la première image ;
2. **remplissage orange** `#ff7a1a` à 60 %. Il part de la source du coup et **atteint le bord extérieur exactement à l'impact**, en progression linéaire, pour que le joueur apprenne le rythme ;
3. **bord blanc** `#ffffff` opaque de 0,10 m, plein dès la première image.

Les télégraphes ne sont pas éclairés (lisibles même à l'ombre), ignorent le brouillard, ne reçoivent pas d'ombre et s'affichent au-dessus des ombres de contact. Leur émission reste sous 1, donc sous le seuil du bloom.

**Formes** (une par attaque du boss, les dimensions de portée viennent du GDD) :

| Attaque | Forme | Progression du remplissage |
|---|---|---|
| A. Estoc du trident (0,9 s) | **bande** de 1,4 × 9 m qui part du boss dans l'axe visé, terminée par une pointe de 0,6 m | du boss vers la pointe |
| B. Filet (1,0 s) | **disque** de 2,0 m de rayon posé sur la position du joueur au début de l'élan | du centre vers le bord |
| C. Colère de Neptune (1,2 s) | **anneau** de 1,5 à 5,5 m centré sur le boss (zone sûre contre lui et au-delà) | du bord intérieur vers le bord extérieur |

- **Durée** : 0,8 s au moins entre l'apparition et l'impact (`DECISIONS.md`, valeur dans `config.json`).
- La forme, la pose d'élan (§2.6) et le son démarrent **à la même image**.
- **Impact** : toute la forme passe au blanc pendant 0,08 s, puis s'efface en 0,2 s, avec de la poussière.
- **Ennemis normaux** : pas de forme au sol. Pendant leur élan, la partie métallique de leur arme porte un reflet orange `#ff7a1a` en 2 temps : sans halo, puis avec halo dans les 0,25 s finales (§2.6.1). Ainsi, l'orange veut toujours dire « va frapper ».
- **À 25 % de saturation** : le fond sombre et le bord blanc doivent suffire à lire la forme, et le remplissage doit rester distinct du fond (au moins 0,2 d'écart de luma).

### 3.7 Retours de coup et effets
- **Éclair blanc** (coup reçu) : émission blanche sur toute la cible, avec un pic de 0,9 à l'image du coup, puis une décroissance exponentielle en 0,12 s (lissage `1 − exp(−k·dt)`). Un seul éclair par coup. Un coup bloqué ne déclenche pas l'éclair blanc, mais des étincelles.
- **Traînée d'arme** : un ruban de 12 à 16 segments entre la base et la pointe de la lame, seulement pendant la frappe, avec une durée de vie de 0,15 s. Couleur `#dff6ff` pour le joueur, `#fff1e0` pour les ennemis, `#f8dc8a` pour le boss. Elle utilise un mélange normal avec une opacité de 0,8 qui tombe à 0, et une émission de 1,2 à 1,6, réglée pour que la luminance linéaire dépasse juste 1,1 (léger bloom). Sur un sable clair, un blanc additif disparaîtrait.
- **Étincelles de blocage** : 6 à 10 particules `#fff3c4` pendant 0,2 s, et un éclat sur le bord du bouclier.
- **Poussière** (roulade, chute, impact, filet qui se pose) : 6 à 10 particules au mi-ton du sable `#d1aa66`, à 50 % d'opacité. Elle se voit par son volume, pas par sa couleur.
- **Mort d'un ennemi** : il reste au sol 2 s, puis s'enfonce de 0,4 m dans le sable en **0,5 s** (GDD §1, arbitrage du chef de studio ; durée totale `corpseTime` = 2,5 s) et retourne au réservoir d'ennemis. Pas de transparence, ni sang ni ragdoll.
- **Onde de la Colère de Neptune** : un anneau de sable soulevé qui va du bord intérieur au bord extérieur en 0,25 s.
- **Tourbillon du joueur** (GDD §5.5 : 0,5 s, rayon de 3 m, insensible aux coups) :
  - pose : §2.6, un tour complet de `root` autour de l'axe vertical, glaive tendu ;
  - **traînée cyan** `#6fd6ff` sur la lame pendant tout le tour : ruban de 16 segments, durée de vie de 0,2 s (un arc d'environ 150° derrière la lame), opacité 0,8, émission 2,0 (luminance linéaire d'environ 1,17 : halo léger) ;
  - **anneau au sol cyan** : cœur `#6fd6ff` à 60 % d'opacité, liseré extérieur `#12324d` de 0,06 m (la grammaire de l'anneau du joueur), largeur 0,25 m. Il s'étend de 0,5 m à **3,0 m** (lu dans `special.radius` : l'anneau montre la vraie portée) pendant les 0,35 premières secondes, puis s'efface en 0,15 s. Ni fond assombri ni bord blanc : il ne ressemble jamais à un télégraphe ;
  - poussière soulevée en cercle quand l'anneau atteint 3 m ; les ennemis touchés ont l'éclair blanc et reculent de 3 m ;
  - l'insensibilité aux coups se lit par la rotation elle-même, sans effet de plus. La recharge ne se voit que dans le HUD (GDD §10.3), rien au sol ;
  - à 25 % de saturation, le cœur cyan (luma 0,77) est proche du sable (0,68) : c'est le liseré sombre qui garde l'anneau lisible ;
  - jamais d'orange.
- Arrêt sur image et secousse de caméra : à décider par le game-feel. Côté image, la secousse ne dépasse pas 0,15 m.

### 3.8 Foule
- Un `InstancedMesh` par variante (3 appels de dessin). Chaque copie a une couleur de vêtement tirée par le rng à graine dans `crowd.clothes`. **La peau garde un ton de peau** grâce à un masque dans les couleurs de sommets ; la méthode est laissée au graphics-programmer.
- Les matrices sont créées une seule fois au départ. L'animation est faite par la carte graphique (§2.6) et son amplitude suit la jauge de foule.
- Placement : rangées 1 à 3 pleines à 95 %, rangées 4 à 6 à 80 %, espacement de 0,6 m, décalage aléatoire de ±8 cm et rotation de ±10°. Répartition : variante A 45 %, B 35 %, C 20 %. Cela donne environ 600 à 720 spectateurs sur 6 rangées, sous la limite de 800.
- La foule reste en mi-ton terne. Elle ne doit jamais scintiller ni attirer l'œil plus qu'un combattant.

---

## 4. Présentation : caméra (couche 4)

### 4.1 Réglages
- **Perspective**, angle de vue **vertical de 40°** (le `fov` de `PerspectiveCamera`).
- **Plongée de 55°**, **distance de 17 m** (réglable de 14 à 20). La caméra est à 13,9 m au-dessus du point suivi et 9,75 m au sud.
- **Sans rotation** : elle regarde toujours vers le nord, où se trouve la **tribune impériale** en haut de l'écran. **Il n'y a pas de gradins au sud** (côté caméra).
- **Cadrage** : environ **22 × 15 m** au niveau du joueur. Le sol visible est un trapèze qui va de 6 m au sud à 10 m au nord du point suivi, large de 17,5 m en bas de l'écran et de 29,5 m en haut.
- **Suivi** : un lissage `1 − exp(−k·dt)` (k ≈ 6 pour commencer, réglé dans `config.json`). La caméra s'**avance d'au plus 2 m vers le curseur**, proportionnellement à la distance du curseur, et le point suivi reste dans l'arène.

### 4.2 Ce que la caméra voit vraiment (conséquences pour l'art)
- **Le ciel n'est jamais visible** en jeu : le bord haut de l'image regarde à 35° sous l'horizon. On n'investit rien dans le ciel.
- **Profondeur visible** (le long de l'axe de la caméra) : de 13,6 m en bas de l'image à 22,8 m en haut, 26,8 m au plus avec la caméra à 20 m. Le brouillard commence à 30 m (§3.4) : il ne voile jamais l'arène.
- Un objet de hauteur h n'entre en haut de l'image que s'il est à moins de (13,9 − h) / 0,70 − 9,75 m au nord du point suivi :
  - le chaperon d'un mur de 3 m : 5,9 m ;
  - la tête de l'empereur (4,6 m) : 3,6 m ;
  - la 6e rangée de gradins (environ 5,7 m) : 2,0 m.
- La foule et la tribune ne **cadrent le haut de l'image** que lorsque le joueur est dans le tiers nord. Les rangées 1 à 3 portent la foule visible, les rangées hautes se voient rarement. À l'est et à l'ouest, les premières rangées entrent sur les côtés de l'image dès que le joueur s'approche à moins de 9 m du mur.
- **Densité à 1080p** : environ 87 px par mètre au niveau du joueur. Un combattant de 1,9 m mesure environ **95 px de haut** (65 px à 720p), une tête environ 16 px, le bouclier environ 65 px. D'où le détail minimal de 8 cm.
- Les **dessus** sont les surfaces les plus vues (casques, épaules, bords de boucliers, chaperons) : c'est là qu'on met le contraste et l'usure.
- **Mur sud** : on voit son chaperon et sa face extérieure, mais pas sa face intérieure. Il cache jusqu'à 2,1 m de sol derrière lui, d'où les 2 m de sable non jouable. Son chaperon est clair, pour lire la crête du mur.

### 4.3 Plan de fin vers la tribune (décidé : GDD v0.2, CD-13 ; code au M4, M4-04)
- **À la victoire et à la défaite**, le point suivi glisse en **1,5 s** (`smoothstep`, durée fixe en pas) vers **(0 ; −9)**, soit 1,3 m au sud de l'empereur (0 ; −10,3), dans les 3 s (victoire) et 2,5 s (défaite) déjà fixées avant l'écran de fin.
- **Ni rotation ni changement de plongée** : la caméra reste à 55°, 40° d'angle de vue. Le passage à 40° de plongée est refusé (cadrage jamais testé, haut des gradins vide).
- Ce que l'image doit montrer : l'empereur (tête à 4,6 m, à 1,3 m au nord du point suivi, donc dans le cadre, §4.2), son geste (pouce levé ou baissé, §2.6), la tribune et les premières rangées de foule en haut de l'image, le combattant final dans le tiers bas si le combat a fini près du centre.
- Je valide ce plan sur une capture de chaque fin au M4 (M4-11).

### 4.4 Aperçus Blender à l'angle du jeu
L'aperçu actuel de `gamedev_blender.py` est pris à environ 27° de hauteur, ce qui ne montre pas ce que le joueur verra. Pour les personnages et le décor, il faut :
- une caméra en plongée de 55° avec un angle de vue vertical de 40°, placée au sud (−Y dans Blender) et cadrée sur l'asset ;
- le personnage est construit face à −Y (§2.1) : sa face regarde donc la caméra de l'aperçu sans rotation ; la planche `-turn` part de cette orientation (0° = face à la caméra) ;
- un soleil dans la direction du jeu (§3.4 : élévation 40°, azimut −60°), soit la direction vers le soleil **(−0,663 ; 0,383 ; 0,643) dans Blender** (nord = +Y, est = +X), de couleur `#ffcf96`, et un monde en dégradé `#a9c6ea` / `#b08a55` ;
- un plan de sable `#d1aa66` comme fond, pour juger la lecture sur le vrai fond (pas de fond transparent) ;
- 3 sorties : `docs/screenshots/models/<asset>.png` (512 px), `<asset>-turn.png` (4 orientations : 0°, 90°, 180°, 270°) et `<asset>-96.png` (vignette de 96 px de haut, la taille réelle en jeu).

---

## 5. Liste des assets de la v1

Priorité : **M1** = formes simples faites en code, à la bonne taille, avec les mi-tons de la palette et le squelette en `Group` (mêmes noms d'os) ; **M3** = Blender, dans l'ordre du numéro (1 d'abord). Le joueur est l'**asset témoin** : je le valide avant de lancer les autres.

### 5.1 Combattants

| Id | Asset | Budget | Couleurs (`palette.json`) | Pièces rigides → os | Mat. | M1 (code) | M3 |
|---|---|---|---|---|---|---|---|
| `gladiator` | Joueur | 3 000 | `player.main` (tunique et pagne), `bronze`, `leather`, `skin`, `cloth` | casque en dôme + panache → `head` ; tête → `head` ; buste et tunique → `chest` ; épaulière en anneaux → `upperArm_R` ; large ceinture → `spine` ; pagne → `hips` ; bras hauts → `upperArm_L`, `upperArm_R` ; avant-bras + brassards → `foreArm_L`, `foreArm_R` ; mains → `hand_L`, `hand_R` ; cuisses → `thigh_L`, `thigh_R` ; jambes + jambières + pieds → `shin_L`, `shin_R` ; glaive → `weapon` ; bouclier rond → `offhand` | `Mat`, `Metal` | capsule bleue 1,9 m, sphère de tête, disque Ø 0,75 m, boîte de 0,9 m pour le glaive, anneau cyan | 1 (témoin) |
| `murmillo` | Murmillon | 3 000 | `murmillo.main` (zone de camp, §1.6.1), `iron`, `leather`, `skin` ; vétéran (`COLOR_1`) : `veteran` + garniture `gold` | casque à large bord + crête en aileron → `head` ; buste nu + baudrier → `chest` ; manica en 2 pièces → `upperArm_R` et `foreArm_R` ; jambière gauche → `shin_L` ; pagne + ceinture → `hips` ; glaive → `weapon` ; scutum → `offhand` | `Mat`, `Metal` | capsule de 2,1 m large, boîte de 1,25 × 0,8 m sombre devant (`#34302d` pour le vétéran), dos clair | 2 |
| `retiarius` | Rétiaire | 2 500 | `retiarius.main` (zone de camp, §1.6.1), `iron`, `leather`, `wood`, `skin` ; vétéran (`COLOR_1`) : `veteran` + galerus `gold` | tête nue → `head` ; buste, tunique à une épaule + galerus gauche → `chest` ; brassard gauche → `foreArm_L` ; pagne → `hips` ; trident → `weapon` (`offhand` vide) | `Mat`, `Metal` | capsule brique 1,8 m (`#34302d` pour le vétéran), bâton de 2 m à 3 pointes | 3 |
| `boss` | Champion de Rome | 4 500 | `boss.main`, `boss.trim`, `iron`, `rope`, `skin` | casque à 3 pointes → `head` ; buste + épaulières à pointes + cape dentelée → `chest` ; ceinture → `spine` ; jupe à lames → `hips` ; jambières → `shin_L`, `shin_R` ; trident géant → `weapon` ; filet roulé → `offhand` (échelle 0 pendant le vol du filet lancé) | `Mat`, `Metal` | capsule pourpre 2,5 m, cône à pointes, bâton de 2,6 m | 4 |
| `net` | Filet lancé | 150 | `rope` | une seule pièce rigide (disque maillé Ø 1,6 m, bord lesté) | `Mat` | disque plat | 4 |

### 5.2 Foule et empereur

| Id | Asset | Budget | Couleurs | Pièces | Mat. | M1 | M3 |
|---|---|---|---|---|---|---|---|
| `spectator_a` | Spectateur assis en tunique | 80 | `crowd.clothes` (par copie), `skinTones` | aucune (instances) | `Mat` | boîte + petite boîte de tête, instanciées | 6 |
| `spectator_b` | Spectatrice voilée (palla), tête couverte, silhouette arrondie | 80 | idem | aucune | `Mat` | idem | 6 |
| `spectator_c` | Spectateur debout, bras levables | 80 | idem | aucune (bras animés par la carte graphique) | `Mat` | idem | 6 |
| `emperor` | Empereur sur son trône, 1,3 fois l'échelle d'un spectateur | 600 | `emperor` (`cloth`, bande pourpre, laurier `gold`), `skin` | corps (1 maillage) + bras droit avec poing et pouce (maillage séparé, pivot à l'épaule) | `Mat` | boîte claire + bras | 7 |

### 5.3 Décor

| Id | Asset | Triangles × copies | Couleurs | Projette | M1 | M3 |
|---|---|---|---|---|---|---|
| `arena_floor` | Sol de sable, ellipse de 30 × 22 m | 6 000 × 1 | `sand` | non | ellipse unie `sand.mid` | en code : couleurs de sommets bruitées (§3.3) |
| `podium_wall` | Mur du podium, module droit de 2 m, 3 m de haut, plinthe et chaperon, joints de blocs | 180 × 42 | `stone`, `stoneDark` | oui | boîtes `stone.mid` | 5 |
| `gate` | Porte : tour de 3,6 m, arche, clé de voûte or, tunnel sombre | 700 × 3 | `stone`, `stoneDark`, `tunnel`, `gold` | oui | boîte + rectangle `tunnel` | 5 |
| `gate_grille` | Grille levante (montée par le code) | 150 × 3 | `iron` | oui | boîte `iron` | 5 |
| `stands` | Gradins, module de 2 m, 6 rangées | 160 × 32 | `stone` | non | marches en boîtes | 6 |
| `stands_back` | Mur arrière à arcades, module de 2 m, 2,5 m de haut | 120 × 32 | `stone`, `stoneDark` | non | boîte | 6 |
| `stands_end` | Tour d'extrémité (sud-est, sud-ouest) | 600 × 2 | `stone` | non | boîte | 6 |
| `tribune` | Tribune impériale : balcon, 4 colonnes, dais rouge et or, trône, aigles stylisés (aucun emblème réel) | 4 000 × 1 | `stone`, `banner`, `gold`, `cloth` | oui | boîte + plan rouge | 7 |
| `column_broken` | Colonne tronquée de 1,2 à 2 m (si le level-designer en place) | 400 × 4 | `stone` | oui | cylindre | 8 |
| `banner` | Bannière rouge à bord or et couronne de laurier (balancement léger par la carte graphique, 3 à 5 cm) | 60 × 16 | `banner`, `gold` | non | plan rouge | 8 |
| `south_paving` | Dallage sombre au-delà du mur sud | 2 | `stoneDark` | non | plan | en code |
| `weapon_rack`, `amphora`, `wall_shield` | Accessoires facultatifs posés sur le sable non jouable | 300 × 2, 120 × 6, 100 × 6 | `wood`, `bronze`, `stone` | non | — | M4 |

Les modules de mur et de gradins sont droits et se chevauchent de 5 cm. Un pilastre tous les 2 modules cache les jointures de l'ellipse. Chaque type de module est un `InstancedMesh`.

### 5.4 Effets (en code)

| Effet | Triangles | Couleurs | Priorité |
|---|---|---|---|
| Anneau du joueur (cœur cyan, liseré sombre) | 128 | `player.ring` | M1 |
| Ombre de contact (instanciée) | 32 × 9 | `feedback.contactShadow` | M1 |
| Télégraphes : bande, disque, anneau (3 couches) | 400 au plus | `danger` | M1 (forme), M3 (finition) |
| Reflet orange de l'arme pendant l'élan (2 temps, §2.6.1) | pièce d'éclat (copie des triangles métal de l'arme), rétiaire et murmillon seulement | `danger.glint`, `glintEmissive`, `glintEmissivePeak` | M1 |
| Éclair blanc | 0 (émission) | `feedback.hitFlash` | M1 |
| Traînée d'arme | 48 × 3 | `factions.*.trail` | M3 |
| Particules (poussière, étincelles), instanciées | 128 | `feedback` | M3 |
| Onde de sable de la Colère de Neptune | 128 | `sand` | M3 |
| Tourbillon : anneau au sol cyan à liseré sombre (forme simple dès le M1) + traînée cyan (M3) | 256 au plus | `player.special` | M1 (anneau), M3 (traînée) |

---

## 6. Critères de validation visuelle

Je valide en **regardant** les captures avec l'outil Read. Le chiffre seul ne suffit pas.

### 6.1 M1 (formes simples)
- Capture du jeu : tailles et proportions conformes au §2.2, mi-tons de la palette, anneau du joueur, caméra du §4.1, soleil du §3.4 (ombres vers le bas-droite).
- Les 3 types d'ennemis et le joueur se reconnaissent **par leur forme et leur taille seules**.
- Les télégraphes ont la bonne forme et les 3 couches, et l'orange n'apparaît nulle part ailleurs que sur eux et sur l'arme d'un ennemi en élan.
- Élan d'un ennemi normal : sur 2 captures (début de l'élan, puis 0,2 s avant le coup), la silhouette a changé, l'orange est sans halo puis avec halo (§2.6.1).
- Tourbillon : l'anneau cyan à liseré sombre atteint 3 m et ne ressemble pas à un télégraphe.
- M2 : un vétéran montre la zone de camp en noir de suie et la garniture en or, la peau inchangée (§1.6.1).

### 6.2 Porte M3 : ce que je regarde

**A. Modèles** (`docs/screenshots/models/<asset>.png`, `-turn.png`, `-96.png`, `docs/asset-report.json`) :
1. Triangles sous le budget du §2.7, et `size_m` à ±5 % des tailles du §2.2 et du §2.3.
2. Sur la vignette de 96 px, à l'angle du jeu, le type se reconnaît à sa silhouette.
3. Les couleurs viennent de `palette.json` (3 paliers). Le dégradé vertical est présent, l'usure se voit sur les chanfreins du métal et de la pierre.
4. La face avant est tournée vers la caméra de l'aperçu.
5. Une pièce = un os : rapport du technical-artist, chaque sommet a exactement 1 os avec un poids de 1,0.

**B. Poses** (`docs/screenshots/art/poses-<personnage>.png`, planche à l'angle du jeu) :
1. Chaque pose du §2.6 correspond à sa colonne « lecture voulue ».
2. Aucun trou visible aux articulations, aucune pièce qui traverse une autre de façon visible.
3. Les 3 élans du boss se distinguent l'un de l'autre en silhouette seule.

**C. Scène de jeu** (`docs/screenshots/art/default-color.png` + une capture de combat) :
1. Je trouve le joueur en moins d'une seconde (forme ronde et anneau).
2. Le murmillon montre une face sombre (scutum) et un dos clair.
3. Ombres longues vers le bas-droite, bleutées et pas noires. Une ombre de contact sous chaque combattant : aucun ne flotte.
4. Pas d'orange en dehors des télégraphes et des éclats, pas de blanc pur en dehors des effets.
5. Pas de contour, pas de texture peinte, pas de crénelage marqué.
6. Le pied des murs est assombri, les blocs varient, les bannières sont lisibles, la foule reste en mi-ton sans scintiller.

**D. Contrôle des valeurs, `npm run artqa`** (`front-sat25.png`, `side-sat25.png`, `rim-sat25.png`, `report.json`) :
1. Scène d'art à préparer : joueur, un rétiaire, un murmillon, le boss avec un télégraphe à 50 %, près du mur nord pour avoir la foule et la tribune dans le cadre.
2. Mes seuils, plus stricts que le test : de face et de côté, `dark` ≥ 0,05, `mid` ≥ 0,15, `light` ≥ 0,15, `stdLum` ≥ 0,10, `clipped` ≤ 0,05. En contre-jour, `clipped` ≤ 0,10.
3. À 25 % de saturation, sous les 3 éclairages : chaque combattant se sépare du sable, le télégraphe se lit (fond et bord blanc), l'anneau du joueur et les armes sont visibles.

**E. Télégraphes** (`docs/screenshots/art/telegraph-<attaque>-<0|50|100>.png`, en couleur et à 25 %) : forme, remplissage qui progresse depuis la source, bord blanc plein dès le début.

**F. Mesures** (rapport du performance-analyst) : triangles et appels de dessin du pire cas sous les budgets du §2.7, mesurés avec `renderer.info.autoReset = false` et `info.reset()` à chaque image.

### 6.3 Refus automatique
Je refuse si l'un de ces points est vrai, avec la liste des corrections :
- de l'orange danger sur une surface ou un effet hors télégraphe ;
- un albédo blanc pur ou noir pur ;
- une texture peinte, un contour, un texte, un logo ou une marque ;
- un personnage qui flotte ou un trou aux articulations visible à l'angle du jeu ;
- une pièce liée à 2 os ou plus, ou un clip d'animation de combat dans un GLB ;
- un personnage avec plus de 2 matériaux, ou un squelette dont les noms ou le nombre d'os diffèrent de l'ADR 001 ;
- une variante (vétéran) qui change autre chose que la zone de camp et la garniture (§1.6.1), en particulier la peau, ou un reflet orange qui allume autre chose que la partie métallique de l'arme ;
- un budget de triangles, d'appels de dessin ou de poids dépassé ;
- un aperçu Blender qui n'est pas pris à l'angle du jeu ou dont la lumière ne suit pas le §3.4 ;
- des valeurs qui se mélangent à 25 % de saturation (un combattant qui disparaît dans le sable).

---

## 7. Points ouverts

Aucun point ouvert à ce jour.

Réglés dans la version 2 : reflet orange limité à l'arme par une pièce d'éclat liée à `weapon` (TECH §5, §9) ; enfoncement des vaincus en 0,5 s (`corpseTime` 2,5 s) ; squelette (ADR 001 révision 2 : 17 os dont `weapon` et `offhand`, noms en `_L`/`_R`, bras à 45° paumes vers le bas, personnage vers −Y dans Blender, GLB tourné de π à l'intégration) ; axe avant vérifié par le technical-director ; empereur à 600 triangles ; plus de troisième matériau, vétérans en noir de suie et or par `COLOR_1` (ADR 004) ; décor qui projette et boîte d'ombre fixe (ADR 005) ; décor plafonné à 75 000 triangles ; arène et 3 grilles (`arena.json`) ; soleil en élévation et azimut ; brouillard ; forme de l'attaque spéciale (le Tourbillon du GDD §5.5) ; élan des ennemis normaux d'au moins 0,5 s (GDD §6) ; couleurs d'interface validées, orange retiré de l'interface ; plan de fin vers la tribune (CD-13, §4.3).

## Historique
- v1 (2026-12-01) : première version. Elle applique les arbitrages de `DECISIONS.md` (poses en code, budgets des personnages du technical-director).
- v2 (2026-12-02, M0-03) : squelette aligné sur l'ADR 001 révision 2 (§2.1, §2.5, §5.1 : 17 os, prises, pose de repos, signes des angles) ; 2 matériaux par personnage et vétérans en noir de suie et or (§1.6.1, §3.2, ADR 004) ; ombres du décor et boîte fixe (§3.5, ADR 005) ; décor plafonné à 75 000 triangles, empereur confirmé, pose de course retirée (pas de course, CD-10) ; soleil en `elevationDeg` / `azimuthDeg` avec sa convention et les offsets de vérification, brouillard de 30 à 120 m (§3.4) ; Tourbillon et élan des ennemis à l'image (§2.6, §2.6.1, §3.7) ; poses étourdi, pris au filet, défaite à genou et rugissement alignées sur le GDD ; `palette.json` : bloc `ambiance` pour `config.json`, famille `veteran` et garniture or, couleurs `ui` de l'UX §1.3 validées, orange retiré de `ui`.
