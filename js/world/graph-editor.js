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
  function available(store,selection,width,ignoreId=null) {
    if(!selection||!Number.isInteger(width)||width<WorldMaps.minPortalWidth)return null;
    const {mapId,edge,point}=selection;
    const axis=edge[0]===edge[2]?1:0;
    const min=Math.min(edge[axis],edge[axis+2]),max=Math.max(edge[axis],edge[axis+2]);
    const occupied=store.portals(mapId).filter(p=>p.id!==ignoreId).map(p=>p.segment);
    let best=null,distance=Infinity;
    for(let start=Math.ceil(min);start+width<=max;start++) {
      const seg=edge.slice();seg[axis]=start;seg[axis+2]=start+width;
      if(occupied.some(p=>WorldMaps.overlap(seg,p)))continue;
      const d=Math.abs(start+width/2-point[axis]);
      if(d<distance){distance=d;best=seg;}
    }
    return best?{mapId,segment:best}:null;
  }
  function maxWidth(store,selection,ignoreId=null) {
    if(!selection)return 0;
    for(let w=Math.min(Polygon.maxSize,Math.floor(WorldMaps.length(selection.edge)));w>=WorldMaps.minPortalWidth;w--)
      if(available(store,selection,w,ignoreId))return w;
    return 0;
  }
  function preferredWidth(store,selection,ignoreId=null) {
    return Math.min(WorldMaps.defaultPortalWidth,maxWidth(store,selection,ignoreId));
  }
  function nearestTarget(store,layout,source,targetId,width,ignoreId=null) {
    const gm=layout.maps.find(m=>m.id===targetId),from=layout.maps.find(m=>m.id===source.mapId);
    if(!gm||!from||targetId===source.mapId)return null;
    const target=store.get(targetId),sourcePoint=mid(segmentPoints(from,source.segment));
    let best=null,score=Infinity;
    for(const edge of WorldMaps.edges(target.polygon)) {
      const [a,b]=segmentPoints(gm,edge),q=WorldMaps.project(sourcePoint,[...a,...b]);
      const selection={mapId:targetId,edge,point:toMap(gm,q.point)};
      const candidate=available(store,selection,width,ignoreId);
      if(!candidate)continue;
      const p=mid(segmentPoints(gm,candidate.segment));
      const aUV=WorldLayout.unproject(p),bUV=WorldLayout.unproject(sourcePoint);
      const d=Math.abs(aUV[0]-bUV[0])+Math.abs(aUV[1]-bUV[1]);
      if(d<score){score=d;best=selection;}
    }
    return best;
  }
  function fromEndpoint(store,endpoint) {
    const s=endpoint.segment,axis=s[0]===s[2]?1:0,other=1-axis;
    const edge=WorldMaps.edges(store.get(endpoint.mapId).polygon).find(e=>
      e[other]===e[other+2]&&e[other]===s[other]&&
      Math.min(e[axis],e[axis+2])<=Math.min(s[axis],s[axis+2])&&
      Math.max(e[axis],e[axis+2])>=Math.max(s[axis],s[axis+2]));
    return edge?{mapId:endpoint.mapId,edge,point:mid([s.slice(0,2),s.slice(2)])}:null;
  }
  function pickLink(layout,point,tolerance) {
    let best=null,distance=tolerance;
    const check=(link,a,b)=>{
      const q=WorldMaps.project(point,[...a,...b]).point;
      const d=Math.hypot(point[0]-q[0],point[1]-q[1]);
      if(d<=distance){distance=d;best=link.id;}
    };
    // Existing striped portal segments have priority over adjacent cables.
    for(const link of layout.links)for(const e of [link.a,link.b])check(link,...e.segment);
    if(best!==null)return best;
    for(const link of layout.links)for(let i=1;i<link.path.length;i++)check(link,link.path[i-1],link.path[i]);
    return best;
  }
  return {toGraph,toMap,segmentPoints,mid,snap,available,maxWidth,preferredWidth,nearestTarget,fromEndpoint,pickLink};
})();
