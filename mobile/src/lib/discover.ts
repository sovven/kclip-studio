// 发现：默认栏目的数据由 GitHub Actions 定时抓好（data/discover.json）；自己加的栏目和搜索用 YouTube Data API（填了 Key 才能现场搜）
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { askJSON } from "./ai";
import { BLOCK, CATEGORIES, NEWS, titleOk, rankCandidates, CANDIDATE_VERSION, type Category } from "./categories.js";
import { buzzPrompt, recommendPrompt } from "./prompts";
import { useSettings } from "./settings";

export type Video = { id: string; url: string; title: string; channel: string; views: number; duration: number | null; thumb: string; topic?: string; speech?: string; desc?: string; category?: string; pick?: Pick; publishedAt?: string; score?: number; zhTitle?: string; editorialReason?: string; editorialVerified?: boolean; referenceOnly?: boolean; trendMatched?: boolean; resurfacedAt?:string; resurfacedEvidence?:string; benchmarkFit?:number; storyKey?:string; metricSource?: string; sourceAt?: string; rights?: string; height?: number; width?: number };
export type Pick = { zh_title: string; summary: string; why: string; tags: string[]; cover_style: string; score: number };
export type Trend = { title: string; query: string; source: string; url: string; publishedAt?: string; observedAt?: string };
export type Data = { schema?: number; trends?: Trend[]; liveCount?: number; at: number; artists: { name: string; query: string; songs: string[] }[]; buzz: string[]; categories: { id: string; items: Video[] }[] };

type S = {
  custom: Category[];
  removed: string[]; // 删掉的默认栏目
  hidden: string[]; // 不感兴趣
  picks: { at: number; items: (Video & { pick: Pick })[] } | null;
  topics: { at: number; items: { zh: string; ko: string; why: string }[] } | null;
  liveCache: Record<string, { at: number; items: Video[] }>;
  set: (p: Partial<S>) => void;
};
export const useDiscover = create<S>()(persist((set) => ({ custom: [], removed: [], hidden: [], picks: null, topics: null, liveCache: {}, set: (p) => set(p) }), { name: "kclip-discover", version: 4, migrate: (old: any) => ({ ...old, liveCache: {}, picks: null, topics: null }) }));

export const allCategories = () => { const s = useDiscover.getState(); return [...CATEGORIES.filter((c) => !s.removed.includes(c.id)), ...s.custom]; };

