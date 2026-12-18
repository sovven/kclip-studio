// 画布上排字：韩文按词断行（keep-all），中文按字断行，标点不放行首
export const ZH = `"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`;
export const KO = `"Noto Sans KR", "Noto Sans SC", "Apple SD Gothic Neo", sans-serif`;
export const font = (weight: number, size: number, fam = ZH) => `${weight} ${size}px ${fam}`;

const NO_START = /^[，。、！？；：,.!?;:)\]）」』”’》%…~～]/;
function tokens(s: string) {
  const out: string[] = [];
  const re = /[\u3400-\u9fff\uf900-\ufaff]|[^\s\u3400-\u9fff\uf900-\ufaff]+|\s+/g;
  for (const m of s.matchAll(re)) out.push(m[0]);
  // 标点粘到前一个 token 上
  const merged: string[] = [];
  for (const t of out) {
    if (merged.length && NO_START.test(t) && !/^\s/.test(t)) merged[merged.length - 1] += t;
    else merged.push(t);
  }
  return merged;
}

export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  for (const para of String(text || "").split("\n")) {
    let cur = "";
    for (const t of tokens(para)) {
      const next = cur + t;
      if (cur.trim() && ctx.measureText(next.trimEnd()).width > maxW) {
        lines.push(cur.trim());
        cur = /^\s+$/.test(t) ? "" : t;
      } else cur = next;
    }
    lines.push(cur.trim());
  }
  return lines.filter((l, i, a) => l || a.length === 1);
}

export function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  if ("letterSpacing" in ctx) (ctx as any).letterSpacing = `${px}px`;
}

// "[金英哲]式英语" → 方括号内用强调色；居中画一行
export function drawHighlighted(ctx: CanvasRenderingContext2D, line: string, cx: number, y: number, base: string, accent: string, align: "center" | "left" = "center", stroke?: { w: number; color: string }) {
  const parts = line.split(/(\[[^\]]+\])/).filter(Boolean).map((p) => (p.startsWith("[") ? { t: p.slice(1, -1), c: accent } : { t: p, c: base }));
  const total = parts.reduce((s, p) => s + ctx.measureText(p.t).width, 0);
  let x = align === "center" ? cx - total / 2 : cx;
  ctx.textAlign = "left";
  for (const p of parts) {
    if (stroke) { ctx.lineJoin = "round"; ctx.lineWidth = stroke.w; ctx.strokeStyle = stroke.color; ctx.strokeText(p.t, x, y); }
    ctx.fillStyle = p.c;
    ctx.fillText(p.t, x, y);
    x += ctx.measureText(p.t).width;
  }
}
export const plain = (t: string) => t.replace(/[[\]]/g, "");

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 画布用的字体要先加载（按实际要画的字加载对应的字库分片）
export async function loadFontsFor(texts: string[]) {
  const sample = [...new Set(texts.join("").replace(/\s/g, ""))].join("") || "가나다中文";
  const fams = ['"Noto Sans SC"', '"Noto Sans KR"'];
  const weights = [500, 700, 900];
  try {
    await Promise.race([
      Promise.all(fams.flatMap((f) => weights.map((w) => document.fonts.load(`${w} 40px ${f}`, sample)))),
      new Promise((r) => setTimeout(r, 8000)),
    ]);
  } catch {}
}
