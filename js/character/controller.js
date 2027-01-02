'use strict';

// Arah masukan berada di layar. Kecepatan dihitung dalam petak dunia per detik.
function createCharacterController(requestDraw) {
  const speed = 5, sprintSpeed = 30;
  const keys = new Set();
  const bindings = {
    w:[0,-1], arrowup:[0,-1], numpad8:[0,-1],
    s:[0,1], arrowdown:[0,1], numpad2:[0,1],
    a:[-1,0], arrowleft:[-1,0], numpad4:[-1,0],
    d:[1,0], arrowright:[1,0], numpad6:[1,0],
    q:[-1,-1], numpad7:[-1,-1], e:[1,-1], numpad9:[1,-1],
    v:[-1,1], numpad1:[-1,1], b:[1,1], numpad3:[1,1],
    x:[0,0]
  };
  let appearance, position, contains, motion, previousTime, mapPoints;
  let ghost=false, paused=false, travelPath=[], elevation=0, jumpMode=false, flight=null;
  const liftKeys=new Set();
  let hoverHeight=0,rise=null,settle=null,movedSinceDraw=false;
  let facing = {x:0, y:1}, side=1, animationKey=null, animationStart=0;
  function resetAnimation() { animationKey=null;animationStart=0; }

  function stop() {
    keys.clear();travelPath=[];liftKeys.clear();movedSinceDraw=false;
    if(rise||settle){elevation=rise?targetLevel():elevation;hoverHeight=CharacterElevation.height(elevation);rise=settle=null;}
    motion = null;
    previousTime = null;
  }

  function setMap(points, inside, preserveInput=false) {
    if(!preserveInput){stop();paused=false;elevation=0;hoverHeight=0;rise=settle=flight=null;}
    travelPath=[];movedSinceDraw=false;
    contains = inside;
    mapPoints = points;
    position = points ? CharacterCollision.spawn(points, inside) : null;
    facing = {x:0, y:1};side=1;resetAnimation();
    requestDraw();
  }

  function setAppearance(next) {
    stop();paused=false;
    appearance = next;resetAnimation();
    requestDraw();
  }

  function move(time) {
    if (paused || !motion) return false;
    const elapsed = Math.max(0, Math.min(100, time-previousTime));
    previousTime = Math.max(time, previousTime);
    const distance=(keys.has('x')?sprintSpeed:speed)*elapsed/1000;
    let travel;
    if((ghost||isFlying()) && distance>1e-8) {
      position.u+=motion.du*distance;
      position.v+=motion.dv*distance;
      travel={x:Math.sign(motion.du-motion.dv),y:Math.sign(motion.du+motion.dv)};
    } else {
      // Simpan langkah sprint yang benar-benar ditempuh, termasuk sliding.
      // Portal sempit dapat terlewati seluruhnya di antara dua frame.
      const record=keys.has('x')||travelPath.length?point=>travelPath.push({...point}):undefined;
      if(record&&!travelPath.length)record(position);
      travel=CharacterCollision.advance(position,motion,distance,contains,record);
    }
    if (travel) { movedSinceDraw=true;facing=travel;if(travel.x)side=travel.x; }
    return Boolean(travel);
  }

  function rebuildMotion(time) {
    // Set mempertahankan urutan keydown. Arah terbaru menang per sumbu,
    // sehingga pembalikan tidak macet saat tombol lama belum dilepas.
    let x=0,y=0;
    for(const key of keys) {
      const [dx,dy]=bindings[key];
      if(dx)x=dx;
      if(dy)y=dy;
    }
    const du = y+x, dv = y-x;
    const length = Math.hypot(du,dv);
    motion = length ? {du:du/length, dv:dv/length, start:time} : null;
    previousTime = time;
  }
  // Jeda perpindahan, bukan reset keyboard. Keyup/keydown tetap diproses.
  function pauseMotion() {
    paused=true;
    requestDraw();
  }
  function resumeMotion(time) {
    paused=false;
    if(flight)flight.lastTime=time;
    rebuildMotion(time); // rebase jam, jangan hitung durasi fade sebagai jarak gerak
    requestDraw();
  }

  function keyChange(key, down, time) {
    key = key.toLowerCase();
    if (!position || !appearance || !Object.hasOwn(bindings,key)) return false;
    if (keys.has(key) === down) return true;
    move(time);
    if (down) keys.add(key);
    else keys.delete(key);
    rebuildMotion(time);
    requestDraw();
    return true;
  }

  // Terbang berbeda dari Ghost; tinggi visual kontinu, level stabil tetap bulat.
  function isFlying() { return Boolean(rise)||hoverHeight>0||Boolean(flight?.fromHeight>0); }
  function targetLevel() {
    return Math.min(Number.MAX_SAFE_INTEGER,Math.max(rise?.minLevel||0,Math.round(hoverHeight/CharacterElevation.step)));
  }
  function currentLevel() { return rise?targetLevel():elevation; }
  function startFlight(time) {
    flight={...CharacterElevation.launch(hoverHeight),elapsed:0,lastTime:time};
    elevation=0;hoverHeight=0;rise=settle=null;
    requestDraw();
  }
  function setJumpMode(active,time=null) {
    if(time!==null&&position&&appearance){move(time);updateLift(time,false);}
    jumpMode=Boolean(active);
    if(jumpMode&&time!==null&&!paused&&(rise||settle||hoverHeight>0)) {
      if(hoverHeight>0)startFlight(time);
      else {rise=settle=null;elevation=0;}
    }
    if(time!==null&&position&&appearance){rebuildMotion(time);requestDraw();}
  }
  function updateLift(time,schedule=true) {
    if(paused||flight)return;
    if(rise) {
      rise.lastTime=Math.max(rise.lastTime,time);
      hoverHeight=Math.min(CharacterElevation.height(Number.MAX_SAFE_INTEGER),
        rise.from+(rise.lastTime-rise.start)*CharacterElevation.step/CharacterElevation.raiseIntervalMs);
      if(schedule&&hoverHeight<CharacterElevation.height(Number.MAX_SAFE_INTEGER))requestDraw();
    } else if(settle) {
      settle.lastTime=Math.max(settle.lastTime,time);
      const t=Math.min(1,(settle.lastTime-settle.start)/CharacterElevation.settleMs);
      hoverHeight=settle.from+(settle.to-settle.from)*(1-(1-t)**3);
      if(t>=1){hoverHeight=settle.to;settle=null;}
      else if(schedule)requestDraw();
    }
  }
  function space(time,source='space') {
    if(!position||!appearance||liftKeys.has(source))return false;
    const held=liftKeys.size>0;
    liftKeys.add(source);
    if(held||paused||flight)return false;
    // Selesaikan interval gerak lama sebelum mengubah collision/elevasi.
    move(time);updateLift(time,false);
    if(jumpMode)startFlight(time);
    else {
      if(elevation===Number.MAX_SAFE_INTEGER)return false;
      // Tap tetap minimal naik satu level, hold naik mulus dari tinggi saat ini.
      rise={from:hoverHeight,start:time,lastTime:time,minLevel:elevation+1};
      settle=null;requestDraw();
    }
    rebuildMotion(time);
    return true;
  }
  function releaseSpace(time,source='space') {
    if(!liftKeys.has(source))return false;
    liftKeys.delete(source);
    if(liftKeys.size||!rise)return false;
    updateLift(time,false);
    elevation=targetLevel();rise=null;
    const to=CharacterElevation.height(elevation);
    if(Math.abs(hoverHeight-to)>1e-8)settle={from:hoverHeight,to,start:time,lastTime:time};
    else {hoverHeight=to;settle=null;}
    requestDraw();
    return true;
  }
  function recoverGround() {
    if(!ghost&&!isFlying()&&position&&mapPoints&&!CharacterCollision.canOccupy(position,contains))
      position=CharacterCollision.nearest(mapPoints,contains,position);
  }
  function updateHeight(time) {
    updateLift(time);
    if(!flight)return hoverHeight;
    if(!paused) {
      flight.elapsed+=Math.max(0,time-flight.lastTime);
      flight.lastTime=Math.max(time,flight.lastTime);
    }
    const sample=CharacterElevation.sample(flight,flight.elapsed);
    if(sample.landed){flight=null;recoverGround();}
    else if(!paused)requestDraw();
    return sample.height;
  }

  function update(time) {
    if (!position || !appearance) return null;
    move(time);
    const running=!paused&&Boolean(motion)&&movedSinceDraw;
    movedSinceDraw=false;
    const heightPx=updateHeight(time);
    // Kamera ikut elevasi tetap dan turun saat terbang dibatalkan, bukan busur jump.
    const followHeightPx=flight?.fromHeight>0?heightPx:hoverHeight;
    // rAF pertama bisa memiliki waktu sebelum keydown. Tunggu hingga ada selang waktu.
    if (!paused && motion && (running || time <= motion.start)) requestDraw();
    let visual=null;
    if(appearance.pack) {
      const selection=CharacterAnimation.select(appearance.pack,facing,running,side);
      if(selection.key!==animationKey) {
        animationKey=selection.key;animationStart=time;
      }
      visual=CharacterAnimation.sample(appearance.pack,selection,time-animationStart);
    }
    const path=travelPath;travelPath=[];
    return {...position,elevation:currentLevel(),heightPx,followHeightPx,flying:isFlying(),facing,running,appearance,ghost,visual,path,intent:motion?{du:motion.du,dv:motion.dv}:null};
  }

  function setGhost(active,time=null) {
    const stamp=Number.isFinite(time)?time:previousTime;
    if(Number.isFinite(stamp)&&position&&appearance)move(stamp);
    ghost=Boolean(active);
    recoverGround();
    travelPath=[]; // Jangan anggap reposisi ke ground sebagai lintasan portal.
    if(Number.isFinite(stamp)&&position&&appearance)rebuildMotion(stamp);
    requestDraw();
  }

  function snapshot() {
    return position?{...position,...(currentLevel()?{elevation:currentLevel()}:{}),facing:{...facing},...(appearance?.pack?{side}:{})}:null;
  }
  function restore(saved, preserveInput=false) {
    if(!position||!mapPoints||!saved) return false;
    const proposed={u:saved.u,v:saved.v};
    if(!Object.values(proposed).every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)) return false;
    if(!preserveInput){stop();paused=false;elevation=0;hoverHeight=0;rise=settle=flight=null;}
    if(Number.isSafeInteger(saved.elevation)&&saved.elevation>=0){elevation=saved.elevation;hoverHeight=CharacterElevation.height(elevation);}
    position=ghost||isFlying()||CharacterCollision.canOccupy(proposed,contains)?proposed:
      CharacterCollision.nearest(mapPoints,contains,proposed);
    if([-1,0,1].includes(saved.facing?.x)&&[-1,0,1].includes(saved.facing?.y)&&
        (saved.facing.x||saved.facing.y)) facing={...saved.facing};
    side=[-1,1].includes(saved.side)?saved.side:facing.x||1;
    resetAnimation();
    requestDraw();
    return true;
  }

  return {setMap, setAppearance, keyChange, stop, update, setGhost, snapshot, restore, pauseMotion, resumeMotion, space, releaseSpace, setJumpMode,
          get jumpMode() { return jumpMode; },
          get ghost() { return ghost; },
          get ready() { return Boolean(position && appearance); }};
}

