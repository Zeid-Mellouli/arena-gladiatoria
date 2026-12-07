# Arena Gladiatoria : architecture technique

- Auteur : technical-director. Version 2 : 2026-12-02 (M0-02). Version 1 : 2026-12-01 (étape 4).
- Statut : contrat du code dès le M0. Les noms des §6 et §8 font foi sur le GDD (`production/DECISIONS.md`, incohérences 1 et 2). Le §8.1 donne la correspondance avec les noms du GDD et les anciens noms.
- Entrées :
  - `design/BRIEF.md`, `production/VERDICT.md` (verdict technique OUI), `production/DECISIONS.md` (arbitrages du chef de studio), `design/GDD.md` v0.1, `art/ART_BIBLE.md` v1, `art/palette.json`, `production/QA_PLAN.md` v1 ;
  - les ADR : `tech/adr/001-animation-code-squelette-rigide.md`, `002-pas-de-moteur-physique.md`, `003-audio-synthese-et-cc0.md`, `004-variantes-couleur-sans-materiau.md`, `005-ombres-du-decor.md`.
- Règle : ce document fixe le cadre. Les valeurs de réglage vivent dans `data/config.json` et appartiennent au game-designer. Les couleurs et la lumière appartiennent à l'art-director.

## 1. Cadre

| Point | Choix |
|---|---|
| Moteur | three 0.187.0, `WebGLRenderer`, style `stylized-pbr` (sans contour, bloom du preset) |
| Outils | Vite 8.4, TypeScript 7.0 strict, Vitest 5.1, Playwright 1.65 (versions figées dans `package.json`) |
| Cible | PC de milieu de gamme, Chrome, Edge ou Firefox, 1920×1080, clavier et souris, 60 i/s |
| Joueurs | solo. **Pas de multijoueur** : ni `src/net/`, ni serveur, ni network-programmer |
| Physique | **pas de moteur physique** : cercles contre cercles et bord d'arène (ADR 002) |
| Animation | poses calculées en code sur un squelette rigide commun de **17 os** : 15 os du corps et 2 os de prise (ADR 001) |
| Variantes de couleur | 2e jeu de couleurs de sommets, sans 3e matériau (ADR 004) |
| Ombres | décor qui projette, boîte d'ombre fixe sur l'arène (ADR 005) |
| Audio | Web Audio : synthèse, plus des OGG en CC0 pour la foule et les trompettes s'ils sont vérifiés (ADR 003) |
| Point de départ mesuré | `vite build` du modèle copié : **JS 681,8 ko minifié, 173 ko gzip**. Il reste donc environ 218 ko pour le code du jeu sous le budget de 900 ko |

## 2. Principes non négociables
1. **Simulation à pas fixe de 60 Hz** (`FixedLoop`, `STEP = 1/60`) et rendu interpolé avec `alpha`. Tout lissage s'écrit `1 - exp(-k*dt)`.
2. **Les règles sont pures.** `src/game/` n'importe ni `three`, ni le DOM, ni `src/engine`, `src/view`, `src/ui` ou `src/audio`. Il n'appelle ni `Math.random`, ni `Date.now`, ni `performance.now`, ni `localStorage`. Le test `tests/unit/purity.test.ts` le vérifie en lisant les fichiers.
3. **Trois flux de hasard à graine**, créés dans `src/game/rng.ts` (pur) :
   - `rng.sim`, réservé au gameplay (IA, vagues, boss). Sa graine est `seed`, ce qui garde la suite de `makeRng(seed)` du modèle ;
   - `rng.fx`, pour les effets et les variations de son. Graine : `deriveSeed(seed, 1)` ;
   - `rng.upgrades`, réservé aux offres d'améliorations (CD-11). Avant l'offre n° k (k = 0 à 3, celle qui suit la vague k + 1), il est remis à `deriveSeed(seed, 100 + k)`. L'offre ne dépend donc que de la graine, du numéro de l'offre et des améliorations encore éligibles : ni le déroulé des combats, ni les tirages des autres flux, ni `setWave` ne la changent.

   Générateur : mulberry32 (celui de `makeRng`), dans un objet `RngStream { s }` qu'on réensemence en place (rejouer sans allocation). Exports réels de `src/game/rng.ts` (M0-14a) : `newStream(seed)`, `seedStream(r, seed)`, `newStreams(seed)` et `seedStreams(out, seed)` (`RngStreams` : `sim` = `seed`, même suite que `makeRng` ; `fx` = `deriveSeed(seed, FX_KEY)` avec `FX_KEY = 1` ; `upgrades` = offre 0), `seedUpgradeOffer(streams, seed, k)`, qui remet `upgrades` à `deriveSeed(seed, UPGRADES_KEY + k)` avec `UPGRADES_KEY = 100`, et `deriveSeed(seed, k)` = `fmix32((seed ^ Math.imul(k, 0x9e3779b9)) >>> 0)` (finaliseur de MurmurHash3). Tirages : `rngFloat`, `rngRange`, `rngInt`.
   Un effet visuel ajouté ne décale jamais le tirage du gameplay. À graine égale, la partie est identique, à moteur JS égal (V8 pour Node comme pour Chromium).
4. **État en place, sans allocation par image.**
   - Le monde est créé une fois (`newWorld`) puis remis à zéro en place pour rejouer (`resetWorld`). Pas de `{...s}`, ni de `map` ou `filter` dans `step` ou `render`.
   - Les vecteurs et quaternions de travail sont créés au niveau du module. Les pools ont une taille fixe.
   - Le modèle viole cette règle : sa démo `stepPlayer` renvoie un nouvel objet à chaque pas, et `main.ts` construit la chaîne de debug à chaque image. Les deux sont remplacés au M0.
5. **La vue lit l'état et ne l'écrit jamais.** Les règles n'appellent jamais Three.js.
6. **Rejouer ne crée ni ne détruit aucun objet Three.js.** On remet l'état à zéro et on masque les pools.
   - `disposeTree()` sert uniquement à ce qui quitte le jeu pour de bon : décor du titre, objets de debug.
   - Ne jamais l'appeler sur un clone de pool : la géométrie est partagée entre les clones.
7. **Réglages dans `data/config.json`, textes dans `data/text/fr.json`.** Tous les matériaux passent par `style.material()`, ou viennent d'un GLB passé par `loadModel()` puis `restyleModel()`.
8. **Aucun `console.error` en jeu normal** : les tests échouent dessus. Un fichier absent ou une sauvegarde illisible produit un `console.warn` et le fallback prend le relais.

## 3. Arborescence et modules

```
src/
  main.ts                assemblage : config, moteur, monde, vue, UI, audio, window.game
  engine/                moteur générique (aucune règle du jeu)
    loop.ts  input.ts  hook.ts  assets.ts  debug.ts  camera.ts  rig.ts
    renderer.ts  styles.ts  shaders/crowd.ts  shaders/telegraph.ts
    vfx/                 étincelles, poussière, éclats (pools instanciés)
  game/                  règles pures, testées par Vitest dans Node
    types.ts  rng.ts  events.ts  world.ts  flow.ts  player.ts  combat.ts  collide.ts
    arena.ts  enemies.ts  waves.ts  upgrades.ts  crowd.ts  telegraphs.ts  poses.ts  bot.ts
    ai/                  retiarius.ts  murmillo.ts  boss.ts  tokens.ts  steering.ts
  view/                  traduction de l'état en scène Three.js (lecture seule)
    arena.ts  models.ts  actors.ts  crowd.ts  telegraphs.ts  emperor.ts
  ui/                    HUD et écrans en HTML/CSS par-dessus le canvas ; save.ts (localStorage)
  audio/                 bus, synthèse, lecteur OGG, table cues.ts, journal
data/  config.json  text/fr.json  levels/arena.json  levels/waves.json  rig.json  poses.json
```

Les fichiers de démonstration du modèle (`src/game/rules.ts`, `src/game/world.ts`, `tests/unit/rules.test.ts`) sont remplacés **au M0** (`DECISIONS.md` : le test de pureté est une porte du M0). Leur retrait ou leur déplacement est décidé par le lead-programmer (M0-05), avec le gameplay-programmer. Les propriétaires de chaque fichier sont dans `production/PLAN.md` §2, qui fait foi.

