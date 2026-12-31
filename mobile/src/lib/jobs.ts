// 作品和制作流水线：选视频 → 识别画面区域 → 听写 → AI 写字幕/标题/单词卡/封面钩子/文案 → 画面自检 → 导出成片 → 出封面
// 所有数据存在这台手机的 IndexedDB 里
import { create } from "zustand";
import { askJSON, ask, transcribeOpenAI, transcribeGemini, readOnScreenSubs, geminiRoute, type Seg } from "./ai";
import { blobGet, blobSet, blobDel, dropUrl, kvGet, kvSet, newId } from "./db";
import { H, W, type Edit } from "./layout";
import { canvasBlob, decodeAudio, detectCrop, grabFrame, loadVideo, toJpeg, toMono16k, wavBlob, quietPoint, snapToSpeech, type Crop } from "./media";
import { captionCheckPrompt, chatPrompt, editPrompt, revisePrompt, selfCheckPrompt } from "./prompts";
import { allTexts, drawClipFrame, drawCover, exportClip } from "./render";
import { learnFrom } from "./lessons";
import { audioCreds, useSettings } from "./settings";
import { IN_CLAUDE } from "./platform";
import { loadFontsFor } from "./text";
import { downloadSource } from "./download";
import { transcribeLocal } from "./whisperLocal";

export type Status = "draft" | "queued" | "running" | "done" | "failed" | "stopped";
export type ChatMsg = { role: "user" | "ai"; text: string; plan?: string; ready?: boolean; at: number; applied?: boolean };
export type Revision = { at: number; text: string; note: string; missed?: string; backup: Snapshot };
type Snapshot = { edit?: Edit; caption?: string; palette: string; coverStyle: string; trim: { start: number; end: number } };
export type Job = {
  id: string;
  kind: "clip" | "tpl";
  title: string;
  channel?: string;
  url?: string;
  note?: string;
  thumb?: string; // 小缩略图 dataURL
  status: Status;
  stage: string;
  progress: number;
  error?: string;
  downloadAttempts?: string[];
  createdAt: number;
  updatedAt: number;
  order: number;
  src?: { key: string; name: string; duration: number; w: number; h: number; type: string };
  trim: { start: number; end: number };
  crop?: Crop;
  cropManual?: boolean;
  segs?: Seg[];
  edit?: Edit;
  caption?: string;
  palette: string;
  coverStyle: string;
  zhTitle?: string;
  summary?: string;
  uncertain?: string[];
  checks?: string[];
  out?: { key: string; ext: string; mime: string; at: number };
  cover?: { key: string; at: number };
  needVideo?: boolean; // 改了画面上的东西，成片还没重新导出
  needCover?: boolean;
  history: Revision[];
  chat: ChatMsg[];
  tplId?: string;
};

type S = {
  jobs: Job[];
  loaded: boolean;
  running?: string;
  load: () => Promise<void>;
  patch: (id: string, p: Partial<Job> | ((j: Job) => Partial<Job>)) => void;
  add: (j: Job) => void;
  remove: (id: string) => Promise<void>;
  reorder: (ids: string[]) => void;
};

let saveTimer: any = 0;
const persistJobs = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => kvSet("jobs", useJobs.getState().jobs).catch(() => {}), 300); };

export const useJobs = create<S>()((set, get) => ({
  jobs: [],
  loaded: false,
  load: async () => {
    if (get().loaded) return;
    const list = ((await kvGet<Job[]>("jobs")) || []).map((j) => (j.status === "running" ? { ...j, status: "stopped" as Status, stage: "上次没做完（页面被关掉了）", progress: 0 } : j));
    set({ jobs: list, loaded: true });
  },
  patch: (id, p) => { set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...(typeof p === "function" ? p(j) : p), updatedAt: Date.now() } : j)) })); persistJobs(); },
  add: (j) => { set((s) => ({ jobs: [j, ...s.jobs] })); persistJobs(); },
  remove: async (id) => {
    const j = get().jobs.find((x) => x.id === id);
    if (get().running === id) stopJob(id);
    set((s) => ({ jobs: s.jobs.filter((x) => x.id !== id) }));
    persistJobs();
    for (const k of [j?.src?.key, j?.out?.key, j?.cover?.key, `base:${id}`]) if (k) { dropUrl(k); await blobDel(k).catch(() => {}); }
  },
  reorder: (ids) => { set((s) => ({ jobs: s.jobs.map((j) => ({ ...j, order: ids.indexOf(j.id) >= 0 ? ids.indexOf(j.id) : j.order })) })); persistJobs(); },
}));

