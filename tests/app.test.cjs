'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

// Jalankan skrip sesuai urutan index.html dengan jam dan kanvas simulasi.
function loadApp(width = 900, height = 600, storage, options={}) {
  const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
  const html = read('index.html');
  const events = {}, elements = {}, strokes = [], sprites = [], previews = [], downloads = [], miniFrames = [];
  let frame,path,start,closed,now=1,nextTimer=0;
  const timers=new Map();
  const ctx = {
    save() { this.savedAlpha=this.globalAlpha; }, restore() { this.globalAlpha=this.savedAlpha; }, translate(x,y) { this.center = [x,y]; this.flip = false; },
    scale(x) { this.flip = x < 0; },
    drawImage(...args) {
      const record={args,center:this.center,flip:this.flip,smooth:this.imageSmoothingEnabled,alpha:this.globalAlpha??1};
      sprites.push(record);
    },
    setTransform() {}, fillRect() {}, closePath() { closed = start; },
    fill() { assert.equal(path.length, 4, "Hanya sorotan petak yang diisi pada kanvas utama"); },
    beginPath() { path = []; closed = null; },
    ellipse(...args) { path.push(args); },
    moveTo(x, y) { start = path.length; path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    stroke() { strokes.push([this.strokeStyle, this.lineWidth, path, closed]); }
  };
  const listen = (event, fn) => {
    const prev = events[event];
    events[event] = e => { prev?.(e); fn(e); };
  };
  const makeElement = () => ({
    children:[], style:{}, listeners:{}, open:false, focus() { this.focused = true; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; this.textContent=''; },
    addEventListener(type,fn) { this.listeners[type]=fn; },
    showModal() { this.open=true; },
    close() { this.open=false; this.listeners.close?.(); },
    click() { this.onclick?.(); }, remove() {},
    setAttribute(name,value) { this[name]=value; },
    getAttribute(name) { return this[name]; },
    classList:{add(){},remove(){}},
    getContext(){
      const canvas=this;
      return {fillRect(x,y,w,h){(canvas.pixels??=[]).push({x,y,w,h,color:this.fillStyle});},
        beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){}};
    }
  });
  for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
    elements[id] = {
      ...makeElement(),
      hidden: html.includes('id="' + id + '" hidden'),
      getAttribute(name) { return this[name]; },
      setAttribute(name, value) { this[name] = value; }
    };
  }
  const portalClasses=new Set();
  elements.portalFlash.classList={add(...names){for(const name of names)portalClasses.add(name);},
    remove(...names){for(const name of names)portalClasses.delete(name);},contains:name=>portalClasses.has(name)};
  Object.assign(elements.kanvas, {
    getContext: () => ctx, addEventListener: listen,
    getBoundingClientRect: () => ({left: 0, top: 0, width, height}),
    classList: {add() {}, remove() {}},
    setPointerCapture() {}, hasPointerCapture: () => false
  });
  let miniPath;
  const miniCtx={
    setTransform(...matrix){this.matrix=matrix;},
    clearRect(){miniFrames.push({fills:[],frame:null,portals:[],matrix:this.matrix});},
    beginPath(){miniPath=[];},moveTo(x,y){miniPath.push([x,y]);},lineTo(x,y){miniPath.push([x,y]);},
    closePath(){},fill(){miniFrames.at(-1).fills.push({style:this.fillStyle,points:miniPath.slice()});},
    strokeRect(...rect){miniFrames.at(-1).frame={rect,width:this.lineWidth,style:this.strokeStyle};},
    stroke(){miniFrames.at(-1).portals.push({points:miniPath.slice(),width:this.lineWidth,style:this.strokeStyle});}
  };
  Object.assign(elements.minimap,{getContext:()=>miniCtx,
    getBoundingClientRect:()=>({width:Math.min(330,width*0.6),height:Math.min(240,height*0.405)})});
  const graphFrames=[],resizeObservers=new Map();
  let graphWidth=width*0.95,graphHeight=height*0.85;
  let graphPath=[];
  const graphCtx={
    setTransform(){},clearRect(){graphFrames.push({fills:[],strokes:[],blocks:[],labels:[]});},
    beginPath(){graphPath=[];},moveTo(x,y){graphPath.push([x,y]);},lineTo(x,y){graphPath.push([x,y]);},
    closePath(){},fill(){const entry={points:graphPath.slice(),style:this.fillStyle};
      if(['#71859a16','#70bdff38','#fbbf7230'].includes(this.fillStyle))graphFrames.at(-1).blocks.push(entry);
      else graphFrames.at(-1).fills.push(entry);},
    stroke(){graphFrames.at(-1).strokes.push({points:graphPath.slice(),style:this.strokeStyle,width:this.lineWidth});},
    arc(x,y){graphPath.push([x,y]);},fillText(text,x,y){graphFrames.at(-1).labels.push({text,x,y});}
  };
  Object.assign(elements.graphCanvas,{getContext:()=>graphCtx,
    getBoundingClientRect:()=>({left:0,top:0,width:graphWidth,height:graphHeight}),
    setPointerCapture(){},hasPointerCapture:()=>false});
  Object.assign(elements.inspectPreview, {width:280,height:220,getContext:() => ({
    clearRect() {}, strokeRect() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, stroke() {},
    drawImage(...args) { previews.push({args, smooth:this.imageSmoothingEnabled}); }
  })});
  const env = vm.createContext({
    document: {getElementById: id => elements[id], addEventListener: listen,body:{appendChild(){}},
      createElement: () => makeElement(),createElementNS: () => makeElement()},
    Blob,URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:test';},revokeObjectURL(){}},
    window: {addEventListener: listen,sessionStorage:storage}, performance: {now: () => now},
    matchMedia: query => ({matches:query.includes('prefers-reduced-motion')&&Boolean(options.reducedMotion),addEventListener() {}}), ResizeObserver: class { constructor(fn){this.fn=fn;} observe(el){resizeObservers.set(el,this.fn);} },
    requestAnimationFrame(fn) { assert.ok(!frame); frame = fn; return 1; },
    setTimeout(fn,delay) { const id=++nextTimer;timers.set(id,{fn,delay});return id; },
    clearTimeout(id) { timers.delete(id); }
  });
  for (const [, file] of html.matchAll(/<script defer src="([^"]+)"/g)) {
    vm.runInContext(read(file), env, {filename: file});
  }
  function tick(time) {
    const next = frame;
    now=time;frame = null;
    strokes.length = sprites.length = 0;
    next(time);
    return strokes.slice();
  }
  function fireTimer(delay) {
    const entry=delay===undefined?[...timers].at(-1):[...timers].find(([,timer])=>timer.delay===delay);
    assert.ok(entry,'timer '+delay+' tidak ditemukan');
    timers.delete(entry[0]);entry[1].fn();
  }
  return {elements, events, tick, sprites,previews,downloads,miniFrames,graphFrames,resizeGraph:(w,h)=>{graphWidth=w;graphHeight=h;resizeObservers.get(elements.graphCanvas)?.();}, pending: () => Boolean(frame),
    idle:()=>fireTimer(),hasTimer:delay=>[...timers.values()].some(t=>t.delay===delay),fireTimer};
}

test('zoom, pan tombol tengah dan reset kamera dengan klik tengah ganda', () => {
  const {elements, tick} = loadApp();
  const {kanvas, level} = elements;
  const grid = tick(0)[0];
  assert.equal(level.value, '200%');
  elements.in.onclick();
  assert.equal(level.value, '250%');
  function drag(button, timeStamp, dx) {
    const e = {pointerType:'mouse', pointerId:1, isPrimary:true, button, timeStamp,
      clientX:100, clientY:100, preventDefault() {}};
    kanvas.onpointerdown(e);
    kanvas.onpointermove({...e, buttons:[1, 4, 2][button], clientX:100 + dx});
    kanvas.onpointerup({...e, timeStamp:timeStamp + 30, clientX:100 + dx});
  }
  const zoomed = tick(10)[0];
  drag(0, 20, 80);
  drag(2, 60, 80);
  assert.deepEqual(tick(100)[0], zoomed);
  drag(1, 110, 80);
  assert.notDeepEqual(tick(150)[0], zoomed);
  drag(1, 160, 0);
  assert.equal(level.value, '250%');
  drag(1, 300, 0);
  assert.equal(level.value, '200%');
  assert.deepEqual(tick(340)[0], grid);
});

test('poligon, FPS dan animasi sesuai kebutuhan', () => {
  const {elements, tick, pending, idle} = loadApp();
  tick(0);
  assert.ok(!pending());
  elements.polygon.onclick();
  const strokes = tick(20);
  assert.equal(strokes.length, 2); // Grid dan satu garis luar poligon.
  const polygon = strokes[1];
  assert.deepEqual(polygon.slice(0, 2), ['#2684ff', 1]);
  assert.match(elements.area.textContent, /^Luas [1-9]\d* petak$/);
  assert.ok(!pending());
  elements.animate.onclick();
  assert.deepEqual(tick(40)[1], polygon);
  assert.ok(pending());
  elements.animate.onclick();
  tick(60);
  assert.ok(!pending());
  assert.equal(elements.fps.textContent, '4 FPS');
  idle();
  assert.equal(elements.fps.textContent, '0 FPS');
  assert.ok(!pending());
});

test('batas poligon tetap di dalam layar dan reset mengembalikan zoom awal', () => {
  const {elements, tick} = loadApp();
  tick(0);
  for (let i = 1; i <= 50; i++) {
    elements.polygon.onclick();
    const [, , path] = tick(i * 16)[1];
    for (const [x, y] of path) {
      assert.ok(x >= 19.99 && x <= 880.01 && y >= 47.99 && y <= 552.01);
    }
  }
  elements.reset.onclick();
  assert.equal(elements.level.value, '200%');
});

test('layar kecil menyesuaikan zoom tanpa memperkecil batas map', () => {
  const {elements, tick} = loadApp(320, 568);
  tick(0);
  for (let i = 1; i <= 12; i++) {
    elements.polygon.onclick();
    const strokes = tick(i * 16);
    assert.equal(strokes.length, 2);
    for (const [x, y] of strokes[1][2]) {
      assert.ok(x >= 19.99 && x <= 300.01 && y >= 47.99 && y <= 520.01);
    }
  }
});

test('gunting menyisakan grid di dalam poligon; Esc dan klik ganda tidak kembali ke unlimited', () => {
  const {elements, events, tick, pending} = loadApp();
  const {cut, polygon, tools, animate, kanvas} = elements;
  tick(0);
  assert.ok(cut.hidden);
  cut.onclick();
  assert.ok(!tools.hidden && !pending());
  polygon.onclick();
  assert.ok(!cut.hidden);
  animate.onclick();
  const before = tick(20);
  assert.ok(pending());
  assert.equal(before[0][3], null);
  cut.onclick();
  assert.ok(!tools.hidden && !elements.newMap.hidden && !elements.mapSizeToggle.hidden);
  for (const id of ['in','out','reset','fullscreen','level','area']) assert.ok(!elements[id].hidden);
  for (const id of ['cut','run','polygon','animate','fps','render']) assert.ok(elements[id].hidden);
  const cutStrokes = tick(40);
  assert.equal(cutStrokes.length, 1);
  const [color, width, path, contourStart] = cutStrokes[0];
  assert.equal(color, '#3b3b3b');
  assert.equal(width, 1);
  assert.ok(contourStart > 0 && contourStart % 2 === 0);
  const boundary = path.slice(contourStart);
  assert.ok(!pending());
  assert.equal(boundary.length, before[1][2].length);
  boundary.forEach(([x,y], i) => {
    const [u,v] = before[1][2][i];
    assert.ok(Math.hypot(x-u, y-v) < 1e-6);
  });
  kanvas.onpointermove({clientX: 2, clientY: 2, pointerType:'mouse', isPrimary:true});
  assert.ok(!pending());
  events.wheel({clientX:450, clientY:300, deltaY:-100, preventDefault() {}});
  const [zoomed] = tick(60);
  assert.equal(zoomed[3], contourStart);
  assert.notDeepEqual(zoomed[2].slice(contourStart), boundary);
  assert.ok(!pending());
  events.keyup({key:'Escape'});
  events.dblclick?.({button:0});
  assert.ok(!elements.newMap.hidden && cut.hidden && animate.hidden);
  assert.ok(!pending());
  elements.reset.onclick();
  assert.equal(tick(80)[0][3],contourStart);
  polygon.onclick(); // Ikon lama tidak boleh membuka kembali grid dari Cut.
  assert.ok(!pending());
});

test('pan tetap dibatasi setelah tombol map baru dan kamera kembali fit', () => {
  const {elements, tick, events} = loadApp();
  const {kanvas, polygon, cut, newMap, reset} = elements;
  tick(0);
  polygon.onclick();
  cut.onclick();
  tick(20);
  function pan(x, y) {
    const e = {pointerId:1, pointerType:'mouse', isPrimary:true, button:1,
      buttons:4, timeStamp:100, clientX:100, clientY:100, preventDefault() {}};
    kanvas.onpointerdown(e);
    kanvas.onpointermove({...e, clientX:x, clientY:y});
    kanvas.onpointerup({...e, clientX:x, clientY:y, timeStamp:200});
  }
  function visible(points) {
    for (const [x,y] of points) {
      assert.ok(x >= 19.99 && x <= 880.01 && y >= 47.99 && y <= 552.01);
    }
  }
  for (let i = 0; i < 4; i++) elements.out.onclick();
  pan(899,599);
  visible(tick(40)[0][2]);
  events.wheel({clientX:899,clientY:599,deltaY:-5000,preventDefault() {}});
  pan(880,580);
  tick(60);
  reset.onclick();
  visible(tick(80)[0][2]);
  newMap.onclick();
  pan(899,599);
  const next=tick(100);assert.equal(next.length,1);visible(next[0][2]);
  assert.ok(!newMap.hidden && polygon.hidden);
});

