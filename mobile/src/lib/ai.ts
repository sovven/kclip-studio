// 文字/看图 AI：Gemini、OpenAI（GPT 或任何 OpenAI 兼容中转站）、Anthropic（Claude API），浏览器直连；
// 在 Claude 网页版里改用看网页的人自己的 Claude 会员（不用 Key）
import { activeRoute, audioCreds, DEFAULT_BASE, DEFAULT_FAST, DEFAULT_MODEL, useSettings, type ApiRoute } from "./settings";
import { cap, IN_CLAUDE } from "./platform";

export type AskOpts = { images?: string[]; fast?: boolean; web?: boolean; maxTokens?: number; timeoutMs?: number; route?: ApiRoute; system?: string; json?: boolean };

const routeName = (r?: ApiRoute) => (r ? `「${r.name}」` : "AI");
export function friendlyError(raw: unknown, r?: ApiRoute) {
  const s = String((raw as Error)?.message || raw || "");
  const n = routeName(r);
  if (/^(还没|听写|配音|Claude 会员)/.test(s)) return s;
  if (/insufficient.{0,10}(balance|quota)|余额不足|billing|\b402\b|credit balance/i.test(s)) return `${n}余额不足：充值后再试，或在设置里换一条线路`;
  if (/API_KEY_INVALID|API key not valid|\b401\b|\b403\b|invalid.{0,12}(api.?key|token|x-api-key)|authentication|Incorrect API key|PERMISSION_DENIED/i.test(s)) return `${n}的 Key 不对或没有权限：到「设置」里检查 Key`;
  if (/\b429\b|rate.?limit|quota|RESOURCE_EXHAUSTED|额度/i.test(s)) return `${n}额度用完或请求太频繁：等一分钟再试，或在设置里换一条线路（Gemini 免费额度按分钟和按天限制）`;
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(s)) return `连不上${n}：检查网络和 API 地址；中转站要支持网页直接调用（CORS）`;
  if (/abort|timeout/i.test(s)) return `${n}太久没回应：稍后再试`;
  if (/overloaded|UNAVAILABLE|\b529\b|\b50[0-4]\b/i.test(s)) return `${n}服务器繁忙：稍后再试`;
  if (/\b404\b|model.*(not found|does not exist)|NOT_FOUND/i.test(s)) return `${n}找不到这个模型或接口：检查模型名和 API 地址`;
  if (/location is not supported|FAILED_PRECONDITION/i.test(s)) return `${n}在你现在的地区不能用（Gemini 免费版有地区限制）：换一条线路`;
  return s.slice(0, 200) || "AI 调用失败";
}

const base = (r: ApiRoute) => (r.baseUrl || DEFAULT_BASE[r.provider]).replace(/\/+$/, "");
const official = (r: ApiRoute) => base(r) === DEFAULT_BASE[r.provider];
const model = (r: ApiRoute, fast?: boolean) => (fast ? r.fastModel || r.model || DEFAULT_FAST[r.provider] : r.model || DEFAULT_MODEL[r.provider]);
const dataUrlParts = (u: string) => { const m = /^data:([\w/+.-]+);base64,(.*)$/.exec(u); return m ? { mime: m[1], data: m[2] } : null; };
export function dataUrlToBlob(u: string) { const p = dataUrlParts(u)!; const bin = atob(p.data); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: p.mime }); }
export async function blobToBase64(b: Blob) { const buf = new Uint8Array(await b.arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000)); return btoa(s); }

async function fetchJSON(url: string, init: RequestInit, timeoutMs: number) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    const text = await res.text();
    let j: any = null;
    try { j = JSON.parse(text); } catch {}
    if (!res.ok) throw new Error(`${res.status} ${j?.error?.status || ""} ${j?.error?.message || j?.message || text.slice(0, 200)}`);
    if (!j) throw new Error(`接口返回的不是 JSON：${text.slice(0, 120)}`);
    return j;
  } finally { clearTimeout(timer); }
}

