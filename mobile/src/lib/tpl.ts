// 模板「韩语快问快答」：输入单词 → AI 填内容（可联网校对） → 配图（免费 AI 生图 / 手机相册 / 图库） → 配音 → 分轨工程 → 导出进作品库
import { create } from "zustand";
import { ask, askJSON, askRaw, ttsOpenAI, ttsGemini, geminiRoute } from "./ai";
import { blobGet, blobSet, blobUrl, dropUrl, kvGet, kvSet, newId } from "./db";
import { audioCtx, decodeAudio, extOf, keepAwake, pickRecorderType, canvasBlob } from "./media";
import { useJobs, newJob } from "./jobs";
import { audioCreds, useSettings } from "./settings";
import { KO, ZH } from "./text";

export const QUESTIONS = ["이게 뭐예요?", "뭐 하고 있어요?", "무슨 운동하세요?", "여기가 어디예요?"];
const STYLE = { bg: "#BBD0C9", ink: "#1E3D2C", count: "#5F706A" };
const T = { period: 5.3, questionAt: 0.1, tickAt: 1.2, digits: [1.6, 2.4, 3.2], answerAt: 4.35 };
const WIPE = 0.25;

export type TrackKind = "text" | "media" | "audio";
export type Track = { id: string; name: string; kind: TrackKind; hidden?: boolean; muted?: boolean };
export type Clip = { id: string; track: string; kind: TrackKind; start: number; dur: number; item?: string; text?: string; x?: number; y?: number; size?: number; color?: string; weight?: number; label?: boolean; maxW?: number; anim?: "wipe"; src?: string; w?: number; h?: number; fit?: "cover" | "contain"; offset?: number; volume?: number; name?: string };
export type Item = { id: string; ko: string; zh: string; en?: string; prompt?: string; promptZh?: string; verified?: boolean; source?: string; alternatives?: string[]; note?: string; koDraft?: string; image?: string; voice?: string; voiceDur?: number };
export type Project = { id: string; name: string; status: "building" | "ready" | "failed"; stage?: string; error?: string; warnings?: string[]; w: number; h: number; fps: number; bg: string; voice: string; title: string[]; question: string; footnote: string; tracks: Track[]; clips: Clip[]; caption: string; items: Item[]; jobId?: string; updatedAt: number };

type S = { list: Project[]; loaded: boolean; load: () => Promise<void>; save: (p: Project) => void; remove: (id: string) => void };
export const useTpl = create<S>()((set, get) => ({
  list: [], loaded: false,
  load: async () => { if (get().loaded) return; const l = ((await kvGet<Project[]>("tpl")) || []).map((p) => (p.status === "building" ? { ...p, status: "failed" as const, error: "上次没做完（页面被关掉了）" } : p)); set({ list: l, loaded: true }); },
  save: (p) => { set((s) => ({ list: s.list.some((x) => x.id === p.id) ? s.list.map((x) => (x.id === p.id ? { ...p, updatedAt: Date.now() } : x)) : [{ ...p, updatedAt: Date.now() }, ...s.list] })); kvSet("tpl", get().list).catch(() => {}); },
  remove: (id) => { set((s) => ({ list: s.list.filter((x) => x.id !== id) })); kvSet("tpl", get().list).catch(() => {}); },
}));
export const getTpl = (id: string) => useTpl.getState().list.find((p) => p.id === id);

// 素材统一存 IndexedDB，键名 "asset:xxx"
export const assetUrl = (k?: string) => blobUrl(k);
async function putAsset(b: Blob) { const k = `asset:${newId()}`; await blobSet(k, b); return k; }

