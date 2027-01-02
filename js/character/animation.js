'use strict';

// Gerak tetap delapan arah; data menentukan animasi yang dipakai.
const CharacterAnimation = (() => {
  function direction({x,y}) {
    return y<0?(x<0?'NW':x>0?'NE':'N'):y>0?(x<0?'SW':x>0?'SE':'S'):(x<0?'W':x>0?'E':'S');
  }
  function select(pack,facing,running,side,airborne=false) {
    const rule=pack.directionMap.get(direction(facing));
    const mirror=rule.mirror==='last'?side<0:rule.mirror;
    // Di udara pakai pose statis sesuai arah, tanpa siklus langkah atau idle.
    const clipId=airborne?undefined:running?rule.run:rule.idle;
    if(clipId!==undefined) return {key:'clip:'+clipId,clip:pack.animations.get(clipId),mirror};
    const id=pack.poses.get(rule.pose);
    return {key:'pose:'+id,id,mirror};
  }
  function sample(pack,selection,elapsed) {
    if(!selection.clip) return {frameId:selection.id,frame:pack.frames.get(selection.id),mirror:selection.mirror,nextDelay:null};
    const {timeline,total,loop}=selection.clip;
    const time=Math.max(0,elapsed);
    const end=!loop&&time>=total;
    const local=end?total:loop?time%total:time;
    const index=end?timeline.length-1:timeline.findIndex(f=>local<f.end);
    const id=timeline[index].id;
    const final=end||!loop&&index===timeline.length-1;
    const nextDelay=final||timeline.length===1?null:Math.max(1,timeline[index].end-local);
    return {frameId:id,frame:pack.frames.get(id),mirror:selection.mirror,nextDelay};
  }
  return {direction,select,sample};
})();
