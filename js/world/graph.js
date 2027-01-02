'use strict';

function createWorldGraph({getStore,getActiveId,stopPlayer,portalChanged,graphChanged}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('graphDialog'),canvas=byId('graphCanvas'),ctx=canvas.getContext('2d');
  const hint=byId('graphHint'),actions=byId('graphEditActions'),widthInput=byId('graphWidth'),connect=byId('graphConnect');
  const linkActions=byId('graphLinkActions'),deleteButton=byId('graphDeleteLink');
  const mapActions=byId('graphMapActions'),nameEditor=byId('graphNameEditor'),mapIdLabel=byId('graphMapId'),nameInput=byId('graphName'),renameButton=byId('graphRename');
  const mapLabel=id=>{const m=getStore().get(id);return m?.name||id;};
  let selectedLink=null,hoverLink=null,editingId=null,deletePending=false,keepSource=null,keepTarget=null;
  let source=null,target=null,sourceEnd=null,targetEnd=null,hover=null,portalWidth=WorldMaps.defaultPortalWidth,widthExplicit=false,message='',draftPath=null;
  let layout=null,scale=1,fitScale=1,ox=0,oy=0,width=0,height=0,drag=null;
  let selected=null,signature=null,renaming=false;
  // An overlapping arrangement lives only inside this dialog. The store
  // (and therefore session/export) always retains the last valid layout.
  let pendingPositions=null,conflicts=new Set();
  function positionsWith(mapId,destination) {
    return layout.positions.map(p=>p.mapId===mapId?{mapId,...destination}:p);
  }
  function findConflicts(positions) {
    const records=new Map(getStore().all().map(m=>[m.id,m])),bad=new Set();
    for(let i=0;i<positions.length;i++) {
      const a=positions[i],map=records.get(a.mapId);
      for(let j=i+1;j<positions.length;j++) {
        const b=positions[j],other=records.get(b.mapId);
        if(map&&other&&WorldMaps.footprintsOverlap(map.polygon,a.u,a.v,other.polygon,b.u,b.v)){
          bad.add(a.mapId);bad.add(b.mapId);
        }
      }
    }
    return bad;
  }
  function orderedMaps(maps,top) {
    if(!top)return maps;
    return [...maps.filter(m=>m.id!==top),...maps.filter(m=>m.id===top)];
  }
  const screen=([x,y])=>[x*scale+ox,y*scale+oy];
  function trace(points) {
    ctx.beginPath();
    points.forEach((p,i)=>{const [x,y]=screen(p);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
  }
  function line(a,b,color,weight=1) {
    trace([a,b]);ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
  }
  function drawGrid() {
    // Draw only the visible part of the infinite grid, with adaptive
    // spacing when zoomed far out. Drag still snaps to ONE tile.
    const corners=[[0,0],[width,0],[width,height],[0,height]].map(([x,y])=>
      WorldLayout.unproject([(x-ox)/scale,(y-oy)/scale]));
    const us=corners.map(p=>p[0]),vs=corners.map(p=>p[1]);
    const l=Math.floor(Math.min(...us)),r=Math.ceil(Math.max(...us)),
      t=Math.floor(Math.min(...vs)),b=Math.ceil(Math.max(...vs));
    let step=1;
    while(step*scale<7)step*=2;
    ctx.beginPath();
    const gridLine=(a,b)=>{ctx.moveTo(...screen(WorldLayout.project(a)));ctx.lineTo(...screen(WorldLayout.project(b)));};
    for(let u=Math.floor(l/step)*step;u<=r;u+=step)gridLine([u,t],[u,b]);
    for(let v=Math.floor(t/step)*step;v<=b;v+=step)gridLine([l,v],[r,v]);
    ctx.strokeStyle='#929ca31a';ctx.lineWidth=1;ctx.stroke();
  }
  function render() {
    if(!dialog.open||!layout||!width||!height)return;
    ctx.clearRect(0,0,width,height);
    drawGrid();
    if(!layout.maps.length)return;
    const moving=drag?.moved&&drag.mapId&&drag.target?drag:null;
    const delta=moving?WorldLayout.project([moving.target.u-moving.origin[0],moving.target.v-moving.origin[1]]):[0,0];
    const translate=p=>[p[0]+delta[0],p[1]+delta[1]];
    // Move the actual footprint, not a block. Attached cable endpoints
    // follow the preview; full obstacle routing is recalculated on drop.
    const displayedMaps=orderedMaps(layout.maps,moving?.mapId||(pendingPositions?selected:null))
      .map(m=>m.id===moving?.mapId?{...m,points:m.points.map(translate)}:m);
    const displayedConflicts=moving?moving.conflicts:conflicts;
    const displayedLinks=layout.links.map(l=>{
      if(!moving||l.a.mapId!==moving.mapId&&l.b.mapId!==moving.mapId)return l;
      const move=e=>e.mapId===moving.mapId?{...e,point:translate(e.point),segment:e.segment.map(translate)}:e;
      const a=move(l.a),b=move(l.b);return {...l,a,b,path:[a.point,b.point]};
    });
    // Connections, silhouettes and their actual portal segments.
    for(const link of displayedLinks) {
      if(link.id===editingId)continue;
      const highlighted=link.id===selectedLink||link.id===hoverLink;
      trace(link.path);ctx.strokeStyle=highlighted?'#fbbf72':'#579de3b3';ctx.lineWidth=highlighted?2.5:1.5;ctx.stroke();
    }
    for(const m of displayedMaps) {
      const active=m.id===getActiveId();
      trace(m.points);ctx.closePath();
      ctx.fillStyle='#929ca339';ctx.fill();
      ctx.strokeStyle=displayedConflicts.has(m.id)?'#e28c87':m.id===selected?'#e3ecf5':'#81909e';
      ctx.lineWidth=m.id===selected?1.8:1;ctx.stroke();
      const record=getStore().get(m.id);
      const xs=m.points.map(p=>p[0]),ys=m.points.map(p=>p[1]);
      const center=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
      const [sx,sy]=screen(center),halfWidth=(Math.max(...xs)-Math.min(...xs))*scale;
      if(halfWidth>20) {
        const named=Boolean(record?.name&&record.name!==m.id),y=sy+Math.min(halfWidth*0.23,halfWidth/2-7);
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.font='11px system-ui';ctx.fillStyle=active?'#c7dcf2':'#e1e8f0';
        ctx.strokeStyle='#16181c';ctx.lineWidth=3;
        const draw=(label,yy)=>{ctx.strokeText?.(label,sx,yy,Math.max(1,halfWidth-6));ctx.fillText(label,sx,yy,Math.max(1,halfWidth-6));};
        if(named){draw(record.name,y-6);ctx.font='10px system-ui';ctx.fillStyle='#afc1d0';draw(m.id,y+7);}
        else draw(m.id,y);
      }
    }
    for(const link of displayedLinks)for(const e of [link.a,link.b]) {
      if(link.id===editingId)continue;
      const [a,b]=e.segment;
      if(link.id===selectedLink||link.id===hoverLink)line(a,b,'#fbbf72',5);
      // Exactly six alternating stripes, drawn on the true mapped segment.
      for(let i=0;i<6;i++) {
        const at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        line(at(i/6),at((i+1)/6),i%2?'#f4f7fa':'#2684ff',2);
      }
      const p=screen(e.point);
      ctx.beginPath();ctx.arc(...p,2.2,0,Math.PI*2);ctx.fillStyle='#70bdff';ctx.fill();
    }
    if(draftPath){trace(draftPath);ctx.strokeStyle='#fbbf72';ctx.lineWidth=1.5;ctx.stroke();}
    if(hover) {
      const map=layout.maps.find(m=>m.id===hover.mapId);
      const w=widthExplicit?portalWidth:(!source||hover.mapId===source.mapId?
        preferred(hover):Math.min(preferred(source),maximum(hover)));
      const end=GraphPortal.available(getStore(),hover,w,editingId);
      if(map)line(...GraphPortal.segmentPoints(map,end?.segment||hover.edge),end?'#a3d7ff':'#e28c87',3);
    }
    for(const endpoint of [sourceEnd,targetEnd])if(endpoint) {
      const map=layout.maps.find(m=>m.id===endpoint.mapId);
      if(map) {
        const ends=GraphPortal.segmentPoints(map,endpoint.segment);
        line(...ends,'#fbbf72',4);
        for(const p of ends){ctx.beginPath();ctx.arc(...screen(p),3,0,Math.PI*2);ctx.fillStyle='#f5f5f5';ctx.fill();}
      }
    }
  }
  function updateFitScale() {
    if(!layout?.bounds||!width||!height)return false;
    const b=layout.bounds,margin=Math.min(30,width/5,height/5);
    fitScale=Math.min(32,(width-2*margin)/Math.max(1,b.right-b.left),(height-2*margin)/Math.max(1,b.bottom-b.top));
    return true;
  }
  function fit() {
    if(!updateFitScale()){render();return;}
    const b=layout.bounds;scale=fitScale;
    ox=width/2-(b.left+b.right)/2*scale;oy=height/2-(b.top+b.bottom)/2*scale;
    render();
  }
  function resize() {
    if(!dialog.open)return;
    const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;
    if(!w||!h)return;
    const ratio=window.devicePixelRatio||1;
    if(w===width&&h===height&&canvas.width===Math.round(w*ratio)&&canvas.height===Math.round(h*ratio))return;
    // Keep the same world center and scale when editor toolbars open/close.
    ox+=(w-width)/2;oy+=(h-height)/2;
    width=w;height=h;canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);updateFitScale();render();
  }
  function updateMapActions() {
    const m=getStore().get(selected),available=Boolean(m&&!source&&!selectedLink);
    mapActions.hidden=!available||renaming;
    nameEditor.hidden=!available||!renaming;
    mapIdLabel.textContent=m?'ID: '+m.id:'';
    renameButton.disabled=!available;
    nameInput.disabled=!available;
  }
  function choose(id) {
    const next=layout?.maps.some(m=>m.id===id)?id:null;
    if(next!==selected)renaming=false;
    selected=next;
    const m=getStore().get(selected);
    nameInput.value=m?.name||'';nameInput.placeholder=m?.id||'Nama map';
    updateMapActions();render();
  }
  function renameSelected() {
    if(!selected||source||!renaming)return;
    try {
      getStore().rename(selected,nameInput.value);
      renaming=false;
      message='Nama map disimpan.';graphChanged();refresh(true,true);
    } catch(error){message=error.message;updateDraft();}
  }
  renameButton.onclick=()=>{
    if(!selected||source||selectedLink)return;
    renaming=true;message='';nameInput.value=getStore().get(selected)?.name||'';
    updateDraft();nameInput.focus();
  };
  byId('graphRenameSave').onclick=renameSelected;
  byId('graphRenameCancel').onclick=()=>{renaming=false;message='';updateDraft();};
  nameInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();renameSelected();}});
  const record=id=>getStore().allLinks().find(l=>l.id===id)||null;
  const available=(selection,w=portalWidth)=>GraphPortal.available(getStore(),selection,w,editingId);
  const maximum=selection=>GraphPortal.maxWidth(getStore(),selection,editingId);
  const preferred=selection=>GraphPortal.preferredWidth(getStore(),selection,editingId);
  function updateDraft() {
    const store=getStore();
    sourceEnd=keepSource||available(source);
    targetEnd=keepTarget||available(target);
    draftPath=null;
    if(sourceEnd&&targetEnd) {
      const ends=[sourceEnd,targetEnd].map(e=>GraphPortal.mid(GraphPortal.segmentPoints(layout.maps.find(m=>m.id===e.mapId),e.segment)));
      const obstacles=layout.maps.map(m=>{
        const x=m.points.map(p=>p[0]),y=m.points.map(p=>p[1]);
        return {...m,box:{left:Math.min(...x),right:Math.max(...x),top:Math.min(...y),bottom:Math.max(...y)}};
      });
      draftPath=WorldLayout.route(...ends,obstacles,layout.links.filter(l=>l.id!==editingId).map(l=>l.path));
    }
    const link=record(selectedLink);
    actions.hidden=!source;linkActions.hidden=!link||Boolean(source);
    updateMapActions();
    deleteButton.title=deletePending?'Konfirmasi hapus':'Hapus portal';
    deleteButton.setAttribute('aria-label',deleteButton.title);
    deleteButton.setAttribute('data-confirm',String(deletePending));
    connect.title=editingId?'Simpan perubahan':'Sambungkan';
    connect.setAttribute('aria-label',connect.title);
    connect.disabled=!(sourceEnd&&targetEnd&&sourceEnd.mapId!==targetEnd.mapId);
    widthInput.value=String(portalWidth);
    widthInput.max=String(source?Math.max(WorldMaps.minPortalWidth,maximum(source),keepSource?WorldMaps.length(keepSource.segment):0):Polygon.maxSize);
    hint.textContent=(pendingPositions?'Peta bertumpuk · posisi belum disimpan. ':'')+(message||(!layout?.maps.length?'Belum ada peta tersimpan.':source?(
      editingId?'Edit portal · pilih ruas atau atur lebar.':
      targetEnd?'Klik ikon centang untuk menyambungkan.':
      'Pilih map atau ruas tujuan.'):
      link?(deletePending?'Klik ikon hapus sekali lagi.':link.id+' · '+mapLabel(link.a.mapId)+' ↔ '+mapLabel(link.b.mapId)):
      'Klik tepi untuk portal (min. 1 petak) · Seret peta untuk memindahkan'));
    render();
  }
  function cancelDraft(text='') {
    source=target=sourceEnd=targetEnd=hover=keepSource=keepTarget=null;
    selectedLink=hoverLink=editingId=null;deletePending=false;renaming=false;
    draftPath=null;portalWidth=WorldMaps.defaultPortalWidth;widthExplicit=false;message=text;updateDraft();
  }
  function selectLink(id) {
    if(source)return;
    selectedLink=record(id)?id:null;deletePending=false;message='';renaming=false;
    hover=null;updateDraft();
  }
  function editLink() {
    const link=record(selectedLink);if(!link||source)return;
    const store=getStore();
    const a=GraphPortal.fromEndpoint(store,link.a),b=GraphPortal.fromEndpoint(store,link.b);
    if(!a||!b){message='Ruas portal tidak valid.';updateDraft();return;}
    source=a;target=b;editingId=link.id;deletePending=false;hover=hoverLink=null;message='';
    // Preserve exact imported widths and coordinates until the user edits them.
    keepSource=link.a;keepTarget=link.b;portalWidth=WorldMaps.length(link.a.segment);widthExplicit=true;
    choose(link.a.mapId);updateDraft();
  }
  function selectTarget(id) {
    choose(id);
    if(!source){selectLink(null);return;}
    if(id===source.mapId||!sourceEnd)return;
    const requested=widthExplicit?Math.max(WorldMaps.minPortalWidth,Math.round(portalWidth)):preferred(source);
    let w=requested;
    const candidate=()=>GraphPortal.nearestTarget(getStore(),layout,keepSource||available(source,w),id,w,editingId);
    target=candidate();
    // For a new automatic portal, a narrow destination may reduce both
    // ends to 2 or 1 tile. Explicit edits keep the requested width.
    while(!target&&!widthExplicit&&w>WorldMaps.minPortalWidth){
      w--;target=candidate();
    }
    keepTarget=null;portalWidth=target?w:requested;message=target?'':'Tidak ada ruas bebas dengan lebar tersebut di '+id+'.';
    updateDraft();
  }
  function clickEdge(edge) {
    if(!source||edge.mapId===source.mapId) {
      const max=maximum(edge);
      if(!max){message='Ruas kosong minimal 1 petak diperlukan.';updateDraft();return;}
      source=edge;keepSource=null;portalWidth=widthExplicit?
        Math.min(Math.max(WorldMaps.minPortalWidth,Math.round(portalWidth)),max):
        preferred(edge);message='';
      if(!editingId){target=null;keepTarget=null;selectedLink=null;}
      choose(edge.mapId);updateDraft();return;
    }
    const w=widthExplicit?Math.max(WorldMaps.minPortalWidth,Math.round(portalWidth)):
      Math.min(preferred(source),maximum(edge));
    if(!available(edge,w)) {
      message='Ruas tujuan tidak cukup lebar atau sudah terpakai.';updateDraft();return;
    }
    target=edge;keepTarget=null;portalWidth=w;message='';choose(edge.mapId);updateDraft();
  }
  function changeWidth() {
    if(!source)return;
    const n=Number(widthInput.value);
    if(!Number.isFinite(n))return;
    const max=maximum(source);
    if(max<WorldMaps.minPortalWidth){message='Tidak ada ruas asal bebas dengan lebar bulat.';updateDraft();return;}
    portalWidth=Math.min(max,Math.max(WorldMaps.minPortalWidth,Math.round(n)));widthExplicit=true;
    keepSource=keepTarget=null;message='';
    if(target&&!available(target)) {
      const id=target.mapId,end=available(source);
      target=GraphPortal.nearestTarget(getStore(),layout,end,id,portalWidth,editingId);
      if(!target)message='Tidak ada ruas tujuan dengan lebar tersebut.';
    }
    updateDraft();
  }
  connect.onclick=()=>{
    if(connect.disabled||!sourceEnd||!targetEnd)return;
    try {
      const editing=Boolean(editingId);
      if(editing)getStore().updateLink(editingId,sourceEnd,targetEnd);
      else getStore().link(sourceEnd,targetEnd);
      cancelDraft(editing?'Perubahan portal disimpan.':'Portal terhubung dua arah.');
      portalChanged();refresh();
    }catch(error){message=error.message;updateDraft();}
  };
  byId('graphEditLink').onclick=editLink;
  deleteButton.onclick=()=>{
    const link=record(selectedLink);if(!link||source)return;
    if(!deletePending){deletePending=true;message='';updateDraft();return;}
    getStore().unlink(link.id);cancelDraft('Pasangan portal dihapus.');portalChanged();refresh();
  };
  byId('graphDeselectLink').onclick=()=>cancelDraft();
  byId('graphCancel').onclick=()=>cancelDraft();
  widthInput.oninput=changeWidth;
  widthInput.onchange=()=>{changeWidth();widthInput.value=String(portalWidth);};
  function refresh(force=false,keepView=true) {
    if(!dialog.open)return;
    const store=getStore(),maps=store.all(),links=store.allLinks(),active=getActiveId();
    const positions=store.graphPositions();
    const key=JSON.stringify([maps,links,active,positions,pendingPositions]);
    if(!force&&signature===key){render();return;}
    // In draft mode use exact overlapping offsets, not auto-placement.
    layout=WorldLayout.layout(maps,links,active,pendingPositions||positions,Boolean(pendingPositions));
    if(pendingPositions){
      pendingPositions=layout.positions;
      conflicts=findConflicts(pendingPositions);
      if(!conflicts.size){
        store.setGraphPositions(pendingPositions);pendingPositions=null;graphChanged();
      }
    }else if(JSON.stringify(positions)!==JSON.stringify(layout.positions)) {
      store.setGraphPositions(layout.positions);graphChanged();
    }
    signature=JSON.stringify([maps,links,active,store.graphPositions(),pendingPositions]);
    if(source||target)cancelDraft();
    const old=selected;
    if(!record(selectedLink))selectedLink=null;
    choose(maps.some(m=>m.id===old)?old:active||layout.maps[0]?.id);
    resize();if(!keepView)fit();else updateFitScale();updateDraft();
  }
  function show() {
    stopPlayer();
    if(!dialog.open){
      pendingPositions=null;conflicts=new Set();signature=null;
      dialog.showModal();
    }
    cancelDraft();refresh(true,false);
  }
  function zoom(factor,x=width/2,y=height/2) {
    if(!layout)return;
    const next=Math.max(Math.min(fitScale*0.25,scale),Math.min(Math.max(fitScale*20,32,scale),scale*factor)),ratio=next/scale;
    ox=x-(x-ox)*ratio;oy=y-(y-oy)*ratio;scale=next;render();
  }
  const point=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  const worldPoint=e=>{const [x,y]=point(e);return [(x-ox)/scale,(y-oy)/scale];};
  function mapUnderPointer(e) {
    if(!layout)return null;
    const p=worldPoint(e);
    return orderedMaps(layout.maps,pendingPositions?selected:null).findLast(m=>WorldLayout.contains(m.points,...p))||null;
  }
  function edgeAt(e) {
    if(!layout)return null;
    // Preserve readable hit areas at overview zoom without mistaking a tiny
    // map's interior for a contour click.
    const m=mapUnderPointer(e),tolerance=9/scale;
    if(!m)return GraphPortal.snap(getStore(),layout,worldPoint(e),tolerance);
    const uv=m.points.map(WorldLayout.unproject),xs=uv.map(p=>p[0]),ys=uv.map(p=>p[1]);
    const span=Math.min(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys));
    return GraphPortal.snap(getStore(),layout,worldPoint(e),Math.min(tolerance,Math.max(0.25,span*0.25)),m.id);
  }
  const linkAt=e=>layout?GraphPortal.pickLink(layout,worldPoint(e),mapUnderPointer(e)?Math.min(7/scale,1.8):7/scale):null;
  function dragTarget(e,d) {
    const [x,y]=point(e);
    const [du,dv]=WorldLayout.unproject([(x-d.startX)/scale,(y-d.startY)/scale]);
    return {u:d.origin[0]+Math.round(du),v:d.origin[1]+Math.round(dv)};
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==1||drag)return;
    const [x,y]=point(e),map=e.button===0&&!source?mapUnderPointer(e):null;
    drag={id:e.pointerId,x,y,startX:x,startY:y,moved:false,button:e.button,mapId:map?.id||null,origin:map?.offset||null,target:null,conflicts:conflicts};
    canvas.setPointerCapture?.(e.pointerId);canvas.classList.add('drag');e.preventDefault();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag){hoverLink=source?null:linkAt(e);hover=hoverLink?null:edgeAt(e);render();return;}
    if(drag.id!==e.pointerId)return;
    const [x,y]=point(e);
    if(Math.hypot(x-drag.startX,y-drag.startY)>4)drag.moved=true;
    if(drag.moved){
      hover=hoverLink=null;
      if(drag.mapId){
        const next=dragTarget(e,drag);
        if(next.u!==drag.target?.u||next.v!==drag.target?.v){
          drag.target=next;
          drag.conflicts=findConflicts(positionsWith(drag.mapId,next));
        }
      }
      else{ox+=x-drag.x;oy+=y-drag.y;}
      render();
    }
    drag.x=x;drag.y=y;
  });
  function end(e,canceled=false) {
    if(drag?.id!==e.pointerId)return;
    const was=drag;drag=null;canvas.classList.remove('drag');
    if(canvas.hasPointerCapture?.(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(was.moved&&was.mapId) {
      const destination=!canceled?dragTarget(e,was):null;
      if(destination&&WorldMaps.validPosition(destination.u,destination.v)) {
        pendingPositions=positionsWith(was.mapId,destination);
        selected=was.mapId;message='';
        refresh(true,true);
      } else render();
      return;
    }
    if(!canceled&&!was.moved&&was.button===0) {
      const wire=source?null:linkAt(e);if(wire){selectLink(wire);return;}
      const edge=edgeAt(e);
      if(edge){clickEdge(edge);return;}
      const m=mapUnderPointer(e);
      const mapId=m?.id;
      if(mapId)selectTarget(mapId);else if(!source)selectLink(null);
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
  canvas.addEventListener('pointerleave',()=>{hover=hoverLink=null;render();});
  dialog.addEventListener('close',()=>{
    drag=null;pendingPositions=null;conflicts=new Set();signature=null;
    canvas.classList.remove('drag');cancelDraft();
  });
  dialog.addEventListener('cancel',e=>{if(source||selectedLink||renaming){e.preventDefault();cancelDraft();}});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('keydown',e=>{
    if(e.altKey&&e.key.toLowerCase()==='m'){e.preventDefault();e.stopPropagation();dialog.close();}
  });
  new ResizeObserver(resize).observe(canvas);
  return {show,refresh,get open(){return dialog.open;}};
}
