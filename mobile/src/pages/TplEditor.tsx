import { useEffect, useRef, useState } from "react";
import { Play, Pause, Image as ImageIcon, Mic, Wand2, Search, Download, Eye, EyeOff, Volume2, VolumeX, Copy, Upload, Trash2, ShieldCheck } from "lucide-react";
import { Assets, drawFrame, duration, exportProject, getTpl, imageFromFile, imageFromUrl, makeImage, makeVoice, relayout, scheduleAudio, searchPhotos, useTpl, verifyWord, voiceEngine, voiceFromRecording, type Item, type Project } from "../lib/tpl";
import { audioCtx, unlockAudio } from "../lib/media";
import { copyText } from "../lib/pack";
import { IN_CLAUDE } from "../lib/platform";
import { useNav } from "../lib/nav";
import { Bar, Seg, Sheet, errToast, toast, useAsync, useBlobUrl } from "../components/ui";

const SCALE = 1 / 3;

function ItemRow({ p, it, onChange }: { p: Project; it: Item; onChange: (it: Item, relay?: boolean) => Promise<void> }) {
  const img = useBlobUrl(it.image);
  const { busy, run } = useAsync();
  const [photos, setPhotos] = useState<Awaited<ReturnType<typeof searchPhotos>> | null>(null);
  const [q, setQ] = useState(it.en || it.zh);
  const fImg = useRef<HTMLInputElement>(null);
  const fAud = useRef<HTMLInputElement>(null);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const record = async () => {
    if (rec) { rec.stop(); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(s); const ch: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && ch.push(e.data);
      r.onstop = () => { s.getTracks().forEach((t) => t.stop()); setRec(null); run("v", async () => { const v = await voiceFromRecording(new Blob(ch, { type: r.mimeType })); await onChange({ ...it, voice: v.src, voiceDur: v.dur }, true); }); };
      r.start(); setRec(r);
    } catch { toast("没拿到麦克风权限", "err"); }
  };
  return (
    <div className="cue">
      <div className="tpl-item">
        <button className="tpl-img" onClick={() => fImg.current?.click()} aria-label="换图">{img ? <img src={img} alt="" /> : <ImageIcon size={20} style={{ opacity: 0.4 }} />}</button>
        <div>
          <div className="row" style={{ marginBottom: 6 }}><input className="input" value={it.ko} onChange={(e) => onChange({ ...it, ko: e.target.value })} onBlur={() => onChange(it, true)} /><input className="input" value={it.zh} onChange={(e) => onChange({ ...it, zh: e.target.value })} onBlur={() => onChange(it, true)} /></div>
          <div className="muted">{it.verified ? <><ShieldCheck size={12} style={{ verticalAlign: -2 }} /> 已联网确认</> : it.verified === false ? "没查到韩网依据，请确认" : ""}{it.note ? ` · ${it.note}` : ""}{it.voice ? ` · 配音 ${it.voiceDur?.toFixed(1)}s` : ""}</div>
        </div>
      </div>
      <div className="btns" style={{ marginTop: 8 }}>
        <button className="btn sm" disabled={!!busy} onClick={() => fImg.current?.click()}><Upload size={13} />相册</button>
        <button className="btn sm" disabled={!!busy} onClick={() => run("svg", async () => onChange({ ...it, image: await makeImage(it, "svg") }, true))}>{busy === "svg" ? <span className="spin" /> : <Wand2 size={13} />}AI 画</button>
        {!IN_CLAUDE && <button className="btn sm" disabled={!!busy} onClick={() => run("flux", async () => onChange({ ...it, image: await makeImage(it, "flux") }, true))}>{busy === "flux" ? <span className="spin" /> : <Wand2 size={13} />}AI 生图</button>}
        {!IN_CLAUDE && <button className="btn sm" disabled={!!busy} onClick={() => run("ph", async () => setPhotos(await searchPhotos(q)))}>{busy === "ph" ? <span className="spin" /> : <Search size={13} />}图库</button>}
        {voiceEngine() && <button className="btn sm" disabled={!!busy} onClick={() => run("v", async () => { const v = await makeVoice(it.ko, p.voice === "none" ? "sunhi" : p.voice); await onChange({ ...it, voice: v.src, voiceDur: v.dur }, true); })}>{busy === "v" ? <span className="spin" /> : <Volume2 size={13} />}重新配音</button>}
        {!IN_CLAUDE && <button className={`btn sm ${rec ? "danger" : ""}`} onClick={record}><Mic size={13} />{rec ? "停止录音" : "自己录"}</button>}
        <button className="btn sm" disabled={!!busy} onClick={() => fAud.current?.click()}><Upload size={13} />上传录音</button>
        {it.voice && <button className="btn sm" onClick={() => onChange({ ...it, voice: undefined, voiceDur: undefined }, true)}><VolumeX size={13} />去掉配音</button>}
        <button className="btn sm" disabled={!!busy} onClick={() => run("ver", async () => { const r = await verifyWord(it); await onChange({ ...it, ...r }, true); toast(r.verified ? `确认：${r.ko}` : "没查到足够依据", r.verified ? "ok" : "info"); })}>{busy === "ver" ? <span className="spin" /> : <ShieldCheck size={13} />}校对</button>
      </div>
      {photos && (
        <div style={{ marginTop: 8 }}>
          <div className="row" style={{ marginBottom: 6 }}><input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn sm" onClick={() => run("ph", async () => setPhotos(await searchPhotos(q)))}>搜</button><button className="btn sm ghost" onClick={() => setPhotos(null)}>收起</button></div>
          {photos.length ? <div className="photo-grid">{photos.map((x) => <button key={x.url} onClick={() => run("pick", async () => { await onChange({ ...it, image: await imageFromUrl(x.url) }, true); setPhotos(null); })}><img src={x.url} alt={x.title} loading="lazy" /></button>)}</div> : <div className="muted">维基共享资源里没找到可商用的图，换个英文词试试。</div>}
        </div>
      )}
      <input ref={fImg} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run("f", async () => onChange({ ...it, image: await imageFromFile(f) }, true)); }} />
      <input ref={fAud} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run("v", async () => { const v = await voiceFromRecording(f); await onChange({ ...it, voice: v.src, voiceDur: v.dur }, true); }); }} />
    </div>
  );
}

