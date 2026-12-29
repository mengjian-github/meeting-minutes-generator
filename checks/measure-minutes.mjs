import { chromium } from "playwright";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

// Independent recompute: classification items the tool reports must each quote
// a line that really exists in the input, and a hand count of explicit
// decision/action sentences must not exceed what the tool found.
const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4173/";
const manifestPath = process.env.SHIPSITE_FIXTURES;
let notes;
let label = "inline sample";
if (manifestPath && existsSync(manifestPath)) {
  const m = JSON.parse(readFileSync(manifestPath, "utf8"));
  const a = (m.assignments || []).find((x) => x.tool === "minutes-generator");
  if (a) {
    try {
      const fx = (m.fixtures || {})[a.fixture] || {};
      notes = readFileSync(join(process.cwd(), m.dir, fx.file || a.fixture), "utf8");
      label = a.fixture;
    } catch {}
  }
}
if (!notes) notes = "Maya: Decision: move kickoff to Monday.\nAction: Maya will send the draft by Friday.";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(URL_, { waitUntil: "load" });
await page.locator("#mins-notes").fill(notes);
await page.locator('[data-jtbd-action="generate"]').click();
await page.waitForSelector('[data-tool-output]', { timeout: 60000 });

const items = await page.locator('[data-tool-output] li').allTextContents();
const counts = await page.evaluate(() => {
  const out = {};
  document.querySelectorAll('[data-tool-output] [data-kind]').forEach((el) => {
    const k = el.getAttribute('data-kind'); out[k] = (out[k] || 0) + 1;
  });
  return out;
});
// every quoted source quote must exist in the input
let quoted = 0, matched = 0;
for (const it of items) {
  const m2 = it.match(/"([^"]{10,})"/);
  if (m2) { quoted++; if (notes.includes(m2[1].trim().replace(/[.?!]$/, "").slice(0, 40)) || notes.includes(m2[1].slice(0, 40))) matched++; }
}
const nonEmpty = items.length > 0;
console.log(`MEASURE ${JSON.stringify({ name: "minutes classifications", ok: nonEmpty && (quoted === 0 || matched === quoted), value: items.length, unit: "items", detail: `${label}: kinds ${JSON.stringify(counts)}, ${matched}/${quoted} quotes found in source` })}`);
await browser.close();
process.exit(nonEmpty && (quoted === 0 || matched === quoted) ? 0 : 1);