test('kamera tidak tersesat di lekukan ketika poligon lebih besar dari layar', () => {
  const source = readFileSync(join(__dirname, '../js/camera.js'), 'utf8');
  const button = {};
  const createCamera = vm.runInNewContext(source + '\ncreateCamera', {
    document: {getElementById: () => button, addEventListener() {}},
    window: {addEventListener() {}}
  });
  const camera = createCamera({addEventListener() {}}, () => {});
  camera.resize(360, 300);
  // Pusat layar semula di ruang kosong antara dua lengan bentuk U.
  camera.setLimits([[-30,-30], [30,-30], [30,30], [24,30], [24,-24],
                    [-24,-24], [-24,30], [-30,30]]);
  const [x,y] = camera.world(180,150);
  assert.ok(Math.max(Math.abs(x), -y) > 19);
});

function assertFollowBounds(path,width=900,height=600) {
  for(const [axis,size] of [[0,width],[1,height]]) {
    const coords=path.map(p=>p[axis]),min=Math.min(...coords),max=Math.max(...coords);
    if(max-min+64<=size+1e-6)assert.ok(Math.abs((min+max)/2-size/2)<1e-6);
    else assert.ok(min<=32+1e-6&&max>=size-32-1e-6);
  }
}

test('kamera follow Classic default; Batas Map memakai toleransi 32 px, resize dan ganti map',()=>{
  const source=readFileSync(join(__dirname,'../js/camera.js'),'utf8');
  const button={};
  const createCamera=vm.runInNewContext(source+'\ncreateCamera',{
    document:{getElementById:()=>button,addEventListener(){}},window:{addEventListener(){}}
  });
  const camera=createCamera({addEventListener(){},classList:{add(){},remove(){}}},()=>{});
  const map=[[10,20],[50,20],[50,60],[10,60]];
  camera.resize(900,600);
  camera.setLimits(map,false);
  const manual=JSON.stringify(camera.snapshot());
  camera.setFollow(true);
  camera.track({u:10,v:40});
  assert.deepEqual(Array.from(camera.screen(10,40)),[450,300]);
  camera.setFollow(true,'bounded');
  for(const [u,v] of [[30,40],[10,40],[50,40],[30,20],[30,60],[10,20],[50,60]]) {
    camera.track({u,v});
    assertFollowBounds(map.map(p=>camera.screen(...p)));
  }
  camera.track({u:30,v:40});
  assert.deepEqual(Array.from(camera.screen(30,40)),[450,300]);
  camera.resize(3000,600);
  camera.track({u:50,v:40});
  assertFollowBounds(map.map(p=>camera.screen(...p)),3000,600);
  const moved=Array.from(camera.screen(50,40));
  camera.track({u:49,v:39});
  assert.equal(camera.screen(50,40)[0],moved[0]); // lebar map muat; sumbu X terkunci
  assert.equal(camera.screen(49,39)[1],300); // sumbu Y masih bisa mengikuti
  const small=[[-4,-3],[0,-3],[0,1],[-4,1]];
  camera.setLimits(small,true);
  camera.track({u:-3,v:0});
  assertFollowBounds(small.map(p=>camera.screen(...p)),3000,600);
  const origin=Array.from(camera.screen(0,0));
  camera.track({u:-1,v:-2,followHeightPx:8});
  assert.deepEqual(Array.from(camera.screen(0,0)),origin);
  camera.setFollow(true,'classic');
  camera.track({u:-1,v:-2,followHeightPx:8});
  assert.deepEqual(Array.from(camera.screen(-1,-2)),[1500,308]);
  assert.equal(JSON.stringify(camera.snapshot()),manual);
});

async function uploadCharacter(elements, data) {
  elements.characterFile.files = [{text: async () => JSON.stringify(data)}];
  await elements.characterFile.onchange();
}

const pixelAsset = {name:'Uji',palette:{a:'#ffaabb'},rows:['a..','aa.']};

test('unggah sebelum map, kamera mengikuti kaki dan kembali ke tampilan manual tanpa mengulang frame diam', async () => {
  const {elements:e, events, sprites, tick, pending} = loadApp();
  await uploadCharacter(e,pixelAsset);
  tick(0);
  assert.equal(sprites.length,0);
  assert.ok(e.follow.disabled);
  e.polygon.onclick();
  const manual = tick(1);
  const level = e.level.value;
  assert.ok(!e.follow.disabled && !pending());
  assert.match(e.follow.title,/100%/);
  assert.match(e.follow['aria-label'],/100%/);
  events.keydown({key:'c',preventDefault() {}});
  assert.equal(e.follow['aria-pressed'],'true');
  assert.equal(e.level.value,'100%');
  assert.ok(e.in.disabled && e.out.disabled && e.reset.disabled);
  tick(2);
  assert.ok(Math.hypot(sprites[0].center[0]-450,sprites[0].center[1]-300)<1e-6);
  assert.equal(e.followClassic['aria-pressed'],'true');
  assert.deepEqual(sprites[0].args.slice(1),[-1,-2,3,2]);
  assert.equal(sprites[0].smooth,false);
  assert.ok(!pending());
  events.keydown({key:'a',preventDefault() {}});
  const moved = tick(12);
  assert.ok(sprites[0].flip);
  assert.ok(Math.hypot(sprites[0].center[0]-450,sprites[0].center[1]-300)<1e-6);
  assert.ok(pending());
  events.wheel({clientX:150,clientY:50,deltaY:300,preventDefault() {}});
  events.blur();
  assert.deepEqual(tick(32),moved);
  assert.ok(!pending());
  e.follow.onclick();
  assert.equal(e.level.value,level);
  const restored = tick(50)[1][2];
  manual[1][2].forEach(([x,y],i) => assert.ok(Math.hypot(x-restored[i][0],y-restored[i][1])<1e-6));
});

test('ganti JSON pada mode potong, kesalahan impor dan map baru menjaga aset serta mereset kamera follow', async () => {
  const {elements:e, events, sprites, tick, pending} = loadApp();
  e.polygon.onclick();
  e.cut.onclick();
  await uploadCharacter(e,pixelAsset);
  e.follow.onclick();
  events.keydown({key:'H',preventDefault() {}});
  const [grid,foot] = tick(1);
  assert.equal(grid[0],'#3b3b3b');
  assert.equal(foot[2].length,1);
  const [[fx,fy,rx,ry,rotation,start,end]] = foot[2];
  assert.deepEqual([fx,fy],sprites[0].center);
  assert.ok(Math.hypot(fx-450,fy-300)<1e-6);
  assert.ok(Math.abs(rx-32*Math.SQRT2*3/8)<1e-6);
  assert.ok(Math.abs(ry-16*Math.SQRT2*3/8)<1e-6);
  assert.deepEqual([rotation,start,end],[0,0,2*Math.PI]);
  const original = sprites[0].args[0];
  await uploadCharacter(e,{...pixelAsset,rows:['b']});
  assert.match(e.notice.textContent,/tanpa warna/);
  e.footprint.onclick();
  tick(20);
  assert.equal(sprites[0].args[0],original);
  e.newMap.onclick();
  tick(40);
  assert.equal(e.follow['aria-pressed'],'false');
  assert.equal(sprites[0].args[0],original);
  e.follow.onclick();tick(50);
  assert.equal(e.level.value,'100%');
  assert.ok(Math.hypot(sprites[0].center[0]-450,sprites[0].center[1]-300)<1e-6);
  assert.ok(!pending());
});

test('zoom follow 100% terpisah dari zoom manual dan reset 200%', async () => {
  const {elements:e, events, tick} = loadApp();
  e.polygon.onclick();
  await uploadCharacter(e,pixelAsset);
  e.reset.onclick();
  e.in.onclick();
  tick(1);
  assert.equal(e.level.value,'250%');
  for (let i=0; i<2; i++) {
    e.follow.onclick();
    events.keydown({key:'0'});
    events.wheel({clientX:50,clientY:50,deltaY:-300,preventDefault() {}});
    tick(10+i*20);
    assert.equal(e.level.value,'100%');
    events.keydown({key:'c',preventDefault() {}});
    tick(20+i*20);
    assert.equal(e.level.value,'250%');
    assert.ok(!e.in.disabled && !e.out.disabled && !e.reset.disabled);
  }
  events.keydown({key:'0'});
  assert.equal(e.level.value,'200%');
});


test('inspeksi JSON sebelum map: hitung, tampilkan, tutup tanpa meminta frame baru', async () => {
  const {elements:e, tick, pending, previews} = loadApp();
  tick(0);
  assert.ok(e.inspect.disabled && e.spriteInspector.hidden);
  e.inspect.onclick();
  assert.ok(e.spriteInspector.hidden);
  await uploadCharacter(e,pixelAsset);
  tick(1);
  assert.ok(!e.inspect.disabled && e.follow.disabled);
  e.inspect.onclick();
  assert.ok(!e.spriteInspector.hidden && !pending());
  assert.equal(e.inspect['aria-expanded'],'true');
  assert.equal(e.inspectName.textContent,'Uji');
  assert.equal(e.inspectDimensions.textContent,'3 × 2 px');
  assert.equal(e.inspectPixels.textContent,'3 / 6');
  assert.equal(e.inspectFoot.textContent,'1, 2');
  assert.match(e.inspectAnatomy.textContent,/tidak cukup jelas/);
  assert.equal(e.inspectSwatches.children.length,1);
  assert.equal(previews.length,1);
  assert.deepEqual(previews[0].args.slice(1,5),[0,0,2,2]);
  assert.equal(previews[0].smooth,false);
  e.inspectClose.onclick();
  assert.ok(e.spriteInspector.hidden && e.inspect.focused && !pending());
});

test('inspeksi mengganti data saat unggah dan menjaga data setelah JSON ditolak', async () => {
  const {elements:e, tick, previews} = loadApp();
  e.polygon.onclick();
  await uploadCharacter(e,pixelAsset);
  e.inspect.onclick();
  e.cut.onclick();
  tick(1);
  await uploadCharacter(e,{name:'Baru',palette:{x:'#123456',y:'#abcdef'}, rows:['....','.xy.','..y.']});
  tick(2);
  assert.ok(!e.spriteInspector.hidden && !e.inspect.hidden && !e.follow.disabled);
  assert.equal(e.inspectName.textContent,'Baru');
  assert.equal(e.inspectBounds.textContent,'2 × 2 px · (1, 1)');
  assert.equal(e.inspectPalette.textContent,'2 / 2 warna digunakan');
  assert.equal(e.inspectSwatches.children.length,2);
  assert.equal(previews.length,2);
  await uploadCharacter(e,{...pixelAsset,rows:['?']});
  assert.equal(e.inspectName.textContent,'Baru');
  assert.equal(previews.length,2);
  assert.match(e.notice.textContent,/tanpa warna/);
});


test('sprite 1× menggunakan ukuran asli dan radius elips mengikuti zoom manual', async () => {
  const {elements:e, tick, sprites} = loadApp();
  e.polygon.onclick();
  await uploadCharacter(e,{name:'Dimensi bebas',palette:{x:'#345678'},rows:['..x..','..x..','..xx.','.....']});
  e.reset.onclick();
  e.footprint.onclick();
  let strokes = tick(10);
  assert.equal(e.level.value,'200%');
  assert.deepEqual(sprites[0].args.slice(1),[-6,-6,10,8]);
  const ellipse = strokes.at(-1)[2][0];
  assert.deepEqual(ellipse.slice(0,2),sprites[0].center);
  assert.ok(Math.abs(ellipse[2]-64*Math.SQRT2*3/8)<1e-6);
  assert.ok(Math.abs(ellipse[2]-2*ellipse[3])<1e-6);
  e.follow.onclick();
  strokes = tick(20);
  assert.equal(e.level.value,'100%');
  assert.deepEqual(sprites[0].args.slice(1),[-3,-3,5,4]);
  const followingEllipse = strokes.at(-1)[2][0];
  assert.ok(Math.abs(ellipse[2]-2*followingEllipse[2])<1e-6);
  assert.ok(Math.abs(ellipse[3]-2*followingEllipse[3])<1e-6);
});

const SESSION_KEY='kanvas.procedural.v1.project';
function memoryStorage(initial) {
  const items=new Map();
  if(initial)items.set(SESSION_KEY,JSON.stringify(initial));
  return {getItem:key=>items.get(key)??null,setItem:(key,value)=>items.set(key,value),
    snapshot:()=>JSON.parse(items.get(SESSION_KEY))};
}
const rect=(u,v)=>[[u,v],[u+6,v],[u+6,v+6],[u,v+6]];
function fixture({links=[],ghost=false,following=false,player={u:3,v:3,facing:{x:0,y:1}}}={}) {
  const a={id:'A',polygon:rect(0,0)},b={id:'B',polygon:rect(10,10)};
  return {format:'kanvas-project',version:3,mode:'procedural-sprite',maps:[a,b],links,character:pixelAsset,
    state:{polygon:a.polygon,mapId:'A',cropped:true,ghost,following,player,showFootprint:true,
      animating:false,camera:{center:[3,3],zoom:1,preferredZoom:2}}};
}

