'use strict';

// Denah disimpan dalam koordinat dunia. Gambar ulang tanpa mengacak isi blok.
function drawTown(ctx, camera, plan) {
  const {screen, zoom} = camera;
  function shape(points, color) {
    ctx.beginPath();
    ctx.moveTo(...screen(...points[0]));
    for (let i = 1; i < points.length; i++) ctx.lineTo(...screen(...points[i]));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function rect(u, v, w, h, color) {
    shape([[u,v], [u+w,v], [u+w,v+h], [u,v+h]], color);
  }
  function oval(u, v, radius, color) {
    ctx.beginPath();
    ctx.ellipse(...screen(u,v), 32*radius*zoom, 16*radius*zoom, 0, 0, 2*Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function tree(x,y) {
    oval(x+0.12, y+0.12, 0.42, '#152f32');
    oval(x, y, 0.40, '#438675');
    oval(x-0.05, y-0.08, 0.30, '#69a58a');
  }

  shape(plan.points, '#18232eec');
  const roofs = ['#6589a7','#9bb2c5','#7397b3','#5680a3'];
  for (const block of plan.blocks) {
    const {u, v, w, h, kind, neighbors} = block;
    const cx = u + w/2, cy = v + h/2;
    // Garis putus-putus hanya pada jalan yang memisahkan dua blok.
    if (neighbors[0]) {
      for (let i = 1; i < w; i++) rect(u+i-0.25, v-0.025, 0.5, 0.05, '#8b9faf');
    }
    if (neighbors[3]) {
      for (let i = 1; i < h; i++) rect(u-0.025, v+i-0.25, 0.05, 0.5, '#8b9faf');
    }
    rect(u+0.5, v+0.5, w-1, h-1, '#547083');
    if (kind === 'houses') {
      rect(u+0.57, v+0.57, w-1.14, h-1.14, '#263c4e');
      for (const {x, y, width, height, shade} of block.lots) {
        rect(x+0.12, y+0.12, width, height, '#132635');
        rect(x, y, width, height, roofs[shade]);
        if (width > height) rect(x, y, width, height/2, '#c1dff546');
        else rect(x, y, width/2, height, '#c1dff546');
      }
    } else {
      const square = kind === 'square';
      rect(u+0.57, v+0.57, w-1.14, h-1.14, square ? '#aa9164' : '#28544e');
      const path = square ? '#f0d29a' : '#799b80';
      rect(cx-0.17, v+0.5, 0.34, h-1, path);
      rect(u+0.5, cy-0.17, w-1, 0.34, path);
      for (const x of [u+1.2, u+w-1.2]) {
        for (const y of [v+1.2, v+h-1.2]) tree(x, y);
      }
      if (square) {
        oval(cx, cy, 1.06, '#f3d9a8');
        oval(cx, cy, 0.83, '#267a98');
        oval(cx, cy, 0.64, '#65c6d4');
        oval(cx, cy, 0.22, '#e8fbff');
      }
    }
  }
}
