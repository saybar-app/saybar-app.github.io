// The page's notes, shared by the capture demo, the toasts, the list and the graph.
import { NOTES, CATEGORIES, SLOT_COLOURS, CONFIRMED_LINKS } from './data.js?v=10';
import { Brain, reason } from './brain.js?v=10';

const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function dateFor(daysAgo, time) {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hours, minutes, 0, 0);
  // A note from "later today" can't exist yet, so early in the morning it belongs to yesterday.
  if (date.getTime() > Date.now()) date.setDate(date.getDate() - 1);
  return date;
}

class Store {
  constructor() {
    this.notes = NOTES.map(n => ({ ...n, createdAt: dateFor(n.daysAgo, n.time), sorted: true }));
    this.deleted = [];
    this.categories = CATEGORIES.map(c => ({ name: c.name, colour: SLOT_COLOURS[c.slot] }));
    this.confirmed = new Set(CONFIRMED_LINKS.map(([a, b]) => pairKey(a, b)));
    this.brain = new Brain(this.notes);
    this.listeners = new Map();
    this.made = 0;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
  }

  emit(event, payload) {
    for (const fn of this.listeners.get(event) || []) fn(payload);
  }

  colour(name) {
    return this.categories.find(c => c.name === name)?.colour || null;
  }

  byId(id) {
    return this.notes.find(n => n.id === id) || this.deleted.find(n => n.id === id) || null;
  }

  live() {
    return [...this.notes].sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Saves a note at once, as the app does, then sorts it a moment later. */
  add(text, source) {
    const note = { id: `u${++this.made}`, text, source, category: null, createdAt: new Date(), sorted: false, fresh: true };
    this.notes.push(note);
    this.brain.recount();
    this.emit('add', note);
    setTimeout(() => {
      if (!this.notes.includes(note) || note.userSet) return;
      note.category = this.brain.categorise(text, this.categories.map(c => c.name));
      note.sorted = true;
      this.emit('sorted', note);
    }, 950 + Math.random() * 350);
    return note;
  }

  refile(note, category) {
    note.category = category;
    note.sorted = true;
    note.userSet = true;
    this.emit('change', note);
  }

  /** Undo on the toast deletes the note outright. */
  undo(note) {
    this.notes = this.notes.filter(n => n !== note);
    this.brain = new Brain(this.notes);
    this.emit('remove', note);
  }

  /** Delete in the Notes window moves it to Recently Deleted. */
  trash(note) {
    this.notes = this.notes.filter(n => n !== note);
    this.deleted.unshift(note);
    this.brain = new Brain(this.notes);
    this.emit('remove', note);
  }

  /** Related notes with their reason: links the person made first, then suggestions. */
  related(note, limit = 5) {
    const out = [];
    for (const other of this.notes) {
      if (other.id !== note.id && this.confirmed.has(pairKey(note.id, other.id))) {
        out.push({ note: other, reason: 'Linked by you', mine: true });
      }
    }
    for (const r of this.brain.related(note, limit)) {
      if (!out.some(o => o.note === r.note)) out.push({ note: r.note, reason: reason(r.words), mine: false });
    }
    return out.slice(0, limit);
  }

  /** The toast names a related note only when it sits in another category. */
  toastRelated(note) {
    return this.related(note).find(r => r.note.category && r.note.category !== note.category) || null;
  }

  isConfirmed(a, b) {
    return this.confirmed.has(pairKey(a.id, b.id));
  }
}

export const store = new Store();
