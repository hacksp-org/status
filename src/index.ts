import { CHECKS } from "./checks.ts";
import { readIncidents, refreshIncidents } from "./incidents.ts";
import { page, dayKey, type Days } from "./page.ts";

interface Env {
  DB: D1Database;
  INCIDENTS_URL: string;
}

async function isUp(url: string, healthy: number[]): Promise<boolean> {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000) });
    await res.body?.cancel();
    return healthy.includes(res.status);
  } catch {
    return false;
  }
}

async function runChecks(env: Env): Promise<void> {
  const now = new Date();
  const day = dayKey(now);
  const results = await Promise.all(CHECKS.map((c) => isUp(c.url, c.healthy)));
  await env.DB.batch(CHECKS.flatMap((c, i) => {
    const down = results[i] ? 0 : 1;
    return [
      env.DB.prepare(
        `INSERT INTO daily (component, day, total, down) VALUES (?1, ?2, 1, ?3)
         ON CONFLICT DO UPDATE SET total = total + 1, down = down + ?3`,
      ).bind(c.id, day, down),
      env.DB.prepare(
        `INSERT INTO current (component, failures, checked_at) VALUES (?1, ?2, ?3)
         ON CONFLICT DO UPDATE SET failures = CASE WHEN ?2 = 0 THEN 0 ELSE failures + 1 END, checked_at = ?3`,
      ).bind(c.id, down, now.toISOString()),
    ];
  }));
}

export default {
  async scheduled(_event, env) {
    await Promise.all([runChecks(env), refreshIncidents(env.DB, env.INCIDENTS_URL)]);
  },

  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/") return new Response("Not found", { status: 404 });

    const now = new Date();
    const since = dayKey(new Date(now.getTime() - 89 * 86400000));
    const [daily, current, incidents] = await Promise.all([
      env.DB.prepare("SELECT component, day, total, down FROM daily WHERE day >= ?").bind(since)
        .all<{ component: string; day: string; total: number; down: number }>(),
      env.DB.prepare("SELECT component, failures FROM current").all<{ component: string; failures: number }>(),
      readIncidents(env.DB),
    ]);

    const days: Days = {};
    for (const r of daily.results) (days[r.component] ??= {})[r.day] = { total: r.total, down: r.down };
    const failures = Object.fromEntries(current.results.map((r) => [r.component, r.failures]));

    return new Response(page({ now, days, failures, incidents }), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=60",
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    });
  },
} satisfies ExportedHandler<Env>;
