import { rankCandidates } from "../lib/categories.js";
import { copyText } from "../lib/pack";
import { IN_CLAUDE } from "../lib/platform";
import { geminiRoute } from "../lib/ai";
import { unlockAudio } from "../lib/media";
import { youtubeLink } from "../lib/download";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw, Search, Sparkles, ThumbsDown, ExternalLink, Clapperboard, Trash2, Link2, Flame, SlidersHorizontal, ChevronRight, Instagram, Copy, Play } from "lucide-react";
import { allCategories, aiPicks, buzzTopics, categoryItems, fmtViews, loadData, resolveLink, search, useDiscover, ytSearchUrl, type Video, type Trend } from "../lib/discover";
import { useJobs, newJob, enqueue, transcribeMode } from "../lib/jobs";
import { useNav } from "../lib/nav";
import { useSettings, audioCreds } from "../lib/settings";
import { MediaPreview, type PreviewItem } from "../components/MediaPreview";
import { previewSource } from "../lib/preview";
import { Empty, Sheet, errToast, toast, useAsync, askConfirm } from "../components/ui";

const PICKS = "__picks";
const BENCHMARK="__benchmark", AI_IDEAS="__ai_ideas", REELS="__reels";
const FILTERS=[{id:"hot",label:"YouTube"},{id:REELS,label:"INS 热门"},{id:"stars",label:"明星综艺"},{id:"fun",label:"搞笑共鸣"},{id:"campus",label:"校园职场"},{id:"china",label:"明星来中国"}];
const GROUPS:Record<string,string[]>={stars:["idol","variety","talk"],fun:["relationship","daily","animation","drama"],campus:["campus","life"],china:["china"]};
type Benchmark = {account:string;source:string;observedAt:string;sampleCount:number;note:string;otherAccounts?:{account:string;sampleCount:number;source:string;finding:string}[];sources?:{name:string;type:string;instagram?:string;youtube:string;evidence:string}[];travel?:{title:string;detail:string;url:string}[];cases:{title:string;date:string;likes:number;saves?:number;comments:number;duration:number;format:string;why:string;url:string;original?:string}[];signals:{theme:string;evidence:string;principle:string}[];ideas:{title:string;hook:string;format:string;script:string;expressions:string[]}[]};

type Reel={id:string;url:string;account:string;title:string;originalTitle:string;publishedAt:string|null;duration:number|null;views:number|null;likes?:number|null;observedAt:string;reason:string;speech:"reported"|"unknown";evidence:string;rights:string};
type ReelData={at:string;items:Reel[];trends?:{title:string;ko:string;observedAt:string;reason:string;source:string;youtube?:string;youtubeViews?:number}[];reportCount?:number;reportOK?:number};
const safeReel=(v:Reel)=>v&&/^https:\/\/www\.instagram\.com\/reel\/[\w-]{8,20}\/$/.test(v.url)&&/^https:\/\//.test(v.evidence)&&v.rights!=="prohibited";

