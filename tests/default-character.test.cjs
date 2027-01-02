'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createHash}=require('node:crypto');
const {createDefaultCharacter,WorldSprite}=vm.runInNewContext(
  ['character/analysis.js','character/asset.js','character/default.js','world/sprites.js'].map(file=>fs.readFileSync(path.join(__dirname,'../js',file),'utf8')).join('\n')+
  '\n({createDefaultCharacter,WorldSprite})',{document:{createElement(){
    const pixels=[];
    return {pixels,getContext:()=>({
      fillRect(x,y,w,h){pixels.push({x,y,w,h,color:this.fillStyle});}
    })};
  }}});
const camera=(zoom,ox=0,oy=0)=>({zoom,screen:(u,v)=>[ox+(u-v)*32*zoom,oy+(u+v)*16*zoom]});

test('manekin bawaan mempertahankan semua piksel sumber pada 1x dan memakai palet UI',()=>{
  const frame=createDefaultCharacter();
  assert.equal(frame.name,'MANEKIN');
  assert.equal(frame.image.width,22);assert.equal(frame.image.height,41);
  assert.equal(frame.footX,11.5);assert.equal(frame.footY,41);
  assert.equal(frame.image.pixels.length,616);
  const symbols={'#dedede':'1','#202020':'2','#bbbbbb':'3','#3b3b3b':'4','#777777':'5','#aaaaaa':'6'};
  const rows=Array.from({length:41},()=>Array(22).fill('.'));
  for(const {x,y,w,h,color} of frame.image.pixels){
    assert.equal(w,1);assert.equal(h,1);assert.ok(symbols[color]);
    rows[y][x]=symbols[color];
  }
  const hash=createHash('sha256').update(rows.map(row=>row.join('')).join('\n')).digest('hex');
  assert.equal(hash,'3850bef4cb51be052adab136d0435ff118b6a90ece95c35299b8c60e4c4bb25c');
});

test('frame manekin memakai transform sprite umum, termasuk elevasi, mirror dan opacity',()=>{
  const frame=createDefaultCharacter();
  let call=null;
  const ctx={save(){},restore(){},translate(x,y){this.origin=[x,y];},scale(x){this.mirrored=x===-1;},
    drawImage(...args){call={args,origin:this.origin,mirrored:this.mirrored,smooth:this.imageSmoothingEnabled,alpha:this.globalAlpha};}};
  WorldSprite.draw(ctx,camera(2,100,50),{u:3.5,v:3.5},frame,{elevationPx:8,opacity:0.48,mirror:true});
  assert.equal(call.args[0],frame.image);
  assert.deepEqual(call.args.slice(1),[-23,-82,44,82]);
  assert.deepEqual(call.origin,[100,258]);
  assert.equal(call.mirrored,true);
  assert.equal(call.smooth,false);assert.equal(call.alpha,0.48);
});
