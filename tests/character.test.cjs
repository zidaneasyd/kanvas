'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {join} = require('node:path');

const collision = vm.runInNewContext(fs.readFileSync(join(__dirname,'../js/character/collision.js'),'utf8')+'\nCharacterCollision');

const createPlayer = vm.runInNewContext(
  ['collision','elevation','controller'].map(file => fs.readFileSync(join(__dirname, '../js/character/',file+'.js'),'utf8')).join('\n')
    + '\ncreateCharacterController');

// Referensi independen: jarak Euclidean pusat ke titik petak terlarang terdekat.
function assertCircleInside({u,v},contains) {
  const radius = 3/8;
  for (let x=Math.floor(u-radius); x<=Math.floor(u+radius); x++) {
    for (let y=Math.floor(v-radius); y<=Math.floor(v+radius); y++) {
      if (contains(x,y)) continue;
      const dx=u-Math.max(x,Math.min(u,x+1)), dy=v-Math.max(y,Math.min(v,y+1));
      assert.ok(Math.hypot(dx,dy)>=radius-1e-7, 'lingkaran menembus batas: '+[u,v,x,y]);
    }
  }
}

function character(contains) {
  let time = 0;
  const player = createPlayer(() => {});
  player.setMap([[-4,-4],[5,-4],[5,5],[-4,5]], contains);
  player.setAppearance({});
  function hold(keys) {
    for (const key of keys) player.keyChange(key,true,time);
  }
  function tick(ms = 100) {
    time += ms;
    const state = player.update(time);
    assertCircleInside(state,contains);
    return state;
  }
  return {hold, tick};
}

test('sliding mengikuti dinding pada empat arah dan mempertahankan kecepatan', () => {
  for (const [key, axis, sign, x, y] of [
    ['s','u', 1,1,1], ['s','v', 1,-1,1],
    ['w','u',-1,-1,-1],  ['w','v',-1,1,-1]
  ]) {
    const {hold, tick} = character((u,v) => (axis === 'u' ? v : u) === 0);
    hold(key);
    tick();
    const contact = tick();
    const slide = tick();
    assert.ok(slide.running);
    assert.equal(slide.facing.x, x);
    assert.equal(slide.facing.y, y);
    assert.ok(Math.abs(slide[axis] - contact[axis] - sign * 0.5) < 1e-6);
  }
});

test('tidak melompati celah atau melewati sudut diagonal saat menahan tombol', () => {
  for (const [keys, contains] of [
    ['sd',(u,v) => u !== 1],                       // celah satu petak
    ['s',(u,v) => u === v],                        // bertemu hanya pada sudut
    ['s',(u,v) => u < 1 || v < 1],                 // sudut dalam
    ['w',(u,v) => u >= 0 && v >= 0]                // koordinat negatif
  ]) {
    const {hold, tick} = character(contains);
    hold(keys);
    tick();
    const edge = tick();
    for (let i = 0; i < 20; i++) {
      const stopped = tick();
      assert.ok(!stopped.running);
      assert.equal(stopped.u, edge.u);
      assert.equal(stopped.v, edge.v);
    }
  }
});

test('sliding berhenti di ujung dinding dan karakter kembali diam', () => {
  const {hold, tick} = character((u,v) => u >= 0 && u < 2 && v === 0);
  hold('s');
  for (let i = 0; i < 10; i++) tick();
  const end = tick();
  assert.ok(!end.running);
  assert.ok(Math.abs(1.625 - end.u) < 1e-6 && Math.abs(0.625 - end.v) < 1e-6);
});

test('tapak selebar ¾ petak melewati lorong satu petak hingga ujung', () => {
  const {hold,tick} = character((u,v) => v === 0 && u >= -4 && u < 5);
  hold('sd');
  for (let i=0;i<15;i++) tick();
  const end = tick();
  assert.ok(Math.abs(end.u - 4.625) < 1e-6);
  assert.equal(end.v,0.5);
});

test('lingkaran menyentuh sudut cekung tepat pada radius, bukan batas kotak atau segi enam', () => {
  const {hold,tick} = character((u,v) => u < 1 || v < 1);
  hold('s');
  const end = tick();
  const contact = 1-3/8*Math.SQRT1_2;
  assert.ok(Math.abs(end.u-contact)<1e-6 && Math.abs(end.v-contact)<1e-6);
  assert.equal(tick().running,false);
});
test('delapan arah dari WASD dan panah menjaga kecepatan dunia dan proyeksi 2:1', () => {
  const arrows = {w:'ArrowUp',a:'ArrowLeft',s:'ArrowDown',d:'ArrowRight'};
  for (const [keys,x,y] of [['s',0,1],['sd',1,1],['d',1,0],['wd',1,-1],
      ['w',0,-1],['wa',-1,-1],['a',-1,0],['sa',-1,1]]) {
    for (const input of [[...keys],[...keys].map(k => arrows[k])]) {
      const {hold,tick} = character(() => true);
      const start = tick();
      hold(input);
      const end = tick();
      const u = end.u-start.u, v = end.v-start.v;
      assert.ok(Math.abs(Math.hypot(u,v)-0.5) < 1e-8);
      assert.equal(Math.sign(u-v),x);
      assert.equal(Math.sign(u+v),y);
      assert.deepEqual([end.facing.x,end.facing.y],[x,y]);
      if (x && y) assert.equal(Math.abs((u-v)*32/((u+v)*16)),2);
    }
  }
});

