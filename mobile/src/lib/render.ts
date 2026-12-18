// 成片和封面都在画布上画，预览和导出共用同一套绘制函数，所见即所得
import { computeLayout, H, palette, SAFE, W, type Card, type Cue, type Edit } from "./layout";
import { drawHighlighted, font, KO, loadFontsFor, plain, roundRect, setSpacing, wrap, ZH } from "./text";
import { audioCtx, extOf, keepAwake, pickRecorderType, seek, type Crop } from "./media";

export type Layers = { title?: boolean; video?: boolean; subtitles?: boolean; cards?: boolean };
export type FrameCtx = { edit: Edit; pal: string; crop: Crop };

export const videoHOf = (crop: Crop) => Math.round((W * crop.h) / crop.w);
export const allTexts = (e: Edit) => [...e.title, e.credit, ...e.cues.flatMap((c) => [c.orig, c.zh]), ...e.cards.flatMap((c) => [c.word, c.mean]), e.coverHook.orig, e.coverHook.zh, "今日韩语素材：0123456789"];

function subtitleBlock(ctx: CanvasRenderingContext2D, cue: Cue, mode: Edit["subMode"], YT: boolean, top: number, pal: ReturnType<typeof palette>) {
  const maxW = W - SAFE.side * 2;
  const origLines = mode === "bilingual" ? (ctx.font = font(900, 52, KO), wrap(ctx, cue.orig, maxW)) : [];
  const zhSize = mode === "bilingual" ? (YT ? 42 : 40) : YT ? 42 : 46;
  const zhW = YT ? 500 : 700;
  ctx.font = font(zhW, zhSize);
  const zhLines = wrap(ctx, cue.zh, maxW - (YT ? 28 : 0));
  const origH = origLines.length * 52 * 1.32;
  const gap = origLines.length ? 14 : 0;
  const zhLH = zhSize * 1.4;
  const blockH = origH + gap + zhLines.length * zhLH + (YT ? 6 : 0);
  // YT 模式：整块贴着安全线往上排，绝不越过 y=1480
  let y = YT ? Math.min(top, SAFE.bottom - blockH) : top;
  ctx.textBaseline = "middle";
  setSpacing(ctx, 0);
  ctx.font = font(900, 52, KO);
  for (const l of origLines) { drawHighlighted(ctx, l, W / 2, y + 26 * 1.32, pal.accent, pal.accent); y += 52 * 1.32; }
  y += gap;
  ctx.font = font(zhW, zhSize);
  for (const l of zhLines) {
    if (YT) {
      const w = ctx.measureText(l).width + 28;
      ctx.fillStyle = "rgba(8,8,8,0.72)";
      roundRect(ctx, W / 2 - w / 2, y, w, zhLH, 6);
      ctx.fill();
    }
    drawHighlighted(ctx, l, W / 2, y + zhLH / 2, YT ? "#fff" : pal.zh, YT ? "#fff" : pal.zh);
    y += zhLH;
  }
}

function vocabCard(ctx: CanvasRenderingContext2D, card: Card, t: number, YT: boolean, top: number, pal: ReturnType<typeof palette>) {
  const inT = t - card.start, outT = card.end - t;
  const k = Math.max(0, Math.min(1, inT / 0.25, outT / 0.2));
  const dy = 18 * (1 - Math.min(1, inT / 0.25));
  ctx.save();
  ctx.globalAlpha = k;
  ctx.textBaseline = "middle";
  setSpacing(ctx, 0);
  ctx.font = font(900, 46, KO);
  const ww = ctx.measureText(card.word).width;
  ctx.font = font(700, 34);
  const mw = ctx.measureText(card.mean).width;
  const w = Math.min(W - 72, 28 + ww + 18 + 2 + 18 + mw + 28);
  const h = 84;
  const x = YT ? 36 : (W - w) / 2;
  const y = top + dy;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(28,28,30,0.82)");
  g.addColorStop(1, "rgba(10,10,12,0.78)");
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 24);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255,255,255,0.32)";
  ctx.stroke();
  let cx = x + 28;
  ctx.textAlign = "left";
  ctx.font = font(900, 46, KO);
  ctx.fillStyle = pal.accent;
  ctx.fillText(card.word, cx, y + h / 2);
  cx += ww + 18;
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(cx, y + h / 2 - 18, 2, 36);
  cx += 2 + 18;
  ctx.font = font(700, 34);
  ctx.fillStyle = "#fff";
  ctx.fillText(card.mean, cx, y + h / 2);
  ctx.restore();
}

