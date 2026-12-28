// Publishes the next finished blog post from the tracker sheet to content/posts.
//
// Run by .github/workflows/publish-blog.yml. It needs no Google or GitHub keys:
// the tracker and the post Docs are shared by link, so it reads their public exports.
//
//   node scripts/publish-blog.mjs          next due post, at most one new post a day
//   node scripts/publish-blog.mjs --test   ignores the daily limit and the start hour
//
// It writes files only. The workflow commits them, and Vercel deploys main.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TRACKER_ID = "1IOvK3qKnMKzJA3v5qC_OJaXoJWEiwdgGFMYqbTyxghM";
const BLOGS_GID = "1211808464";
const TIME_ZONE = "Africa/Johannesburg";
const START_HOUR = 8; // no post goes out before 8 AM in TIME_ZONE
const MIN_WORDS = 600;
const POSTS_DIR = "content/posts";
const IMAGES_DIR = "public/images/blog";

/* ---------- small helpers ---------- */

/** Same slug rule as the earlier publisher, so existing URLs keep matching. */
export const slugify = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const yaml = (text) => `"${String(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function nowIn(timeZone, date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** "28.12.2026" (day first) to "2026-12-28". Returns "" when the cell is not a real date. */
export function parseSheetDate(value) {
  const m = String(value).trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return "";
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : "";
}

/* ---------- tracker ---------- */

/** Finds the header row by its names, so extra rows above it do not break publishing. */
export function readyRows(rows, today) {
  const wanted = ["date", "content", "title", "status"];
  const headerIndex = rows.slice(0, 6).findLastIndex((r) => {
    const names = r.map((c) => c.trim().toLowerCase());
    return wanted.every((w) => names.includes(w));
  });
  if (headerIndex === -1) throw new Error(`The Blogs tab has no header row with ${wanted.join(", ")}.`);
  const header = rows[headerIndex].map((c) => c.trim().toLowerCase());
  const col = Object.fromEntries(wanted.map((w) => [w, header.indexOf(w)]));

  return rows
    .map((r, i) => ({
      row: i + 1,
      date: parseSheetDate(r[col.date] ?? ""),
      title: (r[col.title] ?? "").replace(/\s+/g, " ").trim(),
      status: (r[col.status] ?? "").trim().toLowerCase(),
      docId: (r[col.content] ?? "").match(/docs\.google\.com\/document\/d\/([\w-]{20,})/)?.[1] ?? "",
    }))
    .slice(headerIndex + 1)
    .filter((r) => r.status === "ready" && r.date && r.date <= today);
}

/* ---------- Google Doc to post ---------- */

const META_KEYS = {
  "title tag": "titleTag",
  "meta description": "metaDescription",
  url: "url",
  slug: "slug",
  category: "category",
  keywords: "keywords",
  excerpt: "excerpt",
};

/** Google escapes characters such as \$ that the FAQ schema and excerpts would show as typed. */
function unescapeLine(line) {
  const lead = line.match(/^\s*(?:\d+\\[.)]|\\[-+#>])/)?.[0] ?? "";
  return lead + line.slice(lead.length).replace(/\\([$.,:;!?&=%'"(){}/@^-])/g, "$1");
}

const plainText = (md) =>
  md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/[*_~\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function parseDoc(markdown) {
  const text = markdown
    .replace(/\r/g, "")
    .replace(/^\[image\d+\]:\s*<data:[^>]*>\s*$/gm, "") // images come from the .docx, at full size
    .split("\n")
    .map((l) => unescapeLine(l.trimEnd()));

  const meta = {};
  let i = 0;
  for (; i < text.length; i++) {
    const line = text[i].trim();
    if (!line) continue;
    if (!meta.title && /^#\s+/.test(line)) { meta.title = plainText(line); continue; }
    const m = line.replace(/\*/g, "").match(/^([A-Za-z ]+):\s*(.+)$/);
    const key = m && META_KEYS[m[1].trim().toLowerCase()];
    if (!key) break;
    meta[key] = m[2].replace(/\\(.)/g, "$1").trim();
  }

  const body = text.slice(i).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { meta, body };
}

/** Pictures in the order they appear in the Doc, at their original size. */
export function docxImages(docxPath) {
  const read = (entry) => execFileSync("unzip", ["-p", docxPath, entry], { maxBuffer: 64 * 1024 * 1024 });
  const rels = Object.fromEntries(
    [...read("word/_rels/document.xml.rels").toString("utf8").matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
      tag.match(/\bId="([^"]+)"/)?.[1],
      tag.match(/\bTarget="([^"]+)"/)?.[1],
    ]),
  );
  return [...read("word/document.xml").toString("utf8").matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/g)]
    .map(([, id]) => rels[id])
    .filter((t) => /^media\/[\w.-]+\.(png|jpe?g|webp|gif)$/i.test(t ?? ""))
    .map((t) => ({ ext: path.extname(t).toLowerCase().replace(".jpeg", ".jpg"), data: read(`word/${t}`) }));
}

export function buildPost({ row, markdown, images }) {
  const { meta, body: rawBody } = parseDoc(markdown);
  const title = row.title || meta.title;
  const slug = slugify(meta.slug || title);

  const problems = [];
  if (!slug) problems.push("it has no title");
  if (!meta.titleTag) problems.push("the title tag is missing");
  if (!meta.metaDescription) problems.push("the meta description is missing");
  if (/IMAGE\d+PLACEHOLDER|\[Image \d+: Canva/i.test(rawBody)) problems.push("a picture is still missing");
  const words = plainText(rawBody).split(" ").length;
  if (words < MIN_WORDS) problems.push(`it is only ${words} words long`);
  const slots = [...rawBody.matchAll(/!\[[^\]]*\]\[image\d+\]/g)].length;
  if (slots !== images.length) problems.push(`it has ${slots} picture places but ${images.length} pictures`);
  if (problems.length) return { slug, problems };

  const files = images.map((img, n) => ({ name: `${slug}-img-${n + 1}${img.ext}`, data: img.data }));
  // The first picture is the cover, which the page shows above the post.
  let n = 0;
  const body = rawBody
    .replace(/!\[([^\]]*)\]\[image\d+\]/g, (_, alt) => {
      const file = files[n++];
      return n === 1 ? "" : `![${alt || title.replace(/[[\]]/g, "")}](/images/blog/${file.name})`;
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const excerpt = meta.excerpt || plainText(body).replace(/^introduction[:\s]*/i, "").slice(0, 155).trim();
  const front = [
    `title: ${yaml(title)}`,
    `slug: ${yaml(slug)}`,
    `titleTag: ${yaml(meta.titleTag)}`,
    `metaDescription: ${yaml(meta.metaDescription)}`,
    `date: ${yaml(row.date)}`,
    `excerpt: ${yaml(excerpt)}`,
    ...(meta.keywords ? ["keywords:", ...meta.keywords.split(/[,;]/).map((k) => k.trim()).filter(Boolean).map((k) => `  - ${yaml(k)}`)] : []),
    ...(files.length ? [`coverImage: ${yaml(`/images/blog/${files[0].name}`)}`] : []),
    ...(meta.category ? [`category: ${yaml(meta.category)}`] : []),
    ...(meta.url ? [`url: ${yaml(meta.url)}`] : []),
    "published: true",
  ];
  return { slug, problems, files, content: `---\n${front.join("\n")}\n---\n\n${body}\n` };
}

/* ---------- run ---------- */

async function download(url, what) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // A file that is no longer shared by link answers with a sign-in page.
      if ((res.headers.get("content-type") ?? "").includes("text/html")) throw new Error("it is not shared by link");
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt === 3) throw new Error(`Could not read ${what}: ${err.message}`);
      await new Promise((r) => setTimeout(r, attempt * 5000));
    }
  }
}

/** True when any post was added today, by this publisher or by hand. */
function postedToday(today) {
  const added = execFileSync(
    "git",
    ["log", "--since=36 hours ago", "--no-renames", "--diff-filter=A", "--format=%cI", "--", POSTS_DIR],
    { encoding: "utf8" },
  );
  return added.split("\n").filter(Boolean).some((iso) => nowIn(TIME_ZONE, new Date(iso)).day === today);
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function main() {
  const test = process.argv.includes("--test");
  const { day: today, hour } = nowIn(TIME_ZONE);

  if (!test && hour < START_HOUR) return console.log(`It is before ${START_HOUR} AM. Nothing to do yet.`);
  if (!test && postedToday(today)) return console.log("A post already went out today.");

  const sheet = `https://docs.google.com/spreadsheets/d/${TRACKER_ID}/export?format=csv&gid=${BLOGS_GID}`;
  const rows = readyRows(parseCsv((await download(sheet, "the tracker")).toString("utf8")), today);
  console.log(`${rows.length} finished post(s) due in the tracker.`);

  for (const row of rows) {
    const label = `Row ${row.row}, "${row.title}"`;
    if (fs.existsSync(path.join(POSTS_DIR, `${slugify(row.title)}.md`))) {
      console.log(`${label}: already on the site.`);
      continue;
    }
    // One bad Doc must not hold up the posts behind it: report it and try the next row.
    try {
      if (!row.docId) throw new Error("it has no Google Doc link");
      const doc = `https://docs.google.com/document/d/${row.docId}/export?format=`;
      const markdown = (await download(`${doc}md`, "the Doc")).toString("utf8");
      const docx = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "blog-")), "post.docx");
      fs.writeFileSync(docx, await download(`${doc}docx`, "the Doc's pictures"));

      const post = buildPost({ row, markdown, images: docxImages(docx) });
      if (post.problems.length) throw new Error(post.problems.join(", "));
      const postPath = path.join(POSTS_DIR, `${post.slug}.md`);
      if (fs.existsSync(postPath)) {
        console.log(`${label}: already on the site.`);
        continue;
      }

      fs.mkdirSync(IMAGES_DIR, { recursive: true });
      for (const f of post.files) fs.writeFileSync(path.join(IMAGES_DIR, f.name), f.data);
      fs.writeFileSync(postPath, post.content);
      setOutput("slug", post.slug);
      console.log(`${label}: written to ${postPath} with ${post.files.length} picture(s).`);
      return;
    } catch (err) {
      console.log(`::error title=Post not published::${label}: ${err.message}`);
      setOutput("held", "true");
    }
  }
  console.log("Nothing to publish.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((err) => {
    console.log(`::error title=Blog publisher stopped::${err.message}`);
    process.exit(1);
  });
}
