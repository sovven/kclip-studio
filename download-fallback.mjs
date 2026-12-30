// Optional, explicitly authorised fallback Cobalt APIs. No default public
// instance, cookie extraction, CAPTCHA solving, browser disguises or proxy rotation.
import { createWriteStream, existsSync, rmSync, renameSync, statSync } from 'node:fs';
import { Transform, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { normalizeVideoUrl } from './media-source.mjs';

export const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
const PROVIDER_TIMEOUT = 180_000;
const ERROR_LIMIT = 64 * 1024;

export function isYoutubeVideo(url) {
  try { return /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(normalizeVideoUrl(url)); }
  catch { return false; }
}

export function canTryAlternate(error) {
  const msg = String(error?.message || error || '');
  // Explicit access/DRM restrictions are not a reason to seek a workaround.
  return !/private|members.only|premium.only|sign[ ._-]?in|login[ ._-]?required|age[ ._-]?restrict|not available in your country|geo[ ._-]?restrict|copyright|DRM|captcha|bot[ ._-]?(detection|check|challenge)|not a bot|已取消|AbortError|需要登录|验证码/i.test(msg);
}

export function readProviders(raw = process.env.KCLIP_MEDIA_PROVIDERS || '') {
  if (!raw) return [];
  let items;
  try { items = JSON.parse(raw); } catch { throw Error('KCLIP_MEDIA_PROVIDERS 需要 JSON 数组'); }
  if (!Array.isArray(items) || items.length > 5) throw Error('备用 API 最多配置 5 个');
  return items.map((item, i) => {
    if (!item || item.authorized !== true || item.type !== 'cobalt') throw Error(`备用 API ${i + 1} 未明确授权或类型不支持`);
    const url = new URL(item.url);
    if (url.username || url.password || url.hash || url.search || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) throw Error('备用 API 必须使用 HTTPS，或本机 HTTP');
    const keyEnv = item.apiKeyEnv;
    if (keyEnv && (typeof keyEnv !== 'string' || !/^KCLIP_PROVIDER_[A-Z0-9_]+$/.test(keyEnv))) throw Error('备用 API Key 必须使用专用 KCLIP_PROVIDER_ 环境变量');
    return { label: String(item.label || `备用渠道 ${i+1}`).slice(0,40), url: url.href, origin: url.origin, apiKey: keyEnv ? process.env[keyEnv] || '' : '', keyEnv, needsKey: !!keyEnv };
  });
}

export function byteLimiter(max = MAX_VIDEO_BYTES) {
  let size = 0;
  return new Transform({
    transform(chunk, _enc, cb) {
      size += chunk.length;
      cb(size > max ? Error('原片超过 512 MB 上限') : null, chunk);
    }
  });
}

export async function validateVideo(file, probe) {
  if (!existsSync(file)) throw Error('没有下载到原片');
  const size = statSync(file).size;
  if (!size || size > MAX_VIDEO_BYTES) throw Error('原片为空或超过 512 MB 上限');
  const result = await probe(file);
  const streams = result.streams || [];
  const duration = Number(result.format?.duration || streams.find(s => s.codec_type === 'video')?.duration);
  const formats = String(result.format?.format_name || '').split(',');
  if (!formats.includes('mp4') || !streams.some(s => s.codec_type === 'video' && s.width > 0 && s.height > 0 && !s.disposition?.attached_pic) || !streams.some(s => s.codec_type === 'audio') || !Number.isFinite(duration) || duration <= 0 || duration > 600) throw Error('原片必须是含画面和声音、时长不超过 10 分钟的有效 MP4');
  return { size, duration };
}

async function smallJson(response) {
  if (!response.body) throw Error('备用 API 没有返回内容');
  let bytes = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > ERROR_LIMIT) throw Error('备用 API 返回内容异常');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function fetchProviderVideo(provider, url, dest, { signal, fetcher = fetch, probe }) {
  if (!isYoutubeVideo(url)) throw Error('备用 API 仅支持普通 YouTube 视频链接');
  if (provider.needsKey && !provider.apiKey) throw Error('备用 API 授权 Key 未配置');
  const timeout = AbortSignal.timeout(PROVIDER_TIMEOUT);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const headers = { 'Content-Type':'application/json', Accept:'application/json' };
  if (provider.apiKey) headers.Authorization = `Api-Key ${provider.apiKey}`;
  const partial = dest + '.provider-partial';
  try {
    const response = await fetcher(provider.url, { method:'POST', headers, redirect:'error', signal:combined, body:JSON.stringify({ url:normalizeVideoUrl(url), videoQuality:'1080', youtubeVideoCodec:'h264', youtubeVideoContainer:'mp4', downloadMode:'auto', alwaysProxy:true, localProcessing:'disabled' }) });
    let info;
    try { info = await smallJson(response); }
    catch { throw Error(`备用 API HTTP ${response.status} 未返回有效响应`); }
    // Use only a short machine-readable code to detect explicit platform
    // restrictions. Never print arbitrary response bodies or returned URLs.
    const code = String(info?.error?.code || '').replace(/[^a-zA-Z0-9_.-]/g,'').slice(0,120);
    if (code && !canTryAlternate(code)) throw Error(`备用 API 指出明确访问限制（${code}）`);
    if (!response.ok || info.status === 'error') throw Error(`备用 API 无法提供该视频（HTTP ${response.status}）`);
    // Deliberately support only a same-origin tunnel. No arbitrary URL fetches,
    // redirects to LAN/metadata hosts, pickers or third-party credential forwarding.
    if (info.status !== 'tunnel') throw Error('备用 API 未返回可验证的同源下载流');
    const media = new URL(info.url);
    if (media.origin !== provider.origin || media.username || media.password) throw Error('备用 API 返回了非同源地址，已拒绝');
    const result = await fetcher(media, { redirect:'error', signal:combined });
    if (!result.ok) { await result.body?.cancel(); throw Error(`备用下载 HTTP ${result.status}`); }
    const mime = (result.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!['video/mp4','application/octet-stream'].includes(mime) || !result.body) { await result.body?.cancel(); throw Error('备用 API 没有返回 MP4 文件'); }
    if (Number(result.headers.get('content-length')) > MAX_VIDEO_BYTES) { await result.body.cancel(); throw Error('原片超过 512 MB 上限'); }
    await pipeline(Readable.fromWeb(result.body), byteLimiter(), createWriteStream(partial, { flags:'wx' }), { signal:combined });
    const metadata = await validateVideo(partial, probe);
    renameSync(partial, dest);
    return metadata;
  } finally { rmSync(partial,{force:true}); }
}

export async function recoverSource({ url, dest, originalError, providers, signal, probe, fetcher, onAttempt = () => {} }) {
  if (!canTryAlternate(originalError) || !isYoutubeVideo(url)) throw originalError;
  if (!providers.length) throw originalError;
  for (const provider of providers) {
    signal?.throwIfAborted();
    onAttempt(provider.label);
    try {
      const metadata = await fetchProviderVideo(provider,url,dest,{signal,probe,fetcher});
      return { ...metadata, provider: provider.label };
    } catch (e) {
      signal?.throwIfAborted();
      if (!canTryAlternate(e)) throw e;
    }
  }
  throw Error('主下载器和已授权备用渠道均未取得可验证原片；可导入你有权使用的本地 MP4，继续同一条制作任务。');
}
