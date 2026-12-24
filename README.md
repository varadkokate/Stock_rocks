# Quantora - Stock Strategy Analysis & Backtesting

Vite + React + TypeScript frontend, Express + TypeScript API (`server/`), Supabase (Auth, Postgres, private Storage),
Python Catalyst Core (reads PDFs and turns them into candidate rules), Twelve Data (market data).

## Setup
1. `npm install`
2. Supabase: create a project, then run every SQL file in `supabase/migrations/` in filename order in the SQL editor
   (or `supabase db push`). Under Authentication > URL Configuration set Site URL to `http://localhost:3000`
   and add it to Redirect URLs (needed for email confirmation and password reset).
3. Fill `.env.local` (see `.env.example`):
   | Variable | Where it comes from | Exposed to browser? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API | yes |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key or new `sb_publishable_...` key | yes |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key or new `sb_secret_...` key | **never** (server only) |
   | `PYTHON_EXECUTABLE` | Python 3.11+ executable; use an absolute path if it is not on PATH | never |
   | `CATALYST_CORE_TOKEN` | shared random secret, at least 32 characters, configured on both the Node API and Python service | never |
   | `STOCK_API_KEY` | twelvedata.com | never |
   | `STOCK_API_PROVIDER`, `STOCK_API_BASE_URL` | defaults `twelvedata`, `https://api.twelvedata.com` | never |
   | `STOCK_API_RATE_PER_MIN` (optional) | your plan's per-minute credit limit (free = 8) | never |
4. Install Python dependencies with `python -m pip install -r catalyst_core/requirements-dev.txt`. Reading scanned PDFs needs Python 3.11 or 3.12. Node 22.12 or newer is required.
5. Set `PYTHON_EXECUTABLE` in `.env.local` if Python is not on PATH. `npm run dev` starts the web app, Node API, and Python Catalyst Core service.
6. Web: http://localhost:3000, Node API: :8787, Python API: :8789.
7. Checks: `npm run build`, `npm test`, `python -m pytest tests_py -q` and `python -m catalyst_core.evaluate`.

To put it online, follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Vercel hosts only the website; the API and the PDF reader need their own host.

## Architecture / security
- Browser only holds the Supabase URL + anon key. All other keys live in the API process.
- The API verifies the user's JWT and then queries Postgres/Storage **as that user**, so Row Level Security is enforced.
  The service-role client is used only for the shared `stocks` / `stock_prices` cache and to record that a PDF was read.
- Saving rules, attaching a PDF and copying a strategy go through database functions that check ownership and validity. The browser cannot mark a strategy as confirmed.
- Untrusted PDFs are read in a separate process with time, page and memory limits, which never sees the service token.
- PDFs live in the private `strategy-pdfs` bucket under `<user_id>/<strategy_id>/`; storage policies match the folder to `auth.uid()`.

## How results are produced
- A rule reader with fixed patterns turns PDF text into candidate rules. A sentence it cannot read exactly becomes an "unsupported" card instead of a guess.
  Rules must be reviewed and confirmed before use, and the quote from the PDF cannot be edited. An optional AI model (`CATALYST_ENABLE_LLM=true`) is off by default.
- Analysis and backtests use **deterministic code** (`server/engine/`). No AI model calculates or explains results.
- Backtest: daily bars, signal at close -> fill at next open, one long position at a time, all entry rules together, any exit rule on its own, commission + taxes and charges + slippage per side,
  gap-aware exits, a candle touching both target and stop resolves to the stop by default (configurable).
- Paper trading: the Paper Trading page evaluates confirmed rules against the latest daily indicator values and the latest Twelve Data price, then stores virtual positions in Supabase. It never submits broker orders.

## Known limitations
- Twelve Data fundamentals (`/statistics`) are a *current snapshot*, not point-in-time, so they are used in analysis (flagged) but never in backtests.
- Indian exchanges (NSE/BSE) and fundamentals depend on your Twelve Data plan. Use `npm run check:integrations` to see what your key can access.
- Overview, Performance Analytics, Trade History and Reports pages (under Coming Soon) still show simulated sample data.
- Image-only pages use RapidOCR when installed, then PyMuPDF's Tesseract OCR fallback. OCR depends on the service host having the required OCR packages and language data.
- The rule reader finds all 13 labelled rules in the two demo PDFs. That tiny, familiar set is not evidence of accuracy on other documents. No custom model has been trained; add many independently reviewed PDFs before making accuracy claims or using an 80/20 train/test split.
- Paper-trading evaluation is user-triggered, and Twelve Data quotes may be delayed by the user's plan.
