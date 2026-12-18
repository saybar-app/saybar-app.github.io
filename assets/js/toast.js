// Toasts at the bottom right, as in the app: the chip shimmers "Sorting" until the note is filed,
// then names its category. Click the chip to move the note; Undo deletes it; the bar drains.
const LIFE = 7000;
const MAX = 3;

export function setupToasts({ store, sound, openNote }) {
  const layer = document.querySelector('.toasts');
  const live = new Map();
  let picker = null;
  let hinted = false;

  function chipFor(el, note) {
    const chip = el.querySelector('.chip');
    const label = chip.querySelector('span');
    if (!note.sorted) return;
    chip.classList.remove('sorting');
    const colour = note.category ? store.colour(note.category) : null;
    chip.style.setProperty('--c', colour || 'transparent');
    chip.querySelector('i').style.display = colour ? '' : 'none';
    label.textContent = note.category || 'Inbox';
    chip.setAttribute('aria-label', `Filed in ${note.category || 'Inbox'}. Choose a different category`);
  }

  function relatedFor(el, note) {
    const line = el.querySelector('.toast-related');
    const related = note.sorted ? store.toastRelated(note) : null;
    line.hidden = !related;
    if (!related) return;
    line.textContent = 'Related to ';
    const link = document.createElement('a');
    link.href = '#notes';
    link.textContent = related.note.text;
    link.addEventListener('click', event => { event.preventDefault(); openNote(related.note.id); });
    line.append(link, ` in ${related.note.category}`);
  }

  function update(note) {
    const el = live.get(note.id);
    if (!el) return;
    chipFor(el, note);
    relatedFor(el, note);
    if (note.sorted && !hinted) {
      hinted = true;
      const hint = document.createElement('p');
      hint.className = 'toast-hint';
      hint.textContent = 'Not the right place? Click the chip.';
      el.querySelector('.toast-progress').before(hint);
    }
  }

  function dismiss(id) {
    const el = live.get(id);
    if (!el) return;
    live.delete(id);
    if (picker?.owner === el) closePicker();
    el.classList.add('leaving');
    el.addEventListener('animationend', () => el.remove(), { once: true });
  }

  function closePicker() {
    picker?.remove();
    picker = null;
  }

  function openPicker(el, note) {
    if (picker?.owner === el) { closePicker(); return; }
    closePicker();
    picker = document.createElement('div');
    picker.className = 'picker';
    picker.setAttribute('role', 'menu');
    picker.owner = el;
    const options = [{ name: null, label: 'Inbox' }, ...store.categories.map(c => ({ name: c.name, label: c.name, colour: c.colour }))];
    for (const option of options) {
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      item.setAttribute('aria-current', String(note.category === option.name));
      const dot = document.createElement('i');
      if (option.colour) dot.style.setProperty('--c', option.colour);
      item.append(dot, option.label);
      item.addEventListener('click', () => {
        closePicker();
        if (note.category === option.name) return;
        store.refile(note, option.name);
        sound.play('NoteRefiled', 0.5);
      });
      picker.append(item);
    }
    layer.append(picker);
    const chip = el.querySelector('.chip').getBoundingClientRect();
    const height = picker.offsetHeight;
    picker.style.left = `${Math.max(8, chip.left)}px`;
    picker.style.top = `${Math.max(48, chip.top - height - 8)}px`;
    picker.querySelector('[aria-current="true"]')?.focus() || picker.querySelector('button').focus();
  }

  function show(note) {
    while (live.size >= MAX) dismiss(live.keys().next().value);
    const el = document.createElement('div');
    el.className = 'toast';
    el.style.setProperty('--life', `${LIFE}ms`);
    el.innerHTML = `
      <div class="toast-head">
        <button class="chip sorting" type="button" aria-haspopup="menu"><i></i><span>Sorting</span></button>
        <button class="toast-undo" type="button">Undo</button>
        <button class="toast-close" type="button" aria-label="Close"><svg><use href="#i-close"/></svg></button>
      </div>
      <p class="toast-text"></p>
      <p class="toast-related" hidden></p>
      <div class="toast-progress"><span></span></div>`;
    el.querySelector('.toast-text').textContent = note.text;
    el.querySelector('.chip').addEventListener('click', () => openPicker(el, note));
    el.querySelector('.toast-undo').addEventListener('click', () => {
      sound.play('CaptureCancelled', 0.45);
      store.undo(note);
    });
    el.querySelector('.toast-close').addEventListener('click', () => dismiss(note.id));
    el.querySelector('.toast-progress span').addEventListener('animationend', () => dismiss(note.id));
    layer.append(el);
    live.set(note.id, el);
    update(note);
  }

  store.on('sorted', update);
  store.on('change', update);
  store.on('remove', note => dismiss(note.id));
  document.addEventListener('pointerdown', event => {
    if (picker && !picker.contains(event.target) && !event.target.closest('.chip')) closePicker();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closePicker(); });

  return { show };
}
