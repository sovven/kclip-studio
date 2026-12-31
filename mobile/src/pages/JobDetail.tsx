import { useEffect, useRef, useState } from "react";
import { Square, RotateCcw, Share2, Copy, Download, Pencil, Check, Wand2, MessageCircle, Send, Undo2, Plus, Trash2, Image as ImageIcon, Package, Scissors, Settings2 } from "lucide-react";
import { chatApprove, chatSay, checkCaption, duplicateJob, enqueue, manualEdit, openSrc, previewFrame, renderCover, revise, stopJob, undoRevision, useJobs, type Job } from "../lib/jobs";
import { copyText, deliveryZip, download, exportBase, fileOf, jianyingZip, safeName, shareFiles } from "../lib/pack";
import { COVER_STYLES, PALETTES, type Edit } from "../lib/layout";
import { fmtTime, unlockAudio } from "../lib/media";
import { blobGet } from "../lib/db";
import { useNav } from "../lib/nav";
import { Bar, Seg, Sheet, errToast, toast, useAsync, useBlobUrl, askConfirm } from "../components/ui";

type Pane = "video" | "subs" | "cover" | "caption" | "revise" | "share";

export default function JobDetail({ id }: { id: string }) {
  const j = useJobs((s) => s.jobs.find((x) => x.id === id));
  const nav = useNav();
  const [pane, setPane] = useState<Pane>("video");
  const zip = usePreparedZip(j);
  if (!j) return null;
  const working = j.status === "running" || j.status === "queued";
  return (
    <Sheet open full onClose={() => nav.back()} title={j.zhTitle || j.title || "作品"} right={j.kind === "clip" ? <button className="icon-btn" aria-label="制作设置" onClick={() => nav.open({ kind: "new", id })}><Settings2 size={18} /></button> : undefined}>
      {working && (
        <div className="card">
          <div className="row" style={{ marginBottom: 8 }}><span className="spin" /><div className="grow small">{j.stage}</div><button className="btn sm danger" onClick={() => stopJob(id)}><Square size={13} />停止</button></div>
          <Bar value={j.progress} />
          {j.stage.includes("导出") && <div className="muted" style={{ marginTop: 6 }}>正在实时录制成片：请保持屏幕亮着、不要切到别的 App。</div>}
        </div>
      )}
      {!!j.downloadAttempts?.length && <details className="card"><summary className="small">下载线路记录（{j.downloadAttempts.length} 次）</summary>{j.downloadAttempts.map((x,i) => <div key={i} className="muted">{x}</div>)}</details>}
      {j.status === "failed" && <div className="card" style={{ borderLeft: "3px solid var(--danger)" }}><div className="small" style={{ color: "var(--danger)", marginBottom: 8 }}>{j.error}</div><button className="btn sm" onClick={async () => { await unlockAudio(); enqueue(id); }}><RotateCcw size={14} />重试</button>{!j.src && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => nav.open({ kind: "new", id })}>导入原片 / 设置</button>}</div>}
      {j.status === "stopped" && (j.src || j.url) && <div className="card row"><div className="grow small">{j.stage}</div><button className="btn sm" onClick={async () => { await unlockAudio(); enqueue(id); }}><RotateCcw size={14} />继续</button></div>}
      {j.needVideo && j.edit && !working && <div className="hint row"><div className="grow">改过的字幕或样式还没导出到成片。</div><button className="btn sm primary" onClick={async () => { await unlockAudio(); enqueue(id); }}>重新导出</button></div>}
      {j.kind === "clip" && j.edit ? (
        <div style={{ position: "sticky", top: -14, zIndex: 4, background: "var(--bg)", padding: "4px 0 10px" }}>
          <Seg value={pane} onChange={setPane} options={[{ id: "video", label: "成片" }, { id: "subs", label: "字幕" }, { id: "cover", label: "封面" }, { id: "caption", label: "文案" }, { id: "revise", label: "修改" }, { id: "share", label: "保存" }]} />
        </div>
      ) : null}
      {j.kind === "clip" && (pane === "video" || pane === "share") && j.out && <ZipActions zip={zip} />}
      {(pane === "video" || !j.edit) && <VideoPane j={j} go={setPane} />}
      {pane === "subs" && j.edit && <SubsPane j={j} />}
      {pane === "cover" && j.edit && <CoverPane j={j} />}
      {pane === "caption" && <CaptionPane j={j} />}
      {pane === "revise" && j.edit && <RevisePane j={j} />}
      {pane === "share" && <SharePane j={j} />}
      {j.kind === "tpl" && <><CaptionPane j={j} /><SharePane j={j} /></>}
    </Sheet>
  );
}

