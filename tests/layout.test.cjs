'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const env=vm.createContext({});
for(const file of ['polygon.js','world/layout.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../js',file),'utf8'),env);
const layout=(maps,links,active,slots)=>JSON.parse(JSON.stringify(vm.runInContext('WorldLayout',env).layout(maps,links,active,slots)));
const rect=(id,u,v,w=6,h=6)=>({id,polygon:[[u,v],[u+w,v],[u+w,v+h],[u,v+h]]});
const link=(id,a,as,b,bs)=>({id,a:{mapId:a,segment:as},b:{mapId:b,segment:bs}});
const project=([u,v])=>[u-v,(u+v)*0.5];
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
function verify(maps,links,out) {
  assert.equal(out.maps.length,maps.length);assert.equal(out.links.length,links.length);
  for(const actual of out.maps) {
    const source=maps.find(m=>m.id===actual.id);
    assert.deepEqual(actual.points,source.polygon.map(p=>project(add(p,actual.offset))));
  }
  for(const actual of out.links) {
    const original=links.find(l=>l.id===actual.id);
    for(const side of ['a','b']) {
      const e=actual[side],s=original[side].segment,map=out.maps.find(m=>m.id===e.mapId);
      const ends=[s.slice(0,2),s.slice(2)].map(p=>project(add(p,map.offset)));
      assert.deepEqual(e.segment,ends);
      assert.deepEqual(e.point,[(ends[0][0]+ends[1][0])/2,(ends[0][1]+ends[1][1])/2]);
    }
    assert.deepEqual(actual.path[0],actual.a.point);
    assert.deepEqual(actual.path.at(-1),actual.b.point);
    for(let i=1;i<actual.path.length;i++) {
      const a=actual.path[i-1],b=actual.path[i];
      assert.ok(Math.hypot(b[0]-a[0],b[1]-a[1])>1e-9);
      if(actual.path.length>2)assert.ok(Math.abs(Math.abs(b[0]-a[0])-2*Math.abs(b[1]-a[1]))<1e-8,'detour follows U/V');

    }
  }
  // All actual footprints remain within their equal-sized UV slot.
  assert.equal(out.blocks.length,out.boardSize**2);
  for(const m of out.maps) {
    const b=out.blocks.find(b=>b.mapId===m.id);
    assert.ok(b);assert.deepEqual(m.slot,{u:b.u,v:b.v});
    for(const [x,y] of m.points) {
      const u=y+x/2,v=y-x/2;
      assert.ok(u>=b.u*out.pitch-1e-8&&u<=b.u*out.pitch+out.blockSize+1e-8);
      assert.ok(v>=b.v*out.pitch-1e-8&&v<=b.v*out.pitch+out.blockSize+1e-8);
    }
  }
  // UV bounding boxes are disjoint (stronger than no footprint overlap).
  const boxes=out.maps.map(m=>{
    const p=maps.find(n=>n.id===m.id).polygon.map(p=>add(p,m.offset));
    return [Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
  });
  boxes.forEach((a,i)=>boxes.slice(i+1).forEach(b=>assert.ok(a[2]<=b[0]||b[2]<=a[0]||a[3]<=b[1]||b[3]<=a[1])));
}
test('portal berhadapan ditempatkan tepat segaris dengan jarak minimal',()=>{
  const maps=[rect('A',100,50),rect('B',-10,-20,12,6)];
  const links=[link('p','A',[106,52,106,54],'B',[-10,-18,-10,-16])];
  const out=layout(maps,links,'A');verify(maps,links,out);
  const {a,b,path}=out.links[0];assert.equal(path.length,2);assert.ok(Math.abs(Math.abs(b.point[0]-a.point[0])-2*Math.abs(b.point[1]-a.point[1]))<1e-8);
});
test('cabang, loop, bentuk cekung dan komponen tanpa portal tetap utuh',()=>{
  const maps=[rect('A',0,0),rect('B',10,10),rect('C',20,20),rect('D',30,30),rect('E',40,40),
    {id:'F',polygon:[[70,70],[80,70],[80,72],[74,72],[74,79],[70,79]]}];
  const links=[
    link('p1','A',[6,1,6,3],'B',[10,11,10,13]),
    link('p2','A',[2,6,4,6],'C',[22,20,24,20]),
    link('p3','B',[12,16,14,16],'C',[26,22,26,24]),
    link('p4','C',[20,24,20,26],'D',[36,30,36,32]),
    link('p5','B',[16,12,16,14],'F',[70,72,70,74])
  ];
  const before=JSON.stringify([maps,links]);
  const out=layout(maps,links,'A');verify(maps,links,out);
  assert.deepEqual(out,layout(maps,links,'A'));
  assert.equal(JSON.stringify([maps,links]),before);
});
test('layout kosong dan banyak peta tanpa portal',()=>{
  const empty=layout([],[]);assert.equal(empty.boardSize,0);assert.equal(empty.blocks.length,0);assert.equal(empty.bounds,null);
  const maps=Array.from({length:200},(_,i)=>rect(String(i),i*20,0,4+i%8,5+i%9));
  verify(maps,[],layout(maps,[],'0'));
});

test('rute siku-siku mengitari map yang menghalangi garis langsung',()=>{
  const routing=vm.runInContext('WorldLayout',env);
  const block={points:[[3,-2],[7,-2],[7,2],[3,2]].map(project)};
  const p=JSON.parse(JSON.stringify(routing.route(project([0,0]),project([10,0]),[block]).map(routing.unproject)));
  assert.deepEqual(p[0],[0,0]);assert.deepEqual(p.at(-1),[10,0]);assert.ok(p.length>=4);
  for(let i=1;i<p.length;i++) {
    const a=p[i-1],b=p[i];
    assert.ok(a[0]===b[0]||a[1]===b[1]);
    if(a[1]===b[1]&&Math.min(a[0],b[0])<7&&Math.max(a[0],b[0])>3)assert.ok(Math.abs(a[1])>=2);
    if(a[0]===b[0]&&a[0]>3&&a[0]<7)assert.ok(Math.max(a[1],b[1])<=-2||Math.min(a[1],b[1])>=2);
  }
});

test('blok 128x128 + celah 8, layout mengikuti posisi tersimpan serta portal ikut berpindah',()=>{
  const maps=[rect('A',0,0,128,128),rect('B',200,300,128,128),rect('C',700,700,6,8)];
  const links=[link('P','A',[128,48,128,50],'B',[200,348,200,350])];
  const initial=layout(maps,links,'A');
  assert.equal(initial.blockSize,128);assert.equal(initial.gutter,8);assert.equal(initial.pitch,136);
  assert.equal(initial.boardSize,2);assert.equal(initial.blocks.length,4);verify(maps,links,initial);
  const a=initial.slots.find(s=>s.mapId==='A'),b=initial.slots.find(s=>s.mapId==='B');
  const swapped=initial.slots.map(s=>s.mapId==='A'?{mapId:'A',u:b.u,v:b.v}:s.mapId==='B'?{mapId:'B',u:a.u,v:a.v}:s);
  const updated=layout(maps,links,'C',swapped);verify(maps,links,updated);
  assert.deepEqual(updated.slots,swapped);assert.notDeepEqual(initial.links[0].a.point,updated.links[0].a.point);
  assert.deepEqual(updated,layout(maps,links,'C',swapped));
});

test('sambungan bebas sudut langsung titik tengah ke titik tengah, belok hanya ketika terhalang',()=>{
  const router=vm.runInContext('WorldLayout',env),a=project([0,0]),b=project([10,4]);
  assert.deepEqual(JSON.parse(JSON.stringify(router.route(a,b,[]))),[a,b]);
  const obstacle={points:[[4,1],[6,1],[6,3],[4,3]].map(project)};
  const path=JSON.parse(JSON.stringify(router.route(a,b,[obstacle])));
  assert.deepEqual(path[0],a);assert.deepEqual(path.at(-1),b);assert.ok(path.length>2);
  for(let i=1;i<path.length;i++) {
    const [u,v]=router.unproject(path[i-1]),[x,y]=router.unproject(path[i]);
    assert.ok(u===x||v===y);
    if(v===y&&v>1&&v<3)assert.ok(Math.max(u,x)<=4||Math.min(u,x)>=6);
    if(u===x&&u>4&&u<6)assert.ok(Math.max(v,y)<=1||Math.min(v,y)>=3);
  }
});

test('portal pada blok berbeda dengan titik tengah tidak segaris tetap tersambung langsung',()=>{
  const maps=[rect('A',0,0,10,10),rect('B',20,20,10,10)];
  const links=[link('p','A',[10,1,10,3],'B',[20,26,20,28])];
  const out=layout(maps,links,'A',[{mapId:'A',u:0,v:0},{mapId:'B',u:1,v:0}]);
  verify(maps,links,out);
  const w=out.links[0];assert.equal(w.path.length,2);
  assert.notEqual(Math.abs(w.b.point[0]-w.a.point[0]),2*Math.abs(w.b.point[1]-w.a.point[1]));
});
