'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

// Jalankan skrip sesuai urutan index.html dengan jam dan kanvas simulasi.
function loadApp(width = 900, height = 600) {
  const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
  const html = read('index.html');
  const events = {}, elements = {}, strokes = [];
  let frame, idle, path, start, closed;
  const ctx = {
    setTransform() {}, fillRect() {}, closePath() { closed = start; }, fill() { assert.equal(path.length, 4, "Hanya sorotan petak yang boleh diisi"); },
    beginPath() { path = []; closed = null; },
    moveTo(x, y) { start = path.length; path.push([x, y]); },
    lineTo(x, y) { path.push([x, y]); },
    stroke() { strokes.push([this.strokeStyle, this.lineWidth, path, closed]); }
  };
  const listen = (event, fn) => { events[event] = fn; };
  for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
    elements[id] = {
      hidden: html.includes('id="' + id + '" hidden'),
      getAttribute(name) { return this[name]; },
      setAttribute(name, value) { this[name] = value; }
    };
  }
  Object.assign(elements.kanvas, {
    getContext: () => ctx, addEventListener: listen,
    getBoundingClientRect: () => ({left: 0, top: 0, width, height}),
    classList: {add() {}, remove() {}},
    setPointerCapture() {}, hasPointerCapture: () => false
  });
  const env = vm.createContext({
    document: {getElementById: id => elements[id], addEventListener: listen},
    window: {addEventListener: listen}, performance: {now: () => 1},
    matchMedia: () => ({addEventListener() {}}), ResizeObserver: class { observe() {} },
    requestAnimationFrame(fn) { assert.ok(!frame); frame = fn; return 1; },
    setTimeout(fn) { idle = fn; return 1; }, clearTimeout() { idle = null; }
  });
  for (const [, file] of html.matchAll(/<script defer src="([^"]+)"/g)) {
    vm.runInContext(read(file), env, {filename: file});
  }
  function tick(time) {
    const next = frame;
    frame = null;
    strokes.length = 0;
    next(time);
    return strokes.slice();
  }
  return {elements, events, tick, pending: () => Boolean(frame), idle: () => idle()};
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

test('gunting menyisakan grid di dalam poligon dan menghentikan animasi hingga kembali', () => {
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
  assert.ok(!tools.hidden && !elements.back.hidden);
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
  assert.ok(elements.back.hidden && !cut.hidden && !animate.hidden);
  const restored = tick(80);
  assert.equal(restored[0][3], null);
  assert.equal(restored[1][0], '#2684ff');
  assert.deepEqual(restored[1][2], zoomed[2].slice(contourStart));
  assert.ok(pending());
  cut.onclick();
  tick(100);
  events.dblclick();
  assert.ok(!tools.hidden);
  assert.equal(tick(120)[0][3], null);
});

test('pan dibatasi setelah digunting dan kembali bebas setelah tombol kembali', () => {
  const {elements, tick, events} = loadApp();
  const {kanvas, polygon, cut, back, reset} = elements;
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
  back.onclick();
  pan(899,599);
  assert.ok(tick(100)[1][2].some(([x,y]) => x > 900 || y > 600));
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
