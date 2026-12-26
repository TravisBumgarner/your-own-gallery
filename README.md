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

- **Node.js 22+** — runs the orchestrator and the whole pipeline natively
- **Docker** — for face/dog detection; have it running, and the script starts that one container
- **ffmpeg** — for videos: `brew install ffmpeg`
- **Ollama** — for tagging; the script installs it (with Homebrew) if tagging runs on this computer

**Run**

```bash
git clone git@github.com:TravisBumgarner/your-own-gallery.git
cd your-own-gallery
./ingest-and-sync
```

That's it. Point it at your pictures folder and say where tagging runs (your last answers are filled in): it checks everything works, processes the photos, lets you name faces, and publishes them to your site. If it stops partway, run it again and choose resume. The browsable output (read-only DB + images + thumbnails) lands in `data/`.

## Configuration

`./ingest-and-sync` remembers your answers in `offline-processing/.cli-cache`; you
don't edit it by hand. For the server's own `.env` see **[`deploy/README.md`](deploy/README.md)**.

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
