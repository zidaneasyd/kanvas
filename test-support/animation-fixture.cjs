'use strict';

// Synthetic frames use deliberately different dimensions and arbitrary IDs.
const frames={
  first:{rows:['.a.','aaa'],anchor:[1.5,2]},
  reverse:{rows:['aaaa'],anchor:[2,1]},
  breathe1:{rows:['aa','aa','aa'],anchor:[1,3]},
  breathe2:{rows:['aaa','aaa','aaa'],anchor:[1,3]},
  walkA:{rows:['aaaaa','..a..'],anchor:[2.5,2]},
  walkB:{rows:['aaaaaa','..a...'],anchor:[2.5,2]},
  awayA:{rows:['aaaaaaa','...a...'],anchor:[3.5,2]},
  awayB:{rows:['aaaaaaaa','...a....'],anchor:[3.5,2]}
};
const map={};
for(const [dir,back,mirror] of [
  ['S',false,'last'],['SE',false,false],['E',false,false],['NE',true,false],
  ['N',true,'last'],['NW',true,true],['W',false,true],['SW',false,true]
]) {
  map[dir]={pose:back?'reverse':'first',run:back?'away':'walk',mirror};
  if(!back)map[dir].idle='breathe';
}
module.exports={format:'kanvas-character',version:2,name:'Uji Animasi',
  palette:{a:'#112233','α':'#abcdef'},frames,poses:{first:'first',reverse:'reverse'},
  animations:{
    breathe:{frames:[{frame:'breathe1',duration_ms:500},{frame:'breathe2',duration_ms:300}],loop:true},
    walk:{frames:[{frame:'walkA',duration_ms:110},{frame:'walkB',duration_ms:110}],loop:true},
    away:{frames:[{frame:'awayA',duration_ms:200},{frame:'awayB',duration_ms:200}],loop:true}
  },directionMap:map};