export const getJob = (id: string) => useJobs.getState().jobs.find((j) => j.id === id);
const patch = (id: string, p: Partial<Job> | ((j: Job) => Partial<Job>)) => useJobs.getState().patch(id, p);

export function newJob(p: Partial<Job>): Job {
  const s = useSettings.getState();
  const min = Math.min(0, ...useJobs.getState().jobs.map((j) => j.order));
  return { id: newId("j"), kind: "clip", title: "", status: "draft", stage: "等你选视频", progress: 0, createdAt: Date.now(), updatedAt: Date.now(), order: min - 1, trim: { start: 0, end: 0 }, palette: s.palette, coverStyle: s.coverStyle, history: [], chat: [], ...p };
}

// ---------- 原片 ----------
export async function attachVideo(id: string, file: File, auto = false, signal?: AbortSignal) {
  const key = `src:${id}`;
  const url = URL.createObjectURL(file);
  try {
    const v = await loadVideo(url);
    const duration = v.duration;
    if (auto && (duration > 180 || !v.videoWidth || !v.videoHeight)) throw new Error("下载视频过长或无有效画面");
    if (!isFinite(duration) || duration <= 0) throw new Error("读不出视频长度：换一个文件试试");
    const th = await grabFrame(v, Math.min(1, duration / 3), 180);
    const crop = await detectCrop(v, 0, duration).catch(() => ({ x: 0, y: 0, w: v.videoWidth, h: v.videoHeight }));
    if (auto) await decodeAudio(file);
    signal?.throwIfAborted();
    if (!getJob(id)) throw new Error("任务不存在");
    await blobSet(key, file);
    dropUrl(key);
    signal?.throwIfAborted();
    patch(id, (j) => ({ src: { key, name: file.name, duration, w: v.videoWidth, h: v.videoHeight, type: file.type }, trim: { start: 0, end: duration }, crop, cropManual: false, thumb: toJpeg(th, 0.6), title: j.title || file.name.replace(/\.[^.]+$/, ""), stage: "视频已就绪", out: undefined, cover: undefined }));
  } finally { URL.revokeObjectURL(url); }
}

async function openSrc(j: Job) {
  const b = j.src && (await blobGet(j.src.key));
  if (!b) throw new Error("找不到原片：请重新选一下视频文件");
  const url = URL.createObjectURL(b);
  const v = await loadVideo(url);
  return { blob: b, v, url, close: () => { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); } };
}

// 实际用哪种听写：auto = 有 Gemini 用 Gemini，其次 OpenAI，Claude 网页版读画面字幕，最后手机本地
export function transcribeMode(m: string) {
  if (m !== "auto") return m;
  if (geminiRoute()) return "gemini";
  if (audioCreds()) return "openai";
  return IN_CLAUDE ? "subs" : "local";
}

// ---------- 队列 ----------
const cancels = new Map<string, { cancelled: boolean; controller: AbortController }>();
let pumping = false;
export type Gate = () => Promise<void>;
// 导出需要页面在前台、屏幕亮着；如果声音没解锁，UI 会弹按钮让用户点一下
let exportGate: Gate | null = null;
export const setExportGate = (g: Gate | null) => { exportGate = g; };

export function enqueue(id: string) {
  patch(id, { status: "queued", stage: "排队中", progress: 0, error: undefined });
  pump();
}
export function stopJob(id: string) {
  const c = cancels.get(id);
  if (c) { c.cancelled = true; c.controller.abort(); }
  const j = getJob(id);
  if (j && (j.status === "queued" || j.status === "running")) patch(id, { status: "stopped", stage: "已停止", progress: 0 });
}

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      const next = [...useJobs.getState().jobs].filter((j) => j.status === "queued").sort((a, b) => a.order - b.order)[0];
      if (!next) break;
      const sig = { cancelled: false, controller: new AbortController() };
      cancels.set(next.id, sig);
      useJobs.setState({ running: next.id });
      patch(next.id, { status: "running", error: undefined });
      try {
        await runPipeline(next.id, sig);
        if (!sig.cancelled) patch(next.id, { status: "done", stage: "做好了", progress: 1 });
      } catch (e) {
        if (sig.cancelled) patch(next.id, { status: "stopped", stage: "已停止", progress: 0 });
        else patch(next.id, { status: "failed", error: String((e as Error)?.message || e).slice(0, 300), stage: "出错了", progress: 0 });
      } finally {
        cancels.delete(next.id);
        useJobs.setState({ running: undefined });
      }
    }
  } finally { pumping = false; }
}

