'use strict';

// Satu simbol Unicode mewakili satu piksel. Titik adalah ruang transparan.
const CharacterAssetFormat = (() => {
  const directions=['S','SE','E','NE','N','NW','W','SW'];
  const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
  const validId=id=>typeof id==='string'&&id.length>0&&id.length<=120;
  function readPalette(palette) {
    if(!record(palette))throw new Error('JSON perlu palette.');
    const colors=new Map();
    for(const [symbol,color] of Object.entries(palette)) {
      if([...symbol].length!==1||symbol==='.'||typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))
        throw new Error('Gunakan satu simbol per warna #RRGGBB.');
      colors.set(symbol,color);
    }
    return colors;
  }
  function dimensions(rows) {
    if(!Array.isArray(rows)||!rows.length||!rows.every(row=>typeof row==='string'&&row.length))
      throw new Error('Setiap baris harus berisi teks.');
    const width=[...rows[0]].length,height=rows.length;
    if(width>4096||height>4096)throw new Error('Ukuran sprite melebihi 4096 piksel per sisi.');
    return {width,height};
  }
  function readFrame(data,colors) {
    const {rows,anchor}=data||{};
    const {width,height}=dimensions(rows);
    if(anchor!==undefined&&(!Array.isArray(anchor)||anchor.length!==2||
        !anchor.every(Number.isFinite)||anchor[0]<0||anchor[0]>width||anchor[1]<0||anchor[1]>height))
      throw new Error('Anchor frame berada di luar dimensi.');
    const image=document.createElement('canvas');
    image.width=width;image.height=height;
    const ctx=image.getContext('2d');
    const analysis=analyzeCharacterPixels(rows,colors,(x,y,color)=>{
      ctx.fillStyle=color;ctx.fillRect(x,y,1,1);
    });
    return {image,analysis,footX:anchor?.[0]??analysis.foot.x,footY:anchor?.[1]??analysis.foot.y};
  }

  function readPack(data,colors) {
    if(data.format!=='kanvas-character'||data.version!==2||!record(data.frames)||
        !record(data.poses)||!record(data.animations)||!record(data.directionMap))
      throw new Error('Format karakter animasi perlu kanvas-character versi 2.');
    const entries=Object.entries(data.frames);
    if(!entries.length||entries.length>2048)throw new Error('Jumlah frame karakter tidak valid.');
    let pixels=0;
    for(const [id,frame] of entries) {
      if(!validId(id)||!record(frame))throw new Error('ID atau data frame tidak valid.');
      const {width,height}=dimensions(frame.rows);
      pixels+=width*height;
      if(pixels>16777216)throw new Error('Jumlah piksel frame karakter terlalu besar.');
    }
    const frames=new Map(entries.map(([id,frame])=>[id,readFrame(frame,colors)]));
    const poses=new Map(),animations=new Map(),directionMap=new Map();
    for(const [id,frame] of Object.entries(data.poses)) {
      if(!validId(id)||!frames.has(frame))throw new Error('Pose merujuk frame yang tidak tersedia.');
      poses.set(id,frame);
    }
    for(const [id,clip] of Object.entries(data.animations)) {
      if(!validId(id)||!record(clip)||!Array.isArray(clip.frames)||!clip.frames.length||
          clip.frames.length>4096||(clip.loop!==undefined&&typeof clip.loop!=='boolean'))
        throw new Error('Animasi tidak valid: '+id);
      let total=0;
      const timeline=clip.frames.map(entry=>{
        const duration=entry?.duration_ms;
        if(!frames.has(entry?.frame)||!Number.isFinite(duration)||duration<1||duration>60000)
          throw new Error('Frame atau durasi animasi tidak valid: '+id);
        total+=duration;
        return {id:entry.frame,end:total};
      });
      animations.set(id,{timeline,total,loop:clip.loop!==false});
    }
    if(Object.keys(data.directionMap).length!==directions.length)throw new Error('directionMap perlu delapan arah.');
    for(const direction of directions) {
      const rule=data.directionMap[direction];
      if(!record(rule)||!poses.has(rule.pose)||
          (rule.idle!==undefined&&!animations.has(rule.idle))||
          (rule.run!==undefined&&!animations.has(rule.run))||
          ![true,false,'last'].includes(rule.mirror))
        throw new Error('Pemetaan arah tidak valid: '+direction);
      directionMap.set(direction,{pose:rule.pose,idle:rule.idle,run:rule.run,mirror:rule.mirror});
    }
    const primary=poses.get(directionMap.get('S').pose);
    return {...frames.get(primary),pack:{frames,poses,animations,directionMap,primary}};
  }
  return {readPalette,readFrame,readPack};
})();

function readCharacterAsset(data) {
  const {name,palette,rows}=data||{};
  if(typeof name!=='string'||!name.trim())throw new Error('JSON perlu name, palette, dan rows atau frames.');
  const colors=CharacterAssetFormat.readPalette(palette);
  const pack=data.format==='kanvas-character'||data.frames!==undefined;
  const appearance=pack?CharacterAssetFormat.readPack(data,colors):
    CharacterAssetFormat.readFrame({rows},colors);
  return {name:name.trim(),...appearance};
}
