const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const reference='nene_'+'a'.repeat(32);
const saved={owner:'owner',reference,url:'https://checkout.paystack.com/safe-token',packageId:'starter',method:'bank_transfer'};
const packages=[['starter','Starter',400,5000],['creator','Creator',1300,15000],['pro','Pro',3100,35000],['studio','Studio',4500,50000],['business','Business',9000,100000],['business_plus','Business Plus',18000,200000],['enterprise','Enterprise',45000,500000]].map(([id,name,credits,amount_ngn])=>({id,name,credits,amount_ngn}));
async function settle(){for(let i=0;i<25;i++)await new Promise(r=>setImmediate(r));}
async function setup({mode='live',enabled=true,generation=true,old=false,blocked=false,owner='owner',checkoutBody=null,verifyBody=null,ledgerBody=null,walletBody=null,catalogFailure=false,recent=[],callback=''}={}){
 const dom=new JSDOM(fs.readFileSync(__dirname+'/../credits.html','utf8'),{url:'https://neneai.app/credits.html'+callback,runScripts:'outside-only'}),w=dom.window,d=w.document,calls=[];
 w.scrollTo=()=>{};w.confirm=()=>true;
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://nene-ai.onrender.com'};
 w.neneAuthGetUserId=async()=>owner;w.neneAuthGetAccessToken=async()=>owner?'test-only-token':null;
 if(blocked)Object.defineProperty(w.navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 16; Phone; wv) AppleWebKit/537.36 Version/4.0 Chrome/140 Mobile Safari/537.36'});
 w.fetch=async(url,o={})=>{
  calls.push({url,o});
  if(url.endsWith('/packages')&&catalogFailure)throw Error('offline');
  if(url.endsWith('/generation-availability')&&generation==='offline')throw Error('offline');
  const data=url.endsWith('/packages')?{mode,currency:'NGN',live_payments_enabled:enabled,packages}
   :url.endsWith('/generation-availability')?{accepting_requests:generation}
   :url.endsWith('/recent')?{orders:recent}
   :url.endsWith('/checkout')?(checkoutBody||{mode:'live',reference,authorization_url:saved.url})
   :url.endsWith('/verify')?(verifyBody||{credited:true,reference})
   :url.endsWith('/wallet/paid')?{paid_available_credits:'400',free_generation:false}
   :url.endsWith('/api/wallet')?(walletBody||{wallet:{available_credits:'400'}})
   :(ledgerBody||{items:[{entry_type:'purchase',amount:'400',metadata:{provider:'paystack',reference,package_id:'starter'}}]});
  return {ok:true,json:async()=>data};
 };
 if(old)w.localStorage.setItem('nene-payment-live-v1:owner',JSON.stringify(saved));
 w.eval(fs.readFileSync(__dirname+'/../payment-surface.js','utf8'));
 w.eval(fs.readFileSync(__dirname+'/../credits-checkout.js','utf8'));await settle();
 return {w,d,calls,dom};
}
const step=s=>s.d.getElementById('stepLabel').textContent;
const requests=(s,path)=>s.calls.filter(c=>c.url.endsWith(path));
async function select(s,p='starter',method='bank_transfer'){
 const input=s.d.querySelector('input[name=creditPackage][value='+p+']');input.click();
 s.d.getElementById('choosePayment').click();
 assert.equal(step(s),'STEP 2 OF 5');
 s.d.querySelector('input[name=paymentMethod][value='+method+']').checked=true;
 s.d.getElementById('testEmail').value='owner@example.test';
}
async function submit(s){s.d.getElementById('testCheckoutForm').dispatchEvent(new s.w.Event('submit',{cancelable:true}));await settle();}
test('public checkout shows seven exact packages and does not initiate a payment on page load or package selection',async()=>{
 const s=await setup();
 assert.equal(s.d.querySelectorAll('#creditPackageList input').length,7);
 assert.match(s.d.getElementById('creditPackageList').textContent,/Enterprise45,000 credits₦500,000/);
 assert.equal(s.d.getElementById('creditWalletBalance').textContent,'400 credits');
 assert.equal(step(s),'STEP 1 OF 5');
 await select(s,'enterprise');
 assert.equal(s.d.getElementById('chosenAmount').textContent,'₦500,000');
 assert.equal(s.d.getElementById('chosenCredits').textContent,'45,000 credits');
 assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
for(const flags of [{mode:'test'},{enabled:false},{generation:false},{generation:'offline'}])test('unready checkout cannot start a payment '+JSON.stringify(flags),async()=>{
 const s=await setup(flags);
 assert.equal(s.d.getElementById('choosePayment').disabled,true);
 assert.equal(s.d.getElementById('testCreate').disabled,true);
 await submit(s);assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('signed-out customer sees no fake balance and cannot start a payment',async()=>{
 const s=await setup({owner:null});
 assert.equal(s.d.getElementById('testSignIn').hidden,false);
 assert.equal(s.d.getElementById('creditWalletBalance').textContent,'—');
 assert.equal(s.d.getElementById('choosePayment').disabled,true);s.w.close();
});
test('verified custom flow: selection, explicit bank transfer order, secure provider link, unique receipt and wallet',async()=>{
 const s=await setup();await select(s);await submit(s);
 assert.equal(step(s),'STEP 3 OF 5');assert.equal(requests(s,'/checkout').length,1);
 const body=JSON.parse(requests(s,'/checkout')[0].o.body);assert.match(body.checkout_key,/^[0-9a-f-]{36}$/);delete body.checkout_key;assert.deepEqual(body,{package_id:'starter',email:'owner@example.test',expected_mode:'live',payment_method:'bank_transfer'});
 assert.equal(s.d.getElementById('testCheckoutLink').getAttribute('href'),saved.url);
 assert.equal(s.d.getElementById('testCheckoutLink').textContent,'Pay now');
 assert.equal(s.d.getElementById('orderHeadline').textContent,'Make your transfer');
 assert.equal(s.d.getElementById('startCreating').hidden,true);
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(step(s),'STEP 5 OF 5');assert.equal(s.d.getElementById('orderHeadline').textContent,'+400 credits');
 assert.equal(s.d.getElementById('testCheckoutLink').hidden,true);
 assert.equal(s.d.getElementById('testCheckoutLink').hasAttribute('href'),false);
 assert.equal(s.d.getElementById('startCreating').hidden,false);
 s.d.getElementById('viewReceipt').click();assert.equal(s.d.getElementById('receiptPanel').hidden,false);
 assert.match(s.d.getElementById('testReceipt').textContent,/400 credits/);
 assert.match(s.d.getElementById('testReference').textContent,new RegExp(reference));
 assert.equal(requests(s,'/verify').length,1);assert.equal(requests(s,'/checkout').length,1);
 s.w.close();
});
test('unsigned or wrong-origin provider link never becomes payable',async()=>{
 const s=await setup({checkoutBody:{mode:'live',reference,authorization_url:'https://checkout.paystack.com.evil.test/pay'}});
 await select(s);await submit(s);assert.equal(step(s),'STEP 2 OF 5');assert.equal(s.d.getElementById('testCheckoutLink').hasAttribute('href'),false);assert.match(s.d.getElementById('testStatus').textContent,/could not be validated/);s.w.close();
});
test('pending payment never claims credit success; existing payment can be checked again',async()=>{
 const s=await setup({old:true,verifyBody:{credited:false,status:'pending'}});
 assert.equal(step(s),'STEP 4 OF 5');
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(step(s),'STEP 4 OF 5');assert.equal(s.d.getElementById('startCreating').hidden,true);
 assert.equal(s.d.getElementById('testNew').hidden,true);assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('abandoned transfer stays unconfirmed; asks before starting another',async()=>{
 const s=await setup({old:true,verifyBody:{credited:false,status:'abandoned'}});
 s.d.getElementById('testVerify').click();await settle();assert.equal(step(s),'STEP 4 OF 5');
 assert.equal(s.d.getElementById('orderHeadline').textContent,'Payment not confirmed');
 assert.equal(s.d.getElementById('startCreating').hidden,true);assert.equal(s.d.getElementById('testCheckoutLink').hidden,true);
 s.w.confirm=()=>false;s.d.getElementById('testNew').click();
 assert.equal(s.d.getElementById('orderStep').hidden,false);assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('credited but unmatched or missing or duplicate ledger does not render success or reopen the pay link',async()=>{
 for(const ledgerBody of [{items:[]},{items:[{entry_type:'purchase',amount:400,metadata:{provider:'paystack',reference:'nene_'+'b'.repeat(32)}}]},{items:[{entry_type:'purchase',amount:400,metadata:{provider:'paystack',reference}},{entry_type:'purchase',amount:400,metadata:{provider:'paystack',reference}}]}]){
 const s=await setup({old:true,ledgerBody});
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(step(s),'STEP 4 OF 5');assert.equal(s.d.getElementById('startCreating').hidden,true);assert.equal(s.d.getElementById('testCheckoutLink').hidden,true);assert.match(s.d.getElementById('testStatus').textContent,/unique credit receipt/);s.w.close();
 }
});
for(const flags of [{enabled:false},{generation:'offline'},{catalogFailure:true},{blocked:true}])test('saved payment verification remains usable even if new sales are unavailable '+JSON.stringify(flags),async()=>{
 const s=await setup({...flags,old:true});
 assert.equal(s.d.getElementById('testCheckoutLink').hidden,true);
 assert.equal(s.d.getElementById('testVerify').disabled,false);
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(step(s),'STEP 5 OF 5');assert.equal(requests(s,'/checkout').length,0);
 assert.equal(JSON.parse(requests(s,'/verify')[0].o.body).reference,reference);s.w.close();
});
test('recognized Play Android WebView cannot start or reopen a live order',async()=>{
 const s=await setup({blocked:true});
 assert.equal(s.w.NENE_PLAY_PAYMENT_SURFACE,true);
 assert.equal(s.d.getElementById('packStep').hidden,true);assert.equal(s.d.getElementById('methodStep').hidden,true);await submit(s);assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('Android Chrome website remains eligible',()=>{
 const w=new JSDOM('',{url:'https://neneai.app/credits.html',runScripts:'outside-only'}).window;
 Object.defineProperty(w.navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/140 Mobile Safari/537.36'});
 w.eval(fs.readFileSync(__dirname+'/../payment-surface.js','utf8'));assert.equal(w.NENE_PLAY_PAYMENT_SURFACE,false);w.close();
});
test('account switching while verification is underway never shows the prior account receipt',async()=>{
 const s=await setup({old:true});let resolve;
 const original=s.w.fetch;s.w.fetch=async(u,o)=>u.endsWith('/verify')?await new Promise(r=>{resolve=r;}):original(u,o);
 s.d.getElementById('testVerify').click();await settle();
 s.w.neneAuthGetUserId=async()=>'another-owner';
 s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));await settle();
 resolve({ok:true,json:async()=>({credited:true,reference})});await settle();
 assert.equal(step(s),'STEP 1 OF 5');
 assert.equal(s.d.getElementById('orderStep').hidden,true);
 assert.equal(s.d.getElementById('testReceipt').textContent,'');
 assert.equal(s.d.getElementById('orderRef').textContent,'');s.w.close();
});
test('payment reference survives a page reload without initiating or automatically paying again',async()=>{
 const s=await setup({old:true});assert.equal(step(s),'STEP 4 OF 5');
 assert.match(s.d.getElementById('orderRef').textContent,new RegExp(reference));
 assert.equal(requests(s,'/checkout').length,0);assert.equal(requests(s,'/verify').length,0);
 assert.equal(s.d.getElementById('testCheckoutLink').hasAttribute('href'),false);s.w.close();
});

const recovered={reference,package_id:'starter',status:'pending',authorization_url:saved.url,created_at:'2026-12-29T06:00:00Z',amount_kobo:500000,credits:'400'};
test('server recovery restores an owned payment after local storage loss and does not initiate another',async()=>{
 const s=await setup({recent:[recovered]});
 assert.equal(s.d.getElementById('paymentRecovery').hidden,false);
 s.d.querySelector('#paymentRecoveryList button').click();await settle();
 assert.equal(step(s),'STEP 4 OF 5');
 assert.equal(s.d.getElementById('testCheckoutLink').getAttribute('href'),saved.url);
 assert.equal(s.d.getElementById('testCheckoutLink').textContent,'Continue payment');
 assert.equal(requests(s,'/checkout').length,0);
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(step(s),'STEP 5 OF 5');s.w.close();
});
test('callback automatically verifies only the signed-in owner recorded order',async()=>{
 const s=await setup({recent:[{...recovered,status:'success'}],callback:'?reference='+reference});
 assert.equal(step(s),'STEP 5 OF 5');
 assert.equal(requests(s,'/verify').length,1);assert.equal(requests(s,'/checkout').length,0);
 assert.equal(s.d.getElementById('testCheckoutLink').hidden,true);s.w.close();
 const stranger=await setup({recent:[],callback:'?reference='+reference});
 assert.equal(requests(stranger,'/verify').length,0);assert.equal(requests(stranger,'/checkout').length,0);stranger.w.close();
});
test('lost checkout response keeps the same request key on retry',async()=>{
 const s=await setup();await select(s);
 const prior=s.w.fetch;let first=true,attempts=[];
 s.w.fetch=async(u,o)=>{if(u.endsWith('/checkout')){attempts.push(JSON.parse(o.body).checkout_key);if(first){first=false;throw Error('Network interrupted');}}return prior(u,o)};
 await submit(s);assert.equal(step(s),'STEP 2 OF 5');
 await submit(s);assert.equal(step(s),'STEP 3 OF 5');assert.equal(attempts.length,2);assert.equal(attempts[0],attempts[1]);s.w.close();
});
test('back arrow reviews the original payment method and amount without creating another order',async()=>{
 const s=await setup();await select(s,'enterprise','bank_transfer');await submit(s);
 s.d.getElementById('reviewOrder').click();
 assert.equal(s.d.getElementById('methodStep').hidden,false);
 assert.equal(s.d.getElementById('orderReviewPanel').hidden,true);
 assert.equal(s.d.getElementById('chosenAmount').textContent,'₦500,000');
 assert.equal(s.d.querySelector('input[name=paymentMethod]:checked').value,'bank_transfer');
 assert.equal(s.d.getElementById('chosenCredits').textContent,'45,000 credits');
 assert.equal(s.d.getElementById('orderStep').hidden,true);
 assert.equal(requests(s,'/checkout').length,1);
 assert.equal(requests(s,'/verify').length,0);
 s.d.getElementById('existingPaymentStatus').click();
 assert.equal(step(s),'STEP 3 OF 5');assert.equal(s.d.getElementById('testCheckoutLink').getAttribute('href'),saved.url);
 assert.equal(requests(s,'/checkout').length,1);s.w.close();
});
test('changing a pending payment requires verification, not a new checkout',async()=>{
 const s=await setup({old:true,verifyBody:{credited:false,status:'pending'}});
 s.d.getElementById('reviewOrder').click();
 await submit(s);
 assert.equal(step(s),'STEP 4 OF 5');assert.equal(s.d.getElementById('testNew').hidden,true);
 assert.equal(requests(s,'/verify').length,1);assert.equal(requests(s,'/checkout').length,0);s.w.close();
});

test('persistent navigation can review accessible checkout steps without initiating a second payment',async()=>{
 const s=await setup();const nav=n=>s.d.querySelector('[data-checkout-step="'+n+'"]');
 assert.equal(nav(3).disabled,true);assert.equal(nav(4).disabled,true);assert.equal(nav(5).disabled,true);
 nav(2).click();assert.equal(step(s),'STEP 2 OF 5');
 s.d.getElementById('checkoutBack').click();assert.equal(step(s),'STEP 1 OF 5');
 await select(s,'enterprise','card');await submit(s);
 assert.equal(s.d.getElementById('checkoutBack').hidden,false);
 s.d.getElementById('checkoutBack').click();assert.equal(step(s),'STEP 2 OF 5');assert.equal(s.d.querySelector('input[name=paymentMethod]:checked').value,'card');assert.equal(s.d.getElementById('methodStep').hidden,false);
 nav(1).click();assert.equal(step(s),'STEP 1 OF 5');assert.equal(s.d.getElementById('packStep').hidden,false);assert.equal(s.d.querySelector('input[name=creditPackage]:checked').value,'enterprise');assert.equal(s.d.querySelectorAll('#creditPackageList input').length,7);
 nav(3).click();assert.equal(step(s),'STEP 3 OF 5');assert.equal(s.d.getElementById('testCheckoutLink').textContent,'Pay now');
 nav(4).click();assert.equal(step(s),'STEP 4 OF 5');assert.equal(nav(5).disabled,true);
 assert.equal(requests(s,'/checkout').length,1);assert.equal(requests(s,'/verify').length,0);
 s.w.close();
});
test('receipt navigation is available only after server and ledger verification',async()=>{
 const s=await setup({old:true});const nav=n=>s.d.querySelector('[data-checkout-step="'+n+'"]');
 assert.equal(nav(5).disabled,true);
 s.d.getElementById('testVerify').click();await settle();
 assert.equal(nav(5).disabled,false);nav(1).click();assert.equal(s.d.getElementById('packStep').hidden,false);
 nav(5).click();assert.equal(step(s),'STEP 5 OF 5');assert.equal(s.d.getElementById('receiptPanel').hidden,false);
 assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('verified abandoned order can use the actual package and method screens and continue only with explicit confirmation',async()=>{
 const s=await setup({old:true,verifyBody:{credited:false,status:'abandoned'}});
 s.d.getElementById('testVerify').click();await settle();
 s.d.querySelector('[data-checkout-step="1"]').click();
 assert.equal(s.d.getElementById('packStep').hidden,false);
 s.d.querySelector('input[name=creditPackage][value=creator]').click();
 s.d.getElementById('choosePayment').click();
 assert.equal(s.d.getElementById('methodStep').hidden,false);
 assert.equal(s.d.getElementById('chosenAmount').textContent,'₦15,000');
 s.d.querySelector('input[name=paymentMethod][value=card]').checked=true;
 s.w.confirm=()=>false;await submit(s);assert.equal(s.d.getElementById('methodStep').hidden,false);
 s.w.confirm=()=>true;await submit(s);assert.equal(step(s),'STEP 2 OF 5');assert.equal(s.d.getElementById('existingPaymentNotice').hidden,true);
 assert.equal(s.d.getElementById('chosenAmount').textContent,'₦15,000');assert.equal(s.d.querySelector('input[name=paymentMethod]:checked').value,'card');
 assert.equal(requests(s,'/checkout').length,0);s.w.close();
});
test('pending payment can browse all seven packages and five payment methods while keeping original reference',async()=>{
 const s=await setup({old:true,verifyBody:{credited:false,status:'pending'}});
 s.d.querySelector('[data-checkout-step="1"]').click();
 assert.equal(s.d.getElementById('pageTitle').textContent,'Buy credits');
 assert.equal(s.d.querySelectorAll('#creditPackageList input').length,7);
 s.d.querySelector('input[name=creditPackage][value=business]').click();
 s.d.getElementById('choosePayment').click();
 assert.equal(s.d.getElementById('pageTitle').textContent,'Choose how to pay');
 assert.equal(s.d.querySelectorAll('input[name=paymentMethod]').length,5);
 s.d.querySelector('input[name=paymentMethod][value=ussd]').checked=true;
 await submit(s);
 assert.equal(requests(s,'/checkout').length,0);
 assert.equal(requests(s,'/verify').length,1);assert.equal(JSON.parse(requests(s,'/verify')[0].o.body).reference,reference);
 s.d.querySelector('[data-checkout-step="2"]').click();
 assert.equal(s.d.getElementById('chosenAmount').textContent,'₦100,000');
 assert.equal(s.d.querySelector('input[name=paymentMethod]:checked').value,'ussd');
 s.w.close();
});
