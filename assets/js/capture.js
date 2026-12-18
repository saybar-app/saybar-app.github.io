// The hold-to-talk demo: the pill grows out of the menu-bar bubble, the waveform moves and the
// words land one by one, then the note is saved and the toast appears. Nothing is recorded;
// the "speech" is one of the lines in data.js.
import { VOICE_LINES } from './data.js?v=10';

const MIN_HOLD = 400;          // shorter holds are discarded, as in the app
const TAP_PAUSE = 1700;        // tap mode saves after a pause

export function setupCapture({ store, sound, toasts, announce, reduced, openNotes, openDownload }) {
  const pill = document.querySelector('.pill');
  const track = pill.querySelector('.pill-track');
  const hint = pill.querySelector('.pill-hint');
  const bars = [...pill.querySelectorAll('.wave i')];
  const status = document.querySelector('.status-item');
  const menu = document.querySelector('.status-menu');
  const keys = document.querySelector('.keys');
  const feedback = document.querySelector('.try-feedback');
  const typed = document.querySelector('.typed');
  const typedInput = typed.querySelector('textarea');

  let state = 'idle';
  let mode = 'hold';
  let line = 0;
  let words = [];
  let shown = 0;
  let startedAt = 0;
  let speaking = false;
  let wordTimer = 0;
  let pauseTimer = 0;
  let frame = 0;
  let spaceHeld = false;
  // Plain Space starts a note only while the hero is on screen; elsewhere it scrolls as usual.
  // The app's own ⌃⌥Space works anywhere on the page.
  let heroInView = true;
  new IntersectionObserver(([entry]) => { heroInView = entry.isIntersecting; }, { threshold: 0.35 }).observe(document.querySelector('.hero'));

  function offsetToIcon() {
    const icon = status.getBoundingClientRect();
    const box = pill.getBoundingClientRect();
    return [icon.left + icon.width / 2 - (box.left + box.width / 2), icon.top + icon.height / 2 - (box.top + box.height / 2)];
  }

  function place() {
    const icon = status.getBoundingClientRect();
    const width = pill.offsetWidth;
    const left = Math.max(12, Math.min(icon.left + icon.width / 2 - width / 2, innerWidth - width - 12));
    pill.style.left = `${left}px`;
  }

  function openPill() {
    place();
    pill.classList.add('open');
    const [dx, dy] = offsetToIcon();
    pill.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(0.06)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }],
      { duration: reduced ? 1 : 420, easing: 'cubic-bezier(0.3, 1.25, 0.5, 1)' },
    );
  }

  function closePill(after) {
    const [dx, dy] = offsetToIcon();
    const animation = pill.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(0.06)`, opacity: 0 }],
      { duration: reduced ? 1 : 240, easing: 'cubic-bezier(0.5, 0, 0.9, 0.4)', fill: 'forwards' },
    );
    animation.onfinish = () => {
      pill.classList.remove('open');
      animation.cancel();
      after?.();
    };
  }

  function wave(time) {
    if (state === 'idle') return;
    bars.forEach((bar, i) => {
      const level = speaking
        ? 0.3 + 0.7 * Math.abs(Math.sin(time / 110 + i * 1.7) * Math.sin(time / 290 + i * 0.6))
        : 0.06 + 0.05 * (1 + Math.sin(time / 240 + i));
      bar.style.height = `${(3 + level * 19).toFixed(1)}px`;
    });
    frame = requestAnimationFrame(wave);
  }

  function addWord() {
    track.lastElementChild?.classList.remove('guess');
    const span = document.createElement('span');
    span.className = 'guess';
    span.textContent = (shown ? ' ' : '') + words[shown];
    track.append(span);
    shown += 1;
  }

  function nextWord(delay) {
    wordTimer = setTimeout(() => {
      if (state !== 'listening') return;
      if (shown < words.length) {
        speaking = true;
        addWord();
        const comma = /[,.]$/.test(words[shown - 1]) ? 260 : 0;
        nextWord(170 + Math.random() * 120 + comma);
      } else {
        speaking = false;
        track.lastElementChild?.classList.remove('guess');
        if (mode === 'tap') pauseTimer = setTimeout(() => stop(true), TAP_PAUSE);
      }
    }, delay);
  }

  function start(newMode) {
    if (state !== 'idle') return;
    closeMenu();
    sound.warm();
    state = 'listening';
    mode = newMode;
    startedAt = performance.now();
    words = VOICE_LINES[line % VOICE_LINES.length].split(' ');
    shown = 0;
    track.textContent = '';
    hint.textContent = mode === 'hold' ? 'Release to save' : 'Pause to save';
    status.classList.add('recording');
    keys.classList.toggle('down', mode === 'hold');
    feedback.textContent = '';
    sound.play('ListeningStarted', 0.45);
    openPill();
    frame = requestAnimationFrame(wave);
    nextWord(480);
    announce('Listening');
  }

  function finish() {
    state = 'idle';
    speaking = false;
    cancelAnimationFrame(frame);
    bars.forEach(bar => { bar.style.height = '3px'; });
  }

  function stop(save) {
    if (state !== 'listening') return;
    clearTimeout(wordTimer);
    clearTimeout(pauseTimer);
    state = 'closing';
    status.classList.remove('recording');
    keys.classList.remove('down');
    const held = performance.now() - startedAt;
    const text = words.slice(0, shown).join(' ').replace(/[,]$/, '');

    if (!save) {
      sound.play('CaptureCancelled', 0.45);
      closePill(finish);
      feedback.textContent = 'Cancelled. Nothing was saved.';
      announce('Cancelled');
      return;
    }
    if (shown === 0 || held < MIN_HOLD) {
      closePill(finish);
      feedback.textContent = 'Hold a little longer, until the words appear.';
      return;
    }
    line += 1;
    closePill(() => {
      status.classList.add('blink');
      setTimeout(() => status.classList.remove('blink'), 180);
      const note = store.add(text, 'voice');
      sound.play('NoteSaved', 0.5);
      toasts.show(note);
      announce(`Saved: ${text}`);
      feedback.textContent = shown < words.length ? 'Saved what it heard so far, as the app does.' : '';
      finish();
    });
  }

  // ---- Typed notes ----
  function openTyped() {
    closeMenu();
    if (state !== 'idle') return;
    typed.hidden = false;
    typedInput.value = '';
    grow();
    typedInput.focus();
  }

  function closeTyped() {
    typed.hidden = true;
  }

  function grow() {
    typedInput.style.height = 'auto';
    typedInput.style.height = `${typedInput.scrollHeight}px`;
  }

  typedInput.addEventListener('input', grow);
  typedInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      const text = typedInput.value.trim();
      if (!text) return;
      closeTyped();
      const note = store.add(text, 'typed');
      sound.play('NoteSaved', 0.5);
      toasts.show(note);
    } else if (event.key === 'Escape') {
      closeTyped();
    }
  });
  // Clicking away closes the field only when it's empty, so nothing typed is lost.
  document.addEventListener('pointerdown', event => {
    if (!typed.hidden && !typed.contains(event.target) && !typedInput.value.trim()) closeTyped();
  });

  // ---- The status item's menu ----
  function closeMenu() {
    menu.hidden = true;
    status.setAttribute('aria-expanded', 'false');
  }

  status.addEventListener('click', () => {
    if (state === 'listening') { stop(true); return; }
    const opening = menu.hidden;
    menu.hidden = !opening;
    status.setAttribute('aria-expanded', String(opening));
    if (opening) menu.querySelector('[role="menuitem"]').focus();
  });
  menu.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    closeMenu();
    if (action === 'voice') start('tap');
    if (action === 'typed') openTyped();
    if (action === 'notes') openNotes();
    if (action === 'updates') openDownload();
  });
  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !event.target.closest('.status-wrap')) closeMenu();
  });

  // ---- Keyboard: Space anywhere that isn't for typing, or the app's own ⌃⌥Space ----
  const typing = el => el.closest?.('input, textarea, select, [contenteditable="true"]');
  const control = el => el.closest?.('button:not(.keys), a, [role="tab"], [role="menuitem"], summary');

  document.addEventListener('keydown', event => {
    const appShortcut = event.ctrlKey && event.altKey && !event.metaKey;
    if (event.code === 'Space') {
      const plain = !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
      if (appShortcut || (plain && heroInView && !typing(event.target) && !control(event.target))) {
        event.preventDefault();
        if (!event.repeat && state === 'idle') { spaceHeld = true; start('hold'); }
        return;
      }
    }
    if (appShortcut && event.code === 'KeyN') { event.preventDefault(); openTyped(); }
    if (appShortcut && event.code === 'KeyO') { event.preventDefault(); openNotes(); }
    if (event.key === 'Escape') {
      if (state === 'listening') stop(false);
      closeMenu();
    }
  });
  document.addEventListener('keyup', event => {
    if (event.code === 'Space' && spaceHeld) {
      spaceHeld = false;
      if (mode === 'hold') stop(true);
    }
  });
  addEventListener('blur', () => {
    if (spaceHeld && mode === 'hold') { spaceHeld = false; stop(true); }
  });

  // ---- The on-screen keys: press and hold ----
  keys.addEventListener('pointerdown', event => {
    event.preventDefault();
    keys.setPointerCapture(event.pointerId);
    start('hold');
  });
  const release = () => { if (state === 'listening' && mode === 'hold' && !spaceHeld) stop(true); };
  keys.addEventListener('pointerup', release);
  keys.addEventListener('pointercancel', release);
  keys.addEventListener('contextmenu', event => event.preventDefault());

  addEventListener('resize', () => { if (pill.classList.contains('open')) place(); });

  return { start, stop, openTyped };
}
