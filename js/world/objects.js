'use strict';

// Native world geometry. Dimensions are in grid units on the ground and
// unscaled screen pixels in the vertical elevation axis.
const WorldObjects = (() => {
  function centeredBlock(points,contains) {
    if(!points)return null;
    // A concave map may have an empty bounding-box center. Use the nearest
    // actual tile center (the same world-space rule used for spawn).
    const center=CharacterCollision.spawn(points,contains);
    return center?{...center,width:0.5,depth:0.5,heightPx:128}:null;
  }

  function geometry(block,camera) {
    const {u,v,width,depth,heightPx}=block;
    const a=u-width/2,b=v-depth/2,c=u+width/2,d=v+depth/2;
    const bottom=[[a,b],[c,b],[c,d],[a,d]].map(p=>camera.screen(...p));
    const height=heightPx*camera.zoom;
    const top=bottom.map(([x,y])=>[x,y-height]);
    return {bottom,top,faces:[
      {color:'#50545a',points:[bottom[3],bottom[2],top[2],top[3]]},
      {color:'#686d73',points:[bottom[1],bottom[2],top[2],top[1]]},
      {color:'#92979d',points:top}
    ]};
  }

  // Painter order in U/V ground depth. At an equal position the character
  // is drawn in front so spawning on the visual-only object stays usable.
  function characterInFront(block,pose) {
    return pose.heightPx>=block.heightPx||pose.u+pose.v>=block.u+block.v;
  }

  function draw(ctx,camera,block) {
    for(const {color,points} of geometry(block,camera).faces) {
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
      ctx.closePath();
      ctx.fillStyle=color;ctx.fill();
    }
  }
  return {centeredBlock,geometry,characterInFront,draw};
})();
