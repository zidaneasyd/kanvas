'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const env=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/world/layout.js'),'utf8'),env);
const layout=(maps,links,active)=>JSON.parse(JSON.stringify(vm.runInContext('WorldLayout',env).layout(maps,links,active)));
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
      assert.ok(Math.abs(b[0]-a[0])>1e-9&&Math.abs(Math.abs(b[0]-a[0])-2*Math.abs(b[1]-a[1]))<1e-8,'connector follows a U/V isometric axis');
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
  const maps=[rect('A',100,50),rect('B',-10,-20,12,7)];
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
  assert.deepEqual(layout([],[]),{maps:[],links:[],bounds:null});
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