test('X sprint enam kali pada delapan arah, lepas kembali normal dan X sendiri diam',()=>{
  for(const keys of ['s','sd','d','wd','w','wa','a','sa']) {
    const player=createPlayer(()=>{});
    player.setMap([[-20,-20],[21,-20],[21,21],[-20,21]],()=>true);
    player.setAppearance({});
    const start=player.update(0);
    player.keyChange('X',true,0);
    assert.equal(player.update(100).running,false);
    for(const key of keys)player.keyChange(key,true,100);
    const sprint=player.update(200);
    assert.ok(Math.abs(Math.hypot(sprint.u-start.u,sprint.v-start.v)-3)<1e-8);
    player.keyChange('x',false,200);
    const normal=player.update(300);
    assert.ok(Math.abs(Math.hypot(normal.u-sprint.u,normal.v-sprint.v)-0.5)<1e-8);
    player.keyChange('x',true,300);player.stop();
    assert.equal(player.update(400).running,false);
  }
});

test('pergantian sprint di tengah frame memakai kecepatan masing-masing interval dan sprint tidak tembus celah',()=>{
  const player=createPlayer(()=>{}),contains=(u,v)=>u!==1;
  player.setMap([[-4,-4],[5,-4],[5,5],[-4,5]],contains);
  player.setAppearance({});player.restore({u:-2.5,v:.5});
  player.keyChange('s',true,0);player.keyChange('d',true,0);
  player.keyChange('x',true,50);player.keyChange('x',false,100);
  const moved=player.update(150);
  assert.ok(Math.abs(moved.u+0.5)<1e-8);assert.equal(moved.v,.5);
  player.keyChange('x',true,150);
  const wall=player.update(250);
  assert.ok(Math.abs(wall.u-(1-collision.radius))<1e-7);assertCircleInside(wall,contains);
  assert.equal(player.update(350).running,false);
});

test('lompatan tetap berjalan setelah jeda portal tanpa menghitung waktu fade',()=>{
  const player=createPlayer(()=>{});
  player.setMap([[0,0],[6,0],[6,6],[0,6]],()=>true);
  player.setAppearance({});player.setJumpMode(true);
  player.space(0);
  const first=player.update(150);
  assert.ok(Math.abs(first.heightPx-12)<1e-7);
  player.pauseMotion();
  assert.equal(player.update(390).heightPx,first.heightPx);
  player.setMap([[10,10],[16,10],[16,16],[10,16]],()=>true,true);
  player.restore({u:12,v:12},true);
  player.resumeMotion(390);
  assert.ok(Math.abs(player.update(540).heightPx-16)<1e-7);
  assert.equal(player.space(540),false);
  assert.equal(player.update(841).heightPx,0);
});

test('spawn memilih petak valid terdekat dan tombol ganda tidak menggandakan gerak', () => {
  const player = createPlayer(() => {});
  player.setMap([[-4,-4],[5,-4],[5,5],[-4,5]], (u,v) => u===1 && v===0);
  assert.equal(player.update(0),null);
  player.setAppearance({});
  const start = player.update(0);
  assert.deepEqual([start.u,start.v],[1.5,0.5]);
  player.keyChange('d',true,0);
  player.keyChange('ArrowRight',true,0);
  player.keyChange('d',false,0);
  const end = player.update(20);
  assert.ok(Math.abs(Math.hypot(end.u-start.u,end.v-start.v)-0.1) < 1e-8);
  player.stop();
  assert.equal(player.update(100).u,end.u);
});

