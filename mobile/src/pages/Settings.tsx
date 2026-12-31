import { useEffect, useState } from "react";
import { Plus, Check, ChevronRight, Trash2, ExternalLink, BookOpen } from "lucide-react";
import { DEFAULT_BASE, DEFAULT_FAST, DEFAULT_MODEL, KEY_PAGE, PROVIDER_NAME, useSettings, type ApiRoute, type Provider } from "../lib/settings";
import { testRoute } from "../lib/ai";
import { transcribeMode } from "../lib/jobs";
import { COVER_STYLES, PALETTES } from "../lib/layout";
import { MAX_PROVIDERS, checkProvider, providerUrl, setDownloadKey, hasDownloadKey } from "../lib/download";
import { newId } from "../lib/db";
import { IN_CLAUDE } from "../lib/platform";
import { useNav } from "../lib/nav";
import { Seg, Sheet, askConfirm, errToast, toast, useAsync } from "../components/ui";

const HOW: Record<Provider, string> = {
  gemini: "免费：用 Google 账号登录 Google AI Studio，点「Create API key」复制过来。不用绑卡，有每分钟、每天的免费次数（具体以页面为准）。Gemini 还能直接听写台词和配音，一个 Key 全部搞定。",
  openai: "OpenAI 官方 API 要先在开发者后台充值才能用（ChatGPT 会员不包含 API）。也可以填中转站：把中转站给的地址填到「API 地址」，Key 填中转站的。中转站是第三方，Key 和内容会经过它。",
  anthropic: "Claude API 在 Anthropic 开发者后台单独充值使用，和 Claude 会员不通用。",
};

function RouteSheet({ r, onClose }: { r: ApiRoute; onClose: () => void }) {
  const [x, setX] = useState(r);
  const { upsertRoute } = useSettings();
  const { busy, run } = useAsync();
  const up = (p: Partial<ApiRoute>) => setX({ ...x, ...p });
  return (
    <Sheet open onClose={onClose} title={r.apiKey ? "编辑线路" : "添加 AI 线路"}>
      <div className="card">
        <Seg value={x.provider} onChange={(p) => up({ provider: p, name: x.name && x.name !== PROVIDER_NAME[x.provider] ? x.name : PROVIDER_NAME[p], model: "", fastModel: "", baseUrl: "" })} options={[{ id: "gemini", label: "Gemini" }, { id: "openai", label: "GPT / 中转" }, { id: "anthropic", label: "Claude API" }]} />
        <div className="sub" style={{ margin: "10px 2px 0" }}>{HOW[x.provider]}</div>
        <a className="btn sm" style={{ marginTop: 10 }} href={KEY_PAGE[x.provider]} target="_blank" rel="noreferrer"><ExternalLink size={14} />去申请 Key</a>
      </div>
      <div className="card">
        <label className="field"><span>名字</span><input className="input" value={x.name} onChange={(e) => up({ name: e.target.value })} /></label>
        <label className="field"><span>API Key（只存在这台手机）</span><input className="input" type="password" autoComplete="off" value={x.apiKey} onChange={(e) => up({ apiKey: e.target.value.trim() })} placeholder={x.provider === "gemini" ? "AIza…" : "sk-…"} /></label>
        <label className="field"><span>API 地址（用官方就留空）</span><input className="input" value={x.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} placeholder={DEFAULT_BASE[x.provider]} inputMode="url" /></label>
        <div className="row">
          <label className="field grow"><span>主模型</span><input className="input" value={x.model} onChange={(e) => up({ model: e.target.value.trim() })} placeholder={DEFAULT_MODEL[x.provider]} /></label>
          <label className="field grow"><span>快速模型</span><input className="input" value={x.fastModel || ""} onChange={(e) => up({ fastModel: e.target.value.trim() })} placeholder={DEFAULT_FAST[x.provider]} /></label>
        </div>
        <div className="muted">主模型写字幕和文案（要能看图），快速模型做小任务。留空用默认。</div>
      </div>
      <div className="btns">
        <button className="btn" disabled={!x.apiKey || !!busy} onClick={() => run("t", async () => toast(`能用：${await testRoute(x)}`, "ok"))}>{busy ? <span className="spin" /> : null}测试</button>
        <button className="btn primary" disabled={!x.apiKey} onClick={() => { upsertRoute({ ...x, name: x.name || PROVIDER_NAME[x.provider] }); onClose(); toast("已保存", "ok"); }}><Check size={16} />保存</button>
      </div>
    </Sheet>
  );
}

