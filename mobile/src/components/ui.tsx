import { useEffect, useState, type ReactNode } from "react";
import { create } from "zustand";
import { X } from "lucide-react";
import { blobUrl } from "../lib/db";

// ---------- 提示 ----------
type Toast = { id: number; text: string; kind: "ok" | "err" | "info" };
export const useToast = create<{ list: Toast[]; push: (text: string, kind?: Toast["kind"]) => void }>((set) => ({
  list: [],
  push: (text, kind = "info") => { const id = Date.now() + Math.random(); set((s) => ({ list: [...s.list, { id, text, kind }] })); setTimeout(() => set((s) => ({ list: s.list.filter((t) => t.id !== id) })), kind === "err" ? 6000 : 2800); },
}));
export const toast = (t: string, k?: Toast["kind"]) => useToast.getState().push(t, k);
export const errToast = (e: unknown) => toast(String((e as Error)?.message || e), "err");
export function Toaster() {
  const list = useToast((s) => s.list);
  return <div className="toasts">{list.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>;
}

// ---------- 底部弹层 ----------
export function Sheet({ open, onClose, title, children, full, right }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; full?: boolean; right?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className={`sheet ${full ? "full" : ""}`} onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20} /></button>
          <div className="sheet-title">{title}</div>
          <div className="sheet-right">{right}</div>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map((o) => <button key={o.id} className={o.id === value ? "on" : ""} onClick={() => onChange(o.id)}>{o.label}</button>)}</div>;
}

export function Bar({ value }: { value: number }) {
  return <div className="bar"><div style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} /></div>;
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return <div className="empty">{icon}<div className="empty-title">{title}</div>{children && <div className="empty-sub">{children}</div>}</div>;
}

export function useBlobUrl(key?: string, ver?: unknown) {
  const [u, setU] = useState("");
  useEffect(() => { let on = true; blobUrl(key).then((x) => on && setU(x)); return () => { on = false; }; }, [key, ver]);
  return u;
}

export function Busy({ on, children, className = "btn", onClick, disabled, ...rest }: { on?: boolean; children: ReactNode; className?: string; onClick?: () => void; disabled?: boolean; [k: string]: any }) {
  return <button className={className} onClick={onClick} disabled={disabled || on} {...rest}>{on ? <span className="spin" /> : null}{children}</button>;
}

// 异步按钮：自动转圈 + 报错
export function useAsync() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (name: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(name);
    try { await fn(); } catch (e) { errToast(e); } finally { setBusy(null); }
  };
  return { busy, run };
}

// 确认框：不用浏览器自带的 confirm()（在 Claude 里会被拦掉）
const useConfirm = create<{ q: { text: string; ok: string; res: (v: boolean) => void } | null }>(() => ({ q: null }));
export const askConfirm = (text: string, ok = "确定") => new Promise<boolean>((res) => useConfirm.setState({ q: { text, ok, res } }));
export function ConfirmHost() {
  const q = useConfirm((s) => s.q);
  if (!q) return null;
  const done = (v: boolean) => { useConfirm.setState({ q: null }); q.res(v); };
  return (
    <div className="modal-bg" onClick={() => done(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog">
        <div style={{ marginBottom: 16, lineHeight: 1.5 }}>{q.text}</div>
        <div className="btns"><button className="btn" onClick={() => done(false)}>取消</button><button className="btn primary" onClick={() => done(true)}>{q.ok}</button></div>
      </div>
    </div>
  );
}
