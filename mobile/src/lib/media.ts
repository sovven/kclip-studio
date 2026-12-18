// 视频/音频处理：全部在手机浏览器里做（不上传原片）
export function waitEvent(el: EventTarget, ok: string, bad = "error", ms = 20000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => { cleanup(); rej(new Error(`等待 ${ok} 超时`)); }, ms);
    const a = () => { cleanup(); res(); };
    const b = () => { cleanup(); rej(new Error("视频读不出来：换一个文件试试（建议 mp4 / mov）")); };
    const cleanup = () => { clearTimeout(t); el.removeEventListener(ok, a); el.removeEventListener(bad, b); };
    el.addEventListener(ok, a, { once: true });
    el.addEventListener(bad, b, { once: true });
  });
}

export async function loadVideo(url: string, muted = true) {
  const v = document.createElement("video");
  v.muted = muted;
  v.playsInline = true;
  v.preload = "auto";
  v.crossOrigin = "anonymous";
  v.src = url;
  if (v.readyState < 1) await waitEvent(v, "loadedmetadata");
  return v;
}

export async function seek(v: HTMLVideoElement, t: number) {
  const target = Math.max(0, Math.min(t, (v.duration || t) - 0.05));
  if (Math.abs(v.currentTime - target) < 0.01 && v.readyState >= 2) return;
  const p = waitEvent(v, "seeked", "error", 15000);
  v.currentTime = target;
  await p;
  // iOS 有时 seeked 后第一帧还没解出来，等一下
  if (v.readyState < 2) await waitEvent(v, "loadeddata", "error", 5000).catch(() => {});
}

export type Crop = { x: number; y: number; w: number; h: number };

// 抓一帧：可以按裁剪框裁，按宽度缩放
export async function grabFrame(v: HTMLVideoElement, t: number, width = 540, crop?: Crop) {
  await seek(v, t);
  const c = crop || { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
  const cv = document.createElement("canvas");
  cv.width = width;
  cv.height = Math.round((width * c.h) / c.w);
  cv.getContext("2d")!.drawImage(v, c.x, c.y, c.w, c.h, 0, 0, cv.width, cv.height);
  return cv;
}
export const toJpeg = (cv: HTMLCanvasElement, q = 0.7) => cv.toDataURL("image/jpeg", q);
export const canvasBlob = (cv: HTMLCanvasElement, type = "image/png", q?: number) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("出图失败"))), type, q));

// 找竖屏搬运视频里"中间画面"的上下边界：画面区的行亮度随时间变，纯色底几乎不变（同 detect-crop.mjs）
export async function detectCrop(v: HTMLVideoElement, start = 0, end = v.duration): Promise<Crop> {
  const W = v.videoWidth, H = v.videoHeight;
  const full = { x: 0, y: 0, w: W, h: H };
  if (H <= W) return full; // 横屏视频不裁
  const sw = 64;
  const cv = document.createElement("canvas");
  cv.width = sw; cv.height = H;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  const rows: number[][] = [];
  for (const k of [0.15, 0.35, 0.5, 0.65, 0.85]) {
    await seek(v, start + (end - start) * k);
    ctx.drawImage(v, 0, 0, W, H, 0, 0, sw, H);
    const d = ctx.getImageData(0, 0, sw, H).data;
    const r: number[] = [];
    for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < sw; x++) { const i = (y * sw + x) * 4; s += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; } r.push(s / sw); }
    rows.push(r);
  }
  const varies = Array.from({ length: H }, (_, y) => { const vs = rows.map((r) => r[y]); return Math.max(...vs) - Math.min(...vs) > 6; });
  let best = [0, 0], cur = -1;
  for (let y = 0; y <= H; y++) {
    if (y < H && varies[y]) { if (cur < 0) cur = y; }
    else if (cur >= 0) { if (y - cur > best[1] - best[0]) best = [cur, y]; cur = -1; }
  }
  const top = best[0] + 2;
  let h = best[1] - 2 - top;
  h -= h % 2;
  // 认不出（或几乎整屏都是画面）就不裁
  if (h < H * 0.25 || h > H * 0.94) return full;
  return { x: 0, y: top, w: W, h };
}

let sharedCtx: AudioContext | null = null;
export function audioCtx() {
  if (!sharedCtx) sharedCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return sharedCtx;
}
// 必须在用户点按时调用一次，iOS 才允许之后出声和录音
export async function unlockAudio() {
  const c = audioCtx();
  if (c.state !== "running") await c.resume().catch(() => {});
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b; s.connect(c.destination); s.start(0);
}

