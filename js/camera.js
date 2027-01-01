'use strict';

function createCamera(canvas, onChange) {
  const DEFAULT_ZOOM = 2;
  const MIN_ZOOM = 0.05;
  const MAX_ZOOM = 4;
  let width, height, ox, oy, zoom = DEFAULT_ZOOM;
  let preferredZoom = DEFAULT_ZOOM;
  let pointer = null, drag = null, lastMiddle = null;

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
    if (width === undefined) return;
    const tile = pointer && inside(pointer) ? world(pointer.x, pointer.y).map(Math.floor) : null;
    onChange(tile, cameraChanged);
  }

  // Pertahankan titik tengah dunia saat ukuran layar berubah.
  function resize(nextWidth, nextHeight) {
    if (width === undefined) {
      ox = nextWidth / 2;
      oy = nextHeight / 2;
    } else {
      ox += (nextWidth - width) / 2;
      oy += (nextHeight - height) / 2;
      if (drag) grip();
    }
    width = nextWidth;
    height = nextHeight;
    refresh(true);
  }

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
    smaller.disabled = zoom <= MIN_ZOOM;
    larger.disabled = zoom >= MAX_ZOOM;
  }

  function zoomAt(factor, p = {x:width / 2, y:height / 2}) {
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
    preferredZoom = scale;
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
    preferredZoom = zoom = DEFAULT_ZOOM;
    updateZoom();
    refresh(changed);
  }

  // Hitung batas setelah proyeksi. Setiap poligon memakai zoom pilihan pengguna
  // sebagai batas atas agar zoom otomatis tidak terus mengecil.
  function fit(points) {
    const projected = points.map(([u, v]) => screen(u, v));
    const xs = projected.map(p => p[0]), ys = projected.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    const scale = Math.max(MIN_ZOOM, Math.min(preferredZoom,
      zoom * (width - 40) / (right - left),
      zoom * (height - 96) / (bottom - top)));
    ox = width / 2 + (ox - (left + right) / 2) * scale / zoom;
    oy = height / 2 + (oy - (top + bottom) / 2) * scale / zoom;
    zoom = scale;
    if (drag) grip();
    updateZoom();
    refresh(true);
  }

  return {
    screen, world, resize, fit,
    get width() { return width; },
    get height() { return height; },
    get zoom() { return zoom; }
  };
}
