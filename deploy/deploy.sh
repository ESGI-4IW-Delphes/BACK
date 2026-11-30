#!/usr/bin/env bash
set -euo pipefail

cd ~/kairos

set -a
. ./.env
set +a

echo "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin

# On garde la version du front déjà en ligne ; sinon la dernière publiée
FRONT_IMAGE=$(docker service inspect kairos_front --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}' 2>/dev/null || echo "ghcr.io/esgi-4iw-delphes/kairos-front:latest")
export FRONT_IMAGE

docker stack deploy --with-registry-auth -c compose.swarm.yml kairos

docker stack ls
docker stack services kairos