const check = (sig: { cancelled: boolean }) => { if (sig.cancelled) throw new Error("已停止"); };
const step = (id: string, stage: string, progress: number) => patch(id, { stage, progress });

// ---------- 流水线 ----------
async function runPipeline(id: string, sig: { cancelled: boolean; controller: AbortController }) {
  let j = getJob(id)!;
  const s = useSettings.getState();
  if (!j.src && !IN_CLAUDE && j.url) {
    patch(id, { downloadAttempts: [] });
    await downloadSource(j.url, s.downloadProviders, {
      signal: sig.controller.signal,
      onAttempt: (i, total) => step(id, `正在下载原片（授权线路 ${i}/${total}）`, 0.01),
      onResult: (i, result) => patch(id, prev => ({ downloadAttempts: [...(prev.downloadAttempts || []), `线路 ${i}：${result}`] })),
      accept: (file) => attachVideo(id, file, true, sig.controller.signal),
    });
    check(sig);
    j = getJob(id)!;
  }
  if (!j.src) throw new Error("还没选视频");
  const src = await openSrc(j);
  try {
    if (!j.crop) { step(id, "识别画面区域", 0.03); patch(id, { crop: await detectCrop(src.v, j.trim.start, j.trim.end) }); }
    j = getJob(id)!;
    const dur = j.trim.end - j.trim.start;
    if (dur > 180) throw new Error("视频太长：小红书短视频建议 3 分钟以内，先在「剪辑范围」里截一段");
    let audio: AudioBuffer | null = null;
    const needAudio = async () => (audio ||= await decodeAudio(src.blob));

    if (!j.edit) {
      // 听写
      step(id, "读取声音", 0.06);
      const ab = await needAudio();
      check(sig);
      const samples = await toMono16k(ab, j.trim.start, Math.min(j.trim.end, ab.duration));
      let segs: Seg[];
      const mode = transcribeMode(s.transcribe);
      if (mode === "local") segs = await transcribeLocal(samples, (m) => step(id, m, 0.12));
      else if (mode === "gemini") {
        // 分成 20 秒左右的小段分别听写（段越短 Gemini 的时间越准），再按声音能量把起止点贴准
        const total = samples.length / 16000, cuts = [0];
        while (total - cuts[cuts.length - 1] > 26) cuts.push(quietPoint(samples, cuts[cuts.length - 1] + 20, 4));
        cuts.push(total);
        segs = [];
        for (let k = 0; k < cuts.length - 1; k++) {
          check(sig);
          step(id, cuts.length > 2 ? `听写台词（Gemini ${k + 1}/${cuts.length - 1}）` : "听写台词（Gemini）", 0.12 + (0.1 * k) / (cuts.length - 1));
          const a = Math.floor(cuts[k] * 16000), b = Math.floor(cuts[k + 1] * 16000);
          const part = await transcribeGemini(wavBlob(samples.subarray(a, b)), cuts[k + 1] - cuts[k], j.title);
          segs.push(...part.map((x) => ({ ...x, start: x.start + cuts[k], end: x.end + cuts[k] })));
        }
        segs = snapToSpeech(segs, samples);
      }
      else if (mode === "openai") { step(id, "听写台词（OpenAI Whisper）", 0.12); segs = await transcribeOpenAI(wavBlob(samples), j.title); }
      else {
        step(id, "AI 读画面上的字幕", 0.1);
        const frames: { t: number; img: string }[] = [];
        for (let t = 0.5; t < dur; t += 1) { check(sig); frames.push({ t, img: toJpeg(await grabFrame(src.v, j.trim.start + t, 480, j.crop), 0.6) }); }
        segs = await readOnScreenSubs(frames, (p) => step(id, `AI 读画面上的字幕 ${Math.round(p * 100)}%`, 0.1 + p * 0.14));
        if (!segs.length) throw new Error("画面上没读到韩语字幕：这个视频没有自带字幕。换一个带字幕的视频，或在设置里换一种听写方式");
      }
      check(sig);
      patch(id, { segs });
      // 抽帧给 AI 看
      step(id, "AI 看画面、写字幕和文案", 0.25);
      const n = Math.max(4, Math.min(8, Math.round(dur / 6)));
      const times = Array.from({ length: n }, (_, i) => +((dur * (i + 0.5)) / n).toFixed(1));
      const imgs: string[] = [];
      for (const t of times) imgs.push(toJpeg(await grabFrame(src.v, j.trim.start + t, 448, j.crop), 0.6));
      check(sig);
      const r = await askJSON<any>(editPrompt({ title: j.title, channel: j.channel, url: j.url, note: j.note, duration: dur, segs, frameTimes: times, coverStyle: j.coverStyle }), { images: imgs, maxTokens: 12000, timeoutMs: 300000 });
      check(sig);
      const edit = normalizeEdit(r, dur, times);
      patch(id, { edit, caption: String(r.caption || ""), zhTitle: r.zhTitle, summary: r.summary, uncertain: Array.isArray(r.uncertain) ? r.uncertain.map(String) : [], title: j.title || r.zhTitle || "未命名" });
      // 自检
      step(id, "AI 检查排版和封面", 0.4);
      await selfCheck(id, src.v).catch((e) => patch(id, { checks: [`自检没做成：${String(e.message).slice(0, 80)}`] }));
      check(sig);
      patch(id, { needVideo: true, needCover: true });
    }
    j = getJob(id)!;
    if (j.needCover || !j.cover) { step(id, "出封面", 0.45); await renderCover(id, src.v); }
    check(sig);
    j = getJob(id)!;
    if (j.needVideo || !j.out) {
      if (exportGate) { step(id, "等你点「开始导出」", 0.5); await exportGate(); }
      check(sig);
      step(id, "导出成片：保持屏幕亮着、别切走", 0.5);
      const res = await exportClip({ video: src.v, audio: await needAudio(), start: j.trim.start, end: j.trim.end, frame: { edit: j.edit!, pal: j.palette, crop: j.crop! }, onProgress: (p) => step(id, `导出成片 ${Math.round(p * 100)}%：保持屏幕亮着、别切走`, 0.5 + p * 0.48), signal: sig });
      const key = `out:${id}`;
      await blobSet(key, res.blob);
      dropUrl(key);
      patch(id, { out: { key, ext: res.ext, mime: res.mime, at: Date.now() }, needVideo: false });
    }
  } finally { src.close(); }
}

