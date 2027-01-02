'use strict';

// Model dunia tidak bergantung pada Canvas, kamera, maupun sumber sprite.
const WorldMaps = (() => {
  const MAX_MAPS = 200, MAX_LINKS = 2000, MIN_PORTAL_WIDTH = 3;
  const copy = value => JSON.parse(JSON.stringify(value));
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const key = (u,v) => u+','+v;

  function validContour(points) {
    const size = Polygon.maxSize;
    if (!Array.isArray(points) || points.length<4 || points.length>(size+1)**2 ||
        !points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&Math.abs(n)<1e7))) return false;
    for (const axis of [0,1]) {
      const values=points.map(p=>p[axis]), span=Math.max(...values)-Math.min(...values);
      if (!span || span>size) return false;
    }
    const visited=new Set();
    for (let i=0;i<points.length;i++) {
      let [u,v]=points[i];
      const [a,b]=points[(i+1)%points.length];
      if ((u===a)===(v===b)) return false;
      while (u!==a || v!==b) {
        const k=key(u,v);
        if (visited.has(k)) return false;
        visited.add(k);
        u+=Math.sign(a-u); v+=Math.sign(b-v);
      }
    }
    return Polygon.area(points)>0;
  }

  // Identitas tidak berubah jika urutan titik awal/arah kontur berubah.
  // Koordinat dunia tetap bagian dari identitas agar peta bergeser tidak
  // menggunakan portal pada koordinat yang salah.
  function signature(points) {
    let start=0;
    for(let i=1;i<points.length;i++) {
      if (points[i][0]<points[start][0] ||
          (points[i][0]===points[start][0]&&points[i][1]<points[start][1])) start=i;
    }
    const serialize=dir=>Array.from({length:points.length},(_,i)=>
      points[(start+dir*i+points.length)%points.length].join(',')).join(';');
    const a=serialize(1), b=serialize(-1);
    return a<b?a:b;
  }
  function idOf(points) {
    let h=2166136261;
    for (const ch of signature(points)) h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
    return 'MAP-'+h.toString(36).toUpperCase().padStart(7,'0');
  }

  function edges(points) {
    return points.map(([u,v],i)=>[u,v,...points[(i+1)%points.length]]);
  }
  function length(seg) { return Math.hypot(seg[2]-seg[0],seg[3]-seg[1]); }
  function project(point,seg) {
    const [u,v,a,b]=seg, du=a-u,dv=b-v;
    const t=clamp(((point[0]-u)*du+(point[1]-v)*dv)/(du*du+dv*dv),0,1);
    return {point:[u+t*du,v+t*dv],t};
  }
  function onEdge(seg,edge) {
    if (seg[0]===seg[2]) {
      return edge[0]===edge[2]&&seg[0]===edge[0]&&
        Math.min(seg[1],seg[3])>=Math.min(edge[1],edge[3])&&Math.max(seg[1],seg[3])<=Math.max(edge[1],edge[3]);
    }
    return edge[1]===edge[3]&&seg[1]===edge[1]&&
      Math.min(seg[0],seg[2])>=Math.min(edge[0],edge[2])&&Math.max(seg[0],seg[2])<=Math.max(edge[0],edge[2]);
  }
  function validSegment(seg,points,minWidth=MIN_PORTAL_WIDTH) {
    return Array.isArray(seg)&&seg.length===4&&seg.every(Number.isFinite)&&
      ((seg[0]===seg[2])!==(seg[1]===seg[3]))&&length(seg)>=minWidth&&
      edges(points).some(edge=>onEdge(seg,edge));
  }
  function overlap(a,b) {
    const axis=a[0]===a[2]?1:0;
    if (b[1-axis]!==b[3-axis]||a[1-axis]!==b[1-axis]) return false;
    return Math.max(Math.min(a[axis],a[axis+2]),Math.min(b[axis],b[axis+2])) <
      Math.min(Math.max(a[axis],a[axis+2]),Math.max(b[axis],b[axis+2]));
  }
  function inward(seg,contains) {
    const u=(seg[0]+seg[2])/2,v=(seg[1]+seg[3])/2;
    for(const [du,dv] of (seg[0]===seg[2]?[[1,0],[-1,0]]:[[0,1],[0,-1]])) {
      if(contains(Math.floor(u+du*0.5),Math.floor(v+dv*0.5))) return [du,dv];
    }
    return null;
  }
  function segmentAt(edge,point,width=MIN_PORTAL_WIDTH) {
    const axis=edge[0]===edge[2]?1:0;
    const lo=Math.min(edge[axis],edge[axis+2]),hi=Math.max(edge[axis],edge[axis+2]);
    const size=Math.min(width,hi-lo);
    const start=clamp(Math.round(point[axis]-size/2),lo,hi-size);
    const out=edge.slice();
    out[axis]=start; out[axis+2]=start+size;
    return out;
  }


  // Exact occupied tile intervals for an orthogonal integer contour. Cache
  // per immutable contour, never allocate a world-sized grid.
  const geometryCache=new WeakMap();
  function geometry(points) {
    if(geometryCache.has(points))return geometryCache.get(points);
    const us=points.map(p=>p[0]),vs=points.map(p=>p[1]);
    const left=Math.min(...us),right=Math.max(...us),top=Math.min(...vs),bottom=Math.max(...vs),rows=[];
    for(let v=top;v<bottom;v++) {
      const cuts=[];
      for(let i=0,j=points.length-1;i<points.length;j=i++) {
        const a=points[j],b=points[i];
        if((a[1]>v)!==(b[1]>v))cuts.push(a[0]);
      }
      cuts.sort((a,b)=>a-b);rows.push(cuts);
    }
    const result={left,right,top,bottom,rows};geometryCache.set(points,result);return result;
  }
  function footprintsOverlap(a,au,av,b,bu,bv) {
    const x=geometry(a),y=geometry(b);
    if(x.left+au>=y.right+bu||y.left+bu>=x.right+au)return false;
    const top=Math.max(x.top+av,y.top+bv),bottom=Math.min(x.bottom+av,y.bottom+bv);
    for(let v=top;v<bottom;v++) {
      const ar=x.rows[v-av-x.top],br=y.rows[v-bv-y.top];
      let i=0,j=0;
      while(i<ar.length&&j<br.length) {
        const l=ar[i]+au,r=ar[i+1]+au,m=br[j]+bu,n=br[j+1]+bu;
        if(l<n&&m<r)return true;
        if(r<=m)i+=2;else j+=2;
      }
    }
    return false;
  }
  const validPosition=(u,v)=>Number.isSafeInteger(u)&&Number.isSafeInteger(v)&&Math.abs(u)<1e12&&Math.abs(v)<1e12;
  // Last legacy board: 128 tiles + 8 tiles gutter. Round half-tile
  // centering of odd-sized footprints onto actual integer grid.
  function migrateSlots(maps,slots) {
    if(!Array.isArray(slots)||slots.length>MAX_MAPS)throw new Error('Susunan blok lama tidak valid.');
    const cells=new Set();
    return slots.map(s=>{
      const m=maps.find(m=>m.id===s?.mapId);
      if(!m||!Number.isInteger(s.u)||!Number.isInteger(s.v)||s.u<0||s.v<0||
         s.u>=Math.ceil(Math.sqrt(MAX_MAPS+1))||s.v>=Math.ceil(Math.sqrt(MAX_MAPS+1))||cells.has(key(s.u,s.v)))
        throw new Error('Posisi blok lama tidak valid atau bertumpuk.');
      cells.add(key(s.u,s.v));const b=geometry(m.polygon);
      return {mapId:m.id,u:Math.round(s.u*136+64-(b.left+b.right)/2),v:Math.round(s.v*136+64-(b.top+b.bottom)/2)};
    });
  }

  function createStore() {
    let maps=[],links=[],graphPositions=[];
    const all=()=>maps.slice();
    const get=id=>maps.find(m=>m.id===id)||null;
    function find(points) {
      if(!points)return null;
      const sig=signature(points);
      return maps.find(m=>signature(m.polygon)===sig)||null;
    }
    const allLinks=()=>links.slice();
    function uniqueId(points,reserved=new Set()) {
      const base=idOf(points);let id=base,n=1;
      while(get(id)||reserved.has(id))id=base+'-'+n++;
      return id;
    }
    function validName(value) {
      if(value===undefined||value===null)return '';
      if(typeof value!=='string'||/[\u0000-\u001f\u007f]/.test(value)||value.trim().length>80)
        throw new Error('Nama peta harus berupa teks maksimal 80 karakter.');
      return value.trim();
    }
    function rename(id,value) {
      const index=maps.findIndex(m=>m.id===id);
      if(index<0)throw new Error('Peta tidak ditemukan.');
      const name=validName(value),record={...maps[index]};
      if(name)record.name=name;else delete record.name;
      maps[index]=record;return record;
    }
    function capture(points) {
      if(!validContour(points)) throw new Error('Kontur peta tidak valid.');
      const existing=find(points);
      if(existing) return existing;
      if(maps.length>=MAX_MAPS) throw new Error('Batas 200 peta tersimpan tercapai.');
      const id=uniqueId(points);
      const record={id,polygon:copy(points),savedAt:Date.now(),area:Polygon.area(points)};
      maps.unshift(record);
      return record;
    }
    function portals(id) {
      return links.flatMap(link=>link.a.mapId===id?[{id:link.id,segment:link.a.segment,destination:link.b}]:
        link.b.mapId===id?[{id:link.id,segment:link.b.segment,destination:link.a}]:[]);
    }
    function checkEndpoint(endpoint,ignoreId=null,minWidth=MIN_PORTAL_WIDTH) {
      const map=get(endpoint?.mapId);
      if(!map||!validSegment(endpoint.segment,map.polygon,minWidth)) throw new Error('Portal harus berada di ruas kontur minimal '+minWidth+' petak.');
      if(portals(map.id).some(p=>p.id!==ignoreId&&overlap(p.segment,endpoint.segment))) throw new Error('Ruas portal bertumpuk.');
      return {mapId:map.id,segment:endpoint.segment.slice()};
    }
    function addLink(a,b,id,minWidth) {
      if(links.length>=MAX_LINKS) throw new Error('Batas jumlah portal tercapai.');
      if(a?.mapId===b?.mapId) throw new Error('Pilih peta tujuan yang berbeda.');
      const aa=checkEndpoint(a,null,minWidth),bb=checkEndpoint(b,null,minWidth);
      if(id===undefined) {
        let n=1;
        while(links.some(l=>l.id==='PRT-'+n)) n++;
        id='PRT-'+n;
      }
      if(typeof id!=='string'||!id||id.length>100||links.some(l=>l.id===id)) throw new Error('ID portal tidak valid.');
      const record={id,a:aa,b:bb};
      links.push(record);
      return record;
    }
    function link(a,b,id) { return addLink(a,b,id,MIN_PORTAL_WIDTH); }
    function updateLink(id,a,b) {
      const index=links.findIndex(l=>l.id===id);
      if(index<0)throw new Error('Sambungan tidak ditemukan.');
      if(a?.mapId===b?.mapId)throw new Error('Pilih peta tujuan yang berbeda.');
      // Validate both endpoints before mutating the pair; retain its identity.
      const prev=links[index],same=(x,y)=>x?.mapId===y.mapId&&JSON.stringify(x.segment)===JSON.stringify(y.segment);
      const record={id,a:checkEndpoint(a,id,same(a,prev.a)?1:MIN_PORTAL_WIDTH),
        b:checkEndpoint(b,id,same(b,prev.b)?1:MIN_PORTAL_WIDTH)};
      links[index]=record;return record;
    }
    function unlink(id) { links=links.filter(l=>l.id!==id); }
    function remove(id) {
      graphPositions=graphPositions.filter(s=>s.mapId!==id);
      maps=maps.filter(m=>m.id!==id);
      links=links.filter(l=>l.a.mapId!==id&&l.b.mapId!==id);
    }
    function canPlaceGraphMap(mapId,u,v,positions=graphPositions) {
      const m=get(mapId);
      return Boolean(m&&validPosition(u,v)&&!positions.some(p=>p.mapId!==mapId&&
        footprintsOverlap(m.polygon,u,v,get(p.mapId).polygon,p.u,p.v)));
    }
    function setGraphPositions(positions) {
      if(!Array.isArray(positions)||positions.length>MAX_MAPS)throw new Error('Susunan peta tidak valid.');
      const ids=new Set(),next=[];
      for(const p of positions) {
        if(!p||ids.has(p.mapId)||!canPlaceGraphMap(p.mapId,p.u,p.v,next))
          throw new Error('Posisi peta tidak valid atau bertumpuk.');
        ids.add(p.mapId);next.push({mapId:p.mapId,u:p.u,v:p.v});
      }
      graphPositions=next;
    }
    function moveGraphMap(mapId,u,v) {
      const from=graphPositions.find(p=>p.mapId===mapId);
      if(!from||!canPlaceGraphMap(mapId,u,v)||from.u===u&&from.v===v)return false;
      from.u=u;from.v=v;return true;
    }
    function snapshot() { return copy({maps,links,graphPositions}); }
    function replace(data) {
      if(!Array.isArray(data?.maps)||!Array.isArray(data?.links)||data.maps.length>MAX_MAPS||
          data.links.length>MAX_LINKS) throw new Error('Daftar peta atau portal tidak valid.');
      const previous={maps,links,graphPositions};
      try {
        maps=[]; links=[];graphPositions=[];
        const shapes=new Set(),reserved=new Set();
        const missing=id=>id===undefined||id===null||id==='';
        for(const m of data.maps) {
          if(!m||!validContour(m.polygon))throw new Error('Peta tidak valid.');
          if(!missing(m.id)) {
            if(typeof m.id!=='string'||m.id.length>100||reserved.has(m.id))throw new Error('Peta tidak valid atau ID ganda.');
            reserved.add(m.id);
          }
        }
        for (const m of data.maps) {
          const sig=signature(m.polygon);
          if(shapes.has(sig)) throw new Error('Kontur peta tersimpan ganda.');
          shapes.add(sig);
          const id=missing(m.id)?uniqueId(m.polygon,reserved):m.id,name=validName(m.name);
          maps.push({id,polygon:copy(m.polygon),savedAt:Number.isFinite(m.savedAt)?m.savedAt:Date.now(),area:Polygon.area(m.polygon),...(name?{name}:{})});
        }
        for (const l of data.links) {
          if(!l||typeof l.id!=='string') throw new Error('Portal tidak valid.');
          addLink(l.a,l.b,l.id,1);
        }
        setGraphPositions(data.graphPositions!==undefined?data.graphPositions:migrateSlots(maps,data.graphSlots??[]));
      } catch(error) { maps=previous.maps;links=previous.links;graphPositions=previous.graphPositions;throw error; }
    }
    return {all,get,find,capture,rename,portals,link,updateLink,unlink,remove,snapshot,replace,allLinks,graphPositions:()=>copy(graphPositions),setGraphPositions,moveGraphMap,canPlaceGraphMap};
  }
  return {minPortalWidth:MIN_PORTAL_WIDTH,geometry,footprintsOverlap,validPosition,createStore,validContour,signature,idOf,edges,project,segmentAt,validSegment,overlap,inward,length};
})();
