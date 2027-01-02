'use strict';

// Satu snapshot atomik, berbeda dari penyimpanan branch sprite gambar.
function createWorldSession(notify, snapshot) {
  const key='kanvas.procedural.v1.project';
  let storage, timer=null, warned=false, denied=false;
  try { storage=window.sessionStorage; } catch { storage=null;denied=true; }
  function warn() {
    if(warned) return;
    warned=true;
    notify('Sesi tidak dapat disimpan lengkap. Gunakan ekspor JSON untuk cadangan.');
  }
  function read() {
    if(!storage) return null;
    try { const value=storage.getItem(key); return value?JSON.parse(value):null; }
    catch { warn(); return null; }
  }
  function save() {
    if(timer!==null) { clearTimeout(timer);timer=null; }
    if(!storage) { if(denied)warn();return; }
    try { storage.setItem(key,JSON.stringify(snapshot())); }
    catch { warn(); }
  }
  function schedule() {
    if(!storage) { if(denied)warn();return; }
    if(timer!==null) return;
    timer=setTimeout(save,300);
  }
  window.addEventListener('pagehide',save);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save();});
  return {read,save,schedule};
}
