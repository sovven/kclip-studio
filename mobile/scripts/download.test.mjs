import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downloadSource, youtubeLink, providerUrl, setDownloadKey } from '../src/lib/download.ts';
const input = 'https://youtube.com/shorts/ClpqYlmFdis?si=x';
const p = n => ({ id: String(n), url: 'https://test'+n+'.example/', authorized: true });
const mp4 = new Uint8Array([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]);
const tunnel = origin => Response.json({status:'tunnel',url:origin+'video'});
const movie = () => new Response(mp4,{headers:{'content-type':'video/mp4'}});
test('normalizes source and rejects spoofed host',()=>{
  assert.equal(youtubeLink(input),'https://www.youtube.com/watch?v=ClpqYlmFdis');
  assert.equal(youtubeLink('https://evil.test/shorts/ClpqYlmFdis'),null);
  assert.throws(()=>providerUrl('http://api.example/'));
});
test('fallback succeeds and sends key only to own API, never media',async()=>{
  let calls=[], file;
  setDownloadKey('2','unit-test-key');
  await downloadSource(input,[p(1),p(2)],{ fetcher:async(u,o)=>{
    calls.push([u,o]);
    if(u===p(1).url) return Response.json({status:'error',error:{code:'rate-limit'}},{status:429});
    return o.method==='POST'?tunnel(p(2).url):movie();
  },accept:async f=>{file=f}});
  assert.equal(file.type,'video/mp4');
  assert.equal(calls.length,3);
  assert.equal(calls[1][1].headers.Authorization,'Api-Key unit-test-key');
  assert.equal(calls[2][1].headers,undefined);
  assert.equal(calls[2][1].credentials,'omit');
  assert.equal(calls[2][1].redirect,'error');
  setDownloadKey('2','');
});
test('does not follow untrusted tunnel / unauthorised API',async()=>{
  const calls=[];
  await assert.rejects(downloadSource(input,[{...p(0),authorized:false},p(1)],{fetcher:async u=>{calls.push(u);return tunnel('https://external.test/');},accept:async()=>assert.fail()}),/全部授权/);
  assert.deepEqual(calls,[p(1).url]);
});
test('stops immediately on explicit restrictions',async()=>{
  const calls=[];
  await assert.rejects(downloadSource(input,[p(1),p(2)],{fetcher:async u=>{calls.push(u);return Response.json({status:'error',error:{code:'error.youtube.private'}})},accept:async()=>assert.fail()}),/停止/);
  assert.deepEqual(calls,[p(1).url]);
});
test('rejects invalid media and retries decodability failures',async()=>{
  let calls=0, accepted=0;
  await downloadSource(input,[p(1),p(2),p(3)],{fetcher:async(u,o)=>{
    calls++; return o.method==='POST'?tunnel(u):u.includes('test1')?new Response('not a movie'):movie();
  },accept:async()=>{if(++accepted===1)throw new Error('decode error')}});
  assert.equal(calls,6);assert.equal(accepted,2);
});
test('cancel and unconfigured fail cleanly',async()=>{
  const c=new AbortController();c.abort();
  await assert.rejects(downloadSource(input,[p(1)],{signal:c.signal,fetcher:async()=>assert.fail(),accept:async()=>assert.fail()}),{name:'AbortError'});
  await assert.rejects(downloadSource(input,[],{fetcher:async()=>assert.fail(),accept:async()=>assert.fail()}),/还没配置/);
});
test('rejects oversized content before attaching', async()=>{
  await assert.rejects(downloadSource(input,[p(1)],{fetcher:async(u,o)=>o.method==='POST'?tunnel(u):new Response(mp4,{headers:{'content-type':'video/mp4','content-length':String(101*1024*1024)}}),accept:async()=>assert.fail()}),/全部授权/);
});
test('active cancellation prevents fallback', async()=>{
  const c=new AbortController();let count=0;
  await assert.rejects(downloadSource(input,[p(1),p(2)],{signal:c.signal,fetcher:async(u,o)=>{count++;c.abort();o.signal.throwIfAborted();},accept:async()=>assert.fail()}),{name:'AbortError'});
  assert.equal(count,1);
});
