/* The shared look settings, for the camera games. By Luke Steuber.
   Glance, Glyph, Pursuit, Shoo and Nod play by their own gaze code and keep
   their own Look with, Select by and Hold. This reads the three choices made
   outside a game, so they hold inside it:
   - minimal-access.v1:default, the choice on the collection's Accessibility
     dialog ({mode, look, hold, speed});
   - minimal-access.v1:exact, a player's exact timings and way of playing from
     the accessible app ({holdMs, ..., mode, look});
   - minimal-access.v1:locked = "1", a clinician's lock.
   Nothing here is written to a game's save: a game stores only values it has
   always known, plus which of them the player chose in its own Settings.
   The deciding parts are pure, for the tests.
   tools/sync-gaze.py copies this file into each camera game as look.js; edit
   it here, never there. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MinimalLook = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const DEFAULT = 'minimal-access.v1:default', EXACT = 'minimal-access.v1:exact', LOCKED = 'minimal-access.v1:locked';
  const LOOKS = ['head', 'eyes', 'pointer', 'tracker'], HOLD = [300, 5000];
  const holdIn = v => typeof v === 'number' && Number.isFinite(v) && v >= HOLD[0] && v <= HOLD[1] ? Math.round(v) : null;
  const store = () => { try { return typeof localStorage === 'object' ? localStorage : null; } catch (_) { return null; } };
  const json = (ls, key) => { try { const v = JSON.parse(ls.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_) { return null; } };
  // What is set outside the game, each part read on its own: one that does
  // not read is left out and the rest stand.
  function read(ls = store()) {
    const out = { def: null, exact: null, locked: false };
    if (!ls) return out;
    const d = json(ls, DEFAULT), e = json(ls, EXACT);
    if (d && ['off', 'switch', 'look'].includes(d.mode)) out.def = { mode: d.mode, look: LOOKS.includes(d.look) ? d.look : 'pointer', hold: holdIn(d.hold) };
    if (e) out.exact = { hold: holdIn(e.holdMs), mode: ['switch', 'look', 'touch'].includes(e.mode) ? e.mode : null, look: LOOKS.includes(e.look) ? e.look : null };
    try { out.locked = ls.getItem(LOCKED) === '1'; } catch (_) {}
    return out;
  }
  // What a choice made outside asks of a camera game. Head and Eyes are the
  // camera; Pointer is look and hold with a pointer, and so is Eye tracker,
  // for a tracker that moves the pointer (these games do not read the gaze
  // bridge themselves). Touch and One switch play by pointer and tap: a
  // switch goes through the frame's Access, which needs no camera.
  function asks(from) {
    if (!from || !from.mode) return null;
    if (from.mode !== 'look') return { input: 'pointer', select: 'tap' };
    if (from.look === 'head' || from.look === 'eyes') return { input: from.look, select: null };
    return { input: 'pointer', select: 'dwell' };
  }
  // Look with and Select by for this visit. The app's player comes first (it
  // is set again each time the app opens a game); then the player's own
  // choice in this game's Settings; then the shared default; then what the
  // game had. `own` names the settings chosen in this game.
  function choose(shared, stored, own = {}) {
    const app = asks(shared.exact), d = asks(shared.def), out = { input: stored.input, select: stored.select, from: 'game' };
    if (app) return { input: app.input, select: app.select || stored.select, from: 'app' };
    if (!d || own.input) return out;
    out.input = d.input; out.from = 'default';
    if (d.select && !(own.select && d.input === 'pointer')) out.select = d.select;
    return out;
  }
  // The hold in milliseconds. A hold changed in the game during this visit
  // (`here`) stands; then the app's exact hold; then the game's own saved
  // choice; then the shared default's, where it is a look; then what the game had.
  function hold(shared, stored, own = {}, here = false) {
    if (here) return stored;
    if (shared.exact && shared.exact.hold !== null) return shared.exact.hold;
    if (own.hold) return stored;
    if (shared.def && shared.def.mode === 'look' && shared.def.hold !== null) return shared.def.hold;
    return stored;
  }
  // Which settings the player chose in this game. A save from before this
  // was kept has no record, so a value that differs from the one the game
  // starts with is taken as chosen. Anything unreadable is no choice.
  function owned(saved, stored, factory) {
    const out = {};
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) { for (const k of ['input', 'select', 'hold']) if (saved[k] === true) out[k] = true; return out; }
    if (stored) for (const k of ['input', 'select', 'hold']) if (stored[k] !== undefined && stored[k] !== factory[k]) out[k] = true;
    return out;
  }

  // ---- The page parts.
  const secs = ms => +(ms / 1000).toFixed(2) + ' s';
  // Show a hold in the game's Hold select. One the select does not list (an
  // exact 2.5 s, or a default this game has no quick pick for) gets an option
  // of its own while it is in force.
  function showHold(select, ms) {
    if (!select) return;
    const v = String(ms);
    for (const o of [...select.options]) if (o.dataset.shared && o.value !== v) o.remove();
    if (![...select.options].some(o => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = secs(ms); o.dataset.shared = '1'; select.append(o); }
    select.value = v;
  }
  // A clinician's lock: the rows keep showing their values and cannot be
  // changed, under the line the shared controls use for theirs. Each row is
  // its control and whether the game itself has it off just now (Select by,
  // while the camera is the look), which stands with or without the lock.
  function lock(rows, on) {
    const list = rows.filter(r => r && r[0]); if (!list.length) return;
    const first = list[0][0], row = first.closest('label,.row') || first;
    let note = row.parentElement.querySelector('[data-look-locked]');
    if (on && !note) { note = document.createElement('p'); note.className = 'access-locked look-locked'; note.dataset.lookLocked = '1'; note.textContent = 'Set by your clinician.'; row.before(note); }
    if (note) note.hidden = !on;
    for (const [c, off] of list) c.disabled = !!on || !!off;
  }
  // Inside the accessible app: ?in=accessible, or a frame of the same origin
  // while the app's exact timings are set (it writes them before it opens a
  // game and clears them at Home). The Minimal Primitives collection frames
  // these games on its own origin too (?minimal=...), with a Home of its own
  // and nothing listening for this one, so it does not count.
  function inApp(ls = store()) {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('in') === 'accessible') return true;
      if (q.has('minimal') || window.parent === window || window.parent.location.origin !== location.origin) return false;
      return !!ls && ls.getItem(EXACT) !== null;
    } catch (_) { return false; }
  }
  // Home, told to the app as the shared controls tell it: no place, no gaze.
  let last = null;
  function goHome(via) {
    const now = performance.now(), ms = last === null ? 0 : Math.round(now - last); last = now;
    try { if (window.parent !== window) window.parent.postMessage({ source: 'minimal-access', v: 1, type: 'home', via, ms, key: 'home' }, location.origin); } catch (_) {}
  }
  const HOME_ICON = 'M4 11 12 4l8 7M6 9.5V20h12V9.5';
  // The game's own Home button, made only inside the app and shown only
  // while choosing is by looking; the game makes it a target of its own kind.
  function homeButton(after) {
    if (!inApp() || !after) return null;
    const b = document.createElement('button');
    b.id = 'home-btn'; b.type = 'button'; b.className = after.className; b.hidden = true; b.setAttribute('aria-label', 'Home');
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HOME_ICON}"/></svg>`;
    after.after(b);
    return b;
  }
  return { read, asks, choose, hold, owned, showHold, lock, inApp, goHome, homeButton, secs, HOME_ICON };
});
