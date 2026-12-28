import {targets,calibrate,sampleCenter,zoneNames} from './tracking.js'
import {renderStage} from './stage.js'
const $=id=>document.getElementById(id)
export function openCalibration(withCalculator,done){
  const dialog=$('cal'), sequence=targets.filter(([key])=>key!=='calculator'||withCalculator)
  let index=-1,capturing=false,rows=[],start=0,samples={},settle=0,result,attempt=0
  const message=s=>{if($('calStatus').textContent!==s)$('calStatus').textContent=s}
  const bar=t=>$('calProgress').firstElementChild.style.width=(100*Math.min(1,t))+'%'
  function show(){
    dialog.className=''
    capturing=false
    $('target').hidden=true
    $('beginStep').hidden=false
    $('calPreview').hidden=false
    bar(0)
    if(index<0){
      $('step').textContent='Camera setup'
      $('instruction').textContent='Calibrate your workspace'
      $('instructions').textContent='Sit normally and center your face. Follow five dots, then look at your desk and beyond the screen when prompted. Keep your device still.'
      $('beginStep').textContent='Start calibration'
      message('Use Space or the button to begin.')
    }else if(index===sequence.length){
      result=calibrate(samples)
      $('calPreview').hidden=true
      $('step').textContent='Calibration check'
      $('instruction').textContent=result.valid?'Calibration complete':'The center point moved'
      $('instructions').textContent=result.valid?
        (result.blocked.length?'These directions overlapped or were unstable and will not score — '+result.blocked.map(z=>zoneNames[z]).join(', ')+'. You can retry with clearer turns.':'Left, right and up were distinct from your normal work positions. This is an estimate for this setup only.') :
        'Keep your camera still, improve the lighting and try again.'
      $('beginStep').textContent=result.valid?'Use calibration':'Try again'
      message(result.valid?'Scoring begins when you start a session.':'Calibration needs another pass.')
      bar(1)
    }else{
      const [key,label,x,y]=sequence[index]
      $('step').textContent='Step '+(index+1)+' of '+sequence.length+' · '+(x?'Follow the dot':'Hold for 3 seconds')
      $('instruction').textContent=label
      $('instructions').textContent=key==='check'?'Look at the center again so we can check for drift.':
        'Press Space or Capture, then look at the indicated position for three seconds. Return here for the next prompt.'
      $('beginStep').textContent='Capture'
      message('Ready when you are.')
      if(x)capture()
    }
    if(!$('beginStep').hidden)$('beginStep').focus({preventScroll:true})
  }
  function capture(){
    const [,label,x,y]=sequence[index]
    rows=[];attempt=performance.now()/1000;start=attempt;settle=x ? .85 : 1.35;capturing=true
    if(x){
      dialog.className='dot'+(y>60?' bottom':'')
      $('target').hidden=false
      $('target').style.left=x+'%';$('target').style.top=y+'%'
    }
    $('beginStep').hidden=true
    message(x?'Look at the dot':label+' now')
  }
  function finish(profile){
    dialog.oncancel=null;dialog.onkeydown=null;dialog.close()
    done(profile)
  }
  function advance(){
    if(capturing)return
    if(index===sequence.length&&result?.valid){finish(result);return}
    if(index===sequence.length){index=-1;samples={};show();return}
    if(index<0){index++;show();return}
    capture()
  }
  $('cancelCal').onclick=()=>finish(null)
  $('beginStep').onclick=advance
  dialog.oncancel=e=>{e.preventDefault();finish(null)}
  dialog.onkeydown=e=>{
    if(e.code==='Space' && (e.target!==$('cancelCal')||capturing)){
      e.preventDefault()
      if(!e.repeat)advance()
    }
  }
  show()
  dialog.showModal()
  $('beginStep').focus()
  return {
    close:()=>finish(null),
    update(input,frame,image,time){
      if(!$('calPreview').hidden&&!dialog.classList.contains('dot'))renderStage($('mini'),frame,image,{ring:false})
      if(!capturing){
        if(index<sequence.length&&input.reason)message(input.reason+' · Adjust your position')
        else if(index<sequence.length)message('Face visible · Press Space to start')
        return
      }
      if(time-attempt>10){
        capturing=false
        dialog.className='';$('target').hidden=true
        $('beginStep').hidden=false;$('beginStep').textContent='Retry step'
        message('Could not get a steady reading. Adjust lighting and try again.')
        return
      }
      if(time<start+settle)return
      if(!input.vector){
        if(input.reason!=='Blink or eyes obscured'){rows=[];start=time-settle;bar(0)}
        message(input.reason+' · Waiting for a clear reading')
        return
      }
      rows.push(input.vector)
      const elapsed=time-start-settle
      const progress=Math.min(rows.length/5,elapsed/(settle<1?1.02:1.35))
      bar(progress)
      message('Hold still · '+Math.min(100,Math.round(progress*100))+'%')
      if(progress>=1){
        const sample=sampleCenter(rows)
        if(sample.spread>.52){rows=[];start=time-settle;message('Hold a little steadier');return}
        samples[sequence[index][0]]=sample
        index++;show()
      }
    }
  }
}
