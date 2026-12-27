import test from 'node:test';
import assert from 'node:assert/strict';
import {unpack,fetchPackage} from '../zip.js';
import {zip} from './fixtures.js';
import {writeFiles} from '../filesystem.js';
test('extract ZIP, remove wrapper folders, preserve internal resources',async()=>{const files=await unpack(zip([['repo-v1/manifest.json','{}'],['repo-v1/icons/a.txt','icon']]));assert.deepEqual(files.map(f=>f.name),['manifest.json','icons/a.txt']);assert.equal(new TextDecoder().decode(files[1].data),'icon');});
test('reject traversal, Windows aliases, collisions and corrupt content',async()=>{for(const name of ['../x','/x','C:/x','NUL','x\\y','x./a'])await assert.rejects(unpack(zip([[name,'x']])));await assert.rejects(unpack(zip([['a','x'],['A','y']])));await assert.rejects(unpack(zip([['a','x'],['a/b','y']])));const bytes=zip([['a','x']]);bytes[31]^=1;await assert.rejects(unpack(bytes));});
test('write directly into fixed project folder and commit manifest last',async()=>{const writes=[];function dir(path){return {name:'GitHub插件',getDirectoryHandle:async n=>dir(path+'/'+n),getFileHandle:async n=>({createWritable:async()=>({write:async()=>writes.push(path+'/'+n),close:async()=>{},abort:async()=>{}})})};}const files=await unpack(zip([['v1/manifest.json','{}'],['v1/content.js','script']]));const path=await writeFiles(dir('root'),'a/b',files);assert.equal(path,'GitHub插件/a_b');assert.deepEqual(writes,['root/a_b/content.js','root/a_b/manifest.json']);});
test('subfolder manifests are also committed last',async()=>{const writes=[];function dir(path){return {name:'root',getDirectoryHandle:async n=>dir(path+'/'+n),getFileHandle:async n=>({createWritable:async()=>({write:async()=>writes.push(path+'/'+n),close:async()=>{},abort:async()=>{}})})};}const files=await unpack(zip([['w/extension/manifest.json','{}'],['w/extension/a.js','x'],['w/package.json','{}']]));await writeFiles(dir('r'),'a/b',files);assert.equal(writes.at(-1),'r/a_b/extension/manifest.json');});
test('package downloads survive slow links, but stop when data stalls, the total cap passes or GitHub refuses',async()=>{
 const original=globalThis.fetch,part=new Uint8Array(4).fill(7);
 // Emits `count` chunks `gap` ms apart, then closes unless it should hang.
 const serve=(count,gap,hang=false,status=200)=>{globalThis.fetch=async(url,{signal})=>new Response(new ReadableStream({async start(c){signal.addEventListener('abort',()=>{try{c.error(signal.reason);}catch{}});try{for(let n=0;n<count;n++){await new Promise(r=>setTimeout(r,gap));c.enqueue(part);}if(!hang)c.close();}catch{}}}),{status});};
 try{
  serve(8,40);assert.equal((await fetchPackage('u',150,5000)).length,32,'total time exceeds the stall limit');
  serve(1,5,true);await assert.rejects(fetchPackage('u',60,5000),/没有收到数据/);
  serve(100,20);await assert.rejects(fetchPackage('u',1000,120),/3 分钟/);
  serve(1,1,false,404);await assert.rejects(fetchPackage('u'),/404/);
 }finally{globalThis.fetch=original;}
});
