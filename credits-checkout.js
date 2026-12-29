/* Public NENE AI checkout. The server, never browser state, confirms payment and credits. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const base = window.NENE_DIRECTOR_CONFIG?.backendUrl?.replace(/\/$/, '');
  const appBlocked = window.NENE_PLAY_PAYMENT_SURFACE === true;
  const referencePattern = /^nene_[0-9a-f]{32}$/;
  const callbackParams=new URLSearchParams(window.location.search);
  let callbackReference=callbackParams.get('reference')||callbackParams.get('trxref');
  if(!referencePattern.test(callbackReference||'')||(callbackParams.has('reference')&&callbackParams.has('trxref')&&callbackParams.get('reference')!==callbackParams.get('trxref')))callbackReference=null;
  const attemptKey=id=>'nene-payment-attempt-v1:'+id;
  const key = id => 'nene-payment-live-v1:' + id;
  const methods = new Set(['','card','bank','bank_transfer','ussd']);
  const labels = {'':'secure payment',card:'card payment',bank:'bank payment',bank_transfer:'bank transfer',ussd:'USSD payment'};
  const titles = {1:['CREDITS','Buy credits','Choose a package for your next creation.'],2:['PAYMENT METHOD','Choose how to pay','Review your order and select a payment method.'],3:['PAYMENT','Complete your payment','Select Pay now to complete your order securely, then return here.'],4:['VERIFYING','Confirming payment','We will check your payment before adding any credits.'],5:['COMPLETED','Payment successful','Your payment has been verified and the credit delivery confirmed.']};
  let epoch=0,owner=null,ready=false,salesReady=false,busy=false,step=1,selection=null,catalog=[],order=null,receipt=null,walletTotal=null,paymentState='open',opened=false,recentOrders=[],attempt=null,reviewing=false,reviewStage=2,reviewChoiceReference=null;
  const status = message => { $('testStatus').textContent=message; };
  const money = v => '₦'+Number(v).toLocaleString('en-NG');
  const count = v => Number(v).toLocaleString('en-NG')+' credits';
  const selectedPackage=()=>catalog.find(p=>p.id===selection);
  function validCheckoutUrl(value){
    if(typeof value!=='string'||/[\s\\]/.test(value))return false;
    try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='checkout.paystack.com'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&u.pathname.length>1;}catch(_){return false;}
  }
  function savedOrder(id){
    try{
      const v=JSON.parse(localStorage.getItem(key(id)));
      if(v?.owner===id&&referencePattern.test(v.reference))return {reference:v.reference,url:validCheckoutUrl(v.url)?v.url:null,packageId:typeof v.packageId==='string'?v.packageId:null,method:methods.has(v.method)?v.method:null};
    }catch(_){}
    return null;
  }
  function recoverableOrders(value){
    if(!Array.isArray(value))return [];
    return value.filter(r=>r&&referencePattern.test(r.reference)&&typeof r.package_id==='string'
      &&['initialized','pending','failed','abandoned','success'].includes(r.status));
  }
  async function selectRecovered(r,autoVerify=false){
    if(!owner||busy||!recentOrders.some(x=>x.reference===r.reference))return;
    const canOpen=!appBlocked&&r.status==='pending'&&validCheckoutUrl(r.authorization_url);
    const stored=savedOrder(owner);
    order={reference:r.reference,url:canOpen?r.authorization_url:null,packageId:r.package_id,method:stored?.reference===r.reference?stored.method:null};
    receipt=null;opened=false;paymentState=canOpen?'pending-payable':'open';step=4;
    try{localStorage.setItem(key(owner),JSON.stringify({...order,owner}));localStorage.removeItem(attemptKey(owner));}catch(_){}
    attempt=null;showStep(4);status('Check this payment before paying again.');
    if(autoVerify)await $('testVerify').onclick();
  }
  function drawRecovery(){
    const panel=$('paymentRecovery'),list=$('paymentRecoveryList');
    panel.hidden=!owner||!!order||step!==1||!recentOrders.length;
    list.replaceChildren();
    if(panel.hidden)return;
    for(const r of recentOrders){
      const b=document.createElement('button');b.type='button';b.className='secondary full';
      const date=new Date(r.created_at),name=catalog.find(p=>p.id===r.package_id)?.name||'Credit purchase';
      b.textContent=name+' · '+(Number.isFinite(date.getTime())?date.toLocaleDateString()+' · ':'')+(r.status==='success'?'Paid':r.status==='failed'||r.status==='abandoned'?'Not confirmed':'Awaiting confirmation');
      b.onclick=()=>selectRecovered(r);list.append(b);
    }
  }
  function currentAttempt(id,pkg,method){
    let prior=attempt;
    try{prior=JSON.parse(localStorage.getItem(attemptKey(id)))||prior;}catch(_){}
    if(prior?.owner===id&&typeof prior.key==='string'){
      if(prior.packageId!==pkg||prior.method!==method)throw Error('A previous checkout request is unresolved. Check your previous payment, or retry the same package and payment method.');
      return prior;
    }
    const created={owner:id,key:crypto.randomUUID(),packageId:pkg,method};
    attempt=created;
    try{localStorage.setItem(attemptKey(id),JSON.stringify(created));}catch(_){}
    return created;
  }
  function showStep(n){
    step=n;reviewing=false;
    draw();
    $('pageTitle').focus({preventScroll:true});
    try{window.scrollTo({top:0,behavior:'instant'});}catch(_){}
  }
  function openReview(stage=2){
    if(!order||busy)return;
    if(stage<=2&&reviewChoiceReference!==order.reference){
      reviewChoiceReference=order.reference;
      if(catalog.some(p=>p.id===order.packageId)){selection=order.packageId;renderCards();}
      const chosen=Array.from(document.querySelectorAll('input[name=paymentMethod]')).find(i=>i.value===(order.method||''));
      if(chosen)chosen.checked=true;
    }
    reviewStage=stage;reviewing=true;draw();
    $('pageTitle').focus({preventScroll:true});
    try{window.scrollTo({top:0,behavior:'instant'});}catch(_){}
  }
  function canVisit(n){
    if(busy)return false;
    if(order)return n<=4||(step===5&&!!receipt);
    if(n===1)return true;
    return n===2&&!appBlocked&&ready&&salesReady&&!!owner&&!!selectedPackage();
  }
  function goToStage(n){
    if(!canVisit(n))return;
    if(!order){showStep(n);return;}
    if(n===1||n===2){openReview(n);return;}
    if(n===3){
      if(step===3){reviewing=false;draw();}
      else openReview(3);
      return;
    }
    if(n===4){
      if(step===5){openReview(4);return;}
      if(step===3){
        // Same order only: no new provider charge or order is initiated.
        step=4;if(paymentState==='open'&&validCheckoutUrl(order.url))paymentState='pending-payable';
      }
      reviewing=false;draw();$('pageTitle').focus({preventScroll:true});
      return;
    }
    if(n===5&&step===5&&receipt){reviewing=false;draw();$('receiptPanel').hidden=false;$('viewReceipt').setAttribute('aria-expanded','true');}
  }
  function renderCards(){
    const list=$('creditPackageList');
    list.replaceChildren();
    for(const p of catalog){
      const label=document.createElement('label');label.className='choice';
      const input=document.createElement('input');input.type='radio';input.name='creditPackage';input.value=p.id;input.checked=p.id===selection;
      const content=document.createElement('span'),name=document.createElement('strong'),credits=document.createElement('small');
      name.textContent=p.name;credits.className='pack-credits';credits.textContent=count(p.credits);content.append(name,credits);
      const price=document.createElement('span');price.className='pack-price';price.textContent=money(p.amount);
      input.addEventListener('change',()=>{selection=p.id;draw();});
      label.append(input,content,price);list.append(label);
    }
  }
  function row(id,show,value){
    $(id+'Row').hidden=!show;
    $(id).textContent=show?value:'';
  }
  function draw(){
    const isOrder=!!order, packageInfo=selectedPackage();
    drawRecovery();
    const visibleStep=reviewing?reviewStage:step, browsingChoices=isOrder&&reviewing&&reviewStage<=2;
    $('checkoutNavigation').hidden=appBlocked&&!isOrder;
    $('checkoutBackLabel').textContent=visibleStep===1?(isOrder?'Back to payment':'Back to NENE AI'):'Back';
    $('checkoutBack').disabled=busy;
    document.querySelectorAll('[data-checkout-step]').forEach(b=>{
      const n=Number(b.dataset.checkoutStep);b.disabled=!canVisit(n);
      if(n===visibleStep)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
    });
    $('stepLabel').textContent='STEP '+visibleStep+' OF 5';
    const reviewTitles={1:'Review package',2:'Review payment method',3:'Review payment',4:'Review confirmation'};
    const title=browsingChoices?titles[visibleStep]:reviewing?['REVIEW PAYMENT',reviewTitles[reviewStage],'Check your selected payment details before continuing.']:step===4&&paymentState==='not-confirmed'?['NOT CONFIRMED','Payment not confirmed','Your payment has not been verified. Do not pay again if you already paid.']:titles[step];
    $('stepTag').textContent=title[0];$('pageTitle').textContent=title[1];$('paymentIntro').textContent=title[2];
    document.querySelectorAll('.progress-track i').forEach((el,i)=>el.classList.toggle('active',i<visibleStep));
    $('walletBox').hidden=visibleStep>2||appBlocked;
    $('creditAuthSummary').textContent=owner?'Signed in':'Sign in to buy credits for your account.';
    $('creditWalletBalance').textContent=Number.isFinite(walletTotal)?count(walletTotal):'—';
    $('testSignIn').hidden=!!owner;$('testAccount').hidden=!owner;
    $('packStep').hidden=appBlocked||visibleStep!==1||(isOrder&&!browsingChoices);
    $('methodStep').hidden=appBlocked||visibleStep!==2||(isOrder&&!browsingChoices);
    $('existingPaymentNotice').hidden=!browsingChoices||appBlocked;
    $('existingPaymentText').textContent=paymentState==='not-confirmed'?'The previous payment did not complete. You may choose a different package or payment method.':step===5?'The previous payment is verified. To make another purchase, choose a new package or method.':'Your existing payment is saved. You can browse packages and methods, but we will verify the existing payment before beginning another.';
    $('orderStep').hidden=!isOrder||reviewing;
    $('orderReviewPanel').hidden=!isOrder||!reviewing||browsingChoices;
    $('reviewOrder').hidden=!isOrder||step===5||busy;
    if(isOrder&&reviewing&&!browsingChoices){
      const recovery=recentOrders.find(r=>r.reference===order.reference),pack=catalog.find(p=>p.id===order.packageId);
      $('reviewPackage').textContent=pack?.name||order.packageId||'Credit purchase';
      $('reviewAmount').textContent=recovery&&Number(recovery.amount_kobo)>0?money(Number(recovery.amount_kobo)/100):pack?money(pack.amount):'See secure payment';
      $('reviewCredits').textContent=recovery&&Number(recovery.credits)>0?count(recovery.credits):pack?count(pack.credits):'See secure payment';
      $('reviewMethod').textContent=order.method===null?'Chosen at secure checkout':order.method===''?'All available methods':({card:'Debit / credit card',bank:'Pay with Bank',bank_transfer:'Bank transfer',ussd:'USSD'}[order.method]||'Chosen at secure checkout');
      $('reviewReference').textContent='Reference: '+order.reference;
      $('reviewCheck').disabled=busy||!ready;
      $('reviewCheck').hidden=step===5||paymentState==='not-confirmed';
      $('reviewChange').hidden=appBlocked||!salesReady||busy||paymentState!=='not-confirmed';
    }
    const mayBrowse=!isOrder||browsingChoices;
    $('creditPackageCards').disabled=busy||!ready||(!salesReady&&!browsingChoices)||!mayBrowse||appBlocked;
    $('choosePayment').disabled=busy||!ready||(!salesReady&&!browsingChoices)||!owner||!packageInfo||!mayBrowse||appBlocked;
    $('creditPaymentMethods').disabled=busy||(!salesReady&&!browsingChoices)||!owner||!packageInfo||!mayBrowse||appBlocked;
    $('testCreate').disabled=busy||!owner||!packageInfo||!mayBrowse||appBlocked||visibleStep!==2||(!salesReady&&(!browsingChoices||step===5||paymentState==='not-confirmed'));
    $('testCreate').textContent=browsingChoices?(step===5?'Start a new purchase':paymentState==='not-confirmed'?'Continue with new selection':'Check existing payment'):'Continue securely ›';
    $('testCreate').formNoValidate=browsingChoices;
    $('testEmail').disabled=busy||(isOrder&&!browsingChoices);
    $('backToPackages').disabled=busy||!mayBrowse;
    $('testPackage').value=selection||'';
    $('chosenPackage').textContent=packageInfo?packageInfo.name+' package':'—';
    $('chosenAmount').textContent=packageInfo?money(packageInfo.amount):'—';
    $('chosenCredits').textContent=packageInfo?count(packageInfo.credits):'—';
    $('testVerify').hidden=step===5||!isOrder;$('testVerify').disabled=busy||!owner||!ready||!isOrder;
    $('testNew').hidden=!isOrder||appBlocked||!salesReady||busy||!(step===5||paymentState==='not-confirmed');
    $('testNew').disabled=busy||appBlocked||!salesReady||!isOrder;
    const link=$('testCheckoutLink');
    const allowLink=!appBlocked&&!busy&&salesReady&&validCheckoutUrl(order?.url)&&((step===3&&paymentState==='open')||(step===4&&paymentState==='pending-payable'));
    link.hidden=!allowLink;
    if(allowLink){link.href=order.url;link.textContent=step===3?'Pay now':'Continue payment';}else link.removeAttribute('href');
    $('startCreating').hidden=step!==5;
    $('viewReceipt').hidden=step!==5;
    if(step!==5){$('receiptPanel').hidden=true;$('viewReceipt').setAttribute('aria-expanded','false');}
    $('helpPayment').hidden=step===5;$('returnWallet').hidden=step===5;
    if(appBlocked&&!order){$('pageTitle').textContent='Credit wallet';$('paymentIntro').textContent='New purchases are not available in this app.';}
    if(!order){row('orderPackage',false,'');row('orderAmount',false,'');row('orderCredits',false,'');row('orderWallet',false,'');$('orderRef').textContent='';$('testReference').textContent='';$('testReceipt').textContent='';$('testBalance').textContent='';return;}
    // Only a verified ledger entry can populate a successful receipt; local data only describes an order being attempted.
    const pendingPack=catalog.find(p=>p.id===order.packageId), shownPack=step===5?receipt?.pack:pendingPack;
    row('orderPackage',!!shownPack,shownPack?.name||'');
    row('orderAmount',!!shownPack,money(shownPack?.amount));
    row('orderCredits',step===5?!!receipt:!!pendingPack,step===5?count(receipt?.credits):count(pendingPack?.credits));
    row('orderWallet',step===5&&Number.isFinite(walletTotal),count(walletTotal));
    $('orderCreditLabel').textContent=step===5?'Credits added':'Credits pending';
    $('orderState').textContent=step===5?'Verified':paymentState==='not-confirmed'?'Not confirmed':busy?'Checking…':'Pending confirmation';
    $('orderRef').textContent='Reference: '+order.reference;
    $('testReference').textContent='Reference: '+order.reference;
    if(step===5&&receipt){$('testReceipt').textContent='Credit ledger confirms '+count(receipt.credits)+' for this reference.';$('testBalance').textContent=(Number.isFinite(walletTotal)?'Wallet total: '+count(walletTotal)+'.':'Wallet balance not yet refreshed.')+'\nSpendable credits at verification: '+count(receipt.paid)+'.';}
    const symbol=$('paymentSymbol');symbol.className='symbol '+(step===5?'success':paymentState==='not-confirmed'?'warning':step===4?'waiting':'');symbol.textContent=step===5?'✓':paymentState==='not-confirmed'?'!':step===3?'↗':'…';
    $('orderHeadline').textContent=step===5?'+'+count(receipt.credits):paymentState==='not-confirmed'?'Payment not confirmed':step===3?(order.method==='bank_transfer'?'Make your transfer':'Complete secure payment'):'Awaiting payment confirmation';
    $('orderExplanation').textContent=step===5?'Payment verified. Your credit receipt has been confirmed.':paymentState==='not-confirmed'?'If you have already paid, check the payment status or contact NENE AI support before creating another order.':step===3?(order.method==='bank_transfer'?'The secure payment page will provide the temporary bank details and expiry. Transfer the exact amount, then return here to verify.':'Complete your '+(labels[order.method]||'payment')+' on the secure payment page. Return here to verify your credits.'):'You can return to NENE AI. Credits are added only after verified confirmation.';
  }
  async function api(path, options={}){
    const response=await fetch(base+path,{cache:'no-store',...options});const data=await response.json();
    if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Request failed. Please retry.');
    return data;
  }
  async function session(version){
    const id=await window.neneAuthGetUserId?.(),token=await window.neneAuthGetAccessToken?.(),currentId=await window.neneAuthGetUserId?.();
    if(version!==epoch||!id||id!==owner||currentId!==id||!token)throw Error('Sign in to your NENE AI account and finish account setup.');
    return {Authorization:'Bearer '+token,'Content-Type':'application/json'};
  }
  function validCatalog(value){
    if(!Array.isArray(value))return [];
    const seen=new Set(),out=[];
    for(const p of value){
      const amount=Number(p.amount_ngn),credits=Number(p.credits);
      if(typeof p.id!=='string'||!p.id||seen.has(p.id)||typeof p.name!=='string'||!Number.isFinite(amount)||amount<=0||!Number.isFinite(credits)||credits<=0)continue;
      seen.add(p.id);out.push({id:p.id,name:p.name,amount,credits});
    }
    return out;
  }
  async function sync(){
    const previousOwner=owner,previousOrder=order,previousStep=step,previousReceipt=receipt,previousState=paymentState,previousSelection=selection,previousOpened=opened,previousReview=reviewing,previousReviewStage=reviewStage;
    const version=++epoch;owner=null;order=null;ready=false;salesReady=false;busy=false;receipt=null;walletTotal=null;paymentState='open';step=1;opened=false;recentOrders=[];reviewing=false;draw();
    try{
      if(base!=='https://nene-ai.onrender.com')throw Error('This screen only connects to NENE AI production.');
      const id=await window.neneAuthGetUserId?.();if(version!==epoch)return;
      owner=id||null;if(previousOwner!==owner){attempt=null;reviewChoiceReference=null;}
      const offers=Promise.all([api('/api/payments/packages'),api('/api/generation-availability').catch(()=>({accepting_requests:false}))]).then(value=>({value}),error=>({error}));
      // Preserve receipt recovery even during a catalog or generation availability outage.
      if(owner){
        order=savedOrder(owner);
        if(previousOwner===owner&&previousOrder&&(!order||order.reference===previousOrder.reference)){
          order=previousOrder;step=previousStep;receipt=previousReceipt;paymentState=previousState;opened=previousOpened;reviewing=previousReview;reviewStage=previousReviewStage;
        }else if(order){step=4;opened=true;}
        ready=true;draw();
        try{
          const headers=await session(version),reply=await api('/api/payments/recent',{headers});
          if(version!==epoch||owner!==id)return;
          recentOrders=recoverableOrders(reply.orders);
          const returning=callbackReference&&recentOrders.find(x=>x.reference===callbackReference);
          if(returning){callbackReference=null;try{const u=new URL(window.location.href);u.searchParams.delete('reference');u.searchParams.delete('trxref');window.history.replaceState(null,'',u.href);}catch(_){}await selectRecovered(returning,true);}
          if(version!==epoch)return;
          draw();
        }catch(_){}
      }
      const loaded=await offers;if(loaded.error)throw loaded.error;
      const [packages,generation]=loaded.value;
      if(version!==epoch)return;
      if(packages.mode!=='live'||packages.currency!=='NGN')throw Error('Live checkout is locked because the payment environment is unavailable.');
      catalog=validCatalog(packages.packages);if(!catalog.length)throw Error('Live packages are unavailable.');
      selection=catalog.some(p=>p.id===previousSelection)?previousSelection:catalog.some(p=>p.id===order?.packageId)?order.packageId:catalog[0].id;
      renderCards();
      salesReady=!appBlocked&&packages.live_payments_enabled===true&&generation.accepting_requests===true;
      ready=true;if(owner===previousOwner&&!order&&previousStep===2&&salesReady)step=2;
      status(appBlocked?(order?'Check your existing payment below.':'New purchases are not available in this app.'):!salesReady?(order?'New purchases are temporarily closed. Existing payments can still be checked. Do not pay again.':'Purchases are temporarily closed. No payment has been started.'):!owner?'Sign in to buy credits.':order&&step!==5&&paymentState!=='not-confirmed'?'Check the saved payment before starting another.':'');
      draw();
      if(owner){
        try{
          const headers=await session(version),wallet=await api('/api/wallet',{headers});
          if(version===epoch&&owner===id){const v=Number(wallet.wallet?.available_credits);if(Number.isFinite(v)&&v>=0)walletTotal=v;draw();}
        }catch(_){}
      }
    }catch(e){if(version===epoch)status(e.message);}
    finally{if(version===epoch)draw();}
  }
  document.querySelectorAll('[data-checkout-step]').forEach(b=>b.onclick=()=>goToStage(Number(b.dataset.checkoutStep)));
  $('checkoutBack').onclick=()=>{
    if(busy)return;
    if(reviewing){if(reviewStage>1)openReview(reviewStage-1);else{reviewing=false;draw();}return;}
    if(step===1&&!order){window.location.assign('./');return;}
    if(!order){showStep(1);return;}
    openReview(step===5?4:step===4?3:2);
  };
  $('reviewOrder').onclick=()=>{if(order&&!busy&&step!==5)openReview(2);};
  $('returnToStatus').onclick=()=>{reviewing=false;draw();$('pageTitle').focus({preventScroll:true});};
  $('reviewCheck').onclick=async()=>{reviewing=false;draw();await $('testVerify').onclick();};
  $('reviewChange').onclick=()=>{if(paymentState==='not-confirmed')$('testNew').onclick();};
  $('testSignIn').onclick=()=>window.neneOpenAuth?.();
  $('testAccount').onclick=()=>window.neneOpenAccountAgreement?.();
  $('choosePayment').onclick=()=>{if(appBlocked||busy||!owner||!selectedPackage())return;if(order&&reviewing&&reviewStage===1){openReview(2);return;}if(!order&&salesReady){status('');showStep(2);}};
  $('backToPackages').onclick=()=>{if(busy)return;if(order&&reviewing){openReview(1);return;}if(!order){status('');showStep(1);}};
  $('existingPaymentStatus').onclick=()=>{if(order&&!busy){reviewing=false;draw();$('pageTitle').focus({preventScroll:true});}};
  $('testCheckoutForm').onsubmit=async event=>{
    event.preventDefault();
    const pkg=selectedPackage(),method=document.querySelector('input[name=paymentMethod]:checked')?.value;
    if(order&&reviewing&&reviewStage===2&&!appBlocked&&!busy&&owner&&pkg&&methods.has(method)){
      if(step===5||paymentState==='not-confirmed'){
        if(!salesReady)return;
        const email=$('testEmail').value;
        $('testNew').onclick(); // explicit confirmation and protected cleanup; no provider call.
        if(!order){$('testEmail').value=email;showStep(2);}
        return;
      }
      reviewing=false;draw();await $('testVerify').onclick();return;
    }
    if(appBlocked||busy||step!==2||!salesReady||!owner||order||!pkg||!methods.has(method))return;
    const email=$('testEmail').value.trim();if(!$('testEmail').checkValidity()){status('Enter a valid receipt email.');return;}
    if(savedOrder(owner)){await sync();status('An existing payment was found. Check it before starting another.');return;}
    const version=epoch,id=owner;
    busy=true;draw();status('Preparing secure payment…');
    try{
      const headers=await session(version);
      const request=currentAttempt(id,pkg.id,method);
      const data=await api('/api/payments/checkout',{method:'POST',headers,body:JSON.stringify({package_id:pkg.id,email,expected_mode:'live',checkout_key:request.key,...(method?{payment_method:method}:{})})});
      if(version!==epoch||owner!==id)return;
      if(data.mode!=='live'||!referencePattern.test(data.reference))throw Error('The secure payment link could not be validated. No payment page was opened.');
      if(!validCheckoutUrl(data.authorization_url)){
        if(data.status==='initialized')throw Error('Your request is still being prepared. Wait briefly, then try the same payment again. No second order will be created.');
        if(!['failed','abandoned','success'].includes(data.status))throw Error('The secure payment link could not be validated. No payment page was opened.');
        order={reference:data.reference,url:null,packageId:pkg.id,method};
        paymentState=['failed','abandoned'].includes(data.status)?'not-confirmed':'open';
        try{localStorage.setItem(key(id),JSON.stringify({...order,owner:id}));localStorage.removeItem(attemptKey(id));}catch(_){}
        attempt=null;showStep(4);status('An existing payment request was found. Check its status before paying again.');return;
      }
      order={reference:data.reference,url:data.authorization_url,packageId:pkg.id,method};
      step=3;paymentState='open';opened=false;receipt=null;
      try{localStorage.setItem(key(id),JSON.stringify({...order,owner:id}));localStorage.removeItem(attemptKey(id));status('Your order is ready. Select Pay now to continue securely.');}
      catch(_){status('Payment link prepared. Keep this page open; your browser could not save its reference.');}
      attempt=null;showStep(3);
    }catch(e){if(version===epoch)status(e.message);}
    finally{if(version===epoch){busy=false;draw();}}
  };
  $('testCheckoutLink').onclick=()=>{
    if(!order||!salesReady||appBlocked)return false;
    opened=true;const openedReference=order.reference;
    // Allow the actual anchor navigation. Advance only after opening, retaining the order reference.
    setTimeout(()=>{if(order?.reference===openedReference&&opened&&step===3){step=4;draw();status('Return here after paying, then check payment status.');}},0);
  };
  $('testVerify').onclick=async()=>{
    if(busy||!ready||!owner||!order||step===5)return;
    const latest=savedOrder(owner);
    if(latest&&latest.reference!==order.reference){await sync();status('A newer saved payment is loaded. Check its status.');return;}
    const version=epoch,id=owner,reference=order.reference;
    busy=true;step=4;reviewing=false;paymentState='checking';receipt=null;draw();status('Checking payment…');
    try{
      const headers=await session(version);
      const result=await api('/api/payments/verify',{method:'POST',headers,body:JSON.stringify({reference})});
      if(version!==epoch||owner!==id)return;
      if(result.credited!==true||result.reference!==reference){
        paymentState=['failed','abandoned','expired','reversed'].includes(result.status)?'not-confirmed':result.status==='pending'?'pending-payable':'pending';
        status(paymentState==='not-confirmed'?'Payment is not confirmed. If you paid, contact support before starting again.':'Payment is awaiting confirmation. Check again after payment completes.');
        return;
      }
      // The server confirmed delivery. Independently verify this reference's single ledger entry and wallet.
      const [wallet, total, ledger]=await Promise.all([api('/api/wallet/paid',{headers}),api('/api/wallet',{headers}),api('/api/wallet/ledger?limit=100',{headers})]);
      if(version!==epoch||owner!==id)return;
      const paid=Number(wallet.paid_available_credits),balance=Number(total.wallet?.available_credits);
      if(wallet.free_generation!==false||!Number.isFinite(paid)||paid<0||!Number.isFinite(balance)||balance<0||!Array.isArray(ledger.items))
        throw Error('Payment confirmed, but wallet details could not be verified. Keep this reference and check again. Do not pay again.');
      const entries=ledger.items.filter(x=>x.entry_type==='purchase'&&x.metadata?.provider==='paystack'&&x.metadata?.reference===reference);
      let credits=Number(entries[0]?.amount),receiptPackage=entries[0]?.metadata?.package_id,originalAmount=null;
      if(entries.length===0){
        // Older purchases may no longer be in the first 100 ledger entries.
        const exact=await api('/api/payments/receipt/'+reference,{headers}).catch(()=>null);
        if(version!==epoch||owner!==id)return;
        if(exact?.reference===reference&&Number(exact.credits)>0&&Number(exact.amount_kobo)>0){
          credits=Number(exact.credits);receiptPackage=exact.package_id;originalAmount=Number(exact.amount_kobo)/100;
        }
      }
      if(entries.length>1||!Number.isFinite(credits)||credits<=0)throw Error('Payment confirmed, but its unique credit receipt could not be verified. Keep this reference and contact support. Do not pay again.');
      const matching=catalog.find(p=>p.id===receiptPackage&&p.credits===credits);
      const historic=recentOrders.find(r=>r.reference===reference&&Number(r.credits)===credits&&Number(r.amount_kobo)>0);
      const pack=matching||(historic?{name:historic.package_id,amount:Number(historic.amount_kobo)/100}:originalAmount?{name:receiptPackage,amount:originalAmount}:null);
      receipt={credits,pack,paid};walletTotal=balance;paymentState='verified';order.url=null;step=5;
      // Prevent accidentally reopening a verified payment link after refresh; preserve the reference for re-verification.
      try{localStorage.setItem(key(id),JSON.stringify({...order,owner:id}));}catch(_){}
      $('testReceipt').textContent='Credit ledger confirms '+count(credits)+' for this reference.';
      $('testBalance').textContent='Wallet total: '+count(balance)+'.\nSpendable credits from live payments: '+count(paid)+'.';
      status(result.duplicate?'This payment was already delivered. No additional credits were added.':'Payment verified. Credits delivered.');
      showStep(5);
    }catch(e){if(version===epoch){paymentState='verification-incomplete';status(e.message);}}
    finally{if(version===epoch){busy=false;draw();}}
  };
  $('viewReceipt').onclick=()=>{if(step===5&&receipt){const panel=$('receiptPanel');panel.hidden=!panel.hidden;$('viewReceipt').setAttribute('aria-expanded',String(!panel.hidden));}};
  $('testNew').onclick=()=>{
    if(appBlocked||busy||!salesReady||!owner||!order||!(step===5||paymentState==='not-confirmed'))return;
    if(!window.confirm(step===5?'Start a new credit purchase?':'If you already paid, contact support first. Start a separate payment only if you are sure you did not pay.'))return;
    try{localStorage.removeItem(key(owner));localStorage.removeItem(attemptKey(owner));}catch(_){status('Unable to clear the previous reference safely. Contact support.');return;}
    attempt=null;order=null;receipt=null;reviewing=false;reviewChoiceReference=null;paymentState='open';opened=false;$('testEmail').value='';status('');showStep(1);
  };
  window.addEventListener('nene-auth-changed',sync);
  window.addEventListener('focus',()=>{if(!busy)sync();});
  window.addEventListener('storage',event=>{if(!busy&&owner&&event.key===key(owner))sync();});
  sync();
})();
