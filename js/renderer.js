'use strict';

function createRenderer(ctx, camera, fps, render) {
  const {screen, world} = camera;
  let tile = null, polygon = null, frame = null, animating = false;

  let cutBounds = null;

  function setCut(active) {
    if (active && !polygon) return;
    if (active) {
      const us = polygon.map(p => p[0]), vs = polygon.map(p => p[1]);
      cutBounds = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
      clearTimeout(statsTimer);
      samples.length = 0;
      lastUpdate = -Infinity;
    } else {
      cutBounds = null;
    }
    tile = null;
    requestDraw();
  }

  function setTile(next, cameraChanged = false) {
    if (cutBounds && next) {
      // Garis poligon mengikuti grid. Uji pusat petak terhadap sisi vertikal.
      const [u, v] = next;
      let inside = false;
      for (let i = 0; i < polygon.length; i++) {
        const [x, y] = polygon[i];
        const [, y2] = polygon[(i + 1) % polygon.length];
        if (x > u && (y > v) !== (y2 > v)) inside = !inside;
      }
      if (!inside) next = null;
    }
    if (!cameraChanged && next?.[0] === tile?.[0] && next?.[1] === tile?.[1]) return;
    tile = next;
    requestDraw();
  }

  function setAnimating(active) {
    animating = active;
    // Saat dijeda, frame terakhir mengembalikan sorotan statis.
    requestDraw();
  }

  function setPolygon(points) {
    polygon = points;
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

  function tracePolygon() {
    ctx.beginPath();
    ctx.moveTo(...screen(...polygon[0]));
    for (let i = 1; i < polygon.length; i++) ctx.lineTo(...screen(...polygon[i]));
    ctx.closePath();
  }

  function drawGrid(u0, u1, v0, v1) {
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
  }

  function draw(time) {
    const start = performance.now();
    const {width, height} = camera;
    frame = null;
    if (animating && !cutBounds) requestDraw();
    ctx.fillStyle = '#121212';
    ctx.fillRect(0, 0, width, height);

    if (cutBounds) {
      // Gambar hanya rentang petak poligon. Klip juga mengikuti setiap lekukan.
      ctx.save();
      tracePolygon();
      ctx.clip();
      drawGrid(...cutBounds);
      ctx.restore();
    } else {
      // Culling: batas tiap sumbu berasal dari dua sudut layar yang berlawanan.
      const u0 = Math.floor(world(0, 0)[0]) - 1;
      const u1 = Math.ceil(world(width, height)[0]) + 1;
      const v0 = Math.floor(world(width, 0)[1]) - 1;
      const v1 = Math.ceil(world(0, height)[1]) + 1;
      drawGrid(u0, u1, v0, v1);
    }

    if (tile) {
      traceRect(tile[0], tile[1], 1, 1);
      ctx.fillStyle = animating && !cutBounds ? `hsl(0 0% ${22 + 6 * Math.sin(time / 300)}%)` : '#292929';
      ctx.fill();
    }

    if (polygon) {
      tracePolygon();
      ctx.strokeStyle = '#2684ff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (!cutBounds) updateStats(time, performance.now() - start);
  }

  return {requestDraw, setAnimating, setTile, setPolygon, setCut};
}
