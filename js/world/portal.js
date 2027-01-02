'use strict';

const WorldPortal = (() => {
  function pointDistance(point,seg) {
    const q=WorldMaps.project(point,seg).point;
    return Math.hypot(point[0]-q[0],point[1]-q[1]);
  }
  function screenSegment(camera,seg) {
    return [...camera.screen(seg[0],seg[1]),...camera.screen(seg[2],seg[3])];
  }
  function snap(camera,points,screenPoint) {
    let best=null,dist=14;
    if(!points)return null;
    for(const edge of WorldMaps.edges(points)) {
      const proj=WorldMaps.project(screenPoint,screenSegment(camera,edge));
      const d=Math.hypot(screenPoint[0]-proj.point[0],screenPoint[1]-proj.point[1]);
      if(d<=dist) {
        dist=d;
        best={edge,point:[edge[0]+proj.t*(edge[2]-edge[0]),edge[1]+proj.t*(edge[3]-edge[1])]};
      }
    }
    return best;
  }
  function entry(segment,contains) {
    const normal=WorldMaps.inward(segment,contains);
    if(!normal)return null;
    const [du,dv]=normal;
    return {u:(segment[0]+segment[2])/2+du*(CharacterCollision.radius+0.12),v:(segment[1]+segment[3])/2+dv*(CharacterCollision.radius+0.12),
      facing:{x:Math.sign(du-dv),y:Math.sign(du+dv)}};
  }
  // Radius collision menyentuh kontur sebelum pusat sampai ke ruas.
  function touches(pose,portal,contains,previous=null) {
    if(!pose.intent||pose.flying) return false;
    const seg=portal.segment, normal=WorldMaps.inward(seg,contains);
    if(!normal)return false;
    const [du,dv]=normal;
    const dot=du*pose.intent.du+dv*pose.intent.dv;
    if(!pose.ghost&&dot>=-1e-8)return false;
    if(pose.ghost&&Math.abs(dot)<1e-8)return false;
    const axis=du?1:0;
    const lo=Math.min(seg[axis],seg[axis+2]),hi=Math.max(seg[axis],seg[axis+2]);
    const distance=p=>(p.u-seg[0])*du+(p.v-seg[1])*dv;
    const along=p=>axis===0?p.u:p.v;
    const margin=CharacterCollision.radius;
    const inside=t=>t>=lo+margin-1e-6&&t<=hi-margin+1e-6;
    if(Math.abs(distance(pose))<=margin+0.03&&inside(along(pose)))return true;
    // Pada sprint, cek lintasan collision aktual, bukan garis pintas
    // antara posisi awal/akhir yang dapat memotong sudut dinding.
    if(!pose.ghost&&pose.path?.length>1) {
      for(let i=1;i<pose.path.length;i++) {
        const start=pose.path[i-1],end=pose.path[i];
        let from=0,to=1;
        const clip=(a,b,min,max)=>{
          const delta=b-a;
          if(Math.abs(delta)<1e-8)return a>=min&&a<=max;
          const t0=(min-a)/delta,t1=(max-a)/delta;
          from=Math.max(from,Math.min(t0,t1));to=Math.min(to,Math.max(t0,t1));
          return from<=to;
        };
        if(clip(distance(start),distance(end),-margin-0.03,margin+0.03)&&
            clip(along(start),along(end),lo+margin-1e-6,hi-margin+1e-6))return true;
      }
    }
    if(previous&&pose.ghost) {
      const a=distance(previous), b=distance(pose);
      if(a*b<=0&&Math.abs(a-b)>1e-8) {
        const t=a/(a-b);
        return inside(along(previous)+(along(pose)-along(previous))*t);
      }
    }
    return false;
  }
  return {snap,entry,touches,pointDistance,screenSegment};
})();

