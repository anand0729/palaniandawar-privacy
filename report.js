// Paper trade report: the log the Kite page writes on each paper Buy / Exit (chrome.storage.local "paperLog:YYYY-MM-DD",
// one list per day, the days listed in "paperDays").
// Shown only while Paper trade is switched on. Download PDF builds the file here in the page (no library, nothing sent).
const $ = (id) => document.getElementById(id);
const TZ = "Asia/Kolkata";
const dayOf = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
const timeOf = (t) => (t == null ? "" : new Date(t).toLocaleTimeString("en-GB", { timeZone: TZ, hour12: false }));
const num = (n, d = 2) => (n == null || !isFinite(n) ? "" : n.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }));
const signed = (n) => (n == null || !isFinite(n) ? "" : (n >= 0 ? "+" : "−") + num(Math.abs(n)));

let log = [], on = false;

function shown() { // rows for the chosen day, oldest first
  const d = $("day").value;
  return log.filter((r) => d === "all" || dayOf(r.inAt) === d).sort((a, b) => a.inAt - b.inAt);
}
const dir = (r) => (r.side === -1 ? -1 : 1); // -1 = sold first; rows saved before 3.34 have no side: bought
const sideWord = (r) => (dir(r) < 0 ? "Sell" : "Buy");
function totals(rows) {
  const closed = rows.filter((r) => r.outAt != null), pl = closed.reduce((s, r) => s + r.pl, 0);
  const chg = rows.reduce((s, r) => s + (r.outAt == null ? r.inChg || 0 : r.chg || 0), 0);
  return { chg, n: rows.length, closed: closed.length, open: rows.length - closed.length,
    wins: closed.filter((r) => r.pl > 0).length, losses: closed.filter((r) => r.pl < 0).length, pl };
}
function fillDays() {
  const keep = $("day").value || dayOf(Date.now());
  const days = [...new Set(log.map((r) => dayOf(r.inAt)))].sort().reverse();
  $("day").innerHTML = `<option value="all">All days</option>` + days.map((d) => `<option>${d}</option>`).join("");
  $("day").value = keep === "all" || days.includes(keep) ? keep : days[0] || "all";
}
function render() {
  $("off").hidden = on; $("on").hidden = !on;
  if (!on) return;
  const rows = shown(), t = totals(rows);
  $("rows").innerHTML = rows.map((r, i) => {
    const open = r.outAt == null, pts = open ? null : (r.outPrice - r.inPrice) * dir(r), c = open ? "" : r.pl >= 0 ? "g" : "r";
    const word = dayOf(r.inAt) === dayOf(Date.now()) ? "open" : "not exited"; // an earlier day's open trade can't be exited any more
    const cell = (v) => (open ? `<td class="o">${word}</td>` : `<td>${v}</td>`);
    return `<tr><td>${i + 1}</td><td>${dayOf(r.inAt)}</td><td>${esc(r.sym)}</td><td>${sideWord(r)}</td><td>${r.lots}</td><td>${r.qty}</td>
      <td>${timeOf(r.inAt)}</td><td>${num(r.inSpot)}</td><td>${num(r.inPrice)}</td>
      ${cell(timeOf(r.outAt))}${cell(num(r.outSpot))}${cell(num(r.outPrice))}
      <td class="${c}">${signed(pts)}</td><td class="${c}">${signed(r.pl)}</td><td>${num(open ? r.inChg : r.chg)}</td></tr>`;
  }).join("");
  $("none").hidden = rows.length > 0;
  $("pdf").disabled = !rows.length;
  $("sum").innerHTML = `<div>Trades<b>${t.n}</b></div><div>Closed<b>${t.closed}</b></div><div>Open<b>${t.open}</b></div>
    <div>Wins<b>${t.wins}</b></div><div>Losses<b>${t.losses}</b></div>
    <div>P&amp;L<b class="${t.pl >= 0 ? "g" : "r"}">${t.closed ? "₹" + signed(t.pl) : "—"}</b></div>
    <div>Charges ≈<b>₹${num(t.chg)}</b></div><div>Net P&amp;L<b class="${t.pl - t.chg >= 0 ? "g" : "r"}">${t.closed ? "₹" + signed(t.pl - t.chg) : "—"}</b></div>`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function load() {
  try {
    const v = await chrome.storage.local.get(["paperDays", "paperOn", "paperLog"]);
    const days = Array.isArray(v.paperDays) ? v.paperDays : [];
    const lists = days.length ? await chrome.storage.local.get(days.map((d) => "paperLog:" + d)) : {};
    log = [...Object.values(lists).flat(), ...(Array.isArray(v.paperLog) ? v.paperLog : [])]; // + a 3.9.0 list not yet moved
    on = v.paperOn === true;
  } catch (e) { log = []; }
  fillDays(); render();
}
let loadTimer = null;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !Object.keys(ch).some((k) => k === "paperOn" || k === "paperDays" || k === "paperLog" || k.startsWith("paperLog:"))) return;
  clearTimeout(loadTimer); loadTimer = setTimeout(load, 150); // one reload for a burst of changes
});
$("day").onchange = render;

