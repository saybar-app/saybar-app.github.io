// The app's own sounds. They only ever play after the visitor does something.
const KEY = 'saybar-sounds';
let enabled = true;
try { enabled = localStorage.getItem(KEY) !== 'off'; } catch { /* storage may be blocked */ }

const cache = new Map();
function load(name) {
  if (!cache.has(name)) {
    const audio = new Audio(`assets/sounds/${name}.wav`);
    audio.preload = 'auto';
    cache.set(name, audio);
  }
  return cache.get(name);
}

export const sound = {
  get enabled() { return enabled; },
  set(on) {
    enabled = on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* fine */ }
  },
  warm() {
    ['ListeningStarted', 'NoteSaved', 'CaptureCancelled', 'NoteRefiled', 'HubTick'].forEach(load);
  },
  play(name, volume = 0.5) {
    if (!enabled) return;
    const player = load(name).cloneNode();
    player.volume = volume;
    player.play().catch(() => {});
  },
};