function largeFollowFixture() {
  const p=fixture({following:true});
  p.maps[0].polygon=p.state.polygon=[[-17,-17],[23,-17],[23,23],[-17,23]];
  return p;
}

test('kamera berhenti di empat tepi map, karakter tetap bergerak lalu kamera menyusul kembali',()=>{
  for(const [key,back,axis,sign,u,v] of [
    ['d','a',0,1,35,5],['a','d',0,-1,5,35],['w','s',1,-1,5,5],['s','w',1,1,35,35]
  ])for(const cropped of [false,true]) {
    const p=fixture({following:true,player:{u,v,facing:{x:0,y:1}}});
    p.maps[0].polygon=p.state.polygon=[[0,0],[40,0],[40,40],[0,40]];
    p.state.cropped=cropped;p.state.followMode='bounded';
    const storage=memoryStorage(p),a=loadApp(900,600,storage);
    const before=a.tick(1)[cropped?0:1][2],center=a.sprites[0].center.slice();
    const mini=a.miniFrames.at(-1);
    const edge=(sign===1?Math.max:Math.min)(...before.map(point=>point[axis]));
    assert.ok(Math.abs(edge-(sign===1?[900,600][axis]-32:32))<1e-6);
    press(a.events,key);
    const after=a.tick(101)[cropped?0:1][2];
    assert.deepEqual(after,before); // map dan kamera diam
    assert.ok(sign*(a.sprites[0].center[axis]-center[axis])>1);
    assert.deepEqual(a.miniFrames.at(-1).frame.rect,mini.frame.rect);
    assert.notDeepEqual(a.miniFrames.at(-1).fills[1],mini.fills[1]); // panah tetap maju
    a.events.pagehide();
    const moved=storage.snapshot().state.player;
    assert.ok(Math.hypot(moved.u-u,moved.v-v)>0.49); // posisi dunia benar-benar berubah
    a.events.keyup({key,preventDefault(){}});
    press(a.events,back);
    let path;
    for(let t=201;t<=2101;t+=100)path=a.tick(t)[cropped?0:1][2];
    assert.notDeepEqual(path,before);
    assert.ok(Math.abs(a.sprites[0].center[axis]-[450,300][axis])<1e-6);
    assertFollowBounds(path);
    a.events.keyup({key:back,preventDefault(){}});
    a.tick(2111);
  }
});

test('dropdown Camera Follow: Classic default, pilihan aktif tersimpan, C dan kamera manual tetap bekerja',()=>{
  const p=fixture({player:{u:1,v:4,facing:{x:1,y:0}}});
  p.state.camera.zoom=2;
  const storage=memoryStorage(p),a=loadApp(900,600,storage),e=a.elements;
  const initial=a.tick(1)[0][2],manual=storage.snapshot().state.camera;
  assert.ok(e.followModeMenu.hidden&&!e.followModeToggle.disabled);
  assert.equal(e.followClassic['aria-pressed'],'true');
  assert.equal(e.followBounded['aria-pressed'],'false');
  assert.equal(e.follow['aria-pressed'],'false');
  press(a.events,'c');a.tick(2);
  assert.deepEqual(a.sprites[0].center,[450,300]);
  e.followModeToggle.onclick();assert.equal(e.followModeMenu.hidden,false);
  assert.equal(e.followModeToggle['aria-expanded'],'true');
  e.followBounded.onclick();a.tick(3);
  assert.equal(e.followModeMenu.hidden,true);
  assert.equal(e.followBounded['aria-pressed'],'true');
  assert.equal(e.follow['aria-pressed'],'true');
  assert.deepEqual(a.sprites[0].center,screenOf({center:[3,3],zoom:1},1,4));
  a.events.pagehide();
  assert.equal(storage.snapshot().state.followMode,'bounded');
  assert.deepEqual(storage.snapshot().state.camera,manual);
  const b=loadApp(900,600,storage);b.tick(1);
  assert.equal(b.elements.followBounded['aria-pressed'],'true');
  assert.deepEqual(b.sprites[0].center,a.sprites[0].center);
  b.elements.followModeToggle.onclick();b.elements.followClassic.onclick();b.tick(2);
  assert.deepEqual(b.sprites[0].center,[450,300]);
  press(b.events,'c');assert.deepEqual(b.tick(3)[0][2],initial);
  assert.equal(b.elements.level.value,'200%');
  b.elements.followModeToggle.onclick();
  b.events.keyup({key:'Escape'});assert.ok(b.elements.followModeMenu.hidden);
  b.elements.followModeToggle.onclick();
  b.events.pointerdown({target:b.elements.kanvas});assert.ok(b.elements.followModeMenu.hidden);
  b.elements.followModeToggle.onclick();b.elements.followBounded.onclick();b.tick(4);
  press(b.events,'c');b.tick(5);b.events.pagehide();
  assert.equal(storage.snapshot().state.followMode,'bounded');
  assert.equal(storage.snapshot().state.following,false);
  const c=loadApp(900,600,storage);c.tick(1);
  press(c.events,'c');c.tick(2);
  assert.deepEqual(c.sprites[0].center,screenOf({center:[3,3],zoom:1},1,4));
  const invalid=fixture({following:true});invalid.state.followMode='invalid';
  const d=loadApp(900,600,memoryStorage(invalid));d.tick(1);
  assert.equal(d.elements.followClassic['aria-pressed'],'true');
});

test('dropdown ukuran, custom dan plus membuat map langsung Cut sambil menjaga world dan sprite',()=>{
  const links=[{id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}}];
  const project=fixture({links,ghost:true,following:true,player:{u:3,v:3,elevation:2,facing:{x:1,y:0}}});
  project.state.jumpMode=true;project.state.animating=true;project.state.minimapVisible=false;
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);
  const before=storage.snapshot();
  assert.ok(e.polygon.hidden&&!e.newMap.hidden);
  assert.match(e.mapSizeToggle.title,/96 × 96/);
  e.mapSizeToggle.onclick();assert.equal(e.mapSizeMenu.hidden,false);
  const choices=e.mapSizePresets.children;
  assert.deepEqual(choices.map(b=>b.textContent),['8 × 8','16 × 16','32 × 32','64 × 64','96 × 96','128 × 128']);
  choices[0].onclick();assert.ok(e.mapSizeMenu.hidden);
  a.events.pagehide();assert.deepEqual(storage.snapshot().state.polygon,before.state.polygon);
  assert.deepEqual(storage.snapshot().state.mapSize,[8,8]);
  e.newMap.onclick();a.tick(2);
  const next=storage.snapshot();
  assert.equal(next.state.cropped,true);assert.equal(next.state.mapId,null);
  assert.notDeepEqual(next.state.polygon,before.state.polygon);
  for(const key of ['maps','links','character','graphPositions'])assert.deepEqual(next[key],before[key]);
  for(const key of ['following','ghost','showFootprint','animating'])assert.equal(next.state[key],false,key);
  assert.equal(next.state.player.elevation,undefined);assert.equal(next.state.jumpMode,undefined);
  assert.equal(next.state.camera.preferredZoom,2);assert.equal(next.state.minimapVisible,false);
  function checkBounds(size) {
    const state=storage.snapshot().state;
    for(const j of [0,1])assert.ok(Math.max(...state.polygon.map(p=>p[j]))-Math.min(...state.polygon.map(p=>p[j]))<=size[j]);
    assert.equal(state.cropped,true);
  }
  checkBounds([8,8]);
  e.mapSizeToggle.onclick();e.mapSizeCustom.onclick();
  assert.equal(e.mapCustomFields.hidden,false);
  e.mapWidth.value='129';e.mapHeight.value='17';e.mapSizeApply.onclick();
  assert.match(e.mapSizeError.textContent,/8–128/);assert.equal(e.mapSizeMenu.hidden,false);
  e.mapWidth.value='23';e.mapSizeApply.onclick();assert.ok(e.mapSizeMenu.hidden);
  e.newMap.onclick();a.tick(3);checkBounds([23,17]);
  assert.deepEqual(storage.snapshot().state.mapSize,[23,17]);
  const restored=loadApp(900,600,storage);restored.tick(4);
  assert.match(restored.elements.mapSizeToggle.title,/23 × 17/);
  assert.ok(restored.elements.polygon.hidden&&!restored.elements.newMap.hidden);
  restored.elements.mapSizeToggle.onclick();restored.events.keyup({key:'Escape'});
  assert.ok(restored.elements.mapSizeMenu.hidden&&!restored.elements.newMap.hidden);
});

test('preset 128 di layar ponsel tetap fit dan tersimpan dalam mode Cut',()=>{
  const storage=memoryStorage(),a=loadApp(320,568,storage),e=a.elements;
  a.tick(0);e.mapSizeToggle.onclick();e.mapSizePresets.children.at(-1).onclick();
  e.polygon.onclick();const preview=a.tick(10);assert.equal(preview.length,2);
  e.cut.onclick();a.tick(20);
  e.newMap.onclick();const strokes=a.tick(30);
  assert.equal(strokes.length,1);
  for(const [x,y] of strokes[0][2])assert.ok(x>=19.99&&x<=300.01&&y>=47.99&&y<=520.01);
  a.events.pagehide();assert.deepEqual(storage.snapshot().state.mapSize,[128,128]);
  const b=loadApp(320,568,storage);b.tick(40);
  assert.ok(!b.elements.newMap.hidden);
});
function press(events,key,options={}) { events.keydown({key,preventDefault(){},...options}); }
function screenOf(view,u,v) {
  const [a,b]=view.center, z=view.zoom;
  return [450+((u-v)-(a-b))*32*z,300+((u+v)-(a+b))*16*z];
}
function pointer(events,view,u,v) {
  const [clientX,clientY]=screenOf(view,u,v);
  events.pointerdown({button:0,pointerId:1,isPrimary:true,clientX,clientY,preventDefault(){},stopImmediatePropagation(){}});
}

function graphClick(a,[clientX,clientY]) {
  const p={button:0,pointerId:1,clientX,clientY,preventDefault(){}};
  a.elements.graphCanvas.listeners.pointerdown(p);a.elements.graphCanvas.listeners.pointerup(p);
}
function graphMap(a,storage,id) {
  const frame=a.graphFrames.at(-1),index=storage.snapshot().graphPositions.findIndex(s=>s.mapId===id);
  const points=frame.fills[index].points;
  const center=points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]);
  graphClick(a,center);
}
function graphLink(a) {
  const wire=a.graphFrames.at(-1).strokes.find(s=>s.style==='#579de3b3'||(s.style==='#fbbf72'&&s.width===2.5));
  const [p,q]=wire.points;
  graphClick(a,p.map((v,i)=>(v+q[i])/2));
}

test('tap Spasi menaikkan 8 px, kamera follow tetap di kaki, garis hanya bersama collision',()=>{
  const storage=memoryStorage(largeFollowFixture()),a=loadApp(900,600,storage),e=a.elements;
  const base=a.tick(1),center=a.sprites[0].center;
  assert.equal(e.level.value,'100%');assert.equal(e.jumpMode['aria-pressed'],'false');
  const before=storage.snapshot().state;
  press(a.events,' ');a.tick(41);press(a.events,' ',{repeat:true});
  a.events.keyup({key:' ',preventDefault(){}});
  const one=a.tick(141);
  assert.deepEqual(a.sprites[0].center,center);
  assert.deepEqual(one[0][2],base[0][2].map(([x,y])=>[x,y+8]));
  assert.deepEqual(one.at(-1),['#2684ff',1,[center,[center[0],center[1]+8]],null]);
  assert.equal(one.at(-2)[2][0][1],center[1]+8);assert.equal(a.pending(),false);
  press(a.events,' ');a.tick(181);a.events.keyup({key:' ',preventDefault(){}});
  const two=a.tick(281);
  assert.deepEqual(two.at(-1),['#2684ff',1,[center,[center[0],center[1]+16]],null]);
  e.footprint.onclick();const hidden=a.tick(282);
  assert.equal(hidden.some(s=>s[0]==='#2684ff'||s[0]==='#65e6a3'),false);
  assert.deepEqual(a.sprites[0].center,center);
  assert.ok(a.hasTimer(300));a.fireTimer(300);
  const saved=storage.snapshot().state;
  assert.deepEqual(saved.camera,before.camera);
  assert.deepEqual(saved.player,{...before.player,elevation:2});
  const restored=loadApp(900,600,storage);restored.tick(1);
  assert.deepEqual(restored.sprites[0].center,center);
});

test('elevasi berskala dengan zoom, bergerak mengikuti grid, diblokir modal dan reset saat recall map',()=>{
  const project=fixture();
  project.state.camera.zoom=2;project.state.player.elevation=2;
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;
  let lines=a.tick(1);
  assert.equal(e.level.value,'200%');
  assert.equal(lines.at(-1)[2][1][1]-lines.at(-1)[2][0][1],32);
  press(a.events,'s');press(a.events,'d');lines=a.tick(101);a.events.pagehide();
  const moved=storage.snapshot().state.player;
  assert.equal(moved.elevation,2);assert.ok(Math.abs(moved.u-3.5)<1e-8);assert.equal(moved.v,3);
  assert.equal(lines.at(-1)[2][1][1]-lines.at(-1)[2][0][1],32);
  const ground=screenOf(storage.snapshot().state.camera,moved.u,moved.v);
  assert.deepEqual(lines.at(-1)[2][1],ground);
  e.mapsBtn.onclick();press(a.events,' ');a.events.pagehide();
  assert.equal(storage.snapshot().state.player.elevation,2);
  e.mapList.children[1].children[0].onclick();lines=a.tick(102);
  assert.equal(storage.snapshot().state.player.elevation,undefined);
  assert.equal(lines.filter(s=>s[0]==='#2684ff').length,0);
});