export async function decodeAudio(blob: Blob) {
  const buf = await blob.arrayBuffer();
  try {
    return await new Promise<AudioBuffer>((res, rej) => audioCtx().decodeAudioData(buf, res, rej));
  } catch {
    throw new Error("读不出这个视频的声音：确认视频有声音，或换成 mp4 再试");
  }
}

// 截一段、混成单声道、重采样到 16kHz（听写用）
export async function toMono16k(ab: AudioBuffer, start = 0, end = ab.duration) {
  const len = Math.max(1, Math.ceil((end - start) * 16000));
  const off = new OfflineAudioContext(1, len, 16000);
  const src = off.createBufferSource();
  src.buffer = ab;
  src.connect(off.destination);
  src.start(0, start, end - start);
  const out = await off.startRendering();
  return out.getChannelData(0);
}

export function wavBlob(samples: Float32Array, rate = 16000) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const dv = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); dv.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) { const s = Math.max(-1, Math.min(1, samples[i])); dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}

// 录制格式：iPhone Safari 出 mp4（H.264），安卓 Chrome 出 mp4 或 webm
export function pickRecorderType() {
  const list = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  for (const t of list) if ((window as any).MediaRecorder?.isTypeSupported?.(t)) return t;
  return "";
}
export const extOf = (mime: string) => (mime.includes("mp4") ? "mp4" : "webm");

// 屏幕常亮：导出视频时锁屏会中断
let lock: any = null;
export async function keepAwake(on: boolean) {
  try {
    if (on && !lock && (navigator as any).wakeLock) lock = await (navigator as any).wakeLock.request("screen");
    if (!on && lock) { await lock.release(); lock = null; }
  } catch {}
}

export const fmtTime = (s: number) => { const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`; };

// ---------- 按声音能量修正时间轴（Gemini 给的秒数常常漂移，这里贴到真实的说话起止点） ----------
function energy(samples: Float32Array, rate = 16000, hop = 0.02) {
  const n = Math.floor(rate * hop), out: number[] = [];
  for (let i = 0; i + n <= samples.length; i += n) { let s = 0; for (let k = i; k < i + n; k++) s += samples[k] * samples[k]; out.push(Math.sqrt(s / n)); }
  return { e: out, hop };
}
// 在 target 附近找最安静的位置，用来切段
export function quietPoint(samples: Float32Array, target: number, span = 4, rate = 16000) {
  const { e, hop } = energy(samples, rate);
  const a = Math.max(0, Math.floor((target - span) / hop)), b = Math.min(e.length - 1, Math.floor((target + span) / hop));
  let best = Math.floor(target / hop), bv = Infinity;
  for (let i = a; i <= b; i++) { const w = (e[i - 2] ?? 0) + (e[i - 1] ?? 0) + e[i] + (e[i + 1] ?? 0) + (e[i + 2] ?? 0); if (w < bv) { bv = w; best = i; } }
  return best * hop;
}
export function snapToSpeech<T extends { start: number; end: number }>(segs: T[], samples: Float32Array, rate = 16000, reach = 0.8): T[] {
  if (!segs.length) return segs;
  const { e, hop } = energy(samples, rate);
  const sorted = [...e].sort((x, y) => x - y);
  const floor = sorted[Math.floor(sorted.length * 0.2)] || 0, peak = sorted[Math.floor(sorted.length * 0.95)] || 0;
  const th = floor + (peak - floor) * 0.18;
  const on = e.map((v) => v > th);
  const dur = e.length * hop;
  const out = segs.map((s) => ({ ...s }));
  for (const s of out) {
    const i0 = Math.max(0, Math.floor((s.start - reach) / hop)), i1 = Math.min(on.length - 1, Math.floor((s.start + reach) / hop));
    for (let i = i0; i <= i1; i++) if (on[i] && !on[i - 1]) { if (Math.abs(i * hop - s.start) < reach) { s.start = Math.max(0, i * hop - 0.05); break; } }
    const j0 = Math.max(0, Math.floor((s.end - reach) / hop)), j1 = Math.min(on.length - 1, Math.floor((s.end + reach) / hop));
    let bestEnd = -1;
    for (let j = j0; j <= j1; j++) if (on[j] && !on[j + 1]) { if (bestEnd < 0 || Math.abs(j * hop - s.end) < Math.abs(bestEnd - s.end)) bestEnd = j * hop; }
    if (bestEnd > s.start + 0.3) s.end = Math.min(dur, bestEnd + 0.12);
  }
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].end) { const m = (out[i].start + out[i - 1].end) / 2; out[i - 1].end = m; out[i].start = m; }
  return out.filter((s) => s.end - s.start > 0.2);
}