// Editor dua langkah: pilih ruas asal, pilih map, lalu ruas keluar.
// Pasangan baru dibuat atomik setelah kedua ruas valid.
function createPortalEditor({canvas,camera,renderer,getPolygon,getMapId,ensureMap,getStore,openDestination,loadMap,changed,notify}) {
  const button=document.getElementById('portalTool');
  const hint=document.getElementById('portalHint'), label=document.getElementById('portalHintText');
  const confirm=document.getElementById('portalConfirm'), cancel=document.getElementById('portalCancel');
  let active=false,source=null,selected=null,drag=null;
  function update() {
    hint.hidden=!active;
    confirm.hidden=!selected;
    confirm.disabled=!!selected&&WorldMaps.length(selected.segment)<WorldMaps.minPortalWidth;
    button.setAttribute('aria-pressed',String(active));
    label.textContent=selected?'Ruas '+WorldMaps.length(selected.segment)+' petak · geser kedua titik':
      source?'Pilih garis keluar pada peta tujuan.':'Pilih garis tepi peta untuk portal.';
    confirm.title=source?'Pasang keluar':'Sambungkan';confirm.setAttribute('aria-label',confirm.title);
    renderer.setPortalPreview(selected?.segment||null);
  }
  function stop() {
    if(drag && canvas.hasPointerCapture?.(drag.id)) canvas.releasePointerCapture(drag.id);
    drag=null; source=null; selected=null;active=false;
    update();
  }
  function toggle() {
    if(active) { stop();return; }
    if(!getPolygon())return;
    active=true;update();
  }
  function screenPoint(event) {
    const r=canvas.getBoundingClientRect();
    return [event.clientX-r.left,event.clientY-r.top];
  }
  button.onclick=toggle;
  cancel.onclick=stop;
  canvas.addEventListener('pointerdown',e=>{
    if(!active||e.button!==0||e.isPrimary===false)return;
    e.preventDefault();e.stopImmediatePropagation?.();
    const p=screenPoint(e);
    if(selected) {
      const coords=WorldPortal.screenSegment(camera,selected.segment);
      const ends=[[coords[0],coords[1]],[coords[2],coords[3]]];
      const d=ends.map(q=>Math.hypot(p[0]-q[0],p[1]-q[1]));
      if(Math.min(...d)<=10) {
        drag={index:d[0]<=d[1]?0:2,id:e.pointerId};
        try{canvas.setPointerCapture(e.pointerId);}catch{}
        return;
      }
    }
    const snap=WorldPortal.snap(camera,getPolygon(),p);
    if(snap&&WorldMaps.length(snap.edge)>=WorldMaps.minPortalWidth) {
      selected={edge:snap.edge,segment:WorldMaps.segmentAt(snap.edge,snap.point)};
      update();
    }
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(!active)return;
    const p=screenPoint(e);
    if(drag&&drag.id===e.pointerId) {
      e.preventDefault();e.stopImmediatePropagation?.();
      const world=camera.world(...p), q=WorldMaps.project(world,selected.edge).point;
      const axis=selected.edge[0]===selected.edge[2]?1:0;
      selected.segment[drag.index+axis]=Math.round(q[axis]);
      update();
    } else if(!selected) {
      const snap=WorldPortal.snap(camera,getPolygon(),p);
      renderer.setPortalPreview(null,snap?.edge||null);
    }
  },true);
  function end(e) {
    if(drag?.id!==e.pointerId)return;
    if(canvas.hasPointerCapture?.(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    drag=null;
  }
  canvas.addEventListener('pointerup',end,true);
  canvas.addEventListener('pointercancel',end,true);
  confirm.onclick=()=>{
    if(!selected||!active)return;
    const map=ensureMap();
    if(!map)return;
    const endpoint={mapId:map.id,segment:selected.segment.slice()};
    if(!WorldMaps.validSegment(endpoint.segment,map.polygon)||
        getStore().portals(map.id).some(p=>WorldMaps.overlap(p.segment,endpoint.segment))) {
      notify('Ruas portal minimal 3 petak dan tidak boleh bertumpuk.');return;
    }
    if(!source) {
      source=endpoint; selected=null; active=false;update();
      openDestination(map.id,id=>{
        if(!source)return;
        loadMap(id,true);
        active=true;update();
      },stop);
    } else {
      try {
        getStore().link(source,endpoint);
        stop();changed();notify('Portal terhubung dua arah.');
      } catch(error) { notify(error.message); }
    }
  };
  canvas.addEventListener('contextmenu',e=>{
    const mapId=getMapId();
    const p=screenPoint(e);
    const portal=getStore().portals(mapId).find(q=>WorldPortal.pointDistance(p,WorldPortal.screenSegment(camera,q.segment))<=8);
    if(!portal)return;
    e.preventDefault();
    getStore().unlink(portal.id);changed();notify('Pasangan portal dihapus.');
  });
  return {toggle,stop,get active(){return active;}};
}
