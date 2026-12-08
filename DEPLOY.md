# Mettre Arena Gladiatoria en ligne (coût nul, sans carte bancaire)

Pages officielles lues le **2026-12-04**. « non vérifié » : je n'ai pas pu le confirmer sur une page officielle. Rien n'a été créé, publié ni dépensé. Les offres changent : relis les pages citées avant de t'inscrire.

## Réglages réellement lus par le code (vérifié le 2026-12-08)
Un seul service : `npm run build:prod` puis `npm start` sert le client (`dist/`), `/health` et le WebSocket (`/ws` ou `/`) sur le même port. Aucune base de données, aucun secret, aucun fichier `.env` lu : tout vient des variables d'environnement (`server/config.ts`).

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | 8080 | Port d'écoute |
| `HOST` | `0.0.0.0` avec `npm start`, sinon `127.0.0.1` | Adresse d'écoute |
| `STATIC_DIR` | `dist/` avec `npm start` | Client construit |
| `ALLOWED_ORIGINS` | vide (toutes) | Origines autorisées à ouvrir le WebSocket, séparées par des virgules |
| `TRUST_PROXY` | 0 (0 à 5) | Proxys devant le serveur ; l'adresse du joueur est alors lue dans `X-Forwarded-For` |
| `MAX_ROOMS` | 10 | Salles |
| `MAX_CONNECTIONS` / `MAX_CONNECTIONS_PER_IP` | 150 / 20 | Connexions |
| `MAX_SPECTATORS` | 50 | Spectateurs par arène |
| `MAX_MESSAGE_BYTES` | 512 (256 à 512) | Taille d'un message |
| `ROOM_IDLE_SECONDS` | 600 | Fermeture d'une salle inactive |
| `METRICS_SECONDS` | absent | Ligne `[metrics]` périodique |

`SEED`, `VOTE_PERIOD`, `VOTE_OPEN`, `BET_COUNTDOWN`, `BET_OPEN`, `BET_START`, `BET_REFILL`, `BET_CAP` et `BET_MAX` servent aux tests : **ne les règle pas en ligne**.

