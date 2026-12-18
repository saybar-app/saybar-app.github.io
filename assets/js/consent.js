// Google Analytics loads only after the visitor allows it, and never on a local preview.
// A browser that sends Global Privacy Control has already said no, so it isn't asked.
const KEY = 'saybar-analytics';
const TAG = 'GTM-5J7P56GJ';

function stored() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function remember(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* the banner will simply ask again */ }
}

function load() {
  if (window.gtag || location.hostname !== 'saybar.app') return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtm.js?id=${TAG}`;
  document.head.append(tag);
}

export function setupConsent() {
  const banner = document.querySelector('.consent');
  const show = () => {
    banner.hidden = false;
    document.body.classList.add('consent-showing');
  };
  const hide = () => {
    banner.hidden = true;
    document.body.classList.remove('consent-showing');
  };

  banner.addEventListener('click', event => {
    const choice = event.target.closest('[data-consent]')?.dataset.consent;
    if (!choice) return;
    remember(choice);
    hide();
    if (choice === 'allow') load();
    else window.gtag?.('consent', 'update', { analytics_storage: 'denied' });
  });
  document.querySelector('.consent-open')?.addEventListener('click', show);

  const choice = stored();
  if (choice === 'allow') load();
  else if (!choice && !navigator.globalPrivacyControl) setTimeout(show, 1600);
}
