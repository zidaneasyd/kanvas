'use strict';

// Preferensi batas maksimum generator; tidak mengubah kontur yang sudah ada.
function createMapSizeControl(onChange,onOpen) {
  const byId=id=>document.getElementById(id);
  const tools=byId('generatorTools'),toggle=byId('mapSizeToggle'),menu=byId('mapSizeMenu');
  const custom=byId('mapSizeCustom'),fields=byId('mapCustomFields'),width=byId('mapWidth'),height=byId('mapHeight'),error=byId('mapSizeError');
  let size=[Polygon.defaultSize,Polygon.defaultSize];
  const choices=Polygon.presets.map(n=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=n+' × '+n;
    button.onclick=()=>{setSize([n,n]);close();onChange();toggle.focus();};
    byId('mapSizePresets').append(button);
    return [n,button];
  });
  function setSize(next) {
    size=Polygon.validSize(next)?Array.from(next):[Polygon.defaultSize,Polygon.defaultSize];
    const label=size.join(' × ');
    toggle.title='Ukuran maksimum · '+label;
    toggle.setAttribute('aria-label',toggle.title);
    byId('polygon').title='Acak poligon · '+label;
    byId('newMap').title='Buat map baru · '+label;
    for(const [n,b] of choices)b.setAttribute('aria-pressed',String(size.every(v=>v===n)));
    custom.setAttribute('aria-pressed',String(!choices.some(([n])=>size.every(v=>v===n))));
    width.value=String(size[0]);height.value=String(size[1]);error.textContent='';
  }
  function close() {
    menu.hidden=true;fields.hidden=true;error.textContent='';
    toggle.setAttribute('aria-expanded','false');
  }
  toggle.onclick=()=>{
    if(!menu.hidden){close();return;}
    onOpen();menu.hidden=false;toggle.setAttribute('aria-expanded','true');
  };
  custom.onclick=()=>{
    fields.hidden=false;width.value=String(size[0]);height.value=String(size[1]);error.textContent='';width.focus();
  };
  function apply() {
    const next=[Number(width.value),Number(height.value)];
    if(!Polygon.validSize(next)){error.textContent='Isi bilangan bulat 8–128.';return;}
    setSize(next);close();onChange();toggle.focus();
  }
  byId('mapSizeApply').onclick=apply;
  for(const input of [width,height])input.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();apply();}
  });
  document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!tools.contains?.(e.target))close();});
  setSize(size);
  return {setSize,close,get size(){return size.slice();},get open(){return !menu.hidden;}};
}
