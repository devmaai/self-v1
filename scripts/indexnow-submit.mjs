// Submits every URL in the live sitemap to IndexNow (Bing, Yandex, Seznam, Naver and others).
// Run: node scripts/indexnow-submit.mjs
const HOST = "www.selfstorage.help";
const KEY = "e3253387bdd186eab158a1beae618fca";
const SITEMAP = `https://${HOST}/sitemap.xml`;

const res = await fetch(SITEMAP, { cache: "no-store" });
if (!res.ok) throw new Error(`Sitemap fetch failed: ${res.status}`);
const xml = await res.text();
const urls = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
if (!urls.length) throw new Error("No URLs found in sitemap");

const body = {
  host: HOST,
  key: KEY,
  keyLocation: `https://${HOST}/${KEY}.txt`,
  urlList: urls.slice(0, 10000),
};

const r = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(body),
});
console.log(`Submitted ${body.urlList.length} URLs to IndexNow: HTTP ${r.status}`);
if (r.status >= 400) {
  console.error(await r.text());
  process.exit(1);
}
