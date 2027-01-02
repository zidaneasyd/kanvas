'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{join}=require('node:path');
const source=fs.readFileSync(join(__dirname,'../js/world/minimap.js'),'utf8');
const win={devicePixelRatio:2};
const {MinimapGeometry:G,createMinimap}=vm.runInNewContext(source+'\n({MinimapGeometry,createMinimap})',{window:win});
const plain=o=>JSON.parse(JSON.stringify(o));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const project=(u,v)=>[32*(u-v),16*(u+v)];
const shape=[[-20,-20],[20,-20],[20,20],[-20,20]];
function makeCamera(width=900,height=600,zoom=1) {
  const c={width,height,zoom,ox:width/2,oy:height/2,project,
    world(x,y){
      const a=(x-c.ox)/(32*c.zoom),b=(y-c.oy)/(16*c.zoom);
      return [(b+a)/2,(b-a)/2];
    }};
  return c;
}

test('fit minimap memuat seluruh kontur berlekuk/negatif dan mempertahankan proyeksi 2:1',()=>{
  const p=[[-8,-4],[10,-4],[10,7],[2,7],[2,1],[-8,1]];
  const view=G.fit(p,project,220,160);
  assert.equal(view.path.length,p.length);
  for(const [x,y] of view.path)assert.ok(x>=7.999&&y>=7.999&&x<=212.001&&y<=152.001);
  const [a,b]=view.screen(-2,3),[c,d]=view.screen(-1,3);
  close((c-a)/(d-b),2);
  assert.deepEqual(plain(view.path),plain(p.map(v=>view.screen(...v))));
  assert.equal(G.fit(null,project,220,160),null);
});

test('frame viewport benar secara geometris pada zoom/pan dan terpotong jika melampaui minimap',()=>{
  const view=G.fit(shape,project,220,160),c=makeCamera();
  const f=G.viewport(view,c);
  close(f[2],c.width*view.scale/c.zoom);close(f[3],c.height*view.scale/c.zoom);
  close(f[0]+f[2]/2,110);close(f[1]+f[3]/2,80);
  c.zoom=2;let z=G.viewport(view,c);
  close(z[2],f[2]/2);close(z[3],f[3]/2);
  c.ox+=80;c.oy-=60;
  const p=G.viewport(view,c);
  close(p[0],z[0]-80*view.scale/2);close(p[1],z[1]+60*view.scale/2);
  c.zoom=0.04;c.ox=450;c.oy=300;
  assert.deepEqual(plain(G.viewport(view,c)),[0.5,0.5,219,159]);
  c.ox=1e6;assert.equal(G.viewport(view,c),null);
});