| Module | Fichiers | Responsabilité | Dépend de | Propriétaire |
|---|---|---|---|---|
| Monde | `game/world.ts`, `types.ts`, `events.ts`, `rng.ts` | `WorldState`, `newWorld(seed, cfg, levels)`, `resetWorld`, `stepWorld` dans un ordre fixe, file d'événements du pas, 3 flux rng (§2.3) | tous les modules de `game/` | gameplay-programmer |
| Déroulé | `game/flow.ts` | écrans titre → jeu → choix d'amélioration → … → victoire ou défaite ; pause ; rejouer (graine + 1, CD-12) ; temps de partie `time` | waves, upgrades | gameplay-programmer |
| Joueur | `game/player.ts` | déplacement relatif à l'écran (Z/W = haut = −Z), cap vers la visée, roulade, blocage, Tourbillon et sa recharge, statistiques dérivées des améliorations | combat, upgrades | gameplay-programmer |
| Combat | `game/combat.ts` | chronologie des attaques (préparation, actif, récupération), zones de coup en secteur, dégâts, blocage frontal, endurance, invulnérabilité pendant la roulade, arrêt sur impact (gel de N pas) | collide | gameplay-programmer |
| Collisions | `game/collide.ts`, `game/arena.ts` | corps circulaires, bord en ellipse, colonnes, grilles (ADR 002) | `data/levels/arena.json` | gameplay-programmer (données : level-designer) |
| Ennemis | `game/enemies.ts` | **pool fixe de 8**. `spawn` renvoie −1 quand il est plein. Statistiques par type et par variante (0 normal, 1 vétéran) ; la variante change aussi la couleur, côté vue (ADR 004) | config | gameplay-programmer |
| IA | `game/ai/*.ts` | une machine à états par type ; jetons d'attaque (`limits.maxAttackers`, le boss compte pour un) ; steering (poursuite, encerclement, séparation) ; replacement après 5 s hors de l'arène ; boss avec 3 attaques (`thrust`, `net`, `slam`) et leurs recharges, tirées par `rng.sim` | combat, telegraphs, collide | ai-programmer |
| Vagues | `game/waves.ts` | lit `data/levels/waves.json` (§12) : entrée par les grilles autorisées de la vague (est et ouest ; nord pour le boss), à 8 m au moins du joueur, file d'attente si le pool est plein, fin de vague, applaudissements, soins, boss en vague 5 | enemies, events | gameplay-programmer (données : level-designer) |
| Améliorations | `game/upgrades.ts` | offre de 3 améliorations **distinctes** tirées sans remise, au prorata de `weight`, parmi les éligibles (pas au maximum, `weight` > 0), sur `rng.upgrades` (§2.3) ; s'il en reste moins de 3, l'offre est plus courte. 7 améliorations (GDD §8) ; au M1, `stamina` et `crowd` ont `weight: 0` dans `config.json`. Les statistiques sont recalculées depuis la base, jamais modifiées en place | rng, config | gameplay-programmer |
| Foule et score | `game/crowd.ts` | jauge `excitement` de **0 à 100** en points du GDD §9.1, Faveur (`favor`) quand elle atteint 100, décroissance, score entier (GDD §9.2) | events, config | gameplay-programmer |
| Télégraphes | `game/telegraphs.ts` | pool de 6 descripteurs : forme (bande, disque, anneau), centre, taille, angle, progression de 0 à 1. **Le dégât tombe au pas où la progression atteint 1**, et l'avance vaut au moins `config.telegraph.minLead` | collide | gameplay-programmer (appelé par l'IA) |
| Poses | `game/poses.ts` | `poseOf(acteur, temps, out: Float32Array(56))` (ADR 001) | `data/rig.json`, `data/poses.json` | gameplay-programmer (données : technical-artist) |
| Bot de test | `game/bot.ts` | produit une intention : viser l'ennemi le plus proche, frapper, sortir des télégraphes | world | gameplay-programmer |
| Caméra 3/4 et visée | `engine/camera.ts` | caméra fixe qui suit le joueur ; `groundPoint(ndcX, ndcY, out)` (§7 n° 3) | three | lead-programmer |
| Rig | `engine/rig.ts` | `bindRig(racine, noms)`, puis `applyPose(rig, pose)` sans allocation, avec conversion des axes du personnage vers chaque os et échelle des os de prise | three | lead-programmer |
| Foule instanciée | `engine/assets.ts` (`instancedFromModel`), `engine/shaders/crowd.ts`, `view/crowd.ts` | 3 `InstancedMesh` (une variante de spectateur chacun), matrices posées une seule fois, une couleur par copie, balancement calculé par la carte graphique (`uTime`, `uAmp` suit `crowd.excitement`), sans ombre | game (lecture) | lead-programmer, graphics-programmer, gameplay-programmer |
| Télégraphes (rendu) | `engine/shaders/telegraph.ts`, `view/telegraphs.ts` | pool de 6 plans posés au sol (fond assombri, bord blanc, remplissage orange qui grandit) | game (lecture) | graphics-programmer, gameplay-programmer |
| Effets | `engine/vfx/*` | étincelles, poussière, éclats en pools instanciés, déclenchés par les événements | events | technical-artist |
| Modèles | `view/models.ts` | intégration des GLB : pivot tourné de π (ADR 001), échelle, ombres, `restyleModel()`, géométries vétéran (ADR 004), pièces d'éclat de l'arme (§5), fallback en code avec les mêmes noms d'os | engine/assets | technical-artist |
| Vue | `view/arena.ts`, `actors.ts`, `emperor.ts` | décor, combattants (pools par type, interpolation, poses, variante), anneau du joueur, bras de l'empereur | engine, game (lecture) | gameplay-programmer |
| Interface | `src/ui/*` | HUD (vie, endurance, recharge, vague, score, jauge de la foule, ennemis restants), écrans, options, meilleur score (`save.ts`, §13), avec écriture du DOM seulement quand une valeur change | game (lecture), `fr.json` | ui-programmer |
| Audio | `src/audio/*` | ADR 003 | events | sound-designer |
| Assemblage | `src/main.ts` | relie tout et installe `window.game` | tout | lead-programmer |

Règles d'import, vérifiées par `purity.test.ts` pour `game/` :
```
game   →  game, types des JSON de data/
engine →  three, engine
view   →  three, engine, game (types et lecture seule)
ui, audio → engine (input), game (types et lecture seule)
main   →  tout
```

## 4. Flux de données

```
Chaque pas (update, 60 Hz) :
  1. intention  ← Input (clavier, boutons, souris en NDC)
                  visée = camera.groundPoint(souris), ou aim(x,z) forcé par le test ;
                  si bot(true), l'intention vient de game/bot.ts
  2. stepWorld(world, intention, STEP), dans un ordre fixe :
       copie des positions précédentes (px, pz, pHeading) → déroulé (écran, pause) → joueur
       → IA (décisions, jetons) → combat (coups, blocages, dégâts) → déplacement et collisions
       → télégraphes → foule et score → vagues → événements
  3. camera.step(joueur, visée, STEP)  la caméra est simulée au pas, car la visée dépend d'elle
  4. audio.consume(events), vfx.consume(events), ui.consume(events)
                  en fin de pas : step(n, false) donne le même journal
  5. input.endStep()
Chaque image (render, alpha) :
  view.sync(world, alpha)  positions et caps interpolés, poses au temps interpolé,
                           uniformes de la foule, télégraphes
  camera.apply(alpha) → gfx.follow(point suivi) → gfx.render() → ui.sync(world) → debug.frame()
```
- **Intention** (champs exigés ; M0-05 peut en ajouter) : `moveX`, `moveZ` (de −1 à 1, KeyW donne `moveZ = −1`), `aimX`, `aimZ` (point visé au sol), `attack`, `dodge`, `special`, `pause`, `confirm` (appuyés pendant ce pas), `block` (maintenu), `pick` (−1, ou 0 à 2).
- **Événements** : une file à capacité fixe (64 par pas), vidée au début de chaque pas. Chaque événement est un enregistrement préalloué `{ type, a, b, x, z }`.
  - Types : `hit`, `swing`, `blocked`, `perfectBlock`, `shieldHit`, `roll`, `closeDodge`, `denied`, `kill`, `playerHurt`, `playerNetted`, `playerDead`, `special`, `windup`, `telegraphStart`, `telegraphImpact`, `bossPhase2`, `gateOpen`, `waveStart`, `waveClear`, `heal`, `upgradeOffered`, `upgradeTaken`, `crowdCheer`, `favorStart`, `favorEnd`, `victory`, `defeat`, `uiClick`.
  - Sens des champs pour les événements les plus lus (acteur : 0 = joueur, sinon id de l'ennemi) :
    - `swing` : premier pas de `strike` d'un coup (son `sword.swing`, traînée) ; a = acteur, b = coup du combo (1 à 3) pour le joueur, 0 sinon ;
    - `roll` : départ d'une roulade acceptée (son `roll`, poussière) ; a = 0. Il n'y a pas d'événement `dodged` : l'esquive réussie est `closeDodge` ;
    - `denied` : action refusée ; a = action (0 roulade, 1 blocage ou garde brisée, 2 Tourbillon), b = cause (0 endurance, 1 recharge ou état). Il remplace `staminaDenied` (b = 0) ;
    - `heal` : soins reçus ; a = PV réellement rendus (soins entre vagues, `vitality`).
  - L'interface lit aussi les événements (clignotement de la barre d'endurance sur `denied`, bannière sur `waveStart`) : un événement lu à l'image serait perdu quand plusieurs pas passent entre deux images.
