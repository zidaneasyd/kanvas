'use strict';

function createCharacterInspector(button, panel, preview, fields) {
  let asset = null, open = false;
  const names = {head:'Kepala',torso:'Badan',legs:'Kaki'};
  const number = value => value.toFixed(1).replace(/\.0$/,'');
  const point = ({x,y}) => number(x) + ', ' + number(y);
  function updatePanel() {
    const a = asset.analysis, b = a.bounds;
    fields.name.textContent = asset.name;
    fields.dimensions.textContent = a.width + ' × ' + a.height + ' px';
    fields.bounds.textContent = b.width + ' × ' + b.height + ' px · (' + b.left + ', ' + b.top + ')';
    fields.pixels.textContent = a.pixelCount + ' / ' + a.width*a.height;
    fields.center.textContent = point(a.center);
    fields.centroid.textContent = point(a.centroid);
    fields.foot.textContent = point(a.foot);
    fields.silhouette.textContent = Math.round(a.silhouette.density*100) + '% terisi · keliling ' +
      a.silhouette.perimeter + ' px';
    fields.anatomy.textContent = a.anatomy.status === 'estimated' ? 'Perkiraan dari siluet, bukan pemisahan piksel.' :
      a.anatomy.status === 'partial' ? 'Hanya sebagian batas anatomi terdeteksi.' :
      'Batas anatomi tidak cukup jelas.';
    fields.regions.textContent = a.anatomy.regions.map(r => names[r.name] + ': ' +
      Math.round(r.heightRatio*100) + '% tinggi · ' + Math.round(r.widthRatio*100) + '% lebar').join('\n');
    fields.palette.textContent = a.palette.filter(entry=>entry.count).length + ' / ' + a.palette.length + ' warna digunakan';
    // Batasi jumlah elemen DOM, tetapi histogram lengkap tetap tersimpan di analysis.palette.
    fields.swatches.replaceChildren();
    for (const entry of a.palette.slice(0,128)) {
      const item = document.createElement('li'), swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.backgroundColor = entry.color;
      item.append(swatch, entry.color + ' · ' + entry.count + ' px (' +
        (100*entry.count/a.pixelCount).toFixed(1) + '%)');
      fields.swatches.append(item);
    }
    if (a.palette.length > 128) {
      const item = document.createElement('li');
      item.textContent = '+ ' + (a.palette.length-128) + ' warna lain';
      fields.swatches.append(item);
    }
    drawPreview(a,b);
  }

  function drawPreview(a,b) {
    const ctx = preview.getContext('2d');
    const w = preview.width, h = preview.height;
    const fit = Math.min((w-28)/b.width,(h-28)/b.height);
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    const ox = Math.floor((w-b.width*scale)/2), oy = Math.floor((h-b.height*scale)/2);
    const x = px => ox+(px-b.left)*scale, y = py => oy+(py-b.top)*scale;
    ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(asset.image,b.left,b.top,b.width,b.height,ox,oy,b.width*scale,b.height*scale);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#70bdff';
    ctx.strokeRect(ox,oy,b.width*scale,b.height*scale);
    for (const r of a.anatomy.regions) {
      ctx.strokeStyle = '#ffcc66';
      ctx.setLineDash([4,3]);
      ctx.strokeRect(x(r.left),y(r.top),(r.right-r.left)*scale,(r.bottom-r.top)*scale);
    }
    ctx.setLineDash([]);
    // Tiga penanda independen agar anchor asli tidak berubah oleh perkiraan anatomi.
    function marker(p,color,kind) {
      const px=x(p.x), py=y(p.y);
      ctx.strokeStyle=color;
      ctx.beginPath();
      if (kind === 'cross') {
        ctx.moveTo(px-5,py); ctx.lineTo(px+5,py);
        ctx.moveTo(px,py-5); ctx.lineTo(px,py+5);
      } else if (kind === 'diamond') {
        ctx.moveTo(px,py-4); ctx.lineTo(px+4,py); ctx.lineTo(px,py+4);
        ctx.lineTo(px-4,py); ctx.closePath();
      } else {
        ctx.moveTo(px-5,py-4); ctx.lineTo(px,py); ctx.lineTo(px+5,py-4);
      }
      ctx.stroke();
    }
    marker(a.center,'#70bdff','cross');
    marker(a.centroid,'#f4f4f4','diamond');
    marker(a.foot,'#65e6a3','foot');
  }

  function setOpen(next) {
    open = Boolean(next && asset);
    panel.hidden = !open;
    button.setAttribute('aria-expanded',String(open));
    button.setAttribute('aria-pressed',String(open));
    if (open) updatePanel();
  }
  button.disabled = true;
  setOpen(false);
  button.onclick = () => setOpen(!open);
  fields.close.onclick = () => { setOpen(false); button.focus(); };
  return {
    setAsset(next) {
      asset = next;
      button.disabled = !asset;
      if (!asset) setOpen(false);
      else if (open) updatePanel();
    }
  };
}
