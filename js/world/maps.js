'use strict';

// Model dunia tidak bergantung pada Canvas, kamera, maupun sumber sprite.
const WorldMaps = (() => {
  const MAX_MAPS = 200, MAX_LINKS = 2000, MAX_BOARD = Math.ceil(Math.sqrt(MAX_MAPS+1));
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
  function validSegment(seg,points) {
    return Array.isArray(seg)&&seg.length===4&&seg.every(Number.isFinite)&&
      ((seg[0]===seg[2])!==(seg[1]===seg[3]))&&length(seg)>=1&&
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
  function segmentAt(edge,point,width=2) {
    const axis=edge[0]===edge[2]?1:0;
    const lo=Math.min(edge[axis],edge[axis+2]),hi=Math.max(edge[axis],edge[axis+2]);
    const size=Math.min(width,hi-lo);
    const start=clamp(Math.round(point[axis]-size/2),lo,hi-size);
    const out=edge.slice();
    out[axis]=start; out[axis+2]=start+size;
    return out;
  }

  function createStore() {
    let maps=[],links=[],graphSlots=[];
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
    function checkEndpoint(endpoint,ignoreId=null) {
      const map=get(endpoint?.mapId);
      if(!map||!validSegment(endpoint.segment,map.polygon)) throw new Error('Portal harus berada di ruas kontur minimal satu petak.');
      if(portals(map.id).some(p=>p.id!==ignoreId&&overlap(p.segment,endpoint.segment))) throw new Error('Ruas portal bertumpuk.');
      return {mapId:map.id,segment:endpoint.segment.slice()};
    }
    function link(a,b,id) {
      if(links.length>=MAX_LINKS) throw new Error('Batas jumlah portal tercapai.');
      if(a?.mapId===b?.mapId) throw new Error('Pilih peta tujuan yang berbeda.');
      const aa=checkEndpoint(a),bb=checkEndpoint(b);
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
    function updateLink(id,a,b) {
      const index=links.findIndex(l=>l.id===id);
      if(index<0)throw new Error('Sambungan tidak ditemukan.');
      if(a?.mapId===b?.mapId)throw new Error('Pilih peta tujuan yang berbeda.');
      // Validate both endpoints before mutating the pair; retain its identity.
      const record={id,a:checkEndpoint(a,id),b:checkEndpoint(b,id)};
      links[index]=record;return record;
    }
    function unlink(id) { links=links.filter(l=>l.id!==id); }
    function remove(id) {
      graphSlots=graphSlots.filter(s=>s.mapId!==id);
      maps=maps.filter(m=>m.id!==id);
      links=links.filter(l=>l.a.mapId!==id&&l.b.mapId!==id);
    }
    const validSlot=(u,v)=>Number.isInteger(u)&&Number.isInteger(v)&&u>=0&&v>=0&&u<MAX_BOARD&&v<MAX_BOARD;
    function setGraphSlots(slots) {
      if(!Array.isArray(slots)||slots.length>MAX_MAPS)throw new Error('Susunan blok tidak valid.');
      const ids=new Set(),cells=new Set(),next=[];
      for(const s of slots) {
        if(!s||!get(s.mapId)||ids.has(s.mapId)||!validSlot(s.u,s.v)||cells.has(key(s.u,s.v)))
          throw new Error('Posisi blok tidak valid atau bertumpuk.');
        ids.add(s.mapId);cells.add(key(s.u,s.v));next.push({mapId:s.mapId,u:s.u,v:s.v});
      }
      graphSlots=next;
    }
    function moveGraphSlot(mapId,u,v) {
      if(!validSlot(u,v))throw new Error('Blok tujuan tidak valid.');
      const from=graphSlots.find(s=>s.mapId===mapId);
      if(!from)throw new Error('Map belum menempati blok.');
      if(from.u===u&&from.v===v)return false;
      const other=graphSlots.find(s=>s.u===u&&s.v===v);
      if(other){other.u=from.u;other.v=from.v;}
      from.u=u;from.v=v;return true;
    }
    function snapshot() { return copy({maps,links,graphSlots}); }
    function replace(data) {
      if(!Array.isArray(data?.maps)||!Array.isArray(data?.links)||data.maps.length>MAX_MAPS||
          data.links.length>MAX_LINKS) throw new Error('Daftar peta atau portal tidak valid.');
      const previous={maps,links,graphSlots};
      try {
        maps=[]; links=[];graphSlots=[];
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
          link(l.a,l.b,l.id);
        }
        setGraphSlots(data.graphSlots===undefined?[]:data.graphSlots);
      } catch(error) { maps=previous.maps;links=previous.links;graphSlots=previous.graphSlots;throw error; }
    }
    return {all,get,find,capture,rename,portals,link,updateLink,unlink,remove,snapshot,replace,allLinks,graphSlots:()=>copy(graphSlots),setGraphSlots,moveGraphSlot};
  }
  return {createStore,validContour,signature,idOf,edges,project,segmentAt,validSegment,overlap,inward,length};
})();
