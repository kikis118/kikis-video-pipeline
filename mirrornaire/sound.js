// Plays the show's music and hits, all loaded as soon as the page opens.
// With the key (…#key=, remembered afterwards) it plays the licensed tracks, which are stored locked. Without it, or if one fails, the original ones from tools/compose.js.
// Another track can take the place of any of them: Sounds.use('title', file).
window.Sounds = (() => {
  const LENGTH = { title: 76.8, think1: 24, think2: 21.76, think3: 19.2, lock: 8.4, clock: 8, win: 16 }; const LOOPS = Object.keys(LENGTH); // seconds: the file itself ends a hair later
  const HITS = ['cameras', 'board', 'question', 'answers', 'mirror', 'exalted', 'divine', 'locked', 'right', 'checkpoint', 'wrong', 'walk', 'tick'];
  const HOME = new URL('sounds/', document.currentScript.src).href; const VERSION = new URL(document.currentScript.src).search;
  // Seconds, or 0 for a hit. The songs play to their end, fade out slowly and start again softly. What is not listed here is always our own.
  const LICENSED = { title: 176.8, think1: 169.8, think2: 160.8, think3: 64.8, clock: 16, win: 27.842, cameras: 0, right: 0, walk: 0, mirror: 0, exalted: 0 };
  const KEY = { title: 3, think1: 4, think2: 4, think3: 3, win: 2 }; // our hits are in D: how many semitones up each licensed track sits
  let key = null; try { const given = new URLSearchParams(location.hash.slice(1)).get('key'); if (given) { key = given; history.replaceState(null, '', location.pathname + location.search); localStorage.setItem('mirrornaire-key', given); } key = given || localStorage.getItem('mirrornaire-key'); } catch { /* no storage: this visit only */ }
  const opened = key && window.crypto?.subtle ? (async () => crypto.subtle.importKey('raw', Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), 'AES-GCM', false, ['decrypt']))().catch(() => null) : null;
  const length = {};
  async function licensed(name) {
    if (!(name in LICENSED)) return null; const k = await opened; if (!k) return null;
    for (let i = 0; i < 4; i++) { try { const r = await fetch(HOME + 'es-' + name + '.bin' + VERSION); if (r.status === 404) return null; if (r.ok) { const d = new Uint8Array(await r.arrayBuffer()); let open; try { open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, k, d.slice(12)); } catch { return null; } const b = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(open); length[name] = LICENSED[name]; return b; } } catch { /* again */ } await new Promise((ok) => setTimeout(ok, 1000 * 2 ** i)); }
    return null;
  }
  const made = {}; const own = new Set();
  // A missing file is asked for again, so a short dropout does not leave the show silent.
  async function load(name) { const real = await licensed(name); if (real) return real; for (let wait = 1000; ; wait = Math.min(15000, wait * 2)) { try { const r = await fetch(HOME + name + '.ogg' + VERSION); if (r.ok) return await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await r.arrayBuffer()); } catch { /* again */ } await new Promise((ok) => setTimeout(ok, wait)); } }
  const get = (name) => (made[name] ??= load(name));
  // --- playing ---
  let ctx; let master; let bed; let on = true; let now = null; let wish = null; let volume = 1; const MUSIC = 0.5;
  // The title song is 1; the question music sits below it.
  const LEVEL = { win: 1.3, lock: 0.55, think1: 0.45, think2: 0.55, think3: 0.6, clock: 0.6 }; let last = null; let part = 1;
  function start() { if (!ctx) { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination); bed = ctx.createGain(); bed.connect(master); } if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
  function quiet(fade) { if (!now) return; const { src, gain } = now; now = null; const t = ctx.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + fade); src.stop(t + fade + 0.05); }
  // level: how loud, next to its usual volume. The same song at another level keeps playing and glides there.
  function music(name, { fade = 0.8, delay = 0, level = 1 } = {}) {
    if (!on) name = null; const moved = level !== part; part = level;
    if (name === wish) { if (moved && now) { const g = now.gain.gain; const t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(MUSIC * (LEVEL[name] ?? 1) * part, t + fade); } return; } wish = name; if (name) last = name; if (!name) return ctx && quiet(fade);
    start(); quiet(fade);
    get(name).then((buffer) => { if (wish !== name || now) return; const src = ctx.createBufferSource(); const gain = ctx.createGain(); const t = ctx.currentTime + delay; src.buffer = buffer; src.loop = true; if (!own.has(name)) src.loopEnd = length[name] ?? LENGTH[name];
      gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(MUSIC * (LEVEL[name] ?? 1) * part, t + (name === 'win' ? 0.02 : Math.max(0.05, fade * 0.6))); src.connect(gain).connect(bed); src.start(t); now = { name, src, gain }; });
  }
  function hit(name) {
    if (!on) return; start(); const asked = performance.now();
    get(name).then((buffer) => { if (!on || performance.now() - asked > 600) return; // too late is worse than not at all
      const src = ctx.createBufferSource(); const g = ctx.createGain(); const rate = own.has(name) || own.has(last) || !length[last] || name === 'tick' ? 1 : 2 ** ((KEY[last] ?? 0) / 12);
      g.gain.value = 0.5; src.buffer = buffer; src.playbackRate.value = rate; src.connect(g).connect(master);
      src.start(ctx.currentTime + (['mirror', 'exalted', 'divine'].includes(name) ? 0.6 - 0.6 / rate : 0)); // the orb bursts at 0.6 seconds, in any key
      if (name !== 'tick') { const t = ctx.currentTime; bed.gain.cancelScheduledValues(t); bed.gain.setValueAtTime(bed.gain.value, t); bed.gain.linearRampToValueAtTime(0.7, t + 0.15); bed.gain.setValueAtTime(0.7, t + Math.min(1.4, buffer.duration * 0.5)); bed.gain.linearRampToValueAtTime(1, t + Math.min(2.6, buffer.duration)); } });
  }
  return {
    get licensed() { return Object.keys(length).length; }, total: Object.keys(LICENSED).length, names: [...LOOPS, ...HITS], loops: LOOPS, music, hit, get,
    prepare: () => Promise.all([...HITS, ...LOOPS].map(get)),
    set(value) { on = value; if (!on) { wish = null; if (ctx) { quiet(0.2); } } else start(); },
    volume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.03); },
    // Someone else's track in place of one of these, until the page closes. No file: back to the original.
    async use(name, file) { if (!file) { delete made[name]; own.delete(name); return; } const buffer = await start().decodeAudioData(await file.arrayBuffer()); made[name] = Promise.resolve(buffer); own.add(name); if (wish === name) { wish = null; quiet(0.2); music(name); } },
    get playing() { return wish; }, get level() { return now ? now.gain.gain.value : 0; },
  };
})();
