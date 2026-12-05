#!/usr/bin/env bash
# Deploy a sonic-bloom commit on the VPS.
# Runs as the forced command of the CI deploy key: checks out the requested commit in this
# clone, pulls its image from GHCR, and restarts the stack behind Traefik.
# Usage: deploy.sh <commit-sha>   (CI passes the sha as SSH_ORIGINAL_COMMAND)
set -euo pipefail

# Wrapped in main so bash parses the whole script before git checkout can rewrite it
main() {
  local sha="${1:-${SSH_ORIGINAL_COMMAND:-}}"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "usage: deploy.sh <40-char commit sha>" >&2
    exit 2
  fi

  # Sync this checkout to the deployed commit so compose config matches the image
  cd "$(dirname "$0")/.."
  git fetch --quiet origin
  git checkout --quiet --force --detach "$sha"

  # Pull and restart, then drop superseded images
  export IMAGE_TAG="$sha"
  local compose=(docker compose --project-name sonic-bloom --project-directory . -f deploy/compose.yml)
  "${compose[@]}" pull --quiet
  "${compose[@]}" up -d --remove-orphans --wait
  docker image prune -af --filter "label=org.opencontainers.image.source=https://github.com/KurtPreston/sonic-bloom" >/dev/null

  echo "Deployed $sha"
}

main "$@"
exit
