'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {join} = require('node:path');

const script = fs.readFileSync(join(__dirname, '../server.py'), 'utf8')
  .match(/RELOAD = """\n<script>([\s\S]*?)<\/script>/)[1];

function setup({result, statusCode=200, unavailable=false, token='local-token'}={}) {
  let click, reloads=0, nextTimer=0;
  const calls=[],timers=new Map();
  const button={hidden:true,disabled:false,addEventListener(type,fn){assert.equal(type,'click');click=fn;},
    setAttribute(key,value){this[key]=value;}};
  const status={hidden:true,textContent:''};
  vm.runInNewContext(script,{
    document:{currentScript:{dataset:{version:'initial',pullToken:token}},
      getElementById:id=>id==='gitPull'?button:status},
    location:{reload(){reloads++;}},
    setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},
    clearTimeout(id){timers.delete(id);},
    fetch:async(url,options)=>{
      calls.push({url,options});
      if(url==='/__version')return {ok:true,text:async()=>'initial'};
      if(unavailable)throw new Error('Server tidak tersedia');
      return {ok:statusCode===200,json:async()=>result};
    }
  });
  async function fire(delay){
    const found=[...timers.entries()].find(([,t])=>t.delay===delay);
    assert.ok(found,'timer '+delay);
    timers.delete(found[0]);await found[1].fn();
  }
  return {button,status,calls,click,fire,reloads:()=>reloads};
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
  await a.click(); // klik berulang tidak menambah request
  await pending;
  const posts=a.calls.filter(c=>c.url==='/__git_pull');
  assert.equal(posts.length,1);
  assert.equal(posts[0].options.method,'POST');
  assert.equal(posts[0].options.headers['X-Kanvas-Pull-Token'],'local-token');
  assert.equal(a.status.textContent,'Pull berhasil.');
  await a.fire(700);
  assert.equal(a.calls.length,2); // auto-reload ditahan ketika pull
  await a.fire(500);
  assert.equal(a.reloads(),1);
});

test('pull tanpa commit baru atau gagal tidak reload dan ikon aktif kembali',async()=>{
  for(const options of [
    {result:{ok:true,updated:false,message:'Sudah terbaru.'}},
    {result:{ok:false,message:'Ada perubahan lokal.'},statusCode:409},
    {unavailable:true}
  ]){
    const a=setup(options);
    await a.click();
    assert.equal(a.reloads(),0);
    assert.equal(a.button.disabled,false);
    assert.equal(a.button['aria-busy'],'false');
    assert.equal(a.status.hidden,false);
    await a.fire(6500);
    assert.equal(a.status.hidden,true);
  }
});

test('tanpa token server tidak mengaktifkan ikon pull',()=>{
  const a=setup({token:''});
  assert.equal(a.button.hidden,true);
  assert.equal(a.click,undefined);
  assert.equal(a.calls.length,0);
});
