import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeVideoUrl, downloaderError, runYoutubeMetadata } from '../media-source.mjs';
const watch = 'https://www.youtube.com/watch?v=ClpqYlmFdis';
test('equivalent YouTube formats use the same normal watch address',()=>{
  for (const value of ['https://youtube.com/shorts/ClpqYlmFdis?si=foo','https://youtu.be/ClpqYlmFdis?t=4','https://m.youtube.com/watch?v=ClpqYlmFdis&list=extra','https://www.youtube.com/embed/ClpqYlmFdis']) assert.equal(normalizeVideoUrl(value),watch);
  assert.equal(normalizeVideoUrl('https://example.org/shorts/ClpqYlmFdis'),'https://example.org/shorts/ClpqYlmFdis');
  assert.throws(()=>normalizeVideoUrl('file:///etc/passwd'));
  assert.throws(()=>normalizeVideoUrl('https://user:password@example.com/'));
});
test('403 and 429 are actionable, distinct errors',()=>{
  assert.match(downloaderError('HTTP Error 403: Forbidden'), /403/);
  assert.match(downloaderError('HTTP Error 429: Too Many Requests'), /限流/);
});
test('modern runtime enabled; legacy option fallback only',async()=>{
  const args=[];const run=async (exe,a)=>{args.push(a);if(args.length===1)throw Error('no such option: --js-runtimes');return 'ok';};
  assert.equal(await runYoutubeMetadata(run,'yt-dlp',['-J',watch]),'ok');
  assert.deepEqual(args,[['--ignore-config','--js-runtimes','node','-J',watch],['--ignore-config','-J',watch]]);
  let count=0;await assert.rejects(()=>runYoutubeMetadata(async()=>{count++;throw Error('403 Forbidden');},'yt-dlp',['-J',watch]));assert.equal(count,1);
});