test('terbang menembus batas dan portal tanpa Ghost, lalu J mendarat pada petak valid',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link],following:true,player:{u:5.4,v:3,facing:{x:1,y:1},elevation:3}}));
  const a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);press(a.events,'s');press(a.events,'d');a.tick(101);a.tick(201);
  a.events.keyup({key:'s',preventDefault(){}});a.events.keyup({key:'d',preventDefault(){}});a.events.pagehide();
  const outside=storage.snapshot();
  assert.equal(outside.state.mapId,'A');assert.ok(outside.state.player.u>6);
  assert.equal(outside.state.player.elevation,3);assert.equal(outside.state.ghost,false);
  assert.equal(a.sprites[0].alpha,1);assert.equal(a.hasTimer(240),false);
  const restored=loadApp(900,600,storage);restored.tick(1);
  restored.events.pagehide();assert.equal(storage.snapshot().state.player.u,outside.state.player.u);
  restored.elements.ghostBtn.onclick();restored.elements.ghostBtn.onclick();restored.tick(2);restored.events.pagehide();
  assert.equal(storage.snapshot().state.player.u,outside.state.player.u);
  press(restored.events,'j');assert.equal(restored.elements.jumpMode['aria-pressed'],'true');
  restored.tick(402);restored.events.pagehide();
  const ground=storage.snapshot().state;
  assert.equal(ground.player.elevation,undefined);assert.ok(ground.player.u<6);
  assert.equal(ground.mapId,'A');assert.equal(ground.ghost,false);assert.equal(restored.hasTimer(240),false);
});

test('hold Space naik mulus, lepas dibulatkan turun/naik, lalu J membatalkan kenaikan',()=>{
  const storage=memoryStorage(largeFollowFixture()),a=loadApp(900,600,storage);
  a.tick(1);press(a.events,' ');
  const height=(time)=>{
    const lines=a.tick(time),line=lines.find(s=>s[0]==='#2684ff');
    assert.deepEqual(a.sprites[0].center,[450,300]);
    return line?line[2][1][1]-line[2][0][1]:0;
  };
  assert.equal(height(81),4);press(a.events,' ',{repeat:true});
  assert.equal(height(161),8);assert.equal(height(201),10);
  a.events.keyup({key:' ',preventDefault(){}});
  const settling=height(251);assert.ok(settling>8&&settling<10);
  assert.equal(height(301),8);assert.equal(a.pending(),false);
  press(a.events,' ');assert.equal(height(551),20.5);
  a.events.keyup({key:' ',preventDefault(){}});
  assert.equal(height(651),24);assert.equal(a.pending(),false);
  a.events.pagehide();assert.equal(storage.snapshot().state.player.elevation,3);
  press(a.events,' ');assert.equal(height(691),26);
  press(a.events,'j');a.tick(1100);assert.equal(a.pending(),false);
  a.events.pagehide();assert.equal(storage.snapshot().state.player.elevation,undefined);
  assert.equal(storage.snapshot().state.jumpMode,true);assert.equal(a.elements.jumpMode['aria-pressed'],'true');
  a.events.keyup({key:' ',preventDefault(){}});press(a.events,'j');assert.equal(a.elements.jumpMode['aria-pressed'],'false');
});

test('Jump: lintasan parabola 16 piksel, 600 ms, kamera tidak ikut lompatan dan tanpa double jump',()=>{
  const storage=memoryStorage(fixture({following:true})),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);
  assert.equal(e.jumpMode.disabled,false);e.jumpMode.onclick();assert.equal(e.jumpMode['aria-pressed'],'true');
  press(a.events,' ');
  const base=a.tick(1)[0][2];
  const check=(time,height)=>{
    const lines=a.tick(time);
    assert.ok(Math.abs(a.sprites[0].center[1]-(300-height))<1e-7);
    assert.deepEqual(lines[0][2],base);
    const line=lines.find(s=>s[0]==='#2684ff');
    if(height===0)assert.equal(line,undefined);
    else assert.ok(Math.abs(line[2][1][1]-line[2][0][1]-height)<1e-7);
  };
  check(1,0);assert.ok(a.pending());
  check(151,12);press(a.events,' ',{repeat:true});press(a.events,' '); // tidak memulai lompatan baru saat terbang
  check(301,16);check(451,12);check(602,0);
  assert.equal(a.pending(),false);
  a.events.pagehide();assert.equal(storage.snapshot().state.jumpMode,true);
  assert.equal(storage.snapshot().state.player.elevation,undefined);
  const restored=loadApp(900,600,storage);restored.tick(1);
  assert.equal(restored.elements.jumpMode['aria-pressed'],'true');assert.equal(restored.pending(),false);
});

test('Jump dari elevasi inspeksi mendarat dengan gravitasi; nonaktifkan Jump untuk kembali menaikkan level',()=>{
  const project=fixture();project.state.player.elevation=2;
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);assert.deepEqual(a.sprites[0].center,[450,284]);
  press(a.events,'j');
  a.tick(151);
  assert.ok(Math.abs(a.sprites[0].center[1]-288)<1e-7); // jatuh 4 px dalam 150 ms
  e.jumpMode.onclick();a.tick(302);
  assert.deepEqual(a.sprites[0].center,[450,300]);assert.equal(a.pending(),false);
  a.events.keyup({key:' ',preventDefault(){}});press(a.events,' ');a.events.keyup({key:' ',preventDefault(){}});a.tick(403);
  assert.deepEqual(a.sprites[0].center,[450,292]);
  a.events.pagehide();assert.equal(storage.snapshot().state.player.elevation,1);
  assert.equal(storage.snapshot().state.jumpMode,undefined);
});

test('seluruh chord delapan arah WASD/panah + X + Space, di kedua mode dan urutan tombol',()=>{
  const directions=[['s',0,1],['sd',1,1],['d',1,0],['wd',1,-1],['w',0,-1],['wa',-1,-1],['a',-1,0],['sa',-1,1]];
  const arrows={w:'ArrowUp',a:'ArrowLeft',s:'ArrowDown',d:'ArrowRight'};
  for(const mode of [false,true])for(const useArrows of [false,true])for(const liftFirst of [false,true])for(const [dir,x,y] of directions){
    const project=fixture();project.state.jumpMode=mode;
    const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
    const codes=[...dir].map(k=>useArrows?arrows[k]:'Key'+k.toUpperCase());
    const chord=liftFirst?['Space','KeyX',...codes]:[...codes,'KeyX','Space'];
    for(const code of chord)press(a.events,'Unidentified',{code});
    const lines=a.tick(21),line=lines.find(s=>s[0]==='#2684ff');
    assert.ok(line&&line[2][1][1]>line[2][0][1],chord.join('+'));
    a.events.pagehide();const p=storage.snapshot().state.player;
    assert.ok(Math.abs(Math.hypot(p.u-3,p.v-3)-.6)<1e-7,chord.join('+'));
    assert.equal(Math.sign(p.u-p.v),x);assert.equal(Math.sign(p.u+p.v-6),y);
  }
});

test('pergantian arah saat Space ditahan: arah serong terbaru masuk sebelum tombol lama dilepas',()=>{
  for(const mode of [false,true])for(const arrow of [false,true]) {
    const project=fixture();project.state.jumpMode=mode;
    const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
    const codes=arrow?{w:'ArrowUp',a:'ArrowLeft',s:'ArrowDown',d:'ArrowRight'}:{w:'KeyW',a:'KeyA',s:'KeyS',d:'KeyD'};
    const down=code=>press(a.events,'Unidentified',{code});
    const up=code=>a.events.keyup({key:'Unidentified',code,preventDefault(){}});
    down('Space');down('KeyX');down(codes.d);
    let time=1,last={u:3,v:3};
    const verify=(x,y)=>{
      const lines=a.tick(time+=20);
      const lift=lines.find(s=>s[0]==='#2684ff');
      assert.ok(lift&&lift[2][1][1]>lift[2][0][1]);
      a.events.pagehide();const p=storage.snapshot().state.player;
      const du=p.u-last.u,dv=p.v-last.v;
      const sign=n=>Math.abs(n)<1e-7?0:Math.sign(n);
      assert.equal(sign(du-dv),x);assert.equal(sign(du+dv),y);
      assert.ok(Math.abs(Math.hypot(du,dv)-.6)<1e-7);
      last=p;
    };
    verify(1,0);
    down(codes.w);verify(1,-1);
    down(codes.a);verify(-1,-1); // D masih ditahan
    down(codes.s);verify(-1,1); // W masih ditahan
    up(codes.d);down(codes.d);verify(1,1);
    up(codes.s);verify(1,-1); // W yang masih ditahan kembali aktif
    up(codes.w);verify(1,0);
    up(codes.d);verify(-1,0); // A masih ditahan
    up(codes.a);up('KeyX');a.tick(time+=20);a.events.pagehide();
    assert.equal(storage.snapshot().state.player.u,last.u);
    assert.equal(storage.snapshot().state.player.v,last.v);
  }
});

test('tombol arah tambahan Q/E/V/B dan numpad tidak lagi menggerakkan karakter',()=>{
  const storage=memoryStorage(fixture()),a=loadApp(900,600,storage);a.tick(1);
  press(a.events,' ',{code:'Space'});
  for(const code of ['KeyQ','KeyE','KeyV','KeyB','Numpad1','Numpad2','Numpad3','Numpad4','Numpad6','Numpad7','Numpad8','Numpad9'])
    press(a.events,'Unidentified',{code});
  a.tick(101);a.events.pagehide();
  const p=storage.snapshot().state.player;
  assert.deepEqual([p.u,p.v],[3,3]);assert.equal(p.elevation,1);
});

test('Shift+P memanggil ikon Git pull hanya ketika tersedia; P biasa tetap editor portal',()=>{
  const a=loadApp(900,600,memoryStorage(fixture())),e=a.elements;a.tick(1);
  let pulls=0;e.gitPull.onclick=()=>pulls++;
  const shortcut=options=>press(a.events,'P',{code:'KeyP',shiftKey:true,...options});
  shortcut();assert.equal(pulls,0); // tombol tersembunyi saat HTML langsung
  e.gitPull.hidden=false;
  shortcut();assert.equal(pulls,1);assert.equal(e.portalTool['aria-pressed'],'false');
  shortcut({repeat:true});shortcut({altKey:true});shortcut({ctrlKey:true});assert.equal(pulls,1);
  e.gitPull.disabled=true;shortcut();assert.equal(pulls,1);
  e.gitPull.disabled=false;e.mapsBtn.onclick();shortcut();assert.equal(pulls,1);
  e.mapClose.onclick();press(a.events,'p',{code:'KeyP'});
  assert.equal(e.portalTool['aria-pressed'],'true');assert.equal(pulls,1);
});

test('Z alternatif mendukung sprint, pelepasan salah satu dari dua tombol angkat tidak menghentikan ascent',()=>{
  const storage=memoryStorage(fixture()),a=loadApp(900,600,storage);a.tick(1);
  for(const code of ['KeyW','KeyD','KeyX','KeyZ'])press(a.events,'Unidentified',{code});
  let lines=a.tick(81);assert.ok(lines.at(-1)[2][1][1]-lines.at(-1)[2][0][1]>0);
  press(a.events,'Unidentified',{code:'Space'});
  a.events.keyup({key:'Unidentified',code:'KeyZ',preventDefault(){}});
  lines=a.tick(161);assert.ok(Math.abs(lines.at(-1)[2][1][1]-lines.at(-1)[2][0][1]-8)<1e-7);
  for(const code of ['KeyW','KeyD','KeyX','Space'])a.events.keyup({key:'Unidentified',code,preventDefault(){}});
  a.tick(261);assert.equal(a.pending(),false);
  a.events.pagehide();assert.equal(storage.snapshot().state.player.elevation,1);
  press(a.events,'j');a.tick(500);press(a.events,'Unidentified',{code:'KeyZ'});a.tick(600);
  assert.ok(a.pending()); // Z juga memulai lompatan.
});

test('G, J, C, H, M dan tombol Ghost tidak mengosongkan sprint atau arah yang ditahan',()=>{
  const project=fixture(),map=[[0,0],[30,0],[30,30],[0,30]];
  project.maps[0].polygon=map;project.state.polygon=map;
  project.state.player={u:15,v:15,facing:{x:1,y:1}};
  project.state.camera.center=[15,15];
  const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
  for(const code of ['KeyS','KeyD','KeyX'])press(a.events,'Unidentified',{code});
  let time=21,expected=15.6;
  a.tick(time);a.events.pagehide();assert.ok(Math.abs(storage.snapshot().state.player.u-expected)<1e-7);
  for(const action of [()=>press(a.events,'g'),()=>a.elements.ghostBtn.onclick(),()=>press(a.events,'j'),()=>press(a.events,'c'),()=>press(a.events,'h'),()=>press(a.events,'m')]){
    action();time+=20;expected+=.6;a.tick(time);a.events.pagehide();
    assert.ok(Math.abs(storage.snapshot().state.player.u-expected)<1e-7);
    assert.equal(storage.snapshot().state.player.v,15);
  }
  assert.equal(storage.snapshot().state.ghost,false);
  assert.equal(storage.snapshot().state.jumpMode,true);
  press(a.events,' ');time+=20;expected+=.6;a.tick(time);a.events.pagehide();
  assert.ok(Math.abs(storage.snapshot().state.player.u-expected)<1e-7);
  assert.ok(a.pending());
});

