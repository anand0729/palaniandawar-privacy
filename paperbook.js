// Paper trade engine (practice only: no order is sent anywhere). Plain functions on plain data, no page or Chrome access,
// so content.js can run them inside its one lock and they can be tested on their own.
//   book = { date, orders: [order], guards: { token: { sl, tgt } } }   today's orders, and stop loss / target per position
//   log  = [row]   today's fills for the Report page. The open rows ARE the positions (nothing is kept twice).
//   row  = { token, sym, exch, side: 1 bought first / -1 sold first, lots, lot, qty, inAt, inSpot, inPrice, inChg,
//            outAt, outSpot, outPrice, pl, chg, why }   (rows saved before 3.34 have no side: bought first)
//   order = { id, token, sym, exch, side, lots, lot, type: MKT | LMT | SL, px, sl, tgt, at, status: open | done | cancelled, fillPx, fillAt }
// Closing goes first in, first out, so the window and the Report always show the same profit / loss.
const PaperBook = (() => {
  const START = 1000000; // virtual money to begin with
  const r2 = (n) => Math.round(n * 100) / 100;
  const sideOf = (r) => (r.side === -1 ? -1 : 1);
  const kind = (exch, sym) => (exch === "INDICES" ? "FUT" : /^(NFO|BFO)/.test(exch || "") ? (/(CE|PE)$/.test(String(sym || "").toUpperCase()) ? "OPT" : "FUT") : "EQ");

  // Charges of one fill, about what Zerodha takes (rates of April 2026): brokerage, STT, exchange, SEBI, stamp duty, GST.
  function charges(exch, sym, side, qty, px) {
    const v = qty * px, k = kind(exch, sym), bse = /^(BFO|BSE)/.test(exch || "");
    const [stt, txn, stamp] = k === "OPT" ? [0.0015, bse ? 0.000325 : 0.0003553, 0.00003]
      : k === "FUT" ? [0.0005, bse ? 0 : 0.0000183, 0.00002] : [0.00025, 0.0000307, 0.00003];
    const brok = k === "OPT" ? 20 : Math.min(20, v * 0.0003), sebi = v * 0.000001;
    return r2(brok + (side < 0 ? v * stt : v * stamp) + v * txn + sebi + 0.18 * (brok + v * txn + sebi));
  }
  // Money held for an opening trade. Bought options: the full premium. Sold options and futures: about 12% of the
  // contract value (a rough SPAN + exposure; hedges get no discount). Shares: full price bought, 20% sold (intraday).
  function margin(exch, sym, side, qty, px) {
    const k = kind(exch, sym);
    if (k === "OPT") {
      if (side > 0) return r2(qty * px);
      const s = String(sym).toUpperCase().replace(/\s/g, "");
      const m = /^[A-Z&-]+\d{2}(?:[1-9OND]\d{2}|[A-Z]{3})(\d+(?:\.\d+)?)(?:CE|PE)$/.exec(s);
      return r2(qty * ((m ? +m[1] : px * 100) * 0.12 + px));
    }
    return r2(qty * px * (k === "FUT" ? 0.12 : side > 0 ? 1 : 0.2));
  }

  function positions(log) { // token → { token, sym, exch, side, qty, lots, lot, avg, held, booked, chg }
    const m = {};
    for (const r of log) {
      const p = (m[r.token] ||= { token: r.token, sym: r.sym, exch: r.exch || "", side: 0, qty: 0, lots: 0, lot: 0, val: 0, held: 0, booked: 0, chg: 0 });
      p.chg += r.outAt == null ? r.inChg || 0 : r.chg || 0;
      if (r.outAt != null) { p.booked += r.pl || 0; continue; }
      p.side = sideOf(r); p.qty += r.qty; p.lots = +(p.lots + r.lots).toFixed(4); p.val += r.qty * r.inPrice;
      p.lot = r.lot || r.qty / r.lots;
      p.held += margin(p.exch, r.sym, p.side, r.qty, r.inPrice);
    }
    for (const p of Object.values(m)) p.avg = p.qty ? p.val / p.qty : 0;
    return m;
  }
  const openPl = (p, px) => (px - p.avg) * p.qty * p.side;

  // One fill: closes the other side first (oldest row first), then opens the rest. Returns { closed, pl, opened, cash }:
  // cash = what the fill changes in the money (booked profit / loss less this fill's charges).
  function fill(log, o, px, at, spot, why) {
    let left = o.lots, pl = 0, closed = 0;
    const all = charges(o.exch, o.sym, o.side, o.lots * o.lot, px), per = all / o.lots;
    for (const r of [...log]) {
      if (left <= 0) break;
      if (r.token !== o.token || r.outAt != null || sideOf(r) === o.side) continue;
      const lot = r.lot || r.qty / r.lots, take = Math.min(left, r.lots);
      if (take < r.lots) { // part of the row stays open as its own row
        const f = take / r.lots, rest = { ...r, lots: +(r.lots - take).toFixed(4), inChg: (r.inChg || 0) * (1 - f) };
        rest.qty = Math.round(rest.lots * lot);
        r.lots = take; r.qty = Math.round(take * lot); r.inChg = (r.inChg || 0) * f;
        log.splice(log.indexOf(r) + 1, 0, rest);
      }
      Object.assign(r, { outAt: at, outSpot: spot ?? null, outPrice: px, pl: r2((px - r.inPrice) * r.qty * sideOf(r)), chg: r2((r.inChg || 0) + per * take), why: why || "" });
      pl += r.pl; closed += r.qty; left = +(left - take).toFixed(4);
    }
    if (left > 0) log.push({ token: o.token, sym: o.sym, exch: o.exch, side: o.side, lots: left, lot: o.lot, qty: Math.round(left * o.lot),
      inAt: at, inSpot: spot ?? null, inPrice: px, inChg: per * left });
    return { closed, pl: r2(pl), opened: left > 0 ? left : 0, cash: r2(pl - all) };
  }

  // Money an order still needs: only the part that opens something new
  function need(log, o, px) {
    const p = positions(log)[o.token], opp = p?.qty && p.side !== o.side ? p.lots : 0, lots = Math.max(0, o.lots - opp);
    return lots ? margin(o.exch, o.sym, o.side, Math.round(lots * o.lot), px) : 0;
  }
  function used(book, log) { // held for open positions + waiting orders
    let n = 0;
    for (const p of Object.values(positions(log))) n += p.held;
    for (const o of book.orders) if (o.status === "open") n += need(log, o, o.px);
    return r2(n);
  }

  // Is the order fine at this price? "" = yes, else the reason in plain words
  function check(o, ltp) {
    const buy = o.side > 0, ref = o.type === "MKT" ? ltp : o.px;
    if (!(ltp > 0)) return "Price not seen yet.";
    if (o.type !== "MKT" && !(o.px > 0)) return o.type === "SL" ? "Type a trigger price." : "Type a limit price.";
    if (o.type === "SL" && (buy ? o.px <= ltp : o.px >= ltp)) return `${buy ? "Buy" : "Sell"} trigger must be ${buy ? "above" : "below"} the price now (${ltp.toFixed(2)}).`;
    return guardCheck(o.side, ref, o.sl, o.tgt);
  }
  function guardCheck(side, ref, sl, tgt) {
    const buy = side > 0;
    if (sl != null && (!(sl > 0) || (buy ? sl >= ref : sl <= ref))) return `Stop loss must be ${buy ? "below" : "above"} ${ref.toFixed(2)}.`;
    if (tgt != null && (!(tgt > 0) || (buy ? tgt <= ref : tgt >= ref))) return `Target must be ${buy ? "above" : "below"} ${ref.toFixed(2)}.`;
    return "";
  }
  const hits = (o, ltp) => (o.type === "LMT" ? (o.side > 0 ? ltp <= o.px : ltp >= o.px) : o.type === "SL" ? (o.side > 0 ? ltp >= o.px : ltp <= o.px) : true);

  function done(book, log, o, px, at, spot, why) { // fill an order and look after the position's stop loss / target
    const r = fill(log, o, px, at, spot, why), p = positions(log)[o.token];
    Object.assign(o, { status: "done", fillPx: px, fillAt: at });
    if (!p?.qty) delete book.guards[o.token];
    else if (r.opened) {
      if (r.closed) delete book.guards[o.token]; // turned round: the old levels were for the other side
      if (o.sl != null || o.tgt != null) {
        const g = book.guards[o.token] || {};
        book.guards[o.token] = { sl: o.sl ?? g.sl ?? null, tgt: o.tgt ?? g.tgt ?? null };
      }
    }
    return r;
  }
  function place(book, log, o, ltp, at, spot) { // the order goes in the book; filled at once if the price already allows it
    book.orders.push(o);
    if (!hits(o, ltp)) { o.status = "open"; return null; }
    return done(book, log, o, ltp, at, spot);
  }
  const exitOrder = (p, id, at) => ({ id, token: p.token, sym: p.sym, exch: p.exch, side: -p.side, lots: p.lots, lot: p.lot, type: "MKT", px: null, sl: null, tgt: null, at });

  // What the prices trigger now: waiting orders, then stop loss / target. price(token) → number or NaN.
  function due(book, log, price) {
    const pos = positions(log), out = [];
    for (const o of book.orders) if (o.status === "open" && price(o.token) > 0 && hits(o, price(o.token))) out.push({ order: o.id });
    for (const [tok, g] of Object.entries(book.guards)) {
      const p = pos[tok], px = price(+tok);
      if (!p?.qty || !(px > 0)) continue;
      if (g.sl != null && (px - g.sl) * p.side <= 0) out.push({ token: +tok, why: "Stop loss" });
      else if (g.tgt != null && (px - g.tgt) * p.side >= 0) out.push({ token: +tok, why: "Target" });
    }
    return out;
  }
  // Do them (again worked out here, on what is saved now). spot(token) → index level. Returns what happened, for the messages.
  function run(book, log, price, at, spot, newId) {
    const said = [];
    let cash = 0;
    for (const d of due(book, log, price)) {
      if (d.order) {
        const o = book.orders.find((x) => x.id === d.order);
        if (o.status !== "open") continue;
        const px = o.type === "LMT" ? o.px : price(o.token); // a waiting limit order gets its own price, a trigger the market's
        const r = done(book, log, o, px, at, spot(o));
        cash += r.cash; said.push({ sym: o.sym, side: o.side, px, qty: o.lots * o.lot, pl: r.closed ? r.pl : null, why: o.type === "LMT" ? "Limit order filled" : "Trigger hit" });
      } else {
        const p = positions(log)[d.token];
        if (!p?.qty) continue;
        const o = exitOrder(p, newId(), at), px = price(d.token);
        book.orders.push(o);
        const r = done(book, log, o, px, at, spot(o), d.why);
        cash += r.cash; said.push({ sym: p.sym, side: o.side, px, qty: p.qty, pl: r.pl, why: d.why });
      }
    }
    return { said, cash: r2(cash) };
  }
  return { START, kind, charges, margin, positions, openPl, fill, need, used, check, guardCheck, hits, place, done, exitOrder, due, run };
})();
if (typeof module !== "undefined") module.exports = PaperBook;
