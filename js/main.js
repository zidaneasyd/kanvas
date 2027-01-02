'use strict';

(() => {
  const byId=id=>document.getElementById(id);
  const canvas=byId('kanvas'), ctx=canvas.getContext('2d',{alpha:false});
  let session=null, applying=false;
  function changed() { if(!applying) session?.schedule(); }
  const camera=createCamera(canvas,(tile,cameraChanged)=>{
    renderer.setTile(tile,cameraChanged);
    if(cameraChanged)changed();
  });
  const minimap=createMinimap(byId('minimap'),camera);
  const renderer=createRenderer(ctx,camera,byId('fps'),byId('render'),minimap);
  const {player}=renderer;

  let density;
  function resize() {
    const {width,height}=canvas.getBoundingClientRect(),ratio=window.devicePixelRatio||1;
    if(width===camera.width&&height===camera.height&&ratio===density)return;
    density=ratio;canvas.width=Math.round(width*density);canvas.height=Math.round(height*density);
    ctx.setTransform(density,0,0,density,0,0);camera.resize(width,height);
  }
  function watchDensity() {
    resize();
    matchMedia('(resolution: '+density+'dppx)').addEventListener('change',watchDensity,{once:true});
  }
  watchDensity();
  new ResizeObserver(resize).observe(canvas);

  const tools=byId('tools'),cut=byId('cut'),newMap=byId('newMap');
  const editing=['cut','polygon','run','animate','fps','render'].map(byId);
  const follow=byId('follow'),footprint=byId('footprint'),ghost=byId('ghostBtn'),animation=byId('animate'),jump=byId('jumpMode');
  const miniControls={
    frame:{button:byId('miniFrame'),label:'frame layar'},
    character:{button:byId('miniCharacter'),label:'panah karakter'},
    portals:{button:byId('miniPortals'),label:'penanda portal'}
  };
  function setMinimapVisibility(next) {
    minimap.setVisibility(next);
    const current=minimap.snapshot();
    for(const [key,{button,label}] of Object.entries(miniControls)) {
      button.setAttribute('aria-pressed',String(current[key]));
      button.title=(current[key]?'Sembunyikan ':'Tampilkan ')+label;
    }
    renderer.requestDraw();changed();
  }
  for(const [key,{button}] of Object.entries(miniControls))
    button.onclick=()=>{
      const current=minimap.snapshot();
      setMinimapVisibility({...current,[key]:!current[key]});
    };
  const followTools=byId('followTools'),followModeToggle=byId('followModeToggle'),followModeMenu=byId('followModeMenu');
  const followOptions={classic:byId('followClassic'),bounded:byId('followBounded')};
  const followLabels={classic:'Camera Follow Classic',bounded:'Camera Follow (Batas Map)'};
  let followMode='classic';
  function closeFollowMenu(refocus=false) {
    followModeMenu.hidden=true;
    followModeToggle.setAttribute('aria-expanded','false');
    if(refocus)followModeToggle.focus();
  }
  followModeToggle.onclick=()=>{
    if(!player.ready)return;
    if(!followModeMenu.hidden){closeFollowMenu(true);return;}
    mapSize.close();
    followModeMenu.hidden=false;
    followModeToggle.setAttribute('aria-expanded','true');
    followOptions[followMode].focus();
  };
  for(const [mode,button] of Object.entries(followOptions))button.onclick=()=>{
    if(!player.ready)return;
    followMode=mode;following=true;
    closeFollowMenu();follow.focus();updateControls();changed();
  };
  document.addEventListener('pointerdown',e=>{
    if(!followModeMenu.hidden&&!followTools.contains?.(e.target))closeFollowMenu();
  });
  let world=WorldMaps.createStore(),polygon=null,activeMapId=null,rawCharacter=null;
  let following=false,cropped=false,showFootprint=false,animating=false,minimapShown=true;
  let anchor,fittedCenter,worldUI=null,portalEditor=null;
  const mapSize=createMapSizeControl(changed,()=>{closeFollowMenu();player.stop();});
  let previousPose=null,cooldown=0,portalTransition=null;
  const portalFadeOut=240,portalCooldown=800;
  const portalFlash=byId('portalFlash');

  const notice=byId('notice');
  let noticeTimer;
  function notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent=message;
    noticeTimer=setTimeout(()=>{notice.textContent='';},3500);
  }
  const mapEntry=byId('mapEntry');
  let mapEntryTimer;
  function hideMapEntry() {
    clearTimeout(mapEntryTimer);mapEntry.hidden=true;mapEntry.classList.remove('show');
  }
  function showMapEntry(label) {
    hideMapEntry();clearTimeout(noticeTimer);notice.textContent='';
    mapEntry.textContent=String(label).toUpperCase();
    mapEntry.hidden=false;
    void mapEntry.offsetWidth;
    mapEntry.classList.add('show');
    mapEntryTimer=setTimeout(hideMapEntry,1800);
  }
  function updateMinimapPanel() {
    byId('minimapPanel').hidden=!polygon||!minimapShown;
  }
  function setMinimapShown(shown) {
    minimapShown=shown!==false;
    if(!minimapShown)closeFollowMenu();
    minimap.setVisible(minimapShown);
    updateMinimapPanel();
    renderer.requestDraw();changed();
  }
  function updateControls() {
    follow.disabled=followModeToggle.disabled=footprint.disabled=ghost.disabled=jump.disabled=!player.ready;
    updateJumpControl();
    if(!player.ready){following=false;closeFollowMenu();}
    const followLabel=followLabels[followMode]+' · '+Math.round(camera.followZoom*100)+'%';
    follow.setAttribute('aria-label',followLabel);
    follow.setAttribute('aria-pressed',String(following));
    follow.title=following?'Kembali ke kamera manual (C) · '+followLabel:followLabel+' (C)';
    followModeToggle.title='Pilih mode · '+followLabels[followMode];
    for(const [mode,button] of Object.entries(followOptions))
      button.setAttribute('aria-pressed',String(followMode===mode));
    camera.setFollow(following,followMode);
    ghost.setAttribute('aria-pressed',String(player.ghost));
    byId('portalTool').disabled=!polygon;
    updateMinimapPanel();
    worldUI?.refresh();
  }
  function updateJumpControl() {
    jump.setAttribute('aria-pressed',String(player.jumpMode));
    jump.title=player.jumpMode?'Mode Jump aktif · J untuk terbang':'Aktifkan mode Jump (J)';
  }
  jump.onclick=()=>{
    if(!player.ready)return;
    player.setJumpMode(!player.jumpMode,performance.now());updateJumpControl();changed();
  };
  function setFootprint(active) {
    showFootprint=Boolean(active);
    footprint.setAttribute('aria-pressed',String(showFootprint));
    renderer.setFootprint(showFootprint);changed();
  }
  follow.onclick=()=>{
    if(!player.ready)return;
    closeFollowMenu();
    following=!following;updateControls();changed();
  };
  footprint.onclick=()=>{if(player.ready)setFootprint(!showFootprint);};
  ghost.onclick=()=>{
    if(!player.ready)return;
    player.setGhost(!player.ghost,performance.now());
    updateControls();changed();
    notify(player.ghost?'Ghost aktif.':'Ghost nonaktif.');
  };
  bindCharacterControls(player,follow.onclick,footprint.onclick,event=>Boolean(worldUI?.blocked||portalEditor?.active||mapSize.open||!followModeMenu.hidden||
    event?.target===followModeToggle&&characterKey(event)==='space'),changed);
  function setAnimating(active) {
    animating=Boolean(active);
    animation.setAttribute('aria-pressed',String(animating));
    animation.title=animating?'Kembali ke mode sesuai kebutuhan':'Aktifkan animasi berkelanjutan';
    renderer.setAnimating(animating);changed();
  }
  animation.onclick=()=>setAnimating(!animating);

  const upload=byId('upload');
  const defaultAppearance=createDefaultCharacter();
  const inspector=createCharacterInspector(byId('inspect'),byId('spriteInspector'),byId('inspectPreview'),
    Object.fromEntries(['name','dimensions','bounds','pixels','center','centroid','foot','silhouette',
      'anatomy','regions','palette','swatches','frame','frameLabel','frameSummary','anchor','anchorLabel','close'].map(key=>[key,byId('inspect'+key[0].toUpperCase()+key.slice(1))])));
  function applyCharacter(raw,asset) {
    rawCharacter=raw;
    player.setAppearance(asset||defaultAppearance);inspector.setAsset(asset);
    upload.title=asset?'Ganti karakter · '+asset.name:'Unggah karakter JSON';
    updateControls();
  }
  const fileInput=byId('characterFile');
  upload.onclick=()=>{player.stop();fileInput.click();};
  fileInput.onchange=async()=>{
    const file=fileInput.files[0];if(!file)return;
    fileInput.value='';upload.disabled=true;
    try{
      const raw=JSON.parse(await file.text()),asset=readCharacterAsset(raw);
      applyCharacter(raw,asset);session?.save();
      const summary=asset.pack?asset.pack.frames.size+' frame · '+asset.pack.animations.size+' animasi':asset.image.width+' × '+asset.image.height+' px';
      notify(asset.name+' · '+summary+
        (player.ready?' · WASD / panah · C untuk kamera':' · Buat poligon untuk bermain'));
    }catch(error){notify(error instanceof SyntaxError?'Berkas JSON tidak valid.':error.message);}
    finally{upload.disabled=false;}
  };

  function syncPortals() {
    renderer.setPortals(world.portals(activeMapId));
    worldUI?.refresh();changed();
  }
  function setCut(active,force=false) {
    active=Boolean(active&&polygon);
    if(!force&&active===cropped)return;
    cropped=active;
    if(active)mapSize.close();
    for(const control of editing)control.hidden=active;
    cut.hidden=!polygon||active;
    newMap.hidden=!active;
    tools.setAttribute('data-cut',String(active));
    renderer.setCut(active);
    camera.setLimits(polygon,active);
    changed();
  }
  cut.onclick=()=>setCut(true);
  // Cut hanya satu arah. Escape tetap membatalkan editor, bukan membuka
  // kembali grid tanpa batas; reset kamera juga tetap pada kontur.
  let dialogEscape=false;
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&worldUI?.blocked)dialogEscape=true;
  });
  document.addEventListener('keyup',e=>{
    if(e.key!=='Escape')return;
    if(dialogEscape){dialogEscape=false;return;}
    if(!followModeMenu.hidden){closeFollowMenu(true);return;}
    if(mapSize.open){mapSize.close();return;}
    if(!worldUI?.blocked&&!e.target?.closest?.('dialog')&&portalEditor?.active)portalEditor.stop();
  });

  function finishPortalFade() {
    portalFlash.classList.remove('fade-out');
    portalFlash.classList.add('fade-in');
  }
  function cancelPortalTransition() {
    if(!portalTransition)return;
    clearTimeout(portalTransition.timer);portalTransition=null;
    finishPortalFade();player.resumeMotion(performance.now());
  }
  function beginPortalTransition(id,entry) {
    const transition={timer:null};
    portalTransition=transition;
    player.pauseMotion();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    function complete() {
      if(portalTransition!==transition)return;
      if(portalEditor.active||worldUI.blocked||!world.get(id)) {
        cancelPortalTransition();return;
      }
      portalTransition=null;
      // setMap/restore mempertahankan seluruh key yang masih ditahan.
      // Input dilepas atau diubah selama fade pun tetap dihormati.
      loadMap(id,false,entry,true);
      const now=performance.now();
      cooldown=now+portalCooldown;
      player.resumeMotion(now);
      finishPortalFade();
    }
    if(reduced)complete();
    else {
      portalFlash.classList.remove('fade-in');
      portalFlash.classList.add('fade-out');
      transition.timer=setTimeout(complete,portalFadeOut);
    }
  }

  // Satu pintu masuk untuk map acak, recall, portal, dan pemulihan projek.
  function installMap(points,{id=null,cutMode=false,entry=null,preserveInput=false}={}) {
    if(!preserveInput)cancelPortalTransition();
    hideMapEntry();
    closeFollowMenu();
    if(following)camera.setFollow(false);
    camera.setLimits(null);
    polygon=points;activeMapId=id;
    renderer.setPolygon(points,preserveInput);
    previousPose=null;
    if(points) {
      camera.fit(points);
      fittedCenter=camera.world(camera.width/2,camera.height/2);
      anchor=fittedCenter.slice();
      byId('area').textContent='Luas '+Polygon.area(points)+' petak';
    } else {
      anchor=fittedCenter=null;
      byId('area').textContent='';
    }
    setCut(cutMode,true);
    if(entry)player.restore(entry,preserveInput);
    syncPortals();
    updateControls();
    changed();
  }
  byId('polygon').onclick=()=>{
    if(cropped)return;
    mapSize.close();
    portalEditor?.stop();
    if(following)camera.setFollow(false);
    const center=camera.world(camera.width/2,camera.height/2);
    if(!fittedCenter||center.some((v,i)=>Math.abs(v-fittedCenter[i])>1e-6))anchor=center;
    // Pertahankan anchor asli antara pengacakan.
    const generationAnchor=anchor||center;
    installMap(Polygon.random(generationAnchor,polygon,mapSize.size));
    anchor=generationAnchor;
  };
  newMap.onclick=()=>{
    if(!cropped)return;
    const next=Polygon.random([0,0],polygon,mapSize.size);
    mapSize.close();portalEditor?.stop();cancelPortalTransition();
    // Mulai map aktif baru dari kamera dan state karakter default. Dunia
    // tersimpan, aset sprite, dan preferensi ukuran/layer tetap utuh.
    following=false;camera.setFollow(false);camera.setLimits(null);camera.resetView();
    player.stop();setAnimating(false);setFootprint(false);cooldown=0;
    installMap(next,{cutMode:true});
    player.setGhost(false);player.setJumpMode(false);updateControls();
    session?.save();
  };
  function capture(silent=false) {
    if(!polygon){if(!silent)notify('Buat peta terlebih dahulu.');return null;}
    try {
      const record=world.capture(polygon);
      activeMapId=record.id;
      syncPortals();session?.save();
      if(!silent)notify((record.name||record.id)+' disimpan.');
      return record;
    } catch(error){notify(error.message);return null;}
  }
  function loadMap(id,keepEditor=false,entry=null,preserveInput=false) {
    const record=world.get(id);if(!record)return false;
    const entering=id!==activeMapId;
    if(!keepEditor)portalEditor?.stop();
    installMap(record.polygon.map(p=>p.slice()),{id,cutMode:true,entry,preserveInput});
    if(!keepEditor&&entering)showMapEntry(record.name||record.id);
    session?.save();
    return true;
  }
  function removeMap(id) {
    portalEditor?.stop();world.remove(id);
    if(activeMapId===id)activeMapId=null;
    syncPortals();session?.save();notify('Peta dan pasangan portal terkait dihapus.');
  }

  function snapshot() {
    return WorldProject.build(world,{
      polygon,mapId:activeMapId,cropped,following,followMode,ghost:player.ghost,
      camera:camera.snapshot(),player:player.snapshot(),...(player.jumpMode?{jumpMode:true}:{}),showFootprint,animating,minimap:minimap.snapshot(),minimapVisible:minimapShown,mapSize:mapSize.size
    },rawCharacter);
  }
  function exportProject() {
    try {
      const payload=JSON.stringify(snapshot(),null,2);
      const url=URL.createObjectURL(new Blob([payload],{type:'application/json'}));
      const a=document.createElement('a');
      a.href=url;a.download='kanvas-procedural-'+(activeMapId||'project')+'.json';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      notify('Projek JSON diekspor.');
    }catch(error){notify('Ekspor gagal: '+error.message);}
  }
  function applyProject(parsed) {
    applying=true;
    try {
      portalEditor?.stop();player.stop();
      if(following)camera.setFollow(false);
      following=false;world=parsed.world;
      const s=parsed.state;
      followMode=s.followMode==='bounded'?'bounded':'classic';
      mapSize.close();mapSize.setSize(s.mapSize);
      if(!parsed.legacy)applyCharacter(parsed.raw,parsed.asset);
      player.setGhost(Boolean(s.ghost));
      installMap(s.polygon?s.polygon.map(p=>p.slice()):null,{id:s.mapId||null,cutMode:s.cropped,entry:s.player});
      if(s.camera)camera.restore(s.camera);
      setMinimapVisibility(s.minimap);
      setMinimapShown(s.minimapVisible);
      player.setJumpMode(s.jumpMode===true);
      setFootprint(s.showFootprint===true);
      setAnimating(s.animating===true);
      following=Boolean(s.following&&player.ready);
      updateControls();
      previousPose=null;cooldown=0;
    }finally{applying=false;}
    session?.save();
  }
  async function importProject(file) {
    const parsed=WorldProject.parse(JSON.parse(await file.text()));
    applyProject(parsed);
    notify(parsed.legacy?'Peta dan portal projek lama diimpor. Aset gambar tidak disalin.':'Projek prosedural diimpor.');
  }

  worldUI=createWorldUI({
    getStore:()=>world,getActiveId:()=>activeMapId,hasMap:()=>Boolean(polygon),
    capture:()=>capture(),recall:id=>loadMap(id),remove:removeMap,
    exportProject,importProject,stopPlayer:player.stop,notify,portalChanged:()=>{syncPortals();session?.save();},graphChanged:()=>session?.save()
  });
  portalEditor=createPortalEditor({canvas,camera,renderer,
    getPolygon:()=>polygon,getMapId:()=>activeMapId,ensureMap:()=>capture(true),getStore:()=>world,
    openDestination:(exclude,select,cancel)=>worldUI.choose(exclude,select,cancel),
    loadMap:(id,keep)=>loadMap(id,keep),
    changed:()=>{syncPortals();session?.save();},notify
  });
  byId('portalTool').onclick=()=>{player.stop();portalEditor.toggle();};
  setMinimapVisibility();
  session=createWorldSession(notify,snapshot);
  applyCharacter(null,null);
  const saved=session.read();
  if(saved) {
    try{applyProject(WorldProject.parse(saved));}
    catch{notify('Sesi lama tidak valid. Projek baru siap digunakan.');}
  }

  // Jalur portal tetap bekerja dengan collision aktif maupun Ghost.
  renderer.setPoseListener((pose,time)=>{
    const prior=previousPose;
    previousPose={u:pose.u,v:pose.v,elevation:pose.elevation};
    if(pose.running||prior&&(prior.elevation!==pose.elevation||prior.u!==pose.u||prior.v!==pose.v))changed();
    if(portalTransition||portalEditor.active||worldUI.blocked||time<cooldown||!activeMapId)return;
    for(const p of world.portals(activeMapId)) {
      if(!WorldPortal.touches(pose,p,renderer.contains,prior))continue;
      const destination=world.get(p.destination.mapId);
      if(!destination)continue;
      const grid=Polygon.interiorGrid(destination.polygon);
      const entry=WorldPortal.entry(p.destination.segment,grid.contains);
      if(!entry)continue;
      beginPortalTransition(destination.id,entry);
      break;
    }
  });

  window.addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||worldUI.blocked||mapSize.open||!followModeMenu.hidden||
        e.target?.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName))return;
    const key=characterKey(e);
    let action;
    if(key==='p'&&e.shiftKey&&!e.altKey) {
      e.preventDefault?.();
      const pull=byId('gitPull');
      if(!pull.hidden&&!pull.disabled)pull.click();
      return; // Shift+P tidak boleh membuka editor portal.
    }
    if(key==='j'&&!e.altKey) {e.preventDefault?.();jump.onclick();return;}
    if(key==='g'&&!e.altKey) {e.preventDefault?.();ghost.onclick();return;}
    if(key==='m'&&!e.altKey&&!e.shiftKey) {
      if(polygon){e.preventDefault?.();setMinimapShown(!minimapShown);}
      return; // Mengatur overlay tidak menghentikan gerakan karakter.
    }
    if(key==='m')action=e.altKey?()=>worldUI.show('graph'):()=>capture();
    else if(!e.altKey&&key==='s'&&e.shiftKey)action=exportProject;
    else if(!e.altKey&&(key==='?'||key==='/'&&e.shiftKey))action=worldUI.showShortcuts;
    else if(!e.altKey&&key==='p')action=portalEditor.toggle;
    if(action){e.preventDefault?.();player.stop();action();}
  });

  const fullscreen=byId('fullscreen');
  fullscreen.onclick=async()=>{
    try {
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{notify('Layar penuh tidak tersedia di peramban ini.');}
  };
  document.addEventListener('fullscreenchange',()=>{
    const active=Boolean(document.fullscreenElement);
    fullscreen.setAttribute('aria-pressed',String(active));
    fullscreen.title=active?'Keluar dari layar penuh':'Layar penuh';
  });
})();
