# T0.9 spike app (throwaway)

Minimal Next.js 16 app used **only** to verify that Hostinger can build, start and
serve this project's production shape (`output: "standalone"`, Node 22 LTS, sharp,
direct-to-Storage uploads). It lives on the `spike/t0.9` branch and is **never merged
into `main`** — the real foundation starts at M1 once T0.9 evidence is recorded in
`docs/secrets-checklist.md`.

Checks exposed by the app:

| Button / route | Verifies (task.md T0.9) |
|---|---|
| `/api/health` | app starts, Node version, pid, RAM (`rssMB`), uptime — items (b), (d), (g) |
| `/api/ip` | `x-forwarded-for` / real client IP behind Hostinger — client-IP check |
| `/api/env` | runtime env vars (incl. `SPIKE_ENV_CHECK`) — env-var check |
| `/api/sharp` | native `sharp`/libvips runs on the host — sharp sample |
| `/api/upload-url` + `/api/verify-upload` + page button | 5 MB JPEG uploaded **direct to Supabase Storage** from the browser, then processed by sharp — item (f) |

Local use:

```bash
npm install
npm run build
npm start          # node .next/standalone/server.js
```

`npm run build` also copies `.next/static` and `public` into `.next/standalone`
(`scripts/copy-static.mjs`) — without that, the standalone server serves HTML with no
CSS/JS.
