'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const files=['polygon.js','character/collision.js','character/elevation.js','character/controller.js','character/analysis.js','character/asset.js','world/maps.js','world/portal.js','world/project.js','world/session.js'];
const {WorldMaps:Maps,WorldPortal:Portal,WorldProject:Project,CharacterCollision:Collision,createCharacterController:controller,Polygon,createWorldSession}=vm.runInNewContext(
  files.map(f=>fs.readFileSync(join(__dirname,'../js',f),'utf8')).join('\n')+
  '\n({WorldMaps,WorldPortal,WorldProject,CharacterCollision,createCharacterController,Polygon,createWorldSession})',
  {document:{createElement:()=>({getContext:()=>({fillRect(){}})})}});
const box=(u,v,w=6,h=6)=>[[u,v],[u+w,v],[u+w,v+h],[u,v+h]];
const plain=o=>JSON.parse(JSON.stringify(o));

test('kontur impor ditolak jika menyilang, terlalu luas atau menyentuh diri',()=>{
  assert.ok(Maps.validContour(box(-4,5,98,98)));
  assert.ok(Maps.validContour(box(0,0,128,128)));
  assert.ok(!Maps.validContour(box(0,0,129,128)));
  assert.ok(!Maps.validContour([[0,0],[4,0],[4,4],[2,4],[2,-1],[0,-1]]));
  assert.ok(!Maps.validContour([[0,0],[2,0],[2,2],[4,2],[4,4],[2,4],[2,2],[0,2]]));
  assert.ok(!Maps.validContour([[0,0],[1,1],[2,0],[0,-1]]));
});

test('capture peta tidak menggandakan bentuk dengan putaran titik berbeda, dan hapus peta membersihkan portal',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),b=w.capture(box(10,10));
  assert.equal(w.capture(box(0,0).reverse()).id,a.id);
  assert.equal(w.all().length,2);
  const p=w.link({mapId:a.id,segment:[6,2,6,5]},{mapId:b.id,segment:[10,12,10,15]});
  assert.equal(w.portals(a.id)[0].destination.mapId,b.id);
  assert.equal(w.portals(b.id)[0].destination.mapId,a.id);
  assert.equal(w.portals(b.id)[0].id,p.id);
  assert.throws(()=>w.link({mapId:a.id,segment:[6,1,6,4]},{mapId:b.id,segment:[16,12,16,15]}),/bertumpuk/);
  assert.throws(()=>w.link({mapId:a.id,segment:[5,1,5,4]},{mapId:b.id,segment:[16,12,16,15]}),/kontur/);
  assert.throws(()=>w.link({mapId:a.id,segment:[0,2,0,4]},{mapId:a.id,segment:[0,4,0,6]}),/berbeda/);
  const snapshot=w.snapshot();
  w.remove(b.id);assert.equal(w.portals(a.id).length,0);
  w.replace(snapshot);assert.deepEqual(plain(w.snapshot()),plain(snapshot));
  w.unlink(p.id);assert.equal(w.portals(a.id).length,0);assert.equal(w.portals(b.id).length,0);
});

test('replace store gagal secara atomik pada link yatim atau kontur salah',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),original=w.snapshot();
  assert.throws(()=>w.replace({maps:original.maps,links:[{id:'bad',a:{mapId:a.id,segment:[0,1,0,3]},b:{mapId:'missing',segment:[0,1,0,3]}}]}));
  assert.deepEqual(plain(w.snapshot()),plain(original));
  assert.throws(()=>w.replace({maps:[...original.maps,{...original.maps[0],id:'copy'}],links:[]}));
  assert.deepEqual(plain(w.snapshot()),plain(original));
});

