/* Payment UX separation, not a replacement for payment authentication. */
(() => {
  const ua = navigator.userAgent || '';
  const installedAndroid = /^android-app:\/\/com\.neneai\.app(?:\.internal)?(?:\/|$)/i.test(document.referrer || '') ||
    (/Android/i.test(ua) && /(?:;\s*wv\)|\bNeneAIAndroid\b)/i.test(ua));
  let previous = false;
  try {
    previous = sessionStorage.getItem('nene-play-payment-surface') === '1';
    if (installedAndroid) sessionStorage.setItem('nene-play-payment-surface','1');
  } catch (_) {}
  window.NENE_PLAY_PAYMENT_SURFACE = installedAndroid || previous;
  if (window.NENE_PLAY_PAYMENT_SURFACE) document.documentElement.dataset.nenePlayPayments = 'blocked';
})();
