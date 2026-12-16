// Phone check, same rules as the site-change skill of hacksp.org: 390 and 360 wide.
// Fails on sideways scroll, a missing <h1> or a broken image. Warns on tap targets
// under 40px and text under 12px. Usage: npm run test:phone -- [url] [outDir]
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.argv[2] ?? "http://localhost:8787/";
const out = process.argv[3] ?? mkdtempSync(join(tmpdir(), "status-phone-"));
const bin = process.env.CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9391;
const chrome = spawn(bin, ["--headless", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), "status-chrome-"))}`, "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
try {
  let target;
  for (let i = 0; i < 40 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
    if (!target) await sleep(300);
  }
  if (!target) throw new Error("Chrome did not start");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); pending.get(m.id)?.(m.result); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  for (const width of [390, 360]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await send("Page.navigate", { url });
    await sleep(3500);
    const { result } = await send("Runtime.evaluate", { returnByValue: true, expression: `(() => {
      const fails = [], warns = [];
      const over = document.documentElement.scrollWidth - ${width};
      if (over > 1) fails.push("sideways scroll: " + over + "px");
      if (!document.querySelector("h1")) fails.push("no <h1>");
      for (const img of document.images) if (!img.naturalWidth) fails.push("broken image: " + img.src);
      for (const a of document.querySelectorAll("a, button")) {
        const h = a.getBoundingClientRect().height;
        if (h && h < 40) warns.push("tap target " + Math.round(h) + "px: " + (a.textContent.trim() || a.className));
      }
      const small = new Set();
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest(".bars, style") || !el.checkVisibility()) continue;
        if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 12)
          small.add("text under 12px: " + el.textContent.trim().slice(0, 40));
      }
      return { fails, warns: [...warns, ...small] };
    })()` });
    const { fails, warns } = result.value;
    fails.forEach((f) => console.log(`  FAIL ${width}  ${f}`));
    warns.forEach((w) => console.log(`  WARN ${width}  ${w}`));
    console.log(`${fails.length ? "FAIL" : "PASS"}  ${width}px  (${warns.length} warnings)`);
    failed ||= fails.length > 0;
    const shot = await send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(out, `phone-${width}.png`), Buffer.from(shot.data, "base64"));
  }
  console.log(`screenshots: ${out}`);
} finally { chrome.kill(); }
process.exit(failed ? 1 : 0);