function VideoPane({ j, go }: { j: Job; go: (p: Pane) => void }) {
  const url = useBlobUrl(j.out?.key, j.out?.at);
  const cover = useBlobUrl(j.cover?.key, j.cover?.at);
  return (
    <>
      {url ? <video className="player" src={url} poster={cover || undefined} controls playsInline preload="metadata" /> : !j.edit && j.status !== "running" && j.status !== "queued" ? <div className="card sub">还没开始做。</div> : null}
      {j.summary && <div className="card small">{j.summary}</div>}
      {!!j.checks?.length && <div className="card"><h3>AI 自检</h3>{j.checks.map((c, i) => <div key={i} className="issue">{c}</div>)}<div className="muted">看了封面和几帧成片画面，能修的已经自动改了。</div></div>}
      {!!j.uncertain?.length && <div className="card"><h3>AI 没把握的地方</h3>{j.uncertain.map((c, i) => <div key={i} className="issue">{c}</div>)}<div className="muted">听不清的句子删掉了，你可以在「字幕」里补上。</div></div>}
      {j.edit && url && <div className="btns"><button className="btn" onClick={() => go("share")}><Share2 size={16} />保存和分享</button><button className="btn" onClick={() => go("revise")}><MessageCircle size={16} />修改</button></div>}
    </>
  );
}

// ---------- 字幕 / 标题 / 单词卡 ----------
function SubsPane({ j }: { j: Job }) {
  const [e, setE] = useState<Edit>(() => JSON.parse(JSON.stringify(j.edit)));
  const [sel, setSel] = useState(0);
  const [dirty, setDirty] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const srcRef = useRef<Awaited<ReturnType<typeof openSrc>> | null>(null);
  useEffect(() => () => srcRef.current?.close(), []);
  const up = (f: (x: Edit) => void) => { const n: Edit = JSON.parse(JSON.stringify(e)); f(n); setE(n); setDirty(true); };
  const preview = async (t: number) => {
    try {
      if (!srcRef.current) srcRef.current = await openSrc(j);
      if (cv.current) await previewFrame({ ...j, edit: e }, t, cv.current, srcRef.current.v);
    } catch (err) { errToast(err); }
  };
  useEffect(() => { const c = e.cues[sel]; if (c) preview((c.start + c.end) / 2); }, [sel, e]); // eslint-disable-line
  const save = () => {
    const cues = [...e.cues].filter((c) => c.end > c.start).sort((a, b) => a.start - b.start);
    for (let i = 1; i < cues.length; i++) if (cues[i].start < cues[i - 1].end) cues[i - 1].end = cues[i].start;
    manualEdit(j.id, { edit: { ...e, cues, title: e.title.filter(Boolean) } }, "video");
    setDirty(false);
    toast("已保存。点上面「重新导出」更新成片", "ok");
  };
  const num = (v: number) => Math.round(v * 10) / 10;
  return (
    <>
      <canvas ref={cv} className="preview-canvas" style={{ maxWidth: 260, margin: "0 auto 12px" }} />
      <div className="card">
        <h3>画面标题（两行，[方括号] 里的字用高亮色）</h3>
        {[0, 1].map((i) => <input key={i} className="input" style={{ marginBottom: 8 }} value={e.title[i] || ""} onChange={(x) => up((n) => { n.title[i] = x.target.value; })} />)}
        <label className="field"><span>出处</span><input className="input" value={e.credit} onChange={(x) => up((n) => { n.credit = x.target.value; })} /></label>
        <div className="row"><span className="sub grow">字幕方式</span><Seg value={e.subMode} onChange={(v) => up((n) => { n.subMode = v; })} options={[{ id: "bilingual", label: "韩中双语" }, { id: "zh", label: "只加中文" }]} /></div>
        <div className="muted" style={{ marginTop: 4 }}>原片画面里已经有韩语字幕时选「只加中文」。</div>
      </div>
      <div className="section-title">字幕 {e.cues.length} 条（点一条看效果，可以用回车手动换行）</div>
      {e.cues.map((c, i) => (
        <div key={i} className={`cue ${i === sel ? "on" : ""}`} onClick={() => setSel(i)}>
          <div className="times" style={{ marginBottom: 6 }}>
            <input type="number" step={0.1} inputMode="decimal" value={num(c.start)} onChange={(x) => up((n) => { n.cues[i].start = +x.target.value; })} />→
            <input type="number" step={0.1} inputMode="decimal" value={num(c.end)} onChange={(x) => up((n) => { n.cues[i].end = +x.target.value; })} />
            <span className="grow" />
            <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="在后面加一条" onClick={() => up((n) => { n.cues.splice(i + 1, 0, { start: c.end, end: Math.min(c.end + 2, n.cues[i + 1]?.start ?? c.end + 2), orig: "", zh: "" }); })}><Plus size={14} /></button>
            <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="删除" onClick={() => up((n) => { n.cues.splice(i, 1); })}><Trash2 size={14} /></button>
          </div>
          <textarea className="input" rows={1} value={c.orig} placeholder="韩语原文" onChange={(x) => up((n) => { n.cues[i].orig = x.target.value; })} style={{ marginBottom: 6 }} />
          <textarea className="input" rows={1} value={c.zh} placeholder="中文" onChange={(x) => up((n) => { n.cues[i].zh = x.target.value; })} />
        </div>
      ))}
      {!e.cues.length && <button className="btn" onClick={() => up((n) => { n.cues.push({ start: 0, end: 2, orig: "", zh: "" }); })}><Plus size={14} />加一条字幕</button>}
      <div className="section-title">单词卡</div>
      {e.cards.map((c, i) => (
        <div key={i} className="cue">
          <div className="times" style={{ marginBottom: 6 }}>
            <input type="number" step={0.1} value={num(c.start)} onChange={(x) => up((n) => { n.cards[i].start = +x.target.value; })} />→
            <input type="number" step={0.1} value={num(c.end)} onChange={(x) => up((n) => { n.cards[i].end = +x.target.value; })} />
            <span className="grow" /><button className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => up((n) => { n.cards.splice(i, 1); })}><Trash2 size={14} /></button>
          </div>
          <div className="row"><input className="input" value={c.word} placeholder="韩语" onChange={(x) => up((n) => { n.cards[i].word = x.target.value; })} /><input className="input" value={c.mean} placeholder="中文释义" onChange={(x) => up((n) => { n.cards[i].mean = x.target.value; })} /></div>
        </div>
      ))}
      <button className="btn sm" onClick={() => up((n) => { const t = n.cues[sel]?.start ?? 0; n.cards.push({ word: "", mean: "", start: t, end: t + 2.5 }); })}><Plus size={14} />加单词卡</button>
      <div style={{ position: "sticky", bottom: 0, paddingTop: 12, background: "var(--bg)" }}><button className="btn primary big" disabled={!dirty} onClick={save}><Check size={18} />保存修改</button></div>
    </>
  );
}

