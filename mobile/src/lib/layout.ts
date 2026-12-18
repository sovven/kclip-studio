// 版式：照搬 xhs-bilingual-clip 的 Remotion 模板（1080×1920 黑底、两行大标题、原片原尺寸、双语字幕、单词卡、小红书安全区）
export type Cue = { start: number; end: number; orig: string; zh: string };
export type Card = { word: string; mean: string; start: number; end: number };
export type Edit = {
  title: string[]; // 两行，[方括号] 内高亮
  credit: string;
  cues: Cue[];
  cards: Card[];
  coverHook: { orig: string; zh: string };
  coverAt: number;
  subMode: "bilingual" | "zh";
};

export const PALETTES = {
  yellow: { name: "字幕黄", accent: "#ffde3b", zh: "#ffffff", ink: "#111111" },
  apricot: { name: "奶油杏", accent: "#f6c790", zh: "#f2e2c1", ink: "#2b1e10" },
  mint: { name: "薄荷", accent: "#a3ede5", zh: "#f4f2e6", ink: "#0f2e2b" },
  rose: { name: "雾粉", accent: "#f2b3c3", zh: "#f7ecef", ink: "#3a1420" },
  haze: { name: "灰蓝", accent: "#b0c8d3", zh: "#f3e3d3", ink: "#1a2a33" },
} as const;
export type PaletteId = keyof typeof PALETTES;
export const palette = (id: string) => PALETTES[(id in PALETTES ? id : "yellow") as PaletteId];

export const COVER_STYLES = [
  { id: "band", name: "黑底大标题" },
  { id: "poster", name: "大字报" },
  { id: "card", name: "韩中对照卡" },
  { id: "reels", name: "Reels 款" },
] as const;

export const W = 1080, H = 1920, FPS = 30;
export const SAFE = { top: 150, bottom: 1480, side: 140 };

export function computeLayout(videoH: number, lines: number, subMode: Edit["subMode"]) {
  const SUB_SPACE = subMode === "zh" ? 130 : 200;
  const titleBottom = (size: number) => SAFE.top + Math.round(size * 1.22 * lines);
  const CREDIT_H = 30, CREDIT_GAP = 22;
  const slack = (size: number) => Math.round(size * 0.12);
  const creditBlock = (size: number) => CREDIT_GAP - slack(size) + CREDIT_H + CREDIT_GAP;
  const YT = titleBottom(104) + creditBlock(104) + 18 + videoH + 24 + SUB_SPACE > SAFE.bottom;
  const titleSize = YT ? 80 : 104;
  const creditTop = titleBottom(titleSize) + CREDIT_GAP - slack(titleSize);
  const videoTop = creditTop + CREDIT_H + CREDIT_GAP;
  const subTop = YT ? SAFE.bottom - 76 : videoTop + videoH + 24;
  const cardTop = YT ? videoTop + 28 : subTop + SUB_SPACE;
  return { YT, titleSize, creditTop, creditH: CREDIT_H, videoTop, subTop, cardTop };
}
