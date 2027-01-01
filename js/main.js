'use strict';
const canvas = document.getElementById('kanvas');
const ctx = canvas.getContext('2d', {alpha: false});
const DEFAULT_ZOOM = 2;
let width, height, density, ox, oy, zoom = DEFAULT_ZOOM;
let pointer = null, drag = null, tile = null, frame = null, animating = false;

let polygon = null;

// Luas dalam koordinat grid, terlepas dari proyeksi dan zoom.
function gridArea(points) {
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const [u, v] = points[i];
    const [x, y] = points[(i + 1) % points.length];
    twiceArea += u * y - v * x;
  }
  return Math.abs(twiceArea) / 2;
}

function randomPolygon() {
  const rand = n => Math.floor(Math.random() * n);
  const maxSide = 32;
  const side = () => 5 + rand(maxSide - 4);
  const cols = side(), rows = side();
  const count = 3 + rand(Math.min(7, cols) - 2);
  const cuts = new Set();
  while (cuts.size < count - 1) cuts.add(1 + rand(cols - 1));
  const edges = [0, ...Array.from(cuts).sort((a,b) => a-b), cols];

  // Setiap pita melewati baris tengah agar bentuk menyatu tanpa sisi bersilangan.
  const mid = Math.floor(rows / 2);
  const top = [], bottom = [];
  for (let i = 0; i < count; i++) {
    let a = rand(mid + 1), b = mid + 1 + rand(rows - mid);
    if (i && a === top[i-1] && b === bottom[i-1]) a = (a + 1) % (mid + 1);
    top.push(a);
    bottom.push(b);
  }

  const points = [[0, top[0]]];
  for (let i = 1; i < count; i++) {
    if (top[i] !== top[i-1]) points.push([edges[i], top[i-1]], [edges[i], top[i]]);
  }
  points.push([cols, top[count-1]], [cols, bottom[count-1]]);
  for (let i = count - 1; i > 0; i--) {
    if (bottom[i] !== bottom[i-1]) points.push([edges[i], bottom[i]], [edges[i], bottom[i-1]]);
  }
  points.push([0, bottom[0]]);

  const [cu, cv] = world(width / 2, height / 2);
  const x = Math.round(cols / 2);
  const y = Math.round((Math.min(...top) + Math.max(...bottom)) / 2);
  const swap = rand(2);
  return points.map(([u,v]) => {
    const [du,dv] = swap ? [v-y, u-x] : [u-x, v-y];
    return [Math.round(cu) + du, Math.round(cv) + dv];
  });
}

document.getElementById('polygon').onclick = () => {
  let next;
  do { next = randomPolygon(); } while (JSON.stringify(next) === JSON.stringify(polygon));
  polygon = next;
  document.getElementById('area').textContent = 'Luas ' + gridArea(polygon) + ' petak';
  requestDraw();
};

function screen(u, v) {
  return [ox + (u - v) * 32 * zoom, oy + (u + v) * 16 * zoom];
}

function world(x, y) {
  const a = (x - ox) / (32 * zoom);
  const b = (y - oy) / (16 * zoom);
  return [(b + a) / 2, (b - a) / 2];
}

function inside(p) {
  return p.x >= 0 && p.x < width && p.y >= 0 && p.y < height;
}

function refresh(cameraChanged = false) {
  const next = pointer && inside(pointer) ? world(pointer.x, pointer.y).map(Math.floor) : null;
  if (!cameraChanged && next?.[0] === tile?.[0] && next?.[1] === tile?.[1]) return;
  tile = next;
  requestDraw();
}

// Gabungkan semua perubahan sebelum layar diperbarui dalam satu frame.
function requestDraw() {
  if (frame === null) frame = requestAnimationFrame(draw);
}

function traceRect(u, v, cols, rows) {
  ctx.beginPath();
  ctx.moveTo(...screen(u, v));
  ctx.lineTo(...screen(u + cols, v));
  ctx.lineTo(...screen(u + cols, v + rows));
  ctx.lineTo(...screen(u, v + rows));
  ctx.closePath();
}

const fps = document.getElementById('fps');
const render = document.getElementById('render');
const samples = [];
let statsTimer = null, lastUpdate = -Infinity;

