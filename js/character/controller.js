'use strict';

// Arah masukan berada di layar. Kecepatan dihitung dalam petak dunia per detik.
function createCharacterController(requestDraw) {
  const speed = 5;
  const keys = new Set();
  const bindings = {
    w:'up', arrowup:'up', s:'down', arrowdown:'down',
    a:'left', arrowleft:'left', d:'right', arrowright:'right'
  };
  let appearance, position, contains, motion, previousTime;
  let facing = {x:0, y:1};

  function stop() {
    keys.clear();
    motion = null;
    previousTime = null;
  }

  function setMap(points, inside) {
    stop();
    contains = inside;
    position = CharacterCollision.spawn(points, inside);
    facing = {x:0, y:1};
    requestDraw();
  }

  function setAppearance(next) {
    stop();
    appearance = next;
    requestDraw();
  }

  function move(time) {
    if (!motion) return false;
    const elapsed = Math.max(0, Math.min(100, time-previousTime));
    previousTime = Math.max(time, previousTime);
    const travel = CharacterCollision.advance(position, motion, speed*elapsed/1000, contains);
    if (travel) facing = travel;
    return Boolean(travel);
  }

  function keyChange(key, down, time) {
    key = key.toLowerCase();
    if (!position || !appearance || !Object.hasOwn(bindings,key)) return false;
    if (keys.has(key) === down) return true;
    move(time);
    if (down) keys.add(key);
    else keys.delete(key);
    const active = new Set([...keys].map(k => bindings[k]));
    const x = Number(active.has('right')) - Number(active.has('left'));
    const y = Number(active.has('down')) - Number(active.has('up'));
    const du = y+x, dv = y-x;
    const length = Math.hypot(du,dv);
    motion = length ? {du:du/length, dv:dv/length, start:time} : null;
    previousTime = time;
    requestDraw();
    return true;
  }

  function update(time) {
    if (!position || !appearance) return null;
    const running = move(time);
    // rAF pertama bisa memiliki waktu sebelum keydown. Tunggu hingga ada selang waktu.
    if (motion && (running || time <= motion.start)) requestDraw();
    return {...position, facing, running, appearance};
  }

  return {setMap, setAppearance, keyChange, stop, update,
          get ready() { return Boolean(position && appearance); }};
}

function bindCharacterControls(player, toggleFollow, toggleFootprint) {
  function handle(event, down) {
    if (down && (event.altKey || event.ctrlKey || event.metaKey ||
        event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName))) return;
    const key = event.key.toLowerCase();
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
