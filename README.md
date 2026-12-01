# PalaniAndawar

One floating panel on kite.zerodha.com with three views, switched from the header:

| Header button | View |
|---|---|
| (default) | **OI**: strike-wise Call/Put Open Interest (Fyers) |
| **AVG** | **Averaging calculator**: your Kite position, open orders and what-if buys |
| **Trend** | **Market trend** for the selected index (Fyers candles) |

Click an active button again to go back to the OI view. The panel remembers the last view, its position and whether it's minimised.

This replaces both *Kite OI Overlay* and *Kite Avg Calculator Overlay*. Remove those two from `chrome://extensions` so you don't get duplicate panels.

## One-time setup
1. Unzip this folder somewhere permanent. Don't move it later: the extension ID, and so the redirect URL, comes from it.
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
3. Click the extension icon → **Settings**. Copy the **Redirect URL** shown at the top.
   This is a new extension, so the URL differs from the old OI Overlay's. Update it in your Fyers app
   (https://myapi.fyers.in → your app → Redirect URL), or create a new app.
4. Enter the app's **App ID** and **Secret ID** in Settings → **Save**.

## Daily use
Open Kite and click **Login with Fyers** in the panel (or from the toolbar icon). Tokens expire every day.

## OI view
- Green = Put OI, red = Call OI. The blue dashed line is spot; the ATM strike is in yellow.
- Striped part = OI added, dashed outline = OI removed, over the window you pick (5 min … 3 hrs, since first fetch, vs previous day).
- **S** tag = strike with the highest Put OI (support), **R** = highest Call OI (resistance).
- The small numbers on the right of each strike are the Put (green) and Call (red) OI change over the chosen window.
- The line above the chart names the biggest move (e.g. *Put writing 25850 +1.2L · Call unwinding 25900 −80K*) and a bias: ▲ bullish / ▼ bearish / ◆ neutral.
- PCR shows ▲/▼ vs about 5 minutes ago. **±3** shows only the 3 strikes above and below ATM.
- Fyers is called only while the OI view is open on a visible Kite tab (default range ATM ±5).
- Drag the header to move; drag the right edge, bottom edge or corner to resize; double-click the corner to reset.
- **Horizontal** on an index chart (NIFTY 50, NIFTY BANK, …) also draws the OI bars on the Kite chart at each strike's price: red = Call, green = Put, darker part = OI added. The legend shows *on chart ✓* or why it can't draw.
- ⇄ switches between Horizontal and Vertical. ⟳ refreshes, ⏻ logs out (click twice), – minimises.

## AVG view
- **Hold**: your actual quantity and average for the chart you're on, from Kite positions (or holdings). Refreshed every 5 s.
- **Ord**: your open orders for that instrument, in the same direction as the position.
- **#1, #2 …**: what-if buys. **@ LTP** adds a row at the current price. ⏸ leaves a row out of the calculation.
- Shows the new average, the amount invested and the P&L at LTP. 📌 keeps it on one instrument while you switch charts.
- Uses your logged-in Kite session; it doesn't need Fyers.

## Trend view
Built from Fyers candles for the index (1 / 3 / 5 / 15 / 30 / 60 min; 5 min by default). It calls Fyers only while the Trend view is open, and at most once per candle (every 5 min on 5-min candles). ⟳ fetches it right away.

Four votes, each ▲ or ▼:
1. **SuperTrend (10,3)**: price above or below the SuperTrend line
2. **EMA 9 vs 21**: fast EMA above or below the slow EMA
3. **+DI vs −DI**: DMI (14) direction
4. **Price vs day open**: last price vs the session's first open

Score +2 or more = **Bullish**, −2 or less = **Bearish**, otherwise **Sideways**.
Strength comes from ADX (14): below 20 weak, 20–30 moderate, above 30 strong. Hover a vote to see its values.

This is a rules-based summary of indicators, not trading advice.
