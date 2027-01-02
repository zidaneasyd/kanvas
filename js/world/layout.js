'use strict';

// Translasi di bidang grid yang sama; tidak ada rotasi atau skala per map.
const WorldLayout = (() => {
  const GUTTER=8;
  const project=([u,v])=>[u-v,(u+v)*0.5];
  const unproject=([x,y])=>[y+x/2,y-x/2];
  const midpoint=s=>[(s[0]+s[2])/2,(s[1]+s[3])/2];
  const bounds=points=>points.reduce((b,[x,y])=>({
    left:Math.min(b.left,x),right:Math.max(b.right,x),
    top:Math.min(b.top,y),bottom:Math.max(b.bottom,y)
  }),{left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity});
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const mul=(a,n)=>[a[0]*n,a[1]*n];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
  const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
  const manhattan=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
  // Strict crossing: shared endpoints and collinear contact aren't crossings.
  function crosses(a,b,c,d) {
    const ab=sub(b,a),cd=sub(d,c);
    return cross(ab,sub(c,a))*cross(ab,sub(d,a)) < -1e-8 &&
      cross(cd,sub(a,c))*cross(cd,sub(b,c)) < -1e-8;
  }
  function contains(points,x,y) {
    let inside=false;
    for(let i=0,j=points.length-1;i<points.length;j=i++) {
      const [a,b]=points[i],[c,d]=points[j];
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
    }
    return inside;
  }
  function outward(map,seg) {
    const [u,v]=midpoint(seg);
    const n=seg[0]===seg[2]?[1,0]:[0,1];
    return contains(map.polygon,u+n[0]*0.25,v+n[1]*0.25)?mul(n,-1):n;
  }

  // A U/V-aligned wire is evaluated against the exact grid silhouette.
  // Measure only interior overlap (a tangent at the contour is not a collision).
  function interiorLength(a,b,m) {
    const horizontal=a[1]===b[1],axis=horizontal?0:1,other=1-axis;
    const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]),fixed=a[other];
    const r=m.box;
    const range=horizontal?[r.left,r.right,r.top,r.bottom]:[r.top,r.bottom,r.left,r.right];
    if(lo>=range[1]||hi<=range[0]||fixed<=range[2]||fixed>=range[3])return 0;
    const cuts=[];
    for(let i=0,j=m.points.length-1;i<m.points.length;j=i++) {
      const p=m.points[j],q=m.points[i];
      if((p[other]>fixed)!==(q[other]>fixed))cuts.push(p[axis]+(q[axis]-p[axis])*(fixed-p[other])/(q[other]-p[other]));
    }
    cuts.sort((x,y)=>x-y);
    let total=0;
    for(let i=0;i+1<cuts.length;i+=2)total+=Math.max(0,Math.min(hi,cuts[i+1])-Math.max(lo,cuts[i]));
    return total;
  }
  function arbitraryInteriorLength(a,b,m) {
    const r=m.box;
    if(Math.max(a[0],b[0])<=r.left||Math.min(a[0],b[0])>=r.right||
       Math.max(a[1],b[1])<=r.top||Math.min(a[1],b[1])>=r.bottom)return 0;
    const d=sub(b,a),ts=[0,1],den=dot(d,d);
    if(!den)return 0;
    // Split the line wherever it crosses the orthogonal polygon contour.
    for(let i=0,j=m.points.length-1;i<m.points.length;j=i++) {
      const p=m.points[j],q=m.points[i],e=sub(q,p),w=sub(p,a),det=cross(d,e);
      if(Math.abs(det)<1e-10)continue;
      const t=cross(w,e)/det,k=cross(w,d)/det;
      if(t>0&&t<1&&k>=-1e-9&&k<=1+1e-9)ts.push(t);
    }
    ts.sort((x,y)=>x-y);let total=0;
    for(let i=1;i<ts.length;i++) {
      const t=(ts[i-1]+ts[i])/2,p=add(a,mul(d,t));
      if(contains(m.points,...p))total+=ts[i]-ts[i-1];
    }
    return total*Math.hypot(...project(d));
  }
  function sharedLength(a,b,c,d) {
    const ab=sub(b,a),cd=sub(d,c),len=dot(ab,ab);
    if(!len||Math.abs(cross(ab,cd))>1e-8||Math.abs(cross(ab,sub(c,a)))>1e-8)return 0;
    const x=dot(sub(c,a),ab)/len,y=dot(sub(d,a),ab)/len;
    return Math.max(0,Math.min(1,Math.max(x,y))-Math.max(0,Math.min(x,y)))*Math.hypot(...project(ab));
  }
  function simplify(points) {
    const out=[];
    for(const p of points) {
      const last=out.at(-1);
      if(last&&last[0]===p[0]&&last[1]===p[1])continue;
      const previous=out.at(-2);
      if(previous&&((previous[0]===last[0]&&last[0]===p[0])||(previous[1]===last[1]&&last[1]===p[1])))out.pop();
      out.push(p);
    }
    return out;
  }
  function routeUV(a,b,obstacles,previous=[],gutters=[]) {
    const [ax,ay]=a,[bx,by]=b,margin=1.5;
    const near=obstacles.filter(m=>m.box.left<=Math.max(ax,bx)+12&&m.box.right>=Math.min(ax,bx)-12&&
      m.box.top<=Math.max(ay,by)+12&&m.box.bottom>=Math.min(ay,by)-12);
    const overall=bounds([a,b,...obstacles.flatMap(m=>[[m.box.left,m.box.top],[m.box.right,m.box.bottom]])]);
    const candidates=[],seen=new Set();
    const push=points=>{
      const p=simplify(points),key=JSON.stringify(p);
      if(p.length>=2&&!seen.has(key)){seen.add(key);candidates.push(p);}
    };
    push([a,b]);push([a,[bx,ay],b]);push([a,[ax,by],b]);
    const lanes=(axis,middle,min,max)=>{
      const values=near.flatMap(m=>axis===0?[m.box.left-margin,m.box.right+margin]:[m.box.top-margin,m.box.bottom+margin]).concat(gutters);
      return [...new Set([middle,min-margin,max+margin,...values.sort((x,y)=>Math.abs(x-middle)-Math.abs(y-middle)).slice(0,12)])];
    };
    const xs=lanes(0,(ax+bx)/2,overall.left,overall.right),ys=lanes(1,(ay+by)/2,overall.top,overall.bottom);
    for(const x of xs)push([a,[x,ay],[x,by],b]);
    for(const y of ys)push([a,[ax,y],[bx,y],b]);
    // Extra doglegs can escape concave outlines or bypass a third map.
    for(const x of xs.slice(0,6))for(const y of ys.slice(0,6)) {
      push([a,[x,ay],[x,y],[bx,y],b]);
      push([a,[ax,y],[x,y],[x,by],b]);
    }
    let best=null,bestScore=Infinity;
    candidate: for(const p of candidates) {
      let score=(p.length-2)*3;
      for(let i=1;i<p.length;i++) {
        const c=p[i-1],d=p[i];score+=Math.hypot(...project(sub(c,d)));
        if(score>=bestScore)continue candidate;
        for(const m of obstacles) {
          const overlap=c[0]===d[0]||c[1]===d[1]?interiorLength(c,d,m):arbitraryInteriorLength(c,d,m);
          if(overlap>1e-8)score+=1000+overlap*100;
          if(score>=bestScore)continue candidate;
        }
        for(const wire of previous)for(let j=1;j<wire.length;j++) {
          const x=wire[j-1],y=wire[j];
          if(crosses(c,d,x,y))score+=40;
          else {
            const shared=sharedLength(c,d,x,y);
            if(shared>1e-8)score+=25+shared;
          }
          if(score>=bestScore)continue candidate;
        }
      }
      if(score<bestScore){bestScore=score;best=p;}
    }
    return best||simplify([a,[bx,ay],b]);
  }

  // Prefer a free-angle midpoint-to-midpoint line; when blocked, route
  // around contours with bends along the two U/V isometric axes.
  function route(a,b,obstacles,previous=[]) {
    const grid=obstacles.map(m=>{
      const points=m.points.map(unproject);
      return {...m,points,box:bounds(points)};
    });
    const path=routeUV(unproject(a),unproject(b),grid,previous.map(p=>p.map(unproject))).map(project);
    // Keep original endpoints exact for fractional imported portal positions.
    path[0]=a;path[path.length-1]=b;
    return path;
  }

  // Equal square slots in grid coordinates. Capacity is the generator's
  // maximum per axis, not the area of the current footprint.
  function layout(maps,links,activeId=null,savedSlots=[]) {
    const blockSize=Polygon.maxSize,pitch=blockSize+GUTTER;
    const nodes=new Map(maps.map(m=>{
      const b=bounds(m.polygon),origin=[(b.left+b.right)/2,(b.top+b.bottom)/2];
      const points=m.polygon.map(p=>sub(p,origin));
      return [m.id,{id:m.id,origin,points,neighbors:[],slot:null,pos:null}];
    }));
    const valid=[];
    for(const link of links) {
      const a=nodes.get(link.a.mapId),b=nodes.get(link.b.mapId);
      if(!a||!b||a===b)continue;
      const make=(n,e)=>({node:n,mid:sub(midpoint(e.segment),n.origin),
        segment:[sub(e.segment.slice(0,2),n.origin),sub(e.segment.slice(2),n.origin)],
        normal:outward({polygon:n.points},[...sub(e.segment.slice(0,2),n.origin),...sub(e.segment.slice(2),n.origin)])});
      const edge={id:link.id,a:make(a,link.a),b:make(b,link.b)};
      valid.push(edge);a.neighbors.push(edge);b.neighbors.push(edge);
    }
    const boardSize=maps.length?Math.max(2,Math.ceil(Math.sqrt(maps.length+1)),
      ...savedSlots.filter(s=>nodes.has(s.mapId)).map(s=>Math.max(s.u,s.v)+1)):0;
    const blocks=[],occupied=new Map(),placed=[],pending=new Set(nodes.values());
    for(let v=0;v<boardSize;v++)for(let u=0;u<boardSize;u++) {
      const x=u*pitch,y=v*pitch;
      blocks.push({u,v,mapId:null,points:[[x,y],[x+blockSize,y],[x+blockSize,y+blockSize],[x,y+blockSize]].map(project)});
    }
    const cellKey=(u,v)=>u+','+v;
    const center=(u,v)=>[u*pitch+blockSize/2,v*pitch+blockSize/2];
    function place(n,u,v) {
      n.slot={mapId:n.id,u,v};n.pos=center(u,v);pending.delete(n);placed.push(n);
      occupied.set(cellKey(u,v),n.id);blocks[v*boardSize+u].mapId=n.id;
    }
    // A saved manual arrangement always wins, including after link edits.
    for(const s of savedSlots) {
      const n=nodes.get(s.mapId);
      if(n&&pending.has(n)&&Number.isInteger(s.u)&&Number.isInteger(s.v)&&s.u>=0&&s.v>=0&&s.u<boardSize&&s.v<boardSize&&!occupied.has(cellKey(s.u,s.v)))
        place(n,s.u,s.v);
    }
    const partner=(edge,node)=>edge.a.node===node?[edge.a,edge.b]:[edge.b,edge.a];
    const anchors=n=>n.neighbors.map(e=>partner(e,n)).filter(([,other])=>other.node.slot!==null);
    const worldMid=e=>add(e.mid,e.node.pos);
    while(pending.size) {
      let next=null,count=-1;
      for(const n of pending) {
        const connected=anchors(n).length;
        if(connected>count||(connected===count&&n.id===activeId)||
          (connected===count&&next?.id!==activeId&&n.neighbors.length>next.neighbors.length)) {
          next=n;count=connected;
        }
      }
      const near=anchors(next);let best=null,bestScore=Infinity;
      for(const cell of blocks) {
        if(cell.mapId!==null)continue;
        const p=center(cell.u,cell.v);
        let score=0.01*(cell.u+cell.v)+0.001*cell.v;
        // Prefer nearby cells for connected maps, with portal directions
        // facing the actual destination. Keep non-connected defaults compact.
        for(const [local,remote] of near) {
          const a=add(local.mid,p),z=worldMid(remote),delta=sub(a,z);
          score+=manhattan(a,z)+Math.min(Math.abs(delta[0]),Math.abs(delta[1]))*0.5;
          score+=Math.max(0,-dot(delta,remote.normal))*1.5+Math.max(0,dot(delta,local.normal))*1.5;
        }
        if(score<bestScore){bestScore=score;best=cell;}
      }
      place(next,best.u,best.v);
    }
    const result=placed.map(n=>({id:n.id,slot:{u:n.slot.u,v:n.slot.v},offset:sub(n.pos,n.origin),points:n.points.map(p=>project(add(p,n.pos)))}));
    const connections=valid.map(e=>({id:e.id,a:{mapId:e.a.node.id,point:project(worldMid(e.a)),segment:e.a.segment.map(p=>project(add(p,e.a.node.pos)))},
      b:{mapId:e.b.node.id,point:project(worldMid(e.b)),segment:e.b.segment.map(p=>project(add(p,e.b.node.pos)))}}));
    const obstacles=placed.map(n=>{const points=n.points.map(p=>add(p,n.pos));return {id:n.id,points,box:bounds(points)};});
    const routed=[],gutters=Array.from({length:Math.max(0,boardSize-1)},(_,i)=>(i+1)*pitch-GUTTER/2);
    for(let i=0;i<connections.length;i++) {
      const edge=valid[i],link=connections[i];
      const path=routeUV(worldMid(edge.a),worldMid(edge.b),obstacles,routed,gutters);
      routed.push(path);link.path=path.map(project);
    }
    const allPoints=blocks.flatMap(b=>b.points).concat(connections.flatMap(l=>l.path));
    return {maps:result,links:connections,blocks,slots:placed.map(n=>n.slot),boardSize,blockSize,gutter:GUTTER,pitch,
      bounds:allPoints.length?bounds(allPoints):null};
  }
  return {layout,project,unproject,contains,crosses,route};
})();