async function askOpenAI(r: ApiRoute, prompt: string, o: AskOpts) {
  const headers = { "content-type": "application/json", authorization: `Bearer ${r.apiKey}` };
  if (o.web && official(r)) {
    // 联网查资料：OpenAI 的 Responses 接口自带 web_search
    const content: any[] = [{ type: "input_text", text: prompt }, ...(o.images || []).map((u) => ({ type: "input_image", image_url: u }))];
    const j = await fetchJSON(`${base(r)}/responses`, { method: "POST", headers, body: JSON.stringify({ model: model(r, o.fast), tools: [{ type: "web_search" }], input: [{ role: "user", content }], ...(o.system ? { instructions: o.system } : {}) }) }, o.timeoutMs || 240000);
    const text = j.output_text || (j.output || []).flatMap((x: any) => x.content || []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("\n");
    return { text, evidence: JSON.stringify(j.output || []) };
  }
  const content = o.images?.length ? [{ type: "text", text: prompt }, ...o.images.map((u) => ({ type: "image_url", image_url: { url: u, detail: "low" } }))] : prompt;
  const messages = [...(o.system ? [{ role: "system", content: o.system }] : []), { role: "user", content }];
  const j = await fetchJSON(`${base(r)}/chat/completions`, { method: "POST", headers, body: JSON.stringify({ model: model(r, o.fast), messages, ...(official(r) ? { max_completion_tokens: o.maxTokens || 8000 } : { max_tokens: o.maxTokens || 8000 }) }) }, o.timeoutMs || 180000);
  return { text: j.choices?.[0]?.message?.content || "", evidence: "" };
}

async function askAnthropic(r: ApiRoute, prompt: string, o: AskOpts) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-api-key": r.apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
  if (!official(r)) headers.authorization = `Bearer ${r.apiKey}`;
  const imgs = (o.images || []).map((u) => { const m = dataUrlParts(u); return m ? { type: "image", source: { type: "base64", media_type: m.mime, data: m.data } } : { type: "image", source: { type: "url", url: u } }; });
  const body: any = { model: model(r, o.fast), max_tokens: o.maxTokens || 8000, messages: [{ role: "user", content: [...imgs, { type: "text", text: prompt }] }] };
  if (o.system) body.system = o.system;
  if (o.web) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: 5 }];
  const j = await fetchJSON(`${base(r)}/v1/messages`, { method: "POST", headers, body: JSON.stringify(body) }, o.timeoutMs || (o.web ? 240000 : 180000));
  const blocks = j.content || [];
  return { text: blocks.filter((b: any) => b.type === "text").map((b: any) => b.text).join(""), evidence: JSON.stringify(blocks.filter((b: any) => b.type === "web_search_tool_result")) };
}

