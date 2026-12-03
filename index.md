# Privacy Policy -- PalaniAndawar

**Last updated:** December 3, 2026

## 1. About this extension

PalaniAndawar is a private Chrome extension built and used only by its
developer, for the developer's own trading. It is not offered to the
public, and it is published privately so that only the developer can
install it. On the Zerodha Kite website it shows a floating options Open
Interest panel, optional Open Interest bars and price lines drawn on the
Kite index chart, sound alerts, and three small windows: a
share-averaging calculator, the market trend shown by Kite, and market
depth.

The extension is an independent utility. It is not affiliated with,
endorsed by, or officially connected to Zerodha or Fyers.

## 2. Information the extension accesses

To provide its functionality, the extension may access:

From Zerodha Kite (using the user's existing Kite session):

-   Trading instrument details of the charts open in the Kite chart
    layout
-   Share positions and holdings
-   Open orders
-   Share quantities and average purchase prices
-   Live market prices
-   Market depth (the best buy and sell prices, quantities and number of
    orders, and the total buy and sell quantities), read from the live
    price connection the Kite page already has open
-   The list of instruments, and the level of detail for each, that the
    Kite page asks for on that connection
-   The trend, momentum, volatility and volume summary that Kite's own
    Technicals page shows for the selected index
-   The Kite authentication session information needed to make
    authenticated requests to Zerodha Kite services
-   The visible price range and on-screen position of the Kite chart,
    read inside the browser only to line up the Open Interest bars and
    price lines with the chart's price levels

Positions, holdings and open orders are read only while the averaging
calculator is open and the user is logged in to Fyers in the extension.
While logged out of Fyers, the calculator uses only what the user types
and the price shown on the Kite page.

When the user clicks a strike in the panel, the extension works out
Kite's symbol and identification number for that option from the Fyers
data, and asks the Kite page to open its chart, as Kite does when the user
picks an instrument. The Kite page then loads that chart from Zerodha.
This places no orders.

Market depth is read only while the depth window is open on a visible
Kite tab and the user is logged in to Fyers in the extension. While it is open,
the extension asks Kite's existing live price connection for full market
data, which includes depth, for the one instrument shown. When the
window is closed, the tab is hidden, the user logs out or the instrument
changes, it goes
back to what the Kite page had asked for. The list of instruments is
followed while the Kite page is open, so that this can be done. The
extension opens no price connection of its own and places no orders.

To show the trend, the extension loads Kite's own Technicals page for the
selected index, out of sight, inside the open Kite tab, using the user's
Kite session. It reads the summary and then removes the page. That page
is Kite's, so it loads index price candles from Zerodha, and a font from
Google. This happens about once a minute in market hours, also when the
trend window is closed because the alerts use it, and less often
otherwise. It is done only on a visible Kite tab while the user is
logged in to Fyers in the extension.

From Fyers (using the user's own Fyers API app and login):

-   The Fyers App ID and Secret ID that the user enters in the
    extension's settings
-   The daily Fyers access token returned after the user logs in on the
    official Fyers login page
-   Index option chain data (Open Interest, prices, best buy and sell
    prices, volume, and Greeks such as delta), including each option's
    symbol and identification number, and the India VIX value that comes
    with it
-   Index price candles used to work out the price lines

This information can include financial and authentication-related
information. Because the extension is used only by its developer, this
is the developer's own account information, used with their own consent.

## 3. How information is used

The extension uses the accessed information only to:

-   Show strike-wise Call/Put Open Interest and its change over time,
    in the panel and, when switched on, on the Kite index chart
-   Show the Put/Call ratio and India VIX, and their change over about 5
    minutes
-   Calculate share quantities and average purchase prices
-   Show market depth for the selected instrument
-   Open the chart of an option in the selected Kite chart, when the user
    clicks its strike in the panel
-   Show which Call and Put strikes look easiest to trade in and out of,
    from their buy-sell gap, volume and delta
-   Show Kite's trend, momentum, volatility and volume summary for the
    selected index
-   Draw the previous day's high/low and the first 15 minutes' high/low
    on the Kite index chart, when switched on
-   Play a sound and show a message when the index price reaches a support
    or resistance level or Kite's trend changes between bullish and
    bearish. These alerts are always on in market hours, on a visible Kite
    tab while the user is logged in to Fyers in the extension. The user
    chooses the sound and how long it plays, and can try it, in Settings.
    The sounds are made inside the browser; nothing is downloaded, and the
    microphone is not used
-   Display those results in its panel on the Kite website

The extension also allows the user to enter quantities and prices
manually.

If the extension is updated, reloaded or turned off while a Kite page is
open, the copy still on that page hides its panel, stops its regular data
requests and market depth, and shows a message asking the user to refresh
the page. This message contains no personal data and is not sent anywhere.

## 4. Storage and sharing

Settings (including the chosen alert sound and how long it plays), the
Fyers App ID and Secret ID, the daily Fyers access token and login time,
the latest option chain data, recent Open Interest and India VIX values, the price lines, the times of the latest alerts,
calculator inputs (including which open orders the user chose to count in
the average), and panel and window positions and sizes are stored
using Chrome's local storage on the user's browser.
The settings password chosen by the user is never stored as typed; only
a salted hash of it is kept, in the same local storage. The password
hides the settings page; it does not encrypt the stored values. It is
not sent anywhere.
Chart position information, market depth, the trend summary and the list
of instruments are used on the page as they change and are not stored.

When the developer loads the extension from a folder on their own
computer, it can also read the Fyers App ID, Secret ID and other settings
from an optional file in that folder. That file stays on the computer and
is not part of the Chrome Web Store package.

The extension makes authenticated requests directly to Zerodha Kite
services and to the Fyers API, and sends the market depth requests
described in section 2 over Kite's existing connection. Apart from login, Fyers data is requested
only while the user is logged in, and only when:

-   a Kite tab is visible with the panel shown, even if the panel is
    minimised, because the alerts need current data
-   the user refreshes the data or changes a data setting
-   the user opens a chart that belongs to a different index

These requests go to Zerodha's and Fyers' services, not to a server
operated by the extension developer.

The extension does not include its own remote database, analytics, or
advertising service. The extension developer does not receive any of
this information through a developer-operated server. No information is
sold or shared with anyone.

## 5. Authentication

The extension uses the existing Zerodha Kite session to make the
required authenticated requests to Zerodha Kite services.

For Fyers, the user logs in on the official Fyers login page, opened
through Chrome's built-in sign-in window. The extension never sees the
user's Fyers password. The returned access token is stored only in
the browser.

The user can log out of Fyers from the extension at any time. The
extension also logs out automatically, using a timer in Chrome:

-   At 3:36 pm India time on weekdays
-   At midnight India time, for a login made after 3:36 pm or at the
    weekend

If Chrome is closed or the computer is asleep at that time, the logout
happens when Chrome next runs.

Each logout removes the saved token, option chain and Open Interest
data and price lines, and clears Fyers login cookies and site data in the
browser so the next login starts fresh. Settings, including the Fyers
App ID and Secret ID, the settings password hash, the times of the
latest alerts, calculator inputs, and window positions and sizes are
kept. If the user resets a forgotten settings password, the extension
logs out and also erases the Fyers App ID, Secret ID and the password
hash.

Users should keep their browser, Zerodha account and Fyers account
secure and should not share their credentials.

## 6. Data security and retention

The Fyers token, option chain and Open Interest data, and price lines are removed at each logout, as described in section 5. Other saved
information remains in the browser's Chrome storage until it is changed
or removed by the user, or the extension is uninstalled. The optional
settings file remains until the developer deletes it.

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
