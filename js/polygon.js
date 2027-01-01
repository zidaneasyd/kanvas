'use strict';

const Polygon = (() => {
  function area(points) {
    let twiceArea = 0;
    for (let i = 0; i < points.length; i++) {
      const [u, v] = points[i];
      const [x, y] = points[(i + 1) % points.length];
      twiceArea += u * y - v * x;
    }
    return Math.abs(twiceArea) / 2;
  }

  const rand = n => Math.floor(Math.random() * n);
  const angle = () => Math.random() * Math.PI * 2;

  // Bentuk dasar memanjang atau melebar dengan orientasi acak.
  // Gelombang besar membentuk cabang dan teluk, yang kecil merinci tepinya.
  function region(size) {
    const direction = angle();
    const cos = Math.cos(direction), sin = Math.sin(direction);
    const aspect = 0.4 + Math.random() * 0.6;
    const radius = size * (0.29 + Math.random() * 0.11);
    const lobes = 2 + rand(4);
    const a = angle(), b = angle(), c = angle();
    const depth = 0.19 + Math.random() * 0.26;
    const cells = new Set();
    for (let v = 0; v < size; v++) {
      for (let u = 0; u < size; u++) {
        const x = u + 0.5 - size / 2, y = v + 0.5 - size / 2;
        const dx = x * cos + y * sin;
        const dy = (y * cos - x * sin) / aspect;
        const t = Math.atan2(dy, dx);
        const limit = radius * (1 + depth * Math.cos(lobes*t + a)
          + 0.17 * Math.sin((lobes+2)*t + b) + 0.09 * Math.cos(9*t + c));
        if (dx*dx + dy*dy <= limit*limit) cells.add(v * size + u);
      }
    }
    return cells;
  }

  // Hanya sisi petak yang berbatasan dengan ruang kosong yang digambar.
  function outline(cells, size) {
    const edges = new Map();
    for (const id of cells) {
      const x = id % size, y = Math.floor(id / size);
      const corners = [[x,y], [x+1,y], [x+1,y+1], [x,y+1]];
      const neighbors = [id-size, x < size-1 ? id+1 : -1, id+size, x > 0 ? id-1 : -1];
      for (let i = 0; i < 4; i++) {
        if (cells.has(neighbors[i])) continue;
        const key = corners[i].join();
        if (edges.has(key)) return null; // Dua bagian hanya bertemu di sudut.
        edges.set(key, corners[(i + 1) % 4]);
      }
    }

    const points = [];
    let point = edges.values().next().value;
    while (edges.has(point.join())) {
      const key = point.join();
      points.push(point);
      point = edges.get(key);
      edges.delete(key);
    }
    if (edges.size) return null; // Ada lubang atau bagian terpisah.
    return points.filter(([x], i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const next = points[(i + 1) % points.length];
      return (prev[0] === x) !== (next[0] === x);
    });
  }

  function random([cu, cv], previous = null, compact = false) {
    const size = compact ? 16 : 32;
    while (true) {
      const points = outline(region(size), size);
      if (!points || points.length < (compact ? 12 : 20)) continue;
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const du = Math.round(cu) - Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
      const dv = Math.round(cv) - Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
      const next = points.map(([u,v]) => [u + du, v + dv]);
      if (JSON.stringify(next) !== JSON.stringify(previous)) return next;
    }
  }

  return {random, area};
})();