test('capture, dialog daftar, graf dan pemulihan session menjaga map serta kamera',async()=>{
  const storage=memoryStorage();
  const {elements:e,tick,events,pending}=loadApp(900,600,storage);
  e.polygon.onclick();await uploadCharacter(e,pixelAsset);tick(1);
  press(events,'M',{shiftKey:true});
  const first=storage.snapshot().state.mapId;
  e.polygon.onclick();tick(2);e.saveMapBtn.onclick();
  const second=storage.snapshot().state.mapId;
  assert.notEqual(first,second);assert.equal(e.mapsCount.textContent,'2');
  press(events,'m',{altKey:true});
  assert.ok(e.graphDialog.open&&!e.mapDialog.open);
  assert.equal(e.graphSelect,undefined);
  assert.equal(e.graphDialog.open,true);
  assert.equal(storage.snapshot().state.mapId,second);
  e.graphClose.onclick();e.mapsBtn.onclick();
  e.mapList.children[1].children[0].onclick();
  assert.equal(e.graphDialog.open,false);
  assert.equal(storage.snapshot().state.mapId,first);
  assert.equal(storage.snapshot().state.cropped,true);
  e.follow.onclick();e.ghostBtn.onclick();events.pagehide();
  const saved=storage.snapshot();
  assert.ok(saved.state.following&&saved.state.ghost);assert.deepEqual(saved.character,pixelAsset);
  const restored=loadApp(900,600,storage);
  restored.tick(1);
  assert.equal(restored.elements.level.value,'100%');
  assert.equal(restored.elements.ghostBtn['aria-pressed'],'true');
  assert.equal(restored.elements.mapsCount.textContent,'2');
  assert.equal(restored.sprites[0].alpha,0.48);
  assert.ok(!restored.pending());
  press(restored.events,'?');
  assert.ok(restored.elements.shortcutDialog.open);
  restored.elements.shortcutClose.onclick();
  assert.ok(!restored.elements.shortcutDialog.open);
});

test('editor portal pilih dua ruas, berpindah peta, dan hapus pasangan melalui klik kanan',()=>{
  const storage=memoryStorage(fixture());
  const {elements:e,tick,events,miniFrames}=loadApp(900,600,storage);
  tick(1);e.portalTool.onclick();assert.equal(e.portalTool['aria-pressed'],'true');
  pointer(events,storage.snapshot().state.camera,6,3);
  assert.ok(!e.portalConfirm.hidden);
  e.portalConfirm.onclick();
  assert.ok(e.mapDialog.open);
  assert.equal(e.mapList.children.length,1);
  e.mapList.children[0].children[0].onclick(); // map B
  assert.equal(storage.snapshot().state.mapId,'B');
  assert.equal(e.portalTool['aria-pressed'],'true');
  pointer(events,storage.snapshot().state.camera,10,13);
  e.portalConfirm.onclick();
  const p=storage.snapshot();
  assert.equal(p.links.length,1);
  assert.deepEqual(p.links[0].a,{mapId:'A',segment:[6,2,6,5]});
  assert.deepEqual(p.links[0].b,{mapId:'B',segment:[10,12,10,15]});
  assert.equal(e.portalTool['aria-pressed'],'false');
  tick(20);
  assert.equal(miniFrames.at(-1).portals.length,6);
  const [clientX,clientY]=screenOf(p.state.camera,10,13);
  events.contextmenu({clientX,clientY,preventDefault(){}});
  assert.equal(storage.snapshot().links.length,0);
  tick(21);assert.equal(miniFrames.at(-1).portals.length,0);
});

test('portal fade out lalu fade in, dua tombol tetap ditahan dan kamera follow tetap 100%',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const project=fixture({links:[link],following:true,player:{u:5.4,v:3,facing:{x:1,y:1}}});
  project.state.followMode='bounded';
  const storage=memoryStorage(project);
  const {elements:e,tick,events,sprites,pending,hasTimer,fireTimer}=loadApp(900,600,storage);
  tick(1);press(events,'s');press(events,'d');tick(101);
  assert.equal(storage.snapshot().state.mapId,'A');
  assert.ok(hasTimer(240));
  assert.ok(e.portalFlash.classList.contains('fade-out'));
  events.pagehide();const contact=storage.snapshot().state.player;
  tick(341);events.pagehide();
  assert.deepEqual(storage.snapshot().state.player,contact); // tidak bergerak selama fade out
  fireTimer(240);
  const p=storage.snapshot();
  assert.equal(p.state.mapId,'B');
  assert.ok(p.state.player.u>10.375&&p.state.player.u<10.625);
  assert.equal(p.state.player.v,13);
  assert.ok(p.state.following);
  assert.equal(p.state.followMode,'bounded');
  assert.ok(e.portalFlash.classList.contains('fade-in'));
  assert.ok(!e.portalFlash.classList.contains('fade-out'));
  tick(357);tick(441);events.pagehide();
  assert.equal(e.level.value,'100%');
  const moved=storage.snapshot().state.player;
  const expected=screenOf({center:[13,13],zoom:1},moved.u,moved.v);
  assert.ok(Math.hypot(sprites[0].center[0]-expected[0],sprites[0].center[1]-expected[1])<1e-6);
  assert.ok(Math.abs(moved.u-p.state.player.u-0.5)<1e-6);
  assert.equal(moved.v,p.state.player.v);
  // Melepas S setelah keluar membuat D saja terbaca, tanpa menekan ulang D.
  events.keyup({key:'s',preventDefault(){}});
  tick(541);events.pagehide();
  const right=storage.snapshot().state.player;
  assert.ok(Math.abs(right.u-moved.u-0.5*Math.SQRT1_2)<1e-6);
  assert.ok(Math.abs(right.v-moved.v+0.5*Math.SQRT1_2)<1e-6);
  events.keyup({key:'d',preventDefault(){}});tick(557);
  assert.ok(!pending());
});

test('sprint X tetap melewati portal sempit saat sliding dan bertahan melintasi fade',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link],player:{u:5.625-1e-8,v:.7,facing:{x:0,y:1}}}));
  const a=loadApp(900,600,storage);
  a.tick(1);press(a.events,'x');press(a.events,'s');a.tick(101);
  assert.ok(a.hasTimer(240));assert.equal(storage.snapshot().state.mapId,'A');
  a.tick(341);a.fireTimer(240);
  assert.equal(storage.snapshot().state.mapId,'B');
  const spawn=storage.snapshot().state.player;
  a.tick(391);a.events.pagehide();
  const sprint=storage.snapshot().state.player;
  assert.ok(Math.abs(Math.hypot(sprint.u-spawn.u,sprint.v-spawn.v)-1.5)<1e-6);
  a.events.keyup({key:'x',preventDefault(){}});a.tick(491);a.events.pagehide();
  const normal=storage.snapshot().state.player;
  assert.ok(Math.abs(Math.hypot(normal.u-sprint.u,normal.v-sprint.v)-.5)<1e-6);
});

test('daftar map memakai ikon dan meminta persetujuan sebelum menghapus map dan portal terkait',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]})),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);e.mapsBtn.onclick();
  const row=e.mapList.children[1];
  assert.equal(row.children[1].title,'Ubah nama B');assert.equal(row.children[1].children.length,1);
  assert.equal(row.children[2].title,'Hapus B');assert.equal(row.children[2].children.length,1);
  row.children[2].onclick();
  assert.equal(e.mapDeleteDialog.open,true);assert.match(e.mapDeleteText.textContent,/B.*portal/);
  assert.equal(storage.snapshot().maps.length,2);assert.deepEqual(storage.snapshot().links,[link]);
  e.mapDeleteCancel.onclick();assert.equal(e.mapDeleteDialog.open,false);
  assert.equal(storage.snapshot().maps.length,2);
  row.children[2].onclick();e.mapDeleteConfirm.onclick();
  assert.equal(e.mapDeleteDialog.open,false);
  assert.equal(e.mapDialog.open,true);assert.equal(e.mapList.children.length,1);
  assert.deepEqual(storage.snapshot().maps.map(m=>m.id),['A']);
  assert.equal(storage.snapshot().links.length,0);assert.equal(storage.snapshot().state.mapId,'A');
});

test('nama map muncul singkat saat portal selesai, bukan saat restore atau fade keluar',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const project=fixture({links:[link],player:{u:5.4,v:3,facing:{x:1,y:1}}});
  project.maps[1].name='Desa Timur';
  const a=loadApp(900,600,memoryStorage(project)),e=a.elements;
  assert.equal(e.mapEntry.hidden,true);
  a.tick(1);press(a.events,'s');press(a.events,'d');a.tick(101);
  assert.equal(e.mapEntry.hidden,true);
  a.tick(341);a.fireTimer(240);
  assert.equal(e.mapEntry.hidden,false);assert.equal(e.mapEntry.textContent,'DESA TIMUR');
  assert.equal(e.notice.textContent,'');assert.ok(a.hasTimer(1800));
  a.fireTimer(1800);assert.equal(e.mapEntry.hidden,true);
});

test('nama map saat recall memakai ID tanpa rename, mengganti timer, dan tidak muncul saat pratinjau Alt+M',()=>{
  const project=fixture();project.maps[0].name='Kota Lama';
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);press(a.events,'m',{altKey:true});graphMap(a,storage,'B');
  assert.equal(e.mapEntry.hidden,true);e.graphClose.onclick();
  e.mapsBtn.onclick();e.mapList.children[1].children[0].onclick();
  assert.equal(e.mapEntry.textContent,'B');assert.equal(e.mapEntry.hidden,false);
  e.mapsBtn.onclick();e.mapList.children[0].children[0].onclick();
  assert.equal(e.mapEntry.textContent,'KOTA LAMA');assert.ok(a.hasTimer(1800));
  a.fireTimer(1800);assert.equal(e.mapEntry.hidden,true);assert.ok(!a.hasTimer(1800));
  e.mapsBtn.onclick();e.mapList.children[0].children[0].onclick();
  assert.equal(e.mapEntry.hidden,true);
});

test('ekspor proyek JSON, impor ulang, dan kegagalan impor tidak mengubah projek aktif',async()=>{
  const original=fixture();
  const storage=memoryStorage(original);
  const {elements:e,tick,events,downloads}=loadApp(900,600,storage);
  tick(1);press(events,'S',{shiftKey:true});
  assert.equal(downloads.length,1);
  const exported=JSON.parse(await downloads[0].text());
  assert.equal(exported.version,3);assert.deepEqual(exported.character,pixelAsset);
  const updated={...exported,character:{name:'Baru',palette:{x:'#abcdef'},rows:['x']}};
  e.mapsBtn.onclick();
  e.projectFile.files=[{text:async()=>JSON.stringify(updated)}];
  await e.projectFile.onchange();
  assert.equal(storage.snapshot().character.name,'Baru');
  tick(10);e.inspect.onclick();
  assert.equal(e.inspectName.textContent,'Baru');
  const unchanged=storage.snapshot();
  e.mapsBtn.onclick();
  e.projectFile.files=[{text:async()=>JSON.stringify({...updated,maps:[{id:'rusak',polygon:[[0,0],[1,1]]}]})}];
  await e.projectFile.onchange();
  assert.ok(e.mapDialog.open);
  assert.deepEqual(storage.snapshot(),unchanged);
  assert.match(e.notice.textContent,/Peta tidak valid/);
});

test('membatalkan dialog tujuan tidak menyimpan portal sementara atau mengubah mode potong',()=>{
  const storage=memoryStorage(fixture());
  const {elements:e,tick,events}=loadApp(900,600,storage);
  tick(1);
  e.portalTool.onclick();
  pointer(events,storage.snapshot().state.camera,6,3);
  e.portalConfirm.onclick();
  assert.ok(e.mapDialog.open);
  press(events,'Escape');
  e.mapClose.onclick();
  events.keyup({key:'Escape'});
  events.pagehide();
  assert.equal(storage.snapshot().links.length,0);
  assert.equal(storage.snapshot().state.mapId,'A');
  assert.ok(storage.snapshot().state.cropped);
  assert.equal(e.portalTool['aria-pressed'],'false');
});

test('Ghost di UI menembus tepi dan kembali pada posisi valid, shortcut tidak bergerak saat dialog terbuka',()=>{
  const storage=memoryStorage(fixture({player:{u:5.5,v:3,facing:{x:1,y:1}}}));
  const {elements:e,tick,events,sprites,pending}=loadApp(900,600,storage);
  tick(1);press(events,'g');press(events,'s');press(events,'d');
  tick(101);tick(201);events.pagehide();
  assert.ok(storage.snapshot().state.player.u>6);
  assert.equal(sprites[0].alpha,0.48);
  press(events,'g');tick(220);events.pagehide();
  assert.ok(storage.snapshot().state.player.u<6);
  assert.equal(sprites[0].alpha,1);
  e.mapsBtn.onclick();
  press(events,'d');
  if(pending())tick(230);
  assert.ok(e.mapDialog.open&&!pending());
});

