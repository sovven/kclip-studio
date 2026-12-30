// 小红书韩语选题，而非韩国娱乐总榜。浏览器、自动抓取、AI 精选共用规则。
export const CATEGORIES = [
  { id: "hot", label: "推荐", kind: "hot" },
  { id: "idol", label: "明星热梗", q: ["유퀴즈 연예인 현실 남매 인터뷰 shorts", "아이돌 라이브 웃긴 대화 shorts", "배우 인터뷰 가족 찐친 사연 shorts", "연예인 화제 발언 shorts", "아이돌 말실수 사투리 shorts"], ch: ["https://www.youtube.com/channel/UC920m3pMPH45qztdhppZhwA/shorts", "https://www.youtube.com/@bdns/shorts", "https://www.youtube.com/channel/UC-uIpGINZDL-VIHQQzJW8jw/shorts"] },
  { id: "life", label: "职场校园共鸣", q: ["한국 상황극 직장인 공감 shorts", "취준생 면접 공감 shorts", "한국 대학생 문과 취업 인터뷰 shorts", "아나운서 방송 끝나고 상황극 shorts", "공무원 현실 대화 shorts"], ch: ["https://www.youtube.com/channel/UCeS6R89S32mSOxTNoEqrN7g/shorts", "https://www.youtube.com/@bdns/shorts", "https://www.youtube.com/@shortbox/shorts", "https://www.youtube.com/@nerdult/shorts"] },
  { id: "relationship", label: "恋爱人际", q: ["연애 공감 상황극 shorts", "짝사랑 고백 한국 예능 shorts", "소개팅 연애 현실 대화 shorts", "친구 사이 서운할 때 shorts"], ch: ["https://www.youtube.com/@shortbox/shorts", "https://www.youtube.com/@nerdult/shorts"] },
  { id: "daily", label: "真实对话·语言反差", q: ["한국인 존댓말 반말 웃긴 상황극 shorts", "외국인 한국말 잘해서 놀란 한국인 shorts", "사진관 대화 상황극 shorts", "한국 공무원 일상 대화 shorts", "한국인 일상 대화 상황극 shorts"], ch: ["https://www.youtube.com/channel/UCeS6R89S32mSOxTNoEqrN7g/shorts"] },
  { id: "talk", label: "获奖感言·金句", q: ["배우 수상소감 shorts", "청룡영화상 수상소감 shorts", "연예인 진심 인터뷰 위로 조언 shorts", "유퀴즈 인생 조언 명언 shorts", "한국 배우 감사 인사 shorts"], ch: ["https://www.youtube.com/@ddeunddeun/shorts"] },
  { id: "variety", label: "综艺爆笑", q: ["최근 예능 웃긴 대화 레전드 shorts", "살롱드립 웃긴 대화 shorts", "핑계고 토크 웃긴 shorts", "런닝맨 말실수 예능 shorts"], ch: ["https://www.youtube.com/@ddeunddeun/shorts", "https://www.youtube.com/@SBSRunningMan/shorts", "https://www.youtube.com/@JTBCVoyage/shorts", "https://www.youtube.com/@workman/shorts"] },
  { id: "issue", label: "韩国文化·街访", q: ["한국 길거리 인터뷰 가치관 shorts", "한국인 문화 차이 일상 대화 shorts", "한국 MZ 유행어 말투 인터뷰 shorts", "한국인 중국 문화 인터뷰 shorts"] },
  { id: "animation", label: "动画原声·社会观察", q: ["한국 애니메이션 사회 공감 상황극 shorts", "외모 스트레스 애니메이션 한국어 shorts", "한국 웹애니메이션 회사 공감 대화 shorts", "한국 애니메이션 심리 일상 shorts"] },
  { id: "campus", label: "校园职场", q: ["전과자 카이 웃긴 대화 shorts", "전과자 카이 대학생 인터뷰 쇼츠", "워크맨 일하다 웃긴 상황 쇼츠", "워크돌 알바 공감 shorts"], ch: ["https://www.youtube.com/channel/UCRmm8763aqO0CoeLCA2jNSA/shorts","https://www.youtube.com/channel/UCwx6n_4OcLgzAGdty0RWCoA/shorts"] },
  { id: "china", label: "明星来中国", q: ["연예인 중국 여행 웃긴 장면 쇼츠", "아이돌 상하이 여행 대화 shorts", "박명수 상하이 중국 쇼츠", "전현무 중국 푸저우 현무로드 쇼츠", "독박투어 중국 여행 웃긴 쇼츠"], ch: ["https://www.youtube.com/channel/UCmbGE7Y2ov7pTBuUrkXgtTQ/shorts"] },
  { id: "drama", label: "韩剧台词", q: ["최근 한국 드라마 명대사 대화 shorts", "한국 드라마 설레는 대사 shorts", "직장 드라마 현실 대사 shorts"], ch: ["https://www.youtube.com/@SBSCatch/shorts", "https://www.youtube.com/@NetflixKorea/shorts", "https://www.youtube.com/@jtbcdrama/shorts"] }
];
const extra = {
 idol:["UCqq-ovGE01ErlXakPihhKDA","UCQ2O-iftmnlfrBuNsUUTofQ","UCmbGE7Y2ov7pTBuUrkXgtTQ"],
 life:["UCaxbXRPhdHPXjM-e-F00LVA","UCRmm8763aqO0CoeLCA2jNSA"],
 relationship:["UCaxbXRPhdHPXjM-e-F00LVA","UC1B6SalAoiJD7eHfMUA9QrA"],
 daily:["UCaxbXRPhdHPXjM-e-F00LVA","UC1B6SalAoiJD7eHfMUA9QrA"],
 variety:["UCRmm8763aqO0CoeLCA2jNSA","UCQ2O-iftmnlfrBuNsUUTofQ","UCmbGE7Y2ov7pTBuUrkXgtTQ"],
 talk:["UC920m3pMPH45qztdhppZhwA","UC-uIpGINZDL-VIHQQzJW8jw"],
};
for(const c of CATEGORIES)if(extra[c.id])c.ch=[...extra[c.id].map(id=>"https://www.youtube.com/channel/"+id+"/shorts"),...(c.ch||[])];
export const BLOCK = /올림픽|금메달|은메달|동메달|축구|야구|농구|배구|골프|펜싱|양궁|KBO|K리그|월드컵|국가대표|대통령|문재인|국회|정치|선거|여당|야당|탄핵|정부|장관|의원|군사|전쟁|대선|이재명|이준석|윤석열|국민의힘|민주당|검찰|재판|구속|성추행|성폭행|살인|사망|참사|속보|무당|사주 풀이|점술|가짜뉴스/i;
export const NEWS = /뉴스|news|YTN|연합|MBN|채널A|TV조선|TVCHOSUN|KNN|시사|문재인 공식/i;
export const DANCE = /챌린지|challenge|dance|댄스|안무|직캠|fancam|M\/V|\bMV\b|official (?:music )?video|티저|teaser|trailer|예고편|preview|performance|퍼포먼스|OUT NOW|choreo|코레오|커버곡|커버댄스|무대|stage|엠카|인기가요|음악중심|뮤직뱅크|음방|live clip|응원법|컨셉포토|highlight medley|발매|컴백|comeback|ASMR|먹방|레시피|recipe|게임플레이|gameplay|강아지|고양이|고릴라|동물|아기(?:의|가| 반응)|육아|slime|슬라임|랭킹 TOP|모음집|캘리그라피|성대모사/i;
const DISALLOWED = /영어회화|영어듣기|영어 공부|외국인 반응|해외반응|중국어 회화|자막만|가사|lyrics|fan edit|photo edit|생일 축하 영상|팬메이드|무단전재/i;
const SELF_TEACH = /한국어\s*(?:강의|선생님|입문|초급 문법)|korean lesson|learn korean|韩语(?:零基础|教学|跟读|老师|发音教程|单词合集)|东北话\s*(?:VS|对比)\s*韩语|天津话\s*(?:VS|对比)\s*韩语/i;
const ANIMATION = /애니메이션|웹애니|웹툰|animated|animation|AI\s*(?:애니|설명|만화)|일러스트|动画|插画|AI讲解/i;
export const titleOk = (t = "") => !DANCE.test(t) && !DISALLOWED.test(t) && (!SELF_TEACH.test(t)||ANIMATION.test(t)) && t.replace(/#[^\s#]+/g, "").replace(/[^\p{L}\p{N}]/gu, "").length >= 4;
const SIG = {
  campus: /전과자|워크돌|대학생|대학교|대학\s*생활|학과|교수님|캠퍼스|수강신청|알바|취업|면접|워크맨/i,
  china: /중국\s*(?:여행|현지|문화|상하이)|상해\s*여행|상하이|푸저우|베이징|칭다오|장가계|왕홍|독박투어.*중국|현무로드.*중국/i,
  idol: /아이돌|방탄|BTS|뷔|태형|카이|EXO|엑소|장혁|박명수|유재석|이준|전현무|수지|송혜교|제니|김우빈|이광수|연예인|배우|장원영|아이브|태어나 보니 오빠|라이브|팬싸|팬사인|연예계/i,
  life: /직장|회사|팀장|상사|취준|취업|면접|퇴사|연봉|알바|대학생|학교|학생|친구|가족|남매|형제|동생|잔소리|현실|공감|꼰대|출근|야근|인생|수능/i,
  relationship: /연애|남친|여친|남자친구|여자친구|소개팅|짝사랑|첫사랑|고백|결혼|이별|썸|사귀|사궈|친구|서운|위로|고민/i,
  daily: /일상|대화|상황극|말투|사투리|존댓말|반말|호칭|표현|말실수|편의점|카페|주문|손님|지하철|공항|식당|부탁|감사|사과|알바|서비스|뭐 필요한/i,
  talk: /수상\s*소감|시상식|백상|청룡|감사 인사|명언|조언|위로|감동 소감|진심|인생 이야기|인터뷰/i,
  variety: /예능|전과자|채널십오야|할명수|워크맨|워크돌|라디오스타|짠한형|나영석|핑계고|살롱드립|런닝맨|유퀴즈|아는형님|토크|말실수|썰|웃김|웃긴|웃참|웃음|레전드|반응|대화|상황극|콩트|호흡/i,
  issue: /길거리\s*인터뷰|시민\s*인터뷰|인터뷰|한국 문화|한국인|유행어|사투리|문화 차이|한국 생활|부산 사람|중국 문화|MBTI/i,
  animation: /애니메이션|웹애니|웹툰|animated|animation|AI\s*(?:애니|설명|만화)|일러스트|动画|插画|AI讲解/i,
  drama: /드라마|명대사|명장면|대사|웹드라마/i,
};
const TALK_SIGN = /전과자|워크맨|워크돌|채널십오야|할명수|띱|Deep|공감|개그|ㅋㅋ|친구|썸|케이크|대화|토크|인터뷰|말실수|말투|사투리|상황극|콩트|공감|고백|짝사랑|수상\s*소감|명대사|조언|위로|썰|질문|친구|손님|알바|회사|직장|연애|결혼|감사|웃긴|웃참|라이브|남매|형제|동생|찐친|잔소리|반전|아나운서|앵커|퇴근|고민|외모|필터|불안|심리|눈치|대사|퀴즈|speech|conversation|crush|talk/i;
const ORIGINAL = /유 퀴즈|유퀴즈|쇼박스|띱 Deep|띱|ootb STUDIO|채널십오야|할명수|원더케이 오리지널|1theK Originals|빠더너스|BDNS|사내뷰공업|beautyfool|숏박스|shortbox|너덜트|nerdult|워크맨|workman|뜬뜬|ddeunddeun|TEO 테오|tvN|SBS Catch|KBS Entertain|JTBC|런닝맨|Netflix Korea|Harper.s BAZAAR/i;
// 已知频道别名统一计数，跨账号同话题也去重。
export const CANDIDATE_VERSION = 4;
const sourceName=v=>{const text=(v.channel||"").normalize("NFKC").toLowerCase();
 for(const [name,rx] of [["ootb",/ootb|오오티비/],["deep",/띱|\bdeep\b/],["shortbox",/숏박스|shortbox/],["youquiz",/유\s*퀴즈|you\s*quiz/],["bdns",/빠더너스|bdns/],["beauty",/사내뷰공업|beautyfool/],["nerdult",/너덜트|nerdult/],["teo",/테오|\bteo\b/],["ddeun",/뜬뜬|ddeunddeun/],["15ya",/십오야|15ya/],["halmyungsoo",/할명수/],["workman",/워크맨|workman/]]) if(rx.test(text))return name;
 return text.replace(/[^\p{L}\p{N}]/gu,"")||"unknown";
};
const cleanTitle=t=>(t||"").normalize("NFKC").toLowerCase().split(/\s*[|｜]\s*/)[0].replace(/#[^\s#]+/g,"").replace(/(?:\bshorts?\b|쇼츠|ㅋㅋ+|ㅎㅎ+)/g,"").replace(/[^\p{L}\p{N}]/gu,"");
const grams=t=>new Set([...t].slice(0,-1).map((c,i)=>c+[...t][i+1]));
const similar=(a,b)=>{if(a===b&&a.length>=3)return true;if(a.length<8||b.length<8)return false;const x=grams(a),y=grams(b);let n=0;for(const g of x)if(y.has(g))n++;return n/Math.max(x.size,y.size)>=.70};
const episodeKey=v=>{if(v.storyKey)return v.storyKey;const title=(v.title||"").normalize("NFKC"),ep=/(?:\bep\.?\s*|제\s*)(\d{1,4})(?:회|화)?/i.exec(title);return ep?sourceName(v)+":"+ep[1]:null};
const publicFigure=/아이돌|연예인|배우|가수|개그맨|방탄|BTS|EXO|엑소|카이|수지|뷔|박명수|전현무|이준|유재석|이광수|김준호|유세윤|장동민|김대희|홍인규|Young K|데이식스|DAY6|할명수|독박투어|현무로드|채널십오야/i;
const DAY = 86400000;
export const dateAge = (v, now=Date.now()) => {
  const ms = Date.parse(v.publishedAt || "");
  return Number.isFinite(ms) && ms <= now + DAY ? Math.max(0, (now - ms) / DAY) : null;
};
const clipText = v => [v.title, v.channel, v.desc, v.topic].filter(Boolean).join(" ");
export function assess(v, now=Date.now(), loose=false) {
  if (!v || !/^[\w-]{11}$/.test(v.id || "") || !titleOk(v.title) || BLOCK.test(v.title) || (NEWS.test(v.channel || "")&&!/MBN Entertainment/i.test(v.channel||""))) return null;
  if (["other", "none"].includes(v.speech) || v.rights==="prohibited") return null;
  if (v.duration != null && (!Number.isFinite(v.duration) || v.duration < 10 || v.duration > 180)) return null;
  const age = dateAge(v, now), views = Math.max(0, +v.views || 0);
  // 最近90天首选；91–150天仅流量强的题材。用户明确指出重新流行的旧素材单独作参考，不冒充新发。
  const reference = v.referenceOnly === true && v.editorialVerified === true;
  const reAge=Date.parse(v.resurfacedAt||"");
  const resurfaced=v.editorialVerified===true&&Number.isFinite(reAge)&&now-reAge>=-DAY&&now-reAge<=30*DAY&&/^https:\/\//.test(v.resurfacedEvidence||"");
  if (!loose && !resurfaced && !reference && (age == null || age > 150 || (age > 90 && views < 100000) || (age > 7 && views < 10000 && !v.trendMatched))) return null;
  const t = clipText(v), editorial = v.editorialVerified === true, original = ORIGINAL.test(v.channel || "");
  const koTitle = /[\uAC00-\uD7A3]/.test(v.title || "");
  if (!koTitle && v.speech !== "ko" && !editorial) return null;
  const matched = Object.keys(SIG).filter(k => SIG[k].test(t));
  if(matched.includes("china")&&!publicFigure.test(t)) return null;
  if (ANIMATION.test(t) && !matched.includes("animation")) matched.push("animation");
  if (editorial && Object.hasOwn(SIG,v.category) && !matched.includes(v.category)) matched.unshift(v.category);
  if (!matched.length || (!TALK_SIGN.test(t) && !original && !editorial && v.speech !== "ko")) {
    if (!loose || !koTitle || !original) return null;
  }
  const category = matched.includes("china") ? "china" : /전과자|워크돌|워크맨/.test(t) && matched.includes("campus") ? "campus" : editorial && Object.hasOwn(SIG,v.category) ? v.category : matched[0] || "variety";
  const topicStrength = TALK_SIGN.test(t) ? 27 : 14;
  const language = v.speech === "ko" ? 22 : 8;
  const timing = age == null ? 0 : age <= 7 ? 34 : age <= 30 ? 25 : age <= 90 ? 14 : 5;
  const velocity = age == null ? 0 : Math.min(20, Math.max(0, Math.log10(1+views/Math.max(1,age))*4));
  const popularity = Math.min(24, Math.max(0, (Math.log10(1+views)-3)*7));
  const format = v.duration >= 20 && v.duration <= 90 ? 12 : v.duration ? 5 : -8;
  const quality = v.height >= 720 || v.width >= 1080 ? 8 : original ? 5 : 0;
  const trend = v.trendMatched || resurfaced ? 14 : 0;
  // 高赞账号实证：职业/语言反差、明星真实家庭与友情、原创动画社会观察。
  const benchmarkFit=(/남매|형제|동생|잔소리|찐친|존댓말|반말|말실수|취준|면접|문과|직장|공무원|앵커|아나운서|외모|필터|눈치|반전|외국인.*한국말/i.test(t)?12:0)+(ANIMATION.test(t)&&/공감|일상|심리|외모|사회|대화|직장/.test(t)?8:0);
  const creatorFit=(/ootb|띱|deep|shortbox|숏박스|유퀴즈|채널십오야|할명수|워크맨|살롱드립/i.test(t)?9:0)+(/ootb|띱|deep|전과자|채널십오야|할명수/i.test(t)?12:0)+(matched.includes("china")?14:0)+(/웃긴|웃참|웃음|ㅋㅋ|공감|현실|찐친|반전|썸|케이크|전과자|워크맨|말실수|고민/.test(t)?6:0);
  const score = Math.round(creatorFit + topicStrength + language + timing + velocity + popularity + format + quality + trend + benchmarkFit + Math.max(0, Math.min(10, v.benchmarkFit||0)) + (editorial ? 6 : 0) - (reference ? 20 : 0));
  const label = CATEGORIES.find(c => c.id === category)?.label || "韩语对话";
  const reason = v.editorialReason || label + " · " + (age == null ? "发布日期待核实" : age <= 7 ? "近一周热点" : age <= 90 ? "近三个月" : resurfaced ? "近期再次传播" : reference ? "旧片选题参考" : "四五个月内高播放") + " · " + (v.speech === "ko" ? "韩语语音元数据确认" : "对话候选，待看片");
  return { ...v, category, matches: matched, score, editorialReason: reason };
}
export function rankCandidates(items, category="hot", options={}) {
  const {now=Date.now(), limit=32, loose=false} = options, found=new Map();
  for (const v of items || []) {
    const a=assess(v,now,loose);
    if (!a || (category !== "hot" && !loose && a.category !== category && !a.matches.includes(category))) continue;
    if (!found.has(a.id) || found.get(a.id).score < a.score) found.set(a.id,a);
  }
  const sorted=[...found.values()].sort((a,b)=>Number(!!a.referenceOnly)-Number(!!b.referenceOnly)||b.score-a.score||b.views-a.views);
  // 每个视频归属一个主类别；推荐页按频道与主题交错，而不是同一节目刷屏。
  const out=[], channels=new Map(), groups=new Map(), episodes=new Set(), titles=[];
  const candidates=sorted.filter(v=>category==="hot"||loose||v.category===category);
  while(candidates.length&&out.length<limit){
    let best=-1,bestScore=-Infinity;
    for(let i=0;i<candidates.length;i++){
      const v=candidates[i],ch=sourceName(v),n=channels.get(ch)||0,g=groups.get(v.category)||0,ep=episodeKey(v),title=cleanTitle(v.title);
      if(n >= (category==="hot"?2:5)||(category==="hot"&&g>=5)||ep&&episodes.has(ep)||titles.some(t=>similar(t,title)))continue;
      const adjusted=v.score-(category==="hot"?n*28+g*9+(out.at(-1)&&sourceName(out.at(-1))===ch?35:0):n*9)-Number(!!v.referenceOnly)*200;
      if(adjusted>bestScore){bestScore=adjusted;best=i}
    }
    if(best<0)break;
    const v=candidates.splice(best,1)[0],ch=sourceName(v),ep=episodeKey(v);
    channels.set(ch,(channels.get(ch)||0)+1);groups.set(v.category,(groups.get(v.category)||0)+1);
    if(ep)episodes.add(ep);titles.push(cleanTitle(v.title));out.push(v);
  }
  return out;
}
// 热榜只保留带有真实表达/互动的热点标题。不是所有娱乐新闻都适合制作字幕。
export const trendTitleOk = t => typeof t==="string" && t.length>=9 && t.length<=115 && !BLOCK.test(t) && titleOk(t) && TALK_SIGN.test(t) && /[\uAC00-\uD7A3]/.test(t);
