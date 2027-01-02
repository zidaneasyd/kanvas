'use strict';

function createRenderer(ctx, camera, fps, render, minimap) {
  const {screen, world} = camera;
  let tile = null, polygon = null, frame = null, animating = false;

  const gridColor = '#3b3b3b';
  const player = createCharacterController(requestDraw);
  let grid = null, cutGrid = null, showFootprint = false, block = null;
  let portals=[], preview=null, hover=null, onPose=null, spriteTimer=null;

  function setPortals(next) { portals=next||[];minimap.setPortals(portals);requestDraw(); }
  function setPortalPreview(next, edge=null) { preview=next;hover=edge;requestDraw(); }
  function setPoseListener(fn) { onPose=fn; }
  function contains(u,v) { return Boolean(grid?.contains(u,v)); }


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

  function setPolygon(points, preserveInput=false) {
    polygon = points;
    minimap.setMap(points);
    grid = points ? Polygon.interiorGrid(points) : null;
    block = WorldObjects.centeredBlock(points, contains);
    if (cutGrid) cutGrid = grid;
    tile=null;portals=[];preview=null;hover=null;
    player.setMap(points, contains, preserveInput);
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
    if(spriteTimer!==null){clearTimeout(spriteTimer);spriteTimer=null;}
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
    if (polygon) {
      function trace(seg,color) {
        ctx.beginPath();
        ctx.moveTo(...screen(seg[0],seg[1]));
        ctx.lineTo(...screen(seg[2],seg[3]));
        ctx.strokeStyle=color;ctx.lineWidth=1;ctx.stroke();
      }
      if(hover&&!preview) trace(hover,'#568bbf');
      for(const p of portals) trace(p.segment,'#2684ff');
      if(preview) {
        trace(preview,'#70bdff');
        for(const [u,v] of [[preview[0],preview[1]],[preview[2],preview[3]]]) {
          const [x,y]=screen(u,v);
          ctx.fillStyle='#70bdff';ctx.fillRect(x-3,y-3,6,6);
        }
      }
    }
    // Draw the native solid in the same world space as the character.
    const behind=block&&pose&&!WorldObjects.characterInFront(block,pose);
    if(behind) drawCharacter(ctx,camera,pose,showFootprint);
    if(block) WorldObjects.draw(ctx,camera,block);
    if(pose&&!behind) drawCharacter(ctx,camera,pose,showFootprint);
    minimap.draw(pose);
    if (!cutGrid) updateStats(time, performance.now() - start);
    if (pose && onPose) onPose(pose,time);
    // Ketika diam, tidurkan kanvas hingga perubahan frame berikutnya.
    // Gerakan, animasi grid, dan event kamera tetap memakai rAF tersendiri.
    if(frame===null&&pose?.visual?.nextDelay!=null) {
      spriteTimer=setTimeout(()=>{spriteTimer=null;requestDraw();},Math.ceil(pose.visual.nextDelay));
    }
  }

  return {player, contains, setPortals, setPortalPreview, setPoseListener, setFootprint, requestDraw, setAnimating, setTile, setPolygon, setCut};
}
