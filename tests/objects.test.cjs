'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
let created=0;
const {WorldObjects,WorldSprite,Polygon}=vm.runInNewContext(
  ['polygon.js','character/collision.js','world/sprites.js','world/objects.js'].map(file=>fs.readFileSync(path.join(__dirname,'../js',file),'utf8')).join('\n')+
  '\n({WorldObjects,WorldSprite,Polygon})',{document:{createElement(){
    created++;
    const faces=[];let path;
    return {faces,getContext:()=>({
      beginPath(){path=[];},moveTo(x,y){path.push([x,y]);},lineTo(x,y){path.push([x,y]);},
      closePath(){},fill(){faces.push({points:path,style:this.fillStyle});}
    })};
  }}});
const plain=x=>JSON.parse(JSON.stringify(x));
const rect=(u,v,w,h)=>[[u,v],[u+w,v],[u+w,v+h],[u,v+h]];
const camera=(zoom,ox=0,oy=0)=>({zoom,project:(u,v)=>[(u-v)*32,(u+v)*16],screen:(u,v)=>[ox+(u-v)*32*zoom,oy+(u+v)*16*zoom]});
const centered=()=>{
  const points=rect(0,0,7,7);return WorldObjects.centeredBlock(points,Polygon.interiorGrid(points).contains);
};

test('balok native beralas 0,5 × 0,5 petak, tinggi 64 px dan tiga sisi proyeksi akurat',()=>{
  const block=centered();
  assert.deepEqual(plain(block),{u:3.5,v:3.5,width:0.5,depth:0.5,heightPx:64,appearance:null});
  const g=plain(WorldObjects.geometry(block,camera(1)));
  assert.deepEqual(g.bottom,[[0,104],[16,112],[0,120],[-16,112]]);
  assert.deepEqual(g.top,[[0,40],[16,48],[0,56],[-16,48]]);
  assert.equal(g.faces.length,3);
  const moved=plain(WorldObjects.geometry(block,camera(2,200,150)));
  for(const k of ['bottom','top'])assert.deepEqual(moved[k],g[k].map(([x,y])=>[200+x*2,150+y*2]));
  assert.equal(WorldObjects.centeredBlock(null,()=>false),null);
});

test('balok berada di petak valid dekat pusat kontur cekung, tapak tidak memotong batas',()=>{
  const points=[[0,0],[9,0],[9,1],[1,1],[1,9],[0,9]],grid=Polygon.interiorGrid(points);
  const block=WorldObjects.centeredBlock(points,grid.contains);
  for(const du of [-0.25,0.25])for(const dv of [-0.25,0.25])
    assert.ok(grid.contains(Math.floor(block.u+du),Math.floor(block.v+dv)));
});

test('depth sorting: karakter depan, belakang, pada titik spawn dan terbang di atas balok',()=>{
  const b={u:3.5,v:3.5,heightPx:64};
  assert.equal(WorldObjects.characterInFront(b,{u:4,v:4,heightPx:0}),true);
  assert.equal(WorldObjects.characterInFront(b,{u:3,v:3,heightPx:0}),false);
  assert.equal(WorldObjects.characterInFront(b,{u:3.5,v:3.5,heightPx:0}),true);
  assert.equal(WorldObjects.characterInFront(b,{u:2,v:2,heightPx:64}),true);
});

test('visual native transparan dibuat sekali pada skala 1x dan anchor di pusat alas',()=>{
  const block=centered(),before=created;
  const frame=WorldObjects.defaultFrame(block,camera(1));
  assert.equal(created,before+1);
  assert.equal(frame.image.width,32);assert.equal(frame.image.height,80);
  assert.equal(frame.footX,16);assert.equal(frame.footY,72);
  assert.deepEqual(plain(frame.image.faces.at(-1).points),[[16,0],[32,8],[16,16],[0,8]]);
  assert.equal(WorldObjects.defaultFrame({...block,u:20,v:-9},camera(3)),frame);
  assert.equal(created,before+1);
});

test('objek native menerima appearance sprite pengganti dan transform bersama',()=>{
  const block=centered(),image={width:48,height:96};
  const frame={image,footX:24,footY:92};
  let call=null;
  const ctx={save(){},restore(){},translate(x,y){this.origin=[x,y];},scale(x){this.mirrored=x===-1;},
    drawImage(...args){call={args,origin:this.origin,mirrored:this.mirrored,smooth:this.imageSmoothingEnabled,alpha:this.globalAlpha};}};
  WorldObjects.draw(ctx,camera(2,100,50),{
    ...block,appearance:frame,elevationPx:8,scale:1.5,mirror:true,opacity:0.4
  });
  assert.equal(call.args[0],image);
  assert.deepEqual(call.args.slice(1),[-72,-276,144,288]);
  assert.deepEqual(call.origin,[100,258]);assert.equal(call.mirrored,true);
  assert.equal(call.smooth,false);assert.equal(call.alpha,0.4);
  assert.equal(WorldSprite.depth(block),7);
});
