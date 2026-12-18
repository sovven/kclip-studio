import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useTpl } from "../lib/tpl";
import { useNav } from "../lib/nav";
import { Empty, askConfirm } from "../components/ui";

export default function Template() {
  const list = useTpl((s) => s.list);
  const remove = useTpl((s) => s.remove);
  const nav = useNav();
  return (
    <>
      <div className="top"><h1>模板</h1><button className="btn primary sm" onClick={() => nav.open({ kind: "tplNew" })}><Plus size={16} />新建</button></div>
      <div className="card">
        <h3>韩语快问快答</h3>
        <div className="sub">输入几个词或一个主题，AI 填韩语、中文和文案，可以联网校对；配图用 AI 画、相册或图库；自动排好时间线，一键导出竖屏视频和封面。</div>
      </div>
      {list.length === 0 ? <Empty icon={<Sparkles size={36} />} title="还没有工程">点右上角「新建」做第一条。</Empty> : (
        <div className="list">
          {list.map((p) => (
            <div key={p.id} className="job" onClick={() => nav.open({ kind: "tpl", id: p.id })}>
              <div className="grow">
                <div className="job-t">{p.title?.[1] || p.name}</div>
                <div className="muted">{p.status === "building" ? <><span className="spin" style={{ width: 10, height: 10 }} /> {p.stage}</> : p.status === "failed" ? <span style={{ color: "var(--danger)" }}>{p.error}</span> : `${p.items.length} 个词 · ${new Date(p.updatedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}${p.jobId ? " · 已导出" : ""}`}</div>
              </div>
              <button className="icon-btn" aria-label="删除" onClick={async (e) => { e.stopPropagation(); if (await askConfirm("删除这个工程？（已导出的作品不受影响）", "删除")) remove(p.id); }}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
