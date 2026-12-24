#!/usr/bin/env bash
# The VM half of deploy-procedures-vm.sh: runs on the VM, in ~/cassy-proc-deploy. Don't run it by hand.
set -euo pipefail
container="$1"; shift
dir="$HOME/cassy-proc-deploy"
node_image=node:26-alpine
trap 'rm -rf "$dir"' EXIT

docker inspect "$container" >/dev/null 2>&1 || { echo "no container $container on this host" >&2; exit 2; }

echo "installing packages"
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$dir:/app" -w /app "$node_image" \
  npm ci --workspace server --workspace shared --no-audit --no-fund --loglevel=error

echo "deploying to $container"
# The password goes from the database container to the deploy container's
# environment, in this shell only.
CASSY_DB_PASSWORD="$(docker exec "$container" printenv MARIADB_ROOT_PASSWORD)"
export CASSY_DB_PASSWORD
docker run --rm --network "container:$container" --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e CASSY_DB_PASSWORD -e CASSY_DB_HOST=127.0.0.1 -e CASSY_DB_PORT=3306 \
  -v "$dir:/app" -w /app/server "$node_image" /app/node_modules/.bin/tsx src/db/deploy-procedures.ts "$@"
