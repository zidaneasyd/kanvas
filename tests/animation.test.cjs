'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const fixture=require('../test-support/animation-fixture.cjs');

const {read,animation,controller}=vm.runInNewContext(
  ['analysis','asset','animation','collision','elevation','controller'].map(f=>readFileSync(join(__dirname,'../js/character',f+'.js'),'utf8')).join('\n')+
  '\n({read:readCharacterAsset,animation:CharacterAnimation,controller:createCharacterController})',
  {document:{createElement:()=>({getContext:()=>({fillRect(){}})})}});

test('paket v2 membaca frame ukuran bebas, anchor eksplisit, palet bersama dan urutan waktu per frame',()=>{
  const a=read(fixture),p=a.pack;
  assert.equal(p.frames.size,8);
  assert.equal(p.animations.size,3);
  assert.equal(p.primary,'first');
  assert.equal(p.frames.get('walkB').image.width,6);
  assert.equal(p.frames.get('walkB').footX,2.5);
  assert.equal(p.frames.get('walkB').analysis.pixelCount,7);
  const sel=animation.select(p,{x:0,y:1},false,1);
  for(const [t,id,delay] of [[0,'breathe1',500],[499,'breathe1',1],[500,'breathe2',300],[799,'breathe2',1],[800,'breathe1',500],[2100,'breathe2',300]]) {
    const v=animation.sample(p,sel,t);
    assert.equal(v.frameId,id);assert.equal(v.nextDelay,delay);
  }
});

test('pemetaan delapan arah: serong depan untuk S,SE,E,W,SW; belakang untuk N,NE,NW',()=>{
  const pack=read(fixture).pack;
  for(const [x,y,id,flip] of [[0,1,'walkA',false],[1,1,'walkA',false],[1,0,'walkA',false],
      [1,-1,'awayA',false],[0,-1,'awayA',false],[-1,-1,'awayA',true],[-1,0,'walkA',true],[-1,1,'walkA',true]]) {
    const run=animation.sample(pack,animation.select(pack,{x,y},true,1),0);
    assert.equal(run.frameId,id);assert.equal(run.mirror,flip);
    const idle=animation.sample(pack,animation.select(pack,{x,y},false,1),0);
    assert.equal(idle.frameId,y<0?'reverse':'breathe1');
    assert.equal(idle.mirror,flip);
    if(y<0)assert.equal(idle.nextDelay,null);
    if(x===0)assert.ok(animation.sample(pack,animation.select(pack,{x,y},true,-1),0).mirror);
  }
});

test('clip mengikuti gerakan nyata, tidak reset ketika arah beralih dalam klip yang sama, dan simpan mirror vertikal',()=>{
  const a=read(fixture);
  const p=controller(()=>{});
  p.setMap([[-8,-8],[8,-8],[8,8],[-8,8]],()=>true);
  p.setAppearance(a);
  assert.equal(p.update(0).visual.frameId,'breathe1');
  p.keyChange('a',true,0);
  let state=p.update(100);
  assert.equal(state.visual.frameId,'walkA');assert.ok(state.visual.mirror);
  p.keyChange('s',true,100);
  state=p.update(210);
  assert.equal(state.visual.frameId,'walkB');assert.ok(state.visual.mirror);
  p.keyChange('a',false,210);
  state=p.update(250);
  assert.equal(state.visual.frameId,'walkB');assert.ok(state.visual.mirror);
  p.keyChange('s',false,250);
  state=p.update(260);
  assert.equal(state.visual.frameId,'breathe1');assert.ok(state.visual.mirror);
  assert.equal(p.snapshot().side,-1);
  const q=controller(()=>{});
  q.setMap([[-8,-8],[8,-8],[8,8],[-8,8]],()=>true);
  q.setAppearance(a);q.restore(p.snapshot());
  assert.ok(q.update(0).visual.mirror);
  q.keyChange('w',true,0);
  state=q.update(100);
  assert.equal(state.visual.frameId,'awayA');assert.ok(state.visual.mirror);
  q.keyChange('w',false,100);
  state=q.update(110);
  assert.equal(state.visual.frameId,'reverse');assert.equal(state.visual.nextDelay,null);
});

test('animasi non-loop menahan frame terakhir, klip satu frame tidak memerlukan timer',()=>{
  const data=structuredClone(fixture);
  data.animations.walk.loop=false;
  data.animations.breathe.frames.splice(1);
  const p=read(data).pack,sel=animation.select(p,{x:1,y:0},true,1);
  assert.equal(animation.sample(p,sel,110).frameId,'walkB');
  assert.equal(animation.sample(p,sel,110).nextDelay,null);
  assert.equal(animation.sample(p,sel,5000).frameId,'walkB');
  assert.equal(animation.sample(p,animation.select(p,{x:0,y:1},false,1),900).nextDelay,null);
});

test('aset rusak ditolak sebelum mengganti karakter: referensi, arah, durasi, anchor, rows',()=>{
  const cases=[
    [d=>d.animations.walk.frames[0].frame='missing',/Frame atau durasi/],
    [d=>d.animations.walk.frames[0].duration_ms=0,/Frame atau durasi/],
    [d=>delete d.directionMap.N,/delapan arah/],
    [d=>d.directionMap.S.mirror='bad',/Pemetaan arah/],
    [d=>d.poses.first='missing',/Pose merujuk/],
    [d=>d.frames.first.anchor=[4,2],/Anchor/],
    [d=>d.frames.first.rows=['a?'],/Anchor|tanpa warna/],
    [d=>d.version=3,/versi 2/]
  ];
  for(const [edit,pattern] of cases) {
    const data=structuredClone(fixture);edit(data);
    assert.throws(()=>read(data),pattern);
  }
});
