[Bahasa Indonesia](README.md) | **English**

# Jangkau - Official Recommendations, All the Way to the Field

![Jangkau: from official MAGMA reports to per-site sheets and a BPBD dashboard](docs/img/jangkau-banner.png)

An app for BPBD (Indonesia's regional disaster management agencies) that gets official MAGMA Indonesia information to the people who have to act on it in the field, with a record of who has received it. Built for MAGMA API HACK 2026 (PVMBG – Geological Agency of Indonesia).

> Data source: MAGMA Indonesia, PVMBG. This app is not an official PVMBG warning channel and does not forecast volcano status or ash dispersal.

Whenever PVMBG publishes a volcanic activity report (VAR), a volcano eruption notice (VEN) or a VONA, Jangkau fetches it through the MAGMA API, shows the recommendation text exactly as published, draws the zone that the text describes when it can be mapped, and prepares a one-page sheet for every site inside the zone. The site's contact person opens the sheet and taps "Diterima" ("Received"). The BPBD operator sees which sites have received it and which have not.

- **Live demo:** ran on Azure (Jakarta region) during the hackathon, in live mode with data fetched from the MAGMA API, from 12 to 14 Dec 2026. The server has since been shut down; the full flow can still be run locally in replay mode (see [For judges](#for-judges), step 4).
- **Simulation demo:** <https://jangkau-prototype.vercel.app>. A Merapi scenario that runs in the browser; the operator flow can be tried without logging in.
- **Repo:** <https://github.com/poggymacello/jangkau>

## For judges

A summary for trying and checking Jangkau in a few minutes.

**1. The live demo (12–14 Dec 2026)**
- Server on Azure (Jakarta), live mode: the status of 69 volcanoes, plus VAR, VEN and VONA, fetched from the MAGMA API by the backend and updated automatically.
- Viewable without logging in: the status and zone map (`/dasbor`), the VAR/VEN/VONA timeline (`/linimasa`), the list of sites inside a zone (`/lokasi`) and a short story page (`/cerita`).
- Example QR info page for residents: SD Supiturang 3 primary school, Semeru (`/info/SMR-osm-w195365145`). The school is 11.6 km from the summit, outside the circular radius, but falls inside the zone because it lies along the Besuk Kobokan river corridor named in the recommendation text.
- Backend API specification: [backend/openapi.yaml](backend/openapi.yaml).

**2. Try the operator flow (approve a zone, send sheets, tap "Diterima")**
- This flow needs an operator account. Without one, the same flow can be tried in the [simulation demo](https://jangkau-prototype.vercel.app) (a made-up Merapi scenario, labelled SIMULASI) or in local replay mode (step 4 below).

**3. Check compliance**

| What is checked | Evidence |
|---|---|
| Volcano status matches MAGMA exactly | [docs/AKURASI_2026-12-12.md](docs/AKURASI_2026-12-12.md): 69 volcanoes compared with `/api/v2/volcano/list/status-date`, 0 differences, including through the public URL. Script: `backend/scripts/cek_akurasi.py` |
| MAGMA API usage: at most one login per hour, token reused, caching, ≥ 3 s gap between calls, documented endpoints only | [Use of the MAGMA API](#use-of-the-magma-api), `backend/app/gateway/`, `GET /api/kuota` |
| Every component is open source, including at runtime | [docs/KOMPONEN.md](docs/KOMPONEN.md) (licence list for all dependencies) |
| Security: credentials only on the server, HTTPS, security headers, dependency audit | [docs/KEAMANAN.md](docs/KEAMANAN.md), [docs/DEPLOY.md](docs/DEPLOY.md) |
| Required attribution, and real data kept apart from simulation | Attribution line on every view; [Status of each feature](#status-of-each-feature) |
| AI assistants used and what for | [docs/AI.md](docs/AI.md) |
| Full end-to-end test | [docs/UJI_ASAP_2026-12-13.md](docs/UJI_ASAP_2026-12-13.md) |

**4. After API access ended (Monday 14 Dec 2026, 07:00 WIB)**

The MAGMA credentials from the organisers were only valid during the event. After that, a running server keeps showing the last data it received, with a red data-age label ("mungkin usang", "may be outdated"), and never makes up new data. The full flow can still be tried without credentials in replay mode, which replays real MAGMA API responses stored in `fixtures/` (Lewotobi Nov 2024, Semeru, Anak Krakatau, Awu, Dukono):

```bash
git clone https://github.com/poggymacello/jangkau.git && cd jangkau
cp .env.example .env                        # JANGKAU_MODE=replay, no credentials
cd backend && pip install -r requirements.txt
python -m scripts.buat_operator juri        # paste the printed line into OPERATOR_AKUN in .env
uvicorn app.main:app                        # in another terminal: cd web/dashboard && pnpm install && pnpm dev
```

Then open <http://localhost:5173/dasbor>, log in as the operator, and step the scenario forward from the replay panel. Details in [Installation](#installation).

## Contents
0. [For judges](#for-judges)
1. [The problem](#the-problem)
2. [Features and how it works](#features-and-how-it-works)
3. [Use of the MAGMA API](#use-of-the-magma-api)
4. [Technology](#technology)
5. [Installation](#installation)
6. [Documents](#documents)
7. [Repository structure](#repository-structure)

## The problem

PVMBG recommendations are published as free text. Turning that text into a list of villages, hiking trails, ports or mines that must be informed is still done by hand in the regions, and there is no record of who has received the information.

| Problem | Evidence |
|---|---|
| Recommendations are text about distances and sectors. The volcano detail map on MAGMA shows a single marker with no circle or polygon, and locations are named only by regency | The team's review of the public magma.esdm.go.id pages (DOM structure of the volcano detail page), 8 Dec 2026 |
| Translating a radius into a list of villages is done in meetings | Agung 2017: ESDM released a list of ten villages within the 6 km radius, the result of a meeting at the Regent's office ([esdm.go.id](https://www.esdm.go.id/id/media-center/arsip-berita/daftar-sepuluh-desa-yang-masuk-dalam-radius-bahaya-6-km-dari-kawah-gunung-agung)) |
| Zones change within the same alert level | Lewotobi Laki-laki, 1 to 11 Nov 2024: 3 km radius, then 3.5 km, then 7 km; south-west to north-west sector 8 km, then 9 km. Original text in `fixtures/lewotobi_nov2024/var.json` |
| Many casualties are not village residents: hikers, journalists, miners | Marapi, 3 Dec 2023: 24 hikers killed ([mongabay](https://www.mongabay.co.id/2023/12/15/izin-pendakian-saat-marapi-status-waspada-ombudsman-nilai-ada-maladministrasi/)); Semeru, 19 Nov 2025: 187 people stranded at Ranu Kumbolo (detikJatim, article d-8218673) |
| Major impact can happen without a change in status | Anak Krakatau, 4 to 9 Sep 2026: every VAR stayed at Level III with a 3 km radius, while VENs and VONAs kept being issued (`fixtures/krakatau_sep2026/`) |
| No proof of who has received a warning | Semeru 2021: the Regent said a letter was received, residents said they were not told ([bisnis.com](https://kabar24.bisnis.com/read/20211207/15/1474722)) |
| Daily reports for supervisors and field plans (evacuation, logistics) are still written by hand every day, even though the data already exists | The team's interview with a BNPB expert staff member: staff write a report for their superiors by hand every day, and likewise a field plan for the officers who deploy (BPBD, the TNI armed forces or others). That work should be automated, with officers still reviewing and editing the result |

The main users are operators at the district/city BPBD emergency operations centre (Pusdalops). The second group is the people responsible for each site: village heads, hiking-post officers, and managers of ports, mines and tourist sites. Details in [PRD.md](PRD.md) §1 and §2.

## Features and how it works

### Flow
1. **Fetch.** The backend poller calls the MAGMA API every 180 seconds, with a cache per endpoint and a daily budget (about 1,550 calls per day), and stores every new VAR, VEN, VONA and status change.
2. **Parse.** The parser reads the recommendation text: radius, multiple sectors, bearing ranges, radii from another centre, and river corridors with their buffer distance. Parts it is sure about are drawn. If any part is uncertain, the result is flagged `perlu_cek` ("needs checking"): that part is shown as the original text, and the zone waits for operator approval before packages can be sent.
3. **Intersect and compare.** The zone engine intersects the zone with pre-computed site data, then compares it with the zone from the previous recommendation: which sites newly entered, stayed in or left. Each site has one sheet per zone. A VEN, VONA or status change that does not change the zone is added to the existing sheet's timeline, with no new sheet or notification. A new sheet is only created when the zone changes, for sites that newly enter the zone, or when the operator resends.
4. **Approve and send.** The operator checks the zone against the original text, approves it, then sends the packages. Each site gets a sheet link `/l/{token}` (via Web Push, ntfy, or copied into WhatsApp).
5. **Received.** The site's contact person opens the sheet on their phone and taps "Diterima" ("Received"). Once loaded, the sheet still opens with no signal.
6. **Monitor.** The operations panel shows which sites have received it and which have not. Residents who scan the QR code at a site open the info page `/info/{lokasi}`.

Zones in Jangkau are always labelled "based on PVMBG recommendation no. X, dated Y". A zone is not a KRB (official volcanic hazard zone map). Sites outside the zone are described as "not included in the current recommended radius". Jangkau does not issue evacuation or closure orders; that authority belongs to the local government, BPBD and site managers.

### Screenshots

<table>
  <tr>
    <td width="70%"><img src="docs/img/dasbor-bpbd.jpg" alt="BPBD dashboard: sites inside the zone, sheet receipt status, and zone map"></td>
    <td width="30%"><img src="docs/img/lembar-hp.jpg" alt="Site sheet on a phone with the official recommendation text and the 'I have received this' button"></td>
  </tr>
  <tr>
    <td><b>BPBD dashboard</b>: sites inside the zone, who has received the sheet, and sites that newly entered the zone.</td>
    <td><b>Site sheet on a phone</b>: the official recommendation text exactly as published, and the "Saya sudah menerima" ("I have received this") button.</td>
  </tr>
</table>

<sub>Screenshots from the Merapi simulation scenario (made-up receipt data). Data source: MAGMA Indonesia, PVMBG. Not an official PVMBG warning channel.</sub>

The following screenshots use real data: the live server on Azure (13 Dec 2026) and replay mode for Lewotobi Laki-laki, November 2024.

<table>
  <tr>
    <td width="50%"><img src="docs/img/semeru-live.jpg" alt="Live Semeru dashboard: radius zone and Besuk Kobokan river corridor drawn from the PVMBG recommendation text"></td>
    <td width="50%"><img src="docs/img/dasbor-3d.jpg" alt="Live Semeru dashboard in 3D mode: zone and river corridor over the terrain"></td>
  </tr>
  <tr>
    <td><b>Semeru, live data</b>: the radius and the Besuk Kobokan river corridor drawn from the recommendation text, with the original text in the left panel. Uncertain parts are marked "Perlu dicek operator" ("Needs operator check").</td>
    <td><b>3D mode in the dashboard</b>: the same zone and river corridor over the terrain, from the 3D button on the map.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/laporan-docx.jpg" alt="First page of the DOCX draft Daily Report and Field Plan for Lewotobi Laki-laki"></td>
  </tr>
  <tr>
    <td colspan="2"><b>Daily Report and Field Plan</b> (DOCX draft, Lewotobi replay mode): status and recommendation text quoted exactly, a delivery summary from the sheet data, a summary from a checked language model, and yellow fields for BPBD to fill in.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/img/merapi-3d-simulasi.jpg" alt="3D Merapi terrain labelled simulation: zone, river corridors, and positions of hiking groups"></td>
  </tr>
  <tr>
    <td colspan="2"><b>3D Merapi terrain with hiker positions</b> (SIMULATION, not MAGMA data): zone, river corridors, hiking trails, and group positions from the hiker and LoRa module.</td>
  </tr>
</table>

### Status of each feature

**Uses real MAGMA data** (directly from the API in live mode, or from real API responses stored in `fixtures/` in replay mode):

| Feature | Where in the code |
|---|---|
| Status and alert level of every volcano, shown exactly as on MAGMA | `backend/app/gateway/sumber.py`, `GET /api/gunung` |
| VAR, VEN and VONA timeline, including events that do not change status | `GET /api/gunung/{kode}/kejadian`, dashboard route `/linimasa` |
| Original recommendation text next to every zone | `backend/app/engine/zona.py`, `GET /api/zona/{id}` |
| Villages with estimated population, schools, health facilities, hiking trails and posts, ports, mines and tourist sites inside the zone, for five demo volcanoes (Awu, Lewotobi Laki-laki, Anak Krakatau, Dukono, Semeru). Site data comes from COD-AB, WorldPop and OSM, computed once and stored in the repo; sources and licences in [data/SUMBER.md](data/SUMBER.md). Other volcanoes have no site data yet, so their intersection is empty | `data/build.py`, `data/lokasi/{KODE}.geojson`, `GET /api/zona/{id}/lokasi` |
| Recommendation parser: radius, multiple sectors, bearing ranges, radii from another centre, river corridors and buffers. Test results and limits in [LAPORAN.md](backend/app/parser/LAPORAN.md) | `backend/app/parser/` |
| Zone diff against the previous recommendation | `backend/app/engine/diff.py`, `GET /api/zona/{id}/diff` |
| Zone approval and package sending by a logged-in operator | `POST /api/zona/{id}/setujui`, `POST /api/paket/kirim` |
| Tokenised site sheet with the "Diterima" button, also without signal | `backend/app/api/lembar.py`, dashboard route `/l/{token}` |
| Web Push (VAPID) and ntfy notifications | `backend/app/notify/` |
| Dated official quote card: the operator copies the official sentence exactly, with the source link | `backend/app/api/kutipan.py` |
| Info page for the QR code at each site | `GET /api/info/{lokasi_id}`, dashboard route `/info/{lokasi}` |
| 3D mode on the dashboard map: zone and river corridors over the terrain (AWS Terrain Tiles) | `web/dashboard/src/features/jangkau/components/relief.tsx` |
| Attribution line on every view: source, publication time, data age with a stale-data marker, and a note that this is not an official PVMBG channel | `Attribution` component, `atribusi` object in every response |
| Check that every volcano's level and status match MAGMA | `backend/scripts/cek_akurasi.py` |
| Replay mode for demos and development without credentials | `SumberReplay`, `POST /api/replay/langkah` |
| DOCX drafts of the daily report for supervisors and the field plan for officers who deploy (BPBD, TNI or other agencies), via the "Buat laporan" ("Create report") button on the Lokasi page. Status, official recommendation text, site list and receipt status are written exactly from the data; assembly points, routes and team assignments are left blank for BPBD to fill in. An optional summary is written by the Qwen3.8-27B language model (Apache-2.0) and then checked: the words "aman" ("safe") or "KRB", a level that differs from the data, or numbers not in the data cause the draft to be rejected and replaced with template sentences | `backend/app/api/laporan.py`, `backend/app/llm.py`, `web/dashboard/src/features/jangkau/laporan/` |

**Labelled simulation.** The following parts use a made-up Mount Merapi scenario and are always labelled SIMULASI on screen. The summit position, river corridors and sites come from OpenStreetMap, and the recommendation text is BPPTKG's 2026 text; the recommendation changes, publication times, contact people and confirmation status are made up. Details in [web/dashboard/README.md](web/dashboard/README.md).
- Hiker module: `/pendaki`, check-in form `/daftar/:trailId`, ticket `/tiket/:ticketId`.
- LoRa devices, gateways and sirens: `/perangkat`. Design in [docs/LORA_DAN_PENDAKI.md](docs/LORA_DAN_PENDAKI.md).
- 3D terrain and the view from a site: `/3d`.
- Sheet preview `/lembar/:id`.
- The whole dashboard when built with `VITE_JANGKAU_SUMBER=simulasi`.

**Production server:** ran on Azure (Jakarta) during the hackathon, with Caddy for HTTPS, systemd units and daily backups, as described in [docs/DEPLOY.md](docs/DEPLOY.md). Status accuracy check: [docs/AKURASI_2026-12-12.md](docs/AKURASI_2026-12-12.md).

## Use of the MAGMA API

Every call to MAGMA goes through one gate, `MagmaClient.get()` in [backend/app/gateway/client.py](backend/app/gateway/client.py). The browser never calls MAGMA and never holds credentials; the dashboard only calls Jangkau's own `/api/*`. This is enforced by the test `test_ui_tidak_memanggil_magma_langsung` in `backend/tests/test_kepatuhan.py`, which scans all of `web/dashboard/src`.

### Endpoints called by the code

Only the endpoints in this table are actually called. The list of allowed prefixes (`ALLOWED_PREFIXES`) is slightly wider, but prefixes not in the table are not used by any module.

| Endpoint | Used for | How often / cache TTL | Calling module |
|---|---|---|---|
| `POST /api/login/stakeholder` | Requesting a Bearer token | Only when there is no token, the token has less than 5 minutes left, or the API answers 401. The token is stored in `.cache/token.json` and reused until 00:00 UTC after `expired_at`. The time of the last login is stored too: the next login, including after a failed login or a restart, happens at the earliest one hour later | `client.py`, `_login()` |
| `GET /api/v2/volcano/list` | List of volcanoes: code, name, summit coordinates (zone centre), time zone | Every poller cycle, 3600 s cache | `sumber.py`, `SumberLive.daftar_gunung()`, called by `scheduler.run_once()` |
| `GET /api/v2/volcano/list/status-date` | Level and effective date of every volcano | Every poller cycle, 600 s cache. If it fails, the old list in the store is kept with its fetch time | `SumberLive.daftar_gunung()` |
| `GET /api/v2/volcano/ven?page=1` | Latest VENs: the trigger for each eruption, containing recommendation text | Every poller cycle, 170 s cache | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/vona?page=1` | Latest VONAs: colour code, ash height and direction, shown as text with no dispersal model | Every poller cycle, 170 s cache | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/var/{kode}` | Latest VAR and recommendation text for each monitored volcano | One call per volcano, 1800 s cache (VARs are issued every 6 hours). Monitored volcanoes: `JANGKAU_PANTAU` (default `LWK,KRA,DUK,SMR,AWU`) plus every volcano at Level III or IV; above the daily soft limit, only `JANGKAU_PANTAU` | `SumberLive.kejadian_baru()` |
| `GET /api/v2/volcano/var/filter`, `/ven/filter`, `/vona/filter` | History by date range, for building replay fixtures | Run by hand, once per fixture update, all pages up to 10 pages, no cache | [backend/scripts/ambil_fixtures.py](backend/scripts/ambil_fixtures.py) |

`SumberLive.riwayat_filter()` (the `*/filter` endpoints, 600 s cache) is already available for per-volcano history, but no route calls it yet.

### Calling rules
- **At most one login per hour.** The token is stored on the server and reused. A new login only happens in the three cases in the table; there is no login per request.
- **Caching and gaps.** Each response is cached in memory per path and parameters for the TTL in the table. There is a gap of at least 3 seconds between two network calls (`MIN_GAP_SECONDS`). The poller runs every 180 seconds (`POLL_INTERVAL_SECONDS`, default 180; values below 60 are raised to 60). The TTLs limit the call rate even if the interval is reduced.
- **Daily budget.** Every request to MAGMA is counted per UTC day in `.cache/kuota.json` (reset at 00:00 UTC, 07:00 WIB). Estimate with 10 VAR volcanoes: VEN and VONA 2 x 480, VAR about 450, status-date about 120, list 24, about 1,550 per day in total. At 3,500 (`MAGMA_BATAS_LUNAK`), VAR is fetched only for `JANGKAU_PANTAU`; at 4,500 (`MAGMA_BATAS_KERAS`), no new requests are made until the reset. Limits quoted from the API documentation: 60 per minute and 5,000 per day per app_id. `GET /api/kuota` shows today's count per endpoint.
- **429 responses.** The client reads `Retry-After` and holds all requests until that time has passed, also across restarts. Meanwhile the store keeps serving the last data with its original fetch time.
- **Documented endpoints only.** Paths outside `ALLOWED_PREFIXES` are rejected before any request goes out.
- **One live machine.** Only one team machine uses `JANGKAU_MODE=live`. Other members use replay, so credentials are not shared and the login limit is not exceeded.
- **Replay mode.** `SumberReplay` reads real API responses stored in `fixtures/` (fetched on 11 Dec 2026 with `ambil_fixtures.py`) and plays them back in chronological order, one event per step. This mode never touches the network; CI always runs in it. Scenarios: `lewotobi_nov2024`, `krakatau_sep2026`, `dukono_mei2026`, `semeru_des2026`, `awu_des2026`, or `semua` (all).

The public CAP endpoints (`/api/public/cap/*`) are not called by the code yet. A proposal for mapping structured recommendations to CAP is in [docs/USULAN_PVMBG.md](docs/USULAN_PVMBG.md).

## Technology

| Layer | Components |
|---|---|
| Backend | Python, FastAPI, Uvicorn, httpx, APScheduler, Shapely, pyproj, SQLite (standard library), pywebpush, python-dotenv |
| Dashboard and sheets | React, Vite, TypeScript, TanStack Router, Tailwind CSS, shadcn/ui components, MapLibre GL JS with OpenFreeMap base maps, PMTiles for maps without signal, Workbox (service worker), idb-keyval, docx (DOCX in the browser) |
| Language model (optional) | Qwen3.8-27B (Apache-2.0) through the OpenAI Chat Completions format; can be self-hosted with llama.cpp, Ollama or vLLM |
| Notifications | Standard Web Push (VAPID) and ntfy (open source, self-hostable) |
| CI | GitHub Actions: ruff, pytest, pip-audit, pnpm audit, osv-scanner, gitleaks |

The version and licence of every package are in [docs/KOMPONEN.md](docs/KOMPONEN.md). All libraries and models are open source: MapLibre maps with OpenFreeMap, Sentinel-2 cloudless 2016 satellite imagery (CC BY 4.0), self-bundled fonts (OFL), and the Qwen3.8-27B model (Apache-2.0). Esri imagery, Google Street View and Google Fonts have been removed. The runtime services used by the demo, and their open-source replacements, are listed in KOMPONEN.md. The server can run on any Linux VPS.

## Installation

Requirements: Python 3.12, Node.js 22, pnpm (the version in `packageManager` in `web/dashboard/package.json`), Git.

> Python: CI uses the latest 3.11. `pip-licenses==6.0.1` in `requirements-dev.txt` refuses Python 3.11.0 to 3.11.14, so use 3.12 if installing the dev tools fails.

### 1. Configuration
```bash
git clone https://github.com/poggymacello/jangkau.git
cd jangkau
cp .env.example .env
```
`.env` lives in the repo root and is never committed. Members without MAGMA credentials just leave `JANGKAU_MODE=replay`.

### 2. Backend
```bash
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt

python -m scripts.buat_operator bpbd.demo   # asks for a password (min. 12 characters), prints one line
# paste that line into OPERATOR_AKUN in .env (separate several accounts with ;)

python -m scripts.buat_vapid                # optional, for Web Push; paste both lines into .env

uvicorn app.main:app --reload               # http://localhost:8000
```
Check `GET http://localhost:8000/api/health` and `GET http://localhost:8000/api/gunung`. The route specification is in [backend/openapi.yaml](backend/openapi.yaml) and at `/docs` while the server is running.

Without an operator account, approving zones, sending packages and controlling replay are refused. For ntfy, set `NTFY_URL` (and `NTFY_TOKEN` if the server uses access control).

### 3. Dashboard
```bash
cd web/dashboard
pnpm install
pnpm dev                                    # http://localhost:5173
```
Vite forwards `/api` to `http://localhost:8000` (change it with the `JANGKAU_API_TARGET` variable), so the backend must be running first and `CORS_ORIGINS` does not need to be set during development. Copy `web/dashboard/.env.example` to `web/dashboard/.env.local` if you want to change `VITE_JANGKAU_SUMBER` (`api` by default, or `simulasi`).

### 4. Replay mode (no credentials)
- `JANGKAU_MODE=replay` is the default. Choose the starting scenario with `JANGKAU_SKENARIO` (default `lewotobi_nov2024`).
- Replay does not advance by itself. Step it forward with `POST /api/replay/langkah` after logging in as an operator (`POST /api/operator/masuk`), for example with the body `{"n": 1}`, `{"jenis": "VEN"}` or `{"skenario": "krakatau_sep2026"}`. To advance automatically every poller cycle, set `JANGKAU_REPLAY_OTOMATIS=1`.

### 5. Live mode (one team machine only)
Fill in `MAGMA_APP_ID` and `MAGMA_SECRET_KEY` in `.env`, set `JANGKAU_MODE=live`, then run the backend as above. To update the replay fixtures: `cd backend && python -m scripts.ambil_fixtures`.

### 6. Tests and checks
```bash
ruff check backend                          # from the repo root
cd backend && pytest -q                     # uses replay mode, no network
pip-audit -r requirements.txt
cd ../web/dashboard && pnpm build && pnpm lint && pnpm audit --prod --audit-level high
gitleaks detect                             # before pushing
```
All of these checks also run in CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)). The latest results are in [docs/KEAMANAN.md](docs/KEAMANAN.md).

## Documents

The documents below are written in Indonesian.

- [PRD.md](PRD.md): problem, users, constraints, P0/P1/P2 features, architecture, schedule.
- [docs/KEAMANAN.md](docs/KEAMANAN.md): audit results, mapping of competition rules to controls and tests.
- [docs/KOMPONEN.md](docs/KOMPONEN.md): component and licence list (SBOM, generated by `backend/scripts/sbom.py`).
- [docs/AI.md](docs/AI.md): AI assistants used and what for.
- [docs/CATATAN_TIM.md](docs/CATATAN_TIM.md): API check results, team working rules, what sets Jangkau apart.
- [docs/DEPLOY.md](docs/DEPLOY.md): running Jangkau on a VPS with HTTPS (Caddy, systemd, `deploy/setup.sh`) and checking status accuracy against MAGMA.
- [backend/app/parser/LAPORAN.md](backend/app/parser/LAPORAN.md): parser test results on a labelled corpus, and its limits.
- [docs/LORA_DAN_PENDAKI.md](docs/LORA_DAN_PENDAKI.md): design of the hiker module and the LoRa layer (simulation).
- [docs/USULAN_PVMBG.md](docs/USULAN_PVMBG.md): proposal for structured recommendations and how PVMBG could adopt Jangkau.
- [docs/MEGA_PROMPT.md](docs/MEGA_PROMPT.md): hard rules and contracts between modules.

## Repository structure
```
backend/app/gateway   MAGMA client: token (at most 1 login/hour), cache, 3 s gap, replay mode
backend/app/parser    recommendation text parser, labelled corpus, test report
backend/app/engine    zones, intersection, diff, per-site packages
backend/app/api       REST for the dashboard, sheets and info pages
backend/app/notify    Web Push (VAPID) and ntfy for site contact people
backend/scripts       operator accounts, VAPID keys, fixture fetching, parser report, accuracy check, SBOM, OpenAPI export
data/                 pre-computed site data for the five demo volcanoes, build.py script, SUMBER.md
fixtures/             real MAGMA API responses for replay: Lewotobi, Anak Krakatau, Dukono, Semeru, Awu
web/dashboard         BPBD dashboard (React, Vite, TS, MapLibre), sheet /l/{token}, info page /info/{lokasi}
deploy/               Caddyfile, systemd units, setup.sh, server env template
docs/                 documentation required by the competition
```

## Repository rules (mandatory)
- **Never commit the MAGMA App ID, Secret Key or token.** Keep them in `.env` (already ignored); see `.env.example` for the format.
- Run `gitleaks detect` before pushing. Leaking credentials twice is a breach of the competition rules.
- All dependencies are open source; record each one's name, version, source and licence.
- Only endpoints listed in the official API documentation.
- Record every AI assistant used in `docs/AI.md`.

> 🏆 **Built for [MAGMA API Hackathon 2026](https://magma.esdm.go.id)**
> An app development competition based on the MAGMA Indonesia API, organised by the
> Center for Volcanology and Geological Hazard Mitigation (PVMBG), Geological Agency, Ministry of Energy and Mineral Resources (ESDM).
> Theme: *Geological Disaster Resilience* · Development period: 10–13 December 2026.
>
> ⚠️ Jangkau is **not** an official PVMBG app and **not** an official PVMBG warning channel.
> Data source: MAGMA Indonesia, PVMBG.

## Team Tangkuban Tech

| Name | University | Role | GitHub |
| --- | --- | --- | --- |
| Mohammed Ari Aziz | Institut Teknologi Bandung | Team lead · Data & recommendation parser | [@13222093](https://github.com/13222093) |
| Omar Abidi | Telkom University | Lead Field Delivery · Field-sheet PWA | [@omar-abidi-dev](https://github.com/omar-abidi-dev) |
| Poggy | Institut Teknologi Bandung | Backend lead · MAGMA gateway & zone engine | [@poggymacello](https://github.com/poggymacello) |
| Fayadh | Institut Teknologi Bandung | Frontend · BPBD dashboard | [@inforable](https://github.com/inforable) |
| Syauqi | Institut Teknologi Bandung | Problem validation & pitch | [@18023041-syauqi](https://github.com/18023041-syauqi) |

## Intellectual property

Under the MAGMA API Hackathon 2026 Rules (Section 9), the economic rights to this work
are transferred to PVMBG – Geological Agency – Ministry of Energy and Mineral Resources (ESDM). Moral rights remain with the development team.
Third-party components remain subject to their own licences (see the component list).

The source code is released under the [Apache-2.0](LICENSE) licence so that BPBD or other agencies can use, modify and run it on their own servers. This licence does not change the transfer of economic rights above.
