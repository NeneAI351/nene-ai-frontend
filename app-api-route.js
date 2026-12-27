/* Main app only: two HTTPS addresses for the same production API.
 * Existing pages, authentication storage, and paid submissions are unchanged. */
(() => {
  'use strict';
  const primary = 'https://api.neneai.app';
  const backup = 'https://nene-ai.onrender.com';
  const config = window.NENE_DIRECTOR_CONFIG;
  if (config?.backendUrl !== backup || typeof window.fetch !== 'function') return;
  const nativeFetch = window.fetch.bind(window);
  const recoverableReads = new Set([
    '/api/account/agreement', '/api/wallet/paid', '/api/account/profile',
    '/api/generation-availability'
  ]);
  const transientStatuses = new Set([502,503,504]);
  let selected = primary;
  window.NENE_DIRECTOR_CONFIG = Object.freeze({
    ...config, get backendUrl() { return selected; }
  });

  // Bound the initial connection attempt for these startup reads, not the
  // actual generation/download request or user-initiated writes.
  async function firstRead(url, init) {
    const parent = init?.signal;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (parent?.aborted) cancel();
    else parent?.addEventListener('abort', cancel, {once:true});
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 5000);
    try {
      return {response:await nativeFetch(url, {...init, signal:controller.signal})};
    } catch (error) {
      return {error, retryable:!parent?.aborted && (timedOut || error?.name === 'TypeError')};
    } finally {
      clearTimeout(timer);
      parent?.removeEventListener('abort', cancel);
    }
  }
  async function read(url, init) {
    const initial = url.origin;
    const alternate = initial === primary ? backup : primary;
    const first = await firstRead(url.href, init);
    if (init?.signal?.aborted) {
      if (first.error) throw first.error;
      throw new DOMException('The operation was aborted.', 'AbortError');
    }
    if (first.response && !transientStatuses.has(first.response.status)) return first.response;
    if (first.error && !first.retryable) throw first.error;
    // Only the explicitly listed read-only endpoints may be retried.
    // Both addresses point to the same production service; auth headers are
    // preserved verbatim. A 401/403 never triggers a retry or bypass.
    const secondUrl = new URL(url.pathname + url.search, alternate);
    const second = await nativeFetch(secondUrl.href, init);
    if (second.ok && selected === initial) selected = alternate;
    return second;
  }

  window.fetch = function(input, init) {
    // Preserve every non-API request, Request object and non-GET call exactly.
    // Never retry a write or change a submitted job's idempotency semantics.
    if ((typeof input !== 'string' && !(input instanceof URL)) ||
        (init?.method || 'GET').toUpperCase() !== 'GET' || init?.body != null)
      return nativeFetch(input, init);
    let url;
    try { url = new URL(input, window.location.href); } catch (_) { return nativeFetch(input, init); }
    if (![primary,backup].includes(url.origin) || url.username || url.password ||
        !recoverableReads.has(url.pathname)) return nativeFetch(input, init);
    if (init?.signal?.aborted) return nativeFetch(input, init);
    return read(url, init);
  };
})();
