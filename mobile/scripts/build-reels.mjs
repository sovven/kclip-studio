// 仅公开报道中的 Reels 原帖链接和历史统计；不登录 Instagram，不下载视频。
import fs from "node:fs";
import path from "node:path";
const reportBase="https://xn--hy1b46cpil42g.com/insights/daily-trend-";
const out=process.argv[2]||"public/data/reels.json";
const prev=process.argv[3];
const read=p=>{try{return p?JSON.parse(fs.readFileSync(p,"utf8")):null}catch{return null}};
const decode=s=>(s||"").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&nbsp;/g," ").replace(/\s+/g," ").trim();
export function reportRows(html,source,observedAt){
 const items=[];
 for(const tr of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
  const cells=[...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>x[1]); if(cells.length<5)continue;
  const link=cells[0].match(/https:\/\/(?:www\.)?instagram\.com\/reel\/([A-Za-z0-9_-]{8,20})\/?/i);
  const account=decode(cells[1]).match(/@[A-Za-z0-9_.]+/)?.[0];
  const likesStr=decode(cells[3]).match(/[\d,]+/)?.[0],likes=likesStr?Number(likesStr.replace(/,/g,"")):0;
  const title=decode(cells[0]).replace(/상세 분석|원문/g,"").trim();
  if(!link||!account||!/릴스/.test(decode(cells[2]))||likes<10000||title.length<5||
     !/코미디|개그|웃|공감|상황극|선택|반전|인터뷰|가족|친구|연애|대화|토크|전과자|유퀴즈/i.test(title+" "+account)||
     /직캠|댄스|챌린지|뮤직|MV|SPOT VIDEO|티저|콘서트|노래|공연|음원|정치/i.test(title))continue;
  items.push({id:link[1],url:"https://www.instagram.com/reel/"+link[1]+"/",account,title,originalTitle:title,publishedAt:null,duration:null,views:null,likes,observedAt,reason:"韩国公开日报观测到的高赞 Reels；需先核对原声、内容与时长。",speech:"unknown",evidence:source,rights:"unknown"});
 }
 return items;
}
export function mergeReels(seed=[],old=[],live=[],now=Date.now()){
 const m=new Map();
 for(const v of [...seed,...old,...live]){
  if(!v||!/^https:\/\/www\.instagram\.com\/reel\/[\w-]{8,20}\/$/.test(v.url)||!/^https:\/\//.test(v.evidence||"")||v.rights==="prohibited")continue;
  const d=Date.parse(v.publishedAt||v.observedAt||"");
  if(!Number.isFinite(d)||now-d>90*864e5||d>now+864e5)continue;
  const before=m.get(v.id);
  if(!before){m.set(v.id,v);continue}
  if(Date.parse(v.observedAt)>=Date.parse(before.observedAt))m.set(v.id,{...before,...v,title:before.speech==="reported"?before.title:v.title,reason:before.speech==="reported"?before.reason:v.reason,publishedAt:v.publishedAt||before.publishedAt,duration:v.duration??before.duration,views:v.views??before.views,likes:v.likes??before.likes,speech:before.speech==="reported"?"reported":v.speech,evidence:before.speech==="reported"?before.evidence:v.evidence});
 }
 const list=[...m.values()].sort((a,b)=>Number(b.speech==="reported")-Number(a.speech==="reported")||Date.parse(b.observedAt)-Date.parse(a.observedAt)||(b.views||0)-(a.views||0));
 const counts=new Map();return list.filter(v=>{const n=counts.get(v.account)||0;counts.set(v.account,n+1);return n<2}).slice(0,36)
}
export async function refreshReels(output=out,previous=prev){
 const seed=read(path.join(path.dirname(output),"reels-seed.json"))||{items:[],trends:[]};
 let old=read(previous);
 if(!old)try{const r=await fetch("https://sovven.github.io/kclip-studio/data/reels.json",{signal:AbortSignal.timeout(5000)});if(r.ok)old=await r.json()}catch{}
 old=old||{items:[]};
 const dates=Array.from({length:4},(_,i)=>new Date(Date.now()-i*864e5).toISOString().slice(0,10));
 const results=await Promise.allSettled(dates.map(async date=>{
  const source=reportBase+date+"/";const r=await fetch(source,{signal:AbortSignal.timeout(8000),headers:{"user-agent":"KCLIP public metadata feed"}});if(!r.ok)throw Error("HTTP "+r.status);
  return reportRows(await r.text(),source,date)
 }));
 const live=results.flatMap(x=>x.status==="fulfilled"?x.value:[]);
 const items=mergeReels(seed.items,old.items,live);
 const trendMap=new Map();for(const t of [...(seed.trends||[]),...(old.trends||[])])if(Date.now()-Date.parse(t.observedAt)<=45*864e5&&!trendMap.has(t.ko))trendMap.set(t.ko,t);
 fs.writeFileSync(output,JSON.stringify({...seed,at:new Date().toISOString(),items,trends:[...trendMap.values()],reportCount:live.length,reportOK:results.filter(x=>x.status==="fulfilled").length},null,2));
 console.log("INS公开报告候选",live.length,"总计",items.length);
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname))refreshReels().catch(e=>{console.error(e);process.exitCode=1});
