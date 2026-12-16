import { test } from "node:test";
import assert from "node:assert/strict";
import { page } from "../src/page.ts";
import { readIncidents, refreshIncidents, type Incident, type Kind } from "../src/incidents.ts";

const now = new Date("2026-12-16T15:00:00Z");
const render = (failures: Record<string, number> = {}, incidents: Incident[] = []) =>
  page({ now, days: {}, failures, incidents });
const incident = (kind: Kind, over: Partial<Incident> = {}): Incident => ({
  id: "1", title: "Migrando servidor", kind, starts_at: "2026-12-16T14:00:00Z", resolved_at: null,
  updates: [{ status: "in_progress", body: "Volta já.", at: "2026-12-16T14:00:00Z" }], ...over,
});

test("a single failed probe is treated as a blip", () => {
  assert.match(render({ api: 1 }), /Todos os sistemas funcionando/);
});
test("two failures in a row mean degraded, three mean outage", () => {
  assert.match(render({ api: 2 }), /class="dot degraded"/);
  assert.match(render({ api: 3 }), /class="dot outage"/);
});
test("an active maintenance swaps the capybara", () => {
  assert.match(render(), /capivara-programando\.png" class="operational"/);
  assert.match(render({}, [incident("maintenance")]), /capivara-aviao\.png" class="maintenance"/);
});
test("the worst state wins", () => {
  assert.match(render({ api: 3 }, [incident("maintenance")]), /class="dot outage"/);
});
test("a resolved incident does not change the banner", () => {
  assert.match(render({}, [incident("outage", { resolved_at: now.toISOString() })]), /class="dot operational"/);
});
test("published text is escaped", () => {
  const html = render({}, [incident("outage", { title: "<script>alert(1)</script>" })]);
  assert.doesNotMatch(html, /<script>/);
});

function fakeDb() {
  let body: string | null = null;
  return {
    prepare: () => ({
      bind: (value: string) => ({ run: async () => { body = value; } }),
      first: async () => (body === null ? null : { body }),
    }),
  } as unknown as D1Database;
}
test("the last good incidents survive the API going down", async (t) => {
  const db = fakeDb();
  const fetchMock = t.mock.method(globalThis, "fetch", async () => Response.json([incident("outage")]));
  await refreshIncidents(db, "https://example.test");
  fetchMock.mock.mockImplementation(async () => new Response("bad gateway", { status: 502 }));
  await refreshIncidents(db, "https://example.test");
  assert.equal((await readIncidents(db))[0]?.kind, "outage");
});

test("with no incidents in the last 90 days there is no incidents section", () => {
  assert.doesNotMatch(render(), /class="past"|Nenhum incidente/);
  assert.doesNotMatch(render({}, [incident("outage", { starts_at: "2026-08-01T12:00:00Z", resolved_at: "2026-08-01T13:00:00Z" })]), /class="past"/);
});
test("a registered incident is listed", () => {
  assert.match(render({}, [incident("outage", { resolved_at: now.toISOString() })]), /class="past"[\s\S]*Migrando servidor/);
});
test("days before monitoring began are up, days after it with no data stay empty", () => {
  const first = page({ now, days: {}, failures: {}, incidents: [] });
  assert.equal(first.match(/<i class="operational" tabindex/g)?.length, 89 * 5);
  assert.equal(first.match(/<i class="none" tabindex/g)?.length, 5);
  const later = page({ now: new Date("2026-12-18T15:00:00Z"), days: {}, failures: {}, incidents: [] });
  assert.equal(later.match(/<i class="none" tabindex/g)?.length, 3 * 5);
});
