// 给 AI 的提示词：从电脑版（server.mjs 和 xhs-bilingual-clip 的 SKILL.md）搬过来，改成手机里直接返回 JSON
import type { Seg } from "./ai";
import type { Edit } from "./layout";
import { lessonsNote } from "./lessons";

const fmt = (s: number) => s.toFixed(1);

export function editPrompt(o: { title: string; channel?: string; url?: string; note?: string; duration: number; segs: Seg[]; frameTimes: number[]; coverStyle: string }) {
  return `你在把一条韩国短视频做成小红书"韩语学习"账号的双语字幕视频（版式：黑底 9:16、顶部两行大标题、中间原片、下方韩语原声字幕 + 中文字幕、单词胶囊卡），同时写封面钩子和小红书文案。
视频信息：标题「${o.title || "（未知）"}」${o.channel ? `，频道「${o.channel}」` : ""}${o.url ? `，链接 ${o.url}` : ""}；成片时长 ${fmt(o.duration)} 秒。${o.note ? `\n用户备注：${o.note}` : ""}
附图是原片在这些时间点（秒）的画面，按顺序：${o.frameTimes.map(fmt).join("、")}。用它们看懂剧情、人物，判断画面里有没有烧录的韩语台词字幕。

Whisper 听写结果（时间是秒，可能有听错、断句不准）：
${o.segs.map((s) => `[${fmt(s.start)}-${fmt(s.end)}] ${s.text}`).join("\n") || "（没有听写到台词）"}

要求：
1. 字幕 cues：按听写和画面定稿韩语原文 orig，配中文 zh。时间对齐听写（秒，从 0 开始，不超过 ${fmt(o.duration)}），相邻不重叠。每条原文最多 2 行（可以用 \\n 手动换行，每行约 16 个韩文字以内）+ 中文 1 行（约 20 个汉字以内），超了就拆成两条。听不清、没把握的句子宁可删掉也不要编，删掉的写进 uncertain。
2. 翻译要说人话：按中文母语者会怎么说来写，不要逐字直译。
3. subMode：画面里如果已经有准确的韩语台词字幕（逐句烧录在画面上），填 "zh"（只加中文字幕，orig 仍照实写）；没有台词字幕、只有综艺花字，填 "bilingual"。
4. 标题 title：两行，口语化、有钩子，用 [方括号] 标出 1-2 个要用强调色的关键词；两行字数相同（不含方括号）、不加标点，每行 6-9 个字。
5. 单词卡 cards：选 2-4 个有看点的实用句型、有情绪的词或原片的梗（不要成长、练习这种平淡基础词），word 是韩语（短），mean 是中文释义（短），出现时间跟着对应台词，每张至少显示 2.5 秒，互不重叠。
6. credit：素材出处，格式"素材：<平台/频道>《节目名》<期数>"，不知道期数就不写期数。必须填。
7. coverAt：从附图的时间点里挑一个人物清楚、没有烧录大字幕的画面做封面底图，填那个时间（秒）。coverHook：封面钩子，orig 是一句原片里的韩语（短），zh 是一句中文钩子（≤16 字）。封面版式是 ${o.coverStyle}。
8. caption：小红书文案全文。第一行是标题（≤20 字，带 1 个 emoji）；正文是剧情钩子（2-3 句）+ 视频里的表达词汇表（3-5 条，格式"韩语｜中文释义"）+ 一句互动提问；然后一行"素材：..."写出处；最后一行 5-8 个话题标签（#韩语学习 等）。不要提到其他机构或账号的名字，不要用"最""第一"等绝对化用语，不要站外平台名。
9. 不做体育、政治、负面社会新闻；如果视频是这类内容，在 uncertain 里写明。${lessonsNote()}

只输出 JSON，不要其他文字；字符串里不要用英文双引号，引用一律用「」：
{"subMode":"bilingual","title":["第一行","第[二]行"],"credit":"素材：...","cues":[{"start":0.0,"end":2.1,"orig":"","zh":""}],"cards":[{"word":"","mean":"","start":0,"end":2.5}],"coverAt":0,"coverHook":{"orig":"","zh":""},"zhTitle":"中文标题","summary":"内容一句话","uncertain":[],"caption":""}`;
}

