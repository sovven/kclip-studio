import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {assess,rankCandidates,trendTitleOk,CATEGORIES} from "../src/lib/categories.js";
const now=Date.parse("2026-12-30T14:00:00Z");
const v=(id,patch={})=>({id,title:"한국 직장인 공감 대화",channel:"사내뷰공업 beautyfool",views:100000,duration:40,publishedAt:"2026-12-20",speech:"ko",...patch});
test("new spoken trend wins over old, high views, music and baby clips",()=>{
 const recent=v("aaaaaaaaaaa",{title:"BTS 뷔 짝사랑 고백",channel:"BTS",publishedAt:"2026-12-28",trendMatched:true});
 const old=v("bbbbbbbbbbb",{publishedAt:"2026-08-05",views:1000000});
 const bad=[v("ccccccccccc",{title:"BTS Official Music Video",views:900000000}),v("ddddddddddd",{title:"아기의 반응",views:900000000}),v("eeeeeeeeeee",{speech:"other"}),v("fffffffffff",{publishedAt:"2024-12-01"}),v("ggggggggggg",{publishedAt:undefined}),v("hhhhhhhhhhh",{publishedAt:"2026-09-01",views:800})];
 assert.deepEqual(rankCandidates([old,...bad,recent],"hot",{now}).map(x=>x.id),[recent.id,old.id]);
});
test("prevents fake old data and preserves explicitly labeled references",()=>{
 const older=v("iiiiiiiiiii",{publishedAt:"2026-03-28",editorialVerified:true,referenceOnly:true,category:"idol"});
 assert.equal(assess(older,now).referenceOnly,true);
 assert.equal(assess({...older,editorialVerified:false},now),null);
});
test("dedupe and channel diversity",()=>{
 const repeated=Array.from({length:12},(_,i)=>v(("repeat"+String(i).padStart(5,"0")).slice(0,11)));
 const items=rankCandidates([...repeated,repeated[0]],"hot",{now});
 assert.equal(items.length,1);assert.equal(new Set(items.map(x=>x.id)).size,1);
});
test("filter Korean conversational trend headlines",()=>{
 assert.equal(trendTitleOk("BTS 뷔가 라이브에서 짝사랑 고백"),true);
 assert.equal(trendTitleOk("신곡 댄스 챌린지 영상"),false);
 assert.equal(trendTitleOk("대통령 정치 토론 인터뷰"),false);
});
test("seed contains real URL metadata, near-term categories, no false licenses",()=>{
 const seed=JSON.parse(fs.readFileSync(new URL("../public/data/seed.json",import.meta.url),"utf8"));
 const hot=rankCandidates(seed.items,"hot",{now}).filter(x=>!x.referenceOnly);
 assert.ok(hot.length>=12);assert.ok(new Set(hot.map(x=>x.category)).size>=5);
 assert.ok(hot.every(x=>Date.parse(x.publishedAt)&&now-Date.parse(x.publishedAt)<=150*864e5));
 assert.ok(seed.items.every(x=>x.url==="https://www.youtube.com/watch?v="+x.id&&x.rights==="unknown"));
 assert.ok(CATEGORIES.some(x=>x.id==="talk"));assert.ok(CATEGORIES.some(x=>x.id==="daily"));
});

test("recent viral example and 3-minute speech allowed, not talking-head lessons",()=>{
 const long=v("mmmmmmmmmmm",{title:"수지 현실 남매 인터뷰",duration:133,benchmarkFit:9});
 assert.ok(assess(long,now));
 assert.equal(assess({...long,duration:181},now),null);
 assert.equal(assess(v("nnnnnnnnnnn",{title:"한국어 강의 문법 강좌"}),now),null);
 assert.equal(assess(v("ooooooooooo",{title:"东北话VS韩语 教师讲解",editorialVerified:true}),now),null);
});
test("an old original needs fresh, verified resurgence evidence",()=>{
 const old=v("ppppppppppp",{publishedAt:"2023-09-06",title:"뷔 현실 남매 인터뷰",editorialVerified:true,resurfacedAt:"2026-12-10",resurfacedEvidence:"https://www.rednote.com/discovery/item/example"});
 assert.ok(assess(old,now));
 assert.equal(assess({...old,resurfacedEvidence:undefined},now),null);
 assert.equal(assess({...old,resurfacedAt:"2026-09-01"},now),null);
});
test("benchmark cases and non-face original briefs are separate",()=>{
 const b=JSON.parse(fs.readFileSync(new URL("../public/data/benchmark.json",import.meta.url),"utf8"));
 assert.equal(b.sampleCount,149);
 assert.ok(b.cases.some(c=>c.likes===15400&&c.saves===1115&&c.comments===269));
 assert.ok(b.ideas.length>=6&&b.ideas.every(i=>i.script&&i.expressions.length>=2));
});

test("near-dupes, aliases and same episode diversify instead of repeating",()=>{
 const a=v("a1111111111",{title:"한 친구의 현실 고민 #shorts",channel:"띱 Deep",storyKey:"deep:1",category:"relationship",editorialVerified:true});
 const b=v("b1111111111",{title:"한 친구의 현실 고민 #쇼츠",channel:"DEEP",views:300000});
 const c=v("c1111111111",{title:"썸 타는 친구에게 하는 말",channel:"띱",storyKey:"deep:1"});
 const d=v("d1111111111",{title:"전과자 카이 대학생 인터뷰",channel:"ootb STUDIO"});
 const e=v("e1111111111",{title:"유재석 인터뷰 웃긴 순간",channel:"유 퀴즈"});
 const list=rankCandidates([a,b,c,d,e],"hot",{now});
 assert.ok(list.length>=3);
 assert.ok(list.filter(x=>x.title.includes("한 친구의 현실 고민")).length===1);
 assert.ok(list.some(x=>x.category==="campus"));
});
test("China travel needs a public figure, not generic influencer",()=>{
 assert.equal(assess(v("c2222222222",{title:"상하이 여행 일상 대화",channel:"일반 여행 브이로그"}),now),null);
 assert.equal(assess(v("c3333333333",{title:"박명수 상하이 여행 웃긴 대화",channel:"할명수"}),now)?.category,"china");
});
