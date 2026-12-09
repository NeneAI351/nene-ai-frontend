(() => {
  'use strict';

  async function api(owner, path, options = {}) {
    const getOwner = window.neneAuthGetUserId;
    const token = await window.neneAuthGetAccessToken?.();
    let subject;
    try { subject = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (_) {}
    if (!owner || subject !== owner || await getOwner?.() !== owner) throw Error('Sign in again to use Video Editor.');
    const base = new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl || '');
    if (base.protocol !== 'https:') throw Error('The secure video service is unavailable.');
    const response = await fetch(new URL(path, base), {
      ...options, cache: 'no-store', signal: AbortSignal.timeout(60000),
      headers: {Authorization: 'Bearer ' + token, ...options.headers},
    });
    const data = await response.json().catch(() => null);
    if (await getOwner?.() !== owner) throw Error('The account changed. Reopen Video Editor.');
    if (!response.ok || !data) {
      const error = Error(typeof data?.detail === 'string' ? data.detail : 'The video service could not complete the request.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function button(text, action) {
    const node = element('button', text);
    node.type = 'button';
    node.className = 'btn';
    node.onclick = action;
    return node;
  }

  function field(label, input) {
    const node = element('label', label);
    node.append(input);
    return node;
  }

  function history(owner) {
    const root = element('section');
    root.append(element('h2', 'AI video edits'));
    const list = element('div');
    const refresh = button('Refresh AI edits', load);
    root.append(refresh, list);

    async function load() {
      refresh.disabled = true;
      try {
        const {edits} = await api(owner, '/api/video-edits/generations');
        if (!root.isConnected) return;
        list.replaceChildren();
        if (!edits.length) list.append(element('p', 'No AI video edits yet.'));
        for (const edit of edits) {
          const row = element('article');
          const label = edit.status === 'succeeded' ? 'Done' : edit.status === 'failed' ? 'Failed' :
            edit.status === 'submission_unknown' ? 'Checking submission' : 'Creating…';
          row.append(element('p', edit.title + ' · ' + label));
          if (edit.status === 'succeeded') {
            const preview = button('Open video', async () => {
              preview.disabled = true;
              try {
                const media = await api(owner, '/api/generations/' + edit.id + '/media-url');
                if (!row.isConnected) return;
                const video = element('video');
                video.controls = true;
                video.playsInline = true;
                video.style.maxWidth = '100%';
                video.src = media.url;
                const download = element('a', 'Download video');
                download.href = media.url;
                download.target = '_blank';
                download.rel = 'noopener noreferrer';
                row.append(video, download);
                preview.remove();
              } catch (error) {
                row.append(element('p', error.message));
                preview.disabled = false;
              }
            });
            row.append(preview);
          }
          list.append(row);
        }
      } catch (error) {
        list.textContent = error.message;
      } finally {
        refresh.disabled = false;
      }
    }
    return {root, load};
  }

  async function mount(root, owner) {
    const jobs = history(owner);
    root.append(jobs.root);
    void jobs.load();
    const form = element('section');
    root.prepend(form);
    const status = element('p', 'Checking AI scene editing…');
    status.setAttribute('role', 'status');
    form.append(element('h2', 'Add or remove objects'), status);
    try {
      const config = await api(owner, '/api/video-edits/availability');
      if (!root.isConnected) return;
      if (!config.available) {
        status.textContent = 'AI scene editing is currently unavailable.';
        return;
      }
    } catch (error) {
      status.textContent = error.message;
      return;
    }

    const file = element('input');
    file.type = 'file';
    file.accept = 'video/mp4,.mp4';
    const prompt = element('textarea');
    prompt.maxLength = 4000;
    prompt.placeholder = 'Remove the blue bucket behind me.';
    const storageKey = 'nene-video-edit-pending:' + owner;
    let pending;
    try { pending = JSON.parse(localStorage.getItem(storageKey)); } catch (_) {}
    let busy = false;
    const review = button('Upload and review price', reviewPrice);
    const confirm = button('Confirm and create', submit);
    form.append(field('MP4 video · 2–5 seconds · up to 25 MB', file),
      field('Describe what to add or remove', prompt), review, confirm);

    function render(message) {
      file.disabled = prompt.disabled = review.disabled = busy || Boolean(pending);
      cancel.hidden = !pending || Boolean(pending.submitted);
      cancel.disabled = busy;
      confirm.hidden = !pending;
      confirm.disabled = busy;
      if (pending) confirm.textContent = 'Confirm ' + pending.body.credit_limit + ' paid credits';
      status.textContent = message;
    }

    async function reviewPrice() {
      const source = file.files?.[0];
      const instruction = prompt.value.trim();
      if (!source || !instruction) return render('Choose an MP4 and describe your edit.');
      busy = true;
      render('Uploading privately and checking the price…');
      try {
        const result = await api(owner, '/api/video-edits/sources', {
          method: 'POST', headers: {'Content-Type': 'video/mp4'}, body: source,
        });
        const request = {key: crypto.randomUUID(), body: {
          source_id: result.source_id, billed_seconds: result.billed_seconds,
          credit_limit: result.credits, prompt: instruction,
        }};
        localStorage.setItem(storageKey, JSON.stringify(request));
        pending = request;
        render('Review the total for your 720p edit. The finished video is included.');
      } catch (error) {
        render(error.message);
      } finally {
        busy = false;
        render(status.textContent);
      }
    }

    async function submit() {
      if (!pending || busy) return;
      busy = true;
      render('Submitting your edit…');
      try {
        await api(owner, '/api/video-edits/generations', {
          method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': pending.key},
          body: JSON.stringify(pending.body),
        });
        localStorage.removeItem(storageKey);
        pending = null;
        file.value = prompt.value = '';
        render('Edit submitted. Follow its progress under AI video edits.');
        void jobs.load();
      } catch (error) {
        if ([404, 409, 422].includes(error.status)) {
          localStorage.removeItem(storageKey);
          pending = null;
        }
        render(error.message + (pending ? ' You can retry this same request.' : ' Review the price again.'));
      } finally {
        busy = false;
        render(status.textContent);
      }
    }

    const cancel = button('Discard quote', () => {
      if (!pending || busy || pending.submitted) return;
      localStorage.removeItem(storageKey);
      pending = null;
      render('Quote discarded.');
    });
    form.append(cancel);
    const confirmAction = confirm.onclick;
    confirm.onclick = () => {
      if (!pending || busy) return;
      try {
        pending.submitted = true;
        localStorage.setItem(storageKey, JSON.stringify(pending));
      } catch (_) {
        pending.submitted = false;
        return render('Could not save the request for a safe retry.');
      }
      void confirmAction();
    };
    render(pending ? 'A saved edit request is ready to continue.' : 'Upload a short clip to review the total.');
  }

  window.NENEVideoSceneEdit = {mount, history};
})();
