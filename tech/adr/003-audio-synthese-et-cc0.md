# ADR 003 : audio mixte, synthèse WebAudio et fichiers OGG en CC0

- Date : 2026-12-01
- Statut : accepté
- Auteur : technical-director (propriétaire de la mise en œuvre : sound-designer)

## Contexte
- Le brief demande les épées, le bouclier, les cris de la foule et des trompettes entre les vagues. Une fanfare remplace la musique (périmètre verrouillé).
- L'équipe n'enregistre pas de sons. La synthèse rend bien les sons courts et percussifs (fer, bois, souffle, interface). Elle rend mal une foule humaine, et seulement de façon passable un cuivre.
- Une ressource externe n'est acceptée que si sa licence est vérifiée et inscrite dans `assets/LICENSES.md`.
- Les budgets imposent 3 Mo d'audio au plus, et 8 Mo au plus pour tout `dist`.
- Les tests Playwright échouent sur toute requête en échec ou toute réponse HTTP d'au moins 400 (`tests/e2e/helpers.ts`). Un fichier son absent ne doit donc jamais être demandé au serveur.
- Les navigateurs ne lancent le son qu'après un geste du joueur. Les tests ont besoin de savoir quels sons ont été demandés, même si l'`AudioContext` reste suspendu.

## Décision
- **Web Audio API seule**, sans bibliothèque. Le code vit dans `src/audio/` (sound-designer).
- **Synthèse** pour les sons de combat et d'interface : coup de glaive (souffle de bruit filtré), impact sur le métal (bruit court et partiels non harmoniques), blocage au bouclier (choc grave et cliquetis), roulade, coups du trident et du filet, élans des télégraphes, clics et validation de l'interface. La hauteur et le volume varient à chaque lecture, tirés d'un rng d'effets à graine, distinct de celui du gameplay.
- **Fichiers OGG Vorbis en CC0** pour :
  - la foule : une boucle d'ambiance, 2 ou 3 acclamations, des huées ;
  - les trompettes : une fanfare de début de vague et une de victoire.

  Ces fichiers ne sont utilisés qu'avec une licence vérifiée. Sources à chercher : Freesound et OpenGameArt filtrés sur CC0, Kenney. Pour chaque fichier, on inscrit dans `assets/LICENSES.md` le nom, l'auteur, le lien de la page, la licence et les modifications. Le format visé est l'OGG mono, de 96 à 128 kbit/s, soit environ 1,5 Mo au total.
- **Pas de 404 possible.** Les fichiers sont découverts par `import.meta.glob('../../assets/audio/*.ogg', { query: '?url', import: 'default', eager: true })`. Un fichier absent n'est jamais demandé au serveur : le son de synthèse de secours le remplace, avec un `console.warn` (jamais un `console.error`).
- **Bus de mixage** : master, puis effets, foule, fanfare et interface. Les volumes sont en décibels dans `config.json`, la touche M coupe le son, et les réglages sont modifiables dans les options. Le contexte est créé suspendu, puis repris au premier `pointerdown` ou `keydown`. Les OGG sont décodés dès le chargement (`decodeAudioData` marche avec un contexte suspendu).
- **Le son suit les événements du jeu.** Les règles émettent des événements (coup, blocage, roulade, mort, début et fin de vague, télégraphe, victoire). Une table pure `src/audio/cues.ts` associe chaque événement à un identifiant de son. Les événements sont lus à la fin de chaque pas de simulation, pas au rendu : `step(n, false)` donne donc le même journal que `step(n, true)`.
- **Journal lisible par les tests** : `window.game.state.sounds` contient les 64 derniers identifiants demandés et le nombre de lectures de chacun. Les demandes sont journalisées même si le contexte est suspendu ou le son coupé.
- **La foule suit la jauge** : le volume et le filtre de la boucle d'ambiance suivent l'enthousiasme. Une acclamation part au-dessus d'un seuil et à chaque fin de vague.

## Conséquences
- \+ Les tests sont déterministes et ne dépendent ni de l'`AudioContext` ni de la carte son.
- \+ Le jeu fonctionne même sans aucun fichier externe : le build et les tests restent verts.
- \+ Le build reste petit : environ 1,5 Mo d'OGG, moins de 3 Mo au pire. Aucune dépendance n'est ajoutée.
- − Sans OGG, la foule synthétisée (bruit filtré et modulé) ressemble plus à du vent qu'à des voix. C'est accepté comme solution de secours, et cela doit être noté dans le rapport du sound-designer.
- − L'OGG Vorbis est lu par Chrome, Edge et Firefox. Safari n'est pas une cible : s'il le devenait, il faudrait ajouter un `.m4a` et un nouvel ADR.
- − Le sound-designer doit garder une preuve de la licence de chaque fichier : lien et texte de la licence relevés au moment du téléchargement.

## Alternatives rejetées
- **Tout en synthèse** : la foule ne serait pas crédible, alors qu'elle est au cœur du pilier « spectacle ». Ce reste la solution de secours.
- **Tout en fichiers** : plus de vérifications de licence, un build plus lourd et moins de variations. Les sons de combat synthétisés suivent mieux les réglages du game-feel.
- **Howler.js ou Tone.js** : dépendances inutiles, la Web Audio API couvre le besoin.
- **Musique continue** : hors périmètre, une fanfare suffit.
- **Sons générés par un service externe ou de provenance incertaine, et licences CC-BY ou CC-BY-NC** : une provenance incertaine ou une clause NC est refusée. Le CC-BY imposerait des crédits ; il demande l'accord du technical-director et une ligne dans `CREDITS.md`.