test('portal menyentuh lingkaran dari arah dalam, Ghost dapat melintasi, dan spawn tetap muat di lorong satu petak',()=>{
  const points=box(0,0,6,1),contains=Polygon.interiorGrid(points).contains;
  const p={segment:[2,0,4,0]};
  const pose={u:3,v:Collision.radius,intent:{du:0,dv:-1}};
  assert.ok(Portal.touches(pose,p,contains));
  assert.ok(!Portal.touches({...pose,intent:{du:0,dv:1}},p,contains));
  assert.ok(!Portal.touches({...pose,u:2.1},p,contains));
  assert.ok(!Portal.touches({...pose,intent:null},p,contains));
  assert.ok(Portal.touches({...pose,v:-0.6,ghost:true},p,contains,{u:3,v:0.5}));
  const spawn=Portal.entry(p.segment,contains);
  assert.ok(Collision.canOccupy(spawn,contains));assert.ok(spawn.v>Collision.radius+0.03);
  assert.deepEqual(plain(spawn.facing),{x:-1,y:1});
});

test('portal snap dari koordinat layar dan ruas selalu sejajar kontur',()=>{
  const camera={screen:(u,v)=>[(u-v)*32,(u+v)*16]};
  const points=box(0,0);
  const snap=Portal.snap(camera,points,camera.screen(2,0));
  assert.deepEqual(plain(snap.edge),[0,0,6,0]);
  const seg=Maps.segmentAt(snap.edge,snap.point);
  assert.deepEqual(plain(seg),[1,0,4,0]);
  assert.ok(Maps.validSegment(seg,points));
  assert.equal(Portal.snap(camera,points,[10000,10000]),null);
});

test('Ghost bebas menembus dan dikembalikan ke petak terdekat saat dimatikan',()=>{
  const map=box(0,0,2,2),contains=Polygon.interiorGrid(map).contains,p=controller(()=>{});
  p.setMap(map,contains);p.setAppearance({});
  p.setGhost(true);
  p.restore({u:1.5,v:1.5,facing:{x:1,y:1}});
  p.keyChange('s',true,0);
  for(let i=1;i<=12;i++)p.update(i*100);
  const outside=p.snapshot();
  assert.ok(outside.u>2 && outside.v>2);
  p.setGhost(false);
  assert.deepEqual(plain(p.snapshot()),{u:1.5,v:1.5,facing:{x:0,y:1}});
  assert.ok(Collision.canOccupy(p.snapshot(),contains));
  p.restore({u:2,v:0.2,facing:{x:1,y:1}});
  assert.ok(Collision.canOccupy(p.snapshot(),contains));
});

const asset={name:'Karakter',palette:{x:'#112233'},rows:['.x.','xxx','x.x']};
function projectState(a) {
  return {polygon:a.polygon,mapId:a.id,following:true,ghost:false,cropped:true,
    camera:{center:[1,2],zoom:0.75,preferredZoom:2},player:{u:1.5,v:1.5,facing:{x:0,y:1}},
    animating:false,showFootprint:true};
}
test('roundtrip projek v3 menyimpan JSON asli, peta dan pasangan portal tanpa gambar bitmap',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),b=w.capture(box(10,10));
  w.link({mapId:a.id,segment:[0,2,0,5]},{mapId:b.id,segment:[10,12,10,15]});
  const raw=Project.build(w,projectState(a),asset);
  const p=Project.parse(JSON.parse(JSON.stringify(raw)));
  assert.deepEqual(plain(p.world.snapshot()),plain(w.snapshot()));
  assert.deepEqual(plain(p.raw),asset);
  assert.equal(p.asset.image.width,3);
  assert.equal(p.asset.analysis.pixelCount,6);
  assert.equal(p.state.camera.zoom,0.75);
  assert.equal(Object.hasOwn(raw,'assets'),false);
  assert.throws(()=>Project.parse({...raw,character:{...asset,rows:['?']}}),/tanpa warna/);
  assert.throws(()=>Project.parse({...raw,state:{...raw.state,mapId:b.id}}),/tidak cocok/);
});

