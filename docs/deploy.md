# Deployment

Every push to `main` deploys to production automatically once lint, tests, and the build pass.

## Pipeline

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs `Lint, test, build` on every pull request. On pushes to `main`, [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs three jobs:

1. **Lint, test, build** calls `ci.yml` so broken commits never publish or deploy.
2. **Publish image** builds the [`Dockerfile`](../Dockerfile) and pushes `ghcr.io/kurtpreston/sonic-bloom`, tagged with the full commit sha and `latest`.
3. **Deploy** connects to the VPS over SSH and passes it the commit sha. The deploy key can do nothing but run [`deploy/deploy.sh`](../deploy/deploy.sh). That script checks out the commit, pulls its image, and restarts the stack in [`deploy/compose.yml`](../deploy/compose.yml). The server's existing Traefik proxy handles routing and TLS.

The image is currently nginx serving the static Vite bundle. When a server component arrives, replace the Dockerfile's final stage with the server and update the port in the compose labels.

## Repository secrets

| Secret | Value |
| --- | --- |
| `DEPLOY_SSH_KEY` | Private half of the deploy key |
| `DEPLOY_KNOWN_HOSTS` | `ssh-keyscan` output for the VPS |
| `DEPLOY_TARGET` | `user@host` for the VPS |

## VPS setup (one time)

```sh
git clone https://github.com/KurtPreston/sonic-bloom.git ~/sonic-bloom
echo "DOMAIN=drum.jorglebats.com" > ~/sonic-bloom/.env
```

Add the deploy key to `~/.ssh/authorized_keys`, restricted to the deploy script:

```text
restrict,command="$HOME/sonic-bloom/deploy/deploy.sh" ssh-ed25519 AAAA... sonic-bloom-deploy
```

Use the absolute path in place of `$HOME`. The host must also be logged in to `ghcr.io` with a token that can read packages, and attached to the external `traefik_proxy` Docker network.

## Manual deploy or rollback

On the VPS, run `~/sonic-bloom/deploy/deploy.sh <commit-sha>` with any commit that has a published image. You can also re-run the workflow from the Actions tab.
