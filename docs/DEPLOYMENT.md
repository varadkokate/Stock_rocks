# Putting Quantora online

Quantora has four parts. Vercel hosts only the website, so the other parts need their own home.

| Part | Folder | Where it can run |
|---|---|---|
| Website | `src/` | Vercel (already set up) |
| API | `server/` | Any host that runs a Node process all the time, such as Render or Railway |
| PDF reader | `catalyst_core/` | The same host as the API, preferably private to it. Allow 2 GB of memory |
| Database, sign-in, files | `supabase/` | Supabase (already set up) |

The API must run as **one** instance. The Twelve Data request limit and the per-user limits are counted in memory, so a second instance would double them.

## Order of work

The database change and the new API belong together. The old API stops being able to save rules once the change is applied, and the new API needs it.

1. **Back up the database** in Supabase (Database > Backups).
2. **Apply** `supabase/migrations/20261224160000_security_hardening.sql` in the SQL editor. It adds tables, functions and stricter rules, and deletes no rows. It can be run twice safely.
3. **PDF reader**: create a service from `deploy/catalyst.Dockerfile`. Set `CATALYST_CORE_TOKEN` (32+ random characters). Health check path: `/health`.
4. **API**: create a service from `deploy/api.Dockerfile` with the variables below. Health check path: `/api/health`. It refuses to start and names the problem if one is missing.
5. **Website**: add the rewrite below to `vercel.json` with your API address, so the browser reaches the API through `/api` on the same site:

   ```json
   "rewrites": [{ "source": "/api/:path*", "destination": "https://YOUR-API-HOST/api/:path*" }]
   ```

   Vercel ends rewritten requests that take too long. Reading a PDF normally takes seconds; if long documents fail with a timeout, set `NEXT_PUBLIC_API_URL` to the API address instead and add that address to `connect-src` in `vercel.json`.
6. **Check** with a signed-in account: upload a PDF, confirm its rules, run a backtest. While signed in, `/api/health/services` shows whether the PDF reader and market data are connected.

## Variables

| Variable | Website (Vercel) | API | PDF reader |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | yes | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | yes | |
| `NEXT_PUBLIC_APP_URL` (`https://stockrocks.vercel.app`) | yes | yes | |
| `SUPABASE_SERVICE_ROLE_KEY` | **never** | yes | |
| `STOCK_API_KEY`, `STOCK_API_RATE_PER_MIN` | **never** | yes | |
| `CATALYST_CORE_URL` (https) | | yes | |
| `CATALYST_CORE_TOKEN` | **never** | yes | yes, same value |
| `TRUST_PROXY` | | `1` behind one hosting proxy | |

Anything starting with `NEXT_PUBLIC_` or `VITE_` becomes part of the public website. Never give a secret such a name.
With `TRUST_PROXY=1` behind Vercel's rewrite, visitors who are not signed in may share a limit, because the API sees Vercel's address. Signed-in limits are counted per user and are not affected.

## Supabase settings to change by hand

- Authentication > Sign In / Providers > Email: turn on **Confirm email**.
- Authentication > Attack Protection: turn on **leaked password protection** (may need a paid plan) and CAPTCHA.
- Authentication > Email: set up your own SMTP sender. The built-in one is limited to a few messages an hour.
- Authentication > URL Configuration: Site URL and redirect URL set to `https://stockrocks.vercel.app`.

## Market data licence

Showing Twelve Data prices to other people on a public site may need a business or display licence. Confirm this with Twelve Data before inviting users.

## Going back

Redeploy the previous website version in Vercel and the previous API version on its host. The previous API cannot save rules against the new database rules, so go back only together with a restored backup, or fix forward.