let dataP: Promise<Data | null> | null = null;
const getJSON = (p: string) => fetch(p, { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
export function loadData(fresh = false) {
  if (!dataP || fresh) dataP = Promise.all([getJSON(`./data/discover.json?t=${Date.now()}`),getJSON("./data/seed.json")]).then(([data,seed]) => {
    if (!data && !seed) return null;
    const raw: Video[] = [...(data?.categories || []).flatMap((c: any) => c.items || []),...(seed?.items || [])];
    const categories = CATEGORIES.map(c => ({ id:c.id, items:rankCandidates(raw,c.id,{limit:32}).filter(v=>c.id!=="hot"||!v.referenceOnly) }));
    const trendMap=new Map<string,Trend>();
    for(const t of (data?.trends || []).concat(seed?.trends || [])) {
      const age=Date.now()-Date.parse(t.publishedAt||t.observedAt||"");
      if(t.query&&t.title&&/^https:\/\//.test(t.url)&&Number.isFinite(age)&&age>=-864e5&&age<=14*864e5&&!trendMap.has(t.query))trendMap.set(t.query,t);
    }
    const trends=[...trendMap.values()].slice(0,16);
    return {schema:CANDIDATE_VERSION,at:data?.schema===CANDIDATE_VERSION?data.at:(seed?.at||0),artists:[],buzz:trends.map(t=>t.title),trendCount:trends.length,trends,categories,liveCount:data?.liveCount||0};
  });
  return dataP;
}
const keep = (v: Video) => !BLOCK.test(v.title || "") && !NEWS.test(v.channel || "") && titleOk(v.title) && (v.duration == null || (v.duration >= 10 && v.duration <= 180));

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
  const j = await yt(`videos?part=snippet,statistics,contentDetails,status&id=${ids.join(",")}`);
  return (j.items || []).map((x: any) => ({
    id: x.id, url: `https://www.youtube.com/watch?v=${x.id}`, title: x.snippet?.title || "", channel: x.snippet?.channelTitle || "",
    views: +(x.statistics?.viewCount || 0), publishedAt: x.snippet?.publishedAt, sourceAt: new Date().toISOString(), rights: x.status?.license === "creativeCommon" ? "license-listed" : "unknown", duration: iso(x.contentDetails?.duration), thumb: `https://i.ytimg.com/vi/${x.id}/oardefault.jpg`,
    speech: x.snippet?.defaultAudioLanguage ? (x.snippet.defaultAudioLanguage.startsWith("ko") ? "ko" : "other") : undefined,
  }));
}
async function searchIds(q: string, order: "relevance" | "date" | "viewCount" = "relevance") {
  const after = new Date(Date.now() - 150 * 864e5).toISOString();
  const j = await yt(`search?part=id&type=video&videoDuration=short&maxResults=16&regionCode=KR&relevanceLanguage=ko&order=${order}&publishedAfter=${after}&q=${encodeURIComponent(q)}`);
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
  const lists = await Promise.allSettled(sources.slice(0, 5).map((s) => (/^https?:/.test(s) ? channelIds(s) : searchIds(s, "date"))));
  const err = lists.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
  const ids = [...new Set(lists.flatMap((r) => (r.status === "fulfilled" ? r.value : [])))];
  if (!ids.length && err) throw err.reason;
  const vids: Video[] = [];
  for (let i = 0; i < ids.length; i += 50) vids.push(...(await details(ids.slice(i, i + 50))));
  const items = rankCandidates(vids.filter(keep), "hot", { loose:cacheKey.startsWith("q:") || cacheKey.startsWith("cat:c"), limit:40 });
  useDiscover.setState((s) => ({ liveCache: { ...s.liveCache, [cacheKey]: { at: Date.now(), items } } }));
  return items;
}

export async function categoryItems(c: Category, fresh = false): Promise<{ items: Video[]; at: number; live: boolean; error?: string }> {
  const data = await loadData(fresh);
  const fromData = data?.categories.find(x => x.id === c.id)?.items || [];
  const hasKey = !!useSettings.getState().ytKey;
  if (fromData.length && !(fresh && hasKey)) return { items: fromData, at: data!.at, live: false };
  if (hasKey) {
    const srcs = c.kind === "hot" ? [...(data?.trends||[]).slice(0,2).map(t=>t.query+" shorts"), ...CATEGORIES.filter(x=>x.kind!=="hot").map(x=>x.q?.[0]).filter((x):x is string=>!!x).slice(0,3)] : [...(c.q || []), ...(c.ch || [])];
    try {
      const live=await liveSearch(srcs,`cat:${c.id}`,fresh);
      const items=rankCandidates([...live,...fromData],c.custom?"hot":c.id,{loose:!!c.custom,limit:36}).filter(v=>c.id!=="hot"||!v.referenceOnly);
      return {items,at:Date.now(),live:true};
    } catch(e){return {items:fromData,at:data?.at||0,live:false,error:String((e as Error).message)}}
  }
  if(fromData.length)return {items:fromData,at:data?.at||0,live:false};
  return {items:[],at:data?.at||0,live:false,error:c.custom?"自定义栏目需设置 YouTube API Key":"本栏目暂无经过时间和内容筛选的素材；宁缺毋滥。"};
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

// AI 精选基于通过规则的候选；原片内容无法从标题验证，AI 只提选题角度。
export async function aiPicks() {
  const data=await loadData(), st=useDiscover.getState();
  const all:Video[]=[...(data?.categories||[]).flatMap(c=>c.items),...Object.values(st.liveCache).flatMap(x=>x.items)];
  const pool=rankCandidates(all.filter(v=>!st.hidden.includes(v.id)&&!v.referenceOnly),"hot",{limit:40});
  if(!pool.length)throw new Error("暂无符合选题标准的候选，等待自动更新或设置 YouTube Key 后刷新");
  const list=pool.map((v,i)=>({id:i,title:v.title,channel:v.channel,views:v.views,duration:v.duration,topic:v.topic,desc:v.desc,publishedAt:v.publishedAt,reason:v.editorialReason}));
  let arr:any[]=[];
  try{const result=await askJSON<any[]>(recommendPrompt(list,(data?.trends||[]).map(t=>t.title),[]),{maxTokens:5000},"[");if(Array.isArray(result))arr=result}catch{}
  const seen=new Set<number>();
  const picks=arr.flatMap(p=>{
    const i=Number(p.id),v=pool[i];if(!Number.isInteger(i)||!v||seen.has(i))return [];seen.add(i);
    return [{...v,pick:{zh_title:String(p.zh_title||v.zhTitle||v.title),summary:String(p.summary||""),why:String(p.why||v.editorialReason||""),tags:Array.isArray(p.tags)?p.tags.map(String):[],cover_style:["band","poster","card","reels"].includes(p.cover_style)?p.cover_style:"band",score:Math.min(10,Math.max(0,+p.score||0))}}]
  });
  for(let i=0;i<pool.length&&picks.length<8;i++){if(seen.has(i))continue;const v=pool[i];picks.push({...v,pick:{zh_title:v.zhTitle||v.title,summary:"根据公开视频元数据选题，尚未确认全部台词。",why:v.editorialReason||"",tags:[],cover_style:"band",score:0}})}
  const items=picks.slice(0,8);useDiscover.setState({picks:{at:Date.now(),items}});return items;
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
