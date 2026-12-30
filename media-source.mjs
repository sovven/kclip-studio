// Normalise equivalent public video URLs and keep downloader errors actionable.
// No account cookies, proxy, token generators or alternate private client needed.
export function normalizeVideoUrl(value) {
  const url = new URL(String(value).trim());
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('请输入有效的 HTTP(S) 视频链接');
  const host = url.hostname.toLowerCase();
  let id;
  if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0];
  else if (['youtube.com','www.youtube.com','m.youtube.com'].includes(host)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = url.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1];
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? `https://www.youtube.com/watch?v=${id}` : url.href;
}

export function downloaderError(value) {
  const message = String(value?.message || value || '');
  if (/HTTP Error 429|Too Many Requests/i.test(message)) return '视频平台暂时限流（429），请稍后再试；不会自动连续重试。';
  if (/HTTP Error 403|403 Forbidden|unable to download video data.*403/i.test(message)) return '视频平台拒绝下载（403）。先确认已更新官方 yt-dlp 与 JavaScript 依赖（npm run setup:ytdlp），如仍失败，需使用已获授权的本地视频。';
  if (/challenge solver|n challenge solving failed|signature extraction failed|JS runtime/i.test(message)) return 'YouTube 解析依赖不完整，请运行 npm run setup:ytdlp 后重启工作台。';
  if (/Unsupported URL/i.test(message)) return '这个网站的链接还不支持';
  return (message.split('\n').find(l => /ERROR:/i.test(l)) || message.trim() || '检查一下链接').slice(0, 180);
}

export function missingJsRuntimeFlag(error) {
  return /(?:no such option|unrecognized arguments|unknown option).*--js-runtimes/i.test(String(error?.message || error));
}

// Older installed yt-dlp versions may not support the option. Only then retry
// without it; don't turn platform-side HTTP refusals into a retry loop.
export async function runYoutubeMetadata(run, executable, args, options) {
  try { return await run(executable, ['--ignore-config', '--js-runtimes', 'node', ...args], options); }
  catch (error) { if (!missingJsRuntimeFlag(error)) throw error; return run(executable, ['--ignore-config', ...args], options); }
}
