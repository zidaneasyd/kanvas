'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const analyze = vm.runInNewContext(readFileSync(join(__dirname,'../js/character/analysis.js'),'utf8') +
  '\nanalyzeCharacterPixels');
const plain = data => JSON.parse(JSON.stringify(data));
const palette = new Map([['a','#AA0000'],['🟦','#aa0000'],['b','#00FF00'],['c','#0000FF']]);

test('batas, pusat piksel, titik kaki, histogram alias warna, siluet dan transparansi akurat', () => {
  const a = analyze(['.....','.a🟦..','..b..','.....'],palette);
  assert.deepEqual(plain(a.bounds),{left:1,top:1,right:3,bottom:3,width:2,height:2});
  assert.equal(a.pixelCount,3);
  assert.equal(a.transparentCount,17);
  assert.deepEqual(plain(a.center),{x:2,y:2});
  assert.deepEqual(plain(a.centroid),{x:6.5/3,y:5.5/3});
  assert.deepEqual(plain(a.foot),{x:2.5,y:3});
  assert.equal(a.silhouette.perimeter,8);
  assert.equal(a.silhouette.density,0.75);
  assert.deepEqual(plain(a.palette),[
    {color:'#AA0000',symbols:['a','🟦'],count:2},
    {color:'#00FF00',symbols:['b'],count:1},
    {color:'#0000FF',symbols:['c'],count:0}
  ]);
});

test('siluet memperhitungkan lubang dan pulau piksel yang terpisah', () => {
  const a = analyze(['aaa.a','a.a..','aaa..'],palette);
  assert.equal(a.pixelCount,9);
  assert.equal(a.silhouette.perimeter,20);
  assert.equal(a.silhouette.rows[0].runs,2);
  assert.equal(a.silhouette.rows[1].runs,2);
  assert.equal(a.silhouette.rows[2].runs,1);
});

const person = [
  '..aaaaa..','..aaaaa..','..aaaaa..','....a....',
  '.aaaaaaa.','.aaaaaaa.','.aaaaaaa.','..aaaaa..',
  '..aa.aa..','..aa.aa..','..aa.aa..','..aa.aa..'
];

test('anatomi mendeteksi penyempitan leher dan percabangan kaki dari pola baris', () => {
  const a = analyze(person,palette);
  assert.equal(a.anatomy.status,'estimated');
  assert.equal(a.anatomy.neckY,3.5);
  assert.equal(a.anatomy.legY,8);
  assert.deepEqual(plain(a.anatomy.regions.map(r => r.name)),['head','torso','legs']);
  assert.equal(a.anatomy.regions.reduce((sum,r)=>sum+r.pixelCount,0),a.pixelCount);
});

test('analisis bergeser dan mengikuti perubahan skala, simbol, serta palet', () => {
  const a = analyze(person,palette);
  const pad = '.'.repeat(23);
  const rows = [pad,pad,...person.flatMap(row => {
    const expanded='...'+[...row].map(c => c==='.'?'..':'🟦🟦').join('')+'..';
    return [expanded,expanded];
  }),pad];
  const b = analyze(rows,palette);
  assert.equal(b.pixelCount,a.pixelCount*4);
  assert.equal(b.bounds.width,a.bounds.width*2);
  assert.equal(b.bounds.height,a.bounds.height*2);
  assert.equal(b.foot.x,3+2*a.foot.x);
  assert.equal(b.foot.y,2+2*a.foot.y);
  assert.equal(b.anatomy.neckY,2+2*a.anatomy.neckY);
  assert.equal(b.anatomy.legY,2+2*a.anatomy.legY);
  assert.deepEqual(plain(b.anatomy.regions.map(r => r.name)),['head','torso','legs']);
});

test('siluet tidak ambigu untuk statistik, tetapi anatomi tidak dipaksakan pada bentuk sederhana', () => {
  for (const rows of [['a'],Array(16).fill('aaaaaaaa'),Array(20).fill('a...a')]) {
    const a = analyze(rows,palette);
    // Dua komponen panjang yang tidak menyatu bukan percabangan dari badan.
    assert.equal(a.anatomy.status,'unresolved');
    assert.equal(a.anatomy.regions.length,0);
  }
});

test('analisis validasi baris dan transparansi tetap menolak JSON rusak', () => {
  assert.throws(()=>analyze(['aa','a'],palette),/Lebar/);
  assert.throws(()=>analyze(['ax'],palette),/tanpa warna/);
  assert.throws(()=>analyze(['..','..'],palette),/transparan/);
});

test('berbagai susunan acak: metrik siluet sama dengan referensi tetangga 4 arah', () => {
  let seed=42;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
  for (let i=0;i<300;i++) {
    const w=1+Math.floor(random()*37), h=1+Math.floor(random()*45);
    const rows=Array.from({length:h},()=>Array.from({length:w},()=>random()<0.45?'a':'.').join(''));
    rows[0]='a'+rows[0].slice(1);
    const a=analyze(rows,palette);
    let count=0, perimeter=0;
    rows.forEach((row,y)=>[...row].forEach((c,x)=>{
      if(c==='.')return;
      count++;
      for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) if(rows[y+dy]?.[x+dx]!=='a') perimeter++;
    }));
    assert.equal(a.pixelCount,count);
    assert.equal(a.silhouette.perimeter,perimeter);
    assert.equal(a.palette.reduce((sum,p)=>sum+p.count,0),count);
    assert.ok(a.foot.x>=a.bounds.left && a.foot.x<=a.bounds.right);
  }
});
