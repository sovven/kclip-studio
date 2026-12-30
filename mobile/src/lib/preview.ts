// 官方播放器地址白名单：只解析视频、Reel；从不把原链接当 iframe src。
export type PreviewSource={kind:"youtube"|"instagram";id:string;original:string;embed:string};
export function previewSource(raw:string):PreviewSource|null{
 try{
 const u=new URL(raw.trim());if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
 const h=u.hostname.toLowerCase(),p=u.pathname.split("/").filter(Boolean);
 let id="";
 if(h==="youtu.be"&&p.length===1)id=p[0];
 else if(["youtube.com","www.youtube.com","m.youtube.com","www.youtube-nocookie.com"].includes(h)){
  if(u.pathname==="/watch")id=u.searchParams.get("v")||"";
  else if(p.length===2&&["shorts","embed","live"].includes(p[0]))id=p[1];
 }
 if(/^[A-Za-z0-9_-]{11}$/.test(id)){
  return {kind:"youtube",id,original:"https://www.youtube.com/watch?v="+id,embed:"https://www.youtube-nocookie.com/embed/"+id+"?playsinline=1&rel=0&autoplay=0"};
 }
 if(["instagram.com","www.instagram.com"].includes(h)&&p.length===2&&["reel","p","tv"].includes(p[0])&&/^[A-Za-z0-9_-]{8,20}$/.test(p[1])){
  const original="https://www.instagram.com/"+p[0]+"/"+p[1]+"/";
  return {kind:"instagram",id:p[1],original,embed:original+"embed/"};
 }
 return null;
 }catch{return null}
}
