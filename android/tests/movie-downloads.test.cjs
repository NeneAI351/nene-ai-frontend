const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto,createHash}=require('node:crypto');
const source=fs.readFileSync(__dirname+'/../app/src/main/assets/movie-downloads.js','utf8');
const native=fs.readFileSync(__dirname+'/../app/src/main/java/com/neneai/app/MovieGalleryDownloads.java','utf8');
const sha=b=>createHash('sha256').update(b).digest('hex');
function fixture(stages=new Map()){
  let current,failAt,delayed;
  const msgs=[];
  const bridge={postMessage(raw){
    const msg=JSON.parse(raw),a=msg.args,key=a.owner_id+':'+a.movie_id+':'+a.resume_key;
    msgs.push(msg);let result={id:msg.id,status:'failed'};
    if(msg.method==='begin'){
      current=key;if(!stages.has(key))stages.set(key,Buffer.alloc(0));
      Object.assign(result,{status:'ready',offset:stages.get(key).length});
    }else if(key===current){
      if(msg.method==='append'&&a.offset!==failAt){
        const part=Buffer.from(a.bytes,'base64');
        assert.ok(part.length<=96*1024);assert.ok(raw.length<200000);
        assert.equal(sha(part),a.sha256);assert.equal(a.offset,stages.get(key).length);
        stages.set(key,Buffer.concat([stages.get(key),part]));Object.assign(result,{status:'ready',offset:stages.get(key).length});
      }else if(msg.method==='finish'){
        if(delayed===true){delayed=msg;return;}
        const b=stages.get(key);
        if(b.length===a.size_bytes&&sha(b)===a.sha256)Object.assign(result,{status:'saved',size_bytes:b.length,sha256:sha(b),location:'gallery-videos'});
      }else if(msg.method==='pause'){current=null;result.status='paused';}
      else if(msg.method==='abort'){
        stages.delete(key);current=null;result.status='aborted';
        if(delayed&&delayed.id)queueMicrotask(()=>bridge.onmessage({data:JSON.stringify({id:delayed.id,status:'failed'})}));
      }
    }
    queueMicrotask(()=>bridge.onmessage({data:JSON.stringify(result)}));
  }};
  const g={NeneMovieFiles:bridge,crypto:webcrypto,ArrayBuffer,Uint8Array,btoa,setTimeout,clearTimeout};
  g.window=g.top=g;vm.runInNewContext(source,g);
  return {adapter:g.NENEMovieNativeDownload,msgs,stages,interruptAt:n=>{failAt=n},delayFinish:()=>{delayed=true}};
}
const data=Buffer.alloc(8*1024*1024+111,17);
const manifest={owner_id:'owner-a',movie_id:'movie-a',resume_key:'b'.repeat(64),filename:'movie.mp4',size_bytes:data.length,sha256:sha(data)};
test('8MiB range bounded transfer + verified receipt',async()=>{
  const {adapter,msgs}=fixture();assert.equal((await adapter.begin(manifest)).offset,0);
  const first=data.subarray(0,8*1024*1024),last=data.subarray(first.length);
  assert.equal((await adapter.append({offset:0,sha256:sha(first),bytes:first})).offset,first.length);
  assert.equal((await adapter.append({offset:first.length,sha256:sha(last),bytes:last})).offset,data.length);
  const r=await adapter.finish({sha256:manifest.sha256,size_bytes:data.length});
  assert.equal(r.status,'saved');assert.equal(r.sha256,manifest.sha256);
  assert.ok(msgs.filter(m=>m.method==='append').length>80);
});
test('interrupted exact resume, different account starts at zero',async()=>{
  const f=fixture(),a=f.adapter;await a.begin(manifest);f.interruptAt(96*1024);
  const first=data.subarray(0,8*1024*1024);
  assert.equal((await a.append({offset:0,sha256:sha(first),bytes:first})).status,'failed');
  assert.equal((await a.pause()).status,'paused');
  assert.equal((await a.begin({...manifest,owner_id:'owner-b',resume_key:'c'.repeat(64)})).offset,0);
  assert.equal((await a.abort()).status,'aborted');f.interruptAt(null);
  const r=await a.begin(manifest);assert.equal(r.offset,96*1024);
  const suffix=first.subarray(r.offset),last=data.subarray(first.length);
  assert.equal((await a.append({offset:r.offset,sha256:sha(suffix),bytes:suffix})).offset,first.length);
  assert.equal((await a.append({offset:first.length,sha256:sha(last),bytes:last})).offset,data.length);
  assert.equal((await a.finish({sha256:manifest.sha256,size_bytes:data.length})).status,'saved');
});
test('incorrect hash/offset, excessive chunk and premature finish fail locally',async()=>{
  const {adapter:a,msgs}=fixture();await a.begin(manifest);const b=data.subarray(0,100);
  assert.equal((await a.append({offset:0,sha256:'f'.repeat(64),bytes:b})).status,'failed');
  assert.equal((await a.append({offset:1,sha256:sha(b),bytes:b})).status,'failed');
  assert.equal((await a.append({offset:0,sha256:sha(data),bytes:data})).status,'failed');
  assert.equal((await a.finish({sha256:manifest.sha256,size_bytes:data.length})).status,'failed');assert.equal(msgs.length,1);
});
test('native safeguards and permission fallback',()=>{
  for(const pattern of [/Collections\.singleton\("https:\/\/neneai\.app"\)/,/!main \|\| closed/,/getNoBackupFilesDir\(\)/,/resume_key/,/tryLock\(\)/,/position!=stage\.length\(\)/,/verifyStage\(\)/,/IS_PENDING,1/,/openInputStream\(target\)/,/IS_PENDING,0/,/ACTION_CREATE_DOCUMENT/,/synchronized\(publishGate\)/])assert.match(native,pattern);
  assert.equal((native.match(/getContentResolver\(\)\.delete\(target/g)||[]).length,1);
});
test('account switch can abort during finish',async()=>{
  const f=fixture(),a=f.adapter,b=Buffer.from('movie'),m={...manifest,size_bytes:b.length,sha256:sha(b)};
  await a.begin(m);await a.append({offset:0,bytes:b,sha256:m.sha256});f.delayFinish();
  const finishing=a.finish({size_bytes:b.length,sha256:m.sha256});assert.equal((await a.abort()).status,'aborted');
  assert.equal((await finishing).status,'failed');assert.deepEqual(f.msgs.map(x=>x.method),['begin','append','finish','abort']);
});
