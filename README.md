# Kairos : Back

API de **Kairos**, plateforme interne de gestion de demandes de projets.
Les employés déposent leurs demandes pendant des fenêtres de temps (campagnes), puis une commission les examine.

> Projet annuel ESGI 4IW, en cours de développement.

## Stack

- Node.js + Express
- PostgreSQL (à venir)
- Docker, déploiement sur Docker Swarm
- CI/CD : GitHub Actions, images publiées sur GHCR, déploiement déclenché par un tag `vX.Y.Z`

## Démarrage en local

```bash
npm install
npm start
```

L'API répond sur `http://localhost:3000/health`.
L'origine frontend autorisée par CORS se configure avec `CORS_ORIGIN` dans
`.env` ; par défaut, elle est `http://localhost:5173`.

### Authentification

Après application des scripts `db/001_init.sql` puis `db/002_invitations.sql` à
PostgreSQL et configuration de `DATABASE_URL` et `JWT_SECRET` dans `.env` :

- `POST /auth/register` accepte `email`, `password`, `firstName` et `lastName` en JSON.
- `POST /auth/login` accepte `email` et `password` en JSON et renvoie un jeton valable 8 heures pour un compte actif.
- `GET /auth/me` renvoie les informations du compte identifié par l'en-tête `Authorization: Bearer <token>`.
- `POST /auth/accept-invite` accepte un `token` d'invitation et un `password`, puis active le compte.

Les rôles sont lus depuis le jeton : une modification de rôle ou une suspension
n'invalide pas un jeton déjà émis avant son expiration.

### Dossiers

Les routes `/dossiers` nécessitent un jeton Bearer. `POST /dossiers` crée un
dossier dans une campagne en phase d'ouverture avec `campaignId`, `title` et,
facultativement, `content` et `budgetRequested`. `GET /dossiers` et
`GET /dossiers/:id` limitent l'accès aux dossiers de leur auteur, sauf pour
les rôles `commission` et `admin`.

`PATCH /dossiers/:id/decision` accepte une décision `approved` ou `rejected`
pour un dossier en attente. `POST /dossiers/:id/comments` ajoute un commentaire.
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

### Tests d'intégration

Créer une base PostgreSQL locale dédiée nommée `kairos_test` sur le port 5433,
accessible avec l'utilisateur `kairos`, puis lancer `npm run test:int` depuis
`BACK`. **Chaque exécution supprime et recrée le schéma `public` de cette base**
avant d'appliquer les migrations : ne pas y stocker de données à conserver.

## Statut

- [ ] Serveur Express (endpoint `/health`)
- [ ] Pipeline CI/CD (Docker, GHCR, Swarm)
- [ ] Base de données et authentification
- [ ] Endpoints métier (campagnes, dossiers, commentaires)
