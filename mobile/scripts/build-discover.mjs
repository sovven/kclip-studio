// 在 GitHub Actions 上跑（那里有 yt-dlp 和完整网络）：按栏目抓韩国短视频候选 + Melon 音源榜 + theqoo 热帖标题，
// 写成 public/data/discover.json，手机版「发现」页直接读。规则和电脑版 server.mjs 一样。
import { execFile } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { CATEGORIES, BLOCK, NEWS, titleOk } from "../src/lib/categories.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
const OUT = process.argv[2] || "public/data/discover.json";
const run = (args, timeout = 120000) => new Promise((res, rej) => execFile("yt-dlp", args, { maxBuffer: 64 << 20, timeout }, (e, out, err) => (e ? rej(new Error(String(err || e.message).slice(-300))) : res(out))));
const shortUrl = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgQQARgB`;
const dateUrl = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=CAISBBABGAE%3D`;

async function ytList(url, n) {
  const pl = JSON.parse(await run(["--flat-playlist", "-J", "--playlist-items", `1-${n}`, url]));
  return (pl.entries || []).map((e) => ({
    id: e.id,
    url: e.url?.startsWith("http") ? e.url : `https://www.youtube.com/watch?v=${e.id}`,
    title: e.title || "",
    channel: e.channel || e.uploader || pl.channel || pl.uploader || "",
    views: e.view_count || 0,
    duration: e.duration ?? null,
    thumb: (e.thumbnails || []).filter((t) => t.height > t.width).sort((a, b) => b.height - a.height)[0]?.url || `https://i.ytimg.com/vi/${e.id}/oardefault.jpg`,
  }));
}

let cooldown = false;
async function speechOf(v) {
  if (cooldown) return null;
  try {
    const j = JSON.parse(await run(["-J", "--skip-download", "--no-playlist", v.url], 60000));
    const ac = Object.keys(j.automatic_captions || {});
    const orig = (ac.find((k) => k.endsWith("-orig")) || "").replace("-orig", "");
    return { speech: orig === "ko" ? "ko" : orig ? "other" : "none", duration: j.duration ?? v.duration, desc: (j.description || "").replace(/\s+/g, " ").slice(0, 160) };
  } catch (e) {
    if (/not a bot|Sign in to confirm/i.test(e.message)) { cooldown = true; console.warn("YouTube 要人机验证，后面的视频不查详情"); }
    return null;
  }
}

const keep = (v) => !BLOCK.test(v.title || "") && !NEWS.test(v.channel || "");
async function enrich(items, limit = 16) {
  const top = items.filter((v) => titleOk(v.title)).slice(0, 40);
  const look = top.slice(0, limit);
  const meta = new Map();
  for (let i = 0; i < look.length; i += 4) await Promise.all(look.slice(i, i + 4).map(async (v) => meta.set(v.id, await speechOf(v))));
  return top
    .map((v) => (meta.get(v.id) ? { ...v, ...meta.get(v.id) } : v))
    .filter((v) => !v.speech || v.speech === "ko")
    .sort((a, b) => (b.speech === "ko") - (a.speech === "ko") || b.views - a.views);
}

const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&#039;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
async function melon() {
  const html = await (await fetch("https://www.melon.com/chart/index.htm", { headers: { "user-agent": UA } })).text();
  const rows = html.split(/<tr class="lst(?:50|100)"/).slice(1, 51);
  const score = new Map();
  rows.forEach((r, i) => {
    const song = decode((r.match(/rank01">[\s\S]*?<a[^>]*>([^<]+)<\/a>/) || [])[1] || "");
    const artists = [...new Set([...((((r.match(/rank02">([\s\S]*?)<\/div>/) || [])[1]) || "").matchAll(/<a[^>]*>([^<]+)<\/a>/g))].map((m) => decode(m[1])))];
    for (const a of artists) {
      const cur = score.get(a) || { name: a, score: 0, songs: [] };
      cur.score += 50 - i;
      if (cur.songs.length < 2) cur.songs.push(song);
      score.set(a, cur);
    }
  });
  return [...score.values()].sort((a, b) => b.score - a.score).map((a) => ({ name: a.name, songs: a.songs, query: (a.name.match(/\(([^)]*[\uAC00-\uD7A3][^)]*)\)/) || [])[1] || a.name.replace(/\s*\(.*\)/, "") }));
}
async function theqoo() {
  const html = await (await fetch("https://theqoo.net/hot", { headers: { "user-agent": UA } })).text();
  return [...new Set([...html.matchAll(/href="\/hot\/\d+"[^>]*>([^<]{4,120})/g)].map((m) => decode(m[1])))].filter((t) => !BLOCK.test(t)).slice(0, 50);
}

async function build(c, artists) {
  let sources;
  if (c.kind === "hot") sources = artists.slice(0, 8).map((a) => ({ url: dateUrl(`${a.query} 예능`), n: 12, topic: a.name.replace(/\s*\(.*\)/, ""), must: [a.query, a.name.replace(/\s*\(.*\)/, "")] }));
  else sources = [...(c.q || []).map((q) => ({ url: shortUrl(q), n: 20 })), ...(c.ch || []).map((u) => ({ url: u, n: 12 }))];
  const lists = await Promise.allSettled(sources.map(async (s) => (await ytList(s.url, s.n))
    .filter((v) => !s.must || s.must.some((n) => n && `${v.title} ${v.channel}`.toLowerCase().includes(n.toLowerCase())))
    .map((v) => (s.topic ? { ...v, topic: s.topic } : v))));
  lists.filter((r) => r.status === "rejected").slice(0, 2).forEach((r) => console.warn(c.label, String(r.reason?.message).slice(0, 160)));
  const seen = new Set();
  const items = lists.flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((v) => v.id && !seen.has(v.id) && seen.add(v.id))
    .filter((v) => v.duration == null || (v.duration >= 10 && v.duration <= 120))
    .filter(keep)
    .sort((a, b) => b.views - a.views);
  return (await enrich(items)).slice(0, 40);
}

const [artists, buzz] = await Promise.all([melon().catch((e) => (console.warn("Melon", e.message), [])), theqoo().catch((e) => (console.warn("theqoo", e.message), []))]);
const PREV = process.argv[3];
let prev = null;
try { if (PREV && existsSync(PREV)) prev = JSON.parse(readFileSync(PREV, "utf8")); } catch {}
if (!artists.length && prev?.artists?.length) artists.push(...prev.artists);
const categories = [];
for (const c of CATEGORIES) {
  const items = await build(c, artists).catch((e) => (console.warn(c.label, e.message), []));
  console.log(`${c.label}: ${items.length}`);
  categories.push({ id: c.id, items });
}
// 这次没抓到的栏目（YouTube 偶尔限流）沿用上一次的数据，避免页面突然变空
if (prev) {
  for (const c of categories) {
    const old = prev.categories?.find((x) => x.id === c.id);
    if (!c.items.length && old?.items?.length) { c.items = old.items; console.log(`${c.id}: 沿用上次 ${old.items.length} 条`); }
  }
  if (!buzz.length && prev.buzz?.length) buzz.push(...prev.buzz);
}
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ at: Date.now(), artists: artists.slice(0, 20), buzz, categories }));
console.log("写好", OUT, categories.reduce((n, c) => n + c.items.length, 0), "条");
