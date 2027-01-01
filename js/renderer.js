'use strict';

function createRenderer(ctx, camera, fps, render) {
  const {screen, world} = camera;
  let tile = null, polygon = null, frame = null, animating = false;

  const gridColor = '#3b3b3b';
  const player = createCharacterController(requestDraw);
  let grid = null, cutGrid = null, showFootprint = false;

  function setFootprint(active) {
    showFootprint = active;
    requestDraw();
  }

  function setCut(active) {
    if (active && !polygon) return;
    if (active) {
      cutGrid = grid;
      clearTimeout(statsTimer);
      samples.length = 0;
      lastUpdate = -Infinity;
    } else {
      cutGrid = null;
    }
    tile = null;
    requestDraw();
  }

  function setTile(next, cameraChanged = false) {
    if (cutGrid && next && !cutGrid.contains(...next)) next = null;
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
    grid = Polygon.interiorGrid(points);
    if (cutGrid) cutGrid = grid;
    player.setMap(points, grid.contains);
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
    ctx.strokeStyle = gridColor;
    ctx.stroke();
  }

  function draw(time) {
    const start = performance.now();
    const {width, height} = camera;
    frame = null;
    const pose = player.update(time);
    if (pose) camera.track(pose);
    if (animating && !cutGrid) requestDraw();
    ctx.fillStyle = '#121212';
    ctx.fillRect(0, 0, width, height);

    if (!cutGrid) {
      // Culling: batas tiap sumbu berasal dari dua sudut layar yang berlawanan.
      const u0 = Math.floor(world(0, 0)[0]) - 1;
      const u1 = Math.ceil(world(width, height)[0]) + 1;
      const v0 = Math.floor(world(width, 0)[1]) - 1;
      const v1 = Math.ceil(world(0, height)[1]) + 1;
      drawGrid(u0, u1, v0, v1);
    }

    if (tile) {
      traceRect(tile[0], tile[1], 1, 1);
      ctx.fillStyle = animating && !cutGrid ? `hsl(0 0% ${22 + 6 * Math.sin(time / 300)}%)` : '#292929';
      ctx.fill();
    }

    if (polygon) {
      ctx.beginPath();
      if (cutGrid) {
        // Subjalur terpisah, satu kali stroke agar simpul tidak lebih tebal.
        for (const [u, v, x, y] of cutGrid.lines) {
          ctx.moveTo(...screen(u, v));
          ctx.lineTo(...screen(x, y));
        }
      }
      tracePolygon();
      ctx.strokeStyle = cutGrid ? gridColor : '#2684ff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (pose) drawCharacter(ctx, camera, pose, showFootprint);
    if (!cutGrid) updateStats(time, performance.now() - start);
  }

  return {player, setFootprint, requestDraw, setAnimating, setTile, setPolygon, setCut};
}
