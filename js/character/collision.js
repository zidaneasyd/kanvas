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

  // Lingkaran sungguhan di bidang grid (u,v), bukan elips di ruang layar.
  // Radius lama dipertahankan: diameter ¾ petak.
  const radius = 3/8;
  const epsilon = 1e-8;

  function canOccupy(position, contains) {
    const {u,v}=position||{};
    if(!Number.isFinite(u)||!Number.isFinite(v)||Math.abs(u)>=1e7||Math.abs(v)>=1e7) return false;
    for(let a=Math.floor(u-radius);a<=Math.floor(u+radius);a++) {
      for(let b=Math.floor(v-radius);b<=Math.floor(v+radius);b++) {
        if(contains(a,b)) continue;
        const dx=u-Math.max(a,Math.min(u,a+1)), dy=v-Math.max(b,Math.min(v,b+1));
        if(Math.hypot(dx,dy)<radius-epsilon) return false;
      }
    }
    return true;
  }

  function nearest(points, contains, position) {
    const us=points.map(p=>p[0]),vs=points.map(p=>p[1]);
    let best=null,distance=Infinity;
    const left=Math.min(...us),right=Math.max(...us),top=Math.min(...vs),bottom=Math.max(...vs);
    for(let u=left;u<right;u++) for(let v=top;v<bottom;v++) {
      if(!contains(u,v)) continue;
      const d=(u+0.5-position.u)**2+(v+0.5-position.v)**2;
      if(d<distance) { distance=d;best={u:u+0.5,v:v+0.5}; }
    }
    return best;
  }

  // Minkowski sum petak dan lingkaran: empat sisi lurus dan empat sudut bulat.
  // Cari waktu kontak paling awal sepanjang lintasan, termasuk kontak sudut.
  function sweep(u, v, du, dv, distance, contains) {
    const endU = u + du*distance, endV = v + dv*distance;
    const left = Math.floor(Math.min(u,endU)-radius);
    const right = Math.floor(Math.max(u,endU)+radius);
    const top = Math.floor(Math.min(v,endV)-radius);
    const bottom = Math.floor(Math.max(v,endV)+radius);
    const lengthSquared = du*du+dv*dv;
    let hit = null;

    function contact(t, nu, nv) {
      // Abaikan garis singgung dan gerakan menjauhi dinding.
      if (t < -epsilon || t > distance+epsilon || du*nu+dv*nv >= -epsilon) return;
      const at = Math.max(0,Math.min(t,distance));
      if (!hit || at < hit.at-epsilon) hit = {at,normals:[[nu,nv]]};
      else if (Math.abs(at-hit.at) <= epsilon) {
        hit.at = Math.min(hit.at, at);
        if (!hit.normals.some(([x,y]) => Math.hypot(x-nu,y-nv) < epsilon)) {
          hit.normals.push([nu,nv]);
        }
      }
    }

    for (let a = left; a <= right; a++) {
      for (let b = top; b <= bottom; b++) {
        if (contains(a,b)) continue;

        // Masuk lewat sisi vertikal atau horizontal (tanpa bagian sudut).
        if (Math.abs(du)>epsilon) {
          const sign = Math.sign(du);
          const t = (a+(sign>0 ? -radius : 1+radius)-u)/du;
          const y = v+dv*t;
          if (y >= b-epsilon && y <= b+1+epsilon) contact(t,-sign,0);
        }
        if (Math.abs(dv)>epsilon) {
          const sign = Math.sign(dv);
          const t = (b+(sign>0 ? -radius : 1+radius)-v)/dv;
          const x = u+du*t;
          if (x >= a-epsilon && x <= a+1+epsilon) contact(t,0,-sign);
        }

        // Sudut bulat: persamaan |pusat + arah*t - sudut|² = radius².
        for (const sx of [-1,1]) for (const sy of [-1,1]) {
          const x = u-(a+(sx+1)/2), y = v-(b+(sy+1)/2);
          const projection = x*du+y*dv;
          const discriminant = projection*projection-lengthSquared*(x*x+y*y-radius*radius);
          if (discriminant <= 0) continue;
          const t = (-projection-Math.sqrt(discriminant))/lengthSquared;
          if (t < -epsilon || t > distance+epsilon) continue;
          const dx = x+du*t, dy = y+dv*t;
          if (sx*dx < -epsilon || sy*dy < -epsilon) continue;
          const length = Math.hypot(dx,dy);
          contact(t,dx/length,dy/length);
        }
      }
    }
    return hit;
  }

  // Pilih arah singgung yang paling searah dengan input dan tidak masuk
  // ke salah satu permukaan penabrak. Normal ganda bisa menjepit karakter.
  function slide(du,dv,normals) {
    let best = null, score = epsilon;
    for (const [nu,nv] of normals) {
      const dot = du*nu+dv*nv;
      const x = du-dot*nu, y = dv-dot*nv;
      const length = Math.hypot(x,y);
      if (length <= epsilon) continue;
      const su = x/length, sv = y/length;
      if (!normals.every(([a,b]) => su*a+sv*b >= -epsilon)) continue;
      const alignment = su*du+sv*dv;
      if (alignment > score) {
        score = alignment;
        best = [su,sv];
      }
    }
    return best;
  }

  const sign = n => Math.abs(n)<epsilon ? 0 : Math.sign(n);

  function advance(position, motion, distance, contains, onStep) {
    let {du,dv} = motion;
    const length = Math.hypot(du,dv);
    if (length <= epsilon || distance <= epsilon) return null;
    du /= length;
    dv /= length;
    let facing = null;

    for (let pass = 0; pass < 8 && distance > epsilon; pass++) {
      const hit = sweep(position.u,position.v,du,dv,distance,contains);
      const step = hit ? Math.max(0,hit.at-epsilon) : distance;
      if (step > epsilon) {
        position.u += du*step;
        position.v += dv*step;
        onStep?.(position);
        facing = {x:sign(du-dv), y:sign(du+dv)};
      }
      if (!hit) break;
      distance -= hit.at;
      const next = slide(du,dv,hit.normals);
      if (!next) break;
      [du,dv] = next;
    }
    return facing;
  }

  return {spawn, advance, radius, canOccupy, nearest};
})();
