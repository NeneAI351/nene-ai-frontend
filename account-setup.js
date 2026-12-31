/* One-time account agreement. No checkbox on ordinary login or checkout. */
(() => {
  'use strict';
  const version = '2026-10-23-account-v1';
  const acceptedUsers = new Map();
  const resolvedSessions = new Map();
  const rejectedRefreshes = new Map();
  const pending = new Map();
  const link = '<a href="./terms.html" target="_blank" rel="noopener" style="color:#ffe7a1">Terms of Service and Refund Policy</a> · <a href="./privacy.html" target="_blank" rel="noopener" style="color:#ffe7a1">Privacy Policy</a>';
  async function api(session, method = 'GET') {
    const base = window.NENE_DIRECTOR_CONFIG?.backendUrl;
    if (!base || !session?.access_token) throw new Error('Sign in to finish account setup.');
    const owner=session.user?.id;
    let current=session,refreshed=false;
    const attempts=method==='GET'?2:1;
    for (let attempt=1; attempt<=attempts; attempt++) {
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),10000);
      let response;
      try {
        response=await fetch(base.replace(/\/$/,'')+'/api/account/agreement',{
          method,signal:controller.signal,cache:'no-store',headers:{Authorization:'Bearer '+current.access_token,
            ...(method==='POST'?{'Content-Type':'application/json'}:{})},
          ...(method==='POST'?{body:JSON.stringify({accepted:true,terms_version:version})}:{})
        });
        if(response.ok)return {record:await response.json(),session:current};
      }catch{
        // A transient connection failure may recover on the next read.
      }finally{clearTimeout(timer);}
      if(response?.status===401&&method==='GET'&&!refreshed&&owner&&typeof window.neneAuthRefreshAccountSession==='function'){
        // Only one server-rejected token refresh per read; no retry loop,
        // no repeated accept POST, and no relaxation of authentication.
        const marked=rejectedRefreshes.get(owner);
        if(marked && Date.now()-marked.at<15000)
          throw new Error('Account verification needs a fresh sign-in. Your account details are unchanged.');
        rejectedRefreshes.set(owner,{token:current.access_token,at:Date.now()});
        refreshed=true;
        const fresh=await window.neneAuthRefreshAccountSession(owner,current.access_token);
        if(fresh?.user?.id===owner&&fresh.access_token&&fresh.access_token!==current.access_token){
          current=fresh;attempt--;continue;
        }
        throw new Error('Account verification needs a fresh sign-in. Your account details are unchanged.');
      }
      if(response&&!response.ok&&![502,503,504].includes(response.status))
        throw new Error('Account setup could not be verified. Please try again.');
      if(attempt<attempts)await new Promise(resolve=>setTimeout(resolve,400));
    }
    throw new Error('NENE AI could not reach the account service. Please try again in a moment.');
  }
  async function sync(session) {
    const id=session?.user?.id,token=session?.access_token;
    if(!id||!token)return false;
    if(acceptedUsers.get(id)===token)return true;
    const previous=pending.get(id);
    if(previous?.token===token)return previous.task;
    const task=(async()=>{
      let result=await api(session);
      const metadata=result.session.user.user_metadata||{};
      // The explicit signup assertion is collected once, and only accepted
      // on the authenticated same-owner session. No repeated agreement.
      if(!result.record.accepted&&metadata.nene_terms_accepted===true&&metadata.nene_terms_version===version)
        result=await api(result.session,'POST');
      resolvedSessions.set(id,{input:token,session:result.session});
      if(result.record.accepted===true){acceptedUsers.set(id,result.session.access_token);rejectedRefreshes.delete(id);}
      return result.record.accepted===true;
    })();
    const entry={token,task};pending.set(id,entry);
    try{return await task;}finally{if(pending.get(id)===entry)pending.delete(id);}
  }
  function resolved(session){
    const r=resolvedSessions.get(session?.user?.id);
    return r?.input===session?.access_token?r.session:session;
  }
  function open(session) {
    session=resolved(session);
    showModal('<h2>Complete account setup</h2><p class="subtitle">Read the '+link+'. Paid credits are required for generation. Change-of-mind cash refunds are not offered after credit delivery; required legal/store refunds and failed-generation credit restoration remain.</p><label class="notice" style="display:block;margin:12px 0"><input id="neneSetupAgreement" type="checkbox" required> I agree to the Terms of Service and Refund Policy.</label><p id="neneSetupMessage" role="status" aria-live="polite"></p><button id="neneSetupSubmit" class="btn gold">Finish account setup</button><button class="btn" style="margin-top:10px" onclick="closeModal()">Cancel</button>');
    const button=document.getElementById('neneSetupSubmit');
    button.onclick=async () => {
      const message=document.getElementById('neneSetupMessage');
      if (!document.getElementById('neneSetupAgreement').checked) {
        message.textContent='Read and accept the agreement to finish account setup.';return;
      }
      button.disabled=true;
      try {
        const result=await api(session,'POST');
        if (result.record.accepted !== true) throw new Error('Account setup was not completed.');
        acceptedUsers.set(session.user.id,result.session.access_token);
        message.textContent='Account setup complete. You will not be asked again at sign-in or purchase.';
        button.textContent='Done';button.disabled=false;button.onclick=()=>closeModal();
      } catch(error) {message.textContent=error.message;button.disabled=false;}
    };
  }
  window.addEventListener('nene-auth-changed',()=>{acceptedUsers.clear();resolvedSessions.clear();rejectedRefreshes.clear();});
  window.neneAccountSetup={version,link,sync,open,async require(session) {
    try {if (await sync(session)) return true;open(session);}
    catch(error) {if (typeof toast === 'function') toast(error.message);}
    return false;
  }};
})();
