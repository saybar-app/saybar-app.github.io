import { store } from './store.js?v=10';
import { sound } from './sound.js?v=10';
import { setupToasts } from './toast.js?v=10';
import { setupCapture } from './capture.js?v=10';
import { setupNotesWindow } from './notes-window.js?v=10';
import { setupConsent } from './consent.js?v=10';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

const announcer = $('#announcer');
const announce = text => { announcer.textContent = ''; requestAnimationFrame(() => { announcer.textContent = text; }); };
const scrollToSection = id => document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });

const notesWindow = setupNotesWindow({ store, sound, reduced });
const toasts = setupToasts({ store, sound, openNote: id => notesWindow.open(id) });
setupCapture({
  store, sound, toasts, announce, reduced,
  openNotes: () => scrollToSection('notes'),
  openDownload: () => scrollToSection('download'),
});

setupConsent();

// ---------- Why: the paragraph lights up word by word as it passes through the screen ----------
const lit = $('[data-lit]');
if (lit) {
  const spans = lit.textContent.trim().split(/\s+/).map(word => {
    const span = document.createElement('span');
    span.className = 'w';
    span.textContent = word;
    return span;
  });
  lit.textContent = '';
  spans.forEach((span, i) => { if (i) lit.append(' '); lit.append(span); });
  if (reduced) spans.forEach(span => span.classList.add('on'));
  else {
    let pending = false;
    const light = () => {
      pending = false;
      const box = lit.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, (innerHeight * 0.82 - box.top) / (box.height + innerHeight * 0.3)));
      const count = Math.round(progress * spans.length);
      spans.forEach((span, i) => span.classList.toggle('on', i < count));
    };
    addEventListener('scroll', () => { if (!pending) { pending = true; requestAnimationFrame(light); } }, { passive: true });
    light();
  }
}

// ---------- Things fade up into place as they arrive ----------
const revealer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('in');
    revealer.unobserve(entry.target);
  }
}, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
for (const group of $$('section')) {
  group.querySelectorAll('[data-reveal]').forEach((el, i) => {
    if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', `${Math.min(i, 5) * 0.07}s`);
    revealer.observe(el);
  });
}

// ---------- The story: the sticky picture follows the step in view ----------
const visual = $('.story-visual');
const steps = $$('.step');
const words = $$('.sv-words span');
let wordLoop = 0;
function playWords() {
  clearInterval(wordLoop);
  words.forEach(w => w.classList.remove('on'));
  let i = 0;
  wordLoop = setInterval(() => {
    if (i < words.length) words[i++].classList.add('on');
    else if (i++ > words.length + 6) { words.forEach(w => w.classList.remove('on')); i = 0; }
  }, 240);
}
function setStep(n) {
  if (visual.dataset.step === String(n)) return;
  visual.dataset.step = String(n);
  steps.forEach(step => step.classList.toggle('active', step.dataset.step === String(n)));
  if (n === 1 && !reduced) playWords();
  else { clearInterval(wordLoop); words.forEach(w => w.classList.add('on')); }
}
const stepWatcher = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) setStep(Number(entry.target.dataset.step));
}, { rootMargin: '-45% 0px -45% 0px' });
steps.forEach(step => stepWatcher.observe(step));
setStep(1);

// ---------- Menu bar: a clock, and sounds on or off ----------
const clock = $('.clock');
function tick() {
  const now = new Date();
  const day = now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  clock.textContent = `${day}  ${now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
tick();
setInterval(tick, 15000);

const soundButton = $('.sound-toggle');
function showSound() {
  soundButton.setAttribute('aria-pressed', String(sound.enabled));
  soundButton.setAttribute('aria-label', sound.enabled ? 'Sounds on' : 'Sounds off');
  soundButton.querySelector('use').setAttribute('href', sound.enabled ? '#i-sound' : '#i-mute');
}
soundButton.addEventListener('click', () => { sound.set(!sound.enabled); showSound(); if (sound.enabled) sound.play('NoteSaved', 0.35); });
showSound();

// ---------- Hero: the floating notes lean a little with the pointer ----------
const hero = $('.hero');
const floats = $$('.float');
if (!reduced && matchMedia('(pointer: fine)').matches) {
  let pending = 0;
  hero.addEventListener('pointermove', event => {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const x = event.clientX / innerWidth - 0.5;
      const y = event.clientY / innerHeight - 0.5;
      hero.style.setProperty('--mx', `${event.clientX}px`);
      hero.style.setProperty('--my', `${event.clientY - hero.getBoundingClientRect().top}px`);
      for (const el of floats) {
        const depth = Number(el.dataset.depth);
        el.style.setProperty('--px', `${(-x * 26 * depth).toFixed(1)}px`);
        el.style.setProperty('--py', `${(-y * 18 * depth).toFixed(1)}px`);
      }
    });
  });
}

// ---------- Details ----------
const hint = $('.mini-hint');
$$('.seg [data-mode]').forEach(button => button.addEventListener('click', () => {
  $$('.seg [data-mode]').forEach(b => b.setAttribute('aria-checked', String(b === button)));
  hint.textContent = hint.dataset[button.dataset.mode];
}));

const keyboard = new Map($$('.keyboard [data-key]').map(kbd => [kbd.dataset.key.toLowerCase(), kbd]));
const light = (event, on) => keyboard.get(event.key.toLowerCase())?.classList.toggle('lit', on);
addEventListener('keydown', event => light(event, true));
addEventListener('keyup', event => light(event, false));
addEventListener('blur', () => keyboard.forEach(kbd => kbd.classList.remove('lit')));

$('.tile-field').addEventListener('submit', event => {
  event.preventDefault();
  const input = event.currentTarget.querySelector('input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  const note = store.add(text, 'typed');
  sound.play('NoteSaved', 0.5);
  toasts.show(note);
});

// ---------- Download: the newest disk image and version come from the update feed ----------
let latestVersion = '';

// A download counts in Analytics (by country) for visitors who allowed it; GitHub counts every one.
$$('.download-link').forEach(link => link.addEventListener('click', () => {
  window.gtag?.('event', 'download', {
    app_version: latestVersion || 'unknown',
    link_location: link.closest('.menubar') ? 'menu bar' : 'download section',
  });
}));

fetch('appcast.xml', { cache: 'no-store' })
  .then(response => (response.ok ? response.text() : Promise.reject()))
  .then(text => {
    const sparkle = 'http://www.andymatuschak.org/xml-namespaces/sparkle';
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    let newest = null;
    let newestBuild = -1;
    for (const item of doc.getElementsByTagName('item')) {
      const enclosure = item.getElementsByTagName('enclosure')[0];
      if (!enclosure) continue;
      const build = parseInt(item.getElementsByTagNameNS(sparkle, 'version')[0]?.textContent || enclosure.getAttributeNS(sparkle, 'version'), 10) || 0;
      if (build > newestBuild) { newestBuild = build; newest = item; }
    }
    if (!newest) return;
    const url = newest.getElementsByTagName('enclosure')[0].getAttribute('url') || '';
    if (!url.startsWith('https://github.com/saybar-app/saybar/releases/download/')) return;
    $$('.download-link').forEach(link => { link.href = url; });
    const version = newest.getElementsByTagNameNS(sparkle, 'shortVersionString')[0]?.textContent;
    if (version) {
      latestVersion = version;
      $$('.version').forEach(el => { el.textContent = `Version ${version}, free`; });
    }
  })
  .catch(() => {});
