# Kairos : Back

API de **Kairos**, plateforme interne de gestion de demandes de projets.
Les employés déposent leurs demandes pendant des fenêtres de temps (campagnes), puis une commission les examine.

> Projet annuel ESGI 4IW. Production : https://kairos.moraneta.fr

## Stack

- Node.js + Express
- PostgreSQL 17
- JWT (jsonwebtoken), bcrypt, Vitest et Supertest
- Sentry (surveillance des erreurs)
- Docker, déploiement sur Docker Swarm
- CI/CD : GitHub Actions, images publiées sur GHCR, déploiement déclenché par un tag `vX.Y.Z`

## Démarrage en local

```bash
npm install
cp .env.example .env
docker compose up -d
```

Appliquer ensuite les migrations (une fois) :

```bash
Get-Content db/001_init.sql | docker compose exec -T db psql -U kairos -d kairos
Get-Content db/002_invitations.sql | docker compose exec -T db psql -U kairos -d kairos
```

Lancer l'API : `npm run dev` (ou `npm start`).

L'API répond sur `http://localhost:3000/health`.
L'origine frontend autorisée par CORS se configure avec `CORS_ORIGIN` dans
`.env` ; par défaut, elle est `http://localhost:5173`.

### Variables d'environnement

| Variable | Rôle |
|---|---|
| `PORT` | Port de l'API (3000 par défaut) |
| `DATABASE_URL` | Connexion PostgreSQL |
| `JWT_SECRET` | Clé de signature des jetons |
| `CORS_ORIGIN` | Origine du front autorisée |
| `SENTRY_DSN` | DSN Sentry facultatif ; sans valeur, Sentry n'est pas initialisé |

### Authentification

Après application des scripts `db/001_init.sql` puis `db/002_invitations.sql` à
PostgreSQL et configuration de `DATABASE_URL` et `JWT_SECRET` dans `.env` :

- `POST /auth/register` accepte `email`, `password`, `firstName` et `lastName` en JSON.
- `POST /auth/login` accepte `email` et `password` en JSON et renvoie un jeton valable 8 heures pour un compte actif.
- `GET /auth/me` renvoie les informations du compte identifié par l'en-tête `Authorization: Bearer <token>`.
- `POST /auth/accept-invite` accepte un `token` d'invitation et un `password`, puis active le compte.

Le mot de passe doit faire au moins 8 caractères (vérifié côté serveur).

Les rôles sont lus depuis le jeton : une modification de rôle ou une suspension
n'invalide pas un jeton déjà émis avant son expiration. Elle prend effet à la
prochaine connexion.

### Campagnes

`GET /campaigns` liste les campagnes (tout utilisateur connecté).
`POST /campaigns` (admin) crée une campagne avec `name`, et facultativement
`description`, `budgetTotal`, `startsAt`, `endsAt`.
`PATCH /campaigns/:id/phase` (admin) fait passer la campagne en `ouverture`,
`fermeture` ou `cloture`. Un dossier ne peut être déposé que pendant `ouverture`.

### Dossiers

Les routes `/dossiers` nécessitent un jeton Bearer. `POST /dossiers` crée un
dossier dans une campagne en phase d'ouverture avec `campaignId`, `title` et,
facultativement, `content` et `budgetRequested`. `GET /dossiers` et
`GET /dossiers/:id` limitent l'accès aux dossiers de leur auteur, sauf pour
les rôles `commission` et `admin`.

`GET /dossiers/stats` (commission, admin) renvoie le nombre de dossiers et le
budget demandé par statut.

`PATCH /dossiers/:id/decision` accepte une décision `approved` ou `rejected`
pour un dossier en attente, une fois la campagne sortie de la phase `ouverture`.
`POST /dossiers/:id/comments` ajoute un commentaire.
Ces deux opérations sont réservées à `commission` et `admin`.
`GET /dossiers/:id/comments` est accessible à l'auteur du dossier ainsi qu'aux
rôles `commission` et `admin`.

