/* Owner-scoped, bounded movie download with manifest and device-file verification. */
(() => {
 'use strict';
 const MAX_CHUNK=8*1024*1024, MAX_FILE=32*1024*1024*1024, MAX_CHUNKS=32768;
 const validHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 const positive=v=>Number.isSafeInteger(v)&&v>0;
 function manifest(value,owner,id,knownSize){
  if(!value||value.owner_id!==owner||value.movie_id!==id||!positive(value.size_bytes)||value.size_bytes>MAX_FILE||value.size_bytes!==knownSize||!validHash(value.sha256)||!Array.isArray(value.chunks)||!value.chunks.length||value.chunks.length>MAX_CHUNKS)throw Error('Movie download manifest could not be verified.');
  let offset=0;const chunks=[];
  for(let i=0;i<value.chunks.length;i++){const c=value.chunks[i];if(!c||c.index!==i||c.offset!==offset||!positive(c.length)||c.length>MAX_CHUNK||!validHash(c.sha256))throw Error('Movie download manifest has invalid chunks.');chunks.push(Object.freeze({index:i,offset,length:c.length,sha256:c.sha256}));offset+=c.length;if(offset>knownSize)throw Error('Movie download manifest has invalid size.');}
  if(offset!==knownSize)throw Error('Movie download manifest is incomplete.');
  return Object.freeze({movie_id:id,owner_id:owner,size_bytes:knownSize,sha256:value.sha256,chunks:Object.freeze(chunks)});
 }
 function signedUrl(value,part,storageBase,owner,movie){
  if(!value||value.index!==part.index||value.length!==part.length||value.sha256!==part.sha256||!positive(value.expires_in)||value.expires_in>120||typeof value.url!=='string')throw Error('Movie download chunk authorization could not be verified.');
  let u,b;try{u=new URL(value.url);b=new URL(storageBase)}catch(_){throw Error('Invalid movie storage address.');}
  const project=/^([a-z0-9]+)\.supabase\.co$/.exec(b.hostname)?.[1],bucket=({'agchmegopyktwofcupny':'nene-media-staging','ofsfhxtpaudxhrgceoiz':'nene-media-production'})[project];
  const origins=[b.origin,'https://'+project+'.storage.supabase.co'];
  if(b.protocol!=='https:'||!bucket||b.username||b.password||b.port||u.protocol!=='https:'||!origins.includes(u.origin)||u.username||u.password||u.hash||!u.pathname.startsWith('/storage/v1/s3/'+bucket+'/movie-studio/'+encodeURIComponent(owner)+'/'+encodeURIComponent(movie)+'/')||!u.pathname.endsWith('/chunk-'+String(part.index).padStart(3,'0')+'.bin')||u.searchParams.get('X-Amz-Algorithm')!=='AWS4-HMAC-SHA256'||!u.searchParams.get('X-Amz-Credential')||!u.searchParams.get('X-Amz-Date')||!u.searchParams.get('X-Amz-SignedHeaders')||!/^\d+$/.test(u.searchParams.get('X-Amz-Expires')||'')||Number(u.searchParams.get('X-Amz-Expires'))>120||!validHash(u.searchParams.get('X-Amz-Signature')))throw Error('Untrusted movie storage address.');
  return u.href;
 }
 // Streaming SHA-256 (FIPS 180-4), retaining one 64-byte block plus the bounded active chunk.
 const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
 const r=(v,n)=>(v>>>n)|(v<<(32-n));
 class Sha256{
  constructor(){this.h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);this.block=new Uint8Array(64);this.w=new Uint32Array(64);this.used=0;this.bytes=0;this.done=false;}
  compress(bytes,off){const w=this.w;for(let i=0;i<16;i++){const j=off+i*4;w[i]=(bytes[j]<<24)|(bytes[j+1]<<16)|(bytes[j+2]<<8)|bytes[j+3];}for(let i=16;i<64;i++){let a=w[i-15],b=w[i-2];w[i]=(w[i-16]+(r(a,7)^r(a,18)^(a>>>3))+w[i-7]+(r(b,17)^r(b,19)^(b>>>10)))>>>0;}let [a,b,c,d,e,f,g,h]=this.h;for(let i=0;i<64;i++){const t1=(h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^((~e)&g))+K[i]+w[i])>>>0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c)))>>>0;h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}const values=[a,b,c,d,e,f,g,h];for(let i=0;i<8;i++)this.h[i]=(this.h[i]+values[i])>>>0;}
  update(bytes){if(this.done)throw Error('Hash already finalized.');this.bytes+=bytes.byteLength;let off=0;if(this.used){const n=Math.min(64-this.used,bytes.length);this.block.set(bytes.subarray(0,n),this.used);this.used+=n;off+=n;if(this.used===64){this.compress(this.block,0);this.used=0;}}while(off+64<=bytes.length){this.compress(bytes,off);off+=64;}if(off<bytes.length){this.block.set(bytes.subarray(off),0);this.used=bytes.length-off;}}
  digest(){if(this.done)throw Error('Hash already finalized.');this.done=true;const bitLength=this.bytes*8;this.block[this.used++]=128;if(this.used>56){this.block.fill(0,this.used);this.compress(this.block,0);this.used=0;}this.block.fill(0,this.used,56);const view=new DataView(this.block.buffer);view.setUint32(56,Math.floor(bitLength/4294967296));view.setUint32(60,bitLength>>>0);this.compress(this.block,0);return Array.from(this.h,n=>n.toString(16).padStart(8,'0')).join('');}
 }
 async function direct(url,part,same,signal,fetcher){
  const chunkController=new AbortController(),onAbort=()=>chunkController.abort();if(signal.aborted)onAbort();else signal.addEventListener('abort',onAbort,{once:true});const timer=setTimeout(onAbort,120000);
  try{const r=await fetcher(url,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:chunkController.signal});
  await same();if(!r.ok){await r.body?.cancel?.();const e=Error('Movie storage download was interrupted.');e.expired=[401,403,404].includes(r.status);throw e;}
  if(r.status!==200||!r.body?.getReader){await r.body?.cancel?.();throw Error('Movie storage returned an invalid response.');}
  const len=r.headers.get('Content-Length');if(len!==null&&Number(len)!==part.length){await r.body.cancel();throw Error('Movie chunk size did not match.');}
  const reader=r.body.getReader(),bytes=new Uint8Array(part.length);let off=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;await same();if(off+value.byteLength>part.length)throw Error('Movie chunk exceeded the verified size.');bytes.set(value,off);off+=value.byteLength;}if(off!==part.length){const e=Error('Movie chunk was incomplete.');e.interrupted=true;throw e;}}
  catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  if(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))!==part.sha256)throw Error('Movie chunk failed its integrity check.');
  await same();return bytes;}finally{clearTimeout(timer);signal.removeEventListener('abort',onAbort);}
 }
 async function browserSink(handle,m,same){
  const writer=await handle.createWritable();let closed=false;
  return {async append(bytes){await same();await writer.write(bytes);},async finish(){await same();await writer.close();closed=true;const file=await handle.getFile();if(file.size!==m.size_bytes)throw Error('Saved file size could not be verified.');const h=new Sha256();for(let off=0;off<file.size;off+=MAX_CHUNK){await same();h.update(new Uint8Array(await file.slice(off,off+MAX_CHUNK).arrayBuffer()));}await same();if(h.digest()!==m.sha256)throw Error('Saved file checksum did not match.');return {verified:true,size_bytes:file.size,sha256:m.sha256,location:'selected-folder'};},async abort(){if(!closed)await writer.abort();}};
 }
 async function nativeSink(bridge,m,same){
  await same();
  const key='nene.movie.download.resume.'+m.owner_id+'.'+m.movie_id+'.'+m.sha256;
  let resume;try{resume=window.localStorage.getItem(key)}catch(_){}
  if(typeof resume!=='string'||!/^[a-f0-9]{64}$/.test(resume)){resume=hex(crypto.getRandomValues(new Uint8Array(32)));try{window.localStorage.setItem(key,resume)}catch(_){}}
  const forget=()=>{try{window.localStorage.removeItem(key)}catch(_){}};
  const begin=await bridge.begin({owner_id:m.owner_id,movie_id:m.movie_id,resume_key:resume,filename:'NENE-AI-movie.mp4',size_bytes:m.size_bytes,sha256:m.sha256});
  let offset=begin?.offset;if(!Number.isSafeInteger(offset)||offset<0||offset>m.size_bytes){await bridge.abort?.();forget();throw Error('Private movie download could not be resumed.');}
  return {resumeOffset:offset,requiresFullHash:false,async append(bytes,part){await same();if(offset>=part.offset+part.length)return;if(offset<part.offset)throw Error('Private movie download offset is invalid.');const remaining=bytes.subarray(offset-part.offset),sha=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',remaining)));await same();const result=await bridge.append({offset,sha256:sha,bytes:remaining});if(result?.offset!==part.offset+part.length)throw Error('Private movie download receipt did not match.');offset=result.offset;},async finish(){await same();if(offset!==m.size_bytes)throw Error('Private movie download is incomplete.');const r=await bridge.finish({sha256:m.sha256,size_bytes:m.size_bytes});const verified=r?.status==='saved'&&['gallery-videos','selected-folder'].includes(r.location)&&r.size_bytes===m.size_bytes&&r.sha256===m.sha256;if(verified)forget();return {verified,size_bytes:r?.size_bytes,sha256:r?.sha256,location:r?.location};},async abort(){try{await bridge.abort?.()}finally{forget();}},async pause(){await bridge.pause?.();}};
 }
 async function transfer({owner,id,size,api,same,storageBase,sinkFactory,progress,controller,fetcher=fetch}){
  await same();const m=manifest(await api('/movies/'+id+'/download-manifest'),owner,id,size);await same();
  const sink=await sinkFactory(m,same);const resumeOffset=sink.requiresFullHash===false&&Number.isSafeInteger(sink.resumeOffset)?sink.resumeOffset:0;const hash=resumeOffset>0?null:new Sha256();let accepted=false,interrupted=false;
  try{for(const part of m.chunks){
   await same();
   // Native bridge independently reads and hashes the whole staged file, then
   // hashes the Gallery copy. Never fetch fully saved parts a second time.
   if(resumeOffset>=part.offset+part.length){progress?.(part.offset+part.length,m.size_bytes);continue;}
   let bytes;
   for(let attempt=0;attempt<2;attempt++){
    let ticket;try{ticket=await api('/movies/'+id+'/download-chunk/'+part.index)}catch(e){await same();interrupted=e.name==='TypeError'||e.name==='AbortError';throw e;}
    const url=signedUrl(ticket,part,storageBase,owner,id);await same();
    try{bytes=await direct(url,part,same,controller.signal,fetcher);break;}
    catch(e){await same();if(attempt===0&&e.expired)continue;interrupted=e.expired||e.interrupted||e.name==='TypeError'||e.name==='AbortError'||e.message==='Movie storage download was interrupted.';throw e;}
   }
   await same();hash?.update(bytes);await sink.append(bytes,part);bytes=null;await same();progress?.(part.offset+part.length,m.size_bytes);
  }if(hash&&hash.digest()!==m.sha256)throw Error('Movie file checksum did not match.');await same();const receipt=await sink.finish(m);await same();if(receipt?.verified!==true||receipt.size_bytes!==m.size_bytes||receipt.sha256!==m.sha256)throw Error('Saved movie could not be verified.');accepted=true;return receipt;
  }finally{if(!accepted){if(interrupted&&sink.pause)await sink.pause().catch(()=>{});else await sink.abort().catch(()=>{});}}
 }
 window.NENEMovieDownload=Object.freeze({transfer,browserSink,nativeSink,manifest,signedUrl,Sha256});
})();
