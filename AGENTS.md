# nhl-stats — agent notes

Quick reference for AI assistants.

A web application for browsing NHL standings, team rosters, and player stats. Serves a single-page app that fetches data via an API proxy to the NHL API.

## Running

```bash
go run .
```

## Build

```bash
go build
```

Listens on `http://localhost:8080`.

## Architecture

| File | Purpose |
|------|---------|
| **main.go** | Server entry point; defines HTTP routes; embeds templates and static files; starts server on port 8080 |
| **api.go** | NHL API client (`nhlGet`); data model structs for standings, rosters, players, schedule, and season status detection |
| **eyewall.go** | EyeWall Analytics API client (`eyewallGetRaw`) with in-memory TTL cache for projected lines and salary cap/contract data; input validation helpers |
| **handlers.go** | HTTP handlers for index page and API proxy routes (`/api/season-status`, `/api/standings`, `/api/roster/{team}`, `/api/team/{team}/lines`, `/api/team/{team}/cap`, `/api/cap/teams`, `/api/player/{id}`, `/api/player/{id}/contract`, playoff & game routes) |
| **templates/index.html** | Single-page app shell with standings, salary cap, team (depth chart/roster/cap tabs), player, bracket, series, and game views |
| **static/app.js** | Client-side JS; fetches API routes and renders standings, cap overview, team depth chart/roster/cap tabs, player stats & contracts, and playoff views |
| **static/style.css** | Ice arena & scoreboard dark-themed responsive styling |

## API Routes

- `GET /` — serves the SPA
- `GET /api/season-status` — detects active playoffs vs. regular season/offseason using `/schedule/now` and `/playoff-series/carousel`
- `GET /api/standings` — proxies NHL standings
- `GET /api/roster/{team}` — proxies roster for a team abbreviation (e.g. `ANA`)
- `GET /api/team/{team}/lines` — proxies projected line combinations from EyeWall Analytics (30-min cache); enriches ambiguous forward lines (not exactly one `C`) with `faceoffsTaken` counts from NHL play-by-play for `basisGameId`
- `GET /api/team/{team}/cap` — proxies team salary cap & contracts from EyeWall Analytics (30-min cache)
- `GET /api/cap/teams` — proxies league-wide team salary cap totals from EyeWall Analytics (30-min cache)
- `GET /api/player/{id}` — proxies player landing page data by player ID
- `GET /api/player/{id}/contract` — proxies player contract & salary breakdown from EyeWall Analytics (30-min cache; 404 cached 15 min)
- `GET /api/playoff-bracket` — proxies current playoff bracket
- `GET /api/playoff-carousel` — proxies playoff series carousel
- `GET /api/playoff-series/{letter}` — proxies playoff series schedule
- `GET /api/game/{id}` — proxies gamecenter landing summary
- `GET /api/playoff-leaders/skaters` — proxies playoff skater stat leaders
- `GET /api/playoff-leaders/goalies` — proxies playoff goalie stat leaders

## Salary Cap Data Source

Contract and salary cap data comes from EyeWall Analytics (`github.com/ehlersio/nhl-contracts`, free and zero-secret). PuckPedia does not offer a public/free API and prohibits automated scraping, and the CapWages API requires a paid key. Because the upstream EyeWall dataset can contain occasional misparsed contract figures (e.g., `$18M` cap hits or `capHit` vs `totalValue / termYears` mismatches), the UI flags anomalous figures with warning badges/banners and links out to PuckPedia for verification.

## Deploy

### Automatic deploy (GitHub Actions + GCP OIDC)

Merging to `main` automatically deploys `nhl-stats` to `dunnage` via the `deploy` job in `.github/workflows/ci.yml` once the `build` job passes. It can also be triggered manually from the Actions tab via `workflow_dispatch` on `main`.

- **Authentication:** GCP Workload Identity Federation (OIDC) — **zero GitHub secrets** are stored.
- **Scope:** The `github-actions` WIF pool/provider is owner-scoped (`jesco39`) so sibling apps (`cask`, `whisky`, `guest-stay`) can reuse it, while the `nhl-stats-deployer` SA binding is strictly restricted to `jesco39/nhl-stats` on `refs/heads/main`. Instance metadata write permissions (`nhlStatsDeployerInstance`) are bound only on `dunnage`, and project-level permissions (`nhlStatsDeployer`) are limited to read-only metadata and `compute.zoneOperations.get` polling.
- **Binary:** Cross-compiles `GOOS=linux GOARCH=amd64 go build` (self-contained since `main.go` embeds `templates/*` and `static/*` via `//go:embed`), uploads to `~/nhl-stats-linux` (avoiding `/tmp` collisions with manual `./deploy.sh`) via `gcloud compute scp` with `--ssh-key-expire-after=5m`, atomically installs to `/opt/nhl-stats/nhl-stats`, restarts `nhl-stats`, and runs a health check against `https://nhl-stats.jesco39.com/`.
- **One-time GCP setup:** Run `bash deploy/setup-oidc.sh` (idempotent). Do **not** enable `enable-oslogin=TRUE` on `dunnage` without migrating existing local SSH keys used by `cask`, `whisky`, `guest-stay`, and `nhl-stats` (accepted trade-off: metadata-based SSH grants `nhl-stats-deploy` membership in `google-sudoers` on `dunnage`).

### Manual deploy (fallback)

```bash
./deploy.sh https://nhl-stats.jesco39.com
```

The script accepts a URL, hostname, or IP:
- **SSH key:** auto-loads `~/.ssh/google_compute_engine`
- **SSH user:** defaults to `jesco`
- **App dir:** `/opt/nhl-stats` on the VM
- **Port:** `8083` (set via `PORT` env var in systemd unit if overriding)

### Finding the VM

```bash
gcloud config set project jesco39-com
gcloud compute instances list
```

Same VM as `cask`, `whisky`, and `guest-stay` (named `dunnage`, zone `us-central1-a`, GCP project `jesco39-com`).

### What deploy.sh does

1. Cross-compiles the Go binary for `linux/amd64`.
2. `scp`s the binary, `templates/`, and `static/` to `/tmp` on the VM.
3. `sudo mv`s them into `/opt/nhl-stats` and fixes ownership.
4. `sudo systemctl restart nhl-stats`.

### First-time VM prep

Run once before the first `deploy.sh`:

```bash
ssh <vm-ip> 'bash -s' < deploy/setup-vm.sh
```

Also ensure `nhl-stats.jesco39.com` has an `A` record pointing at the VM's external IP.