test('migrasi projek sprite v2 hanya membawa peta dan portal resiprokal, tidak membawa gambar',()=>{
  const a={id:'A',polygon:box(0,0),portals:[{id:'a',targetMapId:'B',targetPortalId:'b',u1:6,v1:2,u2:6,v2:4}]};
  const b={id:'B',polygon:box(10,10),portals:[{id:'b',targetMapId:'A',targetPortalId:'a',u1:10,v1:12,u2:10,v2:14}]};
  const parsed=Project.parse({format:'kanvas-project',version:2,maps:[a,b],
    state:{polygon:a.polygon,mapId:'A',cropped:true,camera:{center:[3,3],zoom:1}},
    assets:{idle:'data:image/png;base64,xxx'},targetAssets:['x']});
  assert.ok(parsed.legacy);
  assert.equal(parsed.raw,null);assert.equal(parsed.asset,null);
  assert.equal(parsed.world.all().length,2);assert.equal(parsed.world.allLinks().length,1);
  assert.equal(parsed.world.portals('A')[0].destination.mapId,'B');
});

test('edit pair atomik menjaga ID dan menolak overlap portal lain',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),b=w.capture(box(10,10)),c=w.capture(box(20,20));
  const p=w.link({mapId:a.id,segment:[6,0,6,3]},{mapId:b.id,segment:[10,11,10,14]});
  const q=w.link({mapId:a.id,segment:[6,3,6,6]},{mapId:c.id,segment:[20,21,20,24]});
  const before=plain(w.snapshot());
  assert.throws(()=>w.updateLink(p.id,{mapId:a.id,segment:[6,2,6,5]},p.b),/bertumpuk/);
  assert.throws(()=>w.updateLink(p.id,p.a,{mapId:c.id,segment:[20,22,20,25]}),/bertumpuk/);
  assert.deepEqual(plain(w.snapshot()),before);
  const edited=w.updateLink(p.id,{mapId:a.id,segment:[0,2,0,5]},{mapId:c.id,segment:[26,21,26,24]});
  assert.equal(edited.id,p.id);assert.equal(w.allLinks().length,2);
  assert.equal(w.portals(b.id).length,0);assert.equal(w.portals(c.id).length,2);
  assert.equal(w.allLinks()[1].id,q.id);
});

test('posisi grid bebas, overlap ditolak atomik dan data map/portal tetap identik',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),b=w.capture(box(10,10));
  w.link({mapId:a.id,segment:[6,1,6,4]},{mapId:b.id,segment:[10,11,10,14]});
  w.setGraphPositions([{mapId:a.id,u:0,v:0},{mapId:b.id,u:0,v:0}]);
  const before=plain(w.snapshot());
  assert.throws(()=>w.setGraphPositions([{mapId:a.id,u:10,v:10},{mapId:b.id,u:0,v:0}]),/bertumpuk/);
  assert.throws(()=>w.setGraphPositions([{mapId:a.id,u:0.5,v:0}]),/tidak valid/);
  assert.equal(w.moveGraphMap(a.id,10,10),false);
  assert.deepEqual(plain(w.snapshot()),before);
  assert.equal(w.moveGraphMap(a.id,-900,1520),true);
  assert.equal(w.moveGraphMap(a.id,-900,1520),false);
  const saved=w.snapshot();assert.deepEqual(plain(saved.maps),before.maps);assert.deepEqual(plain(saved.links),before.links);
  const restored=Maps.createStore();restored.replace(saved);assert.deepEqual(plain(restored.snapshot()),plain(saved));
  restored.remove(a.id);assert.equal(restored.graphPositions().length,1);assert.equal(restored.allLinks().length,0);
  const bad={...saved,graphPositions:[{mapId:a.id,u:10,v:10},{mapId:b.id,u:0,v:0}]};
  assert.throws(()=>w.replace(bad),/bertumpuk/);assert.deepEqual(plain(w.snapshot()),plain(saved));
});

test('proyek v3 migrasi slot lama ke offset integer dan roundtrip posisi bebas',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0,5,5)),b=w.capture(box(10,10));
  const data=Project.build(w,{polygon:null,mapId:null},null);
  delete data.graphPositions;
  data.graphSlots=[{mapId:a.id,u:1,v:1},{mapId:b.id,u:0,v:1}];
  const parsed=Project.parse(plain(data));
  assert.deepEqual(plain(parsed.world.graphPositions()),[{mapId:a.id,u:198,v:198},{mapId:b.id,u:51,v:187}]);
  const updated=Project.build(parsed.world,{polygon:null,mapId:null},null);
  assert.equal(Object.hasOwn(updated,'graphSlots'),false);
  assert.deepEqual(plain(Project.parse(plain(updated)).world.graphPositions()),plain(parsed.world.graphPositions()));
  delete data.graphSlots;
  assert.deepEqual(plain(Project.parse(data).world.graphPositions()),[]);
});

