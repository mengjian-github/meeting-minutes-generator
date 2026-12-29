import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4173/";
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const manifestPath = process.env.SHIPSITE_FIXTURES;
const controls = [];
const downloads = [];
const overflow = [];
let realInputEntry = null;
let consoleErrors = [];
let failedRequests = [];

function ok(name, cond, detail) {
  controls.push({ name, ok: !!cond, detail: String(detail).slice(0, 140) });
}

async function newPage(ctx) {
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("requestfailed", (r) => {
    const t = (r.failure() && r.failure().errorText) || "";
    if (/abort|cancel/i.test(t)) return; // navigation prefetch aborts are not failures
    if (r.url().startsWith(new URL(URL_).origin)) failedRequests.push(`${t} ${r.url()}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(new URL(URL_).origin) && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`);
  });
  return page;
}

async function runCoreJob(page, label, notesText, fixtureLabel) {
  // 1. not-ready state on a fresh load
  const btn = page.locator('[data-jtbd-action="generate"]');
  if (label === "fresh") {
    const val = await page.locator("#mins-notes").inputValue();
    ok("empty-on-load", val === "", "textarea starts empty");
    ok("not-ready", (await btn.getAttribute("aria-disabled")) === "true", await btn.textContent());
    await btn.click();
    await page.waitForTimeout(300);
    ok("not-ready-answers", (await page.locator('[data-jtbd-action="generate"]').getAttribute("aria-disabled")) === "true", "press on empty input still answers, stays not-ready");
  }
  // fill with real input
  await page.locator("#mins-notes").fill(notesText);
  await page.waitForTimeout(200);
  const btn2 = page.locator('[data-jtbd-action="generate"]');
  ok("ready-" + label, (await btn2.getAttribute("aria-disabled")) === null, await btn2.textContent());
  await btn2.click();
  await page.waitForSelector('[data-tool-output]', { timeout: 30000 });
  const result = page.locator('[data-tool-output]');
  const text = await result.textContent();
  ok("result-" + label, text.trim().length > 0, `result chars ${text.trim().length}`);
  ok("state-success-" + label, (await page.locator('[data-capability="minutes-generator"]').getAttribute("data-state")) === "success", "data-state=success");
  return text;
}

const browserObj = BROWSER === "webkit" ? webkit : chromium;
const browser = await browserObj.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (BROWSER !== "webkit") await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
const page = await newPage(ctx);

await page.goto(URL_, { waitUntil: "load" });

