'use strict';

function createWorldGraph({getStore,getActiveId,recall,stopPlayer}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('graphDialog'),canvas=byId('graphCanvas'),select=byId('graphSelect');
  const summary=byId('graphSummary'),openMap=byId('graphOpen'),ctx=canvas.getContext('2d');
  let layout=null,scale=1,fitScale=1,ox=0,oy=0,width=0,height=0,drag=null;
  let selected=null,signature=null;
  const screen=([x,y])=>[x*scale+ox,y*scale+oy];
  function trace(points) {
    ctx.beginPath();
    points.forEach((p,i)=>{const [x,y]=screen(p);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  }
  function line(a,b,color,weight=1) {
    trace([a,b]);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
  }
  function render() {
    if(!dialog.open||!layout||!width||!height)return;
    ctx.clearRect(0,0,width,height);
    if(!layout.maps.length)return;
    // Lines first, then silhouettes, then the actual portal segments.
    for(const link of layout.links)line(link.a.point,link.b.point,'#579de3b3',1.5);
    for(const m of layout.maps) {
      const active=m.id===getActiveId();
      trace(m.points);ctx.closePath();
      ctx.fillStyle=active?'#294a67e6':'#252f3be6';ctx.fill();
      ctx.strokeStyle=m.id===selected?'#e3ecf5':active?'#70bdff':'#81909e';
      ctx.lineWidth=m.id===selected?1.8:1;ctx.stroke();
      const xs=m.points.map(p=>p[0]),ys=m.points.map(p=>p[1]);
      const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
      const x=(left+right)/2,y=(top+bottom)/2;
      if((right-left)*scale>45&&(bottom-top)*scale>25) {
        // Place labels on a real part of the shape rather than in a cutout.
        let center=null;
        for(const dy of [0,-0.15,0.15,-0.3,0.3]) {
          const yy=y+dy*(bottom-top),cuts=[];
          for(let i=0,j=m.points.length-1;i<m.points.length;j=i++) {
            const a=m.points[j],b=m.points[i];
            if((a[1]>yy)!==(b[1]>yy))cuts.push(a[0]+(b[0]-a[0])*(yy-a[1])/(b[1]-a[1]));
          }
          cuts.sort((a,b)=>a-b);
          for(let i=0;i+1<cuts.length;i+=2) {
            const span=cuts[i+1]-cuts[i];
            if(!center||span>center.span)center={point:[(cuts[i]+cuts[i+1])/2,yy],span};
          }
        }
        if(center&&center.span*scale>36) {
          const [sx,sy]=screen(center.point);
          ctx.font='11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.fillStyle='#e1e8f0';ctx.fillText(m.id,sx,sy,Math.max(1,center.span*scale-8));
        }
      }
    }
    for(const link of layout.links)for(const e of [link.a,link.b]) {
      const [a,b]=e.segment;
      // Exactly six alternating stripes, drawn on the true mapped segment.
      for(let i=0;i<6;i++) {
        const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        line(at(i/6),at((i+1)/6),i%2?'#f4f7fa':'#2684ff',2);
      }
      const p=screen(e.point);
      ctx.beginPath();ctx.arc(...p,2.2,0,Math.PI*2);ctx.fillStyle='#70bdff';ctx.fill();
    }
  }
  function fit() {
    if(!layout?.bounds||!width||!height){render();return;}
    const b=layout.bounds,margin=Math.min(30,width/5,height/5);
    fitScale=Math.min((width-2*margin)/Math.max(1,b.right-b.left),(height-2*margin)/Math.max(1,b.bottom-b.top));
    scale=fitScale;
    ox=width/2-(b.left+b.right)/2*scale;oy=height/2-(b.top+b.bottom)/2*scale;
    render();
  }
  function resize() {
    if(!dialog.open)return;
    const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;
    if(!w||!h)return;
    const ratio=window.devicePixelRatio||1;
    if(w===width&&h===height&&canvas.width===Math.round(w*ratio)&&canvas.height===Math.round(h*ratio))return;
    width=w;height=h;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);fit();
  }
  function choose(id) {
    selected=layout?.maps.some(m=>m.id===id)?id:null;
    select.value=selected||'';openMap.disabled=!selected;render();
  }
  function open(id) { if(!id)return;dialog.close();recall(id); }
  function refresh(force=false) {
    if(!dialog.open)return;
    const store=getStore(),maps=store.all(),links=store.allLinks(),active=getActiveId();
    const key=JSON.stringify([maps,links,active]);
    if(!force&&signature===key){render();return;}
    signature=key;layout=WorldLayout.layout(maps,links,active);
    summary.textContent=maps.length?maps.length+' peta · '+links.length+' sambungan':'Belum ada peta tersimpan.';
    const old=selected;
    select.replaceChildren();
    for(const m of layout.maps) {
      const option=document.createElement('option');option.value=m.id;option.textContent=m.id+(m.id===active?' · Aktif':'');select.append(option);
    }
    select.disabled=!maps.length;
    choose(maps.some(m=>m.id===old)?old:active||layout.maps[0]?.id);
    resize();fit();
  }
  function show() {
    stopPlayer();
    if(!dialog.open)dialog.showModal();
    refresh(true);
  }
  function zoom(factor,x=width/2,y=height/2) {
    if(!layout?.bounds)return;
    const next=Math.max(fitScale*0.25,Math.min(Math.max(fitScale*20,32),scale*factor)),ratio=next/scale;
    ox=x-(x-ox)*ratio;oy=y-(y-oy)*ratio;scale=next;render();
  }
  const point=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==1||drag)return;
    const [x,y]=point(e);drag={id:e.pointerId,x,y,startX:x,startY:y,moved:false,button:e.button};
    canvas.setPointerCapture?.(e.pointerId);canvas.classList.add('drag');e.preventDefault();
  });
  canvas.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    const [x,y]=point(e);
    if(Math.hypot(x-drag.startX,y-drag.startY)>4)drag.moved=true;
    if(drag.moved){ox+=x-drag.x;oy+=y-drag.y;render();}drag.x=x;drag.y=y;
  });
  function end(e,canceled=false) {
    if(drag?.id!==e.pointerId)return;
    const was=drag;drag=null;canvas.classList.remove('drag');
    if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(!canceled&&!was.moved&&was.button===0) {
      const [x,y]=point(e),p=[(x-ox)/scale,(y-oy)/scale];
      const m=layout.maps.find(m=>WorldLayout.contains(m.points,...p));
      if(m){choose(m.id);open(m.id);}
    }
  }
  canvas.addEventListener('pointerup',e=>end(e));
  canvas.addEventListener('pointercancel',e=>end(e,true));
  canvas.addEventListener('lostpointercapture',e=>end(e,true));
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-Math.max(-400,Math.min(400,e.deltaY))*0.002),...point(e));},{passive:false});
  byId('graphZoomIn').onclick=()=>zoom(1.25);
  byId('graphZoomOut').onclick=()=>zoom(0.8);
  byId('graphFit').onclick=fit;
  byId('graphClose').onclick=()=>dialog.close();
  openMap.onclick=()=>open(selected);
  select.onchange=()=>choose(select.value);
  dialog.addEventListener('close',()=>{drag=null;canvas.classList.remove('drag');});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('keydown',e=>{
    if(e.altKey&&e.key.toLowerCase()==='m'){e.preventDefault();e.stopPropagation();dialog.close();}
  });
  new ResizeObserver(resize).observe(canvas);
  return {show,refresh,get open(){return dialog.open;}};
}
