// Public, authorized sources only. Keys are deliberately in memory, not localStorage.
export type DownloadProvider = { id: string; url: string; authorized: true };
const keys = new Map<string, string>();
export const setDownloadKey = (id: string, key: string) => { if (key.trim()) keys.set(id, key.trim()); else keys.delete(id); };
export const hasDownloadKey = (id: string) => keys.has(id);
export const MAX_BYTES = 100 * 1024 * 1024;
export const MAX_PROVIDERS = 5;
export const BROWSER_DOWNLOADS = [
  { name: "Cobalt Canine（已实测网页）", url: "https://cobalt.canine.tools/" },
  { name: "Cobalt Cloudwaddie（已实测网页）", url: "https://cobalt.cloudwaddie.com/" },
  { name: "Cobalt Meowing（本次403）", url: "https://cobalt.meowing.de/" },
  { name: "Cobalt 3kh0（待验证）", url: "https://cobalt.3kh0.net/" },
];

export function youtubeLink(raw: string) {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const h = u.hostname.toLowerCase(), p = u.pathname.split("/").filter(Boolean);
    let id = "";
    if (h === "youtu.be" && p.length === 1) id = p[0];
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(h)) {
      if (u.pathname === "/watch") id = u.searchParams.get("v") || "";
      else if (p.length === 2 && p[0] === "shorts") id = p[1];
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? "https://www.youtube.com/watch?v=" + id : null;
  } catch { return null; }
}

export function providerUrl(raw: string) {
  const u = new URL(raw.trim());
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    throw new Error("下载 API 必须是 HTTPS 地址，不含账号、密码或查询参数");
  return u.href;
}
function stopReason(code: string) {
  return /private|login|sign.?in|captcha|drm|geo.?block|country|region|age.?restrict|protected|forbidden|unauthorized|content.?restrict/i.test(code);
}
class Restricted extends Error {}
type Options = {
  signal?: AbortSignal;
  onAttempt?: (index: number, total: number) => void;
  fetcher?: typeof fetch;
  accept: (file: File) => Promise<void>;
};
export async function downloadSource(raw: string, providers: DownloadProvider[], opts: Options) {
  const url = youtubeLink(raw);
  if (!url) throw new Error("请输入有效的公开 YouTube 或 Shorts 视频链接");
  const valid = providers.filter(p => p.authorized === true).slice(0, MAX_PROVIDERS);
  if (!valid.length) throw new Error("还没配置授权下载 API。请在设置添加，或手动导入已下载视频。");
  const request = opts.fetcher || fetch;
  for (let i = 0; i < valid.length; i++) {
    opts.signal?.throwIfAborted();
    opts.onAttempt?.(i + 1, valid.length);
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    opts.signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 120000);
    try {
      const endpoint = providerUrl(valid[i].url);
      const auth = keys.get(valid[i].id);
      const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
      if (auth) headers.Authorization = "Api-Key " + auth;
      const resp = await request(endpoint, { method: "POST", headers, body: JSON.stringify({ url, videoQuality: "720", youtubeVideoCodec: "h264", youtubeVideoContainer: "mp4", downloadMode: "auto", alwaysProxy: true, localProcessing: "disabled" }), credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer", signal: ctrl.signal });
      // Read only bounded JSON, never include remote error bodies or keys in user-visible logs.
      const json = JSON.parse(new TextDecoder().decode(await bounded(resp, 64 * 1024)));
      if (stopReason(String(json?.error?.code || ""))) throw new Restricted("来源明确限制访问，已停止自动切换下载线路。");
      if (!resp.ok || json.status !== "tunnel" || typeof json.url !== "string") throw new Error("下载 API 未返回可用的代理视频");
      const target = new URL(json.url);
      if (target.origin !== new URL(endpoint).origin || target.protocol !== "https:" || target.username || target.password || target.hash) throw new Error("下载 API 返回了不受信任的外部地址");
      const media = await request(target.href, { credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer", signal: ctrl.signal });
      if (!media.ok) throw new Error("下载失败");
      const type = (media.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (type && type !== "video/mp4" && type !== "application/octet-stream") throw new Error("返回的不是 MP4");
      const bytes = await bounded(media, MAX_BYTES);
      if (bytes.length < 16 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") throw new Error("不是有效的 MP4 文件头");
      opts.signal?.throwIfAborted();
      await opts.accept(new File([bytes], "youtube-" + url.slice(-11) + ".mp4", { type: "video/mp4" }));
      opts.signal?.throwIfAborted();
      return;
    } catch (e) {
      opts.signal?.throwIfAborted();
      if (e instanceof Restricted) throw e;
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", abort);
    }
  }
  throw new Error("已尝试全部授权下载线路，未获得适合手机播放的 MP4。请在制作设置导入原片或检查 API 配置（HTTPS、CORS、额度）。");
}
async function bounded(r: Response, max: number) {
  if (Number(r.headers.get("content-length")) > max || !r.body) { await r.body?.cancel(); throw new Error("文件过大或返回内容为空"); }
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new Error("返回内容超过大小限制"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
