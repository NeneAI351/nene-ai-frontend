/* AI Photo Editor is displayed only when the backend enables paid edits. */
(() => {
  'use strict';
  const limit = 7 * 1024 * 1024;
  const formats = new Set(['image/png', 'image/jpeg', 'image/webp']);
  const uploadTarget = 1536 * 1024;
  const quoteUploadTimeout = 120000;

  // Keep the original selection and preview. Only larger photos need a
  // smaller transport copy; preserve aspect ratio and transparency.
  async function photoForUpload(photo) {
    if (photo.size <= uploadTarget) return photo;
    let url;
    try {
      url = URL.createObjectURL(photo);
      const image = new Image();
      image.src = url;
      await image.decode();
      const width = image.naturalWidth, height = image.naturalHeight;
      if (!width || !height) return photo;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return photo;
      const format = photo.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
      let best = photo;
      for (const edge of [2048, 1792, 1536, 1280]) {
        const scale = Math.min(1, edge / Math.max(width, height));
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.92, 0.84, 0.76]) {
          const blob = await new Promise(resolve => canvas.toBlob(resolve, format, quality));
          if (!blob || blob.type !== format || !blob.size || blob.size >= best.size) continue;
          best = new File([blob], format === 'image/jpeg' ? 'photo-upload.jpg' : 'photo-upload.webp', {type: format});
          if (best.size <= uploadTarget) return best;
        }
      }
      return best;
    } catch (_) {
      // Unsupported decoders/encoders can still upload the original.
      return photo;
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }

  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };

  async function request(owner, path, options = {}) {
    const token = await window.neneAuthGetAccessToken?.();
    if (!token || await window.neneAuthGetUserId?.() !== owner) {
      throw new Error('Sign in again to continue editing.');
    }
    const base = new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl);
    if (base.protocol !== 'https:') throw new Error('AI Photo Editor is unavailable.');
    const uploading = path === 'quote' && options.method === 'POST';
    const controller = uploading ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), quoteUploadTimeout) : null;
    try {
      const response = await fetch(new URL('/api/photo-design/' + path, base), {
        ...options,
        cache: 'no-store',
        ...(controller ? {signal: controller.signal} : {}),
        headers: { Authorization: 'Bearer ' + token, ...options.headers },
      });
      if (await window.neneAuthGetUserId?.() !== owner) {
        throw new Error('The account changed. Reopen AI Photo Editor.');
      }
      const data = await response.json().catch(error => {
        if (uploading && error.name === 'AbortError') throw error;
        return {};
      });
      if (!response.ok) {
        const error = new Error(typeof data.detail === 'string' ? data.detail : 'AI Photo Editor is unavailable.');
        error.status = response.status;
        throw error;
      }
      return data;
    } catch (error) {
      if (uploading && (error.name === 'AbortError' || error.name === 'TypeError')) {
        throw new Error(error.name === 'AbortError'
          ? 'The photo upload took too long. Your photo and instructions are still selected. Try again on a stronger connection. No credits were charged.'
          : 'The photo upload was interrupted. Your photo and instructions are still selected. Tap Review credit cost to try again. No credits were charged.');
      }
      throw error;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function pendingPhotos(owner, id, active) {
    const key = 'nene_photo_pending_v1:' + owner;
    try {
      const stored = JSON.parse(localStorage.getItem(key) || '{}');
      const pending = Object.fromEntries(Object.entries(stored).filter(([, started]) => Date.now() - started < 15 * 60 * 1000));
      if (id) {
        if (active) pending[id] = Date.now();
        else delete pending[id];
        localStorage.setItem(key, JSON.stringify(pending));
      }
      return pending;
    } catch {
      return {};
    }
  }

  window.neneLoadSavedPhotos = async (container, offset = 0) => {
    if (!container) return;
    const owner = await window.neneAuthGetUserId?.();
    if (!owner) {
      container.textContent = 'Sign in to see your photos.';
      return;
    }
    if (!offset) container.textContent = 'Loading your photos…';
    try {
      const data = await request(owner, 'edits?include_expired=true&offset=' + offset);
      if (!container.isConnected || await window.neneAuthGetUserId?.() !== owner) return;
      const edits = Array.isArray(data.edits) ? data.edits : [];
      for (const edit of edits) pendingPhotos(owner, edit.id, false);
      const pending = Object.values(pendingPhotos(owner));
      if (!offset) container.replaceChildren();
      if (!offset && pending.length) {
        const recent = pending.some(started => Date.now() - started < 150000);
        container.append(node('p', recent ? 'Creating your photo edit…' : 'Waiting for an edit result. Tap Refresh to check again.', 'notice'));
        if (recent) setTimeout(() => {
          if (container.isConnected && !container.dataset.loadingOlderPhotos) window.neneLoadSavedPhotos(container);
        }, 10000);
      }
      if (!edits.length) {
        if (!pending.length) container.textContent = 'No edited photos yet.';
        return;
      }
      if (!offset) container.append(node('h2', 'Edited photos'));
      for (const edit of edits) {
        if(edit.cloud_expired===true){container.append(node('p','Online recovery ended. Find your downloaded photo in Gallery.','subtitle'));continue;}
        const url = new URL(edit.image_url);
        if (url.protocol !== 'https:') continue;
        const preview = node('button', '', 'btn');
        preview.type = 'button';
        preview.setAttribute('aria-label', 'View edited photo');
        const image = node('img');
        image.src = url.href;
        image.alt = 'Edited photo';
        image.loading = 'lazy';
        image.style.maxWidth = '100%';
        preview.append(image);
        preview.onclick = () => {
          const viewer = node('dialog', '', 'card');
          viewer.setAttribute('aria-label', 'Edited photo');
          viewer.style.cssText = 'width:min(94vw,960px);max-height:94vh;box-sizing:border-box';
          const close = node('button', 'Close photo', 'btn');
          close.type = 'button';
          close.onclick = () => viewer.close();
          const fullImage = node('img');
          fullImage.alt = 'Edited photo';
          fullImage.src = url.href;
          fullImage.style.cssText = 'display:block;width:100%;height:auto;max-height:75vh;object-fit:contain;margin-top:8px';
          const download = node('button', 'Download photo', 'btn gold');
          download.type = 'button';
          const message = node('p');
          message.setAttribute('role', 'status');
          download.onclick = async () => {
            download.disabled = true;
            message.textContent = 'Preparing download…';
            try {
              if(window.NENENormalDownload){
                await window.NENENormalDownload.normalMedia({owner,id:edit.id,kind:'photo',status:message,getUrl:async()=>{
                  const latest=await request(owner,offset?'edits?offset='+offset:'edits');
                  const exact=latest.edits?.find(item=>item.id===edit.id);
                  if(!exact?.image_url)throw Error('Refresh My Creations and retry.');
                  return exact.image_url;
                }});
                return;
              }
              const response = await fetch(url.href, {credentials: 'omit'});
              if (!response.ok) throw new Error();
              const photo = await response.blob();
              const extension = {'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png'}[photo.type];
              if (!extension || !photo.size) throw new Error();
              if (!viewer.isConnected || await window.neneAuthGetUserId?.() !== owner) return;
              const fileUrl = URL.createObjectURL(photo);
              const link = node('a');
              link.href = fileUrl;
              link.download = 'NENE-AI-' + edit.id + '.' + extension;
              viewer.append(link);
              try {
                link.click();
              } finally {
                link.remove();
                setTimeout(() => URL.revokeObjectURL(fileUrl), 60000);
              }
              message.textContent = 'Download started. Look in Downloads on your phone.';
            } catch {
              message.textContent = 'Could not download this photo. Close it, refresh My Creations, and try again.';
            } finally {
              download.disabled = false;
            }
          };
          viewer.append(close, download, message, fullImage);
          viewer.onclose = () => { viewer.remove(); preview.focus(); };
          container.append(viewer);
          viewer.showModal();
          void window.NENENormalDownload?.restoreStatus({owner,id:edit.id,kind:'photo',status:message});
        };
        const remove = node('button', 'Delete photo', 'btn');
        remove.type = 'button';
        remove.onclick = async () => {
          if (!window.confirm('Delete this edited photo from My Creations?')) return;
          remove.disabled = true;
          try {
            await request(owner, 'edits/' + edit.id, {method:'DELETE'});
            if (container.isConnected) await window.neneLoadSavedPhotos(container);
          } catch (error) { remove.disabled = false; window.alert(error.message); }
        };
        container.append(preview, remove);
      }
      if (Number.isInteger(data.next_offset) && data.next_offset > offset) {
        const more = node('button', 'Load older photos', 'btn');
        more.type = 'button';
        more.onclick = () => {
          container.dataset.loadingOlderPhotos = 'true';
          more.remove();
          void window.neneLoadSavedPhotos(container, data.next_offset);
        };
        container.append(more);
      }
    } catch {
      if (container.isConnected) container.textContent = 'Photos could not load. Tap Refresh to try again.';
    }
  };

  window.neneOpenMediaEditing = () => {
    const root = node('main', '', 'list');
    const header = node('div', '', 'toolhead');
    const back = node('button', '‹', 'back');
    back.setAttribute('aria-label', 'Back to Create');
    back.onclick = () => window.renderCreateHub();
    header.append(back, node('h1', 'Video or Picture Editing'));
    const aiVideo = node('button', 'Edit video with AI', 'btn gold');
    aiVideo.onclick = () => window.neneOpenAiVideoEdit?.();
    const video = node('button', 'Manual video editor', 'btn');
    video.onclick = () => window.neneOpenVideoEditor();
    const picture = node('button', 'Edit a picture', 'btn');
    picture.onclick = () => window.neneOpenPhotoDesign();
    root.append(header, aiVideo, video, picture);
    window.setNav('create');
    document.getElementById('screen').replaceChildren(root);
    window.NENEMovieStudio?.attach(root);
  };

  window.neneOpenPhotoDesign = async () => {
    const screen = document.getElementById('screen');
    const root = node('main');
    const head = node('div', '', 'toolhead');
    const back = node('button', '‹', 'back');
    back.setAttribute('aria-label', 'Back to Create');
    back.onclick = () => window.renderCreateHub();
    head.append(back, node('h1', 'AI Photo Editor'));
    const status = node('p', 'Checking availability…', 'notice');
    status.setAttribute('role', 'status');
    root.append(head, status);
    window.setNav('create');
    screen.replaceChildren(root);
    const owner = await window.neneAuthGetUserId?.();
    if (!owner) {
      status.textContent = 'Sign in to use AI Photo Editor.';
      const signIn = node('button', 'Sign in', 'btn gold');
      signIn.onclick = () => window.neneOpenAuth?.();
      root.append(signIn);
      return;
    }

    let availability;
    try {
      availability = await request(owner, 'availability');
    } catch {
      status.textContent = 'AI Photo Editor is unavailable right now.';
      return;
    }
    if (!root.isConnected) return;
    if (!availability.available) {
      status.textContent = 'AI Photo Editor is unavailable right now.';
      return;
    }

    const form = node('form', '', 'list');
    const fileLabel = node('label', 'Choose one photo or combine up to six', 'block');
    const file = node('input');
    file.type = 'file';
    file.accept = [...formats].join(',');
    file.required = true;
    file.multiple = true;
    fileLabel.append(file);
    const promptLabel = node('label', 'Describe what to change', 'block');
    const prompt = node('textarea');
    prompt.required = true;
    prompt.maxLength = 2000;
    prompt.placeholder = 'Describe anything you want to change in your picture.';
    promptLabel.append(prompt);
    const original = node('img');
    original.alt = 'Original photo';
    original.hidden = true;
    original.style.maxWidth = '100%';
    const button = node('button', 'Review credit cost', 'btn gold');
    button.type = 'submit';
    const creations = node('button', 'Go to My Creations', 'btn');
    creations.type = 'button';
    creations.hidden = true;
    creations.onclick = () => window.renderCreations('photos');
    form.append(fileLabel, promptLabel, button, status);
    window.NENEPromptAssist?.mount(prompt,{kind:'edit',canEdit:()=>!busy});
    root.append(form, creations, original);

    let quote;
    let objectUrl;
    let busy = false;
    status.textContent = 'Choose a PNG, JPEG, or WebP photo up to 7 MB. Describe anything you want to change in your picture. Add or remove objects, enhance details, change backgrounds, restore photos, or completely transform the scene.';

    function reset() {
      if (!creations.hidden) status.textContent = '';
      creations.hidden = true;
      quote = undefined;
      button.textContent = 'Review credit cost';
    }

    function clearPreview() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = undefined;
      original.removeAttribute('src');
      original.hidden = true;
    }

    const observer = new MutationObserver(() => {
      if (!root.isConnected) {
        observer.disconnect();
        clearPreview();
      }
    });
    observer.observe(screen, { childList: true });
    let selection = 0;
    let preparedPhoto;
    file.onchange = async () => {
      const version = ++selection;
      reset();
      clearPreview();
      preparedPhoto = undefined;
      const photos = Array.from(file.files);
      if (!photos.length) return;
      try {
        if (photos.length > 6 || photos.some(photo => !formats.has(photo.type) || !photo.size || photo.size > limit)) {
          throw Error('Choose up to six PNG, JPEG or WebP photos, each under 7 MB.');
        }
        let photo = photos[0];
        if (photos.length > 1) {
          status.textContent = 'Combining your photos…';
          const canvas = document.createElement('canvas');
          const columns = Math.ceil(Math.sqrt(photos.length));
          const rows = Math.ceil(photos.length / columns);
          canvas.width = 1536;
          canvas.height = Math.round(canvas.width * rows / columns);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          for (const [i, source] of photos.entries()) {
            if (version !== selection || !root.isConnected) return;
            const url = URL.createObjectURL(source);
            try {
              const image = new Image();
              image.src = url;
              await image.decode();
              const row = Math.floor(i / columns);
              const width = canvas.width / Math.min(columns, photos.length - row * columns);
              const height = canvas.height / rows;
              const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
              const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
              ctx.drawImage(image, i % columns * width + (width-w)/2, row * height + (height-h)/2, w, h);
            } finally { URL.revokeObjectURL(url); }
          }
          const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92));
          if (!blob || blob.size > limit) throw Error('Could not prepare this picture. Try smaller photos.');
          photo = new File([blob], 'combined-photos.jpg', {type: blob.type});
        }
        if (version !== selection || !root.isConnected) return;
        preparedPhoto = photo;
        objectUrl = URL.createObjectURL(photo);
        original.src = objectUrl;
        original.alt = photos.length > 1 ? 'Combined photos preview' : 'Original photo';
        original.hidden = false;
        status.textContent = photos.length > 1 ? 'Photos combined. Describe how the finished picture should look.' : '';
      } catch (error) {
        if (version === selection) status.textContent = error.message;
      }
    };
    prompt.oninput = reset;

    form.onsubmit = async event => {
      event.preventDefault();
      if (busy) return;
      const photo = file.files.length === 1 ? file.files[0] : preparedPhoto;
      const direction = prompt.value.trim();
      if (!photo || !formats.has(photo.type) || !photo.size || photo.size > limit || !direction) {
        status.textContent = 'Choose a supported photo up to 7 MB and describe the edit.';
        return;
      }
      busy = file.disabled = prompt.disabled = button.disabled = true;
      try {
        if (!quote) {
          button.textContent = 'Checking price…';
          status.textContent = 'Preparing your photo for upload…';
          const upload = await photoForUpload(photo);
          if (!root.isConnected) return;
          const body = new FormData();
          body.append('image', upload);
          body.append('prompt', direction);
          status.textContent = 'Uploading your photo and checking the price…';
          const reviewed = await request(owner, 'quote', { method: 'POST', body });
          if (!reviewed.quote_id || !Number.isFinite(Number(reviewed.credit_cost)) || Number(reviewed.credit_cost) <= 0) {
            throw new Error('A valid price could not be confirmed.');
          }
          quote = reviewed;
          button.textContent = `Edit photo · ${quote.credit_cost} credits`;
          status.textContent = `This edit costs ${quote.credit_cost} credits.`;
          return;
        }
        button.textContent = 'Creating…';
        if (window.neneCreationStatus) window.neneCreationStatus(status, 'Creating your edit. It will appear in My Creations when ready.', 'photo');
        else status.textContent = 'Creating your edit. It will appear in My Creations when ready.';
        pendingPhotos(owner, quote.quote_id, true);
        const result = await request(owner, 'edits', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quote_id: quote.quote_id }),
        });
        const url = new URL(result.image_url);
        if (!result.id || url.protocol !== 'https:') throw new Error('The edited photo is unavailable.');
        pendingPhotos(owner, quote.quote_id, false);
        if (!root.isConnected) return;
        quote = undefined;
        if (window.neneCreationReady) window.neneCreationReady(status, 'Your edited photo is ready and saved.', 'photos', owner);
        else status.textContent = 'Done. Check in My Creations for the edited photo.';
        creations.hidden = false;
      } catch (error) {
        if (quote && (error.status < 500 || error.message.includes('No credits were charged'))) {
          pendingPhotos(owner, quote.quote_id, false);
        }
        if (quote && [404, 409, 410].includes(error.status)) {
          quote = undefined;
          status.textContent = 'Your previous price is no longer valid. Review the credit cost again before confirming.';
          return;
        }
        status.textContent = quote && error instanceof TypeError
          ? 'The connection was interrupted. Check My Creations or retry this edit to recover the result.'
          : error.message;
      } finally {
        button.textContent = quote ? `Edit photo · ${quote.credit_cost} credits` : 'Review credit cost';
        busy = file.disabled = prompt.disabled = button.disabled = false;
      }
    };

  };
})();

