'use strict';

// Satuan tinggi adalah piksel dunia pada zoom 100%; waktu dalam milidetik.
const CharacterElevation = (() => {
  const step=8, raiseIntervalMs=160, settleMs=100, peak=16, flightMs=600;
  const halfTime=flightMs/2000;
  const gravity=2*peak/(halfTime*halfTime);
  const takeoffVelocity=gravity*halfTime;
  const height=level=>level*step;
  function launch(fromHeight=0) {
    // Dari mode inspeksi yang sudah terangkat, jatuh tanpa impuls tambahan.
    const velocity=fromHeight>0?0:takeoffVelocity;
    const duration=(velocity+Math.sqrt(velocity*velocity+2*gravity*fromHeight))/gravity*1000;
    return {fromHeight,velocity,duration};
  }
  function sample(flight,elapsed) {
    if(elapsed>=flight.duration)return {height:0,landed:true};
    const t=Math.max(0,elapsed)/1000;
    return {height:Math.max(0,flight.fromHeight+flight.velocity*t-gravity*t*t/2),landed:false};
  }
  return {step,raiseIntervalMs,settleMs,peak,flightMs,height,launch,sample};
})();
