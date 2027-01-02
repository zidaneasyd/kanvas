'use strict';

function createCamera(canvas, onChange) {
  const DEFAULT_ZOOM = 2;
  const FOLLOW_ZOOM = 1;
  const FOLLOW_PADDING = 32; // Piksel layar ekstra di setiap tepi mode Batas Map.
  const MIN_ZOOM = 0.025;
  const MAX_ZOOM = 4;
  let width, height, ox, oy, zoom = DEFAULT_ZOOM;
  let preferredZoom = DEFAULT_ZOOM;
  let pointer = null, drag = null, lastMiddle = null;

  let limits = null;
  let manualView = null, followMode = 'classic';

  function centerOn(u, v) {
    const [x, y] = project(u, v);
    ox = width / 2 - x * zoom;
    oy = height / 2 - y * zoom;
  }

  function setFollow(active, mode = followMode) {
    const nextMode = mode === 'bounded' ? 'bounded' : 'classic';
    const modeChanged = nextMode !== followMode;
    followMode = nextMode;
    if (active === Boolean(manualView)) {
      if (active && modeChanged) refresh(true);
      return;
    }
    release();
    lastMiddle = null;
    if (active) {
      manualView = {center: world(width / 2, height / 2), zoom};
      zoom = FOLLOW_ZOOM;
      canvas.classList.add('following');
    } else {
      zoom = manualView.zoom;
      centerOn(...manualView.center);
      manualView = null;
      canvas.classList.remove('following');
    }
    updateZoom();
    refresh(true);
  }

  function track({u, v, followHeightPx=0}) {
    if (!manualView) return;
    centerOn(u, v);
    oy += followHeightPx*zoom;
    if (followMode === 'bounded' && limits) {
      ox = clampFollowAxis(ox, limits.left, limits.right, width);
      oy = clampFollowAxis(oy, limits.top, limits.bottom, height);
    }
    if (pointer) refresh();
  }

  function project(u, v) {
    return [(u - v) * 32, (u + v) * 16];
  }

  function screen(u, v) {
    const [x, y] = project(u, v);
    return [ox + x * zoom, oy + y * zoom];
  }

  function setLimits(points, manual = true) {
    release();
    lastMiddle = null;
    limits = null;
    if (points) {
      const path = points.map(([u, v]) => project(u, v));
      const xs = path.map(p => p[0]), ys = path.map(p => p[1]);
      limits = {points, path, manual, left: Math.min(...xs), right: Math.max(...xs),
                top: Math.min(...ys), bottom: Math.max(...ys)};
    }
    document.getElementById('reset').title = limits?.manual ? 'Tampilkan seluruh poligon (0)' : 'Reset tampilan (0)';
    refresh(true);
  }

  // Jika tapak muat, jaga tepinya di layar. Saat diperbesar, batasi
  // pergeseran sampai sisi terjauh mencapai tepi ruang tampilan.
  function clampAxis(offset, min, max, size, margin) {
    const a = margin - min * zoom;
    const b = size - margin - max * zoom;
    return Math.min(Math.max(a, b), Math.max(Math.min(a, b), offset));
  }

  // Mode Batas Map berhenti setelah tepi kontur, dengan sedikit ruang ekstra.
  // Jika seluruh batas yang diperluas muat, pusatkan map pada sumbu itu.
  function clampFollowAxis(offset, min, max, size) {
    const lower = size - max * zoom - FOLLOW_PADDING;
    const upper = FOLLOW_PADDING - min * zoom;
    if (lower > upper) return (lower + upper) / 2;
    return Math.max(lower, Math.min(upper, offset));
  }

  function constrain() {
    const {path, left, right, top, bottom} = limits;
    ox = clampAxis(ox, left, right, width, 20);
    oy = clampAxis(oy, top, bottom, height, 48);
    if ((right-left)*zoom <= width-40 || (bottom-top)*zoom <= height-96) return;

    // Pada zoom tinggi, lekukan dalam bisa memenuhi layar dengan ruang kosong.
    // Batasi jarak pusat layar ke sisi terdekat jika pusat di luar poligon.
    const x = (width / 2 - ox) / zoom, y = (height / 2 - oy) / zoom;
    let inside = false, distance = Infinity, dx, dy;
    for (let i = 0; i < path.length; i++) {
      const [a,b] = path[i], [c,d] = path[(i+1) % path.length];
      const u = c-a, v = d-b;
      if ((b > y) !== (d > y) && x < a + u*(y-b)/v) inside = !inside;
      const t = Math.max(0, Math.min(1, ((x-a)*u + (y-b)*v) / (u*u + v*v)));
      const vx = x-a-t*u, vy = y-b-t*v;
      const r = Math.hypot(vx, vy);
      if (r < distance) {
        distance = r;
        dx = vx;
        dy = vy;
      }
    }
    const radius = 0.35 * Math.min(width, height) / zoom;
    if (!inside && distance > radius) {
      ox += dx * (1 - radius / distance) * zoom;
      oy += dy * (1 - radius / distance) * zoom;
    }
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
    if (limits?.manual && cameraChanged && !manualView) {
      constrain();
      if (drag) grip();
    }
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
    if (manualView) return;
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
    const locked = Boolean(manualView);
    smaller.disabled = locked || zoom <= MIN_ZOOM;
    larger.disabled = locked || zoom >= MAX_ZOOM;
    document.getElementById('reset').disabled = locked;
  }

  function zoomAt(factor, p = {x:width / 2, y:height / 2}) {
    if (manualView) return;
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
    if (e.key !== '0' || e.ctrlKey || e.metaKey || e.altKey ||
        document.querySelector?.('dialog[open]') || e.target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
    resetView();
  });

  document.getElementById('reset').onclick = resetView;
  function resetView() {
    if (manualView) return;
    lastMiddle = null;
    release();
    if (pointer?.type === 'touch') pointer = null;
    if (limits?.manual) {
      fit(limits.points, MAX_ZOOM);
      return;
    }
    const changed = ox !== width / 2 || oy !== height / 2 || zoom !== DEFAULT_ZOOM;
    ox = width / 2;
    oy = height / 2;
    preferredZoom = zoom = DEFAULT_ZOOM;
    updateZoom();
    refresh(changed);
  }

  // Hitung batas setelah proyeksi. Setiap poligon memakai zoom pilihan pengguna
  // sebagai batas atas agar zoom otomatis tidak terus mengecil.
  function fit(points, ceiling = preferredZoom) {
    const projected = points.map(([u, v]) => screen(u, v));
    const xs = projected.map(p => p[0]), ys = projected.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    const scale = Math.max(MIN_ZOOM, Math.min(ceiling,
      zoom * (width - 40) / (right - left),
      zoom * (height - 96) / (bottom - top)));
    ox = width / 2 + (ox - (left + right) / 2) * scale / zoom;
    oy = height / 2 + (oy - (top + bottom) / 2) * scale / zoom;
    zoom = scale;
    if (drag) grip();
    updateZoom();
    refresh(true);
  }

  function snapshot() {
    const view=manualView||{center:world(width/2,height/2),zoom};
    return {center:view.center.slice(),zoom:view.zoom,preferredZoom};
  }
  function restore(view) {
    if(!Array.isArray(view?.center)||view.center.length!==2||
        !view.center.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)||
        !Number.isFinite(view.zoom)||view.zoom<MIN_ZOOM||view.zoom>MAX_ZOOM) return;
    if(manualView)setFollow(false);
    zoom=view.zoom;
    preferredZoom=Number.isFinite(view.preferredZoom)?
      Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,view.preferredZoom)):zoom;
    centerOn(...view.center);
    updateZoom();
    refresh(true);
  }
  function focus(u,v) {
    if(manualView) return;
    centerOn(u,v);
    refresh(true);
  }

  return {
    snapshot,restore,focus, project, screen, world, resize, fit, resetView, setLimits, setFollow, track,
    get width() { return width; },
    get height() { return height; },
    followZoom: FOLLOW_ZOOM,
    get zoom() { return zoom; }
  };
}