function DownloadSettings() {
  const s = useSettings();
  const [url, setUrl] = useState("");
  const [approved, setApproved] = useState(false);
  const [key, setKey] = useState("");
  const [revision, refresh] = useState(0);
  void revision;
  const [health, setHealth] = useState<Record<string, string>>({});
  const probe = async (p: (typeof s.downloadProviders)[number]) => {
    setHealth(h => ({...h, [p.id]: "检查中…"}));
    try { const r = await checkProvider(p); setHealth(h => ({...h, [p.id]: "API 可达 · " + (r.youtube ? "YouTube " : "") + (r.instagram ? "Instagram" : "") + (!r.youtube && !r.instagram ? "未声明支持两平台" : "") + "（未验证下载）"})); }
    catch { setHealth(h => ({...h, [p.id]: "不可达或不兼容（检查 HTTPS / CORS）"})); }
  };
  const add = () => {
    try {
      if (!approved || s.downloadProviders.length >= MAX_PROVIDERS) return;
      const address = providerUrl(url);
      if (s.downloadProviders.some(p => p.url === address)) throw new Error("此线路已存在");
      const id = newId("d");
      setDownloadKey(id, key);
      s.set({ downloadProviders: [...s.downloadProviders, { id, url: address, authorized: true }] });
      setUrl(""); setKey(""); setApproved(false); toast("已保存授权线路", "ok");
    } catch (e) { errToast(e); }
  };
  return <>
    <div className="section-title">原片自动下载（授权 API）</div>
    <div className="card">
      <div className="sub">使用自托管或运营者明确允许集成的 Cobalt API，需支持本站 HTTPS / CORS 和同源 MP4 代理。按顺序尝试，最多 8 条，支持 YouTube 和 Instagram。不要填普通下载网站网址或账号 Cookie。</div>
      <div className="muted" style={{ marginTop: 6 }}>链接将发给你配置的服务；仅处理你有权下载的视频。API 地址保存在本机，专用 API Key 仅保留在本次页面会话，刷新后需重新填；不要使用主要账户密钥。</div>
      {s.downloadProviders.map((p, i) => <div key={p.id} style={{ marginTop: 12 }}>
        <div className="row"><div className="grow small" style={{ overflowWrap: "anywhere" }}>{i + 1}. {p.url}</div>
          <button className="btn sm" disabled={i === 0} onClick={() => { const n = [...s.downloadProviders]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; s.set({ downloadProviders: n }); }}>上移</button>
          <button className="icon-btn" aria-label="删除下载线路" onClick={() => { setDownloadKey(p.id, ""); s.set({ downloadProviders: s.downloadProviders.filter(x => x.id !== p.id) }); }}><Trash2 size={15}/></button></div>
        <div className="row"><button className="btn sm" onClick={() => probe(p)}>检查线路</button><span className="muted">{health[p.id] || "未检查"}</span></div>
        <input className="input" type="password" autoComplete="off" placeholder={hasDownloadKey(p.id) ? "专用 Key 已设置（输入可替换）" : "专用 API Key（可选，刷新会清空）"} onChange={e => { setDownloadKey(p.id, e.target.value); refresh(n => n + 1); }} onBlur={e => { e.currentTarget.value = ""; }} />
        {hasDownloadKey(p.id) && <button className="btn sm" onClick={() => { setDownloadKey(p.id, ""); refresh(n => n + 1); }}>清除本次 Key</button>}
      </div>)}
      {s.downloadProviders.length < MAX_PROVIDERS && <div style={{ marginTop: 12 }}>
        <label className="field"><span>授权 API 地址</span><input className="input" inputMode="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://你的API地址/" /></label>
        <label className="field"><span>专用 API Key（可选）</span><input className="input" type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label>
        <label className="small row"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />我已自托管或获得运营者明确的 API 集成许可</label>
        <button className="btn sm primary" style={{ marginTop: 8 }} disabled={!url.trim() || !approved} onClick={add}><Plus size={14} />添加下载线路</button>
      </div>}
      <div className="muted" style={{ marginTop: 8 }}>GitHub Pages 没有后台下载服务器；页面需保持打开。未配置 API 时仍然可选择本地视频。</div>
    </div>
  </>;
}