export const SELF_CHECK_TEXT = `排版标准是"好看"，像小红书上做得好的博主那样：
· 断行要在意思完整的地方断，不能有一两个字或一个标点单独掉到下一行，两行长短要协调；
· 字号、粗细、颜色层次清楚，关键词高亮要高亮完整的词，留白均衡；
· 字有没有超出画面、被裁切、互相压住、压住人脸；单词卡在亮画面上看不看得清；
· 封面和字幕的韩文、中文是否对得上，有没有乱码或错字。`;

export function selfCheckPrompt(e: Edit, shownCues: number[]) {
  return `你是小红书双语字幕短视频的交付质检。附图第 1 张是 3:4 封面，后面几张是成片里的画面（依次对应字幕第 ${shownCues.map((i) => i + 1).join("、")} 条）。
${SELF_CHECK_TEXT}
当前数据（JSON）：
${JSON.stringify({ title: e.title, coverHook: e.coverHook, cues: e.cues.map((c, i) => ({ i, orig: c.orig, zh: c.zh })) })}${lessonsNote()}

有问题就直接给出修好的值（只给要改的字段；cues 里只列要改的那几条，用 i 指明第几条，可以用 \\n 手动换行）。没有问题 fix 就给 {}。
只输出 JSON：{"issues":["一句话一个问题"],"fix":{"title":["",""],"coverHook":{"orig":"","zh":""},"cues":[{"i":0,"orig":"","zh":""}]}}`;
}

export function revisePrompt(o: { text: string; edit: Edit; caption: string; palette: string; coverStyle: string; duration: number; big: boolean }) {
  return `这是一条已经做好的小红书双语字幕视频。用户看了成片，${o.big ? "和你在对话里确认了下面的修改方案" : "提出修改意见"}：
「${o.text}」

当前工程数据（JSON，时间单位秒，成片时长 ${o.duration.toFixed(1)}）：
${JSON.stringify({ title: o.edit.title, credit: o.edit.credit, subMode: o.edit.subMode, palette: o.palette, coverStyle: o.coverStyle, coverAt: o.edit.coverAt, coverHook: o.edit.coverHook, cues: o.edit.cues, cards: o.edit.cards })}
小红书文案：
${o.caption}

可改的字段：title（两行，[方括号]高亮，两行字数相同、不加标点）、credit、subMode（bilingual/zh）、palette（yellow 字幕黄/apricot 奶油杏/mint 薄荷/rose 雾粉/haze 灰蓝）、coverStyle（band/poster/card/reels）、coverAt、coverHook、cues（整份给出）、cards（整份给出）、caption（整份给出）、trimStart/trimEnd（要剪掉开头或结尾时，给相对当前成片的新起止秒数）。
只改意见涉及的部分，其他保持原样；意见里提到的每一处都要改到。改字幕时守规则：每条原文最多 2 行、中文 1 行，相邻不重叠。${lessonsNote()}
只输出 JSON，不要其他文字；字符串里不要用英文双引号，引用一律用「」：
{"changes":{只放要改的字段},"note":"一句中文说明你改了什么","missed":"没做到的部分（都做到了就留空）"}`;
}

export function chatPrompt(o: { edit: Edit; caption: string; title: string; history: string }) {
  const srt = o.edit.cues.slice(0, 60).map((c, i) => `${i + 1}. [${c.start.toFixed(1)}-${c.end.toFixed(1)}] ${c.orig.replace(/\n/g, " ")} / ${c.zh}`).join("\n");
  return `你是小红书双语字幕短视频的剪辑负责人，正在和用户商量怎么修改一条已经做好的成片。现在只讨论，不动任何东西。
可改的部分：caption=小红书文案；cover=封面（版式、底图时间、钩子）；subs=字幕（每条有时间、韩文、中文）；style=画面上的标题、配色、单词卡；cut=剪掉开头结尾。改字幕/样式/剪辑要重新导出视频（和成片一样长的时间），只改文案或封面很快。

作品标题：${o.title}
画面标题：${o.edit.title.join(" / ")}
双语字幕：
${srt || "（没有）"}
小红书文案（节选）：
${o.caption.slice(0, 1200) || "（没有）"}

用户长期要求（经验本）：${lessonsNote() || "（还没有）"}

对话记录：
${o.history}

请用中文回复用户，口语、简短：
1. 先一两句复述你理解的需求；
2. 再分条说打算怎么改（改哪块、具体改成什么、要不要重新导出视频）；
3. 需求不清楚就只问一个最关键的问题，先不给方案。
最后单独一行输出（用户看不到这一行）：
PLAN_JSON {"ready":true或false,"plan":"交给执行者的完整修改方案，写清每处改成什么"}`;
}

