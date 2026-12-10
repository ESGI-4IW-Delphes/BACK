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

## Statut

- [ ] Serveur Express (endpoint `/health`)
- [ ] Pipeline CI/CD (Docker, GHCR, Swarm)
- [ ] Base de données et authentification
- [ ] Endpoints métier (campagnes, dossiers, commentaires)