// ---------- fixture first (real full-size input) ----------
let fixtureDone = false;
if (manifestPath && existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const assignment = (manifest.assignments || []).find((a) => a.tool === "minutes-generator");
    if (assignment) {
      const fx = manifest.fixtures[assignment.fixture] || {};
      const file = join(process.cwd(), manifest.dir, fx.file || assignment.fixture);
      const text = readFileSync(file, "utf8");
      const truth = fx.truth || {};
      const t0 = Date.now();
      const result = await runCoreJob(page, "fixture", text, assignment.fixture);
      const seconds = (Date.now() - t0) / 1000;
      // classifications must quote source lines that exist in the input
      const items = await page.locator('[data-tool-output] li').allTextContents();
      let quoted = 0, matched = 0;
      for (const it of items) {
        const m = it.match(/"([^"]{15,})"/);
        if (m) { quoted++; if (text.includes(m[1].slice(0, 40))) matched++; }
      }
      const realInput = {
        tool: "minutes-generator", fixtures: [assignment.fixture], ok: quoted === 0 || matched === quoted,
        finished: true, seconds: Math.round(seconds),
        detail: `${items.length} items, ${matched}/${quoted} quoted source lines, truth keys ${JSON.stringify(Object.keys(truth))}`,
      };
      realInputEntry = realInput;
      ok("real-input-output", result.trim().length > 0, realInput.detail);

      // downloads: docx, csv, md, txt
      for (const kind of ["docx", "csv", "md", "txt"]) {
        const [dl] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          page.locator(`[data-export="${kind}"]`).click(),
        ]);
        const path = await dl.path();
        const buf = readFileSync(path);
        const head = buf.subarray(0, 4);
        const bytes = buf.length;
        const sigOk = kind === "docx" ? head.toString("ascii").startsWith("PK") : bytes > 50 && head[0] >= 0x20 && head[0] < 0x7f;
        downloads.push({ name: kind, ok: sigOk, type: head.toString("hex").slice(0, 8), bytes });
        await page.waitForTimeout(200);
      }
      // copy control, both ways
      await page.locator('[data-export="copy"]').click();
      await page.waitForTimeout(300);
      const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
      const copiedNote = clip.length > 50 ? "" : (await page.locator("text=/copied/i").first().textContent().catch(() => "")) || "";
      ok("copy", clip.length > 50 || /copied/i.test(copiedNote), `clipboard chars ${clip.length}${copiedNote ? " (visible: " + copiedNote.trim().slice(0, 20) + ")" : ""}`);
      // date input changes result header
      await page.locator("#mins-date").fill("2026-03-04");
      const shown = await page.locator(".mins-result-date").textContent();
      ok("date-follows", shown && shown.includes("2026-03-04"), shown || "no date shown");
      // clear then re-run sample
      await page.locator(".mins-clear").click();
      await page.waitForTimeout(300);
      ok("clear", (await page.locator("#mins-notes").inputValue()) === "" && (await page.locator('[data-tool-output]').count()) === 0, "clear resets inputs and result");
      await page.locator('button[data-shipsite-sample]').click();
      await page.waitForTimeout(300);
      await page.locator('[data-jtbd-action="generate"]').click();
      await page.waitForSelector('[data-tool-output]', { timeout: 30000 });
      ok("sample-rerun", (await page.locator('[data-tool-output]').textContent()).trim().length > 0, "sample rerun after clear");
      fixtureDone = true;
    }
  } catch (e) {
    controls.push({ name: "fixture-error", ok: false, detail: String(e).slice(0, 200) });
  }
}
if (!fixtureDone) {
  // short-sample fallback path (still exercises the real controls)
  const sample = await page.locator("#mins-notes").evaluate(() => "");
  await runCoreJob(page, "short", "Maya: we decided to move the kickoff to Monday.\nAction: Maya will send the draft by Friday.", "inline");
  await page.locator('button[data-shipsite-sample]').click();
  await page.waitForTimeout(200);
  await page.locator('[data-jtbd-action="generate"]').click();
  await page.waitForSelector('[data-tool-output]', { timeout: 30000 });
}

// overflow at desktop
const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
if (desktopOverflow > 2) overflow.push({ page: "home-desktop", px: desktopOverflow });

const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
const ppage = await newPage(pctx);
await ppage.goto(URL_, { waitUntil: "load" });
const tool = ppage.locator('[data-capability="minutes-generator"]');
const tb = await tool.boundingBox();
ok("phone-tool-visible", tb && tb.y < 844, `tool top ${tb && Math.round(tb.y)}`);
await ppage.locator('button[data-shipsite-sample]').click();
await ppage.waitForTimeout(200);
await ppage.locator('[data-jtbd-action="generate"]').click();
await ppage.waitForSelector('[data-tool-output]', { timeout: 30000 });
ok("phone-result", (await ppage.locator('[data-tool-output]').textContent()).trim().length > 0, "phone run produces result");
const phoneOverflow = await ppage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
if (phoneOverflow > 2) overflow.push({ page: "home-phone", px: phoneOverflow });
await ppage.close();

consoleErrors = consoleErrors.filter((e) => !e.includes("Report Only") && !e.includes("report-only"));

const pass = controls.every((c) => c.ok) && downloads.every((d) => d.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0;
const report = { controls, downloads, overflow, consoleErrors: consoleErrors.slice(0, 5), failedRequests: failedRequests.slice(0, 5) };
if (realInputEntry) report.realInput = [realInputEntry];
console.log("VERIFY_LIVE " + JSON.stringify(report));
await browser.close();
process.exit(pass ? 0 : 1);
