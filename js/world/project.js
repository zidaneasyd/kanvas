'use strict';

const WorldProject = (() => {
  const format='kanvas-project', version=3, mode='procedural-sprite';
  function build(world,state,character) {
    return {format,version,mode,...world.snapshot(),state,character:character||null};
  }

  // Migrasi peta/portal branch sprite v1/v2. Gambar dan objek latihan tidak
  // dibawa; JSON karakter prosedural yang sudah aktif boleh dipertahankan.
  function migrate(old) {
    const state=old.state||{};
    const records=Array.isArray(old.maps)?old.maps:[];
    const maps=records.map(m=>({id:m.id,name:m.name,polygon:m.contour||m.polygon,savedAt:m.savedAt}));
    const active=state.contour||state.polygon||null;
    let activeMapId=state.mapId||null;
    if(active && !maps.some(m=>m.id===activeMapId)) {
      const found=maps.find(m=>WorldMaps.validContour(m.polygon)&&WorldMaps.signature(m.polygon)===WorldMaps.signature(active));
      activeMapId=found?.id||null;
    }
    const portalRecords=records.map(m=>({id:m.id,portals:Array.isArray(m.portals)?m.portals:[]}));
    // Versi lama menyimpan dua endpoint terpisah; hanya pasangan resiprokal sah.
    const links=[],used=new Set();
    for(const m of portalRecords) for(const p of m.portals) {
      const dest=portalRecords.find(r=>r.id===p?.targetMapId);
      const other=dest?.portals.find(q=>q?.id===p.targetPortalId&&q.targetMapId===m.id&&q.targetPortalId===p.id);
      if(!other||used.has(m.id+'/'+p.id)||used.has(dest.id+'/'+other.id)) continue;
      used.add(m.id+'/'+p.id); used.add(dest.id+'/'+other.id);
      const segment=q=>[q.u1,q.v1,q.u2,q.v2];
      links.push({id:'PRT-'+(links.length+1),a:{mapId:m.id,segment:segment(p)},b:{mapId:dest.id,segment:segment(other)}});
    }
    const position=state.player&&Number.isFinite(state.player.u)&&Number.isFinite(state.player.v)?
      {u:state.player.u,v:state.player.v,facing:{x:state.player.x??0,y:state.player.y??1}}:null;
    const camera=state.camera;
    return {format,version,mode,maps,links,character:null,state:{
      polygon:active,mapId:activeMapId,cropped:state.cropped===true,ghost:state.ghost===true,
      camera:camera?.center?camera:null,following:state.following===true,
      showFootprint:state.showAreas===true,animating:state.animating===true,player:position
    }};
  }
  function parse(data) {
    if(!data||data.format!==format) throw new Error('Format projek Kanvas tidak valid.');
    const legacy=data.version===1||data.version===2;
    const p=legacy?migrate(data):data;
    if(p.version!==version||p.mode!==mode||!p.state||typeof p.state!=='object')
      throw new Error('Versi projek tidak didukung.');
    const world=WorldMaps.createStore();
    world.replace({maps:p.maps,links:p.links,graphSlots:p.graphSlots,graphPositions:p.graphPositions});
    const s={...p.state};
    if(s.mapId==='')s.mapId=null;
    if(s.polygon!==null&&!WorldMaps.validContour(s.polygon)) throw new Error('Kontur aktif tidak valid.');
    // Old JSON may have a saved map without an identifier. Only infer the
    // active ID when that exact original record lacked one.
    if(s.mapId==null&&s.polygon&&p.maps.some(m=>(m.id==null||m.id==='')&&WorldMaps.signature(m.polygon)===WorldMaps.signature(s.polygon))) {
      s.mapId=world.find(s.polygon)?.id||null;
    }
    if(s.mapId!=null&&(!world.get(s.mapId)||!s.polygon||
        WorldMaps.signature(world.get(s.mapId).polygon)!==WorldMaps.signature(s.polygon))) throw new Error('Peta aktif tidak cocok.');
    const view=s.camera;
    if(view!==null&&view!==undefined&&(!Array.isArray(view.center)||view.center.length!==2||
        !view.center.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)||
        !Number.isFinite(view.zoom)||view.zoom<0.025||view.zoom>4)) throw new Error('Kamera projek tidak valid.');
    const raw=p.character??null;
    // Validasi dan bangun sprite sebelum mengganti state aplikasi.
    const asset=raw===null?null:readCharacterAsset(raw);
    return {world,state:s,raw,asset,legacy};
  }
  return {build,parse};
})();