// ---------- AI 填内容 ----------
const parseLines = (raw: string) => String(raw || "").split(/[\n,，、]+/).map((s) => s.trim()).filter(Boolean).slice(0, 12);
async function aiFill(lines: string[], question?: string) {
  const data = await askJSON<any>(`你在帮小红书账号做"韩语快问快答"短视频。用户输入了下面这些词（可能是中文、韩文，或者一个主题，比如"5个厨房用品"）：
${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}

输出这条视频的内容。如果输入是一个主题，就挑 5 个最常用、适合用一张图表达的词；否则按输入逐条输出，不增不减。
- ko：韩国人日常实际使用的韩语单词（不要拼音、不要括号）
- zh：简体中文词，尽量短
- en：英文名词，用来搜图
- prompt：英文的一句生图描述，主体明确，必须符合日常生活逻辑：画这个东西在现实中真实的样子和合理的摆放（比如蔬菜放在案板或木桌上、插头插在插座上；动作词要画出手正在做这个动作），不要奇怪、夸张或不合常理的组合
- promptZh：同样内容的中文生图提示词，给即梦用，格式："<主体和合理场景>，写实摄影，自然光影，干净背景，符合日常生活逻辑，4:3 横图，不要文字和水印"
- title：两行标题。第一行固定"韩语快问快答"；第二行总结这组词，比如"这些蔬菜你都知道吗?"，不超过 12 个字
- question：韩语提问。物品用"이게 뭐예요?"，动作用"뭐 하고 있어요?"，运动用"무슨 운동하세요?"${question ? `；这次用户指定用"${question}"` : ""}
- caption：小红书正文，80-150 字，口语化、带少量 emoji，最后一行 4-6 个话题标签

只输出 JSON，不要其他文字，字符串里不要用英文双引号：
{"title":["韩语快问快答","第二行"],"question":"이게 뭐예요?","items":[{"ko":"","zh":"","en":"","prompt":"","promptZh":""}],"caption":""}`, { fast: true, maxTokens: 4000 });
  if (!Array.isArray(data.items) || !data.items.length || data.items.some((x: any) => !x.ko || !x.zh)) throw new Error("AI 返回的内容不完整");
  return data;
}
export const manualReady = (words: string) => !!manualFill(parseLines(words));
function manualFill(lines: string[], question?: string) {
  const items = lines.map((l) => {
    const ko = (l.match(/[가-힣][가-힣\s]*/) || [""])[0].trim();
    const zh = l.replace(/[가-힣]/g, "").replace(/[\s/|:：-]+/g, " ").trim();
    return { ko, zh, en: zh, prompt: zh, promptZh: `${zh}，写实摄影，自然光影，干净背景，符合日常生活逻辑，4:3 横图，不要文字和水印` };
  });
  if (items.some((x) => !x.ko || !x.zh)) return null;
  return { title: ["韩语快问快答", "这些词你都知道吗?"], question: question || QUESTIONS[0], items, caption: "" };
}

// 选词：AI 出 30 个候选（避开做过的）
export async function suggestWords(topic: string) {
  const used = [...new Set(useTpl.getState().list.flatMap((p) => p.items.map((i) => i.zh)))].slice(0, 300);
  const arr = await askJSON<any[]>(`你在帮小红书账号"韩语快问快答"选词：观众看一张图，猜这个东西的韩语怎么说。
主题：${topic || "随机：从家里、街上、店里、学校、公司等不同场景各挑一些"}

列出 30 个词。逐条自查，不符合就换掉：
1. ${topic ? "每个词都必须是这个主题的场景里真实常见的东西。在别的地方更常见的不要（比如主题是浴室，就不要裤子、手表、圆珠笔）。" : "各场景混合，不要集中在一个场景。"}
2. 难度：天天见、一看图就认识，但多数韩语学习者说不出来。好的例子：粘毛器、美妆蛋、保鲜袋、门把手、搓澡巾、指甲刀、晾衣架、插线板、防滑垫、牙线。
3. 不要初级课本就会的词。坏的例子：镜子、毛巾、牙膏、袜子、雨伞、剪刀、钥匙、杯子、苹果、手机。
4. 必须是具体、能拍成一张照片看懂的东西；不要专业术语、品牌名、抽象概念、家电型号。
5. ko 用韩国人日常实际说的词，不要生造，不确定的词就换一个；zh 用简体中文，尽量短。
6. 不要用这些已经做过的词：${used.join("、") || "（无）"}

只输出 JSON 数组，不要其他文字：[{"zh":"","ko":""}]`, { maxTokens: 3000 }, "[");
  const seen = new Set(used);
  return (Array.isArray(arr) ? arr : []).filter((x) => x?.zh && x?.ko && !seen.has(x.zh) && seen.add(x.zh)).map((x) => ({ zh: String(x.zh).trim(), ko: String(x.ko).trim() }));
}

