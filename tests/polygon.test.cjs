'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../js/polygon.js'), 'utf8');

function loadPolygon() {
  // Awali setiap pengujian dengan urutan angka acak yang sama.
  let seed = 321;
  const math = Object.create(Math);
  math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return vm.runInNewContext(source + '\nPolygon', {Math: math});
}

test('luas poligon berlekuk sama untuk kedua arah putaran', () => {
  const {area} = loadPolygon();
  const shape = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4]];
  assert.equal(area(shape), 7);
  assert.equal(area(shape.reverse()), 7);
});

test('hasil yang sama dengan poligon sebelumnya diacak ulang', () => {
  const center = [10, -20];
  const first = loadPolygon().random(center);
  const next = loadPolygon().random(center, first);
  assert.notEqual(JSON.stringify(first), JSON.stringify(next));
});

test('poligon mengikuti grid tanpa persilangan dan dibatasi 32 × 32 petak', () => {
  const {random, area} = loadPolygon();
  const center = [-13.2, 27.7];
  for (let n = 0; n < 500; n++) {
    const compact = n % 2 === 0;
    const points = random(center, null, compact);
    assert.ok(points.length >= (compact ? 12 : 20));
    for (const axis of [0, 1]) {
      const values = points.map(p => p[axis]);
      const min = Math.min(...values), max = Math.max(...values);
      assert.ok(max - min <= (compact ? 16 : 32));
      assert.equal(Math.round((min + max) / 2), Math.round(center[axis]));
    }

    const visited = new Set();
    for (let i = 0; i < points.length; i++) {
      let [u, v] = points[i];
      const [x, y] = points[(i + 1) % points.length];
      assert.ok(Number.isInteger(u) && Number.isInteger(v));
      assert.notEqual(u === x, v === y);
      while (u !== x || v !== y) {
        const key = u + ',' + v;
        assert.ok(!visited.has(key));
        visited.add(key);
        u += Math.sign(x - u);
        v += Math.sign(y - v);
      }
    }
    assert.ok(area(points) > 0 && area(points) <= 1024);
  }
});

test('variasi kontur meliputi bentuk memanjang, lebar dan berlekuk dalam', () => {
  const {random, area} = loadPolygon();
  let elongated = false, broad = false, indented = false;
  for (let i = 0; i < 100; i++) {
    const points = random([0, 0]);
    const [width, height] = [0, 1].map(axis => {
      const values = points.map(p => p[axis]);
      return Math.max(...values) - Math.min(...values);
    });
    const ratio = Math.max(width, height) / Math.min(width, height);
    const coverage = area(points) / (width * height);
    if (ratio >= 2) elongated = true;
    if (ratio <= 1.25 && coverage > 0.6) broad = true;
    if (coverage < 0.45) indented = true;
  }
  assert.ok(elongated && broad && indented);
});
