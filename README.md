# CODEFORENSIC AI

Evidence-first, project-aware security analysis. Upload a ZIP, get deterministic findings with exact file/line evidence, understand them with AI, rescan and compare, and control retention and deletion of your data.

Stack: Next.js 16 (App Router), React, TypeScript, Tailwind v4, a custom rule-based analyzer, and an optional LLM (Gemini, Groq, Ollama or Claude). Data runs either in **local mode** (no Supabase, no Docker, no internet) or on **Supabase** (Auth, Postgres + RLS, private Storage).

## Quick start (local mode, nothing else to install)

```bash
npm install
npm run fixtures   # builds the demo ZIPs (also written to public/samples/)
npm run dev        # http://localhost:3000
```

`.env.local` (copy from `.env.example`):

```
NEXT_PUBLIC_LOCAL_MODE=1
LOCAL_DATA_DIR=            # optional, e.g. a folder outside OneDrive; default ./.local-data
MAX_ZIP_MB=1024            # upload limit (1 GB)
```

- Open `/signup`, create an account (any email, password of at least 8 characters, no email confirmation), and you are logged in.
- Open `/demo` to try the analyzer with **no account at all**. Nothing is stored.
- Download `/samples/CollegeManagement.zip` (vulnerable) and `/samples/CollegeManagement-improved.zip`. Upload the first, then the second as an improved version, and open **Compare latest scans**.

Local mode stores accounts, projects, findings and uploaded ZIPs as files in `LOCAL_DATA_DIR`. Passwords are hashed with scrypt, sessions are signed HttpOnly cookies, and each user only sees their own projects (the same rules the Supabase policies enforce). It is meant for demos on one machine, not for real multi-user hosting.

## AI (optional, free options)

Without a key, the Security Assistant and "Generate AI explanation" answer directly from the analyzer's evidence, so nothing breaks. To get AI-written answers set one provider in `.env.local`:

| Provider | Cost | Setting |
|---|---|---|
| Google Gemini | free tier | `AI_PROVIDER=gemini` and `AI_API_KEY=` (key from aistudio.google.com/apikey) |
| Groq | free tier | `AI_PROVIDER=groq` and `AI_API_KEY=` |
| Ollama | free, runs on your PC, private | `AI_PROVIDER=ollama`, then `ollama pull llama3.2` |
| Claude | paid | `AI_API_KEY=` (sets `anthropic` automatically) |

`AI_MODEL` and `AI_BASE_URL` override the presets. Gemini tries a chain of models, because Google retires model names often. Only redacted evidence for the finding in question is sent; secrets are masked first and `.env` files are never read. Free hosted tiers may use inputs to improve their products; use Ollama for private code.

## Using Supabase instead of local mode

1. Create a Supabase project and run `supabase/migrations/0001_init.sql` in the SQL editor (tables, RLS policies, private `projects` bucket).
2. Optional, demo only: run `0002_demo_auto_confirm.sql` to skip email confirmation. Remove it for real use.
3. In `.env.local` set `NEXT_PUBLIC_LOCAL_MODE=0`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only, used only by the cleanup route) and `CRON_SECRET` (any long random string).
4. In Supabase Auth settings add `http://localhost:3000/auth/callback` (and your deployed URL) to the redirect URLs.

## Tests

`npm test` runs 26 tests: the scanner rules, safe ZIP handling (Zip Slip, corrupt, empty, ignored folders), redaction, comparison, the local data layer (per-user isolation, cascading delete, expiry), the whole scan/rescan pipeline, AI provider handling with mock servers, and the evidence-only assistant.

## Automatic deletion

- Local mode: expired projects (`delete_at` passed) and their files are removed automatically, checked about once a minute while the app is running.
- Supabase: `vercel.json` schedules `GET /api/cron/cleanup` hourly. It requires `Authorization: Bearer $CRON_SECRET`, deletes storage objects and then the rows of projects whose `delete_at` has passed (only those), and logs to `cleanup_log`. Any scheduler that can send that header works.

## Design rules

- The analyzer (`lib/scanner`, `lib/security-rules`) is the only source of findings. AI only explains stored, redacted evidence.
- Uploaded archives are read in memory as text. Nothing is executed. Paths are normalized, and entry-count, size and file-type limits apply. Ignored folders such as `node_modules` do not count toward the analysis limit.
- Severity and confidence are separate. Wording never claims a project is secure. Comparison says "No longer detected by this analyzer".
- The service-role key is used only in `lib/supabase/admin.ts`. All user requests run as the signed-in user, so RLS (or its local equivalent) applies.

## Known limits

- Uploads stream to the Next.js server as one raw body up to `MAX_ZIP_MB` (default 1 GB), which needs roughly 1 to 3 GB of RAM for a 1 GB ZIP. Serverless hosts (for example Vercel, about 4.5 MB) and Supabase plans (50 MB per object on the free plan) impose smaller limits, so use local mode or self-host for very large ZIPs.
- The analysis budget is 300 MB of source and configuration files per archive (20,000 files). Only the 1,000 most severe findings are kept per scan, and the UI says when that limit was reached.
- A maliciously crafted ZIP that lies about its sizes could use extra memory. Streaming extraction would be needed before exposing this to untrusted users.
- Scans run synchronously inside the request (up to 300 s). There is no queue.
- Dependency review flags only unpinned or unusual versions. No vulnerability database is integrated, so it never reports CVEs.
- `.env` files are skipped. Only Java, Python, JavaScript and TypeScript have dedicated code rules.
- The Supabase mode was type-checked and built, but the full flow was exercised end to end only in local mode.
