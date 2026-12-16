import { CHECKS } from "./checks.ts";
import type { Incident, Kind, UpdateStatus } from "./incidents.ts";

export type Days = Record<string, Record<string, { total: number; down: number }>>;
type State = "operational" | Kind;

const TZ = "America/Sao_Paulo";
const DAY = 86400000;

/** Monitoring began on this day. Nothing broke before it, so earlier days are drawn as fully up. */
const MONITORING_SINCE = "2026-12-16";
const CHECKS_PER_DAY = 288;

export function dayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(date);
}
const longDay = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" }).format(d);
const time = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SEVERITY: Record<State, number> = { operational: 0, maintenance: 1, degraded: 2, outage: 3 };
const HEAD: Record<State, { title: string; img: string }> = {
  operational: { title: "Todos os sistemas funcionando", img: "capivara-programando.png" },
  maintenance: { title: "Manutenção em andamento", img: "capivara-aviao.png" },
  degraded: { title: "Alguns sistemas estão instáveis", img: "capivara-programando.png" },
  outage: { title: "Estamos com um sistema fora do ar", img: "capivara-programando.png" },
};
const COMPONENT: Record<State, string> = {
  operational: "Funcionando", maintenance: "Manutenção", degraded: "Instável", outage: "Fora do ar",
};
const UPDATE: Record<UpdateStatus, string> = {
  scheduled: "Agendado", in_progress: "Em andamento", investigating: "Investigando",
  identified: "Identificado", monitoring: "Monitorando", resolved: "Resolvido",
};

function updates(i: Incident): string {
  return [...i.updates]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((u) => `<div class="update"><p><b>${esc(UPDATE[u.status] ?? u.status)}</b> - ${esc(u.body)}</p><time>${time(u.at)}</time></div>`)
    .join("");
}

function componentRow(id: string, name: string, description: string, failures: number | undefined, days: Days, now: Date): string {
  // One failed probe can be a blip; two in a row is instability; three is an outage.
  const state: State = !failures || failures < 2 ? "operational" : failures < 3 ? "degraded" : "outage";
  let total = 0, down = 0, bars = "";
  for (let n = 89; n >= 0; n--) {
    const date = new Date(now.getTime() - n * DAY);
    const key = dayKey(date);
    const d = days[id]?.[key] ?? (key < MONITORING_SINCE ? { total: CHECKS_PER_DAY, down: 0 } : undefined);
    let cls = "none", text = "Sem dados";
    if (d) {
      total += d.total; down += d.down;
      const ratio = d.down / d.total;
      cls = d.down === 0 ? "operational" : ratio < 0.05 ? "degraded" : "outage";
      text = d.down === 0 ? "Sem quedas" : `${((1 - ratio) * 100).toFixed(2)}% no ar`;
    }
    bars += `<i class="${cls}" tabindex="-1"><span>${longDay(date)}<br>${text}</span></i>`;
  }
  const uptime = total ? `${((1 - down / total) * 100).toFixed(2).replace(".", ",")}% de uptime` : "coletando dados";
  return `<div class="component">
    <div class="row"><div><b>${esc(name)}</b><small>${esc(description)}</small></div>
      <span class="state ${state}"><i></i>${COMPONENT[state]}</span></div>
    <div class="bars">${bars}</div>
    <div class="legend"><span>90 dias atrás</span><hr><span>${uptime}</span><hr><span>Hoje</span></div>
  </div>`;
}

