const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
async function settle(){for(let i=0;i<25;i++)await new Promise(r=>setImmediate(r));}
async function setup(mode='live',enabled=true,publicCheckout=false,generation=true,saved=false){const dom=new JSDOM(fs.readFileSync(__dirname+(publicCheckout?'/../credits.html':'/../payment-live-check.html'),'utf8'),{url:'https://neneai.app/payment-live-check.html',runScripts:'outside-only'}),w=dom.window,calls=[];w.NENE_DIRECTOR_CONFIG={backendUrl:'https://nene-ai.onrender.com'};w.neneAuthGetUserId=async()=>'owner';w.neneAuthGetAccessToken=async()=>'test-only-token';w.fetch=async(url,o={})=>{calls.push({url,o});if(url.endsWith('/api/generation-availability')&&generation==='offline')throw Error('network unavailable');let d=url.endsWith('/api/generation-availability')?{accepting_requests:generation}:url.endsWith('/packages')?{mode,live_payments_enabled:enabled,packages:[{id:'starter',name:'Starter',credits:'400',amount_ngn:5000}]}:{mode:'live',reference:'nene_'+'a'.repeat(32),authorization_url:'https://checkout.paystack.com/safe-token'};return {ok:true,json:async()=>d};};if(saved)w.localStorage.setItem('nene-payment-live-v1:owner',JSON.stringify({owner:'owner',reference:'nene_'+'a'.repeat(32),url:'https://checkout.paystack.com/safe-token'}));w.eval(fs.readFileSync(__dirname+'/../payment-live-check.js','utf8'));await settle();return {w,dom,calls};}
test('production live page never creates a checkout automatically and pins live mode',async()=>{const s=await setup();assert.equal(s.calls.length,1);const d=s.w.document;d.getElementById('testEmail').value='owner@example.test';d.getElementById('testCheckoutForm').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await settle();const c=s.calls.find(c=>c.url.endsWith('/checkout'));assert.equal(JSON.parse(c.o.body).expected_mode,'live');assert.match(d.body.textContent,/REAL MONEY/);assert.equal(d.getElementById('testCheckoutLink').hidden,false);s.dom.window.close();});
for(const [mode,enabled] of [['test',false],['live',false]])test('unapproved backend remains locked: '+mode+'/'+enabled,async()=>{const s=await setup(mode,enabled);assert.equal(s.w.document.getElementById('testCreate').disabled,true);assert.match(s.w.document.getElementById('testStatus').textContent,/locked/);assert.equal(s.calls.length,1);s.dom.window.close();});

test('customer checkout remains locked when generation is unavailable even with approved live payments',async()=>{const s=await setup('live',true,true,false);assert.equal(s.w.document.getElementById('testCreate').disabled,true);assert.match(s.w.document.getElementById('testStatus').textContent,/temporarily closed/);assert.equal(s.calls.filter(c=>c.url.endsWith('/checkout')).length,0);s.w.close();});
test('customer checkout is available only after both readiness checks and still requires an explicit submission',async()=>{const s=await setup('live',true,true,true);assert.equal(s.w.document.getElementById('testCreate').disabled,false);assert.equal(s.w.document.getElementById('testSignIn').hidden,true);assert.equal(s.w.document.getElementById('creditAuthSummary').textContent,'Signed in');assert.equal(s.w.document.getElementById('testVerify').hidden,true);assert.equal(s.calls.length,2);assert.equal(s.calls.filter(c=>c.url.endsWith('/checkout')).length,0);s.w.close();});

for(const customer of [false,true])test('closed sales preserve saved-payment verification without opening payment '+customer,async()=>{const s=await setup('live',false,customer,false,true),d=s.w.document;assert.equal(d.getElementById('testCreate').disabled,true);assert.equal(d.getElementById('testVerify').disabled,false);assert.equal(d.getElementById('testCheckoutLink').hidden,true);assert.match(d.getElementById('testStatus').textContent,/saved payment can still be checked/);assert.equal(s.calls.filter(c=>c.url.endsWith('/checkout')).length,0);s.w.close();});