export default function Settings() {
  const s = useSettings();
  const nav = useNav();
  const [edit, setEdit] = useState<ApiRoute | null>(null);
  const [usage, setUsage] = useState("");
  useEffect(() => { navigator.storage?.estimate?.().then((e) => setUsage(`已用 ${((e.usage || 0) / 1048576).toFixed(0)} MB`)).catch(() => {}); }, []);
  const tm = transcribeMode(s.transcribe);
  const tmName: Record<string, string> = { gemini: "Gemini 听写", openai: "OpenAI Whisper", local: "手机本地听写", subs: "读画面字幕" };
  const blank = (p: Provider = "gemini"): ApiRoute => ({ id: newId("r"), name: PROVIDER_NAME[p], provider: p, baseUrl: "", apiKey: "", model: "", fastModel: "" });
  return (
    <>
      <div className="top"><h1>设置</h1></div>
      {IN_CLAUDE ? (
        <div className="card">
          <h3>AI</h3>
          <div className="kv"><div className="grow">用我的 Claude 会员<div className="muted">不用 Key。第一次用会弹窗问你是否允许，点允许。用量算在你的 Claude 会员里。</div></div><input type="checkbox" checked={s.useClaudePlan} onChange={(e) => s.set({ useClaudePlan: e.target.checked })} style={{ width: 22, height: 22 }} /></div>
          <div className="muted">这个版本放在 Claude 里，只能用 Claude 会员。想用 Gemini 或 GPT，请用 GitHub 上的手机网页版。</div>
        </div>
      ) : (
        <>
          <div className="section-title">AI 线路（写字幕、翻译、文案）</div>
          <div className="card">
            {s.routes.length === 0 && <div className="sub" style={{ marginBottom: 8 }}>还没有线路。推荐先加一条 Gemini：免费申请，听写、翻译、配音都能用。</div>}
            {s.routes.map((r) => (
              <div key={r.id} className="kv" onClick={() => s.set({ active: r.id })}>
                <div style={{ width: 22 }}>{(s.active || s.routes[0]?.id) === r.id && <Check size={18} />}</div>
                <div className="grow">{r.name}<div className="muted">{PROVIDER_NAME[r.provider]} · {r.model || DEFAULT_MODEL[r.provider]}{r.baseUrl ? " · 自定义地址" : ""}</div></div>
                <button className="icon-btn" aria-label="编辑" onClick={(e) => { e.stopPropagation(); setEdit(r); }}><ChevronRight size={16} /></button>
                <button className="icon-btn" aria-label="删除" onClick={async (e) => { e.stopPropagation(); if (await askConfirm(`删除线路「${r.name}」？`, "删除")) s.removeRoute(r.id); }}><Trash2 size={15} /></button>
              </div>
            ))}
            <div className="btns" style={{ marginTop: 8 }}><button className="btn sm" onClick={() => setEdit(blank("gemini"))}><Plus size={14} />Gemini</button><button className="btn sm" onClick={() => setEdit(blank("openai"))}><Plus size={14} />GPT / 中转</button><button className="btn sm" onClick={() => setEdit(blank("anthropic"))}><Plus size={14} />Claude API</button></div>
            <div className="muted" style={{ marginTop: 8 }}>打勾的是正在用的线路。一条额度用完了，点另一条就能切换。</div>
          </div>
        </>
      )}

      {!IN_CLAUDE && <DownloadSettings />}
      <div className="section-title">听写（把韩语台词变成文字）</div>
      <div className="card">
        {IN_CLAUDE ? (
          <div className="sub">Claude 听不了声音，这个版本用「读画面字幕」：Claude 每秒看一帧，把视频里自带的韩语字幕抄下来。适合综艺、访谈这类自带字幕的视频；没有字幕的视频请用 GitHub 网页版（Gemini 能直接听）。</div>
        ) : (
          <>
            <select className="input" value={s.transcribe} onChange={(e) => s.set({ transcribe: e.target.value as any })}>
              <option value="auto">自动（有 Gemini 用 Gemini，其次 OpenAI，都没有就手机本地）</option>
              <option value="gemini">Gemini 听写（免费 Key 就行）</option>
              <option value="openai">OpenAI Whisper（要充值的 Key）</option>
              <option value="local">手机本地听写（免费，第一次下载约 80MB，比较慢）</option>
              <option value="subs">读画面上的韩语字幕（原片自带字幕时最准）</option>
            </select>
            <div className="muted" style={{ marginTop: 6 }}>现在会用：{tmName[tm]}</div>
            <details style={{ marginTop: 10 }}><summary className="sub">单独的 OpenAI 语音 Key（可选）</summary>
              <label className="field" style={{ marginTop: 8 }}><span>Key</span><input className="input" type="password" value={s.audioKey} onChange={(e) => s.set({ audioKey: e.target.value.trim() })} placeholder="不填就用 OpenAI 线路的 Key" /></label>
              <label className="field"><span>地址</span><input className="input" value={s.audioBase} onChange={(e) => s.set({ audioBase: e.target.value.trim() })} /></label>
            </details>
          </>
        )}
      </div>

      <div className="section-title">配音（快问快答模板）</div>
      <div className="card">
        {IN_CLAUDE ? <div className="sub">这个版本不能生成配音，可以在模板编辑页上传自己录好的音频（手机「语音备忘录」导出到「文件」再选）。</div> : (
          <Seg value={s.voice} onChange={(v) => s.set({ voice: v })} options={[{ id: "auto", label: "自动" }, { id: "gemini", label: "Gemini" }, { id: "openai", label: "OpenAI" }, { id: "none", label: "不配音" }]} />
        )}
      </div>

      {!IN_CLAUDE && (<>
        <div className="section-title">发现页现场搜索（可选）</div>
        <div className="card">
          <label className="field"><span>YouTube Data API Key</span><input className="input" type="password" value={s.ytKey} onChange={(e) => s.set({ ytKey: e.target.value.trim() })} placeholder="不填也能用每天更新的推荐列表" /></label>
          <div className="muted">在 Google Cloud 控制台免费申请（开启 YouTube Data API v3）。填了以后可以搜任意关键词、加自己的频道栏目。</div>
        </div>
      </>)}

      <div className="section-title">默认样式</div>
      <div className="card">
        <div className="swatches" style={{ marginBottom: 12 }}>{Object.entries(PALETTES).map(([k, p]) => <button key={k} className={`swatch ${s.palette === k ? "on" : ""}`} style={{ background: p.accent }} aria-label={p.name} onClick={() => s.set({ palette: k })} />)}</div>
        <div className="seg">{COVER_STYLES.map((c) => <button key={c.id} className={s.coverStyle === c.id ? "on" : ""} onClick={() => s.set({ coverStyle: c.id })}>{c.name}</button>)}</div>
      </div>

      <div className="section-title">其他</div>
      <div className="card">
        <button className="list-btn" onClick={() => nav.open({ kind: "lessons" })}><BookOpen size={18} /><div className="grow">经验本<div className="muted">AI 从你的修改里学到的规则，以后每次都遵守</div></div><ChevronRight size={16} /></button>
        <div className="kv"><div className="grow">外观</div><Seg value={s.theme} onChange={(v) => s.set({ theme: v })} options={[{ id: "system", label: "跟随" }, { id: "light", label: "浅色" }, { id: "dark", label: "深色" }]} /></div>
        <div className="kv"><div className="grow">本机存储<div className="muted">视频、作品都只存在这台手机的浏览器里，清理 Safari 网站数据会被删掉</div></div><span className="sub">{usage}</span></div>
      </div>
      <div className="muted" style={{ textAlign: "center", margin: "16px 0 8px" }}>KCLIP Studio 手机版 v1.7.0 · {IN_CLAUDE ? "Claude 会员版" : "网页版"}</div>
      {edit && <RouteSheet r={edit} onClose={() => setEdit(null)} />}
      {!IN_CLAUDE && <ErrHint />}
    </>
  );
}
function ErrHint() { useEffect(() => { if (location.protocol === "http:" && location.hostname !== "localhost") errToast("请用 https 地址打开"); }, []); return null; }
