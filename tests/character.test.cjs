'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {join} = require('node:path');

const createPlayer = vm.runInNewContext(
  ['collision','controller'].map(file => fs.readFileSync(join(__dirname, '../js/character/',file+'.js'),'utf8')).join('\n')
    + '\ncreateCharacterController');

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
    for (const [du,dv] of [[-3,-1],[-1,-3],[3,-3],[3,1],[1,3],[-3,3]]) {
      assert.ok(contains(Math.floor(state.u+du/8), Math.floor(state.v+dv/8)), 'tapak keluar dari map');
    }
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

test('sisi datar hex menyentuh sudut cekung meski keenam titiknya masih di dalam', () => {
  const {hold,tick} = character((u,v) => u < 1 || v < 1);
  hold('s');
  const end = tick();
  assert.ok(Math.abs(end.u-0.75)<1e-6 && Math.abs(end.v-0.75)<1e-6);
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
