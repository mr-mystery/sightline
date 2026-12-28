import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeSample,scoreEvents,defaults,totalAt,Episodes} from '../scoring.js'
import {calibrate,classify,measure,Tracker,sampleCenter} from '../tracking.js'
import {recording,addFrame,dispose,frameAt} from '../recording.js'

const sample=makeSample()
const ledger=scoreEvents(sample.events)
test('scripted session reproduces the design through the same episode detector',()=>{
  assert.deepEqual(ledger.awards.map(r=>[r.at,r.points]),[[18,1],[28,3],[29.5,2],[40.5,2]])
  assert.equal(ledger.alerts.length,1)
  assert.equal(ledger.alerts[0].total,6)
  assert.equal(ledger.alerts[0].at,29.5)
  assert.equal(ledger.alerts[0].event.q,2)
  assert.deepEqual(ledger.alerts[0].reasons[1].group.map(e=>e.start),[11,20,27])
})
test('what-if edits do not change the original ledger',()=>{
  const rescored=scoreEvents(sample.events,{...defaults,side:5})
  assert.equal(totalAt(rescored.awards,45),4)
  assert.equal(rescored.alerts.length,0)
  assert.equal(totalAt(ledger.awards,45),8)
})
test('60-second expiration uses award timestamps',()=>{
  assert.equal(totalAt(ledger.awards,77.99),8)
  assert.equal(totalAt(ledger.awards,78),7)
  assert.equal(totalAt(ledger.awards,102),0)
})
function run(steps,rate=10){
  const detector=new Episodes()
  let t=0
  for(const [z,s] of steps){
    for(let j=0;j<Math.round(s*rate);j++){
      if(z!=='stall')detector.feed({t,z,lip:z==='screen',q:1})
      t+=1/rate
    }
  }
  return scoreEvents(detector.events)
}
test('no award for allowed poses, unknowns, blinks or mouth motion',()=>{
  const result=run(['paper','calculator','screen','ahead','down','unknown'].map(z=>[z,20]))
  assert.equal(result.awards.length,0)
})
test('one prolonged hold earns a single award regardless of frame rate',()=>{
  for(const fps of [5,10,17,30]){
    const {awards}=run([['right',15]],fps)
    assert.equal(awards.length,1)
    assert.equal(awards[0].at,2.5)
  }
})
test('blinks and dropped frames cannot complete a partial hold',()=>{
  for(const z of ['unknown','stall']){
    assert.equal(run([['left',2],[z,10],['left',2]]).awards.length,0)
  }
})
test('a gap cannot rearm the hold or repetition counter',()=>{
  const pattern=[['right',3],['unknown',2],['right',3],['screen',.4],['right',3]]
  assert.deepEqual(run(pattern).awards.map(a=>a.points),[2])
})
test('distinct same-side visits with a clear return trigger repetition',()=>{
  const pattern=[['right',1.4],['screen',1],['right',1.2],['paper',1],['right',1.5]]
  assert.deepEqual(run(pattern).awards.map(a=>a.points),[3])
  pattern[2][0]='left'
  assert.equal(run(pattern).awards.length,0)
  pattern[2][0]='right';pattern[3][1]=31
  assert.equal(run(pattern).awards.length,0)
})
test('the fourth visit cannot reuse the previous three',()=>{
  const pattern=Array.from({length:4},()=>[['left',1.3],['screen',1]]).flat()
  assert.deepEqual(run(pattern).awards.map(a=>a.points),[3])
})
test('alerts rearm only when points expire and a fresh threshold crossing occurs',()=>{
  const pattern=Array.from({length:4},()=>[['left',3.1],['screen',1]]).flat()
  const {alerts}=run([...pattern,['paper',65],...pattern])
  assert.equal(alerts.length,2)
})
const samples=Object.fromEntries(Object.entries({
  center:[0,0,0,0],check:[0,.03,.01,0],tl:[-.1,-.1,-.35,-.15],
  tr:[.1,-.1,.35,-.15],br:[.1,.1,.35,.15],bl:[-.1,.1,-.35,.15],
  ahead:[0,-.15,0,-.2],paper:[.4,1.25,.1,.76],calculator:[-.6,.8,-.2,.7],
  right:[1.25,0,.6,0],left:[-1.25,0,-.6,0],up:[0,-1,0,-.9]
}).map(([k,v])=>[k,sampleCenter([v,v,v])]))
const profile=calibrate(samples)
test('synthetic calibration permits normal work and separates head poses',()=>{
  assert.ok(profile.valid)
  assert.equal(profile.blocked.length,0)
  for(const k of ['right','left','up','paper','calculator','ahead','tl','br']){
    assert.equal(classify(samples[k].v,profile).z,['tl','br'].includes(k)?'screen':k)
  }
  const diagonal=[-1.35,.92,-.6,0]
  assert.equal(classify(diagonal,profile).z,'unknown','near the calculator, abstain')
  const {calculator,...withoutCalculator}=samples
  assert.equal(classify(diagonal,calibrate(withoutCalculator)).z,'downLeft')
  assert.equal(classify([1.5,0,-1,0],profile).z,'unknown')
})
test('overlapping zones are disabled, center drift fails calibration',()=>{
  const p=calibrate({...samples,left:samples.calculator})
  assert.ok(p.blocked.includes('left'))
  assert.equal(classify(samples.calculator.v,p).z,'calculator')
  assert.equal(calibrate({...samples,check:samples.right}).valid,false)
})
test('missing or multiple detections and inconsistent eye data do not score',()=>{
  assert.ok(measure({count:0},1).reason)
  assert.ok(measure({count:2},1).reason)
  const t=new Tracker()
  t.update({vector:samples.right.v,mouth:.05},0,profile)
  assert.equal(t.update({reason:'Blink'},.1,profile).z,'unknown')
  assert.equal(t.update({vector:samples.center.v,mouth:.08},.2,profile).z,'screen')
})
test('recording with both photo options off retains no image URLs and clears on deletion',()=>{
  const s=recording({photos:false,video:false},defaults)
  for(const f of sample.frames)addFrame(s,f,null)
  assert.equal(frameAt(s,27.25).z,'right')
  assert.equal(frameAt(s,34).z,'unknown')
  assert.equal(s.photos.size,0)
  assert.ok(s.frames.every(f=>!f.url))
  dispose(s)
  assert.equal(s.frames.length+s.events.length+s.photos.size,0)
})