// Gunakan identitas tombol fisik agar layout/IME/modifier tidak mengubah chord.
function characterKey(event) {
  const code=event.code||'';
  if(/^Key[A-Z]$/.test(code))return code.slice(3).toLowerCase();
  if(/^Arrow(Up|Down|Left|Right)$/.test(code))return code.toLowerCase();
  if(/^Numpad[12346789]$/.test(code))return code.toLowerCase();
  if(code==='Space')return 'space';
  const key=String(event.key??'').toLowerCase();
  return key===' '||key==='spacebar'?'space':key;
}

function bindCharacterControls(player, toggleFollow, toggleFootprint, blocked = () => false, elevationChanged = () => {}) {
  function handle(event, down) {
    if (down && (blocked() || event.altKey || event.ctrlKey || event.metaKey ||
        event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName))) return;
    const key = characterKey(event);
    if (key === 'space' || key === 'z') {
      if(!player.ready)return;
      event.preventDefault();
      const time=performance.now();
      if(down?(!event.repeat&&player.space(time,key)):player.releaseSpace(time,key))elevationChanged();
      return;
    }
    if (down && player.ready && (key === 'c' || key === 'h')) {
      event.preventDefault();
      if (!event.repeat) (key === 'c' ? toggleFollow : toggleFootprint)();
      return;
    }
    if (player.keyChange(key, down, performance.now())) event.preventDefault();
  }
  window.addEventListener('keydown', event => handle(event,true),true);
  window.addEventListener('keyup', event => handle(event,false),true);
  window.addEventListener('blur', player.stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) player.stop(); });
}
