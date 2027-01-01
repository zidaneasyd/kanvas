'use strict';

const CharacterCollision = (() => {
  // Pusat kotak tampilan bisa jatuh di luar lekukan. Cari pusat petak
  // terdekat dalam proyeksi layar, terlepas dari posisi kamera saat ini.
  function spawn(points, contains) {
    const us = points.map(p => p[0]), vs = points.map(p => p[1]);
    const xs = points.map(([u,v]) => u-v), ys = points.map(([u,v]) => u+v);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const right = Math.max(...us), bottom = Math.max(...vs);
    let best = Infinity, position;
    for (let v = Math.min(...vs); v < bottom; v++) {
      for (let u = Math.min(...us); u < right; u++) {
        if (!contains(u, v)) continue;
        const d = 4 * (u - v - cx)**2 + (u + v + 1 - cy)**2;
        if (d < best) {
          position = {u:u + 0.5, v:v + 0.5};
          best = d;
        }
      }
    }
    return position;
  }

  // Potong dua sudut berlawanan dari tapak ¾ petak di bidang (u,v).
  // Enam sisi dibatasi oleh |u|, |v| dan |u+v|.
  const radius = 3/8, cap = 1/2, bevel = cap-radius;
  const footprint = [[-radius,-bevel],[-bevel,-radius],[radius,-radius],
                     [radius,bevel],[bevel,radius],[-radius,radius]];
  const epsilon = 1e-8;
  const wall = {side:0.5+radius, sum:1+cap};

  // Perluas setiap penghalang sebesar tapak, lalu cari waktu masuk
  // pusat karakter pada ketiga sumbu. Ini juga mencakup kontak sisi.
  function sweep(u, v, du, dv, distance, contains) {
    const endU = u + du*distance, endV = v + dv*distance;
    const left = Math.floor(Math.min(u,endU)-radius);
    const right = Math.floor(Math.max(u,endU)+radius);
    const top = Math.floor(Math.min(v,endV)-radius);
    const bottom = Math.floor(Math.max(v,endV)+radius);
    let hit = null;
    for (let a = left; a <= right; a++) {
      for (let b = top; b <= bottom; b++) {
        if (contains(a,b)) continue;
        const x = u-a-0.5, y = v-b-0.5;
        let enter = -Infinity, exit = Infinity, axis = 0;
        for (const [p,s,h,id] of [[x,du,wall.side,1],[y,dv,wall.side,2],[x+y,du+dv,wall.sum,4]]) {
          if (Math.abs(s) < 1e-12) {
            if (Math.abs(p) >= h) { exit = -Infinity; break; }
            continue;
          }
          const t = -p/s, span = h/Math.abs(s);
          const near = t-span;
          if (near > enter+epsilon) axis = id;
          else if (Math.abs(near-enter) <= epsilon) axis |= id;
          enter = Math.max(enter, near);
          exit = Math.min(exit, t+span);
        }
        if (exit <= Math.max(0,enter) || enter > distance) continue;
        const at = Math.max(0,enter);
        if (!hit || at < hit.at-epsilon) hit = {at,axis};
        else if (Math.abs(at-hit.at) <= epsilon) hit.axis |= axis;
      }
    }
    return hit;
  }

  function advance(position, motion, distance, contains) {
    let {du,dv} = motion;
    let facing = null;
    for (let pass = 0; pass < 4 && distance > epsilon; pass++) {
      const hit = sweep(position.u,position.v,du,dv,distance,contains);
      const step = hit ? Math.max(0,hit.at-epsilon) : distance;
      if (step > epsilon) {
        position.u += du*step;
        position.v += dv*step;
        facing = {x:Math.sign(du-dv), y:Math.sign(du+dv)};
      }
      if (!hit) break;
      distance -= hit.at;
      // Lanjutkan di sepanjang satu sisi, berhenti bila terjepit di sudut.
      if (hit.axis === 1 && dv) {
        du = 0;
        dv = Math.sign(dv);
      } else if (hit.axis === 2 && du) {
        du = Math.sign(du);
        dv = 0;
      } else if (hit.axis === 4 && du !== dv) {
        du = Math.sign(du-dv)*Math.SQRT1_2;
        dv = -du;
      } else break;
    }
    return facing;
  }

  return {spawn, advance, footprint};
})();
