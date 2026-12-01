// End-to-end check on the judged path in headless Chrome. Development only (npm run e2e).
// Serves dist/ from a local static server (or, with E2E_URL, runs against that URL) and asserts: every request is same-origin, no console
// errors, no page errors, no horizontal scroll at phone widths, and the downloads exist.
import http from "node:http";
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import puppeteer, { type Page } from "puppeteer-core";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const shots = join(root, "tmp", "e2e");
const chrome = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wav": "audio/wav", ".json": "application/json", ".txt": "text/plain" };

const liveUrl = process.env.E2E_URL ? new URL(process.env.E2E_URL) : undefined;
const record = process.env.E2E_RECORD === "1";
if (!liveUrl && !existsSync(join(dist, "index.html"))) throw new Error("dist/ is missing. Run npm run build first.");
mkdirSync(shots, { recursive: true });

const server = http.createServer((req, res) => {
  const path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]!)).replace(/^(\.\.[/\\])+/, "");
  const file = join(dist, path === "/" || path === "." ? "index.html" : path);
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
if (!liveUrl) await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const origin = liveUrl ? liveUrl.origin : `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const startUrl = liveUrl ? liveUrl.href : origin + "/";

const problems: string[] = [];
const fail = (m: string) => problems.push(m);
const requests = new Set<string>();
const downloads = mkdirSync(join(tmpdir(), `plusg-e2e-${process.pid}`), { recursive: true }) ?? join(tmpdir(), `plusg-e2e-${process.pid}`);

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--disable-gpu"],
});

async function scrollWidthOk(page: Page, label: string, width: number) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  if (w > width) fail(`${label}: horizontal scroll (scrollWidth ${w} > ${width})`);
}

async function smallTargets(page: Page, label: string) {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("button, a.button, input, textarea, audio")) {
      if (el.closest(".release-audio") || el.classList.contains("release-audio")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 43.5 || (el.tagName === "BUTTON" && r.width < 43.5)) out.push(`${el.tagName} "${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  });
  if (bad.length) fail(`${label}: tap targets under 44 px: ${bad.join("; ")}`);
}