export function normalizeEdit(r: any, dur: number, times: number[] = []): Edit {
  const clamp = (x: any, a = 0, b = dur) => Math.max(a, Math.min(b, Number(x) || 0));
  const cues = (Array.isArray(r.cues) ? r.cues : []).map((c: any) => ({ start: clamp(c.start), end: clamp(c.end), orig: String(c.orig || "").trim(), zh: String(c.zh || "").trim() })).filter((c: any) => c.end > c.start && (c.orig || c.zh)).sort((a: any, b: any) => a.start - b.start);
  for (let i = 1; i < cues.length; i++) if (cues[i].start < cues[i - 1].end) cues[i - 1].end = cues[i].start;
  const cards = (Array.isArray(r.cards) ? r.cards : []).map((c: any) => ({ word: String(c.word || "").trim(), mean: String(c.mean || "").trim(), start: clamp(c.start), end: clamp(c.end) })).filter((c: any) => c.word && c.end > c.start).sort((a: any, b: any) => a.start - b.start);
  for (let i = 1; i < cards.length; i++) if (cards[i].start < cards[i - 1].end) cards[i - 1].end = cards[i].start;
  let title = (Array.isArray(r.title) ? r.title : String(r.title || "").split(/\n/)).map((x: any) => String(x).trim()).filter(Boolean).slice(0, 2);
  if (!title.length) title = ["今天学一句", "[韩语]口语"];
  const coverAt = times.length ? times.reduce((b, t) => (Math.abs(t - r.coverAt) < Math.abs(b - r.coverAt) ? t : b), times[0]) : clamp(r.coverAt);
  return { title, credit: String(r.credit || "素材：公开授权原片").trim(), cues, cards, coverAt: clamp(isFinite(r.coverAt) ? coverAt : dur / 3), coverHook: { orig: String(r.coverHook?.orig || "").trim(), zh: String(r.coverHook?.zh || "").trim() }, subMode: r.subMode === "zh" ? "zh" : "bilingual" };
}

