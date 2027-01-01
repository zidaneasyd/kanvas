'use strict';

const Polygon = (() => {
  // Luas dalam koordinat grid, terlepas dari proyeksi dan zoom.
  function area(points) {
    let twiceArea = 0;
    for (let i = 0; i < points.length; i++) {
      const [u, v] = points[i];
      const [x, y] = points[(i + 1) % points.length];
      twiceArea += u * y - v * x;
    }
    return Math.abs(twiceArea) / 2;
  }

  function generate([cu, cv]) {
    const rand = n => Math.floor(Math.random() * n);
    const maxSide = 32;
    const side = () => 5 + rand(maxSide - 4);
    const cols = side(), rows = side();
    const count = 3 + rand(Math.min(7, cols) - 2);
    const cuts = new Set();
    while (cuts.size < count - 1) cuts.add(1 + rand(cols - 1));
    const edges = [0, ...Array.from(cuts).sort((a, b) => a - b), cols];

    // Setiap pita melewati baris tengah agar bentuk menyatu tanpa sisi bersilangan.
    const mid = Math.floor(rows / 2);
    const top = [], bottom = [];
    for (let i = 0; i < count; i++) {
      let a = rand(mid + 1), b = mid + 1 + rand(rows - mid);
      if (i && a === top[i - 1] && b === bottom[i - 1]) a = (a + 1) % (mid + 1);
      top.push(a);
      bottom.push(b);
    }

    const points = [[0, top[0]]];
    for (let i = 1; i < count; i++) {
      if (top[i] !== top[i - 1]) points.push([edges[i], top[i - 1]], [edges[i], top[i]]);
    }
    points.push([cols, top[count - 1]], [cols, bottom[count - 1]]);
    for (let i = count - 1; i > 0; i--) {
      if (bottom[i] !== bottom[i - 1]) points.push([edges[i], bottom[i]], [edges[i], bottom[i - 1]]);
    }
    points.push([0, bottom[0]]);

    const x = Math.round(cols / 2);
    const y = Math.round((Math.min(...top) + Math.max(...bottom)) / 2);
    const swap = rand(2);
    return points.map(([u, v]) => {
      const [du, dv] = swap ? [v - y, u - x] : [u - x, v - y];
      return [Math.round(cu) + du, Math.round(cv) + dv];
    });
  }

  function random(center, previous = null) {
    let next;
    do {
      next = generate(center);
    } while (JSON.stringify(next) === JSON.stringify(previous));
    return next;
  }

  return {random, area};
})();
