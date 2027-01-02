'use strict';

// Common sprite rendering: a frame is an image plus an anchor in its
// original pixels, regardless of whether it was uploaded or generated.
const WorldSprite = (() => {
  const depth=({u,v})=>u+v;
  function draw(ctx,camera,position,frame,{elevationPx=0,mirror=false,opacity=1,scale=1}={}) {
    const [x,y]=camera.screen(position.u,position.v);
    const factor=camera.zoom*scale;
    const {image,footX,footY}=frame;
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    ctx.globalAlpha=opacity;
    ctx.translate(x,y-elevationPx*camera.zoom);
    if(mirror)ctx.scale(-1,1);
    ctx.drawImage(image,-footX*factor,-footY*factor,image.width*factor,image.height*factor);
    ctx.restore();
  }
  return {depth,draw};
})();
