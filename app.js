import {createVision,pump} from './vision.js'
import {Tracker,measure,direction,zoneNames,safeZones} from './tracking.js'
import {openCalibration} from './calibration.js'
import {renderStage,exampleMesh,colorOf} from './stage.js'
import {defaults,scoreEvents,totalAt,visibleEpisode,emptyLedger,makeSample} from './scoring.js'
import {recording,addFrame,frameAt,dispose} from './recording.js'
import {$,all,icon,btn,clock,toast,notice,modal,closeModal,info,setup,settings,questions} from './ui.js'

const video=$('feed'),tracker=new Tracker()
let tab='dev',phase='off',cameraSettings={},profile,calibration,ctrl,stream,vision
let session=null,original=emptyLedger(),ledger=original,options={...defaults},replayRules
let pos=0,playing=false,animation=0,previous=0,begun=0,liveLast=0,latest=null
let fps=0,rateStart=0,frames=0,loading='',q=0,answer=null,checked=false,practiceStart=0
let lastWarning='',lastHistory='',imageToken=0,shownImage,resumeMath=false,wantMesh=false
const names={dev:'Developer view',math:'Math practice',replay:'Session replay',inbox:'Proctor inbox'}
const emptyFrame={z:'screen',yaw:-10,pitch:0}
emptyFrame.xy=exampleMesh(emptyFrame)
const hasData=()=>!!session?.frames.length
const live=()=>phase==='live'
const preview=()=>phase==='ready'||phase==='preview'
const review=()=>tab==='replay'&&hasData()&&!live()
const mediaLabel=()=>session?.sample?'Simulated · No camera':session?.settings.video?'Camera frames · Silent':'Landmarks only'
const actionCamera=()=>btn('camera','Start camera','camera','primary')
const actionSample=()=>btn('sample','Try sample','play')
const endButton=()=>btn('end','Stop & replay','stop','stop')
const label=(key)=>zoneNames[key]||'—'
function setPhase(value){phase=value;layout()}
function changeTab(value){
  pause()
  if(live()&&value==='replay'){
    modal('Finish this session?','<p>Stop the camera to review this recording. The current session will remain in this tab.</p>',btn('close','Cancel')+endButton());return
  }
  if(value==='math'&&tab!=='math'){
    if(checked&&q===questions.length-1)resetExam()
    if(!practiceStart)practiceStart=performance.now()
  }
  if(value!==tab&&live()&&(tab==='math'||value==='math')){
    if(value==='math')markQuestion()
    else session.markers.push({t:pos,q:0})
  }
  tab=value
  layout()
}
function markQuestion(){
  if(!live())return
  if(session.markers.at(-1)?.q!==q+1||tab!=='math')session.markers.push({t:pos,q:q+1})
}
function layout(){
  imageToken++
  const dev=tab==='dev',math=tab==='math',replay=tab==='replay',inbox=tab==='inbox'
  const current=hasData(),loadingNow=phase==='loading'
  all('nav button').forEach(b=>{if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');b.disabled=loadingNow})
  $('heading').textContent=names[tab]
  $('cameraStatus').textContent=loadingNow?'Starting…':stream?(live()?'Session live':'Camera on'):'Camera off'
  $('cameraStatus').classList.toggle('active',!!stream)
  $('subtitle').textContent=({
    dev:({off:'Explore head and eye movement during a practice session.',loading:loading,preview:'Align your face, then calibrate your screen and desk.',ready:'Calibration complete. Start a session when you’re ready.',live:'Live estimates · A five-minute session stops automatically.'})[phase],
    math:live()?'Tracking is on. The score and camera preview are hidden.':'Practice independently or start a calibrated camera session.',
    replay:current?(session.sample?'Simulated movements · Adjust the rules to compare outcomes.':'Review the session, jump to an event or try different scoring rules.'):'Your last practice session will appear here.',
    inbox:'Review original alerts and mark possible tracking errors.'
  })[tab]
  $('studio').hidden=!(dev||(replay&&current))
  $('practice').hidden=!math
  $('inbox').hidden=!inbox
  $('playback').hidden=!review()
  $('empty').hidden=!(replay&&!current)
  $('erase').hidden=!session||live()
  $('actions').innerHTML=loadingNow?btn('cancel','Cancel'):
    live()?endButton():
    preview()?btn('off','Turn off','stop')+btn('calibrate',profile?'Recalibrate':'Calibrate','scan',profile?'':'primary')+(profile?btn('start',math?'Start practice':'Start session','play','primary'):''):
    inbox&&current?btn('replay','Open replay','replay'):
    replay&&current?btn('dev','Developer view','scan')+actionCamera():
    math?(current?btn('replay','Open replay','replay'):btn('sample','Sample replay','replay'))+actionCamera():
    (current?btn('replay','Last replay','replay'):actionSample())+actionCamera()
  if(replay&&!current)$('empty').innerHTML=icon('replay')+'<h2>No session yet</h2><p>Try a scripted 45-second session to explore the timeline and local alerts.</p>'+actionSample()
  $('source').textContent=review()?(session.sample?'Simulated replay':'Session replay'):live()?'Live tracking':preview()?'Camera preview':loadingNow?'Starting camera':'Model preview'
  $('source').classList.toggle('active',live()||preview())
  $('fps').textContent='— fps'
  const meshOnly=review()?!session.settings?.video:!stream
  $('mesh').disabled=meshOnly
  $('mesh').checked=meshOnly||wantMesh
  if(dev||review()){
    lastHistory=''
    if(review()){drawTimeline();drawReplay()}
    else if(phase==='off'||loadingNow){paint(null);stats(null,0,emptyLedger());history(0,emptyLedger())}
    else if(latest){paint(latest);stats(latest,pos,live()?original:emptyLedger());history(pos,live()?original:emptyLedger())}
  }
  if(inbox)renderInbox()
  if(math)renderExam()
  updateBadge()
}
function updateBadge(){
  const n=original.alerts.length
  $('badge').hidden=!n||tab==='math';$('badge').textContent=n
}
function clearSession(){
  pause();imageToken++;shownImage=null
  dispose(session);session=null;ledger=original=emptyLedger();pos=0;replayRules=null;latest=null
  $('cards').replaceChildren();$('events').replaceChildren();$('bands').replaceChildren()
  $('face').getContext('2d').clearRect(0,0,800,800)
  $('mini').getContext('2d').clearRect(0,0,800,800)
  resetExam();lastWarning='';notice()
}
function requestReplace(action){
  if(!session)return act(action)
  modal('Replace the previous session?','<p>This removes the current replay, images and reviewer notes from this tab.</p>',btn('close','Keep session')+btn(action,'Replace session','','primary'))
}
function startSample(){
  turnOff();clearSession()
  session=makeSample();session.rules={...options}
  replayRules={...session.rules}
  original=ledger=scoreEvents(session.events,session.rules)
  pos=30
  changeTab('replay')
}
function release(){
  const old=ctrl;ctrl=null
  old?.abort()
  vision?.close();vision=null
  stream?.getTracks().forEach(track=>track.stop());stream=null
  video.pause();video.srcObject=null;profile=null;tracker.reset()
  latest=null;liveLast=0;frames=0;fps=0
  $('mini').getContext('2d').clearRect(0,0,800,800)
}
function turnOff(){
  if(calibration){calibration.close();calibration=null}
  release();phase='off';resumeMath=false;loading=''
}
async function startCamera(){
  cameraSettings=Object.fromEntries(['calculator','video','photos'].map(k=>[k,$('opt-'+k).checked]))
  closeModal()
  const wantMath=tab==='math'||resumeMath
  turnOff();pause();notice()
  resumeMath=wantMath
  tab='dev'
  const controller=ctrl=new AbortController(),signal=controller.signal
  loading='Checking MediaPipe 1.5.0 files…';setPhase('loading')
  let timeout
  const failed=err=>{
    if(ctrl!==controller)return
    if(live())finishSession()
    else {turnOff();layout()}
    const errors={NotAllowedError:'Camera permission was declined. Allow the camera for this site in browser settings, then retry.',NotFoundError:'No camera found. Connect one or try the sample.',NotReadableError:'The camera is unavailable. Close other camera apps and retry.'}
    notice(errors[err.name]||('Camera unavailable. '+(err.message||'Try a recent version of Chrome or Edge.')+' You can still use the sample replay.'))
  }
  try{
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('Open this page on HTTPS or localhost.')
    if(!window.OffscreenCanvas||!window.createImageBitmap)throw Error('Use a current browser with OffscreenCanvas support.')
    timeout=setTimeout(()=>failed(Error('Model download timed out. Check your internet connection.')),70000)
    const engine=await createVision(signal,processFrame,failed,n=>{
      if(signal.aborted)return
      loading=n===4?'Starting the local face model…':'Checking MediaPipe files · '+n+' of 4'
      $('subtitle').textContent=loading
    })
    clearTimeout(timeout)
    if(signal.aborted){engine.close();return}
    vision=engine
    $('subtitle').textContent='Allow access to your camera when the browser asks.'
    const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}})
    if(signal.aborted){media.getTracks().forEach(t=>t.stop());return}
    stream=media
    for(const track of media.getVideoTracks())track.onended=()=>failed(Error('The camera was disconnected.'))
    video.srcObject=media
    await video.play()
    if(signal.aborted)return
    if(session)clearSession()
    rateStart=performance.now()
    liveLast=rateStart
    setPhase('preview')
    pump(video,engine,signal,failed)
    showCalibration()
  }catch(err){failed(err)}finally{clearTimeout(timeout)}
}
function showCalibration(){
  if(!preview()||calibration)return
  notice()
  calibration=openCalibration(cameraSettings.calculator,result=>{
    calibration=null
    if(result)profile=result
    tracker.reset()
    if(profile?.blocked.length)notice('Unscored after calibration — '+profile.blocked.map(label).join(', ')+'. Retry with distinct turns to improve separation.')
    if(profile&&resumeMath)tab='math'
    setPhase(profile?'ready':'preview')
  })
}
function begin(){
  if(!profile||!stream||live())return
  const wantMath=tab==='math'
  clearSession()
  session=recording(cameraSettings,options,()=>{if(tab==='inbox')renderInbox()})
  tracker.reset();begun=performance.now();liveLast=begun
  if(!wantMath)tab='dev'
  phase='live'
  if(wantMath){practiceStart=begun;markQuestion()}
  layout()
}
function processFrame(data){
  if(!stream||phase==='loading')return
  const {image,time,count,xy}=data
  if(live()&&time<begun)return
  const w=image.width,h=image.height
  const input=measure(data,w/h),state=tracker.update(input,time/1000,profile)
  liveLast=performance.now()
  frames++
  if(liveLast-rateStart>900){
    fps=Math.round(frames*1000/(liveLast-rateStart));frames=0;rateStart=liveLast
  }
  const frame={...state,t:live()?Math.max(0,(time-begun)/1000):0,w,h,xy:count===1?xy:null,q:tab==='math'?q+1:0}
  latest=frame
  if(calibration){calibration.update(input,frame,image,time/1000);return}
  if(live()){
    pos=frame.t
    const prev=original.alerts.length
    original=ledger=addFrame(session,frame,image)
    if(original.alerts.length>prev){
      updateBadge()
      if(tab!=='math')toast('New moment in the local proctor inbox')
      if(tab==='inbox')renderInbox()
    }
    if(session.full&&lastWarning!=='full'){lastWarning='full';notice('Image memory limit reached. Recording continues with landmarks only.')}
  }
  if(tab==='dev'){
    paint(frame,image);stats(frame,frame.t,live()?ledger:emptyLedger())
    if(live())history(pos,ledger)
    $('fps').textContent=fps?fps+' fps':'… fps'
  }
}
function finishSession(){
  if(!live())return
  turnOff()
  if(!session.frames.length){clearSession();tab='dev';layout();notice('The session ended before the first frame.');return}
  replayRules={...session.rules}
  pos=session.duration
  changeTab('replay')
}
function idleCheck(){
  const now=performance.now()
  if(tab==='math')$('mathTimer').textContent=clock(live()?(now-begun)/1000:practiceStart?(now-practiceStart)/1000:0,false)
  if(!stream||phase==='loading')return
  if(live()&&now-begun>=300000){finishSession();notice('Five-minute practice complete. The camera is off.');return}
  if(now-liveLast>1400){
    if(live()&&now-liveLast<10000){
      const f={t:(now-begun)/1000,z:'unknown',reason:'Camera paused'}
      pos=f.t;original=ledger=addFrame(session,f,null)
      if(tab==='dev'){paint(f);stats(f,pos,ledger);history(pos,ledger)}
    }
    if(now-liveLast>=10000){
      if(live())finishSession()
      else {turnOff();layout()}
      notice('The camera stopped delivering frames. Tracking ended.')
    }
  }
}
setInterval(idleCheck,300)
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return
  pause()
  if(live()){finishSession();notice('The tab was hidden. The session stopped and your camera is off.')}
  else if(stream||ctrl){turnOff();layout();notice('Camera stopped while the tab was hidden.')}
})
window.addEventListener('pagehide',()=>{turnOff();clearSession();tab='dev';layout()})