test('portal berfungsi pada Ghost dan pulang arah sebaliknya setelah cooldown',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link],ghost:true,player:{u:5.6,v:3,facing:{x:1,y:1}}}));
  const {tick,events,fireTimer}=loadApp(900,600,storage);
  tick(1);press(events,'s');press(events,'d');tick(101);tick(341);fireTimer(240);
  assert.equal(storage.snapshot().state.mapId,'B');
  tick(357);
  // Muat ulang setelah transisi; cooldown dan tombol fisik memang tidak disimpan.
  const next=loadApp(900,600,storage);
  next.tick(1);press(next.events,'w');press(next.events,'a');next.tick(101);next.tick(341);next.fireTimer(240);
  assert.equal(storage.snapshot().state.mapId,'A');
  assert.equal(next.elements.ghostBtn['aria-pressed'],'true');
});

test('keyup di tengah fade dan reduced motion mempertahankan input yang benar',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const make=()=>memoryStorage(fixture({links:[link],player:{u:5.4,v:3,facing:{x:1,y:1}}}));
  const storage=make(),a=loadApp(900,600,storage);
  a.tick(1);press(a.events,'ArrowDown');press(a.events,'ArrowRight');a.tick(101);
  a.events.keyup({key:'ArrowDown',preventDefault(){}});
  a.tick(341);a.fireTimer(240);
  const spawn=storage.snapshot().state.player;
  a.tick(441);a.events.pagehide();
  const held=storage.snapshot().state.player;
  assert.ok(Math.abs(held.u-spawn.u-0.5*Math.SQRT1_2)<1e-6);
  assert.ok(Math.abs(held.v-spawn.v+0.5*Math.SQRT1_2)<1e-6);
  a.events.keyup({key:'ArrowRight',preventDefault(){}});a.tick(457);
  assert.ok(!a.pending());
  const reduced=make(),b=loadApp(900,600,reduced,{reducedMotion:true});
  b.tick(1);press(b.events,'s');press(b.events,'d');b.tick(101);
  assert.equal(reduced.snapshot().state.mapId,'B');
  assert.ok(!b.hasTimer(240));
  const start=reduced.snapshot().state.player;
  b.tick(201);b.events.pagehide();
  assert.ok(Math.abs(reduced.snapshot().state.player.u-start.u-0.5)<1e-6);
  assert.equal(reduced.snapshot().state.player.v,start.v);
});

test('buka dialog selama fade membatalkan transfer dan tidak menyisakan tombol macet',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link],player:{u:5.4,v:3,facing:{x:1,y:1}}}));
  const a=loadApp(900,600,storage);
  a.tick(1);press(a.events,'s');press(a.events,'d');a.tick(101);
  a.elements.mapsBtn.onclick();a.tick(341);a.fireTimer(240);a.tick(357);
  assert.equal(storage.snapshot().state.mapId,'A');
  assert.ok(a.elements.portalFlash.classList.contains('fade-in'));
  assert.ok(a.elements.mapDialog.open&&!a.pending());
  a.elements.mapClose.onclick();press(a.events,'w');a.tick(457);
  assert.ok(a.pending());
});

test('paket animasi v2 di aplikasi: satu piksel asli, timer idle hemat, run, pose belakang dan inspeksi frame',async()=>{
  const pack=require('../test-support/animation-fixture.cjs');
  const storage=memoryStorage({...fixture({following:true}),character:pack});
  const {elements:e,tick,events,sprites,pending,hasTimer,fireTimer}=loadApp(900,600,storage);
  tick(1);
  assert.deepEqual(sprites[0].args.slice(1),[-1,-3,2,3]);
  assert.ok(hasTimer(500)&&!pending());
  fireTimer(500);assert.ok(pending());
  tick(501);
  assert.deepEqual(sprites[0].args.slice(1),[-1,-3,3,3]);
  assert.ok(hasTimer(300)&&!pending());
  press(events,'a');tick(601);
  assert.ok(sprites[0].flip&&pending());
  assert.deepEqual(sprites[0].args.slice(1),[-2.5,-2,5,2]);
  tick(711);
  assert.deepEqual(sprites[0].args.slice(1),[-2.5,-2,6,2]);
  events.keyup({key:'a',preventDefault(){}});
  press(events,'w');tick(811);
  assert.ok(sprites[0].flip);
  assert.deepEqual(sprites[0].args.slice(1),[-3.5,-2,7,2]);
  events.keyup({key:'w',preventDefault(){}});
  tick(820);
  assert.ok(sprites[0].flip&&!pending());
  assert.deepEqual(sprites[0].args.slice(1),[-2,-1,4,1]);
  assert.ok(!hasTimer(200)&&!hasTimer(500));
  e.inspect.onclick();
  assert.equal(e.inspectFrameSummary.textContent,'8 frame · 3 animasi');
  assert.equal(e.inspectFrame.children.length,8);
  e.inspectFrame.value='awayB';e.inspectFrame.onchange();
  assert.equal(e.inspectDimensions.textContent,'8 × 2 px');
  assert.equal(e.inspectAnchor.textContent,'3.5, 2');
  events.pagehide();
  assert.deepEqual(storage.snapshot().character,pack);
  assert.equal(storage.snapshot().state.player.side,-1);
  // Broken v2 must preserve the active asset.
  await uploadCharacter(e,{...pack,directionMap:{}});
  assert.match(e.notice.textContent,/delapan arah/);
  assert.equal(e.inspectDimensions.textContent,'8 × 2 px');
});

test('minimap otomatis menampilkan siluet, frame dan panah karakter bawaan setelah map dibuat',()=>{
  const {elements:e,tick,miniFrames,pending}=loadApp();
  tick(0);assert.ok(e.minimap.hidden);assert.equal(miniFrames.length,0);
  e.polygon.onclick();tick(1);
  assert.equal(e.minimap.hidden,false);
  const first=miniFrames.at(-1);
  assert.equal(first.fills.length,2);
  assert.equal(first.frame.width,1);
  assert.ok(!pending());
  e.cut.onclick();tick(2);
  assert.equal(e.minimap.hidden,false);
  assert.ok(!pending());
});

test('minimap lock pada map, frame berubah sesuai pan/zoom/follow dan panah ikut arah karakter',()=>{
  const p=fixture({player:{u:20,v:20,facing:{x:0,y:1}}});
  p.maps[0].polygon=p.state.polygon=[[0,0],[40,0],[40,40],[0,40]];
  p.state.camera.center=[20,20];p.state.cropped=false;
  const {elements:e,tick,events,miniFrames,pending}=loadApp(900,600,memoryStorage(p));
  tick(1);
  const initial=miniFrames.at(-1);
  assert.equal(initial.fills.length,2);
  assert.equal(initial.frame.width,1);
  const miniCount=miniFrames.length;
  e.animate.onclick();tick(2);tick(3);
  assert.equal(miniFrames.length,miniCount); // pulse main grid tidak memicu redraw mini
  e.animate.onclick();tick(4);assert.ok(!pending());
  e.in.onclick();tick(5);
  const zoomed=miniFrames.at(-1);
  assert.deepEqual(zoomed.fills,initial.fills);
  assert.ok(zoomed.frame.rect[2]<initial.frame.rect[2]);
  const mouse={pointerType:'mouse',pointerId:1,isPrimary:true,button:1,timeStamp:6,clientX:400,clientY:300,preventDefault(){}};
  e.kanvas.onpointerdown(mouse);
  e.kanvas.onpointermove({...mouse,buttons:4,clientX:450});
  e.kanvas.onpointerup({...mouse,clientX:450,timeStamp:7});
  tick(8);
  const panned=miniFrames.at(-1);
  assert.deepEqual(panned.fills,initial.fills);
  assert.ok(panned.frame.rect[0]<zoomed.frame.rect[0]);
  e.follow.onclick();tick(10);
  const focused=miniFrames.at(-1);
  press(events,'d');tick(110);
  const moved=miniFrames.at(-1);
  assert.deepEqual(moved.fills[0],initial.fills[0]);
  assert.notDeepEqual(moved.fills[1].points,focused.fills[1].points);
  assert.notDeepEqual(moved.frame.rect,focused.frame.rect);
  const arrow=moved.fills[1].points;
  assert.ok(arrow[0][0]>arrow[1][0]&&arrow[0][0]>arrow[3][0]); // arah timur
  events.keyup({key:'d',preventDefault(){}});tick(120);
  assert.ok(!pending());
});

test('tiga ikon layer minimap independen, portal enam strip 2px, preferensi tersimpan di sesi',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]}));
  const {elements:e,tick,miniFrames,sprites,events,pending}=loadApp(900,600,storage);
  tick(1);
  assert.equal(e.minimapPanel.hidden,false);
  for(const id of ['miniFrame','miniCharacter','miniPortals'])assert.equal(e[id]['aria-pressed'],'true');
  const initial=miniFrames.at(-1);
  assert.equal(initial.frame.width,1);assert.equal(initial.fills.length,2);
  assert.equal(initial.portals.length,6);
  assert.ok(initial.portals.every(p=>p.width===2));
  assert.deepEqual(initial.portals.map(p=>p.style),['#2684ff','#f4f7fa','#2684ff','#f4f7fa','#2684ff','#f4f7fa']);
  e.miniFrame.onclick();tick(2);
  assert.equal(miniFrames.at(-1).frame,null);
  assert.equal(miniFrames.at(-1).fills.length,2);assert.equal(miniFrames.at(-1).portals.length,6);
  e.miniCharacter.onclick();tick(3);
  assert.equal(miniFrames.at(-1).fills.length,1);assert.equal(sprites.length,1);
  e.miniPortals.onclick();tick(4);
  assert.equal(miniFrames.at(-1).portals.length,0);
  assert.ok(!pending());
  events.pagehide();
  assert.deepEqual(storage.snapshot().links,[link]);
  assert.deepEqual(storage.snapshot().state.minimap,{frame:false,character:false,portals:false});
  const restored=loadApp(900,600,storage);restored.tick(10);
  for(const id of ['miniFrame','miniCharacter','miniPortals'])assert.equal(restored.elements[id]['aria-pressed'],'false');
  assert.equal(restored.miniFrames.at(-1).frame,null);
  assert.equal(restored.miniFrames.at(-1).fills.length,1);
  assert.equal(restored.miniFrames.at(-1).portals.length,0);
  restored.elements.miniPortals.onclick();restored.tick(11);
  assert.equal(restored.miniFrames.at(-1).portals.length,6);
  assert.equal(restored.miniFrames.at(-1).frame,null);
  assert.equal(restored.miniFrames.at(-1).fills.length,1);
  restored.elements.miniFrame.onclick();restored.elements.miniCharacter.onclick();restored.tick(12);
  assert.equal(restored.miniFrames.at(-1).frame.width,1);
  assert.equal(restored.miniFrames.at(-1).fills.length,2);
  restored.elements.follow.onclick();restored.elements.ghostBtn.onclick();restored.tick(13);
  assert.equal(restored.elements.follow['aria-pressed'],'true');
  assert.equal(restored.elements.ghostBtn['aria-pressed'],'true');
  assert.equal(restored.sprites[0].alpha,0.48);
});

test('M menyembunyikan seluruh minimap tanpa menghentikan gerakan, saat ditampilkan lagi mengikuti posisi terbaru',()=>{
  const storage=memoryStorage(fixture());
  const {elements:e,tick,events,miniFrames,sprites}=loadApp(900,600,storage);
  tick(1);
  assert.equal(e.minimap.width,330);
  assert.equal(e.minimap.height,240);
  const initial=miniFrames.at(-1),count=miniFrames.length;
  press(events,'d');tick(101);
  press(events,'m');
  assert.equal(e.minimapPanel.hidden,true);
  assert.equal(e.minimap.hidden,true);
  assert.equal(e.mapDialog.open,false);
  const hiddenCount=miniFrames.length;
  tick(201);events.pagehide();
  assert.equal(miniFrames.length,hiddenCount);
  assert.ok(storage.snapshot().state.player.u>3);
  assert.ok(storage.snapshot().state.player.v<3);
  assert.equal(sprites.length,1);
  assert.equal(storage.snapshot().state.minimapVisible,false);
  events.keyup({key:'d',preventDefault(){}});
  const restored=loadApp(900,600,storage);restored.tick(1);
  assert.equal(restored.elements.minimapPanel.hidden,true);
  assert.equal(restored.miniFrames.length,0);
  press(restored.events,'m');restored.tick(2);
  assert.equal(restored.elements.minimapPanel.hidden,false);
  assert.equal(restored.elements.minimap.hidden,false);
  assert.notDeepEqual(restored.miniFrames.at(-1).fills[1].points,initial.fills[1].points);
  assert.equal(restored.miniFrames.at(-1).frame.width,1);
  restored.events.pagehide();
  assert.equal(storage.snapshot().state.minimapVisible,true);
  restored.elements.mapsBtn.onclick();
  assert.equal(restored.elements.mapDialog.open,true);
  assert.ok(count>=1);
});

