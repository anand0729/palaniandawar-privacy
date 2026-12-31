# Privacy Policy -- PalaniAndawar

**Last updated:** December 31, 2026

## 1. About this extension

PalaniAndawar is a private Chrome extension built and used only by its
developer, for the developer's own trading. It is not offered to the
public, and it is published privately so that only the developer can
install it. On the Zerodha Kite website it shows a floating options Open
Interest panel, optional Open Interest bars (with the added or removed
Open Interest marked on them), price lines and futures
volume bars and a VWAP line drawn on the Kite index chart, sound alerts (including price alerts the user sets and loss warnings), and a small share-averaging calculator
window.

The extension is an independent utility. It is not affiliated with,
endorsed by, or officially connected to Zerodha or Fyers.

## 2. Information the extension accesses

To provide its functionality, the extension may access:

From the open Zerodha Kite page, read inside the browser only:

-   The address of the Kite page, to know which index or instrument
    chart is open
-   The index price shown in the Kite tab's title, used only for the
    support and resistance price alerts
-   The visible price range and on-screen position of the Kite chart,
    read only to line up the Open Interest bars and price lines with the
    chart's price levels
-   When Volume, VWAP (both on unless switched off in the settings page) or the gap alert is on, the chart's timeframe,
    its visible time range and the on-screen position of each visible
    candle, read only to draw one volume bar under each candle, to draw
    the VWAP line and to place the gap boxes
-   When the gap alert is on, the open, high, low and close prices of the
    candles of the Kite index chart on screen (the latest session, or the
    last 30 day candles), read about once a second only to find the gaps
    and draw the gap boxes exactly where the chart shows them; the
    candles are not stored or sent anywhere. For each gap found live, only
    the gap itself (see section 4) is saved in the browser for the day
From Zerodha's official Kite Connect API (using the user's own Kite
Connect app and login, not the Kite website's session):

-   The Kite Connect API key and API secret that the user enters in the
    extension's settings
-   The daily Kite Connect access token returned after the user logs in
    on the official Kite login page
-   Positions, holdings and open orders, for the instrument shown in the
    averaging calculator (quantities, average prices, last prices and
    order details)
-   For the loss warnings (on unless switched off in the settings page):
    all of the user's positions of the day (instrument, product,
    quantity, average price, last price, and the values needed to work
    out the day's profit or loss). Holdings and orders are not read for
    this
-   The equity segment's available cash and used margin (the same figures
    as Kite's Funds page), shown at the top of the averaging calculator
    window and not stored
-   Kite's list of tradable instruments, used only to find the lot size
    of the instrument shown in the averaging calculator; the lot sizes of
    that index's contracts are kept in the browser until the end of the day

For the averaging calculator, positions, holdings and open orders are read only while its
window is open on a visible Kite tab and the user is logged
in to Kite Connect in the extension, about every 5 seconds. For the loss
warnings, positions are read about every 5 seconds in market hours while
a Kite tab is open (it can be in the background) and the user is logged
in to Kite Connect in the extension; they are kept in memory only. Available cash and used margin are read the same way, at the same times. Nothing is
ever placed, changed or cancelled. Without a Kite Connect login, the
calculator uses only what the user types. The extension does not read market depth or Kite's
Technicals.

When the user clicks a strike in the panel, the extension works out
Kite's symbol and identification number for that option from the Fyers
data, and asks the Kite page to open its chart, as Kite does when the user
picks an instrument. The Kite page then loads that chart from Zerodha.
It also types that option's name into Kite's search box on the page, so
the user can add it to the watchlist with Kite's own + button if they
wish; the extension never presses that button. This places no orders.
The extension does not read or change the Kite watchlist, and does not
read the chart's price candles.

