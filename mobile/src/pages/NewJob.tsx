import { useEffect, useRef, useState } from "react";
import { Film, Wand2, Link2 } from "lucide-react";
import { BROWSER_DOWNLOADS, sourceLink } from "../lib/download";
import { attachVideo, enqueue, transcribeMode, useJobs } from "../lib/jobs";
import { geminiRoute } from "../lib/ai";
import { audioCreds } from "../lib/settings";
import { IN_CLAUDE } from "../lib/platform";
import { useNav } from "../lib/nav";
import { resolveLink } from "../lib/discover";
import { COVER_STYLES, PALETTES } from "../lib/layout";
import { detectCrop, fmtTime, loadVideo, unlockAudio } from "../lib/media";
import { useSettings } from "../lib/settings";
import { blobUrl } from "../lib/db";
import { Sheet, errToast, toast, useAsync } from "../components/ui";

export default function NewJob({ id }: { id: string }) {
  const j = useJobs((s) => s.jobs.find((x) => x.id === id));
  const patch = useJobs((s) => s.patch);
  const nav = useNav();
  const { busy, run } = useAsync();
  const fileRef = useRef<HTMLInputElement>(null);
  const vref = useRef<HTMLVideoElement>(null);
  const cref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  const [cur, setCur] = useState(0);
  const hasAI = useSettings((s) => (IN_CLAUDE && s.useClaudePlan) || s.routes.some((r) => r.apiKey));
  const providers = useSettings((s) => s.downloadProviders);
  const tmode = useSettings((s) => { void s.routes; void s.audioKey; return transcribeMode(s.transcribe); });
  const audioOk = tmode === "local" || tmode === "subs" || (tmode === "gemini" && !!geminiRoute()) || (tmode === "openai" && !!audioCreds());

  useEffect(() => { let on = true; if (j?.src) blobUrl(j.src.key).then((u) => on && setUrl(u)); return () => { on = false; }; }, [j?.src?.key]);
  // 画裁剪预览：整帧 + 画面区域框
  const paint = () => {
    const v = vref.current, cv = cref.current;
    if (!v || !cv || !j?.crop || !v.videoWidth) return;
    cv.width = 360; cv.height = Math.round((360 * v.videoHeight) / v.videoWidth);
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(v, 0, 0, cv.width, cv.height);
    const s = cv.width / v.videoWidth;
    ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.fillRect(0, 0, cv.width, j.crop.y * s);
    ctx.fillRect(0, (j.crop.y + j.crop.h) * s, cv.width, cv.height);
    ctx.strokeStyle = "#ffde3b"; ctx.lineWidth = 2;
    ctx.strokeRect(1, j.crop.y * s, cv.width - 2, j.crop.h * s);
  };
  useEffect(paint, [j?.crop, cur, url]); // eslint-disable-line

  if (!j) return null;
  const working = j.status === "running" || j.status === "queued";
  const source = sourceLink(j.url || "");
  const canDownload = !IN_CLAUDE && !!source && (source.platform === "direct" || providers.length > 0);
  const close = () => nav.back();
  const pick = () => fileRef.current?.click();
  const onFile = (f?: File) => f && run("file", async () => { await attachVideo(id, f); toast("视频已读取", "ok"); });
  const dur = j.src?.duration || 0;
  const setTrim = (k: "start" | "end", val: number) => {
    const t = { ...j.trim, [k]: Math.max(0, Math.min(dur, val)) };
    if (t.end - t.start < 1) return;
    patch(id, { trim: t, edit: undefined, out: undefined, cover: undefined });
    if (vref.current) { vref.current.currentTime = val; setCur(val); }
  };
  const setCrop = (k: "top" | "bottom", val: number) => {
    if (!j.crop || !j.src) return;
    const top = k === "top" ? val : j.crop.y;
    const bottom = k === "bottom" ? val : j.crop.y + j.crop.h;
    if (bottom - top < j.src.h * 0.2) return;
    const h = Math.round(bottom - top) - (Math.round(bottom - top) % 2);
    patch(id, { crop: { x: 0, y: Math.round(top), w: j.src.w, h }, cropManual: true, edit: undefined, out: undefined, cover: undefined });
  };
  const autoCrop = () => run("crop", async () => { const v = await loadVideo(url); patch(id, { crop: await detectCrop(v, j.trim.start, j.trim.end), cropManual: false }); });
  const fetchInfo = () => run("link", async () => { const v = await resolveLink(j.url || ""); patch(id, { title: j.title || v.title || "", channel: v.channel || j.channel }); toast(v.title ? "已读取标题和频道" : "读不到标题，手动填一下就行"); });
  const start = async () => {
    if (working || busy || (!j.src && !canDownload)) return;
    if (!hasAI) return toast(IN_CLAUDE ? "先到「设置」打开「用我的 Claude 会员」" : "先到「设置」添加 Gemini、GPT 或 Claude 的 API Key", "err");
    if (!audioOk) return toast("这种听写方式缺 Key：到「设置」添加 Gemini 或 OpenAI，或改成「手机本地听写」", "err");
    await unlockAudio();
    enqueue(id);
    nav.replace({ kind: "job", id });
  };

  return (
    <Sheet open full onClose={close} title={j.edit ? "制作设置" : "新建视频"}>
      <input ref={fileRef} type="file" accept="video/*" hidden onChange={(e) => onFile(e.target.files?.[0] || undefined)} />
      {working ? <div className="hint">{j.stage}。请返回作品详情查看进度。</div> : !j.src ? (
        <button className="card" style={{ width: "100%", border: "2px dashed var(--line)", padding: 28, textAlign: "center" }} onClick={pick}>
          {busy === "file" ? <span className="spin" /> : <Film size={36} />}
          <div style={{ fontWeight: 700, marginTop: 8 }}>选择手机里的视频</div>
          <div className="sub">相册或「文件」里的 mp4 / mov 都可以</div>
        </button>
      ) : (
        <div className="card">
          <div className="row" style={{ marginBottom: 10 }}><div className="grow ellipsis small">{j.src.name} · {fmtTime(dur)} · {j.src.w}×{j.src.h}</div><button className="btn sm" onClick={pick}>{busy === "file" ? <span className="spin" /> : null}换一个</button></div>
          <video ref={vref} src={url} className="player" playsInline controls muted preload="auto" onLoadedData={paint} onSeeked={() => { setCur(vref.current?.currentTime || 0); paint(); }} onTimeUpdate={() => setCur(vref.current?.currentTime || 0)} style={{ maxHeight: "40dvh" }} />
          <div className="section-title" style={{ marginTop: 14 }}>剪辑范围（只做这一段）</div>
          <div className="times" style={{ marginBottom: 6 }}>开始 {fmtTime(j.trim.start)} <input type="range" className="range" min={0} max={dur} step={0.1} value={j.trim.start} onChange={(e) => setTrim("start", +e.target.value)} /></div>
          <div className="times">结束 {fmtTime(j.trim.end)} <input type="range" className="range" min={0} max={dur} step={0.1} value={j.trim.end} onChange={(e) => setTrim("end", +e.target.value)} /></div>
          <div className="btns" style={{ marginTop: 8 }}>
            <button className="btn sm" onClick={() => setTrim("start", cur)}>当前位置设为开始</button>
            <button className="btn sm" onClick={() => setTrim("end", cur)}>当前位置设为结束</button>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>成片 {fmtTime(j.trim.end - j.trim.start)}（建议 60 秒以内；导出时视频多长就要录多久）</div>
          {j.crop && (<>
            <div className="section-title" style={{ marginTop: 14 }}>画面区域（黄框里的会放进成片）{j.cropManual ? "· 手动" : "· 自动识别"}</div>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <canvas ref={cref} style={{ width: 110, borderRadius: 8, background: "#000", flex: "none" }} />
              <div className="grow">
                <div className="times">上边 <input type="range" className="range" min={0} max={j.src.h} value={j.crop.y} onChange={(e) => setCrop("top", +e.target.value)} /></div>
                <div className="times">下边 <input type="range" className="range" min={0} max={j.src.h} value={j.crop.y + j.crop.h} onChange={(e) => setCrop("bottom", +e.target.value)} /></div>
                <div className="btns" style={{ marginTop: 6 }}>
                  <button className="btn sm" onClick={autoCrop}>{busy === "crop" ? <span className="spin" /> : <Wand2 size={14} />}自动识别</button>
                  <button className="btn sm" onClick={() => j.src && patch(id, { crop: { x: 0, y: 0, w: j.src.w, h: j.src.h }, cropManual: true })}>整个画面</button>
                </div>
                <div className="muted" style={{ marginTop: 4 }}>录屏或带黑边、上下有字的搬运视频，把框拉到只剩中间的画面。</div>
              </div>
            </div>
          </>)}
        </div>
      )}

      <div className="card">
        {!j.src && !IN_CLAUDE && <div className="sub" style={{ marginBottom: 10 }}>贴公开 YouTube / Shorts 或 Instagram Reels 链接，或授权 MP4 直链。选样式即可一键下载制作；仅限有权处理的素材。</div>}
        <label className="field"><span>视频链接（自动下载 / 出处）</span>
          <div className="row"><input className="input grow" value={j.url || ""} disabled={working} onChange={(e) => patch(id, { url: e.target.value })} placeholder="YouTube / Instagram / HTTPS MP4" inputMode="url" />
            <button className="icon-btn" onClick={fetchInfo} disabled={!j.url} aria-label="读取标题">{busy === "link" ? <span className="spin" /> : <Link2 size={16} />}</button></div></label>
        <label className="field"><span>标题（AI 会参考）</span><input className="input" value={j.title} onChange={(e) => patch(id, { title: e.target.value })} placeholder="原视频标题，或你想做的方向" /></label>
        <label className="field"><span>频道 / 节目名（选填）</span><input className="input" value={j.channel || ""} onChange={(e) => patch(id, { channel: e.target.value })} placeholder="比如：런닝맨 / 짠한형" /></label>
        <label className="field" style={{ marginBottom: 0 }}><span>给 AI 的备注（选填）</span><textarea className="input" rows={2} value={j.note || ""} onChange={(e) => patch(id, { note: e.target.value })} placeholder="比如：重点讲 '진짜요?' 这个口语" /></label>
      </div>

      {!j.src && !IN_CLAUDE && !working && <div className="card">
        {source?.platform === "direct" ? <div className="sub">已识别 MP4 直链，将直接下载，不发送给第三方 API。</div> : providers.length ? <div className="sub">已设置 {providers.length} 条授权下载线路，按顺序自动尝试。</div> : <div className="sub">自动下载尚未配置。需要有明确许可的 API，<button className="btn sm" onClick={() => nav.go("settings")}>去设置</button></div>}
        {j.status === "failed" && <div className="small" style={{ color: "var(--danger)", marginTop: 8 }}>{j.error}</div>}
        <details style={{ marginTop: 8 }}><summary className="sub">普通网页备援（手动下载后选文件）</summary>
          <div className="muted">仅用于有权处理的视频。下列仅为普通网页，不自动调用其 API；Instagram 下载尚未经实际验证。</div>
          <a href="https://cobalt.tools/" target="_blank" rel="noopener noreferrer" className="btn sm">Cobalt 官方网页（非 API）</a>
          {BROWSER_DOWNLOADS.map(p => <a key={p.url} href={p.url} target="_blank" rel="noopener noreferrer" className="btn sm" style={{ margin: "6px 5px 0 0" }}>{p.name}</a>)}
        </details>
      </div>}
      <div className="card">
        <div className="section-title" style={{ marginTop: 0 }}>字幕高亮色</div>
        <div className="swatches">{Object.entries(PALETTES).map(([k, p]) => <button key={k} className={`swatch ${j.palette === k ? "on" : ""}`} style={{ background: p.accent }} aria-label={p.name} onClick={() => patch(id, { palette: k, needVideo: !!j.out, needCover: true })} />)}</div>
        <div className="section-title">封面样式</div>
        <div className="seg">{COVER_STYLES.map((c) => <button key={c.id} className={j.coverStyle === c.id ? "on" : ""} onClick={() => patch(id, { coverStyle: c.id, needCover: true })}>{c.name}</button>)}</div>
      </div>

      {(!hasAI || !audioOk) && <div className="hint">还差一步：到「设置」添加 {hasAI ? "" : IN_CLAUDE ? "打开「用我的 Claude 会员」" : "Gemini、GPT 或 Claude 的 API Key"}{!hasAI && !audioOk ? "，" : ""}{audioOk ? "" : "听写用的 Gemini 或 OpenAI Key（或改成手机本地听写）"}。</div>}
      <button className="btn primary big" disabled={(!j.src && !canDownload) || working || !!busy} onClick={() => start().catch(errToast)}>{j.status === "queued" || j.status === "running" ? "制作中…" : j.edit ? "重新制作" : !j.src ? "一键下载并制作" : "开始制作"}</button>
      <div className="muted" style={{ textAlign: "center", marginTop: 8 }}>听写和 AI 写字幕约 1–2 分钟，然后导出成片（要保持屏幕亮着）。</div>
    </Sheet>
  );
}
