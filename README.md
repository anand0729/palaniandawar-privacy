# PalaniAndawar

A floating OI panel on kite.zerodha.com, plus two small windows you open from its header:

- **OI** panel: strike-wise Call/Put Open Interest (Fyers), always as vertical bars.
- **AVG** button: opens the averaging calculator window (your Kite position, open orders and what-if buys).
- **Trend** button: opens the market trend window for the selected index (Fyers candles).
- **Chart** button (blue = on): draws the OI bars on the Kite index chart.

Each window has its own × to close and can be dragged by its title. Positions, open windows and the minimised state are remembered.

This replaces both *Kite OI Overlay* and *Kite Avg Calculator Overlay*. Remove those two from `chrome://extensions` so you don't get duplicate panels.

## One-time setup
1. Unzip this folder somewhere permanent. Don't move it later: the extension ID, and so the redirect URL, comes from it.
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
3. Click the extension icon → **Settings**. Copy the **Redirect URL** shown at the top.
   This is a new extension, so the URL differs from the old OI Overlay's. Update it in your Fyers app
   (https://myapi.fyers.in → your app → Redirect URL), or create a new app.
4. Enter the app's **App ID** and **Secret ID** in Settings → **Save**.

## Daily use
Open Kite and click **Login with Fyers** in the panel (or from the toolbar icon). You are logged out and the token is cleared at 3:36 pm on weekdays (a login made after that, or at the weekend, lasts until midnight).

## OI view
- Green = Put OI, red = Call OI. The blue dashed line is spot; the ATM strike is in yellow.
- Striped part = OI added, dashed outline = OI removed, over the window you pick (5 min … 3 hrs, since first fetch, vs previous day).
- Strike labels in green / red = highest Put OI (support) / highest Call OI (resistance); both are also named in the line above the chart.
- Hover a strike for its OI, OI change over the chosen window and LTP.
- The line above the chart names the biggest move (e.g. *Put writing 25850 +1.2L · Call unwinding 25900 −80K*) and a bias: ▲ bullish / ▼ bearish / ◆ neutral.
- The **i** button explains these words in a table and shows the total Put / Call OI change behind the bias.
- PCR and India VIX show ▲/▼ vs about 5 minutes ago (VIX comes with the OI call, so no extra Fyers calls). **±3** shows only the 3 strikes above and below ATM.
- Fyers is called only while the OI view is open on a visible Kite tab (default range ATM ±5).
- Drag the header to move; drag the right edge, bottom edge or corner to resize; double-click the corner to reset.
- The panel shows strikes as vertical bars. The **Chart** button (blue = on) also draws the OI bars on the Kite index chart (NIFTY 50, NIFTY BANK, …) at each strike's price: red = Call, green = Put, darker part = OI added. They stay while you use AVG or Trend. The legend shows *on chart ✓* or why it can't draw.
- The two-arrow button refreshes, ⏻ logs out (click twice), – minimises. After logout the panel shrinks to just **AVG** and the login icon; logging in opens it again.

## AVG view
- **Hold**: your actual quantity and average for the chart you're on, from Kite positions (or holdings). Refreshed every 5 s.
- **Ord**: your open orders for that instrument, in the same direction as the position.
- **#1, #2 …**: what-if buys. **@ LTP** adds a row at the current price. ⏸ leaves a row out of the calculation.
- Shows the new average, the amount invested and the P&L at LTP. 📌 keeps it on one instrument while you switch charts.
- Uses your logged-in Kite session; it doesn't need Fyers. While logged out of Fyers it is fully manual: no Hold or Ord rows, only what you type.

## Trend view
Built from Fyers candles for the index (1 / 3 / 5 / 15 / 30 / 60 min; 5 min by default). It calls Fyers only while the Trend view is open, and at most once per candle (every 5 min on 5-min candles). The refresh button fetches it right away.

Four votes, each ▲ or ▼:
1. **SuperTrend (10,3)**: price above or below the SuperTrend line
2. **EMA 9 vs 21**: fast EMA above or below the slow EMA
3. **+DI vs −DI**: DMI (14) direction
4. **Price vs day open**: last price vs the session's first open

Score +2 or more = **Bullish**, −2 or less = **Bearish**, otherwise **Sideways**.
Strength comes from ADX (14): below 20 weak, 20–30 moderate, above 30 strong. Hover a vote to see its values.

This is a rules-based summary of indicators, not trading advice.
