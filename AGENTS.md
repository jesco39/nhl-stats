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
| **api.go** | NHL API client (`nhlGet`); data model structs for standings, rosters, and players; fetch functions |
| **handlers.go** | HTTP handlers for index page and API proxy routes (`/api/standings`, `/api/roster/{team}`, `/api/player/{id}`) |
| **templates/index.html** | Single-page app shell with standings, team, and player view sections |
| **static/app.js** | Client-side JS; fetches API routes and renders standings, roster, and player views |
| **static/style.css** | App styles |

## API Routes

- `GET /` — serves the SPA
- `GET /api/standings` — proxies NHL standings
- `GET /api/roster/{team}` — proxies roster for a team abbreviation (e.g. `ANA`)
- `GET /api/player/{id}` — proxies player landing page data by player ID

## Deploy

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
