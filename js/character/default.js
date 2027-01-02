'use strict';

// Visual bawaan karakter pada skala 1×: alas 0,5 × 0,5 petak,
// tinggi 64 px. Titik kaki berada di tengah alas seperti aset JSON.
function createDefaultCharacter(camera) {
  const half=0.25,heightPx=64;
  const bottom=[[-half,-half],[half,-half],[half,half],[-half,half]].map(p=>camera.project(...p));
  const top=bottom.map(([x,y])=>[x,y-heightPx]);
  const all=[...top,...bottom];
  const left=Math.floor(Math.min(...all.map(p=>p[0]))),right=Math.ceil(Math.max(...all.map(p=>p[0])));
  const upper=Math.floor(Math.min(...all.map(p=>p[1]))),lower=Math.ceil(Math.max(...all.map(p=>p[1])));
  const image=document.createElement('canvas');
  image.width=right-left;image.height=lower-upper;
  const ctx=image.getContext('2d');
  const faces=[
    {color:'#50545a',points:[bottom[3],bottom[2],top[2],top[3]]},
    {color:'#686d73',points:[bottom[1],bottom[2],top[2],top[1]]},
    {color:'#92979d',points:top}
  ];
  for(const {color,points} of faces) {
    ctx.beginPath();
    points.forEach(([x,y],i)=>{if(i)ctx.lineTo(x-left,y-upper);else ctx.moveTo(x-left,y-upper);});
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  }
  return {name:'Karakter bawaan',image,footX:-left,footY:-upper,mirrorWithFacing:false};
}