// 封面和几张成片画面一起给 AI 看，有问题直接修
async function selfCheck(id: string, v: HTMLVideoElement) {
  const j = getJob(id)!;
  const e = j.edit!;
  await loadFontsFor(allTexts(e));
  const coverImg = await coverCanvas(j, v);
  const idx = pickCues(e);
  const shots: string[] = [toJpeg(shrink(coverImg, 540), 0.7)];
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  for (const i of idx) {
    const c = e.cues[i];
    const t = (c.start + c.end) / 2;
    const cardT = e.cards.find((k) => t >= k.start && t < k.end) ? t : t;
    await grabFrame(v, j.trim.start + t, 8);
    drawClipFrame(ctx, v, cardT, { edit: e, pal: j.palette, crop: j.crop! });
    shots.push(toJpeg(shrink(cv, 540), 0.7));
  }
  const r = await askJSON<any>(selfCheckPrompt(e, idx), { images: shots, maxTokens: 4000 });
  const fix = r.fix || {};
  const next: Edit = { ...e, cues: e.cues.map((c) => ({ ...c })) };
  if (Array.isArray(fix.title) && fix.title.filter(Boolean).length) next.title = fix.title.filter(Boolean).slice(0, 2);
  if (fix.coverHook && (fix.coverHook.orig || fix.coverHook.zh)) next.coverHook = { orig: fix.coverHook.orig || e.coverHook.orig, zh: fix.coverHook.zh || e.coverHook.zh };
  for (const c of Array.isArray(fix.cues) ? fix.cues : []) { const t = next.cues[c.i]; if (t) { if (c.orig) t.orig = c.orig; if (c.zh) t.zh = c.zh; } }
  patch(id, { edit: next, checks: (Array.isArray(r.issues) ? r.issues : []).map(String).slice(0, 8) });
}
function pickCues(e: Edit) {
  if (!e.cues.length) return [];
  const longest = e.cues.map((c, i) => ({ i, n: c.orig.length + c.zh.length })).sort((a, b) => b.n - a.n)[0].i;
  const withCard = e.cues.findIndex((c) => e.cards.some((k) => k.start < c.end && k.end > c.start));
  return [...new Set([0, longest, withCard >= 0 ? withCard : e.cues.length - 1])].filter((i) => i >= 0).slice(0, 3);
}
function shrink(cv: HTMLCanvasElement, w: number) {
  const o = document.createElement("canvas"); o.width = w; o.height = Math.round((cv.height * w) / cv.width);
  o.getContext("2d")!.drawImage(cv, 0, 0, o.width, o.height);
  return o;
}

async function coverCanvas(j: Job, v: HTMLVideoElement) {
  const e = j.edit!;
  await loadFontsFor(allTexts(e));
  const frame = await grabFrame(v, j.trim.start + e.coverAt, Math.min(1080, j.crop!.w), j.crop);
  const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1440;
  drawCover(cv.getContext("2d")!, frame, e, j.palette, j.coverStyle);
  return cv;
}
export async function renderCover(id: string, v?: HTMLVideoElement) {
  const j = getJob(id)!;
  let src: Awaited<ReturnType<typeof openSrc>> | null = null;
  if (!v) { src = await openSrc(j); v = src.v; }
  try {
    const cv = await coverCanvas(j, v);
    const key = `cover:${id}`;
    await blobSet(key, await canvasBlob(cv, "image/jpeg", 0.92));
    dropUrl(key);
    patch(id, { cover: { key, at: Date.now() }, needCover: false });
  } finally { src?.close(); }
}

// ---------- 修改 ----------
const VISUAL = ["title", "credit", "subMode", "palette", "cues", "cards", "trimStart", "trimEnd"];
const COVER = ["coverStyle", "coverAt", "coverHook", "title", "palette"];
const snap = (j: Job): Snapshot => ({ edit: j.edit && JSON.parse(JSON.stringify(j.edit)), caption: j.caption, palette: j.palette, coverStyle: j.coverStyle, trim: { ...j.trim } });