### Utilisateurs

Les routes `/users` sont réservées aux administrateurs : `GET /users` liste les
comptes, `PATCH /users/:id/role` modifie leur rôle et
`PATCH /users/:id/status` les active ou les suspend. Un administrateur ne peut
pas modifier son propre statut.
`POST /users/invite` crée un compte invité à partir de `email`, `firstName`,
`lastName` et d'un `role` facultatif, et renvoie son jeton d'invitation.
Ce jeton doit être transmis de manière sécurisée ; il n'a pas d'expiration.

## Tests

```bash
npm test          # tests unitaires (base simulée)
npm run test:int  # test d'intégration (base kairos_test)
```

Les tests unitaires s'exécutent dans le pipeline avant chaque déploiement. Le
test d'intégration se lance à la main.

### Tests d'intégration

Créer une base PostgreSQL locale dédiée nommée `kairos_test` sur le port 5433,
accessible avec l'utilisateur `kairos` :

```bash
docker compose exec db psql -U kairos -d kairos -c "CREATE DATABASE kairos_test;"
```

Puis lancer `npm run test:int` depuis `BACK`. **Chaque exécution supprime et
recrée le schéma `public` de cette base** avant d'appliquer les migrations :
ne pas y stocker de données à conserver.

## Déploiement

Un tag `v*` lance les tests, publie l'image backend sur GHCR et déclenche le
déploiement Swarm via l'environnement GitHub `production`. Celui-ci doit définir
les variables `MASTER_HOST` et `GHCR_USER`, ainsi que les secrets
`SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`, `JWT_SECRET`, `POSTGRES_PASSWORD`,
`SENTRY_DSN` et `GHCR_PULL_TOKEN`. Le compte SSH `deploy` doit pouvoir utiliser
Docker sur le manager Swarm et accéder aux images GHCR.

Les secrets de l'application (`JWT_SECRET`, `DATABASE_URL`, `SENTRY_DSN`) sont
regroupés par le workflow dans un **Docker secret** versionné (`app_env_<tag>`),
monté dans le conteneur sous `/app/.env` : ils n'apparaissent donc pas dans
`docker service inspect`. Seul `POSTGRES_PASSWORD` reste une variable
d'environnement du service `db`.

Une mise à jour démarre le nouveau conteneur avant d'arrêter l'ancien
(`start-first`), vérifie son état (`/health`) et revient automatiquement à la
version précédente en cas d'échec. Un retour manuel est possible avec
`docker service rollback kairos_back`.

Le script conserve l'image front déjà déployée, ou utilise `kairos-front:latest`
au premier déploiement. La configuration Caddy route `/api` vers le backend.
Les scripts SQL copiés sur le serveur ne s'exécutent automatiquement que lors
de l'initialisation d'un volume PostgreSQL vide : les migrations ultérieures
doivent être appliquées séparément. Les volumes locaux nécessitent également une
planification adaptée en cas de déploiement Swarm sur plusieurs nœuds.

Le mot de passe PostgreSQL est inséré dans une URL de connexion : utilisez des
caractères compatibles sans échappement dans une URL.

## Statut

- [x] Serveur Express, connexion PostgreSQL, `/health`
- [x] Authentification JWT, rôles, invitation, suspension
- [x] Campagnes, dossiers, décisions, commentaires, statistiques
- [x] Tests unitaires et test d'intégration
- [x] Pipeline CI/CD (Docker, GHCR, Swarm)
- [x] Surveillance des erreurs (Sentry) et secrets Docker
- [ ] 2FA (bonus, non réalisé)

## Limites

- Pas d'envoi d'email : le jeton d'invitation est renvoyé à l'admin, et il n'expire pas.
- Pas de 2FA ni de limitation des tentatives de connexion.
- Jeton JWT non révocable : une suspension ou un changement de rôle n'est effectif
  qu'à la prochaine connexion (8 h maximum).
- `POST /auth/register` est public : les comptes sont normalement créés par
  invitation, et le front n'utilise pas