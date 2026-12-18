// 发现：默认栏目的数据由 GitHub Actions 定时抓好（data/discover.json）；自己加的栏目和搜索用 YouTube Data API（填了 Key 才能现场搜）
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { askJSON } from "./ai";
import { BLOCK, CATEGORIES, NEWS, titleOk, type Category } from "./categories.js";
import { buzzPrompt, recommendPrompt } from "./prompts";
import { useSettings } from "./settings";

export type Video = { id: string; url: string; title: string; channel: string; views: number; duration: number | null; thumb: string; topic?: string; speech?: string; desc?: string; category?: string; pick?: Pick };
export type Pick = { zh_title: string; summary: string; why: string; tags: string[]; cover_style: string; score: number };
export type Data = { at: number; artists: { name: string; query: string; songs: string[] }[]; buzz: string[]; categories: { id: string; items: Video[] }[] };

type S = {
  custom: Category[];
  removed: string[]; // 删掉的默认栏目
  hidden: string[]; // 不感兴趣
  picks: { at: number; items: (Video & { pick: Pick })[] } | null;
  topics: { at: number; items: { zh: string; ko: string; why: string }[] } | null;
  liveCache: Record<string, { at: number; items: Video[] }>;
  set: (p: Partial<S>) => void;
};
export const useDiscover = create<S>()(persist((set) => ({ custom: [], removed: [], hidden: [], picks: null, topics: null, liveCache: {}, set: (p) => set(p) }), { name: "kclip-discover" }));

export const allCategories = () => { const s = useDiscover.getState(); return [...CATEGORIES.filter((c) => !s.removed.includes(c.id)), ...s.custom]; };