// Clear needs the Settings password (same salted hash Settings checks; the password itself is never stored)
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hash(pw, salt, iter) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: iter }, key, 256));
}
const pwClose = () => { $("pwBox").hidden = true; $("pw").value = ""; $("pwErr").textContent = ""; };
// The password hash Settings keeps; on a computer where Settings wasn't opened yet it is only in Chrome sync.
async function getLock() {
  const { settingsLock: l } = await chrome.storage.local.get("settingsLock");
  if (l?.hash) return l;
  try { return (await chrome.storage.sync.get("settingsLock")).settingsLock || null; } catch (e) { return null; }
}
$("clear").onclick = async () => {
  const lock = await getLock();
  $("pwBox").hidden = false; $("pwErr").textContent = "";
  $("pw").disabled = $("pwGo").disabled = !lock?.hash;
  if (!lock?.hash) return void ($("pwErr").textContent = "No Settings password yet: set one in Settings first.");
  $("pw").focus();
};
$("pwNo").onclick = pwClose;
$("pwBox").onsubmit = async (e) => {
  e.preventDefault();
  const lock = await getLock();
  if (!lock?.hash) return;
  $("pwGo").disabled = true; $("pwErr").textContent = "Checking…";
  try {
    if ((await hash($("pw").value, lock.salt, lock.iter)) !== lock.hash) { $("pw").value = ""; $("pwErr").textContent = "Wrong password."; $("pw").focus(); return; }
    await clearAll();
    pwClose();
  } catch (e) {
    $("pwErr").textContent = "Could not clear: " + (e?.message || e);
  } finally { $("pwGo").disabled = false; }
};
// Delete every paper trade: all day lists and any open paper position on Kite. "paperClearedAt" makes a Kite tab
// that was saving a click at that very moment drop the old trades instead of writing them back; a second pass a
// moment later removes anything that still slipped through.
async function clearAll() {
  const cut = Date.now();
  const wipe = async () => {
    const { paperDays = [] } = await chrome.storage.local.get("paperDays");
    const keys = ["paperLog", "paperDays", ...paperDays.map((d) => "paperLog:" + d)];
    const v = await chrome.storage.local.get([...keys, "paperBook", "paperCash"]);
    const keep = {}, days = [];
    for (const d of paperDays) {
      const rows = (v["paperLog:" + d] || []).filter((r) => r.inAt > cut);
      if (rows.length) { keep["paperLog:" + d] = rows; days.push(d); }
    }
    await chrome.storage.local.remove(keys.filter((k) => !(k in keep)));
    await chrome.storage.local.set({ ...keep, paperDays: days,
      ...(v.paperBook ? { paperBook: { ...v.paperBook, orders: (v.paperBook.orders || []).filter((o) => o.at > cut), guards: {} } } : {}),
      ...(v.paperCash && !((v.paperCash.at || 0) > cut) ? { paperCash: { ...v.paperCash, cash: v.paperCash.start, at: cut } } : {}) });
  };
  await chrome.storage.local.set({ paperClearedAt: cut });
  await wipe();
  await new Promise((ok) => setTimeout(ok, 1500));
  await wipe();
}

// ---- PDF: A4 landscape, built by hand (built-in Helvetica, so plain ASCII text) ----
const ascii = (s) => String(s).replace(/₹/g, "Rs ").replace(/−/g, "-").replace(/[^\x20-\x7e]/g, "");
const pdfText = (s) => ascii(s).replace(/[\\()]/g, "\\$&");
const W = { " ": 278, ".": 278, ",": 278, ":": 278, "-": 333, "+": 584, "(": 333, ")": 333, "/": 278, "#": 556 };
const width = (s, size) => [...ascii(s)].reduce((w, c) => w + (W[c] || (/[0-9]/.test(c) ? 556 : /[A-Z]/.test(c) ? 667 : 556)), 0) * size / 1000;

