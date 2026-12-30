// 设置都存在这台手机的浏览器里（localStorage），不上传任何服务器
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { DownloadProvider } from "./download";
import { IN_CLAUDE } from "./platform";

export type Provider = "gemini" | "openai" | "anthropic";
export type ApiRoute = { id: string; name: string; provider: Provider; baseUrl: string; apiKey: string; model: string; fastModel?: string };
// auto：有 Gemini 用 Gemini 听，否则 OpenAI Whisper，否则手机本地；subs：读画面上已有的字幕
export type TranscribeMode = "auto" | "gemini" | "openai" | "local" | "subs";
export type VoiceMode = "auto" | "gemini" | "openai" | "none";

export const DEFAULT_BASE: Record<Provider, string> = { gemini: "https://generativelanguage.googleapis.com/v1beta", openai: "https://api.openai.com/v1", anthropic: "https://api.anthropic.com" };
export const DEFAULT_MODEL: Record<Provider, string> = { gemini: "gemini-2.5-flash", openai: "gpt-4.1", anthropic: "claude-sonnet-4-5" };
export const DEFAULT_FAST: Record<Provider, string> = { gemini: "gemini-2.5-flash-lite", openai: "gpt-4.1-mini", anthropic: "claude-haiku-4-5" };
export const PROVIDER_NAME: Record<Provider, string> = { gemini: "Google Gemini", openai: "OpenAI GPT / 中转站", anthropic: "Claude API" };
export const KEY_PAGE: Record<Provider, string> = { gemini: "https://aistudio.google.com/apikey", openai: "https://platform.openai.com/api-keys", anthropic: "https://console.anthropic.com/settings/keys" };

type S = {
  routes: ApiRoute[];
  downloadProviders: DownloadProvider[];
  active: string;
  useClaudePlan: boolean; // 只在 Claude 网页版：用会员，不用 Key
  audioKey: string;
  audioBase: string;
  transcribe: TranscribeMode;
  voice: VoiceMode;
  ytKey: string;
  palette: string;
  coverStyle: string;
  theme: "light" | "dark" | "system";
  set: (p: Partial<S>) => void;
  upsertRoute: (r: ApiRoute) => void;
  removeRoute: (id: string) => void;
};

export const useSettings = create<S>()(
  persist(
    (set) => ({
      routes: [],
      downloadProviders: [],
      active: "",
      useClaudePlan: IN_CLAUDE,
      audioKey: "",
      audioBase: DEFAULT_BASE.openai,
      transcribe: IN_CLAUDE ? "subs" : "auto",
      voice: "auto",
      ytKey: "",
      palette: "yellow",
      coverStyle: "band",
      theme: "system",
      set: (p) => set(p),
      upsertRoute: (r) =>
        set((s) => {
          const routes = s.routes.some((x) => x.id === r.id) ? s.routes.map((x) => (x.id === r.id ? r : x)) : [...s.routes, r];
          return { routes, active: s.active && routes.some((x) => x.id === s.active) ? s.active : r.id };
        }),
      removeRoute: (id) => set((s) => { const routes = s.routes.filter((x) => x.id !== id); return { routes, active: s.active === id ? routes[0]?.id || "" : s.active }; }),
    }),
    { name: IN_CLAUDE ? "kclip-settings-claude" : "kclip-settings", version: 2, migrate: (p: any) => ({ ...p, transcribe: p?.transcribe === "openai" || p?.transcribe === "local" ? p.transcribe : "auto", voice: p?.voice === "edge" ? "auto" : p?.voice || "auto" }) },
  ),
);

export const activeRoute = () => { const s = useSettings.getState(); return s.routes.find((r) => r.id === s.active) || s.routes[0]; };
export const hasAI = () => { const s = useSettings.getState(); return (IN_CLAUDE && s.useClaudePlan) || !!activeRoute()?.apiKey; };
// 听写/配音用的 OpenAI Key：单独填的优先，没填就借用 OpenAI 线路的 Key
export const audioCreds = () => {
  const s = useSettings.getState();
  if (s.audioKey) return { key: s.audioKey, base: (s.audioBase || DEFAULT_BASE.openai).replace(/\/+$/, "") };
  const r = s.routes.find((x) => x.provider === "openai" && x.apiKey);
  return r ? { key: r.apiKey, base: (r.baseUrl || DEFAULT_BASE.openai).replace(/\/+$/, "") } : null;
};