From Fyers (using the user's own Fyers API app and login):

-   The Fyers App ID and Secret ID that the user enters in the
    extension's settings
-   The daily Fyers access token returned after the user logs in on the
    official Fyers login page
-   Index option chain data (Open Interest, prices, best buy and sell
    prices, volume, and Greeks such as delta), including each option's
    symbol and identification number, and the India VIX value that comes
    with it
-   Index price candles used to work out the price lines and, when
    needed, the price gap between the futures and the index for the VWAP
    line
-   When Volume or VWAP is on: the name and Fyers identification number
    of the index's current-month futures contract, its past price and
    volume candles, and its live price and day's traded volume, and the
    index's live price, from the Fyers live data stream (a WebSocket connection to Fyers' own data
    server, logged in with a key contained in the daily Fyers access
    token)
-   When the gap alert is on (a switch in the settings page, off unless
    the user turns it on): the past price candles (time, open, high, low,
    close) of the index (NIFTY, BANKNIFTY, SENSEX, FINNIFTY or
    MIDCPNIFTY) whose chart is open in Kite, at that chart's timeframe,
    fetched from the Fyers history API when the chart opens; its Fyers identification number (looked up once a day); and its
    live price from the Fyers live data stream (a WebSocket connection to
    Fyers' own data server, logged in with a key contained in the daily
    Fyers access token), used to build the new candles
-   When the scalp alert is on (a switch in the settings page, off unless
    the user turns it on), in market hours: the 1-minute price candles of
    the index shown in the panel and the 1-minute volume candles of its
    futures, fetched from the Fyers history API when it starts and then
    kept up to date from the Fyers live data stream; kept in memory only
-   While the support / resistance alert, the 15-min breakout alert or
    the Signal window is on, in market hours on a visible Kite tab: the
    index's live price, and while the Signal window is open, the live
    price of the option strike it names (identified by its Fyers number
    from the option chain already fetched), both from the Fyers live
    data stream; kept in memory only
-   While the user has price alerts of their own set (My alerts), in
    market hours while logged in to Fyers and a Kite tab is open (it can
    be in the background): the live price of each index those alerts are
    set on (NIFTY, BANKNIFTY or SENSEX), from the Fyers live data stream;
    kept in memory only

-   While paper trade is switched on, in market hours while logged in to
    Fyers and a Kite tab is open (it can be in the background): the live
    prices of the instruments with an open practice position or waiting
    practice order, and of the strikes shown in the paper trade window,
    from the Fyers live data stream; no extra API request is made

Volume, VWAP, the gap alert, the scalp alert, My alerts, paper trade and these live prices share one live
data stream: the extension never opens more than one connection to
Fyers' data server.

This information can include financial and authentication-related
information. Because the extension is used only by its developer, this
is the developer's own account information, used with their own consent.

## 3. How information is used

The extension uses the accessed information only to:

-   Show strike-wise Call/Put Open Interest and its change over time,
    in the panel and, when switched on, on the Kite index chart
-   Show the Put/Call ratio and India VIX, and their change over about 5
    minutes
-   Show how the total Call and Put Open Interest near the index price
    changed through the day (Trending OI), from the same option chain data
-   Work out the max pain strike (where option buyers together would
    lose the most if expiry closed there) from the same option chain data,
    and show it in the panel and on the Kite index chart
-   Calculate share quantities and average purchase prices from the
    user's Kite position and open orders and the numbers the user types
-   Open the chart of an option in the selected Kite chart, and type its
    name into Kite's search box, when the user clicks its strike in the
    panel
-   Show which Call and Put strikes look easiest to trade in and out of,
    from their buy-sell gap, volume and delta