// 竖版封面（oardefault）很多视频没有，会显示灰色占位图；统一用一定存在的 hqdefault，居中裁成竖图
const ytThumb = (v: { id?: string; thumb?: string }) => { const id = /^[\w-]{11}$/.test(v.id || "") ? v.id : /i\.ytimg\.com\/vi\/([\w-]{11})\//.exec(v.thumb || "")?.[1]; return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : v.thumb || ""; };

export default function Discover() {
  const st = useDiscover();
  const cats = useMemo(() => allCategories(), [st.custom, st.removed]);
  const [cat, setCat] = useState<string>(() => new URLSearchParams(location.search).get("tab")==="ins"?REELS:localStorage.getItem("kclip-cat-v4") || "hot");
  const [items, setItems] = useState<Video[]>([]);
  const [info, setInfo] = useState<{ at: number; live: boolean; error?: string }>({ at: 0, live: false });
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Video[] | null>(null);
  const [hideDone, setHideDone] = useState(true);
  const [adding, setAdding] = useState(false);
  const [more,setMore]=useState(false);
  const [preview,setPreview]=useState<PreviewItem|null>(null);
  const [offset,setOffset]=useState(0);
  const [shown,setShown]=useState(10);
  const [topics, setTopics] = useState<{ zh: string; ko: string; why: string }[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const request=useRef(0);
  const special=cat===BENCHMARK||cat===AI_IDEAS||cat===REELS;
  const [reels,setReels]=useState<ReelData|null>(null);
  const [reelQuery,setReelQuery]=useState("");
  const [reelError,setReelError]=useState(false);
  async function loadReels(){
    const n=++request.current;setLoading(true);setReelError(false);
    try{const r=await fetch("./data/reels.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)throw Error("INS data unavailable");const data:ReelData=await r.json();if(n===request.current)setReels({...data,items:(data.items||[]).filter(safeReel)});}
    catch{if(n===request.current)setReelError(true)}finally{if(n===request.current)setLoading(false)}
  }
  const [benchmark,setBenchmark]=useState<Benchmark|null>(null);
  useEffect(()=>{let active=true;fetch("./data/benchmark.json").then(r=>r.ok?r.json():null).then(b=>{if(active&&b)setBenchmark(b)}).catch(()=>{});return()=>{active=false}},[]);
  const jobs = useJobs((s) => s.jobs);
  const hasKey = useSettings((s) => !!s.ytKey);
  const aiOn = useSettings((s) => (IN_CLAUDE && s.useClaudePlan) || s.routes.some((r) => r.apiKey));
  const hasAI = aiOn;
  const hasDownload=useSettings(s=>s.downloadProviders.length>0);
  const quickReady=!IN_CLAUDE&&hasDownload&&hasAI;
  const { busy, run } = useAsync();
  const doneIds = useMemo(() => new Set(jobs.map((j) => j.url && /([\w-]{11})/.exec(j.url.split(/shorts\/|v=|youtu\.be\//)[1] || "")?.[1]).filter(Boolean)), [jobs]);

  const load = async (fresh = false) => {
    if(cat===REELS){await loadReels();return;}
    if (cat === PICKS || special) { ++request.current;setLoading(false);return; }
    const group=GROUPS[cat];
    const c = cats.find((x) => x.id === cat) || cats[0];
    if (!c) return;
    const n=++request.current;
    setLoading(true); setItems([]);
    try {
      const r=group ? null : await categoryItems(c,fresh);
      const d=await loadData(fresh&&!!group);
      const all=group ? (d?.categories||[]).filter(x=>group.includes(x.id)).flatMap(x=>x.items) : r!.items;
      const unique=rankCandidates(all,"hot",{limit:40});
      // 主推荐顺序保留后台的频道/题材多样排序，筛选页也用同一候选，不增加重复。
      if(n===request.current){setItems(group?unique:r!.items);setInfo(r||{at:d?.at||0,live:false});setTrends(d?.trends||[]);}
    }
    catch (e) { if(n===request.current)errToast(e); }
    finally { if(n===request.current)setLoading(false); }
  };
  useEffect(() => { localStorage.setItem("kclip-cat-v4", cat); setOffset(0);setShown(10);setReelQuery("");setResults(null);load(); }, [cat]); // eslint-disable-line
  useEffect(() => { if (cat === "hot" && hasAI) buzzTopics().then(setTopics).catch(() => {}); }, [cat, hasAI]);

  const list = [...new Map((results ?? (cat === PICKS ? st.picks?.items || [] : items)).filter((v) => !st.hidden.includes(v.id) && !(hideDone && doneIds.has(v.id))).map(v=>[v.id,v])).values()];
  const activeOffset=offset>=list.length?0:offset;
  const page=results?list:list.slice(activeOffset,activeOffset+shown);
  const changeBatch=()=>{setOffset(o=>o+10>=list.length?0:o+10);setShown(10)};

  const onSearch = () => run("search", async () => {
    const text = q.trim();
    if (!text) { setResults(null);setReelQuery(""); return; }
    if (/^https?:\/\//.test(text)) { const v = await resolveLink(text); await make({ ...(v as Video), url: text }); setQ(""); return; }
    if(cat===REELS){setReelQuery(text.toLowerCase());return;}
    try { setResults(await search(text)); }
    catch (e) {
      if ((e as Error).message === "NO_KEY") { window.open(ytSearchUrl(text), "_blank"); toast("没填 YouTube Key，已打开 YouTube 搜索：找到想做的视频后，复制链接贴回来"); }
      else throw e;
    }
  });

  return (
    <>
      <div className="top"><h1>发现</h1><div className="row" style={{gap:4}}><button className="icon-btn" onClick={() => load(true)} aria-label="刷新">{loading ? <span className="spin" /> : <RefreshCw size={18} />}</button><button className="icon-btn" onClick={()=>setMore(true)} aria-label="更多选题与设置"><SlidersHorizontal size={19}/></button></div></div>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="grow" style={{ position: "relative" }}>
          <input className="input" placeholder={cat===REELS?"筛选 INS 热门，或贴原片链接":"搜索韩语选题，或贴原片链接"} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSearch()} enterKeyHint="search" style={{ paddingRight: 40 }} />
          <button className="icon-btn" style={{ position: "absolute", right: 4, top: 4, height: 34, width: 34 }} onClick={onSearch}>{busy === "search" ? <span className="spin" /> : /^https?:/.test(q) ? <Link2 size={16} /> : <Search size={16} />}</button>
        </div>
      </div>
      {results && <div className="row" style={{ marginBottom: 8 }}><div className="grow sub">搜索结果 {results.length} 条</div><button className="btn sm" onClick={() => { setResults(null); setQ(""); }}>回到栏目</button></div>}
      {!results && <div className="chips discovery-filters">
        {FILTERS.map(c=><button key={c.id} className={`chip ${cat===c.id?"on":""}`} onClick={()=>setCat(c.id)}>{c.label}</button>)}
      </div>}
      <Sheet open={more} onClose={()=>setMore(false)} title="更多选题">
        <div className="section-title">内容方向</div>
        {[{id:PICKS,label:"AI 二次精选"},{id:AI_IDEAS,label:"AI原创灵感"},{id:BENCHMARK,label:"小红书高赞对标"},...cats.filter(c=>c.id!=="hot"&&c.id!=="campus"&&c.id!=="china")].map(c=><button className="list-btn" key={c.id} onClick={()=>{setCat(c.id);setMore(false)}}><span className="grow">{c.label}</span><ChevronRight size={16}/></button>)}
        <div className="section-title">偏好</div>
        <label className="list-btn"><input type="checkbox" checked={hideDone} onChange={e=>setHideDone(e.target.checked)}/><span className="grow">隐藏已做视频</span></label>
        <button className="list-btn" onClick={()=>{setMore(false);setAdding(true)}}><Plus size={16}/><span className="grow">添加栏目</span><ChevronRight size={16}/></button>
        {cats.find(c=>c.id===cat)&&cat!=="hot"&&<button className="list-btn" onClick={async()=>{const c=cats.find(x=>x.id===cat);if(!c||!(await askConfirm(`删除栏目「${c.label}」？`)))return;if(c.custom)st.set({custom:st.custom.filter(x=>x.id!==c.id)});else st.set({removed:[...st.removed,c.id]});setCat("hot");setMore(false)}}><Trash2 size={16}/><span className="grow">删除当前栏目</span></button>}
        <div className="section-title">韩网原作者雷达</div>
        {(benchmark?.sources||[]).map(o=><div key={o.name} className="row" style={{padding:"8px 0"}}><div className="grow"><b className="small">{o.name}</b><div className="muted">{o.type}</div></div><a className="btn sm" href={o.youtube} target="_blank" rel="noreferrer">Shorts ↗</a>{o.instagram&&<a className="btn sm" href={o.instagram} target="_blank" rel="noreferrer">IG ↗</a>}</div>)}
        <div className="section-title">韩网近期热议</div>
        {trends.slice(0,8).map(t=><div className="row" key={t.query} style={{padding:"7px 0"}}><div className="grow small">{t.title}<div className="muted"><a href={t.url} target="_blank" rel="noreferrer">{t.source} ↗</a></div></div><button className="btn sm" onClick={()=>{setMore(false);setQ(t.query);if(hasKey)run("search",async()=>setResults(await search(t.query)));else window.open(ytSearchUrl(t.query),"_blank","noopener,noreferrer")}}>找原片</button></div>)}
        {topics.length>0&&<details><summary className="muted">AI 解读趋势</summary>{topics.map(t=><button key={t.zh} className="chip" onClick={()=>{setMore(false);setQ(t.ko);window.open(ytSearchUrl(t.ko),"_blank","noopener,noreferrer")}}>{t.zh}</button>)}</details>}
        <div className="muted" style={{margin:"12px 0"}}>近三个月优先，四五个月内高热度也可；公开视频元数据不代表已获转载许可。INS 栏目收录有公开统计的具体 Reels，非官方全站排行榜。</div>
      </Sheet>
      {!results && cat === PICKS && (
        <div className="card">
          <div className="row"><div className="grow"><b>从合格素材里精选 8 条</b><div className="sub">优先近期热点、学习价值和小红书的情绪共鸣{st.picks ? ` · 上次 ${new Date(st.picks.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</div></div>
            <button className="btn primary sm" disabled={!!busy} onClick={() => run("picks", aiPicks)}>{busy === "picks" ? <span className="spin" /> : <Sparkles size={14} />}{st.picks ? "重新挑" : "开始挑"}</button></div>
        </div>
      )}
      {!results&&cat===REELS&&<ReelsPane data={reels} loading={loading} failed={reelError} q={reelQuery} clear={()=>{setQ("");setReelQuery("")}} hidden={st.hidden} done={hideDone?new Set(jobs.map(j=>j.url).filter(Boolean)):new Set()} onHide={id=>st.set({hidden:[...st.hidden,id]})} onPreview={setPreview}/>}
      {!results && cat===BENCHMARK&&<BenchmarkPane b={benchmark} mode="cases" onPreview={setPreview}/>}
      {!results && cat===AI_IDEAS&&<BenchmarkPane b={benchmark} mode="ideas" onPreview={setPreview}/>}
      {!results&&!special&&cat!==PICKS&&<div className="discovery-status">
        <span>{info.error?"暂无新候选":info.at?`更新 ${new Date(info.at).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}`:"近3个月优先"} · {list.length} 条</span>
        {list.length>10&&<button className="btn sm ghost" onClick={changeBatch}><RefreshCw size={13}/>换一批</button>}
      </div>}
      {!results&&cat==="china"&&!!benchmark?.travel?.length&&<details open className="card"><summary className="small">明星在华旅行 · 原片线索（长视频/仅参考）</summary>{benchmark.travel.map(t=>previewSource(t.url)?<button className="list-btn" key={t.url} onClick={()=>setPreview({url:t.url,title:t.title,description:t.detail})}><span className="grow"><b className="small">{t.title}</b><div className="muted">{t.detail}</div></span><Play size={15}/></button>:<a className="list-btn" key={t.url} href={t.url} target="_blank" rel="noreferrer"><span className="grow"><b className="small">{t.title}</b><div className="muted">{t.detail}</div></span><ExternalLink size={15}/></a>)}</details>}
      {(!special || results) && (loading && !list.length ? <Empty title="正在加载…" /> : list.length === 0 ? (
        <Empty icon={<Clapperboard size={36} />} title={cat === PICKS && !st.picks ? "还没有精选" : "没有符合要求的素材"}>
          {cat === PICKS ? "点上面「开始挑」。没有 AI Key 也会先按规则评分。" : cat==="china"?"暂时没有符合热度与时长要求的明星在华短片。上方保留已核实节目线索。":"系统下次更新再补充，不拿不合格的视频凑数。也可以搜索或贴原片链接。"}
        </Empty>
      ) : (
        <><div className="vgrid discovery-grid">{page.map((v) => <VCard key={v.id} v={v} quickReady={quickReady} done={doneIds.has(v.id)} onPreview={()=>setPreview({url:v.url,title:v.pick?.zh_title||v.zhTitle||v.title,description:v.pick?.why||v.editorialReason,onMake:v.referenceOnly?undefined:()=>make(v,false).catch(errToast)})} onMake={() => make(v,true).catch(errToast)} onHide={() => st.set({ hidden: [...st.hidden, v.id] })} />)}</div>{!results&&activeOffset+shown<list.length&&<button className="btn big" style={{marginTop:12}} onClick={()=>setShown(n=>n+10)}>再看10条</button>}</>
      ))}
      {preview&&<MediaPreview key={preview.url} item={preview} onClose={()=>setPreview(null)}/>}
      <AddCategory open={adding} onClose={() => setAdding(false)} onAdded={(id) => setCat(id)} />
    </>
  );
}

function ReelsPane({data,loading,failed,q,clear,hidden,done,onHide,onPreview}:{data:ReelData|null;loading:boolean;failed:boolean;q:string;clear:()=>void;hidden:string[];done:Set<string|undefined>;onHide:(id:string)=>void;onPreview:(item:PreviewItem)=>void}){
  const list=(data?.items||[]).filter(v=>!hidden.includes("ig:"+v.id)&&!done.has(v.url)&&(!q||[v.title,v.originalTitle,v.account,v.reason].join(" ").toLowerCase().includes(q)));
  if(!data)return <Empty title={failed?"INS 选题暂时读取失败":"正在读取 INS 热门…"}>{failed?"点右上角刷新重试。":""}</Empty>;
  return <>
    <div className="discovery-status"><span>INS · {list.length} 条具体原帖</span>{q?<button className="btn sm ghost" onClick={clear}>清除筛选</button>:<span>{data.at.slice(5,10)} 更新{loading?"中":""}</span>}</div>
    {list.map(v=><article className="card reel-card" key={v.id}>
      <div className="row" style={{gap:8,alignItems:"flex-start"}}><div className="reel-icon" aria-hidden><Instagram size={20}/></div><div className="grow" style={{minWidth:0}}><div className="reel-title">{v.title}</div><div className="muted ellipsis">{v.account} · {v.publishedAt?v.publishedAt.slice(5,10):"发布日期待核"}{v.duration?" · "+Math.round(v.duration)+"秒":""}</div></div><button className="icon-btn" aria-label="不感兴趣" onClick={()=>onHide("ig:"+v.id)}><ThumbsDown size={15}/></button></div>
      <div className="reel-metrics"><b>{v.views?fmtViews(v.views)+"播放":v.likes?fmtViews(v.likes)+"赞":"热度待核"}</b><span className="muted">{v.observedAt.slice(5,10)} 观测 · {v.speech==="reported"?"韩语对白有报道":"待确认对白"}</span></div>
      <div className="small" style={{lineHeight:1.45}}>{v.reason}</div>
      <div className="btns reel-actions"><button className="btn primary" onClick={()=>onPreview({url:v.url,title:v.title,description:v.reason,onMake:()=>make({title:v.title,url:v.url,channel:v.account,editorialReason:v.reason+"。仅使用有权处理的原片。"},false).catch(errToast)})}><Play size={16}/>预览</button><button className="btn" onClick={()=>make({title:v.title,url:v.url,channel:v.account,editorialReason:v.reason+"。Instagram 原帖需核对取得授权；仅使用本人上传或有权处理的原片，不保留未经授权的背景音乐。"},false).catch(errToast)}>准备制作</button><button className="icon-btn" aria-label="复制原片链接" onClick={()=>copyText(v.url).then(ok=>toast(ok?"已复制原片链接":"复制失败",ok?"ok":"err"))}><Copy size={16}/></button></div>
      <details className="discovery-details"><summary>统计来源</summary><a href={v.evidence} target="_blank" rel="noreferrer">公开统计记录 ↗</a><div>{v.originalTitle}</div><div>第三方历史观测，并非实时全站排行。Instagram 自动下载未接入，制作时需要有权使用的原片。</div></details>
    </article>)}
    {!list.length&&<Empty title="没有匹配的 Reels">试试清除筛选或刷新。</Empty>}
    {!!data.trends?.length&&<details className="card"><summary className="small">韩网热梗 · 跨平台原创灵感</summary>{data.trends.map(t=><div className="reel-trend" key={t.ko}><b className="small">{t.title}</b><div className="muted">{t.ko} · {t.observedAt.slice(5,10)}</div><div className="small">{t.reason}</div><div className="btns"><a className="btn sm" href={t.source} target="_blank" rel="noreferrer">趋势来源 ↗</a>{t.youtube&&<button className="btn sm" onClick={()=>onPreview({url:t.youtube!,title:t.title,description:t.reason})}><Play size={13}/>YouTube例子{t.youtubeViews?" · "+fmtViews(t.youtubeViews)+"播放":""}</button>}<button className="btn sm" onClick={()=>copyText("请围绕这个韩网新梗创作原创韩语短视频："+t.title+" / "+t.ko+"。"+t.reason+"；韩语旁白、中文讲解、精致竖屏动画，不复制原作画面、音乐或表演。").then(ok=>toast(ok?"已复制原创需求":"复制失败",ok?"ok":"err"))}>原创需求</button></div></div>)}</details>}
    <div className="muted" style={{padding:"4px 2px 14px"}}>真实原帖入口与注明日期的第三方统计；并非 Instagram 官方全站排行榜。已授权原片可进入制作。</div>
  </>;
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
function VCard({ v, done, quickReady, onMake, onHide, onPreview }: { v: Video; done: boolean; quickReady:boolean; onMake: () => void; onHide: () => void; onPreview:()=>void }) {
  const age=v.publishedAt ? Math.max(0,Math.floor((Date.now()-Date.parse(v.publishedAt))/864e5)) : null;
  return <div className="vcard">
    <button type="button" className="vthumb preview-thumb" onClick={onPreview} aria-label={"预览原片："+(v.pick?.zh_title||v.zhTitle||v.title)}>
      <img src={ytThumb(v)} alt="" loading="lazy" decoding="async" style={{width:"100%",height:"100%",objectFit:"cover",position:"absolute",inset:0}}/>


      <span style={{position:"absolute",top:7,left:7,padding:"3px 7px",borderRadius:8,background:"rgba(0,0,0,.70)",color:"#fff",fontSize:11}}>{v.referenceOnly?"旧片参考":v.resurfacedAt?"近期翻红":age!==null&&age<=7?"本周":age!==null&&age<=90?"近期":age!==null&&age<=150?"高热":"待核"}</span>
      <span className="preview-play"><Play size={22} fill="currentColor"/></span><span className="preview-label">页内预览</span>
    </button>
    <div className="vbody">
      <div className="vtitle clamp2">{v.pick?.zh_title||v.zhTitle||v.title}</div>
      <div className="muted ellipsis">{v.channel}{done?" · 做过":""}</div>
      <div className="muted discovery-meta">{v.publishedAt?.slice(5,10)||"日期待核"} · {v.views?fmtViews(v.views)+"播放":"暂无播放量"}{v.duration?" · "+Math.round(v.duration)+"秒":""}</div>
      {(v.pick?.why||v.editorialReason)&&<div className="small discovery-reason clamp2">{v.pick?.why||v.editorialReason}</div>}
      <div className="vacts">
        {v.referenceOnly?<button className="btn" onClick={onPreview}>查看参考</button>:<button className="btn primary" onClick={onMake}>{v.duration==null?"先核片":quickReady?"一键制作":"制作"}</button>}
        <button className="btn discovery-hide" onClick={onHide} aria-label="不感兴趣"><ThumbsDown size={14}/></button>
      </div>
      <details className="discovery-details"><summary>详情与出处</summary>
        {(v.pick||v.zhTitle)&&<div className="muted">{v.title}</div>}
        <div className="muted">{v.rights==="license-listed"?"开放许可仍须核查条款":"转载权限待确认"}</div>
        {v.metricSource&&<a href={v.metricSource} target="_blank" rel="noreferrer" className="muted">统计依据 ↗</a>}
        {v.resurfacedEvidence&&<a href={v.resurfacedEvidence} target="_blank" rel="noreferrer" className="muted">近期传播依据 ↗</a>}
      </details>
    </div>
  </div>;
}
function BenchmarkPane({b,mode,onPreview}:{b:Benchmark|null;mode:"cases"|"ideas";onPreview:(item:PreviewItem)=>void}){
 if(!b)return <Empty title="正在读取选题资料…"/>;
 if(mode==="cases")return <>
  <div className="card"><h3>实测对标：{b.account}</h3><div className="sub">{b.observedAt} · 浏览 {b.sampleCount} 篇笔记；深度核对 {b.cases.length} 个视频</div><div className="muted" style={{marginTop:6}}>{b.note}</div><a className="btn sm" style={{marginTop:8}} href={b.source} target="_blank" rel="noreferrer">打开账号 ↗</a></div>
  {b.cases.map(c=><div className="card" key={c.title}><h3>{c.title}</h3><div className="sub">{c.date} · {Math.round(c.duration)}秒 · {c.format}</div><div className="row" style={{gap:8,margin:"8px 0"}}><span className="badge">赞 {fmtViews(c.likes)}</span>{c.saves!=null&&<span className="badge">收藏 {c.saves}</span>}<span className="badge">评论 {c.comments}</span></div><div className="small">{c.why}</div><div className="btns" style={{marginTop:10}}><a className="btn sm" href={c.url} target="_blank" rel="noreferrer">看对标笔记</a>{c.original&&(previewSource(c.original)?<button className="btn sm" onClick={()=>onPreview({url:c.original!,title:c.title})}><Play size={13}/>官方节目原片</button>:<a className="btn sm" href={c.original} target="_blank" rel="noreferrer">官方节目原片</a>)}</div></div>)}
  {(b.otherAccounts||[]).map(o=><div className="card" key={o.account}><h3>另一对标 · {o.account}</h3><div className="muted">抽样{o.sampleCount}篇</div><div className="small" style={{marginTop:6}}>{o.finding}</div><a className="btn sm" style={{marginTop:8}} href={o.source} target="_blank" rel="noreferrer">打开账号 ↗</a></div>)}
  <div className="card"><h3>从真实数据学到什么</h3>{b.signals.map(x=><div key={x.theme} style={{padding:"9px 0",borderBottom:"1px solid var(--line)"}}><b className="small">{x.theme}</b><div className="muted">{x.evidence}</div><div className="small">{x.principle}</div></div>)}</div>
 </>;
 return <><div className="card"><h3>AI原创灵感 · 不需要真人出镜</h3><div className="sub">从高赞内容吸收选题结构，做新的脚本和原创动画。不是现成视频，也没有虚构播放量；复制制作需求后可交给 v 完成。</div></div>
 {b.ideas.map(i=><div className="card" key={i.title}><h3>{i.title}</h3><div className="sub">{i.format}</div><div className="small" style={{margin:"8px 0"}}><b>{i.hook}</b><br/>{i.script}</div><div className="chips">{i.expressions.map(e=><span key={e} className="chip">{e}</span>)}</div><button className="btn primary big" onClick={()=>copyText("请制作一条原创韩语学习短视频，不能真人出镜：\n"+i.title+"\n"+i.format+"\n"+i.script+"\n词汇："+i.expressions.join("、")+"\n韩语原声或韩语旁白为主、中文解释；输出精致竖屏视频、封面和小红书文案，不使用未经许可的音乐或原画。").then(ok=>toast(ok?"已复制制作需求，发给 v 即可":"复制失败，请长按文字",ok?"ok":"err"))}><Sparkles size={16}/>复制制作需求</button></div>)}</>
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
