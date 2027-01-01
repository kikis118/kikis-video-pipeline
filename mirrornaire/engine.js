// The show's server, running in the browser. Same answers as server.js, but kept in the store.
//   mirrornaire/show, picture, tally        what viewers may know. OBS reads these without signing in.
//   mirrornairePrivate/content, state, ...  questions, answers, pictures. Hosts only.
import { openStore } from './store.js';
import { Game, parseVote, percentages } from './game.js';
import { clean, checkLive, IMAGE } from './settings.js';
import { connectChat } from './twitch.js';
const SHOW = 'mirrornaire/show'; const PICTURE = 'mirrornaire/picture'; const TALLY = 'mirrornaire/tally';
const CONTENT = 'mirrornairePrivate/content'; const STATE = 'mirrornairePrivate/state'; const MEDIA = 'mirrornairePrivate/media'; const BACKUPS = 'mirrornairePrivate/backups';
const imgPath = (name) => `mirrornairePrivate/img-${name}`;
const viewer = document.documentElement.dataset.role === 'show'; const draft = new URLSearchParams(location.search).has('draft');
const store = await openStore(!viewer || draft);
let ME = sessionStorage.getItem('mirrornaire-id'); if (!ME) { ME = crypto.randomUUID(); sessionStorage.setItem('mirrornaire-id', ME); }

const pictures = new Map(); // file name -> data address
export const mediaSrc = (name) => pictures.get(name) ?? (/\.(webm|mp4)$/i.test(name) ? 'video/' + encodeURIComponent(name) : '');
export async function loadMedia(name) { if (!name || pictures.has(name)) return; const d = await store.get(imgPath(name)); if (d) pictures.set(name, d.data); }

const withTally = (v, t) => {
  if (!v?.vote) return v;
  const counts = (t?.id === v.vote.id ? t.counts : [0, 0, 0, 0]).map((n, i) => (v.removed.includes(i) ? 0 : n));
  return { ...v, vote: { ...v.vote, total: counts.reduce((a, b) => a + b, 0), percent: percentages(counts) } };
};
const voteShape = (g, v) => ({ ...v, vote: g.state.vote ? { id: g.state.vote.id, endsAt: g.state.vote.endsAt, closesAt: g.state.vote.closesAt, total: 0, percent: [0, 0, 0, 0] } : null });