function buildPdf(rows, title, sub) {
  const PW = 842, PH = 595, M = 30, RH = 14, FS = 7.5;
  // [label, width, right-aligned]
  const cols = [["#", 22, 1], ["Date", 56, 0], ["Instrument", 112, 0], ["Side", 28, 0], ["Lots", 30, 1], ["Qty", 38, 1],
    ["Entry time", 52, 1], ["Entry spot", 62, 1], ["Entry price", 58, 1],
    ["Exit time", 52, 1], ["Exit spot", 62, 1], ["Exit price", 58, 1], ["Points", 52, 1], ["P&L (Rs)", 66, 1], ["Charges", 48, 1]];
  const scale = (PW - 2 * M) / cols.reduce((s, c) => s + c[1], 0);
  cols.forEach((c) => (c[1] *= scale));
  const data = rows.map((r, i) => {
    const open = r.outAt == null, pts = open ? null : (r.outPrice - r.inPrice) * dir(r);
    return { pl: open ? null : r.pl, cells: [i + 1, dayOf(r.inAt), r.sym, sideWord(r), r.lots, r.qty, timeOf(r.inAt), num(r.inSpot), num(r.inPrice),
      open ? (dayOf(r.inAt) === dayOf(Date.now()) ? "open" : "not exited") : timeOf(r.outAt), open ? "" : num(r.outSpot), open ? "" : num(r.outPrice), signed(pts), signed(r.pl), num(open ? r.inChg : r.chg)].map(String) };
  });
  const pages = [];
  let i = 0;
  do {
    const ops = [];
    const text = (x, y, s, size, bold, rgb = "0 0 0") => ops.push(`${rgb} rg BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(s)}) Tj ET`);
    let y = PH - M;
    if (!pages.length) {
      text(M, y - 12, title, 14, true); text(M, y - 28, sub, 9, false, "0.35 0.38 0.45"); y -= 44;
    }
    const row = (cells, bold, fill, rgbOf) => {
      if (fill) ops.push(`${fill} rg ${M} ${(y - RH).toFixed(2)} ${PW - 2 * M} ${RH} re f`);
      let x = M;
      cells.forEach((s, k) => {
        const [, w, right] = cols[k], tx = right ? x + w - 4 - width(s, FS) : x + 4;
        text(tx, y - RH + 4, s, FS, bold, rgbOf ? rgbOf(k) : "0 0 0");
        x += w;
      });
      y -= RH;
    };
    row(cols.map((c) => c[0]), true, "0.88 0.91 0.95");
    while (i < data.length && y - RH > M + 14) {
      const d = data[i], c = d.pl == null ? null : d.pl >= 0 ? "0.10 0.50 0.29" : "0.75 0.22 0.17";
      row(d.cells, false, i % 2 ? "0.96 0.97 0.98" : null, (k) => ((k === 12 || k === 13) && c ? c : k === 9 && d.pl == null ? "0.45 0.45 0.45" : "0 0 0"));
      i++;
    }
    pages.push(ops);
  } while (i < data.length);
  pages.forEach((ops, n) => ops.push(`0.45 0.45 0.45 rg BT /F1 7 Tf ${M} 16 Td (${pdfText(`PalaniAndawar paper trade report - practice only, no real orders - page ${n + 1} of ${pages.length}`)}) Tj ET`));

  // objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then page + content per page
  const objs = [];
  const kids = pages.map((_, n) => `${5 + n * 2} 0 R`).join(" ");
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  pages.forEach((ops, n) => {
    const stream = ops.join("\n");
    objs[5 + n * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + n * 2} 0 R >>`;
    objs[6 + n * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const at = [];
  for (let k = 1; k < objs.length; k++) { at[k] = out.length; out += `${k} 0 obj\n${objs[k]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + at.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return out;
}

$("pdf").onclick = () => {
  const rows = shown();
  if (!rows.length) return;
  const d = $("day").value, t = totals(rows);
  const sub = `${d === "all" ? "All days" : d} - ${t.n} trades, ${t.closed} closed, ${t.open} open, ${t.wins} wins, ${t.losses} losses - P&L ${t.closed ? "Rs " + signed(t.pl) : "-"}, charges about Rs ${num(t.chg)}, net ${t.closed ? "Rs " + signed(t.pl - t.chg) : "-"}`;
  const pdf = buildPdf(rows, "PalaniAndawar - Paper trade report", sub);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
  a.download = `paper-trades-${d === "all" ? "all" : d}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

load();
