'use strict';

function createCharacterInspector(button, panel, preview, fields) {
  let asset = null, open = false, selected=null;
  const names = {head:'Kepala',torso:'Badan',legs:'Kaki'};
  const number = value => Number(value.toFixed(2)).toString();
  const point = ({x,y}) => number(x) + ', ' + number(y);
  function updatePanel() {
    const frame=asset.pack?.frames.get(selected)||asset;
    const a=frame.analysis, b=a.bounds;
    fields.name.textContent = asset.name;
    fields.dimensions.textContent = a.width + ' × ' + a.height + ' px';
    fields.bounds.textContent = b.width + ' × ' + b.height + ' px · (' + b.left + ', ' + b.top + ')';
    fields.pixels.textContent = a.pixelCount + ' / ' + a.width*a.height;
    fields.center.textContent = point(a.center);
    fields.centroid.textContent = point(a.centroid);
    fields.foot.textContent = point(a.foot);
    fields.anchor.textContent = point({x:frame.footX,y:frame.footY});
    fields.anchorLabel.hidden=fields.anchor.hidden=!asset.pack;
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
    drawPreview(frame,a,b);
  }

  function drawPreview(frame,a,b) {
    const ctx = preview.getContext('2d');
    const w = preview.width, h = preview.height;
    const left=Math.min(b.left,Math.floor(frame.footX)),top=Math.min(b.top,Math.floor(frame.footY));
    const right=Math.max(b.right,Math.ceil(frame.footX)),bottom=Math.max(b.bottom,Math.ceil(frame.footY));
    const width=right-left,height=bottom-top;
    const fit=Math.min((w-28)/width,(h-28)/height);
    const scale=fit>=1?Math.floor(fit):fit;
    const ox=Math.floor((w-width*scale)/2),oy=Math.floor((h-height*scale)/2);
    const x=px=>ox+(px-left)*scale,y=py=>oy+(py-top)*scale;
    ctx.clearRect(0,0,w,h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame.image,left,top,width,height,ox,oy,width*scale,height*scale);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#70bdff';
    ctx.strokeRect(x(b.left),y(b.top),b.width*scale,b.height*scale);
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
    marker({x:frame.footX,y:frame.footY},'#65e6a3','foot');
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
  fields.frame.onchange=()=>{
    if(asset?.pack?.frames.has(fields.frame.value)) {
      selected=fields.frame.value;
      if(open)updatePanel();
    }
  };
  return {
    setAsset(next) {
      asset = next;
      selected=asset?.pack?.primary??null;
      fields.frameLabel.hidden=!asset?.pack;
      fields.frame.replaceChildren();
      if(asset?.pack) {
        fields.frameSummary.textContent=asset.pack.frames.size+' frame · '+asset.pack.animations.size+' animasi';
        for(const id of asset.pack.frames.keys()) {
          const option=document.createElement('option');
          option.value=id;option.textContent=id;fields.frame.append(option);
        }
        fields.frame.value=selected;
      }
      button.disabled = !asset;
      if (!asset) setOpen(false);
      else if (open) updatePanel();
    }
  };
}
