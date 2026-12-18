// 页面切换：底部五个标签 + 叠在上面的详情页（支持手机的返回手势）
import { create } from "zustand";

export type Tab = "discover" | "studio" | "library" | "template" | "settings";
export type Layer = { kind: "job"; id: string } | { kind: "new"; id: string } | { kind: "tpl"; id: string } | { kind: "tplNew" } | { kind: "lessons" };
type S = { tab: Tab; layers: Layer[]; go: (t: Tab) => void; open: (l: Layer) => void; back: () => void; replace: (l: Layer) => void };

export const useNav = create<S>()((set, get) => ({
  tab: (localStorage.getItem("kclip-tab") as Tab) || "discover",
  layers: [],
  go: (tab) => { localStorage.setItem("kclip-tab", tab); set({ tab, layers: [] }); },
  open: (l) => { history.pushState({ layer: get().layers.length + 1 }, ""); set((s) => ({ layers: [...s.layers, l] })); },
  back: () => { if (get().layers.length) history.back(); },
  replace: (l) => set((s) => ({ layers: [...s.layers.slice(0, -1), l] })),
}));
window.addEventListener("popstate", () => useNav.setState((s) => ({ layers: s.layers.slice(0, -1) })));
