import { useMemo } from "react";
import { DndContext, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Play, Square, RotateCcw, Trash2, BookOpen, ChevronRight, Film } from "lucide-react";
import { enqueue, newJob, stopJob, useJobs, type Job } from "../lib/jobs";
import { useNav } from "../lib/nav";
import { ranked, useLessons } from "../lib/lessons";
import { unlockAudio } from "../lib/media";
import { Bar, Empty, askConfirm } from "../components/ui";

const label: Record<Job["status"], [string, string]> = { draft: ["待开始", ""], queued: ["排队", "run"], running: ["制作中", "run"], done: ["做好了", "ok"], failed: ["出错", "err"], stopped: ["已停止", ""] };

export default function Studio() {
  const jobs = useJobs((s) => s.jobs);
  const reorder = useJobs((s) => s.reorder);
  const nav = useNav();
  const rules = useLessons((s) => s.rules);
  const active = useMemo(() => jobs.filter((j) => j.kind === "clip" && j.status !== "done").sort((a, b) => a.order - b.order), [jobs]);
  const recent = useMemo(() => jobs.filter((j) => j.status === "done").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3), [jobs]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = active.map((j) => j.id);
    reorder(arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id))));
  };
  const create = () => { const j = newJob({}); useJobs.getState().add(j); nav.open({ kind: "new", id: j.id }); };
  const startAll = async () => { await unlockAudio(); active.filter((j) => j.src && (j.status === "draft" || j.status === "stopped" || j.status === "failed")).forEach((j) => enqueue(j.id)); };

  return (
    <>
      <div className="top"><h1>制作</h1><button className="btn primary sm" onClick={create}><Plus size={16} />新建</button></div>
      <div className="hint">用公开链接（已配置授权下载 API）或手机里的视频做双语字幕成片：获取原片 → AI 听写、翻译、写标题和文案 → 自动出成片和 3:4 封面。导出时要保持屏幕亮着、停在这个页面。</div>
      {active.length === 0 ? (
        <Empty icon={<Film size={36} />} title="没有正在做的视频">点右上角「新建」，或者去「发现」挑一条。</Empty>
      ) : (
        <>
          <div className="row" style={{ margin: "0 2px 8px" }}><div className="grow sub">按住拖动可以调整顺序，从上往下一条条做</div>{active.some((j) => j.src && ["draft", "stopped", "failed"].includes(j.status)) && <button className="btn sm" onClick={startAll}><Play size={14} />全部开始</button>}</div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={active.map((j) => j.id)} strategy={verticalListSortingStrategy}>
              {active.map((j) => <Row key={j.id} j={j} />)}
            </SortableContext>
          </DndContext>
        </>
      )}
      {recent.length > 0 && (<>
        <div className="section-title">刚做好</div>
        {recent.map((j) => (
          <button key={j.id} className="job" style={{ width: "100%", border: 0, textAlign: "left" }} onClick={() => nav.open({ kind: "job", id: j.id })}>
            <div className="thumb" style={{ backgroundImage: j.thumb ? `url(${j.thumb})` : undefined }} />
            <div className="grow"><div className="ellipsis" style={{ fontWeight: 600 }}>{j.zhTitle || j.title}</div><div className="muted">{j.needVideo ? "改过，要重新导出" : "可以保存和分享"}</div></div>
            <ChevronRight size={18} color="var(--muted)" />
          </button>
        ))}
      </>)}
      <div className="section-title"><BookOpen size={14} />最近学到</div>
      <button className="card" style={{ width: "100%", border: 0, textAlign: "left" }} onClick={() => nav.open({ kind: "lessons" })}>
        {rules.length ? ranked(rules).slice(0, 3).map((r) => <div key={r.id} className="small" style={{ padding: "3px 0" }}>· {r.rule}</div>) : <div className="sub">还没有。你提修改意见、在对话里同意方案、亲手改文案时，它会自己判断值不值得记住，以后做视频都遵守。</div>}
        <div className="muted" style={{ marginTop: 6 }}>经验本 · {rules.length} 条 ›</div>
      </button>
    </>
  );
}

function Row({ j }: { j: Job }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: j.id });
  const nav = useNav();
  const remove = useJobs((s) => s.remove);
  const [text, cls] = label[j.status];
  const open = () => nav.open(j.status === "draft" && !j.edit ? { kind: "new", id: j.id } : j.edit || j.status === "running" ? { kind: "job", id: j.id } : { kind: "new", id: j.id });
  return (
    <div ref={setNodeRef} className="job" style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1, zIndex: isDragging ? 3 : undefined, position: "relative" }}>
      <span className="drag" {...attributes} {...listeners}><GripVertical size={18} /></span>
      <div className="thumb" onClick={open} style={{ backgroundImage: j.thumb ? `url(${j.thumb})` : undefined }} />
      <div className="grow" onClick={open}>
        <div className="row" style={{ gap: 6 }}><span className={`badge ${cls}`}>{text}</span><span className="ellipsis" style={{ fontWeight: 600 }}>{j.zhTitle || j.title || "未命名"}</span></div>
        <div className="muted clamp2" style={{ margin: "4px 0" }}>{j.status === "failed" ? j.error : j.src || j.status === "running" || j.status === "queued" ? j.stage : "还没选视频"}</div>
        {(j.status === "running" || j.status === "queued") && <Bar value={j.progress} />}
      </div>
      <div className="row" style={{ gap: 4, flexDirection: "column" }}>
        {j.status === "running" || j.status === "queued" ? <button className="icon-btn" aria-label="停止" onClick={() => stopJob(j.id)}><Square size={15} /></button>
          : j.src ? <button className="icon-btn" aria-label={j.status === "draft" ? "开始" : "重试"} onClick={async () => { await unlockAudio(); enqueue(j.id); }}>{j.status === "draft" ? <Play size={15} /> : <RotateCcw size={15} />}</button> : null}
        {j.status !== "running" && <button className="icon-btn" aria-label="删除" onClick={async () => (await askConfirm("删除这条？", "删除")) && remove(j.id)}><Trash2 size={15} /></button>}
      </div>
    </div>
  );
}