// --- the overlay in OBS ---
// Clocks differ between PCs. Every message gives a time that can only be too early, so the latest guess is the best one.
export function watchShow(emit) {
  let show; let tally; const offsets = new Map(); let server = null;
  const guess = (id, off) => { if (!offsets.has(id) || off > offsets.get(id)) offsets.set(id, off); };
  const push = () => {
    if (!show) return;
    const v = JSON.parse(show.json); guess(show.by, v.now - Date.now());
    if (server !== null && show.at) guess(show.by, server + v.now - show.at);
    for (const k of ['image', 'preload']) if (v[k] && !mediaSrc(v[k])) v[k] = null; // arrives a moment later
    emit({ ...withTally(v, tally), now: Date.now() + offsets.get(show.by) });
  };
  // A refused read ends the subscription for good, so ask again: OBS must recover without a refresh.
  const follow = (path, take) => store.sub(path, take, () => setTimeout(follow, 5000, path, take));
  follow(SHOW, (d) => { if (d) { show = d; push(); } });
  follow(TALLY, (d) => { if (d) { tally = d; if (show && JSON.parse(show.json).vote) push(); } });
  follow(PICTURE, (d) => { if (d?.name) { pictures.set(d.name, d.data); push(); } });
  fetch('nav.js?t=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).then((r) => { const t = Date.parse(r.headers.get('date') || ''); if (t) { server = t - Date.now(); push(); } }).catch(() => {});
}

// --- the host panel and the editor ---
export class Denied extends Error {}
const guard = async (work) => { try { return await work(); } catch (e) { if (e.code === 'permission-denied') throw new Denied('This Google account has no access to the show'); throw e; } };
let live = null; let denied = null; const listeners = new Set();
const parse = (d) => (d ? JSON.parse(d.json) : null);
function makeGame(content, saved, at = Date.now) { const g = new Game(content.questions, content.config, { saved: saved && structuredClone(saved), now: at }); g.history = structuredClone(saved?.history ?? []); return g; }

export async function open() {
  if (!(await store.user())) throw new Denied('Sign in first');
  if (denied) { denied = null; live = null; }
  live ??= guard(async () => {
    const l = { content: null, state: null, tally: null, files: [], online: true, chat: 'off', heard: Date.now() };
    await store.get(CONTENT).then(async (d) => { if (!d) await setUp(); });
    await Promise.all([[CONTENT, (d) => { l.content = parse(d); listen(l); }], [STATE, (d) => { l.state = parse(d); }], [TALLY, (d) => { l.tally = d; l.heard = Date.now(); }], [MEDIA, (d) => { l.files = parse(d) ?? []; }]]
      .map(([path, take]) => new Promise((ok, no) => store.sub(path, (d, on) => { l.online = on; if (d !== undefined) { take(d); ok(); } changed(); }, (e) => { denied = e; no(e); changed(); }))));
    await store.tx(async (get, put) => { // chat gets a minute. Done once, after that the editor decides.
      const c = parse(await get(CONTENT)); if (!c) return; const before = JSON.stringify(c.config); window.Tied?.upgrade(c.config.ladder); if (c.config.chat60 && before === JSON.stringify(c.config)) return;
      put(CONTENT, { json: JSON.stringify({ ...c, version: c.version + 1, config: { ...c.config, chat60: true, voteSeconds: c.config.chat60 ? c.config.voteSeconds : Math.max(60, c.config.voteSeconds) } }) });
    }).catch(() => {});
    setInterval(() => beat(l), 250);
    return l;
  });
  try { return await live; } catch (e) { live = null; throw e; }
}
export const signIn = () => store.signIn();
const changed = () => { for (const f of listeners) f(); };
export function subscribe(f) { listeners.add(f); return () => listeners.delete(f); }
export const lost = () => denied;

export function hostView(l) {
  const g = makeGame(l.content, l.state);
  return { ...withTally(voteShape(g, g.hostView()), l.tally), online: l.online, status: { chat: l.chat, shows: 1 } };
}
export function status(l) { const g = makeGame(l.content, l.state); return { phase: g.state.phase, q: g.state.q, hidden: g.state.hidden, version: l.content.version, locks: g.locks() }; }
export function content(l, c = l.content, g = makeGame(c, l.state)) {
  const { config, questions, version } = c;
  return { version, locks: g.locks(), kicker: config.kicker, title: config.title, introVideo: config.introVideo, twitchChannel: config.twitchChannel,
    voteSeconds: config.voteSeconds, graceSeconds: config.graceSeconds, callSeconds: config.callSeconds, hurrySeconds: config.hurrySeconds,
    questions, ladder: questions.map((_, i) => ({ label: '', unlock: '', piece: '', ...config.ladder[i], safe: config.safePoints.includes(i + 1) })), media: l.files };
}

// A file name can give the answer away, so viewers only get a code for it.
const alias = (name) => { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.codePointAt(0), 16777619); return `p${(h >>> 0).toString(36)}`; };
// Everything that belongs together is written in one go, so OBS never sees half a step.
async function writeGame(get, put, g, was) {
  const view = voteShape(g, g.publicView()); const need = view.image || view.preload || '';
  const pic = need !== (was?.pic ?? '') ? (need ? await get(imgPath(need)) : { data: '' }) : null;
  put(STATE, { json: JSON.stringify({ ...g.save(), history: g.history.slice(-15), pic: need }) });
  for (const k of ['image', 'preload']) if (view[k]) view[k] = alias(view[k]);
  if (pic) put(PICTURE, { name: need && alias(need), data: pic.data });
  put(SHOW, { json: JSON.stringify(view), by: ME });
}
const SLOW = 'The connection is slow. The stream catches up by itself.';
const inTime = (work) => Promise.race([work, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error(SLOW), { slow: true })), 8000))]);
// Worked out here and sent in one trip. Asking Firebase for the state first took four, which felt slow.
let lastNext = 0; let queue = Promise.resolve();
export const command = (l, type, value, rev) => { const run = queue.then(() => prepare(l, type, value, rev)); queue = run.catch(() => {}); return run.then((r) => r.error ?? guard(() => inTime(r.sent)).then(() => null)); };
async function prepare(l, type, value, rev) {
  if (!l.online) return { error: 'No connection. Nothing was changed.' };
  // The panel now moves on at once, so a double tap would skip a step.
  if (type === 'next') { if (Date.now() - lastNext < 400) return { error: 'Tapped twice. Only the first one counted.' }; }
  const g = makeGame(l.content, l.state); const error = g.command(type, value, rev);
  if (error) return { error };
  if (type === 'next') lastNext = Date.now();
  if (type === 'exalted') Object.assign(g.state.vote, { id: crypto.randomUUID(), by: ME });
  const all = {}; await writeGame(async (path) => { const name = path.slice(imgPath('').length); await loadMedia(name); return { data: mediaSrc(name) }; }, (path, data) => { all[path] = data; }, g, l.state);
  const sent = store.batch(all); sent.catch(() => {});
  l.state = parse(all[STATE]); changed();
  return { sent };
}