-   Combine the data above (Open Interest change, Trending OI, Put/Call
    ratio, the 15-minute and previous day's high/low, max pain) into a
    likely direction and a suggested strike in the Signal window. This is
    worked out in the browser from data the extension already has, with
    the index price and the suggested strike's price kept up to date from
    the Fyers live data stream; no extra API request is made and nothing
    is sent anywhere
-   Draw the previous day's high/low and the first 15 minutes' high/low
    on the Kite index chart, when switched on
-   Play a sound and show a message when a new candle of the index
    chart in Kite opens above the previous candle's high or below its low by
    at least the points or percentage the user set, and draw a box on that chart
    over each such gap until the price comes back to that high or low
    (gap alert, off unless the user switches it on). The candles are
    read from the Kite chart on screen (kept in memory only); the Fyers
    candles above are used only if the chart can't give them. A gap seen
    live keeps its box for the day, in amber, even if Kite later corrects
    its candles and no longer shows it
-   Play a sound and show a message when the index price goes above the
    first 15 minutes' high (or below its low) and the Open Interest bias
    agrees, once per side a day (15-min breakout alert, a switch in the
    settings page). It uses the same first-15-minutes high/low, fetched
    from Fyers even when the line is not drawn, and the live index price
    from the Fyers live data stream
-   Play a sound and show a message when the index price goes past the
    last 5 one-minute candles' high or low with high futures volume and
    the Open Interest bias agrees, naming an option strike and an exit
    level (scalp alert, off unless the user switches it on); it never
    places an order
-   Draw the index's futures volume along the bottom of the Kite index
    chart, one bar under each candle, updated live during market hours,
    (on unless the user switches Volume off in the settings page)
-   Draw the day's VWAP (volume weighted average price) as a line on the
    Kite index chart (on unless the user switches VWAP off in the settings
    page). It is worked out in the browser from the same futures
    candles, moved by the price gap between the futures and the index
-   Play a sound and show a message when the index price reaches a support
    or resistance level, using the live index price from the Fyers live
    data stream. These alerts are on unless switched off in the settings
    page, and work in market hours, on a visible Kite tab while the user
    is logged in to Fyers in the extension. The user
    chooses the sound and how long it plays, and can try it, in Settings.
    The sounds are made inside the browser; nothing is downloaded, and the
    microphone is not used
-   My alerts: the user types an index (NIFTY, BANKNIFTY or SENSEX) and
    a spot price in the panel's Alert window. When the live index price
    reaches or crosses that price, the extension plays the chosen sound
    and shows a message, once. Until then, each alert price is shown as
    a red line on the Kite index chart; the user can drag the line to
    change the alert price or remove it with its ×. Each alert stays in the browser until the
    user removes it; alerts that already rang are removed the next day.
    Nothing is sent anywhere and no order is placed
-   Loss warnings: play a sound and show a message when the user adds to
    a position that is losing, and when the day's loss over all
    positions reaches the limit the user set (25,000 rupees unless
    changed), and again at each further half of that limit. This is
    worked out in the browser from the Kite Connect positions; nothing is
    sent anywhere and no order is placed, changed or closed. If the user
    is not logged in to Kite Connect, a message says once a day that
    these warnings are not working
-   Each alert message also says, in one short line, why it rang (for
    example, the strike with the highest Put or Call Open Interest)
-   Offer a paper trade window on the Kite website, shown only when the
    user switches it on in the extension's toolbar menu: the user picks an
    instrument (the chart's, or a strike from the option chain data already
    fetched), types lots, an order type and optional stop loss and target
    prices, and clicks Buy, Sell or Exit. This is practice only, with
    virtual money: no order is placed with Kite, Fyers or anyone else.
    Prices are read from the Kite tab's title and the Fyers live data
    stream, and the results (quantity, average price, charges, profit or
    loss) are worked out in the browser. Waiting practice orders, stop
    loss, target and the closing of positions before the market closes
    are also done in the browser while a Kite tab is open. At each
    practice trade it notes the
    time and the index level shown on the Kite page, for a trade report
    page inside the extension. The report can be saved as a PDF file, which
    is made in the browser and goes only to the user's own downloads.
    Deleting the report needs the user's settings password, which is checked
    against the stored salted hash and never stored itself
-   Display those results in its panel on the Kite website

The extension also allows the user to enter quantities and prices
manually.

If the extension is updated, reloaded or turned off while a Kite page is
open, the copy still on that page hides its panel, stops its regular data
requests, and shows a message asking the user to refresh
the page. This message contains no personal data and is not sent anywhere.

## 4. Storage and sharing

Settings (including the chosen alert sound and how long it plays, and the
market hours), the
Fyers App ID and Secret ID, the daily Fyers access token and login time,
the Kite Connect API key and API secret, the daily Kite Connect access
token, the day's lot sizes for the index shown in the calculator, the
latest option chain data, recent Open Interest and India VIX values, the
day's total Call and Put Open Interest and its change for the Trending OI
window and the interval chosen there,
the price lines, the day's futures contract name and identification
number used for the volume bars and the VWAP line, the last measured price gap between the futures and the index for each index (a date and a number), whether OI bars, Volume, VWAP, the support / resistance, 15-min breakout, scalp and gap alerts are on, the smallest gap size chosen for the gap alert (in points or %), whether gap boxes are shown on the index chart, which 15-min breakout alerts already rang today, whether the two loss warnings are on, the day loss limit, the last day loss warning that rang (date, limit and step) and the date of the last reminder to log in to Kite Connect, the
user's own price alerts (index, price, the price when it was set, the time it was set, and the time and price when it rang), the
times of the latest alerts, the index lot sizes last seen in Kite's instrument list, a note when the day looks like a market holiday, a count of today's Fyers API calls (the date and a number, shown as a thin red usage bar and as a number on the panel) and the daily limit the user set for them (a number, 800 unless changed; when it is reached the extension makes no more Fyers data calls that day, login still works), which gap boxes the user removed from the chart (symbol, timeframe and candle time), the gaps seen live that day (symbol, timeframe, candle time, the gap's two prices, its direction, which candles it was found in and whether it filled at once; replaced the next day a gap is found), the day's paper trade orders (instrument,
side, lots, order type, prices, stop loss and target, time and status), the virtual money amount, the paper trade log
(instrument, side, lots, quantity, entry and exit times, index levels and prices, estimated charges and
profit or loss, kept until the user deletes it) and the paper trade window's
position and whether it is switched on or folded, calculator inputs (including which open orders the user chose to count in
the average), panel and window positions and sizes, and whether the panel is shown light or dark are stored
using Chrome's local storage on the user's browser.
The settings password chosen by the user is never stored as typed; only
a salted hash of it is kept, in the same local storage. The password
hides the settings page; it does not encrypt the values kept in local
storage.

To let the user use the same settings on their other computers, the
settings page also saves a copy of the settings in Chrome sync (Chrome's
own storage tied to the user's Google account, used only when the user
has Chrome sync turned on): the plain settings (such as the index, the
number of strikes, the refresh interval, the market hours, the daily Fyers call limit, the alert sound, the panel
opacity, whether the panel is shown, the OI bars, Volume, VWAP and gap boxes chart switches, and the support / resistance, 15-min breakout, scalp and gap alert switches and gap size, and the loss warning switches and day loss limit), the salted password hash, and the
Fyers App ID and Secret ID and the Kite Connect API key and API secret.
These four values are encrypted inside the browser with a key made from
the settings password (PBKDF2 and AES-GCM) before they are saved, so
Chrome sync holds only the encrypted text; the password itself is never
saved or synced. On another computer, the user types the settings
password once in the settings page to fill in the synced values. Login
tokens, market data, calculator inputs and window positions are not
synced. Chrome sync is a Google service and is subject to Google's terms
and privacy policy.
Chart position information is used on the page as it changes and is not
stored. Futures volume candles are kept only in the extension's memory
while a Kite index chart with volume or the VWAP line is open, and are not stored. Gap
alert candles are kept only in the extension's memory while that chart
is open, and are not stored; only the gaps found live are saved, as
listed above.

When the developer loads the extension from a folder on their own
computer, it can also read the Fyers App ID, Secret ID and other settings
from an optional file in that folder. That file stays on the computer and
is not part of the Chrome Web Store package.

The extension makes authenticated requests directly to the Fyers API
and, for the averaging calculator, lot sizes and the loss warnings, to the Kite Connect API as
described in section 2. Apart from login, Fyers data is requested
only while the user is logged in, and only when:

-   a Kite tab is visible with the panel shown, even if the panel is
    minimised, because the alerts need current data
-   once a minute in market hours (Monday to Friday, 9:15 to 15:30 IST
    unless the user changes the market hours in the settings page),
    in the background, to record the Trending OI for the day, even with
    no Kite tab open; skipped when the data was already fetched in the
    last minute
-   the user refreshes the data or changes a data setting
-   the user opens a chart that belongs to a different index
-   Volume or VWAP is on (both are on unless switched off in the settings page) and a Kite index chart is open: one request
    for the day's futures contract, and one for past candles when the
    chart opens or its timeframe changes (after the market closes, not again
    for candles already shown); during market hours a live data
    stream to Fyers stays open while such a chart is open, and closes
    about 20 seconds after it is closed, both are switched off,
    the market closes, or the user logs out of Fyers
-   the scalp alert is on, in market hours: up to two requests for past
    candles and two symbol lookups when Kite is opened or the index
    changes
-   in market hours, the one live data stream to Fyers stays open while
    Volume, VWAP, the gap alert, the scalp alert, the support / resistance alert,
    the 15-min breakout alert, My alerts, paper trade or the Signal window needs it, and closes
    about 20 seconds after none does, the market closes, or the user
    logs out of Fyers; prices from the stream make no API requests

These requests go to Zerodha's and Fyers' services, not to a server
operated by the extension developer.

The extension does not include its own remote database, analytics, or
advertising service. The extension developer does not receive any of
this information through a developer-operated server. No information is
sold or shared with anyone.

## 5. Authentication

The extension does not use the Zerodha Kite website's login session.
For the averaging calculator and the loss warnings, the user logs in to their own Kite Connect
app on the official Kite login page, opened through Chrome's built-in
sign-in window. When the user clicks AVG to open the averaging window,
the extension first tries this same official login once in a hidden
window; it only works if
Kite lets it through without asking (for example, when the user is
already logged in on the Kite website), and it is not tried again that
day after the user logs out of Kite Connect in the settings page. The extension never sees the
user's Kite password. The returned access token is stored only in the browser, is removed at
midnight India time, and can be removed earlier with the Log out
button under Kite Connect in the settings page.

For Fyers, the user logs in on the official Fyers login page, opened
through Chrome's built-in sign-in window. The extension never sees the
user's Fyers password. The returned access token is stored only in
the browser.

The user can log out of Fyers from the extension at any time. The
extension also logs out automatically, using a timer in Chrome:

-   Six minutes after the market closes on weekdays (3:36 pm India time
    with the default market hours)
-   At midnight India time, for a login made after that or at the
    weekend

If Chrome is closed or the computer is asleep at that time, the logout
happens when Chrome next runs.

Each logout removes the saved token, option chain and Open Interest
data and price lines, closes the live data stream, drops the futures
volume candles and the gap alert candles, and clears Fyers login cookies and site data in the
browser so the next login starts fresh. Settings, including the Fyers
App ID and Secret ID, the settings password hash, the user's own price
alerts, the times of the latest alerts, calculator inputs, window positions and sizes, and the last
measured futures price gaps are kept. If the user resets a forgotten settings password, the extension
logs out of Fyers and Kite Connect and also erases the Fyers App ID,
Secret ID, the Kite Connect API key and secret, and the password hash
in this browser, and removes the synced copy from Chrome sync. Other
computers keep their own local copy until it is reset there too.

Users should keep their browser, Zerodha account and Fyers account
secure and should not share their credentials.

## 6. Data security and retention

The Fyers token, option chain and Open Interest data, and price lines are removed at each logout, as described in section 5. Other saved
information remains in the browser's Chrome storage until it is changed
or removed by the user, or the extension is uninstalled. The synced
copy described in section 4 remains in Chrome sync until the user resets
the settings password or clears Chrome sync data in their Google account.
The optional settings file remains until the developer deletes it.

No internet-connected service operated by the extension developer is
used to store this information.

## 7. Third-party services

Zerodha Kite and Fyers are third-party services that the extension works
with. Their use is subject to Zerodha's and Fyers' own terms and privacy
practices.

## 8. Changes to this policy

This policy will be updated if the extension's functionality or data
practices change. The latest version will be made available at this
page.

## 9. Contact

For questions about this extension or this privacy policy, use the
publisher contact email shown on the extension's Chrome Web Store
listing.