test('portal baru minimal satu petak, default tiga atau panjang ruas yang lebih pendek',()=>{
  const w=Maps.createStore(),a=w.capture(box(0,0)),b=w.capture(box(10,10));
  const first={mapId:a.id,segment:[6,2,6,3]},second={mapId:b.id,segment:[10,12,10,13]};
  const p=w.link(first,second);
  assert.equal(Maps.length(p.a.segment),1);assert.equal(Maps.length(p.b.segment),1);
  assert.throws(()=>w.updateLink(p.id,{mapId:a.id,segment:[0,1,0,1.5]},p.b),/minimal 1/);
  const edited=w.updateLink(p.id,{mapId:a.id,segment:[0,1,0,3]},p.b);
  assert.equal(Maps.length(edited.a.segment),2);
  const snapshot=w.snapshot();w.replace(snapshot);assert.deepEqual(plain(w.snapshot()),plain(snapshot));
  for(let n=1;n<=6;n++)assert.equal(Maps.length(Maps.segmentAt([0,0,n,0],[0.5,0])),Math.min(n,3));
});

test('ID kosong pada file lama dibuat deterministik, nama diubah tanpa merusak referensi',()=>{
  const data={format:'kanvas-project',version:3,mode:'procedural-sprite',
    maps:[{polygon:box(0,0),name:'Kampung'},{id:'B',polygon:box(10,10)}],
    links:[],character:null,state:{polygon:box(0,0),mapId:null}};
  const p=Project.parse(data),id=p.world.all()[0].id;
  assert.equal(id,Maps.idOf(box(0,0)));assert.equal(p.state.mapId,id);
  assert.equal(Project.parse(data).world.all()[0].id,id);
  const w=p.world,l=w.link({mapId:id,segment:[6,2,6,5]},{mapId:'B',segment:[10,12,10,15]});
  w.setGraphPositions([{mapId:id,u:0,v:0},{mapId:'B',u:1,v:0}]);
  const before=plain(w.snapshot());
  assert.throws(()=>w.rename(id,'a'.repeat(81)),/80 karakter/);
  w.rename(id,'  Desa  ');assert.equal(w.get(id).name,'Desa');assert.equal(w.get(id).id,id);
  assert.deepEqual(plain(w.allLinks()),before.links);assert.deepEqual(plain(w.graphPositions()),before.graphPositions);
  const restored=Project.parse(plain(Project.build(w,p.state,null))).world;assert.equal(restored.get(id).name,'Desa');
  w.rename(id,'');assert.equal(w.get(id).name,undefined);
  assert.equal(w.allLinks()[0].id,l.id);
  const collision=Maps.createStore();
  collision.replace({maps:[{polygon:box(0,0)},{id,polygon:box(20,20)}],links:[]});
  assert.notEqual(collision.all()[0].id,id);assert.equal(collision.all()[1].id,id);
});

test('overlap footprint sama dengan referensi sel untuk offset positif dan negatif',()=>{
  const a=[[0,0],[8,0],[8,2],[2,2],[2,8],[0,8]],b=[[0,0],[5,0],[5,6],[3,6],[3,2],[0,2]];
  const ga=Polygon.interiorGrid(a),gb=Polygon.interiorGrid(b);
  for(let u=-8;u<=9;u++)for(let v=-8;v<=9;v++){
    let overlap=false;
    for(let x=0;x<8;x++)for(let y=0;y<8;y++)if(ga.contains(x,y)&&gb.contains(x-u,y-v))overlap=true;
    assert.equal(Maps.footprintsOverlap(a,0,0,b,u,v),overlap);
    assert.equal(Maps.footprintsOverlap(b,u,v,a,0,0),overlap);
  }
});
