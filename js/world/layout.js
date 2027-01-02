'use strict';

// Translasi di bidang grid yang sama; tidak ada rotasi atau skala per map.
const WorldLayout = (() => {
  const GAP=3;
  const project=([u,v])=>[u-v,(u+v)*0.5];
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
          score+=distance(a,z);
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
    return {maps:result,links:connections,bounds:result.length?bounds(result.flatMap(n=>n.points)):null};
  }
  return {layout,project,contains,crosses};
})();
