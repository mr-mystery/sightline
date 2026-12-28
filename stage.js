import {vertices,triangles} from './geometry.js'
import {direction} from './tracking.js'
const TAU=Math.PI*2
export const hues=['#60c6ff','#ffae71','#55e3bb','#ffae71','#60c6ff','#889dff','#bb9eff','#889dff']
export const colorOf=z=>hues[direction(z)]||({screen:'#60d7c0',ahead:'#82c5cc',unknown:'#97a5b4',lip:'#ffca80'}[z]||'#9dabb8')
const edges=[...new Set(triangles.flatMap(([a,b,c])=>[[a,b],[b,c],[c,a]].map(([i,j])=>Math.min(i,j)*500+Math.max(i,j))))].map(q=>[Math.floor(q/500),q%500])
export function exampleMesh(state){
  const xy=new Float32Array(956)
  const ax=(state.yaw||0)*Math.PI/180,ay=(state.pitch||0)*Math.PI/180
  vertices.forEach(([x,y,z],i)=>{
    const xx=x*Math.cos(ax)-(z-1)*Math.sin(ax)
    const yy=y*Math.cos(ay)-(z-1)*Math.sin(ay)
    xy[i*2]=.50+xx/24
    xy[i*2+1]=.51-yy/24+(state.lip&&[14,17,87,317,178,402].includes(i) ? .015 : 0)
  })
  for(const [left,right,i] of [[33,133,468],[362,263,473]]){
    xy[i*2]=(xy[left*2]+xy[right*2])/2-.023*Math.sin(ax*2)
    xy[i*2+1]=(xy[left*2+1]+xy[right*2+1])/2+.016*Math.sin(ay*2)
  }
  return xy
}
export function cropFor(width,height,xy){
  const size=Math.min(width,height)
  const clamp=(q,max)=>Math.max(0,Math.min(q,max))
  const center=i=>xy?.length? (i? (xy[21]+xy[305])/2 : (xy[468]+xy[908])/2) : .5
  return [clamp(width*center(0)-size/2,width-size),clamp(height*center(1)-size/2,height-size),size]
}
export function renderStage(canvas,frame,image,options={}){
  const c=canvas.getContext('2d')
  const {boxes=true,mesh=false,ring=true}=options
  const {z='screen',xy,lip=false,w=1,h=1}=frame
  const size=canvas.width
  c.setTransform(size/800,0,0,size/800,0,0)
  c.clearRect(0,0,800,800)
  function circle(x,y,r,fill,stroke,sw=1){
    c.beginPath();c.arc(x,y,r,0,TAU)
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=sw;c.stroke()}
  }
  const R=342
  c.save()
  const gradient=c.createRadialGradient(394,380,10,400,400,346)
  gradient.addColorStop(0,'#214656');gradient.addColorStop(1,'#0b202f')
  circle(400,400,R,gradient,'#406072',2);c.clip()
  const [ox,oy,s]=cropFor(w,h,xy)
  if(image){
    c.save();c.translate(742,58);c.scale(-1,1)
    c.drawImage(image,ox*image.width/w,oy*image.height/h,s*image.width/w,s*image.height/h,0,0,684,684)
    c.restore()
  }else{
    c.beginPath()
    for(let i=0;i<800;i+=40){c.moveTo(i,0);c.lineTo(i,800);c.moveTo(0,i);c.lineTo(800,i)}
    c.lineWidth=1;c.strokeStyle='#9ddaf015';c.stroke()
  }
  if(xy?.length){
    const X=i=>742-684*(xy[i*2]*w-ox)/s,Y=i=>58+684*(xy[i*2+1]*h-oy)/s
    if(mesh||!image){
      c.beginPath()
      for(const [a,b] of edges){c.moveTo(X(a),Y(a));c.lineTo(X(b),Y(b))}
      c.lineWidth=image?1.05:1.45;c.strokeStyle=image?'#a8fffeb5':'#91e0ea86';c.stroke()
      if(!image){
        for(let i=0;i<468;i++)circle(X(i),Y(i),2.1,'#a7f3ef')
        for(const i of [468,473]){
          circle(X(i),Y(i),11,'#0b2634','#7bf1d9',2.6)
          circle(X(i)-2,Y(i)-2,4,'#b7fff1')
        }
      }
    }
    if(boxes){
      const bounds=(ids,pad,col,face=false)=>{
        const xs=ids.map(X),ys=ids.map(Y)
        const x=Math.min(...xs)-pad,y=Math.min(...ys)-pad
        const width=Math.max(...xs)-x+pad,height=Math.max(...ys)-y+pad
        c.strokeStyle=col;c.lineWidth=3.6
        if(!face){c.beginPath();c.roundRect(x,y,width,height,9);c.stroke();return}
        c.save();c.globalAlpha=.38;c.lineWidth=1.6;c.strokeRect(x,y,width,height);c.restore()
        c.beginPath()
        for(const a of [0,1])for(const b of [0,1]){
          const px=x+a*width,py=y+b*height
          c.moveTo(px+(a?-34:34),py);c.lineTo(px,py);c.lineTo(px,py+(b?-34:34))
        }
        c.stroke()
      }
      bounds([10,152,234,454,127,356,162,389],14,'#e9ffff',true)
      bounds([33,133,159,145,158,153,160,144],12,'#53feda')
      bounds([362,263,386,374,385,380,387,373],12,'#53feda')
      bounds([61,291,13,14,17,0,37,267],12,lip?'#ff9947':'#ffce80')
      for(const i of [468,473])circle(X(i),Y(i),5,'#6affdd','#003a3d',1.5)
    }
  }
  c.restore()
  if(!ring)return
  const active=direction(z)
  c.save();c.translate(400,400)
  for(let i=0;i<96;i++){
    c.rotate(TAU/96)
    c.beginPath();c.moveTo(383,0);c.lineTo(i%12===11?398:390,0)
    c.lineWidth=2.2;c.strokeStyle='#7497ae74';c.stroke()
  }
  c.lineCap='round'
  for(let i=0;i<8;i++){
    const selected=i===active,theta=i*TAU/8
    c.save()
    c.rotate(theta)
    c.strokeStyle=hues[i];c.lineWidth=selected?20:13;c.globalAlpha=selected?1:.47
    if(selected){c.shadowColor=hues[i];c.shadowBlur=23}
    c.beginPath();c.arc(0,0,364,-.359,.359);c.stroke()
    if(selected){
      c.beginPath();c.moveTo(354,-14);c.lineTo(335,0);c.lineTo(354,14);c.closePath();c.fillStyle=hues[i];c.fill()
    }
    c.restore()
  }
  c.restore()
}
