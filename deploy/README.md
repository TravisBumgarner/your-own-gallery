# Deploying

The site runs on NearlyFreeSpeech as one Node app that serves the web UI, the
API, and the photos from its own disk.

- **App (code)** — merge to `main`. GitHub Actions
  (`.github/workflows/deploy.yml`) runs `build.sh`, then `deploy.sh`.
- **Photos + DB** — published from your computer: `./ingest-and-sync` →
  **Serve / publish the gallery** → **Publish photos to your site** (`push.sh`).
- **Restore a new computer** — `./ingest-and-sync` → **Settings** → **Download
  the gallery from your server** (`pull.sh`).

Both deploys restart the server by touching `restart.txt`: the app exits when it
changes, and the NFSN daemon relaunches it.

## GitHub secrets

| Secret | Value |
| --- | --- |
| `NFSN_SSH_HOST` | `member_site@ssh.nyc1.nearlyfreespeech.net` |
| `NFSN_SSH_KEY` | Private half of a deploy-only SSH key (public half goes in the NFSN panel → Profile → SSH Keys) |
| `NFSN_KNOWN_HOSTS` | Output of `ssh-keygen -F ssh.nyc1.nearlyfreespeech.net` |

## Server setup (once)

Two files live only on the server, in `/home/protected`; deploys never touch them.

`run.sh` (`chmod +x`):

```sh
#!/bin/sh
exec "/usr/local/bin/node" "/home/protected/dist/index.js"
```

`.env`:

```ini
PORT=8084
NODE_ENV=production
DATABASE_URL=/home/protected/data/served.sqlite
STORAGE_URL=file:///home/protected/data/out
MODEL_CACHE_DIR=/home/protected/data/models/bge-small-en-v1.5
APP_PASSWORD=…
SESSION_SECRET=…
CORS_ORIGIN=https://your-site.nfshost.com
```

Then in the NFSN panel:

- **Daemon** — command `/home/protected/run.sh`
- **Proxy** — protocol `http`, base URI `/`, document root `/`, port `8084`
