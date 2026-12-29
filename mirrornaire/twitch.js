// Reads public Twitch chat anonymously. It cannot post and needs no login.
function parseLine(line) {
  const m = /^(?:@(\S+) )?:([^!\s]+)!\S+ PRIVMSG #\S+ :(.*)$/.exec(line);
  if (!m) return null;
  const id = /(?:^|;)user-id=(\d+)/.exec(m[1] || '');
  return { userId: id ? id[1] : m[2], text: m[3] };
}
function connectChat(channel, onMessage, onStatus) {
  if (!channel) { onStatus('off'); return () => {}; }
  let wait = 1000; let stopped = false; let current = null; let retry = null;
  const open = () => {
    onStatus('connecting');
    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    current = ws;
    let last = Date.now();
    const watchdog = setInterval(() => {
      if (Date.now() - last > 60000) ws.close(); else if (ws.readyState === 1) ws.send('PING :show');
    }, 20000);
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags');
      ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
      ws.send(`JOIN #${channel.toLowerCase().replace(/^#/, '')}`);
    };
    ws.onmessage = ({ data }) => {
      if (stopped) return;
      last = Date.now();
      for (const line of String(data).split('\r\n')) {
        if (line.startsWith('PING')) ws.send('PONG :tmi.twitch.tv');
        else if (/ 366 /.test(line)) { wait = 1000; onStatus('connected'); }
        else { const msg = parseLine(line); if (msg) onMessage(msg); }
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => { clearInterval(watchdog); if (stopped) return; onStatus('reconnecting'); retry = setTimeout(open, wait); wait = Math.min(wait * 2, 30000); };
  };
  open();
  return () => { stopped = true; clearTimeout(retry); current?.close(); };
}
export { connectChat, parseLine };
