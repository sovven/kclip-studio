import {useEffect,useState} from "react";
import {ExternalLink,Play,RefreshCw} from "lucide-react";
import {Sheet} from "./ui";
import {previewSource} from "../lib/preview";
export type PreviewItem={url:string;title:string;description?:string;onMake?:()=>void};
export function MediaPreview({item,onClose}:{item:PreviewItem;onClose:()=>void}){
 const source=previewSource(item.url);
 const [loaded,setLoaded]=useState(false),[timedOut,setTimedOut]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{setLoaded(false);setTimedOut(false);const t=window.setTimeout(()=>setTimedOut(true),10000);return()=>window.clearTimeout(t)},[source?.embed,attempt]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")onClose()};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey)},[onClose]);
 return <Sheet open onClose={onClose} title={source?.kind==="instagram"?"INS 原片预览":"YouTube 原片预览"}>
  <div className="preview-title">{item.title}</div>
  {source?<div className={`media-preview-frame ${source.kind}`}>
    <iframe key={source.embed+attempt} src={source.embed} title={item.title+" · 官方播放器"} allow="encrypted-media; fullscreen; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox allow-forms" onLoad={()=>{setLoaded(true);setTimedOut(false)}} onError={()=>setTimedOut(true)} />
  </div>:<div className="card small">这不是平台支持的单条视频链接。</div>}
  {source&&!loaded&&<div className="preview-status muted">{timedOut?"播放器加载较慢，可重试或打开原站。":"正在载入官方播放器…"}</div>}
  <div className="preview-controls">
    {item.onMake&&<button className="btn primary" onClick={()=>{onClose();item.onMake?.()}}><Play size={16}/>准备制作</button>}
    <button className="btn" onClick={()=>setAttempt(x=>x+1)} disabled={!source}><RefreshCw size={16}/>重试</button>
    {source&&<a className="btn" href={source.original} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>原站备用</a>}
  </div>
  <div className="muted preview-note">在上方点播放，不会自动播放。若作者禁止嵌入、要求登录或网络无法连接，官方播放器可能无法播，使用原站备用即可。</div>
  {item.description&&<div className="small preview-note">{item.description}</div>}
 </Sheet>
}
