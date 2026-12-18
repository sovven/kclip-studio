// 两个版本共用一套代码：
// - web：GitHub Pages 上的手机网页，AI 用你自己填的 Key（Gemini / GPT / Claude / 中转站）
// - claude：放在 Claude 里的网页，AI 直接用看网页的人自己的 Claude 会员，不用填 Key
export const TARGET: "web" | "claude" = (import.meta.env.VITE_TARGET as "web" | "claude") || "web";
export const IN_CLAUDE = TARGET === "claude";

type Use = (name: string) => Promise<any>;
const use: Use | undefined = (globalThis as any).claude?.use;
const memo = new Map<string, Promise<any>>();
export function cap(name: string): Promise<any> {
  if (!use) return Promise.resolve(null);
  if (!memo.has(name)) memo.set(name, use(name).catch(() => null));
  return memo.get(name)!;
}
