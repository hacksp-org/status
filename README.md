<div align="center">

# Hack SP Status

Status dos serviços do Hack SP, com uma capivara de plantão.

**[status.hacksp.org](https://status.hacksp.org)**

<img src="docs/screenshot.png" alt="Página de status do Hack SP, com uma capivara programando e o uptime dos serviços" width="780">

</div>

## What it does

- Checks the site, the participant account, the API, the events data and the CDN every 5 minutes
- Draws 90 days of uptime per service
- Shows incidents published by the team from the admin panel

| State | Color | When |
|---|---|---|
| Operational | 🟢 green | everything answers |
| Degraded | 🟡 yellow | a service failed 2 checks in a row, or the team says so |
| Outage | 🔴 red | a service failed 3 checks in a row, or the team says so |
| Maintenance | 🔵 blue | the team published a maintenance, and the capybara takes a plane |

## How it works

One Cloudflare Worker and one D1 database. No framework, no client-side JavaScript.

```
cron (5 min) ──► probe each service ──────────► D1 (daily counters)
             └─► copy published incidents ────► D1 (last good copy)

visitor ────────────────────────────────────────► Worker renders HTML from D1
```

If the API is down, the page keeps working and keeps showing the last incidents it saw.

| File | What is in it |
|---|---|
| `src/checks.ts` | the services and which HTTP codes count as up |
| `src/index.ts` | the cron and the request handler |
| `src/incidents.ts` | fetching and caching published incidents |
| `src/page.ts` | the page: HTML and CSS |

## Run it

```bash
npm install
npm run dev
curl "http://localhost:8787/__scheduled"   # run one round of checks
```

```bash
npm run typecheck
npm test
npm run test:phone   # with `npm run dev` running: checks the page at 390px and 360px
```

## Deploy

```bash
npx wrangler login
npm run deploy
```

On a new Cloudflare account, first run `npx wrangler d1 create hacksp-status`, put the id in
`wrangler.jsonc` and run `npx wrangler d1 migrations apply hacksp-status --remote`.

## Contributing

This repository is public: no secrets, no internal API routes, no personal data.
Found a problem? contact@hacksp.org
