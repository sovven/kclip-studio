// 发现页的默认栏目和过滤规则（手机版和 GitHub Actions 抓数据的脚本共用，和电脑版 server.mjs 一样）
export const CATEGORIES = [
  { id: "hot", label: "今日热点", kind: "hot" },
  { id: "issue", label: "韩网话题", q: ["연예인 썰 shorts", "연예계 이슈 shorts", "연예인 레전드 썰 shorts", "연예인 미담 shorts", "방송 레전드 발언 shorts", "예능 비하인드 썰 shorts"] },
  { id: "variety", label: "综艺名场面", ch: ["https://www.youtube.com/@ddeunddeun/shorts", "https://www.youtube.com/@SBSRunningMan/shorts", "https://www.youtube.com/@JTBCVoyage/shorts", "https://www.youtube.com/@workman/shorts", "https://www.youtube.com/@WassupMan/shorts", "https://www.youtube.com/@mmtg_official/shorts", "https://www.youtube.com/@SBSCatch/shorts", "https://www.youtube.com/@mbicnews/shorts"], q: ["예능 레전드 shorts", "예능 웃긴 장면 shorts", "유재석 웃긴 shorts", "런닝맨 레전드 shorts"] },
  { id: "idol", label: "爱豆有梗", q: ["아이돌 예능 웃긴 shorts", "아이돌 인터뷰 웃긴 shorts", "아이돌 자컨 레전드 shorts", "아이돌 라디오 썰 shorts", "아이돌 팬사인회 웃긴 shorts", "아이돌 말실수 shorts"] },
  { id: "talk", label: "访谈金句", ch: ["https://www.youtube.com/@ddeunddeun/shorts"], q: ["인생 조언 연예인 인터뷰 shorts", "유퀴즈 감동 명언 shorts", "짠한형 shorts", "살롱드립 shorts", "사주 연예인 shorts", "역술가 연예인 사주 풀이 shorts"] },
  { id: "life", label: "生活共鸣", ch: ["https://www.youtube.com/@shortbox/shorts", "https://www.youtube.com/@nerdult/shorts"], q: ["길거리 인터뷰 shorts", "시민 인터뷰 웃긴 shorts", "감동 실화 shorts", "할머니 할아버지 감동 shorts", "가족 웃긴 순간 shorts", "연애 공감 shorts", "직장인 공감 shorts"] },
  { id: "drama", label: "热播韩剧", ch: ["https://www.youtube.com/@SBSCatch/shorts", "https://www.youtube.com/@netflixkcontent/shorts", "https://www.youtube.com/@NetflixKorea/shorts", "https://www.youtube.com/@jtbcdrama/shorts"], q: ["드라마 명장면 shorts", "드라마 명대사 shorts"] },
];
// 不做体育、政治：标题命中这些词就过滤
export const BLOCK = /올림픽|금메달|은메달|동메달|선수|경기|축구|야구|농구|배구|골프|펜싱|양궁|KBO|K리그|월드컵|국가대표|대통령|국회|정치|선거|여당|야당|탄핵|정부|장관|의원|北|군사|전쟁|대선|토론|이재명|이준석|윤석열|국민의힘|민주당|검찰|재판|구속|성추행|성폭행|살인|사망|사고|뉴스|속보/;
// 新闻台的短视频基本是时政和社会新闻，整个频道不要
export const NEWS = /뉴스|news|YTN|연합|MBN|채널A|TV조선|KNN|시사/i;
export const DANCE = /챌린지|challenge|dance|댄스|안무|직캠|fancam|M\/V|\bMV\b|teaser|티저|trailer|performance|퍼포먼스|OUT NOW|코레오|choreo|#fyp|#추천|cover|커버|무대|stage|엠카|인기가요|음악중심|뮤직뱅크|음방|live clip|라이브 클립|응원법|컨셉|concept|highlight medley|발매|컴백|comeback|릴스|reels|ASMR|vlog|브이로그/i;
// 标题去掉 #标签 和表情后几乎不剩字的，多半是舞蹈、自拍这类"看脸不看话"的视频
export const titleOk = (t = "") => !DANCE.test(t) && t.replace(/#[^\s#]+/g, "").replace(/[^\p{L}\p{N}]/gu, "").length >= 4;
