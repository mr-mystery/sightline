// Release bytes verified against the @mediapipe/tasks-vision 1.5.0 npm tarball.
// The model uses Google's versioned float16/1 asset. No camera frames go to these origins.
const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/'
const assets = [
  [base+'vision_bundle.js','df46EziFmkU3VGEE1ezqqrAcy7P+hTI9lmfNzY3TxH8='],
  [base+'wasm/vision_wasm_internal.js','Z7StZ5RJcSs3EfKXmlgPiTmA4F5szsdMiRSQlDh+2LQ='],
  [base+'wasm/vision_wasm_internal.wasm','GaUhI/EwEbwQZVbVxA9d7aki4BIg67msypsscpK9ASI='],
  ['https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task','ZBhOIpsmMQe8K4BMZiXbE0H/K7cxh0sLzC/mVE4Lyf8=']
]
async function checked([src,integrity], signal) {
  const r = await fetch(src, {signal, credentials:'omit', referrerPolicy:'no-referrer', integrity:'sha256-'+integrity})
  if (!r.ok) throw Error('Could not load '+src.split('/').pop())
  const bytes = await r.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  if (btoa(String.fromCharCode(...new Uint8Array(digest))) !== integrity) throw Error('Asset integrity mismatch')
  return bytes
}

// A blob worker inherits the document CSP. Execution is limited to the audited files
// passed in memory. Deny even telemetry fetches in addition to the CSP allowlist.
function workerMain() {
  const nativeFetch = self.fetch.bind(self)
  self.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url || String(input)
    if (url.startsWith('blob:')) return nativeFetch(input, init)
    return Promise.reject(Error('Network disabled inside the vision worker'))
  }
  let detector
  self.onmessage = async ({data}) => {
    const {image, time, files} = data
    try {
      if (files) {
        const urls = files.slice(0,3).map((bytes,i)=>URL.createObjectURL(new Blob([bytes],{type:i===2?'application/wasm':'text/javascript'})))
        try {
          importScripts(urls[0])
          detector = await self.Vision.FaceLandmarker.createFromOptions({
            wasmLoaderPath:urls[1], wasmBinaryPath:urls[2]
          }, {
            baseOptions:{modelAssetBuffer:new Uint8Array(files[3]),delegate:'CPU'},
            runningMode:'VIDEO', numFaces:2, minFaceDetectionConfidence:.55,
            minFacePresenceConfidence:.55,minTrackingConfidence:.55,
            outputFaceBlendshapes:true, outputFacialTransformationMatrixes:true
          })
        } finally { urls.forEach(u=>URL.revokeObjectURL(u)) }
        postMessage({ready:true})
        return
      }
      const out = detector.detectForVideo(image,time)
      const count = out.faceLandmarks.length
      const p = count===1 ? out.faceLandmarks[0] : null
      const xy = new Float32Array(p ? 2*p.length : 0)
      if(p) for(let i=0;i<p.length;i++){xy[2*i]=p[i].x;xy[2*i+1]=p[i].y}
      const mat = out.facialTransformationMatrixes[0]?.data
      const blends = out.faceBlendshapes[0]?.categories || []
      const blink = Math.max(0,...blends.filter(b=>b.categoryName.startsWith('eyeBlink')).map(b=>b.score))
      postMessage({count,xy,mat,blink,time,image},[xy.buffer,image])
    } catch(err) {
      image?.close()
      postMessage({error:err?.message || 'Face analysis failed'})
    }
  }
}
export async function createVision(signal, onFrame, onError, progress=()=>{}){
  let loaded=0
  const files=await Promise.all(assets.map(async a=>{
    const buf=await checked(a,signal)
    progress(++loaded)
    return buf
  }))
  signal.throwIfAborted()
  const workerURL=URL.createObjectURL(new Blob(['('+workerMain.toString()+')()'],{type:'text/javascript'}))
  const worker=new Worker(workerURL)
  URL.revokeObjectURL(workerURL)
  return new Promise((resolve,reject)=>{
    let timer,ready=false,busy=false,closed=false
    function close(){closed=true;clearTimeout(timer);worker.terminate()}
    function fail(e){if(closed)return;close();if(ready) onError(e);else reject(e)}
    signal.addEventListener('abort',()=>{close();reject(signal.reason)},{once:true})
    worker.onerror=e=>fail(Error(e.message||'Vision worker failed to start'))
    worker.onmessage=({data})=>{
      clearTimeout(timer)
      if(closed){data.image?.close();return}
      if(data.error){fail(Error(data.error));return}
      if(data.ready){
        ready=true
        resolve({get busy(){return busy}, close, send(image,time){
          if(closed||busy){image.close();return}
          busy=true
          timer=setTimeout(()=>fail(Error('Face tracking timed out')),8000)
          worker.postMessage({image,time},[image])
        }})
      }else{
        busy=false
        try {onFrame(data)} catch(e){fail(e)} finally {data.image.close()}
      }
    }
    timer=setTimeout(()=>fail(Error('The model took too long to start')),40000)
    worker.postMessage({files},files)
  })
}

// Poll the decoded video clock, never re-analyze a duplicate frame.
export function pump(video,vision,signal,fail){
  let prev=-1, sent=-Infinity, copying=false
  function tick(now){
    if(signal.aborted)return
    requestAnimationFrame(tick)
    if(video.readyState<2||copying||vision.busy||now-sent<62||prev===video.currentTime)return
    prev=video.currentTime
    sent=now
    copying=true
    createImageBitmap(video).then(image=>{
      if(signal.aborted)image.close()
      else vision.send(image,now)
    }).catch(fail).finally(()=>{copying=false})
  }
  requestAnimationFrame(tick)
}
