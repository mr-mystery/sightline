export const $=id=>document.getElementById(id)
export const all=selector=>[...document.querySelectorAll(selector)]
const paths={
  scan:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  camera:'M3 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1 M16 10l6-4v12l-6-4',
  replay:'M4 10a8.5 8.5 0 1 1 2 8 M3 4v6h6 M10 9l5 3-5 3z',
  bell:'M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 2 4 0',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.3 2.7Q12 12.3 12 14M12 17h.01',
  trash:'M4 6h16m-11 0V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  sliders:'M3 7h4m5 0h9M3 17h9m5 0h4 M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  play:'M6 4l14 8-14 8z',pause:'M8 5v14M16 5v14',stop:'M5 5h14v14H5z',
  practice:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6',
  list:'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  arrow:'M4 12h16M13 5l7 7-7 7',lip:'M2 12Q9 5 12 9Q15 5 22 12Q12 23 2 12ZM3 12h18',
  gap:'M3 3l18 18M5 7q-2 2-3 5 6 10 15 6m-7-13q7-2 12 7l-2 3M9 10a3 3 0 0 0 4 5',
  chart:'M3 12h5l3-8 3 16 3-8h4'
}
export const icon=(name,rotation=0)=>'<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24" style="transform:rotate('+rotation+'deg)"><path d="'+paths[name]+'"/></svg>'
all('[data-icon]').forEach(node=>node.outerHTML=icon(node.dataset.icon))
export const btn=(action,label,ico='',css='')=>'<button class="'+css+'" data-act="'+action+'">'+(ico?icon(ico):'')+label+'</button>'
export const clock=(v,fraction=true)=>{
  const tenths=Math.floor(Math.max(0,v)*10+.00001)
  return String(Math.floor(tenths/600)).padStart(2,'0')+':'+String(Math.floor(tenths/10)%60).padStart(2,'0')+(fraction?'.'+tenths%10:'')
}
let timeout
export function toast(message){
  clearTimeout(timeout);$('toast').textContent=message;$('toast').hidden=false
  timeout=setTimeout(()=>$('toast').hidden=true,3200)
}
export function notice(message=''){$('notice').textContent=message;$('notice').hidden=!message}
export function modal(title,body,end){
  $('panel').innerHTML='<h2 id="dialogTitle">'+title+'</h2>'+body+'<div class="end">'+end+'</div>'
  $('modal').setAttribute('aria-labelledby','dialogTitle')
  if(!$('modal').open)$('modal').showModal()
}
export function closeModal(){$('modal').close();$('panel').replaceChildren()}
export function info(){
  modal('About Sightline',
    '<p>Use original practice questions with a consenting participant. This independent prototype is unaffiliated with College Board. Keep it out of real exams.</p>'+
    '<h3>What it measures</h3><p>MediaPipe locates facial landmarks. Personal calibration estimates broad directions. It cannot tell what you saw or establish intent. Points only prioritize replay moments for human review.</p>'+
    '<h3>What stays in the tab</h3><p>During a session, the app holds time-stamped landmarks, movement estimates and optional camera images in memory for up to five minutes of practice. Stopping releases the camera. Delete the session or reload to clear it. No audio, uploads, accounts or remote alerts.</p>'+
    '<h3>Network access</h3><p>The camera option loads checked MediaPipe 1.5.0 assets from jsDelivr and a model from Google. Those hosts receive ordinary download requests. Vision processing runs locally in a worker with network restrictions. <a href="https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/vision/README.md#privacy-notice" target="_blank" rel="noreferrer">MediaPipe privacy notice</a></p>',
    btn('close','Got it','','primary'))
}
export function setup(){
  modal('Set up your camera',
    '<p>Use your own camera for a practice session. Only start with everyone’s permission. No microphone is requested.</p>'+
    '<p>The first use downloads about 18 MB from jsDelivr and Google. Face landmarks and session events stay in this tab. Nothing is sent to a proctor outside this app.</p>'+
    [['calculator','Include a calculator','Calibrate a second permitted desk position.'],['video','Keep a visual replay','Save a silent sequence of camera frames in tab memory. Otherwise replay shows the face mesh.'],['photos','Include alert photos','Attach a cropped image to each local review card.']].map(([key,name,desc])=>'<label class="opt"><input type="checkbox" id="opt-'+key+'"><span><b>'+name+'</b><small>'+desc+'</small></span></label>').join('')+
    '<p><small>Five-minute session limit · Delete or reload to clear. <a href="https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/vision/README.md#privacy-notice" target="_blank" rel="noreferrer">MediaPipe privacy notice</a></small></p>',
    btn('close','Cancel')+btn('authorize','Enable camera','camera','primary'))
}
export function settings(options,isReplay,locked){
  const fields=[
    ['up','Upward hold · +1',2,8,.5,' s'],['side','Side or lower diagonal · +2',1,6,.5,' s'],
    ['visits','Same sector in 30 seconds · +3',2,5,1,' visits'],['threshold','Alert at',3,12,1,' points']
  ]
  modal('Scoring rules','<p>Experimental review points expire after 60 seconds. Each side visit needs one second and a return to a permitted zone before another visit counts.</p>'+
    fields.map(([key,label,min,max,step,unit])=>'<label class="rule"><span class="row spread">'+label+'<output id="out-'+key+'">'+options[key]+unit+'</output></span><input type="range" id="rule-'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+options[key]+'" '+(locked?'disabled':'')+'></label>').join('')+
    '<p>Screen, paper, calculator, straight ahead, unclassified downward looks, lip motion and uncertain tracking earn zero. A hold earns points once per visit.</p>'+
    '<p id="projection"></p><p><small>'+(locked?'These rules are fixed during a live session.':isReplay?'Changes apply to this replay only. Original alerts and photos stay in the inbox.':'These settings apply to new sessions in this tab.')+'</small></p>',
    locked?btn('close','Close'):btn('close','Cancel')+btn('reset','Defaults')+btn('apply',isReplay?'Rescore replay':'Apply rules','','primary'))
  return fields
}
export const questions=[
  {prompt:'A rectangle has a perimeter of 42 cm. Its length is 3 cm more than twice its width. What is the area of the rectangle?',choices:['54 cm²','72 cm²','90 cm²','108 cm²'],correct:2,why:'The width is 6 cm and the length is 15 cm. Their product is 90 cm².'},
  {prompt:'A line passes through the points (2, 7) and (6, 19). At what value of y does the line cross the y-axis?',choices:['−1','1','3','5'],correct:1,why:'The slope is 3. Substituting (2, 7) into y = 3x + b gives b = 1.'},
  {prompt:'A tank starts with 48 liters of water. Each minute, it loses 25% of the water remaining. How much water is left after 3 minutes?',choices:['12 L','18 L','20.25 L','27 L'],correct:2,why:'Multiply 48 by 0.75 three times to get 20.25 liters.'}
]
