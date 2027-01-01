'use strict';

// Titik kaki selalu mengacu ke posisi dunia, termasuk saat sprite dicerminkan.
function drawCharacter(ctx, camera, pose, showFootprint) {
  function drawFootprint(ctx,camera,{u,v}) {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#65e6a3';
    ctx.beginPath();
    CharacterCollision.footprint.forEach(([du,dv], i) => {
      const [x,y] = camera.screen(u+du,v+dv);
      if (i === 0) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  const {u, v, facing, appearance} = pose;
  const {image, footX, footY} = appearance;
  const [x,y] = camera.screen(u,v);
  const scale = 2 * camera.zoom;
  if (showFootprint) drawFootprint(ctx,camera,pose);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x,y);
  if (facing.x < 0) ctx.scale(-1,1);
  ctx.drawImage(image, -footX*scale, -footY*scale, image.width*scale, image.height*scale);
  ctx.restore();
}
