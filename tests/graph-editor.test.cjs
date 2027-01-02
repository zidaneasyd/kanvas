'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const env=vm.createContext({});
for(const file of ['js/polygon.js','js/world/maps.js','js/world/layout.js','js/world/graph-editor.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),env);
const world=vm.runInContext('WorldMaps',env),router=vm.runInContext('WorldLayout',env),editor=vm.runInContext('GraphPortal',env);
const create=()=>{
  const s=world.createStore();
  s.replace({maps:[{id:'A',polygon:[[100,50],[106,50],[106,56],[100,56]]},
    {id:'B',polygon:[[-20,20],[-14,20],[-14,26],[-20,26]]}],links:[]});
  return s;
};
const json=x=>JSON.parse(JSON.stringify(x));
test('snap memakai koordinat asli meskipun map ditranslasi; lebar tepat dan link valid',()=>{
  const s=create(),layout=router.layout(s.all(),[],'A');
  const m=layout.maps.find(m=>m.id==='A');
  const p=editor.toGraph(m,[106,53]);
  const snap=editor.snap(s,layout,p,0.01);
  assert.equal(snap.mapId,'A');assert.deepEqual(json(snap.point),[106,53]);
  const a=editor.available(s,snap,4);
  assert.deepEqual(json(a.segment),[106,51,106,55]);
  const target=editor.nearestTarget(s,layout,a,'B',4),b=editor.available(s,target,4);
  assert.equal(world.length(b.segment),4);s.link(a,b);assert.equal(s.allLinks().length,1);
  assert.equal(editor.nearestTarget(s,layout,a,'A',4),null);
});
test('portal lama menyisakan hanya ruas kosong; lebar tidak dapat melampaui celah',()=>{
  const s=create();
  s.link({mapId:'A',segment:[106,51,106,55]},{mapId:'B',segment:[-20,21,-20,25]});
  const spec={mapId:'A',edge:[106,50,106,56],point:[106,53]};
  assert.equal(editor.maxWidth(s,spec),1);
  assert.equal(editor.preferredWidth(s,spec),1);
  assert.equal(editor.available(s,spec,2),null);
  const a=editor.available(s,spec,1);
  assert.ok(!world.overlap(a.segment,s.portals('A')[0].segment));
  assert.equal(editor.available(s,spec,3),null);
});

test('ruas portal sendiri boleh dipakai ulang saat edit dan klik penanda memilih ID',()=>{
  const s=create();
  const link=s.link({mapId:'A',segment:[106,51,106,55]},{mapId:'B',segment:[-20,21,-20,25]});
  const spec=editor.fromEndpoint(s,link.a);
  assert.equal(editor.maxWidth(s,spec,link.id),6);
  assert.deepEqual(json(editor.available(s,spec,4,link.id)),json(link.a));
  const l=router.layout(s.all(),s.allLinks(),'A'),e=l.links[0];
  assert.equal(editor.pickLink(l,e.a.point,0.01),link.id);
  assert.equal(editor.pickLink(l,editor.mid([e.path[0],e.path[1]]),0.01),link.id);
});


test('lebar otomatis tiga petak jika cukup, satu atau dua pada ruas pendek',()=>{
  const s=create();
  for(const [edge,w] of [[[100,50,101,50],1],[[100,50,102,50],2],[[100,50,103,50],3],[[100,50,106,50],3]]) {
    const selection={mapId:'A',edge,point:[100.5,50]};
    assert.equal(editor.preferredWidth(s,selection),w);
    assert.equal(world.length(editor.available(s,selection,w).segment),w);
  }
});
