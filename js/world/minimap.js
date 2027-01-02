'use strict';

// Minimap memakai proyeksi dunia yang sama dengan kanvas utama, tetapi
// skalanya tetap berdasarkan seluruh kontur (tidak mengikuti zoom/pan).
const MinimapGeometry = (() => {
  function fit(points,project,width,height) {
    if(!points?.length||width<=0||height<=0)return null;
    const path=points.map(([u,v])=>project(u,v));
    const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
    const pad=Math.min(8,width/8,height/8);
    const scale=Math.min((width-2*pad)/Math.max(1,right-left),(height-2*pad)/Math.max(1,bottom-top));
    const cx=width/2-(left+right)*scale/2,cy=height/2-(top+bottom)*scale/2;
    const screen=(u,v)=>{
      const [x,y]=project(u,v);
      return [cx+x*scale,cy+y*scale];
    };
    return {screen,scale,width,height,path:path.map(([x,y])=>[cx+x*scale,cy+y*scale])};
  }

  function viewport(view,camera) {
    // Invers kamera aktual (termasuk mode follow), bukan snapshot manual.
    // Dua sudut diagonal cukup karena proyeksi kedua kanvas identik.
    const a=view.screen(...camera.world(0,0)),
          b=view.screen(...camera.world(camera.width,camera.height));
    const left=Math.min(a[0],b[0]),right=Math.max(a[0],b[0]),
          top=Math.min(a[1],b[1]),bottom=Math.max(a[1],b[1]);
    if(right<=0||left>=view.width||bottom<=0||top>=view.height)return null;
    // Tunjukkan bagian frame yang muat pada minimap. Jika seluruh map
    // tercakup, frame tetap terlihat pada bagian tepi area minimap.
    const x=Math.max(0.5,left),y=Math.max(0.5,top);
    return [x,y,Math.max(0,Math.min(view.width-0.5,right)-x),
      Math.max(0,Math.min(view.height-0.5,bottom)-y)];
  }

  function arrow(view,pose) {
    if(!pose)return null;
    const [x,y]=view.screen(pose.u,pose.v);
    // Arah hadap adalah tanda gerak layar. Sudut diagonal mengikuti
    // proyeksi isometrik 2:1, bukan diagonal 45 derajat.
    const dx=2*pose.facing.x,dy=pose.facing.y,len=Math.hypot(dx,dy)||1;
    const a=dx/len,b=dy/len;
    return [[x+a*6,y+b*6],[x-a*4-b*3.7,y-b*4+a*3.7],
      [x-a*2,y-b*2],[x-a*4+b*3.7,y-b*4-a*3.7]];
  }
  return {fit,viewport,arrow};
})();

function createMinimap(canvas,camera) {
  const ctx=canvas.getContext('2d');
  let polygon=null,view=null,layout=null,previous=null;
  function setMap(points) {
    polygon=points;view=null;layout=null;previous=null;
    canvas.hidden=!polygon;
  }
  function trace(points) {
    ctx.beginPath();
    for(let i=0;i<points.length;i++) {
      if(i===0)ctx.moveTo(...points[i]);else ctx.lineTo(...points[i]);
    }
    ctx.closePath();
  }
  function draw(pose) {
    if(!polygon)return;
    const ratio=window.devicePixelRatio||1;
    const stamp=[camera.width,camera.height,ratio];
    if(!layout||stamp.some((n,i)=>n!==layout[i])) {
      const {width,height}=canvas.getBoundingClientRect();
      if(width<=0||height<=0)return;
      canvas.width=Math.max(1,Math.round(width*ratio));
      canvas.height=Math.max(1,Math.round(height*ratio));
      ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
      view=MinimapGeometry.fit(polygon,camera.project,width,height);
      layout=stamp;previous=null;
    }
    const frame=MinimapGeometry.viewport(view,camera);
    const state=[...(frame||[null,null,null,null]),pose?.u,pose?.v,pose?.facing.x,pose?.facing.y,pose?.ghost];
    // Animasi idle/pulse tidak merender ulang minimap jika geometri sama.
    if(previous&&state.every((n,i)=>n===previous[i]))return;
    previous=state;
    ctx.clearRect(0,0,view.width,view.height);
    trace(view.path);
    ctx.fillStyle='rgba(190,205,216,0.38)';
    ctx.fill(); // siluet tanpa stroke maupun latar panel
    if(frame&&frame[2]>0&&frame[3]>0) {
      ctx.strokeStyle='rgba(234,241,247,0.78)';
      ctx.lineWidth=1;
      ctx.strokeRect(...frame);
    }
    const marker=MinimapGeometry.arrow(view,pose);
    if(marker) {
      trace(marker);
      ctx.fillStyle=pose.ghost?'rgba(112,189,255,0.55)':'#70bdff';
      ctx.fill();
    }
  }
  return {setMap,draw};
}
