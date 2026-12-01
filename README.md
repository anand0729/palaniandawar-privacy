# Kite OI Overlay (Fyers data)

Shows a floating strike-wise Call/Put OI panel on kite.zerodha.com during market hours (Mon–Fri, 9:15–15:30 IST).

## One-time setup
1. Unzip this folder somewhere permanent (don't move it later: the extension ID, and so the redirect URL, comes from it).
2. Chrome → `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → pick the folder.
3. Click the extension icon → **Settings**. Copy the **Redirect URL** shown at the top
   (looks like `https://<extension-id>.chromiumapp.org/`).
4. Go to https://myapi.fyers.in → Dashboard → **Create App**:
   - Redirect URL: paste the URL from step 3
   - Permissions: market data is enough
5. Copy the app's **App ID** and **Secret ID** into Settings → **Save**.

## Daily use
- Open Kite. The panel says "Today's Fyers login needed" → click **Login with Fyers**
  (or use the toolbar icon). Log in on Fyers' own page (client ID, OTP, PIN).
- After that it auto-refreshes (default every 1 min; 30s–5 min in Settings) until 15:30. The panel shows "next 42s". Tokens expire daily, so you log in again the next morning.

## Panel
- Green = Put OI, red = Call OI, one row per strike. The blue dashed line is spot, and the ATM strike is in yellow.
- Striped part = OI added; dashed outline = OI removed, over the window you pick:
  - **Last 5/10/15/30 mins, 1/2/3 hrs**: like Sensibull's buttons (needs the extension to have been fetching for that long)
  - **Since first fetch today**: change since your morning login
  - **vs previous day**: change from yesterday's close (reported by Fyers)
- ⇄ switches Horizontal / Vertical view. Opacity is in Settings. ⏻ logs out (click twice).
- Hover a row for exact numbers and LTPs. Drag the header to move the panel; ⟳ refreshes; – minimises.
- The index is picked automatically from the Kite chart URL (NIFTY / BANKNIFTY / FINNIFTY / MIDCPNIFTY / SENSEX).
  Choosing one by hand switches auto-pick off (turn it back on in Settings).
