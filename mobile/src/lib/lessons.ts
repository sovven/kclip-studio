// 经验本：从每次纠正里学，以后做视频、改视频、检查文案都遵守（存本机）
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { askJSON } from "./ai";

export type Rule = { id: string; rule: string; why: string; hits: number; pinned: boolean; from: string[]; at: number };
export type LogItem = { at: number; action: "add" | "merge" | "skip" | "error"; rule?: string; why: string; src?: { job?: string; title?: string; kind?: string; text?: string } };
const MAX = 30;

type S = { rules: Rule[]; log: LogItem[]; setRules: (r: Rule[]) => void; push: (l: LogItem) => void };
export const useLessons = create<S>()(persist((set) => ({
  rules: [], log: [],
  setRules: (rules) => set({ rules }),
  push: (l) => set((s) => ({ log: [l, ...s.log].slice(0, 40) })),
}), { name: "kclip-lessons" }));

export const ranked = (rules = useLessons.getState().rules) => [...rules].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.hits - a.hits || b.at - a.at);
export const lessonsNote = () => { const r = ranked(); return r.length ? `\n- 用户以前纠正过、要长期遵守的规则（经验本）：\n${r.map((x) => `  · ${x.rule}`).join("\n")}` : ""; };

let chain: Promise<unknown> = Promise.resolve();
export function learnFrom(ev: { kind: "caption-edit" | "revise" | "chat"; text?: string; before?: string; after?: string; job?: { id: string; title?: string } }) {
  chain = chain.then(() => judge(ev)).catch((e) => useLessons.getState().push({ at: Date.now(), action: "error", why: String(e.message).slice(0, 120), src: { kind: ev.kind } }));
}

async function judge({ kind, text, before, after, job }: Parameters<typeof learnFrom>[0]) {
  const st = useLessons.getState();
  const list = st.rules.map((r) => `${r.id}: ${r.rule}（被提到 ${r.hits} 次）`).join("\n") || "（还没有）";
  const what = kind === "caption-edit"
    ? `用户亲手改了小红书文案。\n改前：\n${String(before).slice(0, 1500)}\n改后：\n${String(after).slice(0, 1500)}`
    : `用户对成片提的修改意见${kind === "chat" ? "（对话里确认的方案，括号里是用户原话）" : ""}：\n「${String(text).slice(0, 1500)}」`;
  const arr = await askJSON<any[]>(`你在维护一个"韩语学习小红书短视频工作台"的经验本：把用户的纠正提炼成以后做视频要长期遵守的规则。现在判断这次反馈值不值得记。
${what}

判断标准：
- 记（add）：以后别的视频也会遇到的问题或用户的稳定偏好（版式、措辞风格、出处写法、字幕翻译习惯、选什么做单词卡、封面要求等）。
- 合并（merge）：和已有某条意思相同或相近 → 给出那条的 id，并写一条合并后更准确的规则。和已有某条矛盾 → 也用 merge 覆盖那条，以这次为准，不要两条并存。
- 跳过（skip）：只针对这条视频具体内容的一次性修改（比如某句听错了、某个词翻错了），没有普遍性；或者太含糊、说不出可执行的规则。但如果它暴露的是一类反复会犯的错（比如"韩文和中文对不上"），就提炼成通用规则记下。
规则要具体可执行，一句话，中文，≤40 字，不要写这条视频的具体内容。

已有规则：
${list}

一条反馈里常常有好几点，逐点判断，每点一个对象（最多 3 个）。
只输出 JSON 数组：[{"action":"add|merge|skip","id":"merge 时填已有规则 id","rule":"规则（skip 时留空）","why":"一句话说明为什么记/合并/跳过"}]`, { fast: true }, "[");
  let rules = [...useLessons.getState().rules];
  for (const r of (Array.isArray(arr) ? arr : [arr]).slice(0, 3)) {
    const rule = String(r.rule || "").trim().slice(0, 80);
    const old = r.action === "merge" && rules.find((x) => x.id === r.id);
    if (old && rule) rules = rules.map((x) => (x === old ? { ...x, rule, hits: x.hits + 1, at: Date.now(), from: job && !x.from.includes(job.id) ? [...x.from, job.id] : x.from } : x));
    else if ((r.action === "add" || r.action === "merge") && rule) {
      rules.push({ id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, rule, why: String(r.why || ""), hits: 1, pinned: false, from: job ? [job.id] : [], at: Date.now() });
      while (rules.length > MAX) { const drop = ranked(rules).filter((x) => !x.pinned).at(-1); if (!drop) break; rules = rules.filter((x) => x !== drop); }
    }
    useLessons.getState().push({ at: Date.now(), action: old ? "merge" : rule && r.action !== "skip" ? "add" : "skip", rule: r.action === "skip" ? "" : rule, why: String(r.why || "").slice(0, 160), src: { job: job?.id, title: job?.title, kind, text: String(text || after || "").slice(0, 120) } });
  }
  useLessons.getState().setRules(rules);
}
