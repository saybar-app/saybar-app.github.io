// The graph view, drawn on a canvas: category hubs as glowing orbs sized by their notes, notes
// as dots pulled to their hub, spokes in the hub's colour, links the person made drawn solid and
// suggestions dashed for the note in focus. It drifts gently, as the app's does.
const TAU = Math.PI * 2;
const INK = '#F2F3F5';
const ACCENT = '#FFB84D';
const INBOX = '#8B91A3';

const rgb = hex => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const rgba = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeOut = t => 1 - Math.pow(1 - t, 3);

export class Graph {
  constructor(canvas, { store, sound, reduced, card, onNote, onHub }) {
    Object.assign(this, { canvas, store, sound, reduced, card, onNote, onHub });
    this.ctx = canvas.getContext('2d');
    this.remembered = new Map();
    this.hubs = [];
    this.notes = [];
    this.links = [];
    this.suggested = [];
    this.view = { x: 0, y: 0, k: 1 };
    this.goal = null;
    this.hover = null;
    this.selected = null;
    this.showAll = false;
    this.active = false;
    this.visible = false;
    this.sprites = new Map();
    this.sparks = [];
    this.ring = null;
    this.entrance = null;
    this.size = { w: 1, h: 1, dpr: 1 };
    this.pointers = new Map();
    this.userMoved = false;
    this.font = getComputedStyle(document.body).fontFamily;

    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.loop(); }).observe(canvas);
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e));
    canvas.addEventListener('pointerleave', () => { if (!this.pointers.size) this.setHover(null); });
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    this.resize();
  }

  // ---------- Data and layout ----------
  update(notes, filter) {
    const categories = this.store.categories.filter(c => filter === c.name || ((filter === 'all') && notes.some(n => n.category === c.name)));
    const known = new Map([...this.hubs, ...this.notes].map(n => [n.id, n]));
    const first = !this.hubs.length && !this.notes.length;

    this.hubs = categories.map((c, i) => {
      const node = known.get(`hub:${c.name}`) || { id: `hub:${c.name}`, kind: 'hub', name: c.name, colour: c.colour };
      node.count = notes.filter(n => n.category === c.name).length;
      if (node.x === undefined) this.place(node, this.remembered.get(node.id) || this.ringPosition(i, categories.length));
      return node;
    });
    const hubByName = new Map(this.hubs.map(h => [h.name, h]));

    this.notes = notes.filter(n => n.sorted || n.fresh).map((note, i) => {
      const node = known.get(note.id) || { id: note.id, kind: 'note', note };
      node.note = note;
      node.hub = note.category ? hubByName.get(note.category) || null : null;
      node.colour = node.hub ? node.hub.colour : INBOX;
      if (node.x === undefined) {
        const anchor = this.remembered.get(note.id) || (node.hub ? { x: node.hub.x + Math.cos(i * 2.4) * (24 + (i % 5) * 6), y: node.hub.y + Math.sin(i * 2.4) * (24 + (i % 5) * 6) } : { x: (Math.random() - 0.5) * 60, y: (Math.random() - 0.5) * 60 });
        this.place(node, anchor);
      }
      return node;
    });

    const byId = new Map(this.notes.map(n => [n.id, n]));
    const pairs = new Set();
    this.links = [];
    this.suggested = [];
    for (const node of this.notes) {
      for (const r of this.store.related(node.note, 3)) {
        const other = byId.get(r.note.id);
        if (!other) continue;
        const key = node.id < other.id ? `${node.id}|${other.id}` : `${other.id}|${node.id}`;
        if (pairs.has(key)) continue;
        pairs.add(key);
        (r.mine ? this.links : this.suggested).push([node, other]);
      }
    }

    this.simulate(first ? 320 : 140, first ? 1 : 0.45);
    this.fit(!first && this.visible);
    if (first) this.entrance = null;
    this.loop();
  }

  ringPosition(i, count) {
    const angle = (i / Math.max(1, count)) * TAU - Math.PI / 2;
    return { x: Math.cos(angle) * 170, y: Math.sin(angle) * 130 };
  }

  place(node, at) {
    node.x = at.x; node.y = at.y; node.vx = 0; node.vy = 0;
    node.px = at.x; node.py = at.y;
    node.phase = Math.random();
  }

  simulate(iterations, alpha) {
    const nodes = [...this.hubs, ...this.notes];
    const decay = 1 - Math.pow(0.001, 1 / iterations);
    const spring = (a, b, distance, strength, bias) => {
      let dx = b.x + b.vx - a.x - a.vx;
      let dy = b.y + b.vy - a.y - a.vy;
      const length = Math.hypot(dx, dy) || 1;
      const f = ((length - distance) / length) * alpha * strength;
      dx *= f; dy *= f;
      b.vx -= dx * bias; b.vy -= dy * bias;
      a.vx += dx * (1 - bias); a.vy += dy * (1 - bias);
    };
    for (let step = 0; step < iterations; step++) {
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let l2 = dx * dx + dy * dy;
          if (l2 > 160000) continue;
          if (l2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; l2 = 1; }
          // Hubs push each other far apart; a hub pushes notes only gently, so its own notes
          // gather all round it rather than fanning out on one side.
          const both = a.kind === 'hub' && b.kind === 'hub';
          const qa = both ? 700 : a.kind === 'hub' ? 60 : 22;
          const qb = both ? 700 : b.kind === 'hub' ? 60 : 22;
          const f = alpha / l2;
          a.vx -= dx * qb * f; a.vy -= dy * qb * f;
          b.vx += dx * qa * f; b.vy += dy * qa * f;
        }
      }
      for (const n of this.notes) {
        if (n.hub) spring(n.hub, n, 42, 0.7, 0.9);
        else { n.vx -= n.x * 0.03 * alpha; n.vy -= n.y * 0.03 * alpha; }
      }
      for (const [a, b] of this.links) spring(a, b, 80, 0.04, 0.5);
      for (const h of this.hubs) { h.vx -= h.x * 0.035 * alpha; h.vy -= h.y * 0.035 * alpha; }
      for (const n of nodes) {
        n.vx *= 0.6; n.vy *= 0.6;
        n.x += n.vx; n.y += n.vy;
      }
      alpha -= alpha * decay;
    }
    for (const n of nodes) this.remembered.set(n.id, { x: n.x, y: n.y });
  }

  fit(animated) {
    const nodes = [...this.hubs, ...this.notes];
    if (!nodes.length) return;
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - 20); maxX = Math.max(maxX, n.x + (n.kind === 'hub' ? 90 : 20));
      minY = Math.min(minY, n.y - 20); maxY = Math.max(maxY, n.y + 20);
    }
    const { w, h } = this.size;
    const k = clamp(Math.min(w / (maxX - minX + 48), (h - 56) / (maxY - minY + 48)), 0.5, 2.4);
    const goal = { x: -(minX + maxX) / 2, y: -(minY + maxY) / 2 + 6, k };
    if (animated && !this.reduced) this.goal = goal;
    else { this.view = goal; this.goal = null; }
    this.userMoved = false;
  }

  // ---------- State from outside ----------
  setActive(on) {
    this.active = on;
    if (on && !this.entrance) this.entrance = performance.now();
    this.loop();
  }

  select(id) {
    this.selected = id ? this.notes.find(n => n.id === id) || null : null;
    if (this.selected) this.ring = { node: this.selected, t: performance.now() };
    this.loop();
  }

  showAllSuggestions(on) {
    this.showAll = on;
    this.loop();
  }

  arrive(note) {
    this.sparks.push({ id: note.id, t: performance.now() });
    this.loop();
  }

  // ---------- Pointer ----------
  toScreen(x, y) {
    const { w, h } = this.size;
    return [w / 2 + (x + this.view.x) * this.view.k, h / 2 + (y + this.view.y) * this.view.k];
  }

  toWorld(sx, sy) {
    const { w, h } = this.size;
    return [(sx - w / 2) / this.view.k - this.view.x, (sy - h / 2) / this.view.k - this.view.y];
  }

  hit(sx, sy) {
    let best = null;
    let bestDistance = Infinity;
    for (const hub of this.hubs) {
      const [x, y] = this.toScreen(hub.px, hub.py);
      const d = Math.hypot(sx - x, sy - y);
      if (d < this.hubRadius(hub) + 6 && d < bestDistance) { best = hub; bestDistance = d; }
    }
    for (const n of this.notes) {
      const [x, y] = this.toScreen(n.px, n.py);
      const d = Math.hypot(sx - x, sy - y);
      if (d < 12 && d < bestDistance) { best = n; bestDistance = d; }
    }
    return best;
  }

  local(e) {
    const box = this.canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }

  down(e) {
    this.canvas.setPointerCapture(e.pointerId);
    const [x, y] = this.local(e);
    this.pointers.set(e.pointerId, { x, y, sx: x, sy: y });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), k: this.view.k };
    }
    this.moved = false;
    this.canvas.classList.add('dragging');
  }

  move(e) {
    const [x, y] = this.local(e);
    const pointer = this.pointers.get(e.pointerId);
    if (!pointer) { this.setHover(this.hit(x, y)); return; }
    if (this.pointers.size === 2 && this.pinch) {
      pointer.x = x; pointer.y = y;
      const [a, b] = [...this.pointers.values()];
      this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (this.pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.distance);
      this.moved = true;
      return;
    }
    const dx = x - pointer.x;
    const dy = y - pointer.y;
    pointer.x = x; pointer.y = y;
    if (Math.hypot(x - pointer.sx, y - pointer.sy) > 4) this.moved = true;
    if (this.moved) {
      this.view.x += dx / this.view.k;
      this.view.y += dy / this.view.k;
      this.goal = null;
      this.userMoved = true;
      this.setHover(null);
      this.loop();
    }
  }

  up(e) {
    const [x, y] = this.local(e);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size) return;
    this.canvas.classList.remove('dragging');
    if (this.moved) return;
    const node = this.hit(x, y);
    if (!node) this.onNote(null);
    else if (node.kind === 'hub') this.onHub(node.name);
    else this.onNote(node.id);
  }

  wheel(e) {
    // Pinching on a trackpad arrives as a wheel event with Control held; plain scrolling is left
    // to the page, so the graph never traps it.
    if (!e.ctrlKey) return;
    e.preventDefault();
    const [x, y] = this.local(e);
    this.zoomAt(x, y, this.view.k * Math.exp(-e.deltaY * 0.012));
  }

  zoomAt(sx, sy, k) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.view.k = clamp(k, 0.4, 3.5);
    const { w, h } = this.size;
    this.view.x = (sx - w / 2) / this.view.k - wx;
    this.view.y = (sy - h / 2) / this.view.k - wy;
    this.goal = null;
    this.userMoved = true;
    this.loop();
  }

  setHover(node) {
    if (node === this.hover) return;
    if (node?.kind === 'hub') this.sound.play('HubTick', 0.15);
    this.hover = node;
    this.canvas.classList.toggle('pointing', Boolean(node));
    this.loop();
  }

  // ---------- Drawing ----------
  resize() {
    const box = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.size = { w: Math.max(1, box.width), h: Math.max(1, box.height), dpr };
    this.canvas.width = Math.round(this.size.w * dpr);
    this.canvas.height = Math.round(this.size.h * dpr);
    if (!this.userMoved) this.fit(false);
    this.loop();
  }

  sprite(colour) {
    if (!this.sprites.has(colour)) {
      const size = 128;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, rgba(colour, 0.6));
      gradient.addColorStop(0.35, rgba(colour, 0.22));
      gradient.addColorStop(1, rgba(colour, 0));
      g.fillStyle = gradient;
      g.fillRect(0, 0, size, size);
      this.sprites.set(colour, c);
    }
    return this.sprites.get(colour);
  }

  hubRadius(hub) {
    return (9 + Math.sqrt(hub.count || 0) * 2.4) * Math.sqrt(this.view.k);
  }

  loop() {
    if (this.frame || !this.active || !this.visible) return;
    this.frame = requestAnimationFrame(time => { this.frame = 0; this.draw(time); });
  }

  draw(time) {
    const { ctx } = this;
    const { w, h, dpr } = this.size;
    let busy = !this.reduced;

    if (this.goal) {
      for (const key of ['x', 'y', 'k']) this.view[key] += (this.goal[key] - this.view[key]) * 0.14;
      if (Math.abs(this.goal.k - this.view.k) < 0.002 && Math.abs(this.goal.x - this.view.x) < 0.3) this.goal = null;
      busy = true;
    }

    const entered = this.entrance ? time - this.entrance : 0;
    const drift = this.reduced ? 0 : 1.5;
    for (const n of [...this.hubs, ...this.notes]) {
      const tx = n.x + Math.sin((time / (7000 + n.phase * 4000)) * TAU + n.phase * 6) * drift;
      const ty = n.y + Math.cos((time / (8000 + n.phase * 3000)) * TAU + n.phase * 4) * drift;
      const ease = this.reduced ? 1 : 0.12;
      n.px += (tx - n.px) * ease;
      n.py += (ty - n.py) * ease;
      if (Math.abs(tx - n.px) > 0.5 || Math.abs(ty - n.py) > 0.5) busy = true;
    }

    const sparkFor = new Map();
    this.sparks = this.sparks.filter(s => time - s.t < 900);
    for (const s of this.sparks) sparkFor.set(s.id, (time - s.t) / 900);
    if (this.sparks.length) busy = true;

    const focus = this.hover || this.selected;
    const lit = new Set();
    if (focus) {
      lit.add(focus);
      if (focus.kind === 'hub') this.notes.filter(n => n.hub === focus).forEach(n => lit.add(n));
      else {
        if (focus.hub) lit.add(focus.hub);
        for (const [a, b] of [...this.links, ...this.suggested]) {
          if (a === focus) lit.add(b);
          if (b === focus) lit.add(a);
        }
      }
    }
    const dim = node => (!focus || lit.has(node) ? 1 : this.hover ? 0.2 : 0.15);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const k = Math.sqrt(this.view.k);

    const noteAppear = (n, i) => {
      if (sparkFor.has(n.id)) return sparkFor.get(n.id) > 0.85 ? (sparkFor.get(n.id) - 0.85) / 0.15 : 0;
      if (!this.entrance || this.reduced) return 1;
      return easeOut(clamp((entered - 180 - i * 9) / 450, 0, 1));
    };
    const hubAppear = this.entrance && !this.reduced ? clamp(entered / 200, 0, 1) : 1;
    if (this.entrance && entered < 1200) busy = true;

    const positions = new Map();
    this.notes.forEach((n, i) => {
      const appear = noteAppear(n, i);
      const from = n.hub ? [n.hub.px, n.hub.py] : [0, 0];
      const x = from[0] + (n.px - from[0]) * (sparkFor.has(n.id) ? 1 : appear);
      const y = from[1] + (n.py - from[1]) * (sparkFor.has(n.id) ? 1 : appear);
      positions.set(n, { s: this.toScreen(x, y), a: appear });
    });
    for (const hub of this.hubs) positions.set(hub, { s: this.toScreen(hub.px, hub.py), a: hubAppear });

    // Spokes: one line per note from its hub, fading away from the hub's colour.
    ctx.lineWidth = 1;
    for (const n of this.notes) {
      if (!n.hub) continue;
      const p = positions.get(n);
      const hp = positions.get(n.hub);
      const alpha = p.a * Math.min(dim(n), dim(n.hub));
      if (alpha <= 0) continue;
      const gradient = ctx.createLinearGradient(hp.s[0], hp.s[1], p.s[0], p.s[1]);
      gradient.addColorStop(0, rgba(n.hub.colour, 0.55 * alpha));
      gradient.addColorStop(1, rgba(n.hub.colour, 0.14 * alpha));
      ctx.strokeStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(hp.s[0], hp.s[1]);
      ctx.lineTo(p.s[0], p.s[1]);
      ctx.stroke();
    }

    // Links the person made: solid. Suggestions: dashed and marching, only for the note in focus.
    const line = ([a, b], style, width, dash) => {
      const pa = positions.get(a);
      const pb = positions.get(b);
      const alpha = Math.min(pa.a, pb.a) * Math.min(dim(a), dim(b));
      if (alpha <= 0) return;
      ctx.strokeStyle = style(alpha);
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(pa.s[0], pa.s[1]);
      ctx.lineTo(pb.s[0], pb.s[1]);
      ctx.stroke();
    };
    for (const pair of this.links) line(pair, a => rgba(INK, 0.42 * a), 1.3, []);
    const focusNote = focus?.kind === 'note' ? focus : null;
    ctx.lineDashOffset = this.reduced ? 0 : -time / 60;
    for (const pair of this.suggested) {
      if (this.showAll || (focusNote && pair.includes(focusNote))) line(pair, a => rgba(INK, 0.34 * a), 1.1, [3, 4]);
    }
    if (focusNote || this.showAll) busy = true;
    ctx.setLineDash([]);

    // Notes: a glow sprite and a dot.
    for (const n of this.notes) {
      const p = positions.get(n);
      const alpha = p.a * dim(n);
      if (alpha <= 0) continue;
      const grow = n === this.hover || n === this.selected ? 1.35 : 1;
      const r = 3.6 * k * grow;
      ctx.globalAlpha = alpha;
      const glow = r * 6;
      ctx.drawImage(this.sprite(n.colour), p.s[0] - glow / 2, p.s[1] - glow / 2, glow, glow);
      ctx.fillStyle = n.colour;
      ctx.beginPath();
      ctx.arc(p.s[0], p.s[1], r, 0, TAU);
      ctx.fill();
      if (n.note.fresh && !n.note.sorted) {
        ctx.strokeStyle = rgba(ACCENT, 0.9);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.s[0], p.s[1], r + 3 + Math.sin(time / 150) * 1.2, 0, TAU);
        ctx.stroke();
        busy = true;
      }
    }

    // Hubs: an orb with a bloom, and the category's name.
    ctx.font = `600 ${Math.round(13.5 * clamp(k, 0.85, 1.15))}px ${this.font}`;
    ctx.textBaseline = 'middle';
    for (const hub of this.hubs) {
      const p = positions.get(hub);
      const alpha = p.a * dim(hub);
      if (alpha <= 0) continue;
      const r = this.hubRadius(hub) * (hub === this.hover ? 1.08 : 1);
      ctx.globalAlpha = alpha;
      const glow = r * 6.5;
      ctx.drawImage(this.sprite(hub.colour), p.s[0] - glow / 2, p.s[1] - glow / 2, glow, glow);
      const orb = ctx.createRadialGradient(p.s[0] - r * 0.35, p.s[1] - r * 0.4, r * 0.1, p.s[0], p.s[1], r);
      orb.addColorStop(0, '#FFFFFF');
      orb.addColorStop(0.18, rgba(hub.colour, 1));
      orb.addColorStop(1, rgba(hub.colour, 0.85));
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(p.s[0], p.s[1], r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(INK, 0.94);
      ctx.fillText(hub.name, p.s[0] + r + 8, p.s[1] + 0.5);
    }
    ctx.globalAlpha = 1;

    // A marigold ring pulses once around a selected note.
    if (this.ring) {
      const t = (time - this.ring.t) / 650;
      const p = positions.get(this.ring.node);
      if (t >= 1 || !p) this.ring = null;
      else {
        ctx.strokeStyle = rgba(ACCENT, 1 - t);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.s[0], p.s[1], 5 + easeOut(t) * 16, 0, TAU);
        ctx.stroke();
        busy = true;
      }
    }

    // A note captured while the graph is open arrives as a spark from the top.
    for (const s of this.sparks) {
      const node = this.notes.find(n => n.id === s.id);
      if (!node) continue;
      const t = easeOut(clamp((time - s.t) / 760, 0, 1));
      const [tx, ty] = positions.get(node).s;
      const x = tx;
      const y = -12 + (ty + 12) * t;
      const tail = ctx.createLinearGradient(x, y - 60, x, y);
      tail.addColorStop(0, rgba(ACCENT, 0));
      tail.addColorStop(1, rgba(ACCENT, 0.8));
      ctx.strokeStyle = tail;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, Math.max(-12, y - 60));
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.drawImage(this.sprite(ACCENT), x - 14, y - 14, 28, 28);
    }

    this.showCard(positions);
    if (busy) this.loop();
  }

  showCard(positions) {
    const node = this.hover;
    if (!node) { this.card.hidden = true; return; }
    const p = positions.get(node);
    if (!p) { this.card.hidden = true; return; }
    if (this.card.dataset.id !== node.id) {
      this.card.dataset.id = node.id;
      this.card.textContent = node.kind === 'hub' ? node.name : node.note.text;
      const small = document.createElement('small');
      small.textContent = node.kind === 'hub' ? `${node.count} note${node.count === 1 ? '' : 's'} · click to show only these` : node.note.category || 'Inbox';
      this.card.append(small);
    }
    this.card.hidden = false;
    const width = this.card.offsetWidth;
    const height = this.card.offsetHeight;
    const left = clamp(p.s[0] + 16, 8, this.size.w - width - 8);
    const top = clamp(p.s[1] - height - 12, 8, this.size.h - height - 8);
    this.card.style.transform = `translate(${left}px, ${top}px)`;
  }
}
