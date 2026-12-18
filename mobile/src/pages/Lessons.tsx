import { useState } from "react";
import { Pin, Trash2, Plus, Check } from "lucide-react";
import { ranked, useLessons } from "../lib/lessons";
import { useNav } from "../lib/nav";
import { Sheet, askConfirm } from "../components/ui";

const ACT: Record<string, string> = { add: "记下", merge: "合并", skip: "跳过", error: "出错" };
export default function Lessons() {
  const nav = useNav();
  const { rules, log, setRules } = useLessons();
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const save = (id: string) => { setRules(id === "new" ? [...rules, { id: `r${Date.now().toString(36)}`, rule: text.trim(), why: "自己加的", hits: 1, pinned: true, from: [], at: Date.now() }] : rules.map((r) => (r.id === id ? { ...r, rule: text.trim() } : r))); setEditing(null); };
  return (
    <Sheet open full onClose={() => nav.back()} title="经验本">
      <div className="sub" style={{ margin: "0 4px 12px" }}>你改文案、提修改意见时，AI 会判断值不值得记成长期规则。以后做视频、改视频、检查文案都会遵守。最多 30 条，钉住的不会被挤掉。</div>
      <div className="card">
        {ranked(rules).map((r) => (
          <div key={r.id} className="kv" style={{ alignItems: "flex-start" }}>
            {editing === r.id ? (
              <div className="grow"><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn sm primary" style={{ marginTop: 6 }} onClick={() => save(r.id)}><Check size={14} />保存</button></div>
            ) : (
              <div className="grow" onClick={() => { setEditing(r.id); setText(r.rule); }}>{r.rule}<div className="muted">{r.why}{r.hits > 1 ? ` · 提到 ${r.hits} 次` : ""}</div></div>
            )}
            <button className="icon-btn" aria-label="钉住" style={{ opacity: r.pinned ? 1 : 0.4 }} onClick={() => setRules(rules.map((x) => (x.id === r.id ? { ...x, pinned: !x.pinned } : x)))}><Pin size={15} /></button>
            <button className="icon-btn" aria-label="删除" onClick={async () => (await askConfirm("删除这条规则？", "删除")) && setRules(rules.filter((x) => x.id !== r.id))}><Trash2 size={15} /></button>
          </div>
        ))}
        {!rules.length && <div className="sub">还没有规则。</div>}
        {editing === "new" ? (
          <div style={{ marginTop: 8 }}><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="比如：出处统一写「来源：频道名」" /><button className="btn sm primary" style={{ marginTop: 6 }} disabled={!text.trim()} onClick={() => save("new")}><Check size={14} />添加</button></div>
        ) : <button className="btn sm" style={{ marginTop: 8 }} onClick={() => { setEditing("new"); setText(""); }}><Plus size={14} />自己加一条</button>}
      </div>
      {log.length > 0 && (<>
        <div className="section-title">最近的判断</div>
        <div className="card">{log.slice(0, 20).map((l, i) => <div key={i} className="kv" style={{ flexDirection: "column", gap: 2 }}><div className="small"><b>{ACT[l.action]}</b> {l.rule}</div><div className="muted">{l.why}{l.src?.title ? ` · ${l.src.title}` : ""}</div></div>)}</div>
      </>)}
    </Sheet>
  );
}