export const saveContent = (l, body) => guard(async () => {
  let next; try { next = clean(body); } catch (e) { return { error: e.message }; }
  return inTime(store.tx(async (get, put) => {
    const [c, s, b] = [parse(await get(CONTENT)), parse(await get(STATE)), parse(await get(BACKUPS)) ?? []];
    if (body.version !== c.version) return { error: 'This was changed in another window. Reload to get the latest version.' };
    const g = makeGame(c, s); const locks = g.locks();
    if (locks) { const error = checkLive(clean(content(l, c, g)), next, locks); if (error) return { error }; }
    const made = { version: c.version + 1, questions: next.questions, config: { ...c.config, ...next.config } };
    if (locks) g.updateContent(made.questions, made.config); else { const { hidden } = g.state; g.replaceContent(made.questions, made.config); g.state.hidden = hidden; }
    await writeGame(get, put, g, s);
    put(CONTENT, { json: JSON.stringify(made) });
    if (Date.now() - (b.at(-1)?.time ?? 0) > 300000) put(BACKUPS, { json: JSON.stringify([...b, { time: Date.now(), questions: c.questions, config: c.config }].slice(-20)) });
    return { content: content(l, made, g) };
  }));
});

// Pictures are kept inside the store, so they are made small enough to fit: 1 MB at most.
async function shrink(blob) {
  const b = await createImageBitmap(blob); let k = Math.min(1, 1920 / b.width, 1080 / b.height);
  for (let quality = 0.92; ; quality -= 0.08) {
    if (quality < 0.5) { quality = 0.86; k *= 0.8; }
    const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    const data = c.toDataURL('image/webp', quality); if (data.length < 900000) return data;
  }
}
export const upload = (l, wanted, blob) => guard(async () => {
  let base = String(wanted || '').replace(/\.[^.]*$/, '').replace(/[^\w .()-]/g, '_').replace(/^\W+/, '').slice(0, 80) || 'picture';
  if (!IMAGE.test(wanted.replace(/[^\w .()-]/g, '_').replace(/^\W+/, ''))) return { error: 'Use a PNG, JPG or WebP image. Videos cannot be uploaded here.' };
  let file = `${base}.webp`; for (let i = 2; l.files.includes(file); i++) file = `${base}-${i}.webp`;
  let data; try { data = await shrink(blob); } catch { return { error: 'That picture could not be opened' }; }
  await store.set(imgPath(file), { data }); await store.set(MEDIA, { json: JSON.stringify([...l.files, file]) }); pictures.set(file, data);
  return { file };
});

