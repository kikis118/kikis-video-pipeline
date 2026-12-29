// The pages talk to a server. Online there is none, so the same calls go to engine.js instead.
(() => {
  const engine = import('./engine.js'); const realFetch = window.fetch.bind(window); let E = null; engine.then((e) => { E = e; });
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const ROUTES = ['/command', '/login', '/status', '/content', '/upload'];
  async function route(path, query, init) {
    const e = await engine; const post = init?.method === 'POST';
    try {
      if (path === '/login') { try { await e.signIn(); } catch { return reply(401, { error: 'Sign-in was not finished' }); } await e.open(); return reply(200, { ok: true }); }
      const l = await e.open();
      if (path === '/status') return reply(200, e.status(l));
      if (path === '/content' && !post) return reply(200, e.content(l));
      if (path === '/upload') { const r = await e.upload(l, query.get('name') ?? '', init.body); return reply(r.error ? 400 : 200, r); }
      const body = JSON.parse(init.body);
      if (path === '/content') { const r = await e.saveContent(l, body); return r.error ? reply(409, r) : reply(200, r.content); }
      const error = body.type === 'fakeChat' ? e.fakeChat(l) : await e.command(l, body.type, body.value, body.rev);
      return error ? reply(409, { error }) : reply(200, { ok: true });
    } catch (x) { if (x instanceof e.Denied) return reply(401, { error: x.message }); if (x.slow) return reply(409, { error: x.message }); throw x; }
  }
  window.fetch = (input, init) => { if (typeof input === 'string' && input.startsWith('/')) { const u = new URL(input, location.origin); if (ROUTES.includes(u.pathname)) return route(u.pathname, u.searchParams, init); } return realFetch(input, init); };
  window.EventSource = class {
    constructor(url) { this.readyState = 0; const host = url.includes('role=host'); engine.then((e) => (host ? this.host(e) : e.watchShow((v) => this.onmessage?.({ data: JSON.stringify(v) })))).catch(() => this.fail(2)); }
    fail(state) { if (this.readyState === 2) return; this.readyState = state; this.stop?.(); this.onerror?.(); }
    async host(e) {
      const l = await e.open(); if (this.readyState === 2) return; let up = null;
      const push = () => { if (e.lost()) return this.fail(2); if (!l.content) return; const v = e.hostView(l); if (v.online !== up) { up = v.online; if (up) { this.readyState = 1; this.onopen?.(); } else this.onerror?.(); } this.onmessage?.({ data: JSON.stringify(v) }); };
      this.stop = e.subscribe(push); push();
    }
    close() { this.readyState = 2; this.stop?.(); }
  };
  window.MEDIA = (name) => E?.mediaSrc(name) ?? '';
  // Editor preview: fetch the picture first, and never show an older draft after a newer one.
  let latest = 0; window.draftReady = async (d, show) => { const mine = ++latest; try { await (await engine).loadMedia(d.image); } catch { /* shown without */ } if (mine === latest) show(d); };
})();
