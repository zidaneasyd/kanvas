'use strict';

// Arah masukan berada di layar. Kecepatan dihitung dalam petak dunia per detik.
function createCharacterController(requestDraw) {
  const speed = 5, sprintSpeed = 30;
  const keys = new Set();
  const bindings = {
    w:'up', arrowup:'up', s:'down', arrowdown:'down',
    a:'left', arrowleft:'left', d:'right', arrowright:'right', x:'sprint'
  };
  let appearance, position, contains, motion, previousTime, mapPoints;
  let ghost=false, paused=false, travelPath=[], elevation=0, jumpMode=false, flight=null;
  let spaceHeld=false, nextRaise=null;
  let facing = {x:0, y:1}, side=1, animationKey=null, animationStart=0;
  function resetAnimation() { animationKey=null;animationStart=0; }

  function stop() {
    keys.clear();travelPath=[];spaceHeld=false;nextRaise=null;
    motion = null;
    previousTime = null;
  }

  function setMap(points, inside, preserveInput=false) {
    if(!preserveInput){stop();paused=false;elevation=0;flight=null;}
    travelPath=[];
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
    if (travel) { facing=travel;if(travel.x)side=travel.x; }
    return Boolean(travel);
  }

  function rebuildMotion(time) {
    const active = new Set([...keys].map(k => bindings[k]));
    const x = Number(active.has('right')) - Number(active.has('left'));
    const y = Number(active.has('down')) - Number(active.has('up'));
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

  // Terbang berbeda dari Ghost: tidak mengubah transparansi atau status Ghost.
  // Collision aktif kembali hanya sesudah mendarat.
  function isFlying() { return elevation>0||Boolean(flight?.fromHeight>0); }
  function startFlight(time) {
    flight={...CharacterElevation.launch(CharacterElevation.height(elevation)),elapsed:0,lastTime:time};
    elevation=0;nextRaise=null;
    requestDraw();
  }
  function setJumpMode(active,time=null) {
    jumpMode=Boolean(active);nextRaise=null;
    if(jumpMode&&elevation>0&&!paused&&time!==null)startFlight(time);
  }
  function raiseLevels(count=1) {
    const next=Math.min(Number.MAX_SAFE_INTEGER,elevation+count);
    if(next===elevation)return false;
    elevation=next;
    return true;
  }
  function updateRise(time,schedule=true) {
    if(!spaceHeld||jumpMode||flight||paused||nextRaise===null)return false;
    let raised=false;
    if(time>=nextRaise) {
      const count=1+Math.floor((time-nextRaise)/CharacterElevation.raiseIntervalMs);
      raised=raiseLevels(count);
      nextRaise+=count*CharacterElevation.raiseIntervalMs;
    }
    if(elevation===Number.MAX_SAFE_INTEGER)nextRaise=null;
    if(schedule&&nextRaise!==null)requestDraw();
    return raised;
  }
  function space(time) {
    if(!position||!appearance||spaceHeld)return false;
    spaceHeld=true;
    if(paused||flight)return false;
    if(jumpMode)startFlight(time);
    else {
      if(!raiseLevels())return false;
      nextRaise=time+CharacterElevation.raiseIntervalMs;
      requestDraw();
    }
    return true;
  }
  function releaseSpace(time) {
    const raised=updateRise(time,false);
    spaceHeld=false;nextRaise=null;
    if(raised)requestDraw();
    return raised;
  }
  function recoverGround() {
    if(!ghost&&!isFlying()&&position&&mapPoints&&!CharacterCollision.canOccupy(position,contains))
      position=CharacterCollision.nearest(mapPoints,contains,position);
  }
  function updateHeight(time) {
    updateRise(time);
    if(!flight)return CharacterElevation.height(elevation);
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
    const running = move(time),heightPx=updateHeight(time);
    // Kamera ikut elevasi tetap dan turun saat terbang dibatalkan, bukan busur jump.
    const followHeightPx=flight?.fromHeight>0?heightPx:CharacterElevation.height(elevation);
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
    return {...position,elevation,heightPx,followHeightPx,flying:isFlying(),facing,running,appearance,ghost,visual,path,intent:motion?{du:motion.du,dv:motion.dv}:null};
  }

  function setGhost(active) {
    stop();
    ghost=Boolean(active);
    recoverGround();
    requestDraw();
  }

  function snapshot() {
    return position?{...position,...(elevation?{elevation}:{}),facing:{...facing},...(appearance?.pack?{side}:{})}:null;
  }
  function restore(saved, preserveInput=false) {
    if(!position||!mapPoints||!saved) return false;
    const proposed={u:saved.u,v:saved.v};
    if(!Object.values(proposed).every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)) return false;
    if(!preserveInput){stop();paused=false;elevation=0;flight=null;}
    if(Number.isSafeInteger(saved.elevation)&&saved.elevation>=0)elevation=saved.elevation;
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

function bindCharacterControls(player, toggleFollow, toggleFootprint, blocked = () => false, elevationChanged = () => {}) {
  function handle(event, down) {
    if (down && (blocked() || event.altKey || event.ctrlKey || event.metaKey ||
        event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName))) return;
    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'spacebar') {
      if(!player.ready)return;
      event.preventDefault();
      const time=performance.now();
      if(down?(!event.repeat&&player.space(time)):player.releaseSpace(time))elevationChanged();
      return;
    }
    if (down && player.ready && (key === 'c' || key === 'h')) {
      event.preventDefault();
      if (!event.repeat) (key === 'c' ? toggleFollow : toggleFootprint)();
      return;
    }
    if (player.keyChange(key, down, performance.now())) event.preventDefault();
  }
  window.addEventListener('keydown', event => handle(event,true));
  window.addEventListener('keyup', event => handle(event,false));
  window.addEventListener('blur', player.stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) player.stop(); });
}
