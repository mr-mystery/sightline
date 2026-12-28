// Directions are in the subject's coordinates. Inference receives the original,
// unmirrored frame. Only the display and the horizontal signs are mirrored.
export const safeZones=['screen','ahead','paper','calculator']
export const zoneNames={
  screen:'Screen',ahead:'Straight ahead',paper:'Paper zone',calculator:'Calculator',
  left:'Left',right:'Right',up:'Up',down:'Down',upLeft:'Upper left',upRight:'Upper right',
  downLeft:'Lower left',downRight:'Lower right',unknown:'Uncertain',lip:'Lip motion'
}
export const sectors=['right','downRight','down','downLeft','left','upLeft','up','upRight']
export const direction=z=>z==='paper'||z==='calculator'?2:sectors.indexOf(z)
export const median=values=>{
  const a=[...values].sort((x,y)=>x-y)
  return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:0
}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
const centroid=rows=>rows[0].map((_,i)=>median(rows.map(r=>r[i])))
const degrees=180/Math.PI
const angular=(x,y)=>sectors[(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8]
export function measure({count,xy,mat,blink},aspect){
  if(count!==1)return {reason:count?'Multiple faces':'No face detected'}
  if(xy.length<956||mat?.length!==16)return {reason:'Missing landmarks'}
  const x=i=>xy[2*i]*aspect,y=i=>xy[2*i+1]
  const width=Math.abs(x(454)-x(234))
  const h=y(152)-y(10)
  if([10,152,234,454].some(i=>x(i)<.005||x(i)>aspect-.005||y(i)<.005||y(i)>.995))
    return {reason:'Center your face'}
  if(width<.19||h<.24)return {reason:'Move closer'}
  function eye(l,r,top,bottom,iris){
    const dx=x(r)-x(l),dy=y(r)-y(l),w=dx*dx+dy*dy
    const ix=x(iris)-(x(r)+x(l))/2,iy=y(iris)-(y(bottom)+y(top))/2
    return [-(ix*dx+iy*dy)/w, (iy*dx-ix*dy)/w,(y(bottom)-y(top))/Math.sqrt(w)]
  }
  const a=eye(33,133,159,145,468), b=eye(362,263,386,374,473)
  if(blink>.68||Math.min(a[2],b[2])<.085)return {reason:'Blink or eyes obscured'}
  if(Math.abs(a[0]-b[0])>.21||Math.abs(a[1]-b[1])>.12)return {reason:'Eye estimates disagree'}
  const yaw=-Math.atan2(mat[8],mat[10])*degrees, pitch=-Math.atan2(mat[9],mat[10])*degrees
  // Scale independent features for prototype distance, not a predicted screen coordinate.
  const vector=[yaw/15,pitch/15,(a[0]+b[0])/.23,(a[1]+b[1])/.15]
  const mouth=Math.hypot(y(14)-y(13),x(14)-x(13))/Math.abs(x(291)-x(61))
  if(!vector.every(Number.isFinite)||!Number.isFinite(mouth)||Math.abs(yaw)>58||Math.abs(pitch)>50)
    return {reason:'Face angle out of range'}
  return {vector,mouth}
}
export const targets=[
  ['center','Look at the center dot',50,50],
  ['tl','Follow the dot',7,9],['tr','Follow the dot',93,9],
  ['br','Follow the dot',93,91],['bl','Follow the dot',7,91],
  ['ahead','Look straight ahead at camera height'],
  ['paper','Look down at your scratch paper'],
  ['calculator','Look at your calculator'],
  ['left','Look just past the left edge'],
  ['right','Look just past the right edge'],
  ['up','Look above the top of the screen'],
  ['check','Return to the center dot',50,50]
]
export function sampleCenter(rows){
  const v=centroid(rows)
  const spread=median(rows.map(r=>distance(v,r)))
  return {v,spread}
}
export function calibrate(samples){
  const origin=samples.center.v
  const screen=['center','tl','tr','bl','br'].map(k=>samples[k].v)
  const safe=screen.map(v=>({v,z:'screen'}))
  for(const z of safeZones.slice(1))if(samples[z])safe.push({v:samples[z].v,z})
  const noise=median(Object.values(samples).map(s=>s.spread))
  const margin=Math.max(.12,Math.min(.36,noise*1.7))
  const blocked=[],outside=[]
  for(const z of ['left','right','up']){
    const v=samples[z].v
    const separation=Math.min(...safe.map(q=>distance(v,q.v)))
    const others=['left','right','up'].filter(q=>q!==z).map(q=>distance(v,samples[q].v))
    if(Math.min(separation,...others)<Math.max(.39,margin*2.5)||samples[z].spread>.42)blocked.push(z)
    else outside.push({z,v})
  }
  const drift=distance(origin,samples.check.v)
  return {origin,safe,outside,margin,blocked,drift,valid:drift<.86&&noise<.4,noise}
}

export function classify(v,profile){
  const origin=profile?.origin||[0,.25,0,0]
  const [hx,hy,ex,ey]=v.map((x,i)=>x-origin[i])
  const head=Math.hypot(hx,hy)<.43?'screen':angular(hx,hy)
  const eyes=Math.hypot(ex,ey)<.38?'screen':angular(ex,ey)
  const info={head,eyes,yaw:hx*15,pitch:hy*15}
  const result=(z,reason='')=>({...info,z,reason})
  const x=hx+ex*.72,y=hy+ey*.65
  if(!profile)return result(Math.hypot(x,y)<.8?'screen':angular(x,y),'Preview only')
  const {safe,outside,margin}=profile
  const nearest=list=>list.map(q=>({...q,d:distance(v,q.v)})).sort((p,q)=>p.d-q.d)[0]
  const permitted=nearest(safe)
  const candidate=nearest(outside)
  const safeRadius=Math.max(.38,margin*1.9)
  if(permitted.d<safeRadius || (permitted.d<.78 && (!candidate||permitted.d+margin<candidate.d)))
    return result(permitted.z)
  if(hx*ex<-.63||hy*ey<-.70)return result('unknown','Head and eyes disagree')
  const sector=angular(x,y)
  if(y>.68 && sector==='down')return result('down','Outside the desk calibration')
  if(!candidate||candidate.d+margin>=permitted.d)return result('unknown','Overlapping zones')
  if(outside.some(q=>q.z!==candidate.z&&distance(v,q.v)-candidate.d<margin))
    return result('unknown','Between directions')
  // Only count downward diagonals if they also match a distinct calibrated side,
  // with extra clearance from the work surface.
  if(candidate.d>Math.max(1.15, distance(candidate.v,origin)*1.7))return result('unknown','Beyond calibration')
  if(candidate.z!=='up' && y>.63 && sector.startsWith('down')){
    if(permitted.d<candidate.d+2*margin+.15)return result('unknown','Near the desk zone')
    return result(candidate.z==='left'?'downLeft':'downRight')
  }
  if(candidate.z!=='up' && y<-.66 && sector.startsWith('up'))
    return result(candidate.z==='left'?'upLeft':'upRight')
  return result(candidate.z)
}
export class Tracker{
  reset(){this.last=null;this.lips=[];this.smooth=null}
  constructor(){this.reset()}
  update(input,time,profile){
    if(!input.vector){
      this.reset()
      return {z:'unknown',reason:input.reason,lip:false}
    }
    if(this.last!==null&&time-this.last>.45)this.reset()
    const gain=this.last===null?1:1-Math.exp(-(time-this.last)/.10)
    this.last=time
    this.smooth=input.vector.map((x,i)=>this.smooth?this.smooth[i]+gain*(x-this.smooth[i]):x)
    this.lips.push([time,input.mouth])
    this.lips=this.lips.filter(([t])=>t>=time-.85)
    const values=this.lips.map(r=>r[1])
    let sum=0
    for(let i=1;i<values.length;i++)sum+=Math.abs(values[i]-values[i-1])
    const lip=values.length>=4&&sum>.17&&Math.max(...values)-Math.min(...values)>.065
    return {...classify(this.smooth,profile),lip,mouth:input.mouth}
  }
}