function updateStats(time, duration) {
  samples.push(time);
  while (samples[0] <= time - 1000) samples.shift();
  if (time - lastUpdate >= 250 || !animating) {
    fps.textContent = samples.length + ' FPS';
    render.textContent = 'Render ' + duration.toFixed(2) + ' ms';
    lastUpdate = time;
  }
  clearTimeout(statsTimer);
  // Saat kanvas diam, perbarui angka sekali tanpa meminta frame tambahan.
  statsTimer = setTimeout(() => {
    fps.textContent = '0 FPS';
    samples.length = 0;
    lastUpdate = -Infinity;
  }, 1000);
}

function draw(time) {
  const start = performance.now();
  frame = null;
  if (animating) requestDraw();
  ctx.fillStyle = '#121212';
  ctx.fillRect(0, 0, width, height);

  // Culling: batas tiap sumbu berasal dari dua sudut layar yang berlawanan.
  const u0 = Math.floor(world(0, 0)[0]) - 1;
  const u1 = Math.ceil(world(width, height)[0]) + 1;
  const v0 = Math.floor(world(width, 0)[1]) - 1;
  const v1 = Math.ceil(world(0, height)[1]) + 1;
  ctx.beginPath();
  for (let u = u0; u <= u1; u++) {
    ctx.moveTo(...screen(u, v0));
    ctx.lineTo(...screen(u, v1));
  }
  for (let v = v0; v <= v1; v++) {
    ctx.moveTo(...screen(u0, v));
    ctx.lineTo(...screen(u1, v));
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#3b3b3b';
  ctx.stroke();

  if (tile) {
    traceRect(tile[0], tile[1], 1, 1);
    ctx.fillStyle = animating ? `hsl(0 0% ${22 + 6 * Math.sin(time / 300)}%)` : '#292929';
    ctx.fill();
  }

  if (polygon) {
    ctx.beginPath();
    ctx.moveTo(...screen(...polygon[0]));
    for (let i = 1; i < polygon.length; i++) ctx.lineTo(...screen(...polygon[i]));
    ctx.closePath();
    ctx.strokeStyle = '#2684ff';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  updateStats(time, performance.now() - start);
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  if (width === rect.width && height === rect.height && ratio === density) return;
  if (width !== undefined) {
    ox += (rect.width - width) / 2;
    oy += (rect.height - height) / 2;
    if (drag) grip();
  }
  width = rect.width;
  height = rect.height;
  density = ratio;
  ox ??= width / 2;
  oy ??= height / 2;
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  ctx.setTransform(density, 0, 0, density, 0, 0);
  refresh(true);
}

function watchDensity() {
  resize();
  matchMedia('(resolution: ' + density + 'dppx)').addEventListener('change', watchDensity, {once:true});
}
watchDensity();
new ResizeObserver(resize).observe(canvas);

function position(e) {
  const rect = canvas.getBoundingClientRect();
  return {id:e.pointerId, type:e.pointerType, x:e.clientX - rect.left, y:e.clientY - rect.top};
}

function grip() {
  drag.dx = pointer.x - ox;
  drag.dy = pointer.y - oy;
}

function release() {
  if (!drag) return;
  const id = drag.id;
  drag = null;
  canvas.classList.remove('drag');
  if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
}

let lastMiddle = null;
function cancel() {
  lastMiddle = null;
  release();
  pointer = null;
  refresh();
}

canvas.onpointerdown = e => {
  const mouse = e.pointerType === 'mouse';
  if (drag || !e.isPrimary || e.button !== (mouse ? 1 : 0)) return;
  if (mouse) e.preventDefault(); // Cegah gulir otomatis dari klik tengah.
  const p = position(e);
  if (!inside(p)) return;
  pointer = p;
  drag = {id:p.id, mask:mouse ? 4 : 1, start:p, time:e.timeStamp, moved:false};
  grip();
  canvas.classList.add('drag');
  try { canvas.setPointerCapture(p.id); } catch { /* Geser di dalam kanvas saja. */ }
  refresh();
};

function finish(e) {
  release();
  pointer = e.pointerType === 'touch' ? null : position(e);
  refresh();
}

canvas.onpointermove = e => {
  if (drag) {
    if (drag.id !== e.pointerId) return;
    if (!(e.buttons & drag.mask)) return finish(e);
    pointer = position(e);
    if (!inside(pointer) && !canvas.hasPointerCapture(drag.id)) return cancel();
    if (Math.hypot(pointer.x-drag.start.x, pointer.y-drag.start.y) > 5) drag.moved = true;
    const x = pointer.x - drag.dx, y = pointer.y - drag.dy;
    const changed = x !== ox || y !== oy;
    ox = x;
    oy = y;
    refresh(changed);
  } else if (e.isPrimary && e.pointerType !== 'touch') {
    pointer = position(e);
    refresh();
  }
};
canvas.onpointerup = e => {
  if (drag?.id !== e.pointerId) return;
  const {start, time, moved} = drag;
  finish(e);
  if (e.pointerType !== 'mouse' || e.button !== 1 || moved ||
      e.timeStamp - time > 350 || Math.hypot(pointer.x-start.x, pointer.y-start.y) > 5) {
    lastMiddle = null;
    return;
  }
  if (lastMiddle && e.timeStamp - lastMiddle.time <= 400 &&
      Math.hypot(pointer.x-lastMiddle.x, pointer.y-lastMiddle.y) <= 6) {
    resetView();
  } else {
    lastMiddle = {x:pointer.x, y:pointer.y, time:e.timeStamp};
  }
};
canvas.onpointerleave = e => {
  if (pointer?.id !== e.pointerId) return;
  if (drag && canvas.hasPointerCapture(e.pointerId)) {
    pointer = position(e);
    refresh();
  } else cancel();
};
canvas.onpointercancel = e => {
  if (pointer?.id === e.pointerId) cancel();
};
canvas.onlostpointercapture = e => {
  if (drag?.id === e.pointerId && !canvas.hasPointerCapture(e.pointerId)) cancel();
};
window.addEventListener('blur', cancel);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); });

