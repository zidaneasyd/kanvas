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

  const SIZE = 128, MIN_SIZE = 8, DEFAULT_SIZE = 96;
  const presets = Object.freeze([8,16,32,64,96,128]);
  function validSize(size) {
    return Array.isArray(size)&&size.length===2&&size.every(n=>Number.isInteger(n)&&n>=MIN_SIZE&&n<=SIZE);
  }
  const pick = list => list[rand(list.length)];

  // Letakkan pusat-pusat blok dengan jarak yang bervariasi. Kota lebih
  // rapat daripada desa dan punya lebih banyak persimpangan.
  function region([maxWidth,maxHeight]) {
    const dense = rand(2) === 1;
    const width = between(Math.ceil(maxWidth * 0.71), maxWidth);
    const height = between(Math.ceil(maxHeight * (dense ? 0.66 : 0.56)), maxHeight);
    const scale=Math.min(1,Math.min(maxWidth,maxHeight)/64);
    const dimension=(n,min=1)=>Math.max(min,Math.round(n*scale));
    const spacing = dimension(dense ? 9 : 12,2);
    const target = Math.min(48,Math.max(2,Math.round(between(dense ? 10 : 6, dense ? 16 : 10) * width * height / (3200*scale*scale))));
    const margin=Math.min(dimension(10),Math.floor((Math.min(width,height)-1)/2));
    const centers = [[Math.floor(width / 2), Math.floor(height / 2)]];
    for (let attempt = 0; attempt < 120 && centers.length < target; attempt++) {
      const x = between(margin, width - margin - 1), y = between(margin, height - margin - 1);
      if (centers.every(([u,v]) => (u-x)**2 + (v-y)**2 >= spacing**2)) centers.push([x,y]);
    }

    if (centers.length < (Math.min(maxWidth,maxHeight)>=32?5:2)) return null;

    const cells = new Set();
    const swap = maxWidth===maxHeight && rand(2);
    function add(x, y, w, h) {
      for (let i = x; i < x+w; i++) {
        for (let j = y; j < y+h; j++) {
          if (i >= 0 && i < width && j >= 0 && j < height) {
            cells.add(swap ? i * SIZE + j : j * SIZE + i);
          }
        }
      }
    }

    // Jalan menyapu jalur selebar tiga atau lima petak termasuk siku belokan.
    function road(path, radius) {
      for (let i = 1; i < path.length; i++) {
        const [x,y] = path[i-1], [u,v] = path[i];
        add(Math.min(x,u)-radius, Math.min(y,v)-radius,
            Math.abs(x-u)+2*radius+1, Math.abs(y-v)+2*radius+1);
      }
    }

    // Hubungkan setiap blok ke jaringan yang sudah terbangun.
    const connected = [centers[0]];
    const pending = centers.slice(1);
    while (pending.length) {
      let best = Infinity, start, end;
      for (const a of connected) {
        for (const b of pending) {
          const distance = Math.hypot(b[0]-a[0], b[1]-a[1]);
          if (distance < best) {
            best = distance;
            start = a;
            end = b;
          }
        }
      }
      const bend = rand(2) ? [start[0], end[1]] : [end[0], start[1]];
      road([start, bend, end], Math.min(width,height)<9?0:dense && rand(3) === 0 ? dimension(2) : 1);
      connected.push(end);
      pending.splice(pending.indexOf(end), 1);
    }

    // Sisakan empat petak bebas blok untuk ujung jalan keluar.
    const border=dimension(4);
    function block(x, y, w, h) {
      const left = Math.max(border, x), top = Math.max(border, y);
      add(left, top, Math.min(x+w, width-border)-left, Math.min(y+h, height-border)-top);
    }
    for (const [x,y] of centers) {
      const a = between(dimension(3), dimension(dense ? 6 : 5)), b = between(dimension(3), dimension(5));
      block(x-a, y-b, 2*a+1, 2*b+1);
      if (rand(4) === 0) continue;
      // Perluas salah satu sisi menjadi sayap tambahan.
      const extension = between(dimension(2), dimension(4));
      if (rand(2)) {
        const left = rand(2) ? x - a - extension : x + a;
        block(left, y - b + rand(b), extension + 1, b + between(1, dimension(3)));
      } else {
        const top = rand(2) ? y - b - extension : y + b;
        block(x - a + rand(a), top, a + between(1, dimension(3)), extension + 1);
      }
    }

    // Dua ujung jalan utama dan cabang keluar di sisi yang berbeda.
    const sides = [0, 1];
    if (rand(4)) sides.push(pick([2, 3]));
    if (sides.length === 3 && rand(2)) sides.push(5 - sides[2]);
    for (const side of sides) {
      const axis = Math.floor(side / 2);
      const edge = side % 2 ? (axis ? height : width) - 1 : 0;
      const distance = p => Math.abs(p[axis] - edge);
      const start = centers.reduce((a,b) => distance(a) < distance(b) ? a : b);
      const exit = start.slice();
      exit[axis] = edge;
      // Belokkan sebagian jalur sebelum ruas terakhir yang lurus.
      const radius=Math.min(width,height)<9?0:1;
      if (distance(start) >= dimension(12) && rand(2)) {
        const corner = start.slice();
        corner[axis] = edge === 0 ? dimension(6) : edge - dimension(6);
        const crossLimit=axis?width:height;
        const inset=Math.min(border+radius,Math.floor((crossLimit-1)/2));
        exit[1-axis] = Math.max(inset,Math.min(crossLimit-1-inset,exit[1-axis]+pick([-1, 1])*between(dimension(3),dimension(6))));
        const turn = exit.slice();
        turn[axis] = corner[axis];
        road([start, corner, turn, exit], radius);
      } else {
        road([start, exit], radius);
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

  function random([cu, cv], previous = null, size=[DEFAULT_SIZE,DEFAULT_SIZE]) {
    if(!validSize(size))throw new RangeError('Ukuran map harus 8–128 petak per sumbu.');
    const previousKey=JSON.stringify(previous);
    const center=points=>{
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const du = Math.round(cu) - Math.round((Math.min(...xs) + Math.max(...xs)) / 2);
      const dv = Math.round(cv) - Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
      return points.map(([u,v]) => [u + du, v + dv]);
    };
    const minimum=Math.min(...size)>=32?24:8;
    for(let attempt=0;attempt<100;attempt++) {
      const cells = region(size);
      if (!cells) continue;
      const points = outline(cells, SIZE);
      if (!points || points.length < minimum) continue;
      const next=center(points);
      if (JSON.stringify(next) !== previousKey) return next;
    }
    // Batas percobaan menjamin generator tidak macet pada ukuran kecil/sempit.
    // Gunakan tapak persimpangan berlekuk yang tetap terhubung dan tanpa lubang.
    const [w,h]=size,b=Math.floor(w/3),c=w-b,d=h-Math.floor(h/3);
    const make=a=>center([[0,a],[b,a],[b,0],[c,0],[c,a],[w,a],[w,d],[c,d],[c,h],[b,h],[b,d],[0,d]]);
    const a=Math.floor(h/3),fallback=make(a);
    return JSON.stringify(fallback)===previousKey?make(a-1):fallback;
  }

  // Isi setiap baris di antara pasangan sisi vertikal. Titik poligon
  // selalu berada di simpul grid sehingga satu petak utuh di dalam atau di luar.
  function interiorGrid(points) {
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs);
    const top = Math.min(...ys), bottom = Math.max(...ys);
    const rows = [];
    for (let v = top; v < bottom; v++) {
      const cuts = [];
      for (let i = 0; i < points.length; i++) {
        const [x, y] = points[i];
        const y2 = points[(i + 1) % points.length][1];
        if ((y > v) !== (y2 > v)) cuts.push(x);
      }
      cuts.sort((a, b) => a - b);
      const row = new Uint8Array(right - left);
      for (let i = 0; i < cuts.length; i += 2) {
        row.fill(1, cuts[i] - left, cuts[i + 1] - left);
      }
      rows.push(row);
    }
    const contains = (u, v) => rows[v - top]?.[u - left] === 1;

    // Hanya sisi yang dipakai dua petak menjadi garis interior. Satukan
    // segmen segaris hingga mencapai tepi atau celah pada bentuk berlekuk.
    const lines = [];
    for (let v = top + 1; v < bottom; v++) {
      let u = left;
      while (u < right) {
        const start = u;
        while (u < right && contains(u, v - 1) && contains(u, v)) u++;
        if (u > start) lines.push([start, v, u, v]);
        u++;
      }
    }
    for (let u = left + 1; u < right; u++) {
      let v = top;
      while (v < bottom) {
        const start = v;
        while (v < bottom && contains(u - 1, v) && contains(u, v)) v++;
        if (v > start) lines.push([u, start, u, v]);
        v++;
      }
    }
    return {lines, contains};
  }

  return {random, area, interiorGrid, validSize, presets, minSize: MIN_SIZE, maxSize: SIZE, defaultSize: DEFAULT_SIZE};
})();