// Google Gemini：AI Studio 里免费申请的 Key 就能用（免费额度有每分钟/每天次数限制）
async function gemini(r: ApiRoute, parts: any[], o: AskOpts & { mime?: string }) {
  const body: any = { contents: [{ role: "user", parts }], generationConfig: { maxOutputTokens: Math.max(o.maxTokens || 8000, 16384) } };
  if (o.system) body.systemInstruction = { parts: [{ text: o.system }] };
  if (o.web) body.tools = [{ google_search: {} }];
  else if (o.mime) body.generationConfig.responseMimeType = o.mime;
  const j = await fetchJSON(`${base(r)}/models/${model(r, o.fast)}:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": r.apiKey }, body: JSON.stringify(body) }, o.timeoutMs || 240000);
  const c = j.candidates?.[0];
  if (!c) throw new Error(j.promptFeedback?.blockReason ? `Gemini 拒绝了这次请求（${j.promptFeedback.blockReason}）` : "Gemini 没有返回内容");
  const text = (c.content?.parts || []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join("");
  if (!text && c.finishReason) throw new Error(`Gemini 没写出内容（${c.finishReason}）`);
  return { text, evidence: JSON.stringify(c.groundingMetadata || {}) };
}
async function askGemini(r: ApiRoute, prompt: string, o: AskOpts) {
  const imgs = (o.images || []).map((u) => { const m = dataUrlParts(u); return m ? { inline_data: { mime_type: m.mime, data: m.data } } : null; }).filter(Boolean);
  return gemini(r, [...imgs, { text: prompt }], { ...o, mime: o.json ? "application/json" : undefined });
}

// Claude 网页版：用看网页的人自己的 Claude 会员
async function askClaudePlan(prompt: string, o: AskOpts) {
  const sample = await cap("sample");
  if (!sample) throw new Error("Claude 会员没连上：请在 Claude App 或 claude.ai 里打开这个网页");
  const opts: any = { modelTier: o.fast ? "quick" : "default" };
  if (o.images?.length) {
    const lim = await sample.limits().catch(() => null);
    const max = lim?.images?.maxCount ?? 0;
    if (!max) throw new Error("这里不能把图片发给 Claude，请更新 Claude App 后再试");
    opts.images = o.images.slice(0, max).map(dataUrlToBlob);
  }
  if (o.web) opts.webSearch = true;
  try {
    const res = await sample(o.system ? `${o.system}\n\n${prompt}` : prompt, opts);
    const sources = (res.sources || []).map((s: any) => s.url).join("\n");
    return { text: res.text as string, evidence: sources };
  } catch (e: any) {
    const m: Record<string, string> = {
      not_granted: "Claude 会员没授权：重新打开网页，弹窗里点允许", sampling_disabled: "Claude 会员没授权或这个账号不能用", rate_limited: "Claude 会员额度用完或请求太频繁：过一会再试",
      session_expired: "Claude 登录过期：重新登录后再试", refused: "Claude 拒绝了这次请求：换个说法再试", prompt_too_large: "内容太长：剪短一点再试", image_rejected: "图片发不过去：换一个视频试试",
    };
    throw new Error(m[e?.code] || `Claude 会员调用失败：${e?.message || e?.code || e}`);
  }
}

export async function askRaw(prompt: string, o: AskOpts = {}) {
  if (IN_CLAUDE && useSettings.getState().useClaudePlan) return askClaudePlan(prompt, o);
  const r = o.route || activeRoute();
  if (!r?.apiKey) throw new Error(IN_CLAUDE ? "还没设置 AI：到「设置」里打开「用我的 Claude 会员」" : "还没设置 AI：到「设置」里添加 Gemini、GPT 或 Claude 的 API Key");
  try { return await (r.provider === "anthropic" ? askAnthropic(r, prompt, o) : r.provider === "gemini" ? askGemini(r, prompt, o) : askOpenAI(r, prompt, o)); }
  catch (e) { throw new Error(friendlyError(e, r)); }
}
export const ask = async (prompt: string, o: AskOpts = {}) => (await askRaw(prompt, o)).text;

const cut = (t: string, open: string) => { const close = open === "{" ? "}" : "]"; const a = t.indexOf(open), b = t.lastIndexOf(close); if (a < 0 || b < a) throw new SyntaxError("没找到 JSON"); return t.slice(a, b + 1); };
// 要 JSON 的任务：解析失败就让 AI 重写一次
export async function askJSON<T = any>(prompt: string, o: AskOpts = {}, open: "{" | "[" = "{"): Promise<T> {
  const once = async (p: string) => JSON.parse(cut(await ask(p, { ...o, json: !o.web }), open));
  try { return await once(prompt); }
  catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    return once(`${prompt}\n\n（上次输出不是合法 JSON：${(e as Error).message}。这次只输出合法 JSON；字符串里不要用英文双引号，引用一律用「」。）`);
  }
}

// ---------- 听写 ----------
export type Seg = { start: number; end: number; text: string };
export async function transcribeOpenAI(wav: Blob, prompt = ""): Promise<Seg[]> {
  const c = audioCreds();
  if (!c) throw new Error("听写要用 OpenAI 的 Key：到「设置」里填写，或把听写方式改成 Gemini / 手机本地听写");
  const fd = new FormData();
  fd.append("file", wav, "audio.wav");
  fd.append("model", "whisper-1");
  fd.append("language", "ko");
  fd.append("response_format", "verbose_json");
  fd.append("timestamp_granularities[]", "segment");
  if (prompt) fd.append("prompt", prompt.slice(0, 400));
  try {
    const j = await fetchJSON(`${c.base}/audio/transcriptions`, { method: "POST", headers: { authorization: `Bearer ${c.key}` }, body: fd }, 300000);
    return (j.segments || []).map((s: any) => ({ start: +s.start, end: +s.end, text: String(s.text || "").trim() })).filter((s: Seg) => s.text);
  } catch (e) { throw new Error(friendlyError(e, { name: "OpenAI 听写" } as ApiRoute)); }
}

export const geminiRoute = () => { const s = useSettings.getState(); const a = activeRoute(); return a?.provider === "gemini" && a.apiKey ? a : s.routes.find((r) => r.provider === "gemini" && r.apiKey); };
// Gemini 能直接听音频：把声音发过去，让它按时间写出韩语台词
export async function transcribeGemini(wav: Blob, dur: number, hint = ""): Promise<Seg[]> {
  const r = geminiRoute();
  if (!r) throw new Error("听写要用 Gemini 的 Key：到「设置」里添加一条 Gemini 线路");
  const prompt = `这是一段 ${dur.toFixed(1)} 秒的韩语短视频音频${hint ? `（标题：${hint}）` : ""}。逐句听写成韩语原文（只写真正说出的话，听不清的跳过，不要翻译，不要描述音乐和笑声）。
每句给出开始和结束秒数（从 0 开始，精确到 0.1 秒，不超过 ${dur.toFixed(1)}），一句不超过 5 秒、20 个字左右，按自然停顿断句。
只输出 JSON 数组：[{"start":0.0,"end":2.3,"text":"..."}]`;
  try {
    const { text } = await gemini(r, [{ inline_data: { mime_type: "audio/wav", data: await blobToBase64(wav) } }, { text: prompt }], { mime: "application/json", timeoutMs: 300000, maxTokens: 8192 });
    const arr = JSON.parse(cut(text, "["));
    return (Array.isArray(arr) ? arr : []).map((s: any) => ({ start: Math.max(0, +s.start || 0), end: Math.min(dur, +s.end || 0), text: String(s.text || "").trim() })).filter((s: Seg) => s.text && s.end > s.start).sort((a: Seg, b: Seg) => a.start - b.start);
  } catch (e) { throw new Error(friendlyError(e, r)); }
}

// 读画面上已经有的韩语字幕（Claude 会员版听不了声音，用这个；也适合原片自带字幕的视频）
export async function readOnScreenSubs(frames: { t: number; img: string }[], onProgress?: (p: number) => void): Promise<Seg[]> {
  const per = IN_CLAUDE ? Math.max(1, Math.min(20, await cap("sample").then((s) => s?.limits()).then((l) => l?.images?.maxCount ?? 8).catch(() => 8))) : 16;
  const lines: { t: number; text: string }[] = [];
  for (let i = 0; i < frames.length; i += per) {
    const batch = frames.slice(i, i + per);
    const arr = await askJSON<any[]>(`下面 ${batch.length} 张图按顺序是同一个韩语短视频在这些时间点的画面：${batch.map((f, k) => `图${k + 1}=${f.t.toFixed(1)}秒`).join("，")}。
把每张图里出现的「人物说话的字幕」原样抄下来（韩语，含标点；综艺花字、标题、节目 logo、台标、弹幕不算）。没有说话字幕就写空字符串。
只输出 JSON 数组，长度 ${batch.length}，每项是字符串：["...", "", ...]`, { images: batch.map((f) => f.img), maxTokens: 4000 }, "[");
    batch.forEach((f, k) => lines.push({ t: f.t, text: String(arr?.[k] ?? "").trim() }));
    onProgress?.(Math.min(1, (i + per) / frames.length));
  }
  const step = frames.length > 1 ? frames[1].t - frames[0].t : 1;
  const segs: Seg[] = [];
  for (const l of lines) {
    const last = segs[segs.length - 1];
    const same = last && last.text.replace(/\s/g, "") === l.text.replace(/\s/g, "");
    if (!l.text) continue;
    if (same && l.t - last.end <= step * 1.5) last.end = l.t + step / 2;
    else segs.push({ start: Math.max(0, l.t - step / 2), end: l.t + step / 2, text: l.text });
  }
  return segs;
}

// ---------- 配音（OpenAI TTS 或 Gemini TTS） ----------
export async function ttsOpenAI(text: string, voice = "sunhi"): Promise<Blob> {
  const c = audioCreds();
  if (!c) throw new Error("配音要用 OpenAI 的 Key：到「设置」里填写");
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 60000);
  try {
    const res = await fetch(`${c.base}/audio/speech`, {
      method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", authorization: `Bearer ${c.key}` },
      body: JSON.stringify({ model: "gpt-4o-mini-tts", voice: voice === "injun" ? "onyx" : "nova", input: text, instructions: "Speak natural standard Seoul Korean, clear and friendly, like a Korean teacher.", response_format: "mp3" }),
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    return await res.blob();
  } catch (e) { throw new Error(friendlyError(e, { name: "OpenAI 配音" } as ApiRoute)); }
  finally { clearTimeout(t); }
}
export async function ttsGemini(text: string, voice = "sunhi"): Promise<Blob> {
  const r = geminiRoute();
  if (!r) throw new Error("配音要用 Gemini 的 Key：到「设置」里添加 Gemini 线路");
  try {
    const body = { contents: [{ parts: [{ text: `Say in clear, friendly standard Seoul Korean: ${text}` }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice === "injun" ? "Charon" : "Kore" } } } } };
    const j = await fetchJSON(`${base(r)}/models/gemini-2.5-flash-preview-tts:generateContent`, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": r.apiKey }, body: JSON.stringify(body) }, 60000);
    const d = j.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData)?.inlineData;
    if (!d) throw new Error("Gemini 没返回声音");
    const pcm = Uint8Array.from(atob(d.data), (c) => c.charCodeAt(0));
    const rate = +(/rate=(\d+)/.exec(d.mimeType || "")?.[1] || 24000);
    // 16 位 PCM → WAV
    const h = new DataView(new ArrayBuffer(44));
    const w = (o: number, s: string) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); h.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt "); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
    h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, "data"); h.setUint32(40, pcm.length, true);
    return new Blob([h.buffer, pcm], { type: "audio/wav" });
  } catch (e) { throw new Error(friendlyError(e, r)); }
}

// 测试线路能不能用
export async function testRoute(r: ApiRoute) {
  const t = await ask("只回复两个字：可以", { route: r, fast: true, maxTokens: 20, timeoutMs: 40000 });
  return t.trim().slice(0, 40);
}