test('panah berpusat pada posisi karakter dan mengikuti delapan arah sebenarnya',()=>{
  const view=G.fit(shape,project,220,160);
  const [x,y]=view.screen(2.5,-1.75);
  for(const [fx,fy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
    const path=G.arrow(view,{u:2.5,v:-1.75,facing:{x:fx,y:fy}});
    assert.equal(path.length,4);
    const dx=path[0][0]-x,dy=path[0][1]-y;
    close(Math.hypot(dx,dy),6);
    assert.equal(Math.sign(dx),Math.sign(fx));assert.equal(Math.sign(dy),Math.sign(fy));
    if(fx&&fy)close(Math.abs(dx/dy),2);
  }
  assert.equal(G.arrow(view,null),null);
});

test('minimap transparan tanpa outline, frame 1 CSS px di DPR tinggi, cache redraw dan resize',()=>{
  const c=makeCamera(),draws=[];
  let w=220,h=160;
  const ctx={
    setTransform(...m){this.matrix=m;},
    clearRect(){draws.push({fills:[],strokes:[],matrix:this.matrix});},
    beginPath(){},moveTo(){},lineTo(){},closePath(){},
    fill(){draws.at(-1).fills.push(this.fillStyle);},
    strokeRect(...rect){draws.at(-1).strokes.push({rect,width:this.lineWidth});}
  };
  const canvas={hidden:true,getContext:()=>ctx,getBoundingClientRect:()=>({width:w,height:h})};
  const minimap=createMinimap(canvas,c);
  minimap.draw(null);assert.equal(draws.length,0);
  minimap.setMap(shape);assert.equal(canvas.hidden,false);
  const pose={u:0,v:0,facing:{x:1,y:0}};
  minimap.draw(pose);
  assert.equal(canvas.width,440);assert.equal(canvas.height,320);
  assert.deepEqual(draws[0].matrix,[2,0,0,2,0,0]);
  assert.match(draws[0].fills[0],/^rgba\(/);assert.equal(draws[0].fills.length,2);
  assert.equal(draws[0].strokes.length,1);assert.equal(draws[0].strokes[0].width,1);
  minimap.draw({...pose,visual:{frame:'new animation frame'}});assert.equal(draws.length,1);
  minimap.draw({...pose,u:1});assert.equal(draws.length,2);
  w=128;h=100;c.width=320;c.height=400;
  minimap.draw(pose);assert.equal(canvas.width,256);assert.equal(canvas.height,200);
  assert.equal(draws.length,3);
  minimap.setMap(null);assert.equal(canvas.hidden,true);
  minimap.draw(null);assert.equal(draws.length,3);
});

test('portal minimap dibagi enam strip biru putih kontinu, dengan orientasi dan titik tengah asli',()=>{
  const view=G.fit(shape,project,220,160),segment=[1,2,2,2];
  const stripes=G.portalStripes(view,segment);
  assert.equal(stripes.length,6);
  assert.deepEqual(plain(stripes.map(s=>s.color)),['#2684ff','#f4f7fa','#2684ff','#f4f7fa','#2684ff','#f4f7fa']);
  for(let i=0;i<6;i++){
    const {a,b}=stripes[i];
    close(Math.hypot(b[0]-a[0],b[1]-a[1]),2);
    close((b[0]-a[0])/(b[1]-a[1]),2);
    if(i)assert.deepEqual(plain(a),plain(stripes[i-1].b));
  }
  assert.deepEqual(plain(stripes[3].a),plain(view.screen(1.5,2)));
  const long=G.portalStripes(view,[-20,0,20,0]);
  assert.deepEqual(plain(long[0].a),plain(view.screen(-20,0)));
  assert.deepEqual(plain(long[5].b),plain(view.screen(20,0)));
  assert.equal(G.portalStripes(view,[1,2,1,2]).length,0);
});

test('layer minimap dapat disembunyikan secara independen tanpa redraw untuk perubahan yang tidak terlihat',()=>{
  const c=makeCamera(),draws=[];
  const ctx={setTransform(){},clearRect(){draws.push({fills:0,frame:0,portals:0});},
    beginPath(){},moveTo(){},lineTo(){},closePath(){},
    fill(){draws.at(-1).fills++;},strokeRect(){draws.at(-1).frame++;},
    stroke(){assert.equal(this.lineWidth,2);draws.at(-1).portals++;}};
  const minimap=createMinimap({getContext:()=>ctx,getBoundingClientRect:()=>({width:220,height:160})},c);
  const pose={u:0,v:0,facing:{x:1,y:0}};
  minimap.setMap(shape);minimap.setPortals([{segment:[20,0,20,2]}]);minimap.draw(pose);
  assert.deepEqual(draws.at(-1),{fills:2,frame:1,portals:6});
  minimap.setVisibility({frame:false,character:false,portals:false});minimap.draw(pose);
  assert.deepEqual(draws.at(-1),{fills:1,frame:0,portals:0});
  c.ox+=30;minimap.setPortals([{segment:[20,2,20,4]},{segment:[-20,0,-20,2]}]);
  minimap.draw({...pose,u:2});assert.equal(draws.length,2);
  minimap.setVisibility({frame:false,character:false});minimap.draw(pose);
  assert.deepEqual(draws.at(-1),{fills:1,frame:0,portals:12});
  minimap.setPortals([]);minimap.draw(pose);
  assert.deepEqual(draws.at(-1),{fills:1,frame:0,portals:0});
  minimap.setVisibility();minimap.draw(pose);
  assert.deepEqual(plain(minimap.snapshot()),{frame:true,character:true,portals:true});
  assert.deepEqual(draws.at(-1),{fills:2,frame:1,portals:0});
});

test('minimap tersembunyi melewati draw, map dan perubahan ukuran tetap benar setelah ditampilkan lagi',()=>{
  const c=makeCamera(),draws=[];
  let width=440,height=320;
  const ctx={setTransform(){},clearRect(){draws.push(1);},
    beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},strokeRect(){},stroke(){}};
  const canvas={getContext:()=>ctx,getBoundingClientRect:()=>({width,height})};
  const minimap=createMinimap(canvas,c);
  const pose={u:0,v:0,facing:{x:1,y:0}};
  minimap.setMap(shape);minimap.draw(pose);
  assert.equal(draws.length,1);
  minimap.setVisible(false);assert.equal(canvas.hidden,true);
  width=240;height=180;c.width=300;c.height=400;
  minimap.setMap([[0,0],[5,0],[5,5],[0,5]]);
  minimap.setPortals([{segment:[5,1,5,3]}]);minimap.draw(pose);
  assert.equal(canvas.hidden,true);assert.equal(draws.length,1);
  minimap.setVisible(true);minimap.draw(pose);
  assert.equal(canvas.hidden,false);assert.equal(draws.length,2);
  assert.equal(canvas.width,480);assert.equal(canvas.height,360);
});
