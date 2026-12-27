# offline-processing

Takes your photos and produces the gallery's searchable data — **text tags +
vector search, faces, and dogs**. Text tagging also needs a **vision LLM** over an
OpenAI-compatible API (e.g. Ollama); skip it and you don't.

## Running it

Everything runs natively through the one wizard, from the repo root:

```bash
./ingest-and-sync
```

It installs dependencies on first run, asks a few questions with your last answers
filled in, then processes your photos and publishes the gallery.
The only Docker it touches is the **vision-server** (faces/dogs), which it brings
up on demand — nothing else needs containers.

| Piece | What it does |
| --- | --- |
| `src/` | The pipeline tasks (`ingest` / `tag` / `detect-faces` / `cluster-faces` / `detect-dogs` / `cluster-dogs` / `publish`), run natively via `tsx` |
| `vision-server/` | Python sidecar: face + dog detection and embeddings (the one Docker container) |
| `src/label-app/` | Web UI to label face/dog clusters (`npm run label`; the wizard opens it for you) |
| `offline-processing.config.yaml` | Tuning knobs (committed) |
| `docker-compose.yml` | The vision-server, plus the auth gateway used by `./model-server` |

## How it runs

One straight line:

1. **Download** — starts at launch, before any question: everything on your site that isn't on this computer, checked
   file by file, so photos already in the gallery are recognized and skipped.
   After the first time it asks whether to check again.
2. **Import** — point it at your pictures folder and give a "since" date for
   videos (the latest video in the gallery by default). It counts what's new and
   asks before starting. Lightroom exports move into `pending-ingestion/` at the
   repo root (nesting preserved — `2023/Italy/beach.jpg` → keywords `2023`,
   `Italy`). Original videos are only copied, and the copies are deleted once
   published. Files dropped into that folder by hand are offered on the next start.
3. **Check** — asks where tagging runs, then tries your site, tagging, and face and
   dog detection for real before touching any files.
4. **Process** — ingest → tag (the first 5 open in your browser, to continue or stop) → faces/dogs → cluster. Tags/faces/dogs are saved
   per photo, so if it stops, the next start offers to **resume**.
5. **Name faces** — in the labeling UI.
6. **Publish** to your site, then **clean up**: originals move into
   `_already_processed/` inside the inbox so they aren't re-scanned.

Reads JPG, PNG, GIF, BMP, TIFF, WebP — not HEIC or RAW (convert those first) — and
videos: MP4, MOV, M4V, AVI, MPG, MTS.

**Videos** need ffmpeg (`brew install ffmpeg`). Each is converted to a 720p H.264
MP4 with its location removed, and its thumbnail comes from 10% in. Search tags come
from three frames (10%, 50%, 90%) shown to the model as one picture; faces and dogs aren't detected in videos. Really
large ones are listed at the end of the run.

**Lightroom:** install the preset (`File → Export → Right Click User Presets` →
`lightroom-export-presets/To Mobile Photo Gallery.lrtemplate`). It writes viewing
copies named `<name>_exported_for_viewing_locally.jpg` — **do not change that
suffix**. Export, then give `./ingest-and-sync` the export folder.

Lightroom's video export is currently broken, which is why videos come straight
from the library, without any edits or trims made in Lightroom. The "since" date
misses an older video added later, unless you set it back. iPhone Live Photo clips
are skipped.

## Configuration

**`.cli-cache`** (per-machine, gitignored) holds your answers and is written by
`./ingest-and-sync` (and `./model-server`) as you go — you don't edit it by hand:

| Key | Meaning |
| --- | --- |
| `DATABASE_URL`, `DESTINATION_DIRECTORY` | Local DB + image/thumbnail output |
| `MODEL_SERVER_HOST` / `_MODEL` / `_API_KEY` | Vision LLM for text tags |
| `VISION_SERVER_HOST` / `_API_KEY` | Vision server (defaults to the local container) |
| `GATEWAY_TOKEN`, `COMPUTE_HOST` | Set when pointing at a remote `./model-server` |