function paint(frame,image){
  const show=frame||emptyFrame
  const overlay={boxes:$('boxes').checked,mesh:$('mesh').checked,ring:$('ring').checked}
  if(session?.sample&&frame)show.xy=show.z==='unknown'?null:exampleMesh({...show,lip:show.lip&&Math.sin(pos*13)>-.25})
  renderStage($('face'),show,image,overlay)
  document.querySelectorAll('.lens span').forEach(e=>e.hidden=!overlay.ring)
}
function stats(f,t,book){
  const z=f?.z
  const scoring=live()||review()
  const nowRules=review()?replayRules:live()?session.rules:options
  const sum=totalAt(book.awards,t)
  $('score').textContent=sum
  $('limit').textContent='Alert at '+nowRules.threshold+' points'
  const hot=sum>=nowRules.threshold
  $('meter').classList.toggle('hot',hot)
  const meterKey=String(sum)+'/'+nowRules.threshold
  if($('meter').dataset.value!==meterKey){
    $('meter').dataset.value=meterKey
    $('meter').innerHTML=Array.from({length:nowRules.threshold},(_,i)=>'<i class="'+(i<sum?'on':'')+'"></i>').join('')
  }
  const simulated=review()&&changed()
  $('viewAlert').hidden=!(scoring&&book.alerts.some(a=>a.at<=t+.0001))
  $('viewAlert').textContent=simulated?'What-if':'View alert'
  $('timer').textContent=clock(t)
  $('headPose').textContent=label(f?.head)
  $('eyePose').textContent=label(f?.eyes)
  $('lips').textContent=!z||z==='unknown'?'—':f.lip?'Moving':'Still'
  $('quality').classList.toggle('good',!!z&&z!=='unknown')
  $('quality').textContent=!z?'Waiting for camera':z==='unknown'?'Not scored':review()?(session.sample?'Simulated':'Recorded'):(profile?'Calibrated':'Preview only')
  $('zone').style.color=z&&z!=='unknown'?colorOf(z):''
  if(!z){
    $('zone').textContent=phase==='loading'?'Preparing camera…':'Camera off'
    $('detail').textContent=phase==='loading'?'Loading the local landmark detector.':'Start the camera to calibrate your screen and desk.'
  }else{
    const e=scoring?session.events.findLast(e=>e.z===z&&e.start<=t&&e.end+.15>=t):null
    const duration=e?' · '+Math.max(0,t-e.start).toFixed(1)+' s':''
    $('zone').textContent=label(z)+duration
    const points=e?book.awards.filter(a=>a.e===e&&a.at<=t+.0001).map(a=>a.why+' +'+a.points):[]
    const qid=review()?session.markers.findLast(m=>m.t<=t)?.q:f.q
    const info=f.reason||(points.length?points.join(' · '):!scoring?'No scoring until a session starts':safeZones.includes(z)?'Permitted position · 0 pts':z==='down'?'Downward look · 0 pts':'No points yet')
    $('detail').textContent=(qid?'Q'+qid+' · ':'')+info
    $('headPose').title=f.yaw==null?'':'Yaw '+Math.round(f.yaw)+'° · Pitch '+Math.round(f.pitch)+'°'
  }
  $('face').setAttribute('aria-label',$('zone').textContent+' — '+$('detail').textContent)
}
function changed(){
  return !!replayRules&&Object.keys(defaults).some(k=>session.rules[k]!==replayRules[k])
}
function history(t,book){
  const items=(live()||review())?session.events.filter(e=>visibleEpisode(e)&&e.start<=t&&
    (e.z!=='unknown'||t-e.start>=.65)).sort((a,b)=>b.start-a.start):[]
  const signature=[items.length,Math.floor(t*5),book.awards.length,live(),review()].join('/')
  if(signature===lastHistory)return
  lastHistory=signature
  $('nEvents').textContent=items.length+(items.length===1?' event':' events')
  if(!items.length){
    $('events').innerHTML='<div class="vacant">'+icon('chart')+'<b>No events yet</b><p>'+(review()?'Play the session or move along the timeline.':live()?'Events will appear as you change direction.':'Start a session or try the sample to see the scoring history.')+'</p></div>'
    return
  }
  const fragment=document.createDocumentFragment()
  for(const e of items){
    const pts=book.awards.filter(a=>a.e===e&&a.at<=t+.0001).reduce((s,a)=>s+a.points,0)
    const ev=document.createElement(review()?'button':'div')
    ev.className='event'
    const n=direction(e.z)
    const mark=e.z==='lip'?'lip':e.z==='unknown'?'gap':safeZones.includes(e.z)?'practice':'arrow'
    ev.innerHTML='<small>'+clock(e.start,false)+'</small>'+icon(mark,mark==='arrow'?n*45:0)+'<span>'+label(e.z)+'</span><small>'+Math.max(0,Math.min(e.end,t)-e.start).toFixed(1)+' s</small><b class="'+(pts?'positive':'')+'">'+(pts?'+'+pts:'0')+'</b>'
    ev.querySelector('svg').style.color=e.z==='up'?'#8150ba':safeZones.includes(e.z)?'#057962':'#366fa8'
    if(review()){
      ev.title='Inspect this event'
      ev.onclick=()=>seek(e.end)
    }
    fragment.append(ev)
  }
  const list=$('events'),scroll=list.scrollTop
  list.replaceChildren(fragment)
  list.scrollTop=scroll
}
function drawTimeline(){
  $('timelineTitle').textContent=changed()?'What-if replay':'Session timeline'
  $('mediaType').textContent=mediaLabel()
  $('length').textContent='/ '+clock(session.duration,false)
  $('seek').max=String(session.duration||.01)
  const bands=$('bands')
  bands.replaceChildren()
  const keys=new Set()
  for(const e of session.events.filter(visibleEpisode)){
    keys.add(e.z)
    const b=document.createElement('i')
    b.style.left=(100*e.start/(session.duration||1))+'%'
    b.style.width=(100*(e.end-e.start)/(session.duration||1))+'%'
    b.style.background=colorOf(e.z)
    if(e.z==='lip'){b.style.top='12px';b.style.bottom='-6px'}
    bands.append(b)
  }
  for(const m of session.markers){
    const mark=document.createElement('em')
    mark.style.left=100*m.t/(session.duration||1)+'%'
    bands.append(mark)
  }
  $('key').innerHTML=Array.from(keys,z=>'<span><i style="background:'+colorOf(z)+'"></i>'+label(z)+'</span>').join('')+
   (session.markers.length?'<span>│ Question change</span>':'')
  $('fps').textContent='Replay'
}
function drawReplay(){
  if(!review())return
  const f=frameAt(session,pos)
  $('seek').value=pos
  $('at').textContent=clock(pos)
  const id=++imageToken
  if(f.url){
    if(shownImage?.src===f.url&&shownImage.naturalWidth)paint(f,shownImage)
    else{
      const img=new Image()
      img.onload=()=>{if(id===imageToken){paint(f,img);shownImage=img}}
      img.onerror=()=>{if(id===imageToken)paint(f)}
      img.src=f.url
    }
  }else paint(f)
  stats(f,pos,ledger)
  history(pos,ledger)
}
function setPlayIcon(){
  const end=session&&pos>=session.duration
  $('play').innerHTML=icon(playing?'pause':end?'replay':'play')
  $('play').setAttribute('aria-label',playing?'Pause':end?'Restart replay':'Play')
}
function pause(){playing=false;cancelAnimationFrame(animation);setPlayIcon()}
function seek(t){
  pos=Math.max(0,Math.min(t,session.duration));pause();drawReplay()
}
function play(){
  if(!review())return
  if(playing){pause();return}
  if(pos>=session.duration)pos=0
  playing=true
  previous=performance.now();setPlayIcon()
  let drew=0
  function step(now){
    if(!playing||!review())return
    pos=Math.min(session.duration,pos+Math.max(0,now-previous)*Number($('speed').value)/1000)
    previous=now
    if(now-drew>42||pos>=session.duration){drew=now;drawReplay()}
    if(pos>=session.duration)pause()
    else animation=requestAnimationFrame(step)
  }
  animation=requestAnimationFrame(step)
}
function showEvent(at,run=false){
  replayRules={...session.rules}
  ledger=original
  changeTab('replay');seek(run?Math.max(0,at-3):at)
  if(run)play()
  $('studio').scrollIntoView({block:'nearest'})
}
function renderInbox(){
  const alerts=original.alerts
  $('cardTitle').textContent=alerts.length+' review '+(alerts.length===1?'card':'cards')
  const root=$('cards')
  root.replaceChildren()
  if(!alerts.length){
    root.innerHTML='<div class="card blank">'+icon('bell')+'<h2>No alerts</h2><p>'+(session?'The original score has not crossed the alert threshold.':'Alerts will appear here after repeated or sustained looks during practice.')+'</p>'+(!session&&!stream?actionSample():'')+'</div>'
    return
  }
  for(const a of [...alerts].reverse()){
    const card=document.createElement('article')
    card.className='card review'
    const photo=session.photos.get(a.at),e=a.event
    const where=(session.sample?'Simulated · ':'')+(e.q?'Question '+e.q:'Developer')+' · '+clock(a.at)
    card.innerHTML='<div class="shot"></div><div><small>'+where+'</small><h3>'+label(e.z)+' · '+(a.at-e.start).toFixed(1)+' s · '+a.total+' points</h3><p>'+a.reasons.map(r=>r.why+' +'+r.points).join(' · ')+'</p><div class="row visits"></div></div><div class="reviewactions"></div>'
    const shot=card.querySelector('.shot')
    if(photo){
      const image=new Image();image.alt='Opted-in local alert crop';image.src=photo;shot.append(image)
    }else{
      const c=document.createElement('canvas');c.width=400;c.height=400
      const f=frameAt(session,a.at)
      renderStage(c,{...f,xy:f.xy||exampleMesh(f)},null,{ring:true})
      shot.title='Landmark view';shot.append(c)
    }
    const actions=card.querySelector('.reviewactions')
    if(!live()){
      const b=document.createElement('button');b.className='primary';b.innerHTML=icon('replay')+'Replay moment'
      b.onclick=()=>showEvent(a.at,true);actions.append(b)
      const group=a.reasons.findLast(r=>r.group)?.group||[e]
      for(const v of group){
        const b=document.createElement('button');b.className='link';b.textContent='Visit '+clock(v.start,false)
        b.onclick=()=>showEvent(Math.min(v.end,v.start+1));card.querySelector('.visits').append(b)
      }
    }
    const group=document.createElement('div')
    group.className='row'
    for(const name of ['Expected','Tracking error','Unclear']){
      const b=document.createElement('button')
      b.className='tag';b.textContent=name
      b.setAttribute('aria-pressed',session.notes.get(a.at)===name)
      b.onclick=()=>{
        if(session.notes.get(a.at)===name)session.notes.delete(a.at)
        else session.notes.set(a.at,name)
        renderInbox()
      }
      group.append(b)
    }
    actions.append(group);root.append(card)
  }
}
function resetExam(){q=0;answer=null;checked=false;practiceStart=0}
function renderExam(){
  const item=questions[q]
  $('qnum').textContent='Question '+(q+1)+' of '+questions.length
  $('prompt').textContent=item.prompt
  $('answers').replaceChildren()
  item.choices.forEach((v,i)=>{
    const button=document.createElement('button')
    button.innerHTML='<b>'+('ABCD'[i])+'</b>'+v
    button.setAttribute('aria-pressed',answer===i)
    button.onclick=()=>{if(!checked){answer=i;renderExam()}}
    if(checked)button.disabled=true
    $('answers').append(button)
  })
  $('next').disabled=answer===null
  $('next').textContent=!checked?'Check answer':q<questions.length-1?'Next question':live()?'Finish & replay':'Practice again'
  $('explain').textContent=checked?((answer===item.correct?'Correct. ':'Answer '+('ABCD'[item.correct])+'. ')+item.why):''
  $('mathStart').hidden=live()
  $('mathStart').innerHTML=profile?'<h3>Calibration ready</h3><p>Start practice to begin a new recorded session at question 1.</p>':'<h3>Practice without tracking</h3><p>Answer these questions freely, or start the camera and calibrate first. Only a running session produces your own replay.</p>'
}
$('next').onclick=()=>{
  if(!checked){checked=true;renderExam()}
  else if(q<questions.length-1){q++;answer=null;checked=false;markQuestion();renderExam()}
  else if(live()){finishSession()}
  else {resetExam();practiceStart=performance.now();renderExam()}
}


