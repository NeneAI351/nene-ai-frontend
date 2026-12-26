const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {Blob} = require('node:buffer');
const source = fs.readFileSync(__dirname + '/../app/src/main/assets/downloads.js', 'utf8');

test('save uses bounded chunks, handles revocation and releases the next request',async () => {
  const expected=Buffer.alloc(451299);
  for (let i=0;i<expected.length;i++) expected[i]=i%251;
  let available=true;
  const out=[];
  const bridge={postMessage:msg=>out.push(msg)};
  const globals={NeneFiles:bridge,URL,btoa,document:{addEventListener(){}},
    HTMLAnchorElement:class {},fetch:async()=>({ok:available,blob:()=>new Blob([expected])})};
  globals.window=globals.top=globals;
  vm.runInNewContext(source,globals);
  assert.equal(globals.neneSave('file:///private','private'),false);
  assert.equal(globals.neneSave('blob:https://neneai.app/test','film.mp4'),true);
  available=false;
  assert.equal(globals.neneSave('https://neneai.app/','overlap'),false);
  assert.equal(out.shift(),'save:film.mp4');
  const parts=[];
  for(let i=0;i<10;i++) {
    await bridge.onmessage({data:'next'});
    const msg=out.shift();
    if(msg==='done') break;
    assert.match(msg,/^part:/);
    assert.ok(msg.length<200000);
    parts.push(Buffer.from(msg.slice(5),'base64'));
  }
  assert.deepEqual(Buffer.concat(parts),expected);
  await bridge.onmessage({data:'stop'});
  assert.ok(globals.neneSave('https://neneai.app/expired','expired.mp4'));
  await bridge.onmessage({data:'next'});
  assert.equal(out.pop(),'error');
});
