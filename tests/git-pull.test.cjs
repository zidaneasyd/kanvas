'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {join} = require('node:path');

const script = fs.readFileSync(join(__dirname, '../server.py'), 'utf8')
  .match(/RELOAD = """\n<script>([\s\S]*?)<\/script>/)[1];

function setup({result, statusCode=200, unavailable=false, token='local-token',confirmed=true,versions=[],deferPull=false,streamChunks=null,pauseAt=0}={}) {
  let click, stopClick, closeClick, reloads=0, nextTimer=0, confirmations=0, now=0, resolvePull;
  const pendingPull=deferPull?new Promise(resolve=>{resolvePull=resolve;}):null;
  const calls=[],timers=new Map();
  const button={hidden:true,disabled:false,addEventListener(type,fn){assert.equal(type,'click');click=fn;},
    setAttribute(key,value){this[key]=value;}};
  const stopButton={hidden:true,disabled:false,addEventListener(type,fn){assert.equal(type,'click');stopClick=fn;},
    setAttribute(key,value){this[key]=value;}};
  const status={hidden:true,setAttribute(key,value){this[key]=value;}};
  const statusText={textContent:''};
  const statusClose={hidden:true,addEventListener(type,fn){assert.equal(type,'click');closeClick=fn;}};
  const overlay={hidden:true,setAttribute(key,value){this[key]=value;}};
  const message={textContent:''},elapsed={textContent:''};
  const progress={setAttribute(key,value){this[key]=value;},removeAttribute(key){delete this[key];}};
  const elements={gitPull:button,serverStop:stopButton,gitPullOverlay:overlay,gitPullStatus:status,gitPullStatusText:statusText,gitPullStatusClose:statusClose,
    gitPullMessage:message,gitPullElapsed:elapsed,gitPullProgress:progress};
  vm.runInNewContext(script,{
    document:{currentScript:{dataset:{version:'initial',pullToken:token}},
      getElementById:id=>elements[id]},
    performance:{now:()=>now},TextDecoder,
    window:{confirm(){confirmations++;return confirmed;}},
    location:{reload(){reloads++;}},
    setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},
    clearTimeout(id){timers.delete(id);},
    fetch:async(url,options)=>{
      calls.push({url,options});
      if(url==='/__version'){
        const value=versions.length?versions.shift():'initial';
        if(value==='offline')throw new Error('Server offline');
        return {ok:value!=='busy',text:async()=>value};
      }
      if(url==='/__git_pull'&&streamChunks){
        let index=0;
        return {ok:true,headers:{get:()=> 'application/x-ndjson; charset=utf-8'},body:{getReader:()=>({
          async read(){
            if(index===pauseAt&&pendingPull)await pendingPull;
            return index<streamChunks.length?{done:false,value:Buffer.from(streamChunks[index++])}:{done:true};
          },
          releaseLock(){}
        })}};
      }
      if(url==='/__git_pull'&&pendingPull)await pendingPull;
      if(unavailable)throw new Error('Server tidak tersedia');
      return {ok:statusCode===200,json:async()=>result};
    }
  });
  async function fire(delay){
    const found=[...timers.entries()].find(([,t])=>t.delay===delay);
    assert.ok(found,'timer '+delay);
    timers.delete(found[0]);now+=delay;await found[1].fn();
  }
  return {button,stopButton,status,statusText,statusClose,overlay,message,progress,elapsed,calls,click,stopClick,closeClick,fire,
    completePull:()=>resolvePull?.(),hasTimer:delay=>[...timers.values()].some(t=>t.delay===delay),
    reloads:()=>reloads,confirmations:()=>confirmations};
}

test('pull hanya saat klik, memakai token dan POST; reload setelah commit berubah',async()=>{
  const a=setup({result:{ok:true,updated:true,message:'Pull berhasil.'}});
  assert.equal(a.button.hidden,false);
  assert.equal(a.calls.length,0);
  await a.fire(700);
  assert.deepEqual(a.calls.map(c=>c.url),['/__version']);
  const pending=a.click();
  assert.equal(a.button.disabled,true);
  assert.equal(a.button['aria-busy'],'true');
  assert.equal(a.overlay.hidden,false);assert.equal(a.overlay['data-complete'],'false');
  assert.equal(a.status.hidden,true);
  assert.match(a.message.textContent,/pembaruan Git/);
  assert.equal(a.elapsed.textContent,'0 detik');
  assert.equal(a.progress['aria-valuenow'],undefined);
  await a.click(); // klik berulang tidak menambah request
  await pending;
  const posts=a.calls.filter(c=>c.url==='/__git_pull');
  assert.equal(posts.length,1);
  assert.equal(posts[0].options.method,'POST');
  assert.equal(posts[0].options.headers['X-Kanvas-Pull-Token'],'local-token');
  assert.equal(posts[0].options.headers.Accept,'application/x-ndjson');
  assert.equal(a.statusText.textContent,'Pull berhasil.');
  assert.equal(a.overlay.hidden,false);assert.equal(a.overlay['data-complete'],'true');
  assert.match(a.message.textContent,/Pembaruan selesai/);
  assert.equal(a.progress['aria-valuenow'],'100');
  assert.equal(a.hasTimer(1000),false);
  await a.fire(700);
  assert.equal(a.calls.length,2); // auto-reload ditahan ketika pull
  await a.fire(500);
  assert.equal(a.reloads(),1);
});

test('selama respons Git tertunda, pesan dan detik tampil; hasil menghentikan timer',async()=>{
  for(const result of [{ok:true,updated:false,message:'Sudah terbaru.'},{ok:false,message:'Pull gagal.'}]){
    const a=setup({result,deferPull:true});
    const pending=a.click();
    assert.equal(a.overlay.hidden,false);
    assert.match(a.message.textContent,/Menarik pembaruan Git/);
    await a.fire(1000);assert.equal(a.elapsed.textContent,'1 detik');
    await a.fire(1000);assert.equal(a.elapsed.textContent,'2 detik');
    assert.equal(a.progress['aria-valuenow'],undefined);
    assert.equal(a.button.disabled,true);
    a.completePull();await pending;
    assert.equal(a.overlay.hidden,true);
    assert.equal(a.statusText.textContent,result.message);
    assert.equal(a.statusClose.hidden,result.ok);
    assert.equal(a.hasTimer(1000),false);
    assert.equal(a.button.disabled,false);
  }
});

test('pesan Git streaming menggantikan status langsung tanpa menunggu hasil atau membuat log',async()=>{
  const first=JSON.stringify({type:'progress',message:'Receiving objects: 65% (65/100)'})+'\n';
  const second=JSON.stringify({type:'progress',message:'Resolving deltas: 100% (10/10)'})+'\n';
  const final=JSON.stringify({type:'result',result:{ok:true,updated:true,message:'Pull berhasil.'}})+'\n';
  const a=setup({deferPull:true,pauseAt:2,streamChunks:[first.slice(0,20),first.slice(20),second+final]});
  const pending=a.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.message.textContent,'Receiving objects: 65% (65/100)');
  assert.equal(a.overlay.hidden,false);
  assert.equal(a.progress['aria-valuenow'],undefined);
  assert.equal(a.reloads(),0);
  await a.fire(1000);assert.equal(a.elapsed.textContent,'1 detik');
  a.completePull();await pending;
  assert.match(a.message.textContent,/Pembaruan selesai/);
  assert.equal(a.progress['aria-valuenow'],'100');
  await a.fire(500);assert.equal(a.reloads(),1);
});

test('hasil stream terputus tidak dianggap sukses dan tombol dapat dipakai kembali',async()=>{
  const a=setup({streamChunks:[JSON.stringify({type:'progress',message:'Counting objects: 50% (1/2)'})+'\n']});
  await a.click();
  assert.match(a.statusText.textContent,/Hasil pull tidak diterima/);
  assert.equal(a.statusClose.hidden,false);
  assert.equal(a.hasTimer(6500),false);
  assert.equal(a.reloads(),0);
  assert.equal(a.button.disabled,false);
  assert.ok(a.overlay.hidden);
});

test('pull tanpa commit baru menghilangkan pesan otomatis dan ikon aktif kembali',async()=>{
  const a=setup({result:{ok:true,updated:false,message:'Sudah terbaru.'}});
  await a.click();
  assert.equal(a.reloads(),0);
  assert.equal(a.button.disabled,false);
  assert.equal(a.button['aria-busy'],'false');
  assert.equal(a.overlay.hidden,true);assert.equal(a.status.hidden,false);
  assert.equal(a.statusClose.hidden,true);
  assert.equal(a.hasTimer(1000),false);
  await a.fire(6500);
  assert.equal(a.status.hidden,true);
});

test('error pull tetap tampil dengan tombol tutup, tanpa timer maupun reload otomatis',async()=>{
  for(const options of [
    {result:{ok:false,message:'Ada perubahan lokal.'},statusCode:409},
    {unavailable:true},
    {streamChunks:[JSON.stringify({type:'result',result:{ok:false,message:'Pull gagal.'}})+'\n']}
  ]){
    const a=setup({...options,versions:['new-instance']});
    await a.click();
    assert.equal(a.button.disabled,false);
    assert.equal(a.button['aria-busy'],'false');
    assert.equal(a.overlay.hidden,true);assert.equal(a.status.hidden,false);
    assert.equal(a.status['data-error'],'true');
    assert.equal(a.statusClose.hidden,false);
    assert.equal(a.hasTimer(6500),false);
    for(let i=0;i<15;i++)await a.fire(700);
    assert.equal(a.status.hidden,false);assert.equal(a.reloads(),0);
    a.closeClick();
    assert.equal(a.status.hidden,true);
    assert.equal(a.statusClose.hidden,true);
    await a.fire(700);assert.equal(a.reloads(),1);
  }
});

test('tanpa token server tidak mengaktifkan ikon pull',()=>{
  const a=setup({token:''});
  assert.equal(a.button.hidden,true);
  assert.equal(a.stopButton.hidden,true);
  assert.equal(a.click,undefined);
  assert.equal(a.calls.length,0);
});

test('stop meminta konfirmasi; batal tidak mengirim request server',async()=>{
  const a=setup({confirmed:false});
  assert.equal(a.stopButton.hidden,false);
  await a.stopClick();
  assert.equal(a.confirmations(),1);
  assert.equal(a.calls.length,0);
  assert.equal(a.stopButton.disabled,false);
});

test('stop berhasil menonaktifkan pull dan polling tanpa menutup atau reload halaman',async()=>{
  const a=setup({result:{ok:true,message:'Server berhenti.'}});
  const stopping=a.stopClick();
  assert.equal(a.button.disabled,true);assert.equal(a.stopButton.disabled,true);
  await a.click();
  await stopping;
  assert.equal(a.calls.length,1);
  assert.equal(a.calls[0].url,'/__server_stop');
  assert.equal(a.calls[0].options.method,'POST');
  assert.equal(a.calls[0].options.headers['X-Kanvas-Pull-Token'],'local-token');
  assert.match(a.statusText.textContent,/Server berhenti/);
  assert.equal(a.button.disabled,true);assert.equal(a.stopButton.disabled,true);
  await a.fire(700);
  assert.equal(a.calls.length,1);
  assert.equal(a.reloads(),0);
});

test('stop ditolak saat pull berjalan atau server tidak dapat dihentikan',async()=>{
  const a=setup({result:{ok:true,updated:false,message:'Tidak ada commit baru'}});
  const p=a.click();
  assert.equal(a.stopButton.disabled,true);
  await a.stopClick();await p;
  assert.equal(a.confirmations(),0);
  assert.equal(a.calls.length,1);
  assert.equal(a.stopButton.disabled,false);
  const b=setup({result:{ok:false,message:'Pull sedang berjalan.'},statusCode:409});
  await b.stopClick();
  assert.equal(b.button.disabled,false);
  assert.equal(b.stopButton.disabled,false);
  assert.match(b.statusText.textContent,/Pull sedang berjalan/);
});

test('perubahan server menunggu instance baru sebelum reload, tidak membuka tab baru',async()=>{
  const a=setup({result:{ok:true,updated:true,restart:true,message:'Server sedang restart…'},
    versions:['busy','offline','initial','new-instance']});
  await a.click();
  assert.equal(a.reloads(),0);
  assert.equal(a.button.disabled,true);assert.equal(a.stopButton.disabled,true);
  assert.equal(a.overlay.hidden,false);assert.equal(a.overlay['data-complete'],'false');
  assert.match(a.message.textContent,/Menunggu server memulai ulang/);
  assert.equal(a.hasTimer(1000),true);
  await a.fire(1000);assert.equal(a.elapsed.textContent,'1 detik');
  for(let i=0;i<3;i++){await a.fire(500);assert.equal(a.reloads(),0);}
  await a.fire(500);
  assert.equal(a.reloads(),1);
  assert.match(a.message.textContent,/Server siap/);
  assert.equal(a.progress['aria-valuenow'],'100');
  assert.equal(a.hasTimer(1000),false);
  assert.equal(a.calls.filter(c=>c.url==='/__git_pull').length,1);
});

test('penghitung waktu berlanjut dari Git pull sampai server baru siap',async()=>{
  const a=setup({deferPull:true,result:{ok:true,updated:true,restart:true,message:'Restart…'},versions:['new-instance']});
  const pending=a.click();
  await a.fire(1000);await a.fire(1000);
  a.completePull();await pending;
  assert.equal(a.elapsed.textContent,'2 detik');
  assert.match(a.message.textContent,/Menunggu server/);
  await a.fire(1000);assert.equal(a.elapsed.textContent,'3 detik');
  await a.fire(500);
  assert.equal(a.reloads(),1);
  assert.equal(a.hasTimer(1000),false);
});

test('sintaks server tidak valid mempertahankan halaman dan menghentikan auto-reload',async()=>{
  const a=setup({result:{ok:true,updated:true,restartBlocked:true,message:'Server lama tetap berjalan.'}});
  await a.click();
  assert.equal(a.reloads(),0);
  assert.equal(a.button.disabled,false);
  assert.match(a.statusText.textContent,/Server lama/);assert.equal(a.overlay.hidden,true);
  assert.equal(a.statusClose.hidden,false);assert.equal(a.hasTimer(6500),false);
  await a.fire(700);
  assert.equal(a.calls.length,1);
});

test('restart yang terlalu lama memberi pesan pemulihan tanpa reload halaman offline',async()=>{
  const a=setup({result:{ok:true,updated:true,restart:true,message:'Restart…'},versions:Array(61).fill('offline')});
  await a.click();
  for(let i=0;i<61;i++)await a.fire(500);
  assert.equal(a.reloads(),0);
  assert.equal(a.button.disabled,false);
  assert.match(a.statusText.textContent,/Server belum kembali/);assert.equal(a.overlay.hidden,true);
  assert.equal(a.statusClose.hidden,false);assert.equal(a.hasTimer(6500),false);
  assert.equal(a.hasTimer(1000),false);
  a.closeClick();assert.equal(a.status.hidden,true);
});
