# Deploying

The site runs on NearlyFreeSpeech as one Node app that serves the web UI, the
API. The photos and videos live in a private Cloudflare R2 bucket; signed-in
visitors get temporary links to them.

- **App (code)** — merge to `main`. GitHub Actions
  (`.github/workflows/deploy.yml`) runs `build.sh`, then `deploy.sh`.
- **Photos + DB** — published from your computer at the end of every
  `./ingest-and-sync` run: photos to R2, then the database to the server
  (`push.sh`).
- **New computer** — `./ingest-and-sync` downloads whatever is missing from the
  gallery first (`pull.sh`).

Both deploys restart the server by touching `restart.txt`: the app exits when it
changes, and the NFSN daemon relaunches it.

## GitHub secrets

| Secret | Value |
| --- | --- |
| `NFSN_SSH_HOST` | `member_site@ssh.nyc1.nearlyfreespeech.net` |
| `NFSN_SSH_KEY` | Private half of a deploy-only SSH key (public half goes in the NFSN panel → Profile → SSH Keys) |
| `NFSN_KNOWN_HOSTS` | Output of `ssh-keygen -F ssh.nyc1.nearlyfreespeech.net` |

## Photo storage (once)

1. `npx wrangler login`, then `deploy/r2.sh` creates the private bucket.
2. Create two [R2 API tokens](https://dash.cloudflare.com/?to=/:account/r2/api-tokens)
   limited to that bucket: **Object Read & Write** for your computer and **Object
   Read only** for the site.
3. Put them in `.r2.env` at the top of this repo (never committed):

```ini
R2_ACCOUNT_ID=…
R2_BUCKET=photo-gallery
R2_WRITE_KEY_ID=…
R2_WRITE_SECRET=…
R2_READ_KEY_ID=…
R2_READ_SECRET=…
```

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
R2_ACCOUNT_ID=…
R2_BUCKET=photo-gallery
R2_READ_KEY_ID=…
R2_READ_SECRET=…
```

Then in the NFSN panel:

- **Daemon** — command `/home/protected/run.sh`
- **Proxy** — protocol `http`, base URI `/`, document root `/`, port `8084`
