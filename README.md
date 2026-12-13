# PalaniAndawar

A floating OI panel on kite.zerodha.com, plus two small windows you open from its header:

- **OI** panel: strike-wise Call/Put Open Interest (Fyers), always as vertical bars. "Last N mins" change is counted from saved points; after the laptop sleeps it starts again from the first point after waking (never from the morning).
- **AVG** button: opens the averaging calculator window (your Kite position and open orders, via your own Kite Connect app, plus rows you type).
- **Trend OI** button: opens the Trending OI window (how total Call / Put OI near the price changed through the day).
- **Signal** button: opens the Signal window (a likely direction and a strike to trade, from all the data above).
- **Chart** button (blue = on): draws the OI bars on the Kite index chart.

Each window has its own × to close and can be dragged by its title. Positions, open windows and the minimised state are remembered.

This replaces both *Kite OI Overlay* and *Kite Avg Calculator Overlay*. Remove those two from `chrome://extensions` so you don't get duplicate panels.

## One-time setup
1. Unzip this folder somewhere permanent. Don't move it later: the extension ID, and so the redirect URL, comes from it.
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
3. Click the extension icon → **Settings**. Copy the **Redirect URL** shown at the top.
   This is a new extension, so the URL differs from the old OI Overlay's. Update it in your Fyers app
   (https://myapi.fyers.in → your app → Redirect URL), or create a new app.
4. Enter the app's **App ID** and **Secret ID** in Settings → **Save**. The first Save asks you to choose a password; Settings asks for it every time it is opened, and again when you come back to its tab.
   **Sync:** with Chrome sync on (same Google account), Settings sync to your other computers. The App ID, keys and secrets are scrambled with your settings password first, so Google never sees them plain. On another computer, install the extension, open Settings and type the password once. Login tokens don't sync: log in on each computer.
   Forgot it? **Forgot password?** logs you out and erases the App ID and Secret ID, so you can start fresh. The password hides the page only; the values are not encrypted.
   Or type them once in `my-config.json` in this folder: it fills blank settings whenever the extension is added or reloaded. It holds your Secret, so never put it in the Chrome Web Store zip or share it.
5. For AVG (optional): create a free **Personal** app at https://developers.kite.trade, paste the same Redirect URL into it, and enter its **API key** and **API secret** under *Kite Connect* in Settings → **Save**.
   To update the extension, click the reload arrow in `chrome://extensions`; **Remove** deletes all saved settings.

## Daily use
Open Kite and click **Login with Fyers** in the panel. The toolbar icon opens a small menu: **Settings**, the **Paper trade** on / off toggle and, while it is on, **Report**. You are logged out and the token is cleared at 3:36 pm on weekdays (a login made after that, or at the weekend, lasts until midnight).

## OI view
- Green = Put OI, red = Call OI. The blue dashed line is spot; the ATM strike is in yellow.
- Striped part = OI added, dashed outline = OI removed, over the window you pick (3 min … 1 hr, default 3 min, or full day = vs the previous day's close).
- Strike labels in green / red = highest Put OI (support) / highest Call OI (resistance); both are also named in the line above the chart.
- **MP** (purple) = max pain: the strike where option buyers together would lose the most if expiry closed there, worked out from ATM ± 20 strikes of the same Fyers call (no extra call). Shown in the line above the chart, as a purple strike label, and (with **Chart** on) as a dotted purple line on the Kite index chart. A hint, not a rule.
- Click a strike to open that option in the selected Kite chart (split layouts too): left half of the bars = Put, right half = Call. Click the strike number to choose PE or CE.
- The same option is also added to the Kite watchlist page on screen (top left), using Kite's own search box and Add button. Nothing is deleted from the watchlist; if it's already there, nothing changes.
- The line above the chart names the biggest move (e.g. *Put writing 25850 +1.2L · Call unwinding 25900 −80K*) and a bias: ▲ bullish / ▼ bearish / ◆ neutral.
- **Scalp: 25650 CE · 25700 PE** (market hours, next to S / R): the easiest Call and Put to get in and out of. Picked from options that move 0.35–0.65 per index point, with at least a quarter of the busiest strike's volume and a buy-sell gap of 2% or less; the winner needs the smallest index move to cover its gap. Hover for the numbers. It does not say which one to buy, and is as old as the last refresh. Same Fyers call as OI.
- The **i** button explains these words in a table and shows the total Put / Call OI change behind the bias.
- PCR and India VIX show ▲/▼ vs about 5 minutes ago (VIX comes with the OI call, so no extra Fyers calls). **±3** shows only the 3 strikes above and below ATM.
- **Prev Day** and **15 Min** buttons (blue = on): draw the previous day's high/low, and today's first 15 minutes' high/low (after 9:31), on the Kite index chart. Normally two Fyers calls a day per index.
- **Volume** button (blue = on, off by default): the index has no volume of its own, so this draws its current-month futures volume (e.g. NIFTY DEC FUT) at the bottom of the Kite index chart, one bar under each candle. Past candles: one Fyers history call when the chart opens or its timeframe changes. The candle being formed updates live from Fyers' data stream (WebSocket), which doesn't use the per-minute API limit. Works on minute and day charts. A blue **Volume MA** line (average of the last 20 candles' volume, like Kite's Volume MA) is drawn over the bars, worked out from the same candles, so no extra Fyers call.
- **Sound alerts** (support / resistance; on by default, switch it off in Settings → Panel, applies at once): a sound (choose it and its seconds in Settings, ▶ plays it) and a message when price reaches support / resistance (highest Put / Call OI strike, within 0.03%). Works in market hours, while logged in and the Kite tab is visible. Click once anywhere on the Kite page after loading it, as Chrome blocks sound until then. With the index chart selected the price is live; otherwise it is as old as the last OI refresh.
- **15-min breakout alert** (switch in Settings → Panel, on by default, applies at once): the same sound and message when the index price goes above the first 15 minutes' high with OI ▲ bullish (look for CE), or below its low with OI ▼ bearish (look for PE). Once per side a day, from 9:31, market hours, while logged in and the Kite tab is visible. Uses the 15 Min high / low (fetched even with that line off). A hint, not trading advice.
- **EMA 9 cross alert** (switch in Settings → Panel, on by default, applies at once): the same sound and a message when a closed candle of the selected Kite chart crosses EMA 9, its body going from one side of the line to the other (a wick or a touch doesn't count), and only when OI agrees: on the index chart an up cross needs ▲ bullish and a down cross ▼ bearish (the bias in the line above the panel's chart, over the window you pick); on a PE chart it's the other way round. ◆ neutral, or no OI yet → no alert. Charts other than NIFTY / BANKNIFTY / SENSEX have no OI, so they ring on every cross. Minute charts (1, 3, 5 min …), market hours, while logged in and the Kite tab is visible. The candles are read from the Kite chart itself, so it uses no Fyers or Kite API call. It rings when the candle closes, so a few seconds after the cross; a cross seen as the page loads doesn't ring.
- Every alert shows a small card at the top centre: what happened in bold and a grey **Why** line (e.g. *highest Put OI 69.24L at 25800*, or the candle's open / close vs EMA 9). × or 10 s closes it.
- **Paper trade** box (off by default: switch it on with the **Paper trade** toggle under Settings in the toolbar icon's menu; then bottom-left on any Kite chart page, drag ⋮⋮ to move): type lots, click **Buy** (or press Enter). Practice only, no real order. It buys at the selected chart's last price (from the tab title); more buys average. Shows lots, average and live profit / loss in ₹ (and points), green or red. **Exit** books it ("Booked today"). Lots: whole lots, 1 to 1000; the lot size shows next to the box (×65). It comes from Kite's instrument list (read on the first Buy of an option or future, after Kite login), else NIFTY / BANKNIFTY / SENSEX options and futures use the lot last seen in Kite's list (65 / 30 / 20 until then); index charts the same, shares 1. Stock options need Kite login; commodity / currency aren't offered. Kept per instrument for the day; one Kite tab saves at a time, so two windows can't overwrite each other. While the toggle is on, a **Report** button under it opens the trade log page: one row per Buy with entry time, NIFTY / BANKNIFTY / SENSEX spot and price, the same at exit, points and P&L, a day filter and totals. **Download PDF** saves it as a PDF (made in the page). **Clear** asks for your Settings password, then deletes the whole log and any open paper position. Spot and price are read only at the click, so nothing extra runs while you trade. The log is kept one list per day, so a click saves only today's. A trade from an earlier day that was never exited shows *not exited*. A password set on another computer works too (from Chrome sync).
- Fyers is called on a visible Kite tab while logged in (default range ATM ±5), even with the panel minimised, because the alerts need fresh OI. On a market holiday (price and OI frozen for 10 minutes after 9:20) it stops calling Fyers for the day; a manual refresh that shows the price moving undoes this. In market hours it is also called once a minute in the background for Trending OI (skipped when a Kite tab already fetched in the last minute).
- Drag the header to move; drag the right edge, bottom edge or corner to resize; double-click the corner to reset.
- The panel shows strikes as vertical bars. The **Chart** button (blue = on) also draws the OI bars on the Kite index chart (NIFTY 50, NIFTY BANK, …) at each strike's price: red = Call, green = Put, darker part = OI added. They stay while you use AVG. The legend shows *on chart ✓* or why it can't draw.
- The two-arrow button refreshes, ⏻ logs out (click twice), – minimises and □ brings it back. After logout the panel shrinks to just **AVG** and the login icon; logging in opens it again.

## Trend OI view
- One row per chosen interval (3, 5, 15, 30 or 60 min, counted from 9:15), newest on top: time, spot, total Call OI change and Put OI change vs yesterday's close over 15 strikes (ATM ± 7), **Diff** = Put − Call, **Diff %** = Diff ÷ the bigger side, **Strength** dots, **PCR** (Put OI ÷ Call OI over the same strikes) and a signal: ▲ Bullish (Put writing leads), ▼ Bearish (Call writing leads), ◆ Sideways (Diff % under 30).
- Strength: under 30% weak (grey), 30–40% medium, 40%+ strong (2+ dots, row tinted green or red). A yellow row with ⇄ means the Call and Put lines crossed since the previous row.
- A line chart on top: Call OI change (red) and Put OI change (green) through the day, to spot crossovers.
- It saves one point from each OI refresh in market hours, kept for the day per index and expiry. With no Kite tab open, the background fetches once a minute while you're logged in and Chrome is running, so log in once in the morning and it fills all day. It records the index selected last; gaps mean Chrome was closed or you were logged out.
- Drag the bottom-right corner to change its width and height. A hint, not trading advice.

## Signal view
- Adds up six readings the panel already has (no extra Fyers call): **OI now** (the ▲/◆/▼ bias over the window you pick), **Trend OI** (whole day; strong counts 2), **PCR** (1.2+ ▲, 0.8 or less ▼; very high 1.6+ or very low under 0.5 counts 0, as it often turns), **15 Min** and **Prev Day** (price above the high ▲, below the low ▼), **Max pain** (counts only on expiry day, toward the max pain strike).
- With Prev Day, 15 Min and the 15-min alert all off, those two readings are shown as *off* (no Fyers call is made just for them) and the score is out of what can count.
- Total +3 or more = ▲ Bullish, −3 or less = ▼ Bearish, else ◆ Sideways (wait). The bar shows where the score sits between −7 and +7.
- On ▲ / ▼ it names a strike: the Scalp pick of that side (CE for ▲, PE for ▼), else ATM, with its last price, a target (highest Call OI for CE, highest Put OI for PE) and an exit level (nearest of support / resistance and the 15-min low / high).
- Hover a row for why it counts. A yellow line warns when VIX is rising fast. Updates with each OI refresh. Stays open, where you left it, until you click ×. A hint, not trading advice: always use a stop loss.

## AVG view
- **Kite login** (bottom of the window): logs in with your own Kite Connect app (Settings). Lasts until midnight; **Kite logout** ends it. When you click **AVG** to open it, it first tries this login by itself in a hidden window (works only if Kite lets it through without asking, e.g. you're already logged in on Kite's website); not tried again that day after **Kite logout**. Kite's own website stays logged in either way.
- **Hold** (blue row): your actual quantity and average for the chart you're on, from Kite positions (or holdings). **Ord** (amber rows): your open orders for it, in the same direction; each starts paused, click ▶ to count it.
- Kite is asked (positions, holdings, orders: read-only, never places orders) every 5 s only while the window is open, the Kite tab is visible and you're logged in to Kite Connect.
- **Lots** and **Qty** boxes side by side: type either one and the other fills in (Qty = Lots × lot size). The lot size comes from Kite's instrument list, once a day per index, after Kite login; until then the Lots box is off.
- White rows: rows you type (qty and price). Without Kite login, only these count. ⏸ leaves a row out of the calculation.
- Shows the qty, the amount invested and the new average (no P&L, no LTP). Everything comes from the Kite Connect API; nothing is read from the screen.
- It follows the chart you're on and starts with empty rows for a new instrument. 📌 keeps it on one instrument while you switch charts (bright 📌 = on); while pinned to another instrument, the bottom line says so — click 📌 again to follow the chart.
