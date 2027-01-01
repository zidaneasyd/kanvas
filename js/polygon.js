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
  const pick = list => list[rand(list.length)];
  const directions = [[0,-1], [1,0], [0,1], [-1,0]];

  // Tumbuhkan permukiman dari alun-alun. Setiap blok baru berbagi sisi
  // dengan blok lama. Bobot tetangga membuat pusat kota lebih padat.
  function grow(size) {
    const mid = Math.floor(size / 2);
    const cells = new Set([mid * size + mid]);
    const target = 9 + rand(size * size - 14);
    while (cells.size < target) {
      const frontier = [];
      for (const id of cells) {
        for (const [dx, dy] of directions) {
          const x = id % size + dx, y = Math.floor(id / size) + dy;
          const next = y * size + x;
          if (x >= 0 && y >= 0 && x < size && y < size && !cells.has(next)) frontier.push(next);
        }
      }
      cells.add(pick(frontier));
    }
    return [...cells].map(id => [id % size, Math.floor(id / size)]);
  }

  // Sisakan sisi luar setiap blok lalu telusuri satu putaran tertutup.
  // Tolak simpul bersentuhan diagonal atau batas tambahan di dalam kota.
  function outline(blocks) {
    const edges = new Map();
    for (const {u, v, w, h, neighbors} of blocks) {
      const corners = [[u,v], [u+w,v], [u+w,v+h], [u,v+h]];
      for (let i = 0; i < 4; i++) {
        if (neighbors[i]) continue;
        const key = corners[i].join();
        if (edges.has(key)) return null;
        edges.set(key, [corners[i], corners[(i + 1) % 4]]);
      }
    }
    const points = [];
    let [point] = edges.values().next().value;
    while (edges.has(point.join())) {
      const key = point.join();
      points.push(point);
      point = edges.get(key)[1];
      edges.delete(key);
    }
    if (edges.size) return null;
    return points.filter(([x,y], i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const next = points[(i + 1) % points.length];
      return (prev[0] === x) !== (next[0] === x);
    });
  }

  function axis(size, indices, center) {
    const cuts = [0];
    // Batasi jumlah lebar semua blok pada sumbu ini hingga 32 petak.
    for (let i = 0; i < size; i++) {
      const available = 32 - cuts[i] - 4 * (size - i - 1);
      const span = size === 4 ? 4 : 4 + rand(Math.min(6, available) - 3);
      cuts.push(cuts[i] + span);
    }
    const min = cuts[Math.min(...indices)], max = cuts[Math.max(...indices) + 1];
    return cuts.map(value => value + Math.round(center) - Math.round((min + max) / 2));
  }

  function layout([cu, cv], compact) {
    const size = compact ? 4 : 5 + rand(2);
    const cells = grow(size);
    const xs = axis(size, cells.map(([x]) => x), cu);
    const ys = axis(size, cells.map(([,y]) => y), cv);
    const blocks = cells.map(([x,y]) => ({
      u: xs[x], v: ys[y], w: xs[x+1] - xs[x], h: ys[y+1] - ys[y],
      neighbors: directions.map(([dx,dy]) => cells.some(([a,b]) => a === x+dx && b === y+dy))
    }));
    return {points: outline(blocks), blocks};
  }

  // Bagi lahan menjadi kapling di antara jalan selebar satu petak.
  function lots({u, v, w, h}) {
    const splitX = w > 4 || rand(2), splitY = h > 4 || !splitX || rand(2);
    const cols = splitX ? 2 : 1, rows = splitY ? 2 : 1;
    const dx = (w-1) / cols, dy = (h-1) / rows;
    return Array.from({length: cols*rows}, (_, i) => {
      const width = dx * (0.58 + rand(26)/100);
      const height = dy * (0.58 + rand(26)/100);
      const x = u + 0.5 + (i % cols) * dx + (dx-width)/2;
      const y = v + 0.5 + Math.floor(i / cols) * dy + (dy-height)/2;
      return {x, y, width, height, shade: rand(4)};
    });
  }

  function town(center, previous = null, compact = false) {
    let plan;
    do {
      plan = layout(center, compact);
    } while (!plan.points || plan.points.length < 6 ||
             JSON.stringify(plan.points) === JSON.stringify(previous));
    const park = pick(plan.blocks.slice(1));
    for (const block of plan.blocks) {
      if (block === plan.blocks[0]) block.kind = 'square';
      else if (block === park || (block !== plan.blocks.at(-1) && rand(10) === 0)) block.kind = 'park';
      else {
        block.kind = 'houses';
        block.lots = lots(block);
      }
    }
    return plan;
  }

  return {town, area};
})();
