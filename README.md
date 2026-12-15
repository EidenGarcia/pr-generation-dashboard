# Puerto Rico generation dashboard

[![On GitHub's Eye View](https://img.shields.io/badge/on-GitHub's_Eye_View-39d0ff)](https://johnnythetank.github.io/githubs-eye-view/#layers=puerto-rico-power-plants)

A static web page, hosted free on GitHub Pages. It reads PREPA’s feeds **directly from the visitor’s browser every 5 minutes** (with a **Refresh now** button), and a GitHub Action checks them **every 15 minutes** to keep the 24-hour outage log, the daily summary text logs, frequency excursions and portal health even when nobody has the page open. No server, no database, no API keys.

**History is kept two ways, so charts build up instead of starting over:**

1. **On each device (automatic).** Every reading the page takes (every 5 minutes while it is open) is saved in the browser’s own database (IndexedDB), and every visit backfills the last 24 hours of 5-minute generation and frequency from PREPA. Charts, the outage log, 24-hour cost and the daily summary keep everything that device has seen since its first visit. *Download history (CSV)* exports it.
2. **Shared, on GitHub (when the updater runs).** The Action records every 15 minutes whether or not anyone has the page open, and everyone who visits sees it. It keeps 48 hours of full readings, 35 days of hourly per-plant averages (`data/plant_hourly.json`) and every day’s summary (`data/daily_summary.json`, `logs/`).

**Ramp rates:** each run measures how fast generation rises and falls (change over 60 minutes, MW per hour) from the 5-minute record: daily steepest rise and drop (`data/daily_summary.json`, also in the daily text logs), and how fast each plant ramps while online (`data/plant_ramps.json`, from consecutive readings). `data/trace_long.json` keeps 35 days of 15-minute generation for the 30-day view.

**Reactive power:** every reading records each plant’s MVAr, the whole generation (sum of all units, `gen_mw`; PREPA’s `total_mw` is demand) and the system power factor. Unit status changes are logged in `logs/unit-events/` (formerly `logs/outages/`, renamed automatically).

**Customer price per kWh:** the section “What a kWh costs you” estimates FCA (fuel of Genera’s plants) and PPCA (energy bought from private producers) from the recorded dispatch cost ÷ energy generated, and adds the fixed components from `data/tariff.json` (base rate, subsidies, CELI, energy efficiency, and the approved FCA/PPCA for comparison). Edit `data/tariff.json` whenever the Energy Bureau approves new quarterly factors or a new base rate.

**Reserve adequacy and frequency statistics:** every reading records the largest and second-largest units online; each day’s summary counts readings where spinning or operating reserve was below the N-1 (largest unit) or N-1-1 (two largest) requirement (older readings are estimated from plant totals and marked `reserve_estimated`). `data/frequency_stats.json` holds excursions per day, by hour, peak vs off-peak and by operating reserve, with the hours spent in each condition. Peak hours and the low-reserve threshold are in `data/settings.json`.

**What it shows:** Generation, actual demand and frequency for the last 24 hours with PREPA’s next-hour forecast, actual capacity, today’s peak, markers when units go out or come back, and a 24-hour forecast of load and capacity; generation over time by plant or by fuel (24 h, 7 days, 30 days, all) with the majority fuel; “Plants right now”: a one-color map of Puerto Rico (US Census outline) with every plant on/off, its MW and $/h, beside a full table of plants or units that can be sorted by any column and filtered by search, operator and status, with each unit’s MW, rated MW, load, ¢/kWh and $/h; 24-hour outage log; frequency against IEEE limits; unit gauges (0 to rated capacity, ON/OFF, observed range); dispatch cost now and over 24 hours ($/h, $/kWh); energy mix; daily summary; outage alerts; portal health (uptime, response time, data freshness).

## Set it up (about 10 minutes)

1. **Create a repository** on GitHub (public, so Pages and Actions are free), e.g. `pr-generation`.
2. **Upload everything in this folder** (keep the folder structure, including the hidden `.github` folder and `.nojekyll`).
   - Easiest: on the repo page choose *Add file → Upload files* and drag the whole unzipped folder in, or use `git push`.
3. **Let the Action write data:** *Settings → Actions → General → Workflow permissions →* **Read and write permissions** → Save.
4. **Turn on the website:** *Settings → Pages → Build and deployment → Source:* **Deploy from a branch**, Branch **main**, folder **/ (root)** → Save. Your site appears at `https://<your-user>.github.io/<repo>/` within a minute or two.
5. **Run the first update now:** *Actions → PREPA update (every 15 min) → Run workflow.* After that it runs by itself every 15 minutes.

That’s it. Each run commits the new files in `data/`; GitHub Pages republishes them and any open page refreshes its data within five minutes.

## How it works

**Live in the browser.** `assets/live-feed.js` loads
`https://operationdata.prepa.pr.gov/dataSource.js` and `https://operationdata.prepa.pr.gov/dataGraph.js`
the same way PREPA’s own page does, as scripts, inside a sandboxed frame that cannot touch the dashboard; only the data values come back. It refreshes every 5 minutes while the page is open (switch in the header) and whenever you press **Refresh now**. If PREPA ever refuses to be loaded from another site, the header says so and the page shows the latest hourly record instead.

**Every 15 minutes in GitHub.** Besides the data files in `data/`, the Action writes plain-text logs in `logs/` (see `logs/README.md`):

* `logs/outages/YYYY-MM-DD.log` — one line per unit that went offline or came back
* `logs/daily/YYYY-MM-DD.txt` — daily summary: max/min/average demand, max/min generation, frequency max/min/average, fuel shares and majority fuel, total cost of the day, average $/kWh, outages
* `logs/daily_summary.csv` — one row per day

A finished day is marked *Complete* when at least 20 hours were covered, otherwise *Ended, partial data*.


```
GitHub Action (every 15 min)                   GitHub Pages
 └─ scripts/update.mjs                          └─ index.html     (live dashboard)
     ├─ GET dataSource.js  ─┐
     ├─ GET dataGraph.js   ─┼─► data/*.json ──►    assets/*.js read data/*.json
     ├─ log portal health   │
     ├─ detect outages      │   (committed to the repo each run)
     ├─ append history      │
     └─ build forecast     ─┘
```

* **Safe parsing.** The feeds are JavaScript files. The updater reads them with a small literal parser and never executes them.
* **dataGraph.js layout.** PREPA publishes `const temperatura = "82"` and `const dataGraph = [{"Hour": "14:02", "Frequency": 59.9, "Generation": 1955.3}, …]` — 289 readings, 5 minutes apart, covering 24 hours. Hours are dated by walking back from the newest reading. A layout-guessing fallback remains in case PREPA changes the format; what was found is written to `data/graph_meta.json`.
* **Outage log.** A unit counts as offline below 1 MW. Each run compares every unit with the previous run and logs “Went offline” / “Back online”.
* **Uniform charts.** Each run saves PREPA’s full 24-hour, 5-minute generation trace, so `data/trace_recent.json` (8 days) has no gaps even when runs are hours apart. The plant and fuel charts use it as the total and split it by the plant and fuel mix interpolated between unit readings (marked as ticks under the chart).
* **Forecast.** Rebuilt in the browser at every refresh and by the hourly updater: hour-of-day load profile from the 24-hour trace plus any hourly history (recent days weigh more), adjusted to the current level, blended with PREPA’s own next-hour figure for hour one. Capacity follows its own hour-of-day profile after two days of history; until then it is held at current available capacity. The band is roughly an 80% range. Accuracy is tracked: each history row stores what the previous run forecast for that hour (`forecast_load_mw`).
* **Frequency limits.** Each 5-minute frequency reading is placed in a level set in `data/frequency_limits.json`:

  | Level | Range | Basis | Time allowed |
  |---|---|---|---|
  | Normal | 59.8–60.2 Hz | Dashboard setting (adjustable) | — |
  | Watch | 59.4–59.8 / 60.2–60.6 Hz | Generator continuous-operation limits (WECC, AESO practice) | continuous |
  | Alert | 58.8–59.4 / 60.6–61.2 Hz | Inside IEEE 1547-2018 continuous operation | about 3 min |
  | Critical | below 58.8 / above 61.2 Hz | Outside IEEE 1547-2018 continuous operation | 299 s ride-through |

  Trip lines on the chart are the IEEE 1547-2018 defaults (UF1 58.5 Hz / OF1 61.2 Hz after 300 s, UF2 56.5 Hz / OF2 62.0 Hz in 0.16 s). Any reading outside Normal starts an excursion in `data/frequency_events.json` with start, end, extreme, estimated duration and whether it outlasted the time allowed (“Exceeded” when seen on consecutive readings, “Possibly exceeded” when a single reading could have lasted longer). With 5-minute readings, dips shorter than the interval can be missed.
* **Portal health.** Every request is logged to `data/feed_health.json` (HTTP status, response time, size, PREPA’s timestamp, data age). History keeps 90 days; the health log 30 days.

## External 15-minute timer (recommended)

GitHub’s own schedule is best effort: on free accounts it often runs every few hours instead of every 15 minutes. A free external timer fixes this by asking GitHub to start the updater every 15 minutes.

1. **Create a token** (GitHub → your picture → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*). Repository access: *Only select repositories* → this repository. Permissions → Repository permissions → **Actions: Read and write**. Choose an expiration (up to a year) and copy the token.
2. **Create a free account at cron-job.org** and add a cron job:
   * URL: `https://api.github.com/repos/<owner>/<repo>/actions/workflows/update.yml/dispatches`
   * Schedule: every 15 minutes
   * Advanced → Request method **POST**; headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`; request body `{"ref":"main"}`
3. **Test run** in cron-job.org: it should answer **204**, and a new run appears on the Actions tab.

Keep the token private; it can only start this repository’s workflows. Renew it before it expires.

## Files you update by hand

| File | When |
|---|---|
| `data/unit_capacity.json` | Rated MW per unit (sources listed in the file). Add ratings for units marked “obs.” on the gauges. |
| `data/hist_units.json` | When Genera files a new quarterly exhibit (docket NEPR-MI-2019-0007); used to rank offline units by what they produced last month. |

## Things to know

* **Repository size:** a commit every 15 minutes adds roughly 1 MB of history a day. To slow it down, change `*/15` to `*/30` or `7 * * * *` (hourly) in `.github/workflows/update.yml`.
* **Map:** municipal boundaries from the US Census Bureau (via the us-atlas package); plant locations are approximate. Mona and Desecheo are left out of the drawing.
* **GitHub’s schedule is best-effort:** runs can start a few minutes late, and at very busy times an hour can be skipped. The portal-health heat map shows any gaps honestly.
* **If PREPA blocks GitHub’s servers** the health panel will show failures with the HTTP code. The fix is a [self-hosted runner](https://docs.github.com/actions/hosting-your-own-runners) on any computer in Puerto Rico: change `runs-on: ubuntu-latest` to `runs-on: self-hosted`.
* **Scheduled workflows pause after 60 days without repository activity.** The hourly data commits count as activity, so this only happens if the updater stops committing.
* **Test locally:** `node scripts/update.mjs data` (Node 18+), then `python3 -m http.server` and open `http://localhost:8000`.
* Estimates are labelled on the pages: dispatch cost uses each unit’s reported ¢/kWh; the historical fuel bill prices filed fuel volumes at current prices; the forecast is this project’s estimate, not PREPA’s.

## Sources

* PREPA operational data: https://operationdata.prepa.pr.gov/dataSource.js and https://operationdata.prepa.pr.gov/dataGraph.js
* Genera quarterly exhibits, PREB docket NEPR-MI-2019-0007: https://energia.pr.gov/
