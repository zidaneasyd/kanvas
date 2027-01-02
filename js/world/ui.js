'use strict';

function createWorldUI({getStore,getActiveId,hasMap,capture,recall,remove,exportProject,importProject,stopPlayer,notify}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('mapDialog'), list=byId('mapList'), graph=byId('mapGraph');
  const heading=byId('mapDialogTitle'), mapsButton=byId('mapsBtn'), count=byId('mapsCount');
  const shortcuts=byId('shortcutDialog'), actions=byId('mapActions'), errorLine=byId('mapError');
  let view='list', destination=null;
  function thumb(points) {
    const canvas=document.createElement('canvas');
    canvas.width=96;canvas.height=60;
    canvas.className='map-thumb';
    const ctx=canvas.getContext('2d'), proj=points.map(([u,v])=>[u-v,(u+v)*0.5]);
    const xs=proj.map(p=>p[0]),ys=proj.map(p=>p[1]);
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
    const scale=Math.min(86/(maxX-minX),50/(maxY-minY));
    ctx.beginPath();
    proj.forEach(([x,y],i)=>{
      const sx=48+(x-(minX+maxX)/2)*scale,sy=30+(y-(minY+maxY)/2)*scale;
      if(i===0)ctx.moveTo(sx,sy);else ctx.lineTo(sx,sy);
    });
    ctx.closePath();ctx.fillStyle='#263445';ctx.fill();ctx.strokeStyle='#70bdff';ctx.stroke();
    return canvas;
  }
  function button(label,fn) {
    const el=document.createElement('button');el.type='button';el.textContent=label;el.onclick=fn;return el;
  }
  function select(id) {
    if(destination) {
      const callback=destination.select;
      destination=null; dialog.close();callback(id);
    } else { dialog.close();recall(id); }
  }
  function mapCard(map) {
    const el=button('',()=>select(map.id));el.className='map-card';
    const details=document.createElement('span');
    const title=document.createElement('strong');
    title.textContent=map.id;
    const info=document.createElement('small');
    info.textContent=map.area+' petak · '+getStore().portals(map.id).length+' portal'+
      (map.id===getActiveId()?' · Aktif':'');
    details.append(title,info);el.append(thumb(map.polygon),details);
    return el;
  }
  function render() {
    const store=getStore(),maps=store.all();
    const choosing=Boolean(destination);
    heading.textContent=choosing?'Pilih peta tujuan':view==='graph'?'Sambungan antar peta':'Peta tersimpan';
    actions.hidden=choosing;
    errorLine.hidden=true;errorLine.textContent='';
    list.hidden=view==='graph'&&!choosing;graph.hidden=!list.hidden;
    byId('mapListBtn').setAttribute('aria-pressed',String(view==='list'));
    byId('mapGraphBtn').setAttribute('aria-pressed',String(view==='graph'));
    byId('captureMapBtn').disabled=!hasMap();
    list.replaceChildren();graph.replaceChildren();
    if(!list.hidden) {
      const visible=maps.filter(m=>!choosing||m.id!==destination.exclude);
      if(!visible.length) {
        const empty=document.createElement('p');empty.textContent=choosing?
          'Simpan peta lain dahulu sebelum menghubungkan portal.':'Belum ada peta tersimpan.';
        list.append(empty);
      }
      for(const map of visible) {
        const row=document.createElement('div');row.className='map-row';row.append(mapCard(map));
        if(!choosing) {
          const del=button('×',()=>{remove(map.id);render();});
          del.className='map-delete';del.title='Hapus '+map.id;del.setAttribute('aria-label',del.title);
          row.append(del);
        }
        list.append(row);
      }
      return;
    }
    if(!maps.length) { graph.textContent='Belum ada peta tersimpan.';return; }
    const columnCount=Math.min(4,Math.max(1,Math.ceil(Math.sqrt(maps.length))));
    const cellW=154, cellH=120, w=columnCount*cellW,h=Math.ceil(maps.length/columnCount)*cellH;
    const stage=document.createElement('div');stage.className='map-graph-stage';
    stage.style.width=w+'px';stage.style.height=h+'px';
    const lines=document.createElement('canvas');lines.width=w;lines.height=h;stage.append(lines);
    const ctx=lines.getContext('2d'), positions=new Map();
    maps.forEach((m,i)=>positions.set(m.id,[(i%columnCount)*cellW+cellW/2,Math.floor(i/columnCount)*cellH+cellH/2]));
    ctx.beginPath();
    for(const link of store.allLinks()) {
      const a=positions.get(link.a.mapId),b=positions.get(link.b.mapId);
      if(a&&b){ctx.moveTo(...a);ctx.lineTo(...b);}
    }
    ctx.strokeStyle='#2684ff';ctx.lineWidth=1.5;ctx.stroke();
    for(const m of maps) {
      const card=mapCard(m),[x,y]=positions.get(m.id);card.className='map-node';
      card.style.left=(x-64)+'px';card.style.top=(y-45)+'px';stage.append(card);
    }
    graph.append(stage);
  }
  function refresh() {
    const n=getStore().all().length;
    count.textContent=String(n);count.hidden=n===0;
    mapsButton.title='Peta tersimpan ('+n+') · M';
    byId('saveMapBtn').disabled=!hasMap();
    if(dialog.open)render();
  }
  function show(next='list') {
    const pending=destination;destination=null;pending?.cancel();view=next;stopPlayer();render();
    if(!dialog.open)dialog.showModal();
  }
  function choose(exclude,select,cancel) {
    destination={exclude,select,cancel};view='list';stopPlayer();render();
    if(!dialog.open)dialog.showModal();
  }
  dialog.addEventListener('close',()=>{
    const pending=destination;destination=null;
    pending?.cancel();
  });
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  shortcuts.addEventListener('click',e=>{if(e.target===shortcuts)shortcuts.close();});
  mapsButton.onclick=()=>show();
  byId('mapClose').onclick=()=>dialog.close();
  byId('mapListBtn').onclick=()=>{view='list';render();};
  byId('mapGraphBtn').onclick=()=>{view='graph';render();};
  byId('captureMapBtn').onclick=()=>{capture();refresh();};
  byId('saveMapBtn').onclick=()=>{capture();refresh();};
  byId('exportProjectBtn').onclick=exportProject;
  const input=byId('projectFile');
  byId('importProjectBtn').onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    input.value='';
    try { await importProject(file);dialog.close(); }
    catch(error){errorLine.textContent=error.message;errorLine.hidden=false;notify(error.message);}
  };
  function showShortcuts(){stopPlayer();if(!shortcuts.open)shortcuts.showModal();}
  byId('shortcutsBtn').onclick=showShortcuts;
  byId('shortcutClose').onclick=()=>shortcuts.close();
  return {refresh,show,choose,showShortcuts,get blocked(){return dialog.open||shortcuts.open;}};
}
