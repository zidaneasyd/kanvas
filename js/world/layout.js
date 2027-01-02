'use strict';

// Translasi di bidang grid yang sama; tidak ada rotasi atau skala per map.
const WorldLayout = (() => {
  const GAP=3;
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
  const distance=(a,b)=>Math.hypot(...project(sub(a,b)));
  const manhattan=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
  const offsetBox=(b,t)=>({left:b.left+t[0],right:b.right+t[0],top:b.top+t[1],bottom:b.bottom+t[1]});
  const overlap=(a,b)=>a.left<b.right+GAP&&a.right>b.left-GAP&&a.top<b.bottom+GAP&&a.bottom>b.top-GAP;
  // Strict crossing: shared endpoints and collinear contact aren't crossings.
  function crosses(a,b,c,d) {
    const ab=sub(b,a),cd=sub(d,c);
    return cross(ab,sub(c,a))*cross(ab,sub(d,a)) < -1e-8 &&
      cross(cd,sub(a,c))*cross(cd,sub(b,c)) < -1e-8;
  }
  function passesBox(a,b,r) {
    let lo=0,hi=1;
    for(const [i,min,max] of [[0,r.left,r.right],[1,r.top,r.bottom]]) {
      const d=b[i]-a[i];
      if(Math.abs(d)<1e-9){if(a[i]<=min||a[i]>=max)return false;continue;}
      const v=(min-a[i])/d,w=(max-a[i])/d;
      lo=Math.max(lo,Math.min(v,w));hi=Math.min(hi,Math.max(v,w));
      if(lo>=hi)return false;
    }
    return hi>1e-6&&lo<1-1e-6;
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
  function routeUV(a,b,obstacles,previous=[]) {
    const [ax,ay]=a,[bx,by]=b,margin=1.5;
    const near=obstacles.filter(m=>m.box.left<=Math.max(ax,bx)+12&&m.box.right>=Math.min(ax,bx)-12&&
      m.box.top<=Math.max(ay,by)+12&&m.box.bottom>=Math.min(ay,by)-12);
    const overall=bounds([a,b,...obstacles.flatMap(m=>[[m.box.left,m.box.top],[m.box.right,m.box.bottom]])]);
    const candidates=[],seen=new Set();
    const push=points=>{
      const p=simplify(points),key=JSON.stringify(p);
      if(p.length>=2&&!seen.has(key)){seen.add(key);candidates.push(p);}
    };
    push([a,[bx,ay],b]);push([a,[ax,by],b]);
    const lanes=(axis,middle,min,max)=>{
      const values=near.flatMap(m=>axis===0?[m.box.left-margin,m.box.right+margin]:[m.box.top-margin,m.box.bottom+margin]);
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
        const c=p[i-1],d=p[i];score+=manhattan(c,d);
        if(score>=bestScore)continue candidate;
        for(const m of obstacles) {
          const overlap=interiorLength(c,d,m);
          if(overlap>1e-8)score+=1000+overlap*100;
          if(score>=bestScore)continue candidate;
        }
        for(const wire of previous)for(let j=1;j<wire.length;j++) {
          const x=wire[j-1],y=wire[j];
          if(crosses(c,d,x,y))score+=40;
          else if((c[0]===d[0]&&x[0]===y[0]&&c[0]===x[0])||(c[1]===d[1]&&x[1]===y[1]&&c[1]===x[1])) {
            const axis=c[0]===d[0]?1:0;
            const shared=Math.min(Math.max(c[axis],d[axis]),Math.max(x[axis],y[axis]))-Math.max(Math.min(c[axis],d[axis]),Math.min(x[axis],y[axis]));
            if(shared>1e-8)score+=25+shared;
          }
          if(score>=bestScore)continue candidate;
        }
      }
      if(score<bestScore){bestScore=score;best=p;}
    }
    return best||simplify([a,[bx,ay],b]);
  }

  // Public graph API uses projected points; route on U/V instead, then
  // project both endpoints and every bend to the same 2:1 isometric grid.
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

  function layout(maps,links,activeId=null) {
    const nodes=new Map(maps.map(m=>{
      const b=bounds(m.polygon),origin=[(b.left+b.right)/2,(b.top+b.bottom)/2];
      const points=m.polygon.map(p=>sub(p,origin));
      return [m.id,{id:m.id,origin,points,box:bounds(points),neighbors:[],pos:null}];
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
    const placed=[],pending=new Set(nodes.values()),finished=[];
    const partner=(edge,node)=>edge.a.node===node?[edge.a,edge.b]:[edge.b,edge.a];
    const boxOf=n=>offsetBox(n.box,n.pos);
    const anchors=n=>n.neighbors.map(e=>partner(e,n)).filter(([,other])=>other.node.pos!==null);
    const worldMid=e=>add(e.mid,e.node.pos);
    function place(n) {
      const near=anchors(n);
      if(!placed.length)return [0,0];
      const boxes=placed.map(node=>({node,box:boxOf(node)}));
      const outer=bounds(boxes.flatMap(({box:b})=>[[b.left,b.top],[b.right,b.bottom]]));
      const candidates=[],seen=new Set();
      const push=p=>{const k=p.join(',');if(p.every(Number.isFinite)&&!seen.has(k)){seen.add(k);candidates.push(p);}};
      // Prefer the outward facing exit and align the real portal midpoints.
      for(const [local,remote] of near.slice(0,12)) {
        const target=worldMid(remote),ideal=sub(target,local.mid),r=boxOf(remote.node);
        const nrm=remote.normal;
        // Move along U or V, never along a screen-horizontal/vertical axis. Compute the first
        // translation that separates both UV bounding boxes by at least GAP.
        for(const direction of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const d=direction,b=offsetBox(n.box,ideal);
          const lengths=[d[0]>0?(r.right+GAP-b.left)/d[0]:d[0]<0?(r.left-GAP-b.right)/d[0]:Infinity,
            d[1]>0?(r.bottom+GAP-b.top)/d[1]:d[1]<0?(r.top-GAP-b.bottom)/d[1]:Infinity];
          const first=Math.max(GAP,Math.min(...lengths));
          for(const extra of [0,4,12,24,48])push(add(ideal,mul(d,first+extra)));
        }
        for(const d of [GAP,8,16,32,64,128]) {
          push(add(ideal,mul(nrm,d)));
          push(add(ideal,mul(local.normal,-d)));
        }
        for(const x of [r.left-n.box.right-GAP,r.right-n.box.left+GAP])
          for(const y of [ideal[1],r.top-n.box.top,r.bottom-n.box.bottom])push([x,y]);
        for(const y of [r.top-n.box.bottom-GAP,r.bottom-n.box.top+GAP])
          for(const x of [ideal[0],r.left-n.box.left,r.right-n.box.right])push([x,y]);
      }
      // Always include placements just outside the occupied region.
      const focus=near.length?sub(worldMid(near[0][1]),near[0][0].mid):[0,0];
      for(const x of [outer.left-n.box.right-GAP,outer.right-n.box.left+GAP])
        for(const y of [focus[1],outer.top-n.box.top,outer.bottom-n.box.bottom,0])push([x,y]);
      for(const y of [outer.top-n.box.bottom-GAP,outer.bottom-n.box.top+GAP])
        for(const x of [focus[0],outer.left-n.box.left,outer.right-n.box.right,0])push([x,y]);
      let best=null,bestScore=Infinity;
      candidate: for(const p of candidates) {
        const b=offsetBox(n.box,p);
        if(boxes.some(q=>overlap(b,q.box)))continue;
        const combined=bounds([[outer.left,outer.top],[outer.right,outer.bottom],[b.left,b.top],[b.right,b.bottom]]);
        // Compact disconnected maps too, without pretend connections.
        let score=0.08*((combined.right-combined.left)+(combined.bottom-combined.top));
        if(!near.length)score+=0.05*distance(p,[0,0]);
        for(const [local,remote] of near) {
          const a=add(local.mid,p),z=worldMid(remote),delta=sub(a,z);
          const dx=Math.abs(delta[0]),dy=Math.abs(delta[1]);
          // Prefer a direct grid-aligned wire over an arbitrary angle.
          score+=manhattan(a,z)+(dx>1e-8&&dy>1e-8?28+Math.min(dx,dy):0);
          // Penalize wires entering the back of the portal or crossing others.
          score+=Math.max(0,-dot(delta,remote.normal))*1.5+Math.max(0,dot(delta,local.normal))*1.5;
          if(score>=bestScore)continue candidate;
          for(const q of boxes)if(q.node!==remote.node&&passesBox(a,z,q.box))score+=80;
          if(score>=bestScore)continue candidate;
          for(const edge of finished)if(crosses(a,z,worldMid(edge.a),worldMid(edge.b))) {
            score+=80;if(score>=bestScore)continue candidate;
          }
        }
        for(const edge of finished)if(passesBox(worldMid(edge.a),worldMid(edge.b),b)) {
          score+=80;if(score>=bestScore)continue candidate;
        }
        if(score<bestScore){bestScore=score;best=p;}
      }
      return best||[outer.right-n.box.left+GAP,focus[1]];
    }
    while(pending.size) {
      let next=null,count=-1;
      for(const n of pending) {
        const connected=anchors(n).length;
        if(connected>count||(connected===count&&n.id===activeId)||
          (connected===count&&next?.id!==activeId&&n.neighbors.length>next.neighbors.length)) {
          next=n;count=connected;
        }
      }
      next.pos=place(next);pending.delete(next);placed.push(next);
      for(const edge of next.neighbors)if(edge.a.node.pos!==null&&edge.b.node.pos!==null)finished.push(edge);
    }
    const result=placed.map(n=>({id:n.id,offset:sub(n.pos,n.origin),points:n.points.map(p=>project(add(p,n.pos)))}));
    const connections=valid.map(e=>({id:e.id,a:{mapId:e.a.node.id,point:project(worldMid(e.a)),segment:e.a.segment.map(p=>project(add(p,e.a.node.pos)))},
      b:{mapId:e.b.node.id,point:project(worldMid(e.b)),segment:e.b.segment.map(p=>project(add(p,e.b.node.pos)))}}));
    const obstacles=placed.map(n=>{const points=n.points.map(p=>add(p,n.pos));return {id:n.id,points,box:bounds(points)};});
    const routed=[];
    for(let i=0;i<connections.length;i++) {
      const edge=valid[i],link=connections[i];
      const path=routeUV(worldMid(edge.a),worldMid(edge.b),obstacles,routed);
      routed.push(path);link.path=path.map(project);
    }
    const allPoints=result.flatMap(n=>n.points).concat(connections.flatMap(l=>l.path));
    return {maps:result,links:connections,bounds:allPoints.length?bounds(allPoints):null};
  }
  return {layout,project,unproject,contains,crosses,route};
})();