export function captionCheckPrompt(text: string, edit?: Edit) {
  const srt = (edit?.cues || []).map((c) => `${c.orig.replace(/\n/g, " ")}\n${c.zh}`).join("\n").slice(0, 6000);
  return `你是小红书"韩语学习"账号的文案校对。检查下面这篇小红书文案，只找真正的问题：
1. 中文错别字、病句、标点错误
2. 韩语拼写、띄어쓰기、语法错误；韩语单词的中文释义或例句翻译不准确
3. 引用的台词和视频字幕对不上（字幕见下方）
4. 小红书违禁/限流词（如"最""第一"等绝对化用语、引流、站外平台名）
不要改写风格，不要挑没问题的地方，不要加原作者出处或"侵删"之类的话。${lessonsNote() ? `\n5. 违反了下面这些用户长期要求的地方也要指出：${lessonsNote()}` : ""}
只输出 JSON，不要其他文字；字符串里不要用英文双引号，引用请用「」：
{"issues":[{"where":"原文里有问题的片段","problem":"问题是什么（一句话）","fix":"改成什么"}],"revised":"把所有问题改好后的完整文案（没有问题就原样返回）"}

文案：
${text}

视频双语字幕：
${srt || "（没有）"}`;
}

export function recommendPrompt(list: unknown[], buzz: string[], artists: string[]) {
  return `你是小红书"韩语学习 + 韩娱"账号的选题编辑。目标观众是小红书上的：韩语学习者、韩国文化爱好者、K-pop 追星族、韩综爱好者（大多是 18–30 岁中国女生）。
下面是从 YouTube 抓到的、最近播放量高的韩国短视频候选（JSON）。挑出 8 条**放到小红书也会有很多人点赞收藏**的。

好选题的标准（按重要性）：
1. 中国观众**不需要韩国背景知识**也能看懂笑点或共鸣点（太"韩国人才懂"的梗、本土时事、冷门艺人要排除）
2. 小红书上已验证好卖的类型：名人访谈里的人生感悟、韩国命理/占卜大师锐评明星、街头采访、家人/老人/惊喜等温暖瞬间、生活共鸣（MBTI、职场、恋爱）、综艺爆笑名场面；或在中国知名度高的爱豆/演员/综艺，或者情绪很强（爆笑、心动、感动、共鸣）
3. 和中国有关的内容（爱豆说中文、韩国人吃中国菜、谈中国）在小红书特别吃香
4. 有一两句好学、好用的韩语口语
5. 60 秒以内最好；播放量高说明最近火
硬性排除：纯舞蹈/纯音乐/MV/舞台直拍（没有台词就没法做字幕）、体育、政治/时政、负面社会新闻、灾难事故、低俗擦边。

只输出 JSON 数组，不要其他文字；字符串里不要用英文双引号，引用请用「」。每项：{"id":原id,"zh_title":"中文小标题(≤14字，小红书风格)","summary":"一句话讲视频内容","why":"小红书用户为什么会喜欢（点出人群和情绪）","tags":["2-3个标签"],"cover_style":"band|poster|card|reels 之一","score":1-10}
韩网正在热议：${buzz.join("、") || "（没有）"}
韩国音源榜最火的艺人（仅供参考，不要只选音乐内容）：${artists.join("、") || "（没有）"}
候选：${JSON.stringify(list)}`;
}

export function buzzPrompt(titles: string[]) {
  return `下面是韩国女粉社区 theqoo 的 HOT 热帖标题（实时）。挑出 10 个"韩国人正在热议、放到小红书（中国 18-30 岁女生，韩语学习/韩娱/追星/综艺）也会有人看"的话题，并给每个话题一个能在 YouTube 搜到相关短视频的韩文搜索词。
优先：爱豆/艺人的有趣瞬间、综艺梗、流行语和梗、生活共鸣（职场、恋爱、家人、MBTI）、韩国文化/方言/习惯。排除：政治、社会负面新闻、八卦丑闻、体育。
全部用简体中文。只输出 JSON 数组，字符串里不要用英文双引号：[{"zh":"中文话题(≤12字)","ko":"韩文搜索词(2-4个词)","why":"一句话为什么小红书会喜欢"}]
标题：\n${titles.map((t, i) => `${i + 1}. ${t}`).join("\n")}`;
}
