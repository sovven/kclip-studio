// 打包和分享：成片、封面、文案一键打成 zip；剪映分层素材（底片、透明标题、字幕 srt/ass、样式说明）
import { zipSync, strToU8 } from "fflate";
import { blobGet, blobSet, dropUrl } from "./db";
import { palette, W, H, type Edit } from "./layout";
import { canvasBlob } from "./media";
import { allTexts, drawClipFrame, exportClip } from "./render";
import { loadFontsFor } from "./text";
import { decodeAudio } from "./media";
import { getJob, openSrc, useJobs, type Job } from "./jobs";

const safeName = (s: string) => (s || "作品").replace(/[\\/:*?"<>|\n]+/g, " ").trim().slice(0, 40) || "作品";

const ts = (s: number) => { const ms = Math.round(s * 1000); const p = (n: number, w = 2) => String(n).padStart(w, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
const one = (s: string) => s.replace(/\n/g, " ");
const srt = <T extends { start: number; end: number }>(items: T[], text: (c: T) => string) => "\ufeff" + items.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${text(c)}\n`).join("\n");
const assColor = (hex: string) => "&H" + hex.slice(5, 7) + hex.slice(3, 5) + hex.slice(1, 3) + "&";

export function subtitleFiles(e: Edit, palId: string): Record<string, string> {
  const PAL = palette(palId);
  const at = (s: number) => { const cs = Math.round(s * 100); const p = (n: number) => String(n).padStart(2, "0"); return `${Math.floor(cs / 360000)}:${p(Math.floor(cs / 6000) % 60)}:${p(Math.floor(cs / 100) % 60)}.${p(cs % 100)}`; };
  const BS = "\\";
  const tag = (t: string) => `{${BS}${t}}`;
  const hl = (t: string) => t.replace(/\[([^\]]+)\]/g, `${tag("c" + assColor(PAL.accent))}$1${tag("c&HFFFFFF&")}`);
  const br = (t: string) => t.split("\n").join(`${BS}N`);
  const END = Math.max(1, ...e.cues.map((c) => c.end)) + 1;
  const c6 = (hex: string) => assColor(hex).slice(2, -1);
  const ev = (a: number, b: number, style: string, text: string) => `Dialogue: 0,${at(a)},${at(b)},${style},,0,0,0,,${text}`;
  const ass = [
    "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "WrapStyle: 0", "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: 标题,Noto Sans SC Black,104,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,4,0,1,0,0,8,40,40,150,1",
    `Style: 原声,Noto Sans KR Black,52,&H00${c6(PAL.accent)},&H00${c6(PAL.accent)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,140,140,1172,1`,
    `Style: 中文,Noto Sans SC Bold,40,&H00${c6(PAL.zh)},&H00${c6(PAL.zh)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,140,140,1300,1`,
    `Style: 词卡,Noto Sans KR Black,40,&H00${c6(PAL.ink)},&H00${c6(PAL.ink)},&H00${c6(PAL.accent)},&H00${c6(PAL.accent)},-1,0,0,0,100,100,0,0,3,12,0,8,140,140,1392,1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ev(0, END, "标题", tag("an8") + tag("pos(540,120)") + e.title.map(hl).join(`${BS}N`)),
    ...e.cues.map((c) => ev(c.start, c.end, "原声", br(c.orig))),
    ...e.cues.map((c) => ev(c.start, c.end, "中文", br(c.zh))),
    ...e.cards.map((c) => ev(c.start, c.end, "词卡", `${c.word}  ${tag("c" + assColor(PAL.zh))}${tag("3c" + assColor("#000000"))}${tag("4c" + assColor("#000000"))}${c.mean}`)),
  ].join("\n");
  return {
    "原声字幕.srt": srt(e.cues, (c) => one(c.orig)),
    "中文字幕.srt": srt(e.cues, (c) => one(c.zh)),
    "双语字幕.srt": srt(e.cues, (c) => `${one(c.orig)}\n${one(c.zh)}`),
    "重点表达.srt": srt(e.cards, (c) => `${c.word}  ${c.mean}`),
    "全部文字.ass": "\ufeff" + ass,
    "标题与样式.txt": [
      "画布 1080x1920（9:16），黑底",
      `标题两行（思源黑体/Noto Sans SC Heavy，104px，白色，关键词 ${PAL.accent}，居中，顶部约 y=150）`,
      ...e.title.map((t, i) => `  第${i + 1}行：${t}（方括号内的字用强调色）`),
      `出处：${e.credit}（22px，灰色 #8a8a8a，标题下方）`,
      "原片位置：底片里已经摆好",
      `原声字幕：${PAL.accent}，粗体约 52px，原片下方居中，左右各留 140px`,
      `中文字幕：${PAL.zh}，粗体约 40px，在原声字幕下方`,
      `单词卡：深色玻璃圆角胶囊，单词 ${PAL.accent}，释义白色`,
      "小红书安全区：顶部 150px、底部 y>1480、右侧 140px 会被界面挡住，不要放字",
      "",
      "剪映导入：文本 → 本地字幕 → 导入 原声字幕.srt 和 中文字幕.srt（会变成两条字幕轨，分别设样式）",
    ].join("\n"),
  };
}

const u8 = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

// 透明标题 PNG（1080×1920）
export async function titlePng(j: Job) {
  await loadFontsFor(allTexts(j.edit!));
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  drawClipFrame(cv.getContext("2d")!, null, 0, { edit: j.edit!, pal: j.palette, crop: j.crop! }, { title: true, video: false, subtitles: false, cards: false });
  return canvasBlob(cv, "image/png");
}

// 底片：黑底 + 原片 + 出处 + 原声，没有标题和字幕（实时录制，和成片一样长）
export async function exportBase(id: string, onProgress?: (p: number) => void, signal?: { cancelled: boolean }) {
  const j = getJob(id)!;
  const src = await openSrc(j);
  try {
    const res = await exportClip({ video: src.v, audio: await decodeAudio(src.blob), start: j.trim.start, end: j.trim.end, frame: { edit: j.edit!, pal: j.palette, crop: j.crop! }, layers: { title: false, video: true, subtitles: false, cards: false }, onProgress, signal });
    const key = `base:${id}`;
    await blobSet(key, res.blob);
    dropUrl(key);
    useJobs.getState().patch(id, { stage: "剪映底片已导出" });
    return { blob: res.blob, ext: res.ext };
  } finally { src.close(); }
}

export async function jianyingZip(id: string) {
  const j = getJob(id)!;
  const base = await blobGet(`base:${id}`);
  const files: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(subtitleFiles(j.edit!, j.palette))) files[`剪映素材/${k}`] = strToU8(v);
  files["剪映素材/标题_透明.png"] = await u8(await titlePng(j));
  if (base) files[`剪映素材/底片_无标题无字幕.${base.type.includes("mp4") ? "mp4" : "webm"}`] = await u8(base);
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" });
}

// 成片 + 封面 + 文案（+ 剪映素材）一起打包
export async function deliveryZip(id: string, withJianying = false, requireComplete = false) {
  const j = getJob(id)!;
  const name = safeName(j.zhTitle || j.title);
  const files: Record<string, Uint8Array> = {};
  const out = j.out && (await blobGet(j.out.key));
  if (out) files[`${name}/成片.${j.out!.ext}`] = await u8(out);
  const cover = j.cover && (await blobGet(j.cover.key));
  if (requireComplete && (!out?.size || !cover?.size || !j.caption?.trim())) throw new Error("成片、封面和文案都完成后才能分享完整 ZIP");
  if (cover) files[`${name}/封面.jpg`] = await u8(cover);
  if (j.caption) files[`${name}/小红书文案.txt`] = strToU8(j.caption);
  if (withJianying && j.edit) {
    for (const [k, v] of Object.entries(subtitleFiles(j.edit, j.palette))) files[`${name}/剪映素材/${k}`] = strToU8(v);
    files[`${name}/剪映素材/标题_透明.png`] = await u8(await titlePng(j));
    const base = await blobGet(`base:${id}`);
    if (base) files[`${name}/剪映素材/底片_无标题无字幕.${base.type.includes("mp4") ? "mp4" : "webm"}`] = await u8(base);
  }
  return { blob: new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: "application/zip" }), name: `${name}.zip` };
}

// ---------- 分享 / 保存 ----------
import { cap, IN_CLAUDE } from "./platform";
export const canShareFiles = (files: File[]) => {
  try { return typeof navigator.share === "function" && !!navigator.canShare?.({ files }); } catch { return false; }
};

// iPhone：弹出系统分享面板，可以「存储视频」进相册、发微信、存到文件；不支持时就下载
// Claude 网页版：交给 Claude 的保存功能（iPhone 上同样弹出系统分享面板）
export async function shareFiles(files: File[], text?: string): Promise<"shared" | "downloaded" | "cancelled"> {
  if (IN_CLAUDE) {
    const d = await cap("downloads");
    if (!d) throw new Error("这里保存不了文件：请在 Claude App 或 claude.ai 里打开这个网页");
    for (const f of files) {
      try { await d.save({ filename: f.name, data: f }); }
      catch (e: any) {
        if (e?.code === "declined") return "cancelled";
        if (e?.code === "rejected_extension") throw new Error(`这种文件（${f.name.split(".").pop()}）在 Claude 里存不了`);
        if (e?.code === "host_unavailable") throw new Error("这个 App 存不了文件：用浏览器打开 claude.ai 再存");
        throw new Error(`保存失败：${e?.message || e?.code || e}`);
      }
    }
    return "shared";
  }
  if (canShareFiles(files)) {
    try { await navigator.share({ files, ...(text ? { text } : {}) }); return "shared"; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  for (const f of files) download(f, f.name);
  return "downloaded";
}
export function download(b: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(b);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function copyText(t: string) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
export const fileOf = (b: Blob, name: string) => new File([b], name, { type: b.type || "application/octet-stream" });
export { safeName };
