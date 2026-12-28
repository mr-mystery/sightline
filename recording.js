import {Episodes,scoreEvents} from './scoring.js'

const MB=1024*1024
export function recording(settings,rules,onPhoto){
  const tracker=new Episodes()
  return {
    settings:{...settings},rules:{...rules},tracker,frames:[],events:tracker.events,
    duration:0,photos:new Map(),clips:[],notes:new Map(),markers:[],
    bytes:0,lastImage:-1,stills:0,disposed:false,pending:0,full:false,onPhoto
  }
}
// JPEG keyframes share the exact timestamp and landmark data of the analyzed input.
// This avoids audio, seek discrepancies and browser-specific video container behavior.
function encode(s,frame,image,alertTime){
  if(s.disposed||s.full||s.pending>=4||!image||!frame.xy?.length)return
  const still=alertTime!==undefined
  const c=document.createElement('canvas')
  const size=Math.min(image.width,image.height)
  const ctx=c.getContext('2d')
  if(still){
    const X=i=>frame.xy[2*i]*image.width,Y=i=>frame.xy[2*i+1]*image.height
    const d=Math.min(size,1.2*Math.max(Y(152)-Y(10),Math.abs(X(234)-X(454))))
    if(d<10)return
    const x=Math.min(image.width-d,Math.max(0,(X(234)+X(454)-d)/2))
    const y=Math.min(image.height-d,Math.max(0,(Y(10)+Y(152)-d)/2))
    c.width=c.height=192;ctx.drawImage(image,x,y,d,d,0,0,192,192)
  }else{
    c.width=Math.min(544,image.width);c.height=Math.round(image.height*c.width/image.width)
    ctx.drawImage(image,0,0,c.width,c.height)
  }
  s.pending++
  c.toBlob(b=>{
    s.pending--
    if(s.disposed||!b)return
    if(s.bytes+b.size>48*MB){s.full=true;return}
    s.bytes+=b.size
    const url=URL.createObjectURL(b)
    if(still){s.photos.set(alertTime,url);s.onPhoto?.()}
    else frame.url=url
  },'image/jpeg',still ? .84 : .68)
}
export function addFrame(s,frame,image){
  const {t}=frame
  s.frames.push(frame);s.duration=t
  s.tracker.feed(frame)
  const ledger=scoreEvents(s.events,s.rules)
  if(s.settings.video&&image&&t-s.lastImage>=.11&&frame.xy?.length){
    encode(s,frame,image);s.lastImage=t
  }
  if(s.settings.photos&&image&&s.stills<ledger.alerts.length){
    for(const a of ledger.alerts.slice(s.stills))encode(s,frame,image,a.at)
    s.stills=ledger.alerts.length
  }
  return ledger
}
export function frameAt(s,t){
  let l=0,r=s.frames.length-1
  while(l<r){
    const m=Math.ceil((l+r)/2)
    if(s.frames[m].t<=t+.00001)l=m
    else r=m-1
  }
  const f=s.frames[l]
  if(!f||t-f.t>.45||t<f.t-.05)return {t,z:'unknown',reason:'No frame'}
  if(s.settings?.video&&f.xy?.length){
    for(let k=l;k>=0;k--){
      const prior=s.frames[k]
      if(t-prior.t>.21||!prior.xy?.length||f.z!==prior.z)break
      if(prior.url)return prior
    }
  }
  return f
}
export function dispose(s){
  if(!s)return
  s.disposed=true
  for(const f of s.frames)if(f.url)URL.revokeObjectURL(f.url)
  for(const url of s.photos.values())URL.revokeObjectURL(url)
  s.photos.clear();s.notes.clear()
  s.frames.length=s.events.length=0
  s.onPhoto=null;s.tracker=null
}
