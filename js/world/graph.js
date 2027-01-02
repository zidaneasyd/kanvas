'use strict';

function createWorldGraph({getStore,getActiveId,stopPlayer,portalChanged,graphChanged}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('graphDialog'),canvas=byId('graphCanvas'),select=byId('graphSelect');
  const summary=byId('graphSummary'),ctx=canvas.getContext('2d');
  const hint=byId('graphHint'),actions=byId('graphEditActions'),widthInput=byId('graphWidth'),connect=byId('graphConnect');
  const linkSelect=byId('graphLinkSelect'),linkActions=byId('graphLinkActions'),deleteButton=byId('graphDeleteLink');
  const details=byId('graphMapDetails'),mapIdLabel=byId('graphMapId'),nameInput=byId('graphName'),renameButton=byId('graphRename');
  const mapLabel=id=>{const m=getStore().get(id);return m?.name||id;};
  let selectedLink=null,hoverLink=null,editingId=null,deletePending=false,keepSource=null,keepTarget=null;
  let source=null,target=null,sourceEnd=null,targetEnd=null,hover=null,portalWidth=2,message='',draftPath=null;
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
    // Equal-sized isometric blocks behind the actual map silhouettes.
    for(const block of layout.blocks) {
      const from=drag?.moved&&drag.mapId&&drag.mapId===block.mapId;
      const to=drag?.moved&&drag.mapId&&drag.target?.u===block.u&&drag.target?.v===block.v;
      trace(block.points);ctx.closePath();
      ctx.fillStyle=to?'#70bdff38':from?'#fbbf7230':block.mapId?'#71859a20':'#71859a0c';ctx.fill();
      ctx.strokeStyle=to?'#70bdff':from?'#fbbf72':'#71859a48';ctx.lineWidth=to||from?1.8:1;ctx.stroke();
    }
    // Connections, silhouettes and their actual portal segments.
    for(const link of layout.links) {
      if(link.id===editingId)continue;
      const highlighted=link.id===selectedLink||link.id===hoverLink;
      trace(link.path);ctx.strokeStyle=highlighted?'#fbbf72':'#579de3b3';ctx.lineWidth=highlighted?2.5:1.5;ctx.stroke();
    }
    for(const m of layout.maps) {
      const active=m.id===getActiveId();
      trace(m.points);ctx.closePath();
      ctx.fillStyle=active?'#294a67e6':'#252f3be6';ctx.fill();
      ctx.strokeStyle=m.id===selected?'#e3ecf5':active?'#70bdff':'#81909e';
      ctx.lineWidth=m.id===selected?1.8:1;ctx.stroke();
      const record=getStore().get(m.id);
      const center=WorldLayout.project([m.slot.u*layout.pitch+layout.blockSize/2,m.slot.v*layout.pitch+layout.blockSize/2]);
      const [sx,sy]=screen(center),halfWidth=layout.blockSize*scale;
      if(halfWidth>20) {
        const named=Boolean(record?.name&&record.name!==m.id),y=sy+Math.min(halfWidth*0.23,halfWidth/2-7);
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.font='11px system-ui';ctx.fillStyle='#e1e8f0';
        ctx.strokeStyle='#16181c';ctx.lineWidth=3;
        const draw=(label,yy)=>{ctx.strokeText?.(label,sx,yy,Math.max(1,halfWidth-6));ctx.fillText(label,sx,yy,Math.max(1,halfWidth-6));};
        if(named){draw(record.name,y-6);ctx.font='10px system-ui';ctx.fillStyle='#afc1d0';draw(m.id,y+7);}
        else draw(m.id,y);
      }
    }
    for(const link of layout.links)for(const e of [link.a,link.b]) {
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
    if(drag?.moved&&drag.mapId&&drag.target) {
      const m=layout.maps.find(m=>m.id===drag.mapId);
      const delta=WorldLayout.project([(drag.target.u-m.slot.u)*layout.pitch,(drag.target.v-m.slot.v)*layout.pitch]);
      trace(m.points.map(([x,y])=>[x+delta[0],y+delta[1]]));ctx.closePath();
      ctx.strokeStyle='#e4f2ff';ctx.lineWidth=2;ctx.stroke();
    }
    if(draftPath){trace(draftPath);ctx.strokeStyle='#fbbf72';ctx.lineWidth=1.5;ctx.stroke();}
    if(hover) {
      const map=layout.maps.find(m=>m.id===hover.mapId);
      const end=GraphPortal.available(getStore(),hover,portalWidth,editingId);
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
    fitScale=Math.min((width-2*margin)/Math.max(1,b.right-b.left),(height-2*margin)/Math.max(1,b.bottom-b.top));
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
  function choose(id) {
    selected=layout?.maps.some(m=>m.id===id)?id:null;
    select.value=selected||'';
    const m=getStore().get(selected);
    details.hidden=!m;mapIdLabel.textContent=m?'ID: '+m.id:'';
    nameInput.value=m?.name||'';nameInput.placeholder=m?.id||'Nama map';
    renameButton.disabled=!m||Boolean(source);nameInput.disabled=renameButton.disabled;
    render();
  }
  function renameSelected() {
    if(!selected||source)return;
    try {
      getStore().rename(selected,nameInput.value);
      message='Nama map disimpan.';graphChanged();refresh(true,true);
    } catch(error){message=error.message;updateDraft();}
  }
  renameButton.onclick=renameSelected;
  nameInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();renameSelected();}});
  const record=id=>getStore().allLinks().find(l=>l.id===id)||null;
  const available=(selection,w=portalWidth)=>GraphPortal.available(getStore(),selection,w,editingId);
  const maximum=selection=>GraphPortal.maxWidth(getStore(),selection,editingId);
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
    renameButton.disabled=!selected||Boolean(source);nameInput.disabled=renameButton.disabled;
    linkSelect.disabled=!layout?.links.length||Boolean(source);
    linkSelect.value=selectedLink||'';
    deleteButton.textContent=deletePending?'Konfirmasi hapus':'Hapus';
    connect.textContent=editingId?'Simpan perubahan':'Sambungkan';
    connect.disabled=!(sourceEnd&&targetEnd&&sourceEnd.mapId!==targetEnd.mapId);
    widthInput.value=String(portalWidth);
    widthInput.max=String(source?Math.max(1,maximum(source),keepSource?WorldMaps.length(keepSource.segment):1):Polygon.maxSize);
    hint.textContent=message||(source?(
      editingId?'Edit '+editingId+' · klik ruas asal/tujuan atau map lain. Perubahan lebar berlaku pada kedua ujung.':
      targetEnd?'Tujuan '+mapLabel(targetEnd.mapId)+' · klik ruas lain untuk mengatur titik keluar, lalu Sambungkan.':
      'Asal '+mapLabel(source.mapId)+' · atur lebar dan klik map atau ruas tujuan.'):
      link?(deletePending?'Hapus kedua ujung '+link.id+'?':link.id+' · '+mapLabel(link.a.mapId)+' ↔ '+mapLabel(link.b.mapId)):
      'Klik ruas kontur untuk membuat portal, atau klik sambungan untuk mengeditnya.');
    render();
  }
  function cancelDraft(text='') {
    source=target=sourceEnd=targetEnd=hover=keepSource=keepTarget=null;
    selectedLink=hoverLink=editingId=null;deletePending=false;
    draftPath=null;portalWidth=2;message=text;updateDraft();
  }
  function selectLink(id) {
    if(source)return;
    selectedLink=record(id)?id:null;deletePending=false;message='';
    hover=null;updateDraft();
  }
  function editLink() {
    const link=record(selectedLink);if(!link||source)return;
    const store=getStore();
    const a=GraphPortal.fromEndpoint(store,link.a),b=GraphPortal.fromEndpoint(store,link.b);
    if(!a||!b){message='Ruas portal tidak valid.';updateDraft();return;}
    source=a;target=b;editingId=link.id;deletePending=false;hover=hoverLink=null;message='';
    // Preserve exact imported widths and coordinates until the user edits them.
    keepSource=link.a;keepTarget=link.b;portalWidth=WorldMaps.length(link.a.segment);
    choose(link.a.mapId);updateDraft();
  }
  function selectTarget(id) {
    choose(id);
    if(!source){selectLink(null);return;}
    if(id===source.mapId||!sourceEnd)return;
    const w=Math.max(1,Math.round(portalWidth));
    target=GraphPortal.nearestTarget(getStore(),layout,sourceEnd,id,w,editingId);
    keepTarget=null;portalWidth=w;message=target?'':'Tidak ada ruas bebas dengan lebar tersebut di '+id+'.';
    updateDraft();
  }
  function clickEdge(edge) {
    if(!source||edge.mapId===source.mapId) {
      const max=maximum(edge);
      if(!max){message='Ruas ini sudah penuh.';updateDraft();return;}
      source=edge;keepSource=null;portalWidth=Math.min(Math.max(1,Math.round(portalWidth)),max);message='';
      if(!editingId){target=null;keepTarget=null;selectedLink=null;}
      choose(edge.mapId);updateDraft();return;
    }
    const w=Math.max(1,Math.round(portalWidth));
    if(!available(edge,w)) {
      message='Ruas tujuan tidak cukup lebar atau sudah terpakai.';updateDraft();return;
    }
    target=edge;keepTarget=null;portalWidth=w;message='';choose(edge.mapId);updateDraft();
  }
  function changeWidth() {
    if(!source)return;
    const n=Number(widthInput.value);
    if(!Number.isFinite(n)||n<1)return;
    const max=maximum(source);
    if(max<1){message='Tidak ada ruas asal bebas dengan lebar bulat.';updateDraft();return;}
    portalWidth=Math.min(max,Math.max(1,Math.round(n)));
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
  linkSelect.onchange=()=>selectLink(linkSelect.value);
  function refresh(force=false,keepView=true) {
    if(!dialog.open)return;
    const store=getStore(),maps=store.all(),links=store.allLinks(),active=getActiveId();
    const slots=store.graphSlots();
    const key=JSON.stringify([maps,links,active,slots]);
    if(!force&&signature===key){render();return;}
    layout=WorldLayout.layout(maps,links,active,slots);
    if(JSON.stringify(slots)!==JSON.stringify(layout.slots)) {
      store.setGraphSlots(layout.slots);
      graphChanged();
    }
    signature=JSON.stringify([maps,links,active,layout.slots]);
    if(source||target)cancelDraft();
    summary.textContent=maps.length?maps.length+' peta · '+links.length+' sambungan':'Belum ada peta tersimpan.';
    byId('graphBlockInfo').textContent=maps.length?layout.blockSize+' × '+layout.blockSize+' petak/blok · celah '+layout.gutter+' petak':'';
    const old=selected;
    select.replaceChildren();
    for(const m of layout.maps) {
      const option=document.createElement('option');option.value=m.id;option.textContent=(mapLabel(m.id)===m.id?m.id:mapLabel(m.id)+' · '+m.id)+(m.id===active?' · Aktif':'');select.append(option);
    }
    select.disabled=!maps.length;
    linkSelect.replaceChildren();
    const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Pilih portal';linkSelect.append(placeholder);
    for(const l of links) {
      const option=document.createElement('option');option.value=l.id;option.textContent=l.id+' · '+mapLabel(l.a.mapId)+' ↔ '+mapLabel(l.b.mapId);linkSelect.append(option);
    }
    if(!record(selectedLink))selectedLink=null;
    choose(maps.some(m=>m.id===old)?old:active||layout.maps[0]?.id);
    resize();if(!keepView)fit();else updateFitScale();updateDraft();
  }
  function show() {
    stopPlayer();
    if(!dialog.open)dialog.showModal();
    cancelDraft();refresh(true,false);
  }
  function zoom(factor,x=width/2,y=height/2) {
    if(!layout?.bounds)return;
    const next=Math.max(Math.min(fitScale*0.25,scale),Math.min(Math.max(fitScale*20,32,scale),scale*factor)),ratio=next/scale;
    ox=x-(x-ox)*ratio;oy=y-(y-oy)*ratio;scale=next;render();
  }
  const point=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
  const worldPoint=e=>{const [x,y]=point(e);return [(x-ox)/scale,(y-oy)/scale];};
  function mapUnderPointer(e) {
    const id=blockAt(e)?.mapId;
    const m=id&&layout.maps.find(m=>m.id===id);
    return m&&WorldLayout.contains(m.points,...worldPoint(e))?m:null;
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
  function blockAt(e) {
    if(!layout?.boardSize)return null;
    const [x,y]=WorldLayout.unproject(worldPoint(e)),u=Math.floor(x/layout.pitch),v=Math.floor(y/layout.pitch);
    if(u<0||v<0||u>=layout.boardSize||v>=layout.boardSize||
        x-u*layout.pitch>layout.blockSize||y-v*layout.pitch>layout.blockSize)return null;
    return layout.blocks[v*layout.boardSize+u];
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==1||drag)return;
    const [x,y]=point(e),block=e.button===0&&!source?blockAt(e):null;
    drag={id:e.pointerId,x,y,startX:x,startY:y,moved:false,button:e.button,mapId:block?.mapId||null,target:null};
    canvas.setPointerCapture?.(e.pointerId);canvas.classList.add('drag');e.preventDefault();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!drag){hoverLink=source?null:linkAt(e);hover=hoverLink?null:edgeAt(e);render();return;}
    if(drag.id!==e.pointerId)return;
    const [x,y]=point(e);
    if(Math.hypot(x-drag.startX,y-drag.startY)>4)drag.moved=true;
    if(drag.moved){
      hover=hoverLink=null;
      if(drag.mapId){drag.target=blockAt(e);}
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
      const destination=!canceled?blockAt(e):null;
      if(destination&&getStore().moveGraphSlot(was.mapId,destination.u,destination.v)){
        message=destination.mapId?'Blok peta ditukar.':'Peta dipindahkan ke blok kosong.';
        selected=was.mapId;refresh(true,true);graphChanged();
      } else render();
      return;
    }
    if(!canceled&&!was.moved&&was.button===0) {
      const wire=source?null:linkAt(e);if(wire){selectLink(wire);return;}
      const edge=edgeAt(e);
      if(edge){clickEdge(edge);return;}
      const m=layout.maps.find(m=>WorldLayout.contains(m.points,...worldPoint(e)));
      const mapId=m?.id||blockAt(e)?.mapId;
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
  select.onchange=()=>selectTarget(select.value);
  canvas.addEventListener('pointerleave',()=>{hover=hoverLink=null;render();});
  dialog.addEventListener('close',()=>{drag=null;canvas.classList.remove('drag');cancelDraft();});
  dialog.addEventListener('cancel',e=>{if(source||selectedLink){e.preventDefault();cancelDraft();}});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('keydown',e=>{
    if(e.altKey&&e.key.toLowerCase()==='m'){e.preventDefault();e.stopPropagation();dialog.close();}
  });
  new ResizeObserver(resize).observe(canvas);
  return {show,refresh,get open(){return dialog.open;}};
}
