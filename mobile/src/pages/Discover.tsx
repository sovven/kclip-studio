import { IN_CLAUDE } from "../lib/platform";
import { geminiRoute } from "../lib/ai";
import { unlockAudio } from "../lib/media";
import { youtubeLink } from "../lib/download";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Search, Sparkles, ThumbsDown, ExternalLink, Clapperboard, Trash2, Link2, Flame } from "lucide-react";
import { allCategories, aiPicks, buzzTopics, categoryItems, fmtViews, loadData, resolveLink, search, useDiscover, ytSearchUrl, type Video, type Trend } from "../lib/discover";
import { useJobs, newJob, enqueue, transcribeMode } from "../lib/jobs";
import { useNav } from "../lib/nav";
import { useSettings, audioCreds } from "../lib/settings";
import { Empty, Sheet, errToast, toast, useAsync, askConfirm } from "../components/ui";

const PICKS = "__picks";

// 竖版封面（oardefault）很多视频没有，会显示灰色占位图；统一用一定存在的 hqdefault，居中裁成竖图
const ytThumb = (v: { id?: string; thumb?: string }) => { const id = /^[\w-]{11}$/.test(v.id || "") ? v.id : /i\.ytimg\.com\/vi\/([\w-]{11})\//.exec(v.thumb || "")?.[1]; return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : v.thumb || ""; };

export default function Discover() {
  const st = useDiscover();
  const cats = useMemo(() => allCategories(), [st.custom, st.removed]);
  const [cat, setCat] = useState<string>(() => localStorage.getItem("kclip-cat-v2") || "hot");
  const [items, setItems] = useState<Video[]>([]);
  const [info, setInfo] = useState<{ at: number; live: boolean; error?: string }>({ at: 0, live: false });
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Video[] | null>(null);
  const [hideDone, setHideDone] = useState(true);
  const [adding, setAdding] = useState(false);
  const [topics, setTopics] = useState<{ zh: string; ko: string; why: string }[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const request=useRef(0);
  const jobs = useJobs((s) => s.jobs);
  const hasKey = useSettings((s) => !!s.ytKey);
  const aiOn = useSettings((s) => (IN_CLAUDE && s.useClaudePlan) || s.routes.some((r) => r.apiKey));
  const hasAI = aiOn;
  const hasDownload=useSettings(s=>s.downloadProviders.length>0);
  const quickReady=!IN_CLAUDE&&hasDownload&&hasAI;
  const { busy, run } = useAsync();
  const doneIds = useMemo(() => new Set(jobs.map((j) => j.url && /([\w-]{11})/.exec(j.url.split(/shorts\/|v=|youtu\.be\//)[1] || "")?.[1]).filter(Boolean)), [jobs]);

  const load = async (fresh = false) => {
    if (cat === PICKS) { ++request.current;setLoading(false);return; }
    const c = cats.find((x) => x.id === cat) || cats[0];
    if (!c) return;
    const n=++request.current;
    setLoading(true); setItems([]);
    try { const r = await categoryItems(c, fresh); const d=await loadData(); if(n===request.current){setItems(r.items);setInfo(r);setTrends(d?.trends||[]);} }
    catch (e) { if(n===request.current)errToast(e); }
    finally { if(n===request.current)setLoading(false); }
  };
  useEffect(() => { localStorage.setItem("kclip-cat-v2", cat); load(); }, [cat]); // eslint-disable-line
  useEffect(() => { if (cat === "hot" && hasAI) buzzTopics().then(setTopics).catch(() => {}); }, [cat, hasAI]);

  const list = (results ?? (cat === PICKS ? st.picks?.items || [] : items)).filter((v) => !st.hidden.includes(v.id) && !(hideDone && doneIds.has(v.id)));

  const onSearch = () => run("search", async () => {
    const text = q.trim();
    if (!text) { setResults(null); return; }
    if (/^https?:\/\//.test(text)) { const v = await resolveLink(text); await make({ ...(v as Video), url: text }); setQ(""); return; }
    try { setResults(await search(text)); }
    catch (e) {
      if ((e as Error).message === "NO_KEY") { window.open(ytSearchUrl(text), "_blank"); toast("没填 YouTube Key，已打开 YouTube 搜索：找到想做的视频后，复制链接贴回来"); }
      else throw e;
    }
  });

  return (
    <>
      <div className="top"><h1>发现 · 选题库</h1><button className="icon-btn" onClick={() => load(true)} aria-label="刷新">{loading ? <span className="spin" /> : <RefreshCw size={18} />}</button></div>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="grow" style={{ position: "relative" }}>
          <input className="input" placeholder="搜索韩语选题，或贴原片链接" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSearch()} enterKeyHint="search" style={{ paddingRight: 40 }} />
          <button className="icon-btn" style={{ position: "absolute", right: 4, top: 4, height: 34, width: 34 }} onClick={onSearch}>{busy === "search" ? <span className="spin" /> : /^https?:/.test(q) ? <Link2 size={16} /> : <Search size={16} />}</button>
        </div>
      </div>
      {results && <div className="row" style={{ marginBottom: 8 }}><div className="grow sub">搜索结果 {results.length} 条</div><button className="btn sm" onClick={() => { setResults(null); setQ(""); }}>回到栏目</button></div>}
      {!results && (
        <div className="chips">
          <button className={`chip ${cat === PICKS ? "on" : ""}`} onClick={() => setCat(PICKS)}><Sparkles size={13} style={{ verticalAlign: -2 }} /> 二次精选</button>
          {cats.map((c) => <button key={c.id} className={`chip ${cat === c.id ? "on" : ""}`} onClick={() => setCat(c.id)}>{c.label}</button>)}
          <button className="chip" onClick={() => setAdding(true)}><Plus size={14} style={{ verticalAlign: -2 }} /> 栏目</button>
        </div>
      )}
      {!results && cat === PICKS && (
        <div className="card">
          <div className="row"><div className="grow"><b>从合格素材里精选 8 条</b><div className="sub">优先近期热点、学习价值和小红书的情绪共鸣{st.picks ? ` · 上次 ${new Date(st.picks.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</div></div>
            <button className="btn primary sm" disabled={!!busy} onClick={() => run("picks", aiPicks)}>{busy === "picks" ? <span className="spin" /> : <Sparkles size={14} />}{st.picks ? "重新挑" : "开始挑"}</button></div>
        </div>
      )}
      {!results && cat === "hot" && <div className="card">
        <h3>韩语内容精选 · 近三个月优先</h3>
        <div className="sub">近90天优先，91–150天只保留高流量。热梗、生活、口语、访谈、韩剧真实对话，不找舞蹈、MV和无台词剪辑。发布前核实原片授权。</div>
        <div className="muted" style={{marginTop:6}}>{quickReady?"一键制作已就绪。":"一次性设置授权下载线路和 AI 后，卡片可直接一键制作。"} 热度来自 YouTube 公开播放量和韩网趋势；小红书互动数据暂未接入，不冒充实测点赞。音画、台词仍需成片自检。</div>
      </div>}
      {!results && cat === "hot" && trends.length > 0 && <div className="card">
        <div className="row" style={{marginBottom:8}}><Flame size={16}/><b className="grow">最近韩网热议</b><span className="muted">近14天</span></div>
        {trends.slice(0,5).map(t=><div className="row" key={t.query} style={{padding:"7px 0",alignItems:"center"}}>
          <div className="grow"><div className="small">{t.title}</div><a className="muted" href={t.url} target="_blank" rel="noreferrer">{t.source} · 来源↗</a></div>
          <button className="btn sm" onClick={()=>{setQ(t.query);if(hasKey)run("search",async()=>setResults(await search(t.query)));else window.open(ytSearchUrl(t.query),"_blank","noopener,noreferrer")}}>找原片</button>
        </div>)}
      </div>}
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
          <div className="grow muted">{info.error ? <span style={{ color: "var(--warn)" }}>{info.error}</span> : info.at ? `${info.live ? "现场搜索" : "数据更新于"} ${new Date(info.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · 近期热度＋学习价值` : ""}</div>
          <label className="muted row" style={{ gap: 4 }}><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />隐藏已做</label>
          {cats.find((c) => c.id === cat)?.custom || cats.some((c) => c.id === cat) ? <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="删除栏目" onClick={async () => { const c = cats.find((x) => x.id === cat); if (!c || !(await askConfirm(`删除栏目「${c.label}」？`))) return; if (c.custom) st.set({ custom: st.custom.filter((x) => x.id !== c.id) }); else st.set({ removed: [...st.removed, c.id] }); setCat("hot"); }}><Trash2 size={14} /></button> : null}
        </div>
      )}
      {loading && !list.length ? <Empty title="正在加载…" /> : list.length === 0 ? (
        <Empty icon={<Clapperboard size={36} />} title={cat === PICKS && !st.picks ? "还没有精选" : "没有符合要求的素材"}>
          {cat === PICKS ? "点上面「开始挑」。没有 AI Key 也会先按规则评分。" : "系统下次更新再补充，不拿不合格的视频凑数。也可以搜索或贴原片链接。"}
        </Empty>
      ) : (
        <div className="vgrid">{list.map((v) => <VCard key={v.id} v={v} quickReady={quickReady} done={doneIds.has(v.id)} onMake={() => make(v,true).catch(errToast)} onHide={() => st.set({ hidden: [...st.hidden, v.id] })} />)}</div>
      )}
      <AddCategory open={adding} onClose={() => setAdding(false)} onAdded={(id) => setCat(id)} />
    </>
  );
}

async function make(v: Partial<Video>, quick=false) {
  const settings=useSettings.getState();
  const note=[v.pick?.summary,v.pick?.why,v.editorialReason,"面向小红书韩语学习：优先清楚可学的原声、精致画面、具体单词和互动。保留实际节目出处，不编造内容。"].filter(Boolean).join("。");
  const job=newJob({title:v.pick?.zh_title||v.zhTitle||v.title||"",url:v.url,channel:v.channel,note,coverStyle:v.pick?.cover_style||settings.coverStyle});
  useJobs.getState().add(job);
  const nav=useNav.getState();nav.go("studio");
  if(quick&&!v.referenceOnly&&v.duration!=null&&!IN_CLAUDE&&youtubeLink(v.url||"")&&settings.downloadProviders.length>0&&settings.routes.some(r=>r.apiKey)){
    const mode=transcribeMode(settings.transcribe);
    const ready=mode==="local"||mode==="subs"||(mode==="gemini"&&!!geminiRoute())||(mode==="openai"&&!!audioCreds());
    if(ready){await unlockAudio();enqueue(job.id);nav.open({kind:"job",id:job.id});return;}
  }
  nav.open({kind:"new",id:job.id});
  if(quick&&!v.referenceOnly)toast(v.duration==null?"任务已建立，先确认原片长度与内容。":"一键任务已建好。若要免选文件自动跑，需先配置授权下载线路和 AI。");
}
function VCard({ v, done, quickReady, onMake, onHide }: { v: Video; done: boolean; quickReady:boolean; onMake: () => void; onHide: () => void }) {
  const age=v.publishedAt ? Math.max(0,Math.floor((Date.now()-Date.parse(v.publishedAt))/864e5)) : null;
  return <div className="vcard">
    <a className="vthumb" href={v.url} target="_blank" rel="noreferrer" aria-label="预览原片">
      <img src={ytThumb(v)} alt="" loading="lazy" decoding="async" style={{width:"100%",height:"100%",objectFit:"cover",position:"absolute",inset:0}}/>
      <span className="views">▶ {v.views ? fmtViews(v.views) : "暂无播放数据"}</span>
      <span className="dur">{v.duration ? Math.round(v.duration)+"秒" : "时长待核"}</span>
      <span style={{position:"absolute",top:7,left:7,padding:"3px 7px",borderRadius:8,background:"rgba(0,0,0,.70)",color:"#fff",fontSize:11}}>{v.referenceOnly?"旧片参考":age!==null&&age<=7?"本周":age!==null&&age<=90?"近3个月":age!==null&&age<=150?"4–5个月":"日期待核"}</span>
    </a>
    <div className="vbody">
      <div className="vtitle clamp2">{v.pick?.zh_title||v.zhTitle||v.title}</div>
      {(v.pick||v.zhTitle)&&<div className="muted clamp2">{v.title}</div>}
      <div className="muted ellipsis">{v.channel}{done?" · 做过":""}</div>
      <div className="muted">{v.publishedAt?.slice(0,10)||"发布日期待核"}{v.trendMatched?" · 韩网话题":""}</div>
      {v.rights==="license-listed"?<span className="muted">平台标注开放许可，发布前核查条款</span>:<span className="muted">转载权限待确认</span>}
      {(v.pick?.why||v.editorialReason)&&<div className="small pick">{v.pick?.why||v.editorialReason}</div>}
      {v.metricSource&&<a href={v.metricSource} target="_blank" rel="noreferrer" className="muted">统计/原片依据↗</a>}
      <div className="vacts">
        <button className="btn primary" onClick={onMake}>{v.referenceOnly?"制作参考":v.duration==null?"先核片":quickReady?"一键制作":"准备制作"}</button>
        <a className="btn" href={v.url} target="_blank" rel="noreferrer" aria-label="打开原片"><ExternalLink size={14}/></a>
        <button className="btn" onClick={onHide} aria-label="不感兴趣"><ThumbsDown size={14}/></button>
      </div>
    </div>
  </div>;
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
