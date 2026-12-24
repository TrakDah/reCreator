import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson,wrapAutoload,plainRson,isAutoload} from '../dist/modules/rson.js';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-autoload'],{cwd:root});
const html=readFileSync(root+'.test-build-autoload/START-reCreator.html','utf8');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const studio=(bpm,name)=>{const song=createDemo();song.title='AUTOLOAD';song.bpm=bpm;song.studio={labels:{'A:4':name},outputs:{A:'loopMIDI B'}};return song;};
// The file runs before the app does, as when it lies beside the page.
async function start(file,kept,run){
  const page=file?html.replace(/<script src="AUTOLOAD\.rson"[^>]*><\/script>/,()=>`<script>${file}</script>`):html;
  const dom=new JSDOM(page,{url:'http://localhost/',runScripts:'dangerously',beforeParse(w){
    for(const [key,value] of Object.entries(kept))w.localStorage.setItem(key,value);
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window;
  try{await wait(30);await run(w,id=>w.document.getElementById(id));}finally{await wait(40);w.close();}
}
const room={'recreator.recording':JSON.stringify({countIn:3}),'recreator.levels':'off','evil':'x'};

test('The file is a script and a song at the same time',()=>{
  const plain=saveRson(studio(131,'TG BASS')),file=wrapAutoload(plain,room,5);
  let ran=null;new Function('reCreatorAutoload',file)(x=>{ran=x;});
  assert.equal(ran.song.bpm,131);assert.deepEqual(ran.autoload,{saved:5,room});
  assert.equal(openRson(file).song.studio.labels['A:4'],'TG BASS');
  assert.deepEqual(openRson(file),openRson(plain));assert.equal(plainRson(plain),plain.trim());
  assert.ok(isAutoload('AUTOLOAD.rson')&&isAutoload('autoload.RSON')&&!isAutoload('AUTOLOAD (1).rson'));
});

test('reCreator starts from it, and takes the settings of the room once',async()=>{
  const file=wrapAutoload(saveRson(studio(131,'TG BASS')),room,5);
  await start(file,{},(w,$)=>{
    assert.equal($('tempo').value,'131');assert.equal($('sessionName').textContent,'NEW SONG');
    assert.equal(JSON.parse(w.localStorage.getItem('recreator.recording')).countIn,3);
    assert.equal(w.localStorage.getItem('evil'),null,'only its own settings');
  });
  await start(file,{'recreator.autoload':'5','recreator.recording':'{"countIn":2}'},w=>
    assert.equal(JSON.parse(w.localStorage.getItem('recreator.recording')).countIn,2,'changed here since'));
});

test('The start that was chosen last is the one that counts',async()=>{
  const file=wrapAutoload(saveRson(studio(131,'TG BASS')),{},1000),own=saveRson(studio(99,'OTHER'));
  await start(file,{'recreator.start':own},(w,$)=>assert.equal($('tempo').value,'131'));
  await start(file,{'recreator.start':own,'recreator.start.at':'2000'},(w,$)=>assert.equal($('tempo').value,'99'));
  await start('',{'recreator.start':own},(w,$)=>assert.equal($('tempo').value,'99','without a file as before'));
});
