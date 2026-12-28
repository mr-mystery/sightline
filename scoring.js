import {safeZones,zoneNames} from './tracking.js'
export const defaults=Object.freeze({up:4,side:2.5,visits:3,threshold:5})
const sideZones=['left','right','downLeft','downRight']
export const eligible=z=>sideZones.includes(z)||z==='up'
export const emptyLedger=()=>({awards:[],alerts:[]})
export const totalAt=(awards,time)=>awards.reduce((sum,r)=>sum+(r.at<=time+1e-6&&r.at>time-60?r.points:0),0)
export const visibleEpisode=e=>e.z!=='screen'&&(e.z!=='unknown'||e.end-e.start>=.65)
export class Episodes{
  constructor(){
    this.events=[]
    this.last=-1
    this.visit=0
    this.armed=true
    this.safeAt=null
  }
  feed({t,z,lip,q}){
    // Missing time cannot complete a hold or count as a return.
    if(t<=this.last)return
    if(this.last>=0&&t-this.last>.45){
      this.events.push({z:'unknown',start:this.last,end:t,q})
      this.pending=this.active=this.lip=null
      this.safeAt=null
    }
    this.last=t
    if(safeZones.includes(z)){
      this.safeAt??=t
      if(t-this.safeAt>=.75)this.armed=true
    }else this.safeAt=null
    if(this.pending?.z!==z){
      this.active=null
      this.pending={z,start:t,end:t,q}
    }
    if(!this.active&&(z==='unknown'||t-this.pending.start>=.30-1e-6)){
      this.active=this.pending
      if(eligible(z)){
        if(this.armed)this.visit++
        this.armed=false
        this.active.visit=this.visit
      }
      this.events.push(this.active)
    }
    if(this.active)this.active.end=t
    if(lip&&z!=='unknown'){
      if(!this.lip)this.lip={z:'lip',start:t,end:t,q}
      this.lip.end=t
      if(!this.lip.logged&&t-this.lip.start>=.30){
        this.lip.logged=true;this.events.push(this.lip)
      }
    }else this.lip=null
  }
}
export function scoreEvents(events,rules=defaults){
  const {awards,alerts}=emptyLedger()
  const visits=new Map(),held=new Set(),visited=new Set()
  for(const e of events){
    if(!eligible(e.z))continue
    const length=e.end-e.start,up=e.z==='up'
    if(!up&&length>=1-1e-6&&!visited.has(e.visit)){
      visited.add(e.visit)
      const group=(visits.get(e.z)||[]).filter(a=>e.start-a.start<=30)
      group.push(e)
      if(group.length===rules.visits){
        awards.push({at:e.start+1,points:3,e,group,why:group.length+' '+zoneNames[e.z].toLowerCase()+' visits in 30 s'})
        visits.set(e.z,[])
      }else visits.set(e.z,group)
    }
    const hold=up?rules.up:rules.side
    if(length>=hold-1e-6&&!held.has(e.visit)){
      held.add(e.visit)
      awards.push({at:e.start+hold,points:up?1:2,e,why:zoneNames[e.z]+' hold · '+hold+' s'})
    }
  }
  awards.sort((a,b)=>a.at-b.at)
  const queue=[]
  for(const award of awards){
    while(queue.length&&queue[0].at<=award.at-60)queue.shift()
    const prev=queue.reduce((s,a)=>s+a.points,0)
    queue.push(award)
    const current=prev+award.points
    const last=alerts.at(-1)
    if(prev<rules.threshold&&current>=rules.threshold&&(!last||award.at-last.at>=30))
      alerts.push({at:award.at,total:current,event:award.e,reasons:[...queue]})
  }
  return {awards,alerts}
}
export function makeSample(){
  const spans=[
    [3,9,'paper'],[11,12.4,'right'],[14,18.5,'up'],[20,21.6,'right'],
    [23,25,'lip'],[27,31,'right'],[33,36,'unknown'],[38,41.5,'downLeft']
  ]
  const config={right:[22,0],paper:[3,21],up:[0,-18],downLeft:[-22,16]}
  const frames=[],episodes=new Episodes()
  for(let i=0;i<=450;i++){
    const t=i/10
    const raw=spans.find(([a,b])=>a<=t&&t<=b)?.[2]||'screen'
    const z=raw==='lip'?'screen':raw
    const [yaw,pitch]=config[z]||[0,0]
    const f={t,z,lip:raw==='lip',q:t<15?1:t<32?2:3,head:z,eyes:z,yaw,pitch,reason:z==='unknown'?'Tracking interrupted':''}
    frames.push(f);episodes.feed(f)
  }
  return {frames,events:episodes.events,duration:45,sample:true,notes:new Map(),photos:new Map(),clips:[],markers:[{q:1,t:0},{q:2,t:15},{q:3,t:32}],rules:{...defaults}}
}