- **Pause** : `stepWorld` ne fait plus avancer le combat, et le rendu continue. La perte du focus (`blur`, ou `visibilitychange` vers caché) relâche toujours touches et boutons dès le M0 ; elle met aussi le jeu en pause au plus tard au M4 (GDD n° 38).
- **Repère** : X vers l'est (droite de l'écran), −Z vers le nord (haut de l'écran, tribune impériale), Y vers le haut. Un cap de 0 regarde vers −Z, comme dans le modèle : `racine.rotation.y = heading`, et le cap vers une cible (dx, dz) vaut `atan2(−dx, −dz)`.

## 5. Rendu

- **Caméra** :
  - perspective, angle de vue vertical de 40°, plongée de 55°, distance de 17 m (réglable de 14 à 20 dans les options) ;
  - orientation calculée une seule fois, plus jamais de rotation ;
  - plan proche à 1 m, plan lointain à 600 m (la sphère du ciel a 500 m de rayon).
- **Ce que voit la caméra** : en 16:9, environ 22 m de large au point suivi, et de 6 m au sud à 10 m au nord de ce point.
  - Le bord haut de l'image vise 35° sous l'horizon : le ciel n'est presque jamais visible.
  - Le sol visible le plus profond est à 22,8 m le long de l'axe de la caméra (26,8 m avec la caméra à 20 m). Le brouillard de l'art-director (`ambiance.fog` : de 30 à 120 m, couleur `ambiance.sky.bottom`) agit sur cette profondeur (`THREE.Fog`) : il ne voile jamais l'arène.
- **Personnages** :
  - un `SkinnedMesh` par matériau et par personnage, 2 matériaux au plus (mat et métal), couleurs par sommet du GLB ;
  - la scène du GLB est placée sous un pivot tourné de π autour de Y : l'avant du GLB (+Z) passe en −Z, l'avant du personnage (ADR 001) ;
  - en `stylized-pbr`, `restyleModel()` laisse les matériaux du GLB tels quels ;
  - vétérans : la vue pose la géométrie vétéran (même attributs sauf `color`, tiré de `COLOR_1`) à l'apparition ; aucun matériau en plus (ADR 004) ;
  - `frustumCulled = false`, car la sphère englobante d'un `SkinnedMesh` n'est calculée qu'une fois (vérifié dans three 0.187) ;
  - pools de vue par type : rétiaire ×8, murmillon ×8, boss ×1, tous chargés au départ par `SkeletonUtils.clone`, avec la géométrie partagée ;
  - chaque combattant a ses propres instances de matériaux (éclair de coup) : même programme, aucun appel en plus ;
  - **reflet orange de l'élan** (rétiaire et murmillon, jamais le joueur ni le boss, dont l'annonce est le télégraphe) : une **pièce d'éclat** par ennemi, limitée à l'arme. Au chargement, `models.ts` copie une fois les triangles de la primitive métal dont les sommets sont liés à l'os `weapon` (lame du glaive, dents du trident ; jamais le casque, la hampe, le bouclier ni le corps), les passe dans le repère de l'os (`boneInverses[w] · bindMatrix`, avec w = index de `weapon` dans `skeleton.bones`, pas dans `rig.json`) et en fait un `Mesh` simple, enfant de l'os `weapon` : il suit l'arme sans calcul. Matériau `style.material(danger.glint, { emissive })` propre à chaque ennemi, `polygonOffset` négatif pour passer devant l'arme, sans ombre. Visible seulement quand `action` vaut `windup` ; intensité `danger.glintEmissive` puis `danger.glintEmissivePeak` dans les 0,25 s avant le coup (bible §2.6.1). Coût : 2 appels au plus (2 jetons au plus, invariant du §6.1), 1 programme compilé au chargement, aucun matériau ni poids de GLB en plus. Au M1 et au M2, l'arme de secours est une forme à part : son propre matériau porte le reflet ;
  - un personnage inactif a `visible = false` et ne coûte rien.
- **Ombres** (ADR 005) :
  - soleil avec une carte de 2048 en `medium` et `high` (1024 en `low`) ; **boîte fixe** centrée sur l'arène, demi-côté de 22 m (`ambiance.shadow`) ;
  - **projettent et reçoivent** : combattants, mur du podium, portes et grilles, colonnes, tribune ;
  - **reçoivent seulement** : sable, gradins, mur arrière, tours d'extrémité, bannières, dallage sud, empereur ;
  - **ni l'un ni l'autre** : foule, télégraphes, ombres de contact, effets, ciel.