// ---------- 封面 ----------
function CoverPane({ j }: { j: Job }) {
  const cover = useBlobUrl(j.cover?.key, j.cover?.at);
  const { busy, run } = useAsync();
  const [hook, setHook] = useState(j.edit!.coverHook);
  const [at, setAt] = useState(j.edit!.coverAt);
  const dur = j.trim.end - j.trim.start;
  const redo = (p: Parameters<typeof manualEdit>[1]) => run("cover", async () => { manualEdit(j.id, p, "cover"); await renderCover(j.id); });
  return (
    <>
      {cover ? <img src={cover} style={{ width: "100%", maxWidth: 360, margin: "0 auto 12px", borderRadius: 14 }} /> : <div className="card sub">封面还没出</div>}
      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>样式</div>
        <div className="seg">{COVER_STYLES.map((c) => <button key={c.id} className={j.coverStyle === c.id ? "on" : ""} onClick={() => redo({ coverStyle: c.id })}>{c.name}</button>)}</div>
        <div className="section-title">高亮色（成片也会跟着换）</div>
        <div className="swatches">{Object.entries(PALETTES).map(([k, p]) => <button key={k} className={`swatch ${j.palette === k ? "on" : ""}`} style={{ background: p.accent }} aria-label={p.name} onClick={() => run("cover", async () => { manualEdit(j.id, { palette: k }, "video"); await renderCover(j.id); })} />)}</div>
        <div className="section-title">封面底图（第 {at.toFixed(1)} 秒）</div>
        <input type="range" className="range" min={0} max={dur} step={0.1} value={at} onChange={(e) => setAt(+e.target.value)} />
        <div className="section-title">封面钩子</div>
        <input className="input" style={{ marginBottom: 8 }} value={hook.orig} placeholder="一句韩语" onChange={(e) => setHook({ ...hook, orig: e.target.value })} />
        <input className="input" value={hook.zh} placeholder="中文钩子（16 字以内）" onChange={(e) => setHook({ ...hook, zh: e.target.value })} />
        <button className="btn primary big" style={{ marginTop: 12 }} disabled={!!busy} onClick={() => redo({ edit: { ...j.edit!, coverHook: hook, coverAt: at } })}>{busy ? <span className="spin" /> : <ImageIcon size={18} />}重新出封面</button>
      </div>
    </>
  );
}