test('ukuran, piksel, transparansi dan titik kaki mengikuti isi JSON', () => {
  const pixels = [];
  const read = vm.runInNewContext(['analysis','asset'].map(file => fs.readFileSync(join(__dirname,'../js/character/',file+'.js'),'utf8')).join('\n')+
    '\nreadCharacterAsset',{document:{createElement:() => ({getContext:() => ({
      fillRect(x,y) { pixels.push([x,y,this.fillStyle]); }
    })})}});
  const data = {name:'Contoh',palette:{'🟦':'#Aa00ff','+':'#FF0099'},rows:['🟦...','..++','....']};
  const {image,footX,footY} = read(data);
  assert.deepEqual([image.width,image.height,footX,footY],[4,3,3,2]);
  assert.deepEqual(pixels,[[0,0,'#Aa00ff'],[2,1,'#FF0099'],[3,1,'#FF0099']]);
  assert.throws(() => read({...data,rows:['..','+']}),/Lebar/);
  assert.throws(() => read({...data,rows:['?']}),/tanpa warna/);
  assert.throws(() => read({...data,rows:['...']}),/transparan/);
  assert.throws(() => read({...data,palette:{'+':'red'}}),/#RRGGBB/);
});

// Lintasan panjang tidak boleh melompati penghalang, walaupun tujuan valid.
test('sweep lingkaran menghentikan perpindahan panjang ketika melewati celah', () => {
  const contains = (u,v) => u !== 1;
  const position = {u:0.5,v:0.5};
  collision.advance(position,{du:1,dv:0},10,contains);
  assert.ok(Math.abs(position.u-(1-collision.radius))<1e-6);
  assert.equal(position.v,0.5);
  assertCircleInside(position,contains);
});

test('garis singgung bebas, kontak sudut bulat meluncur ke arah singgung', () => {
  const contains = (u,v) => u !== 1 || v !== 1;
  const tangent = {u:0.2,v:1-collision.radius};
  collision.advance(tangent,{du:1,dv:0},2,contains);
  assert.ok(Math.abs(tangent.u-2.2)<1e-7);
  assert.equal(tangent.v,1-collision.radius);
  assertCircleInside(tangent,contains);

  const position = {u:0.2,v:0.8};
  const r = collision.radius;
  const contactU = 1-Math.sqrt(r*r-0.2*0.2);
  const step = 1;
  const left = step-(contactU-position.u);
  // Normal sudut = (contactU-1, -0.2) / r, singgung ke kanan atas.
  const expectedU = contactU+left*0.2/r;
  const expectedV = 0.8+left*(contactU-1)/r;
  collision.advance(position,{du:1,dv:0},step,contains);
  assert.ok(Math.abs(position.u-expectedU)<1e-6);
  assert.ok(Math.abs(position.v-expectedV)<1e-6);
  assertCircleInside(position,contains);
});

test('lintasan acak tetap mempertahankan seluruh lingkaran di dalam map', () => {
  let seed=398245;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
  for(let i=0;i<100;i++) {
    const tiles = new Set(['0,0']);
    for(let v=-5;v<=5;v++) for(let u=-5;u<=5;u++) {
      if(random()<0.76) tiles.add(u+','+v);
    }
    const contains=(u,v)=>tiles.has(u+','+v);
    const position={u:0.5,v:0.5};
    for(let j=0;j<160;j++) {
      const angle=random()*2*Math.PI, distance=random()*1.5;
      const start={...position};
      collision.advance(position,{du:Math.cos(angle),dv:Math.sin(angle)},distance,contains);
      assertCircleInside(position,contains);
      assert.ok(Math.hypot(position.u-start.u,position.v-start.v)<=distance+1e-7);
    }
  }
});

test('jeda portal menjaga seluruh key fisik, mengabaikan waktu fade, dan menghormati pelepasan tombol',()=>{
  const p=createPlayer(()=>{}),shape=[[-8,-8],[8,-8],[8,8],[-8,8]],inside=()=>true;
  p.setMap(shape,inside);p.setAppearance({});
  p.keyChange('s',true,0);p.keyChange('ArrowRight',true,0);
  const before=p.update(100);
  p.pauseMotion();
  const paused=p.update(400);
  assert.equal(paused.u,before.u);assert.equal(paused.v,before.v);
  p.setMap(shape,inside,true);p.restore({u:0,v:0,facing:{x:1,y:1}},true);
  p.resumeMotion(400);
  const moved=p.update(500);
  assert.ok(Math.abs(moved.u-0.5)<1e-8);assert.equal(moved.v,0);
  p.pauseMotion();p.keyChange('s',false,600);
  p.setMap(shape,inside,true);p.restore({u:0,v:0,facing:{x:1,y:1}},true);
  p.resumeMotion(700);
  const right=p.update(800);
  assert.ok(Math.abs(right.u-0.5*Math.SQRT1_2)<1e-8);
  assert.ok(Math.abs(right.v+0.5*Math.SQRT1_2)<1e-8);
  p.keyChange('ArrowRight',false,800);
  assert.equal(p.update(900).running,false);
  // Map yang dibuka manual masih mengosongkan input.
  p.keyChange('d',true,900);p.setMap(shape,inside);
  assert.equal(p.update(1000).running,false);
});
