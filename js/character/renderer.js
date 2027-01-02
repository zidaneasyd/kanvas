'use strict';

// Titik kaki mengikuti posisi dunia dan elevasi visual, termasuk saat sprite dicerminkan.
function drawCharacter(ctx, camera, pose, showFootprint) {
  function drawFootprint(ctx,camera,{u,v}) {
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#65e6a3';
    ctx.beginPath();
    const [x,y] = camera.screen(u,v);
    const r = CharacterCollision.radius * Math.SQRT1_2;
    const [right] = camera.screen(u+r,v-r);
    const [,bottom] = camera.screen(u+r,v+r);
    // Proyeksi lingkaran grid: elips 2:1 dengan pusat tepat pada titik kaki.
    ctx.ellipse(x,y,Math.abs(right-x),Math.abs(bottom-y),0,0,2*Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  const {u, v, facing, appearance} = pose;
  const frame = pose.visual?.frame || appearance;
  const [x,groundY] = camera.screen(u,v);
  const scale = camera.zoom;
  const y = groundY - pose.heightPx*scale;
  if (showFootprint) drawFootprint(ctx,camera,pose);
  if (showFootprint && y!==groundY) {
    // Satu garis vertikal dari kaki sprite ke titik yang sama pada grid.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x,y);ctx.lineTo(x,groundY);
    ctx.strokeStyle='#2684ff';ctx.lineWidth=1;ctx.stroke();
    ctx.restore();
  }
  WorldSprite.draw(ctx,camera,pose,frame,{
    elevationPx:pose.heightPx,
    mirror:pose.visual?pose.visual.mirror:appearance.mirrorWithFacing!==false&&facing.x<0,
    opacity:pose.ghost?0.48:1
  });
}
