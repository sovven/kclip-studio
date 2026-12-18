import { IN_CLAUDE } from "../lib/platform";
import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search, Sparkles, ThumbsDown, ExternalLink, Clapperboard, Trash2, Link2, Flame } from "lucide-react";
import { allCategories, aiPicks, buzzTopics, categoryItems, fmtViews, loadData, resolveLink, search, useDiscover, ytSearchUrl, type Video } from "../lib/discover";
import { useJobs, newJob } from "../lib/jobs";
import { useNav } from "../lib/nav";
import { useSettings } from "../lib/settings";
import { Empty, Sheet, errToast, toast, useAsync, askConfirm } from "../components/ui";

const PICKS = "__picks";

// 竖版封面（oardefault）很多视频没有，会显示灰色占位图；统一用一定存在的 hqdefault，居中裁成竖图
const ytThumb = (v: { id?: string; thumb?: string }) => { const id = /^[\w-]{11}$/.test(v.id || "") ? v.id : /i\.ytimg\.com\/vi\/([\w-]{11})\//.exec(v.thumb || "")?.[1]; return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : v.thumb || ""; };

export default function Discover() {
  const st = useDiscover();
  const cats = useMemo(() => allCategories(), [st.custom, st.removed]);
  const [cat, setCat] = useState<string>(() => localStorage.getItem("kclip-cat") || "hot");
  const [items, setItems] = useState<Video[]>([]);
  const [info, setInfo] = useState<{ at: number; live: boolean; error?: string }>({ at: 0, live: false });
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Video[] | null>(null);
  const [hideDone, setHideDone] = useState(true);
  const [adding, setAdding] = useState(false);
  const [topics, setTopics] = useState<{ zh: string; ko: string; why: string }[]>([]);
  const jobs = useJobs((s) => s.jobs);
  const hasKey = useSettings((s) => !!s.ytKey);
  const aiOn = useSettings((s) => (IN_CLAUDE && s.useClaudePlan) || s.routes.some((r) => r.apiKey));
  const hasAI = aiOn;
  const { busy, run } = useAsync();
  const doneIds = useMemo(() => new Set(jobs.map((j) => j.url && /([\w-]{11})/.exec(j.url.split(/shorts\/|v=|youtu\.be\//)[1] || "")?.[1]).filter(Boolean)), [jobs]);

  const load = async (fresh = false) => {
    if (cat === PICKS) return;
    const c = cats.find((x) => x.id === cat) || cats[0];
    if (!c) return;
    setLoading(true);
    try { const r = await categoryItems(c, fresh); setItems(r.items); setInfo(r); }
    catch (e) { errToast(e); }
    finally { setLoading(false); }
  };
  useEffect(() => { localStorage.setItem("kclip-cat", cat); load(); }, [cat]); // eslint-disable-line
  useEffect(() => { if (cat === "hot" && hasAI) buzzTopics().then(setTopics).catch(() => {}); }, [cat, hasAI]);

  const list = (results ?? (cat === PICKS ? st.picks?.items || [] : items)).filter((v) => !st.hidden.includes(v.id) && !(hideDone && doneIds.has(v.id)));

  const onSearch = () => run("search", async () => {
    const text = q.trim();
    if (!text) { setResults(null); return; }
    if (/^https?:\/\//.test(text)) { const v = await resolveLink(text); make({ ...(v as Video), url: text }); setQ(""); return; }
    try { setResults(await search(text)); }
    catch (e) {
      if ((e as Error).message === "NO_KEY") { window.open(ytSearchUrl(text), "_blank"); toast("没填 YouTube Key，已打开 YouTube 搜索：找到想做的视频后，复制链接贴回来"); }
      else throw e;
    }
  });

  return (
    <>
      <div className="top"><h1>发现</h1><button className="icon-btn" onClick={() => load(true)} aria-label="刷新">{loading ? <span className="spin" /> : <RefreshCw size={18} />}</button></div>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="grow" style={{ position: "relative" }}>
          <input className="input" placeholder="搜索韩语短视频，或贴视频链接" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSearch()} enterKeyHint="search" style={{ paddingRight: 40 }} />
          <button className="icon-btn" style={{ position: "absolute", right: 4, top: 4, height: 34, width: 34 }} onClick={onSearch}>{busy === "search" ? <span className="spin" /> : /^https?:/.test(q) ? <Link2 size={16} /> : <Search size={16} />}</button>
        </div>
      </div>
      {results && <div className="row" style={{ marginBottom: 8 }}><div className="grow sub">搜索结果 {results.length} 条</div><button className="btn sm" onClick={() => { setResults(null); setQ(""); }}>回到栏目</button></div>}
      {!results && (
        <div className="chips">
          <button className={`chip ${cat === PICKS ? "on" : ""}`} onClick={() => setCat(PICKS)}><Sparkles size={13} style={{ verticalAlign: -2 }} /> AI 精选</button>
          {cats.map((c) => <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>{c.label}</button>)}
          <button className="chip" onClick={() => setAdding(true)}><Plus size={14} style={{ verticalAlign: -2 }} /> 栏目</button>
        </div>
      )}
      {!results && cat === PICKS && (
        <div className="card">
          <div className="row"><div className="grow"><b>AI 从所有候选里挑 8 条</b><div className="sub">写好中文标题、内容简介和推荐理由{st.picks ? ` · 上次 ${new Date(st.picks.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</div></div>
            <button className="btn primary sm" disabled={!!busy} onClick={() => run("picks", aiPicks)}>{busy === "picks" ? <span className="spin" /> : <Sparkles size={14} />}{st.picks ? "重新挑" : "开始挑"}</button></div>
        </div>
      )}
      {!results && cat === "hot" && topics.length > 0 && (
        <div className="card">
          <div className="row" style={{ marginBottom: 6 }}><Flame size={16} /><b className="grow">韩网正在热议</b><button className="btn sm ghost" onClick={() => run("buzz", async () => setTopics(await buzzTopics(true)))}>{busy === "buzz" ? <span className="spin" /> : "换一批"}</button></div>
          <div className="chips" style={{ flexWrap: "wrap", paddingBottom: 0 }}>
            {topics.map((t) => <button key={t.zh} className="chip" style={{ background: "var(--card2)" }} onClick={() => { setQ(t.ko); if (hasKey) run("search", async () => setResults(await search(t.ko))); else window.open(ytSearchUrl(t.ko), "_blank"); }} title={t.why}>{t.zh}</button>)}
          </div>
        </div>
      )}
      {!results && cat !== PICKS && (
        <div className="row" style={{ margin: "0 2px 10px" }}>
          <div className="grow muted">{info.error ? <span style={{ color: "var(--warn)" }}>{info.error}</span> : info.at ? `${info.live ? "现场搜索" : "数据更新于"} ${new Date(info.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · 按播放量排序` : ""}</div>
          <label className="muted row" style={{ gap: 4 }}><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />隐藏已做</label>
          {cats.find((c) => c.id === cat)?.custom || cats.some((c) => c.id === cat) ? <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="删除栏目" onClick={async () => { const c = cats.find((x) => x.id === cat); if (!c || !(await askConfirm(`删除栏目「${c.label}」？`))) return; if (c.custom) st.set({ custom: st.custom.filter((x) => x.id !== c.id) }); else st.set({ removed: [...st.removed, c.id] }); setCat("hot"); }}><Trash2 size={14} /></button> : null}
        </div>
      )}
      {loading && !list.length ? <Empty title="正在加载…" /> : list.length === 0 ? (
        <Empty icon={<Clapperboard size={36} />} title={cat === PICKS && !st.picks ? "还没有精选" : "这里还没有视频"}>
          {cat === PICKS ? "点上面「开始挑」。需要先在设置里添加 GPT 或 Claude。" : "可以在上面搜索、贴视频链接，或者直接去「制作」用手机里的视频。"}
        </Empty>
      ) : (
        <div className="vgrid">{list.map((v) => <VCard key={v.id} v={v} done={doneIds.has(v.id)} onMake={() => make(v)} onHide={() => st.set({ hidden: [...st.hidden, v.id] })} />)}</div>
      )}
      <AddCategory open={adding} onClose={() => setAdding(false)} onAdded={(id) => setCat(id)} />
    </>
  );
}

function make(v: Partial<Video>) {
  const j = newJob({ title: v.pick?.zh_title || v.title || "", url: v.url, channel: v.channel, note: v.pick ? `${v.pick.summary}。${v.pick.why}` : undefined, coverStyle: v.pick?.cover_style || useSettings.getState().coverStyle });
  useJobs.getState().add(j);
  useNav.getState().go("studio");
  useNav.getState().open({ kind: "new", id: j.id });
}

function VCard({ v, done, onMake, onHide }: { v: Video; done: boolean; onMake: () => void; onHide: () => void }) {
  return (
    <div className="vcard">
      <a className="vthumb" href={v.url} target="_blank" rel="noreferrer" style={{ backgroundImage: `url(${ytThumb(v)})` }}>
        <span className="views">▶ {fmtViews(v.views)}</span>
        {v.duration ? <span className="dur">{Math.round(v.duration)}秒</span> : null}
      </a>
      <div className="vbody">
        {v.pick ? <div className="vtitle clamp2">{v.pick.zh_title}</div> : null}
        <div className={v.pick ? "muted clamp2" : "vtitle clamp2"}>{v.title}</div>
        <div className="muted ellipsis">{v.channel}{v.topic ? ` · ${v.topic}` : ""}{done ? " · 做过" : ""}</div>
        {v.pick && <div className="small pick">{v.pick.why}</div>}
        <div className="vacts">
          <button className="btn primary" onClick={onMake}>做这条</button>
          <a className="btn" href={v.url} target="_blank" rel="noreferrer" aria-label="在 YouTube 打开"><ExternalLink size={14} /></a>
          <button className="btn" onClick={onHide} aria-label="不感兴趣"><ThumbsDown size={14} /></button>
        </div>
      </div>
    </div>
  );
}

function AddCategory({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const st = useDiscover();
  const [label, setLabel] = useState("");
  const [src, setSrc] = useState("");
  const save = () => {
    const name = label.trim().slice(0, 12);
    const lines = src.split(/\n/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
    if (!name) return toast("给栏目起个名字", "err");
    if (!lines.length) return toast("至少填一个关键词或频道链接", "err");
    const ch = lines.filter((x) => /^https?:\/\//.test(x));
    const q = lines.filter((x) => !/^https?:\/\//.test(x));
    const c = { id: `c${Date.now().toString(36)}`, label: name, custom: true, q, ch };
    st.set({ custom: [...st.custom, c] });
    setLabel(""); setSrc(""); onClose(); onAdded(c.id);
  };
  return (
    <Sheet open={open} onClose={onClose} title="添加栏目">
      <label className="field"><span>栏目名</span><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="比如：恋综名场面" /></label>
      <label className="field"><span>每行一个：搜索词（韩语效果最好）或频道链接</span><textarea className="input" rows={5} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={"연애 예능 레전드 shorts\nhttps://www.youtube.com/@channel"} /></label>
      <div className="hint">自己加的栏目要现场搜索 YouTube：到「设置」填一个免费的 YouTube Data API Key。没填 Key 时点栏目里的搜索词会打开 YouTube。</div>
      {st.removed.length > 0 && <button className="btn sm" style={{ marginBottom: 12 }} onClick={() => st.set({ removed: [] })}>恢复删掉的默认栏目</button>}
      <button className="btn primary big" onClick={save}>添加</button>
      <div style={{ height: 8 }} />
      <button className="btn big" onClick={() => loadData(true).then(() => toast("已刷新栏目数据", "ok"))}>重新读取栏目数据</button>
    </Sheet>
  );
}
