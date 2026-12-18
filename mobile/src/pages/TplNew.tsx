import { useState } from "react";
import { Wand2, Sparkles } from "lucide-react";
import { manualReady, buildProject, suggestWords, QUESTIONS, voiceEngine, type ImageSource } from "../lib/tpl";
import { hasAI } from "../lib/settings";
import { IN_CLAUDE } from "../lib/platform";
import { useNav } from "../lib/nav";
import { Seg, Sheet, toast, useAsync } from "../components/ui";

export default function TplNew() {
  const nav = useNav();
  const [words, setWords] = useState("");
  const [topic, setTopic] = useState("");
  const [cands, setCands] = useState<{ zh: string; ko: string }[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [title2, setTitle2] = useState("");
  const [question, setQuestion] = useState("");
  const [img, setImg] = useState<ImageSource>(IN_CLAUDE ? "svg" : "flux");
  const [verify, setVerify] = useState(true);
  const [voice, setVoice] = useState(voiceEngine() ? "sunhi" : "none");
  const { busy, run } = useAsync();
  const toggle = (zh: string, ko: string) => {
    const line = `${zh} ${ko}`;
    const has = picked.includes(line);
    const next = has ? picked.filter((x) => x !== line) : [...picked, line];
    setPicked(next); setWords(next.join("\n"));
  };
  const start = async () => {
    if (!hasAI() && !manualReady(words)) return toast("先到「设置」里设置 AI；或者每行按「감자 土豆」把韩语和中文都写上，不用 AI 也能做", "err");
    if (!words.trim()) return toast("先输入几个词或一个主题", "err");
    const id = await buildProject({ words, title: title2 ? ["韩语快问快答", title2] : undefined, question: question || undefined, voice, imageSource: img, verify });
    nav.replace({ kind: "tpl", id });
  };
  return (
    <Sheet open full onClose={() => nav.back()} title="新建快问快答">
      <div className="card">
        <h3>选词</h3>
        <div className="row"><input className="input grow" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="主题，比如：浴室、便利店（可不填）" /><button className="btn" disabled={!!busy} onClick={() => run("s", async () => { const r = await suggestWords(topic); setCands(r); if (!r.length) toast("没想出新词，换个主题试试"); })}>{busy === "s" ? <span className="spin" /> : <Sparkles size={16} />}AI 出词</button></div>
        {cands.length > 0 && <div className="chips" style={{ flexWrap: "wrap", marginTop: 10 }}>{cands.map((c) => { const on = picked.includes(`${c.zh} ${c.ko}`); return <button key={c.zh} className={`chip ${on ? "on" : ""}`} style={{ background: on ? undefined : "var(--card2)" }} onClick={() => toggle(c.zh, c.ko)}>{c.zh} {c.ko}</button>; })}</div>}
        <textarea className="input" style={{ marginTop: 10 }} rows={5} value={words} onChange={(e) => setWords(e.target.value)} placeholder={"一行一个词，中文或韩语都行：\n粘毛器\n保鲜袋\n或者直接写一个主题：5个厨房用品"} />
        <div className="muted">最多 12 个，建议 5 个左右。</div>
      </div>
      <div className="card">
        <label className="field"><span>标题第二行（不填 AI 来写）</span><input className="input" value={title2} onChange={(e) => setTitle2(e.target.value)} placeholder="这些蔬菜你都知道吗?" /></label>
        <label className="field"><span>韩语提问</span><select className="input" value={question} onChange={(e) => setQuestion(e.target.value)}><option value="">让 AI 选</option>{QUESTIONS.map((q) => <option key={q}>{q}</option>)}</select></label>
        <div className="section-title" style={{ marginTop: 4 }}>配图</div>
        <Seg value={img} onChange={setImg} options={IN_CLAUDE ? [{ id: "svg", label: "AI 画插画" }, { id: "manual", label: "我自己选图" }] : [{ id: "flux", label: "免费 AI 生图" }, { id: "svg", label: "AI 画插画" }, { id: "openai", label: "OpenAI 生图" }, { id: "manual", label: "自己选" }]} />
        <div className="muted" style={{ marginTop: 6 }}>{img === "flux" ? "免费生图偶尔排队或当天额度用完，没出来的可以在编辑页补。" : img === "svg" ? "AI 用代码画扁平风插画，任何线路都能用，适合物品类单词。" : img === "openai" ? "要充值过的 OpenAI Key，每张几美分。" : "做好后在编辑页从相册选图。"}</div>
        <div className="section-title">配音</div>
        <Seg value={voice} onChange={setVoice} options={voiceEngine() ? [{ id: "sunhi", label: "女声" }, { id: "injun", label: "男声" }, { id: "none", label: "不配音" }] : [{ id: "none", label: IN_CLAUDE ? "不配音（可以在编辑页上传录音）" : "不配音（设置里加 Gemini 或 OpenAI 才能配音）" }]} />
        <div className="kv" style={{ marginTop: 8 }}><div className="grow">联网校对韩语<div className="muted">AI 搜韩国网站确认是韩国人真实在用的说法，慢一点</div></div><input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} style={{ width: 22, height: 22 }} /></div>
      </div>
      <button className="btn primary big" onClick={start}><Wand2 size={18} />开始制作</button>
    </Sheet>
  );
}