// 修改意见：AI 给出要改的字段，工作台照改；改了画面就重新导出
export async function revise(id: string, text: string, opts: { big?: boolean; fromChat?: boolean } = {}) {
  const j = getJob(id)!;
  if (!j.edit) throw new Error("还没做出来，不能修改");
  const dur = j.trim.end - j.trim.start;
  patch(id, { stage: "AI 正在按意见修改", status: "running" });
  try {
    const r = await askJSON<any>(revisePrompt({ text, edit: j.edit, caption: j.caption || "", palette: j.palette, coverStyle: j.coverStyle, duration: dur, big: !!opts.big }), { maxTokens: 12000, timeoutMs: 300000 });
    const ch = r.changes || {};
    const keys = Object.keys(ch);
    const backup = snap(j);
    const e: any = { ...j.edit };
    for (const k of ["title", "credit", "subMode", "coverAt", "coverHook", "cues", "cards"]) if (k in ch) e[k] = ch[k];
    let trim = j.trim;
    if ("trimStart" in ch || "trimEnd" in ch) {
      const a = Math.max(0, Number(ch.trimStart ?? 0)), b = Math.min(dur, Number(ch.trimEnd ?? dur));
      if (b - a > 1) {
        trim = { start: j.trim.start + a, end: j.trim.start + b };
        const shift = (x: any) => ({ ...x, start: Math.max(0, x.start - a), end: Math.min(b - a, x.end - a) });
        e.cues = (e.cues || []).map(shift).filter((c: any) => c.end > c.start);
        e.cards = (e.cards || []).map(shift).filter((c: any) => c.end > c.start);
        e.coverAt = Math.max(0, Math.min(b - a, (e.coverAt || 0) - a));
      }
    }
    const edit = normalizeEdit(e, trim.end - trim.start);
    edit.coverAt = Math.max(0, Math.min(trim.end - trim.start, Number(e.coverAt) || 0));
    const nextPal = typeof ch.palette === "string" ? ch.palette : j.palette;
    const nextStyle = typeof ch.coverStyle === "string" ? ch.coverStyle : j.coverStyle;
    const needVideo = keys.some((k) => VISUAL.includes(k));
    const needCover = keys.some((k) => COVER.includes(k));
    patch(id, (x) => ({
      edit, trim, palette: nextPal, coverStyle: nextStyle, caption: typeof ch.caption === "string" ? ch.caption : x.caption,
      needVideo: x.needVideo || needVideo, needCover: x.needCover || needCover,
      history: [{ at: Date.now(), text, note: String(r.note || (keys.length ? `改了：${keys.join("、")}` : "没有改动")), missed: String(r.missed || ""), backup }, ...x.history].slice(0, 20),
      status: "done", stage: needVideo ? "改好了，要重新导出成片" : needCover ? "改好了，正在重出封面" : "改好了",
    }));
    if (needVideo && !opts.fromChat) learnFrom({ kind: opts.big ? "chat" : "revise", text, job: { id, title: j.title } });
    else if (!opts.fromChat) learnFrom({ kind: "revise", text, job: { id, title: j.title } });
    if (needVideo || (needCover && keys.some((k) => ["title", "coverHook"].includes(k)))) {
      const src = await openSrc(getJob(id)!);
      try { await selfCheck(id, src.v).catch(() => {}); } finally { src.close(); }
    }
    if (needCover || needVideo) await renderCover(id);
    if (needVideo) enqueue(id);
    return { note: String(r.note || ""), missed: String(r.missed || ""), keys, needVideo };
  } catch (err) {
    patch(id, { status: "done", stage: "修改没成功" });
    throw err;
  }
}

export function undoRevision(id: string, i: number) {
  const j = getJob(id)!;
  const r = j.history[i];
  if (!r) return;
  patch(id, { ...r.backup, needVideo: true, needCover: true, history: j.history.filter((_, k) => k !== i), stage: "已撤销，要重新导出成片" });
  renderCover(id).catch(() => {});
}