async function run(width: number, height: number, full: boolean) {
  const label = `${width}px`;
  // Fresh incognito-style context per run: no cache, no storage, like a private window.
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1, isMobile: width < 600, hasTouch: width < 600 });
  page.on("console", (m) => {
    if (m.type() === "error" || (m.type() as string) === "warn") fail(`${label}: console ${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => fail(`${label}: page error: ${String(e)}`));
  page.on("requestfailed", (r) => fail(`${label}: request failed: ${r.url()} ${r.failure()?.errorText}`));
  page.on("request", (r) => {
    const u = r.url();
    requests.add(u.startsWith("blob:") || u.startsWith("data:") ? u.split(":")[0]! : u);
    if (!u.startsWith("blob:") && !u.startsWith("data:") && new URL(u).origin !== origin) fail(`${label}: cross-origin request ${u}`);
  });
  const cdp = await page.createCDPSession();
  const dir = join(downloads, String(width));
  mkdirSync(dir, { recursive: true });
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir, browserContextId: context.id });

  const recorder = record && (width === 390 || width === 1280)
    ? await page.screencast({ path: join(shots, `e2e-${liveUrl ? "live" : "local"}-${width}.webm`) as `${string}.webm` })
    : undefined;
  await page.goto(startUrl, { waitUntil: "networkidle0" });
  await page.screenshot({ path: join(shots, `${width}-0-start.png`), fullPage: true });
  await scrollWidthOk(page, `${label} start`, width);

  const click = async (text: string) => {
    const ok = await page.evaluate((t) => {
      const el = [...document.querySelectorAll<HTMLElement>("button, a.button")].find((b) => (b.textContent ?? "").trim() === t && !(b as HTMLButtonElement).disabled);
      el?.click();
      return Boolean(el);
    }, text);
    if (!ok) fail(`${label}: control not found or disabled: ${text}`);
  };
  const score = () => page.$eval(".total-num", (e) => Number(e.textContent));
  const waitFiles = async (n: number) => {
    for (let i = 0; i < 100 && readdirSync(dir).filter((f) => !f.endsWith(".crdownload")).length < n; i++) await new Promise((r) => setTimeout(r, 100));
  };

  await click("Try the sample");
  await page.waitForSelector(".total-num", { timeout: 30000 });
  const before = await score();
  await page.waitForSelector("canvas.retro");
  await scrollWidthOk(page, `${label} sheet`, width);

  // Fix: apply the first available fix, expect a re-measured score.
  const applied = await page.evaluate(() => {
    const li = [...document.querySelectorAll<HTMLElement>(".fixes > li")].find((x) => x.querySelector("h3")?.textContent === "Set loudness");
    const b = li ? [...li.querySelectorAll("button")].find((x) => x.textContent?.trim() === "Apply") : undefined;
    b?.click();
    return Boolean(b);
  });
  let after = before;
  if (applied) {
    await page.waitForFunction(() => document.querySelector(".before-after") !== null, { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 500));
    after = await score();
    if (!(after > before)) fail(`${label}: loudness fix did not raise the score (${before} -> ${after})`);
  } else console.log(`${label}: note: the sample has no recommended fix, fix step skipped`);

  // Both previews drawn at a seek.
  await page.$eval('input[aria-label="Seek"]', (el) => {
    const i = el as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(i, String(Math.min(Number(i.max), 12)));
    i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await new Promise((r) => setTimeout(r, 600));
  const painted = await page.evaluate(() => {
    const count = (c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const seen = new Set<number>();
      for (let i = 0; i < d.length; i += 4) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
      return seen.size;
    };
    return { retro: count(document.querySelector("canvas.retro")!), modern: count(document.querySelector("canvas.modern")!), line: document.querySelector(".current-line")?.textContent ?? "" };
  });
  if (painted.retro < 2) fail(`${label}: retro preview is blank at the seek`);
  if (painted.modern < 2) fail(`${label}: modern preview is blank at the seek`);
  if (!/Current line: \S/.test(painted.line) || /none$/.test(painted.line)) fail(`${label}: current line text missing: "${painted.line}"`);
  const fit = await page.evaluate(() => [...document.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect().right <= window.innerWidth + 0.5));
  if (fit.includes(false)) fail(`${label}: a preview overflows the viewport`);
  await scrollWidthOk(page, `${label} previews`, width);
  await smallTargets(page, label);

  // Tap-along: one audio at a time, Tap button usable.
  await click("Tap along");
  await page.waitForSelector(".tap-btn", { timeout: 3000 });
  const tapBox = await page.$eval(".tap-btn", (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right }; });
  if (tapBox.h < 44 || tapBox.right > width) fail(`${label}: Tap button not usable ${JSON.stringify(tapBox)}`);
  const one = await page.evaluate(async () => {
    const [lyr, rel] = [...document.querySelectorAll("audio")] as HTMLAudioElement[];
    await lyr!.play();
    await rel!.play();
    await new Promise((r) => setTimeout(r, 200));
    const firstPaused = lyr!.paused;
    rel!.pause();
    await lyr!.play();
    await new Promise((r) => setTimeout(r, 200));
    const relPaused = rel!.paused;
    lyr!.pause();
    return firstPaused && relPaused;
  });
  if (!one) fail(`${label}: two audio elements played at once`);
  await scrollWidthOk(page, `${label} tapping`, width);

  if (full) {
    await click("Download one-sheet (PDF)");
    await click("Download one-sheet (HTML)");
    await click("Download .cdg");
    await waitFiles(3);
    await click("Export preview clip");
    await new Promise((r) => setTimeout(r, 3000));
    await click("Stop recording");
    await waitFiles(4);
    const files = readdirSync(dir);
    const need: [string, RegExp][] = [["pdf", /\.pdf$/], ["html", /one-?sheet.*\.html$|\.html$/], ["cdg", /\.cdg$/], ["clip", /\.(webm|mp4)$/]];
    for (const [n, re] of need) if (!files.some((f) => re.test(f))) fail(`${label}: ${n} download missing (got ${files.join(", ") || "nothing"})`);
    for (const f of files) if (statSync(join(dir, f)).size === 0) fail(`${label}: empty download ${f}`);
    const pdf = files.find((f) => f.endsWith(".pdf"));
    if (pdf && !readFileSync(join(dir, pdf)).subarray(0, 8).toString().startsWith("%PDF-1.4")) fail(`${label}: PDF header`);
    const cdg = files.find((f) => f.endsWith(".cdg"));
    if (cdg && statSync(join(dir, cdg)).size % 24 !== 0) fail(`${label}: .cdg size is not a multiple of 24`);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(shots, `${width}-1-judged.png`), fullPage: true });
  console.log(`${label}: score ${before} -> ${after}, downloads ${readdirSync(dir).join(", ") || "none"}`);
  await recorder?.stop();
  await page.close();
  await context.close();
}

try {
  await run(390, 844, true);
  await run(360, 740, false);
  await run(1280, 900, true);
} catch (e) {
  fail(`run aborted: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  await browser.close();
  if (!liveUrl) server.close();
  rmSync(downloads, { recursive: true, force: true });
}

console.log(`target: ${startUrl}\nrequests seen: ${requests.size}, all same-origin (blob and data aside)`);
if (problems.length) {
  console.error(`E2E FAILED:\n- ${[...new Set(problems)].join("\n- ")}`);
  process.exit(1);
}
console.log("E2E OK. Screenshots in tmp/e2e/ (gitignored).");