The staging inbox is **not** configurable — it's always `pending-ingestion/` at
the repo root.

**`offline-processing.config.yaml`** (committed) holds tuning knobs; omit any to
use its default:

| Path | Default | Controls |
| --- | --- | --- |
| `images.thumbnail.width` / `.quality` | `300` / `85` | Grid thumbnail size + quality |
| `images.full.maxDimension` / `.quality` | `null` / `90` | `null` = store originals untouched; a number downscales the longest edge |
| `images.blurhash.componentsX/Y` | `4` / `3` | Blurhash placeholder detail |
| `videos.shortEdge` / `.maxBitrateMbps` | `720` / `3` | Video resolution and size (3 Mbps is about 23 MB a minute) |
| `videos.largeFileMb` | `100` | Size at which a video is listed at the end of a run |
| `ingest.batchSize` | `20` | Images per parallel batch |
| `tagging.concurrency` / `.prompt` | `2000` / built-in | In-flight vision-LLM requests + tag prompt |
| `faces.detect.concurrency` / `dogs.detect.concurrency` | `4` / `2` | Detection parallelism |
| `faces.cluster.{eps,minPts,stickyAssignDist}` | `0.45 / 3 / 0.45` | Face clustering thresholds |
| `dogs.cluster.{eps,minPts,stickyAssignDist}` | `0.35 / 3 / 0.35` | Dog clustering (tighter — DINOv2 is noisier) |
| `labelApp.port` / `.sampleFacesPerCluster` | `5180` / `9` | Tagging UI port + crops per cluster |

The Python vision server's own knobs (`VISION_DET_SIZE`, `VISION_DOG_DET_CONF`,
`VISION_CONCURRENCY`) live in `docker-compose.yml`.

## Run the models on another machine

Two things do the heavy lifting: the **vision-server** (faces + dogs) and a
**vision LLM** for tags (Ollama). By default both run on this machine — the wizard
starts Ollama and the vision-server for you.

To offload them to a beefier box, run this on **that** machine:

```bash
./model-server
```

It starts Ollama (GPU) + the vision-server behind a single **token-protected
gateway** on `:8443` (raw ports stay closed) and prints its address + token. Back
on your main machine, enter those at the **"Where's the tagging model running?"**
prompt.

> The token crosses the LAN in cleartext (plain HTTP) — fine on a trusted network,
> tunnel it (VPN/SSH) otherwise. Stop the server with Ctrl-C (or
> `docker compose --profile server down` in `offline-processing/`).
>
> Face/pet data is biometric-class — the database the site
> runs on has the face/dog embeddings stripped, but publishing also uploads the
> full `ingest.sqlite` (embeddings included) to your server as an offsite backup.

## Hardware & timing

The AI steps are compute-heavy and **can take a long time** — plan for hours, not
minutes, on a large library:

- **Tagging** runs a vision LLM over every photo: far faster on a GPU,
  seconds-to-minutes per image on CPU. Offload it with `./model-server` (above).
- **Face/dog detection** runs the vision server (InsightFace / YOLOv8 + DINOv2) on
  CPU — fine for a personal library, but still minutes-to-hours at scale.
- **Clustering** (DBSCAN) is quick by comparison but scales with the face/dog count.
- First runs **download models** (~330MB vision server, ~34MB text embedder, plus
  your Ollama vision model), so the first pass is slower still.

Every step is **resumable** — tagging/detection only touch rows not yet done, so an
interrupted run (or a machine that needs to sleep) picks up where it left off. A
realistic workflow: add photos, then leave tagging/detection running overnight.

## Labeling

After detection + clustering, the wizard opens the labeling UI
(`http://localhost:5180`): toggle People/Dogs, name a cluster and **Save**,
**Ignore** noise, or **Merge** several into one. Your labels are reattached to the
clusters on the next run and survive re-clustering.
