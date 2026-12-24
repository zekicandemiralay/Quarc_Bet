// iddaa pushes every score change over a SignalR hub. The protocol is small enough to speak directly: a JSON
// handshake, then messages ending in the 0x1e byte. No group to join: the hub sends everything to everyone.
const config = require('../config');

const END = '\x1e';

function connectScoreFeed({ onScore, onState }) {
  let ws = null;
  let stopped = false;
  let retry = 1000;
  let watchdog = null;
  let pinger = null;
  const status = { connected: false, lastMessageAt: null, reconnects: 0 };

  const setConnected = (value) => {
    if (status.connected === value) return;
    status.connected = value;
    onState?.(value);
  };

  function armWatchdog() {
    clearTimeout(watchdog);
    // The hub pings every 15 s; a minute of silence means the connection is dead.
    watchdog = setTimeout(() => ws?.close(), 60000);
  }

  function open() {
    if (stopped) return;
    ws = new WebSocket(config.iddaa.socket);
    armWatchdog();
    ws.onopen = () => ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + END);
    ws.onmessage = (event) => {
      armWatchdog();
      for (const part of String(event.data).split(END)) {
        if (!part) continue;
        let msg;
        try {
          msg = JSON.parse(part);
        } catch {
          continue;
        }
        if (msg.type === undefined) {
          // The handshake answer.
          if (msg.error) return ws.close();
          retry = 1000;
          setConnected(true);
          clearInterval(pinger);
          pinger = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 6 }) + END);
          }, 15000);
        } else if (msg.type === 1 && msg.target === 'currentScore') {
          status.lastMessageAt = Date.now();
          for (const score of msg.arguments || []) {
            if (score && score.id) onScore(score);
          }
        } else if (msg.type === 7) {
          ws.close();
        }
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      clearTimeout(watchdog);
      clearInterval(pinger);
      setConnected(false);
      if (stopped) return;
      status.reconnects += 1;
      setTimeout(open, retry + Math.random() * 500);
      retry = Math.min(retry * 2, 30000);
    };
  }

  if (!config.offline) open();

  return {
    status,
    stop() {
      stopped = true;
      clearTimeout(watchdog);
      clearInterval(pinger);
      ws?.close();
    },
  };
}

module.exports = { connectScoreFeed };