test('graf spasial terpisah, garis portal enam strip, pan/zoom dan pilihan map',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]}));
  const a=loadApp(900,600,storage);
  const {elements:e,events,graphFrames}=a;a.tick(1);
  e.mapsBtn.onclick();assert.equal(e.mapDialog.open,true);
  e.mapGraphBtn.onclick();assert.equal(e.mapDialog.open,false);assert.equal(e.graphDialog.open,true);
  assert.equal(storage.snapshot().links.length,1);
  const before=graphFrames.at(-1);
  const stripes=before.strokes.filter(s=>s.width===2);
  assert.equal(stripes.length,12);
  assert.deepEqual(stripes.map(s=>s.style),Array.from({length:12},(_,i)=>i%2?'#f4f7fa':'#2684ff'));
  const wire=before.strokes.filter(s=>s.style==='#579de3b3');
  assert.equal(wire.length,1);
  for(let i=1;i<wire[0].points.length;i++) {
    const a=wire[0].points[i-1],b=wire[0].points[i];
    if(wire[0].points.length>2)assert.ok(Math.abs(Math.abs(b[0]-a[0])-2*Math.abs(b[1]-a[1]))<1e-6);
  }
  const first=before.fills[0].points;
  e.graphZoomIn.onclick();
  assert.notDeepEqual(graphFrames.at(-1).fills[0].points,first);
  e.graphFit.onclick();
  assert.deepEqual(graphFrames.at(-1).fills[0].points,first);
  const p={button:1,pointerId:1,clientX:120,clientY:120,preventDefault(){}};
  e.graphCanvas.listeners.pointerdown(p);e.graphCanvas.listeners.pointermove({...p,clientX:140,clientY:135});
  e.graphCanvas.listeners.pointerup({...p,clientX:140,clientY:135});
  assert.deepEqual(graphFrames.at(-1).fills[0].points,first.map(([x,y])=>[x+20,y+15]));
  assert.equal(storage.snapshot().state.mapId,'A');
  press(events,'w');assert.ok(!a.pending());
  e.graphFit.onclick();
  // Clicking another map only selects, never recalls it.
  const other=graphFrames.at(-1).fills[1].points;
  const center=other.reduce(([x,y],[u,v])=>[x+u/other.length,y+v/other.length],[0,0]);
  const click={...p,button:0,clientX:center[0],clientY:center[1]};
  e.graphCanvas.listeners.pointerdown(click);e.graphCanvas.listeners.pointerup(click);
  assert.equal(e.graphDialog.open,true);assert.equal(e.graphMapActions.hidden,false);e.graphRename.onclick();assert.equal(e.graphMapId.textContent,'ID: B');assert.equal(storage.snapshot().state.mapId,'A');
});

test('graf kosong bisa ditutup tanpa membuka daftar atau mengubah dunia',()=>{
  const a=loadApp();a.tick(0);press(a.events,'m',{altKey:true});
  assert.ok(a.elements.graphDialog.open&&!a.elements.mapDialog.open);
  assert.match(a.elements.graphHint.textContent,/Belum ada/);
  assert.equal(a.elements.graphMapActions.hidden,true);assert.equal(a.elements.graphConnect.disabled,true);
  a.elements.graphFit.onclick();a.elements.graphClose.onclick();
  assert.equal(a.elements.graphDialog.open,false);
});

test('Alt+M: pilih ruas, atur lebar, klik map tujuan, simpan portal tanpa pindah map',()=>{
  const storage=memoryStorage(fixture()),a=loadApp(900,600,storage);
  const {elements:e,events,graphFrames}=a;a.tick(1);
  const before=storage.snapshot().state;
  press(events,'m',{altKey:true});
  const clickAt=([clientX,clientY])=>{
    const p={button:0,pointerId:1,clientX,clientY,preventDefault(){}};
    e.graphCanvas.listeners.pointerdown(p);e.graphCanvas.listeners.pointerup(p);
  };
  const center=points=>points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]);
  const [from,to]=graphFrames.at(-1).fills.map(f=>f.points);
  const midpoint=center([from[1],from[2]]);
  e.graphCanvas.listeners.pointermove({clientX:midpoint[0],clientY:midpoint[1]});
  assert.ok(graphFrames.at(-1).strokes.some(s=>s.width===3));
  clickAt(midpoint);
  assert.equal(e.graphEditActions.hidden,false);assert.equal(e.graphConnect.disabled,true);
  e.graphWidth.value='3';e.graphWidth.oninput();
  clickAt(center(to));
  assert.equal(e.graphConnect.disabled,false);
  assert.equal(storage.snapshot().links.length,0);
  const preview=graphFrames.at(-1).strokes.find(s=>s.style==='#fbbf72'&&s.width===1.5);
  assert.ok(preview);
  e.graphConnect.onclick();
  const saved=storage.snapshot();
  assert.equal(saved.links.length,1);
  const link=saved.links[0];
  assert.equal(link.a.mapId,'A');assert.equal(link.b.mapId,'B');
  for(const endpoint of [link.a,link.b])assert.equal(Math.hypot(endpoint.segment[2]-endpoint.segment[0],endpoint.segment[3]-endpoint.segment[1]),3);
  assert.equal(saved.state.mapId,'A');assert.deepEqual(saved.state.player,before.player);
  assert.deepEqual(saved.state.camera,before.camera);
  assert.equal(e.graphDialog.open,true);assert.equal(storage.snapshot().links.length,1);
  assert.equal(e.graphEditActions.hidden,true);
  e.graphClose.onclick();a.tick(2);
  assert.equal(a.miniFrames.at(-1).portals.length,6);
});

test('batal membuat portal dari graf tidak menyimpan pasangan',()=>{
  const storage=memoryStorage(fixture()),a=loadApp(900,600,storage);a.tick(1);
  press(a.events,'m',{altKey:true});
  const [p,q]=a.graphFrames.at(-1).fills[0].points;
  const evt={button:0,pointerId:1,clientX:(p[0]+q[0])/2,clientY:(p[1]+q[1])/2,preventDefault(){}};
  a.elements.graphCanvas.listeners.pointerdown(evt);a.elements.graphCanvas.listeners.pointerup(evt);
  assert.equal(a.elements.graphEditActions.hidden,false);
  graphMap(a,storage,'B');
  assert.equal(a.elements.graphConnect.disabled,false);
  a.elements.graphCancel.onclick();
  assert.equal(a.elements.graphEditActions.hidden,true);
  assert.equal(storage.snapshot().links.length,0);
});

test('Alt+M: pilih kabel portal, edit lebar/posisi, pertahankan ID dan hapus dua arah',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]})),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events,graphFrames}=a,before=storage.snapshot().state;
  press(events,'m',{altKey:true});
  const wire=graphFrames.at(-1).strokes.find(s=>s.style==='#579de3b3');
  const [p,q]=wire.points,click={button:0,pointerId:1,clientX:(p[0]+q[0])/2,clientY:(p[1]+q[1])/2,preventDefault(){}};
  e.graphCanvas.listeners.pointermove(click);
  assert.ok(graphFrames.at(-1).strokes.some(s=>s.style==='#fbbf72'&&s.width===2.5));
  e.graphCanvas.listeners.pointerdown(click);e.graphCanvas.listeners.pointerup(click);
  assert.match(e.graphHint.textContent,/PRT-1/);assert.equal(e.graphLinkActions.hidden,false);
  e.graphEditLink.onclick();assert.equal(e.graphEditActions.hidden,false);
  assert.equal(e.graphConnect.title,'Simpan perubahan');
  e.graphWidth.value='4';e.graphWidth.oninput();
  assert.equal(e.graphConnect.disabled,false);assert.deepEqual(storage.snapshot().links,[link]);
  // Move source to another side of A without clearing target.
  const face=graphFrames.at(-1).fills[0].points;
  const edge={...click,clientX:(face[0][0]+face[1][0])/2,clientY:(face[0][1]+face[1][1])/2};
  e.graphCanvas.listeners.pointerdown(edge);e.graphCanvas.listeners.pointerup(edge);
  assert.equal(e.graphConnect.disabled,false);
  e.graphConnect.onclick();
  const snapshot=storage.snapshot(),edited=snapshot.links[0];
  assert.equal(snapshot.links.length,1);assert.equal(edited.id,'PRT-1');assert.notDeepEqual(edited.a.segment,link.a.segment);
  assert.equal(edited.a.segment[1],0);assert.equal(edited.a.segment[3],0);
  for(const endpoint of [edited.a,edited.b])assert.equal(Math.hypot(endpoint.segment[2]-endpoint.segment[0],endpoint.segment[3]-endpoint.segment[1]),4);
  assert.deepEqual(snapshot.state.camera,before.camera);assert.deepEqual(snapshot.state.player,before.player);
  assert.equal(e.graphDialog.open,true);
  graphLink(a);e.graphDeleteLink.onclick();
  assert.equal(storage.snapshot().links.length,1);
  assert.equal(e.graphDeleteLink.title,'Konfirmasi hapus');
  e.graphDeselectLink.onclick();assert.equal(storage.snapshot().links.length,1);
  graphLink(a);e.graphDeleteLink.onclick();e.graphDeleteLink.onclick();
  assert.equal(storage.snapshot().links.length,0);
  assert.equal(storage.snapshot().state.mapId,'A');
  e.graphClose.onclick();a.tick(2);
  assert.equal(a.miniFrames.at(-1).portals.length,0);
});

test('Alt+M: batal edit dan simpan tanpa perubahan menjaga kedua lebar portal impor',()=>{
  const link={id:'PRT-X',a:{mapId:'A',segment:[6,1.5,6,3]},b:{mapId:'B',segment:[10,11,10,15]}};
  const storage=memoryStorage(fixture({links:[link]})),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events}=a;press(events,'m',{altKey:true});
  const select=()=>{graphLink(a);e.graphEditLink.onclick();};
  select();assert.equal(e.graphWidth.value,'1.5');e.graphWidth.value='3';e.graphWidth.oninput();
  e.graphCancel.onclick();assert.deepEqual(storage.snapshot().links,[link]);
  select();e.graphConnect.onclick();assert.deepEqual(storage.snapshot().links,[link]);
});

test('editor graf dapat mengganti map tujuan tanpa memindahkan karakter',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const project=fixture({links:[link]});project.maps.push({id:'C',polygon:rect(20,20)});
  const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events}=a;press(events,'m',{altKey:true});
  graphLink(a);e.graphEditLink.onclick();
  graphMap(a,storage,'C');
  assert.equal(e.graphConnect.disabled,false);assert.deepEqual(storage.snapshot().links,[link]);
  e.graphConnect.onclick();const updated=storage.snapshot();
  assert.equal(updated.links.length,1);assert.equal(updated.links[0].id,link.id);
  assert.deepEqual(updated.links[0].a,link.a);assert.equal(updated.links[0].b.mapId,'C');
  assert.equal(updated.state.mapId,'A');assert.equal(e.graphDialog.open,true);
});

test('drag Alt+M: overlap tinggal sebagai draft, close reset, posisi bebas baru disimpan',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]})),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events,graphFrames}=a,before=storage.snapshot().state;
  press(events,'m',{altKey:true});assert.equal(graphFrames.at(-1).blocks.length,0);
  assert.ok(graphFrames.at(-1).strokes.some(s=>s.style==='#929ca31a'));
  const initial=storage.snapshot().graphPositions,first=graphFrames.at(-1).fills.slice(0,2).map(f=>f.points);
  assert.equal(initial.length,2);
  const center=points=>points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]);
  const poly=id=>first[initial.findIndex(p=>p.mapId===id)];
  function drag(from,to,button=0,cancel=false){
    const p={button,pointerId:1,clientX:from[0],clientY:from[1],preventDefault(){}};
    e.graphCanvas.listeners.pointerdown(p);
    const q={...p,clientX:to[0],clientY:to[1]};
    e.graphCanvas.listeners.pointermove(q);
    e.graphCanvas.listeners[cancel?'pointercancel':'pointerup'](q);
  }
  const as=initial.find(s=>s.mapId==='A'),baseWire=graphFrames.at(-1).strokes.find(s=>s.style==='#579de3b3').points;
  const start=center(poly('A')),other=center(poly('B'));
  const assertDraft=()=>{
    const frame=graphFrames.at(-1);
    // Two footprints remain in the same spot after release, both red.
    assert.deepEqual(frame.fills[0].points,frame.fills[1].points);
    assert.equal(frame.strokes.filter(s=>s.style==='#e28c87').length,2);
    assert.match(e.graphHint.textContent,/belum disimpan/);
    events.pagehide();assert.deepEqual(storage.snapshot().graphPositions,initial);
  };
  drag(start,other);assertDraft();
  // Rename refresh and saving a session do not clear the temporary layout
  // or accidentally persist any of its invalid positions.
  e.graphRename.onclick();e.graphName.value='Desa A';e.graphRenameSave.onclick();assertDraft();
  e.graphClose.onclick();press(events,'m',{altKey:true});
  assert.deepEqual(graphFrames.at(-1).fills.slice(0,2).map(f=>f.points),first);
  assert.equal(graphFrames.at(-1).strokes.filter(s=>s.style==='#e28c87').length,0);
  assert.deepEqual(storage.snapshot().graphPositions,initial);
  drag(start,other);assertDraft();
  const pts=poly('A'),scale=(pts[1][0]-pts[0][0])/6;
  const target=[start[0]+(-17.3-8.1)*scale,start[1]+(-17.3+8.1)*scale/2];
  drag(other,target,0,true);assertDraft();
  // Move the topmost, selected overlapping map again. No auto-fit.
  drag(other,target);
  const moved=storage.snapshot().graphPositions;
  assert.deepEqual(moved.find(s=>s.mapId==='A'),{mapId:'A',u:as.u-17,v:as.v+8});
  assert.deepEqual(moved.find(s=>s.mapId==='B'),initial.find(s=>s.mapId==='B'));
  assert.notDeepEqual(graphFrames.at(-1).strokes.find(s=>s.style==='#579de3b3').points,baseWire);
  assert.deepEqual(storage.snapshot().links,[link]);assert.deepEqual(storage.snapshot().state,before);
  assert.equal(graphFrames.at(-1).strokes.filter(s=>s.style==='#e28c87').length,0);
  drag([120,120],[150,140],1);assert.deepEqual(storage.snapshot().graphPositions,moved);
  e.graphClose.onclick();events.pagehide();
  const restored=loadApp(900,600,storage);restored.tick(1);press(restored.events,'m',{altKey:true});
  assert.deepEqual(storage.snapshot().graphPositions,moved);
  assert.deepEqual(storage.snapshot().links,[link]);assert.equal(storage.snapshot().state.mapId,'A');
});

