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
  const between = (low, high) => low + rand(high - low + 1);

  // Bagi panjang tapak menjadi sayap dan celah untuk jalur penghubung.
  function region(size) {
    const compact = size === 16;
    const length = size - rand(compact ? 3 : 7);
    const width = between(Math.ceil(length * 0.45), length);
    const open = !compact && rand(4) === 0;
    const count = compact || open ? 3 : between(3, 5);
    const bays = Array(count).fill(3);
    const gaps = Array(count - 1).fill(compact ? 1 : 2);
    const extra = length - 3 * count - gaps[0] * gaps.length;
    for (let i = 0; i < extra; i++) {
      const parts = rand(4) < (open ? 3 : 1) ? gaps : bays;
      parts[rand(parts.length)]++;
    }

    const cells = new Set();
    const flip = rand(2), swap = rand(2);
    function add(left, top, right, bottom) {
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const v = flip ? length - 1 - y : y;
          cells.add(swap ? x * size + v : v * size + x);
        }
      }
    }

    // Variasikan lebar sayap dan posisi undakan di tepinya.
    let top = 0;
    const wings = bays.map((height, i) => {
      const inset = Math.floor(width * 0.26);
      const left = rand(inset + 1), right = width - rand(inset + 1);
      const bottom = top + height;
      add(left, top, right, bottom);
      const step = between(1, Math.floor(height / 2));
      const y = rand(2) ? top + step : top;
      if (rand(2)) add(0, y, left, y + height - step);
      else add(right, y, width, y + height - step);
      top = bottom + (gaps[i] || 0);
      return {left, right, bottom};
    });

    // Sambungkan sayap berurutan pada sisi yang bergantian atau di tengah.
    let side = rand(2);
    for (let i = 1; i < count; i++) {
      const a = wings[i-1], b = wings[i];
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
      const span = right - left;
      const min = compact ? 2 : 3;
      const w = open ? min : between(min, Math.max(min, Math.floor(span * 0.72)));
      if (rand(4)) side = 1 - side;
      const start = rand(4) ? (side ? right - w : left) : between(left, right - w);
      add(start, a.bottom, start + w, a.bottom + gaps[i-1]);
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
