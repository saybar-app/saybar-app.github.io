// A small imitation of Saybar's sorting and linking, enough for the demos on this page.
// The app itself uses Apple's on-device language model and sentence embeddings; this only
// compares distinctive words, but it follows the same rules: a note that is too short or
// says nothing stays in Inbox, and a link always comes with its reason.

const STOP = new Set(`a an the and or but of to in on at for with about from by before after into onto
off over under up down out is are be was were been it its it's that this these those we we're i i'm
my our you your me us them they he she his her if what why how when where which who whether as so
too very just again also not no yes do does did done have has had will would could should can may
might must there here once each every all any some more most other such only own same than then now
next last first one two lot lots thing things stuff time week day way bit really maybe near back long
takes big good proper fresh short whole new old small little closed entirely somewhere bag bags
monday tuesday wednesday thursday friday saturday sunday january february march april june july august
september october november december today tomorrow tonight morning evening weekend`.split(/\s+/));

// Verbs that open a note ("Book the train") are actions, not topics.
const OPENERS = new Set(`book pack order change fix ask call check find look send add try start finish
remind move return water draft compare listen rewrite invite cancel buy get make need tell plan write
read pick take bring email text ring sort clean`.split(/\s+/));

// Filler that never makes a link on its own, as in the app.
const FILLER = new Set('idea ideas work plan setup list task thought note notes thing'.split(' '));

// A nudge toward each demo category, standing in for what the language model knows.
const HINTS = {
  Trip: 'edinburgh trip train flight flights hotel hotels passport pack packing station castle airport travel holiday host flat walk',
  Groceries: 'milk bread lemon lemons coffee oil rice eggs cheese pasta tomato tomatoes basil peas yoghurt food shop shopping buy filters butter',
  Ideas: 'podcast idea story photo photos series what if maybe present birthday episode',
  Home: 'home door tap kitchen garden smoke alarm plumber bin plants balcony handle heating boiler laundry hallway library',
  Work: 'invoice contract review meeting team agenda draft release notes client deadline office call onboarding copy design version',
  Reading: 'book books read reading chapter chapters essay novel article bookshop author library episode',
};

export function stem(word) {
  let w = word.toLowerCase().replace(/[’']s$/, '').replace(/[’']/g, '');
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/** Content words of a note: [{stem, spelling}], first-word verbs, stop words and filler removed. */
export function contentWords(text) {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) || [];
  const out = [];
  words.forEach((raw, index) => {
    const lower = raw.toLowerCase().replace(/[’']s$/, '');
    if (STOP.has(lower) || (index === 0 && OPENERS.has(lower))) return;
    if (lower.length < 3 && !/\d/.test(lower)) return;
    out.push({ stem: stem(lower), spelling: raw.replace(/[’']s$/, '') });
  });
  return out;
}

export class Brain {
  constructor(notes) {
    this.notes = notes;
    this.recount();
  }

  recount() {
    this.df = new Map();
    this.words = new Map();
    for (const note of this.notes) {
      const words = contentWords(note.text);
      this.words.set(note.id, words);
      for (const s of new Set(words.map(w => w.stem))) this.df.set(s, (this.df.get(s) || 0) + 1);
    }
  }

  weight(s) {
    const n = this.notes.length;
    if (FILLER.has(s)) return 0;
    return Math.log((n + 1) / ((this.df.get(s) || 0) + 1));
  }

  wordsOf(note) {
    return this.words.get(note.id) || contentWords(note.text);
  }

  /** Shared distinctive words between two notes, strongest first. */
  shared(a, b) {
    const bStems = new Set(this.wordsOf(b).map(w => w.stem));
    const seen = new Set();
    return this.wordsOf(a)
      .filter(w => bStems.has(w.stem) && !seen.has(w.stem) && seen.add(w.stem))
      .map(w => ({ ...w, weight: this.weight(w.stem) }))
      .filter(w => w.weight > 0)
      .sort((x, y) => y.weight - x.weight);
  }

  /** Suggested links for a note: other notes sharing a distinctive word, up to five. */
  related(note, limit = 5) {
    return this.notes
      .filter(other => other.id !== note.id)
      .map(other => ({ note: other, words: this.shared(note, other) }))
      .map(r => ({ ...r, score: r.words.reduce((sum, w) => sum + w.weight, 0) }))
      .filter(r => r.score >= 2)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  /** The category the app would choose, or null for Inbox. */
  categorise(text, categories) {
    const all = text.match(/[\p{L}\p{N}]+/gu) || [];
    const words = contentWords(text);
    if (all.length < 3 || words.length === 0) return null;
    const stems = new Set(words.map(w => w.stem));
    let best = null;
    let bestScore = 0;
    for (const category of categories) {
      let score = 0;
      for (const note of this.notes.filter(n => n.category === category)) {
        score += this.shared({ id: '_', text }, note).reduce((sum, w) => sum + w.weight, 0) * 0.6;
      }
      for (const hint of (HINTS[category] || '').split(' ')) if (stems.has(stem(hint))) score += 2.5;
      if (score > bestScore) { best = category; bestScore = score; }
    }
    return bestScore >= 2 ? best : null;
  }
}

/** "Both mention Edinburgh" or "Both mention lens and harbour", in the note's own spelling. */
export function reason(words) {
  const names = words.slice(0, 2).map(w => w.spelling);
  return names.length === 2 ? `Both mention ${names[0]} and ${names[1]}` : `Both mention ${names[0]}`;
}
