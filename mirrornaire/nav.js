// The menu on every page except /show, which is what OBS captures.
(() => {
  const items = [['host.html', 'Host panel'], ['watch.html', 'On stream'], ['edit.html#prizes', 'Edit prizes'], ['edit.html#questions', 'Edit questions'], ['edit.html#settings', 'Edit title and timers'], ['sound.html', 'Sound test']];
  const css = document.createElement('style');
  css.textContent = `html{padding-top:48px;scroll-padding-top:120px}#nav{position:fixed;inset:0 0 auto;height:48px;z-index:20;display:flex;align-items:stretch;gap:2px;overflow-x:auto;scrollbar-width:none;background:#0d0b09;border-bottom:1px solid #463a2e;padding:0 10px;font:15px/1.2 Kanit,"Segoe UI",system-ui,sans-serif}
#nav a{display:flex;align-items:center;padding:0 12px;color:#b8aa97;text-decoration:none;white-space:nowrap;border-bottom:3px solid transparent;border-top:3px solid transparent}#nav a:hover{color:#f4ecdf}#nav a[aria-current]{color:#f4ecdf;border-bottom-color:#eda143;font-weight:600}#nav a:focus-visible{outline:3px solid #eda143;outline-offset:-3px}
#navs{margin-left:auto;display:flex;align-items:center;padding:0 8px 0 18px;color:#b8aa97;white-space:nowrap}#navs.live{color:#7fc08a}#navs.bad{color:#e2725b}@media(max-width:760px){#navs{display:none}}`;
  document.head.append(css);
  const nav = document.createElement('nav'); nav.id = 'nav'; nav.setAttribute('aria-label', 'Pages');
  const links = items.map(([href, text]) => { const a = document.createElement('a'); a.href = href; a.textContent = text; nav.append(a); return a; });
  const status = document.createElement('span'); status.id = 'navs'; nav.append(status); document.body.prepend(nav);
  function here() {
    const path = location.pathname.split('/').pop() || 'host.html';
    const at = path === 'edit.html' ? path + (items.some(([h]) => h === 'edit.html' + location.hash) ? location.hash : '#prizes') : path;
    links.forEach((a, i) => { if (items[i][0] === at) { a.setAttribute('aria-current', 'page'); nav.scrollLeft = a.offsetLeft - 40; } else a.removeAttribute('aria-current'); });
  }
  addEventListener('hashchange', here); here();
  const names = { idle: 'Not started', intro: 'Live: title screen', camera: 'Live: cameras only', ladder: 'Live: board', ended: 'Live: result' };
  async function poll() {
    if (document.hidden) return;
    try {
      const r = await fetch('/status');
      if (!r.ok) { status.textContent = ''; return; }
      const s = await r.json();
      status.textContent = (names[s.phase] || `Live: question ${s.q + 1}`) + (s.hidden ? ' (hidden)' : ''); status.className = s.phase === 'idle' ? '' : 'live';
      dispatchEvent(new CustomEvent('show-status', { detail: s }));
    } catch { status.textContent = 'No connection'; status.className = 'bad'; }
  }
  setInterval(poll, 2000); document.addEventListener('visibilitychange', poll); poll();
})();
