# Quantora - Stock Strategy Analysis & Backtesting

Vite + React + TypeScript frontend, Express + TypeScript API (`server/`), Supabase (Auth, Postgres, private Storage),
Groq or OpenAI (rule extraction + explanations), Twelve Data (market data).

## Setup
1. `npm install`
2. Supabase: create a project, then run `supabase/migrations/0001_init.sql` and `0002_storage.sql` in the SQL editor
   (or `supabase db push`). Under Authentication > URL Configuration set Site URL to `http://localhost:3000`
   and add it to Redirect URLs (needed for email confirmation and password reset).
3. Fill `.env.local` (see `.env.example`):
   | Variable | Where it comes from | Exposed to browser? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase > Project Settings > API | yes |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key or new `sb_publishable_...` key | yes |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key or new `sb_secret_...` key | **never** (server only) |
   | `AI_PROVIDER` | `groq` or `openai`; defaults to Groq when `GROQ_API_KEY` is set | never |
   | `GROQ_API_KEY`, `GROQ_MODEL` | console.groq.com/keys; default model `openai/gpt-oss-20b` | never |
   | `OPENAI_API_KEY`, `OPENAI_MODEL` | platform.openai.com (optional alternative) | never |
   | `STOCK_API_KEY` | twelvedata.com | never |
   | `STOCK_API_PROVIDER`, `STOCK_API_BASE_URL` | defaults `twelvedata`, `https://api.twelvedata.com` | never |
   | `STOCK_API_RATE_PER_MIN` (optional) | your plan's per-minute credit limit (free = 8) | never |
4. `npm run dev` - web on http://localhost:3000, API on :8787 (proxied at `/api`).
5. `npm run check:integrations` - live check of Supabase (tables, RLS, storage isolation), the selected AI provider and Twelve Data.
6. `npm test` (unit tests) and `npm run build`.

## Architecture / security
- Browser only holds the Supabase URL + anon key. All other keys live in the API process.
- The API verifies the user's JWT and then queries Postgres/Storage **as that user**, so Row Level Security is enforced.
  The service-role client is used only for the shared `stocks` / `stock_prices` cache.
- PDFs live in the private `strategy-pdfs` bucket under `<user_id>/<strategy_id>/`; storage policies match the folder to `auth.uid()`.

## How results are produced
- Groq or OpenAI turns PDF text into structured rules (strict JSON schema, Zod-validated, quotes grounded against the PDF).
  Ambiguous/unsupported rules must be reviewed before they can be confirmed. The original PDF quote is immutable.
- Analysis and backtests use **deterministic code** (`server/engine/`). AI explanations are rejected if they contain a number
  not present in the computed facts; the code-generated explanation is used instead.
- Backtest: daily bars, signal at close -> fill at next open, one long position at a time, commission + slippage per side,
  gap-aware exits, a candle touching both target and stop resolves to the stop by default (configurable).

## Known limitations
- Twelve Data fundamentals (`/statistics`) are a *current snapshot*, not point-in-time, so they are used in analysis (flagged) but never in backtests.
- Indian exchanges (NSE/BSE) and fundamentals depend on your Twelve Data plan. Use `npm run check:integrations` to see what your key can access.
- Overview, Performance Analytics, Trade History and Reports pages (marked DEMO) still show simulated sample data.
- Scanned (image-only) PDFs are not supported (no OCR).