export function drawTitle(ctx: CanvasRenderingContext2D, e: Edit, pal: ReturnType<typeof palette>, size: number, top: number) {
  ctx.textBaseline = "middle";
  ctx.font = font(900, size);
  setSpacing(ctx, 4);
  e.title.forEach((line, i) => drawHighlighted(ctx, line, W / 2, top + size * 1.22 * (i + 0.5), "#fff", pal.accent));
  setSpacing(ctx, 0);
}

// 画成片的一帧：t 是成片时间（秒），视频元素已经停在对应位置
export function drawClipFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement | null, t: number, f: FrameCtx, layers: Layers = { title: true, video: true, subtitles: true, cards: true }) {
  const { edit: e, crop } = f;
  const pal = palette(f.pal);
  const vh = videoHOf(crop);
  const L = computeLayout(vh, e.title.length, e.subMode);
  ctx.clearRect(0, 0, W, H);
  if (layers.video !== false) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); }
  if (layers.title !== false) drawTitle(ctx, e, pal, L.titleSize, SAFE.top);
  if (layers.video !== false) {
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = font(500, 22);
    setSpacing(ctx, 1);
    ctx.fillStyle = "#8a8a8a";
    ctx.fillText(e.credit, W / 2, L.creditTop + L.creditH / 2);
    setSpacing(ctx, 0);
    if (video && video.readyState >= 2) ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, L.videoTop, W, vh);
  }
  if (layers.subtitles !== false) { const cue = e.cues.find((c) => t >= c.start && t < c.end); if (cue) subtitleBlock(ctx, cue, e.subMode, L.YT, L.subTop, pal); }
  if (layers.cards !== false) { const card = e.cards.find((c) => t >= c.start && t < c.end); if (card) vocabCard(ctx, card, t, L.YT, L.cardTop, pal); }
}

