const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const window={};vm.runInNewContext(fs.readFileSync('ai-video-section.js','utf8'),{window,document:{currentScript:{src:'https://app.test/ai-video-section.js'}},URL});
const s=window.NENEAISection;
test('5 minute video may select 2:15 to 2:21 precisely',()=>{const r=s.validateRange('02:15','02:21',300);assert.equal(r.start,135);assert.equal(r.end,141);assert.equal(r.duration,6);assert.equal(r.total,300);assert.equal(s.formatTime(135),'02:15');});
test('invalid/oversized range rejected before charge',()=>{for(const [a,b,t] of [['wrong','2:21',300],['2:21','2:15',300],['2:15','2:45',300],['4:55','5:03',300],['2:15','2:21',301]])assert.throws(()=>s.validateRange(a,b,t));});
test('extract seeks to exactly selected start and encodes only six seconds',()=>{const args=s.extractArgs(s.validateRange('02:15','02:21',300));assert.equal(args[args.indexOf('-ss')+1],'135');assert.equal(args[args.indexOf('-t')+1],'6');assert.equal(args.at(-1),'section.mp4');});
test('full assembly preserves both original sections, source audio and original duration',()=>{const args=s.mergeArgs(s.validateRange('02:15','02:21',300),640,480,24),f=args[args.indexOf('-filter_complex')+1];assert.match(f,/trim=start=0:end=135/);assert.match(f,/trim=start=141/);assert.match(f,/trim=duration=6/);assert.match(f,/concat=n=3/);assert.ok(args.includes('0:a:0?'));assert.equal(args[args.indexOf('-t')+1],'300');});


function loader(outcomes){
 const loaded=[],window={};
 const document={currentScript:{src:'https://app.test/ai-video-section.js?v=2'},createElement:()=>({remove(){}}),head:{append(script){
  loaded.push(script.src);const next=outcomes.shift();
  queueMicrotask(()=>{if(next==='ok'){window.FFmpegWASM={FFmpeg:class{}};script.onload?.();}else if(next==='empty')script.onload?.();else script.onerror?.();});
 }}};
 vm.runInNewContext(fs.readFileSync('ai-video-section.js','utf8'),{window,document,URL,setTimeout,clearTimeout});
 return {loaded,preload:window.NENEAISection.preload};
}
test('local tools load with cached pinned wrapper and share one pending load',async()=>{
 const t=loader(['ok']);await Promise.all([t.preload(),t.preload()]);assert.deepEqual(t.loaded,['https://app.test/vendor/ffmpeg/ffmpeg.js?v=0.12.15']);
});
test('wrapper transient error retries original trusted same-origin path',async()=>{
 const t=loader(['error','ok']);await t.preload();assert.deepEqual(t.loaded,['https://app.test/vendor/ffmpeg/ffmpeg.js?v=0.12.15','https://app.test/vendor/ffmpeg/ffmpeg.js']);
});
test('missing wrapper global and unavailable retry fail closed, subsequent attempt recovers',async()=>{
 const t=loader(['empty','error','ok']);await assert.rejects(t.preload(),/No additional credits were used/);await t.preload();assert.equal(t.loaded.length,3);
});
