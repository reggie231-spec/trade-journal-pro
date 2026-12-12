# Trade Journal Pro — integration and release guide

Trade Journal Pro is an independent MIT-licensed fork of [LuxAlgo Trade Journal](https://github.com/LuxAlgo/trade-journal). The upstream licenses, broker adapters, database, execution model and existing features are retained. The name is provisional.

## Test the integration branch before merging

Requires Node.js 22 or newer, Git and the package-manager version pinned in package.json.

```bash
git clone --branch integration/core-upgrades https://github.com/reggie231-spec/trade-journal-pro.git
cd trade-journal-pro
corepack enable
pnpm install --frozen-lockfile
pnpm format:check
pnpm typecheck
pnpm test
node scripts/check-licenses.mjs
pnpm -r --filter "./packages/*" build
pnpm build
pnpm start
```

If formatting fails, run `pnpm format`, review the diff and commit formatting changes before rerunning checks. Do not treat the isolated JavaScript checks as a substitute for these commands. GitHub Actions may be disabled or unregistered on forks; the existing CI file is retained. The integration PR is #6; earlier PRs are historical review branches and should not be separately merged after it.

Smoke test in the browser:
- Use a disposable demo database; verify Dashboard, Reports, Imports, Playbooks, Trades, Calendar, Settings and login.
- Load demo data, filter by account and date, compare the old and new risk metrics, and review session boundaries.
- Test mixed currencies with and without conversion; toggle privacy and inspect the new reports and trade details.
- Create a blank strategy, optionally load a template, edit a rule and check historical adherence behavior.
- Run what-if analysis and historical CSV research; confirm they do not create trades.
- Set a password, verify login, invalid/expired cookies, and password/secret rotation; existing v1 cookies must log in again.

## Optional strategy research

CRT/DOL is **opt-in**. Nothing is installed, assigned to trades or required by default. Playbooks accept any strategy and editable rule checklist. The CRT/DOL template is manual research only. The optional historical research module supports generic prior-range breakout and single-side sweep/re-entry rules; it does not implement automatic multi-timeframe CRT/DOL, an optimal key-time signal, broker execution or a verified trading edge.

Reports > Sessions & key times uses local timezone conventions, including Nigeria, not exchange holiday calendars. Overlapping rows are not additive. The last applied custom key-time window is stored locally in the current browser; it is not synchronized across devices. Reports > What-if review is retrospective; excluding a tagged losing trade after the fact does not establish causation. Reports > Historical research accepts a strict OHLC CSV with header `timestamp,open,high,low,close`, explicit ISO offsets, increasing timestamps and at most 20,000 candles. Simulations remain in browser memory and are separate from the journal. The model uses next-open fills and a final-close liquidation. It does not model intrabar orders, leverage, variable spreads, financing, market-data gaps or multiple instruments.

## Deployment with persistent storage

The original app uses SQLite and attachments on disk; do not deploy it as an ephemeral serverless filesystem. Use the existing Dockerfile with a persistent volume on a single host. For a local-only installation:

```bash
docker build -t trade-journal-pro .
docker run --rm --name trade-journal-pro \
  -p 127.0.0.1:3000:3000 \
  -v journal-pro-data:/data \
  --env-file .env.local-deploy \
  trade-journal-pro
```

Create a local, git-ignored env file with a strong unique `JOURNAL_PASSWORD`, a stable random `JOURNAL_SESSION_SECRET` and a stable `JOURNAL_SECRET` for credential encryption **on a new database only**. Never commit actual secrets. If an existing installation has stored broker credentials, preserve its existing encryption key/configuration: changing JOURNAL_SECRET without migration can make saved credentials unreadable. Back up the persistent data and its encryption material separately and securely. For remote access configure HTTPS, authentication and network protections such as a VPN or reverse-proxy rate limits. No multi-tenant isolation is provided. Do not expose the app publicly without password protection.

## Release status and limitations

Development candidate only, not a production release. Full dependency installation, Vitest, TypeScript, formatting, browser checks and production build must pass before release. Compensated summation reduces accumulation error; prices, individual fill arithmetic and SQLite REAL are still binary floating point, not exact decimal accounting. No full decimal schema migration is included. Peak fixed-stop exposure uses remaining entry cost basis, not actual historical stop changes or mark-to-market losses. AI requires the existing provider configuration and may incur provider charges; it cannot reconstruct facts that were never recorded. The app is a journal/research tool, not a trading signal service.

The upstream README, original documentation and MIT license remain available.