// ---------- 文案 ----------
function CaptionPane({ j }: { j: Job }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(j.caption || "");
  const [check, setCheck] = useState<Awaited<ReturnType<typeof checkCaption>> | null>(null);
  const { busy, run } = useAsync();
  useEffect(() => { if (!edit) setText(j.caption || ""); }, [j.caption, edit]);
  const save = (t: string) => { manualEdit(j.id, { caption: t }, "caption"); setEdit(false); toast("文案已保存", "ok"); };
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        <h3 className="grow" style={{ margin: 0 }}>小红书文案</h3>
        <button className="icon-btn" aria-label="编辑" onClick={() => (edit ? save(text) : setEdit(true))}>{edit ? <Check size={16} /> : <Pencil size={16} />}</button>
        <button className="icon-btn" aria-label="复制" onClick={() => copyText(j.caption || "").then((ok) => toast(ok ? "已复制，去小红书粘贴" : "复制失败，长按文字手动复制", ok ? "ok" : "err"))}><Copy size={16} /></button>
      </div>
      {edit ? <textarea className="input" style={{ minHeight: 320 }} value={text} onChange={(e) => setText(e.target.value)} /> : <div className="caption" style={{ userSelect: "text" }}>{j.caption || <span className="sub">还没有文案</span>}</div>}
      <button className="btn" style={{ marginTop: 12, width: "100%" }} disabled={!j.caption || !!busy} onClick={() => run("check", async () => setCheck(await checkCaption(j.caption || "", j.edit)))}>{busy ? <span className="spin" /> : <Wand2 size={16} />}AI 检查（错别字、韩语、违禁词）</button>
      {check && (
        <div style={{ marginTop: 12 }}>
          {check.issues.length === 0 ? <div className="sub">没发现问题。</div> : check.issues.map((x, i) => <div key={i} className="issue"><b>{x.where}</b><br />{x.problem}<br />→ {x.fix}</div>)}
          {check.issues.length > 0 && <button className="btn primary" style={{ width: "100%", marginTop: 8 }} onClick={() => { save(check.revised); setCheck(null); }}>全部改好</button>}
        </div>
      )}
    </div>
  );
}

