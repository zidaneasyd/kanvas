'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createDefaultCharacter,WorldSprite}=vm.runInNewContext(
  ['character/default.js','world/sprites.js'].map(file=>fs.readFileSync(path.join(__dirname,'../js',file),'utf8')).join('\n')+
  '\n({createDefaultCharacter,WorldSprite})',{document:{createElement(){
    const faces=[];let points;
    return {faces,getContext:()=>({
      beginPath(){points=[];},moveTo(x,y){points.push([x,y]);},lineTo(x,y){points.push([x,y]);},
      closePath(){},fill(){faces.push({points,style:this.fillStyle});}
    })};
  }}});
const plain=x=>JSON.parse(JSON.stringify(x));
const camera=(zoom,ox=0,oy=0)=>({zoom,project:(u,v)=>[(u-v)*32,(u+v)*16],screen:(u,v)=>[ox+(u-v)*32*zoom,oy+(u+v)*16*zoom]});

test('visual karakter bawaan beralas setengah petak, tinggi 64 px dan anchor di pusat alas',()=>{
  const frame=createDefaultCharacter(camera(2,200,150));
  assert.equal(frame.image.width,32);assert.equal(frame.image.height,80);
  assert.equal(frame.footX,16);assert.equal(frame.footY,72);
  assert.equal(frame.mirrorWithFacing,false);
  assert.deepEqual(plain(frame.image.faces.map(f=>f.points)),[
    [[0,72],[16,80],[16,16],[0,8]],
    [[32,72],[16,80],[16,16],[32,8]],
    [[16,0],[32,8],[16,16],[0,8]]
  ]);
});

test('frame bawaan memakai transform sprite umum, termasuk elevasi dan opacity',()=>{
  const frame=createDefaultCharacter(camera(1));
  let call=null;
  const ctx={save(){},restore(){},translate(x,y){this.origin=[x,y];},scale(x){this.mirrored=x===-1;},
    drawImage(...args){call={args,origin:this.origin,mirrored:this.mirrored,smooth:this.imageSmoothingEnabled,alpha:this.globalAlpha};}};
  WorldSprite.draw(ctx,camera(2,100,50),{u:3.5,v:3.5},frame,{elevationPx:8,opacity:0.48});
  assert.equal(call.args[0],frame.image);
  assert.deepEqual(call.args.slice(1),[-32,-144,64,160]);
  assert.deepEqual(call.origin,[100,258]);
  assert.equal(call.mirrored,undefined);
  assert.equal(call.smooth,false);assert.equal(call.alpha,0.48);
});