test('Alt+M: portal default tiga, tujuan sempit turun ke dua, ruas satu dapat dipilih',()=>{
  const project=fixture();project.maps[1].polygon=[[10,10],[11,10],[11,12],[10,12]];
  const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events,graphFrames}=a;
  press(events,'m',{altKey:true});
  const [from,to]=graphFrames.at(-1).fills.map(f=>f.points);
  const midpoint=(p,q)=>p.map((v,i)=>(v+q[i])/2);
  graphClick(a,midpoint(from[1],from[2]));
  assert.equal(e.graphWidth.value,'3');
  graphMap(a,storage,'B');assert.equal(e.graphWidth.value,'2');assert.equal(e.graphConnect.disabled,false);
  e.graphCancel.onclick();
  graphClick(a,midpoint(to[0],to[1]));
  assert.equal(e.graphWidth.value,'1');
  graphMap(a,storage,'A');assert.equal(e.graphConnect.disabled,false);e.graphConnect.onclick();
  const link=storage.snapshot().links[0],width=s=>Math.hypot(s[2]-s[0],s[3]-s[1]);
  assert.equal(width(link.a.segment),1);assert.equal(width(link.b.segment),1);
});

test('editor portal gameplay tetap memilih tiga pada ruas panjang dan satu pada ruas pendek',()=>{
  const project=fixture();project.maps[1].polygon=[[10,10],[11,10],[11,12],[10,12]];
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;a.tick(1);
  e.portalTool.onclick();pointer(a.events,storage.snapshot().state.camera,6,3);
  assert.match(e.portalHintText.textContent,/Ruas 3 petak/);e.portalConfirm.onclick();
  e.mapList.children[0].children[0].onclick();
  pointer(a.events,storage.snapshot().state.camera,10.5,10);
  assert.match(e.portalHintText.textContent,/Ruas 1 petak/);assert.equal(e.portalConfirm.disabled,false);
  e.portalConfirm.onclick();
  const link=storage.snapshot().links[0],width=s=>Math.hypot(s[2]-s[0],s[3]-s[1]);
  assert.equal(width(link.a.segment),3);assert.equal(width(link.b.segment),1);
});

test('nama map di Alt+M dan daftar tersimpan, ID/portal/slot tetap sama',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const storage=memoryStorage(fixture({links:[link]})),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events,graphFrames}=a;press(events,'m',{altKey:true});
  const before=storage.snapshot();
  assert.equal(e.graphNameEditor.hidden,true);e.graphRename.onclick();
  assert.equal(e.graphMapId.textContent,'ID: A');
  assert.ok(graphFrames.at(-1).labels.some(l=>l.text==='A'));
  e.graphName.value='Desa Timur';e.graphRenameSave.onclick();
  const renamed=storage.snapshot();
  assert.equal(renamed.maps.find(m=>m.id==='A').name,'Desa Timur');
  assert.deepEqual(renamed.graphPositions,before.graphPositions);assert.deepEqual(renamed.links,before.links);
  assert.deepEqual(renamed.state,before.state);
  assert.ok(graphFrames.at(-1).labels.some(l=>l.text==='A'));
  assert.ok(graphFrames.at(-1).labels.some(l=>l.text==='Desa Timur'));
  assert.equal(e.graphNameEditor.hidden,true);
  graphLink(a);assert.match(e.graphHint.textContent,/Desa Timur/);e.graphDeselectLink.onclick();
  graphMap(a,storage,'B');e.graphRename.onclick();e.graphName.value='Pasar';e.graphRenameSave.onclick();
  e.graphClose.onclick();e.mapsBtn.onclick();
  const row=e.mapList.children[0];assert.equal(row.children[0].children[1].children[0].textContent,'Desa Timur');
  row.children[1].onclick();
  const editor=e.mapList.children[0].children.at(-1);
  editor.children[0].value='Desa Baru';editor.children[1].onclick();
  assert.equal(storage.snapshot().maps.find(m=>m.id==='A').name,'Desa Baru');
  assert.equal(storage.snapshot().maps.find(m=>m.id==='B').name,'Pasar');
  assert.deepEqual(storage.snapshot().links,[link]);
});

test('zoom dan pan graf dipertahankan saat editor portal mengubah ukuran canvas dan saat simpan',()=>{
  const storage=memoryStorage(fixture()),a=loadApp(900,600,storage);a.tick(1);
  const {elements:e,events,graphFrames}=a;press(events,'m',{altKey:true});
  e.graphZoomIn.onclick();e.graphZoomIn.onclick();
  const original=graphFrames.at(-1).fills[0].points;
  const [p,q]=original,evt={button:0,pointerId:1,clientX:(p[0]+q[0])/2,clientY:(p[1]+q[1])/2,preventDefault(){}};
  e.graphCanvas.listeners.pointerdown(evt);e.graphCanvas.listeners.pointerup(evt);
  assert.equal(e.graphEditActions.hidden,false);
  a.resizeGraph(855,470);
  const shifted=graphFrames.at(-1).fills[0].points;
  assert.deepEqual(shifted,original.map(([x,y])=>[x,y-20]));
  graphMap(a,storage,'B');assert.equal(e.graphConnect.disabled,false);
  e.graphConnect.onclick();
  assert.deepEqual(graphFrames.at(-1).fills[0].points,shifted);
  a.resizeGraph(855,510);
  assert.deepEqual(graphFrames.at(-1).fills[0].points,original);
  assert.equal(storage.snapshot().links.length,1);
});

test('beberapa perpindahan draft disimpan bersama hanya setelah overlap terakhir selesai',()=>{
  const project=fixture();
  project.maps.push({id:'C',polygon:rect(20,20)});
  project.graphPositions=[{mapId:'A',u:0,v:0},{mapId:'B',u:4,v:-10},{mapId:'C',u:8,v:-20}];
  const storage=memoryStorage(project),a=loadApp(900,600,storage);a.tick(1);
  press(a.events,'m',{altKey:true});
  const e=a.elements,center=points=>points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]);
  const polys=a.graphFrames.at(-1).fills.map(f=>f.points),[A,B,C]=polys.map(center);
  const scale=(polys[0][1][0]-polys[0][0][0])/6;
  const move=(p,u,v)=>[p[0]+(u-v)*scale,p[1]+(u+v)*scale/2];
  function drag(from,to){
    const p={button:0,pointerId:1,clientX:from[0],clientY:from[1],preventDefault(){}};
    e.graphCanvas.listeners.pointerdown(p);
    const q={...p,clientX:to[0],clientY:to[1]};
    e.graphCanvas.listeners.pointermove(q);e.graphCanvas.listeners.pointerup(q);
  }
  drag(A,B);drag(C,move(C,0,9));
  assert.deepEqual(storage.snapshot().graphPositions,project.graphPositions);
  // A is drawn above B until another map is selected; after C is
  // selected, map B is uppermost in the original order.
  drag(B,move(B,0,-10));
  const saved=storage.snapshot().graphPositions;
  assert.equal(saved.length,3);
  assert.deepEqual(saved.find(p=>p.mapId==='C'),{mapId:'C',u:8,v:-11});
  assert.notDeepEqual(saved,project.graphPositions);
  assert.doesNotMatch(e.graphHint.textContent,/belum disimpan/);
  e.graphClose.onclick();a.events.pagehide();assert.deepEqual(storage.snapshot().graphPositions,saved);
});


test('karakter bawaan muncul setelah map dibuat, mengikuti zoom/cut dengan frame manekin 22x41 yang dicache',()=>{
  const a=loadApp();a.tick(1);assert.equal(a.sprites.length,0);
  a.elements.polygon.onclick();a.tick(2);
  assert.equal(a.sprites.length,1);
  const sprite=a.sprites[0],image=sprite.args[0],zoom=Number(a.elements.level.value.replace('%',''))/100;
  assert.equal(image.width,22);assert.equal(image.height,41);assert.equal(image.pixels.length,616);
  assert.equal(sprite.smooth,false);assert.equal(sprite.alpha,1);
  assert.ok(Math.abs(sprite.args[2]+41*zoom)<1);
  assert.ok(Math.abs(sprite.args[4]-41*zoom)<1);
  a.elements.cut.onclick();a.tick(3);assert.equal(a.sprites[0].args[0],image);
  a.elements.in.onclick();a.tick(4);
  const z=Number(a.elements.level.value.replace('%',''))/100,after=a.sprites[0];
  assert.equal(after.args[0],image);
  assert.ok(Math.abs(after.args[4]-41*z)<1);
  a.elements.newMap.onclick();a.tick(5);assert.equal(a.sprites[0].args[0],image);
});

test('karakter bawaan bisa bergerak, mengikuti kamera, dan memakai collision sebelum unggah JSON',()=>{
  const project=fixture();project.character=null;
  const storage=memoryStorage(project),a=loadApp(900,600,storage),e=a.elements;
  a.tick(1);
  assert.equal(a.sprites.length,1);assert.equal(a.sprites[0].args[0].pixels.length,616);
  assert.equal(e.inspect.disabled,true);
  for(const key of ['follow','footprint','ghostBtn','jumpMode'])assert.equal(e[key].disabled,false);
  const before=a.sprites[0].center;
  press(a.events,'a');a.tick(101);
  assert.ok(a.sprites[0].center[0]<before[0]);
  assert.equal(a.sprites[0].flip,true);
  for(let time=201;time<=1601&&a.pending();time+=100)a.tick(time);
  a.events.keyup({key:'a',preventDefault(){}});a.tick(1610);a.events.pagehide();
  const {u,v}=storage.snapshot().state.player;
  assert.ok(u>=0.375-1e-6&&v<=5.625+1e-6);
  assert.notDeepEqual([u,v],[3,3]);assert.equal(storage.snapshot().character,null);
  press(a.events,'c');a.tick(1620);assert.deepEqual(a.sprites[0].center,[450,300]);
});

test('unggah JSON mengganti satu-satunya visual karakter tanpa mengubah posisi, termasuk setelah reload',async()=>{
  const project=fixture({player:{u:1.5,v:2.5,elevation:2,facing:{x:-1,y:0}}});project.character=null;
  const storage=memoryStorage(project),a=loadApp(900,600,storage);
  a.tick(1);assert.equal(a.sprites.length,1);assert.equal(a.sprites[0].args[0].pixels.length,616);
  const before=storage.snapshot().state.player;
  await uploadCharacter(a.elements,pixelAsset);a.tick(2);
  assert.equal(a.sprites.length,1);assert.equal(a.sprites[0].args[0].pixels.length,3);
  assert.equal(a.elements.inspect.disabled,false);assert.deepEqual(storage.snapshot().state.player,before);
  assert.deepEqual(storage.snapshot().character,pixelAsset);
  const b=loadApp(900,600,storage);b.tick(3);
  assert.equal(b.sprites.length,1);assert.equal(b.sprites[0].args[0].pixels.length,3);
  assert.deepEqual(storage.snapshot().state.player,before);
});

test('karakter bawaan sprint melalui portal tanpa sprite JSON',()=>{
  const link={id:'PRT-1',a:{mapId:'A',segment:[6,2,6,4]},b:{mapId:'B',segment:[10,12,10,14]}};
  const project=fixture({links:[link],player:{u:5.625-1e-8,v:.7,facing:{x:0,y:1}}});project.character=null;
  const storage=memoryStorage(project),a=loadApp(900,600,storage);
  a.tick(1);const image=a.sprites[0].args[0];
  press(a.events,'x');press(a.events,'s');a.tick(101);
  assert.ok(a.hasTimer(240));a.tick(341);a.fireTimer(240);
  assert.equal(storage.snapshot().state.mapId,'B');
  const spawn=storage.snapshot().state.player;
  a.tick(391);a.events.pagehide();
  const sprint=storage.snapshot().state.player;
  assert.ok(Math.abs(Math.hypot(sprint.u-spawn.u,sprint.v-spawn.v)-1.5)<1e-6);
  assert.equal(a.sprites.length,1);assert.equal(a.sprites[0].args[0],image);
  assert.equal(storage.snapshot().character,null);
});

test('karakter bawaan memakai elevasi, jump dan Ghost pada visual yang sama',()=>{
  const project=largeFollowFixture();project.character=null;
  const storage=memoryStorage(project),a=loadApp(900,600,storage);
  a.tick(1);const image=a.sprites[0].args[0];
  press(a.events,' ');a.tick(161);
  a.events.keyup({key:' ',preventDefault(){}});if(a.pending())a.tick(261);
  a.events.pagehide();assert.equal(storage.snapshot().state.player.elevation,1);
  assert.deepEqual(a.sprites[0].center,[450,300]);
  press(a.events,'j');a.tick(661);a.events.pagehide();
  assert.equal(storage.snapshot().state.player.elevation,undefined);
  a.elements.ghostBtn.onclick();a.tick(662);
  assert.equal(a.sprites[0].alpha,0.48);assert.equal(a.sprites[0].args[0],image);
  press(a.events,' ');a.tick(812);
  assert.ok(a.sprites[0].center[1]<300);
  assert.equal(a.sprites.length,1);assert.equal(a.sprites[0].args[0],image);
});