// ---------- 封面（3:4，1080×1440）四种版式，同 Cover.tsx ----------
export function drawCover(ctx: CanvasRenderingContext2D, frame: CanvasImageSource & { width: number; height: number }, e: Edit, palId: string, style: string) {
  const pal = palette(palId);
  const CW = 1080, CH = 1440;
  const fh = Math.round((CW * frame.height) / frame.width);
  const cover = (x: number, y: number, w: number, h: number) => {
    const s = Math.max(w / frame.width, h / frame.height);
    const sw = w / s, sh = h / s;
    ctx.drawImage(frame, (frame.width - sw) / 2, (frame.height - sh) / 2, sw, sh, x, y, w, h);
  };
  ctx.clearRect(0, 0, CW, CH);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  if (style === "poster") {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, CW, CH);
    cover(0, 0, CW, CH);
    const g = ctx.createLinearGradient(0, 0, 0, CH);
    g.addColorStop(0.35, "rgba(0,0,0,0)"); g.addColorStop(0.78, "rgba(0,0,0,.85)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
    const lines = e.title.map(plain);
    let y = CH - 90 - lines.length * 150 * 1.08;
    ctx.font = font(900, 58, KO);
    drawHighlighted(ctx, e.coverHook.orig, 60, y - 40, pal.accent, pal.accent, "left", { w: 10, color: "#000" });
    ctx.font = font(900, 150);
    lines.forEach((l, i) => drawHighlighted(ctx, l, 60, y + 150 * 1.08 * (i + 0.5), i === 0 ? "#fff" : pal.accent, pal.accent, "left", { w: 16, color: "#000" }));
    return;
  }
  if (style === "card") {
    ctx.fillStyle = "#f6f3ec"; ctx.fillRect(0, 0, CW, CH);
    cover(0, 0, CW, 900);
    ctx.font = font(900, 92);
    e.title.map(plain).forEach((l, i) => drawHighlighted(ctx, l, 50, 40 + 92 * 1.12 * (i + 0.5), "#fff", "#fff", "left", { w: 12, color: "#000" }));
    ctx.font = font(900, 40); setSpacing(ctx, 6); ctx.fillStyle = "#d93a2b"; ctx.fillText("今日韩语", 60, 990); setSpacing(ctx, 0);
    ctx.font = font(900, 100, KO); ctx.fillStyle = "#111";
    const ko = wrap(ctx, e.coverHook.orig, CW - 120);
    let y = 1060;
    ko.slice(0, 2).forEach((l) => { ctx.fillText(l, 60, y + 60); y += 120; });
    ctx.fillRect(60, y + 26, 120, 6);
    ctx.font = font(700, 60); ctx.fillStyle = "#444";
    wrap(ctx, e.coverHook.zh, CW - 120).slice(0, 2).forEach((l, i) => ctx.fillText(l, 60, y + 98 + i * 76));
    return;
  }
  if (style === "reels") {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, CW, CH);
    cover(0, 0, CW, CH);
    const g = ctx.createLinearGradient(0, 0, 0, CH);
    g.addColorStop(0.45, "rgba(0,0,0,0)"); g.addColorStop(0.7, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,.72)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
    const lh = 64 * 1.32;
    const bottom = CH - 150;
    const sub = 24 + 18;
    let y = bottom - sub - e.title.length * lh;
    ctx.font = font(700, 64);
    ctx.shadowColor = "rgba(0,0,0,.3)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 1;
    e.title.forEach((l, i) => drawHighlighted(ctx, l, 72, y + lh * (i + 0.5), "#fff", pal.accent, "left"));
    ctx.shadowColor = "transparent";
    ctx.font = font(600, 24, KO); ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.fillText(e.coverHook.orig, 72, bottom - 12);
    return;
  }
  // band：黑底两行大标题 + 原片画面 + 黄韩白中钩子
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, CW, CH);
  const TALL = 390 + fh + 200 > CH;
  setSpacing(ctx, 4);
  if (TALL) {
    ctx.font = font(900, 96);
    e.title.forEach((l, i) => drawHighlighted(ctx, l, CW / 2, 48 + 96 * 1.2 * (i + 0.5), "#fff", pal.accent));
    setSpacing(ctx, 0);
    const imgTop = Math.max(300, CH - fh);
    ctx.drawImage(frame, 0, imgTop, CW, fh);
    const pill = (text: string, f: string, color: string, cy: number) => {
      ctx.font = f;
      const w = ctx.measureText(text).width + 36;
      const h = parseInt(f.split(" ")[1]) * 1.35;
      ctx.fillStyle = "rgba(8,8,8,0.72)";
      roundRect(ctx, CW / 2 - w / 2, cy - h / 2, w, h, 8); ctx.fill();
      ctx.fillStyle = color; ctx.textAlign = "center"; ctx.fillText(text, CW / 2, cy); ctx.textAlign = "left";
    };
    pill(e.coverHook.zh, font(700, 40), "#fff", CH - 26 - 30);
    pill(e.coverHook.orig, font(900, 52, KO), pal.accent, CH - 26 - 60 - 8 - 38);
    return;
  }
  ctx.font = font(900, 112);
  e.title.forEach((l, i) => drawHighlighted(ctx, l, CW / 2, 70 + 112 * 1.2 * (i + 0.5), "#fff", pal.accent));
  setSpacing(ctx, 0);
  ctx.drawImage(frame, 0, 390, CW, fh);
  ctx.textAlign = "center";
  ctx.font = font(900, 70, KO); ctx.fillStyle = pal.accent;
  ctx.fillText(e.coverHook.orig, CW / 2, 390 + fh + 36 + 50);
  ctx.font = font(700, 50); ctx.fillStyle = "#fff";
  ctx.fillText(e.coverHook.zh, CW / 2, 390 + fh + 36 + 100 + 10 + 30);
  ctx.textAlign = "left";
}