function showRules(){
  pause()
  const replay=review()
  const fields=settings(replay?replayRules:live()?session.rules:options,replay,live())
  const read=()=>Object.fromEntries(fields.map(([k])=>[k,+$('rule-'+k).value]))
  function project(){
    for(const [k,,,,,unit] of fields)$('out-'+k).textContent=$('rule-'+k).value+unit
    if(!replay)return
    const {alerts,awards}=scoreEvents(session.events,read())
    $('projection').textContent='Full replay · '+awards.reduce((s,r)=>s+r.points,0)+' points earned · '+alerts.length+(alerts.length===1?' alert':' alerts')+(alerts.length?' · First at '+clock(alerts[0].at):'')
  }
  for(const [k] of fields)$('rule-'+k).oninput=project
  if(!live()){
    $('panel').querySelector('[data-act=reset]').onclick=()=>{
      for(const [k] of fields)$('rule-'+k).value=(replay?session.rules:defaults)[k]
      project()
    }
    $('panel').querySelector('[data-act=apply]').onclick=()=>{
      if(replay){
        replayRules=read();ledger=scoreEvents(session.events,replayRules)
      }else options=read()
      closeModal();layout()
    }
    if(replay)$('panel').querySelector('[data-act=reset]').textContent='Original'
  }
  project()
}
function act(action){
  switch(action){
    case 'dev':case 'math':case 'replay':case 'inbox':changeTab(action);break
    case 'sample':requestReplace('showSample');break
    case 'showSample':closeModal();startSample();break
    case 'camera':requestReplace('configure');break
    case 'configure':pause();setup();break
    case 'authorize':startCamera();break
    case 'off':case 'cancel':turnOff();notice();layout();break
    case 'calibrate':resumeMath=tab==='math';showCalibration();break
    case 'start':begin();break
    case 'end':closeModal();finishSession();break
    case 'close':closeModal();break
    case 'delete':closeModal();turnOff();clearSession();tab='dev';layout();toast('Session deleted from this tab');break
  }
}
document.addEventListener('click',event=>{
  const b=event.target.closest('button')
  if(b?.dataset.tab)changeTab(b.dataset.tab)
  if(b?.dataset.act)act(b.dataset.act)
})
$('brand').onclick=e=>{e.preventDefault();changeTab('dev')}
$('privacy').onclick=$('help').onclick=()=>{pause();info()}
$('rules').onclick=showRules
$('viewAlert').onclick=()=>{
  if(changed())showRules()
  else changeTab('inbox')
}
$('erase').onclick=()=>{
  pause()
  modal('Delete this session?','<p>The recording, face landmarks, snapshots, scores and notes will be removed from this tab.</p>',btn('close','Cancel')+btn('delete','Delete session','trash','danger'))
}
$('play').onclick=play
$('seek').oninput=()=>seek(+$('seek').value)
for(const id of ['mesh','ring','boxes'])$(id).onchange=()=>{
  if(id==='mesh')wantMesh=$('mesh').checked
  if(review())drawReplay()
  else if(!stream)paint(null)
}
layout()