export default function TplEditor({ id }: { id: string }) {
  const p = useTpl((s) => s.list.find((x) => x.id === id));
  const save = useTpl((s) => s.save);
  const nav = useNav();
  const cv = useRef<HTMLCanvasElement>(null);
  const assets = useRef(new Assets());
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pane, setPane] = useState<"items" | "style" | "caption">("items");
  const [exp, setExp] = useState<number | null>(null);
  const sig = useRef({ cancelled: false });
  const playRef = useRef<{ stop: () => void; raf: number } | null>(null);
  const dur = p ? duration(p) : 0;

  const draw = async (time = t) => {
    if (!p || !cv.current) return;
    await assets.current.load(p);
    const ctx = cv.current.getContext("2d")!;
    drawFrame(ctx, p, Math.min(time, Math.max(0, dur - 0.001)), assets.current, SCALE);
  };
  useEffect(() => { draw(); }, [p, t]); // eslint-disable-line
  useEffect(() => () => stop(), []); // eslint-disable-line

  const stop = () => { const r = playRef.current; if (r) { cancelAnimationFrame(r.raf); r.stop(); } playRef.current = null; setPlaying(false); };
  const play = async () => {
    if (!p) return;
    if (playing) return stop();
    await unlockAudio(); await assets.current.load(p);
    const ac = audioCtx(); const from = t >= dur - 0.05 ? 0 : t; const at = ac.currentTime + 0.05;
    const stopA = scheduleAudio(p, assets.current, ac.destination, at, from);
    const r = { stop: stopA, raf: 0 };
    const tick = () => { const now = from + Math.max(0, ac.currentTime - at); if (now >= dur) { setT(dur); stop(); return; } setT(now); r.raf = requestAnimationFrame(tick); };
    r.raf = requestAnimationFrame(tick); playRef.current = r; setPlaying(true);
  };

  const change = async (it: Item, relay = false) => {
    const cur = getTpl(id)!;
    const items = cur.items.map((x) => (x.id === it.id ? it : x));
    let next: Project = { ...cur, items };
    if (relay) { try { next = await relayout(next); } catch (e) { errToast(e); } }
    save(next);
  };
  const setP = async (x: Partial<Project>, relay = false) => { let next = { ...getTpl(id)!, ...x }; if (relay) next = await relayout(next); save(next); };
  const doExport = async () => {
    if (!p) return;
    stop(); await unlockAudio();
    sig.current = { cancelled: false }; setExp(0);
    try { const jid = await exportProject(getTpl(id)!, setExp, sig.current); toast("导出好了，已放进作品", "ok"); nav.replace({ kind: "job", id: jid }); }
    catch (e) { errToast(e); } finally { setExp(null); }
  };

  if (!p) return null;
  return (
    <Sheet open full onClose={() => nav.back()} title={p.title?.[1] || p.name}>
      {p.status === "building" && <div className="card"><div className="row"><span className="spin" /><div className="grow small">{p.stage}</div></div><div className="muted" style={{ marginTop: 6 }}>可以先去别的页面，做好了回来看。别关掉这个网页。</div></div>}
      {p.status === "failed" && <div className="card" style={{ color: "var(--danger)" }}>{p.error}</div>}
      {!!p.warnings?.length && <div className="hint">{p.warnings.map((w, i) => <div key={i}>{w}</div>)}</div>}
      {p.status === "ready" && (<>
        <canvas ref={cv} width={p.w * SCALE} height={p.h * SCALE} className="preview-canvas" style={{ maxWidth: 240, margin: "0 auto" }} />
        <div className="row" style={{ margin: "10px 0" }}>
          <button className="icon-btn" onClick={play} aria-label={playing ? "暂停" : "播放"}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
          <input type="range" className="range grow" min={0} max={dur} step={0.05} value={t} onChange={(e) => { stop(); setT(+e.target.value); }} />
          <span className="muted" style={{ width: 70, textAlign: "right" }}>{t.toFixed(1)} / {dur.toFixed(1)}s</span>
        </div>
        {exp != null ? (
          <div className="card"><Bar value={exp} /><div className="row" style={{ marginTop: 8 }}><div className="grow small">实时录制中：保持屏幕亮着、停在这个页面</div><button className="btn sm" onClick={() => (sig.current.cancelled = true)}>取消</button></div></div>
        ) : <button className="btn primary big" style={{ marginBottom: 12 }} onClick={doExport}><Download size={18} />{p.jobId ? "重新导出" : "导出视频"}（{Math.ceil(dur)} 秒）</button>}
        <div style={{ marginBottom: 10 }}><Seg value={pane} onChange={setPane} options={[{ id: "items", label: `单词 ${p.items.length}` }, { id: "style", label: "画面" }, { id: "caption", label: "文案" }]} /></div>
        {pane === "items" && p.items.map((it) => <ItemRow key={it.id} p={p} it={it} onChange={change} />)}
        {pane === "style" && (
          <div className="card">
            <label className="field"><span>标题（两行）</span>{[0, 1].map((i) => <input key={i} className="input" style={{ marginBottom: 6 }} value={p.title[i] || ""} onChange={(e) => { const title = [...p.title]; title[i] = e.target.value; save({ ...p, title }); }} onBlur={() => setP({}, true)} />)}</label>
            <label className="field"><span>韩语提问</span><input className="input" value={p.question} onChange={(e) => save({ ...p, question: e.target.value })} onBlur={() => setP({}, true)} /></label>
            <label className="field"><span>底部小字</span><input className="input" value={p.footnote} onChange={(e) => save({ ...p, footnote: e.target.value })} onBlur={() => setP({}, true)} /></label>
            <div className="row" style={{ marginBottom: 12 }}><span className="grow sub">背景色</span><input type="color" value={p.bg} onChange={(e) => save({ ...p, bg: e.target.value })} style={{ width: 52, height: 36, border: 0, background: "none" }} /></div>
            <div className="section-title" style={{ marginTop: 0 }}>轨道</div>
            {p.tracks.map((tr) => (
              <div key={tr.id} className="kv"><div className="grow">{tr.name}</div>
                {tr.kind === "audio"
                  ? <button className="icon-btn" onClick={() => save({ ...p, tracks: p.tracks.map((x) => (x.id === tr.id ? { ...x, muted: !x.muted } : x)) })}>{tr.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}</button>
                  : <button className="icon-btn" onClick={() => save({ ...p, tracks: p.tracks.map((x) => (x.id === tr.id ? { ...x, hidden: !x.hidden } : x)) })}>{tr.hidden ? <EyeOff size={16} /> : <Eye size={16} />}</button>}
              </div>
            ))}
            <button className="btn sm" style={{ marginTop: 8 }} onClick={async () => { const cur = getTpl(id)!; if (cur.items.length > 1) { await setP({ items: cur.items.slice(0, -1) }, true); toast("删掉了最后一个词"); } }}><Trash2 size={13} />删掉最后一个词</button>
          </div>
        )}
        {pane === "caption" && (
          <div className="card">
            <textarea className="input" style={{ minHeight: 240 }} value={p.caption} onChange={(e) => save({ ...p, caption: e.target.value })} />
            <button className="btn" style={{ marginTop: 8, width: "100%" }} onClick={() => copyText(p.caption).then((ok) => toast(ok ? "已复制" : "复制失败", ok ? "ok" : "err"))}><Copy size={16} />复制文案</button>
          </div>
        )}
      </>)}
    </Sheet>
  );
}