const smaller = document.getElementById('out');
const larger = document.getElementById('in');
function updateZoom() {
  document.getElementById('level').value = Math.round(zoom * 100) + '%';
  smaller.disabled = zoom <= 0.25;
  larger.disabled = zoom >= 4;
}

function zoomAt(factor, p = {x:width / 2, y:height / 2}) {
  const scale = Math.min(4, Math.max(0.25, zoom * factor));
  const ratio = scale / zoom;
  if (ratio !== 1) {
    ox = p.x - (p.x - ox) * ratio;
    oy = p.y - (p.y - oy) * ratio;
    zoom = scale;
    if (drag) grip();
  }
  updateZoom();
  refresh(ratio !== 1);
}
updateZoom();
smaller.onclick = () => zoomAt(0.8);
larger.onclick = () => zoomAt(1.25);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const p = position(e);
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1;
  if (!drag) pointer = {...p, id:pointer?.id ?? 1, type:'mouse'};
  zoomAt(Math.exp(-0.0015 * e.deltaY * unit), p);
}, {passive:false});

window.addEventListener('keydown', e => {
  if (e.key !== '0' || e.ctrlKey || e.metaKey || e.altKey) return;
  resetView();
});

document.getElementById('reset').onclick = resetView;
function resetView() {
  lastMiddle = null;
  release();
  if (pointer?.type === 'touch') pointer = null;
  const changed = ox !== width / 2 || oy !== height / 2 || zoom !== DEFAULT_ZOOM;
  ox = width / 2;
  oy = height / 2;
  zoom = DEFAULT_ZOOM;
  updateZoom();
  refresh(changed);
}

const animation = document.getElementById('animate');
animation.onclick = () => {
  animating = !animating;
  animation.setAttribute('aria-pressed', String(animating));
  animation.title = animating ? 'Kembali ke mode sesuai kebutuhan' : 'Aktifkan animasi berkelanjutan';
  // Saat dijeda, frame terakhir mengembalikan sorotan statis.
  requestDraw();
};

const fullscreen = document.getElementById('fullscreen');
const notice = document.getElementById('notice');
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    notice.textContent = 'Layar penuh tidak tersedia di peramban ini.';
    setTimeout(() => { notice.textContent = ''; }, 3000);
  }
};
document.addEventListener('fullscreenchange', () => {
  const active = Boolean(document.fullscreenElement);
  fullscreen.setAttribute('aria-pressed', String(active));
  fullscreen.title = active ? 'Keluar dari layar penuh' : 'Layar penuh';
});
