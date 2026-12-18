// A working copy of the Notes window: sidebar, search, cards by day, the detail card, and the
// List / Graph switch. It shows whatever the store holds, including notes made on this page.
import { Graph } from './graph.js?v=10';

const fold = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function dayLabel(date) {
  const start = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(date)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
const timeLabel = date => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function whenLabel(date) {
  const day = dayLabel(date);
  return day === 'Today' || day === 'Yesterday' ? `${day.toLowerCase()} at ${timeLabel(date)}` : `on ${day} at ${timeLabel(date)}`;
}

export function setupNotesWindow({ store, sound, reduced }) {
  const win = document.querySelector('.win');
  const side = win.querySelector('.side-list');
  const chipRow = win.querySelector('.win-chips');
  const list = win.querySelector('.win-list');
  const detail = win.querySelector('.detail');
  const search = win.querySelector('.search input');
  const tabs = [...win.querySelectorAll('.switch [data-view]')];
  const suggestions = win.querySelector('.suggestions');
  const canvas = win.querySelector('.win-graph canvas');
  const blooms = [...win.querySelectorAll('.wb')];

  let filter = 'all';
  let query = '';
  let openId = null;
  let graph = null;

  const matches = note => fold(query).split(/\s+/).filter(Boolean).every(word => fold(note.text).includes(word));

  function visible() {
    if (query) return store.live().filter(matches);
    if (filter === 'deleted') return store.deleted;
    if (filter === 'inbox') return store.live().filter(n => n.sorted && !n.category);
    if (filter === 'all') return store.live();
    return store.live().filter(n => n.category === filter);
  }

  function title() {
    if (query) return 'Search';
    if (filter === 'all') return 'All Notes';
    if (filter === 'inbox') return 'Inbox';
    if (filter === 'deleted') return 'Recently Deleted';
    return filter;
  }

  function renderSide() {
    const live = store.live();
    const rows = [
      { key: 'all', label: 'All Notes', icon: 'i-stack', count: live.length },
      { key: 'inbox', label: 'Inbox', icon: 'i-inbox', count: live.filter(n => n.sorted && !n.category).length },
      { label: 'Categories' },
      ...store.categories.map(c => ({ key: c.name, label: c.name, colour: c.colour, count: live.filter(n => n.category === c.name).length })),
      { gap: true },
      { key: 'deleted', label: 'Recently Deleted', icon: 'i-trash', count: store.deleted.length },
    ];
    side.innerHTML = rows.map(row => {
      if (row.gap) return '<div class="side-gap"></div>';
      if (!row.key) return `<p class="side-label">${row.label}</p>`;
      const lead = row.colour ? `<span class="bead" style="--c:${row.colour}"></span>` : `<svg><use href="#${row.icon}"/></svg>`;
      const style = row.colour ? ` style="--c:${row.colour}"` : '';
      return `<button class="side-row" type="button" data-filter="${escape(row.key)}" aria-current="${!query && filter === row.key}"${style}>${lead}<span>${escape(row.label)}</span><span class="count">${row.count}</span></button>`;
    }).join('');
    chipRow.innerHTML = rows.filter(r => r.key && r.key !== 'deleted').map(row =>
      `<button type="button" data-filter="${escape(row.key)}" aria-current="${!query && filter === row.key}"${row.colour ? ` style="--c:${row.colour}"` : ''}>${row.colour ? '<i></i>' : ''}${escape(row.label)}</button>`).join('');
  }

  function highlight(text) {
    let html = escape(text);
    if (!query) return html;
    for (const word of query.split(/\s+/).filter(Boolean)) {
      const pattern = new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
      html = html.replace(pattern, '<mark>$1</mark>');
    }
    return html;
  }

  function cardHTML(note, arriving) {
    const colour = note.category ? store.colour(note.category) : null;
    const tag = note.category ? `<span class="tag" style="--c:${colour}">${escape(note.category)}</span>` : '';
    return `<button class="card${arriving ? ' arrive' : ''}" type="button" data-id="${note.id}" aria-current="${openId === note.id}"${colour ? ` style="--c:${colour}"` : ''}>
      <p>${highlight(note.text)}</p>
      <span class="meta"><svg aria-label="${note.source === 'voice' ? 'Voice' : 'Typed'}"><use href="#${note.source === 'voice' ? 'i-voice' : 'i-typed'}"/></svg>${timeLabel(note.createdAt)}${tag}</span>
    </button>`;
  }

  function renderList(arriving) {
    const notes = visible();
    let html = `<div class="list-col"><h3 class="list-title">${escape(title())}<span>${notes.length}</span></h3>`;
    if (!notes.length) {
      const message = query ? `No notes match “${escape(query)}”.` : filter === 'deleted' ? 'Nothing deleted lately.' : 'Nothing here yet.';
      html += `<div class="empty"><img src="assets/mascot-asleep.png" alt="" width="120" height="120"><p>${message}</p></div>`;
    }
    let day = null;
    for (const note of notes) {
      const label = dayLabel(note.createdAt);
      if (label !== day) { html += `<h4 class="day">${label}</h4>`; day = label; }
      html += cardHTML(note, note === arriving);
    }
    list.innerHTML = `${html}</div>`;
  }

  function tint() {
    const colour = filter !== 'all' && filter !== 'inbox' && filter !== 'deleted' ? store.colour(filter) : null;
    const defaults = ['var(--c4)', 'var(--c1)', 'var(--c2)'];
    blooms.forEach((bloom, i) => bloom.style.setProperty('--wc', colour || defaults[i]));
  }

  function render(arriving) {
    win.dataset.filter = filter;
    renderSide();
    renderList(arriving);
    tint();
    graph?.update(visible(), filter);
    if (openId && !store.byId(openId)) closeDetail();
  }

  function setFilter(next) {
    filter = next;
    query = '';
    search.value = '';
    closeDetail();
    render();
    list.scrollTop = 0;
  }

  function openDetail(id, origin) {
    const note = store.byId(id);
    if (!note) return;
    openId = id;
    const colour = note.category ? store.colour(note.category) : null;
    const related = store.notes.includes(note) ? store.related(note) : [];
    detail.innerHTML = `
      <button class="detail-close" type="button" aria-label="Close"><svg><use href="#i-close"/></svg></button>
      <h4>${escape(note.text)}</h4>
      <p class="when"><svg><use href="#${note.source === 'voice' ? 'i-voice' : 'i-typed'}"/></svg>${note.source === 'voice' ? 'Spoken' : 'Typed'} ${whenLabel(note.createdAt)}</p>
      <div class="chips">${note.category ? `<span class="tag" style="--c:${colour}">${escape(note.category)}</span>` : '<span class="tag ghost">Inbox</span>'}</div>
      <h5>Related</h5>
      ${related.length ? related.map(r => `<button class="rel" type="button" data-id="${r.note.id}"><span>${escape(r.note.text)}</span><small class="${r.mine ? 'mine' : ''}">${escape(r.reason)}${r.note.category ? ` · ${escape(r.note.category)}` : ''}</small></button>`).join('') : '<p class="none">No related notes yet.</p>'}
      ${store.notes.includes(note) ? '<button class="detail-delete" type="button">Delete</button>' : ''}`;
    if (origin) {
      const box = detail.parentElement.getBoundingClientRect();
      const from = origin.getBoundingClientRect();
      detail.style.setProperty('--ox', `${from.left + from.width / 2 - box.right + 360}px`);
      detail.style.setProperty('--oy', `${from.top - box.top}px`);
    }
    detail.hidden = false;
    detail.style.animation = 'none';
    void detail.offsetWidth;
    detail.style.animation = '';
    const column = list.querySelector('.list-col');
    if (column) {
      const width = list.clientWidth;
      column.style.setProperty('--shift', `${Math.min(0, width - 396 - (width + column.offsetWidth) / 2)}px`);
    }
    win.classList.add('detail-open');
    list.querySelectorAll('.card').forEach(card => card.setAttribute('aria-current', String(card.dataset.id === id)));
    graph?.select(id);
  }

  function closeDetail() {
    if (!openId) return;
    openId = null;
    detail.hidden = true;
    win.classList.remove('detail-open');
    list.querySelectorAll('.card[aria-current="true"]').forEach(card => card.setAttribute('aria-current', 'false'));
    graph?.select(null);
  }

  function setView(view) {
    win.dataset.view = view;
    tabs.forEach(tab => tab.setAttribute('aria-selected', String(tab.dataset.view === view)));
    if (view === 'graph') {
      if (!graph) {
        graph = new Graph(canvas, {
          store, sound, reduced,
          card: win.querySelector('.graph-card'),
          onNote: id => (id ? openDetail(id) : closeDetail()),
          onHub: name => setFilter(name === filter ? 'all' : name),
        });
      }
      graph.update(visible(), filter);
      graph.setActive(true);
      if (openId) graph.select(openId);
    } else {
      graph?.setActive(false);
    }
  }

  // ---- Events ----
  win.addEventListener('click', event => {
    const row = event.target.closest('.side-row, .win-chips [data-filter]');
    if (row) { setFilter(row.dataset.filter); return; }
    const card = event.target.closest('.card');
    if (card) { openId === card.dataset.id ? closeDetail() : openDetail(card.dataset.id, card); return; }
    const rel = event.target.closest('.rel');
    if (rel) {
      const note = store.byId(rel.dataset.id);
      if (note && filter !== 'all' && note.category !== filter) setFilter('all');
      openDetail(rel.dataset.id);
      list.querySelector(`.card[data-id="${rel.dataset.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    if (event.target.closest('.detail-close')) { closeDetail(); return; }
    if (event.target.closest('.detail-delete')) {
      const note = store.byId(openId);
      closeDetail();
      store.trash(note);
      return;
    }
    if (event.target.closest('.win-list') && !event.target.closest('.card')) closeDetail();
  });
  tabs.forEach(tab => tab.addEventListener('click', () => setView(tab.dataset.view)));
  suggestions.addEventListener('click', () => {
    const on = suggestions.getAttribute('aria-pressed') !== 'true';
    suggestions.setAttribute('aria-pressed', String(on));
    graph?.showAllSuggestions(on);
  });
  search.addEventListener('input', () => {
    query = search.value.trim();
    closeDetail();
    render();
  });
  win.addEventListener('keydown', event => {
    if (event.key === 'Escape' && openId) { event.stopPropagation(); closeDetail(); }
  });

  store.on('add', note => { render(note); graph?.arrive(note); });
  store.on('sorted', note => {
    render();
    const card = list.querySelector(`.card[data-id="${note.id}"]`);
    if (card && note.category) card.classList.add('arrive');
  });
  store.on('change', () => { render(); if (openId) openDetail(openId); });
  store.on('remove', () => render());

  render();

  return {
    open(id) {
      const note = store.byId(id);
      if (!note) return;
      if (filter !== 'all' || query) setFilter('all');
      setView('list');
      win.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      setTimeout(() => {
        const card = list.querySelector(`.card[data-id="${id}"]`);
        card?.scrollIntoView({ block: 'nearest' });
        openDetail(id, card);
      }, reduced ? 0 : 450);
    },
  };
}
