# Quantora - Stock Strategy Analysis & Backtesting

Vite + React + TypeScript frontend, Express + TypeScript API (`server/`), Supabase (Auth, Postgres, private Storage),
local Python Catalyst Core (PDF extraction and deterministic analysis), Twelve Data (market data).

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
| `CATALYST_MODEL` | pretrained local model; default `Qwen/Qwen2.5-1.5B-Instruct` | never |
| `CATALYST_CORE_TOKEN` | shared random secret, at least 32 characters, configured on both the Node API and Python service | never |
   | `STOCK_API_KEY` | twelvedata.com | never |
   | `STOCK_API_PROVIDER`, `STOCK_API_BASE_URL` | defaults `twelvedata`, `https://api.twelvedata.com` | never |
   | `STOCK_API_RATE_PER_MIN` (optional) | your plan's per-minute credit limit (free = 8) | never |
4. Install Python dependencies with `python -m pip install -r catalyst_core/requirements.txt`.
5. Set `PYTHON_EXECUTABLE` in `.env.local` if Python is not on PATH. `npm run dev` starts the web app, Node API, and Python Catalyst Core service.
6. Web: http://localhost:3000, Node API: :8787, Python API: :8789.
7. Run `python -m pytest tests_py -q` and `python -m catalyst_core.evaluate`.

Vercel deployments need `CATALYST_CORE_URL` pointed at a separately deployed Python Catalyst Core service and the same `CATALYST_CORE_TOKEN` configured on both services; the local Python process is started by `npm run dev` only.

## Architecture / security
- Browser only holds the Supabase URL + anon key. All other keys live in the API process.
- The API verifies the user's JWT and then queries Postgres/Storage **as that user**, so Row Level Security is enforced.
  The service-role client is used only for the shared `stocks` / `stock_prices` cache.
- PDFs live in the private `strategy-pdfs` bucket under `<user_id>/<strategy_id>/`; storage policies match the folder to `auth.uid()`.

## How results are produced
- The local pretrained Qwen model turns PDF text into structured candidate rules; the Python API validates them and the existing UI requires review and confirmation before execution.
  Ambiguous/unsupported rules must be reviewed before they can be confirmed. The original PDF quote is immutable.
- Analysis and backtests use **deterministic code** (`server/engine/`). AI explanations are rejected if they contain a number
  not present in the computed facts; the code-generated explanation is used instead.
- Backtest: daily bars, signal at close -> fill at next open, one long position at a time, commission + slippage per side,
  gap-aware exits, a candle touching both target and stop resolves to the stop by default (configurable).
- Paper trading: the Paper Trading page evaluates confirmed rules against the latest daily indicator values and a Twelve Data quote, then stores virtual positions in Supabase. It never submits broker orders.

## Known limitations
- Twelve Data fundamentals (`/statistics`) are a *current snapshot*, not point-in-time, so they are used in analysis (flagged) but never in backtests.
- Indian exchanges (NSE/BSE) and fundamentals depend on your Twelve Data plan. Use `npm run check:integrations` to see what your key can access.
- Overview, Performance Analytics, Trade History and Reports pages (marked DEMO) still show simulated sample data.
- Image-only pages use RapidOCR when installed, then PyMuPDF's Tesseract OCR fallback. OCR depends on the service host having the required OCR packages and language data.
- The standalone Qwen baseline scored 0.143 micro-F1 on the two demo PDFs. The local pattern parser scored 1.00 on those same two PDFs, but that tiny, familiar smoke set is not evidence of production accuracy. No custom model has been trained; add many independently reviewed PDFs before making accuracy claims or using an 80/20 train/test split.
- Paper-trading evaluation is user-triggered, and Twelve Data quotes may be delayed by the user's plan.
