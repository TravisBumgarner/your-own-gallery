# Your Own Gallery

Your whole Lightroom library, self-hosted and instant on your phone.

## Features

- Browse thousands of photos without lag
- Filter by camera, lens, date, rating, color label, and more
- Navigate by folder structure
- Search your entire library
- Semantic content search ("photos of mountains at sunset") via vision-LLM tagging
- People and pets search via local face recognition (label clusters once, search by name)
- See stats about your photography habits
- Works on phone and desktop
- Password protected
- Easy Lightroom export workflow

![Your Own Gallery Grid](docs/images/grid.png)
![Photo Detail Single Photo](docs/images/photo.png)
![Photo Stats](docs/images/stats.png)

Built with Expo (React Native + web), Express + Drizzle, and SQLite. Managed via npm workspaces.

## Setup

**Prerequisites**

- **Node.js 20+** — runs the orchestrator and the whole pipeline natively
- **Ollama** (optional) — only for text/semantic tagging. Install natively from <https://ollama.com> (Docker Ollama has no GPU on macOS)
- **Docker** (optional) — only for face/dog detection; the orchestrator starts that one container on demand

**Run**

```bash
git clone git@github.com:TravisBumgarner/your-own-gallery.git
cd your-own-gallery
./ingest-and-sync
```

That's it. The first run walks setup (tagging model, gallery password) and saves your answers; re-runs remember them. Then point it at a Lightroom export: it checks your setup, processes the photos, lets you name faces, and publishes them to your site. If it stops partway, run it again and choose resume. The browsable output (read-only DB + images + thumbnails) lands in `data/`.

> Windows: run `pwsh ./ingest-and-sync.ps1` instead of the shell script.

## Configuration

`./ingest-and-sync` writes both config files for you — `offline-processing/.cli-cache`
(pipeline) and `backend/.env` (serving). You don't edit them by hand. For the
server's own `.env` see **[`deploy/README.md`](deploy/README.md)**.

## Ingestion

All ingestion — turning raw photos into browsable, searchable data (ingest, content
tagging, face/dog detection + clustering, and cluster labeling) — lives in the
**`offline-processing/`** workspace. It's the single home for this; nothing in the
frontend or backend performs ingestion. Run it with `./ingest-and-sync`.

See **[`offline-processing/README.md`](offline-processing/README.md)** for setup,
configuration, model servers, and hardware/timing.

## Deployment

- **App** — open a PR and merge it to `main`; GitHub Actions builds and deploys it
  to NearlyFreeSpeech.
- **Photos** — run `./ingest-and-sync` and give it your Lightroom export folder;
  it publishes when it's done.

See **[`deploy/README.md`](deploy/README.md)** for secrets, server setup, and the
server's `.env`.

To use it like an app on your phone, open the site in Safari and choose **Share →
Add to Home Screen**.
