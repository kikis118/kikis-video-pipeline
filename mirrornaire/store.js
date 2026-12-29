// Where the show is kept: Firebase online, or this browser only when opened from localhost (test mode).
import { firebaseConfig } from './firebase-config.js';
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname) && !new URLSearchParams(location.search).has('firebase') && !sessionStorage.getItem('use-firebase');
if (new URLSearchParams(location.search).has('firebase')) sessionStorage.setItem('use-firebase', '1');
const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

function localStore() {
  const P = 'mirrornaire-test:'; const subs = new Map(); const bus = new BroadcastChannel('mirrornaire-test');
  const read = (path) => JSON.parse(localStorage.getItem(P + path) ?? 'null');
  const tell = (path, data) => { for (const f of subs.get(path) ?? []) f(data, true); };
  // The data travels in the message: the other tab's storage can still be a step behind.
  bus.onmessage = (e) => { for (const [path, data] of Object.entries(e.data)) tell(path, data); };
  const write = (all) => { const out = {}; for (const n of Object.keys(all)) { out[n] = { ...all[n], at: Date.now() }; localStorage.setItem(P + n, JSON.stringify(out[n])); } for (const n of Object.keys(out)) tell(n, out[n]); bus.postMessage(out); };
  return {
    test: true,
    user: async () => (localStorage.getItem(P + 'signed-in') ? { email: 'test@localhost' } : null),
    signIn: async () => { localStorage.setItem(P + 'signed-in', '1'); },
    get: async (path) => read(path),
    batch: async (all) => write(all),
    set: async (path, data) => write({ [path]: data }),
    sub(path, cb) { if (!subs.has(path)) subs.set(path, new Set()); const f = (d, on) => cb(clone(d), on); subs.get(path).add(f); queueMicrotask(() => f(read(path), true)); return () => subs.get(path).delete(f); },
    tx: (run) => navigator.locks.request('mirrornaire-test', async () => { const out = {}; const result = await run(async (path) => { if (Object.keys(out).length) throw new Error('Read after write: Firebase would refuse this'); return read(path); }, (path, data) => { out[path] = data; }); if (Object.keys(out).length) write(out); return result; }),
  };
}

async function firebaseStore(needAuth) {
  const V = 'https://www.gstatic.com/firebasejs/10.13.2/';
  const [{ initializeApp }, F, A] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-firestore.js'), needAuth ? import(V + 'firebase-auth.js') : null]);
  const app = initializeApp(firebaseConfig); const db = F.getFirestore(app); const auth = A?.getAuth(app);
  const ref = (path) => F.doc(db, ...path.split('/'));
  const plain = (snap) => { if (!snap.exists()) return null; const d = snap.data({ serverTimestamps: 'estimate' }); return { ...d, at: d.at?.toMillis?.() ?? null }; };
  const stamp = (data) => ({ ...data, at: F.serverTimestamp() });
  return {
    test: false,
    user: async () => { if (!auth) return null; await auth.authStateReady(); return auth.currentUser; },
    signIn: async () => { const g = new A.GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' }); await A.signInWithPopup(auth, g); },
    get: async (path) => plain(await F.getDoc(ref(path))),
    set: (path, data) => F.setDoc(ref(path), stamp(data)),
    // One trip, and this page shows it before it arrives.
    batch: (all) => { const b = F.writeBatch(db); for (const [path, data] of Object.entries(all)) b.set(ref(path), stamp(data)); return b.commit(); },
    // cb(data, online). Firebase reconnects by itself; until then the last data stays.
    sub: (path, cb, fail) => F.onSnapshot(ref(path), { includeMetadataChanges: true }, (s) => { if (!s.exists() && s.metadata.fromCache) return cb(undefined, false); cb(plain(s), !s.metadata.fromCache); }, fail),
    tx: (run) => F.runTransaction(db, (t) => run(async (path) => plain(await t.get(ref(path))), (path, data) => t.set(ref(path), stamp(data)))),
  };
}
export const openStore = async (needAuth) => (LOCAL ? localStore() : firebaseStore(needAuth));