// ---------- 修改意见 + AI 对话修改 ----------
const QUICK = ["字幕翻译", "画面标题", "单词卡", "封面", "文案", "剪短开头或结尾"];
function RevisePane({ j }: { j: Job }) {
  const [text, setText] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const { busy, run } = useAsync();
  const working = j.status === "running" || j.status === "queued";
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [j.chat.length]);
  const submit = () => run("revise", async () => {
    if (!text.trim()) return toast("写一下要改什么", "err");
    await unlockAudio();
    const r = await revise(j.id, `${text.trim()}${tags.length ? `（相关：${tags.join("、")}，以文字为准）` : ""}`);
    setText(""); setTags([]);
    toast(r.missed ? `改了一部分，没做到：${r.missed}` : r.note || "改好了", r.missed ? "info" : "ok");
  });
  return (
    <>
      <div className="card">
        <h3>修改意见</h3>
        <div className="chips" style={{ flexWrap: "wrap" }}>{QUICK.map((t) => <button key={t} className={`chip ${tags.includes(t) ? "on" : ""}`} style={{ background: tags.includes(t) ? undefined : "var(--card2)" }} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</button>)}</div>
        <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="比如：第 3 句翻译太生硬；标题换成更有梗的；封面用 Reels 款" />
        <button className="btn primary big" style={{ marginTop: 10 }} disabled={!!busy || working} onClick={submit}>{busy === "revise" ? <span className="spin" /> : <Send size={16} />}交给 AI 修改</button>
        <div className="muted" style={{ marginTop: 6 }}>勾选只作参考，以文字为准。改了字幕或样式会自动重新导出成片。</div>
      </div>
      <div className="card">
        <h3><MessageCircle size={16} style={{ verticalAlign: -3 }} /> AI 对话修改（大改用这个）</h3>
        <div className="sub" style={{ marginBottom: 10 }}>像聊天一样说，AI 先讲它的理解和打算，你点「同意」才动手。</div>
        <div className="chat">
          {j.chat.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              {m.text}
              {m.role === "ai" && m.ready && m.plan && (
                <div style={{ marginTop: 8 }}>{m.applied ? <span className="badge ok">已按这个方案改</span> : <button className="btn sm primary" disabled={!!busy || working} onClick={() => run("approve", async () => { await unlockAudio(); await chatApprove(j.id, i); })}>{busy === "approve" ? <span className="spin" /> : <Check size={14} />}同意，开始改</button>}</div>
              )}
            </div>
          ))}
          {busy === "chat" && <div className="msg ai"><span className="spin" /></div>}
          <div ref={end} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <input className="input grow" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="说说想怎么改…" onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && msg.trim() && run("chat", async () => { const t = msg; setMsg(""); await chatSay(j.id, t); })} />
          <button className="icon-btn" disabled={!msg.trim() || !!busy} onClick={() => run("chat", async () => { const t = msg; setMsg(""); await chatSay(j.id, t); })}><Send size={16} /></button>
        </div>
      </div>
      {j.history.length > 0 && (
        <div className="card">
          <h3>修改记录</h3>
          {j.history.map((h, i) => (
            <div key={h.at} className="kv" style={{ flexDirection: "column", gap: 4 }}>
              <div className="small"><b>{new Date(h.at).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</b> {h.text.slice(0, 80)}</div>
              <div className="sub">{h.note}{h.missed ? `；没做到：${h.missed}` : ""}</div>
              <div><button className="btn sm" onClick={async () => (await askConfirm("撤销这次修改，回到改之前？")) && undoRevision(j.id, i)}><Undo2 size={13} />撤销</button></div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// 提前打包，避免点击后异步读取大文件导致 iOS 丢失分享所需的用户手势。
function usePreparedZip(j?: Job) {
  const ready = !!(j?.out && j.cover && j.caption?.trim() && !j.needVideo && !j.needCover && j.status !== "running" && j.status !== "queued");
  const key = ready ? JSON.stringify([j!.id, j!.out!.key, j!.out!.at, j!.cover!.key, j!.cover!.at, j!.caption, j!.zhTitle || j!.title]) : "";
  const id = j?.id;
  const [result, setResult] = useState<{ key: string; file?: File; error?: string }>({ key: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!key || !id) { setResult({ key: "" }); return; }
    let active = true;
    setResult({ key });
    deliveryZip(id, false, true).then(
      z => active && setResult({ key, file: fileOf(z.blob, z.name) }),
      e => active && setResult({ key, error: String(e?.message || e) }),
    );
    return () => { active = false; };
  }, [id, key, retry]);
  return { ready, file: result.key === key ? result.file : undefined, error: result.key === key ? result.error : undefined, retry: () => setRetry(x => x + 1) };
}

function ZipActions({ zip }: { zip: ReturnType<typeof usePreparedZip> }) {
  const { busy, run } = useAsync();
  const file = zip.file;
  return <div className="card">
    <h3>完整交付包</h3>
    <button className="btn primary big" disabled={!file || !!busy} onClick={() => run("zip-share", async () => {
      if (!file) return;
      const result = await shareFiles([file]);
      if (result === "downloaded") toast("ZIP 已下载：在「文件」App 中长按 ZIP → 分享 → 微信");
    })}><Share2 size={18} />{!zip.ready ? "等待成片、封面、文案完成" : zip.error ? "ZIP 打包失败" : !file ? "正在准备 ZIP…" : "一键分享 ZIP（微信）"}</button>
    {zip.error && <div className="row"><div className="muted grow">{zip.error}</div><button className="btn sm" onClick={zip.retry}>重试</button></div>}
    <button className="btn" style={{ width: "100%", marginTop: 8 }} disabled={!file || !!busy} onClick={() => { if (file) { download(file, file.name); toast("ZIP 已下载：可在「文件」App 分享或复制"); } }}><Download size={16} />下载 ZIP</button>
    <div className="muted" style={{ marginTop: 8 }}>成片 + 封面 + 文案。分享面板选择微信；若没显示微信，下载后从「文件」App 分享。不上传到第三方。</div>
  </div>;
}

// ---------- 保存 / 分享 ----------
function SharePane({ j }: { j: Job }) {
  const { busy, run } = useAsync();
  const [baseP, setBaseP] = useState<number | null>(null);
  const sig = useRef({ cancelled: false });
  const nav = useNav();
  const name = safeName(j.zhTitle || j.title);
  const shareBlob = async (key: string | undefined, file: string, text?: string) => {
    const b = key && (await blobGet(key));
    if (!b) throw new Error("文件还没做好");
    const r = await shareFiles([fileOf(b, file)], text);
    if (r === "downloaded") toast("已下载，在「文件」App 的下载里");
  };
  const hasBase = useBlobUrl(`base:${j.id}`, j.updatedAt);
  return (
    <>
      <div className="card">
        <h3>发小红书需要的三样</h3>
        <button className="list-btn" disabled={!j.out || !!busy} onClick={() => run("v", () => shareBlob(j.out?.key, `${name}.${j.out?.ext}`))}><Share2 size={18} /><div className="grow">保存成片<div className="muted">分享面板里选「存储视频」就进相册{j.out?.ext === "webm" ? "（这台手机录出来是 webm，iPhone 相册不认，建议用 Safari）" : ""}</div></div>{busy === "v" && <span className="spin" />}</button>
        <button className="list-btn" disabled={!j.cover || !!busy} onClick={() => run("c", () => shareBlob(j.cover?.key, `${name}-封面.jpg`))}><ImageIcon size={18} /><div className="grow">保存封面<div className="muted">3:4，选「存储图像」</div></div>{busy === "c" && <span className="spin" />}</button>
        <button className="list-btn" disabled={!j.caption} onClick={() => copyText(j.caption || "").then((ok) => toast(ok ? "文案已复制" : "复制失败", ok ? "ok" : "err"))}><Copy size={18} /><div className="grow">复制文案</div></button>
      </div>
      <div className="card">
        <h3>打包</h3>
        {j.kind !== "clip" && <button className="list-btn" disabled={!j.out || !!busy} onClick={() => run("zip", async () => { const z = await deliveryZip(j.id); const r = await shareFiles([fileOf(z.blob, z.name)]); if (r === "downloaded") toast("已下载 zip"); })}><Package size={18} /><div className="grow">成片 + 封面 + 文案（zip）</div></button>}
        {j.kind === "clip" && j.edit && (<>
          <button className="list-btn" disabled={!!busy} onClick={() => run("base", async () => { sig.current = { cancelled: false }; await unlockAudio(); setBaseP(0); try { await exportBase(j.id, setBaseP, sig.current); toast("底片导出好了", "ok"); } finally { setBaseP(null); } })}><Scissors size={18} /><div className="grow">{hasBase ? "重新导出" : "导出"}剪映底片<div className="muted">黑底 + 原片 + 出处，没有标题和字幕；实时录制，和成片一样长</div></div>{busy === "base" && <span className="spin" />}</button>
          {baseP != null && <div style={{ padding: "6px 0" }}><Bar value={baseP} /><div className="row" style={{ marginTop: 6 }}><div className="grow muted">保持屏幕亮着…</div><button className="btn sm" onClick={() => (sig.current.cancelled = true)}>取消</button></div></div>}
          <button className="list-btn" disabled={!!busy} onClick={() => run("jy", async () => { const z = await jianyingZip(j.id); const r = await shareFiles([fileOf(z, `${name}-剪映素材.zip`)]); if (r === "downloaded") toast("已下载剪映素材"); })}><Download size={18} /><div className="grow">剪映分层素材（zip）<div className="muted">透明标题 PNG、原声/中文/双语字幕 srt、全部文字 ass、样式说明{hasBase ? "、底片" : "（先导出底片才会带上）"}</div></div>{busy === "jy" && <span className="spin" />}</button>
        </>)}
      </div>
      <div className="card">
        <button className="list-btn" onClick={() => run("dup", async () => { const nid = await duplicateJob(j.id); nav.replace({ kind: "job", id: nid }); toast("已复制一份", "ok"); })}><Copy size={18} /><div className="grow">复制一份再改<div className="muted">保留原来这条不动</div></div></button>
        <button className="list-btn" style={{ color: "var(--danger)" }} onClick={async () => { if (await askConfirm("删除这条作品和它的视频文件？", "删除")) { useJobs.getState().remove(j.id); nav.back(); } }}><Trash2 size={18} /><div className="grow">删除作品</div></button>
      </div>
      <div className="muted" style={{ textAlign: "center" }}>时长 {fmtTime(j.trim.end - j.trim.start)} · 文件只存在这台手机的浏览器里</div>
    </>
  );
}
