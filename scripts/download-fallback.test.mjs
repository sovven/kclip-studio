import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readProviders, recoverSource, validateVideo, canTryAlternate, byteLimiter } from '../download-fallback.mjs';
const source='https://www.youtube.com/watch?v=AbCdEf_1234';
const goodProbe=async()=>({ format:{format_name:'mov,mp4,m4a,3gp,3g2,mj2',duration:'3.5'},streams:[{codec_type:'video',width:1080,height:1920},{codec_type:'audio'}] });
const config=(url,label)=>({type:'cobalt',authorized:true,url,label});
const providers=()=>readProviders(JSON.stringify([config('https://a.test/','A'),config('https://b.test/','B')]));
const tmp=(t)=>{const p=mkdtempSync(path.join(tmpdir(),'kclip-test-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return path.join(p,'original.mp4');};
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{'content-type':'application/json'}});
test('providers are off by default and require explicit authorization',()=>{
 assert.deepEqual(readProviders(''),[]);
 assert.throws(()=>readProviders('[{"type":"cobalt","url":"https://a.test"}]'),/授权/);
 assert.throws(()=>readProviders(JSON.stringify([config('http://a.test/','A')])),/HTTPS/);
 assert.equal(readProviders(JSON.stringify([config('http://127.0.0.1:9000/','local')]))[0].origin,'http://127.0.0.1:9000');
});
test('primary failure recovers through second authorized provider only once',async t=>{
 const dest=tmp(t), calls=[],attempts=[];
 const fetcher=async(url,options)=>{
  calls.push([String(url),options]);
  if(String(url)==='https://a.test/') return json({},503);
  if(String(url)==='https://b.test/') return json({status:'tunnel',url:'https://b.test/tunnel'});
  if(String(url)==='https://b.test/tunnel') return new Response(Uint8Array.from([1,2,3]),{headers:{'content-type':'video/mp4'}});
  throw Error('unexpected');
 };
 const r=await recoverSource({ url:source,dest,originalError:Error('HTTP 403'),providers:providers(),probe:goodProbe,fetcher,onAttempt:x=>attempts.push(x) });
 assert.equal(r.provider,'B'); assert.deepEqual(attempts,['A','B']);assert.equal(calls.length,3);
 assert.equal(calls[1][1].redirect,'error');assert.equal(JSON.parse(calls[1][1].body).url,source);
 assert.equal(calls[2][1].headers,undefined);
 assert.deepEqual([...readFileSync(dest)],[1,2,3]);
 assert.equal(existsSync(dest+'.provider-partial'),false);
});
test('no fallback when a video has explicit access restrictions or CAPTCHA',async t=>{
 const dest=tmp(t);let calls=0;
 for(const msg of ['private video','Please sign in','DRM protected','captcha','已取消']){
 assert.equal(canTryAlternate(Error(msg)),false);
 await assert.rejects(()=>recoverSource({url:source,dest,originalError:Error(msg),providers:providers(),probe:goodProbe,fetcher:()=>{calls++;}}));
 }
 assert.equal(calls,0);
});
test('rejects off-origin URL, invalid MIME and failed validation, leaves no MP4',async t=>{
 const dest=tmp(t);let calls=0;
 const fetcher=async(url)=>{
 calls++;if(String(url)==='https://a.test/')return json({status:'tunnel',url:'http://127.0.0.1:80/private'});
 if(String(url)==='https://b.test/')return json({status:'tunnel',url:'https://b.test/tunnel'});
 if(String(url)==='https://b.test/tunnel')return new Response('<html>',{headers:{'content-type':'text/html'}});
 throw Error('unexpected');
 };
 await assert.rejects(()=>recoverSource({url:source,dest,originalError:Error('403'),providers:providers(),probe:goodProbe,fetcher}),/未取得/);
 assert.equal(calls,3);assert.equal(existsSync(dest),false);
 const invalid=async()=>({streams:[{codec_type:'audio'}],format:{duration:1,format_name:'mp4'}});
 writeFileSync(dest,'x');await assert.rejects(()=>validateVideo(dest,invalid),/有效 MP4/);
});
test('stream byte limit rejects oversized input',async()=>{
 const limiter=byteLimiter(3);
 const received=[];
 limiter.on('data',c=>received.push(c));
 const e=new Promise(resolve=>limiter.on('error',resolve));
 limiter.write(Buffer.alloc(2));limiter.write(Buffer.alloc(2));
 assert.match(String(await e),/上限/);
});
test('provider explicit private-video response stops rather than rotating',async t=>{
 const dest=tmp(t);let calls=0;
 await assert.rejects(()=>recoverSource({url:source,dest,originalError:Error('403'),providers:providers(),probe:goodProbe,fetcher:async()=>{calls++;return json({status:'error',error:{code:'api.youtube.private'}},403);}}),/明确访问限制/);
 assert.equal(calls,1);
});
