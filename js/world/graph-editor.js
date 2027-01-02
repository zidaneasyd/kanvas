'use strict';

// Work in original grid coordinates; graph translations are display only.
const GraphPortal = (() => {
  const toGraph=(map,p)=>WorldLayout.project([p[0]+map.offset[0],p[1]+map.offset[1]]);
  function toMap(map,p) {
    const [u,v]=WorldLayout.unproject(p);
    return [u-map.offset[0],v-map.offset[1]];
  }
  function segmentPoints(map,s){return [toGraph(map,s.slice(0,2)),toGraph(map,s.slice(2))];}
  const mid=points=>[(points[0][0]+points[1][0])/2,(points[0][1]+points[1][1])/2];
  function snap(store,layout,point,tolerance,only=null) {
    let best=null,distance=tolerance;
    for(const gm of layout.maps) {
      if(only&&gm.id!==only)continue;
      const map=store.get(gm.id);
      for(const edge of WorldMaps.edges(map.polygon)) {
        const [a,b]=segmentPoints(gm,edge),q=WorldMaps.project(point,[...a,...b]);
        const d=Math.hypot(q.point[0]-point[0],q.point[1]-point[1]);
        if(d<=distance) {
          distance=d;best={mapId:gm.id,edge,point:toMap(gm,q.point)};
        }
      }
    }
    return best;
  }
  // Enumerate legal integer starts; existing occupied portal intervals are
  // respected even when imported endpoints use fractional grid coordinates.
  function available(store,selection,width) {
    if(!selection||!Number.isInteger(width)||width<1)return null;
    const {mapId,edge,point}=selection;
    const axis=edge[0]===edge[2]?1:0;
    const min=Math.min(edge[axis],edge[axis+2]),max=Math.max(edge[axis],edge[axis+2]);
    const occupied=store.portals(mapId).map(p=>p.segment);
    let best=null,distance=Infinity;
    for(let start=Math.ceil(min);start+width<=max;start++) {
      const seg=edge.slice();seg[axis]=start;seg[axis+2]=start+width;
      if(occupied.some(p=>WorldMaps.overlap(seg,p)))continue;
      const d=Math.abs(start+width/2-point[axis]);
      if(d<distance){distance=d;best=seg;}
    }
    return best?{mapId,segment:best}:null;
  }
  function maxWidth(store,selection) {
    if(!selection)return 0;
    for(let w=Math.min(Polygon.maxSize,Math.floor(WorldMaps.length(selection.edge)));w>0;w--)
      if(available(store,selection,w))return w;
    return 0;
  }
  function nearestTarget(store,layout,source,targetId,width) {
    const gm=layout.maps.find(m=>m.id===targetId),from=layout.maps.find(m=>m.id===source.mapId);
    if(!gm||!from||targetId===source.mapId)return null;
    const target=store.get(targetId),sourcePoint=mid(segmentPoints(from,source.segment));
    let best=null,score=Infinity;
    for(const edge of WorldMaps.edges(target.polygon)) {
      const [a,b]=segmentPoints(gm,edge),q=WorldMaps.project(sourcePoint,[...a,...b]);
      const selection={mapId:targetId,edge,point:toMap(gm,q.point)};
      const candidate=available(store,selection,width);
      if(!candidate)continue;
      const p=mid(segmentPoints(gm,candidate.segment));
      const d=Math.abs(p[0]-sourcePoint[0])+Math.abs(p[1]-sourcePoint[1]);
      if(d<score){score=d;best=selection;}
    }
    return best;
  }
  return {toGraph,toMap,segmentPoints,mid,snap,available,maxWidth,nearestTarget};
})();
