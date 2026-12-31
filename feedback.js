/* Private feedback and owner-only reporting. The server makes all authorization decisions. */
(() => {
 "use strict";
 const labels={general:"General feedback",problem:"Report a problem",suggestion:"Suggest a feature",rating:"Rate NENE AI",credit_recovery:"Failed generation & credit recovery",usage:"Usage & fair use",abuse:"Report abuse"};
 const statusLabels={received:"New",reviewing:"In review",closed:"Resolved"};
 const MAX_IMAGE=300*1024;
 let active=null,expiry=null,observer=null;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
 const button=(text,fn,cls="btn")=>{const b=el("button",text,cls);b.type="button";b.onclick=fn;return b};
 const text=(v)=>typeof v==="string"?v:"";
 function clear() {
  window.clearTimeout(expiry);expiry=null;
  if(active){for(const url of active.urls)URL.revokeObjectURL(url);active.root.replaceChildren();active=null;}
 }
 function valid(view){return !!view&&active===view&&view.root.isConnected}
 function close(){clear();window.closeModal?.()}
 function page(title,admin=false) {
  clear();
  window.showModal('<section class="nene-feedback-view"><div id="neneFeedbackBody"></div></section>');
  const root=document.getElementById("neneFeedbackBody");
  const view={root,admin,urls:[],owner:null};
  active=view;
  const header=el("div",undefined,"nene-feedback-header");
  const back=button("‹",close,"nene-feedback-back");back.setAttribute("aria-label","Close feedback");
  const label=el("h2",title);
  header.append(back,label);root.append(header);
  if(!observer&&document.getElementById("modal")&&window.MutationObserver){
   observer=new MutationObserver(()=>{const modal=document.getElementById("modal");if(active&&(!modal.classList.contains("show")||!active.root.isConnected))clear()});
   observer.observe(document.getElementById("modal"),{attributes:true,attributeFilter:["class"],childList:true,subtree:true});
  }
  return view;
 }
 function message(view,content){if(valid(view))view.root.append(el("p",content,"notice"))}
 function errorText(error){return typeof error?.message==="string"?error.message:"Could not complete the request. Try again."}
 async function currentOwner(){return await window.neneAuthGetUserId?.()||null}
 async function request(path,options={},owner,blob=false) {
  if(!owner||await currentOwner()!==owner)throw Error("Account changed. Reopen this screen.");
  const token=await window.neneAuthGetAccountToken?.();
  if(!token||await currentOwner()!==owner)throw Error("Sign in again to continue.");
  const base=window.NENE_DIRECTOR_CONFIG?.backendUrl;if(!base)throw Error("Feedback service unavailable.");
  const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),options.method==="POST"?45000:15000);
  try{
   const response=await fetch(base.replace(/\/$/,"")+"/api/account/"+path,{...options,cache:"no-store",signal:controller.signal,
    headers:{Authorization:"Bearer "+token,...(options.body?{"Content-Type":"application/json"}:{})}});
   if(await currentOwner()!==owner)throw Error("Account changed. Reopen this screen.");
   if(!response.ok){let detail;try{detail=(await response.json()).detail}catch(_){}const error=Error(typeof detail==="string"?detail:"The feedback service could not complete your request.");error.status=response.status;throw error;}
   if(blob){const image=await response.blob();if(await currentOwner()!==owner||image.type!=="image/jpeg"||image.size>MAX_IMAGE)throw Error("Screenshot unavailable.");return image}
   const data=await response.json();if(await currentOwner()!==owner)throw Error("Account changed. Reopen this screen.");return data;
  }catch(e){if(e.name==="AbortError")throw Error("The connection timed out. Check Your reports before retrying.");throw e}
  finally{window.clearTimeout(timer)}
 }
 async function access(owner){return await request("support-admin/access",{},owner)}
 function portrait(){
  if(window.neneAssistantPortrait)return window.neneAssistantPortrait("Nene, your AI assistant","nene-feedback-avatar");
  const p=el("img",undefined,"nene-feedback-avatar");p.src="./nene-still.webp";p.alt="Nene, your AI assistant";return p;
 }
 function field(label,input){const wrapper=el("label",label,"nene-feedback-field");wrapper.append(input);return wrapper;}
 function select(values,initial,empty){const s=el("select",undefined,"field");if(empty){const opt=el("option",empty);opt.value="";s.append(opt)}
  for(const [key,label] of Object.entries(values)){const opt=el("option",label);opt.value=key;s.append(opt)}s.value=initial||"";return s}
 async function imageCopy(file) {
  if(!file||!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024)throw Error("Choose a JPG, PNG or WebP screenshot up to 8 MB.");
  const url=URL.createObjectURL(file);
  try{
   const image=new Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error("The screenshot could not be opened."));image.src=url});
   const width=image.naturalWidth,height=image.naturalHeight;
   if(!width||!height||width*height>36_000_000)throw Error("Choose a smaller screenshot.");
   const scale=Math.min(1,1440/Math.max(width,height));
   const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   for(const quality of [.86,.72,.60,.45]){
    const data=canvas.toDataURL("image/jpeg",quality);
    if(data.startsWith("data:image/jpeg;base64,")&&data.length<=4*Math.ceil(MAX_IMAGE/3)+23)return data;
   }
   throw Error("Choose a smaller screenshot.");
  }finally{URL.revokeObjectURL(url)}
 }
 function openAssistant(){
  const view=page("NENE AI Assistant");
  view.root.append(portrait(),el("h2","How can I help?","nene-assistant-question"),
   el("p","Tell us about your experience with NENE AI.","nene-feedback-subtitle"));
  const choices=el("div",undefined,"nene-assistant-choices");
  const complaint=button("Make a complaint",()=>{if(valid(view))void openFeedback("problem",true);},"btn gold");
  const review=button("Leave a review",()=>{if(valid(view))void openFeedback("rating",true);});
  choices.append(complaint,review);
  view.root.append(choices,el("p","Your complaint or review goes privately to the NENE AI team.","nene-feedback-subtitle"));
 }
 async function openFeedback(category="",fromAssistant=false) {
  if(!await window.neneRequireAccount?.())return;
  const owner=await currentOwner();if(!owner)return;
  const view=page(fromAssistant?(category==="rating"?"Leave a review":"Make a complaint"):"Feedback & Support");view.owner=owner;
  if(fromAssistant){const back=view.root.querySelector(".nene-feedback-back");back.onclick=openAssistant;back.setAttribute("aria-label","Back to NENE AI Assistant");}
  view.root.append(portrait(),el("p","Help us make NENE AI better.","nene-feedback-subtitle"));
  const form=el("form");const stars=el("div",undefined,"nene-feedback-stars");stars.setAttribute("role","group");stars.setAttribute("aria-label","Optional rating");
  let rating=null,screenshot=null,busy=false,imageBusy=false,requestId=null,lastFingerprint=null;
  const ratingLabel=el("p","How was your experience? (optional)","label");
  for(let i=1;i<=5;i++){const b=button("☆",()=>{rating=rating===i?null:i;for(const [j,star] of [...stars.children].entries()){star.textContent=rating!==null&&j<rating?"★":"☆";star.setAttribute("aria-pressed",String(rating===j+1));}},"nene-feedback-star");b.setAttribute("aria-label",i+" out of 5 stars");b.setAttribute("aria-pressed","false");stars.append(b);}
  const choice=select(labels,category,"Select a category");choice.required=true;
  const area=el("textarea");area.maxLength=5000;area.required=true;area.placeholder="Tell us what worked or what went wrong…";
  const input=el("input");input.type="file";input.accept="image/jpeg,image/png,image/webp";input.className="field";
  const attachmentStatus=el("p","", "subtitle");attachmentStatus.setAttribute("role","status");
  const remove=button("Remove screenshot",()=>{screenshot=null;input.value="";attachmentStatus.textContent="";remove.hidden=true;});remove.hidden=true;
  const notice=el("p","Avoid passwords, payment details, or sensitive personal information. Your report and screenshot go privately to NENE AI, not by email.","subtitle");
  const submit=el("button","Send Feedback","btn gold");submit.type="submit";
  const result=el("p","", "notice");result.hidden=true;result.setAttribute("role","status");
  input.onchange=async()=>{
   screenshot=null;remove.hidden=true;attachmentStatus.textContent="";if(!input.files?.[0])return;
   imageBusy=true;submit.disabled=true;attachmentStatus.textContent="Preparing screenshot…";
   try{const data=await imageCopy(input.files[0]);if(!valid(view))return;screenshot=data;attachmentStatus.textContent="Screenshot attached.";remove.hidden=false;}
   catch(e){if(valid(view)){input.value="";attachmentStatus.textContent=errorText(e);}}
   finally{imageBusy=false;if(valid(view))submit.disabled=busy;}
  };
  form.append(ratingLabel,stars,field("What is your feedback about?",choice),field("Your feedback",area),field("Attach screenshot (optional)",input),attachmentStatus,remove,notice,submit,result);
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||imageBusy||!valid(view))return;
   if(!choice.value||!area.value.trim()){result.hidden=false;result.textContent="Choose a category and enter your feedback.";return;}
   if(choice.value==="rating"&&!rating){result.hidden=false;result.textContent="Choose a star rating.";return;}
   const data={category:choice.value,message:area.value.trim(),rating,screenshot};
   const fingerprint=JSON.stringify(data);if(lastFingerprint!==fingerprint){requestId=crypto.randomUUID();lastFingerprint=fingerprint}
   busy=true;submit.disabled=true;submit.textContent="Sending…";result.hidden=true;choice.disabled=true;area.disabled=true;input.disabled=true;remove.disabled=true;for(const star of stars.children)star.disabled=true;
   try{
    const response=await request("feedback",{method:"POST",body:JSON.stringify({request_id:requestId,...data})},owner);
    if(!valid(view))return;
    if(!/^[0-9a-f-]{36}$/i.test(text(response.report?.id)))throw Error("The server receipt could not be confirmed.");
    view.root.replaceChildren(el("h2","Feedback received"),portrait(),el("p","Thank you for helping us improve NENE AI.","nene-feedback-subtitle"),
     el("p","Reference: "+text(response.report?.id),"notice"),button("Your reports",()=>{clear();window.neneOpenProfileReports?.()},"btn gold"),button("Close",close));
   }catch(e){if(valid(view)){result.hidden=false;result.textContent=errorText(e)+" Your feedback is still here; you can retry the same report."}}
   finally{busy=false;if(valid(view)){submit.disabled=false;submit.textContent="Send Feedback";choice.disabled=false;area.disabled=false;input.disabled=false;remove.disabled=false;for(const star of stars.children)star.disabled=false;}}
  };
  view.root.append(form);
 }
 async function ownScreenshot(id){
  if(!await window.neneRequireAccount?.())return;
  const owner=await currentOwner();if(!owner)return;
  const view=page("Your screenshot");view.owner=owner;
  try{const image=await request("feedback/"+encodeURIComponent(id)+"/screenshot",{},owner,true);if(!valid(view))return;const url=URL.createObjectURL(image);view.urls.push(url);const p=el("img",undefined,"nene-feedback-image");p.src=url;p.alt="Screenshot you submitted";view.root.append(p,button("Back to Your reports",()=>{clear();window.neneOpenProfileReports?.()}));}
  catch(e){message(view,errorText(e))}
 }
 function arm(view,seconds){
  window.clearTimeout(expiry);
  if(!valid(view))return;
  const duration=Math.max(0,Math.min(600,Number(seconds)||0))*1000;view.expiresAt=Date.now()+duration;
  expiry=window.setTimeout(()=>{if(valid(view)){close();window.toast?.("Admin access expired. Verify again to reopen.")}},duration);
 }
 async function adminOpen(){
  const owner=await currentOwner();if(!owner)return;
  const view=page("Admin Dashboard",true);view.owner=owner;
  const loading=el("p","Checking owner access…","notice");view.root.append(loading);
  try{
   const a=await access(owner);if(!valid(view))return;loading.remove();
   if(!a.owner){message(view,"Admin access is unavailable.");return}
   if(a.unlocked){await adminList(view,a.remaining_seconds);return}
   if(a.setup==="enroll"){setupAdmin(view);return}
   if(a.setup==="activation_required"){message(view,"Authenticator is set up. Your private dashboard remains locked until the owner activation is confirmed. Contact your NENE AI administrator directly. Do not share your code or setup key.");return}
   if(a.setup==="ready"&&a.factor_id){verifyPanel(view,a.factor_id,false);return}
   message(view,"Admin access is unavailable.")
  }catch(e){if(valid(view)){loading.remove();message(view,errorText(e))}}
 }
 function setupAdmin(view){
  view.root.append(el("p","Protect your private dashboard with an authenticator app. This is a one-time setup.","notice"),
   el("p","Use a trusted authenticator. After setup, your other sessions may be signed out. No email or location is shared.","subtitle"));
  const setup=button("Set up authenticator",async()=>{
   if(!valid(view))return;setup.disabled=true;
   try{
    const a=await access(view.owner);if(!valid(view))return;
    if(!a.owner||a.setup!=="enroll")throw Error("Authenticator setup is not available.");
    const data=await window.neneSupportMfaEnroll?.(view.owner);if(!valid(view))return;
    if(!data?.id||!data.totp?.secret)throw Error("Could not start authenticator setup.");
    view.root.replaceChildren(el("h2","Set up verification"),el("p","Add this account to your authenticator app. Scan the QR code or enter the setup key manually. Never share this key or send it in a chat.","notice"));
    if(typeof data.totp.qr_code==="string"&&data.totp.qr_code.startsWith("data:image/svg+xml")){const qr=el("img",undefined,"nene-feedback-qr");qr.src=data.totp.qr_code;qr.alt="Private authenticator setup QR code";view.root.append(qr);}
    const key=el("code",data.totp.secret,"nene-feedback-secret");view.root.append(key);
    verifyPanel(view,data.id,true);
   }catch(e){if(valid(view)){message(view,errorText(e));setup.disabled=false}}
  },"btn gold");
  view.root.append(setup,button("Close",close));
 }
 function verifyPanel(view,factorId,enrolling){
  view.root.append(el("p",enrolling?"Enter the six-digit code from the authenticator app to finish setup.":"Enter your six-digit authenticator code to unlock private feedback for 10 minutes.","subtitle"));
  const form=el("form");const code=el("input");code.className="field";code.type="text";code.inputMode="numeric";code.autocomplete="one-time-code";code.maxLength=6;code.required=true;code.placeholder="6-digit code";
  const submit=el("button","Verify","btn gold");submit.type="submit";const info=el("p","", "notice");info.hidden=true;info.setAttribute("role","status");
  form.append(field("Authenticator code",code),submit,info);
  form.onsubmit=async e=>{
   e.preventDefault();if(!valid(view)||submit.disabled)return;
   if(!/^\d{6}$/.test(code.value.trim())){info.hidden=false;info.textContent="Enter all six digits.";return}
   submit.disabled=true;const value=code.value.trim();code.value="";
   try{
    const a=await access(view.owner);if(!valid(view))return;
    if(!a.owner||(enrolling?a.setup!=="enroll":a.setup!=="ready"||a.factor_id!==factorId))throw Error("This authenticator is not approved for admin access.");
    await window.neneSupportMfaVerify?.(view.owner,factorId,value);
    if(!valid(view))return;
    const checked=await access(view.owner);if(!valid(view))return;
    if(enrolling){
     view.root.replaceChildren(el("h2","Authenticator verified"),el("p","Your authenticator is ready. The admin dashboard stays locked until your one-time owner activation is confirmed. Tell your NENE AI administrator that setup is complete. Never send them the code or setup key.","notice"),button("Close",close));return;
    }
    if(!checked.unlocked)throw Error("Verified but admin access is not activated. Reopen the dashboard.");
    await adminList(view,checked.remaining_seconds);
   }catch(e){if(valid(view)){info.hidden=false;info.textContent=errorText(e);submit.disabled=false}}
  };
  view.root.append(form,button("Close",close));
 }
 function whole(v){return Number.isSafeInteger(v)&&v>=0?v:0}
 function count(v){return whole(v).toLocaleString("en-NG")}
 function decimal(v){
  const m=String(v).match(/^(\d+)(?:\.(\d{1,2}))?$/);if(!m)return "—";
  return BigInt(m[1]).toLocaleString("en-NG")+(m[2]&&Number(m[2])?"."+m[2].replace(/0$/,""):"");
 }
 function money(v){
  if(!/^\d+$/.test(String(v)))return "—";
  const k=BigInt(v);return "₦"+(k/100n).toLocaleString("en-NG")+"."+String(k%100n).padStart(2,"0");
 }
 function analyticsCard(title,value,detail){
  const card=el("article",undefined,"nene-analytics-card");
  card.append(el("small",title),el("strong",value),el("p",detail));return card;
 }
 function renderAnalytics(target,a){
  if(!a||!Array.isArray(a.daily)||a.daily.length<7||a.daily.length>30)throw Error("Analytics snapshot is unavailable.");
  const cards=el("div",undefined,"nene-analytics-grid");
  cards.append(
   analyticsCard("Creation-active accounts",count(a.creation_active_accounts),"Unique accounts with recorded creation activity"),
   analyticsCard("Current app accounts",count(a.current_app_accounts),"Current active app account records; not daily logins"),
   analyticsCard("Generation jobs",count(a.generation_jobs),"Jobs started within the selected days"),
   analyticsCard("Successful jobs",count(a.succeeded_jobs),"Recorded successful generation jobs"),
   analyticsCard("Failed jobs",count(a.failed_jobs),"Recorded failed generation jobs"),
   analyticsCard("Other job states",count(a.other_jobs),"Queued, processing or unresolved jobs"),
   analyticsCard("Credits consumed",decimal(a.credits_consumed),"Captured generation, planning, editing and translation charges"),
   analyticsCard("Confirmed Paystack gross",money(a.paystack_gross_kobo),count(a.paystack_receipts)+" verified live payment receipts")
  );
  const chart=el("section",undefined,"nene-analytics-chart");
  const chartMetric=select({jobs:"Generation activity",active:"Creation-active accounts",credits:"Credits consumed",revenue_kobo:"Confirmed Paystack gross"},"jobs");
  chartMetric.setAttribute("aria-label","Analytics chart");
  chart.append(el("h3","Daily activity"),chartMetric,el("p","Lagos time · each row is one calendar day","subtitle"));
  const legend=el("div",undefined,"nene-analytics-legend"),days=el("div",undefined,"nene-analytics-days");
  function plot(){
   const metric=chartMetric.value;
   const jobs=metric==="jobs";
   legend.replaceChildren();
   for(const [label,cls] of (jobs?[["Successful","success"],["Failed","failed"],["Other","other"]]:[[chartMetric.selectedOptions[0]?.textContent||"Recorded activity","success"]])){
    const item=el("span",label);item.prepend(el("i",undefined,"nene-analytics-"+cls));legend.append(item);
   }
   const scalar=d=>{const n=Number(d[metric]);return Number.isFinite(n)&&n>=0?n:0};
   const max=Math.max(1,...a.daily.map(scalar)),fragment=document.createDocumentFragment();
   for(const d of a.daily){
    if(typeof d.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.day))continue;
    const row=el("div",undefined,"nene-analytics-day");
    row.append(el("small",d.day.slice(5).replace("-","/")));
    const track=el("div",undefined,"nene-analytics-track");
    track.setAttribute("role","img");
    const value=metric==="credits"?decimal(d.credits):metric==="revenue_kobo"?money(d.revenue_kobo):count(d[metric]);
    if(jobs){
     track.setAttribute("aria-label",d.day+": "+count(d.succeeded)+" successful, "+count(d.failed)+" failed, "+count(d.other)+" other jobs");
     let available=100;for(const [key,cls] of [["succeeded","success"],["failed","failed"],["other","other"]]){
      const segment=el("span",undefined,"nene-analytics-"+cls);const width=Math.max(0,Math.min(available,whole(d[key])/max*100));available-=width;
      segment.style.width=width+"%";track.append(segment);
     }
    }else{
     track.setAttribute("aria-label",d.day+": "+value);
     const segment=el("span",undefined,"nene-analytics-success");segment.style.width=Math.min(100,scalar(d)/max*100)+"%";track.append(segment);
    }
    row.append(track,el("strong",value));fragment.append(row);
   }
   days.replaceChildren(fragment);
  }
  chartMetric.onchange=plot;chart.append(legend,days);plot();
  const extra=el("section",undefined,"nene-analytics-chart");
  extra.append(el("h3","Other recorded creation activity"),el("p","Separate from generation jobs","subtitle"));
  const list=el("dl",undefined,"nene-analytics-breakdown");
  for(const [label,key] of [["Successful AI Director plans","successful_director_plans"],["Charged picture edits","charged_photo_edits"],["Paid manual editor exports","paid_editor_exports"],["Charged translations","charged_translations"]])
   {list.append(el("dt",label),el("dd",count(a[key])))}
  extra.append(list);
  const updated=new Date(a.as_of);
  const stamp=Number.isNaN(updated.valueOf())?"":" · Updated "+new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",dateStyle:"medium",timeStyle:"short"}).format(updated);
  const note=el("p","Based on retained NENE AI operational records, not Google Play analytics or all visitors. Generation jobs can include individual story scenes. Gross Paystack receipts exclude test, failed, abandoned, unmatched and archived/deleted orders; fees, refunds and Play revenue are not measured here. Editor payment does not necessarily mean a file was downloaded.","subtitle");
  target.replaceChildren(el("p","Calendar days ("+String(a.start_day)+" to "+String(a.through_day)+")"+stamp,"subtitle"),cards,chart,extra,note);
 }
 async function adminAnalytics(view){
  if(!valid(view)||!view.unlocked)return;
  view.root.replaceChildren(el("h2","Owner analytics"),el("p","PRIVATE ADMIN · VERIFIED OWNER","nene-feedback-lock"));
  const controls=el("div",undefined,"nene-analytics-controls");
  const selector=select({"7d":"Last 7 days","30d":"Last 30 days"},"7d");
  selector.setAttribute("aria-label","Analytics period");
  const results=el("section",undefined,"nene-analytics-results");
  results.setAttribute("aria-live","polite");
  let revision=0;
  const shown=()=>valid(view)&&results.isConnected;
  async function load(){
   const rev=++revision;if(!shown())return;
   results.replaceChildren(el("p","Loading private analytics…","subtitle"));refresh.disabled=true;selector.disabled=true;
   try{
    const data=await request("support-admin/analytics?period="+encodeURIComponent(selector.value),{},view.owner);
    if(!shown()||rev!==revision)return;
    arm(view,data.remaining_seconds);renderAnalytics(results,data.analytics);
   }catch(e){
    if(shown()&&rev===revision){
     if(e.status===403){close();window.toast?.("Admin verification expired. Open again.")}
     else results.replaceChildren(el("p",errorText(e),"notice"),button("Retry",load));
    }
   }finally{if(shown()&&rev===revision){refresh.disabled=false;selector.disabled=false}}
  }
  const refresh=button("Refresh",load);selector.onchange=load;
  controls.append(selector,refresh);
  const back=button("Back to feedback dashboard",()=>{revision++;const remaining=Math.max(0,(view.expiresAt-Date.now())/1000);if(remaining>0)void adminList(view,remaining);else close()});
  view.root.append(controls,results,back,button("Close",close));
  await load();
 }
 async function adminList(view,seconds){
  if(!valid(view))return;arm(view,seconds);view.unlocked=true;view.root.replaceChildren();
  view.root.append(el("h2","Feedback Dashboard"),el("p","PRIVATE ADMIN · VERIFIED OWNER","nene-feedback-lock"),button("View owner analytics",()=>adminAnalytics(view),"btn gold"));
  const stats=el("div",undefined,"nene-feedback-stats");const form=el("form",undefined,"nene-feedback-filters");
  const status=select(statusLabels,"","All statuses"),category=select(labels,"","All categories");
  const search=el("input");search.className="field";search.placeholder="Search feedback or reference";search.maxLength=100;
  const filter=el("button","Search","btn");filter.type="submit";
  form.append(search,status,category,filter);const reports=el("div",undefined,"nene-feedback-list");
  let pageNo=0,revision=0;
  async function load(){
   const rev=++revision;
   const filters={page:pageNo,q:search.value.trim(),status:status.value||null,category:category.value||null};
   reports.replaceChildren(el("p","Loading private feedback…","subtitle"));
   try{
    const data=await request("support-admin/reports/search",{method:"POST",body:JSON.stringify(filters)},view.owner);if(!valid(view)||rev!==revision)return;arm(view,data.remaining_seconds);
    stats.replaceChildren(...Object.entries(statusLabels).map(([key,label])=>{const c=el("div",undefined,"nene-feedback-stat");c.append(el("strong",String(data.counts?.[key]||0)),el("small",label));return c}));
    const rows=(data.reports||[]).map(r=>{
     const card=el("article",undefined,"nene-feedback-report");
     card.append(el("small",(labels[r.category]||r.category)+" · "+(statusLabels[r.status]||r.status)),el("p",text(r.preview)),el("small",(r.has_screenshot?"Screenshot attached · ":"")+new Date(r.created_at).toLocaleDateString()),button("Open report ›",()=>adminDetail(view,r.id,load),"nene-feedback-link"));
     return card;
    });
    reports.replaceChildren(...rows);
    if(!rows.length)reports.append(el("p","No matching reports.","notice"));
    const controls=el("div",undefined,"row");if(pageNo>0)controls.append(button("Previous",()=>{pageNo--;void load()}));if(data.has_more)controls.append(button("Next",()=>{pageNo++;void load()}));reports.append(controls);
   }catch(e){if(valid(view)&&rev===revision){if(e.status===403){close();window.toast?.("Admin verification expired. Open again.");}else reports.replaceChildren(el("p",errorText(e),"notice"),button("Retry",load));}}
  }
  form.onsubmit=e=>{e.preventDefault();pageNo=0;void load()};view.root.append(stats,form,reports,button("Close",close));await load();
 }
 async function adminDetail(view,id,back){
  if(!valid(view))return;
  // Clear list while retrieving detail. Report text is always rendered as text.
  view.root.replaceChildren(el("h2","Feedback report"),el("p","Loading private report…","subtitle"));
  try{
   const data=await request("support-admin/reports/"+encodeURIComponent(id),{},view.owner);if(!valid(view))return;arm(view,data.remaining_seconds);
   const report=data.report;view.root.replaceChildren(el("h2","Feedback report"),el("p",labels[report.category]||report.category,"nene-feedback-lock"),
    el("p","Reference: "+report.id,"subtitle"),el("small",new Date(report.created_at).toLocaleString()),
    el("p",text(report.message),"nene-feedback-message"));
   if(report.rating)view.root.append(el("p","Rating: "+report.rating+"/5","subtitle"));
   if(report.has_screenshot){
    const show=button("View private screenshot",async()=>{
     show.disabled=true;try{const image=await request("support-admin/reports/"+encodeURIComponent(id)+"/screenshot",{},view.owner,true);if(!valid(view))return;const url=URL.createObjectURL(image);view.urls.push(url);const p=el("img",undefined,"nene-feedback-image");p.src=url;p.alt="User-submitted screenshot";show.replaceWith(p);}
     catch(e){if(valid(view)){if(e.status===403){close();window.toast?.("Admin verification expired.");}else{message(view,errorText(e));show.disabled=false}}}
    });view.root.append(show);
   }
   const next=select(statusLabels,report.status);
   const save=button("Update status",async()=>{save.disabled=true;try{const response=await request("support-admin/reports/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status:next.value})},view.owner);if(valid(view)){arm(view,response.remaining_seconds);window.toast?.("Report status updated.");}}catch(e){if(valid(view)){if(e.status===403)close();else message(view,errorText(e));}}finally{if(valid(view))save.disabled=false;}},"btn gold");
   view.root.append(field("Status",next),save,button("Back to feedback",()=>{for(const url of view.urls)URL.revokeObjectURL(url);view.urls=[];void adminList(view,data.remaining_seconds)}),button("Close",close));
  }catch(e){if(valid(view)){if(e.status===403)close();else view.root.replaceChildren(el("p",errorText(e),"notice"),button("Back",()=>adminOpen()),button("Close",close));}}
 }
 async function mountOwnerEntry(page,owner){
  if(!page?.isConnected||!owner)return;
  try{
   const a=await access(owner);
   if(!a.owner||!page.isConnected||await currentOwner()!==owner||page.querySelector("[data-feedback-admin]"))return;
   const group=[...page.querySelectorAll(".profile-group")].find(g=>g.querySelector("summary")?.textContent.includes("Personal information"));
   const content=group?.querySelector(".profile-group-content");
   if(!content)return;
   const row=button("",adminOpen,"profile-setting-row nene-feedback-owner-row");row.dataset.feedbackAdmin="true";
   const label=el("span");label.append(el("span","Admin Dashboard","profile-row-label"),el("small","Owner only","profile-row-note"));
   const chevron=el("span","›","profile-chevron");chevron.setAttribute("aria-hidden","true");
   row.append(label,chevron);content.prepend(row);
  }catch(_){/* Never display admin entry if server access could not be verified. */}
 }
 window.addEventListener("nene-auth-changed",()=>{if(active)close()});
 window.addEventListener("pagehide",clear);
 document.addEventListener("visibilitychange",()=>{if(document.hidden&&active?.unlocked)close()});
 window.neneFeedback={open:openFeedback,openAssistant,mountOwnerEntry,ownScreenshot};
})();
