import {test} from "node:test";import assert from "node:assert/strict";import {previewSource} from "../src/lib/preview.ts";
test("YouTube Shorts, canonical watch, share links and live previews",()=>{
 for(const u of ["https://youtube.com/shorts/ClpqYlmFdis?si=abc","https://www.youtube.com/watch?v=ClpqYlmFdis","https://youtu.be/ClpqYlmFdis","https://www.youtube.com/live/ClpqYlmFdis"]){
  const a=previewSource(u);assert.equal(a.kind,"youtube");assert.equal(a.id,"ClpqYlmFdis");assert.equal(a.embed,"https://www.youtube-nocookie.com/embed/ClpqYlmFdis?playsinline=1&rel=0&autoplay=0");
 }
});
test("Instagram Reel & post use isolated official player",()=>{
 const a=previewSource("https://www.instagram.com/reel/DgZnKAJyWy6/?igsh=abc");assert.equal(a.kind,"instagram");assert.equal(a.embed,"https://www.instagram.com/reel/DgZnKAJyWy6/embed/");assert.equal(previewSource("https://instagram.com/p/abcdefghijk/").kind,"instagram");
});
test("reject lookalike domains, credentials, non-media URLs and malformed IDs",()=>{
 for(const u of ["https://youtube.com.evil.example/watch?v=ClpqYlmFdis","https://www.instagram.com.evil.example/reel/DgZnKAJyWy6/","https://www.instagram.com/woogon_y/","https://www.youtube.com/@shortbox","http://youtu.be/ClpqYlmFdis","javascript:alert(1)","https://user:pass@www.youtube.com/watch?v=ClpqYlmFdis","https://www.youtube.com/watch?v=bad","https://youtube.com:8443/watch?v=ClpqYlmFdis"])assert.equal(previewSource(u),null,u);
});
