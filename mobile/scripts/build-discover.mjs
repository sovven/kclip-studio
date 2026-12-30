// 定时发现：只抓公共视频元数据和韩网热议标题，不下载视频、不使用账号或 Cookie。
import { execFile } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { refreshReels } from "./build-reels.mjs";
import { CATEGORIES, CANDIDATE_VERSION, assess, rankCandidates, titleOk, trendTitleOk, BLOCK, NEWS } from "../src/lib/categories.js";
const OUT=process.argv[2]||"public/data/discover.json";
// 计划任务来自默认分支，但会检出 mobile。让入口脚本自身更新 INS，无需更改电脑版分支。
const reelsWork=refreshReels(path.join(path.dirname(OUT),"reels.json"),null).catch(e=>console.warn("INS 公开报道更新失败，保留种子:",String(e.message).slice(0,120)));
const PREV=process.argv[3]; const DAY=86400000;
const now=Date.now();
const read=p=>{try{return p&&existsSync(p)?JSON.parse(readFileSync(p,"utf8")):null}catch{return null}};
const prev=read(PREV), seed=read(path.join(path.dirname(OUT),"seed.json"))||{items:[],trends:[]};
const run=(args,timeout=35000)=>new Promise((resolve,reject)=>execFile("yt-dlp",["--no-warnings","--socket-timeout","12","--retries","0",...args],{maxBuffer:32<<20,timeout},(err,out,stderr)=>err?reject(new Error(String(stderr||err.message).slice(-250))):resolve(out)));
const dateStr=e=>e.upload_date&&/^\d{8}$/.test(e.upload_date)?e.upload_date.replace(/^(\d{4})(\d{2})(\d{2})$/,"$1-$2-$3"):(e.timestamp||e.release_timestamp)?new Date((e.timestamp||e.release_timestamp)*1000).toISOString().slice(0,10):undefined;
const url=id=>"https://www.youtube.com/watch?v="+id;
const queryUrl=q=>"https://www.youtube.com/results?search_query="+encodeURIComponent(q)+"&sp=CAISBBABGAE%3D";
function flat(e,pl,topic,trendMatched){
 const id=e.id;if(!/^[\w-]{11}$/.test(id||""))return null;
 return {id,url:url(id),title:e.title||"",channel:e.channel||e.uploader||pl.channel||pl.uploader||"",views:Number(e.view_count)||0,duration:Number.isFinite(e.duration)?e.duration:null,thumb:"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg",publishedAt:dateStr(e),height:e.height,width:e.width,topic,trendMatched,sourceAt:new Date().toISOString(),rights:"unknown"};
}
let listBlocked=false,detailBlocked=false;
function blocked(e){return /not a bot|confirm you.re not|sign in to confirm|HTTP Error (?:403|429)|CAPTCHA/i.test(String(e.message))}
async function ytList(s){
 if(listBlocked)return [];
 try{const j=JSON.parse(await run(["--flat-playlist","-J","--playlist-items","1-16",s.url]));return (j.entries||[]).map(e=>flat(e,j,s.topic,s.trendMatched)).filter(Boolean)}
 catch(e){if(blocked(e))listBlocked=true;console.warn("发现列表:",String(e.message).slice(0,100));return []}
}
async function detail(v){
 if(detailBlocked)return v;
 try{
  const j=JSON.parse(await run(["-J","--skip-download","--no-playlist",v.url],30000));
  const ac=Object.keys(j.automatic_captions||{}), orig=(ac.find(k=>k.endsWith("-orig"))||"").replace("-orig","");
  const speech=(orig||j.language)?((orig||j.language).startsWith("ko")?"ko":"other"):"unknown";
  const desc=(j.description||"").replace(/\s+/g," ").slice(0,220);
  return {...v,title:j.title||v.title,channel:j.channel||v.channel,publishedAt:dateStr(j)||v.publishedAt,duration:j.duration??v.duration,views:j.view_count??v.views,height:j.height||v.height,width:j.width||v.width,speech,desc,rights:/무단 전재|무단 복제|무단 재배포|may not be copied|without permission/i.test(j.description||"")?"prohibited":/creative commons/i.test(j.license||"")?"license-listed":"unknown"};
 }catch(e){if(blocked(e))detailBlocked=true;return v}
}
const decode=s=>(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&apos;|&#39;|&#039;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
async function fetchText(u){const r=await fetch(u,{headers:{"user-agent":"KCLIP discovery metadata/1.2"},signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("HTTP "+r.status);return r.text()}
async function rssTrends(q="연예인 (인터뷰 OR 고백 OR 발언 OR 수상소감 OR 예능 OR 라이브 OR 유행어) when:7d"){
 const xml=await fetchText("https://news.google.com/rss/search?q="+encodeURIComponent(q)+"&hl=ko&gl=KR&ceid=KR:ko");
 const rows=[];
 for(const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
  const x=m[1],title=decode(x.match(/<title>([\s\S]*?)<\/title>/)?.[1]).replace(/\s+-\s+[^-]+$/,"");
  const link=decode(x.match(/<link>([\s\S]*?)<\/link>/)?.[1]),publishedAt=new Date(decode(x.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]));
  if(!trendTitleOk(title)||!Number.isFinite(+publishedAt)||now-+publishedAt>7*DAY||!/^https:\/\//.test(link))continue;
  rows.push({title,query:title.replace(/[“”"…·,!?]/g," ").replace(/\s+/g," ").slice(0,60),source:decode(x.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1])||"한국 뉴스 RSS",url:link,publishedAt:publishedAt.toISOString()});
 }
 return rows.slice(0,12);
}
async function communityTrends(){
 const html=await fetchText("https://theqoo.net/hot");
 const seen=new Set(),rows=[];
 for(const m of html.matchAll(/href=["'](\/hot\/\d+)["'][^>]*>([^<]{9,150})/g)){
  const title=decode(m[2]);if(!trendTitleOk(title)||seen.has(title))continue;seen.add(title);
  rows.push({title,query:title.replace(/[“”"…·,!?]/g," ").slice(0,60),source:"theqoo HOT",url:"https://theqoo.net"+m[1],observedAt:new Date(now).toISOString()});
 }
 return rows.slice(0,12);
}
// 官方频道 RSS：公开发布日期的独立元数据来源；不靠登录、下载或绕过验证。
const RSS_CHANNELS=[
 ["UC5xLohcPE65Y-U62X6snmRQ","빠더너스 BDNS"],
 ["UCeS6R89S32mSOxTNoEqrN7g","사내뷰공업 beautyfool"],
 ["UC1B6SalAoiJD7eHfMUA9QrA","숏박스"],
 ["UCXEKwWflysXu312NmIP_dlw","너덜트"],
 ["UC-uIpGINZDL-VIHQQzJW8jw","TEO 테오"],
 ["UC920m3pMPH45qztdhppZhwA","유 퀴즈 온 더 튜브"],
 ["UCRmm8763aqO0CoeLCA2jNSA","ootb STUDIO"],
 ["UCaxbXRPhdHPXjM-e-F00LVA","띱 Deep"],
 ["UCQ2O-iftmnlfrBuNsUUTofQ","채널십오야"],
 ["UCmbGE7Y2ov7pTBuUrkXgtTQ","할명수"],
 ["UCwx6n_4OcLgzAGdty0RWCoA","워크맨 Workman"],
 ["UCqq-ovGE01ErlXakPihhKDA","1theK Originals"],
];
async function channelRss([cid,channel]){
 try{
  const xml=await fetchText("https://www.youtube.com/feeds/videos.xml?channel_id="+cid),rows=[];
  for(const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
   const x=m[1],id=x.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1],title=decode(x.match(/<title>([\s\S]*?)<\/title>/)?.[1]),publishedAt=decode(x.match(/<published>([\s\S]*?)<\/published>/)?.[1]);
   const desc=decode(x.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1]);
   if(!id||!publishedAt||!titleOk(title)||BLOCK.test(title)||!/#shorts|쇼츠|숏폼/i.test(title+" "+desc)||/무단 (?:전재|복제|재배포)|may not be copied|without permission/i.test(desc))continue;
   const views=+(x.match(/<media:statistics[^>]*views=["'](\d+)["']/)?.[1]||0);
   rows.push({id,url:url(id),title,channel,views,publishedAt,duration:null,desc:desc.slice(0,220),thumb:"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg",sourceAt:new Date().toISOString(),metadataSource:"官方频道RSS",rights:"unknown"});
  }
  return rows;
 }catch(e){return []}
}

const rssP=Promise.all(RSS_CHANNELS.map(channelRss));
const tp=await Promise.allSettled([rssTrends(),rssTrends("전과자 카이 OR 유퀴즈 OR 숏박스 OR 띱 OR 할명수 OR 연예인 중국 여행 when:7d"),rssTrends("인스타그램 릴스 (한국 상황극 OR 인터뷰 OR 유행어 OR 화제 발언) when:7d"),communityTrends()]);
const trendMap=new Map();
for(const t of [...tp.flatMap(r=>r.status==="fulfilled"?r.value:[]),...(seed.trends||[]),...(prev?.trends||[])]){
 const d=Date.parse(t.publishedAt||t.observedAt||"");if(!Number.isFinite(d)||now-d>14*DAY||d>now+DAY||trendMap.has(t.query))continue;trendMap.set(t.query,t);
}
const trends=[...trendMap.values()].slice(0,16);
const specs=new Map();
// 每组优先精选账号，再精准搜索，去重后限并发，避免慢、重复和耗时过长。
for(const c of CATEGORIES.filter(c=>c.kind!=="hot")){
 for(const u of (c.ch||[]).slice(0,3))if(!specs.has(u))specs.set(u,{url:u});
 for(const q of (c.q||[]).slice(0,3)){const u=queryUrl(q);if(!specs.has(u))specs.set(u,{url:u});}
}
for(const t of trends.slice(0,5)){const u=queryUrl(t.query+" shorts");specs.set(u,{url:u,topic:t.title,trendMatched:true});}
const all=(await rssP).flat();const rssCount=all.length;const sources=[...specs.values()];
for(let i=0;i<sources.length;i+=4){
 if(listBlocked)break;
 all.push(...(await Promise.all(sources.slice(i,i+4).map(ytList))).flat());
}
const unique=new Map();for(const v of all){const old=unique.get(v.id);if(!old||v.trendMatched&&!old.trendMatched)unique.set(v.id,v)}
// 日期/语言未知的列表项仅作内部候选。不能证明最近发布日期，就不进默认推荐。
const candidates=[...unique.values()].filter(v=>titleOk(v.title)&&!BLOCK.test(v.title)&&(!NEWS.test(v.channel)||/MBN Entertainment/i.test(v.channel))&&assess(v,now,true)).sort((a,b)=>Number(!!b.trendMatched)-Number(!!a.trendMatched)||b.views-a.views);
const enriched=[];
for(let i=0;i<Math.min(candidates.length,32);i+=4){
 if(detailBlocked)break;
 enriched.push(...await Promise.all(candidates.slice(i,i+4).map(detail)));
}
const verifiedIds=new Set(enriched.map(v=>v.id));
const pool=[...enriched,...candidates.filter(v=>!verifiedIds.has(v.id)),...(seed.items||[]),...(prev?.categories||[]).flatMap(c=>c.items||[])];
// 删除陈旧/重复/音乐/无关候选，而不是把上次失败抓到的垃圾重新填回去。
const categories=CATEGORIES.map(c=>({id:c.id,items:rankCandidates(pool,c.id,{now,limit:32}).filter(v=>c.id!=="hot"||!v.referenceOnly)}));
mkdirSync(path.dirname(OUT),{recursive:true});
writeFileSync(OUT,JSON.stringify({schema:CANDIDATE_VERSION,at:now,artists:[],buzz:trends.map(t=>t.title),trends,categories,liveCount:enriched.filter(v=>v.publishedAt).length,rssCount}));
console.log("发现更新：",categories.map(c=>c.id+":"+c.items.length).join(" "), "韩网趋势",trends.length,"本轮新增验证日期",enriched.filter(v=>v.publishedAt).length);

await reelsWork;
