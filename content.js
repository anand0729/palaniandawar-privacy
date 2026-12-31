// PalaniAndawar content script: one floating panel on kite.zerodha.com with two views
//   OI    – strike-wise Call/Put OI (Fyers)
//   Trend OI – total Call / Put OI change near the price through the day (Fyers, same call as OI)
//   AVG   – quantity & price averaging calculator (your Kite position / open orders via your own Kite Connect login, plus rows you type)
// Shadow DOM so Kite's CSS can't interfere.
(() => {
  if (window.top !== window || document.getElementById("kite-oi-overlay-host")) return;

  // After the extension is reloaded or updated, this old copy stays in the open Kite tab but Chrome cuts it off.
  // Then: stop the timers, hide everything and ask for a page refresh. All Chrome calls below go through here.
  const X = globalThis.chrome;
  let gone = false;
  const alive = () => { try { return !gone && !!X.runtime?.id; } catch (e) { return false; } };
  const call = async (fn, none) => {
    if (!alive()) { shutDown(); return none; }
    try { return await fn(); } catch (e) { if (alive()) throw e; shutDown(); return none; }
  };
  const chrome = {
    runtime: { sendMessage: (m) => call(() => X.runtime.sendMessage(m)) },
    storage: {
      local: { get: (k) => call(() => X.storage.local.get(k), {}), set: (v) => call(() => X.storage.local.set(v)), remove: (k) => call(() => X.storage.local.remove(k)) },
      onChanged: X.storage.onChanged,
    },
  };
  const setInterval = (fn, ms) => {
    const id = window.setInterval(() => { if (alive()) fn(); else { clearInterval(id); shutDown(); } }, ms);
    return id;
  };
  function shutDown() {
    if (gone) return;
    gone = true;
    host.style.display = "none";
    try { syncOverlay(); } catch (e) { /* still starting up */ }
    const el = document.createElement("div");
    el.textContent = "PalaniAndawar was updated or turned off. Refresh this page.";
    el.style.cssText = "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:9px 14px;border-radius:8px;border:1px solid #4a4a52;border-left:5px solid #e0a82e;background:#1b1b20;color:#fff;font:600 14px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;cursor:pointer";
    el.onclick = () => el.remove();
    document.documentElement.append(el);
  }

  const host = document.createElement("div");
  host.id = "kite-oi-overlay-host";
  host.style.cssText = "position:fixed;z-index:2147483646;top:120px;right:16px;";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  const WINDOWS = [
    ["3", "Last 3 mins"], ["5", "Last 5 mins"], ["10", "Last 10 mins"], ["15", "Last 15 mins"], ["30", "Last 30 mins"],
    ["60", "Last 1 hr"], ["prev", "Full day"],
  ];

  const svg = (d) => `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="${d}"/></svg>`;
  const ICON = { min: svg("M5 12h14"), max: svg("M5 5h14v14H5z"), out: svg("M12 3v9M6.5 6.8a8 8 0 1 0 11 0"),
    sun: svg("M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"),
    moon: svg("M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z") };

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
    #wAV{width:240px} /* compact: fits the space beside Kite's watchlist */
    #wAV .abtns button{font-size:14px;padding:1px 0}
    /* Trend OI: drag the corner to change width and height; the table scrolls */
    #wTO{width:600px;height:480px;top:300px;resize:both;min-width:360px;min-height:200px}
    #wTO .bar{gap:8px;padding:5px 8px;font-size:11px;color:#aaa}
    #wTO .bar select{height:22px;font-size:11px}
    .ln{display:inline-block;width:12px;height:2px;vertical-align:middle;margin:0 3px 0 4px}.ln.pe{background:#46c768}.ln.ce{background:#e5534b}
    #toChart{flex:0 0 auto;padding:4px 8px 3px;border-bottom:1px solid #333}
    #toChart svg{display:block;width:100%;height:96px}
    .tcap{display:flex;justify-content:space-between;font-size:9px;color:#888}
    .dt{font-size:9px;letter-spacing:-1px}.dt.w{color:#666}
    #wTO .view{flex:1 1 auto;min-height:0}
    #toBody{flex:1 1 auto;min-height:0;overflow:auto;font-variant-numeric:tabular-nums}
    #toBody table{width:100%}
    #toBody th{position:sticky;top:0;background:#232328;padding:4px 6px;text-align:right;font-size:10px}
    #toBody th:first-child,#toBody td:first-child{text-align:left}
    #toBody td{padding:3px 6px;text-align:right;white-space:nowrap;border-bottom:1px solid #2c2c32;font-size:11px}
    #toBody tr.now td{background:#26262c;font-weight:600}
    #toBody tr.sb td{background:rgba(70,199,104,.10)}#toBody tr.sr td{background:rgba(229,83,75,.10)}
    #toBody tr.x td{background:rgba(224,168,46,.16)}#toBody tr.x td:first-child{box-shadow:inset 3px 0 #e0a82e}
    .tonote{flex:0 0 auto;padding:5px 8px;color:#888;font-size:10px;border-top:1px solid #333}
    /* Signal: all the data in one small score */
    #wSG{width:270px;top:200px}
    .sgv{padding:8px 9px 6px;text-align:center;border-bottom:1px solid #333}
    .sgv .big{font-size:17px;font-weight:700}.sgv .sub{font-size:11px;color:#aaa;margin-top:2px}
    .sgmeter{position:relative;height:6px;margin:6px 4px 2px;border-radius:3px;background:linear-gradient(90deg,#e5534b,#3a3a42 40%,#3a3a42 60%,#46c768)}
    .sgmeter i{position:absolute;top:-3px;width:4px;height:12px;margin-left:-2px;border-radius:2px;background:#fff}
    .sgpick{padding:7px 9px;border-bottom:1px solid #333;line-height:1.5}
    .sgpick b.k{font-size:14px}
    .sgt{width:100%;border-collapse:collapse;font-size:11px}
    .sgt td{padding:3px 9px;border-bottom:1px solid #2c2c32;white-space:nowrap}
    .sgt td:nth-child(2){color:#aaa;white-space:normal}.sgt td:last-child{text-align:right}
    /* My alerts: the user's own index price alerts */
    #wAL{width:260px;top:180px}
    .alf{display:flex;gap:4px}.alf select{flex:0 0 auto}.alf button{flex:0 0 auto;font-weight:600}
    .alerr{color:#e5534b;font-size:11px;margin-top:4px}
    #alList{margin-top:6px}
    .alrow{display:flex;align-items:center;gap:6px;padding:4px 2px;border-bottom:1px solid #2c2c32;font-variant-numeric:tabular-nums}
    .alrow .alt{flex:1;min-width:0}.alrow .als{display:block;font-size:10px;color:#888}
    .alrow.rang .alt{color:#888}
    .cl{font-size:15px;line-height:1;padding:2px 8px;border-color:transparent;background:none;color:#a8a8b0}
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
    .h{flex:0 0 auto;display:flex;align-items:center;gap:4px;padding:7px 9px;background:#232328;border-bottom:1px solid #333;cursor:move;user-select:none;touch-action:none}
    .h b{flex:1;min-width:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    button,select{font:inherit;color:#e6e6e6;background:#3a3a42;border:1px solid #4a4a52;border-radius:5px;padding:2px 6px;cursor:pointer}
    button:hover{background:#4a4a54}
    button:disabled{opacity:.4;cursor:default}
    .tab{font-weight:600;font-size:11px}
    .tab.on{background:#387ed1;border-color:#387ed1;color:#fff}
    .bar{display:flex;gap:6px;align-items:center;padding:6px 9px;border-bottom:1px solid #333;flex-wrap:wrap}
    .body{max-height:60vh;overflow:auto;padding:0}
    .bar,.info,.leg,.altp{flex:0 0 auto}
    #vOI .info,#vOI .leg{width:0;min-width:100%} /* changing text wraps instead of resizing the panel */
    .top{display:flex;flex-wrap:wrap;gap:0 8px;font-size:11px;line-height:1.5}#m2{margin-left:auto;white-space:nowrap}
    #drag b{min-width:56px}
    .msg{padding:14px 10px;text-align:center;color:#ccc}
    .leg{display:flex;gap:10px;padding:6px 9px;border-top:1px solid #333;color:#aaa;flex-wrap:wrap}
    .sw{display:inline-block;width:10px;height:8px;border-radius:2px;margin-right:3px;vertical-align:middle}
    .ce{background:#df5a53}.pe{background:#3fb867}
    .min .view{display:none!important}
    .p.out #tTO,.p.out #tSG,.p.out #tAL,.p.out #lpd,.p.out #l15,.p.out #out,.p.out #ref,.p.out #min,.p.out #inf,.p.out #thm,.p.out .tools,.p:not(.out) #in{display:none!important}
    #inf.on{background:#387ed1;border-color:#387ed1;color:#fff}
    .p.out #inf{display:none}
    #wIN{width:400px;max-width:96vw;resize:none;background:rgb(24,24,27)!important} /* always solid, whatever the opacity setting */
    .ibody{padding:8px 9px;overflow:auto}
    .ibody table{width:100%;border-collapse:collapse;margin-bottom:8px}
    .ibody th{text-align:left;color:#999;font-weight:600;font-size:11px;padding:3px 5px;border-bottom:1px solid #4a4a52}
    .ibody td{padding:4px 5px;border-bottom:1px solid #333;vertical-align:top}
    .ibody td:first-child{white-space:nowrap;font-weight:600}
    .ibody td.g,.ibody td.r{white-space:nowrap}
    #in{display:flex;align-items:center;padding:3px 7px;background:#387ed1;border-color:#387ed1;color:#fff}
    .p.out.min .rz{display:none}
    .inc{position:absolute;background:repeating-linear-gradient(45deg,rgba(255,255,255,.55) 0 2px,transparent 2px 4px)}
    .dec{position:absolute;border:1px dashed rgba(255,255,255,.6)}

    .sum{color:#aaa;font-size:11px;line-height:1.5}
    .sum b{color:#e6e6e6;font-weight:600}
    .vel{display:inline-block;vertical-align:-3px;margin-right:6px;border-radius:4px}
    .nw{white-space:nowrap;margin-right:10px} /* S, R, MP: each stays whole, spaced instead of " · " so no dot hangs at a line end */

    /* OI vertical */
    .vwrap{position:relative;display:flex;align-items:flex-end;gap:4px;height:210px;padding:14px 10px 0;border-bottom:1px solid #444;
       background:linear-gradient(to top,rgba(255,255,255,.06) 1px,transparent 1px) left bottom/100% 25%} /* faint guide lines */
    .col{flex:1;display:flex;align-items:flex-end;justify-content:center;gap:1px;height:100%;min-width:14px}
    .vb{width:45%;max-width:18px;border-radius:2px 2px 0 0;position:relative;min-height:1px}
    .vb .inc{left:0;right:0;top:0}
    .vb .dec{box-sizing:border-box;left:0;right:0;bottom:100%;border-bottom:none} /* same width as the bar, no overhang */
    .vlabels{display:flex;gap:4px;padding:2px 10px 3px}
    .vlabels span{flex:1;min-width:14px;text-align:center;font-size:10px;color:#bbb;writing-mode:vertical-rl;transform:rotate(180deg);height:32px}
    .vlabels span.atm{color:#ffd54f;font-weight:600}
    .vlabels span.lsup{color:#46c768;font-weight:700}.vlabels span.lmp{color:#b58cff;font-weight:700}.mp{color:#b58cff;font-weight:700}.vlabels span.lres{color:#e5534b;font-weight:700}
    .vspot{position:absolute;top:0;bottom:0;border-left:1px dashed #4fc3f7;pointer-events:none}
    .vspot i{position:absolute;top:0;left:3px;color:#4fc3f7;font-size:10px;font-style:normal;white-space:nowrap}

    .col[data-k],.vlabels span{cursor:pointer}
    .col[data-k]:hover{background:rgba(255,255,255,.07)}
    .vlabels span:hover{color:#fff;text-decoration:underline}
    #pick{position:fixed;z-index:20;display:flex;gap:4px;padding:5px;background:#111;border:1px solid #4a4a52;border-radius:6px;font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif}
    #pick button{background:#3a3a42;font-weight:600}#pick button:hover{background:#4a4a54}#pick .pe{color:#46c768}#pick .ce{color:#ff7b73}

    /* AVG */
    .altp{padding:5px 9px;gap:6px;border-bottom:1px solid #333;color:#aaa;display:flex;justify-content:space-between;align-items:center}
    .altp b{color:#e6e6e6}
    .abody{padding:8px 9px}
    .amar{display:flex;justify-content:space-between;gap:8px;padding:4px 9px;border-bottom:1px solid #333;color:#aaa;font-size:11px}
    .amar b{color:#e6e6e6;font-weight:600}
    table{width:100%;border-collapse:collapse}
    th{text-align:left;font-weight:500;color:#888;font-size:10px;padding-bottom:3px}
    td{padding:2px}
    table.at{table-layout:fixed}
    td.act{white-space:nowrap;text-align:right}
    .at input{padding:4px 4px;text-align:right}
    tr.hold input{color:#6aa6ef;font-weight:600}
    input{width:100%;min-width:0;padding:4px 5px;border:1px solid #4a4a52;border-radius:4px;font:inherit;color:#e6e6e6;background:#1f1f24}
    input:focus{outline:none;border-color:#387ed1}
    input[readonly]{background:#2a2a30;border-color:#3a3a40}
    tr.ord input{background:#3a3220;border-color:#6b5a2e}
    tr.off input{opacity:.4;text-decoration:line-through}
    .ib{background:none;border:none;cursor:pointer;font-size:12px;line-height:1;padding:2px 2px;color:#6aa6ef}
    .ib.x{color:#e5534b}
    .pin{opacity:.4}.pin.on{opacity:1}
    .abtns{display:flex;gap:4px;margin-top:6px}
    .abtns button{flex:1}
    .res{margin-top:8px;background:#202026;border:1px solid #333;border-radius:6px;padding:6px 8px}
    .res div{display:flex;justify-content:space-between;gap:6px;padding:1px 0}
    .res .big{font-size:14px;font-weight:700;color:#6aa6ef}
    .res .sub{color:#888;font-size:11px}
    .g{color:#46c768}.r{color:#e5534b}
    .st{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:10px;color:#888;padding:0 9px 7px}
    .st button{font-size:10px;padding:1px 6px}

    #vOI .bar{gap:5px;padding:5px 8px;width:0;min-width:100%}
    #vOI .bar select{appearance:none;height:24px;font-size:11px;padding:0 18px 0 7px;border-color:#3a3a40;
       background:#26262b url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5'%3E%3Cpath d='M1 1l3 3 3-3' fill='none' stroke='%23999' stroke-width='1.4'/%3E%3C/svg%3E") no-repeat right 7px center}
    #vOI .bar select{flex:1 1 72px;min-width:72px}#vOI .bar #mode{flex-grow:1.4}
    #vOI .bar .tab{height:24px;padding:0 8px;border-color:#3a3a40;background-color:#26262b}#vOI .bar .tab.on{background:#387ed1;border-color:#387ed1}
    .info{padding:4px 8px 2px;color:#aaa}#vOI .leg{padding:4px 18px 5px 8px;font-size:11px}
    #use{flex:0 0 3px;height:3px;background:#2a2a30}#use i{display:block;height:100%;width:0;background:#e5534b;transition:width .3s}

    /* Header: name + window icons on top, buttons in two groups below */
    #drag{flex-wrap:wrap;gap:5px 5px;padding:4px 4px 5px 8px}
    #drag b{font-size:12.5px}.p:not(.out) #drag b{flex:0 0 auto}
    #m1{min-width:0}
    #m1 b{color:#e6e6e6;font-weight:600;font-size:inherit;min-width:0}:host(.lt) #m1 b{color:#1f2328}#m1 .sep{font-style:normal;margin:0 4px;opacity:.6}.p.out #m1{display:none}
    .acts{display:flex;align-items:center}.p:not(.out) .acts{margin-left:auto}
    .tools{order:9;flex:0 0 auto;width:0;min-width:calc(100% - 4px);display:flex;flex-wrap:wrap;gap:5px}
    .grp{flex:1 1 auto;display:flex;padding:1px;gap:1px;background:#1c1c20;border:1px solid #3a3a40;border-radius:7px}
    .grp .tab{flex:1 1 auto;height:21px;padding:0 3px;border:0;border-radius:5px;background:none;color:#b8b8c0;white-space:nowrap;font-size:10.5px} /* small enough that both groups fit on one line at the normal width */
    .grp .tab:hover{background:#34343b;color:#fff}
    .grp .tab.on,.grp .tab.on:hover{background:#387ed1;color:#fff}
    .ic{display:flex;align-items:center;justify-content:center;min-width:21px;height:22px;padding:0 4px;border:0;background:none;color:#a8a8b0}
    .ic:hover{background:#3a3a42;color:#fff}
    #out:hover{background:#e5534b;color:#fff}
    button:focus,select:focus{outline:none}button:focus-visible,select:focus-visible{outline:2px solid #387ed1;outline-offset:1px}
    .p.out .tools{order:0;width:auto;min-width:0}.p.out #gCh{display:none}.p.out #drag{flex-wrap:nowrap}

    /* Alerts */
    #toasts{position:fixed;top:64px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:6px;z-index:2147483647;pointer-events:none}
    .toast{position:relative;max-width:min(460px,92vw);font:600 13px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:#1b1b20;border:1px solid #4a4a52;border-left:5px solid #e0a82e;
       border-radius:8px;padding:7px 26px 7px 12px;box-shadow:0 8px 24px rgba(0,0,0,.5);pointer-events:auto;animation:tin .18s ease-out}
    .toast.up{border-left-color:#22b45e}.toast.dn{border-left-color:#e5534b}
    .toast .why{display:block;margin-top:2px;font-weight:400;font-size:11.5px;color:#b8b8c0}
    .toast .tx{position:absolute;top:4px;right:6px;cursor:pointer;color:#888;font-size:14px;line-height:1}.toast .tx:hover{color:#fff}
    @keyframes tin{from{opacity:0;transform:translateY(-6px)}}

    /* Paper trade (practice only, no real order) */
    .pp{--ac:#387ed1;--ln:#333;--mu:#9a9aa3;--fd:#1c1c20;--fl:#4a4a52;position:fixed;left:12px;bottom:64px;width:310px;max-height:calc(100vh - 8px);display:flex;flex-direction:column;overflow:hidden;
        font:12px/1.35 -apple-system,Segoe UI,Roboto,sans-serif;color:#e6e6e6;background:#18181b;border:1px solid #3a3a40;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.45);font-variant-numeric:tabular-nums}
    .pp.sell{--ac:#e0592a}.pp.min{width:auto}.pp.min .ppb{display:none}
    .pph{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:4px 4px 4px 10px;background:#232328;cursor:move;user-select:none;touch-action:none}.pph b:first-child{flex:1}
    .ppb{display:flex;flex-direction:column;min-height:0}
    .ptk{flex:0 0 auto;display:flex;flex-direction:column;gap:6px;padding:8px 10px}
    .pp .g{color:#46c768}.pp .r{color:#e5534b}.pp .old{opacity:.5}
    .pp i{font-style:normal;font-weight:400;color:var(--mu);font-size:11px}
    .pp .ppb input{height:26px;padding:0 7px;color:inherit;background:var(--fd);border:1px solid var(--fl);border-radius:5px}
    .pp .ppb input:focus{border-color:var(--ac)}.pp .ppb input:disabled{opacity:.55}
    .pt1{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
    #ptSym,.ptr .nm{min-width:0;padding:0;border:0;background:none;color:inherit;font-weight:600;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #ptSym{font-size:13px}#ptLtp{font-size:15px}
    .pt2{display:flex;gap:4px}.pt2 button{flex:1;height:26px;font-weight:600;border-color:var(--fl);background:var(--fd);color:var(--mu)}
    #ptB.on{background:#387ed1;border-color:#387ed1;color:#fff}#ptS.on{background:#e0592a;border-color:#e0592a;color:#fff}
    .pt3{display:flex;align-items:center;gap:4px}.pt3>span{color:var(--mu);white-space:nowrap}.pt3 input{flex:1 1 0}
    .pt3 button{height:26px;padding:0 8px;border-color:var(--fl);background:var(--fd);color:var(--mu)}.pt3 button.on{border-color:var(--ac);color:var(--ac);font-weight:600}
    #ptLot{flex:0 0 48px;text-align:center}#ptLess,#ptMore{width:26px;padding:0;font-size:14px;color:inherit}#ptQty{margin-left:4px}
    .pt4{display:flex;justify-content:space-between;color:var(--mu);font-size:11px}#ptFund{padding:0;border:0;background:none;color:inherit;font-size:11px}
    .ptmsg{font-size:11.5px;min-height:16px} /* always there, so the button below never moves under the mouse */
    #ptGo{height:32px;font-weight:700;font-size:13px;color:#fff;background:var(--ac);border-color:var(--ac)}#ptGo:hover{filter:brightness(1.1)}
    .ptt{flex:0 0 auto;display:flex;padding:0 6px;border-top:1px solid var(--ln);border-bottom:1px solid var(--ln)}
    .ptt button{padding:6px 7px;border:0;border-bottom:2px solid transparent;border-radius:0;background:none;color:var(--mu);font-weight:600;font-size:11.5px}
    .ptt button.on{color:inherit;border-bottom-color:#387ed1}#ptXa{margin-left:auto;color:#e5534b}
    #ptList{overflow:auto;min-height:60px;max-height:230px}
    .ptr{padding:6px 10px;border-bottom:1px solid var(--ln)}.ptr.off{opacity:.55}
    .ptr .l1,.ptr .l2{display:flex;justify-content:space-between;align-items:center;gap:6px}.ptr .l2{margin-top:2px;font-size:11px;color:var(--mu)}
    .ptr .l1 b{white-space:nowrap}.ptr .l3{margin-top:2px;font-size:11px;color:var(--mu)}.ptr .l4{display:flex;gap:4px;margin-top:5px}
    .ptr em{font-style:normal;font-weight:600}.pp em.b{color:#5b9be6}.pp em.s{color:#f0774c}
    .ax{display:flex;gap:4px;flex:0 0 auto}.ax button{padding:1px 6px;font-size:11px;background:none;border-color:var(--fl);color:inherit}.ax .ex{color:#e5534b;border-color:#e5534b}
    .stt{font-size:11px;color:var(--mu)}.stt.open{color:#e0a82e}.stt.done{color:#46c768}
    .chh,.chr{display:grid;grid-template-columns:1fr 62px 1fr;align-items:center;text-align:center}
    .chh{position:sticky;top:0;z-index:1;padding:4px 10px;background:#232328;color:var(--mu);font-size:10.5px}.chh span:first-child{text-align:left}.chh span:last-child{text-align:right}
    .chh span:nth-child(2){white-space:nowrap;margin:0 -30px}
    .chr{border-bottom:1px solid var(--ln)}.chr.atm b{color:#e0a82e}
    .cc{display:flex;align-items:center;justify-content:space-between;padding:3px 8px}.cc.itm{background:rgba(224,168,46,.09)}
    .bs{display:flex;gap:3px}.bs button{width:20px;height:19px;padding:0;font-size:11px;font-weight:700;color:#fff;border:0;border-radius:3px}.bs .b{background:#387ed1}.bs .s{background:#e0592a}
    .pts{flex:0 0 auto;display:flex;justify-content:space-between;gap:6px;padding:6px 10px;border-top:1px solid var(--ln);font-size:11px;color:var(--mu)}
    /* Light theme (sun / moon button in the header): same layout, light colours. :host(.lt) is set on the panel's host. */
    :host(.lt) .p{color:#1f2328;border-color:#d0d4da;box-shadow:0 8px 24px rgba(0,0,0,.18)}
    :host(.lt) .h{background:#f2f3f5}
    :host(.lt) .h,:host(.lt) .bar,:host(.lt) .leg,:host(.lt) .altp,:host(.lt) .sgv,:host(.lt) .sgpick,:host(.lt) #toChart,:host(.lt) .tonote{border-color:#e1e4e8}
    :host(.lt) button,:host(.lt) select{color:#1f2328;background:#eef0f3;border-color:#cfd3d9}
    :host(.lt) button:hover{background:#e1e4e8}
    :host(.lt) .tab.on{background:#387ed1;border-color:#387ed1;color:#fff}
    :host(.lt) .grp{background:#f1f3f5;border-color:#d6d9de}
    :host(.lt) .grp .tab{background:none;color:#4a5058}
    :host(.lt) .grp .tab:hover{background:#e1e4e8;color:#000}
    :host(.lt) .grp .tab.on,:host(.lt) .grp .tab.on:hover{background:#387ed1;color:#fff}
    :host(.lt) .ic,:host(.lt) .cl,:host(.lt) .ib{background:none;color:#5f6670}:host(.lt) .cl{border-color:transparent}
    :host(.lt) .ic:hover{background:#e1e4e8;color:#000}
    :host(.lt) .cl:hover,:host(.lt) #out:hover{background:#e5534b;color:#fff}
    :host(.lt) .ib{color:#2563b0}:host(.lt) .ib.x{color:#d0342c}
    :host(.lt) #inf.on{background:#387ed1;color:#fff}
    :host(.lt) #in{background:#387ed1;border-color:#387ed1;color:#fff}
    :host(.lt) #vOI .bar select{background-color:#fff;border-color:#cfd3d9}
    :host(.lt) #vOI .bar .tab{background-color:#fff;border-color:#cfd3d9}
    :host(.lt) #vOI .bar .tab.on{background:#387ed1;border-color:#387ed1;color:#fff}
    :host(.lt) #m1,:host(.lt) .info,:host(.lt) .sum,:host(.lt) .leg,:host(.lt) .msg,:host(.lt) #wTO .bar,:host(.lt) .altp,
    :host(.lt) .sgv .sub,:host(.lt) .sgt td:nth-child(2),:host(.lt) .toast .why{color:#5f6670}
    :host(.lt) .sum b,:host(.lt) .altp b{color:#1f2328}
    :host(.lt) .vwrap{border-bottom-color:#d0d4da;background-image:linear-gradient(to top,rgba(0,0,0,.07) 1px,transparent 1px)}
    :host(.lt) .ce{background:#e5625b}:host(.lt) .pe{background:#43b66a}
    :host(.lt) .vlabels span{color:#5f6670}:host(.lt) .vlabels span:hover{color:#000}
    :host(.lt) .vlabels span.atm{color:#b7791f}:host(.lt) .vlabels span.lsup{color:#1e9e4f}:host(.lt) .vlabels span.lres{color:#d0342c}
    :host(.lt) .vlabels span.lmp,:host(.lt) .mp{color:#7c4dcc}
    :host(.lt) .col[data-k]:hover{background:rgba(0,0,0,.05)}
    :host(.lt) .dec{border-color:rgba(0,0,0,.5)}
    :host(.lt) .vspot{border-left-color:#0284c7}:host(.lt) .vspot i{color:#0284c7}
    :host(.lt) .g{color:#1e9e4f}:host(.lt) .r{color:#d0342c}
    :host(.lt) input{color:#1f2328;background:#fff;border-color:#cfd3d9}
    :host(.lt) input[readonly]{background:#f2f3f5;border-color:#dcdfe4}
    :host(.lt) tr.ord input{background:#fff6e0;border-color:#e5c77a}
    :host(.lt) tr.hold input,:host(.lt) .res .big{color:#2563b0}
    :host(.lt) .res{background:#f6f7f9;border-color:#e1e4e8}
    :host(.lt) .amar{border-color:#e1e4e8;color:#555}
    :host(.lt) .amar b{color:#222}
    :host(.lt) #use{background:#e6e8eb}
    :host(.lt) .sgmeter{background:linear-gradient(90deg,#e5534b,#dfe2e6 40%,#dfe2e6 60%,#46c768)}:host(.lt) .sgmeter i{background:#1f2328}
    :host(.lt) .sgt td,:host(.lt) #toBody td,:host(.lt) .ibody td,:host(.lt) .alrow{border-bottom-color:#eceef1}
    :host(.lt) .ibody th{border-bottom-color:#d0d4da}
    :host(.lt) #toBody th{background:#f2f3f5}:host(.lt) #toBody tr.now td{background:#eef0f3}
    :host(.lt) #wIN{background:#fff!important}
    :host(.lt) #pick{background:#fff;border-color:#cfd3d9}:host(.lt) #pick button{background:#eef0f3}:host(.lt) #pick .ce{color:#d0342c}:host(.lt) #pick .pe{color:#1e9e4f}
    :host(.lt) .toast{color:#1f2328;background:#fff;border-color:#d0d4da #d0d4da #d0d4da #e0a82e;box-shadow:0 8px 24px rgba(0,0,0,.18)}
    :host(.lt) .toast.up{border-left-color:#22b45e}:host(.lt) .toast.dn{border-left-color:#e5534b}:host(.lt) .toast .tx:hover{color:#000}
    :host(.lt) .pp{--ln:#e1e4e8;--mu:#5f6670;--fd:#fff;--fl:#cfd3d9;color:#1f2328;background:#fff;border-color:#d0d4da;box-shadow:0 8px 24px rgba(0,0,0,.18)}
    :host(.lt) .pph,:host(.lt) .chh{background:#f2f3f5}
    :host(.lt) .pp .g,:host(.lt) .stt.done{color:#1e9e4f}:host(.lt) .pp .r,:host(.lt) #ptXa,:host(.lt) .ax .ex{color:#d0342c}
    :host(.lt) .pp em.b{color:#2563b0}:host(.lt) .pp em.s{color:#c2461b}:host(.lt) .stt.open,:host(.lt) .chr.atm b{color:#9a6a0c}
    :host(.lt) .pp #ptSym,:host(.lt) .ptr .nm,:host(.lt) #ptFund,:host(.lt) .ptt button{background:none}
    :host(.lt) .pt2 button,:host(.lt) .pt3 button{background:#fff;color:#5f6670;border-color:#cfd3d9}:host(.lt) .pt3 button.on{color:var(--ac);border-color:var(--ac)}
    :host(.lt) .ptt button{color:#5f6670;border-color:transparent}:host(.lt) .ptt button.on{color:#1f2328;border-bottom-color:#387ed1}:host(.lt) .ptt #ptXa{color:#d0342c}
    :host(.lt) #ptB.on{background:#387ed1;border-color:#387ed1;color:#fff}:host(.lt) #ptS.on{background:#e0592a;border-color:#e0592a;color:#fff}
    :host(.lt) #ptGo{background:var(--ac);border-color:var(--ac);color:#fff}:host(.lt) .bs .b{background:#387ed1;color:#fff}:host(.lt) .bs .s{background:#e0592a;color:#fff}
    :host(.lt) .ax button{background:none}:host(.lt) .ax .ex{border-color:#d0342c}
  </style>
  <div class="p" id="p">
    <div class="h" id="drag"><b id="title">OI</b>
      <div class="tools">
        <div class="grp">
          <button id="tAV" class="tab">AVG</button>
          <button id="tTO" class="tab">Trend OI</button>
          <button id="tSG" class="tab">Signal</button>
          <button id="tAL" class="tab">Alert</button>
        </div>
        <div class="grp" id="gCh">
          <button id="lpd" class="tab">Prev Day</button>
          <button id="l15" class="tab">15 Min</button>
        </div>
      </div>
      <div class="acts">
        <button id="in" aria-label="Login with Fyers"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5M9 17l5-5-5-5M14 12H3"/></svg></button>
        <button id="thm" class="ic" aria-label="Light or dark panel"></button>
        <button id="ref" class="ic" aria-label="Refresh now"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block"><path d="M21 3v6h-6M3 21v-6h6M20.5 9A9 9 0 0 0 5.6 5.6L3 8M3.5 15a9 9 0 0 0 14.9 3.4L21 16"/></svg></button>
        <button id="inf" class="ic" aria-label="Help"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" style="display:block"><circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7v.01"/></svg></button>
        <button id="min" class="ic" aria-label="Minimise / restore"></button>
        <button id="out" class="ic" aria-label="Log out of Fyers">${ICON.out}</button>
      </div>
    </div>

    <div class="view" id="vOI">
      <div class="bar">
        <select id="und">
          <option>NIFTY</option><option>BANKNIFTY</option><option>SENSEX</option>
        </select>
        <select id="exp"></select>
        <select id="mode">
          ${WINDOWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}
        </select>
      </div>
      <div class="info"><div class="top"><span id="m1"></span><span id="m2"></span></div><div class="sum" id="sum"></div></div>
      <div class="body" id="body"></div>
      <div class="leg">
        <span><i class="sw pe"></i>Put OI</span><span><i class="sw ce"></i>Call OI</span>
        <span>▨ increase</span><span>┆ decrease</span><span id="chg"></span><span id="ovl"></span>
      </div>
      <div id="use"><i></i></div>
    </div>

    <div class="rz r" data-rz="r"></div>
    <div class="rz b" data-rz="b"></div>
    <div class="rz br" data-rz="br"></div>
  </div>
  <div class="p win" id="wAV" hidden>
    <div class="h wh" data-win="AV"><b>AVG</b><button class="cl" data-close="AV">×</button></div>
    <div class="view" id="vAV">
      <div class="altp"><span id="aSym">—</span>
        <button class="ib pin" id="aPin">📌</button></div>
      <div class="amar" id="aMar" hidden><span>Cash <b id="aCash">—</b></span><span>Used <b id="aUsed">—</b></span></div>
      <div class="abody">
        <table class="at"><colgroup><col style="width:22%"><col style="width:30%"><col><col style="width:36px"></colgroup><thead><tr><th>Lots</th><th>Qty</th><th>Price</th><th></th></tr></thead><tbody id="aRows"></tbody></table>
        <div class="abtns">
          <button id="aAdd">＋</button><button id="aClr">⟲</button>
        </div>
        <div class="res" id="aRes"></div>
      </div>
      <div class="st"><span id="aSt"></span><button id="aKite" hidden></button></div>
    </div>

  </div>
  <div class="p win" id="wTO" hidden>
    <div class="h wh" data-win="TO"><b id="toTitle">Trending OI</b><button class="cl" data-close="TO">×</button></div>
    <div class="view">
      <div class="bar"><select id="toInt">${[3, 5, 15, 30, 60].map((m) => `<option value="${m}">${m} min</option>`).join("")}</select>
        <span><i class="ln pe"></i>Put OI chg<i class="ln ce"></i>Call OI chg</span></div>
      <div id="toChart"></div>
      <div id="toBody"></div>
      <div class="tonote">Change in OI vs yesterday's close, 15 strikes (ATM ± 7). Diff = Put − Call. Diff % = Diff ÷ the bigger side.
        Dots: under 30% weak (sideways), 30–40% medium, 40%+ strong. ⇄ = Call and Put lines crossed. PCR = Put OI ÷ Call OI. A hint, not trading advice.</div></div>
  </div>
  <div class="p win" id="wSG" hidden>
    <div class="h wh" data-win="SG"><b id="sgTitle">Signal</b><button class="cl" data-close="SG">×</button></div>
    <div class="view"><div id="sgBody"></div></div>
  </div>
  <div class="p win" id="wAL" hidden>
    <div class="h wh" data-win="AL"><b>My alerts</b><button class="cl" data-close="AL">×</button></div>
    <div class="view"><div class="abody">
      <div class="alf"><select id="alU" aria-label="Index"><option>NIFTY</option><option>BANKNIFTY</option><option>SENSEX</option></select>
        <input id="alPx" inputmode="decimal" autocomplete="off" placeholder="Spot price" aria-label="Alert price"><button id="alAdd">Add</button></div>
      <div class="alerr" id="alErr" hidden></div>
      <div id="alList"></div>
    </div></div>
  </div>
  <div class="p win" id="wIN" hidden>
    <div class="h wh" data-win="IN"><b>What it means</b><button class="cl" id="infX">×</button></div>
    <div class="view"><div class="ibody">
      <table><thead><tr><th>You see</th><th>Usually means</th></tr></thead><tbody>
        <tr><td class="g">Put writing</td><td class="g">▲ bullish</td></tr>
        <tr><td class="r">Put unwinding</td><td class="r">▼ bearish</td></tr>
        <tr><td class="r">Call writing</td><td class="r">▼ bearish</td></tr>
        <tr><td class="g">Call unwinding</td><td class="g">▲ bullish</td></tr>
      </tbody></table>
      <table><thead><tr><th>Right now</th><th>Put OI change</th><th>Call OI change</th><th>Result</th></tr></thead><tbody id="iNow"></tbody></table>
    </div></div>
  </div>
  <div id="pick" hidden></div>
  <div id="toasts"></div>
  <div class="pp" id="pp" hidden>
    <div class="pph" id="ppDrag"><b>Paper trade</b><b id="ptDay"></b><button id="ptMin" class="ic" aria-label="Minimise / restore"></button></div>
    <div class="ppb">
      <div class="ptk">
        <div class="pt1"><button id="ptSym"></button><b id="ptLtp"></b></div>
        <div class="pt2"><button id="ptB">Buy</button><button id="ptS">Sell</button></div>
        <div class="pt3"><button data-ty="MKT">Market</button><button data-ty="LMT">Limit</button><button data-ty="SL">SL</button><input id="ptPx" inputmode="decimal" autocomplete="off" aria-label="Price"></div>
        <div class="pt3"><span>Lots</span><button id="ptLess" aria-label="One lot less">−</button><input id="ptLot" inputmode="numeric" autocomplete="off" value="1" aria-label="Lots"><button id="ptMore" aria-label="One lot more">+</button><span id="ptQty"></span></div>
        <div class="pt3"><input id="ptSl" inputmode="decimal" autocomplete="off" placeholder="Stop loss" aria-label="Stop loss"><input id="ptTg" inputmode="decimal" autocomplete="off" placeholder="Target" aria-label="Target"></div>
        <div class="pt4"><span id="ptNeed"></span><button id="ptFund"><span id="ptFree"></span> ✎</button></div>
        <form class="pt3" id="ptFundBox" hidden><span>Virtual money ₹</span><input id="ptFundIn" inputmode="numeric" autocomplete="off" aria-label="Virtual money"><button>Set</button></form>
        <div class="ptmsg" id="ptMsg"></div>
        <button id="ptGo">Buy</button>
      </div>
      <div class="ptt"><button data-tab="pos" id="ptTp">Positions</button><button data-tab="ord" id="ptTo">Orders</button><button data-tab="chain">Chain</button><button id="ptXa" hidden>Exit all</button></div>
      <div id="ptList"></div>
      <div class="pts" id="ptSum" hidden><span>Booked <b id="ptBk"></b></span><span>Charges ≈ <b id="ptCh"></b></span><span>Net <b id="ptNet"></b></span></div>
    </div>
  </div>`;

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

  const ui = { mode: "3", chartOi: true, chartVol: true, chartVwap: true, gapBoxIdx: true, linePd: true, line15: true, avgOpen: false, toOpen: false, sgOpen: false, alOpen: false, opacity: 96, intervalSec: 30, alertSound: "beep", alertSecs: 5, size: null, light: false,
               min: false, loggedIn: true, loggingIn: false, loginErr: "" };
  // Market hours (India time, Mon–Fri) from Settings → Market data; holiday = a day the background found the market shut
  let mkt = { o: 555, c: 930 }, holidayDay = "";
  function setMkt(o, c) {
    const tm = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
    const a = tm(o ?? "09:15"), b = tm(c ?? "15:30");
    mkt = a != null && b != null && a < b ? { o: a, c: b } : { o: 555, c: 930 };
  }
  // After the close the OI-change dropdown shows Full day (OI no longer moves). A pick made then lasts until the next
  // open and isn't saved; in market hours the saved choice comes back.
  let closedMode = null, wasClosed = null;
  const mktClosedNow = () => !mktTime(Date.now()) || holidayDay === istDate();
  const effMode = () => (mktClosedNow() ? closedMode ?? "prev" : ui.mode);
  let nextAt = Date.now() + 30000;
  let marAt = 0, marAsking = false, lastOrdSig = ""; // AVG money line (cash / used margin): when last asked; here so onShown can reset it early
  let lastSnap = null, lastHistory = null;
  // Live index price and Signal's strike price from the shared Fyers stream (background livefeed.js); see "Live prices"
  const livePx = { port: null, want: "", u: "", idx: null, opt: "", optPx: null, at: 0, optTok: "", ix: {}, pt: {} }; // ix = My alerts' other indexes → price, pt = Paper trade's instruments (Kite token → price)
  let myAl = []; // My alerts: [{ id, u, px, dir: 1 rings at or above / -1 at or below / 0 not known yet, from, at, rang, hit }]
  let sgHtml = ""; // the Signal window's last HTML
  let oiBias = null; // { u, dir: 1 ▲ / -1 ▼ / 0 ◆, at } from the last OI summary; null = not known yet

  // Keep Kite's keyboard shortcuts (B/S/…) from firing while typing in the panel
  ["keydown", "keyup", "keypress"].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

  // ---- views ----
  const isMin = () => $("p").classList.contains("min");
  const istDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  // Panel title: the extension's own icon and name (icon32.png, kept inside this file so the page needs no file access)
  const VEL = `<img class="vel" width="16" height="16" alt="" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAADcklEQVR42sWX2U8TURjF54/wRR+MDz5gqqyixYAsVUCksm+ljaCCEqLBqriUpRRFiuIK+ACUqCAQRH0Qwg5ld40RMIGEsKiAUSSCRlTCcYaS0uvMgFMBJzn5Mg8z95dzT+79PooyeUItBjaEiQa0MtFQj0w0iOXVUA/zb2YNiusJEw0eWv5FOUFmmbWWZfHy5Ju4dyTOLBAjBGMJQyX0B6khjUCXOyaLKCR7lpgFMbcdhj0X/jF6w4HXuzFZSKEzRWymCwNaypzAlaeV0gBygwM0wHg+hTaV2KxgUoIX1z4GBpWEAwzAaA6FhF3Ct0IwwJuqAmDoBNAnN2ZgXEdhjAbQx4tXFqA8swkYSed1YPgqBZVbyQoDjGrnAcgMMA68pQHq4sQrB4DPtP2jizvQf5FaaQCtIQO97AwwDvSnGwAOWvXiizIes2eOGgVaZX7F5gGkKrr/2oFzriXQODVj5kQMZpQxRH2iuPKvAItngHFgDsCxGb+OReMnLdPaGZa5OhnQ7NBjOuYgSx1BGfwAoT7dCMyuJxSU0rpwBtQ/XMhAH3cG8mSGyynFoQnfoyJYag9I5weQVpbDYzoLnj+yiRosf2nYBvmrJc+BvLB5AHEjvkUo8HW/nFCrzwV+AK+KUkimrrEUqHhuchRX8GagQLFwNau3N2AqXMZSi/d5fgCPR0Vw+pTBUkD4M47LiHTgdiTZF6i3NeBLcDBLzZ4afgDJ/TsQj1yAw0iaUcy7v+wJ+054kGjMQGEUuylJtq/HhH8gJvwCiKp3V/MDuBTrYDeght2gmqi+oZ3sY1mjMzpQeIgDwK4O496+LDW6JfIDON7NhWWfiiWfkA5ugPkMcAEk2dbik6cUH2mZ1gZnFT+AuOAWNnXFE7LoOoV9QW2CHUiyqcEHiRetPUStczzLD2Cfm4WNL46zJA1sZQOk6hbNQKJ1DcacPTC204OotQ6n+QFscq5hfXss1nfEEnWvf4tgBxItq/HeQcJSzdaT/ACWNzKxVh+NdfrDRPXybRacgYQtVXhn70rLhajVtso/ARaaUtHlS1hTE8nSHqlesAOqzdUYtnbCsJUTUSstlWRTatqWSyVPYR+nI+R4oIy7O9IsngFG10X5yBdlEjouaiXbcsNgYsZUtIQDfzOiGefE1ZsLOUYzcj4UPqIty+L/czz/DQeHrXj4ZvQFAAAAAElFTkSuQmCC">`;
  function setTitle() {
    const t = ui.loggedIn || (!ui.loggingIn && !ui.loginErr) ? "Palani Andawar" : ui.loggingIn ? "Logging in…" : "⚠ " + ui.loginErr;
    $("title").innerHTML = VEL + esc(t); // icon + name, logged in or out (the index shows in the dropdown below)
  }
  function applyLook() {
    const p = $("p"), op = Math.min(100, Math.max(20, ui.opacity)) / 100;
    host.classList.toggle("lt", ui.light);
    $("thm").innerHTML = ui.light ? ICON.moon : ICON.sun; // shows the look you switch to
    root.querySelectorAll(".p").forEach((el) => (el.style.background = `rgba(${ui.light ? "255,255,255" : "24,24,27"},${op})`));
    // Logged out: only a small header with the login icon (opens up while logging in)
    const shut = !ui.loggedIn && !ui.loggingIn;
    p.classList.toggle("out", !ui.loggedIn);
    p.classList.toggle("min", ui.loggedIn ? ui.min : shut);
    $("min").innerHTML = ui.min ? ICON.max : ICON.min;
    const w = shut ? 240 : ui.size?.w, h = ui.size?.h;
    p.style.width = w ? w + "px" : "auto";
    p.style.minWidth = w ? "" : "420px";
    p.style.height = h ? h + "px" : "";
    p.classList.toggle("sized", !!h);
    $("mode").value = effMode();
    $("wAV").hidden = !ui.avgOpen || !ui.loggedIn; // logged out: only the name and the login icon
    $("tAV").classList.toggle("on", ui.avgOpen);
    $("wTO").hidden = !ui.toOpen || !ui.loggedIn;
    $("tTO").classList.toggle("on", ui.toOpen);
    $("wSG").hidden = !ui.sgOpen || !ui.loggedIn;
    $("tSG").classList.toggle("on", ui.sgOpen);
    $("wAL").hidden = !ui.alOpen || !ui.loggedIn;
    $("tAL").classList.toggle("on", ui.alOpen);
    $("lpd").classList.toggle("on", ui.linePd);
    $("l15").classList.toggle("on", ui.line15);
    syncOverlay();
    syncGap();
    setTitle();
  }
  // AVG and Trend OI open in their own small windows (their buttons toggle, × closes)
  function toggleWin(k, open) {
    const key = { AV: "avgOpen", TO: "toOpen", SG: "sgOpen", AL: "alOpen" }[k];
    if (!key) return;
    ui[key] = open ?? !ui[key];
    chrome.storage.local.set({ ["panel" + k]: ui[key] });
    applyLook();
    if (ui[key]) onShown(k);
  }
  function onShown(k) {
    if (k === "oi" && !isMin()) send("tick"); // fresh OI (background skips it if fetched < 20 s ago)
    if (k === "AV" && ui.avgOpen) { marAt = 0; avgSync(); }
    if (k === "TO" && ui.toOpen) renderTrendOi();
    if (k === "SG" && ui.sgOpen) renderSignal();
    if (k === "AL" && ui.alOpen) { if (lastSnap?.underlying && !$("alPx").value) $("alU").value = lastSnap.underlying; renderMyAl(); }
  }
  function setLoggedIn(on) {
    if (on === ui.loggedIn) return;
    ui.loggedIn = on; ui.loggingIn = false; ui.loginErr = "";
    if (!on) toggleInfo(false);
    if (on) { ui.min = false; chrome.storage.local.set({ panelMin: false }); } // login opens the panel
    applyLook(); keepOnScreen();
    if (on) onShown("oi");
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
  $("tAV").onclick = () => { toggleWin("AV"); if (ui.avgOpen) kiteSilent(); };
  $("tTO").onclick = () => toggleWin("TO");
  $("tSG").onclick = () => toggleWin("SG");
  $("tAL").onclick = () => toggleWin("AL");
  $("thm").onclick = () => { ui.light = !ui.light; chrome.storage.local.set({ panelTheme: ui.light ? "light" : "dark" }); applyLook(); };
  root.addEventListener("click", (e) => {
    if (e.detail) e.target.closest?.("button")?.blur(); // mouse click: drop focus so no ring stays (Enter / Space keep it)
    const c = e.target.closest?.("[data-close]");
    if (c) toggleWin(c.dataset.close, false);
  });

  // ---- Fyers calls used today (thin red bar under the OI panel; ~800 a day is the extension's share) ----
  let FY_DAY_MAX = 800, fyUse = null; // the daily limit is set in Settings (default 800)
  let fyUsed = 0; // also shown as text after PCR / VIX (the bar is too thin to hover)
  function showUse(u = fyUse) {
    fyUse = u;
    const n = fyUsed = u && u.date === istDate() ? u.n : 0;
    $("use").firstChild.style.width = Math.min(100, (n / FY_DAY_MAX) * 100) + "%";
    paintClock();
  }
  const setFyMax = (m) => { FY_DAY_MAX = Math.round(+m) > 0 ? Math.round(+m) : 800; };
  chrome.storage.local.get(["fyUse", "fyMax"]).then((v) => { setFyMax(v.fyMax); showUse(v.fyUse); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local" || !(ch.fyUse || ch.fyMax)) return;
    if (ch.fyMax) setFyMax(ch.fyMax.newValue);
    showUse(ch.fyUse ? ch.fyUse.newValue : fyUse);
  });

  // ---- drag + minimise (position remembered) ----
  chrome.storage.local.get(["panelPos", "panelMin", "deltaMode", "chartOi", "chartLines", "linePd", "line15", "chartVol", "chartVwap", "srAlert", "orbAlert", "scalpAlert", "gapAlert", "gapUnit", "gapPts", "gapPct", "gapBoxIdx", "avgWarn", "lossWarn", "lossMax", "orbFired", "levels", "opacity", "intervalSec", "alertSound", "alertSecs", "panelSize", "panelAV", "winPosAV", "winSizeAV", "panelTO", "winPosTO", "winSizeTO", "panelSG", "winPosSG", "winSizeSG", "panelAL", "winPosAL", "winSizeAL", "panelTheme", "tokenDate", "mktOpen", "mktClose", "holiday"]).then((v) => {
    ui.loggedIn = v.tokenDate === istDate();
    if (v.panelPos) Object.assign(host.style, { top: v.panelPos.top, right: "auto", left: v.panelPos.left });
    ui.min = !!v.panelMin;
    if (v.deltaMode) ui.mode = v.deltaMode;
    setMkt(v.mktOpen, v.mktClose); holidayDay = v.holiday?.date || "";
    // Chart, Volume, VWAP and Gap boxes: on unless switched off in Settings → Chart
    ui.chartOi = v.chartOi !== false;
    ui.linePd = v.linePd ?? (v.chartLines !== false); // on unless switched off (chartLines = the old single Lines button)
    ui.line15 = v.line15 ?? (v.chartLines !== false);
    ui.chartVol = v.chartVol !== false;
    ui.chartVwap = v.chartVwap !== false;
    ui.srAlert = v.srAlert !== false;
    ui.orbAlert = v.orbAlert !== false;
    ui.scalpAlert = !!v.scalpAlert; // off unless switched on (it makes Fyers calls)
    ui.gapAlert = !!v.gapAlert; // off unless switched on (it makes Fyers calls)
    ui.gapUnit = v.gapUnit === "pct" ? "pct" : "pts"; // smallest gap: in points or in %
    ui.gapPts = +v.gapPts || 10; ui.gapPct = +v.gapPct || 0.02;
    ui.gapBoxIdx = v.gapBoxIdx !== false;
    ui.avgWarn = v.avgWarn !== false; ui.lossWarn = v.lossWarn !== false; ui.lossMax = +v.lossMax || 25000;
    if (v.orbFired) orbDone = v.orbFired;
    levels = v.levels || null;
    if (v.opacity != null) ui.opacity = +v.opacity;
    if (v.intervalSec) ui.intervalSec = +v.intervalSec;
    ui.avgOpen = !!v.panelAV; ui.toOpen = !!v.panelTO; ui.sgOpen = !!v.panelSG; ui.alOpen = !!v.panelAL;
    for (const k of ["AV", "TO", "SG", "AL"]) {
      const pos = v["winPos" + k], sz = v["winSize" + k], w = $("w" + k);
      if (pos) Object.assign(w.style, { top: pos.top, left: pos.left, right: "auto" });
      if (sz?.w) w.style.width = sz.w + "px";
      if (sz?.h && k === "TO") w.style.height = sz.h + "px"; // AVG's height always fits its content
    }
    if (v.alertSound) ui.alertSound = v.alertSound;
    if (v.alertSecs) ui.alertSecs = +v.alertSecs;
    if (v.panelSize) ui.size = v.panelSize;
    ui.light = v.panelTheme === "light";
    applyLook();
    keepOnScreen();
    onShown("oi"); onShown("AV"); onShown("TO"); onShown("SG"); onShown("AL");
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
  // Remember a window's size once the user has resized it (the browser sets its inline width / height)
  for (const k of ["AV", "TO", "SG", "AL"]) {
    const w = $("w" + k);
    let t = null;
    new ResizeObserver(() => {
      if (w.hidden || !w.style.width) return;
      clearTimeout(t);
      t = setTimeout(() => chrome.storage.local.set({ ["winSize" + k]: { w: w.offsetWidth, ...(k === "TO" ? { h: w.offsetHeight } : {}) } }), 400);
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
  for (const [id, key] of [["lpd", "linePd"], ["l15", "line15"]])
    $(id).onclick = () => { ui[key] = !ui[key]; chrome.storage.local.set({ [key]: ui[key] }); applyLook(); if (ui[key] && ovWanted) send("levels"); };
  $("ref").onclick = () => {
    nextAt = Date.now() + ui.intervalSec * 1000;
    send("refresh");
  };
  $("out").onclick = () => { if (confirmOut()) send("logout"); };
  function confirmOut() {
    const b = $("out");
    if (b.dataset.arm) { delete b.dataset.arm; b.innerHTML = ICON.out; return true; }
    b.dataset.arm = "1"; b.textContent = "Log out?";
    setTimeout(() => { delete b.dataset.arm; b.innerHTML = ICON.out; }, 3000);
    return false;
  }
  $("und").onchange = (e) => chrome.storage.local.set({ underlying: e.target.value, expiryTs: "", autoDetect: false });
  $("exp").onchange = (e) => chrome.storage.local.set({ expiryTs: e.target.value });
  $("mode").onchange = (e) => {
    if (!mktClosedNow()) return chrome.storage.local.set({ deltaMode: e.target.value });
    closedMode = e.target.value; // after the close: just for now, not saved
    chrome.storage.local.get("snapshot").then((v) => render(v.snapshot));
  };

  // =====================================================================
  // OI view
  // =====================================================================
  function mktTime(at) { // market hours ± 5 min on a weekday: the same buffer the background uses
    const d = new Date(at + 5.5 * 36e5), m = d.getUTCHours() * 60 + d.getUTCMinutes(), w = d.getUTCDay();
    return w > 0 && w < 6 && m >= mkt.o - 5 && m <= mkt.c + 5;
  }
  function deltaSource(snap, history) {
    const mode = effMode();
    if (mode === "prev") {
      const m = {};
      for (const r of snap.rows) m[r.strike] = [r.ce?.ch || 0, r.pe?.ch || 0];
      return { cur: null, base: m, prev: true, since: null };
    }
    let pts = history && history.key === snap.historyKey ? history.points : [];
    // Market closed: OI no longer moves, so "Last N mins" = the last N minutes of the session, counted back from its
    // last point. Points saved outside market hours (older versions saved evening fetches too) are skipped.
    const closed = !mktTime(Date.now());
    if (closed) pts = pts.filter((p) => mktTime(p.at));
    if (!pts.length) return { base: null, since: null, closed };
    let i = 0;
    const end = closed ? Math.min(snap.at, pts[pts.length - 1].at) : snap.at;
    const target = end - +mode * 60000;
    pts.forEach((p, j) => { if (p.at <= target + 20000) i = j; });
    // A gap (laptop asleep, browser closed): the point before the window is far older than asked, so use the first
    // point after the gap instead; "Last 5 mins" must never turn into "since 08:22 am"
    if (target - pts[i].at > 2 * 60000 && pts[i + 1]) i++;
    return { base: pts[i].oi, since: pts[i].at, closed };
  }
  function delta(src, r, side) {
    const i = side === "ce" ? 0 : 1;
    if (!src.base) return 0;
    if (src.prev) return src.base[r.strike]?.[i] || 0;
    const b = src.base[r.strike]?.[i];
    return b == null ? 0 : (r[side]?.oi || 0) - b;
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
        `<div class="vb ${cls}" style="height:${(oi / max) * 92}%">${changeMarks(oi, d)}</div>`;
      cols += `<div class="col" data-k="${r.strike}">${bar("pe", r.pe?.oi || 0, dp)}${bar("ce", r.ce?.oi || 0, dc)}</div>`;
      const lc = sr.S === r.strike ? "lsup" : sr.R === r.strike ? "lres" : sr.MP === r.strike ? "lmp" : atm ? "atm" : "";
      labels += `<span class="${lc}" data-k="${r.strike}">${r.strike}</span>`; // S/R named in the line above; here only coloured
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
    searchFill(k);
  }
  // The same option is typed into Kite's search box (top left), so the user can add it to the watchlist with Kite's
  // own + button. The extension only types: it never presses + or anything else, and doesn't read the watchlist.
  function searchFill(k) {
    let m = /^([A-Z]+)\d{2}[1-9OND]\d{2}(\d+(?:\.\d+)?)(CE|PE)$/.exec(k.sym) || /^([A-Z]+)\d{2}[A-Z]{3}(\d+(?:\.\d+)?)(CE|PE)$/.exec(k.sym);
    const inp = document.querySelector('input[placeholder^="Search eg"], .omnisearch input');
    if (!m || !inp || !inp.offsetParent) return; // not an option, or the search box isn't on screen
    inp.focus();
    inp.value = `${m[1]} ${m[2]} ${m[3]}`;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: m[3].slice(-1) }));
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
    const arrow = now > old + 0.005 ? "▲" : now < old - 0.005 ? "▼" : ""; // no arrow = about the same
    return now.toFixed(2) + arrow; // short, so PCR, VIX and the clock fit on one line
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
    return ` <span style="display:inline-block;margin-right:6px;white-space:nowrap">Scalp: ${c ? `<b>${c.k} CE</b>` : "no CE"} · ${p ? `<b>${p.k} PE</b>` : "no PE"}</span>`;
  }

  // Lines above the chart: support/resistance, then the biggest OI moves in the chosen window
  function summaryHtml(snap, src, sup, res) {
    const all = snap.rows;
    $("iNow").innerHTML = `<tr><td colspan="4">Waiting for the next update…</td></tr>`;
    oiBias = null;
    let html = `<div><span class="nw"><span class="g">S</span> <b>${sup?.strike ?? "–"}</b> (${fmt(sup?.pe?.oi || 0)})</span>` +
               `<span class="nw"><span class="r">R</span> <b>${res?.strike ?? "–"}</b> (${fmt(res?.ce?.oi || 0)})</span>` +
               (snap.maxPain != null ? `<span class="nw"><span class="mp">MP</span> <b>${snap.maxPain}</b></span>` : "") +
               `${scalpHtml(snap)}</div>`;
    if (!src.base || (!src.prev && src.since >= snap.at))
      return html + `<div>OI change: ${src.closed ? "market closed (pick Full day to see today's change)" : "waiting for the next update…"}</div>`;
    let bp = null, bc = null, sumP = 0, sumC = 0, tot = 0;
    for (const r of all) {
      const dp = delta(src, r, "pe"), dc = delta(src, r, "ce");
      sumP += dp; sumC += dc; tot += Math.abs(dp) + Math.abs(dc);
      if (!bp || Math.abs(dp) > Math.abs(bp.d)) bp = { k: r.strike, d: dp };
      if (!bc || Math.abs(dc) > Math.abs(bc.d)) bc = { k: r.strike, d: dc };
    }
    const when = src.prev ? "today" : `since ${hhmm(src.since)}`;
    if (!tot) $("iNow").innerHTML = `<tr><td colspan="4">No OI change ${when}</td></tr>`;
    if (!tot) { oiBias = { u: snap.underlying, dir: 0, at: snap.at }; return html + `<div>No OI change ${when}</div>`; }
    const move = (b, side) => {
      if (!b || !b.d) return "";
      const add = b.d > 0, bull = side === "Put" ? add : !add; // Put writing / Call unwinding = bullish
      return `<span class="${bull ? "g" : "r"}">${side} ${add ? "writing" : "unwinding"}</span> <b>${b.k}</b> ${sgn(b.d)}`;
    };
    const net = sumP - sumC;
    oiBias = { u: snap.underlying, dir: net > 0.15 * tot ? 1 : net < -0.15 * tot ? -1 : 0, at: snap.at };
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
    renderTrendOi();
    renderSignal();
    const body = $("body");
    const sv = ui.loggingIn ? `<div class="msg">Finish the login in the Fyers window…</div>` : statusView(status, enabled);

    if (!snap || (sv && status?.status !== "error")) {
      body.innerHTML = sv || `<div class="msg">Waiting for data…</div>`;
      $("m1").textContent = ""; $("m2").textContent = ""; $("chg").textContent = ""; $("sum").innerHTML = "";
      wireLogin();
      lastSrc = null; drawOverlay();
      return;
    }

    setTitle();
    $("und").value = snap.underlying;
    const exp = $("exp");
    exp.innerHTML = snap.expiries.slice(0, 3).map((e) => `<option value="${e.ts}">${e.label}</option>`).join("");
    const cur = snap.expiries.find((e) => e.label === snap.expiryLabel);
    if (cur) exp.value = cur.ts;

    // wraps only between the parts
    // PCR and VIX on the clock line, left of the time (the spot price shows on the bars' dashed blue line, not here)
    $("m1").innerHTML = [`PCR ${pcrText(snap, history)}`, ...(snap.vix ? [`VIX ${vixText(snap, history)}`] : [])]
      .map((x) => `<span style="white-space:nowrap">${esc(x)}</span>`).join(`<i class="sep">·</i><wbr>`);
    marketClosed = status?.status === "market_closed";
    lastAt = snap.at;
    paintClock();

    const src = deltaSource(snap, history);
    $("chg").textContent = src.prev ? "Δ full day" : src.since ? `Δ since ${hhmm(src.since)}` : "";


    const all = snap.rows;
    const step = all.length > 1 ? Math.abs(all[0].strike - all[1].strike) : 50;
    // Support / resistance = strikes with the highest Put / Call OI in the fetched range
    const { sup, res } = topOi(snap);
    const sr = { S: sup?.strike, R: res?.strike, MP: snap.maxPain };
    $("sum").innerHTML = summaryHtml(snap, src, sup, res);
    lastHistory = history;
    renderSignal();

    const rows = all; // all strikes from Settings (the ±3 button was removed in 3.31.1)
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
  // OI on the Kite chart (Settings → Chart → OI bars, on by default; index charts only)
  //   chartbridge.js (page world) reports the chart's visible price range and pane position;
  //   here each strike gets a Call (red, above) and Put (green, below) bar at its price level.
  // =====================================================================
  const IDX = [[/NIFTY BANK|BANKNIFTY/, "BANKNIFTY"], [/NIFTY FIN SERVICE|FINNIFTY|NIFTY MID SELECT|MIDCPNIFTY/, null], // not offered (and not NIFTY)
               [/SENSEX/, "SENSEX"], [/NIFTY/, "NIFTY"]];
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
    .oc{background:rgba(229,83,75,.65)}.op{background:rgba(70,199,104,.65)}
    .ob i{position:absolute;left:0;top:0;bottom:0;box-sizing:border-box;border-right:1px solid rgba(255,255,255,.9);background:repeating-linear-gradient(45deg,rgba(255,255,255,.75) 0 2px,transparent 2px 5px)}
    .od{position:absolute;box-sizing:border-box;border:1px dashed;border-right:none}.od.oc{background:none;border-color:#ff7b73}.od.op{background:none;border-color:#5fe082}
    .ln{position:absolute;height:0;border-top:1px dashed #e0a82e}.ln.or{border-top-color:#4fa3ff}
    .ln b{position:absolute;z-index:1;bottom:1px;left:6px;font:600 10px/1.3 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:#9a6f12;border-radius:3px;padding:0 4px;white-space:nowrap}
    .ln.or b{left:130px;background:#2563b0}
    .ln.mp{border-top:1px dotted #b58cff}.ln.mp b{background:#7c4dcc}.ln.mp.sh b{left:250px}
    /* My alerts: red line, drag it up / down to move the alert, × removes it */
    .ln.al{border-top:1px solid #e5534b;pointer-events:auto;cursor:ns-resize;touch-action:none}
    .ln.al::before{content:"";position:absolute;left:0;right:0;top:-5px;height:9px}
    .ln.al.drag{border-top-style:dashed}
    .ln.al b{left:370px;display:flex;align-items:center;gap:4px;padding:0 2px 0 5px;background:#d0342c}
    .alx{display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;border-radius:2px;cursor:pointer;font-size:12px;line-height:1;background:rgba(0,0,0,.25)}
    .alx:hover{background:rgba(0,0,0,.6)}
    .gb{position:absolute;border:1px solid}.gu{background:rgba(38,166,154,.22);border-color:rgba(38,166,154,.8)}
    .gd{background:rgba(239,83,80,.22);border-color:rgba(239,83,80,.8)}.gf{opacity:.45;border-style:dashed}.gf.gs{opacity:.9}
    .gk{background:rgba(255,179,0,.2);border-color:rgba(255,179,0,.85)}
    .gx{position:absolute;top:1px;right:1px;width:15px;height:15px;display:flex;align-items:center;justify-content:center;pointer-events:auto;cursor:pointer;
        font:700 12px/1 -apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:rgba(0,0,0,.55);border-radius:3px}
    .gx:hover{background:#e5534b}.gb.sm .gx{top:-17px}
    #vw{position:absolute;overflow:hidden;display:none}#vw text{font:600 10px -apple-system,Segoe UI,Roboto,sans-serif;fill:#ff5fa8;stroke:rgba(0,0,0,.75);stroke-width:3px;paint-order:stroke}
  </style><div id="ov"></div><div id="al"></div><div id="gp"></div><svg id="vw"></svg>`;
  const ovEl = ovRoot.getElementById("ov"), gpEl = ovRoot.getElementById("gp"), vwEl = ovRoot.getElementById("vw");
  const alEl = ovRoot.getElementById("al"); // My alerts' red lines: own layer, so redraws don't break a drag
  // Gap boxes the user closed with × ("symbol|timeframe|candle"), kept so they stay gone after a page reload
  let gapHidden = new Set();
  chrome.storage.local.get("gapHidden").then((v) => { gapHidden = new Set(v.gapHidden || []); drawOverlay(); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.gapHidden) { gapHidden = new Set(ch.gapHidden.newValue || []); drawOverlay(); } });
  // Gaps seen live today ("symbol|timeframe|candle" → gap). Kite can correct its candles on a page refresh and the gap
  // is then gone from them; its box is still drawn from here (amber). Starts again each day.
  let gapKept = { date: "", list: {} };
  const gapKeptOf = (v) => (v?.date === istDate() && v.list ? v : { date: istDate(), list: {} });
  chrome.storage.local.get("gapKept").then((v) => { gapKept = gapKeptOf(v.gapKept); drawOverlay(); });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.gapKept) { gapKept = gapKeptOf(ch.gapKept.newValue); drawOverlay(); } });
  function gapKeep(hk, g) {
    gapKept = gapKeptOf(gapKept);
    gapKept.list[hk] = g;
    navigator.locks.request("palani-gapkept", async () => { // two Kite tabs may save at the same time
      const v = gapKeptOf((await chrome.storage.local.get("gapKept")).gapKept);
      v.list[hk] = g;
      v.list = Object.fromEntries(Object.entries(v.list).slice(-300));
      await chrome.storage.local.set({ gapKept: v });
    }).catch(() => {});
  }
  gpEl.addEventListener("pointerdown", (e) => { // pointerdown: the boxes are redrawn often, a click could miss
    const x = e.target.closest?.(".gx");
    if (!x) return;
    e.preventDefault(); e.stopPropagation();
    gapHidden.add(x.dataset.k);
    chrome.storage.local.set({ gapHidden: [...gapHidden].slice(-300) });
    drawOverlay();
  });
  let geo = null, ovWanted = null, lastSrc = null, levels = null;
  let ovScale = null, alDrag = null; // the index chart's price scale (last draw); the alert line being dragged
  function ovPrice(y) { // screen y → price on the index chart (inverse of drawOverlay's yOf)
    const s = ovScale;
    if (!s) return NaN;
    const f = (y - s.top) / s.height;
    return s.log ? Math.exp(Math.log(s.to) - f * (Math.log(s.to) - Math.log(s.from))) : s.to - f * (s.to - s.from);
  }
  alEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const x = e.target.closest?.("[data-alx]");
    if (x) { // × on the line: remove that alert
      e.preventDefault(); e.stopPropagation();
      const id = x.dataset.alx;
      myAlEdit((list) => list.filter((a) => a.id !== id));
      return;
    }
    const ln = e.target.closest?.(".ln.al");
    if (!ln || !ovScale) return;
    e.preventDefault(); e.stopPropagation(); // the chart underneath doesn't scroll while dragging
    ln.setPointerCapture(e.pointerId);
    const dy = e.clientY - parseFloat(ln.style.top);
    alDrag = { id: ln.dataset.al, px: null };
    ln.classList.add("drag");
    const move = (ev) => {
      const s = ovScale;
      if (!s) return; // chart scale lost for a moment (e.g. chart reloading): keep the last spot
      const y = Math.max(s.top, Math.min(s.top + s.height, ev.clientY - dy)), p = Math.round(ovPrice(y));
      if (!(p > 0)) return;
      ln.style.top = y.toFixed(1) + "px";
      ln.querySelector(".alp").textContent = `Alert ${p}`;
      alDrag.px = p;
    };
    const up = () => {
      ln.removeEventListener("pointermove", move); ln.removeEventListener("pointerup", up); ln.removeEventListener("pointercancel", up);
      const { id, px } = alDrag;
      alDrag = null;
      if (!px) return drawOverlay();
      myAlEdit((list) => { // new price: its side is worked out again from where the index is now
        const a = list.find((y) => y.id === id);
        if (!a || a.rang || a.px === px) return false;
        const now = alPrice(a.u);
        Object.assign(a, { px, dir: now ? (now < px ? 1 : -1) : 0, from: now || null, at: Date.now() });
        return list;
      }).then((ok) => { if (!ok) drawOverlay(); });
    };
    ln.addEventListener("pointermove", move); ln.addEventListener("pointerup", up); ln.addEventListener("pointercancel", up);
  });
  // Gap alert state (see "Gap alert" below): candles from the background, the selected chart's position from the bridge
  const gp = { on: false, name: "", port: null, want: "", res: null, geo: null, bars: [], kite: null, err: "", status: "", seen: null, seenSrc: "", shift: 0, shiftFor: "" };

  // ---- Volume bars: the index's futures volume (background volfeed.js: Fyers history + live stream) ----
  // Drawn on a canvas along the bottom of the index chart's price pane, one bar under each candle.
  const volCv = document.createElement("canvas");
  volCv.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;display:none";
  ovRoot.appendChild(volCv);
  const vol = { port: null, want: "", bars: new Map(), sym: "", status: "", err: "", note: "", gap: null, shift: 0, shiftFor: "" };
  const volFeedOn = () => ui.chartVol || ui.chartVwap; // both use the same futures candles
  const VOL_H = 0.18; // share of the pane's height
  function volWantNow() {
    if (!volFeedOn() || !ovWanted || !geo?.ok || !geo.res) return "";
    return `${ovWanted}|${geo.res}`;
  }
  function syncVol() {
    const w = volWantNow();
    if (w === vol.want) return;
    vol.want = w; vol.bars = new Map(); vol.sym = ""; vol.err = ""; vol.status = ""; vol.note = ""; vol.gap = null; vol.shiftFor = "";
    if (!w) { if (vol.port) { try { vol.port.disconnect(); } catch (e) { /* gone */ } vol.port = null; } return; }
    volPost();
  }
  function volPost() {
    if (!alive()) return;
    if (!vol.port) {
      try { vol.port = X.runtime.connect({ name: "vol" }); } catch (e) { vol.port = null; return; }
      vol.port.onMessage.addListener(volOnMsg);
      vol.port.onDisconnect.addListener(() => { // the background restarted: ask again
        vol.port = null;
        if (vol.want && alive()) setTimeout(() => { if (vol.want && !vol.port) volPost(); }, 1000);
      });
    }
    const [u, res] = vol.want.split("|");
    // have = candles already on screen: after the close the background then makes no new Fyers call for them
    try { vol.port.postMessage({ want: { u, res, have: vol.bars.size > 0 } }); } catch (e) { vol.port = null; }
  }
  setInterval(() => { if (vol.port) try { vol.port.postMessage({ ping: 1 }); } catch (e) { /* gone */ } }, 20000); // keeps the background awake
  function volOnMsg(m) {
    const [u, res] = vol.want.split("|");
    if (!m || m.u !== u) return;
    if (m.t === "status") vol.status = m.status || "";
    else if (String(m.res) !== String(volResKey(res))) return;
    else if (m.t === "full") { vol.bars = new Map(m.bars.map((b) => [b[0], b])); vol.sym = m.sym || ""; vol.err = m.err || ""; vol.status = m.status ?? vol.status; vol.gap = m.gap ?? null; vol.shiftFor = ""; }
    else if (m.t === "bars") { for (const b of m.bars) vol.bars.set(b[0], b); vol.gap = m.gap ?? vol.gap; }
    vol.note = vol.err || (vol.status && vol.status !== "live" ? vol.status : "");
    drawOverlay();
  }
  const volResKey = (r) => { const s = String(r).toUpperCase(); return /^\d+$/.test(s) ? +s : s === "D" || s === "1D" ? "D" : null; };
  // Kite's candle time → the key the background uses: candle start (seconds), or the IST date for day candles
  function volKeyOf(t, res) {
    if (t > 1e12) t = Math.floor(t / 1000);
    if (res === "D") return new Date((t + 19800) * 1000).toISOString().slice(0, 10);
    const day = Math.floor((t + 19800) / 86400) * 86400 - 19800, open = day + 555 * 60, step = res * 60;
    return t < open ? open : open + Math.floor((t - open) / step) * step;
  }
  // Kite's candle times are normally real UTC, so as soon as one candle matches ours there is no shift. Only when none
  // does, try times shifted to IST. (Not "the most matches wins": a candle we don't have, or the empty space right of the
  // last one, would make the wrong shift win.) Times before 9:15 don't count: volKeyOf moves them to the 9:15 candle.
  function timeShift(list, has, res) { // null = can't tell yet
    for (const sh of [0, -19800, 19800]) if (list.some(([t]) => {
      const x = (t > 1e12 ? Math.floor(t / 1000) : +t) + sh, k = volKeyOf(x, res);
      return k <= x && has(k);
    })) return sh;
    return null;
  }
  // Where each visible candle is on screen. Best: the chart's own positions (from the bridge).
  // Fallback: spread our candles evenly over the visible time range.
  function volCandles(res) {
    if (geo.bars?.length) {
      const list = geo.bars.filter((b) => b[0] != null);
      if (vol.shiftFor !== vol.want && vol.bars.size && res !== "D") {
        const sh = timeShift(list, (k) => vol.bars.has(k), res);
        vol.shift = sh ?? 0;
        if (sh != null) vol.shiftFor = vol.want;
      }
      const sh = res === "D" ? 0 : vol.shift;
      return { w: geo.spacing || 6, list: list.map(([t, x]) => [volKeyOf(+t + sh, res), x]) };
    }
    if (!geo.vr || res === "D") return null;
    const from = volKeyOf(geo.vr.from, res), to = geo.vr.to > 1e12 ? geo.vr.to / 1000 : +geo.vr.to;
    const keys = [...vol.bars.keys()].filter((k) => k >= from && k <= to).sort((a, b) => a - b);
    if (!keys.length) return null;
    const extra = Math.max(0, Math.floor((to - keys[keys.length - 1]) / (res * 60))); // empty space right of the last candle
    const slot = geo.width / (keys.length + extra);
    return { w: slot, list: keys.map((k, i) => [k, geo.left + (i + 0.5) * slot]) };
  }
  const VOL_MA = 20;
  function volMa() { // candle key → average volume of it and the 19 candles before it (needs 20 candles)
    const out = new Map(), list = [...vol.bars.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    let sum = 0;
    list.forEach((b, i) => {
      sum += b[1];
      if (i >= VOL_MA) sum -= list[i - VOL_MA][1];
      if (i >= VOL_MA - 1) out.set(b[0], sum / VOL_MA);
    });
    return out;
  }
  function drawVol() {
    const g = geo, show = ui.chartVol && ovWanted && g?.ok && vol.want && vol.bars.size;
    if (!show) { volCv.style.display = "none"; return; }
    const res = volResKey(g.res);
    const cand = res != null && volCandles(res);
    if (!cand) { volCv.style.display = "none"; return; }
    const H = Math.round(g.height * VOL_H), top = g.top + g.height - H, dpr = devicePixelRatio || 1;
    const W = g.width, pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (volCv.width !== pw || volCv.height !== ph) { volCv.width = pw; volCv.height = ph; }
    Object.assign(volCv.style, { display: "block", left: g.left + "px", top: top + "px", width: W + "px", height: H + "px" });
    const cx = volCv.getContext("2d");
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    const seen = cand.list.map(([k, x]) => [vol.bars.get(k), x - g.left]).filter(([b, x]) => b && x > -cand.w && x < W + cand.w);
    if (!seen.length) return;
    // Volume MA: average of the last VOL_MA candles' volume (like Kite's Volume MA), from the same candles: no extra call
    const ma = volMa();
    const max = Math.max(1, ...seen.map(([b]) => Math.max(b[1], ma.get(b[0]) || 0)));
    const yv = (v) => H - Math.max(1, (v / max) * (H - 4));
    const bw = Math.max(1, Math.min(cand.w * 0.7, cand.w - 1));
    for (const [b, x] of seen) {
      cx.fillStyle = b[2] ? "rgba(38,166,154,.55)" : "rgba(239,83,80,.55)";
      cx.fillRect(x - bw / 2, yv(b[1]), bw, H - yv(b[1]));
    }
    cx.beginPath();
    let on = false;
    for (const [b, x] of seen) {
      const m = ma.get(b[0]);
      if (m == null) { on = false; continue; }
      if (on) cx.lineTo(x, yv(m)); else cx.moveTo(x, yv(m));
      on = true;
    }
    cx.strokeStyle = "#2196f3"; cx.lineWidth = 1.5; cx.stroke(); // bars and MA line only: no text label (user asked)
  }

  // ---- VWAP line: session VWAP of the same futures candles (no extra call), moved by the futures − index price gap ----
  // Like Kite's: from 9:15, each candle's (high + low + close) ÷ 3 weighted by its volume. Latest session only, as the
  // gap is known for that one. So price is above the line when the futures are above their own VWAP.
  function vwapGap(list, open, res) { // list = our candles, oldest first; open = 9:15 of the latest session
    if (vol.gap != null) return vol.gap; // measured live by the background
    const end = (k) => Math.min(k + res * 60, open + 375 * 60), last = list[list.length - 1];
    // Not measured that day: compare with the index's 15-min candles of that day (already here for the 15 Min / Prev Day lines)
    const gaps = [];
    for (const [t, c] of (levels?.underlying === ovWanted && levels.closes) || []) {
      const b = list.findLast((x) => x[0] < t);
      if (b && b[0] >= open && b[4] != null && end(b[0]) >= t && end(b[0]) - t < 300) gaps.push(b[4] - c);
    }
    if (gaps.length) return gaps.reduce((a, g) => a + g, 0) / gaps.length;
    // Else the index price of an OI refresh made during the last candle, in market hours
    const s = lastSnap, at = s ? s.at / 1000 : 0;
    return last[4] != null && s?.spot > 0 && s.underlying === ovWanted && at >= Math.max(open, last[0]) && at < end(last[0]) ? last[4] - s.spot : null;
  }
  function vwapPoints() { // candle key → VWAP on the index chart's scale
    const out = new Map(), list = [...vol.bars.values()].sort((a, b) => a[0] - b[0]);
    if (!list.length) return out;
    const last = list[list.length - 1][0], open = volKeyOf(Math.floor((last + 19800) / 86400) * 86400 - 19800, 1); // 9:15 that day
    const gap = vwapGap(list, open, volResKey(geo.res));
    if (gap == null) return out;
    let pv = 0, v = 0;
    for (const b of list) {
      if (b[0] < open || b[3] == null) continue;
      pv += b[3] * b[1]; v += b[1];
      if (v > 0) out.set(b[0], pv / v - gap);
    }
    return out;
  }
  function vwapNote() { // why there is no line, if there is something to say
    if (!ui.chartVwap || !geo?.ok) return "";
    if (volResKey(geo.res) === "D") return " · VWAP: minute chart only";
    if (!ui.chartVol && vol.note && vol.note !== "market closed") return ` · VWAP: ${vol.note}`;
    return vol.bars.size && !vwapPoints().size ? " · VWAP: waiting for the index price" : "";
  }
  function drawVwap() {
    const g = geo, res = g && volResKey(g.res);
    const show = ui.chartVwap && ovWanted && g?.ok && vol.want && vol.bars.size && res != null && res !== "D" && g.mode !== 2 && g.mode !== 3 && g.to !== g.from;
    const cand = show && volCandles(res), vw = cand && vwapPoints();
    if (!vw?.size) { vwEl.style.display = "none"; return; }
    const Lg = Math.log, { from, to, height } = g;
    const yOf = g.mode === 1 && from > 0 ? (p) => ((Lg(to) - Lg(p)) / (Lg(to) - Lg(from))) * height : (p) => ((to - p) / (to - from)) * height;
    const pts = cand.list.filter(([k]) => vw.has(k)).map(([k, x]) => [x - g.left, yOf(vw.get(k)), vw.get(k)]);
    if (!pts.length) { vwEl.style.display = "none"; return; }
    Object.assign(vwEl.style, { display: "block", left: g.left + "px", top: g.top + "px", width: g.width + "px", height: height + "px" });
    // line only, thin and a little see-through: no "VWAP 25402.28" text label (user asked)
    vwEl.innerHTML = `<polyline fill="none" stroke="#ff5fa8" stroke-opacity=".65" stroke-width="1.1" stroke-linejoin="round" points="${pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ")}"/>`;
  }

  const linesOn = () => ui.linePd || ui.line15;
  const levelsOn = () => linesOn() || ui.chartVwap; // the VWAP line uses the same 15-min index candles
  function overlayWanted() {
    // independent of the AVG window, so the chart keeps its OI levels
    // any chart page will do: the bridge finds the index chart, even when another chart of a split layout is selected
    return ui.loggedIn && (ui.chartOi || linesOn() || volFeedOn() || myAl.some((a) => !a.rang)) && host.style.display !== "none" && lastSnap && currentInstrument() ? lastSnap.underlying : null;
  }
  let ovVol = false;
  function syncOverlay() {
    const w = overlayWanted(), wv = !!(w && volFeedOn());
    if (w !== ovWanted || wv !== ovVol) {
      if (w !== ovWanted && w && levelsOn()) send("levels");
      ovWanted = w; ovVol = wv; geo = null;
      window.postMessage({ source: "palani-cs", want: w, vol: wv }, location.origin);
    }
    syncVol();
    drawOverlay();
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "palani-bridge") return;
    if (e.data.hello) { // bridge (re)loaded → tell it again what we need
      if (ovWanted) window.postMessage({ source: "palani-cs", want: ovWanted, vol: ovVol }, location.origin);
      if (gp.on) window.postMessage({ source: "palani-gap", on: true, name: gp.name }, location.origin);
      return;
    }
    if (e.data.gapGeo) {
      gp.geo = e.data.gapGeo;
      if (gp.geo.ok && gp.geo.res) gp.res = volResKey(gp.geo.res); // kept while the chart is briefly hidden
      syncGap();
      return;
    }
    if (e.data.gapOhlc) { // the index chart's own candles: boxes then match exactly what is on screen
      const k = e.data.gapOhlc;
      gp.kite = Array.isArray(k.rows) ? { sym: String(k.sym || ""), res: String(k.res || ""), rows: k.rows } : null;
      if (gp.want) { gapCheck(); drawOverlay(); }
      return;
    }
    if (e.data.opened === false) return; // answer to a strike click, handled there
    if (e.data.idx !== ovWanted) return; // late answer for another index
    geo = e.data;
    syncVol();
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
    drawVol();
    drawVwap();
    drawGap();
    const say = (t) => { note.textContent = t.replace(/^\s*·\s*/, ""); }; // its own item in the legend: no leading " · "
    if (!ovWanted || !lastSnap) { ovEl.innerHTML = ""; if (!alDrag) alEl.innerHTML = ""; ovScale = null; say(gapNote()); return; }
    const g = geo;
    const ok = g?.ok && isFinite(g.from) && isFinite(g.to) && g.to !== g.from && g.mode !== 2 && g.mode !== 3;
    const why = !g || ok ? "" : g.ok ? "use normal/log scale" : g.reason; // only say something when it can't draw
    say((why ? ` · on chart: ${why}` : "") + (ui.chartVol && vol.note ? ` · volume: ${vol.note}` : "") + vwapNote() + gapNote());
    if (!ok) { ovEl.innerHTML = ""; if (!alDrag) alEl.innerHTML = ""; ovScale = null; return; }
    const { from, to, top, left, width, height } = g;
    const L = (x) => Math.log(x);
    const yOf = g.mode === 1 && from > 0
      ? (p) => top + ((L(to) - L(p)) / (L(to) - L(from))) * height
      : (p) => top + ((to - p) / (to - from)) * height;
    const rows = lastSnap.rows;
    const step = rows.length > 1 ? Math.abs(rows[0].strike - rows[1].strike) : 50;
    const band = Math.abs(yOf(rows[0]?.strike || 0) - yOf((rows[0]?.strike || 0) - step));
    const bh = Math.max(2, Math.min(12, band * 0.3)); // thick enough to see the stripes: Call just above the strike price, Put just below
    const max = Math.max(1, ...rows.flatMap((r) => [r.ce?.oi || 0, r.pe?.oi || 0]));
    const maxW = width * 0.4, right = left + width;
    let html = "";
    // My alerts still waiting, on this index: a red line at each price (not redrawn while one is being dragged)
    ovScale = { top, height, from, to, log: g.mode === 1 && from > 0 };
    if (!alDrag) alEl.innerHTML = myAl.filter((a) => !a.rang && a.u === ovWanted).map((a) => {
      const y = yOf(a.px);
      return y < top || y > top + height ? "" : `<div class="ln al" data-al="${esc(a.id)}" style="left:${left}px;top:${y.toFixed(1)}px;width:${width}px">` +
        `<b><span class="alp">Alert ${esc(a.px)}</span><span class="alx" data-alx="${esc(a.id)}" role="button" aria-label="Remove alert">×</span></b></div>`;
    }).join("");
    for (const [cls, name, price] of levelLines()) {
      const y = yOf(price);
      if (y < top || y > top + height) continue; // outside the visible price range
      html += `<div class="ln ${cls}" style="left:${left}px;top:${y.toFixed(1)}px;width:${width}px"><b>${name} ${price}</b></div>`;
    }
    const mp = ui.chartOi ? lastSnap.maxPain : null, ymp = mp != null ? yOf(mp) : NaN;
    // label at the left edge; moved right only when a Prev H / Prev L label sits at the same height
    const mpHit = levelLines().some(([cls, , p]) => cls === "pd" && Math.abs(yOf(p) - ymp) < 16);
    if (ymp >= top && ymp <= top + height) html += `<div class="ln mp${mpHit ? " sh" : ""}" style="left:${left}px;top:${ymp.toFixed(1)}px;width:${width}px"><b>Max pain ${mp}</b></div>`;
    for (const r of ui.chartOi ? rows : []) {
      const y = yOf(r.strike);
      if (y - bh < top || y + bh > top + height) continue; // outside the visible price range
      const bar = (cls, oi, d, y0) => {
        const w = Math.max(1, (oi / max) * maxW);
        const inc = d > 0 && oi > 0 ? Math.min(100, (d / oi) * 100) : 0; // striped tip = OI added in the chosen window
        // dashed box beyond the tip = OI removed (same limit as the panel, and never past the chart's left edge)
        const dw = d < 0 ? Math.min((-d / max) * maxW, w * 2, width - w) : 0;
        const gone = dw >= 1 ? `<div class="od ${cls}" style="left:${(right - w - dw).toFixed(1)}px;top:${y0.toFixed(1)}px;width:${dw.toFixed(1)}px;height:${bh.toFixed(1)}px"></div>` : "";
        return `<div class="ob ${cls}" style="left:${(right - w).toFixed(1)}px;top:${y0.toFixed(1)}px;width:${w.toFixed(1)}px;height:${bh.toFixed(1)}px">` +
               (inc ? `<i style="width:${inc.toFixed(1)}%"></i>` : "") + `</div>` + gone;
      };
      const src = lastSrc || {};
      html += bar("oc", r.ce?.oi || 0, delta(src, r, "ce"), y - bh) + bar("op", r.pe?.oi || 0, delta(src, r, "pe"), y);
    }
    ovEl.innerHTML = html;
  }

  // =====================================================================
  // Gap alert (Settings → Alerts, off by default): a new candle of the index (spot) chart opens above the
  // previous candle's high or below its low (real empty space) by at least the points or % set there. Index charts only, no options.
  //   Candles: the index chart's own (chartbridge.js, read only), so boxes match what is on screen; as a backup the
  //   background gapfeed.js ones, from the user's own Fyers login (one history call per chart, then the live stream).
  //   Screen position of the chart and its candles: chartbridge.js. A box marks each gap until price comes back to the
  //   previous high / low (filled: dashed and faded). The alert rings once, for the candle that just started, in market hours.
  // =====================================================================
  const FY_INDEX = { "NIFTY 50": "NSE:NIFTY50-INDEX", "NIFTY BANK": "NSE:NIFTYBANK-INDEX", "SENSEX": "BSE:SENSEX-INDEX",
                     "NIFTY FIN SERVICE": "NSE:FINNIFTY-INDEX", "NIFTY MID SELECT": "NSE:MIDCPNIFTY-INDEX" };
  // Gap boxes and alerts are for the index (spot) chart only: option prices jump too much for a gap size to mean the
  // same thing. Index = the selected chart if it is an index, else the panel's index (its chart in a split layout).
  const KITE_IDX = { NIFTY: "NIFTY 50", BANKNIFTY: "NIFTY BANK", SENSEX: "SENSEX" };
  function gapTarget() {
    const ins = currentInstrument();
    if (!ins) return null;
    const name = ins.exch === "INDICES" ? String(ins.sym).toUpperCase() : KITE_IDX[lastSnap?.underlying] || "";
    return FY_INDEX[name] ? { name, fy: FY_INDEX[name] } : null;
  }
  const gapResOk = (r) => r === "D" || (r >= 1 && r <= 240);
  function syncGap() {
    const tg = ui.gapAlert && ui.loggedIn && host.style.display !== "none" ? gapTarget() : null;
    const on = !!tg, name = tg?.name || "";
    if (on !== gp.on || name !== gp.name) {
      if (name !== gp.name) { gp.geo = null; gp.res = null; }
      gp.on = on; gp.name = name;
      window.postMessage({ source: "palani-gap", on, name }, location.origin);
      if (!on) { gp.geo = null; gp.res = null; }
    }
    const fy = tg?.fy || null;
    const w = fy && gapResOk(gp.res) ? `${fy}|${gp.res}` : "";
    if (w !== gp.want) {
      Object.assign(gp, { want: w, bars: [], kite: null, err: "", status: "", seen: null, shiftFor: "" });
      if (w) gapPost();
      else if (gp.port) { try { gp.port.disconnect(); } catch (e) { /* gone */ } gp.port = null; }
    }
    drawOverlay();
  }
  function gapPost() {
    if (!alive() || !gp.want) return;
    if (!gp.port) {
      try { gp.port = X.runtime.connect({ name: "gap" }); } catch (e) { gp.port = null; return; }
      gp.port.onMessage.addListener(gapOnMsg);
      gp.port.onDisconnect.addListener(() => { // the background restarted: ask again
        gp.port = null;
        if (gp.want && alive()) setTimeout(() => { if (gp.want && !gp.port) gapPost(); }, 1000);
      });
    }
    const i = gp.want.lastIndexOf("|");
    const have = gp.bars.length > 0 || !!gp.kite?.rows?.length; // candles already here (Fyers or the chart's own)
    try { gp.port.postMessage({ want: { fy: gp.want.slice(0, i), res: gp.want.slice(i + 1), have } }); } catch (e) { gp.port = null; }
  }
  setInterval(() => { if (gp.port) try { gp.port.postMessage({ ping: 1 }); } catch (e) { /* gone */ } }, 20000); // keeps the background awake
  function gapOnMsg(m) {
    if (!m || `${m.fy}|${m.res}` !== gp.want) return;
    if (m.t === "gap") { gp.bars = Array.isArray(m.bars) ? m.bars : []; gp.err = m.err || ""; gp.status = m.status || ""; gapCheck(); }
    else if (m.t === "gapBar" && Array.isArray(m.bar)) { // the candle being formed (live from the stream)
      const last = gp.bars[gp.bars.length - 1];
      if (last && last[0] === m.bar[0]) gp.bars[gp.bars.length - 1] = m.bar;
      else if (!last || m.bar[0] > last[0]) { gp.bars = [...gp.bars, m.bar]; gapCheck(); }
    } else if (m.t === "gapStatus") gp.status = m.status || "";
    else return;
    drawOverlay();
  }
  // Every gap in the candles we have: [key, open, high, low, close] rows, oldest first
  // Candles to look at: the chart's own (Kite) when the bridge can read them, else the Fyers ones
  function gapBars() {
    const k = gp.kite, g = gp.geo;
    if (k && g?.ok && k.sym === g.sym && k.res === String(g.res) && k.rows.length >= 2) return { rows: k.rows, kite: true };
    return { rows: gp.bars, kite: false };
  }
  function gapBig(o, pc) { // at least the smallest gap set in Settings
    const inPct = ui.gapUnit === "pct", d = Math.abs(o - pc);
    return inPct ? (d / pc) * 100 >= Math.max(0.001, +ui.gapPct || 0.02) : d >= Math.max(0.5, +ui.gapPts || 10);
  }
  function gapList() {
    const b = gapBars().rows, out = [];
    // A gap = real empty space: the candle opens above the previous candle's high (up) or below its low (down).
    // pc = that edge (previous high / low); the box and the size are the empty space between it and the open.
    for (let i = 1; i < b.length; i++) {
      const ph = b[i - 1][2], pl = b[i - 1][3], o = b[i][1];
      if (!(ph > 0) || !(pl > 0) || !(o > 0)) continue;
      const up = o > ph;
      if (!up && !(o < pl)) continue; // opened inside the previous candle's range: no gap
      const pc = up ? ph : pl, pct = (Math.abs(o - pc) / pc) * 100;
      if (!gapBig(o, pc)) continue;
      let fill = null; // first candle that trades back to the previous high / low
      for (let j = i; j < b.length; j++) if (up ? b[j][3] <= pc : b[j][2] >= pc) { fill = b[j][0]; break; }
      out.push({ k: b[i][0], pc, o, up, pct, fill });
    }
    return out;
  }
  // For drawing only (never rings): the gaps above plus those seen live today that the candles no longer show
  function gapDrawList() {
    const list = gapList(), src = gapBars(), b = src.rows, have = new Set(list.map((g) => g.k));
    if (gapKept.date !== istDate()) return list;
    for (const [hk, g] of Object.entries(gapKept.list)) {
      if (hk !== `${gp.want}|${g.k}` || g.kite !== src.kite || have.has(g.k) || !gapBig(g.o, g.pc)) continue;
      const i = b.findIndex((r) => r[0] === g.k);
      if (i < 0) continue;
      // The corrected candle itself overlaps the gap, so look for the fill from the next one (unless it filled live)
      let fill = g.same ? g.k : null;
      for (let j = i + 1; fill == null && j < b.length; j++) if (g.up ? b[j][3] <= g.pc : b[j][2] >= g.pc) fill = b[j][0];
      list.push({ ...g, fill, kept: true });
    }
    return list;
  }
  const gapSeed = () => { if (gp.seen) for (const g of gapList()) gp.seen.add(g.k); };
  function gapCheck() {
    const src = gapBars(), b = src.rows;
    if (!b.length) return;
    const list = gapList(), last = b[b.length - 1][0], res = gp.res;
    if (gp.seenSrc !== String(src.kite)) { gp.seenSrc = String(src.kite); gp.seen = null; } // other candles: start again
    if (!gp.seen) { gp.seen = new Set(list.map((g) => g.k)); return; } // first look: gaps already there don't ring
    for (const g of list) { // a saved gap that filled inside its own candle
      const hk = `${gp.want}|${g.k}`, kept = gapKept.list[hk];
      if (kept && !kept.same && kept.kite === src.kite && g.fill === g.k) gapKeep(hk, { ...kept, same: true });
    }
    for (const g of list) {
      if (gp.seen.has(g.k)) continue;
      gp.seen.add(g.k);
      const now = Date.now() / 1000; // Kite's times may be shifted to IST
      const fresh = res === "D" ? src.kite || g.k === istDate() : [0, -19800, 19800].some((sh) => Math.abs(now - (g.k + (src.kite ? sh : 0)) - res * 30) < res * 30 + 120);
      if (g.k !== last || !fresh || !sessionOpen()) continue; // only the candle that just started
      gapKeep(`${gp.want}|${g.k}`, { k: g.k, pc: g.pc, o: g.o, up: g.up, kite: src.kite, same: g.fill === g.k });
      if (!alertsLive()) continue;
      const name = gp.name;
      fire(`gap|${gp.want}|${g.k}`, `${g.up ? "▲" : "▼"} ${name} gap ${g.up ? "up" : "down"} ${Math.abs(g.o - g.pc).toFixed(2)} (${g.pct.toFixed(3)}%)`, g.up,
        `Why: the ${res === "D" ? "day" : res + " min"} candle opened at ${g.o.toFixed(2)}, ${g.up ? "above" : "below"} the one before's ${g.up ? "high" : "low"} ${g.pc.toFixed(2)}`);
    }
  }
  function gapNote() {
    if (!gp.on) return "";
    const t = gp.geo?.ok && !gapResOk(volResKey(gp.geo.res)) ? "minute or day chart only"
      : gp.err || gp.status || (gp.geo && !gp.geo.ok ? gp.geo.reason : "");
    return t ? ` · gap: ${t}` : "";
  }
  function drawGap() {
    const g = gp.geo, res = gp.res;
    if (!ui.gapBoxIdx) { gpEl.innerHTML = ""; return; } // switched off in Settings → Chart
    const src = gapBars();
    if (!gp.want || !g?.ok || !src.rows.length || !g.bars?.length || g.mode === 2 || g.mode === 3 || !(g.to > g.from)) { gpEl.innerHTML = ""; return; }
    const { from, to, top, height } = g, Lg = Math.log;
    const yOf = g.mode === 1 && from > 0 ? (p) => top + ((Lg(to) - Lg(p)) / (Lg(to) - Lg(from))) * height : (p) => top + ((to - p) / (to - from)) * height;
    const list = g.bars.filter((b) => b[0] != null);
    if (!list.length) { gpEl.innerHTML = ""; return; } // only empty space on screen
    if (!src.kite && gp.shiftFor !== gp.want && res !== "D") {
      const have = new Set(gp.bars.map((b) => b[0])), sh = timeShift(list, (k) => have.has(k), res);
      gp.shift = sh ?? 0;
      if (sh != null) gp.shiftFor = gp.want;
    }
    const sh = res === "D" ? 0 : gp.shift;
    // Kite's own candles share the chart's times; Fyers candles need the same key as the background
    const xs = list.map(([t, x]) => [src.kite ? (t > 1e12 ? Math.floor(t / 1000) : +t) : volKeyOf(+t + sh, res), x]);
    const xOf = new Map(xs), first = xs[0][0], half = (g.spacing || 6) / 2, L = g.left, Rt = g.left + g.width;
    let html = "";
    for (const gap of gapDrawList()) { // every gap of the day; those off screen are skipped below
      const hk = `${gp.want}|${gap.k}`;
      if (gapHidden.has(hk)) continue;
      let x0 = xOf.get(gap.k);
      if (x0 == null) { if (gap.k < first) x0 = L; else continue; } else x0 -= half; // started left of the screen: from the edge
      let x1 = gap.fill == null ? Rt : xOf.get(gap.fill);
      if (x1 == null) { if (gap.fill < first) continue; x1 = Rt; } else x1 += half; // filled off screen: left = gone, right = to the edge
      x0 = Math.max(L, x0); x1 = Math.min(Rt, x1);
      let y0 = yOf(Math.max(gap.o, gap.pc)), y1 = yOf(Math.min(gap.o, gap.pc));
      if (x1 <= x0 || y1 < top || y0 > top + height) continue;
      y0 = Math.max(top, y0); y1 = Math.min(top + height, y1);
      // Filled inside the candle it opened in: a box one candle wide; its × shows only when there is room for it
      const same = gap.fill === gap.k;
      const cross = same && x1 - x0 < 17 ? "" : `<span class="gx" data-k="${hk}">×</span>`;
      html += `<div class="gb ${gap.up ? "gu" : "gd"}${gap.fill != null ? " gf" : ""}${same ? " gs" : ""}${gap.kept ? " gk" : ""}${y1 - y0 < 18 ? " sm" : ""}" style="left:${x0.toFixed(1)}px;top:${y0.toFixed(1)}px;` +
              `width:${(x1 - x0).toFixed(1)}px;height:${Math.max(2, y1 - y0).toFixed(1)}px">${cross}</div>`;
    }
    gpEl.innerHTML = html;
  }

  // =====================================================================
  // Trend OI view: one row per chosen interval (3/5/15/30/60 min from 9:15, the last refresh in it), newest on top,
  // and a line chart of Call vs Put OI change through the day. Data: background.js "trendOi".
  // =====================================================================
  let trendOi = null, trendInt = 5;
  const istMins = (t) => { const d = new Date(t + 5.5 * 36e5); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const t24 = (t) => new Date(t).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  // Diff = Put − Call change; Diff % = |Diff| ÷ the bigger side; under 30% = weak / sideways, 40%+ = strong
  function trendRow(r, prev) {
    const d = r.p - r.c, big = Math.max(Math.abs(r.p), Math.abs(r.c));
    const pct = big ? (Math.abs(d) / big) * 100 : 0;
    const side = Math.sign(d), pSide = prev ? Math.sign(prev.p - prev.c) : 0;
    return { ...r, d, pct, side, level: pct < 30 ? 0 : pct < 40 ? 1 : 2,
      dots: pct < 15 ? 0 : pct < 40 ? 1 : pct < 60 ? 2 : pct < 80 ? 3 : 4,
      pcr: r.co > 0 ? r.po / r.co : null, cross: !!(side && pSide && side !== pSide) };
  }
  function trendChart(pts) {
    if (pts.length < 2) return "";
    const W = 600, H = 96, step = Math.ceil(pts.length / 300), ps = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const t0 = ps[0].at, t1 = ps[ps.length - 1].at || t0 + 1;
    let lo = 0, hi = 0;
    for (const p of ps) { lo = Math.min(lo, p.c, p.p); hi = Math.max(hi, p.c, p.p); }
    if (hi === lo) hi = lo + 1;
    const x = (t) => (((t - t0) / (t1 - t0 || 1)) * W).toFixed(1), y = (v) => (H - 2 - ((v - lo) / (hi - lo)) * (H - 4)).toFixed(1);
    const line = (k, c) => `<polyline fill="none" stroke="${c}" stroke-width="1.6" vector-effect="non-scaling-stroke" points="${ps.map((p) => `${x(p.at)},${y(p[k])}`).join(" ")}"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#555" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` +
      line("p", "#46c768") + line("c", "#e5534b") + `</svg><div class="tcap"><span>${t24(t0)}</span><span>high ${sgn(hi)} · low ${sgn(lo)}</span><span>${t24(t1)}</span></div>`;
  }
  function renderTrendOi() {
    if (!ui.toOpen) return;
    $("toTitle").textContent = `${lastSnap?.underlying || ""} Trending OI`.trim();
    $("toInt").value = String(trendInt);
    const pts = (lastSnap && trendOi?.byKey?.[lastSnap.historyKey]) || [];
    $("toChart").innerHTML = trendChart(pts);
    if (!pts.length) { $("toBody").innerHTML = `<div class="msg">Builds up in market hours (9:15–15:30) once a minute while you're logged in to Fyers and Chrome is running, even with no Kite tab open.</div>`; return; }
    const slots = [];
    for (const p of pts) { // last point of each interval, counted from 9:15
      const slot = Math.floor((istMins(p.at) - 555) / trendInt);
      if (slots.length && slots[slots.length - 1].slot === slot) slots[slots.length - 1] = { slot, ...p };
      else slots.push({ slot, ...p });
    }
    const rows = slots.map((r, i) => trendRow(r, i ? slots[i - 1] : null));
    const col = (n) => `<span class="${n > 0 ? "g" : n < 0 ? "r" : ""}">${sgn(n)}</span>`;
    const tone = (r) => (r.level ? (r.side > 0 ? "g" : r.side < 0 ? "r" : "") : "");
    const dots = (r) => `<span class="dt ${tone(r) || "w"}">${"●".repeat(r.dots)}${"○".repeat(4 - r.dots)}</span>`;
    const sent = (r) => !r.level || !r.side ? "◆ Sideways" : `<span class="${tone(r)}">${r.side > 0 ? "▲ Bullish" : "▼ Bearish"}</span>`;
    const body = rows.reverse().map((r, i) => {
      const cls = [i ? "" : "now", r.level === 2 ? (r.side > 0 ? "sb" : "sr") : "", r.cross ? "x" : ""].join(" ").trim();
      return `<tr class="${cls}"><td>${r.cross ? "⇄ " : ""}${t24(r.at)}</td><td>${r.s ?? "–"}</td>` +
        `<td>${sgn(r.c)}</td><td>${sgn(r.p)}</td><td>${col(r.d)}</td><td>${Math.round(r.pct)}%</td><td>${dots(r)}</td>` +
        `<td>${r.pcr == null ? "–" : r.pcr.toFixed(2)}</td><td>${sent(r)}</td></tr>`;
    }).join("");
    $("toBody").innerHTML = `<table><thead><tr><th>Time</th><th>Spot</th><th>Call chg</th><th>Put chg</th><th>Diff</th><th>Diff %</th><th>Strength</th><th>PCR</th><th>Signal</th></tr></thead><tbody>${body}</tbody></table>`;
  }
  // =====================================================================
  // Signal window: adds up the readings the panel already has (no extra Fyers call) into one likely direction,
  // and names a strike for it (the Scalp pick of that side: moves 0.35–0.65 per index point, busy, small buy-sell gap).
  // Each reading gives +1 / −1 (Trend OI up to ±2). Total ≥ +3 = ▲ bullish → CE, ≤ −3 = ▼ bearish → PE, else wait.
  // =====================================================================
  function signalRows(snap) {
    const rows = [], add = (n, txt, sc, tip, mx = 1) => rows.push({ n, txt, sc, tip, mx }); // mx = most it can count now
    const p = indexPrice() ?? snap.spot, u = snap.underlying;
    // 1. OI change over the window chosen in the panel (the ▲ / ◆ / ▼ bias in the line above the bars)
    const b = oiBias && oiBias.u === u && Date.now() - oiBias.at < 6 * 60000 ? oiBias.dir : null;
    const win = WINDOWS.find((w) => w[0] === effMode())?.[1] || "";
    add("OI now", b == null ? "waiting…" : b > 0 ? "Put writing leads" : b < 0 ? "Call writing leads" : "balanced", b || 0,
      `Change in Put and Call OI (${win}). Put writing = sellers think price won't fall (bullish). Call writing = sellers think it won't rise (bearish).`, b == null ? 0 : 1);
    // 2. Trend OI: the whole day so far (ATM ± 7, vs yesterday's close); strong counts double
    const pts = trendOi?.byKey?.[snap.historyKey] || [];
    if (pts.length) {
      const r = trendRow(pts[pts.length - 1], null), sc = r.side * r.level;
      add("Trend OI", `${r.side > 0 ? "Put" : r.side < 0 ? "Call" : "none"} side ${Math.round(r.pct)}% ${["weak", "medium", "strong"][r.level]}`, sc,
        "Whole day so far: Put OI change vs Call OI change near the price. Strong (40%+) counts 2, medium 1, weak 0.", 2);
    } else add("Trend OI", "no data yet", 0, "Fills in market hours while you're logged in.", 0);
    // 3. PCR of the whole chain
    if (snap.callOi > 0) {
      const pcr = snap.putOi / snap.callOi, sc = pcr > 1.6 || pcr < 0.5 ? 0 : pcr >= 1.2 ? 1 : pcr <= 0.8 ? -1 : 0;
      add("PCR", pcr.toFixed(2) + (pcr > 1.6 ? " very high" : pcr < 0.5 ? " very low" : ""), sc,
        "Put OI ÷ Call OI. 1.2+ bullish, 0.8 or less bearish. Very high (1.6+) or very low (under 0.5) often turns, so it counts 0.");
    }
    const lv = levels && levels.underlying === u && levels.date === istDate() ? levels : null;
    // 4. First 15 minutes' range
    if (lv?.orh != null && p > 0) {
      const sc = p > lv.orh ? 1 : p < lv.orl ? -1 : 0;
      add("15 Min", sc > 0 ? `above high ${lv.orh}` : sc < 0 ? `below low ${lv.orl}` : `inside ${lv.orl}–${lv.orh}`, sc,
        "Price above the first 15 minutes' high = buyers in control; below its low = sellers. Inside = no side yet.");
    } else if (!lv && !ui.linePd && !ui.line15 && !ui.orbAlert) // levels are fetched only for these, so no extra Fyers call here
      add("15 Min / Prev Day", "off", 0, "Switch on Prev Day, 15 Min or the 15-min alert so these two count.", 0);
    else add("15 Min", "after 9:31", 0, "The first 15 minutes' high / low is known after 9:31.", 0);
    // 5. Previous day's range
    if (lv?.pdh != null && p > 0) {
      const sc = p > lv.pdh ? 1 : p < lv.pdl ? -1 : 0;
      add("Prev Day", sc > 0 ? `above high ${lv.pdh}` : sc < 0 ? `below low ${lv.pdl}` : `inside ${lv.pdl}–${lv.pdh}`, sc,
        "Price outside yesterday's high / low often keeps going that way.");
    }
    // 6. Max pain: counts only on expiry day, when price tends to drift toward it
    if (snap.maxPain != null && p > 0) {
      const ts = +(snap.expiries.find((e) => e.label === snap.expiryLabel)?.ts || 0);
      const expDay = ts > 0 && new Date(ts * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === istDate();
      const gap = snap.maxPain - p, step = snap.rows.length > 1 ? Math.abs(snap.rows[0].strike - snap.rows[1].strike) : 50;
      const sc = expDay && Math.abs(gap) > step ? Math.sign(gap) : 0, mx = expDay ? 1 : 0;
      add("Max pain", `${snap.maxPain} (${Math.abs(Math.round(gap))} pts ${gap > 0 ? "above" : "below"})${expDay ? " · expiry today" : ""}`, sc,
        "Strike where option buyers together lose the most at expiry. On expiry day price often drifts toward it, so it counts only then.", mx);
    }
    return { rows, p };
  }
  function renderSignal() {
    if (!ui.sgOpen) return;
    const snap = lastSnap, box = $("sgBody");
    livePx.optTok = "";
    if (!snap || !snap.rows?.length) { $("sgTitle").textContent = "Signal"; box.innerHTML = `<div class="msg">Waiting for OI data…</div>`; sgHtml = ""; return; }
    $("sgTitle").textContent = `${snap.underlying} Signal`;
    const { rows, p } = signalRows(snap);
    const score = rows.reduce((t, r) => t + r.sc, 0), dir = score >= 3 ? 1 : score <= -3 ? -1 : 0;
    const SG_MAX = Math.max(3, rows.reduce((t, r) => t + r.mx, 0)); // only readings that can count now
    const word = dir > 0 ? `<span class="g">▲ Bullish</span>` : dir < 0 ? `<span class="r">▼ Bearish</span>` : `◆ Sideways`;
    const sure = Math.round((Math.abs(score) / SG_MAX) * 100);
    const old = Date.now() - snap.at > 6 * 60000 ? ` · data from ${hhmm(snap.at)}` : "";
    let html = `<div class="sgv"><div class="big">${word}</div>` +
      `<div class="sgmeter"><i style="left:${50 + (Math.max(-SG_MAX, Math.min(SG_MAX, score)) / SG_MAX) * 50}%"></i></div>` +
      `<div class="sub">Score ${score > 0 ? "+" : ""}${score} of ±${SG_MAX} · ${dir ? `${sure}% of signals agree` : "no clear side"}${old}</div></div>`;
    // Strike for the direction: the Scalp pick of that side, else the ATM option
    if (dir && !(p > 0)) html += `<div class="sgpick" style="color:#aaa">Index price not known yet, so no strike.</div>`;
    else if (dir) {
      const side = dir > 0 ? "ce" : "pe", { sup, res } = topOi(snap);
      let x = scalpPick(snap, side), why = "";
      if (x) why = `moves ${x.d ? x.d.toFixed(2) : "~0.5"} per index point · gap ${x.gap.toFixed(2)} · volume ${fmt(x.vol)}`;
      else {
        const atm = snap.rows.reduce((a, r) => (Math.abs(r.strike - p) < Math.abs(a.strike - p) ? r : a));
        x = { k: atm.strike }; why = "ATM (no strike passed the volume / gap check)";
      }
      const o = snap.rows.find((r) => r.strike === x.k)?.[side];
      livePx.optTok = o?.fyToken || ""; // its price comes live from the stream (once asked for), else from the last refresh
      const ltp = (livePx.optPx != null && livePx.opt === livePx.optTok && livePx.optTok && Date.now() - livePx.at < 60000 ? livePx.optPx : null) ?? o?.ltp;
      const lv = levels && levels.underlying === snap.underlying && levels.date === istDate() ? levels : null;
      const tgt = dir > 0 ? (res?.strike > p ? res.strike : null) : (sup?.strike < p ? sup.strike : null);
      const stops = dir > 0 ? [sup?.strike, lv?.orl].filter((v) => v != null && v < p) : [res?.strike, lv?.orh].filter((v) => v != null && v > p);
      const stop = stops.length ? (dir > 0 ? Math.max(...stops) : Math.min(...stops)) : null;
      html += `<div class="sgpick">Strike: <b class="k ${dir > 0 ? "g" : "r"}">${x.k} ${side.toUpperCase()}</b>${ltp ? ` @ ${ltp}` : ""}` +
        `<br><span style="color:#aaa;font-size:11px">${esc(why)}</span>` +
        (tgt != null ? `<br>Target: index near <b>${tgt}</b> (${dir > 0 ? "highest Call OI" : "highest Put OI"})` : "") +
        (stop != null ? `<br>Exit if index goes ${dir > 0 ? "below" : "above"} <b>${stop}</b>` : "") + `</div>`;
    } else html += `<div class="sgpick" style="color:#aaa">Signals don't agree. Better to wait than to guess.</div>`;
    const mark = (sc) => (sc > 0 ? `<span class="g">▲${sc > 1 ? "▲" : ""}</span>` : sc < 0 ? `<span class="r">▼${sc < -1 ? "▼" : ""}</span>` : `<span style="color:#777">◆</span>`);
    html += `<table class="sgt">${rows.map((r) => `<tr><td>${r.n}</td><td>${esc(r.txt)}</td><td>${mark(r.sc)}</td></tr>`).join("")}</table>`;
    if (snap.vix && lastHistory) {
      const v5 = fiveMinAgo(snap, lastHistory)?.v;
      if (v5 && snap.vix > v5 * 1.02) html += `<div class="tonote" style="color:#e0a82e;border:0">VIX rising fast: bigger swings, keep the stop loss tight.</div>`;
    }
    if (html !== sgHtml) box.innerHTML = sgHtml = html; // live prices re-render it often: touch the page only on a change
  }
  $("toInt").onchange = (e) => { trendInt = +e.target.value || 5; chrome.storage.local.set({ trendInt }); renderTrendOi(); };
  chrome.storage.local.get("trendInt").then((v) => { if ([3, 5, 15, 30, 60].includes(+v.trendInt)) trendInt = +v.trendInt; renderTrendOi(); });
  chrome.storage.local.get("trendOi").then((v) => { trendOi = v.trendOi || null; renderTrendOi(); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === "local" && ch.trendOi) { trendOi = ch.trendOi.newValue || null; renderTrendOi(); renderSignal(); }
  });

  // =====================================================================
  // AVG view (averaging calculator)
  //   Hold – your actual position (positions, else holdings)       ┐ from your own Kite Connect app (Settings),
  //   Ord  – open orders for this instrument; paused until ▶ clicked ┘ read-only, only while this window is open
  //   #n   – rows you type; ⏸ leaves a row out of the calculation
  //   Not logged in to Kite Connect: only the rows you type
  //   Everything here (position, orders) comes from the Kite Connect API; only the chart's address says which instrument
  // =====================================================================
  const AVG_KEY = "kiteAvgCalcState";
  const avgDefaults = { token: null, tracked: null, pinned: false, manual: [{ qty: "", price: "", paused: false }], playedOrders: {} };
  let av = structuredClone(avgDefaults);
  // side: 1 = long/buy, -1 = short/sell. Typed rows follow it, so option sellers can average a short.
  let hold = { qty: 0, price: 0, src: "" }, orders = [], apiLtp = NaN, side = 1, kiteOn = false;
  // Lot size of the followed instrument, from Kite's instrument list (0 = not known yet: the Lots box is off)
  let lot = 0, lotFor = null, lotAsking = false;
  const lots = (q) => (lot && isFinite(q) && q !== "" ? String(+(q / lot).toFixed(2)) : "");
  const anum = (v) => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : NaN; };
  const afmt = (n, d = 2) => isFinite(n) ? n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
  const afmtQty = (n) => (isFinite(n) ? n.toLocaleString("en-IN") : "—");
  const avgSave = () => { try { chrome.storage.local.set({ [AVG_KEY]: av }); } catch (e) {} };
  const avgVisible = () => ui.avgOpen && ui.loggedIn && host.style.display !== "none"; // hidden while logged out: no Kite calls then

  function titleLtp() {
    const m = document.title.match(/^(.*?)\s+([\d,]+(?:\.\d+)?)\s*-\s*Kite/i);
    return m ? { symbol: m[1].trim(), ltp: anum(m[2]) } : { symbol: null, ltp: NaN };
  }
  function currentInstrument() {
    const m = location.pathname.match(/\/chart\/[^/]+\/[^/]+\/([^/]+)\/([^/]+)\/(\d+)/);
    return m ? { exch: m[1], sym: decodeURIComponent(m[2]), token: +m[3] } : null;
  }

  let lastSig = "";
  function avgRows(force) {
    const sig = JSON.stringify([hold.qty, hold.price, orders, av.manual.map((m) => m.paused), av.manual.length, av.playedOrders, lot]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    const pb = (p) => `<button class="ib" data-act="pause">${p ? "▶" : "⏸"}</button>`;
    // Hold row (locked) only when Kite shows an open position; its qty/avg are Kite's own numbers,
    // so trades already closed earlier don't count. No position → the first row is a normal typing row.
    let html = hold.qty ? `<tr class="hold">
      <td><input readonly value="${lots(hold.qty)}"></td><td><input readonly value="${hold.qty}"></td>
      <td><input readonly value="${+hold.price.toFixed(2)}"></td><td class="act"></td></tr>` : "";
    orders.forEach((o) => {
      const p = !av.playedOrders[o.id]; // a new order starts paused
      html += `<tr class="ord ${p ? "off" : ""}" data-oid="${esc(o.id)}">
        <td><input readonly value="${lots(o.qty)}"></td><td><input readonly value="${o.qty}"></td><td><input readonly value="${o.price}"></td>
        <td class="act">${pb(p)}</td></tr>`;
    });
    av.manual.forEach((m, i) => {
      html += `<tr class="${m.paused ? "off" : ""}" data-mi="${i}">
        <td><input data-k="lots" inputmode="decimal" placeholder="${lot ? "Lots" : "—"}" value="${lots(anum(m.qty))}" ${lot ? "" : "disabled"}></td>
        <td><input data-k="qty" inputmode="numeric" placeholder="Qty" value="${esc(m.qty)}"></td>
        <td><input data-k="price" inputmode="decimal" placeholder="Price" value="${esc(m.price)}"></td>
        <td class="act">${pb(m.paused)}<button class="ib x" data-act="del">×</button></td></tr>`;
    });
    $("aRows").innerHTML = html;
  }
  function avgCalc() {
    let q = hold.qty, v = hold.qty * hold.price, extra = 0;
    orders.forEach((o) => { if (av.playedOrders[o.id]) { q += o.qty; v += o.qty * o.price; extra++; } });
    av.manual.forEach((m) => {
      const tq = anum(m.qty), mp = anum(m.price);
      const mq = tq < 0 ? tq : side * tq; // plain qty = add in the position's direction; a typed minus is kept
      if (!m.paused && isFinite(mq) && isFinite(mp) && mq) { q += mq; v += mq * mp; extra++; }
    });
    const avg = q ? v / q : NaN;
    const calculated = extra > 0 && hold.qty;
    $("aRes").innerHTML = `
      <div><span>Qty</span><b>${afmtQty(q)}</b></div>
      <div><span>${q < 0 ? "Sold" : "Inv"}</span><b>₹${afmt(Math.abs(v))}</b></div>
      <div><span>${calculated ? "New avg" : "Avg"}</span><span class="big">${afmt(avg)}</span></div>
      ${calculated ? `<div class="sub"><span>Now ${afmt(hold.price)}</span><span>${afmtQty(hold.qty)}</span></div>` : ""}`;
  }
  const avgRefresh = (force) => { avgRows(force); avgCalc(); };
  function avgHead() {
    $("aSym").textContent = av.tracked?.sym || "Open an option or stock chart";
    avgCalc();
  }
  // Kite Connect login: button under the calculator, only while not logged in (Kite logout is in Settings → Connections)
  function kiteButton() {
    const b = $("aKite");
    b.hidden = kiteOn;
    b.textContent = "Kite login";
  }
  $("aKite").onclick = async () => {
    const b = $("aKite");
    if (b.disabled || kiteOn) return;
    b.disabled = true;
    $("aSt").textContent = "Finish the login in the Kite window…";
    const r = await send("kiteLogin");
    b.disabled = false;
    $("aSt").textContent = r && !r.ok && !r.cancelled ? "⚠ " + r.error : "";
    kiteButton();
  };

  $("vAV").addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-mi]");
    if (!tr) return;
    const m = av.manual[+tr.dataset.mi], k = e.target.dataset.k, v = e.target.value;
    // Lots and Qty fill each other: Qty = Lots × lot size
    if (k === "lots") {
      const n = anum(v);
      m.qty = v.trim() === "" ? "" : lot && isFinite(n) ? String(Math.round(n * lot)) : m.qty;
      tr.querySelector('[data-k="qty"]').value = m.qty;
    } else {
      m[k] = v;
      if (k === "qty") { const l = tr.querySelector('[data-k="lots"]'); if (l) l.value = lots(anum(v)); }
    }
    avgCalc(); avgSave();
  });
  $("vAV").addEventListener("click", (e) => {
    const el = e.target;
    if (el.id === "aPin") { av.pinned = !av.pinned; el.classList.toggle("on", av.pinned); avgSave(); avgSync(); return; }
    if (el.id === "aAdd") av.manual.push({ qty: "", price: "", paused: false });
    else if (el.id === "aClr") av.manual = [{ qty: "", price: "", paused: false }];
    else if (el.dataset.act) {
      const tr = el.closest("tr");
      if (tr?.dataset.oid) {
        const id = tr.dataset.oid;
        if (av.playedOrders[id]) delete av.playedOrders[id]; else av.playedOrders[id] = true;
      } else if (tr?.dataset.mi !== undefined) {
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
  let avgReady = false, syncing = false, silentTried = false; // avgReady: saved rows loaded; until then nothing is reset or saved
  // Only when you click AVG to open it (not on page load): once per page, log in to Kite Connect by itself if Kite
  // allows it without asking
  function kiteSilent() {
    if (kiteOn || silentTried || !avgReady) return;
    silentTried = true;
    $("aSt").textContent = "Kite: trying to log in by itself…";
    send("kiteSilent").then(() => { if (!kiteOn && /by itself/.test($("aSt").textContent)) $("aSt").textContent = ""; });
  }
  function noKite() { hold = { qty: 0, price: 0, src: "" }; orders = []; side = 1; apiLtp = NaN; }
  // Cash and used margin (Kite Connect /user/margins/equity): asked with every AVG refresh (every 5 s), so an order
  // placed or cancelled in Kite shows here within a few seconds
  async function marginSync() {
    if (!kiteOn) { $("aMar").hidden = true; marAt = 0; return; }
    if (marAsking || Date.now() - marAt < 4000) return;
    marAsking = true; marAt = Date.now();
    try {
      const r = await send("kiteMargin");
      if (!kiteOn) return;
      if (!r?.ok) return; // one failed ask: keep the last numbers (no flicker); the next refresh tries again
      const rs = (n) => (n == null ? "—" : "₹" + afmt(n));
      $("aCash").textContent = rs(r.data?.cash);
      $("aUsed").textContent = rs(r.data?.used);
      $("aMar").hidden = false;
    } finally { marAsking = false; }
  }
  async function avgSync() {
    if (!avgVisible() || !avgReady || document.hidden) return; // Kite is asked only while the AVG window is open
    kiteButton();
    marginSync();
    const active = currentInstrument();
    // Follow the active chart, except index charts (no positions possible) and when pinned
    if (active && active.exch !== "INDICES" && !av.pinned && (!av.tracked || av.tracked.token !== active.token)) av.tracked = active;
    const ins = av.tracked;
    if (ins && lotFor !== ins.token) { // another instrument: the old lot size doesn't apply
      if (lot) { lot = 0; avgRefresh(true); }
      if (kiteOn) askLot(ins);
    }
    if (ins && av.token !== ins.token) { // switched instrument → reset typed rows
      av.token = ins.token; noKite();
      av.manual = [{ qty: "", price: "", paused: false }]; av.playedOrders = {};
      avgSave();
    }
    // Pinned to another instrument than the chart: say so, else the chart's position/orders seem "missing"
    const pinOther = av.pinned && ins && active && active.exch !== "INDICES" && active.token !== ins.token
      ? `📌 Pinned to ${ins.sym} — click 📌 to follow ${active.sym}` : "";
    if (!kiteOn || !ins) { // only typed rows
      noKite();
      if (!av.manual.length) av.manual.push({ qty: "", price: "", paused: false });
      avgRefresh(); avgHead();
      if (kiteOn && !ins) $("aSt").textContent = "Open an option or stock chart";
      else if (pinOther) $("aSt").textContent = pinOther;
      return;
    }
    if (syncing) return;
    syncing = true;
    try {
      const r = await send("kiteAvg", ins.token);
      if (!kiteOn || av.tracked?.token !== ins.token) return; // logged out or switched meanwhile
      if (!r?.ok) { $("aSt").textContent = r?.auth ? "Kite login needed" : "⚠ Kite: " + (r?.error || "not reachable"); return; }
      const { pos, hld, ord } = r.data;
      let q = 0, v = 0, src = "", lp = NaN;
      (pos || []).forEach((p) => {
        if (p.last_price) lp = p.last_price;
        if (p.quantity) { q += p.quantity; v += p.quantity * p.average_price; src = "positions"; }
      });
      if (!q) (hld || []).forEach((h) => {
        const hq = (h.quantity || 0) + (h.t1_quantity || 0);
        if (h.last_price && !isFinite(lp)) lp = h.last_price;
        if (hq) { q += hq; v += hq * h.average_price; src = "holdings"; }
      });
      hold = { qty: q, price: q ? v / q : 0, src };
      apiLtp = lp;
      // Direction: from the position; if flat, from the open orders (only SELL orders → planning a short)
      const open = (ord || []).filter((o) => OPEN_STATUSES.includes(o.status));
      const sideTxt = q < 0 ? "SELL" : q > 0 ? "BUY"
        : open.length && open.every((o) => o.transaction_type === "SELL") ? "SELL" : "BUY";
      side = sideTxt === "SELL" ? -1 : 1;
      orders = open
        .filter((o) => o.transaction_type === sideTxt)
        .map((o) => {
          const pq = o.pending_quantity ?? (o.quantity - (o.filled_quantity || 0));
          const price = o.price || o.trigger_price || (isFinite(apiLtp) ? apiLtp : 0); // market order: last price in your position
          return { id: o.order_id, qty: side * pq, price: +(+price).toFixed(2),
                   label: `${o.transaction_type} ${o.order_type} ${pq} @ ${price} (${o.status})` };
        })
        .filter((o) => o.qty);
      // An order placed, changed or cancelled (or a fill): ask cash / used margin again right away
      const ordSig = JSON.stringify([q, (ord || []).map((o) => [o.order_id, o.status, o.pending_quantity, o.price])]);
      if (ordSig !== lastOrdSig) { lastOrdSig = ordSig; marAt = 0; marginSync(); }
      Object.keys(av.playedOrders).forEach((id) => { if (!orders.some((o) => o.id === id)) delete av.playedOrders[id]; });
      avgRefresh(); avgHead();
      $("aSt").textContent = pinOther; // all good → no status text (unless pinned to another instrument)
    } finally { syncing = false; }
  }
  async function askLot(ins) {
    if (lotAsking) return;
    lotAsking = true;
    try {
      const r = await send("kiteLot", { token: ins.token, exch: ins.exch });
      if (av.tracked?.token !== ins.token) return; // switched meanwhile: the next sync asks again
      lotFor = ins.token; // asked once per instrument, also when it failed (Lots box stays off)
      lot = r?.ok && r.lot > 0 ? r.lot : 0;
      avgRefresh(true);
    } finally { lotAsking = false; }
  }
  function setKite(on) {
    if (on === kiteOn) return;
    kiteOn = on;
    $("aSt").textContent = "";
    avgSync();
  }
  chrome.storage.local.get([AVG_KEY, "kiteDate"]).then((r) => {
    const s = r[AVG_KEY];
    if (s && Array.isArray(s.manual)) av = { ...structuredClone(avgDefaults), ...s };
    delete av.pausedOrders; // from older versions
    av.playedOrders ||= {};
    $("aPin").classList.toggle("on", !!av.pinned);
    kiteOn = r.kiteDate === istDate();
    avgReady = true;
    avgRefresh(true);
    avgSync();
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.kiteDate) setKite(ch.kiteDate.newValue === istDate()); });
  // Kite is asked only while the window is open, the tab is visible and you're logged in to Kite Connect
  setInterval(() => { if (avgVisible() && !document.hidden && kiteOn) avgSync(); }, 5000);

  // =====================================================================
  // Alerts (each has a switch in Settings; while logged in and the Kite tab is visible): sound + message
  //   price reaches support / resistance (highest Put / Call OI strike)
  // =====================================================================
  // Chrome allows sound only after a click or key press on the page: get ready on the first one
  function soundReady() {
    try { PalaniSound.ready(); } catch (e) { /* no sound: the message still shows */ }
  }
  for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, soundReady, { capture: true, once: true });
  function beep(up) {
    try { PalaniSound.play(ui.alertSound, up, ui.alertSecs); } catch (e) { /* no sound: the message still shows */ }
  }
  // Small card at the top centre: what happened (bold) and why it rang (grey line). × or 10 s closes it (stay: only ×).
  function toast(text, cls, why, stay) {
    const el = document.createElement("div");
    el.className = "toast " + cls; el.textContent = text;
    if (why) { const w = document.createElement("span"); w.className = "why"; w.textContent = why; el.append(w); }
    const x = document.createElement("span"); x.className = "tx"; x.textContent = "×"; x.onclick = () => el.remove();
    el.append(x);
    $("toasts").append(el);
    while ($("toasts").children.length > 3) $("toasts").firstChild.remove();
    if (!stay) setTimeout(() => el.remove(), 10000);
  }
  const alertsLive = () => ui.loggedIn && !document.hidden && host.style.display !== "none";
  // Two Kite windows may both see the same event: only the first one within a minute (quiet) speaks
  function fire(key, text, up, why, quiet = 60000, stay = false) {
    navigator.locks.request("palani-alert", async () => {
      const { lastAlerts = {} } = await chrome.storage.local.get("lastAlerts");
      const now = Date.now();
      if (now - (lastAlerts[key] || 0) < quiet) return;
      const keep = Object.fromEntries(Object.entries(lastAlerts).filter(([, t]) => now - t < 10 * 60000));
      await chrome.storage.local.set({ lastAlerts: { ...keep, [key]: now } });
      if (gone) return;
      beep(up); toast(text, up ? "up" : "dn", why, stay);
    }).catch(() => {});
  }
  function sessionOpen(at = Date.now()) {
    const d = new Date(at + 5.5 * 36e5), m = d.getUTCHours() * 60 + d.getUTCMinutes(), w = d.getUTCDay();
    return w > 0 && w < 6 && m >= mkt.o && m < mkt.c; // market hours from Settings (9:15–15:30 IST by default), Mon–Fri
  }
  // Index price: Kite's tab title while the index chart is selected; else the live Fyers stream; else spot from the
  // last OI refresh
  const IDX_TITLE = { NIFTY: "NIFTY50", BANKNIFTY: "NIFTYBANK", SENSEX: "SENSEX" };
  function indexPrice() {
    const t = titleLtp();
    if (t.symbol && isFinite(t.ltp) && t.symbol.toUpperCase().replace(/\(.*?\)/g, "").replace(/[^A-Z0-9]/g, "") === IDX_TITLE[lastSnap.underlying]) return t.ltp;
    if (livePx.idx != null && livePx.u === lastSnap.underlying && Date.now() - livePx.at < 60000) return livePx.idx;
    return Date.now() - lastSnap.at < 6 * 60000 ? lastSnap.spot : null; // longest refresh setting is 5 min
  }
  // ---- Live prices: asked for only while an alert or Signal needs them, in market hours, on a visible tab ----
  // The background follows them on the extension's one Fyers stream (no API call) and sends changes at most once a second.
  // My alerts also keep it on with the tab in the background, for their own indexes only (want = "index|option|alert indexes|paper trade tokens").
  function syncLive() {
    const on = alertsLive() && sessionOpen() && !!lastSnap && (ui.srAlert || ui.orbAlert || ui.sgOpen), mine = myAlWant(), pt = paperWant();
    const w = on || mine.length || pt.length ? `${lastSnap?.underlying || mine[0] || "NIFTY"}|${on && ui.sgOpen ? livePx.optTok : ""}|${mine.join(",")}|${pt.join(",")}` : "";
    if (w === livePx.want) return;
    livePx.want = w;
    if (w) return livePost();
    livePx.idx = livePx.optPx = null; livePx.ix = {}; livePx.pt = {};
    if (livePx.port) { try { livePx.port.disconnect(); } catch (e) { /* gone */ } livePx.port = null; }
  }
  function livePost() {
    if (!alive() || !livePx.want) return;
    if (!livePx.port) {
      try { livePx.port = X.runtime.connect({ name: "live" }); } catch (e) { livePx.port = null; return; }
      livePx.port.onMessage.addListener(liveOnMsg);
      livePx.port.onDisconnect.addListener(() => { // the background restarted: ask again
        livePx.port = null; livePx.idx = livePx.optPx = null; livePx.ix = {}; livePx.pt = {};
        if (livePx.want && alive()) setTimeout(() => { if (livePx.want && !livePx.port) livePost(); }, 1000);
      });
    }
    const [u, opt, more, pt] = livePx.want.split("|");
    try { livePx.port.postMessage({ want: { u, opt, more: more ? more.split(",") : [], pt: pt ? pt.split(",").map(Number) : [] } }); } catch (e) { livePx.port = null; }
  }
  setInterval(() => { if (livePx.port) try { livePx.port.postMessage({ ping: 1 }); } catch (e) { /* gone */ } }, 20000); // keeps the background awake
  function liveOnMsg(m) {
    if (!m || m.t !== "px" || m.u !== livePx.want.split("|")[0]) return;
    const ix = Object.fromEntries(Object.entries(m.ix && typeof m.ix === "object" ? m.ix : {}).filter(([k, v]) => AL_IDX.includes(k) && v > 0));
    Object.assign(livePx, { u: m.u, idx: m.idx > 0 ? m.idx : null, opt: m.opt || "", optPx: m.optPx > 0 ? m.optPx : null, ix, pt: m.pt && typeof m.pt === "object" ? m.pt : {}, at: Date.now() });
    renderSignal();
    myAlCheck(); // here too, as a background tab's timers may run only once a minute
    paperCheck();
    if (paperOn && !document.hidden) paperPaint();
  }
  let touch = {}; // "index|strike" → { armed, side }
  function priceAlert() {
    if (!ui.srAlert || !alertsLive() || !lastSnap || !sessionOpen()) return;
    const p = indexPrice();
    if (!(p > 0)) return;
    const { sup, res } = topOi(lastSnap), next = {};
    const S = sup?.strike, R = res?.strike;
    const list = S != null && S === R ? [[S, "support + resistance"]] : [[S, "support"], [R, "resistance"]].filter((x) => x[0] != null);
    const tol = p * 0.0003; // "reached" = within 0.03% (about 7 points on NIFTY)
    const why = (name) => [name.includes("support") && `highest Put OI (${fmt(sup.pe.oi)}) = support`,
      name.includes("resistance") && `highest Call OI (${fmt(res.ce.oi)}) = resistance`].filter(Boolean).join(" and ");
    for (const [k, name] of list) {
      const key = `${lastSnap.underlying}|${k}`, dist = p - k, near = Math.abs(dist) <= tol, side = Math.sign(dist);
      const st = touch[key] || { armed: !near, side }; // new level with price already there → no alert
      if (st.armed && (near || (side && st.side && side !== st.side))) {
        st.armed = false;
        fire(key, `${st.side < 0 ? "▲" : "▼"} ${lastSnap.underlying} ${p.toFixed(2)} at ${name} ${k}`, st.side < 0, // came from below → rising sound
          `Why: price ${st.side < 0 ? "came up" : "came down"} to ${k}, the strike with the ${why(name)}`);
      } else if (Math.abs(dist) > tol * 3) st.armed = true; // price moved away → ready again
      if (side) st.side = side;
      next[key] = st;
    }
    touch = next;
  }
  // 15-min breakout: index price goes above the first 15 minutes' high with OI ▲ bullish (look for CE), or below its
  // low with OI ▼ bearish (look for PE). Once per side per day. Uses the 15 Min levels (fetched even with that line off).
  let orbDone = {}, orbAskAt = 0; // orbDone = { date, keys }: which sides already rang today
  function orbAlert() {
    if (!ui.orbAlert || !alertsLive() || !lastSnap || !sessionOpen()) return;
    const u = lastSnap.underlying, today = istDate();
    if (!levels || levels.underlying !== u || levels.date !== today || levels.orh == null || levels.orl == null) {
      if (Date.now() - orbAskAt > 60000) { orbAskAt = Date.now(); send("levels"); } // background asks Fyers at most once a minute
      return;
    }
    const p = indexPrice();
    if (!(p > 0) || !oiBias || oiBias.u !== u || Date.now() - oiBias.at > 6 * 60000) return;
    const up = p > levels.orh, dn = p < levels.orl;
    if ((!up && !dn) || oiBias.dir !== (up ? 1 : -1)) return; // inside the range, or OI doesn't agree
    const key = `orb|${u}|${up ? "up" : "dn"}`;
    const keys = orbDone.date === today ? { ...orbDone.keys } : {}; // a new day starts empty, even on a page left open
    if (keys[key]) return;
    keys[key] = true;
    orbDone = { date: today, keys };
    chrome.storage.local.set({ orbFired: orbDone });
    const lv = up ? levels.orh : levels.orl;
    fire(`${key}|${today}`, `${up ? "▲" : "▼"} ${u} ${p.toFixed(2)} broke the 15-min ${up ? "high" : "low"} ${lv} · look for ${up ? "CE" : "PE"}`, up,
      `Why: price went ${up ? "above" : "below"} the first 15 minutes' ${up ? "high" : "low"} (${lv}) and OI ${up ? "▲ bullish" : "▼ bearish"} agrees`);
  }
  // =====================================================================
  // My alerts (Alert button → small window): the user types an index spot price; it rings once when the price reaches or
  // crosses it. Direction comes from where the price was when the alert was set (below → rings at or above it).
  // Price: the same live index price as the other alerts for the panel's index, the Fyers stream for the other indexes
  // (no API call). Works with the Kite tab in the background too. Kept in the browser until the user removes it; rung
  // alerts are dropped the next day.
  // =====================================================================
  const AL_IDX = ["NIFTY", "BANKNIFTY", "SENSEX"], AL_MAX = 20;
  const alBusy = new Set(); // ids this tab is ringing right now
  let alKey = ""; // the list last drawn
  const alOn = () => ui.loggedIn && host.style.display !== "none" && sessionOpen();
  const myAlWant = () => (alOn() ? [...new Set(myAl.filter((a) => !a.rang).map((a) => a.u))] : []);
  function alPrice(u) {
    if (lastSnap?.underlying === u) { const p = indexPrice(); if (p > 0) return p; }
    const p = livePx.ix[u];
    return p > 0 && Date.now() - livePx.at < 60000 ? p : null;
  }
  // Read, change and save the list under one lock, so two Kite tabs never overwrite each other. fn returns the new list,
  // or false to change nothing.
  function myAlEdit(fn) {
    return navigator.locks.request("palani-myalerts", async () => {
      const { myAlerts } = await chrome.storage.local.get("myAlerts");
      const next = fn(Array.isArray(myAlerts) ? myAlerts : []);
      if (!next || gone) return false;
      await chrome.storage.local.set({ myAlerts: next });
      myAlLoad(next);
      return true;
    }).catch(() => false);
  }
  function myAlLoad(list) {
    myAl = (Array.isArray(list) ? list : []).filter((a) => a && typeof a.id === "string" && AL_IDX.includes(a.u) && a.px > 0);
    renderMyAl();
    syncLive();
    syncOverlay(); // red alert lines on the index chart
  }
  function renderMyAl() {
    if (!ui.alOpen) return;
    const key = JSON.stringify(myAl);
    if (key !== alKey) { // drawn again only when the list changes, so a click on ✕ never misses
      alKey = key;
      const rows = [...myAl].sort((a, b) => !!a.rang - !!b.rang || AL_IDX.indexOf(a.u) - AL_IDX.indexOf(b.u) || a.px - b.px);
      $("alList").innerHTML = rows.length ? rows.map((a) => {
        const sub = a.rang ? `rang at ${hhmm(a.rang)}, price ${(+a.hit || a.px).toFixed(2)}`
          : a.dir > 0 ? "rings at or above" : a.dir < 0 ? "rings at or below" : "sets its side when the price comes";
        return `<div class="alrow${a.rang ? " rang" : ""}"><span class="alt"><b>${a.rang ? "✓" : a.dir > 0 ? "▲" : a.dir < 0 ? "▼" : "•"} ${esc(a.u)} ${esc(a.px)}</b>` +
          `<span class="als">${esc(sub)}${a.rang ? "" : `<span data-now="${esc(a.u)}"></span>`}</span></span>` +
          `<button class="ib x" data-al="${esc(a.id)}" aria-label="Remove alert">✕</button></div>`;
      }).join("") : `<div class="msg">No alerts yet. Type a spot price and press Add.</div>`;
    }
    root.querySelectorAll("#alList [data-now]").forEach((el) => {
      const p = alOn() ? alPrice(el.dataset.now) : null;
      el.textContent = p > 0 ? ` · now ${p.toFixed(2)}` : "";
    });
  }
  function alErr(t) { $("alErr").textContent = t; $("alErr").hidden = !t; }
  async function myAlAdd() {
    const u = $("alU").value, px = Math.round(parseFloat($("alPx").value.replace(/[, ]/g, "")) * 100) / 100;
    if (!AL_IDX.includes(u)) return;
    if (!(px > 0)) return alErr("Type a spot price, like 24500.");
    const now = alPrice(u) ?? (lastSnap?.underlying === u && lastSnap.spot > 0 ? lastSnap.spot : null);
    if (now && Math.abs(px - now) / now > 0.15) return alErr(`${px} is far from ${u} now (${now.toFixed(2)}). Check the index and price.`);
    const left = myAl.filter((a) => !a.rang);
    if (left.some((a) => a.u === u && a.px === px)) return alErr("This alert is already set.");
    if (left.length >= AL_MAX) return alErr(`${AL_MAX} alerts at most. Remove one first.`);
    alErr("");
    const a = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), u, px,
      dir: now ? (now < px ? 1 : -1) : 0, from: now || null, at: Date.now() }; // price already on it → -1, rings at once
    if (await myAlEdit((list) => (list.filter((x) => !x.rang).length >= AL_MAX ? false : [...list, a]))) $("alPx").value = "";
  }
  $("alAdd").onclick = myAlAdd;
  $("alPx").addEventListener("keydown", (e) => { if (e.key === "Enter") myAlAdd(); });
  $("alPx").addEventListener("input", () => alErr(""));
  $("alList").addEventListener("click", (e) => {
    const id = e.target.closest?.("[data-al]")?.dataset.al;
    if (id) myAlEdit((list) => list.filter((x) => x.id !== id));
  });
  function myAlCheck() {
    if (!myAl.length || !alOn()) return;
    for (const a of myAl) {
      if (a.rang || alBusy.has(a.id)) continue;
      const p = alPrice(a.u);
      if (!(p > 0)) continue;
      if (!a.dir) { // set while the price wasn't known (e.g. market closed): its side is where the price is now
        a.dir = p < a.px ? 1 : -1; a.from = p;
        const { id, dir } = a;
        myAlEdit((list) => { const x = list.find((y) => y.id === id); if (!x || x.dir) return false; x.dir = dir; x.from = p; return list; });
      }
      if (a.dir > 0 ? p >= a.px : p <= a.px) myAlRing(a, p);
    }
  }
  // Two Kite tabs may both see it: the first to mark it rung speaks; a visible tab gets a head start
  async function myAlRing(a, p) {
    alBusy.add(a.id);
    if (document.hidden) await new Promise((r) => window.setTimeout(r, 1500));
    const won = await myAlEdit((list) => {
      const x = list.find((y) => y.id === a.id);
      if (!x || x.rang) return false;
      x.rang = Date.now(); x.hit = p;
      return list;
    });
    alBusy.delete(a.id);
    if (!won || gone) return;
    const up = a.dir > 0;
    beep(up);
    toast(`🔔 ${up ? "▲" : "▼"} ${a.u} ${p.toFixed(2)} reached your alert ${a.px}`, up ? "up" : "dn",
      `Your alert: ${a.u} at or ${up ? "above" : "below"} ${a.px}, set at ${hhmm(a.at)}${a.from ? ` when it was ${(+a.from).toFixed(2)}` : ""}. Rings only once.`, true);
  }
  chrome.storage.local.get("myAlerts").then(({ myAlerts }) => {
    const list = Array.isArray(myAlerts) ? myAlerts : [], today = istDate();
    myAlLoad(list);
    if (list.some((a) => a?.rang && istDay(a.rang) !== today)) myAlEdit((l) => l.filter((a) => !(a?.rang && istDay(a.rang) !== today)));
  });
  // =====================================================================
  // Loss warnings (Settings → Alerts, on by default): sound + a card that stays until ×. Need the Kite Connect login, not Fyers.
  //   Averaging a loss: a position got bigger, its average moved toward the price, and it is losing.
  //   Day loss limit: today's loss over all positions reached the limit; again at each further half of the limit.
  // Positions are asked every 5 s in market hours, also with the tab in the background (Chrome may slow that to once
  // a minute). Read-only: it only warns, it never places, changes or closes anything.
  // =====================================================================
  const risk = { day: "", pos: null, busy: false, from: Date.now() };
  const riskOn = () => (ui.avgWarn || ui.lossWarn) && host.style.display !== "none" && sessionOpen() && holidayDay !== istDate();
  async function riskCheck() {
    if (!alive() || ui.avgWarn === undefined || !avgReady || !riskOn()) return;
    if (!kiteOn) { risk.pos = null; return riskRemind(); }
    if (risk.busy) return;
    risk.busy = true;
    try {
      const r = await send("kiteRisk");
      if (!r?.ok || !kiteOn || gone) return; // one failed ask: the next one tries again
      const day = istDate(), old = risk.day === day ? risk.pos : null;
      risk.day = day;
      risk.pos = new Map(r.data.map((p) => [p.id, p]));
      if (ui.avgWarn && old) for (const p of r.data) avgWarnCheck(old.get(p.id), p);
      if (ui.lossWarn) await lossCheck(r.data.reduce((n, p) => n + p.day, 0), day);
    } finally { risk.busy = false; }
  }
  function avgWarnCheck(o, p) {
    if (!o?.qty || !(o.avg > 0) || !(p.avg > 0)) return;
    const s = Math.sign(p.qty);
    if (s !== Math.sign(o.qty) || Math.abs(p.qty) <= Math.abs(o.qty)) return; // not added to
    if ((o.avg - p.avg) * s < 0.005 || (p.lp > 0 && (o.avg - p.lp) * s <= 0)) return; // added in profit
    const pl = p.lp > 0 ? (p.lp - p.avg) * p.qty * p.mult : null;
    warnOnce(`avg|${p.id}|${p.qty}|${p.avg.toFixed(2)}`, `⚠ You are averaging a loss: ${niceSym(p.sym)[0]}`,
      `Qty ${Math.abs(o.qty)} → ${Math.abs(p.qty)}, average ${o.avg.toFixed(2)} → ${p.avg.toFixed(2)}${pl == null ? "" : `, now ${money(pl)}`}. A bigger position loses faster. Stop adding.`);
  }
  // Two Kite tabs may both see it, one of them up to a minute late: only the first one speaks
  const warnOnce = (key, text, why) => fire(key, text, false, why, 9 * 60000, true);
  async function lossCheck(total, day) {
    const max = ui.lossMax, loss = -total;
    if (!(loss >= max)) return;
    const level = 1 + Math.floor((loss - max) / (max / 2));
    await navigator.locks.request("palani-loss", async () => {
      const { lossRang: l } = await chrome.storage.local.get("lossRang");
      if (l?.date === day && l.max === max && l.level >= level) return;
      await chrome.storage.local.set({ lossRang: { date: day, max, level } });
      if (gone) return;
      beep(false);
      toast(`🛑 Day loss ${money(total)}. Stop trading today.`, "dn",
        `Your limit is ₹${afmt(max)}. Close your positions, then use Zerodha's Kill Switch (account.zerodha.com) to lock F&O for 12 hours.`, true);
    }).catch(() => {});
  }
  // Not logged in to Kite Connect: the warnings can't work, so say it once a day (no sound)
  async function riskRemind() {
    if (!alertsLive() || Date.now() - risk.from < 15000 || risk.asked === istDate()) return;
    const day = risk.asked = istDate();
    await navigator.locks.request("palani-loss", async () => {
      const v = await chrome.storage.local.get(["kiteKey", "lossAsked"]);
      if (!v.kiteKey || v.lossAsked === day || gone) return;
      await chrome.storage.local.set({ lossAsked: day });
      toast("⚠ Loss warnings are not working yet", "dn", "They need your Kite login: click AVG, then Kite login.", true);
    }).catch(() => {});
  }
  setInterval(riskCheck, 5000);
  // =====================================================================
  // Scalp alert (Settings → Alerts, off by default): a fast move may be starting on the panel's index. On 1-min candles,
  // whatever chart is open, all of these at the same moment:
  //   price goes past the highest high (or lowest low) of the 5 candles before this one,
  //   this minute's futures volume is already 2× the average of the 20 candles before it (today's only, so from 9:35),
  //   the OI bias points the same way, and the panel's Scalp pick has a strike on that side (busy, small buy-sell gap).
  // Once per side in 5 minutes, until 15:20. The exit level is the lowest low (highest high) of the last 3 candles.
  // Candles: the same background feeds as Gap and Volume (two history calls when it starts, then the live stream).
  // =====================================================================
  const SC_BREAK = 5, SC_VOL = 20, SC_X = 2, SC_QUIET = 5 * 60000;
  const sc = { u: "", gap: null, vol: null, bars: [], vols: new Map(), rang: {} };
  function scalpFeed(name, want, onMsg) { // one port to a background feed; asks again if the background restarts
    if (sc[name] || !sc.u || !alive()) return;
    let port;
    try { port = X.runtime.connect({ name }); port.postMessage({ want }); } catch (e) { return; }
    sc[name] = port;
    port.onMessage.addListener((m) => { if (m && sc[name] === port) { onMsg(m); scalpCheck(); } });
    port.onDisconnect.addListener(() => { if (sc[name] === port) sc[name] = null; }); // the next second's sync reconnects
  }
  function syncScalp() { // kept while the tab is hidden, so coming back costs no new history call
    const u = ui.scalpAlert && ui.loggedIn && !marketClosed && host.style.display !== "none" && sessionOpen() && lastSnap ? lastSnap.underlying : "";
    if (u !== sc.u) {
      for (const n of ["gap", "vol"]) { const p = sc[n]; sc[n] = null; if (p) try { p.disconnect(); } catch (e) { /* gone */ } }
      Object.assign(sc, { u, bars: [], vols: new Map(), rang: {} });
    }
    if (!u) return;
    const fy = FY_INDEX[KITE_IDX[u]];
    scalpFeed("gap", { fy, res: "1" }, (m) => {
      if (m.fy !== fy || +m.res !== 1) return;
      const last = sc.bars[sc.bars.length - 1];
      if (m.t === "gap") sc.bars = Array.isArray(m.bars) ? m.bars : [];
      else if (m.t === "gapBar" && Array.isArray(m.bar)) {
        if (last && last[0] === m.bar[0]) sc.bars[sc.bars.length - 1] = m.bar;
        else if (!last || m.bar[0] > last[0]) sc.bars.push(m.bar);
      }
    });
    scalpFeed("vol", { u, res: "1" }, (m) => {
      if (m.u !== u || +m.res !== 1) return;
      if (m.t === "full") sc.vols = new Map(m.bars.map((b) => [b[0], b[1]]));
      else if (m.t === "bars") for (const b of m.bars) sc.vols.set(b[0], b[1]);
    });
  }
  setInterval(() => { for (const n of ["gap", "vol"]) if (sc[n]) try { sc[n].postMessage({ ping: 1 }); } catch (e) { /* gone */ } }, 20000); // keeps the background awake
  // { up, px, level, x, exit } when the candles and volume say a fast move may be starting, else null
  function scalpMove(bars, vols, now) {
    const i = bars.length - 1, k = volKeyOf(now, 1), open = volKeyOf(Math.floor((now + 19800) / 86400) * 86400 - 19800, 1); // 9:15 today
    if (i < SC_BREAK || bars[i][0] !== k || k < open + SC_VOL * 60 || k >= open + 365 * 60) return null; // 9:35 to 15:20
    const prev = bars.slice(i - SC_BREAK, i);
    if (prev[0][0] !== k - SC_BREAK * 60) return null; // a minute is missing (stream was down)
    let sum = 0, n = 0;
    for (let j = 1; j <= SC_VOL; j++) { const v = vols.get(k - j * 60); if (v != null) { sum += v; n++; } } // no trade in a minute = 0
    const avg = sum / SC_VOL, x = (vols.get(k) || 0) / avg;
    if (n < SC_VOL * 0.75 || !(avg > 0) || x < SC_X) return null;
    const px = bars[i][4], hi = Math.max(...prev.map((b) => b[2])), lo = Math.min(...prev.map((b) => b[3]));
    if (!(px > hi) && !(px < lo)) return null;
    const up = px > hi, last3 = bars.slice(i - 2);
    return { up, px, x, level: up ? hi : lo, exit: up ? Math.min(...last3.map((b) => b[3])) : Math.max(...last3.map((b) => b[2])) };
  }
  function scalpCheck() {
    if (!sc.u || !alertsLive() || !sessionOpen() || lastSnap?.underlying !== sc.u) return;
    const m = scalpMove(sc.bars, sc.vols, Date.now() / 1000);
    if (!m || Date.now() - (sc.rang[m.up] || 0) < SC_QUIET) return;
    if (!oiBias || oiBias.u !== sc.u || oiBias.dir !== (m.up ? 1 : -1) || Date.now() - oiBias.at > 6 * 60000) return;
    const pick = Date.now() - lastSnap.at < 6 * 60000 ? scalpPick(lastSnap, m.up ? "ce" : "pe") : null;
    if (!pick) return; // no strike that is easy to get out of
    sc.rang[m.up] = Date.now();
    fire(`scalp|${sc.u}|${m.up ? "up" : "dn"}`, `${m.up ? "▲" : "▼"} Scalp: look at ${pick.k} ${m.up ? "CE" : "PE"} · exit if ${sc.u} goes ${m.up ? "below" : "above"} ${m.exit.toFixed(2)}`, m.up,
      `Why: ${sc.u} ${m.px.toFixed(2)} went ${m.up ? "above the high" : "below the low"} of the last ${SC_BREAK} min (${m.level.toFixed(2)}), volume ${m.x.toFixed(1)}× the average, OI ${m.up ? "▲ bullish" : "▼ bearish"}. A hint, not advice.`, SC_QUIET);
  }
  // =====================================================================
  // Paper trade (practice only: no order is sent anywhere). A small trading window like a broker's: order ticket on top
  // (Buy / Sell, Market / Limit / SL, stop loss, target), then Positions, Orders and the option Chain.
  // Shown only when "Paper trade" is switched on in the toolbar popup (storage "paperOn", off by default).
  // The rules and sums are in paperbook.js; this part is the window, the prices and the saving.
  // Prices: the selected chart's from Kite's tab title, every other one from the one Fyers live stream (no API call),
  // else the last OI refresh. Intraday only: open positions are closed 4 minutes before the market closes (3:26 pm).
  // Storage (chrome.storage.local): "paperBook" = today's orders and stop loss / target; "paperLog:YYYY-MM-DD" = that day's
  // fills (its open rows are the positions), listed in "paperDays"; "paperCash" = the virtual money. Every write goes
  // through paperWrite (one lock for all Kite tabs), which works everything out again from what is saved.
  // Lot size: Kite's instrument list (after Kite login, asked on the first order of an instrument, not while just viewing);
  // without it only NIFTY / BANKNIFTY / SENSEX options and futures use the last known lots. Index charts: same; shares: 1.
  // =====================================================================
  const PB = PaperBook;
  const PAPER_LOT = { NIFTY: 65, BANKNIFTY: 30, SENSEX: 20 };
  const INDEX_LOT = { NIFTY50: 65, NIFTYBANK: 30, SENSEX: 20 };
  const IDX_FNO = /^(BANKNIFTY|NIFTY|SENSEX)2\d(?:[1-9OND]\d{2}|[A-Z]{3})(?:\d+(?:CE|PE)|FUT)$/; // not NIFTYNXT50, SENSEX50, …
  const MAX_LOTS = 1000, SQ_BEFORE = 4; // minutes before the close
  // Learned from Kite's instrument list whenever it is read (see background kiteLot); the numbers above are only the start
  const useLots = (m) => { for (const [k, n] of Object.entries(m || {})) if (n > 0 && PAPER_LOT[k]) { PAPER_LOT[k] = n; INDEX_LOT[{ NIFTY: "NIFTY50", BANKNIFTY: "NIFTYBANK", SENSEX: "SENSEX" }[k]] = n; } };
  chrome.storage.local.get("idxLots").then((v) => useLots(v.idxLots));
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.idxLots) useLots(ch.idxLots.newValue); });
  const lotCache = {}; // token → lot size from Kite, for this page's life
  const normSym = (s) => String(s || "").toUpperCase().replace(/\(.*?\)/g, "").replace(/[^A-Z0-9]/g, "");
  const istDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const money = (n) => `${n >= 0 ? "+" : "−"}₹${afmt(Math.abs(n))}`;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const exchOf = (tok, sym) => ({ 1: "NSE", 4: "BSE", 9: "INDICES" }[tok & 255] || (({ 2: "NFO", 5: "BFO" })[tok & 255] || "") + (/(CE|PE)$/i.test(sym) ? "-OPT" : "-FUT")); // rows saved before 3.34
  // "NIFTY2610624500CE" → "NIFTY 24500 CE" + "6 Jan" (weekly) or "Jan" (monthly)
  function niceSym(sym) {
    const s = normSym(sym), M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let m = /^([A-Z]+)\d{2}([1-9OND])(\d{2})(\d+)(CE|PE)$/.exec(s);
    if (m) return [`${m[1]} ${m[4]} ${m[5]}`, `${+m[3]} ${M[{ O: 9, N: 10, D: 11 }[m[2]] ?? m[2] - 1]}`];
    m = /^([A-Z]+)\d{2}([A-Z]{3})(\d+)(CE|PE)$/.exec(s);
    return m ? [`${m[1]} ${m[3]} ${m[4]}`, m[2][0] + m[2].slice(1).toLowerCase()] : [String(sym), ""];
  }
  const nameHtml = (sym) => { const [a, b] = niceSym(sym); return `${esc(a)}${b ? ` <i>${esc(b)}</i>` : ""}`; };

  let paperOn = false, paperBusy = false, paperMin = false;
  let pb = { date: "", orders: [], guards: {} }, plog = [], pcash = { start: PB.START, cash: PB.START, at: 0 };
  let ptPick = null;  // instrument chosen from Chain or a position; null = follow the chart
  let ptPath = "", ptSide = 1, ptType = "MKT", ptTab = "pos", ptEdit = 0, ptKey = "", ptMsgAt = 0;
  const seenPx = {}; // token → last price seen, to show (greyed) when there is no live one

  const ptIns = () => ptPick || currentInstrument();
  const ptOpen = () => paperOn && !gone && host.style.display !== "none" && !paperMin;
  const paperTime = () => sessionOpen() && holidayDay !== istDate();
  const sqTime = () => istMins(Date.now()) >= mkt.c - SQ_BEFORE; // from here: no new trades, open ones are closed
  function chainRows() { // up to 10 strikes each side of the price, low → high
    const rows = [...(lastSnap?.rows || [])].sort((a, b) => a.strike - b.strike);
    if (!rows.length) return { rows, atm: null };
    let i = 0;
    rows.forEach((r, k) => { if (Math.abs(r.strike - lastSnap.spot) < Math.abs(rows[i].strike - lastSnap.spot)) i = k; });
    return { atm: rows[i].strike, rows: rows.slice(Math.max(0, i - 10), i + 11) };
  }
  // Live price of one instrument, NaN when not known now
  function paperPrice(token) {
    const cur = currentInstrument(), t = titleLtp();
    let p = NaN;
    if (cur?.token === token && t.symbol && normSym(t.symbol) === normSym(cur.sym)) p = t.ltp; // split layouts: the selected chart
    if (!(p > 0)) p = livePx.pt[token];
    if (!(p > 0) && lastSnap && Date.now() - lastSnap.at < 2 * 60000)
      for (const r of lastSnap.rows) for (const s of ["ce", "pe"]) if (r[s] && kiteOption(r[s])?.token === token) p = r[s].ltp;
    if (!(p > 0)) return NaN;
    return (seenPx[token] = p);
  }
  // Instruments whose price the Fyers stream should follow (see syncLive)
  function paperWant() {
    if (!paperOn || !ui.loggedIn || host.style.display === "none" || !paperTime()) return [];
    const s = new Set(Object.values(PB.positions(plog)).filter((p) => p.qty).map((p) => p.token));
    for (const o of pb.orders) if (o.status === "open") s.add(o.token);
    if (ptOpen() && !document.hidden) {
      if (ptPick) s.add(ptPick.token);
      if (ptTab === "chain") for (const r of chainRows().rows) for (const x of [r.ce, r.pe]) { const k = kiteOption(x); if (k) s.add(k.token); }
    }
    return [...s].sort((a, b) => a - b);
  }

  // Lot size without asking anyone: a number, 0 = must ask Kite, -1 = not offered here
  function lotKnown(ins) {
    if (lotCache[ins.token]) return lotCache[ins.token];
    if (ins.exch === "INDICES") return INDEX_LOT[normSym(ins.sym)] || 1;
    if (/^(MCX|CDS|BCD)/.test(ins.exch)) return -1; // commodity / currency lots have multipliers: not offered
    if (!/^(NFO|BFO)/.test(ins.exch)) return 1; // shares
    return 0;
  }
  const lotGuess = (ins) => lotKnown(ins) || PAPER_LOT[IDX_FNO.exec(normSym(ins.sym))?.[1]] || 0; // only to show
  async function paperLotFor(ins) {
    const k = lotKnown(ins);
    if (k) return k;
    const r = await Promise.race([send("kiteLot", { token: ins.token, exch: ins.exch }), new Promise((ok) => setTimeout(ok, 15000))]);
    if (r?.ok && r.lot > 0) return (lotCache[ins.token] = r.lot);
    const m = IDX_FNO.exec(normSym(ins.sym));
    return m ? (lotCache[ins.token] = PAPER_LOT[m[1]]) : 0; // kept until the next Kite login, so later orders don't ask again
  }
  // Index spot at the moment of a fill (read only then): Kite's index prices at the top of the page,
  // else the index chart's own price, else the last OI refresh (up to one refresh old).
  const SPOT_NAME = { NIFTY: "NIFTY 50", BANKNIFTY: "NIFTY BANK", SENSEX: "SENSEX" };
  function spotNow(ins) {
    if (ins.exch === "INDICES") { const p = paperPrice(ins.token); return p > 0 ? p : null; }
    const u = IDX_FNO.exec(normSym(ins.sym))?.[1], name = SPOT_NAME[u]; // NIFTY / BANKNIFTY / SENSEX options and futures only
    if (!name) return null;
    const hd = document.querySelector(".header, header");
    const m = (hd?.innerText || hd?.textContent || "").match(new RegExp(name.replace(" ", "\\s+") + "\\s+([\\d,]+\\.\\d+)"));
    if (m) return anum(m[1]);
    return lastSnap && lastSnap.underlying === u && Date.now() - lastSnap.at < 6 * 60000 ? lastSnap.spot : null;
  }

  // ---- saving ----
  // What is saved, tidied for today. "paperClearedAt" (set by Report → Clear): anything from before it is dropped, so a
  // click racing a Clear can't bring it back.
  async function paperRead() {
    const day = istDate(), key = "paperLog:" + day;
    const v = await chrome.storage.local.get(["paperBook", "paperCash", "paperDays", "paperClearedAt", key]);
    const cut = v.paperClearedAt || 0, b = v.paperBook?.date === day ? v.paperBook : null;
    const log = (v[key] || []).filter((r) => r.inAt > cut).map((r) => (r.exch ? r : { ...r, exch: exchOf(r.token, r.sym) }));
    const open = new Set(log.filter((r) => r.outAt == null).map((r) => String(r.token)));
    const book = { date: day, orders: (b?.orders || []).filter((o) => o.at > cut), guards: Object.fromEntries(Object.entries(b?.guards || {}).filter(([t]) => open.has(t))) };
    const c = v.paperCash?.start > 0 ? { ...v.paperCash } : { start: PB.START, cash: PB.START, at: Date.now() };
    if (cut > (c.at || 0)) c.cash = c.start;
    return { day, key, log, book, c, days: v.paperDays || [] };
  }
  const paperTake = (x) => { pb = x.book; plog = x.log; pcash = x.c; };
  async function paperLoad() { paperTake(await paperRead()); paperPaint(); syncLive(); }
  // One read-change-write, locked across Kite tabs. fn(book, log, c) returns false = nothing to save.
  async function paperWrite(fn) {
    let out;
    await navigator.locks.request("palani-paper", async () => {
      const x = await paperRead();
      out = fn(x.book, x.log, x.c);
      if (out === false) return;
      x.c.at = Date.now(); x.c.cash = Math.round(x.c.cash * 100) / 100;
      x.book.orders = x.book.orders.filter((o, i, a) => o.status === "open" || i >= a.length - 200);
      await chrome.storage.local.set({ paperBook: x.book, paperCash: x.c, [x.key]: x.log, paperDays: x.days.includes(x.day) ? x.days : [...x.days, x.day] });
      paperTake(x);
    });
    return out;
  }
  function ptSay(text, bad) { $("ptMsg").textContent = text; $("ptMsg").className = "ptmsg " + (bad ? "r" : "g"); ptMsgAt = Date.now(); }
  async function paperAct(fn) { // one click at a time; any failure shows a message instead of being lost
    if (paperBusy || !paperOn) return;
    paperBusy = true; ptSay(""); paperPaint();
    try { await fn(); } catch (e) { ptSay("Not saved: " + String(e?.message || e), true); }
    finally { paperBusy = false; paperPaint(); syncLive(); }
  }
  const closedWhy = () => (!paperTime() ? "Market is closed." : sqTime() ? "Too late for today: intraday trades are closed now." : "");
  const NO_PX = "Price not seen. Open its chart, or log in to Fyers.";
  const optNum = (id) => { const s = $(id).value.trim(); return s ? anum(s) : null; }; // empty = none, NaN = not a number

  // ---- the ticket ----
  function ticketOrder(ins, lot) {
    return { id: newId(), token: ins.token, sym: ins.sym, exch: ins.exch, side: ptSide, lots: anum($("ptLot").value), lot, type: ptType,
      px: ptType === "MKT" ? null : anum($("ptPx").value), sl: optNum("ptSl"), tgt: optNum("ptTg"), at: Date.now(), status: "open" };
  }
  const paperGo = () => paperAct(async () => {
    const ins = ptIns(), n = anum($("ptLot").value);
    if (!ins) return ptSay("Pick a strike in Chain, or open a chart.", true);
    if (closedWhy()) return ptSay(closedWhy(), true);
    if (!Number.isInteger(n) || n < 1 || n > MAX_LOTS) { ptSay(`Type whole lots, 1 to ${MAX_LOTS}.`, true); return $("ptLot").focus(); }
    const o = ticketOrder(ins, 0); // as typed now; the lot lookup may take a moment
    o.lot = await paperLotFor(ins);
    if (!(o.lot > 0)) return ptSay(o.lot < 0 ? "Not offered for commodity / currency." : "Lot size not known. Log in to Kite Connect (AVG window), then try again.", true);
    const p = paperPrice(ins.token); // read after the wait, so the fill is at the price now
    if (!(p > 0)) return ptSay(NO_PX, true);
    const bad = PB.check(o, p);
    if (bad) return ptSay(bad, true);
    const spot = spotNow(ins);
    let short = 0;
    const r = await paperWrite((book, log, c) => {
      o.at = Date.now(); // stamped at saving, so a Clear just before can't drop it
      const need = PB.need(log, o, o.type === "MKT" ? p : o.px), free = c.cash - PB.used(book, log);
      if (need > free) { short = need - free; return false; }
      const f = PB.place(book, log, o, p, o.at, spot);
      if (f) c.cash += f.cash;
      return { f };
    });
    if (short) return ptSay(`Not enough virtual money: ₹${afmt(short, 0)} short.`, true);
    const what = `${o.side > 0 ? "Bought" : "Sold"} ${o.lots * o.lot} at ${p.toFixed(2)}`;
    ptSay(r.f ? what + (r.f.closed ? `, booked ${money(r.f.pl)}` : "") : "Order placed. It waits for its price.");
    $("ptSl").value = $("ptTg").value = "";
    if (ptTab !== "chain") ptShow(r.f ? "pos" : "ord");
  });
  const paperExit = (tokens) => paperAct(async () => { // tokens: which positions; null = all, and cancel the waiting orders
    if (!paperTime()) return ptSay("Market is closed.", true);
    let missed = 0;
    const r = await paperWrite((book, log, c) => {
      const at = Date.now();
      let pl = 0, n = 0, cut = 0;
      for (const p of Object.values(PB.positions(log))) {
        if (!p.qty || (tokens && !tokens.includes(p.token))) continue;
        const px = paperPrice(p.token);
        if (!(px > 0)) { missed++; continue; }
        const o = PB.exitOrder(p, newId(), at);
        const f = PB.place(book, log, o, px, at, spotNow(p));
        c.cash += f.cash; pl += f.pl; n++;
      }
      if (!tokens) for (const o of book.orders) if (o.status === "open") { o.status = "cancelled"; cut++; }
      return n || cut ? { pl, n } : false;
    });
    if (missed) ptSay(NO_PX, true);
    else if (r) ptSay(r.n ? `Exited, booked ${money(r.pl)}` : "Waiting orders cancelled.");
  });
  const paperCancel = (id) => paperAct(() => paperWrite((book) => {
    const o = book.orders.find((x) => x.id === id && x.status === "open");
    if (!o) return false;
    o.status = "cancelled";
  }));
  const paperGuard = (token) => paperAct(async () => { // stop loss / target of an open position
    const sl = optNum("pgSl"), tgt = optNum("pgTg"), px = paperPrice(token);
    let bad = "";
    await paperWrite((book, log) => {
      const p = PB.positions(log)[token];
      if (!p?.qty) return false;
      bad = sl == null && tgt == null ? "" : px > 0 ? PB.guardCheck(p.side, px, sl, tgt) : NO_PX;
      if (bad) return false;
      if (sl == null && tgt == null) delete book.guards[token]; else book.guards[token] = { sl, tgt };
    });
    if (bad) return ptSay(bad, true);
    ptEdit = 0;
  });

  // Every second and on each live price: waiting orders, stop loss / target, and closing everything before the market does.
  // Runs in any open Kite tab, also a hidden one; the lock makes sure only one of them acts.
  let ptChecking = false;
  async function paperCheck() {
    if (ptChecking || !paperOn || pb.date !== istDate() || !paperTime()) return;
    const late = sqTime(), pos = Object.values(PB.positions(plog)).filter((p) => p.qty);
    const act = late ? pos.some((p) => paperPrice(p.token) > 0) || pb.orders.some((o) => o.status === "open") : PB.due(pb, plog, paperPrice).length > 0;
    if (!act) return;
    ptChecking = true;
    try {
      const r = await paperWrite((book, log, c) => {
        const at = Date.now();
        if (!late) { const x = PB.run(book, log, paperPrice, at, spotNow, newId); c.cash += x.cash; return x.said.length ? x.said : false; }
        let n = 0, pl = 0;
        for (const o of book.orders) if (o.status === "open") { o.status = "cancelled"; n++; }
        const said = [];
        for (const p of Object.values(PB.positions(log))) {
          const px = p.qty ? paperPrice(p.token) : NaN;
          if (!(px > 0)) continue;
          const o = PB.exitOrder(p, newId(), at);
          book.orders.push(o);
          const f = PB.done(book, log, o, px, at, spotNow(p), "Day end");
          c.cash += f.cash; pl += f.pl;
          said.push({ sym: p.sym, side: o.side, px, qty: p.qty, pl: f.pl, why: "Day end" });
        }
        return n || said.length ? said : false;
      });
      for (const s of r || []) {
        beep(s.pl == null ? s.side > 0 : s.pl >= 0);
        toast(`Paper: ${s.why} · ${niceSym(s.sym)[0]}${s.pl == null ? "" : " " + money(s.pl)}`, (s.pl == null ? s.side > 0 : s.pl >= 0) ? "up" : "dn", `${s.side > 0 ? "Bought" : "Sold"} ${s.qty} at ${s.px.toFixed(2)}`);
      }
      if (r) { paperPaint(); syncLive(); }
    } catch (e) { /* tried again next second */ } finally { ptChecking = false; }
  }

  // ---- drawing: text only when it changes; lists only when their rows change, so a click never misses ----
  const put = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const tone = (el, n) => { if (el) { el.classList.toggle("g", n >= 0); el.classList.toggle("r", n < 0); } };
  function ptShow(tab) { ptTab = tab; ptEdit = 0; ptKey = ""; paperPaint(); syncLive(); }
  function ptChoose(ins, side) { ptPick = ins; if (side) ptSide = side; $("ptPx").value = $("ptSl").value = $("ptTg").value = ""; ptSay(""); paperPaint(); syncLive(); }
  function posHtml(list) {
    if (!list.length) return `<div class="msg">No positions today.</div>`;
    return list.map((p) => {
      const g = pb.guards[p.token];
      if (!p.qty) return `<div class="ptr off"><div class="l1"><span class="nm">${nameHtml(p.sym)}</span><b data-bk="${p.token}"></b></div><div class="l2"><span>Closed</span></div></div>`;
      const ed = ptEdit === p.token;
      return `<div class="ptr"><div class="l1"><button class="nm" data-pick="${p.token}">${nameHtml(p.sym)}</button><b data-pl="${p.token}"></b></div>
        <div class="l2"><span><em class="${p.side > 0 ? "b" : "s"}">${p.side > 0 ? "BUY" : "SELL"} ${p.qty}</em> Avg ${afmt(p.avg)} · LTP <span data-lt="${p.token}"></span></span>
          <span class="ax"><button data-gd="${p.token}">${g ? "Edit SL" : "SL / Target"}</button><button class="ex" data-ex="${p.token}">Exit</button></span></div>
        ${g && !ed ? `<div class="l3">${g.sl != null ? `SL <b>${afmt(g.sl)}</b> ` : ""}${g.tgt != null ? `Target <b>${afmt(g.tgt)}</b>` : ""}</div>` : ""}
        ${ed ? `<div class="l4"><input id="pgSl" inputmode="decimal" placeholder="Stop loss" aria-label="Stop loss" value="${g?.sl ?? ""}"><input id="pgTg" inputmode="decimal" placeholder="Target" aria-label="Target" value="${g?.tgt ?? ""}"><button data-gs="${p.token}">Save</button><button data-gx="1">×</button></div>` : ""}</div>`;
    }).join("");
  }
  function ordHtml() {
    if (!pb.orders.length) return `<div class="msg">No orders today.</div>`;
    const T = { MKT: "Market", LMT: "Limit", SL: "SL" };
    return [...pb.orders].reverse().map((o) => `<div class="ptr${o.status === "cancelled" ? " off" : ""}"><div class="l1"><span class="nm">${nameHtml(o.sym)}</span>
      <span class="stt ${o.status}">${{ open: "Waiting", done: "Done", cancelled: "Cancelled" }[o.status]}</span></div>
      <div class="l2"><span><em class="${o.side > 0 ? "b" : "s"}">${o.side > 0 ? "BUY" : "SELL"} ${Math.round(o.lots * o.lot)}</em> ${T[o.type]}${o.px ? " " + afmt(o.px) : ""}${o.fillPx ? ` · at ${afmt(o.fillPx)}` : ""} · ${hhmm(o.fillAt || o.at)}</span>
      ${o.status === "open" ? `<span class="ax"><button data-cx="${esc(o.id)}">Cancel</button></span>` : ""}</div></div>`).join("");
  }
  function chainHtml() {
    const { rows, atm } = chainRows();
    if (!rows.length || !ui.loggedIn) return `<div class="msg">Log in to Fyers to see the strikes.</div>`;
    const cell = (r, s) => {
      const k = kiteOption(r[s]);
      if (!k) return `<span></span>`;
      const bs = `<span class="bs"><button class="b" data-cb="${r.strike}|${s}|1" aria-label="Buy ${r.strike} ${s}">B</button><button class="s" data-cb="${r.strike}|${s}|-1" aria-label="Sell ${r.strike} ${s}">S</button></span>`;
      const px = `<span class="cp" data-lt="${k.token}"></span>`;
      return `<span class="cc${(s === "ce" ? r.strike < lastSnap.spot : r.strike > lastSnap.spot) ? " itm" : ""}">${s === "ce" ? bs + px : px + bs}</span>`;
    };
    return `<div class="chh"><span>CALL</span><span>${esc(lastSnap.underlying)} ${esc(String(lastSnap.expiryLabel).slice(0, 5))}</span><span>PUT</span></div>` +
      rows.map((r) => `<div class="chr${r.strike === atm ? " atm" : ""}">${cell(r, "ce")}<b>${r.strike}</b>${cell(r, "pe")}</div>`).join("");
  }
  function paperPaint() {
    const box = $("pp");
    box.hidden = !paperOn || gone;
    if (box.hidden) return;
    if (pb.date && pb.date !== istDate()) { paperLoad().catch(() => {}); pb.date = istDate(); return; } // a new day
    box.classList.toggle("min", paperMin);
    $("ptMin").innerHTML = paperMin ? ICON.max : ICON.min;
    if (ptPath !== location.pathname) { if (ptPath) { ptPick = null; $("ptPx").value = $("ptSl").value = $("ptTg").value = ""; } ptPath = location.pathname; } // another chart: the ticket follows it
    const all = Object.values(PB.positions(plog)).sort((a, b) => !a.qty - !b.qty), open = all.filter((p) => p.qty);
    let run = 0, blind = false;
    const plOf = {};
    for (const p of open) {
      const px = paperPrice(p.token), q = px > 0 ? px : seenPx[p.token];
      if (q > 0) run += plOf[p.token] = PB.openPl(p, q); else blind = true;
    }
    const booked = all.reduce((s, p) => s + p.booked, 0), chg = all.reduce((s, p) => s + p.chg, 0), day = run + booked;
    put($("ptDay"), all.length ? (blind ? "…" : money(day)) : ""); tone($("ptDay"), day);
    if (paperMin) return;

    // ticket
    const ins = ptIns(), px = ins ? paperPrice(ins.token) : NaN, lk = ins ? lotGuess(ins) : 0, n = anum($("ptLot").value), qty = lk > 0 && n > 0 ? n * lk : 0;
    const nm = ins ? nameHtml(ins.sym) : "Pick a strike or open a chart";
    if ($("ptSym").innerHTML !== nm) $("ptSym").innerHTML = nm;
    put($("ptLtp"), ins ? afmt(px > 0 ? px : seenPx[ins.token] ?? NaN) : ""); $("ptLtp").classList.toggle("old", !(px > 0));
    box.classList.toggle("sell", ptSide < 0);
    $("ptB").classList.toggle("on", ptSide > 0); $("ptS").classList.toggle("on", ptSide < 0);
    for (const b of box.querySelectorAll("[data-ty]")) b.classList.toggle("on", b.dataset.ty === ptType);
    $("ptPx").disabled = ptType === "MKT";
    $("ptPx").placeholder = ptType === "MKT" ? "Market" : ptType === "LMT" ? "Limit price" : "Trigger price";
    put($("ptQty"), !ins ? "" : lk > 0 ? `× ${lk} = ${qty || "—"}` : lk < 0 ? "not offered" : "lot size at order");
    const o = ins && qty ? ticketOrder(ins, lk) : null, at = o ? (ptType === "MKT" ? px : o.px) : NaN;
    put($("ptNeed"), at > 0 ? `Needs ${ptSide < 0 || !/OPT/.test(ins.exch) ? "≈ " : ""}₹${afmt(PB.need(plog, o, at), 0)}` : "Needs —");
    put($("ptFree"), `Available ₹${afmt(pcash.cash - PB.used(pb, plog), 0)}`);
    $("ptGo").disabled = paperBusy || !ins || lk < 0;
    put($("ptGo"), paperBusy ? "Please wait…" : `${ptSide > 0 ? "Buy" : "Sell"}${qty ? " " + qty : ""}`);
    if ($("ptMsg").textContent && Date.now() - ptMsgAt > 8000) ptSay("");

    // lists
    const wait = pb.orders.filter((x) => x.status === "open").length;
    put($("ptTp"), `Positions${open.length ? ` (${open.length})` : ""}`); put($("ptTo"), `Orders${wait ? ` (${wait})` : ""}`);
    for (const b of box.querySelectorAll("[data-tab]")) b.classList.toggle("on", b.dataset.tab === ptTab);
    const key = ptTab === "pos" ? JSON.stringify([all.map((p) => [p.token, p.side, p.qty, p.avg]), pb.guards, ptEdit]) : ptTab === "ord" ? JSON.stringify(pb.orders)
      : JSON.stringify([ui.loggedIn, lastSnap?.underlying, lastSnap?.expiryLabel, chainRows(), 0].map((x) => (x?.rows ? [x.atm, x.rows.map((r) => r.strike)] : x)));
    if (ptTab + key !== ptKey) {
      const typed = ptEdit && $("pgSl") ? [$("pgSl").value, $("pgTg").value, root.activeElement?.id] : null, newTab = !ptKey.startsWith(ptTab);
      ptKey = ptTab + key;
      $("ptList").innerHTML = ptTab === "pos" ? posHtml(all) : ptTab === "ord" ? ordHtml() : chainHtml();
      if (typed && $("pgSl")) { $("pgSl").value = typed[0]; $("pgTg").value = typed[1]; if (/^pg/.test(typed[2] || "")) $(typed[2]).focus(); }
      if (newTab && ptTab === "chain") { const a = $("ptList").querySelector(".atm"); if (a) $("ptList").scrollTop = a.offsetTop - $("ptList").offsetTop - $("ptList").clientHeight / 2 + 10; }
      paperClamp();
    }
    for (const el of $("ptList").querySelectorAll("[data-lt]")) {
      const p = paperPrice(+el.dataset.lt), q = p > 0 ? p : seenPx[el.dataset.lt];
      put(el, afmt(q ?? NaN)); el.classList.toggle("old", !(p > 0));
    }
    for (const el of $("ptList").querySelectorAll("[data-pl]")) { const v = plOf[el.dataset.pl]; put(el, v == null ? "—" : money(v)); tone(el, v ?? 0); }
    for (const p of all) if (!p.qty) { const el = $("ptList").querySelector(`[data-bk="${p.token}"]`); put(el, money(p.booked)); tone(el, p.booked); }
    $("ptSum").hidden = !all.length;
    put($("ptBk"), money(booked)); tone($("ptBk"), booked);
    put($("ptCh"), "₹" + afmt(chg));
    put($("ptNet"), blind ? "…" : money(day - chg)); tone($("ptNet"), day - chg);
    $("ptXa").hidden = !open.length && !wait;
  }

  // ---- clicks ----
  $("ptB").onclick = () => { ptSide = 1; ptSay(""); paperPaint(); };
  $("ptS").onclick = () => { ptSide = -1; ptSay(""); paperPaint(); };
  $("ptGo").onclick = paperGo;
  const step = (d) => { const n = anum($("ptLot").value); $("ptLot").value = Math.max(1, Math.min(MAX_LOTS, (Number.isInteger(n) ? n : 0) + d)); paperPaint(); };
  $("ptLess").onclick = () => step(-1);
  $("ptMore").onclick = () => step(1);
  for (const id of ["ptLot", "ptPx", "ptSl", "ptTg"]) {
    $(id).addEventListener("input", () => { ptSay(""); paperPaint(); });
    $(id).addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.repeat) paperGo(); });
  }
  $("ptXa").onclick = () => { // click twice, like Log out
    const b = $("ptXa");
    if (b.dataset.arm) { delete b.dataset.arm; b.textContent = "Exit all"; return paperExit(null); }
    b.dataset.arm = "1"; b.textContent = "Sure?";
    setTimeout(() => { delete b.dataset.arm; b.textContent = "Exit all"; }, 3000);
  };
  const openPaperChart = (ins) => { if (/OPT$/.test(ins?.exch || "")) window.postMessage({ source: "palani-open", seg: ins.exch, sym: normSym(ins.sym), token: ins.token }, location.origin); };
  $("ptSym").onclick = () => openPaperChart(ptPick);
  $("pp").addEventListener("click", (e) => {
    const b = e.target.closest?.("button"), d = b?.dataset;
    if (!d) return;
    if (d.ty) { ptType = d.ty; if (ptType === "MKT") $("ptPx").value = ""; ptSay(""); paperPaint(); if (ptType !== "MKT") $("ptPx").focus(); }
    else if (d.tab) ptShow(d.tab);
    else if (d.ex) paperExit([+d.ex]);
    else if (d.cx) paperCancel(d.cx);
    else if (d.gd) { ptEdit = ptEdit === +d.gd ? 0 : +d.gd; paperPaint(); $("pgSl")?.focus(); }
    else if (d.gs) paperGuard(+d.gs);
    else if (d.gx) { ptEdit = 0; paperPaint(); }
    else if (d.pick) { const p = PB.positions(plog)[d.pick]; if (p) { ptChoose({ token: p.token, sym: p.sym, exch: p.exch }); openPaperChart(p); } }
    else if (d.cb) {
      const [k, s, side] = d.cb.split("|"), x = kiteOption(lastSnap?.rows.find((r) => r.strike === +k)?.[s]);
      if (x) ptChoose({ token: x.token, sym: x.sym, exch: x.seg }, +side);
    }
  });
  $("ptList").addEventListener("keydown", (e) => { if (e.key === "Enter" && /^pg/.test(e.target.id)) paperGuard(ptEdit); });
  $("ptFund").onclick = () => { const f = $("ptFundBox"); f.hidden = !f.hidden; if (!f.hidden) { $("ptFundIn").value = pcash.start; $("ptFundIn").focus(); } };
  $("ptFundBox").onsubmit = (e) => {
    e.preventDefault();
    const n = anum($("ptFundIn").value);
    if (!(n >= 1000 && n <= 1e9)) return ptSay("Type an amount from 1,000 to 100 crore.", true);
    paperAct(async () => { await paperWrite((b, l, c) => { c.start = c.cash = n; }); $("ptFundBox").hidden = true; ptSay("Virtual money set."); });
  };
  $("ptMin").onclick = () => { paperMin = !paperMin; chrome.storage.local.set({ paperMin }); paperPaint(); paperClamp(); syncLive(); };

  function paperClamp() { // keep the whole box on screen
    const w = $("pp");
    if (w.hidden || !w.style.top || w.style.top === "auto") return;
    w.style.left = Math.max(0, Math.min(innerWidth - (w.offsetWidth || 300), parseFloat(w.style.left) || 0)) + "px";
    w.style.top = Math.max(0, Math.min(innerHeight - (w.offsetHeight || 60), parseFloat(w.style.top) || 0)) + "px";
  }
  $("ppDrag").addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const w = $("pp"), r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    track(e, (ev) => {
      Object.assign(w.style, { left: ev.clientX - dx + "px", top: ev.clientY - dy + "px", bottom: "auto" });
      paperClamp();
    }, () => chrome.storage.local.set({ paperPos: { top: w.style.top, left: w.style.left } }).catch(() => {}));
  });
  addEventListener("resize", paperClamp);
  // 3.9.0 kept one "paperLog" list: move it into the per-day lists once
  navigator.locks.request("palani-paper", async () => {
    const { paperLog: old, paperDays = [] } = await chrome.storage.local.get(["paperLog", "paperDays"]);
    if (!Array.isArray(old)) return;
    const by = {};
    old.forEach((r) => (by[istDay(r.inAt)] ||= []).push(r));
    const keys = Object.keys(by).map((d) => "paperLog:" + d), have = await chrome.storage.local.get(keys);
    const next = Object.fromEntries(Object.entries(by).map(([d, rows]) => ["paperLog:" + d, [...(have["paperLog:" + d] || []), ...rows]]));
    await chrome.storage.local.set({ ...next, paperDays: [...new Set([...paperDays, ...Object.keys(by)])].sort() });
    await chrome.storage.local.remove("paperLog");
  }).catch(() => {});
  chrome.storage.local.remove("paperTrades"); // before 3.34; the open rows of the log are the positions now
  chrome.storage.local.get(["paperPos", "paperOn", "paperMin"]).then(async (v) => {
    paperOn = v.paperOn === true; paperMin = v.paperMin === true;
    if (v.paperPos?.top) Object.assign($("pp").style, { top: v.paperPos.top, left: v.paperPos.left, bottom: "auto" });
    await paperLoad();
    paperClamp();
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.paperBook || ch.paperCash || ch.paperClearedAt || ch["paperLog:" + istDate()]) paperLoad().catch(() => {});
    if (ch.paperOn) { paperOn = ch.paperOn.newValue === true; paperPaint(); paperClamp(); syncLive(); }
    if (ch.kiteDate) for (const k in lotCache) delete lotCache[k]; // new Kite login: read lot sizes again
  });
  setInterval(() => { if (!paperOn) return; paperCheck(); if (!document.hidden) paperPaint(); }, 1000);

  // =====================================================================
  // storage + timers
  // =====================================================================
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== "local") return;
    if (ch.tokenDate) setLoggedIn(ch.tokenDate.newValue === istDate());
    if (ch.deltaMode) ui.mode = ch.deltaMode.newValue;
    if (ch.mktOpen || ch.mktClose || ch.holiday) chrome.storage.local.get(["mktOpen", "mktClose", "holiday"]).then((v) => {
      setMkt(v.mktOpen, v.mktClose); holidayDay = v.holiday?.date || "";
    }); // the 1-second timer below notices if that opens or closes the market
    if (ch.chartOi) { ui.chartOi = ch.chartOi.newValue !== false; applyLook(); } // switched in Settings → Chart
    for (const k of ["linePd", "line15"]) if (ch[k]) { ui[k] = ch[k].newValue !== false; applyLook(); }
    if (ch.chartVol || ch.chartVwap) {
      if (ch.chartVol) ui.chartVol = ch.chartVol.newValue !== false;
      if (ch.chartVwap) ui.chartVwap = ch.chartVwap.newValue !== false;
      applyLook();
      if (ch.chartVwap && ui.chartVwap && ovWanted) send("levels"); // normally already here: then no call
    }
    if (ch.srAlert) { ui.srAlert = ch.srAlert.newValue !== false; touch = {}; }
    if (ch.orbAlert) ui.orbAlert = ch.orbAlert.newValue !== false;
    if (ch.scalpAlert) { ui.scalpAlert = !!ch.scalpAlert.newValue; syncScalp(); }
    if (ch.gapAlert) { ui.gapAlert = !!ch.gapAlert.newValue; applyLook(); }
    if (ch.gapBoxIdx) { ui.gapBoxIdx = ch.gapBoxIdx.newValue !== false; applyLook(); }
    if (ch.gapUnit || ch.gapPts || ch.gapPct) {
      if (ch.gapUnit) ui.gapUnit = ch.gapUnit.newValue === "pct" ? "pct" : "pts";
      if (ch.gapPts) ui.gapPts = +ch.gapPts.newValue || 10;
      if (ch.gapPct) ui.gapPct = +ch.gapPct.newValue || 0.02;
      gapSeed(); drawOverlay(); // gaps that appear only because of the new size don't ring
    }
    if (ch.avgWarn) ui.avgWarn = ch.avgWarn.newValue !== false;
    if (ch.lossWarn) ui.lossWarn = ch.lossWarn.newValue !== false;
    if (ch.lossMax) ui.lossMax = +ch.lossMax.newValue || 25000;
    if (ch.orbFired) orbDone = ch.orbFired.newValue || {};
    if (ch.myAlerts) myAlLoad(ch.myAlerts.newValue);
    if (ch.levels) { levels = ch.levels.newValue || null; drawOverlay(); renderSignal(); }
    if (ch.opacity) ui.opacity = +ch.opacity.newValue;
    if (ch.panelTheme) { ui.light = ch.panelTheme.newValue === "light"; applyLook(); } // other Kite tabs follow
    if (ch.alertSound) ui.alertSound = ch.alertSound.newValue;
    if (ch.alertSecs) ui.alertSecs = +ch.alertSecs.newValue;
    if (ch.intervalSec) { ui.intervalSec = +ch.intervalSec.newValue; nextAt = Date.now() + ui.intervalSec * 1000; }
    if (ch.snapshot?.newValue) nextAt = Date.now() + ui.intervalSec * 1000;
    if (ch.enabled) { host.style.display = ch.enabled.newValue === false ? "none" : ""; syncGap(); }
    if (ch.snapshot || ch.status || ch.enabled || ch.deltaMode || ch.opacity) {
      chrome.storage.local.get("snapshot").then((v) => render(v.snapshot));
    }
  });

  let marketClosed = false, lastAt = null;
  function paintClock() {
    if (!lastAt) return;
    $("m2").textContent = (marketClosed ? "closed · " : "") + `Fyers ${fyUsed}/${FY_DAY_MAX}`; // no time or countdown: keeps PCR / VIX on one line
  }
  setInterval(() => {
    const cl = mktClosedNow(); // market just opened or closed: the dropdown switches (Full day after the close)
    if (cl !== wasClosed) {
      const first = wasClosed === null;
      wasClosed = cl; closedMode = null;
      if (!first) { applyLook(); chrome.storage.local.get("snapshot").then((v) => render(v.snapshot)); }
    }
    paintClock();
    syncLive();
    priceAlert();
    orbAlert();
    myAlCheck();
    renderMyAl();
    syncScalp();
    if (Date.now() >= nextAt) {
      nextAt = Date.now() + ui.intervalSec * 1000;
      if (!document.hidden && host.style.display !== "none") {
        if (ui.loggedIn) send("tick"); // OI every interval, also while minimised: alerts need fresh support / resistance
        if (levelsOn() && ui.loggedIn && ovWanted && geo?.ok) send("levels");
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
    syncGap();
    avgSync();
  }
  setInterval(detect, 1000);
  detect();

  chrome.storage.local.get(["snapshot", "enabled"]).then((v) => {
    if (v.enabled === false) host.style.display = "none";
    render(v.snapshot);
  });
})();