- **Réglages de jeu** (`data/config.json`, section `online`) : intégrés au client et au serveur à la construction ; après modification, refais `npm run build:prod` et redéploie. Salles privées : `codeTries` (5 codes faux par session, 20 par adresse, par 60 s). Paris : `bet` (100 points au départ, 50 rendus à zéro, plafond 1000, mise 1 à 500).
- **Vie en ligne** : 200 points (`maxHp`) ; le solo garde `player.maxHp` (100). Rythme mesurable : `MEASURE=1 npx vitest run measure-balance` (bots de test, environ 1 min 30).
- **Durée d'un combat** : 5 minutes au plus (`matchSeconds`, 300 s), avec un vote de bête par minute (4 par combat allé au bout). Redémarrer le serveur ferme les salles en cours.
- **Client** : aucune variable de construction. En production il se connecte à `/ws` sur l'adresse de la page (`wss` si `https`). `?server=wss://…` impose un autre serveur ; `?quality=low` force le mode performance.
- **Client hébergé à part** (site statique, itch.io) : le solo fonctionne avec le contenu de `dist/` (chemins relatifs). L'en ligne n'y trouve le serveur qu'avec `?server=wss://TON-SERVEUR/ws` dans l'adresse, et `ALLOWED_ORIGINS` doit contenir l'origine du site. Une adresse fixée à la construction demanderait du code (non fait). Le plus simple reste le service unique.
- **Adresse des joueurs derrière un proxy** : si elle est la même pour tous, la limite de connexions et la limite de codes faux sont partagées (20 erreurs en une minute, tous joueurs confondus, bloquent la saisie d'un code pour tout le monde). Le serveur ne lit que `X-Forwarded-For`.
- **Données** : salles, points et paris en mémoire seulement, perdus au redémarrage ; pas de compte. Le navigateur garde langue, pseudo, réglages, guide déjà vu et jeton de reprise.
- **Paris** : points virtuels sans valeur réelle, aucun argent, aucun gain échangeable. N'y ajoute ni achat ni récompense.

## Verdict
- **Recommandé : Railway, offre Free.** 0,5 Go de RAM, jusqu'à 1 vCPU, 5 $ d'usage offerts par mois (dont la bande passante, à 0,05 $/Go : 100 Go au maximum si rien d'autre n'est consommé), sans carte. Envoi direct depuis ton PC : GitHub n'est pas obligatoire.
- **Solution de repli : ton PC + Cloudflare Quick Tunnel.** Ni compte ni carte.
- **Autre option : Render Free** (annexe A). Plus simple à chiffrer, mais seulement 0,1 CPU et 5 Go par mois.

## Comparaison
| Offre | Carte ? | WebSocket | Veille | Quotas | RAM / CPU | Bande passante | Disque | Code à changer | Retenu |
|---|---|---|---|---|---|---|---|---|---|
| Railway Free [1][2][3] | Non | Oui, sans limite de durée [4] | 5 à 10 min sans trafic sortant [3] | 5 $/mois, 1 projet, 3 services ; services arrêtés une fois les 5 $ consommés | 0,5 Go / 1 vCPU max | 0,05 $/Go pris sur les 5 $ | 1 Go éphémère [2] | Aucun (1 variable) | **Oui** |
| Render Free [5][6][7] | Non d'après [8] ; une carte peut être demandée au cas par cas : non vérifié | Oui [6] | 15 min sans requête ni message WebSocket entrant ; réveil environ 1 min | 750 h/mois ; redémarrage possible à tout moment | 512 Mo / 0,1 CPU | 5 Go/mois [7] ; sans carte, services suspendus jusqu'au mois suivant | Éphémère | Aucun | Option |
| PC + Quick Tunnel [9] | Non, aucun compte | non vérifié pour Quick Tunnel (pris en charge par le proxy Cloudflare [10]) | Tant que ton PC et le programme tournent | 200 requêtes simultanées ; « testing and development », sans garantie | Ceux de ton PC | Pas de quota annoncé : non vérifié | Ton disque | Aucun | **Repli** |
| Fly.io [11] | 1 $ de crédit sans carte ; les 5 $/mois exigent une carte | non vérifié | non vérifié | 3 machines max | non vérifié | décomptée du crédit | Volumes | Dockerfile et fly.toml | Non (carte) |
| Koyeb [12][13] | **Oui** (préautorisation de 29 $) | non vérifié pour le gratuit | 1 h sans trafic | 1 service gratuit ; la page tarifs ne l'affiche plus : maintien non vérifié | 512 Mo / 0,1 vCPU | 100 Go (FAQ) | 2 Go | Aucun probable | Non (carte) |
| Cloudflare Workers + Durable Objects [14][15][16] | non vérifié | Oui | Objet évincé quand il est inactif | 100 000 requêtes/jour, 13 000 Go-s/jour ; messages WebSocket entrants comptés 20 pour 1 | 128 Mo ; CPU Worker 10 ms par appel | Pas de frais de sortie annoncés pour le gratuit : non vérifié | Stockage SQLite 5 Go | **Réécriture du serveur** (salles en Durable Objects) | Non (travail) |
| Oracle Always Free [17][18] | **Oui** (carte et mobile) | Oui (machine virtuelle à toi) : non vérifié | Machine inactive 7 jours récupérable | ARM 2 OCPU, ou 2 petites VM AMD | jusqu'à 12 Go / 2 OCPU | 10 To/mois | 200 Go persistants | Administration Linux | Non (carte) |
| Autre tunnel : ngrok [19] | non vérifié (compte requis) | Oui | Pas d'expiration | 20 000 requêtes/mois | PC | 1 Go/mois | PC | Aucun | Non (1 Go) |
| Autre tunnel : Tailscale Funnel [20] | non vérifié (compte requis) | non vérifié | PC allumé | Bêta ; ports 443, 8443, 10000 | PC | Limitée, chiffre non publié | PC | Aucun | Non |

Conditions d'usage à connaître :
- Railway [21] interdit entre autres le minage, la revente de calcul, le contournement des quotas et les proxys. Un petit jeu n'y figure pas (lis la page entière).
- Render peut suspendre un service gratuit au trafic anormalement élevé [5].
- Cloudflare peut suspendre l'accès à ses services en ligne à sa discrétion [22].
- Texte intégral des conditions de Render, Fly.io, Koyeb et Oracle : non vérifié.

## Ce que consomme le jeu (test de charge du 2026-12-04)
Mesure antérieure aux salles privées, aux paris et au guide : non refaite depuis.

**Mesuré sur ce PC seulement** (i7-8750H, Windows 11, Node 24 ; serveur et clients simulés sur la même machine, sans TLS ni réseau réel). Rien n'a été mesuré chez un hébergeur. À refaire : `npm run load` (options en tête de `tools/load.mjs`). Clients : 5 joueurs par salle, 60 ordres/s, combats relancés, spectateurs qui votent et acclament, votes toutes les 8 s pour avoir souvent des bêtes. CPU en % d'un cœur de ce PC.

| Charge (salles + spectateurs) | CPU moyen (pire 5 s) | RSS max / tas max | Envoi total | Tick moyen / p95 / p99 / max (ms) | Retard de tick p95 / p99 / max (ms) |
|---|---|---|---|---|---|
| au repos | 0 à 6 % | 53 Mo (125 Mo vus certains lancements) / 9 Mo | 0 | non pertinent | non pertinent |
| 2 + 10 | 6 % (10 %) | 133 / 13 Mo | 0,19 Mo/s | 0,5 / 1,4 / 3,1 / 6 | 15 / 16 / 17 |
| **5 + 50** (140 s) | 15 % (23 %) | 146 / 20 Mo | 0,60 Mo/s = 2,2 Go/h | 1,8 / 5,6 / 9,6 / 23 | 15 / 17 / 46 |
| 5 + 50, tas limité à 64 Mo | 13 % (22 %) | 136 / 16 Mo | idem | 1,7 / 5,9 / 10,6 / 17 | 15 / 16 / 43 |
| 10 + 100 | 22 % (32 %) | 146 / 20 Mo | 1,21 Mo/s | 2,3 / 5,6 / 10,1 / 16 | 14 / 16 / 35 |
| 20 + 100 | 47 % (54 %) | 162 / 26 Mo | 1,88 Mo/s | 6,5 / 16 / 27 / 38 | 19 / 28 / 47 |

Un essai de 240 s à 5 + 50 (machine un peu occupée) donnait les mêmes ordres de grandeur (13 %, 147 Mo, retard p99 16 ms). Un essai court (20 s, début de combat, presque tous les joueurs en vie) est monté à 25 % de CPU. Aucune coupure ni erreur. Le retard de 15 ms vient surtout de la minuterie de Windows (il existe aussi au repos) ; sous Linux, non mesuré.

Par personne : joueur 12,8 ko/s reçus (46 Mo/h) et 4,5 ko/s envoyés ; spectateur 5,6 ko/s reçus (20 Mo/h). Ce sont les octets WebSocket, sans les en-têtes TCP/IP et TLS.

**Processeur bridé** (plafond dur Windows sur le seul processus serveur ; proche d'un quota d'hébergeur, pas identique) :
| Plafond (cœur de ce PC) | Charge | Résultat |
|---|---|---|
| 0,5 | 5 + 50 (tas 256 Mo) | comme sans bride |
| 0,2 | 2 + 10 | tient ; à-coups isolés (234 ms au pire) |
| 0,1 | 1 + 5 | tient ; retard p99 17 ms, 203 ms au pire |
| 0,1 | 2 + 10 | à-coups : retard p95 91 ms, p99 189 ms |
| 0,05 | 1 + 5 | **ne tient pas** : 54 ticks/s au lieu de 60, retard p95 198 ms |

### Coûts et limites (estimations calculées à partir des mesures)
Hypothèses : +15 % de bande passante pour les en-têtes ; vCPU d'hébergeur 2 fois plus lent qu'un cœur de ce PC ; mois de 730 h ; tarifs Railway [2] 10 $/Go-mois de mémoire, 20 $/vCPU-mois, 0,05 $/Go envoyé. Aucune de ces hypothèses n'est vérifiée chez l'hébergeur.

| Railway Free (0,5 Go, 1 vCPU, 5 $) | Coût par heure | Heures pour 5 $ |
|---|---|---|
| 1 salle de 5 | environ 0,019 $ | environ 260 h |
| 5 salles + 50 spectateurs (le maximum réglé) | environ 0,13 $, dont 0,12 $ de bande passante | environ 37 h |

- La mémoire (150 à 170 Mo sur 500) et le CPU (environ 0,3 vCPU estimé à 5 salles) ont de la marge ; **la bande passante est la limite**.
- Éveillé tout le mois sans joueurs : environ 1 à 3 $ perdus. Laisse « Serverless » activé.
- Réglage : `MAX_ROOMS=5 MAX_CONNECTIONS=75 MAX_SPECTATORS=20` (spectateurs par arène ; le total est borné par les connexions). C'est la charge 5 + 50 mesurée.
- **Render Free** (0,1 CPU, 5 Go/mois) : **1 salle et 5 spectateurs au plus**, soit environ 19 h par mois sans spectateurs, 13 h avec 5 (moins les chargements). Avec un vCPU 2 fois plus lent, on tombe au cas 0,05, qui ne tient pas : fluidité non garantie.
- **PC (tunnel ou réseau local)** : valeurs par défaut de `data/config.json` (10 salles, 150 connexions, 50 spectateurs par arène). Mémoire et CPU larges ; à pleine charge il faut environ 11 Mbit/s en envoi (estimation), à comparer à ta box si tu passes par le tunnel. La limite de 200 requêtes du Quick Tunnel reste au-dessus.
- Première visite complète : au plus environ 6,8 Mo (mesure antérieure, non refaite), négligeable en coût.

## Limites de Railway à accepter
- Les 30 premiers jours sont un **essai** (5 $ une seule fois, 1 Go de RAM, pas de mise en veille). À la fin, les services **s'arrêtent** : il faut passer au plan Free et redéployer [1].
- Compte non vérifié (sans GitHub, ou GitHub jugé trop récent) : essai à réseau restreint [1]. Effet sur ce jeu : non vérifié.
- En Free, pas de choix de la région [1]. La page des régions [23] parle d'une région préférée réglable : non vérifié pour le plan Free. Une région lointaine augmente la latence.
- Les salles vivent en mémoire : une veille ou un redéploiement les efface.

## À FAIRE PAR L'UTILISATEUR
Tout ce qui suit est à faire par toi : inscription, acceptation des conditions, envoi du code, arrêt. **N'ajoute jamais de carte.** Si un écran en exige une, arrête-toi et passe au repli.

### Étapes Railway (PowerShell)
1. Prépare une copie propre du jeu (sans historique git, sans captures). Depuis le dossier `GAME_DEV_TEAM`, après avoir vérifié que tes changements voulus sont commités :
   ```powershell
   git archive --format=zip -o "$env:TEMP\arena.zip" HEAD:games/arena-gladiatoria
   Expand-Archive "$env:TEMP\arena.zip" "$HOME\arena-deploy"
   cd "$HOME\arena-deploy"
   Remove-Item -Recurse -Force docs, design, production
   ```
   Le dossier `arena-deploy` ne doit pas déjà exister.
2. Vérifie que la copie se construit :
   ```powershell
   npm ci --include=dev
   npm run build:prod
   ```
3. Installe l'outil Railway [24] : `npm i -g @railway/cli`
4. Envoie le code [25] : `railway up`. Le navigateur s'ouvre : crée ton compte, lis et accepte les conditions. Accepte la création d'un projet et d'un service. **Ce premier déploiement échouera probablement au démarrage** : Railway lance `npm run build`, qui ne construit pas le serveur. C'est corrigé à l'étape suivante.
5. Règle les variables [26][27] :
   ```powershell
   railway variable set "RAILPACK_BUILD_CMD=npm run build:prod"
   railway variable set PORT=8080 TRUST_PROXY=1 MAX_ROOMS=5 MAX_CONNECTIONS=75 MAX_CONNECTIONS_PER_IP=60 MAX_SPECTATORS=20
   railway up
   ```
   Ne règle pas `HOST` (`npm start` écoute déjà sur 0.0.0.0). Si la construction dit que `vite` ou `tsc` est introuvable, remplace la commande par `npm ci --include=dev && npm run build:prod`.
6. Crée l'adresse publique [28] : `railway domain --port 8080`. Note l'adresse `https://….up.railway.app`.
7. Autorise seulement cette adresse (sans `/` final) :
   ```powershell
   railway variable set "ALLOWED_ORIGINS=https://TON-ADRESSE.up.railway.app"
   ```
8. Dans le tableau de bord, service puis réglages : chemin de healthcheck `/health` [29]. Vérifie que la commande de démarrage est `npm start` et que « Serverless » est activé après l'essai [3].
9. **Jour 30 au plus tard** : page https://railway.com/workspace/plans, choisis **Free**, puis `railway up` depuis `arena-deploy` [1]. Ne prends pas Hobby (payant).

Pour mettre à jour le jeu : supprime le contenu de `arena-deploy` sauf un éventuel dossier `.railway`, recopie (étape 1), puis `railway up`. Si l'outil ne retrouve pas le projet : `railway link`.

### Vérifier que ça marche
- `https://TON-ADRESSE/health` répond `{"status":"ok",…,"maxRooms":5,…}`.
- `https://TON-ADRESSE/online.html` : ouvre 2 fenêtres, crée une salle **privée** dans l'une, essaie un mauvais code puis le bon dans l'autre. Ouvre une 3e fenêtre en spectateur (sans code), lance le combat et parie dès l'ouverture. Change FR/EN.
- Sur un téléphone, en portrait et en paysage : guide, joystick et boutons (jamais essayé sur un vrai appareil).
- Essaie depuis un autre réseau (téléphone en 4G) et juge la latence.
- Journaux du service : les lignes `[ws] #… open ip=…` doivent montrer des adresses différentes pour des réseaux différents. Si elles sont toutes identiques, la limite par adresse est partagée : Railway documente `X-Real-IP` [4], alors que le serveur lit `X-Forwarded-For` (présence non vérifiée). C'est pourquoi la limite par adresse est fixée à 60.
- Surveille la consommation dans la page d'usage du compte.

### Arrêter
- Mettre hors ligne : `railway down` (retire le dernier déploiement réussi [30]), ou dans l'onglet Deployments, menu « … » puis **Remove** [31]. Répète s'il reste un déploiement actif.
- Tout effacer : supprime le projet dans ses réglages (libellé exact non vérifié). Puis `railway logout`.

## Repli : ton PC + Cloudflare Quick Tunnel
`cloudflared` est déjà installé sur ce PC (version 2026.10.6). Ailleurs : programme officiel [32].
1. Premier terminal, dans le dossier du jeu :
   ```powershell
   npm ci --include=dev
   npm run build:prod
   $env:HOST="127.0.0.1"; $env:PORT="8080"; $env:TRUST_PROXY="1"; $env:MAX_CONNECTIONS_PER_IP="60"
   npm start
   ```
2. Second terminal : `cloudflared tunnel --url http://localhost:8080` [9]
3. Partage l'adresse `https://….trycloudflare.com/online.html` affichée, seulement avec tes amis : quiconque la connaît peut entrer.
4. Vérifie : `/health` sur cette adresse, puis le test à 2 fenêtres ci-dessus.
5. Arrêt : `Ctrl+C` dans les deux terminaux. L'adresse cesse de fonctionner et change à chaque lancement.

Laisse `ALLOWED_ORIGINS` vide (adresse changeante). Le PC ne doit pas se mettre en veille. Le fournisseur et les joueurs passent par Cloudflare ; ton adresse IP publique n'est pas dans l'URL.

## Annexe A : Render (si Railway ne convient pas)
Render déploie depuis un dépôt Git : suis d'abord l'annexe B.
1. Crée un compte sur https://render.com, sans ajouter de moyen de paiement.
2. **+ New > Web Service**, connecte GitHub en donnant accès au seul dépôt du jeu, puis **Connect** [33].
3. Valeurs : Branch `main` ; Root Directory vide ; Language `Node` ; Region `Frankfurt` ; Compute **Free** ; Build Command `npm ci --include=dev && npm run build:prod` ; Start Command `npm start`.
4. Environment Variables : `TRUST_PROXY=1`, `MAX_ROOMS=1`, `MAX_CONNECTIONS=12`, `MAX_CONNECTIONS_PER_IP=12`, `MAX_SPECTATORS=5`. Ne règle pas `PORT` (fourni par Render, 10000 par défaut). Clique **Deploy**.
5. Après le premier déploiement : ajoute `ALLOWED_ORIGINS=https://TON-NOM.onrender.com`. Dans Settings > Health Checks, chemin `/health` [34].
6. Vérifie comme pour Railway. Arrêt : suspendre ou supprimer le service dans ses réglages (libellés exacts non vérifiés).

## Annexe B : mettre le jeu sur GitHub toi-même (dépôt privé)
### Ce que contient le dépôt parent, à ne pas publier tel quel
Contrôle fait le 2026-12-04 sur les fichiers suivis et l'historique :
- **Identité d'auteur** : tous les commits portent ton nom et ton adresse e-mail personnelle. Pousser le dépôt parent (ou un `git subtree split`) les publierait.
- Le dépôt parent contient aussi la configuration du studio (`.claude/` : agents, skills, autorisations dans `settings.json`), `CLAUDE.md`, des modèles et du code tiers sous licence. Rien de cela n'est utile à l'hébergeur.
- Aucun secret, adresse e-mail ni chemin personnel repéré dans les fichiers suivis (recherche par motifs : elle n'est pas exhaustive). Aucun dépôt distant configuré.

D'où la méthode : publier **la copie propre**, avec un historique neuf. Dépôts privés illimités en gratuit [35] ; Render accepte les dépôts privés [36].

1. Sur GitHub : Settings > Emails, coche **Keep my email addresses private** et copie ton adresse `…@users.noreply.github.com` [37].
2. Prépare la copie (étape 1 de Railway). Relis son contenu.
3. Crée sur GitHub un dépôt **Private**, vide (sans README, licence ni .gitignore) [38].
4. Dans `arena-deploy`, en remplaçant les trois valeurs en majuscules :
   ```powershell
   git init -b main
   git config user.name "TON-PSEUDO"
   git config user.email "TON-ADRESSE-NOREPLY"
   git add .
   git status
   git commit -m "Arena Gladiatoria"
   git log --format="%an <%ae> | %cn <%ce>"
   git remote add origin URL-DU-DEPOT
   git push -u origin main
   ```
   Avant le `push`, la commande `git log` ne doit montrer que ton pseudo et l'adresse noreply, et `git status` ne doit pas avoir listé `node_modules`, `dist` ni `.env`.

## Jouer en réseau local (gratuit, sans compte)
Ton PC héberge la partie, tes amis sont sur le même Wi-Fi (ou la même box). Rien ne passe par un hébergeur. Dans le dossier du jeu (après `npm ci --include=dev` la première fois) :
```powershell
npm run host:lan
```
La commande construit le jeu si nécessaire, démarre le serveur (port 8080, ou `$env:PORT`) et affiche l'adresse à partager, du type `http://192.168.1.20:8080/online.html`. Elle liste à part les cartes virtuelles et les VPN. `Ctrl+C` arrête tout.

- Tes amis n'ont qu'un navigateur à ouvrir. La page est en `http` simple : c'est prévu.
- L'adresse peut changer d'un jour à l'autre : relis celle qui est affichée.
- Si la page ne s'ouvre pas chez eux : pare-feu (ci-dessous), ou box en réseau « invité » ou Wi-Fi public qui isole les appareils (rien à faire dans le jeu).

### À FAIRE PAR L'UTILISATEUR
Seulement si tes amis ne peuvent pas se connecter. PowerShell **en administrateur** ; le jeu ne modifie aucun réglage lui-même.
1. Le réseau doit avoir le profil **Privé** (Private). Fais-le uniquement chez toi ou sur un réseau de confiance. Remplace le nom par celui affiché par la première commande :
   ```powershell
   Get-NetConnectionProfile
   Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
   ```
2. Ajoute la règle entrante, limitée aux réseaux privés et à ton sous-réseau (change 8080 si tu as changé de port) :
   ```powershell
   New-NetFirewallRule -DisplayName "Arena Gladiatoria LAN" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8080 -Profile Private -RemoteAddress LocalSubnet
   ```
3. Après la partie, retire-la :
   ```powershell
   Remove-NetFirewallRule -DisplayName "Arena Gladiatoria LAN"
   ```
4. Vérifie les règles déjà créées pour Node.js (fenêtre « Autoriser l'accès » acceptée ou refusée un jour). Une règle **Bloquer** l'emporte sur la tienne ; une règle **Autoriser** sur le profil **Public** ouvre Node.js sur les réseaux publics. Dans `wf.msc`, Règles de trafic entrant, « Node.js JavaScript Runtime » : désactive-les si tu n'en as pas besoin.

## Netlify Server
Docs lues le 2026-12-06, rien créé. Sources : [vue d'ensemble](https://docs.netlify.com/build/server/) · [limites](https://docs.netlify.com/build/server/limits/) · [cycle de vie](https://docs.netlify.com/build/server/lifecycle/) · [temps réel](https://docs.netlify.com/build/server/real-time/) · [API](https://docs.netlify.com/build/server/api/) · [configuration](https://docs.netlify.com/build/server/configuration/) · [annonce](https://www.netlify.com/changelog/2026-11-10-netlify-server-early-access/) · [plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/)
- **Free ?** Oui, mais en **Early Access** (API et comportement peuvent changer). Gratuit pendant l'Early Access ; ensuite facturé en crédits (mémoire en Go-h, CPU actif en vCPU-h), tarif non publié. Le plan Free a 300 crédits/mois, limite dure, « jamais facturé » ; un déploiement de production coûte 15 crédits (source : page de tarifs, non relue ici).
- **Carte ?** Les pages lues ne le disent pas pour Free : **non vérifié**. Une carte enregistrée n'est exigée que pour Personal et Pro.
- **Ressources (Free = taille `small` seulement)** : 1 Go de RAM, 1 vCPU **partagé** (moins de CPU quand la machine est occupée), 512 Mo de disque. Notre pic mesuré : 150 à 170 Mo ; le CPU partagé n'est pas mesurable à l'avance (notre test a échoué à 0,05 cœur).
- **Instances** : **une seule** sur Free. Cela convient à nos salles en mémoire (pas de partage entre instances à gérer).
- **Connexions** : environ 200 WebSocket par instance (« a couple of hundred »), hors requêtes simultanées (32 en `small`). Notre défaut est 150 connexions : compatible. Réponse `429` si saturé.
- **Veille** : une WebSocket ouverte **empêche** l'arrêt (arrêt après 5 min sans requête **ni connexion ouverte**). Mais une requête, WebSocket comprise, est **coupée après 30 min** sur Free (2 h sur Pro), et une instance est remplacée après 8 h ou à chaque déploiement : le client doit se reconnecter. Sans reconnexion dans les 5 min, l'instance s'arrête.
- **Salles en mémoire** : perdues à l'arrêt, au remplacement (8 h, déploiement). Une coupure de 30 min suivie d'une reconnexion à la même instance devrait reprendre la partie (jeton de reprise déjà dans `lobby.ts`, délai `reconnectSeconds`) : à tester, non vérifié.
- **Serveur inchangé ?** **Presque.** La logique (HTTP + `ws` sur `http.createServer`, `PORT`, mise à jour par `upgrade`) correspond au mode « le code démarre son propre serveur » [API]. Mais l'entrée doit être **`netlify/server/index.mjs`** : un petit fichier qui importe `dist-server/main.js` (lancé avec `--prod`, `HOST=0.0.0.0`), plus une commande de build `npm run build:prod`. Non vérifié : que `dist/` suive dans le paquet, la lecture de l'IP client (`TRUST_PROXY`), le réglage `path` (le serveur n'accepte les WebSocket que sur `/` et `/ws`). Le démarrage doit finir en 20 s (réponse) ; le premier visiteur après veille attend ce démarrage.
- **Recommandation : rester sur Railway Free.** Même gratuité sans carte, mais Railway est un conteneur ordinaire : aucun fichier à ajouter, pas de coupure à 30 min annoncée (WebSocket « sans limite de durée »), instance non plafonnée à 1 et prix déjà publié. Netlify Server est une Early Access (prix futur inconnu, 1 vCPU partagé, coupure à 30 min, carte non vérifiée). À reconsidérer à la sortie en GA si le prix en crédits est bas : l'essai coûterait un fichier d'entrée et un test de reconnexion.

## Sources (lues le 2026-12-04)
1. https://docs.railway.com/pricing/free-plan
2. https://docs.railway.com/pricing/plans
3. https://docs.railway.com/deployments/serverless
4. https://docs.railway.com/networking/public-networking/specs-and-limits
5. https://render.com/docs/free
6. https://render.com/docs/websocket
7. https://render.com/docs/outbound-bandwidth
8. https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026 (article daté du 2026-04-23)
9. https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/
10. https://developers.cloudflare.com/network/websockets/
11. https://fly.io/pricing.md et https://docs.fly.io/about/free-plan
12. https://www.koyeb.com/docs/faqs/pricing
13. https://www.koyeb.com/docs/reference/instances
14. https://developers.cloudflare.com/durable-objects/platform/pricing/
15. https://developers.cloudflare.com/workers/platform/limits/
16. https://developers.cloudflare.com/workers/platform/pricing/
17. https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm
18. https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
19. https://ngrok.com/docs/pricing-limits/free-plan-limits
20. https://tailscale.com/docs/features/tailscale-funnel
21. https://railway.com/legal/fair-use
22. https://www.cloudflare.com/website-terms/
23. https://docs.railway.com/deployments/regions
24. https://docs.railway.com/cli
25. https://docs.railway.com/cli/up
26. https://docs.railway.com/cli/variable
27. https://railpack.com/config/environment-variables
28. https://docs.railway.com/cli/domain
29. https://docs.railway.com/deployments/healthchecks
30. https://docs.railway.com/cli/down
31. https://docs.railway.com/deployments/deployment-actions
32. https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/
33. https://render.com/docs/your-first-deploy
34. https://render.com/docs/health-checks
35. https://docs.github.com/en/get-started/learning-about-github/githubs-plans
36. https://render.com/docs/web-services
37. https://docs.github.com/en/account-and-profile/how-tos/setting-up-and-managing-your-personal-account-on-github/managing-email-preferences/setting-your-commit-email-address
38. https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github