- **Télégraphes** : plans posés à y = 0,02, avec `depthWrite: false`, `polygonOffset` et un `renderOrder` au-dessus du sable et des ombres de contact. Une seule géométrie par forme, et la progression passe par un uniforme. Non éclairés, sans brouillard.
- **Post-traitement** : bloom du preset (0,25 / 0,5 / seuil 1,1), 5 niveaux, plus l'`OutputPass`, soit environ 14 appels de dessin.
- **Compilation des shaders** : `renderer.compile()` ne parcourt que les objets **visibles** (vérifié). Au chargement, on rend visibles un instant tous les objets des pools (chaque type d'ennemi, le boss, les télégraphes, les effets), on compile, puis on les masque. Sinon la première apparition du boss provoque un à-coup. La géométrie vétéran ne crée aucun programme (même nombre de composantes de `color`, ADR 004).
- **Qualité par défaut** : `medium` (densité de pixels 1,5 au plus, MSAA ×2). `high` reste proposé dans les options. Le mode test force déjà `medium`.

## 6. État du monde exposé (contrat lisible par les tests)

```ts
type Screen = 'title' | 'play' | 'upgrade' | 'pause' | 'victory' | 'defeat';
type WavePhase = 'intro' | 'fight' | 'clear' | 'upgrade' | 'done';
type EnemyKind = 'retiarius' | 'murmillo' | 'boss';
type AttackId = '' | 'thrust' | 'slash' | 'net' | 'slam';
type UpgradeId = 'damage' | 'vitality' | 'speed' | 'cooldown' | 'guard' | 'stamina' | 'crowd';
type PlayerAction = 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'block' | 'roll'
                  | 'special' | 'hurt' | 'stunned' | 'netted' | 'dead';
type EnemyAction = 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'hurt' | 'stunned'
                 | 'roar' | 'kneel' | 'dead';
interface GameStateSnapshot {            // copie JSON, construite seulement à la lecture (jamais par image)
  style: string; steps: number;          // existants (tests @styles et @boot)
  seed: number;
  time: number;                          // s de partie : avance à chaque pas de l'écran 'play', figé ailleurs
  screen: Screen;
  player: { x: number; z: number; heading: number;          // x, z existants (@boot)
            hp: number; hpMax: number; stamina: number; staminaMax: number;
            action: PlayerAction; actionTime: number;
            combo: number;                                   // coup de glaive en cours, 1 à 3 ; 0 sinon
            specialCooldown: number; specialCooldownMax: number;  // s restantes (0 = prêt) ; recharge actuelle
            netLeft: number;                                 // s de filet restantes (0 si libre), même en blocage
            invulnerable: boolean; god: boolean };
  enemies: { id: number; kind: EnemyKind; variant: number;  // 0 normal, 1 vétéran
             x: number; z: number; heading: number; hp: number; hpMax: number;
             ai: string; action: EnemyAction; actionTime: number;
             attack: AttackId; token: boolean }[];           // actifs, triés par id
  boss: { id: number; phase: 1 | 2 } | null;                // null hors de la vague 5
  wave: { index: number; total: number; phase: WavePhase;
          alive: number; queued: number; flawless: boolean };
  upgrades: { offered: UpgradeId[]; taken: UpgradeId[]; levels: Record<UpgradeId, number> };
  crowd: { excitement: number; favor: boolean; favorLeft: number };  // 0 à 100 ; Faveur ; s restantes
  score: number;
  stats: { kills: number; hitsTaken: number; flawlessWaves: number };
  emperor: 'seated' | 'thumbUp' | 'thumbDown';
  telegraphs: { id: number; owner: number; attack: AttackId; kind: 'band' | 'disc' | 'ring';
                x: number; z: number; angle: number; length: number; width: number;
                inner: number; radius: number; progress: number; lead: number }[];
  aim: { x: number; z: number; forced: boolean };
  camera: { x: number; z: number };      // point suivi
  sounds: { last: string[]; counts: Record<string, number> };  // 64 derniers sons demandés
}
```
- `state` ne contient **aucune mesure de temps réel** (i/s, ms) ni le meilleur score : le test `@boot` compare deux parties avec `toEqual`. Les mesures passent par `debug.*`, le meilleur score par `localStorage` (§13).

### 6.1 Valeurs fixées

| Champ | Valeurs et sens |
|---|---|
| `screen` | `title`, `play` (combat et intermède hors choix), `upgrade` (cartes, simulation figée), `pause`, `victory`, `defeat` |
| `wave.phase` | `intro` (bannière et grilles, 2,5 s ; le joueur bouge), `fight`, `clear` (applaudissements et soins), `upgrade` (pendant l'écran `upgrade`), `done` (partie jouée : victoire ou défaite décidée) |
| `wave.index`, `wave.total` | vague en cours de 1 à 5 (1 sur le titre), total 5 ; ennemis restants affichés = `wave.alive + wave.queued` |
| `player.netLeft` | temps restant pris au filet, en s ; 0 si libre. Il reste juste quand `action` vaut `block` sous le filet (CD-05) |
| `time` | +`STEP` à chaque pas où `screen` vaut `play` (annonce, applaudissements et arrêt sur impact compris) ; figé sur le titre, en pause, au choix d'amélioration, sur les écrans de fin |
| `player.action` | `idle`, `move` ; glaive : `windup`, `strike`, `recover` (avec `combo` de 1 à 3) ; `block`, `roll`, `special` (Tourbillon) ; `hurt` (coup reçu), `stunned` (garde brisée), `netted` (pris au filet) ; `dead` (genou à terre, défaite) |
| `enemies[].action` | `idle`, `move`, `windup`, `strike`, `recover`, `hurt`, `stunned` (interrompu ou déséquilibré), `roar` (rugissement de la phase 2), `kneel` (ennemis restants à la victoire), `dead` (au sol 2 s puis dans le sable) |
| `enemies[].ai` | communs : `enter` (entrée par une grille), `leash` (replacement après 5 s hors de l'arène), `halt` (fin de partie), `dead` ; rétiaire : `orbit`, `approach`, `attack`, `retreat` ; murmillon : `advance`, `attack` ; boss : `walk`, `attack`, `roar`. L'ai-programmer peut en ajouter : il les demande dans son rapport pour ce tableau |
| `enemies[].attack` | `''` hors attaque ; rétiaire `thrust` ; murmillon `slash` ; boss `thrust` (Estoc du trident), `net` (Filet), `slam` (Colère de Neptune) |
| `enemies[].token` | l'ennemi tient un jeton d'attaque. **Attaquant** (GDD critère 4) = `token === true` ; invariant testé : `action` vaut `windup` ou `strike` ⇒ `token`. Le boss compte pour un jeton pendant ses attaques (règle exacte : fiche `boss.md`) |
| `enemies[].id`, `telegraphs[].id` | compteurs qui partent de 1 à chaque partie ; un emplacement de pool réutilisé reçoit un nouvel id. `telegraphs[].owner` = id de l'ennemi |
| `telegraphs[]` | `kind` : `band` (thrust), `disc` (net), `ring` (slam). `band` : `x`, `z` = départ (le boss), `angle` = direction (même convention que le cap), `length`, `width` ; `disc` : `x`, `z` = centre, `radius` ; `ring` : `x`, `z` = centre, `inner` et `radius` (rayons intérieur et extérieur). Les champs inutiles valent 0. `progress` de 0 à 1, `lead` en s |
| `upgrades` | `offered` : 0 à 3 ids, non vide seulement sur l'écran `upgrade`, vidé après le choix ; `taken` : ids dans l'ordre des choix (doublons possibles) ; `levels` : les 7 ids, chacun de 0 à son maximum |
| `crowd` | `excitement` de 0 à 100 ; `favor` vrai pendant la Faveur ; `favorLeft` en s (0 hors Faveur) |
| `emperor` | `seated` ; `thumbUp` (victoire) ; `thumbDown` (défaite) |
| `boss.phase` | 1, puis 2 dès le seuil de 50 % de vie (une seule fois) |
| `sounds.last` | identifiants de son (§11), du plus ancien au plus récent, 64 au plus ; `counts` : nombre de demandes par identifiant depuis le début de la partie |

## 7. Modifications du moteur (M0 et M1)

| # | Modification | Fichiers | Propriétaire | Jalon | Preuve |
|---|---|---|---|---|---|
| 1 | **Souris dans `Input`, sans blocage du pointeur** | `engine/input.ts`, `main.ts` | lead-programmer | M0 | `tests/unit/input.test.ts` (cible d'événements factice) + smoke |
| 2 | **Ambiance lue depuis `config.json`**, sans toucher aux 9 styles | `engine/renderer.ts` ; `main.ts` ; clés de `config.json` | graphics-programmer ; lead-programmer ; game-designer (valeurs de l'art-director) | M0 | `tests/unit/ambiance.test.ts` (`sunOffset()`) + `npm run styles` inchangé + capture regardée par l'art-director |
| 3 | **Caméra 3/4 fixe qui suit** | `engine/camera.ts`, `main.ts` | lead-programmer | M0 | `tests/unit/camera.test.ts` + capture |
| 4 | **Couleurs par sommet et opacité dans `MaterialOptions`** | `engine/styles.ts` | graphics-programmer | M0 | `tests/unit/styles.test.ts` (9 styles × 2 options) + `npm run styles` |
| 5 | **GLB → `InstancedMesh`** | `engine/assets.ts` | lead-programmer | M1 | test unitaire sur une géométrie de fallback + foule ≤ 4 appels (`@perf`) |
| 6 | **Correctif `renderer.info.autoReset`** et mesure par passe | `engine/renderer.ts` ; `engine/debug.ts`, `hook.ts` | graphics-programmer ; lead-programmer | M0 | avec le bloom, `debug.info().calls` > 10 (au lieu de 1 aujourd'hui) |
| 7 | **Helper Blender `skeleton` / `rigid_skin` / `vertex_paint`** | `tools/blender/lib/gamedev_blender.py` | technical-artist | M1 | `npm run blender:build` d'un GLB de test + `tests/unit/rig-glb.test.ts` |

Détails :

1. **Input**
   - `pointerdown` sur le canvas donne les codes virtuels `Mouse0` (bouton gauche) et `Mouse2` (bouton droit). Ils vont dans les mêmes ensembles `down` et `hit` que le clavier, et `press`, `hold` et `release` les acceptent.
   - `pointerup` est écouté sur `window` : un bouton relâché hors du canvas ne reste pas enfoncé (QA_PLAN §7 n° 5).
   - Un `keydown` avec `event.repeat` est ignoré (touche maintenue : aucun nouvel appui, donc ni double choix ni double validation).
   - `contextmenu` est bloqué sur tout le document (UX §12). `blur`, et `visibilitychange` vers caché, relâchent touches **et** boutons.
   - `pointermove` met à jour `mouseX` et `mouseY` (pixels CSS dans le canvas). `ndc(out)` remplit un objet fourni par l'appelant, sans allocation. La dernière position est gardée quand le curseur sort.
   - **Actions** (par `KeyboardEvent.code`, donc identiques en AZERTY et en QWERTY) :
     ```
     forward: ['KeyW', 'ArrowUp']     back:  ['KeyS', 'ArrowDown']
     left:    ['KeyA', 'ArrowLeft']   right: ['KeyD', 'ArrowRight']
     attack:  ['Mouse0']              block: ['Mouse2']
     dodge:   ['Space']               special: ['KeyE']
     pause:   ['Escape', 'KeyP']      confirm: ['Enter', 'NumpadEnter']
     card1:   ['Digit1', 'Numpad1']   card2: ['Digit2', 'Numpad2']   card3: ['Digit3', 'Numpad3']
     mute:    ['KeyM', 'Semicolon']   debug: ['F3']
     ```
     `Semicolon` est la touche qui porte « M » en AZERTY (QA_PLAN §7 n° 6) ; l'écran affiche « M ». `Digit1` à `Digit3` marchent sans Maj en AZERTY (touches `&`, `é`, `"`).
   - On retire `run`, `jump`, `interact`, `mouseDX` et `mouseDY`, ainsi que `requestPointerLock()` de `main.ts` (M0-16 ; M0-12 les garde tant que `main.ts` les lit).
   - **Routage par écran** :
     - `attack`, `block`, `dodge` et `special` ne sont lus que sur l'écran `play` ;
     - sur les autres écrans, le clic va à l'interface : les éléments HTML au-dessus du canvas le reçoivent, le canvas ne le voit pas ;
     - `confirm` lance la partie sur le titre et rejoue sur la victoire ou la défaite ; `card1` à `card3` choisissent sur l'écran `upgrade` ; `pause` ouvre et ferme la pause sur `play` et `upgrade` ;
     - un choix (touche, clic sur une carte ou `pick(i)`) est appliqué au pas suivant, un seul par pas : les suivants sont ignorés.
2. **Ambiance**
   - `Graphics` reçoit une `ambiance` facultative, fusionnée au preset au démarrage : soleil (`color`, `intensity`, `elevationDeg`, `azimuthDeg`), hémisphère, ciel, brouillard (`near`, `far` ; couleur = `sky.bottom`) et ombre (`center`, `halfSize`, ADR 005). L'exposition et l'environnement restent ceux du preset (`palette.json` → `lighting`).
   - Elle ne s'applique qu'au style du jeu. `?style=<autre>` montre le preset brut, ce qui garde `npm run styles` comparable.
   - **Convention** (celle de l'art-director, bible §3.4) : `elevationDeg` = hauteur du soleil au-dessus de l'horizon ; `azimuthDeg` = direction **où se trouve le soleil** vu du point suivi (d'où vient la lumière), mesurée depuis le nord (−Z, haut de l'écran), positive vers l'est (+X, droite de l'écran) : 0 = haut, 90 = droite, 180 = bas, −90 = gauche.
   - `sunOffset(elevationDeg, azimuthDeg, distance, out)`, pur et sans allocation : `out = distance × (sin a · cos e, sin e, −cos a · cos e)`, avec e et a en radians.
   - **Valeurs** : celles de l'art-director dans `art/palette.json` → `ambiance.sun` (élévation 40°, azimut **−60°** au 2026-12-02 : ouest-nord-ouest, haut-gauche de l'écran), recopiées telles quelles par le game-designer dans `data/config.json` → `ambiance.sun`. Elles font foi ; ce document ne fixe que la convention et la formule.
   - **Contrôle** : `sunOffset(40, −60, 34.4)` doit donner (−22,8 ; 22,1 ; −13,2) à 0,1 près (`palette.json` → `lighting.sunCheck.offset`), et (−39,8 ; 38,6 ; −23,0) à 60 m (`offsetAt60m`). Vérifié le 2026-12-02 avec la formule ci-dessus : (−22,82 ; 22,11 ; −13,18) et (−39,80 ; 38,57 ; −22,98). `tests/unit/ambiance.test.ts` lit ces valeurs dans `palette.json` et `config.json` (jamais en dur), vérifie que `config.json` → `ambiance` égale `palette.json` → `ambiance` (hors `shadow`), et que les ombres partent vers le bas-droite (x > 0, z > 0).
   - En mode `default`, `placeSun()` place le soleil à 60 m du centre de la boîte d'ombre, dans la direction de `sunOffset()`. Avec `ambiance.shadow`, la boîte est fixe sur l'arène ; sans, elle suit le point regardé comme dans le modèle.
   - `setLightRig()` (artqa) ne change pas, sauf son centre, qui est celui de la boîte d'ombre.
3. **Caméra**
   - `ArenaCamera` est construite avec `config.camera` : `fovDeg`, `pitchDeg`, `distance`, `distanceMin`, `distanceMax`, `followRate`, `lookAheadFactor`, `lookAheadMax`, `edgeMargin`, `near`, `far`.
   - Le point suivi est le joueur, plus une avance vers la visée (facteur de 0,25, bornée à 2 m pour éviter toute dérive). Il est lissé en `1 - exp(-k*dt)` et reste dans l'ellipse de l'arène réduite de la marge.
   - La caméra met à jour ses propres matrices à chaque pas, ce qui permet de viser sans rendu.
   - `groundPoint()` coupe le rayon de la souris avec le plan y = 0, sans `Raycaster`.
   - Les tests vérifient :
     - la pose à 55° et 17 m ;
     - un quaternion identique après 600 pas ;
     - que le centre de l'écran vise le point suivi ;
     - une avance de 2 m au plus.
4. **Matériaux**
   - Les 3 fabriques (`std`, `toon`, `lambert`) reçoivent `vertexColors` et `opacity`. Une opacité sous 1 donne `transparent: true` et `depthWrite: false`.
   - `restyleModel()` recopie `vertexColors`, `opacity` et `transparent` du matériau source, faute de quoi un GLB coloré par sommet devient blanc dans les autres styles.
5. **Instanciation** :
   - signature : `instancedFromModel(url, count, fallback): Promise<THREE.InstancedMesh[]>` ;
   - un `InstancedMesh` par couple (géométrie, matériau), avec la transformation du nœud appliquée une fois à la géométrie ;
   - `castShadow` et `receiveShadow` à `false`, `instanceColor` prêt ;
   - `computeBoundingSphere()` à appeler après le placement des copies ;
   - le fallback en code s'utilise si le GLB manque ;
   - la géométrie du cache est partagée : jamais de `disposeTree()` sur ces maillages.
6. **Comptage des appels de dessin**
   - Dans `Graphics` : `renderer.info.autoReset = false`, et `renderer.info.reset()` au début de `render()`.
   - Aujourd'hui, l'`EffectComposer` remet le compteur à zéro à chaque passe. Mesuré le 2026-12-01 sur la build du modèle : `debug.info()` renvoie `{ calls: 1, triangles: 1 }`, soit l'`OutputPass` seule.
   - `measurePasses()` rend une image sans ombres (`shadowMap.autoUpdate = false`) et sans composer, ce qui donne la passe principale. Il rend ensuite une image complète pour le total. Le tout est exposé par `debug.passes()`.
   - **Temps de simulation** : `SimTimer` (`engine/debug.ts`) chronomètre chaque `stepWorld` dans un anneau de 1 200 pas alloué une fois. `debug.sim()` → `{ steps, avgMs, p95Ms }` (pas chronométrés depuis la dernière remise à zéro ; moyenne et p95 sur les 1 200 derniers au plus). `debug.simReset()` vide l'anneau et remet `steps` à 0 : une mesure s'écrit `setWave(4)`, `bot(true)`, quelques pas d'installation, `debug.simReset()`, `step(1200, false)`, puis `debug.sim()`, sans dépendre de ce qui a tourné avant.
7. **Helpers Blender** (ADR 001 et 004)
   - `skeleton(joints)` crée les **17 os** de `data/rig.json` (noms et parents) aux positions fournies par le script du personnage, dans la pose de repos de l'ADR 001. Il refuse un os absent ou en trop.
   - `rigid_skin(parts, armature, name)` lie chaque pièce à un seul os avec un poids de 1,0, joint les pièces, ajoute le modificateur Armature et le parent.
   - `vertex_paint(obj, hex, dark=0.25, layer=...)` peint la couleur finale dans un attribut de couleur, avec un dégradé plus sombre vers le bas. Le 1er attribut est **branché directement sur Base Color** (sinon l'exportateur n'écrit pas `COLOR_0`) ; le 2e (vétérans, `COLOR_1`) ne l'est pas.
   - Le personnage regarde −Y dans Blender ; il sort avec l'avant en +Z dans le GLB (vérifié, ADR 001). Le commentaire du helper qui annonce −Z est à corriger.
   - L'export garde le skin et aucune animation. Le rapport `ASSET_REPORT` ajoute `bones`, `skins`, `vertex_colors` (nombre de jeux) et échoue si un personnage n'a pas les 17 os.
   - `render_preview(..., pitch_deg=55)` fait l'aperçu à l'angle du jeu.

Autres changements, plus petits :
- **Hasard** : `makeRng` passe dans `src/game/rng.ts` (pur), avec `deriveSeed` et les 3 flux du §2.3. **`hook.ts` ne le réexporte plus** (décision du lead-programmer, M0-05) : `main.ts` et les tests l'importent depuis `src/game/rng.ts`, et `hook.ts` garde `params`, `manual`, `testMode`, `seedFrom()` et `install()`. `hook.ts` lit `location` dès son import et ne peut donc pas être chargé par Vitest. Lead-programmer et gameplay-programmer, M0.
- **`main.ts`** :
  - on retire `cameraYaw` ;
  - `?manual=1` démarre directement à l'écran `play` (début de la vague 1, phase `intro`), ce qui garde le smoke existant valable ; `&screen=title` permet de tester le titre ;
  - la chaîne de debug n'est construite que si le panneau est visible.

  Lead-programmer, M0.
- **`engine/rig.ts`** : lead-programmer, M1. **`view/` et `ui/`** : à partir du M1.
- **Compilation des shaders au chargement** (§5) : graphics-programmer et gameplay-programmer, M3.
- **`package.json`** : `"perf": "npm run build && playwright test --grep @perf"` au M1 (`DECISIONS.md`) ; `"bench": "npm run build && node tools/bench.mjs"` au M3. Lead-programmer.

## 8. Contrat `window.game` (`?manual=1&test=1`)

| | Existant dans le modèle, conservé | Ajouté |
|---|---|---|
| Lecture | `ready` ; `scene` (`'play'` et `'pause'` gardent leur sens) ; `state` (`style`, `steps`, `player.x`, `player.z`) | `scene` vaut toujours `state.screen` et prend aussi `title`, `upgrade`, `victory`, `defeat` ; `state` suit le contrat du §6 |
| Entrées | `press(code)`, `hold(code, on)` | les codes `Mouse0` et `Mouse2`, `Enter`, `NumpadEnter`, `Digit1` à `Digit3`, `Numpad1` à `Numpad3` ; `release(code)` ; `aim(x, z)` force le point visé et `aim(null)` rend la main à la souris |
| Temps | `step(n = 1, draw = true)` | — |
| Partie | — | `seed(n)` relance une partie complète avec la graine n ; `start()` quitte le titre ; `setWave(n)` (1 à 5, règle de `design/mechanics/waves.md` §7, validée) : ennemis présents et en attente retirés sans score ni événement `kill`, télégraphes vidés, puis vague n en phase `intro` ; le joueur garde vie, endurance et améliorations, le Tourbillon est prêt, `rng.upgrades` n'est pas touché (les offres restent celles de la graine, §2.3) ; `pick(i)` choisit l'amélioration i (0 à 2) au pas suivant et renvoie `false` hors de l'écran `upgrade` ou si i ≥ `upgrades.offered.length` ; `god(on = true)` ; `spawn(kind, x, z, variant = 0)` renvoie l'id, ou −1 si le pool est plein ; `kill(id?)` passe par la mort normale (événements, score), sans id : tous les ennemis actifs ; `bot(on = true)` ; `crowd(v)` règle `crowd.excitement` (0 à 100 ; à 100, la Faveur part au pas suivant), M2 |
| Debug | `debug.lightRig(rig)`, `debug.saturation(s)`, `debug.info()` → `{ calls, triangles, fps }` | `info()` donne les totaux de toutes les passes, et ajoute `geometries`, `textures` et `programs` ; `debug.passes()` → `{ main: {calls, triangles}, total: {calls, triangles} }` ; `debug.sim()` → `{ steps, avgMs, p95Ms }` ; `debug.simReset()` (§7 n° 6) |

- **Paramètres d'adresse** :
  - existants : `manual`, `test`, `seed`, `style`, `quality` ;
  - ajoutés : `screen=title|play`, `wave=N`, `god=1`, `bench=1`, `posebook=1` (M3).
- **Mode `bench`** : la boucle tourne normalement, avec le bot et le mode dieu. On joue la vague 4, puis le boss, pendant 30 s. La console affiche `[bench] avgMs p95Ms p99Ms calls triangles`.
- **Règle** : chaque nouvelle mécanique ajoute sa ligne ici et dans `state`, faute de quoi elle n'est pas testable.

### 8.1 Table de correspondance : noms du GDD et anciens noms → noms qui font foi

Le creative-director recopie cette table dans le GDD (§3.2 et §13, M0-04). Le qa-lead s'en sert pour `QA_PLAN.md` §0.4. « — » : pas d'équivalent, nom nouveau.

| GDD v0.1, ou ancien nom (TECH v1, QA_PLAN v1, bible v1) | Nom qui fait foi | Remarque |
|---|---|---|
| `state.scene` (GDD §3.2, §13) | `window.game.scene` = `state.screen` | valeurs au §6.1 |
| `title` | `screen = 'title'` | |
| `combat` | `screen = 'play'` et `wave.phase = 'fight'` | `wave.phase = 'intro'` pendant l'annonce |
| `interlude` | `screen = 'play'` et `wave.phase = 'clear'` (applaudissements, soins), puis `screen = 'upgrade'`, puis `wave.phase = 'intro'` de la vague suivante | |
| `upgrade`, `pause`, `victory`, `defeat` | identiques, dans `screen` | |
| `wave` | `wave.index`, `wave.total`, `wave.phase`, `wave.alive`, `wave.queued`, `wave.flawless` | |
| `runTime` (`state.runTime`, critères 2 et 8) | `state.time` | figé hors de l'écran `play` |
| `player.hp`, `player.stamina`, `player.x`, `player.z`, `player.action` | identiques | valeurs de `action` au §6.1 |
| `player.maxHp` | `player.hpMax` | la clé de config `player.maxHp` (GDD §5.1) ne change pas |
| — | `player.heading`, `player.staminaMax`, `player.actionTime`, `player.combo`, `player.netLeft`, `player.invulnerable`, `player.god` | |
| TECH v2 (1re rédaction) : événements `dodged`, `staminaDenied` | `roll` (départ de roulade) ; `denied` avec b = 0 | §4 ; + `swing` |
| `specialCooldown` (à la racine) | `player.specialCooldown` | + `player.specialCooldownMax` |
| `crowd` (jauge de 0 à 100) ; TECH v1 : `crowd.excitement` de 0 à 1 | `crowd.excitement`, **de 0 à 100** | une seule échelle : les points du GDD §9.1 |
| `favor` ; TECH v1 : `crowd.bonus` | `crowd.favor` | + `crowd.favorLeft` |
| TECH v1 : `crowd.combo` | retiré | le combo du glaive est `player.combo` ; le doublé (GDD §9.1) reste interne aux règles |
| `score` | `score` | |
| — (écrans de fin, GDD §10.1) | `stats.kills`, `stats.hitsTaken`, `stats.flawlessWaves` | temps : `time` ; vague atteinte : `wave.index` |
| `enemies[]` : `type` | `enemies[].kind` | `retiarius`, `murmillo`, `boss` |
| `enemies[]` : `state` | `enemies[].ai` et `enemies[].action` | valeurs au §6.1 |
| `enemies[]` : `attacking` | `enemies[].token` | + `enemies[].attack` (attaque en cours) |
| `enemies[]` : `hp`, `x`, `z` | identiques | + `id`, `variant`, `heading`, `hpMax`, `actionTime` |
| variante vétéran (GDD n° 17) | `enemies[].variant = 1` (0 = normal) | couleur : ADR 004 |
| phase 2 du Champion (GDD n° 18) | `boss.phase` | + `boss.id` ; `boss` vaut `null` hors de la vague 5 |
| Estoc du trident, Filet, Colère de Neptune | `thrust`, `net`, `slam` | dans `enemies[].attack`, `telegraphs[].attack`, les sons (§11) et les clés de config du boss |
| `telegraphs[]` : `kind` | identique : `band`, `disc`, `ring` | |
| `telegraphs[]` : `elapsed` | `telegraphs[].progress × telegraphs[].lead` | `progress` de 0 à 1 |
| `telegraphs[]` : `lead` | identique | + `id`, `owner`, `attack`, `x`, `z`, `angle`, `length`, `width`, `inner`, `radius` |
| `offer[]` | `upgrades.offered` | |
| `upgrades` | `upgrades.taken` (ordre des choix) et `upgrades.levels` (niveau par id) | |
| empereur (GDD n° 25 ; QA_PLAN §7 n° 4) | `emperor` : `seated`, `thumbUp`, `thumbDown` | |
| `sounds[]` | `sounds.last` et `sounds.counts` | identifiants au §11 |
| ennemis restants (GDD n° 26) | `wave.alive + wave.queued` | |
| meilleur score (GDD n° 37) | `localStorage` → `arena-gladiatoria.best` | pas dans `state` (§13) |
| — | `style`, `steps`, `seed` ; `aim.x`, `aim.z`, `aim.forced` ; `camera.x`, `camera.z` | existants ou outils de test |
| `pickUpgrade(i)` | `pick(i)` | i de 0 à 2 |
| `spawn(type, x, z)` | `spawn(kind, x, z, variant = 0)` | |
| `aim(x, z)` | identique, + `aim(null)` | |
| `god(on)` | `god(on = true)` | |
| `setWave(n)` | identique | |
| `Mouse0`, `Mouse2` dans `press` et `hold` | identiques, + `release(code)` | |
| `Enter` / `NumpadEnter`, `Digit1` `Digit2` `Digit3` (GDD §4) | actions `confirm`, `card1`, `card2`, `card3` | §7 n° 1, avec `Numpad1` à `Numpad3` ; `pick1..3` de l'UX §12 = `card1..3` |
| — | `ready`, `state`, `step`, `seed(n)`, `start()`, `kill(id?)`, `bot(on)`, `crowd(v)`, `debug.info()`, `debug.passes()`, `debug.sim()`, `debug.simReset()`, `debug.lightRig()`, `debug.saturation()` | |
| — | paramètres d'adresse `manual`, `test`, `seed`, `style`, `quality`, `screen`, `wave`, `god`, `bench`, `posebook` | |
| clé `boss.telegraphMin` (GDD §6.3) | `telegraph.minLead` | seule clé de l'avance minimale des télégraphes |
| élan d'au moins 0,5 s, sans clé (GDD §6) | `telegraph.minWindup` | |
| clé `enemies.maxAttackers` (GDD §6) | `limits.maxAttackers` | seule clé des jetons |
| TECH v1 : `limits.crowdMax` | `limits.maxSpectators` | évite la confusion avec la jauge |
| TECH v1 : 2 flux `rng.sim` et `rng.fx`, offre de 3 parmi 5 sur `rng.sim` | 3 flux `rng.sim`, `rng.fx`, `rng.upgrades` ; 3 parmi les éligibles (7 au M2) | §2.3 |
| TECH v1 et bible v1 : 15 os, `Float32Array(48)` | 17 os, `Float32Array(56)` | ADR 001 |
| bible v1 : `pelvis`, `arm_upper_l`, `arm_lower_l`, `hand_l`, `leg_upper_l`, `leg_lower_l` (et `_r`) | `hips`, `upperArm_L`, `foreArm_L`, `hand_L`, `thigh_L`, `shin_L` (et `_R`) | ADR 001 ; `weapon` et `offhand` gardent leur nom |
| bible v1 et QA_PLAN : matériau `Team` (« 3 avec `Team` ») | aucun : 2 matériaux, couleurs vétéran en `COLOR_1` | ADR 004 |
| TECH v1 : son `telegraph.windup` | `boss.windup.thrust`, `boss.windup.net`, `boss.windup.slam`, `enemy.windup` | §11 |
| TECH v1 et QA_PLAN : script `perf` au M3 | au M1 | `DECISIONS.md` |
| « 4 grilles » (GDD §1, §7, n° 1 ; TECH v1 §9) | **3 grilles** : `east`, `west`, `north` (réservée au boss), dans `data/levels/arena.json` | `DECISIONS.md`, incohérence 8 |

## 9. Budgets et mesure

| Budget | Valeur | Comment on le mesure | Outil | Jalon |
|---|---|---|---|---|
| Images par seconde | 60 i/s, p95 de l'image ≤ 16,7 ms | `?bench=1` sur un **vrai GPU** en 1920×1080, qualité `medium`, vague 4 pleine puis boss. `npm run bench` (`tools/bench.mjs`, lead-programmer) lance Chrome ou Edge par `PW_BROWSER`, sans SwiftShader, et relève la ligne `[bench]` | bench | premier relevé au M3, porte au M4 |
| Simulation | ≤ 2 ms par pas en p95, moyenne ≤ 0,5 ms | `debug.simReset()`, `step(1200, false)` en vague 4 pleine avec le bot, puis `debug.sim()`. C'est un coût CPU, valable même dans le navigateur logiciel | `@perf` | M1 (relevé), M4 (porte) |
| Allocations | 0 dans `step` et `render` ; moins de 1 ko alloué par pas en moyenne (tolérance de mesure) | CDP `HeapProfiler.startSampling` (avec les objets ramassés par le GC) sur 600 pas dessinés | `@perf` | M4 |
| Appels de dessin | ≤ 150 toutes passes comprises, cible d'environ 100 | `debug.info().calls` (après le correctif n° 6) sur la scène la plus chargée | `@perf` | M3, M4 |
| Triangles | ≤ 180 k dans la passe principale, ≤ 300 k toutes passes comprises | `debug.passes()` | `@perf` | M3, M4 |
| Triangles par modèle | joueur 3 000, rétiaire 2 500, murmillon 3 000, boss 4 500, spectateur 80 (800 copies au plus), empereur 600, filet 150 ; décor : 75 k au plus au total (`DECISIONS.md`), détail par asset dans `ART_BIBLE.md` §2.7 | `art/blender/budgets.json` : `blender:build` échoue au-delà | `blender:build` | M3 |
| Ennemis simultanés | ≤ 8 | pool fixe ; test unitaire : le 9e `spawn` renvoie −1 et la vague met le reste en file | Vitest | M1 |
| Programmes de shader | ≤ 30, et aucun nouveau pendant une partie | `info.programs.length` au chargement = après le boss | `@perf` | M3 |
| Mémoire GPU | géométries ≤ 150, textures ≤ 24, chiffres identiques après 3 parties | `debug.info()` | `@perf` | M4 |
| Tas JS | ≤ 120 Mo après une partie complète ; au plus +5 Mo après 3 parties, mesuré après un GC forcé | CDP `HeapProfiler.collectGarbage` puis `Runtime.getHeapUsage` | `@perf` | M4 |
| Build : JS | ≤ 900 ko minifié (base : 682 ko) | somme de `dist/assets/*.js` | `@perf` (lecture de `dist/`) | à chaque porte dès le M1 |
| Build : modèles | ≤ 1,5 Mo | somme de `dist/assets/*.glb` (le 2e jeu de couleurs des ennemis ajoute environ 60 ko, ADR 004) | `@perf` | M3 |
| Build : audio | ≤ 3 Mo | somme de `dist/assets/*.ogg` | `@perf` | M2 |
| Build : `dist` | ≤ 8 Mo | taille totale | `@perf` | Livraison |

Les i/s du navigateur logiciel (SwiftShader, utilisé par les tests) ne disent rien du vrai GPU. Le test `@perf` ne vérifie que les budgets qui ne dépendent pas du GPU. Les i/s viennent de `npm run bench`, et `PERF_REPORT.md` dit toujours sur quelle machine ils ont été mesurés.

Estimation des appels de dessin, scène la plus chargée (8 ennemis dont le boss, 3 télégraphes, foule en liesse) :

| Poste | Passe principale | Ombre |
|---|---|---|
| Sable, murs, gradins, tribune (modules instanciés, un appel par type et par matériau) | ≤ 13 | — |
| Colonnes (4 au plus), bannières instanciées, 3 portes et 3 grilles (`arena.json`) | ≤ 8 | — |
| Décor qui projette (mur, portes, grilles, colonnes, tribune, ADR 005) | — | ≤ 6 |
| Combattants (≤ 10 × 2 matériaux ; vétérans sans matériau en plus, ADR 004) | ≤ 20 | ≤ 20 |
| Empereur, anneau du joueur, ciel | ≤ 4 | 0 |
| Foule (3 `InstancedMesh`, souvent 1 ou 2 visibles) | ≤ 3 | 0 |
| Télégraphes (pool de 6), ombres de contact et effets (pools instanciés) | ≤ 9 | 0 |
| Reflet orange des élans (pièces d'éclat, 2 au plus) | ≤ 2 | 0 |
| Post-traitement (bloom à 5 niveaux et sortie) | environ 14 | — |
| **Total** | **environ 73** | **environ 26**, soit **environ 99** au total |

Estimation des triangles :
- passe principale : combattants 30 k au plus ; foule 64 k si les 3 gradins sont visibles (en général 20 à 45 k, car un gradin hors champ n'est pas dessiné) ; décor 75 k au plus (environ 35 k prévus par la bible) ; divers 5 k. Total : 174 k au pire, sous 180 k ;
- passe d'ombre : combattants 30 k et décor qui projette environ 16 k (35 k au plus), soit environ 46 k (65 k au pire) ;
- toutes passes : environ 220 k au pire, sous 300 k.

## 10. Tests par jalon

| Jalon | Vitest (règles, dans Node) | Playwright (navigateur) | Autres portes |
|---|---|---|---|
| **M0** | `loop` (existant) ; `input` (souris sur une cible factice, `pointerup` hors du canvas, actions `confirm`, `card1` à `card3`, `mute`) ; `camera` (pose, pas de rotation, visée au sol) ; `styles` (`vertexColors` et `opacity` sur les 9 styles) ; `ambiance` (`sunOffset()` contre `palette.json`) ; `rng` (3 flux répétables ; 1 000 tirages de `rng.sim` ou `rng.fx` ne changent ni l'autre flux ni les offres) ; `purity` (pas de `three`, de DOM, de `localStorage` ni de `Math.random` dans `src/game`) | `@boot` existant, inchangé (`?manual=1` démarre en `play`, KeyW fait monter le joueur vers le haut de l'écran) | `npm run build`, `npm run styles` |
| **M1** | `combat` (fenêtres actives, coup unique par cible, cône de blocage, invulnérabilité de la roulade, endurance) ; `collide` ; `player` ; `ai` (2 jetons au plus, replacement après 5 s) ; `waves` (machine à états, file quand le pool est plein) ; `upgrades` (3 distinctes, mêmes offres à graine égale quel que soit le combat ou `setWave`) ; `crowd` ; `telegraphs` (aucun dégât avant `telegraph.minLead`) ; `poses` (la pose de frappe pèse au moins 0,9 à l'image où le coup devient actif) ; **déterminisme** (même graine et mêmes intentions donnent le même état après 3 600 pas) | `@loop` : victoire (titre, `start()`, bot et mode dieu, 5 vagues, 4 choix, boss, écran de victoire), défaite (sans mode dieu, joueur immobile, écran de défaite, rejouer). Captures à chaque étape, regardées, et 0 erreur | `npm run smoke`, `npm run perf` |
| **M2** | validation de `waves.json` et `arena.json` ; chaque type d'ennemi ; les 3 attaques du boss ; chaque amélioration ; toutes les clés de texte présentes dans `fr.json` ; table `cues.ts` complète | un test par contenu : rétiaire et murmillon (dont le coup de face bloqué et le coup de flanc qui porte) ; boss (chaque télégraphe vu au moins 48 pas avant `telegraphImpact`) ; chaque vague atteinte par `setWave` puis vidée (aucun blocage) ; journal des sons par événement ; Faveur par `crowd(100)` | `npm run test:e2e` |
| **M3** | `rig-glb` (1 skin, 17 joints aux noms de `data/rig.json`, `COLOR_0` ; `COLOR_1` sur le rétiaire et le murmillon ; 2 matériaux au plus ; `hand_L` en x > 0 et `weapon` en z > 0 dans le GLB) | `@art` existant, plus les scènes ajoutées par le qa-tester (combat avec télégraphe, boss, foule en liesse) ; capture `?posebook=1` | `npm run blender:build`, `npm run artqa`, validation de l'art-director |
| **M4** | meilleur score calculé | `@perf` (tableau du §9) ; pause, options et rejouer ; perte de focus pendant une roulade ; redimensionnement ; meilleur score et options dans `localStorage` (valeur illisible tolérée) | `npm run bench` sur vrai GPU, `PERF_REPORT.md` |
| **Livraison** | tout | tout (`npm test`) | 0 bug bloquant ou majeur |

Les fichiers de test ont chacun un rédacteur, donné par `production/PLAN.md` §2 (qui fait foi) : en résumé, `tests/unit/**` au gameplay-programmer sauf les tests des modifications du moteur (chez leur auteur), `ai*` (ai-programmer), `levels` (level-designer), `audio*` (sound-designer), `text` (ui-programmer), `rig-glb` (technical-artist) ; `tests/e2e/**` au qa-tester, `perf.spec.ts` au performance-analyst.

## 11. Sons (résumé de l'ADR 003)
- Web Audio seule, avec les bus master, effets, foule, fanfare et interface. Les volumes sont en dB dans `config.json`, et la touche M coupe le son.
- Le contexte est créé suspendu et repris au premier geste du joueur.
- **Synthèse** : glaive (élan et impact), bouclier, parade parfaite, roulade, Tourbillon, trident, filet, élans, grille, interface.
- **OGG en CC0**, si la licence est vérifiée : boucle de foule, acclamations, clameur de Faveur, huées, fanfare de vague et fanfare de victoire.
  - Les fichiers sont découverts par `import.meta.glob`, donc un fichier absent n'est jamais demandé au serveur et la synthèse prend le relais.
  - Chaque fichier externe a sa ligne dans `assets/LICENSES.md` : auteur, lien, licence, modifications.
- **Identifiants** dans `src/audio/cues.ts`. Cette liste couvre le GDD §10.4 ; le sound-designer peut en ajouter, et les tests s'en servent :
  - combat : `sword.swing` (glaive dans le vide), `sword.hit` (impact), `shield.block` (blocage du joueur, coup dans le scutum), `shield.perfect` (parade parfaite), `stamina.denied` (refus faute d'endurance), `roll`, `special` (Tourbillon), `player.hurt`, `enemy.windup` (souffle de l'élan des ennemis normaux), `enemy.death`, `trident.thrust`, `net.throw`, `boss.windup.thrust`, `boss.windup.net`, `boss.windup.slam` (3 élans distincts du Champion), `boss.slam` (impact de la Colère de Neptune), `boss.roar` (phase 2) ;
  - arène : `gate.open` ;
  - foule et fanfares : `crowd.loop` (murmure qui suit la jauge), `crowd.cheer` (applaudissements), `crowd.favor` (clameur de Faveur), `crowd.boo` (huées), `fanfare.wave` (trompettes d'annonce), `fanfare.victory` ;
  - interface : `ui.click`, `ui.confirm`.
- Les sons sont demandés en fin de pas. Le journal `state.sounds` ne dépend ni de l'`AudioContext` ni du rendu.

## 12. Données

| Fichier | Contenu | Propriétaire |
|---|---|---|
| `data/config.json` | valeurs de réglage. Clés techniques (noms exacts, valeurs de départ) : `camera.{fovDeg, pitchDeg, distance, distanceMin, distanceMax, followRate, lookAheadFactor, lookAheadMax, edgeMargin, near, far}` ; `ambiance` = le bloc `palette.json` → `ambiance` recopié tel quel (`sun{color, intensity, elevationDeg, azimuthDeg}`, `hemi{sky, ground, intensity}`, `sky{top, bottom}`, `fog{near, far}`), plus `shadow{center: [0, 0], halfSize: 22}` (ADR 005) ; `limits.{maxEnemies: 8, maxAttackers: 2, maxTelegraphs: 6, maxSpectators: 800}` ; `telegraph.{minLead: 0.8, minWindup: 0.5}` ; `audio.{masterDb, sfxDb, crowdDb, fanfareDb, uiDb}` ; `quality: "medium"` | game-designer (valeurs d'ambiance et de caméra : art-director, `palette.json` → `ambiance`) |
| `data/levels/arena.json` | `version` ; `sand` et `playable` (demi-axes `halfX`, `halfZ` des ellipses : sable 15 × 11, jouable 13 × 9), `unplayableBand` (2 m) ; `wall` ; `playerStart` ; **3 grilles** `gates[]` : `east` (15 ; 0), `west` (−15 ; 0), `north` (0 ; −11, réservée au boss), chacune avec `id`, `x`, `z`, `inward`, `openingWidth`, `openingHeight`, `entry` (point d'entrée dans la zone jouable), `spawnSlots[]` (hors de l'arène, dans le tunnel) ; `columns[]` (4 au plus : `id`, `x`, `z`, `radius`, `height`) ; `tribune` ; `emperor` | level-designer |
| `data/levels/waves.json` | `version`, `milestone` (`"M1"` : murmillons remplacés par des rétiaires), `gateMinDistanceFromPlayer` (8 m) ; `waves[]` (5) : `number`, `nameKey` (clé de `fr.json`), `bossWave`, `hpMult`, `dmgMult`, `gates` (ids autorisés), `groups[]` dans l'ordre d'entrée, chacun `{ gate: "random" ou un id, enemies: [{ kind, variant, count }] }`. Le boss entre par `north` en vague 5 ; ses 2 rétiaires de renfort arrivent au M2 (M2-01). Le moment d'entrée d'un groupe est réglé dans `config.json` (`waves.nextGroupAlive`, `waves.nextGroupDelay`, GDD §7) | level-designer, avec le game-designer |
| `data/rig.json` | les 17 noms d'os dans l'ordre de l'ADR 001, leurs parents, les masques haut et bas du corps | technical-artist |
| `data/poses.json` | poses-clés en degrés, rangées par nom d'os, dans les axes du personnage au repos (ADR 001) | technical-artist |
| `data/text/fr.json` | tous les textes affichés | narrative-designer |

- **Une seule clé par règle** :
  - `telegraph.minLead` est la seule clé de l'avance minimale des télégraphes au sol (0,8 s, `DECISIONS.md`). Chaque avance d'attaque du boss (fiche `boss.md`) doit lui être supérieure ou égale : `config.test.ts` le vérifie, et `telegraphs.ts` prend le maximum des deux. La clé `boss.telegraphMin` du GDD n'existe pas ;
  - `telegraph.minWindup` est la seule clé de l'élan minimal des ennemis normaux (0,5 s, GDD §6, CD-03) ;
  - `limits.maxAttackers` est la seule clé du nombre d'attaquants simultanés (jetons, 2). La clé `enemies.maxAttackers` du GDD n'existe pas.
- **Améliorations** (format de `design/mechanics/upgrades.md` §6, validé) : `upgradeOffer.count` (3) ; `upgrades[]`, une entrée par id du §6 : `id`, `stat`, `op` (`"add"` ou `"mul"`), `value`, `max`, `weight`, et si besoin `heal` (PV rendus à la prise, `vitality`) ou `also` (`{ stat, op, value }`, 2e effet, `stamina`). Valeur dérivée = (base + Σ des `add`) × Π des `mul`, recalculée depuis la base à chaque prise (§3). Au M1, `weight: 0` pour `stamina` et `crowd`, ce qui les sort du tirage sans changer le code au M2.
- **Foule** : la jauge va de 0 à 100 ; gains, pertes et Faveur sont en points, sous `crowd.gain.*`, `crowd.loss.*` et `crowd.favor.*` (GDD §9.1).

Les règles reçoivent la configuration en paramètre (`newWorld(seed, cfg, levels)`). Les tests peuvent ainsi passer des variantes sans toucher aux JSON.

## 13. Dépendances et sauvegarde
- **Autorisées à l'exécution** : `three@0.187.0` seul, avec ses addons déjà utilisés : `GLTFLoader`, `SkeletonUtils`, `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `OutputPass`, `RoomEnvironment`, `BufferGeometryUtils`.
- **Outils** : ceux de `package.json`, sans en ajouter.
- **Refusées** : moteur physique (ADR 002), bibliothèque audio (ADR 003), framework d'interface, bibliothèque d'interpolation, gestionnaire d'état, CDN à l'exécution (tout est dans le build, le jeu marche hors ligne).
- **Ajouter une dépendance demande un ADR**, avec son poids mesuré dans le build et la date de sa dernière version.
- **Sauvegarde locale** (`localStorage`), deux clés séparées pour qu'une valeur abîmée ne fasse pas perdre l'autre :

  | Clé | Format (JSON) | Écrite |
  |---|---|---|
  | `arena-gladiatoria.options` | `{ "v": 1, "master": 0..1, "sfx": 0..1, "crowd": 0..1, "shake": true/false, "quality": "low"/"medium"/"high", "cameraDistance": 14..20 }` | à chaque changement d'option |
  | `arena-gladiatoria.best` | `{ "v": 1, "score": entier ≥ 0 }` | à l'écran de victoire ou de défaite, si le score dépasse l'ancien |

  - Lecture : clé absente → valeurs par défaut, sans message ; valeur illisible (JSON faux, `v` différent de 1, nombre non fini, hors bornes ou négatif) → valeurs par défaut et un `console.warn`, jamais d'erreur.
  - Écriture dans un `try/catch` (stockage plein ou interdit) : un `console.warn`, le jeu continue.
  - Version : `v` vaut 1. Une version inconnue est traitée comme illisible ; pas de migration en v1.
  - Code : `src/ui/save.ts` (ui-programmer, M4), seul module qui touche `localStorage`. Ni `src/game` (pureté) ni `state` (comparé par `@boot`) ne lisent le meilleur score.

## 14. Risques connus et parades

| Risque | Parade |
|---|---|
| Le GLTFLoader retire les `.` des noms d'os (`upperArm.L` devient `upperArmL`, vérifié dans 0.187) | noms avec `_L` et `_R` uniquement (ADR 001) ; test `rig-glb` |
| Personnage tourné de 180° ou gauche et droite inversées | avant du GLB en +Z vérifié le 2026-12-02 ; pivot de π dans `models.ts` ; `rig-glb` vérifie `hand_L` en x > 0 et `weapon` en z > 0 ; commentaire faux du helper à corriger (technical-artist) |
| Les couleurs par sommet ne sont pas exportées | attribut de couleur branché directement sur Base Color ; `vertex_colors` dans le rapport ; `COLOR_0` vérifié par `rig-glb` |
| Le 2e jeu de couleurs n'a pas le format du 1er (VEC4 contre VEC3 vu le 2026-12-02) et ferait compiler un 2e programme | copie au chargement avec le même nombre de composantes que `color` (ADR 004) ; nombre de programmes stable (`@perf`) |
| Le 2e jeu de couleurs fait dépasser 1,5 Mo de modèles | environ 60 ko prévus ; poids relevé au M3 dans `docs/asset-report.json` |
| Un personnage disparaît au bord de l'écran (sphère englobante figée) | `frustumCulled = false` sur les 10 combattants ; déplacement par l'objet racine |
| À-coup à la première apparition du boss ou d'un télégraphe | compilation au chargement avec les pools rendus visibles (§5) ; nombre de programmes stable (`@perf`) |
| Le compteur d'appels de dessin est faux avec le bloom | correctif n° 6 |
| Une requête 404 casse tous les tests e2e | aucun chargement par nom construit : modèles via `modelUrl()` (fichiers présents dans le dépôt), audio via `import.meta.glob` |
| Le smoke existant attend un déplacement sous KeyW dès le départ | `?manual=1` démarre à l'écran `play` |
| `hook.ts` ne peut pas être importé dans Node | `rng.ts` pur dans `src/game/` |
| Offres d'améliorations différentes à graine égale | flux `rng.upgrades` réensemencé par offre (§2.3) ; test `upgrades` avec des combats différents |
| Bouton de souris collé après un relâchement hors du canvas | `pointerup` sur `window`, relâchement sur `blur` et `visibilitychange` |
| Au M1, les personnages faits de `Group` dépassent le budget d'appels | toléré jusqu'au M3 (ADR 001) ; le budget est mesuré à partir des GLB |
| Une foule synthétisée peu crédible | OGG en CC0 vérifiés ; sinon solution de secours notée dans le rapport (ADR 003) |
| Les ombres du décor coûtent trop au vrai GPU | coupe prévue par l'ADR 005, mesurée par `npm run bench` au M3 |

## Historique
- **v2 (2026-12-02, M0-02)** : noms du `state` et des crochets validés contre le GDD §13 et complétés (§6, §6.1, §8), table de correspondance (§8.1) ; jauge de foule de 0 à 100 (`excitement`, `favor`) ; 3e flux `rng.upgrades` et 7 améliorations ; une clé pour l'avance des télégraphes (`telegraph.minLead`), une pour l'élan minimal (`telegraph.minWindup`), une pour les jetons (`limits.maxAttackers`) ; actions `confirm`, `card1` à `card3`, `mute` sur `KeyM` et `Semicolon`, `pointerup` sur `window` ; meilleur score et options dans `localStorage` (§13) ; 17 os et axe avant vérifié (ADR 001 révisé) ; vétérans sans 3e matériau (ADR 004) ; décor qui projette et boîte d'ombre fixe (ADR 005) ; soleil en `elevationDeg` / `azimuthDeg` qui renvoie aux valeurs de l'art-director ; sons du GDD §10.4 ; script `perf` au M1 ; démo remplacée au M0.
- v2.1 (2026-12-02, M0-02c) : alignement sur la bible v2 et `palette.json` v2 (M0-03) : soleil à l'azimut −60° avec la convention et les valeurs de contrôle de l'art-director, bloc `ambiance` recopié tel quel, brouillard de 30 à 120 m ; reflet orange de l'élan par une pièce d'éclat liée à l'os `weapon` (§5).
- v2.2 (2026-12-02, M0-02d) : demandes du game-designer et de l'ux-designer : événements `swing`, `roll` (au lieu de `dodged`), `denied` (au lieu de `staminaDenied`), sens de `heal` ; `player.netLeft` ; format `op`, `heal`, `also` et `upgradeOffer.count` (§12) ; règle de `setWave` validée (§8) ; `event.repeat` ignoré, menu contextuel bloqué sur le document.
- v2.3 (2026-12-02, M0-02f) : §2.3 aligné sur l'interface réelle de `src/game/rng.ts` (`RngStream { s }`, exports, `FX_KEY`, `UPGRADES_KEY`).
- v2.4 (2026-12-02, M0-02h) : `debug.simReset()` ajouté au contrat de mesure de la simulation (§7 n° 6, §8, §9).
- v1 (2026-12-01, étape 4) : première version.
