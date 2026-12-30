import {test} from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import {reportRows,mergeReels} from "./build-reels.mjs";
test("public report extractor verifies links, engagement and rejects concerts",()=>{
 const row=(title,id,likes)=>`<tr><td><button>${title}</button><a href="https://www.instagram.com/reel/${id}/">원문</a></td><td>@metacomedy</td><td>릴스</td><td>${likes}개</td><td>10개</td></tr>`;
 const rs=reportRows(row("크리스마스 하루 전 최고의 선택","DhU8FkmBlDP","72,852")+row("댄스 챌린지","DhU8FkmBlDQ","99,900")+row("친구 공감","DhU8FkmBlDR","1,200"),"https://example.org/report","2026-12-29");
 assert.equal(rs.length,1);assert.equal(rs[0].likes,72852);assert.equal(rs[0].views,null);assert.equal(rs[0].publishedAt,null);
});
test("seed has distinct real direct Reels, evidence and dated metrics",()=>{
 const s=JSON.parse(fs.readFileSync(new URL("../public/data/reels-seed.json",import.meta.url)));
 const m=mergeReels(s.items,[],[],Date.parse("2026-12-30T00:00Z"));
 assert.equal(m.length,8);assert.equal(new Set(m.map(v=>v.account)).size,8);
 assert.ok(m.some(v=>v.id==="DgZnKAJyWy6"&&v.views===3800000));assert.ok(m.every(v=>v.evidence&&v.observedAt&&v.url.startsWith("https://www.instagram.com/reel/")));
 assert.ok(m.filter(v=>v.speech==="reported").length>=5);
});
