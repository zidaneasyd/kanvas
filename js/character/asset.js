'use strict';

// Satu simbol Unicode mewakili satu piksel. Titik adalah ruang transparan.
function readCharacterAsset(data) {
  const {name, palette, rows} = data || {};
  if (typeof name !== 'string' || !name.trim() || !palette || typeof palette !== 'object' ||
      Array.isArray(palette) || !Array.isArray(rows) || !rows.length) {
    throw new Error('JSON perlu name, palette, dan rows.');
  }
  const colors = new Map();
  for (const [symbol,color] of Object.entries(palette)) {
    if ([...symbol].length !== 1 || symbol === '.' || typeof color !== 'string' ||
        !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Gunakan satu simbol per warna #RRGGBB.');
    colors.set(symbol,color);
  }
  if (!rows.every(row => typeof row === 'string' && row.length)) {
    throw new Error('Setiap baris harus berisi teks.');
  }
  const width = [...rows[0]].length, height = rows.length;
  if (width > 4096 || height > 4096) throw new Error('Ukuran sprite melebihi 4096 piksel per sisi.');
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  const ctx = image.getContext('2d');
  const analysis = analyzeCharacterPixels(rows, colors, (x,y,color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,1,1);
  });
  return {name:name.trim(), image, footX:analysis.foot.x, footY:analysis.foot.y, analysis};
}
