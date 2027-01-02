'use strict';

// Native world geometry. Dimensions are in grid units on the ground and
// unscaled screen pixels in the vertical elevation axis.
const WorldObjects = (() => {
  function centeredBlock(points,contains) {
    if(!points)return null;
    // A concave map may have an empty bounding-box center. Use the nearest
    // actual tile center (the same world-space rule used for spawn).
    const center=CharacterCollision.spawn(points,contains);
    return center?{...center,width:0.5,depth:0.5,heightPx:64,appearance:null}:null;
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

  // Rasterize the native fallback once at intrinsic 1× resolution.
  // The block can later use any supplied frame (image + anchor) instead,
  // without changing its world position, dimensions or draw pipeline.
  const nativeFrames=new Map();
  function defaultFrame(block,camera) {
    const key=[block.width,block.depth,block.heightPx].join(',');
    if(nativeFrames.has(key))return nativeFrames.get(key);
    const g=geometry({...block,u:0,v:0},{screen:camera.project,zoom:1});
    const all=[...g.top,...g.bottom];
    const left=Math.floor(Math.min(...all.map(p=>p[0]))),right=Math.ceil(Math.max(...all.map(p=>p[0])));
    const top=Math.floor(Math.min(...all.map(p=>p[1]))),bottom=Math.ceil(Math.max(...all.map(p=>p[1])));
    const image=document.createElement('canvas');
    image.width=right-left;image.height=bottom-top;
    const ctx=image.getContext('2d');
    for(const {color,points} of g.faces) {
      ctx.beginPath();
      points.forEach(([x,y],i)=>{if(i)ctx.lineTo(x-left,y-top);else ctx.moveTo(x-left,y-top);});
      ctx.closePath();ctx.fillStyle=color;ctx.fill();
    }
    const frame={image,footX:-left,footY:-top};
    nativeFrames.set(key,frame);return frame;
  }

  // Painter order uses the shared sprite depth. At an equal position the
  // character is drawn in front so the visual-only spawn stays usable.
  function characterInFront(block,pose) {
    return pose.heightPx>=block.heightPx+(block.elevationPx||0)||WorldSprite.depth(pose)>=WorldSprite.depth(block);
  }

  function draw(ctx,camera,block) {
    WorldSprite.draw(ctx,camera,block,block.appearance||defaultFrame(block,camera),{
      elevationPx:block.elevationPx??0,mirror:block.mirror??false,
      opacity:block.opacity??1,scale:block.scale??1
    });
  }
  return {centeredBlock,geometry,defaultFrame,characterInFront,draw};
})();