export function page(data: { now: Date; days: Days; failures: Record<string, number>; incidents: Incident[] }): string {
  const { now, incidents } = data;
  const active = incidents.filter((i) => !i.resolved_at && Date.parse(i.starts_at) <= now.getTime());
  const scheduled = incidents.filter((i) => !i.resolved_at && Date.parse(i.starts_at) > now.getTime());

  let state: State = "operational";
  const raise = (s: State) => { if (SEVERITY[s] > SEVERITY[state]) state = s; };
  active.forEach((i) => raise(i.kind));
  for (const c of CHECKS) {
    const f = data.failures[c.id] ?? 0;
    if (f >= 3) raise("outage"); else if (f === 2) raise("degraded");
  }
  const head = HEAD[state as State];

  // Only days that had an incident, from the last 90. With none, the section is not rendered.
  const oldest = dayKey(new Date(now.getTime() - 89 * DAY));
  const past = incidents
    .filter((i) => Date.parse(i.starts_at) <= now.getTime() && dayKey(new Date(i.starts_at)) >= oldest)
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at));
  const byDay = new Map<string, Incident[]>();
  for (const i of past) {
    const label = longDay(new Date(i.starts_at));
    byDay.set(label, [...(byDay.get(label) ?? []), i]);
  }
  const history = past.length
    ? `<h2 class="past">Incidentes</h2>` + [...byDay].map(([label, list]) =>
        `<section class="day"><h3>${label}</h3>${list.map((i) => `<article><h4 class="${i.kind}">${esc(i.title)}</h4>${updates(i)}</article>`).join("")}</section>`,
      ).join("")
    : "";

  return `<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Status | Hack SP</title>
<link rel="icon" href="/brand/logo.png"><meta name="theme-color" content="#151515">
<style>
:root{color-scheme:dark;--ink:#151515;--card:#1f1f1f;--line:#303030;--text:#fff;--muted:#9c9c9c;--red:#FA1629;--operational:#2fbf5b;--maintenance:#3b8cff;--degraded:#f2b824;--outage:#FA1629;--none:#353535;--mono:"Geist Mono",ui-monospace,SFMono-Regular,Menlo,monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--ink);color:var(--text);font:15px/1.5 "Helvetica Neue",Helvetica,Arial,sans-serif;position:relative;overflow-x:hidden}
.shards{position:fixed;inset:auto 0 0;height:190px;z-index:-1;pointer-events:none;overflow:hidden}
.shards i{position:absolute;right:0;bottom:0;background:var(--red)}
.shards i:nth-child(1){width:56vw;height:150px;animation:shard-a 7s ease-in-out infinite}
.shards i:nth-child(2){width:38vw;height:190px;opacity:.35;animation:shard-b 9s ease-in-out infinite}
.shards i:nth-child(3){width:78vw;height:110px;opacity:.16;animation:shard-c 11s ease-in-out infinite}
@keyframes shard-a{0%,100%{clip-path:polygon(100% 8%,100% 100%,0 88%)}50%{clip-path:polygon(100% 38%,100% 100%,14% 72%)}}
@keyframes shard-b{0%,100%{clip-path:polygon(100% 42%,100% 100%,0 96%)}50%{clip-path:polygon(100% 4%,100% 100%,8% 80%)}}
@keyframes shard-c{0%,100%{clip-path:polygon(100% 45%,100% 100%,0 74%)}50%{clip-path:polygon(100% 10%,100% 100%,6% 95%)}}
.mascot{position:relative;width:fit-content;max-width:100%;margin:0 auto 22px}
.ping{position:absolute;top:-16px;right:-16px;width:54px;height:54px;border-radius:50%;background:var(--card);border:1px solid var(--line);box-shadow:0 0 0 4px var(--ink);display:grid;place-items:center}
.ping svg{width:32px;height:32px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round}
.ping circle{fill:currentColor;stroke:none}
.ping path{animation:wifi 1.8s ease-in-out infinite}
.ping path:nth-of-type(2){animation-delay:.25s}
.ping path:nth-of-type(3){animation-delay:.5s}
@keyframes wifi{0%,100%{opacity:.2}35%,60%{opacity:1}}
.ping.operational{color:var(--operational)}.ping.maintenance{color:var(--maintenance)}.ping.degraded{color:var(--degraded)}.ping.outage{color:var(--outage)}
@media(prefers-reduced-motion:reduce){.shards i,.ping path{animation:none}.shards i:nth-child(1){clip-path:polygon(100% 8%,100% 100%,0 88%)}.shards i:nth-child(n+2){display:none}}
main{max-width:920px;margin:auto;padding:0 20px 140px}
header{display:flex;align-items:center;justify-content:space-between;margin-top:16px;min-height:64px}
.brand{display:flex;align-items:center;gap:12px;min-height:44px;color:var(--text);text-decoration:none}
.brand img{height:24px;display:block}
.brand span{font:500 13px var(--mono);color:var(--muted);border-left:1px solid var(--line);padding-left:12px}
.cta{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;background:var(--red);color:#fff;font-weight:700;font-size:14px;text-decoration:none}
.hero{text-align:center;padding:28px 0 12px}
.hero img{display:block;width:210px;max-width:60vw;border-radius:32px;border:1px solid var(--line)}
.hero img.maintenance{width:420px;max-width:calc(100vw - 48px);border:0;border-radius:0}
.hero img.degraded{filter:sepia(.7)}
.hero img.outage{filter:grayscale(1)}
.eyebrow{display:inline-block;margin:0 0 16px;padding:8px 16px;border-radius:999px;background:var(--red);font:500 13px var(--mono)}
h1{margin:0 auto;max-width:720px;font-size:clamp(34px,6vw,58px);line-height:1.04;letter-spacing:-.03em;font-weight:700}
.dot.operational{color:var(--operational)}.dot.maintenance{color:var(--maintenance)}.dot.degraded{color:var(--degraded)}.dot.outage{color:var(--outage)}
.active{border:1px solid var(--line);border-radius:26px;margin-top:28px;overflow:hidden;background:var(--card)}
.active h2{margin:0;padding:14px 24px;font-size:17px;color:#fff;background:#1d5fc4}
.active h2.degraded{background:#8a6500}.active h2.outage{background:#d60a1e}
.active .body{padding:6px 24px 10px}
.update{margin:12px 0}.update p{margin:0;white-space:pre-line;overflow-wrap:anywhere}.update time{color:var(--muted);font:12px var(--mono)}
.components{background:var(--card);border:1px solid var(--line);border-radius:26px;margin-top:40px}
.component{padding:22px 24px}.component+.component{border-top:1px solid var(--line)}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px}
.row b{font-size:17px}
.row small{display:block;color:var(--muted);font-size:13px}
.state{display:flex;align-items:center;gap:8px;font:500 12px var(--mono);white-space:nowrap;padding:7px 12px;border-radius:999px;background:var(--ink);border:1px solid var(--line)}
.state i{width:8px;height:8px;border-radius:50%;background:currentColor}
.state.operational{color:var(--operational)}.state.degraded{color:var(--degraded)}.state.outage{color:#ff6b77}
.bars{display:flex;gap:2px;height:34px;margin-top:14px}
.bars i{flex:1;border-radius:3px;position:relative;background:var(--none);outline:none}
.bars i.operational{background:var(--operational)}.bars i.degraded{background:var(--degraded)}.bars i.outage{background:var(--outage)}
.bars i:hover{opacity:.7}
.bars i span{display:none;position:absolute;top:42px;left:50%;transform:translateX(-50%);z-index:2;width:max-content;background:#fff;color:#151515;border-radius:10px;padding:7px 10px;font:12px/1.4 var(--mono);font-style:normal;text-align:center;pointer-events:none}
.bars i:nth-child(-n+12) span{left:0;transform:none}.bars i:nth-last-child(-n+12) span{left:auto;right:0;transform:none}
.bars i:hover span,.bars i:focus span{display:block}
.legend{display:flex;align-items:center;gap:10px;color:var(--muted);font:12px var(--mono);margin-top:10px}
.legend hr{flex:1;border:0;border-top:1px solid var(--line)}
h2.past{font-size:30px;letter-spacing:-.02em;margin:56px 0 8px}
.day h3{font:500 13px var(--mono);color:var(--muted);margin:28px 0 10px}
.day article{background:var(--card);border:1px solid var(--line);border-radius:26px;padding:18px 24px 6px;margin-top:10px}
.day h4{margin:0;font-size:17px}
.day h4.maintenance{color:var(--maintenance)}.day h4.degraded{color:var(--degraded)}.day h4.outage{color:#ff6b77}
footer{margin-top:40px;color:var(--muted);font:12px var(--mono);text-align:center}
@media(max-width:600px){.bars{gap:1px}.bars i{border-radius:1px}.component{padding:18px 16px}.legend{gap:6px}.legend hr{min-width:0}.cta{min-height:40px;padding:0 14px}}
</style></head><body><div class="shards" aria-hidden="true"><i></i><i></i><i></i></div><main>
<header><a class="brand" href="https://hacksp.org"><img src="/brand/logo.png" alt="Hack SP"><span>status</span></a><a class="cta" href="https://hacksp.org">hacksp.org</a></header>
<div class="hero"><div class="mascot"><img src="/mascot/${head.img}" class="${state}" alt="Capivara do Hack SP"><span class="ping ${state}" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="19" r="2"/><path d="M8.5 15a5 5 0 0 1 7 0"/><path d="M5.3 11.4a9.6 9.6 0 0 1 13.4 0"/><path d="M2.2 7.9a14.2 14.2 0 0 1 19.6 0"/></svg></span></div><p class="eyebrow">status dos serviços · São Paulo</p><h1>${head.title}<span class="dot ${state}">.</span></h1></div>
${[...active, ...scheduled].map((i) => `<div class="active"><h2 class="${i.kind}">${esc(i.title)}</h2><div class="body">${updates(i)}</div></div>`).join("")}
<div class="components">${CHECKS.map((c) => componentRow(c.id, c.name, c.description, data.failures[c.id], data.days, now)).join("")}</div>
${history}
<footer>Verificado automaticamente a cada 5 minutos. Problemas? contact@hacksp.org</footer>
</main></body></html>`;
}
