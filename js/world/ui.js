'use strict';

function createWorldUI({getStore,getActiveId,hasMap,capture,recall,remove,exportProject,importProject,stopPlayer,notify,portalChanged,graphChanged}) {
  const byId=id=>document.getElementById(id);
  const dialog=byId('mapDialog'), list=byId('mapList');
  const graph=createWorldGraph({getStore,getActiveId,stopPlayer,portalChanged,graphChanged});
  const heading=byId('mapDialogTitle'), mapsButton=byId('mapsBtn'), count=byId('mapsCount');
  const shortcuts=byId('shortcutDialog'), actions=byId('mapActions'), errorLine=byId('mapError');
  let destination=null,renameId=null;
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
    title.textContent=map.name||map.id;
    const info=document.createElement('small');
    info.textContent=(map.name?map.id+' · ':'')+map.area+' petak · '+getStore().portals(map.id).length+' portal'+
      (map.id===getActiveId()?' · Aktif':'');
    details.append(title,info);el.append(thumb(map.polygon),details);
    return el;
  }
  function render() {
    const store=getStore(),maps=store.all();
    const choosing=Boolean(destination);
    heading.textContent=choosing?'Pilih peta tujuan':'Peta tersimpan';
    actions.hidden=choosing;
    errorLine.hidden=true;errorLine.textContent='';
    byId('captureMapBtn').disabled=!hasMap();
    list.replaceChildren();
    const visible=maps.filter(m=>!choosing||m.id!==destination.exclude);
    if(!visible.length) {
      const empty=document.createElement('p');empty.textContent=choosing?
        'Simpan peta lain dahulu sebelum menghubungkan portal.':'Belum ada peta tersimpan.';
      list.append(empty);
    }
    for(const map of visible) {
      const row=document.createElement('div');row.className='map-row';row.append(mapCard(map));
      if(!choosing) {
        const rename=button('Rename',()=>{renameId=renameId===map.id?null:map.id;render();});
        rename.className='map-rename';rename.title='Ubah nama '+map.id;row.append(rename);
        const del=button('×',()=>{if(renameId===map.id)renameId=null;remove(map.id);render();});
        del.className='map-delete';del.title='Hapus '+map.id;del.setAttribute('aria-label',del.title);
        row.append(del);
        if(renameId===map.id) {
          const editor=document.createElement('div');editor.className='map-name-editor';
          const field=document.createElement('input');field.type='text';field.maxLength=80;field.value=map.name||'';field.placeholder=map.id;
          field.setAttribute('aria-label','Nama '+map.id);
          const save=()=>{
            try{store.rename(map.id,field.value);renameId=null;graphChanged();refresh();}
            catch(error){errorLine.textContent=error.message;errorLine.hidden=false;}
          };
          field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();save();}});
          editor.append(field,button('Simpan',save),button('Batal',()=>{renameId=null;render();}));row.append(editor);
        }
      }
      list.append(row);
    }
  }
  function refresh() {
    const n=getStore().all().length;
    count.textContent=String(n);count.hidden=n===0;
    mapsButton.title='Peta tersimpan ('+n+')';
    byId('saveMapBtn').disabled=!hasMap();
    if(dialog.open)render();
    graph.refresh();
  }
  function show(next='list') {
    const pending=destination;destination=null;renameId=null;pending?.cancel();stopPlayer();
    if(next==='graph'){if(dialog.open)dialog.close();graph.show();return;}
    render();if(!dialog.open)dialog.showModal();
  }
  function choose(exclude,select,cancel) {
    destination={exclude,select,cancel};renameId=null;stopPlayer();render();
    if(!dialog.open)dialog.showModal();
  }
  dialog.addEventListener('close',()=>{
    const pending=destination;destination=null;renameId=null;
    pending?.cancel();
  });
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  shortcuts.addEventListener('click',e=>{if(e.target===shortcuts)shortcuts.close();});
  mapsButton.onclick=()=>show();
  byId('mapClose').onclick=()=>dialog.close();
  byId('mapGraphBtn').onclick=()=>show('graph');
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
  return {refresh,show,choose,showShortcuts,get blocked(){return dialog.open||shortcuts.open||graph.open;}};
}
