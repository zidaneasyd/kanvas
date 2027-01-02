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

function animatedPlayer() {
  const p=controller(()=>{});
  p.setMap([[-20,-20],[20,-20],[20,20],[-20,20]],()=>true);
  p.setAppearance(read(fixture));
  return p;
}

test('lompatan menghentikan siklus jalan sejak takeoff, mengikuti arah dan otomatis berjalan lagi saat mendarat',()=>{
  const p=animatedPlayer();
  p.setJumpMode(true);
  p.keyChange('d',true,0);
  assert.equal(p.update(100).visual.frameId,'walkA');
  assert.equal(p.update(220).visual.frameId,'walkB');
  p.space(220);
  const takeoff=p.update(220);
  assert.equal(takeoff.heightPx,0);
  assert.equal(takeoff.visual.frameId,'first');
  assert.equal(takeoff.visual.nextDelay,null);
  const airborne=p.update(320);
  assert.ok(airborne.heightPx>0&&airborne.running);
  assert.ok(Math.abs(Math.hypot(airborne.u-takeoff.u,airborne.v-takeoff.v)-0.5)<1e-8);
  assert.equal(airborne.visual.frameId,'first');
  p.keyChange('d',false,320);p.keyChange('w',true,320);p.keyChange('a',true,320);
  for(const t of [420,520,620,720]) {
    const state=p.update(t);
    assert.ok(state.heightPx>0&&state.running);
    assert.equal(state.visual.frameId,'reverse');
    assert.equal(state.visual.mirror,true);
    assert.equal(state.visual.nextDelay,null);
  }
  const landed=p.update(821);
  assert.equal(landed.heightPx,0);assert.ok(landed.running);
  assert.equal(landed.visual.frameId,'awayA');
  assert.equal(p.update(1030).visual.frameId,'awayB');
});

test('terbang memakai pose statis saat naik, snap, melayang, reload dan turun; idle kembali saat mendarat',()=>{
  const p=animatedPlayer();
  assert.equal(p.update(0).visual.frameId,'breathe1');
  p.space(0);
  const takeoff=p.update(0);
  assert.equal(takeoff.visual.frameId,'first');assert.equal(takeoff.visual.nextDelay,null);
  p.releaseSpace(0); // Tap langsung memulai snap dari tinggi nol.
  assert.equal(p.update(0).visual.frameId,'first');
  assert.equal(p.update(100).heightPx,8);
  p.space(100);
  p.keyChange('s',true,100);p.keyChange('x',true,100);
  const raised=p.update(200);
  assert.ok(raised.flying&&raised.heightPx>8&&raised.running);
  assert.equal(raised.visual.frameId,'first');
  p.releaseSpace(200);
  const hover=p.update(300);
  assert.equal(hover.heightPx,16);assert.equal(hover.visual.frameId,'first');
  assert.ok(Math.abs(Math.hypot(hover.u-raised.u,hover.v-raised.v)-3)<1e-8);
  p.keyChange('s',false,300);p.keyChange('x',false,300);
  assert.equal(p.update(2000).visual.nextDelay,null);
  const q=animatedPlayer();q.restore(p.snapshot());
  assert.equal(q.update(2000).visual.frameId,'first');
  q.setJumpMode(true,2000);
  const falling=q.update(2100);
  assert.ok(falling.heightPx>0&&falling.heightPx<16);
  assert.equal(falling.visual.frameId,'first');assert.equal(falling.visual.nextDelay,null);
  const landed=q.update(3000);
  assert.equal(landed.heightPx,0);assert.equal(landed.visual.frameId,'breathe1');
  assert.equal(q.update(3500).visual.frameId,'breathe2');
});

test('Ghost pada ground tetap menganimasikan jalan; hanya elevasi menghentikannya',()=>{
  const p=animatedPlayer();p.setGhost(true,0);
  p.keyChange('d',true,0);
  assert.equal(p.update(100).visual.frameId,'walkA');
  assert.equal(p.update(220).visual.frameId,'walkB');
  p.setJumpMode(true,220);p.space(220);
  const air=p.update(320);
  assert.equal(air.visual.frameId,'first');assert.equal(air.ghost,true);
  assert.equal(p.update(821).visual.frameId,'walkA');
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
