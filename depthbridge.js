// PalaniAndawar depth bridge. Runs in the page itself (MAIN world), before Kite opens its live price connection.
// It reads market depth from that connection. While the Depth window is open it also asks Kite's feed for
// full data (which includes depth) for that one instrument, and puts Kite's own choice back afterwards.
// It never places orders and opens no connection of its own.
(() => {
  if (window.top !== window || window.__palaniDepth) return;
  window.__palaniDepth = true;

  const Native = window.WebSocket, rawSend = Native.prototype.send;
  let feed = null;        // Kite's live price connection
  let modes = new Map();  // token → what Kite itself asked for on it: "ltp" | "quote" | "full"
  let want = null;        // instrument the Depth window shows
  let forced = null;      // { ws, token } we switched to full
  let lease = 0;          // the content script renews this; without renewal we let go

  const isOpen = () => feed && feed.readyState === 1;
  const tell = (ws, a, v) => { try { rawSend.call(ws, JSON.stringify({ a, v })); } catch (e) { /* closing */ } };

  function ensure() {
    if (want == null || !isOpen() || modes.get(want) === "full") return;
    if (forced && forced.ws === feed && forced.token === want) return;
    if (!modes.has(want)) tell(feed, "subscribe", [want]);
    tell(feed, "mode", ["full", [want]]);
    forced = { ws: feed, token: want };
  }
  function release() {
    if (!forced) return;
    const { ws, token } = forced;
    forced = null;
    if (ws !== feed || !isOpen()) return; // old connection: nothing to put back
    const m = modes.get(token);
    if (!m) tell(ws, "unsubscribe", [token]);
    else if (m !== "full") tell(ws, "mode", [m, [token]]);
  }

  // Follow what Kite asks for, so it can be put back later
  function noteSent(ws, data) {
    if (typeof data !== "string" || data[0] !== "{") return;
    let m;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (!Array.isArray(m.v) || !["subscribe", "unsubscribe", "mode"].includes(m.a)) return;
    if (ws !== feed) { feed = ws; modes = new Map(); forced = null; }
    const tokens = (m.a === "mode" ? m.v[1] || [] : m.v).map(Number);
    for (const t of tokens) {
      if (m.a === "subscribe") { if (!modes.has(t)) modes.set(t, "quote"); }
      else if (m.a === "unsubscribe") modes.delete(t);
      else modes.set(t, m.v[0]);
    }
    if (want != null && tokens.includes(want)) { forced = null; ensure(); } // Kite changed our instrument: ask again
  }

  // Kite's binary price message: [count] then [length][packet] …; a packet with depth is 184 bytes
  function readDepth(buf) {
    const d = new DataView(buf);
    if (buf.byteLength < 4) return; // heartbeat
    for (let n = d.getInt16(0), i = 0, o = 2; i < n && o + 2 <= buf.byteLength; i++) {
      const len = d.getInt16(o), p = o + 2;
      o = p + len;
      if (len < 184 || o > buf.byteLength || d.getInt32(p) !== want) continue;
      const seg = want & 255, div = seg === 3 ? 1e7 : seg === 6 ? 1e4 : 100;
      const side = (k) => Array.from({ length: 5 }, (_, j) => {
        const q = p + 64 + (k * 5 + j) * 12;
        return { qty: d.getInt32(q), price: d.getInt32(q + 4) / div, orders: d.getUint16(q + 8) };
      });
      show({ token: want, ltp: d.getInt32(p + 4) / div, buy: d.getUint32(p + 20), sell: d.getUint32(p + 24), bids: side(0), asks: side(1) });
    }
  }
  // At most 4 updates a second to the window
  let next = null, timer = null;
  function show(x) {
    next = x;
    if (!timer) timer = setTimeout(() => {
      timer = null;
      if (next.token === want) post({ depth: next });
    }, 250);
  }
  const post = (data) => window.postMessage({ source: "palani-depth", ...data }, location.origin);

  window.WebSocket = new Proxy(Native, {
    construct(target, args, nt) {
      const ws = Reflect.construct(target, args, nt);
      try {
        if (/(^|\.)(zerodha\.com|kite\.trade)$/.test(new URL(String(args[0]), location.href).hostname)) {
          ws.send = function (data) {
            rawSend.call(ws, data);
            try { noteSent(ws, data); } catch (e) { /* never disturb Kite */ }
          };
          ws.addEventListener("message", (e) => {
            if (want == null || ws !== feed) return;
            try {
              if (e.data instanceof ArrayBuffer) readDepth(e.data);
              else if (e.data instanceof Blob) e.data.arrayBuffer().then(readDepth).catch(() => {});
            } catch (err) { /* unknown message */ }
          });
        }
      } catch (e) { /* not Kite's feed */ }
      return ws;
    },
  });

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-depth-want") return;
    const t = Number.isInteger(e.data.token) ? e.data.token : null;
    if (t !== want) { release(); want = t; }
    lease = Date.now();
    ensure();
    if (want != null) post({ feed: !!isOpen() });
  });
  setInterval(() => { if (want != null && Date.now() - lease > 8000) { release(); want = null; } }, 2000);
})();
