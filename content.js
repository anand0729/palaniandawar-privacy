// PalaniAndawar content script: one floating panel on kite.zerodha.com with four views
//   OI    – strike-wise Call/Put OI (Fyers)
//   AVG   – quantity & price averaging calculator (Kite positions / holdings / open orders)
//   Trend – market trend from SuperTrend, EMA 9/21, DMI and day open (Fyers candles)
//   Depth – best 5 buy / sell prices of the chart's instrument (Kite's live feed, via depthbridge.js)
// Shadow DOM so Kite's CSS can't interfere.
(() => {
  if (window.top !== window || document.getElementById("kite-oi-overlay-host")) return;

  const host = document.createElement("div");
  host.id = "kite-oi-overlay-host";
  host.style.cssText = "position:fixed;z-index:2147483646;top:120px;right:16px;";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  const WINDOWS = [
    ["5", "Last 5 mins"], ["10", "Last 10 mins"], ["15", "Last 15 mins"], ["30", "Last 30 mins"],
    ["60", "Last 1 hr"], ["120", "Last 2 hrs"], ["180", "Last 3 hrs"],
    ["open", "Since first fetch today"], ["prev", "vs previous day"],
  ];
  const RES = [["1", "1 min"], ["3", "3 min"], ["5", "5 min"], ["15", "15 min"], ["30", "30 min"], ["60", "1 hour"]];

  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    .p{position:relative;display:flex;flex-direction:column;width:320px;min-width:240px;min-height:60px;max-width:96vw;max-height:94vh;
       font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#e6e6e6;background:rgb(24,24,27);
       border:1px solid #3a3a40;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.45);overflow:hidden}
    .p.min{height:auto!important;min-height:0}
    .win{position:fixed;width:290px;top:150px;right:350px;resize:horizontal;min-width:160px;min-height:0} /* width: drag the corner; height always fits the content */
    #wAV{width:200px} /* compact: fits the space beside Kite's watchlist */
    #wAV .abtns button{font-size:14px;padding:1px 0}
    #wTR{top:430px;width:200px} /* compact, like AVG */
    #wTR .tbody{padding:7px}
    #wTR .tbig{font-size:17px}
    .cl{font-size:15px;line-height:1;padding:1px 8px}
    .cl:hover{background:#e5534b;border-color:#e5534b;color:#fff}
    .view{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:auto}
    .p.sized #vOI .body{flex:1 1 auto;min-height:0;max-height:none}
    .p.sized #vOI .body.vert{display:flex;flex-direction:column}
    .p.sized .vwrap{flex:1 1 auto;height:auto;min-height:120px}
    .p.sized .vlabels{flex:0 0 auto}
    .rz{position:absolute;z-index:5;touch-action:none}
    .rz.r{top:0;right:0;bottom:12px;width:6px;cursor:ew-resize}
    .rz.b{left:0;right:12px;bottom:0;height:6px;cursor:ns-resize}
    .rz.br{right:0;bottom:0;width:14px;height:14px;cursor:nwse-resize;
       background:linear-gradient(135deg,transparent 50%,#6a6a74 50%,#6a6a74 58%,transparent 58%,transparent 70%,#6a6a74 70%,#6a6a74 78%,transparent 78%)}
    .rz.r:hover,.rz.b:hover{background:rgba(56,126,209,.35)}
    .min .rz.b,.min .rz.br{display:none}
    .h{flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:7px 9px;background:#2a2a30;cursor:move;user-select:none;touch-action:none}
    .h b{flex:1;min-width:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    button,select{font:inherit;color:#e6e6e6;background:#3a3a42;border:1px solid #4a4a52;border-radius:5px;padding:2px 6px;cursor:pointer}
    button:hover{background:#4a4a54}
    button:disabled{opacity:.4;cursor:default}
    .tab{font-weight:600;font-size:11px}
    .tab.on{background:#387ed1;border-color:#387ed1;color:#fff}
    .bar{display:flex;gap:6px;align-items:center;padding:6px 9px;border-bottom:1px solid #333;flex-wrap:wrap}
    .meta{padding:4px 9px;color:#aaa;display:flex;justify-content:space-between;gap:6px}
    .body{max-height:60vh;overflow:auto;padding:4px 0}
    .bar,.meta,.sum,.leg,.tbar,.altp{flex:0 0 auto}
    #vOI .meta,#vOI .sum,#vOI .leg{width:0;min-width:100%} /* changing text wraps instead of resizing the panel */
    #m2{flex:0 0 auto;min-width:112px;text-align:right;white-space:nowrap}
    #drag{flex-wrap:wrap}#drag b{min-width:56px}
    .msg{padding:14px 10px;text-align:center;color:#ccc}
    .leg{display:flex;gap:10px;padding:6px 9px;border-top:1px solid #333;color:#aaa;flex-wrap:wrap}
    .sw{display:inline-block;width:10px;height:8px;border-radius:2px;margin-right:3px;vertical-align:middle}
    .ce{background:#e5534b}.pe{background:#46c768}
    .tip{color:#fff;background:#111;border:1px solid #444;padding:4px 6px;border-radius:5px;position:fixed;pointer-events:none;
         white-space:pre;font-size:11px;display:none;z-index:2147483647}
    .min .view{display:none!important}
    .p.out #tTR,.p.out #lay,.p.out #lpd,.p.out #l15,.p.out #out,.p.out #ref,.p.out #min,.p.out #inf,.p:not(.out) #in,.p:not(.out) #tDP2{display:none!important}
    #ref,#inf{padding:4px 6px}
    #inf.on{background:#387ed1;border-color:#387ed1;color:#fff}
    .p.out #inf{display:none}
    #wIN{width:400px;max-width:96vw;resize:none;background:rgb(24,24,27)!important} /* always solid, whatever the opacity setting */
    .ibody{padding:8px 9px;overflow:auto}
    .ibody table{width:100%;border-collapse:collapse;margin-bottom:8px}
    .ibody th{text-align:left;color:#999;font-weight:600;font-size:11px;padding:3px 5px;border-bottom:1px solid #4a4a52}
    .ibody td{padding:4px 5px;border-bottom:1px solid #333;vertical-align:top}
    .ibody td:first-child{white-space:nowrap;font-weight:600}
    .ibody td.g,.ibody td.r{white-space:nowrap}
    .inote{color:#999;font-size:11px}
    #in{display:flex;align-items:center;padding:3px 7px;background:#387ed1;border-color:#387ed1;color:#fff}
    .p.out.min .rz{display:none}
    .inc{position:absolute;background:repeating-linear-gradient(45deg,rgba(255,255,255,.55) 0 2px,transparent 2px 4px)}
    .dec{position:absolute;border:1px dashed rgba(255,255,255,.6)}

    .sum{padding:0 9px 5px;color:#aaa;font-size:11px;line-height:1.5}
    .sum b{color:#e6e6e6;font-weight:600}

    /* OI vertical */
    .vwrap{position:relative;display:flex;align-items:flex-end;gap:4px;height:210px;padding:16px 10px 0;border-bottom:1px solid #444}
    .col{flex:1;display:flex;align-items:flex-end;justify-content:center;gap:1px;height:100%;min-width:14px}
    .vb{width:45%;max-width:12px;border-radius:2px 2px 0 0;position:relative;min-height:1px}
    .vb .inc{left:0;right:0;top:0}
    .vb .dec{left:-1px;right:-1px;bottom:100%;border-bottom:none}
    .vlabels{display:flex;gap:4px;padding:3px 10px 4px}
    .vlabels span{flex:1;min-width:14px;text-align:center;font-size:10px;color:#bbb;writing-mode:vertical-rl;transform:rotate(180deg);height:40px}
    .vlabels span.atm{color:#ffd54f;font-weight:600}
    .vlabels span.lsup{color:#46c768;font-weight:700}.vlabels span.lres{color:#e5534b;font-weight:700}
    .vspot{position:absolute;top:0;bottom:0;border-left:1px dashed #4fc3f7;pointer-events:none}
    .vspot i{position:absolute;top:0;left:3px;color:#4fc3f7;font-size:10px;font-style:normal;white-space:nowrap}

    .col[data-k],.vlabels span{cursor:pointer}
    .col[data-k]:hover{background:rgba(255,255,255,.07)}
    .vlabels span:hover{color:#fff;text-decoration:underline}
    #pick{position:fixed;z-index:20;display:flex;gap:4px;padding:5px;background:#111;border:1px solid #4a4a52;border-radius:6px;font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif}
    #pick .pe{color:#46c768}#pick .ce{color:#e5534b}

    /* AVG */
    .altp{padding:5px 9px;gap:6px;border-bottom:1px solid #333;color:#aaa;display:flex;justify-content:space-between;align-items:center}
    .altp b{color:#e6e6e6}
    .abody{padding:8px 9px}
    table{width:100%;border-collapse:collapse}
    th{text-align:left;font-weight:500;color:#888;font-size:10px;padding-bottom:3px}
    td{padding:2px}
    td.lbl{width:26px;color:#999;font-size:10px;white-space:nowrap}
    td.act{width:34px;white-space:nowrap;text-align:right}
    input{width:100%;min-width:0;padding:4px 5px;border:1px solid #4a4a52;border-radius:4px;font:inherit;color:#e6e6e6;background:#1f1f24}
    input:focus{outline:none;border-color:#387ed1}
    input[readonly]{background:#2a2a30;border-color:#3a3a40}
    tr.ord input{background:#3a3220;border-color:#6b5a2e}
    tr.off input{opacity:.4;text-decoration:line-through}
    .ib{background:none;border:none;cursor:pointer;font-size:14px;line-height:1;padding:2px 3px;color:#6aa6ef}
    .ib.x{color:#e5534b}
    .pin{opacity:.4}.pin.on{opacity:1}
    .abtns{display:flex;gap:4px;margin-top:6px}
    .abtns button{flex:1}
    .res{margin-top:8px;background:#202026;border:1px solid #333;border-radius:6px;padding:6px 8px}
    .res div{display:flex;justify-content:space-between;gap:6px;padding:1px 0}
    .res .big{font-size:14px;font-weight:700;color:#6aa6ef}
    .res .sub{color:#888;font-size:11px}
    .g{color:#46c768}.r{color:#e5534b}
    .st{font-size:10px;color:#888;padding:0 9px 7px}
    .st:empty{display:none}

    /* Trend */
    .tbar{display:flex;gap:6px;align-items:center;padding:6px 9px;border-bottom:1px solid #333;color:#aaa}
    .tbar span{flex:1;text-align:right}
    .tbody{padding:9px}
    .card{background:#151a24;border:1px solid #2a3140;border-left:4px solid #888;border-radius:8px;padding:9px 11px}
    .card.bull{border-left-color:#22b45e}.card.bear{border-left-color:#e5534b}.card.side{border-left-color:#e0a82e}
    .tbig{font-size:21px;font-weight:700;margin:3px 0 2px}
    .bull .tbig{color:#22b45e}.bear .tbig{color:#e5534b}.side .tbig{color:#e0a82e}
    .tm{color:#8a90a0}
    .chips{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:6px}
    .chip{white-space:nowrap}.chip.up{color:#22b45e}.chip.dn{color:#e5534b}
    .terr{color:#e0a82e;padding-top:6px;font-size:11px}

    #vOI .bar{gap:4px;padding:5px 7px}
    #vOI .bar select{font-size:11px;padding:1px 1px;width:auto}
    #vOI .bar #und{max-width:92px}#vOI .bar #exp{min-width:84px}#vOI .bar #mode{width:104px}
    #vOI .bar .tab{padding:2px 5px}
    .dpb svg{pointer-events:none}.dpb.on path{stroke:#fff}
    #drag{gap:3px}#drag .tab{padding:2px 5px}

    /* Depth */
    #wDP{width:270px;top:150px;right:660px;resize:both;min-width:260px;min-height:120px} /* drag the corner: width and height, rows stretch */
    #dBody{flex:1 0 auto;display:flex;flex-direction:column;padding:4px 0 8px;font-variant-numeric:tabular-nums}
    #dBody table{table-layout:fixed;flex:1 0 auto}#dBody .dbar,#dBody .dtot,#dBody .dgap{flex:0 0 auto}
    #dBody th{padding:2px 4px 4px 3px;font-size:10px;letter-spacing:-.1px;white-space:nowrap}
    #dBody td{padding:3px 4px;white-space:nowrap}
    #dBody .dn{width:22px;text-align:center;color:#999;background:#26262c}
    #dBody .rt{text-align:right}
    #dBody .top{font-weight:700}
    .dbar{display:flex;height:4px;margin:7px 9px 3px;border-radius:2px;overflow:hidden;background:#e5534b}
    .dbar i{background:#46c768}
    .dtot{display:flex;justify-content:space-between;padding:0 9px}
    .dgap{padding:4px 9px 0;color:#aaa;font-size:11px}

    /* Alerts */
    #toasts{position:fixed;top:64px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;z-index:2147483647;pointer-events:none}
    .toast{font:600 14px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:#1b1b20;border:1px solid #4a4a52;border-left:5px solid #e0a82e;
       border-radius:8px;padding:9px 14px;box-shadow:0 8px 24px rgba(0,0,0,.5);white-space:nowrap}
    .toast.up{border-left-color:#22b45e}.toast.dn{border-left-color:#e5534b}
  </style>
  <div class="p" id="p">
    <div class="h" id="drag"><b id="title">OI</b>
      <button id="tAV" class="tab" title="Open / close the average calculator window">AVG</button>
      <button id="tTR" class="tab" title="Open / close the market trend window">Trend</button>
      <button id="tDP2" class="tab dpb" title="Open / close the market depth window (no Fyers needed)" aria-label="Market depth"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" style="display:block"><path stroke="#46c768" d="M10 5H2M10 12H5M10 19H7"/><path stroke="#ff7b73" d="M14 5h3M14 12h8M14 19h5"/></svg></button>
      <button id="lay" class="tab" title="Show OI bars on the Kite chart (index charts)">Chart</button>
      <button id="lpd" class="tab" title="Show the previous day's high / low on the Kite index chart">Prev Day</button>
      <button id="l15" class="tab" title="Show the first 15 minutes' high / low on the Kite index chart (after 9:31)">15 Min</button>
      <button id="in" title="Login with Fyers" aria-label="Login with Fyers"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5M9 17l5-5-5-5M14 12H3"/></svg></button>
      <button id="inf" title="What do these words mean?" aria-label="Help"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" style="display:block"><circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7v.01"/></svg></button>
      <button id="ref" title="Refresh now (OI, and AVG / Trend if open)" aria-label="Refresh now"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M21 3v6h-6M3 21v-6h6M20.5 9A9 9 0 0 0 5.6 5.6L3 8M3.5 15a9 9 0 0 0 14.9 3.4L21 16"/></svg></button>
      <button id="min" title="Minimise / restore">–</button>
      <button id="out" title="Log out of Fyers (click twice)">⏻</button>
    </div>

    <div class="view" id="vOI">
      <div class="bar">
        <select id="und">
          <option>NIFTY</option><option>BANKNIFTY</option><option>FINNIFTY</option><option>MIDCPNIFTY</option><option>SENSEX</option>
        </select>
        <select id="exp"></select>
        <select id="mode" title="OI change window (striped / dashed part)">
          ${WINDOWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
        </select>
        <button id="cmp" class="tab" title="Show only ATM ±3 strikes">±3</button>
        <button id="tDP" class="tab dpb" title="Open / close the market depth window (no Fyers needed)" aria-label="Market depth"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" style="display:block"><path stroke="#46c768" d="M10 5H2M10 12H5M10 19H7"/><path stroke="#ff7b73" d="M14 5h3M14 12h8M14 19h5"/></svg></button>
        <button id="alr" class="tab" title="Sound + message when price reaches support / resistance, or the trend flips">🔔</button>
      </div>
      <div class="meta"><span id="m1"></span><span id="m2"></span></div>
      <div class="sum" id="sum"></div>
      <div class="body" id="body"></div>
      <div class="leg">
        <span><i class="sw pe"></i>Put OI</span><span><i class="sw ce"></i>Call OI</span>
        <span>▨ increase</span><span>┆ decrease</span><span id="chg"></span><span id="oic" data-tip="When the OI numbers from Fyers last changed,
and the usual time between changes today.
We check only at each refresh, so it cannot show less than your refresh time."></span><span id="ovl"></span>
      </div>
    </div>

    <div class="rz r" data-rz="r" title="Drag to resize width"></div>
    <div class="rz b" data-rz="b" title="Drag to resize height"></div>
    <div class="rz br" data-rz="br" title="Drag to resize · double-click to reset size"></div>
  </div>
  <div class="p win" id="wAV" hidden>
    <div class="h wh" data-win="AV" title="Drag to move"><b>AVG</b><button class="cl" data-close="AV" title="Close">×</button></div>
    <div class="view" id="vAV">
      <div class="altp"><span id="aSym">—</span>
        <span>LTP <b id="aLtp">—</b><button class="ib pin" id="aPin" title="Pin to this instrument">📌</button></span></div>
      <div class="abody">
        <table><tbody id="aRows"></tbody></table>
        <div class="abtns">
          <button id="aAdd" title="Add a buy row">＋</button><button id="aUse" title="Add a row at the current price (LTP)">◎</button><button id="aClr" title="Clear all rows">⟲</button>
        </div>
        <div class="res" id="aRes"></div>
      </div>
      <div class="st" id="aSt"></div>
    </div>

  </div>
  <div class="p win" id="wTR" hidden>
    <div class="h wh" data-win="TR" title="Drag to move"><b id="tTitle">Trend</b><button class="cl" data-close="TR" title="Close">×</button></div>
    <div class="view" id="vTR">
      <div class="tbar"><select id="tRes" title="Candle size">${RES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>
        <span id="tUpd"></span></div>
      <div class="tbody" id="tBody"></div>
    </div>
  </div>
  <div class="p win" id="wDP" hidden>
    <div class="h wh" data-win="DP" title="Drag to move"><b id="dTitle">Depth</b><button class="cl" data-close="DP" title="Close">×</button></div>
    <div class="view"><div class="altp"><span>LTP</span><b id="dLtp">—</b></div><div id="dBody"></div></div>
  </div>
  <div class="p win" id="wIN" hidden>
    <div class="h wh" data-win="IN" title="Drag to move"><b>What it means</b><button class="cl" id="infX" title="Close">×</button></div>
    <div class="view"><div class="ibody">
      <table><thead><tr><th>You see</th><th>What happened</th><th>Usually means</th></tr></thead><tbody>
        <tr><td class="g">Put writing</td><td>Put OI went up. Sellers expect price to stay above this strike.</td><td class="g">▲ bullish</td></tr>
        <tr><td class="r">Put unwinding</td><td>Put OI went down. Support at this strike is getting weaker.</td><td class="r">▼ bearish</td></tr>
        <tr><td class="r">Call writing</td><td>Call OI went up. Sellers expect price to stay below this strike.</td><td class="r">▼ bearish</td></tr>
        <tr><td class="g">Call unwinding</td><td>Call OI went down. The ceiling at this strike is getting weaker.</td><td class="g">▲ bullish</td></tr>
      </tbody></table>
      <table><thead><tr><th>Right now</th><th>Put OI change</th><th>Call OI change</th><th>Result</th></tr></thead><tbody id="iNow"></tbody></table>
      <table><thead><tr><th>Word</th><th>Meaning</th></tr></thead><tbody>
        <tr><td>OI</td><td>Open Interest: option contracts still open.</td></tr>
        <tr><td>S / R</td><td>Support / Resistance: strike with the most Put OI / Call OI.</td></tr>
        <tr><td>PCR</td><td>Put OI ÷ Call OI. Above 1 = more Puts open, below 1 = more Calls open.</td></tr>
        <tr><td>Scalp</td><td>Easiest Call and Put to get in and out of: small buy-sell gap, high volume, moves well with the index. It does not say which one to buy.</td></tr>
        <tr><td>VIX</td><td>Expected market movement. Rising = bigger moves expected, either way.</td></tr>
        <tr><td>K / L / Cr</td><td>Thousand / Lakh / Crore.</td></tr>
      </tbody></table>
      <div class="inote">The line names only the biggest Put and Call change. ▲ / ▼ adds up all the strikes loaded, so it can differ from the names. ◆ neutral = Puts and Calls nearly balanced. Every option has a buyer and a seller, so this is only a hint, not trading advice.</div>
    </div></div>
  </div>
  <div class="tip" id="tip"></div>
  <div id="pick" hidden></div>
  <div id="toasts"></div>`;

  const $ = (id) => root.getElementById(id);
  const fmt = (n) => {
    const a = Math.abs(n);
    if (a >= 1e7) return (n / 1e7).toFixed(2) + "Cr";
    if (a >= 1e5) return (n / 1e5).toFixed(2) + "L";
    if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(n);
  };
  const hhmm = (t) => new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const send = (type, value) => chrome.runtime.sendMessage({ type, value }).catch(() => {});
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const ui = { mode: "5", chartOi: true, linePd: true, line15: true, alerts: false, avgOpen: false, trendOpen: false, depthOpen: false, opacity: 96, intervalSec: 30, trendRes: "5", size: null, compact: false,
               min: false, loggedIn: true, loggingIn: false, loginErr: "" };
  let nextAt = Date.now() + 30000;
  let lastSnap = null, oiTitle = "OI";

  // Keep Kite's keyboard shortcuts (B/S/…) from firing while typing in the panel
  ["keydown", "keyup", "keypress"].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

  // ---- views ----
  const isMin = () => $("p").classList.contains("min");
  const istDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  function setTitle() {
    const t = ui.loggedIn ? oiTitle : ui.loggingIn ? "Logging in…" : ui.loginErr ? "⚠ " + ui.loginErr : "Logged out";
    $("title").textContent = t; $("title").title = t;
    $("tTitle").textContent = `${lastSnap?.underlying || "Market"} Trend`;
  }
  function applyLook() {
    const p = $("p"), op = Math.min(100, Math.max(20, ui.opacity)) / 100;
    root.querySelectorAll(".p").forEach((el) => (el.style.background = `rgba(24,24,27,${op})`));
    // Logged out: only a small header with AVG and the login icon (opens up while logging in)
    const shut = !ui.loggedIn && !ui.loggingIn;
    p.classList.toggle("out", !ui.loggedIn);
    p.classList.toggle("min", ui.loggedIn ? ui.min : shut);
    $("min").textContent = ui.min ? "□" : "–";
    $("min").title = ui.min ? "Maximise" : "Minimise";
    const w = shut ? 240 : ui.size?.w, h = ui.size?.h;
    p.style.width = w ? w + "px" : "auto";
    p.style.minWidth = w ? "" : ui.compact ? "300px" : "420px";
    p.style.height = h ? h + "px" : "";
    p.classList.toggle("sized", !!h);
    $("mode").value = ui.mode;
    $("tRes").value = ui.trendRes;
    $("wAV").hidden = !ui.avgOpen;
    $("wTR").hidden = !ui.trendOpen || !ui.loggedIn;
    $("wDP").hidden = !ui.depthOpen;
    for (const id of ["tDP", "tDP2"]) $(id).classList.toggle("on", ui.depthOpen);
    $("tAV").classList.toggle("on", ui.avgOpen);
    $("tTR").classList.toggle("on", ui.trendOpen);
    $("cmp").classList.toggle("on", ui.compact);
    $("lay").classList.toggle("on", ui.chartOi);
    $("lpd").classList.toggle("on", ui.linePd);
    $("l15").classList.toggle("on", ui.line15);
    $("alr").classList.toggle("on", ui.alerts);
    syncOverlay();
    setTitle();
  }
  // AVG, Trend and Depth open in their own small windows (AVG / Trend buttons toggle, × closes)
  function toggleWin(k, open) {
    const key = { AV: "avgOpen", TR: "trendOpen", DP: "depthOpen" }[k];
    ui[key] = open ?? !ui[key];
    chrome.storage.local.set({ ["panel" + k]: ui[key] });
    applyLook();
    if (k === "DP") depthSync();
    if (ui[key]) onShown(k);
  }
  function onShown(k) {
    if (k === "oi" && !isMin()) send("tick"); // fresh OI (background skips it if fetched < 20 s ago)
    if (k === "AV" && ui.avgOpen) { avgRefresh(true); avgLtp(); avgSync(); }
    if (k === "TR" && ui.trendOpen && ui.loggedIn) { chrome.storage.local.get(["trend", "trendError", "status"]).then(renderTrend); send("trend"); }
  }
  function setLoggedIn(on) {
    if (on === ui.loggedIn) return;
    ui.loggedIn = on; ui.loggingIn = false; ui.loginErr = "";
    if (!on) toggleInfo(false);
    if (on) { ui.min = false; chrome.storage.local.set({ panelMin: false }); } // login opens the panel
    applyLook(); keepOnScreen();
    if (on) { onShown("oi"); onShown("TR"); }
    avgSync();
  }
  async function doLogin() {
    ui.loggingIn = true; ui.loginErr = ""; applyLook(); keepOnScreen();
    $("body").innerHTML = `<div class="msg">Finish the login in the Fyers window…</div>`;
    const r = await send("login");
    ui.loggingIn = false;
    if (!ui.loggedIn && !r?.ok && !r?.cancelled) ui.loginErr = r?.error || "Login failed";
    chrome.storage.local.get("snapshot").then((v) => render(v.snapshot)); // also clears the "Finish the login" message
  }
  $("in").onclick = () => { if (!ui.loggingIn) doLogin(); };
  // Help window: opens beside the panel
  function toggleInfo(open) {
    const w = $("wIN");
    w.hidden = !open; $("inf").classList.toggle("on", open);
    if (!open) return;
    const h = host.getBoundingClientRect(), b = w.getBoundingClientRect();
    const left = h.right + 8 + b.width <= innerWidth ? h.right + 8 : h.left - b.width - 8;
    Object.assign(w.style, { right: "auto",
      left: Math.max(0, Math.min(innerWidth - b.width, left)) + "px",
      top: Math.max(0, Math.min(innerHeight - b.height, h.top)) + "px" });
  }
  $("inf").onclick = () => toggleInfo($("wIN").hidden);
  $("infX").onclick = () => toggleInfo(false);
  $("tAV").onclick = () => toggleWin("AV");
  $("tTR").onclick = () => toggleWin("TR");
  $("tDP").onclick = $("tDP2").onclick = () => toggleWin("DP");
  root.addEventListener("click", (e) => {
    const c = e.target.closest?.("[data-close]");
    if (c) toggleWin(c.dataset.close, false);
  });

  // ---- drag + minimise (position remembered) ----
  chrome.storage.local.get(["panelPos", "panelMin", "deltaMode", "chartOi", "chartLines", "linePd", "line15", "alertsOn", "levels", "trend", "opacity", "intervalSec", "trendRes", "panelSize", "panelCompact", "panelAV", "panelTR", "panelDP", "winPosAV", "winPosTR", "winPosDP", "winSizeAV", "winSizeTR", "winSizeDP", "tokenDate"]).then((v) => {
    ui.loggedIn = v.tokenDate === istDate();
    if (v.panelPos) Object.assign(host.style, { top: v.panelPos.top, right: "auto", left: v.panelPos.left });
    ui.min = !!v.panelMin;
    if (v.deltaMode) ui.mode = v.deltaMode;
    ui.chartOi = v.chartOi !== false; // on unless switched off
    ui.linePd = v.linePd ?? (v.chartLines !== false); // on unless switched off (chartLines = the old single Lines button)
    ui.line15 = v.line15 ?? (v.chartLines !== false);
    ui.alerts = !!v.alertsOn;
    levels = v.levels || null;
    trendAlert(v.trend, true);
    if (v.opacity != null) ui.opacity = +v.opacity;
    if (v.intervalSec) ui.intervalSec = +v.intervalSec;
    ui.avgOpen = !!v.panelAV; ui.trendOpen = !!v.panelTR; ui.depthOpen = !!v.panelDP;
    for (const k of ["AV", "TR", "DP"]) {
      const pos = v["winPos" + k];
      if (pos) Object.assign($("w" + k).style, { top: pos.top, left: pos.left, right: "auto" });
      const sz = v["winSize" + k];
      if (sz && k === "DP" && sz.h) $("wDP").style.height = sz.h + "px";
      if (sz) $("w" + k).style.width = sz.w + "px"; // older saved heights are ignored so windows fit their content
    }
    if (v.trendRes) ui.trendRes = String(v.trendRes);
    if (v.panelSize) ui.size = v.panelSize;
    ui.compact = !!v.panelCompact;
    applyLook();
    keepOnScreen();
    onShown("oi"); onShown("AV"); onShown("TR");
    depthSync();
  });
  // Move: drag the header. Resize: drag the right edge, bottom edge or corner (pointer events → mouse, pen, touch).
  function keepOnScreen() {
    const r = host.getBoundingClientRect();
    if (host.style.left && host.style.left !== "auto") {
      host.style.left = Math.max(0, Math.min(innerWidth - Math.min(r.width, 120), r.left)) + "px";
    }
    host.style.top = Math.max(0, Math.min(innerHeight - 36, r.top)) + "px";
  }
  addEventListener("resize", keepOnScreen);

  function track(e, onMove, onEnd) {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev) => onMove(ev);
    const up = () => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      onEnd();
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  $("drag").addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button,select")) return;
    const r = host.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    track(e, (ev) => {
      backTop = null; // moved by hand: stay there
      host.style.left = Math.max(0, Math.min(innerWidth - 120, ev.clientX - dx)) + "px";
      host.style.top = Math.max(0, Math.min(innerHeight - 36, ev.clientY - dy)) + "px";
      host.style.right = "auto";
    }, () => chrome.storage.local.set({ panelPos: { top: host.style.top, left: host.style.left } }));
  });
  root.querySelectorAll(".wh").forEach((hd) => {
    hd.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button,select")) return;
      const w = hd.parentElement, r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      track(e, (ev) => {
        w.style.left = Math.max(0, Math.min(innerWidth - 120, ev.clientX - dx)) + "px";
        w.style.top = Math.max(0, Math.min(innerHeight - 36, ev.clientY - dy)) + "px";
        w.style.right = "auto";
      }, () => chrome.storage.local.set({ ["winPos" + hd.dataset.win]: { top: w.style.top, left: w.style.left } }));
    });
  });
  // Remember a window's size once the user has resized it (the browser sets its inline width/height)
  for (const k of ["AV", "TR", "DP"]) {
    const w = $("w" + k);
    let t = null;
    new ResizeObserver(() => {
      if (w.hidden || !w.style.width) return;
      clearTimeout(t);
      t = setTimeout(() => chrome.storage.local.set({ ["winSize" + k]: { w: w.offsetWidth, ...(k === "DP" && w.style.height ? { h: w.offsetHeight } : {}) } }), 400);
    }).observe(w);
  }
  root.querySelectorAll(".rz").forEach((h) => {
    h.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const p = $("p"), r = p.getBoundingClientRect(), kind = h.dataset.rz;
      const sx = e.clientX, sy = e.clientY;
      // pin the panel by its left/top so it grows right/down
      const hr = host.getBoundingClientRect();
      Object.assign(host.style, { left: hr.left + "px", top: hr.top + "px", right: "auto" });
      const size = { w: Math.round(r.width), h: ui.size?.h || null };
      track(e, (ev) => {
        if (kind !== "b") size.w = Math.round(Math.max(240, Math.min(innerWidth - hr.left - 4, r.width + ev.clientX - sx)));
        if (kind !== "r") size.h = Math.round(Math.max(120, Math.min(innerHeight - hr.top - 4, r.height + ev.clientY - sy)));
        ui.size = { ...size };
        applyLook();
      }, () => chrome.storage.local.set({ panelSize: ui.size, panelPos: { top: host.style.top, left: host.style.left } }));
    });
  });
  root.querySelector(".rz.br").addEventListener("dblclick", () => {
    ui.size = null; applyLook(); chrome.storage.local.remove("panelSize");
  });
  // Minimise / restore. A panel near the bottom moves up to fit when restored, and goes back when minimised.
  let backTop = null;
  $("min").onclick = () => {
    ui.min = !ui.min;
    applyLook();
    if (ui.min) { if (backTop != null) host.style.top = backTop; backTop = null; }
    else {
      const r = host.getBoundingClientRect();
      if (r.bottom > innerHeight) { backTop = host.style.top; host.style.top = Math.max(0, innerHeight - r.height) + "px"; }
    }
    chrome.storage.local.set({ panelMin: ui.min });
    onShown("oi");
  };
  $("lay").onclick = () => { ui.chartOi = !ui.chartOi; chrome.storage.local.set({ chartOi: ui.chartOi }); applyLook(); };
  for (const [id, key] of [["lpd", "linePd"], ["l15", "line15"]])
    $(id).onclick = () => { ui[key] = !ui[key]; chrome.storage.local.set({ [key]: ui[key] }); applyLook(); if (ui[key] && ovWanted) send("levels"); };
  $("alr").onclick = () => {
    ui.alerts = !ui.alerts;
    chrome.storage.local.set({ alertsOn: ui.alerts });
    applyLook();
    if (ui.alerts) { beep(true); if (ui.loggedIn) { send("tick"); send("trend"); } } // the click also lets Chrome play sound on this page
  };
  $("ref").onclick = () => {
    nextAt = Date.now() + ui.intervalSec * 1000;
    send("refresh");
    if (ui.avgOpen) avgSync();
    if (ui.trendOpen) send("trend", "force");
  };
  $("out").onclick = () => { if (confirmOut()) send("logout"); };
  $("cmp").onclick = () => {
    ui.compact = !ui.compact;
    chrome.storage.local.set({ panelCompact: ui.compact });
    chrome.storage.local.get("snapshot").then((v) => render(v.snapshot));
  };
  function confirmOut() {
    const b = $("out");
    if (b.dataset.arm) { delete b.dataset.arm; b.textContent = "⏻"; return true; }
    b.dataset.arm = "1"; b.textContent = "Log out?";
    setTimeout(() => { delete b.dataset.arm; b.textContent = "⏻"; }, 3000);
    return false;
  }
  $("und").onchange = (e) => chrome.storage.local.set({ underlying: e.target.value, expiryTs: "", autoDetect: false });
  $("exp").onchange = (e) => chrome.storage.local.set({ expiryTs: e.target.value });
  $("mode").onchange = (e) => chrome.storage.local.set({ deltaMode: e.target.value });
  $("tRes").onchange = (e) => { $("tUpd").textContent = "…"; chrome.storage.local.set({ trendRes: e.target.value }); };

  // ---- tooltip ----
  const tip = $("tip");
  root.addEventListener("mousemove", (e) => {
    const el = e.composedPath().find((n) => n.dataset && n.dataset.tip);
    if (!el) { tip.style.display = "none"; return; }
    tip.textContent = el.dataset.tip;
    tip.style.display = "block";
    const left = e.clientX - tip.offsetWidth - 12;
    tip.style.left = (left < 0 ? e.clientX + 12 : left) + "px";
    tip.style.top = e.clientY + 10 + "px";
  });

  // =====================================================================
  // OI view
  // =====================================================================
  function deltaSource(snap, history) {
    if (ui.mode === "prev") {
      const m = {};
      for (const r of snap.rows) m[r.strike] = [r.ce?.ch || 0, r.pe?.ch || 0];
      return { cur: null, base: m, prev: true, since: null };
    }
    const pts = history && history.key === snap.historyKey ? history.points : [];
    if (!pts.length) return { base: null, since: null };
    let ref = pts[0];
    if (ui.mode !== "open") {
      const target = snap.at - +ui.mode * 60000;
      for (const p of pts) { if (p.at <= target + 20000) ref = p; else break; }
    }
    return { base: ref.oi, since: ref.at };
  }
  function delta(src, r, side) {
    const i = side === "ce" ? 0 : 1;
    if (!src.base) return 0;
    if (src.prev) return src.base[r.strike]?.[i] || 0;
    const b = src.base[r.strike]?.[i];
    return b == null ? 0 : (r[side]?.oi || 0) - b;
  }
  function tipFor(r, dc, dp) {
    const s = (d) => `${d >= 0 ? "+" : ""}${fmt(d)}`;
    return `${r.strike}\nCall OI ${fmt(r.ce?.oi || 0)}  (${s(dc)})  LTP ${r.ce?.ltp ?? "–"}` +
           `\nPut  OI ${fmt(r.pe?.oi || 0)}  (${s(dp)})  LTP ${r.pe?.ltp ?? "–"}` +
           `\nClick to open its chart: left half = Put, right half = Call`;
  }
  function changeMarks(oi, d) { // vertical bars: striped top = OI added, dashed box above = OI removed
    if (d > 0 && oi > 0) return `<i class="inc" style="height:${Math.min(100, (d / oi) * 100)}%"></i>`;
    if (d < 0) return `<i class="dec" style="height:${Math.min(200, (-d / Math.max(oi, 1)) * 100)}%"></i>`;
    return "";
  }

  const sgn = (d) => (d === 0 ? "0" : (d > 0 ? "+" : "−") + fmt(Math.abs(d)));
  function renderVertical(snap, src, max, step, sr) {
    const rows = [...snap.rows].reverse();
    let cols = "", labels = "";
    for (const r of rows) {
      const dc = delta(src, r, "ce"), dp = delta(src, r, "pe");
      const atm = snap.spot != null && Math.abs(r.strike - snap.spot) < step / 2;
      const bar = (cls, oi, d) =>
        `<div class="vb ${cls}" style="height:${(oi / max) * 85}%">${changeMarks(oi, d)}</div>`;
      cols += `<div class="col" data-k="${r.strike}" data-tip="${tipFor(r, dc, dp)}">${bar("pe", r.pe?.oi || 0, dp)}${bar("ce", r.ce?.oi || 0, dc)}</div>`;
      const lc = sr.S === r.strike ? "lsup" : sr.R === r.strike ? "lres" : atm ? "atm" : "";
      labels += `<span class="${lc}" data-k="${r.strike}" data-tip="Click to open its chart">${r.strike}</span>`; // S/R named in the line above; here only coloured
    }
    let spotHtml = "";
    if (snap.spot != null && rows.length > 1) {
      const lo = rows[0].strike, hi = rows[rows.length - 1].strike;
      if (snap.spot >= lo && snap.spot <= hi) {
        const frac = (snap.spot - lo) / (hi - lo);
        const n = rows.length;
        const pct = ((0.5 + frac * (n - 1)) / n) * 100;
        spotHtml = `<div class="vspot" style="left:calc(10px + (100% - 20px) * ${pct / 100})"><i>${snap.spot}</i></div>`;
      }
    }
    // Fills the panel width (so resizing shrinks/expands it); scrolls only when strikes get too narrow
    const minW = rows.length * 22 + 20;
    return `<div class="vwrap" style="min-width:${minW}px">${cols}${spotHtml}</div>
            <div class="vlabels" style="min-width:${minW}px">${labels}</div>`;
  }
  function statusView(st, enabled) {
    if (enabled === false) return `<div class="msg">Panel is switched off (toolbar icon → Settings → Show panel on Kite).</div>`;
    if (!st) return `<div class="msg">Starting…</div>`;
    if (st.status === "need_login" || st.status === "logged_out")
      return `<div class="msg">Today's Fyers login needed.<br><br><button class="login">Login with Fyers</button></div>`;
    if (st.status === "error") return `<div class="msg">⚠ ${esc(st.message || "Error")}<br><br><button class="login">Login again</button></div>`;
    return null;
  }
  // ---- click a strike → open that option in the selected Kite chart ----
  //   over the bars: left half (green) = Put, right half (red) = Call · strike number: choose PE / CE
  // Fyers "BSE:SENSEX26D0383000CE" is Kite's own name after the colon. Fyers' token is exchange (2 digits) + segment (2)
  // + expiry (6) + exchange token; Kite's is exchange token × 256 + 2 (NFO) or 5 (BFO).
  function kiteOption(o) {
    const s = /^(NSE|BSE):([A-Z0-9]+(?:CE|PE))$/.exec(o?.symbol || ""), t = /^1[0-9]11\d{6}(\d+)$/.exec(o?.fyToken || "");
    if (!s || !t) return null;
    const bse = s[1] === "BSE";
    return { seg: bse ? "BFO-OPT" : "NFO-OPT", sym: s[2], token: +t[1] * 256 + (bse ? 5 : 2) };
  }
  function openOption(strike, side) {
    $("pick").hidden = true;
    const k = kiteOption(lastSnap?.rows.find((r) => r.strike === strike)?.[side]);
    if (!k) return toast("Can't open this chart yet. Press refresh in the panel and try again.", "");
    window.postMessage({ source: "palani-open", ...k }, location.origin);
  }
  window.addEventListener("message", (e) => {
    if (e.source === window && e.data?.source === "palani-bridge" && e.data.opened === false) toast(`Could not open the chart: ${e.data.reason}`, "");
  });
  $("body").addEventListener("click", (e) => {
    const el = e.target.closest?.("[data-k]");
    if (!el) return;
    const strike = +el.dataset.k;
    if (el.classList.contains("col")) {
      const r = el.getBoundingClientRect();
      return openOption(strike, e.clientX < r.left + r.width / 2 ? "pe" : "ce");
    }
    const p = $("pick");
    p.innerHTML = `<button class="pe">${strike} PE</button><button class="ce">${strike} CE</button>`;
    for (const side of ["pe", "ce"]) p.querySelector("." + side).onclick = () => openOption(strike, side);
    p.hidden = false;
    tip.style.display = "none";
    p.style.left = Math.max(4, Math.min(e.clientX - p.offsetWidth / 2, innerWidth - p.offsetWidth - 4)) + "px";
    p.style.top = Math.max(4, e.clientY - p.offsetHeight - 10) + "px";
  });
  window.addEventListener("pointerdown", (e) => {
    if (!e.composedPath().includes($("pick"))) $("pick").hidden = true;
  }, true);

  function wireLogin() {
    root.querySelectorAll(".login").forEach((lb) => {
      lb.onclick = () => { lb.textContent = "Opening Fyers…"; doLogin(); };
    });
  }

  // The stored point from about 5 minutes ago (null until there is one)
  function fiveMinAgo(snap, history) {
    const pts = history && history.key === snap.historyKey ? history.points : [];
    let ref = null;
    for (const p of pts) { if (p.at <= snap.at - 5 * 60000 + 20000) ref = p; else break; }
    return !ref || snap.at - ref.at < 4 * 60000 ? null : ref;
  }
  // Value now, with ▲/▼ vs about 5 minutes ago
  function withArrow(now, old) {
    if (old == null) return now.toFixed(2);
    const arrow = now > old + 0.005 ? "▲" : now < old - 0.005 ? "▼" : "=";
    return `${now.toFixed(2)} ${arrow} (5m ${old.toFixed(2)})`;
  }
  function pcrText(snap, history) {
    if (!snap.callOi) return "–";
    const t = fiveMinAgo(snap, history)?.t;
    return withArrow(snap.putOi / snap.callOi, t?.[0] ? t[1] / t[0] : null);
  }
  const vixText = (snap, history) => withArrow(+snap.vix, fiveMinAgo(snap, history)?.v);

  // Easiest Call and Put to scalp: near the index, busy, and the index must move least to pay back the buy-sell gap.
  // "Pay back" = gap ÷ delta, in index points. Says nothing about direction.
  function scalpPick(snap, side) {
    if (!(snap.spot > 0)) return null;
    const all = snap.rows.filter((r) => r[side]?.bid > 0 && r[side].ask >= r[side].bid && r[side].vol > 0)
      .map((r) => {
        const o = r[side], gap = o.ask - o.bid, d = Math.abs(+o.delta || 0);
        return { k: r.strike, gap, d, vol: o.vol, pct: (gap / o.ask) * 100, off: Math.abs(r.strike - snap.spot) };
      }).sort((x, y) => x.off - y.off);
    const maxVol = Math.max(0, ...all.map((x) => x.vol));
    const near = all.some((x) => x.d) ? all.filter((x) => x.d >= 0.35 && x.d <= 0.65) : all.slice(0, 3); // no delta → the 3 nearest
    const ok = near.filter((x) => x.vol >= maxVol * 0.25 && x.pct <= 2);
    const step = (x) => Math.round((x.gap / (x.d || 0.5)) * 5); // steps of 0.2 points, so tiny differences don't matter
    return ok.sort((x, y) => step(x) - step(y) || y.vol - x.vol)[0] || null;
  }
  function scalpHtml(snap) {
    if (marketClosed || !snap.rows.some((r) => r.ce?.bid > 0 || r.pe?.bid > 0)) return "";
    const c = scalpPick(snap, "ce"), p = scalpPick(snap, "pe");
    const tip = (x, n) => (x ? `${x.k} ${n}: gap ${x.gap.toFixed(2)} (${x.pct.toFixed(2)}%) · volume ${fmt(x.vol)}` +
      (x.d ? ` · moves ${x.d.toFixed(2)} per index point\nIndex must move ${(x.gap / x.d).toFixed(1)} points to cover the gap` : "") : `No good ${n} now (gap too wide or low volume)`);
    const t = `${tip(c, "CE")}\n${tip(p, "PE")}\nAs of the last refresh. Does not say buy Call or Put.`;
    return ` · <span data-tip="${esc(t)}" style="white-space:nowrap">Scalp: ${c ? `<b>${c.k} CE</b>` : "no CE"} · ${p ? `<b>${p.k} PE</b>` : "no PE"}</span>`;
  }

  // Lines above the chart: support/resistance, then the biggest OI moves in the chosen window
  function summaryHtml(snap, src, sup, res) {
    const all = snap.rows;
    $("iNow").innerHTML = `<tr><td colspan="4">Waiting for the next update…</td></tr>`;
    let html = `<div><span class="g">S</span> <b>${sup?.strike ?? "–"}</b> (${fmt(sup?.pe?.oi || 0)})` +
               ` · <span class="r">R</span> <b>${res?.strike ?? "–"}</b> (${fmt(res?.ce?.oi || 0)})${scalpHtml(snap)}</div>`;
    if (!src.base || (!src.prev && src.since >= snap.at)) return html + `<div>OI change: waiting for the next update…</div>`;
    let bp = null, bc = null, sumP = 0, sumC = 0, tot = 0;
    for (const r of all) {
      const dp = delta(src, r, "pe"), dc = delta(src, r, "ce");
      sumP += dp; sumC += dc; tot += Math.abs(dp) + Math.abs(dc);
      if (!bp || Math.abs(dp) > Math.abs(bp.d)) bp = { k: r.strike, d: dp };
      if (!bc || Math.abs(dc) > Math.abs(bc.d)) bc = { k: r.strike, d: dc };
    }
    const when = src.prev ? "vs prev day" : `since ${hhmm(src.since)}`;
    if (!tot) $("iNow").innerHTML = `<tr><td colspan="4">No OI change ${when}</td></tr>`;
    if (!tot) return html + `<div>No OI change ${when}</div>`;
    const move = (b, side) => {
      if (!b || !b.d) return "";
      const add = b.d > 0, bull = side === "Put" ? add : !add; // Put writing / Call unwinding = bullish
      return `<span class="${bull ? "g" : "r"}">${side} ${add ? "writing" : "unwinding"}</span> <b>${b.k}</b> ${sgn(b.d)}`;
    };
    const net = sumP - sumC;
    const bias = net > 0.15 * tot ? `<span class="g">▲ bullish</span>` : net < -0.15 * tot ? `<span class="r">▼ bearish</span>` : `◆ neutral`;
    $("iNow").innerHTML = `<tr><td>${when}</td><td>${sgn(sumP)}</td><td>${sgn(sumC)}</td><td>${bias}</td></tr>`;
    return html + `<div>${when}: ${[move(bp, "Put"), move(bc, "Call")].filter(Boolean).join(" · ")} · ${bias}</div>`;
  }

  function topOi(snap) {
    const top = (side) => snap.rows.reduce((b, r) => ((r[side]?.oi || 0) > (b?.[side]?.oi || 0) ? r : b), null);
    return { sup: top("pe"), res: top("ce") };
  }

  async function render(snap) {
    const { status, enabled, history } = await chrome.storage.local.get(["status", "enabled", "history"]);
    lastSnap = snap;
    applyLook();
    const body = $("body");
    const sv = ui.loggingIn ? `<div class="msg">Finish the login in the Fyers window…</div>` : statusView(status, enabled);

    if (!snap || (sv && status?.status !== "error")) {
      body.innerHTML = sv || `<div class="msg">Waiting for data…</div>`;
      $("m1").textContent = ""; $("m2").textContent = ""; $("chg").textContent = ""; $("oic").textContent = ""; $("sum").innerHTML = "";
      wireLogin();
      lastSrc = null; drawOverlay();
      return;
    }

    oiTitle = `${snap.underlying} OI`;
    setTitle();
    $("und").value = snap.underlying;
    const exp = $("exp");
    exp.innerHTML = snap.expiries.map((e) => `<option value="${e.ts}">${e.label}</option>`).join("");
    const cur = snap.expiries.find((e) => e.label === snap.expiryLabel);
    if (cur) exp.value = cur.ts;

    $("m1").textContent = `Spot ${snap.spot ?? "–"} · PCR ${pcrText(snap, history)}${snap.vix ? " · VIX " + vixText(snap, history) : ""}`;
    marketClosed = status?.status === "market_closed";
    lastAt = snap.at;
    paintClock();

    const src = deltaSource(snap, history);
    $("chg").textContent = src.prev ? "Δ vs prev day" : src.since ? `Δ since ${hhmm(src.since)}` : "";

    const gap = snap.oiGap ? snap.oiGap / 1000 : 0;
    $("oic").textContent = snap.oiChangedAt ? `OI changed ${hhmm(snap.oiChangedAt)}${gap ? ` · every ~${gap < 90 ? Math.round(gap) + " s" : (gap / 60).toFixed(1) + " min"}` : ""}` : "OI changed –";

    const all = snap.rows;
    const step = all.length > 1 ? Math.abs(all[0].strike - all[1].strike) : 50;
    // Support / resistance = strikes with the highest Put / Call OI in the fetched range
    const { sup, res } = topOi(snap);
    const sr = { S: sup?.strike, R: res?.strike };
    $("sum").innerHTML = summaryHtml(snap, src, sup, res);

    // ±3 mode: only the 3 strikes above and below ATM
    let rows = all;
    if (ui.compact && snap.spot != null && all.length > 7) {
      let ai = 0;
      all.forEach((r, i) => { if (Math.abs(r.strike - snap.spot) < Math.abs(all[ai].strike - snap.spot)) ai = i; });
      rows = all.slice(Math.max(0, ai - 3), ai + 4);
    }
    const view = { ...snap, rows };
    body.classList.add("vert");
    const max = Math.max(1, ...rows.flatMap((r) => [r.ce?.oi || 0, r.pe?.oi || 0]));
    body.innerHTML = (sv || "") +
      renderVertical(view, src, max, step, sr);
    wireLogin();
    lastSrc = src;
    drawOverlay();
  }

  // =====================================================================
  // OI on the Kite chart ("Chart" button on, index charts only)
  //   chartbridge.js (page world) reports the chart's visible price range and pane position;
  //   here each strike gets a Call (red, above) and Put (green, below) bar at its price level.
  // =====================================================================
  const IDX = [[/NIFTY BANK|BANKNIFTY/, "BANKNIFTY"], [/NIFTY FIN SERVICE|FINNIFTY/, "FINNIFTY"],
               [/NIFTY MID SELECT|MIDCPNIFTY/, "MIDCPNIFTY"], [/SENSEX/, "SENSEX"], [/NIFTY/, "NIFTY"]];
  function pathUnderlying() {
    const p = decodeURIComponent(location.pathname + location.search).toUpperCase();
    for (const [re, u] of IDX) if (re.test(p)) return u;
    return null;
  }

  const ovHost = document.createElement("div");
  ovHost.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483645;pointer-events:none;";
  document.documentElement.appendChild(ovHost);
  const ovRoot = ovHost.attachShadow({ mode: "open" });
  ovRoot.innerHTML = `<style>
    :host{all:initial}
    .ob{position:absolute;border-radius:2px 0 0 2px;overflow:hidden}
    .oc{background:rgba(229,83,75,.5)}.op{background:rgba(70,199,104,.5)}
    .ob i{position:absolute;left:0;top:0;bottom:0;background:rgba(0,0,0,.28)}
    .ln{position:absolute;height:0;border-top:1px dashed #e0a82e}.ln.or{border-top-color:#4fa3ff}
    .ln b{position:absolute;bottom:1px;left:6px;font:600 10px/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:#9a6f12;border-radius:3px;padding:0 4px;white-space:nowrap}
    .ln.or b{left:130px;background:#2563b0}
  </style><div id="ov"></div>`;
  const ovEl = ovRoot.getElementById("ov");
  let geo = null, ovWanted = null, lastSrc = null, levels = null;

  const linesOn = () => ui.linePd || ui.line15;
  function overlayWanted() {
    // independent of the AVG / Trend windows, so the chart keeps its OI levels
    // any chart page will do: the bridge finds the index chart, even when another chart of a split layout is selected
    return ui.loggedIn && (ui.chartOi || linesOn()) && host.style.display !== "none" && lastSnap && currentInstrument() ? lastSnap.underlying : null;
  }
  function syncOverlay() {
    const w = overlayWanted();
    if (w !== ovWanted) {
      ovWanted = w; geo = null;
      window.postMessage({ source: "palani-cs", want: w }, location.origin);
      if (w && linesOn()) send("levels");
    }
    drawOverlay();
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-bridge") return;
    if (e.data.hello) { // bridge (re)loaded → tell it again what we need
      if (ovWanted) window.postMessage({ source: "palani-cs", want: ovWanted }, location.origin);
      return;
    }
    if (e.data.opened === false) return; // answer to a strike click, handled there
    if (e.data.idx !== ovWanted) return; // late answer for another index
    geo = e.data;
    drawOverlay();
  });

  // Yesterday's (= last session's) high/low and today's first 15 minutes' high/low, for the index on the chart
  function levelLines() {
    if (!levels || levels.underlying !== ovWanted || levels.date !== istDate()) return [];
    return [...(ui.linePd ? [["pd", "Prev H", levels.pdh], ["pd", "Prev L", levels.pdl]] : []),
            ...(ui.line15 ? [["or", "15m H", levels.orh], ["or", "15m L", levels.orl]] : [])].filter((l) => l[2] != null);
  }
  function drawOverlay() {
    const note = $("ovl");
    if (!ovWanted || !lastSnap) { ovEl.innerHTML = ""; note.textContent = ""; return; }
    const g = geo;
    const ok = g?.ok && isFinite(g.from) && isFinite(g.to) && g.to !== g.from && g.mode !== 2 && g.mode !== 3;
    const why = !g || ok ? "" : g.ok ? "use normal/log scale" : g.reason; // only say something when it can't draw
    note.textContent = why ? ` · on chart: ${why}` : "";
    if (!ok) { ovEl.innerHTML = ""; return; }
    const { from, to, top, left, width, height } = g;
    const L = (x) => Math.log(x);
    const yOf = g.mode === 1 && from > 0
      ? (p) => top + ((L(to) - L(p)) / (L(to) - L(from))) * height
      : (p) => top + ((to - p) / (to - from)) * height;
    const rows = lastSnap.rows;
    const step = rows.length > 1 ? Math.abs(rows[0].strike - rows[1].strike) : 50;
    const band = Math.abs(yOf(rows[0]?.strike || 0) - yOf((rows[0]?.strike || 0) - step));
    const bh = Math.max(2, Math.min(7, band * 0.18)); // thin bars: Call just above the strike price, Put just below
    const max = Math.max(1, ...rows.flatMap((r) => [r.ce?.oi || 0, r.pe?.oi || 0]));
    const maxW = width * 0.4, right = left + width;
    let html = "";
    for (const [cls, name, price] of levelLines()) {
      const y = yOf(price);
      if (y < top || y > top + height) continue; // outside the visible price range
      html += `<div class="ln ${cls}" style="left:${left}px;top:${y.toFixed(1)}px;width:${width}px"><b>${name} ${price}</b></div>`;
    }
    for (const r of ui.chartOi ? rows : []) {
      const y = yOf(r.strike);
      if (y - bh < top || y + bh > top + height) continue; // outside the visible price range
      const bar = (cls, oi, d, y0) => {
        const w = Math.max(1, (oi / max) * maxW);
        const inc = d > 0 && oi > 0 ? Math.min(100, (d / oi) * 100) : 0; // OI added in the chosen window (darker part)
        return `<div class="ob ${cls}" style="left:${(right - w).toFixed(1)}px;top:${y0.toFixed(1)}px;width:${w.toFixed(1)}px;height:${bh.toFixed(1)}px">` +
               (inc ? `<i style="width:${inc.toFixed(1)}%"></i>` : "") + `</div>`;
      };
      const src = lastSrc || {};
      html += bar("oc", r.ce?.oi || 0, delta(src, r, "ce"), y - bh) + bar("op", r.pe?.oi || 0, delta(src, r, "pe"), y);
    }
    ovEl.innerHTML = html;
  }

  // =====================================================================
  // Trend view
  // =====================================================================
  const SHORT = { "SuperTrend (10,3)": "ST", "EMA 9 vs 21": "EMA", "+DI vs −DI": "DMI", "Price vs day open": "Open" }; // full name on hover
  function renderTrend({ trend, trendError, status } = {}) {
    const b = $("tBody");
    const loginNeeded = status && (status.status === "need_login" || status.status === "logged_out");
    if (loginNeeded) {
      b.innerHTML = `<div class="msg"><button class="login">Login with Fyers</button></div>`;
      $("tUpd").textContent = ""; wireLogin(); return;
    }
    if (!trend) {
      b.innerHTML = trendError ? `<div class="msg">⚠ ${esc(trendError)}</div>` : `<div class="msg">…</div>`;
      $("tUpd").textContent = ""; return;
    }
    const { score, votes, adx } = trend;
    const dirCls = score >= 2 ? "bull" : score <= -2 ? "bear" : "side";
    const dirTxt = score >= 2 ? "▲ Bullish" : score <= -2 ? "▼ Bearish" : "◆ Sideways";
    const strength = adx < 20 ? "weak" : adx < 30 ? "moderate" : "strong";
    const d = new Date(trend.lastTs);
    const ts = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${hhmm(d)}`;
    const stale = trend.res !== ui.trendRes || (lastSnap && trend.underlying !== lastSnap.underlying);
    b.innerHTML = `
      <div class="card ${dirCls}">
        <div class="tbig">${dirTxt}</div>
        <div class="tm" data-tip="ADX ${adx.toFixed(1)} (< 20 weak · 20–30 moderate · > 30 strong) · ${score > 0 ? "+" : ""}${score} of ${votes.length} votes · last candle ${ts}">${strength} · ${score > 0 ? "+" : ""}${score}/${votes.length}</div>
        <div class="chips">${votes.map((v) =>
          `<span class="chip ${v.up ? "up" : "dn"}" data-tip="${esc(v.label + " · " + v.detail)}">${v.up ? "▲" : "▼"} ${esc(SHORT[v.label] || v.label)}</span>`).join("")}</div>
        ${trendError ? `<div class="terr" title="${esc(trendError)} (showing last result)">⚠ update failed</div>` : ""}
      </div>`;
    $("tUpd").textContent = stale ? "…" : hhmm(trend.at);
    $("tUpd").title = stale ? "Updating" : "Last updated";
  }

  // =====================================================================
  // AVG view (averaging calculator)
  //   Hold – your actual position (positions, else holdings)
  //   Ord  – open orders for this instrument; paused until ▶ is clicked
  //   #n   – manual what-if rows; ⏸ leaves a row out of the calculation
  // =====================================================================
  const AVG_KEY = "kiteAvgCalcState";
  const avgDefaults = { token: null, tracked: null, pinned: false, manual: [{ qty: "", price: "", paused: false }], playedOrders: {} };
  let av = structuredClone(avgDefaults);
  // side: 1 = long/buy, -1 = short/sell. What-if rows follow it, so option sellers can average a short.
  let hold = { qty: 0, price: 0, src: "" }, orders = [], apiLtp = NaN, side = 1;
  const anum = (v) => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : NaN; };
  const afmt = (n, d = 2) => isFinite(n) ? n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
  const afmtQty = (n) => (isFinite(n) ? n.toLocaleString("en-IN") : "—");
  const avgSave = () => { try { chrome.storage.local.set({ [AVG_KEY]: av }); } catch (e) {} };
  const avgVisible = () => ui.avgOpen && host.style.display !== "none";

  function titleLtp() {
    const m = document.title.match(/^(.*?)\s+([\d,]+(?:\.\d+)?)\s*-\s*Kite/i);
    return m ? { symbol: m[1].trim(), ltp: anum(m[2]) } : { symbol: null, ltp: NaN };
  }
  function readLtp() {
    const t = titleLtp(), tr = av.tracked;
    if (!tr) return t;
    const label = tr.sym;
    if (t.symbol && t.symbol.replace(/\s+/g, "").startsWith(tr.sym)) return { symbol: label, ltp: t.ltp };
    return { symbol: label, ltp: apiLtp };
  }
  function currentInstrument() {
    const m = location.pathname.match(/\/chart\/[^/]+\/[^/]+\/([^/]+)\/([^/]+)\/(\d+)/);
    return m ? { exch: m[1], sym: decodeURIComponent(m[2]), token: +m[3] } : null;
  }
  async function kiteGet(path) {
    const tok = (document.cookie.match(/(?:^|;\s*)enctoken=([^;]+)/) || [])[1];
    const r = await fetch(path, {
      credentials: "include",
      headers: tok ? { Authorization: "enctoken " + decodeURIComponent(tok) } : {},
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).data;
  }

  let lastSig = "";
  function avgRows(force) {
    const sig = JSON.stringify([hold.qty, hold.price, orders, av.manual.map((m) => m.paused), av.manual.length, av.playedOrders]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    const pb = (p) => `<button class="ib" data-act="pause" title="${p ? "Resume" : "Pause"}">${p ? "▶" : "⏸"}</button>`;
    // Hold row (locked) only when Kite shows an open position; its qty/avg are Kite's own numbers,
    // so trades already closed earlier don't count. No position → the first row is a normal typing row.
    let html = hold.qty ? `<tr data-tip="Your open position, from Kite ${esc(hold.src)}"><td class="lbl">Hold</td>
      <td><input readonly value="${hold.qty}"></td>
      <td><input readonly value="${+hold.price.toFixed(2)}"></td><td class="act"></td></tr>` : "";
    orders.forEach((o) => {
      const p = !av.playedOrders[o.id]; // a new order starts paused
      html += `<tr class="ord ${p ? "off" : ""}" data-oid="${esc(o.id)}" data-tip="${esc(o.label)}"><td class="lbl">Ord</td>
        <td><input readonly value="${o.qty}"></td><td><input readonly value="${o.price}"></td>
        <td class="act">${pb(p)}</td></tr>`;
    });
    av.manual.forEach((m, i) => {
      html += `<tr class="${m.paused ? "off" : ""}" data-mi="${i}"><td class="lbl">#${i + 1}</td>
        <td><input data-k="qty" inputmode="numeric" placeholder="Qty" value="${esc(m.qty)}"></td>
        <td><input data-k="price" inputmode="decimal" placeholder="Price" value="${esc(m.price)}"></td>
        <td class="act">${pb(m.paused)}<button class="ib x" data-act="del" title="Remove">×</button></td></tr>`;
    });
    $("aRows").innerHTML = html;
  }
  function avgCalc() {
    const { ltp } = readLtp();
    let q = hold.qty, v = hold.qty * hold.price, extra = 0;
    orders.forEach((o) => { if (av.playedOrders[o.id]) { q += o.qty; v += o.qty * o.price; extra++; } });
    av.manual.forEach((m) => {
      const tq = anum(m.qty), mp = anum(m.price);
      const mq = tq < 0 ? tq : side * tq; // plain qty = add in the position's direction; a typed minus is kept
      if (!m.paused && isFinite(mq) && isFinite(mp) && mq) { q += mq; v += mq * mp; extra++; }
    });
    const avg = q ? v / q : NaN;
    const pnlLine = (label, qq, aa) => {
      if (!qq || !isFinite(ltp)) return "";
      const pnl = (ltp - aa) * qq, pct = ((ltp - aa) / aa) * 100 * Math.sign(qq);
      return `<div><span>${label}</span><span class="${pnl >= 0 ? "g" : "r"}">${afmt(pnl)} (${afmt(pct)}%)</span></div>`;
    };
    const calculated = extra > 0;
    $("aRes").innerHTML = `
      <div><span>Qty</span><b>${afmtQty(q)}</b></div>
      <div><span title="${q < 0 ? "Sold value" : "Invested"}">${q < 0 ? "Sold" : "Inv"}</span><b>₹${afmt(Math.abs(v))}</b></div>
      <div><span>${calculated ? "New avg" : "Avg"}</span><span class="big">${afmt(avg)}</span></div>
      ${calculated
        ? pnlLine("P&amp;L", q, avg) + (hold.qty ? `<div class="sub" title="Your actual position now"><span>Now ${afmt(hold.price)}</span><span>${afmtQty(hold.qty)}</span></div>` : "")
        : pnlLine("P&amp;L", q, avg)}`;
    $("aUse").disabled = !isFinite(ltp);
    $("aAdd").title = side < 0 ? "Add a sell row (you are short)" : "Add a buy row";
  }
  const avgRefresh = (force) => { avgRows(force); avgCalc(); };
  function avgLtp() {
    const { symbol, ltp } = readLtp();
    $("aSym").textContent = symbol || "Open a chart for LTP";
    $("aLtp").textContent = afmt(ltp);
    avgCalc();
  }

  $("vAV").addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-mi]");
    if (!tr) return;
    av.manual[+tr.dataset.mi][e.target.dataset.k] = e.target.value;
    avgCalc(); avgSave();
  });
  $("vAV").addEventListener("click", (e) => {
    const el = e.target;
    if (el.id === "aPin") { av.pinned = !av.pinned; el.classList.toggle("on", av.pinned); avgSave(); avgSync(); return; }
    if (el.id === "aAdd") av.manual.push({ qty: "", price: "", paused: false });
    else if (el.id === "aUse") {
      const { ltp } = readLtp();
      if (isFinite(ltp)) av.manual.push({ qty: "", price: String(ltp), paused: false });
    } else if (el.id === "aClr") av.manual = [{ qty: "", price: "", paused: false }];
    else if (el.dataset.act) {
      const tr = el.closest("tr");
      if (tr.dataset.oid) {
        const id = tr.dataset.oid;
        if (av.playedOrders[id]) delete av.playedOrders[id]; else av.playedOrders[id] = true;
      } else if (tr.dataset.mi !== undefined) {
        const i = +tr.dataset.mi;
        if (el.dataset.act === "pause") av.manual[i].paused = !av.manual[i].paused;
        if (el.dataset.act === "del") av.manual.splice(i, 1);
        // with no locked Hold row, never leave the table empty
        if (!hold.qty && !av.manual.length) av.manual.push({ qty: "", price: "", paused: false });
      }
    } else return;
    avgRefresh(true); avgSave();
  });

  const OPEN_STATUSES = ["OPEN", "TRIGGER PENDING", "AMO REQ RECEIVED", "OPEN PENDING", "VALIDATION PENDING", "PUT ORDER REQ RECEIVED", "MODIFY PENDING"];
  let syncing = false;
  async function avgSync() {
    if (!avgVisible()) return;
    const active = currentInstrument();
    // Follow the active chart, except index charts (no positions possible) and when pinned
    if (active && active.exch !== "INDICES" && !av.pinned && (!av.tracked || av.tracked.token !== active.token)) av.tracked = active;
    if (!ui.loggedIn) { // logged out: only typed rows, nothing taken from Kite's positions or orders
      hold = { qty: 0, price: 0, src: "" }; orders = []; side = 1; apiLtp = NaN;
      if (!av.manual.length) av.manual.push({ qty: "", price: "", paused: false });
      avgRefresh(); avgLtp(); $("aSt").textContent = ""; $("aSt").title = "";
      return;
    }
    const ins = av.tracked;
    if (!ins) { hold = { qty: 0, price: 0, src: "" }; orders = []; side = 1; avgRefresh(); $("aSt").textContent = "Open an option chart"; return; }
    if (av.token !== ins.token) { // switched instrument → reset what-if rows
      av.token = ins.token; apiLtp = NaN; side = 1;
      av.manual = [{ qty: "", price: "", paused: false }]; av.playedOrders = {};
      avgSave();
    }
    if (syncing) return;
    syncing = true;
    try {
      const [pos, hld, ord] = await Promise.all([
        kiteGet("/oms/portfolio/positions").catch(() => null),
        kiteGet("/oms/portfolio/holdings").catch(() => null),
        kiteGet("/oms/orders").catch(() => null),
      ]);
      if (!ui.loggedIn) return; // logged out meanwhile
      if (!pos && !hld && !ord) { $("aSt").textContent = "Kite not reachable"; return; }
      let q = 0, v = 0, src = "";
      (pos?.net || []).forEach((p) => {
        if (p.instrument_token === ins.token) {
          if (p.last_price) apiLtp = p.last_price;
          if (p.quantity) { q += p.quantity; v += p.quantity * p.average_price; src = "positions"; }
        }
      });
      if (!q) (hld || []).forEach((h) => {
        const hq = (h.quantity || 0) + (h.t1_quantity || 0);
        if (h.instrument_token === ins.token && h.last_price && !isFinite(apiLtp)) apiLtp = h.last_price;
        if (h.instrument_token === ins.token && hq) { q += hq; v += hq * h.average_price; src = "holdings"; }
      });
      hold = { qty: q, price: q ? v / q : 0, src };
      if (!isFinite(apiLtp)) {
        try {
          const d = await kiteGet(`/oms/quote/ltp?i=${encodeURIComponent(ins.exch.split("-")[0] + ":" + ins.sym)}`);
          const k = d && Object.keys(d)[0];
          if (k && d[k].last_price) apiLtp = d[k].last_price;
        } catch (e) {}
      }
      // Direction: from the position; if flat, from the open orders (only SELL orders → planning a short)
      const open = (ord || []).filter((o) => o.instrument_token === ins.token && OPEN_STATUSES.includes(o.status));
      const sideTxt = q < 0 ? "SELL" : q > 0 ? "BUY"
        : open.length && open.every((o) => o.transaction_type === "SELL") ? "SELL" : "BUY";
      side = sideTxt === "SELL" ? -1 : 1;
      const { ltp } = readLtp();
      orders = open
        .filter((o) => o.transaction_type === sideTxt)
        .map((o) => {
          const pq = o.pending_quantity ?? (o.quantity - (o.filled_quantity || 0));
          const price = o.price || o.trigger_price || ltp || 0;
          return { id: o.order_id, qty: side * pq, price: +(+price).toFixed(2),
                   label: `${o.transaction_type} ${o.order_type} ${pq} @ ${price} (${o.status})` };
        })
        .filter((o) => o.qty);
      Object.keys(av.playedOrders).forEach((id) => { if (!orders.some((o) => o.id === id)) delete av.playedOrders[id]; });
      avgRefresh(); avgLtp();
      const t = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      $("aSt").textContent = ""; // all good → no status text
      $("aSt").title = `${q ? `Hold from ${src}` : `No position in ${ins.sym}`} · ${orders.length} open order(s) · ${t}`;
    } finally { syncing = false; }
  }
  chrome.storage.local.get(AVG_KEY).then((r) => {
    const s = r[AVG_KEY];
    if (s && Array.isArray(s.manual)) av = { ...structuredClone(avgDefaults), ...s };
    delete av.pausedOrders; // from older versions
    $("aPin").classList.toggle("on", !!av.pinned);
    avgRefresh(true);
    if (avgVisible()) { avgLtp(); avgSync(); }
  });
  new MutationObserver(() => avgVisible() && avgLtp()).observe(
    document.querySelector("title") || document.head, { childList: true, subtree: true, characterData: true });
  setInterval(() => { if (avgVisible() && !document.hidden) avgSync(); }, 5000);
  setInterval(() => avgVisible() && avgLtp(), 2000);

  // =====================================================================
  // Depth view: follows the selected chart (an index has no depth, so the last option / stock stays)
  //   depthbridge.js (page world) sends the best 5 levels; it lets go when the window is closed or the tab is hidden
  // =====================================================================
  let dIns = null, dep = null, depAt = 0, depFeed = null, depAsked = 0;
  function depthSync() {
    const a = currentInstrument();
    if (a && a.exch !== "INDICES" && a.token !== dIns?.token) { dIns = a; dep = null; depAsked = 0; }
    const on = ui.depthOpen && !document.hidden && host.style.display !== "none" && dIns;
    if (on) {
      if (!depAsked) depAsked = Date.now();
      window.postMessage({ source: "palani-depth-want", token: dIns.token }, location.origin);
    } else if (depAsked) {
      depAsked = 0; depFeed = null;
      window.postMessage({ source: "palani-depth-want", token: null }, location.origin);
    }
    if (ui.depthOpen) renderDepth();
  }
  const dq = (n) => (n >= 1e7 ? (n / 1e7).toFixed(2) + "Cr" : n >= 1e5 ? (n / 1e5).toFixed(2) + "L" : n >= 1e3 ? (n / 1e3).toFixed(2) + "K" : String(n));
  function renderDepth() {
    $("dTitle").textContent = dIns ? dIns.sym : "Depth";
    $("dTitle").title = dIns ? dIns.sym : "";
    $("dLtp").textContent = dep ? dep.ltp.toFixed(2) : "—";
    const any = dep && [...dep.bids, ...dep.asks].some((l) => l.qty);
    const say = !dIns ? "Open an option, future or stock chart"
      : !dep ? (!depAsked || Date.now() - depAsked < 8000 ? "Waiting for Kite…" : depFeed ? "No depth from Kite for this one" : "Refresh this Kite page")
      : !any ? "No orders right now" : "";
    if (say) { $("dBody").innerHTML = `<div class="msg">${say}</div>`; return; }
    const max = Math.max(...dep.bids.map((l) => l.qty), ...dep.asks.map((l) => l.qty));
    const big = (side) => Math.max(...side.map((l) => l.qty));
    const bb = big(dep.bids), ba = big(dep.asks);
    // Shading grows from the outer edge, as long as the order is big
    const bg = (l, dir, rgb) => `background:linear-gradient(to ${dir},rgba(${rgb},.28) ${((l.qty / max) * 100).toFixed(0)}%,transparent 0)`;
    const rows = dep.bids.map((b, i) => {
      const a = dep.asks[i];
      return `<tr><td class="g ${b.qty && b.qty === bb ? "top" : ""}" style="${bg(b, "right", "70,199,104")}">${b.qty ? `${dq(b.qty)} (${b.orders})` : "–"}</td>` +
        `<td class="rt">${b.qty ? b.price.toFixed(2) : "–"}</td><td class="dn">${i + 1}</td><td>${a.qty ? a.price.toFixed(2) : "–"}</td>` +
        `<td class="r rt ${a.qty && a.qty === ba ? "top" : ""}" style="${bg(a, "left", "229,83,75")}">${a.qty ? `(${a.orders}) ${dq(a.qty)}` : "–"}</td></tr>`;
    }).join("");
    const tot = dep.buy + dep.sell, pb = tot ? (dep.buy / tot) * 100 : 50;
    const gap = dep.bids[0].qty && dep.asks[0].qty ? (dep.asks[0].price - dep.bids[0].price).toFixed(2) : "–";
    $("dBody").innerHTML = `<table><colgroup><col><col style="width:54px"><col style="width:22px"><col style="width:54px"><col></colgroup>
      <thead><tr><th>Qty (Orders)</th><th class="rt">Bid</th><th class="dn"></th><th>Ask</th><th class="rt">(Orders) Qty</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="dbar" data-tip="All buy orders vs all sell orders"><i style="width:${pb.toFixed(2)}%"></i></div>
      <div class="dtot"><span class="g">${afmtQty(dep.buy)} (${pb.toFixed(2)}%)</span><span class="r">${afmtQty(dep.sell)} (${(tot ? 100 - pb : 50).toFixed(2)}%)</span></div>
      <div class="dgap">Gap ${gap}${Date.now() - depAt > 15000 ? " · last update " + hhmm(depAt) : ""}</div>`;
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-depth") return;
    if (e.data.feed != null) depFeed = e.data.feed;
    const d = e.data.depth;
    if (d && d.token === dIns?.token) { dep = d; depAt = Date.now(); if (ui.depthOpen) renderDepth(); }
  });
  document.addEventListener("visibilitychange", depthSync);
  setInterval(depthSync, 2000);

  // =====================================================================
  // Alerts (🔔 on, logged in, Kite tab visible): sound + message
  //   price reaches support / resistance (highest Put / Call OI strike), or the trend flips
  // =====================================================================
  let ac = null;
  function beep(up) {
    try {
      ac ||= new AudioContext();
      ac.resume();
      (up ? [660, 880] : [660, 440]).forEach((f, i) => { // rising = up, falling = down
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.18;
        o.frequency.value = f; o.connect(g).connect(ac.destination);
        g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        o.start(t); o.stop(t + 0.18);
      });
    } catch (e) { /* no sound: the message still shows */ }
  }
  function toast(text, cls) {
    const el = document.createElement("div");
    el.className = "toast " + cls; el.textContent = text;
    $("toasts").append(el);
    setTimeout(() => el.remove(), 8000);
  }
  const alertsLive = () => ui.alerts && ui.loggedIn && !document.hidden && host.style.display !== "none";
  // Two Kite windows may both see the same event: only the first one within a minute speaks
  function fire(key, text, up) {
    navigator.locks.request("palani-alert", async () => {
      const { lastAlerts = {} } = await chrome.storage.local.get("lastAlerts");
      const now = Date.now();
      if (now - (lastAlerts[key] || 0) < 60000) return;
      const keep = Object.fromEntries(Object.entries(lastAlerts).filter(([, t]) => now - t < 60000));
      await chrome.storage.local.set({ lastAlerts: { ...keep, [key]: now } });
      beep(up); toast(text, up ? "up" : "dn");
    }).catch(() => {});
  }
  function sessionOpen() {
    const d = new Date(Date.now() + 5.5 * 36e5), m = d.getUTCHours() * 60 + d.getUTCMinutes(), w = d.getUTCDay();
    return w > 0 && w < 6 && m >= 555 && m < 930; // 9:15–15:30 IST, Mon–Fri
  }
  // Live price from Kite's tab title while the index chart is selected; otherwise spot from the last OI refresh
  const IDX_TITLE = { NIFTY: "NIFTY50", BANKNIFTY: "NIFTYBANK", FINNIFTY: "NIFTYFINSERVICE", MIDCPNIFTY: "NIFTYMIDSELECT", SENSEX: "SENSEX" };
  function indexPrice() {
    const t = titleLtp();
    if (t.symbol && isFinite(t.ltp) && t.symbol.toUpperCase().replace(/\(.*?\)/g, "").replace(/[^A-Z0-9]/g, "") === IDX_TITLE[lastSnap.underlying]) return t.ltp;
    return Date.now() - lastSnap.at < 6 * 60000 ? lastSnap.spot : null; // longest refresh setting is 5 min
  }
  let touch = {}; // "index|strike" → { armed, side }
  function priceAlert() {
    if (!alertsLive() || !lastSnap || !sessionOpen()) return;
    const p = indexPrice();
    if (!(p > 0)) return;
    const { sup, res } = topOi(lastSnap), next = {};
    const S = sup?.strike, R = res?.strike;
    const list = S != null && S === R ? [[S, "support + resistance"]] : [[S, "support"], [R, "resistance"]].filter((x) => x[0] != null);
    const tol = p * 0.0003; // "reached" = within 0.03% (about 7 points on NIFTY)
    for (const [k, name] of list) {
      const key = `${lastSnap.underlying}|${k}`, dist = p - k, near = Math.abs(dist) <= tol, side = Math.sign(dist);
      const st = touch[key] || { armed: !near, side }; // new level with price already there → no alert
      if (st.armed && (near || (side && st.side && side !== st.side))) {
        st.armed = false;
        fire(key, `${lastSnap.underlying} ${p.toFixed(2)} at ${name} ${k}`, st.side < 0); // came from below → rising sound
      } else if (Math.abs(dist) > tol * 3) st.armed = true; // price moved away → ready again
      if (side) st.side = side;
      next[key] = st;
    }
    touch = next;
  }
  // Trend flip = Bullish ↔ Bearish on the same index and candle size (a Sideways spell in between doesn't count)
  let trendSeen = { key: "", dir: 0 };
  function trendAlert(t, quiet) {
    if (!t) return;
    const key = `${t.underlying}|${t.res}`, dir = t.score >= 2 ? 1 : t.score <= -2 ? -1 : 0;
    if (key !== trendSeen.key) { trendSeen = { key, dir }; return; }
    if (!dir) return;
    const old = trendSeen.dir;
    trendSeen.dir = dir;
    if (!quiet && old && old !== dir && alertsLive() && sessionOpen())
      fire(`trend|${key}|${dir}`, `${t.underlying} trend now ${dir > 0 ? "▲ Bullish" : "▼ Bearish"} (${t.res} min)`, dir > 0);
  }

  // =====================================================================
  // storage + timers
  // =====================================================================
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.tokenDate) setLoggedIn(ch.tokenDate.newValue === istDate());
    if (ch.deltaMode) ui.mode = ch.deltaMode.newValue;
    if (ch.chartOi) { ui.chartOi = ch.chartOi.newValue !== false; applyLook(); } // other Kite tabs follow
    for (const k of ["linePd", "line15"]) if (ch[k]) { ui[k] = ch[k].newValue !== false; applyLook(); }
    if (ch.alertsOn) { ui.alerts = !!ch.alertsOn.newValue; applyLook(); }
    if (ch.levels) { levels = ch.levels.newValue || null; drawOverlay(); }
    if (ch.trend) trendAlert(ch.trend.newValue);
    if (ch.opacity) ui.opacity = +ch.opacity.newValue;
    if (ch.trendRes) ui.trendRes = String(ch.trendRes.newValue);
    if (ch.intervalSec) { ui.intervalSec = +ch.intervalSec.newValue; nextAt = Date.now() + ui.intervalSec * 1000; }
    if (ch.snapshot?.newValue) nextAt = Date.now() + ui.intervalSec * 1000;
    if (ch.enabled) host.style.display = ch.enabled.newValue === false ? "none" : "";
    if (ch.snapshot || ch.status || ch.enabled || ch.deltaMode || ch.opacity) {
      chrome.storage.local.get("snapshot").then((v) => render(v.snapshot));
    }
    if ((ch.trend || ch.trendError || ch.status || ch.trendRes) && ui.trendOpen) {
      chrome.storage.local.get(["trend", "trendError", "status"]).then(renderTrend);
    }
  });

  let marketClosed = false, lastAt = null;
  function paintClock() {
    if (!lastAt) return;
    const left = Math.max(0, Math.round((nextAt - Date.now()) / 1000));
    $("m2").textContent = marketClosed ? `closed · ${hhmm(lastAt)}` : `${hhmm(lastAt)} · next ${left}s`;
  }
  setInterval(() => {
    paintClock();
    priceAlert();
    if (Date.now() >= nextAt) {
      nextAt = Date.now() + ui.intervalSec * 1000;
      if (!document.hidden && host.style.display !== "none") {
        // Fyers is asked only for what is open: OI every interval, Trend at most once per candle
        if (ui.loggedIn && (!isMin() || ui.alerts || (ui.chartOi && ovWanted && geo?.ok))) send("tick"); // OI panel open, alerts on, or OI bars shown on the chart
        if ((ui.trendOpen || ui.alerts) && ui.loggedIn) send("trend");
        if (linesOn() && ui.loggedIn && ovWanted && geo?.ok) send("levels");
      }
    }
  }, 1000);

  // Auto-detect underlying from the Kite URL (single-page app, so poll); also re-sync AVG on chart change
  let lastPath = "";
  function detect() {
    const p = decodeURIComponent(location.pathname + location.search).toUpperCase();
    if (p === lastPath) return;
    lastPath = p;
    const u = pathUnderlying(); // "NIFTY BANK" index → BANKNIFTY, option symbols by prefix
    if (u) send("setUnderlying", u);
    syncOverlay();
    avgSync();
    depthSync();
  }
  setInterval(detect, 1000);
  detect();

  chrome.storage.local.get(["snapshot", "enabled"]).then((v) => {
    if (v.enabled === false) host.style.display = "none";
    render(v.snapshot);
  });
})();