// 韩网校对：让 AI 联网搜韩语网页；来源必须真的出现在搜索结果里才算确认
const verifiedCache: Record<string, Partial<Item>> = JSON.parse(localStorage.getItem("kclip-verified") || "{}");
export async function verifyWord(it: Item): Promise<Partial<Item>> {
  if (verifiedCache[it.zh]) return verifiedCache[it.zh];
  const { text, evidence } = await askRaw(`你是韩国母语者，在给韩语学习视频校对单词。图片内容是：${it.zh}（${it.en || it.zh}）。现在配的韩语是：${it.ko}

用联网搜索搜韩语网页确认，查询词用韩语。优先看 쿠팡、네이버 쇼핑、네이버 블로그、나무위키、다이소몰 这类韩国人真实在用的地方。
判断标准：韩国人在生活里指着这个东西实际会怎么说，要自然、不要翻译腔、不要中文直译、不要只在词典里出现的说法。现在的词如果指的是别的东西，或者有更常用的叫法，就换掉。

规则：
- ko 只写一个最自然的词，不带括号和解释
- source 必须是这次搜索结果里真实出现的韩语网页地址，不要编造
- 没有搜到足够依据时 verified 写 false
- note 用一句中文说明依据或改动原因

最后只输出 JSON，不要其他文字：{"ko":"","verified":true,"source":"https://...","alternatives":[],"note":""}`, { web: true, fast: true, maxTokens: 3000 });
  const r = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  const ko = String(r.ko || "").replace(/[(（].*$/, "").trim();
  if (!ko) throw new Error("校对结果是空的");
  const source = String(r.source || "");
  let inResults = false;
  try { const u = new URL(source); inResults = evidence.includes(u.hostname); } catch {}
  const out = { koDraft: it.ko, ko, verified: r.verified === true && inResults, source: inResults ? source : "", alternatives: Array.isArray(r.alternatives) ? r.alternatives.map(String).slice(0, 4) : [], note: String(r.note || "").slice(0, 120) };
  if (out.verified) { verifiedCache[it.zh] = out; localStorage.setItem("kclip-verified", JSON.stringify(verifiedCache)); }
  return out;
}

// ---------- 配图 ----------
const imagePrompt = (it: Item) => `${it.prompt || it.en || it.zh}. True-to-life everyday photo: correct real-world shape, size, count and use, physically plausible, placed where it would really be in daily life, nothing surreal or distorted, correct anatomy if hands appear. Soft natural daylight, gentle soft shadow, clean uncluttered bright background, subject centered and fully visible, no window visible, landscape 4:3. No text, no watermark, no logo.`;
const FLUX = "https://black-forest-labs-flux-1-schnell.hf.space/gradio_api";
async function genFlux(it: Item): Promise<Blob> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 2500));
    try {
      const start = await fetch(`${FLUX}/call/infer`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ data: [imagePrompt(it), Math.floor(Math.random() * 1e9), false, 1024, 768, 4] }) });
      if (!start.ok) throw new Error(`生图服务 ${start.status}`);
      const { event_id } = await start.json();
      const text = await (await fetch(`${FLUX}/call/infer/${event_id}`)).text();
      const url = /event: complete\s+data: .*?"url": ?"([^"]+)"/s.exec(text)?.[1];
      if (!url) throw new Error("生图服务暂时忙");
      const img = await fetch(url);
      const b = await img.blob();
      if (!img.ok || b.size < 2000) throw new Error("生图结果下载失败");
      return b;
    } catch (e) { last = e; }
  }
  throw last;
}
async function genOpenAI(it: Item): Promise<Blob> {
  const s = useSettings.getState();
  const r = s.routes.find((x) => x.provider === "openai" && x.apiKey);
  const key = s.audioKey || r?.apiKey;
  if (!key) throw new Error("没有 OpenAI Key");
  const base = (s.audioKey ? s.audioBase : r?.baseUrl) || "https://api.openai.com/v1";
  const res = await fetch(`${base.replace(/\/+$/, "")}/images/generations`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ model: "gpt-image-1", prompt: imagePrompt(it), size: "1536x1024", quality: "low", n: 1 }) });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || `生图失败 ${res.status}`);
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error("生图没有返回图片");
  return new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" });
}
// AI 画插画（SVG）：所有线路都能用，包括 Claude 会员版
async function genSvg(it: Item): Promise<Blob> {
  const svg = await ask(`画一张扁平风格的彩色插画（SVG），主题：${it.zh}（韩语 ${it.ko}）。${it.promptZh || ""}
要求：viewBox="0 0 960 640"，主体清楚、居中、占画面 70%，像儿童绘本或贴纸那样好认；背景纯白或很浅的单色；不要任何文字、字母、数字；只用 path/circle/rect/ellipse/polygon 和渐变；整个文件不超过 12000 字符。
只输出 SVG 代码，从 <svg 开始到 </svg> 结束。`, { maxTokens: 8000 });
  const a = svg.indexOf("<svg"), z = svg.lastIndexOf("</svg>");
  if (a < 0 || z < a) throw new Error("AI 没画出来");
  const code = svg.slice(a, z + 6).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+="[^"]*"/gi, "").replace(/(href|xlink:href)="(?!#)[^"]*"/gi, "");
  const url = URL.createObjectURL(new Blob([code], { type: "image/svg+xml" }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const cv = document.createElement("canvas"); cv.width = 1440; cv.height = 960;
    const ctx = cv.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("出图失败"))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}
export type ImageSource = "flux" | "openai" | "svg" | "manual";
export async function makeImage(it: Item, source: Exclude<ImageSource, "manual">) {
  const b = source === "openai" ? await genOpenAI(it) : source === "svg" ? await genSvg(it) : await genFlux(it);
  return putAsset(b);
}
export async function imageFromFile(f: File) { return putAsset(f); }

// 维基共享资源：免 Key，只留公有领域/CC0（可以商用），给用户手动挑
export async function searchPhotos(q: string) {
  const url = `https://commons.wikimedia.org/w/api.php?origin=*&action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=30&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`图库搜索失败 ${r.status}`);
  const pages: any[] = Object.values((await r.json()).query?.pages || {}).sort((a: any, b: any) => a.index - b.index);
  return pages.map((p) => { const i = p.imageinfo?.[0] || {}; return { title: String(p.title || "").replace(/^File:/, ""), url: i.thumburl || i.url, width: i.width, height: i.height, license: i.extmetadata?.LicenseShortName?.value || "" }; })
    .filter((x) => x.url && x.width >= 500 && x.width / x.height > 0.8 && x.width / x.height < 2.2 && !/\.(svg|tiff?|pdf|djvu)/i.test(x.title) && /^(public domain|pd|cc0)/i.test(x.license)).slice(0, 12);
}
export async function imageFromUrl(url: string) { const r = await fetch(url); if (!r.ok) throw new Error("图片下载失败"); return putAsset(await r.blob()); }

// ---------- 配音 ----------
async function trimSilence(b: Blob): Promise<{ blob: Blob; dur: number }> {
  const ab = await decodeAudio(b);
  const d = ab.getChannelData(0);
  const th = 0.0035; // 约 -50dB
  let a = 0, z = d.length - 1;
  while (a < d.length && Math.abs(d[a]) < th) a++;
  while (z > a && Math.abs(d[z]) < th) z--;
  const len = Math.max(1, z - a + 1);
  const out = new OfflineAudioContext(1, len, ab.sampleRate);
  const s = out.createBufferSource(); s.buffer = ab; s.connect(out.destination); s.start(0, a / ab.sampleRate, len / ab.sampleRate);
  const r = await out.startRendering();
  return { blob: wav(r.getChannelData(0), r.sampleRate), dur: r.duration };
}
function wav(samples: Float32Array, rate: number) {
  const buf = new ArrayBuffer(44 + samples.length * 2); const dv = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, samples.length * 2, true);
  let o = 44; for (let i = 0; i < samples.length; i++, o += 2) { const s = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}
export function voiceEngine(): "gemini" | "openai" | null {
  const m = useSettings.getState().voice;
  if (m === "none") return null;
  if (m === "gemini" || (m === "auto" && geminiRoute())) return geminiRoute() ? "gemini" : null;
  return audioCreds() ? "openai" : m === "auto" && geminiRoute() ? "gemini" : null;
}
export async function makeVoice(text: string, voice: string) {
  const eng = voiceEngine();
  if (!eng) throw new Error("配音要 Gemini 或 OpenAI 的 Key：到「设置」里添加，或在编辑页上传自己录的音频");
  const raw = eng === "gemini" ? await ttsGemini(text, voice) : await ttsOpenAI(text, voice);
  const { blob, dur } = await trimSilence(raw);
  return { src: await putAsset(blob), dur };
}
export async function voiceFromRecording(b: Blob) { const { blob, dur } = await trimSilence(b); return { src: await putAsset(blob), dur }; }
let tickKey: Promise<{ src: string; dur: number }> | null = null;
function ensureTick() {
  if (!tickKey) tickKey = (async () => {
    const rate = 44100, dur = 2.68, n = Math.round(rate * dur);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / rate; s[i] = 0.25 * Math.sin(2 * Math.PI * 1800 * t) * Math.exp(-60 * (t % 0.2)); }
    const k = "asset:tick";
    if (!(await blobGet(k))) await blobSet(k, wav(s, rate));
    return { src: k, dur };
  })();
  return tickKey;
}

// ---------- 时间线 ----------
function buildTimeline(p: Project, tick: { src: string; dur: number } | null, qVoice: { src: string; dur: number } | null) {
  const tracks: Track[] = [
    { id: "title", name: "标题", kind: "text" }, { id: "question", name: "问题", kind: "text" }, { id: "ko", name: "韩语", kind: "text" }, { id: "zh", name: "中文", kind: "text" },
    { id: "count", name: "倒计时", kind: "text" }, { id: "note", name: "提示", kind: "text" }, { id: "media", name: "配图", kind: "media" },
    { id: "voice", name: "配音", kind: "audio" }, { id: "sfx", name: "音效", kind: "audio" },
  ];
  const old = new Map(p.tracks.map((t) => [t.id, t]));
  const clips: Clip[] = [];
  const text = (track: string, start: number, dur: number, props: Partial<Clip>) => clips.push({ id: newId("c"), track, kind: "text", start, dur, x: 540, color: STYLE.ink, weight: 500, ...props });
  let t = 0;
  p.items.forEach((it) => {
    const period = Math.max(T.period, T.answerAt + (it.voiceDur || 0) + 0.2);
    clips.push({ id: newId("c"), track: "media", kind: "media", start: t, dur: period, src: it.image || "", x: 155, y: 668, w: 770, h: 585, fit: "cover", item: it.id });
    if (qVoice) clips.push({ id: newId("c"), track: "voice", kind: "audio", start: t + T.questionAt, dur: qVoice.dur, src: qVoice.src, volume: 0.75, offset: 0, name: p.question });
    if (tick) clips.push({ id: newId("c"), track: "sfx", kind: "audio", start: t + T.tickAt, dur: tick.dur, src: tick.src, volume: 1, offset: 0, name: "倒计时" });
    ["3", "2", "1"].forEach((d, i) => { const end = i < 2 ? T.digits[i + 1] : T.answerAt; text("count", t + T.digits[i], end - T.digits[i], { text: d, y: 1425, size: 280, weight: 900, color: STYLE.count, anim: "wipe" }); });
    text("ko", t + T.answerAt, period - T.answerAt, { text: it.ko, y: 1365, size: 125, maxW: 1000, item: it.id });
    text("zh", t + T.answerAt, period - T.answerAt, { text: it.zh, y: 1515, size: 100, maxW: 1000, item: it.id });
    if (it.voice) clips.push({ id: newId("c"), track: "voice", kind: "audio", start: t + T.answerAt, dur: it.voiceDur || 1, src: it.voice, volume: 1, offset: 0, name: it.ko, item: it.id });
    t += period;
  });
  text("title", 0, t, { text: p.title.join("\n"), y: 300, size: 96, label: true, maxW: 1000 });
  text("question", 0, t, { text: p.question, y: 582, size: 130, maxW: 1000 });
  if (p.footnote) text("note", 0, t, { text: p.footnote, y: 1777, size: 32 });
  return { tracks: tracks.map((x) => ({ ...x, hidden: old.get(x.id)?.hidden, muted: old.get(x.id)?.muted })), clips };
}
// 改了文字/图片/配音后重新排时间线（保留背景色、轨道开关）
export async function relayout(p: Project) {
  const qVoice = p.voice !== "none" && voiceEngine() ? await questionVoice(p).catch(() => null) : null;
  const tl = buildTimeline(p, await ensureTick(), qVoice);
  return { ...p, ...tl };
}
const qCache = new Map<string, { src: string; dur: number }>();
async function questionVoice(p: Project) {
  const k = `${p.voice}|${p.question}`;
  if (!qCache.has(k)) qCache.set(k, await makeVoice(p.question, p.voice));
  return qCache.get(k)!;
}

export type BuildInput = { words: string; title?: string[]; question?: string; voice: string; imageSource: ImageSource; verify: boolean };
export async function buildProject(input: BuildInput) {
  const id = newId("t");
  let p: Project = { id, name: "快问快答", status: "building", stage: "AI 填内容", warnings: [], w: 1080, h: 1920, fps: 30, bg: STYLE.bg, voice: input.voice, title: [], question: input.question || QUESTIONS[0], footnote: "", tracks: [], clips: [], caption: "", items: [], updatedAt: Date.now() };
  const save = (x: Partial<Project>) => { p = { ...p, ...x }; useTpl.getState().save(p); };
  save({});
  (async () => {
    try {
      const lines = parseLines(input.words);
      if (!lines.length) throw new Error("先输入单词或主题");
      let fill: any;
      try { fill = await aiFill(lines, input.question); }
      catch (e) {
        fill = manualFill(lines, input.question);
        if (!fill) throw new Error(`AI 填内容失败：${(e as Error).message}。可以按「감자 土豆」的格式把韩语和中文都写上再试。`);
        p.warnings!.push("AI 没连上，已按你写的韩语和中文制作。");
      }
      const title = input.title?.filter((x) => x?.trim()).length ? input.title.filter((x) => x?.trim()) : fill.title;
      const items: Item[] = fill.items.map((x: any) => ({ ...x, id: newId("i") }));
      save({ title, question: input.question || fill.question || QUESTIONS[0], name: title[title.length - 1] || "快问快答", caption: fill.caption || "", items });
      if (input.verify) {
        let n = 0;
        for (const it of items) {
          save({ stage: `联网校对韩语 ${++n}/${items.length}` });
          try { Object.assign(it, await verifyWord(it)); } catch (e) { it.verified = false; it.note = String((e as Error).message).slice(0, 120); }
        }
        const bad = items.filter((x) => !x.verified);
        if (bad.length) p.warnings!.push(`这些词没查到韩网依据，导出前请确认：${bad.map((x) => `${x.zh} ${x.ko}`).join("、")}`);
        save({ items: [...items] });
      }
      if (input.imageSource !== "manual") {
        let fails = 0, n = 0;
        for (const it of items) {
          save({ stage: `生成配图 ${++n}/${items.length}` });
          if (fails < 2) { try { it.image = await makeImage(it, input.imageSource); } catch { fails++; } }
        }
        const missing = items.filter((x) => !x.image).length;
        if (missing) p.warnings!.push(`有 ${missing} 张图没生成出来（免费生图可能今天额度用完了），可以在编辑页从相册选图或搜图库。`);
        save({ items: [...items] });
      }
      if (input.voice !== "none" && voiceEngine()) {
        let n = 0;
        for (const it of items) {
          save({ stage: `配音 ${++n}/${items.length}` });
          try { const v = await makeVoice(it.ko, input.voice); it.voice = v.src; it.voiceDur = v.dur; } catch (e) { p.warnings!.push(`配音失败：${(e as Error).message}`); break; }
        }
      }
      save({ items: [...items], footnote: input.imageSource === "manual" ? "" : "图片为AI生成内容，仅供创作参考", stage: "排时间线" });
      const next = await relayout(p);
      save({ ...next, status: "ready", stage: "" });
    } catch (e) { save({ status: "failed", error: String((e as Error).message).slice(0, 300) }); }
  })();
  return id;
}

// ---------- 画面 ----------
export const duration = (p: Project) => p.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
export class Assets {
  images = new Map<string, HTMLImageElement>();
  buffers = new Map<string, AudioBuffer>();
  async load(p: Project) {
    await Promise.all(p.clips.map(async (c) => {
      if (!c.src) return;
      if (c.kind === "media" && !this.images.has(c.src)) { const u = await assetUrl(c.src); if (!u) return; await new Promise<void>((res) => { const img = new Image(); img.onload = () => { this.images.set(c.src!, img); res(); }; img.onerror = () => res(); img.src = u; }); }
      if (c.kind === "audio" && !this.buffers.has(c.src)) { const b = await blobGet(c.src); if (b) { try { this.buffers.set(c.src, await decodeAudio(b)); } catch {} } }
    }));
  }
}
const family = `${KO.split(",")[0]}, ${ZH}`;
function fitSize(ctx: CanvasRenderingContext2D, c: Clip) {
  const lines = (c.text || "").split("\n");
  let size = c.size || 80;
  ctx.font = `${c.weight || 500} ${size}px ${family}`;
  if (c.maxW) { const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)); if (widest > c.maxW) { size = (size * c.maxW) / widest; ctx.font = `${c.weight || 500} ${size}px ${family}`; } }
  return { lines, size, lineH: size * (c.label ? 1.28 : 1.2) };
}
function drawText(ctx: CanvasRenderingContext2D, c: Clip, t: number) {
  const { lines, lineH } = fitSize(ctx, c);
  const x = c.x || 0, top = (c.y || 0) - (lineH * lines.length) / 2;
  ctx.save();
  if (c.anim === "wipe") { const pr = (t - c.start) / WIPE; if (pr < 1) { ctx.beginPath(); ctx.rect(0, top, ctx.canvas.width * 4, lineH * lines.length * Math.max(0, pr)); ctx.clip(); } }
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (c.label) { ctx.fillStyle = "#ffffff"; lines.forEach((l, i) => { const w = ctx.measureText(l).width + 56; ctx.beginPath(); (ctx as any).roundRect ? (ctx as any).roundRect(x - w / 2, top + i * lineH, w, lineH, 16) : ctx.rect(x - w / 2, top + i * lineH, w, lineH); ctx.fill(); }); }
  ctx.fillStyle = c.color || "#000";
  lines.forEach((l, i) => ctx.fillText(l, x, top + (i + 0.5) * lineH));
  ctx.restore();
}
function drawMedia(ctx: CanvasRenderingContext2D, c: Clip, a: Assets) {
  const x = c.x || 0, y = c.y || 0, w = c.w || 0, h = c.h || 0;
  const el = a.images.get(c.src || "");
  if (!el || !el.naturalWidth) { ctx.fillStyle = "rgba(0,0,0,.08)"; ctx.fillRect(x, y, w, h); return; }
  const iw = el.naturalWidth, ih = el.naturalHeight;
  if (c.fit === "contain") { const s = Math.min(w / iw, h / ih); ctx.drawImage(el, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s); }
  else { const s = Math.max(w / iw, h / ih); const sw = w / s, sh = h / s; ctx.drawImage(el, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h); }
}
export function drawFrame(ctx: CanvasRenderingContext2D, p: Project, t: number, a: Assets, scale = 1) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = p.bg; ctx.fillRect(0, 0, p.w, p.h);
  for (const track of [...p.tracks].reverse()) {
    if (track.hidden || track.kind === "audio") continue;
    for (const c of p.clips) { if (c.track !== track.id || t < c.start || t >= c.start + c.dur) continue; if (c.kind === "text") drawText(ctx, c, t); else drawMedia(ctx, c, a); }
  }
}

// 播放（预览）和导出共用：音频片段按时间线排进 WebAudio
export function scheduleAudio(p: Project, a: Assets, dest: AudioNode, at: number, from = 0) {
  const ac = audioCtx();
  const muted = new Set(p.tracks.filter((t) => t.muted).map((t) => t.id));
  const nodes: AudioBufferSourceNode[] = [];
  for (const c of p.clips) {
    if (c.kind !== "audio" || !c.src || muted.has(c.track) || c.start + c.dur <= from) continue;
    const buf = a.buffers.get(c.src); if (!buf) continue;
    const s = ac.createBufferSource(); s.buffer = buf;
    const g = ac.createGain(); g.gain.value = c.volume ?? 1;
    s.connect(g); g.connect(dest);
    const skip = Math.max(0, from - c.start);
    s.start(at + Math.max(0, c.start - from), (c.offset || 0) + skip, Math.max(0.01, c.dur - skip));
    nodes.push(s);
  }
  return () => nodes.forEach((n) => { try { n.stop(); } catch {} });
}

export async function exportProject(p: Project, onProgress?: (x: number) => void, signal?: { cancelled: boolean }) {
  const a = new Assets(); await a.load(p);
  await Promise.all([document.fonts.load(`900 100px ${family}`, "3한中"), document.fonts.load(`500 100px ${family}`, "이게뭐예요韩语快问快答")]).catch(() => {});
  const mime = pickRecorderType();
  if (!mime) throw new Error("这个浏览器不支持录制视频：iPhone 请用 Safari（iOS 15 以上）");
  const cv = document.createElement("canvas"); cv.width = p.w; cv.height = p.h;
  const ctx = cv.getContext("2d")!;
  const ac = audioCtx(); if (ac.state !== "running") await ac.resume().catch(() => {});
  const dest = ac.createMediaStreamDestination();
  const stream: MediaStream = (cv as any).captureStream(30);
  const rec = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...dest.stream.getAudioTracks()]), { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
  const chunks: Blob[] = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  const dur = duration(p);
  drawFrame(ctx, p, 0, a);
  await keepAwake(true);
  rec.start(1000);
  const at = ac.currentTime + 0.08;
  const stop = scheduleAudio(p, a, dest, at);
  let raf = 0;
  try {
    await new Promise<void>((res, rej) => {
      const tick = () => {
        if (signal?.cancelled) return rej(new Error("已取消"));
        const t = Math.max(0, ac.currentTime - at);
        drawFrame(ctx, p, Math.min(t, dur - 0.001), a);
        onProgress?.(Math.min(1, t / dur));
        if (t >= dur) return res();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  } finally { cancelAnimationFrame(raf); stop(); if (rec.state !== "inactive") rec.stop(); await stopped; stream.getTracks().forEach((t) => t.stop()); await keepAwake(false); }
  const blob = new Blob(chunks, { type: mime.split(";")[0] });
  if (blob.size < 10000) throw new Error("录出来的视频是空的：导出时请保持屏幕亮着、停在这个页面");
  // 封面：第一张图的那一帧
  const coverT = p.clips.find((c) => c.kind === "media" && c.src)?.start ?? 0;
  drawFrame(ctx, p, coverT + T.answerAt + 0.5, a);
  const cover = await canvasBlob(cv, "image/jpeg", 0.9);
  // 写进作品库
  const jobs = useJobs.getState();
  const exist = p.jobId && jobs.jobs.find((j) => j.id === p.jobId);
  const j = exist || newJob({ kind: "tpl", title: p.name, tplId: p.id, status: "done", stage: "做好了", progress: 1 });
  await blobSet(`out:${j.id}`, blob); dropUrl(`out:${j.id}`);
  await blobSet(`cover:${j.id}`, cover); dropUrl(`cover:${j.id}`);
  const patchJ = { title: p.name, caption: p.caption, status: "done" as const, stage: "做好了", progress: 1, out: { key: `out:${j.id}`, ext: extOf(mime), mime: mime.split(";")[0], at: Date.now() }, cover: { key: `cover:${j.id}`, at: Date.now() } };
  if (exist) jobs.patch(j.id, patchJ); else jobs.add({ ...j, ...patchJ });
  useTpl.getState().save({ ...p, jobId: j.id });
  return j.id;
}