let dataP: Promise<Data | null> | null = null;
export function loadData(fresh = false) {
  if (!dataP || fresh) dataP = fetch(`./data/discover.json?t=${fresh ? Date.now() : Math.floor(Date.now() / 600000)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return dataP;
}

const keep = (v: Video) => !BLOCK.test(v.title || "") && !NEWS.test(v.channel || "") && titleOk(v.title) && (v.duration == null || (v.duration >= 10 && v.duration <= 120));

// ---------- YouTube Data API（可选） ----------
const YT = "https://www.googleapis.com/youtube/v3";
const iso = (d: string) => { const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || ""); return m ? (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) : null; };
async function yt(pathq: string) {
  const key = useSettings.getState().ytKey;
  if (!key) throw new Error("NO_KEY");
  const r = await fetch(`${YT}/${pathq}&key=${encodeURIComponent(key)}`);
  const j = await r.json();
  if (!r.ok) throw new Error(/quota/i.test(j?.error?.message || "") ? "今天的 YouTube 搜索额度用完了，明天再试" : `YouTube 搜索失败：${j?.error?.message || r.status}`);
  return j;
}
async function details(ids: string[]): Promise<Video[]> {
  if (!ids.length) return [];
  const j = await yt(`videos?part=snippet,statistics,contentDetails&id=${ids.join(",")}`);
  return (j.items || []).map((x: any) => ({
    id: x.id, url: `https://www.youtube.com/shorts/${x.id}`, title: x.snippet?.title || "", channel: x.snippet?.channelTitle || "",
    views: +(x.statistics?.viewCount || 0), duration: iso(x.contentDetails?.duration), thumb: `https://i.ytimg.com/vi/${x.id}/oardefault.jpg`,
    speech: x.snippet?.defaultAudioLanguage ? (x.snippet.defaultAudioLanguage.startsWith("ko") ? "ko" : "other") : undefined,
  }));
}
async function searchIds(q: string, order: "relevance" | "date" | "viewCount" = "relevance") {
  const after = new Date(Date.now() - 30 * 864e5).toISOString();
  const j = await yt(`search?part=id&type=video&videoDuration=short&maxResults=25&regionCode=KR&relevanceLanguage=ko&order=${order}&publishedAfter=${after}&q=${encodeURIComponent(q)}`);
  return (j.items || []).map((x: any) => x.id?.videoId).filter(Boolean) as string[];
}
async function channelIds(url: string) {
  const handle = /youtube\.com\/(@[^/?#]+)/.exec(url)?.[1];
  const cid = /channel\/(UC[\w-]+)/.exec(url)?.[1];
  const ch = await yt(`channels?part=contentDetails&${handle ? `forHandle=${encodeURIComponent(handle)}` : `id=${cid}`}`);
  const up = ch.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!up) return [];
  const pl = await yt(`playlistItems?part=contentDetails&maxResults=20&playlistId=${up}`);
  return (pl.items || []).map((x: any) => x.contentDetails?.videoId).filter(Boolean) as string[];
}
export async function liveSearch(sources: string[], cacheKey: string, fresh = false): Promise<Video[]> {
  const st = useDiscover.getState();
  const hit = st.liveCache[cacheKey];
  if (hit && !fresh && Date.now() - hit.at < 3 * 3600e3) return hit.items;
  const lists = await Promise.allSettled(sources.slice(0, 8).map((s) => (/^https?:/.test(s) ? channelIds(s) : searchIds(s))));
  const err = lists.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
  const ids = [...new Set(lists.flatMap((r) => (r.status === "fulfilled" ? r.value : [])))];
  if (!ids.length && err) throw err.reason;
  const vids: Video[] = [];
  for (let i = 0; i < ids.length; i += 50) vids.push(...(await details(ids.slice(i, i + 50))));
  const items = vids.filter(keep).filter((v) => v.speech !== "other").sort((a, b) => b.views - a.views).slice(0, 40);
  useDiscover.setState((s) => ({ liveCache: { ...s.liveCache, [cacheKey]: { at: Date.now(), items } } }));
  return items;
}

export async function categoryItems(c: Category, fresh = false): Promise<{ items: Video[]; at: number; live: boolean; error?: string }> {
  const data = await loadData(fresh);
  const fromData = data?.categories.find((x) => x.id === c.id);
  const hasKey = !!useSettings.getState().ytKey;
  if (fromData && !(fresh && hasKey)) return { items: fromData.items.filter(keep), at: data!.at, live: false };
  if (hasKey) {
    const srcs = c.kind === "hot" ? (data?.artists || []).slice(0, 6).map((a) => `${a.query} 예능`) : [...(c.q || []), ...(c.ch || [])];
    try { return { items: await liveSearch(srcs, `cat:${c.id}`, fresh), at: Date.now(), live: true }; }
    catch (e) { return { items: fromData?.items || [], at: data?.at || 0, live: false, error: String((e as Error).message) }; }
  }
  return { items: [], at: data?.at || 0, live: false, error: c.custom ? "自己加的栏目要现场搜索：到「设置」填一个免费的 YouTube Data API Key" : "推荐列表还没开始自动更新，刷新也不会有。可以先去「制作」用手机里的视频" };
}

export async function search(q: string) {
  if (!useSettings.getState().ytKey) throw new Error("NO_KEY");
  return liveSearch([q.includes("shorts") ? q : `${q} shorts`], `q:${q}`);
}

// 贴链接：读标题和频道（不下载）
export async function resolveLink(url: string): Promise<Partial<Video>> {
  if (!/^https?:\/\/\S+$/.test(url)) throw new Error("这不像一个视频链接");
  const id = /(?:shorts\/|v=|youtu\.be\/|embed\/)([\w-]{11})/.exec(url)?.[1];
  if (id && useSettings.getState().ytKey) { const [v] = await details([id]).catch(() => []); if (v) return v; }
  try {
    const r = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`);
    const j = await r.json();
    if (j.title) return { id: id || url, url, title: j.title, channel: j.author_name || "", thumb: id ? `https://i.ytimg.com/vi/${id}/oardefault.jpg` : j.thumbnail_url || "" };
  } catch {}
  return { id: id || url, url, title: "", channel: "", thumb: id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "" };
}

// AI 精选：从所有候选里挑 8 条
export async function aiPicks() {
  const data = await loadData();
  const st = useDiscover.getState();
  const pool: Video[] = [];
  const seen = new Set(st.hidden);
  for (const c of data?.categories || []) for (const v of c.items) if (!seen.has(v.id) && keep(v)) { seen.add(v.id); pool.push({ ...v, category: c.id }); }
  for (const [k, v] of Object.entries(st.liveCache)) if (k.startsWith("cat:")) for (const x of v.items) if (!seen.has(x.id)) { seen.add(x.id); pool.push(x); }
  if (!pool.length) throw new Error("还没有候选视频：等栏目数据生成，或在设置里填 YouTube Key 后刷新");
  const list = pool.sort((a, b) => b.views - a.views).slice(0, 80).map((v, i) => ({ id: i, title: v.title, channel: v.channel, views: v.views, duration: v.duration, topic: v.topic, desc: v.desc }));
  const arr = await askJSON<any[]>(recommendPrompt(list, (st.topics?.items || []).map((t) => t.zh), (data?.artists || []).slice(0, 15).map((a) => a.name)), { maxTokens: 6000 }, "[");
  const items = (Array.isArray(arr) ? arr : []).map((p) => { const v = pool.sort((a, b) => b.views - a.views)[+p.id]; return v ? { ...v, pick: { zh_title: String(p.zh_title || ""), summary: String(p.summary || ""), why: String(p.why || ""), tags: Array.isArray(p.tags) ? p.tags.map(String) : [], cover_style: String(p.cover_style || "band"), score: +p.score || 0 } } : null; }).filter(Boolean).slice(0, 8) as (Video & { pick: Pick })[];
  useDiscover.setState({ picks: { at: Date.now(), items } });
  return items;
}

// 韩网热议：theqoo 热帖 → AI 挑话题
export async function buzzTopics(fresh = false) {
  const st = useDiscover.getState();
  const data = await loadData();
  if (st.topics && !fresh && data && st.topics.at > data.at) return st.topics.items;
  if (!data?.buzz?.length) return [];
  const arr = await askJSON<any[]>(buzzPrompt(data.buzz), { fast: true, maxTokens: 3000 }, "[");
  const items = (Array.isArray(arr) ? arr : []).map((t) => ({ zh: String(t.zh || ""), ko: String(t.ko || ""), why: String(t.why || "") })).filter((t) => t.zh && t.ko);
  useDiscover.setState({ topics: { at: Date.now(), items } });
  return items;
}

export const ytSearchUrl = (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=EgQQARgB`;
export const fmtViews = (n: number) => (n >= 1e8 ? `${(n / 1e8).toFixed(1)}亿` : n >= 1e4 ? `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}万` : String(n || 0));
