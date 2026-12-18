import { useMemo, useState } from "react";
import { LayoutGrid } from "lucide-react";
import { useJobs, type Job } from "../lib/jobs";
import { useNav } from "../lib/nav";
import { Empty, Seg, useBlobUrl } from "../components/ui";

function Tile({ j }: { j: Job }) {
  const cover = useBlobUrl(j.cover?.key, j.cover?.at);
  const nav = useNav();
  return (
    <button className="lib-tile" onClick={() => nav.open({ kind: "job", id: j.id })}>
      <div className="lib-img">{cover ? <img src={cover} alt="" /> : j.thumb ? <img src={j.thumb} alt="" /> : null}{j.needVideo && <span className="badge warn" style={{ position: "absolute", top: 6, left: 6 }}>待重新导出</span>}</div>
      <div className="lib-t">{j.zhTitle || j.title || "未命名"}</div>
      <div className="muted">{j.kind === "tpl" ? "快问快答" : "双语字幕"} · {new Date(j.updatedAt).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })}</div>
    </button>
  );
}

export default function Library() {
  const jobs = useJobs((s) => s.jobs);
  const [f, setF] = useState<"all" | "clip" | "tpl">("all");
  const list = useMemo(() => jobs.filter((j) => (j.status === "done" || j.out) && (f === "all" || j.kind === f)).sort((a, b) => b.updatedAt - a.updatedAt), [jobs, f]);
  return (
    <>
      <div className="top"><h1>作品</h1></div>
      <div style={{ marginBottom: 12 }}><Seg value={f} onChange={setF} options={[{ id: "all", label: "全部" }, { id: "clip", label: "双语字幕" }, { id: "tpl", label: "快问快答" }]} /></div>
      {list.length ? <div className="lib-grid">{list.map((j) => <Tile key={j.id} j={j} />)}</div> : <Empty icon={<LayoutGrid size={36} />} title="还没有作品">做好的视频会放在这里，点开可以保存到相册、复制文案、改字幕。</Empty>}
    </>
  );
}
