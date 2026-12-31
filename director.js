/* AI Director: authenticated planning only. No browser keys or automatic videos. */
(function () {
  'use strict';
  let activeView = null;
  let busy = false;
  let retryRequest = null;

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  async function api(view, path, options = {}) {
    const owner=view.owner;
    if(!owner || owner!==await window.neneAuthGetUserId?.())throw new Error('Sign in to use AI Director.');
    const configured = window.NENE_DIRECTOR_CONFIG?.backendUrl || window.NENEBackend?.getUrl?.();
    if (!configured) throw new Error('AI Director is not connected yet. Your idea has not been sent.');
    const origin = new URL(configured);
    if (origin.protocol !== 'https:') throw new Error('AI Director requires a secure connection.');
    const token = await window.neneAuthGetAccessToken?.();
    let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
    if (!token || subject!==owner || owner!==await window.neneAuthGetUserId?.() || owner!==view.owner) throw new Error('Please sign in to the same account to use AI Director.');
    const headers = { Authorization: 'Bearer ' + token, ...options.headers };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    try {
      const response = await fetch(origin.href.replace(/\/$/, '') + '/api/director' + path,
        { ...options, headers, signal: controller.signal, cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if(owner!==view.owner || owner!==await window.neneAuthGetUserId?.())throw new Error('Account changed. Your previous account’s plans are hidden.');
      if (!response.ok) {
        if (response.status === 401) throw new Error('Your sign-in expired. Sign in again; your idea remains here.');
        throw new Error(typeof body.detail === 'string' ? body.detail : 'AI Director could not complete this request. Your idea remains here.');
      }
      return body;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error(options.method === 'POST' ? 'Planning timed out. Check My Creations → AI Director plans before retrying.' : view.savedOnly ? 'The plan list timed out. Reopen AI Director plans to check again.' : 'The availability check timed out. Tap Refresh to check again.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  function selected(label, id, options) {
    const block = node('div', undefined, 'block');
    const caption = node('label', label, 'label'); caption.htmlFor = id;
    const field = node('select'); field.id = id;
    for (const value of options) { const opt = node('option', String(value)); opt.value = value; field.append(opt); }
    block.append(caption, field); return block;
  }
  function message(view, text) { view.querySelector('#directorMessage').textContent = text; }
  function showPlan(view, record) {
    if (activeView !== view || !view.isConnected) return;
    const result = view.querySelector('#directorResult'); result.replaceChildren();
    if (!record?.plan || !Array.isArray(record.plan.scenes)) throw new Error('The saved plan could not be displayed.');
    result.append(node('h2', record.plan.title), node('p', record.plan.summary, 'subtitle'),
      node('p', 'Production plan saved in My Creations. Video, narration audio, music and captions have not been rendered.', 'notice'),
      node('p', record.plan.continuity_notes, 'subtitle'));
    if (!view.savedOnly) {
      const creations = node('button', 'Go to My Creations', 'btn');
      creations.type = 'button';
      creations.onclick = () => window.renderCreations('plans');
      result.append(creations);
    }
    record.plan.scenes.forEach((scene, index) => {
      const card = node('section', undefined, 'block');
      card.append(node('h3', `${index + 1}. ${scene.title}`));
      for (const [label, value] of [['Visual direction', scene.visual_prompt], ['Narration script', scene.narration],
        ['On-screen text', scene.on_screen_text], ['Sound direction', scene.sound_direction]]) {
        card.append(node('strong', label), node('p', value || 'None', 'subtitle'));
      }
      const use = node('button', 'Use visual prompt in Text → Video', 'btn'); use.type = 'button';
      use.onclick = async () => {
        if (busy) return;
        await openTool('text');
        const prompt = document.getElementById('prompt'); if (prompt) prompt.value = scene.visual_prompt;
        const duration = document.getElementById('neneDuration'); if (duration) { duration.value = String(record.brief.scene_seconds); duration.dispatchEvent(new Event('change',{bubbles:true})); }
        const ratio = document.getElementById('neneAspectRatio'); if (ratio) { ratio.value = record.brief.aspect_ratio; ratio.dispatchEvent(new Event('change',{bubbles:true})); }
      };
      card.append(use); result.append(card);
    });
    const download = node('button', 'Download production plan', 'btn'); download.type = 'button';
    download.onclick = () => {
      const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href = url; a.download = 'nene-ai-production-plan.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const story = node('button', 'Use plan in Story → Video', 'btn gold');
    story.type = 'button';
    story.onclick = async () => {
      const owner = view.owner;
      if (!owner || owner !== await window.neneAuthGetUserId?.() || !view.isConnected) return;
      story.disabled = true;
      try {
        await window.openTool('story');
        if (owner !== await window.neneAuthGetUserId?.()) return;
        const count = document.getElementById('storyScenes');
        const prompt = document.getElementById('prompt');
        const scenes = record.plan.scenes;
        if (!count || !prompt || scenes.length < 1 || scenes.length > 10) return;
        if (![...count.options].some(option => option.value === String(scenes.length))) {
          const option = node('option', scenes.length + ' scenes');
          option.value = String(scenes.length);
          count.append(option);
        }
        count.dataset.directorTitle = record.plan.title;
        document.querySelectorAll('.storyCharacterCheck:checked').forEach(input => { input.checked = false; });
        count.value = String(scenes.length);
        count.dispatchEvent(new Event('change', { bubbles: true }));
        prompt.value = record.plan.summary || record.brief?.idea || record.plan.title;
        const direction = document.getElementById('storyCharacter');
        if (direction) direction.value = (record.plan.continuity_notes || '').slice(0, 900);
        const format = document.getElementById('storyFormat');
        if (format) format.value = record.brief?.aspect_ratio === '9:16' ? '9:16' : '16:9';
        const duration = document.getElementById('neneDuration');
        if (duration && [...duration.options].some(option => option.value === String(record.brief?.scene_seconds))) {
          duration.value = String(record.brief.scene_seconds);
        }
        const titles = document.querySelectorAll('.storySceneTitle');
        const briefs = document.querySelectorAll('.storySceneBrief');
        const sounds = document.querySelectorAll('.storySceneSound');
        scenes.forEach((scene, index) => {
          if (titles[index]) titles[index].value = String(scene.title || '').slice(0, 120);
          if (briefs[index]) briefs[index].value = [scene.visual_prompt, scene.on_screen_text && 'On-screen text: ' + scene.on_screen_text].filter(Boolean).join('\n').slice(0, 1200);
          if (sounds[index]) sounds[index].value = [scene.narration, scene.sound_direction].filter(Boolean).join('\n').slice(0, 500);
        });
        const notice = document.getElementById('neneProviderNotice');
        if (notice) notice.textContent = 'Director scenes loaded. Review the total credit cost before creating your film.' +
          (record.brief?.aspect_ratio === '1:1' ? ' Square plans use landscape for the finished story.' : '');
        const reviewButton = document.getElementById('neneGenerateBtn');
        if (reviewButton) {
          reviewButton.disabled = false;
          reviewButton.textContent = 'Review story credits';
          reviewButton.ontouchend = null;
          reviewButton.onclick = async () => {
            if (reviewButton.disabled || owner !== await window.neneAuthGetUserId?.() || !reviewButton.isConnected) return;
            reviewButton.disabled = true;
            try {
              const imported = {
                owner, title: record.plan.title, storyPrompt: prompt.value, characters: [],
                characterDirection: direction?.value || '', genre: 'Cinematic',
                scenes: scenes.map((scene, i) => ({
                  title: document.querySelectorAll('.storySceneTitle')[i]?.value || scene.title,
                  brief: document.querySelectorAll('.storySceneBrief')[i]?.value || scene.visual_prompt,
                  generate_audio: document.querySelectorAll('.storySceneAudio')[i]?.value !== 'silent',
                  sound_direction: document.querySelectorAll('.storySceneSound')[i]?.value || '', characters: []
                }))
              };
              await window.neneGenerateDurableStory(imported);
            } finally { reviewButton.disabled = false; }
          };
          await reviewButton.onclick();
        }
      } finally {
        story.disabled = false;
      }
    };
    result.append(story, download);
  }
  async function loadPlans(view) {
    const data = await api(view, '/plans');
    if (activeView !== view || !view.isConnected) return;
    const list = view.querySelector('#directorSaved'); list.replaceChildren();
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length) list.append(node('p', 'No saved AI Director plans yet.', 'subtitle'));
    for (const item of items) {
      const button = node('button', item.plan?.title || 'Saved plan', 'btn'); button.type = 'button';
      button.onclick = () => { try { showPlan(view, item); } catch (e) { message(view, e.message); } };
      list.append(button);
    }
  }
  window.neneBuildDirectorPlan = async function () {
    const view = activeView; if (!view?.isConnected || busy || !view.available) return;
    const owner=view.owner;
    const idea = view.querySelector('#directorIdea').value.trim();
    if (idea.length < 10) { message(view, 'Describe your idea in at least 10 characters.'); return; }
    const brief = { idea, goal: view.querySelector('#directorGoal').value,
      scene_count: Number(view.querySelector('#directorScenes').value),
      scene_seconds: Number(view.querySelector('#directorDuration').value),
      aspect_ratio: view.querySelector('#directorRatio').value };
    const serialized = JSON.stringify(brief);
    if (!retryRequest || retryRequest.brief !== serialized) retryRequest = { brief: serialized, key: crypto.randomUUID() };
    const button = view.querySelector('#directorGenerate'); busy = true; button.disabled = true;
    const status=view.querySelector('#directorMessage');
    if(window.neneCreationStatus)window.neneCreationStatus(status,'Planning your script and scenes… Please keep this screen open.','plan');
    else message(view, 'Planning your script and scenes… Please keep this screen open.');
    try {
      const record = await api(view, '/plans?billing_policy=response-v1&reviewed_credits='+encodeURIComponent(view.reviewedCredits), { method: 'POST', headers: { 'Content-Type': 'application/json',
        'Idempotency-Key': retryRequest.key }, body: serialized });
      if(!view.isConnected||activeView!==view||owner!==view.owner)return;
      showPlan(view, record);
      const ready='Your production plan is saved. Review your scenes before choosing video generation.';
      if(window.neneCreationReady)window.neneCreationReady(status,ready,'plans',owner);
      else message(view,ready);
      // A failed wallet refresh must not replace confirmed success with an error.
      try{await window.neneRefreshPaidWallet?.();}catch(_){}
      // Keep the same key until the brief changes: repeated clicks retrieve the
      // saved result rather than charging the model for identical work again.
    } catch (error) { if (activeView === view) message(view, error.message); await window.neneRefreshPaidWallet?.(); }
    finally { busy = false; if (view.isConnected) button.disabled = !view.available || owner!==view.owner; }
  };
  window.neneOpenDirectorPlans = async function (fromCreations = false) {
    const view = node('main'); view.savedOnly = true; view.fromCreations = fromCreations; activeView = view;
    setNav('creations');
    const back = node('button', '‹', 'back'); back.type = 'button';
    back.setAttribute('aria-label', fromCreations ? 'Back to My Creations' : 'Back to Projects');
    back.onclick = () => fromCreations ? window.renderCreations() : window.renderProjects();
    const heading = node('div', undefined, 'toolhead'); heading.append(back, node('h1', 'AI Director plans'));
    const status = node('p', 'Loading plans…', 'notice'); status.id = 'directorMessage'; status.setAttribute('role', 'status');
    const saved = node('div', undefined, 'list'); saved.id = 'directorSaved';
    const result = node('div'); result.id = 'directorResult';
    view.append(heading, status, saved, result);
    window.neneAddCreationHelp?.(view,'director');
    document.getElementById('screen').replaceChildren(view);
    view.owner = await window.neneAuthGetUserId?.();
    if (!view.isConnected) return;
    if (!view.owner) { message(view, 'Sign in to see your saved plans.'); return; }
    try {
      await loadPlans(view);
      if (view.isConnected) message(view, '');
    } catch (error) {
      if (view.isConnected) message(view, error.message);
    }
  };
  window.neneOpenDirector = async function () {
    if (busy) { toast('Please wait for the current planning request.'); return; }
    setNav('create');
    const view = node('main'); view.owner=null;view.available=false;activeView = view;
    const header = node('div', undefined, 'toolhead');
    const back = node('button', '‹', 'back'); back.setAttribute('aria-label', 'Back to Create');
    back.onclick = () => { if (!busy) { activeView = null; renderCreateHub(); } };
    header.append(back, node('h1', 'AI Director')); view.append(header);
    view.append(node('p', 'Turn your idea into a script, visual scene prompts and production directions.', 'subtitle'),
      node('p', 'Paid credits are required for each new production plan. The price is shown below when paid planning is available. Video generation is charged separately. Your brief is sent to our AI planning provider when you choose Create production plan.', 'notice'));
    const label = node('label', 'Your idea', 'label'); label.htmlFor = 'directorIdea';
    const idea = node('textarea'); idea.id = 'directorIdea'; idea.maxLength = 6000;
    idea.placeholder = 'Describe your story, audience, characters, setting and desired ending…';
    view.append(label, idea, selected('Production goal', 'directorGoal', ['Story film', 'Business ad', 'Educational video', 'Social video']),
      selected('Number of scenes', 'directorScenes', [3, 2, 4, 5, 6]),
      selected('Seconds per scene', 'directorDuration', [6, 8, 10]),
      selected('Aspect ratio', 'directorRatio', ['16:9', '9:16', '1:1']));
    window.NENEPromptAssist?.mount(idea,{kind:'director',ratioId:'directorRatio',maxLength:6000,canEdit:()=>!busy&&activeView===view});
    const status = node('p', 'Checking AI planning availability…', 'notice'); status.id = 'directorMessage';
    status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); view.append(status);
    const generate = node('button', 'Create production plan', 'btn gold'); generate.type = 'button'; generate.id = 'directorGenerate'; generate.disabled = true;
    generate.onclick = window.neneBuildDirectorPlan;
    const signIn = node('button', 'Sign in', 'btn'); signIn.type = 'button'; signIn.onclick = () => window.neneOpenAuth?.();
    const check = node('button', 'Check connection', 'btn'); check.type = 'button';
    async function refresh() {
      const ticket=(view.refreshTicket||0)+1;view.refreshTicket=ticket;
      check.disabled = true;generate.disabled=true;
      view.owner=await window.neneAuthGetUserId?.();
      if(!view.owner){view.available=false;message(view,'Sign in to view your plans and check planning availability.');check.disabled=false;return;}
      try {
        const state = await api(view, '/status');
        if (activeView !== view || !view.isConnected) return;
        if(ticket!==view.refreshTicket)return;
        const duration=view.querySelector('#directorDuration');
        const lengths=(state.scene_durations||[6,8,10]).filter(n=>[6,8,10,20,30].includes(n));
        const previous=duration.value;
        duration.replaceChildren(...lengths.map(n=>new Option(String(n),String(n))));
        if(lengths.includes(Number(previous)))duration.value=previous;
        view.reviewedCredits=state.credit_cost;
        view.available=state.available===true && Number(view.reviewedCredits)>0;generate.disabled = !view.available; message(view, state.message);
        generate.textContent = state.available && state.credit_cost ? `Create production plan · ${state.credit_cost} paid credits` : 'Create production plan';
      } catch (error) { if (activeView === view && ticket===view.refreshTicket) { generate.disabled = true; message(view, error.message); } }
      finally { check.disabled = false; }
    }
    check.onclick = () => { if (!busy) refresh(); };
    const results = node('div'); results.id = 'directorResult';
    view.append(generate, signIn, check, results);
    window.neneAddCreationHelp?.(view,'director');
    document.getElementById('screen').replaceChildren(view);view.refresh=refresh;
    window.NENEStudioUI?.enhance({root:view,signin:signIn,check,generate,settings:true,removeInfo:true,hideSignedInRow:true});
    await refresh();
  };
  window.addEventListener('nene-auth-changed',event=>{
    const view=activeView;if(!view?.isConnected)return;
    if(view.owner&&event.detail?.owner===view.owner)return;
    if(view.savedOnly){view.owner=null;void window.neneOpenDirectorPlans(view.fromCreations);return;}
    view.owner=null;view.available=false;view.refreshTicket=(view.refreshTicket||0)+1;retryRequest=null;
    view.querySelector('#directorGenerate').disabled=true;view.querySelector('#directorResult').replaceChildren();
    view.querySelector('#directorIdea').value='';
    message(view,'Account changed. Refresh to check planning availability.');
    if(!busy)view.refresh?.();
  });
})();


