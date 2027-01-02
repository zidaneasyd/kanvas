'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {WorldObjects,Polygon}=vm.runInNewContext(
  ['polygon.js','character/collision.js','world/objects.js'].map(file=>fs.readFileSync(path.join(__dirname,'../js',file),'utf8')).join('\n')+
  '\n({WorldObjects,Polygon})',{});
const plain=x=>JSON.parse(JSON.stringify(x));
const rect=(u,v,w,h)=>[[u,v],[u+w,v],[u+w,v+h],[u,v+h]];
const camera=(zoom,ox=0,oy=0)=>({zoom,screen:(u,v)=>[ox+(u-v)*32*zoom,oy+(u+v)*16*zoom]});

test('balok native beralas 0,5 × 0,5 petak, tinggi 128 px dan tiga sisi proyeksi akurat',()=>{
  const points=rect(0,0,7,7),grid=Polygon.interiorGrid(points);
  const block=WorldObjects.centeredBlock(points,grid.contains);
  assert.deepEqual(plain(block),{u:3.5,v:3.5,width:0.5,depth:0.5,heightPx:128});
  const g=plain(WorldObjects.geometry(block,camera(1)));
  assert.deepEqual(g.bottom,[[0,104],[16,112],[0,120],[-16,112]]);
  assert.deepEqual(g.top,[[0,-24],[16,-16],[0,-8],[-16,-16]]);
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
  const b={u:3.5,v:3.5,heightPx:128};
  assert.equal(WorldObjects.characterInFront(b,{u:4,v:4,heightPx:0}),true);
  assert.equal(WorldObjects.characterInFront(b,{u:3,v:3,heightPx:0}),false);
  assert.equal(WorldObjects.characterInFront(b,{u:3.5,v:3.5,heightPx:0}),true);
  assert.equal(WorldObjects.characterInFront(b,{u:2,v:2,heightPx:128}),true);
});