// 手动改（字幕编辑器、样式开关）
export function manualEdit(id: string, p: Partial<Pick<Job, "edit" | "palette" | "coverStyle" | "caption" | "trim" | "crop">>, kind: "video" | "cover" | "caption") {
  const j = getJob(id)!;
  if (kind === "caption" && typeof p.caption === "string" && j.caption && p.caption !== j.caption) learnFrom({ kind: "caption-edit", before: j.caption, after: p.caption, job: { id, title: j.title } });
  patch(id, (x) => ({ ...p, ...(p.crop ? { cropManual: true } : {}), needVideo: x.needVideo || kind === "video", needCover: x.needCover || kind !== "caption" }));
}

// ---------- AI 对话修改：先说理解和方案，用户点「同意」才动手 ----------
export async function chatSay(id: string, text: string) {
  const j = getJob(id)!;
  const chat = [...j.chat, { role: "user" as const, text, at: Date.now() }];
  patch(id, { chat });
  const history = chat.slice(-12).map((m) => `${m.role === "user" ? "用户" : "你"}：${m.text}`).join("\n");
  const raw = await ask(chatPrompt({ edit: j.edit!, caption: j.caption || "", title: j.title, history }), { maxTokens: 3000 });
  const m = /PLAN_JSON\s*(\{[\s\S]*\})\s*$/.exec(raw);
  let plan = "", ready = false;
  if (m) { try { const o = JSON.parse(m[1]); plan = String(o.plan || ""); ready = !!o.ready && !!plan; } catch {} }
  const reply = raw.replace(/PLAN_JSON[\s\S]*$/, "").trim();
  patch(id, (x) => ({ chat: [...x.chat, { role: "ai", text: reply || "（AI 没有回话，换个说法再试）", plan, ready, at: Date.now() }] }));
}
export async function chatApprove(id: string, idx: number) {
  const j = getJob(id)!;
  const m = j.chat[idx];
  if (!m?.plan) return;
  const userWords = j.chat.filter((x) => x.role === "user").slice(-4).map((x) => x.text).join("；");
  patch(id, (x) => ({ chat: x.chat.map((c, k) => (k === idx ? { ...c, applied: true } : c)) }));
  learnFrom({ kind: "chat", text: `${m.plan}（用户原话：${userWords}）`, job: { id, title: j.title } });
  const res = await revise(id, `${m.plan}（用户原话：${userWords}）`, { big: true, fromChat: true });
  patch(id, (x) => ({ chat: [...x.chat, { role: "ai", text: `${res.note || "改好了"}${res.missed ? `\n没做到：${res.missed}` : ""}${res.needVideo ? "\n成片正在重新导出，做好后在上面播放。" : ""}`, at: Date.now() }] }));
}

// ---------- 文案 AI 检查 ----------
export async function checkCaption(text: string, edit?: Edit) {
  const r = await askJSON<any>(captionCheckPrompt(text, edit), { maxTokens: 6000 });
  return { issues: (Array.isArray(r.issues) ? r.issues : []) as { where: string; problem: string; fix: string }[], revised: String(r.revised || text) };
}

// 把一个已完成的作品复制成新作品（原片共用一份）
export async function duplicateJob(id: string) {
  const j = getJob(id)!;
  const n = newJob({ ...j, id: newId("j"), status: "done", history: [], chat: [], title: `${j.title}（副本）` });
  for (const [k, from] of [["src", j.src?.key], ["out", j.out?.key], ["cover", j.cover?.key]] as const) {
    if (!from) continue;
    const b = await blobGet(from);
    if (b) await blobSet(`${k}:${n.id}`, b);
  }
  if (n.src) n.src = { ...n.src, key: `src:${n.id}` };
  if (n.out) n.out = { ...n.out, key: `out:${n.id}` };
  if (n.cover) n.cover = { ...n.cover, key: `cover:${n.id}` };
  useJobs.getState().add(n);
  return n.id;
}

// 静帧预览（字幕编辑页用）
export async function previewFrame(j: Job, t: number, cv: HTMLCanvasElement, v: HTMLVideoElement) {
  await grabFrame(v, j.trim.start + t, 8);
  cv.width = W; cv.height = H;
  drawClipFrame(cv.getContext("2d")!, v, t, { edit: j.edit!, pal: j.palette, crop: j.crop! });
}
export { openSrc };
