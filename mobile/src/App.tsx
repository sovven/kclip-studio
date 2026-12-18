import { useEffect, useState } from "react";
import { create } from "zustand";
import { Compass, Clapperboard, LayoutGrid, Sparkles, Settings as Cog, Play } from "lucide-react";
import { Toaster, ConfirmHost } from "./components/ui";
import { useNav, type Tab } from "./lib/nav";
import { useJobs, setExportGate } from "./lib/jobs";
import { useTpl } from "./lib/tpl";
import { useSettings } from "./lib/settings";
import { audioCtx, unlockAudio } from "./lib/media";
import { persistStorage } from "./lib/db";
import Discover from "./pages/Discover";
import Studio from "./pages/Studio";
import Library from "./pages/Library";
import Template from "./pages/Template";
import Settings from "./pages/Settings";
import JobDetail from "./pages/JobDetail";
import NewJob from "./pages/NewJob";
import TplEditor from "./pages/TplEditor";
import TplNew from "./pages/TplNew";
import Lessons from "./pages/Lessons";

// 导出前要页面在前台、声音已解锁（iPhone 要求用户点一下）
const useGate = create<{ waiting: (() => void) | null }>(() => ({ waiting: null }));
setExportGate(async () => {
  if (audioCtx().state === "running" && document.visibilityState === "visible") return;
  await new Promise<void>((res) => useGate.setState({ waiting: res }));
});

const TABS: { id: Tab; label: string; icon: typeof Compass }[] = [
  { id: "discover", label: "发现", icon: Compass },
  { id: "studio", label: "制作", icon: Clapperboard },
  { id: "library", label: "作品", icon: LayoutGrid },
  { id: "template", label: "模板", icon: Sparkles },
  { id: "settings", label: "设置", icon: Cog },
];

export default function App() {
  const { tab, layers, go } = useNav();
  const loadJobs = useJobs((s) => s.load);
  const loadTpl = useTpl((s) => s.load);
  const active = useJobs((s) => s.jobs.filter((j) => j.status === "running" || j.status === "queued").length);
  const theme = useSettings((s) => s.theme);
  const waiting = useGate((s) => s.waiting);
  const [dark, setDark] = useState(false);
  useEffect(() => { loadJobs(); loadTpl(); persistStorage(); }, [loadJobs, loadTpl]);
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setDark(theme === "dark" || (theme === "system" && mq.matches));
    f(); mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [theme]);
  useEffect(() => { document.documentElement.classList.toggle("dark", dark); document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#000000" : "#f5f5f7"); }, [dark]);
  // 有作品在做时，离开页面前提醒
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (useJobs.getState().running) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, []);
  // 每次点屏幕都顺手解锁声音（iPhone 切回来后需要）
  useEffect(() => {
    const f = () => { if (audioCtx().state !== "running") unlockAudio(); };
    window.addEventListener("pointerdown", f);
    return () => window.removeEventListener("pointerdown", f);
  }, []);

  const top = layers[layers.length - 1];
  return (
    <>
      <div className="app">
        {tab === "discover" && <Discover />}
        {tab === "studio" && <Studio />}
        {tab === "library" && <Library />}
        {tab === "template" && <Template />}
        {tab === "settings" && <Settings />}
      </div>
      {layers.map((l, i) => {
        const key = `${i}-${l.kind}-${"id" in l ? l.id : ""}`;
        const hidden = l !== top;
        return (
          <div key={key} style={hidden ? { display: "none" } : undefined}>
            {l.kind === "job" && <JobDetail id={l.id} />}
            {l.kind === "new" && <NewJob id={l.id} />}
            {l.kind === "tpl" && <TplEditor id={l.id} />}
            {l.kind === "tplNew" && <TplNew />}
            {l.kind === "lessons" && <Lessons />}
          </div>
        );
      })}
      {waiting && (
        <div className="gate" style={{ zIndex: 80 }}>
          <div className="grow small">成片要开始导出了：点右边按钮，然后保持屏幕亮着、停在这个页面，视频多长就要录多久。</div>
          <button className="btn" style={{ background: "var(--accent-ink)", color: "var(--accent)" }} onClick={async () => { await unlockAudio(); const w = useGate.getState().waiting; useGate.setState({ waiting: null }); w?.(); }}><Play size={16} />开始导出</button>
        </div>
      )}
      <nav className="tabs"><div className="tabs-in">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id && !top ? "on" : ""} onClick={() => go(t.id)}>
            <t.icon size={22} strokeWidth={tab === t.id ? 2.4 : 1.8} />
            {t.label}
            {t.id === "studio" && active > 0 && <span className="dot">{active}</span>}
          </button>
        ))}
      </div></nav>
      <ConfirmHost />
      <Toaster />
    </>
  );
}
