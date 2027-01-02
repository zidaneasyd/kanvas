'use strict';

// Semua koordinat memakai piksel sumber, sebelum skala dan proyeksi kamera.
// right dan bottom adalah batas eksklusif; pusat piksel berada pada n + 0.5.
function analyzeCharacterPixels(rows, colors, paintPixel = () => {}) {
  const width = [...rows[0]].length, height = rows.length;
  const profile = [];
  const previous = new Uint8Array(width);
  const palette = new Map(), bySymbol = new Map();
  for (const [symbol, color] of colors) {
    const hex = color.toUpperCase();
    if (!palette.has(hex)) palette.set(hex, {color:hex, symbols:[], count:0});
    const entry = palette.get(hex);
    entry.symbols.push(symbol);
    bySymbol.set(symbol, entry);
  }

  let left = width, right = 0, top = height, bottom = 0;
  let pixelCount = 0, sumX = 0, sumY = 0, perimeter = 0;
  let foot = null;
  for (const [y,row] of rows.entries()) {
    const pixels = [...row];
    if (pixels.length !== width) throw new Error('Lebar baris ' + (y+1) + ' berbeda.');
    let rowLeft = width, rowRight = 0, count = 0, runs = 0;
    let occupiedBefore = 0, firstEnd = 0, secondStart = 0;
    for (const [x,symbol] of pixels.entries()) {
      const occupied = Number(symbol !== '.');
      // Setiap perubahan antara dua piksel menyumbang satu sisi siluet.
      perimeter += Math.abs(occupied - occupiedBefore) + Math.abs(occupied - previous[x]);
      previous[x] = occupied;
      if (occupied) {
        if (!colors.has(symbol)) throw new Error('Simbol tanpa warna di baris ' + (y+1) + ', kolom ' + (x+1) + '.');
        if (!occupiedBefore) {
          runs++;
          if (runs === 2) secondStart = x;
        }
        if (runs === 1) firstEnd = x+1;
        rowLeft = Math.min(rowLeft,x);
        rowRight = x+1;
        count++;
        sumX += x+0.5;
        bySymbol.get(symbol).count++;
        paintPixel(x,y,colors.get(symbol));
      }
      occupiedBefore = occupied;
    }
    perimeter += occupiedBefore; // sisi kanan sprite
    if (count) {
      const span = rowRight-rowLeft;
      const firstWidth = firstEnd-rowLeft, secondWidth = rowRight-secondStart;
      const gapCenter = (firstEnd+secondStart)/2;
      // Dua kelompok yang cukup seimbang, dipisahkan celah dekat tengah baris.
      const split = runs === 2 && Math.min(firstWidth,secondWidth) >= Math.max(firstWidth,secondWidth)*0.25 &&
        Math.abs(gapCenter-(rowLeft+rowRight)/2) <= span*0.25;
      profile.push({y,left:rowLeft,right:rowRight,width:span,count,runs,split});
      left = Math.min(left,rowLeft);
      right = Math.max(right,rowRight);
      top = Math.min(top,y);
      bottom = y+1;
      foot = {x:(rowLeft+rowRight)/2,y:y+1};
      pixelCount += count;
      sumY += (y+0.5)*count;
    } else {
      profile.push({y,left:null,right:null,width:0,count:0,runs:0,split:false});
    }
  }
  for (const occupied of previous) perimeter += occupied; // sisi bawah sprite
  if (!pixelCount) throw new Error('Sprite sepenuhnya transparan.');

  const bounds = {left,top,right,bottom,width:right-left,height:bottom-top};
  const anatomy = estimateCharacterAnatomy(profile,bounds);
  return {
    width,height,bounds, pixelCount, transparentCount:width*height-pixelCount,
    center:{x:(left+right)/2,y:(top+bottom)/2},
    centroid:{x:sumX/pixelCount,y:sumY/pixelCount},
    foot, silhouette:{perimeter,density:pixelCount/(bounds.width*bounds.height),rows:profile},
    palette:[...palette.values()].sort((a,b) => b.count-a.count || a.color.localeCompare(b.color)),
    anatomy
  };
}

// Heuristik siluet, bukan segmentasi semantik: cari penyempitan yang diapit
// bagian lebih lebar (leher) dan pemisahan dua kelompok bawah (kaki).
// Tidak ada ukuran, warna, nama karakter, atau indeks baris aset tertentu.
function estimateCharacterAnatomy(profile, bounds) {
  const {top,bottom,height,width} = bounds;
  const empty = {neckY:null,legY:null,regions:[],status:'unresolved'};
  if (height < 6 || width < 2) return empty;
  const band = Math.max(1, Math.round(height*0.08));
  const average = (start,end) => {
    let sum = 0;
    for (let y=start;y<end;y++) sum += profile[y].width;
    return sum/(end-start);
  };

  let neckY = null, best = 0;
  for (let y=top+band;y<Math.min(bottom-band,top+height*0.6);) {
    const narrow = profile[y].width;
    // Sekelompok baris dengan lebar sama adalah satu kandidat.
    let end=y+1;
    while (end<bottom && profile[end].width===narrow) end++;
    if (end+band<=bottom && end-y<=height*0.2) {
      const above = average(y-band,y), below = average(end,end+band);
      const reference = Math.min(above,below);
      if (narrow && reference >= 2 && narrow <= reference*0.8) {
        const score = 1-narrow/reference;
        if (score > best) { best = score; neckY = (y+end)/2; }
      }
    }
    y=end;
  }
  const minSplit = Math.max(2, Math.ceil(height*0.12));
  let legY = null, start = null;
  // Cari rentetan baris yang benar-benar bercabang di bagian bawah.
  for (let y=Math.max(top+Math.floor(height/2),Math.ceil(neckY ?? top));y<=bottom;y++) {
    if (y<bottom && profile[y].split) {
      if (start === null) start = y;
    } else if (start !== null) {
      const before = profile[start-1];
      if (y-start >= minSplit && y >= bottom-band &&
          before?.runs === 1 && before.width >= profile[start].width*0.7) {
        legY = start; break;
      }
      start = null;
    }
  }
  if (neckY !== null && legY !== null && legY <= Math.ceil(neckY)) legY = null;

  function region(name, start, end) {
    let left=Infinity, right=-Infinity, first=Infinity, last=-Infinity, pixels=0;
    for (let y=start;y<end;y++) {
      const row=profile[y];
      if (!row.count) continue;
      left=Math.min(left,row.left); right=Math.max(right,row.right);
      first=Math.min(first,y); last=Math.max(last,y+1); pixels+=row.count;
    }
    if (!pixels) return null;
    return {name,left,top:first,right,bottom:last,pixelCount:pixels,
      heightRatio:(last-first)/height,widthRatio:(right-left)/width};
  }
  const regions = [];
  if (neckY !== null) regions.push(region('head',top,Math.ceil(neckY)));
  if (neckY !== null && legY !== null) regions.push(region('torso',Math.ceil(neckY),legY));
  if (legY !== null) regions.push(region('legs',legY,bottom));
  return {neckY,legY,regions:regions.filter(Boolean),
    status:neckY !== null && legY !== null ? 'estimated' :
      neckY !== null || legY !== null ? 'partial' : 'unresolved'};
}