// --- chat votes: counted by the panel that started the vote. Another panel takes over if it goes quiet. ---
let stopChat = null; let channel = null; let count = null; let wasOpen = false; let fake = null;
function listen(l) {
  if (document.documentElement.dataset.role !== 'host' || l.content.config.twitchChannel === channel) return;
  stopChat?.(); channel = l.content.config.twitchChannel;
  stopChat = connectChat(channel, (m) => { const c = parseVote(m.text); if (c !== null) vote(l, m.userId, c); }, (s) => { l.chat = s; changed(); });
}
function vote(l, user, choice) {
  const s = l.state?.state; if (!count || s?.phase !== 'options' || s.removed.includes(choice) || s.vote?.id !== count.id || Date.now() >= s.vote.closesAt) return;
  count.voters[user] = choice; count.dirty = true; // latest vote counts
}
function beat(l) {
  const v = l.state?.state.vote; const isOpen = Boolean(v && Date.now() < v.closesAt);
  if (isOpen !== wasOpen) { wasOpen = isOpen; changed(); }
  if (document.documentElement.dataset.role !== 'host') return;
  if (isOpen && count?.id !== v.id) {
    const mine = v.by === ME; const seen = l.tally?.id === v.id ? l.tally : null;
    if (mine || Date.now() - Math.max(l.heard, count?.wait ?? 0) > 6000) {
      const kept = JSON.parse(sessionStorage.getItem('mirrornaire-votes') ?? 'null');
      count = { id: v.id, voters: kept?.id === v.id ? kept.voters : {}, base: kept?.id === v.id || !seen ? [0, 0, 0, 0] : seen.counts, dirty: true, sent: 0 };
    }
  }
  if (count && v?.id === count.id && (count.dirty || (isOpen && Date.now() - count.sent > 3000)) && Date.now() - count.sent > 900) {
    const counts = [...count.base]; for (const c of Object.values(count.voters)) counts[c]++;
    count.dirty = false; count.sent = Date.now();
    try { sessionStorage.setItem('mirrornaire-votes', JSON.stringify({ id: count.id, voters: count.voters })); } catch { /* full */ }
    store.set(TALLY, { id: count.id, counts }).catch(() => { count.dirty = true; });
  }
}
export function fakeChat(l) {
  if (!hostView(l).voteOpen) return 'Use the Exalted Orb first';
  clearInterval(fake); let n = 0; const right = l.content.questions[l.state.state.q].answer;
  fake = setInterval(() => { if (!hostView(l).voteOpen || n > 600) return clearInterval(fake); for (let i = 0; i < 6; i++) vote(l, `test-${n++}`, Math.random() < 0.55 ? right : Math.floor(Math.random() * 4)); }, 200);
  return null;
}

// --- first time: load the show file made on Kikis' PC ---
function setUp() {
  return new Promise((done) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;z-index:99;background:#121415;color:#f1eee7;display:grid;place-content:center;gap:14px;padding:24px;font:17px/1.4 Kanit,"Segoe UI",system-ui,sans-serif';
    box.innerHTML = '<h1 style="font-size:24px">No show here yet</h1><p>Choose the file mirrornaire-show.json to load the questions and prizes.</p><input type="file" accept=".json"><p role="alert" style="color:#e2725b"></p>';
    document.body.append(box); const [input, msg] = [box.querySelector('input'), box.lastElementChild];
    input.onchange = async () => {
      try {
        msg.textContent = 'Loading'; const f = JSON.parse(await input.files[0].text()); const made = clean(f.content); const names = Object.keys(f.pictures ?? {});
        for (const n of names) await store.set(imgPath(n), { data: await shrink(await (await fetch(f.pictures[n])).blob()) });
        const c = { version: Date.now(), questions: made.questions, config: made.config }; const g = makeGame(c, null);
        await store.tx(async (get, put) => { put(MEDIA, { json: JSON.stringify(names) }); put(CONTENT, { json: JSON.stringify(c) }); await writeGame(get, put, g, null); });
        box.remove(); done();
      } catch (e) { msg.textContent = 'Could not load that file. ' + e.message; }
    };
  });
}