test('generation availability outage cannot hide an existing payment receipt',async()=>{const s=await setup('live',true,true,'offline',true),d=s.w.document;assert.equal(d.getElementById('testCreate').disabled,true);assert.equal(d.getElementById('testVerify').disabled,false);assert.equal(d.getElementById('testCheckoutLink').hidden,true);s.w.close();});
test('checking an existing payment while sales are closed verifies only that reference and never initializes another checkout',async()=>{const s=await setup('live',false,true,false,true),reference='nene_'+'a'.repeat(32);s.w.fetch=async(url,o={})=>{s.calls.push({url,o});const data=url.endsWith('/verify')?{credited:true,reference}:url.endsWith('/wallet/paid')?{paid_available_credits:'400',free_generation:false}:url.endsWith('/api/wallet')?{wallet:{available_credits:'400'}}:{items:[{entry_type:'purchase',amount:'400',metadata:{provider:'paystack',reference}}]};return {ok:true,json:async()=>data};};s.w.document.getElementById('testVerify').click();await settle();const checks=s.calls.filter(c=>c.url.endsWith('/verify'));assert.equal(checks.length,1);assert.equal(JSON.parse(checks[0].o.body).reference,reference);assert.equal(s.calls.filter(c=>c.url.endsWith('/checkout')).length,0);assert.match(s.w.document.getElementById('testReceipt').textContent,/one purchase entry/);s.w.close();});

test('website checkout passes only the selected bank transfer method',async()=>{
 const s=await setup('live',true,true,true),d=s.w.document;
 d.querySelector('input[value=bank_transfer]').checked=true;
 d.getElementById('testEmail').value='owner@example.test';
 d.getElementById('testCheckoutForm').dispatchEvent(new s.w.Event('submit',{cancelable:true}));
 await settle();
 const request=s.calls.find(c=>c.url.endsWith('/checkout'));
 assert.deepEqual(JSON.parse(request.o.body),{package_id:'starter',email:'owner@example.test',expected_mode:'live',payment_method:'bank_transfer'});
 s.w.close();
});

test('recognized Play Android WebView cannot initialize a new checkout or reopen a saved checkout URL',async()=>{
 const s=await setup('live',true,true,true,true),d=s.w.document;
 // Reload the payment scripts in an isolated new document with the native WebView UA.
 const dom=new JSDOM(fs.readFileSync(__dirname+'/../credits.html','utf8'),{url:'https://neneai.app/credits.html',runScripts:'outside-only'});
 const w=dom.window;
 Object.defineProperty(w.navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 16; Phone Build/AP4A; wv) AppleWebKit/537.36 Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36'});
 for(const key of ['NENE_DIRECTOR_CONFIG','neneAuthGetUserId','neneAuthGetAccessToken','fetch'])w[key]=s.w[key];
 w.localStorage.setItem('nene-payment-live-v1:owner',s.w.localStorage.getItem('nene-payment-live-v1:owner'));
 w.eval(fs.readFileSync(__dirname+'/../payment-surface.js','utf8'));
 w.eval(fs.readFileSync(__dirname+'/../payment-live-check.js','utf8'));await settle();
 assert.equal(w.NENE_PLAY_PAYMENT_SURFACE,true);
 assert.equal(w.document.getElementById('testCreate').disabled,true);
 assert.equal(w.document.getElementById('testCheckoutLink').hidden,true);
 assert.equal(w.document.getElementById('testVerify').disabled,false);
 w.document.getElementById('testCheckoutForm').dispatchEvent(new w.Event('submit',{cancelable:true}));await settle();
 assert.equal(s.calls.filter(c=>c.url.endsWith('/checkout')).length,0);dom.window.close();s.w.close();
});

test('Android Chrome actual website remains an eligible web surface',()=>{
 const dom=new JSDOM('',{url:'https://neneai.app/credits.html',runScripts:'outside-only'});
 const w=dom.window;Object.defineProperty(w.navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'});
 w.eval(fs.readFileSync(__dirname+'/../payment-surface.js','utf8'));
 assert.equal(w.NENE_PLAY_PAYMENT_SURFACE,false);w.close();
});