// ---------- 导出：画布 + 原声实时录制（成片多长就要录多久，期间别锁屏、别切走） ----------
// 画面用静音的 video 元素（iPhone 允许自动播放），声音用解码好的 AudioBuffer 走 WebAudio（不需要再点一次），时间以声音为准
export type ExportOpts = { video: HTMLVideoElement; audio: AudioBuffer | null; start: number; end: number; frame: FrameCtx; layers?: Layers; onProgress?: (p: number) => void; signal?: { cancelled: boolean } };

export async function exportClip(o: ExportOpts): Promise<{ blob: Blob; mime: string; ext: string }> {
  await loadFontsFor(allTexts(o.frame.edit));
  const mime = pickRecorderType();
  if (!mime || typeof MediaRecorder === "undefined") throw new Error("这个浏览器不支持录制视频：iPhone 请用 Safari（iOS 15 以上），安卓请用 Chrome");
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  const v = o.video;
  v.muted = true;
  const ac = audioCtx();
  if (ac.state !== "running") await ac.resume().catch(() => {});
  if (o.audio && ac.state !== "running") throw new Error("声音没有解锁：回到页面点一下「继续导出」");
  const dest = ac.createMediaStreamDestination();
  const stream: MediaStream | null = (cv as any).captureStream ? (cv as any).captureStream(30) : null;
  if (!stream) throw new Error("这个浏览器不支持录制画布：请把 iOS 更新到 15 以上，用 Safari 打开");
  const tracks = [...stream.getVideoTracks(), ...(o.audio ? dest.stream.getAudioTracks() : [])];
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  await seek(v, o.start);
  drawClipFrame(ctx, v, 0, o.frame, o.layers);
  await keepAwake(true);
  let raf = 0;
  let node: AudioBufferSourceNode | null = null;
  const dur = o.end - o.start;
  try {
    rec.start(1000);
    await v.play().catch(() => {});
    let t0 = performance.now() / 1000;
    let clock = () => performance.now() / 1000 - t0;
    if (o.audio) {
      node = ac.createBufferSource();
      node.buffer = o.audio;
      node.connect(dest);
      const at = ac.currentTime + 0.05;
      node.start(at, o.start, dur + 0.1);
      clock = () => ac.currentTime - at;
    }
    t0 = performance.now() / 1000;
    await new Promise<void>((res, rej) => {
      const tick = () => {
        if (o.signal?.cancelled) { rej(new Error("已取消")); return; }
        const t = Math.max(0, clock());
        // 画面跟着声音走：差太多就把视频拉回来
        if (Math.abs(v.currentTime - o.start - t) > 0.25 && !v.seeking) v.currentTime = o.start + t;
        if (v.paused && !v.ended) v.play().catch(() => {});
        drawClipFrame(ctx, v, t, o.frame, o.layers);
        o.onProgress?.(Math.min(1, t / dur));
        if (t >= dur) { res(); return; }
        raf = requestAnimationFrame(tick);
      };
      v.onerror = () => rej(new Error("播放原片出错"));
      raf = requestAnimationFrame(tick);
    });
  } finally {
    cancelAnimationFrame(raf);
    v.pause();
    try { node?.stop(); node?.disconnect(); } catch {}
    if (rec.state !== "inactive") rec.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());
    await keepAwake(false);
  }
  const blob = new Blob(chunks, { type: mime.split(";")[0] });
  if (blob.size < 10000) throw new Error("录出来的视频是空的：导出时请保持屏幕亮着、停在这个页面");
  return { blob, mime: mime.split(";")[0], ext: extOf(mime) };
}
