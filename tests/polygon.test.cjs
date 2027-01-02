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

test('poligon mengikuti grid tanpa persilangan dan default dibatasi 96 × 96 petak', () => {
  const {random, area} = loadPolygon();
  const center = [-13.2, 27.7];
  for (let n = 0; n < 500; n++) {
    const points = random(center);
    assert.ok(points.length >= 24);
    for (const axis of [0, 1]) {
      const values = points.map(p => p[axis]);
      const min = Math.min(...values), max = Math.max(...values);
      assert.ok(max - min <= 96);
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
    assert.ok(area(points) > 0 && area(points) <= 96**2);
  }
});

test('variasi tapak desa dan kota memiliki jalan keluar pada sisi berlawanan', () => {
  const {random, area} = loadPolygon();
  let elongated = false, dense = false, sparse = false;
  const maxima = [0, 0];
  for (let i = 0; i < 150; i++) {
    const points = random([0, 0]);
    const spans = [];
    const exits = [0, 1].map(axis => {
      const values = points.map(p => p[axis]);
      const min = Math.min(...values), max = Math.max(...values);
      spans.push(max - min);
      maxima[axis] = Math.max(maxima[axis], max - min);
      // Pada empat petak terluar, jalan membentuk ujung selebar tiga petak.
      return [min, max].every(edge => {
        const ends = points.filter(p => p[axis] === edge);
        return ends.length === 2 && Math.abs(ends[0][1-axis] - ends[1][1-axis]) === 3 &&
          values.every(v => v === edge || Math.abs(v - edge) >= 4);
      });
    });
    assert.ok(exits.some(Boolean));
    const [width, height] = spans;
    const coverage = area(points) / (width * height);
    if (Math.max(width, height) / Math.min(width, height) >= 1.75) elongated = true;
    if (coverage > 0.45) dense = true;
    if (coverage < 0.3) sparse = true;
  }
  assert.deepEqual(maxima, [96, 96]);
  assert.ok(elongated && dense && sparse);
});

test('semua preset dan ukuran custom menghasilkan kontur bervariasi, terhubung dan sesuai batas',()=>{
  const p=loadPolygon();
  const maps=vm.runInNewContext(readFileSync(join(__dirname,'../js/world/maps.js'),'utf8')+'\nWorldMaps',{Polygon:p});
  for(const size of [...p.presets.map(n=>[n,n]),[8,128],[128,8],[37,79],[9,11]]) {
    const distinct=new Set();let previous=null;
    for(let i=0;i<12;i++) {
      const points=p.random([-12,37],previous,size);
      assert.ok(maps.validContour(points),'kontur tidak valid '+size);
      assert.ok(points.length>=8);
      for(const axis of [0,1]) {
        const ns=points.map(q=>q[axis]);
        assert.ok(Math.max(...ns)-Math.min(...ns)<=size[axis]);
        assert.equal(Math.round((Math.max(...ns)+Math.min(...ns))/2),[-12,37][axis]);
      }
      const {contains}=p.interiorGrid(points);
      const first=points.find(([u,v])=>contains(u,v));
      assert.ok(first);
      const seen=new Set([first.join()]),queue=[first];
      for(let j=0;j<queue.length;j++) {
        const [u,v]=queue[j];
        for(const q of [[u+1,v],[u-1,v],[u,v+1],[u,v-1]])if(contains(...q)&&!seen.has(q.join())){
          seen.add(q.join());queue.push(q);
        }
      }
      assert.equal(seen.size,p.area(points));
      assert.notEqual(JSON.stringify(points),JSON.stringify(previous));
      distinct.add(JSON.stringify(points));previous=points;
    }
    assert.ok(distinct.size>8,'variasi '+size);
  }
  for(const size of [[7,8],[8,129],[8,8.5],[NaN,32],[8],null])assert.throws(()=>p.random([0,0],null,size),/Ukuran map/);
});

test('garis potongan menyambung tanpa menyeberangi celah bentuk U', () => {
  const {interiorGrid} = loadPolygon();
  const points = [[0,0],[7,0],[7,5],[5,5],[5,2],[2,2],[2,5],[0,5]];
  const {lines, contains} = interiorGrid(points);
  const keys = new Set(lines.map(line => line.join()));
  assert.ok(keys.has('0,1,7,1'));
  assert.ok(keys.has('0,2,2,2'));
  assert.ok(keys.has('5,2,7,2'));
  assert.ok(keys.has('1,0,1,5'));
  assert.ok(keys.has('5,0,5,2'));
  assert.equal(contains(3, 3), false);
  assert.equal(contains(6, 4), true);
  assert.equal(contains(7, 4), false);
});

test('setiap sisi petak hanya muncul sekali pada grid atau kontur', () => {
  const {random, area, interiorGrid} = loadPolygon();
  for (let n = 0; n < 50; n++) {
    const points = random([-25, 36]);
    const {lines, contains} = interiorGrid(points);
    const edges = new Set();
    let perimeter = 0;
    function check(x, y, u, v, expected) {
      const dx = Math.sign(u-x), dy = Math.sign(v-y);
      assert.equal(Math.abs(dx) + Math.abs(dy), 1);
      while (x !== u || y !== v) {
        const a = Math.min(x, x+dx), b = Math.min(y, y+dy);
        const key = [a, b, Math.abs(dx)].join();
        assert.ok(!edges.has(key));
        edges.add(key);
        const other = dx ? contains(a, b-1) : contains(a-1, b);
        assert.equal(Number(contains(a, b)) + Number(other), expected);
        if (expected === 1) perimeter++;
        x += dx;
        y += dy;
      }
    }
    points.forEach((p, i) => check(...p, ...points[(i+1) % points.length], 1));
    lines.forEach(line => check(...line, 2));
    assert.equal(2 * edges.size - perimeter, 4 * area(points));
  }
});
