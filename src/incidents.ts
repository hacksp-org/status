export type Kind = "maintenance" | "degraded" | "outage";
export type UpdateStatus =
  | "scheduled" | "in_progress" | "investigating" | "identified" | "monitoring" | "resolved";

/** An incident as published from the admin panel. */
export interface Incident {
  id: string;
  title: string;
  kind: Kind;
  starts_at: string;
  resolved_at: string | null;
  updates: { status: UpdateStatus; body: string; at: string }[];
}

const KINDS = ["maintenance", "degraded", "outage"];

function parse(value: unknown): Incident[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((i): i is Incident =>
    typeof i?.id === "string" && typeof i.title === "string" && KINDS.includes(i.kind) &&
    !Number.isNaN(Date.parse(i.starts_at)) && Array.isArray(i.updates) &&
    i.updates.every((u: any) => typeof u?.body === "string" && !Number.isNaN(Date.parse(u.at))),
  );
}

/** Called by the cron: copies the published incidents into D1. A failure keeps the last copy. */
export async function refreshIncidents(db: D1Database, url: string): Promise<void> {
  if (!url) return;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return;
    const list = parse(await res.json());
    if (!list) return;
    await db.prepare("INSERT OR REPLACE INTO incidents_cache (id, body) VALUES (1, ?)")
      .bind(JSON.stringify(list)).run();
  } catch {
    // keep the last good copy
  }
}

export async function readIncidents(db: D1Database): Promise<Incident[]> {
  const row = await db.prepare("SELECT body FROM incidents_cache WHERE id = 1").first<{ body: string }>();
  return row ? (parse(JSON.parse(row.body)) ?? []) : [];
}
