# Privacy Policy -- PalaniAndawar

**Last updated:** December 2, 2026

## 1. About this extension

PalaniAndawar is a private Chrome extension built and used only by its
developer, for the developer's own trading. It is not offered to the
public, and it is published privately so that only the developer can
install it. On the Zerodha Kite website it shows a floating options Open
Interest panel, optional Open Interest bars drawn on the Kite index
chart, and two small windows: a share-averaging calculator and a market
trend summary.

The extension is an independent utility. It is not affiliated with,
endorsed by, or officially connected to Zerodha or Fyers.

## 2. Information the extension accesses

To provide its functionality, the extension may access:

From Zerodha Kite (using the user's existing Kite session):

-   Trading instrument details of the chart being viewed
-   Share positions and holdings
-   Open orders
-   Share quantities and average purchase prices
-   Live market prices
-   The Kite authentication session information needed to make
    authenticated requests to Zerodha Kite services
-   The visible price range and on-screen position of the Kite chart,
    read inside the browser only to line up the Open Interest bars with
    the chart's price levels

From Fyers (using the user's own Fyers API app and login):

-   The Fyers App ID and Secret ID that the user enters in the
    extension's settings
-   The daily Fyers access token returned after the user logs in on the
    official Fyers login page
-   Index option chain data (Open Interest and prices)
-   Index price candles used to calculate the trend

This information can include financial and authentication-related
information. Because the extension is used only by its developer, this
is the developer's own account information, used with their own consent.

## 3. How information is used

The extension uses the accessed information only to:

-   Show strike-wise Call/Put Open Interest and its change over time,
    in the panel and, when switched on, on the Kite index chart
-   Calculate share quantities and average purchase prices
-   Calculate a rules-based market trend from price candles
-   Display those results in its panel on the Kite website

The extension also allows the user to enter quantities and prices
manually.

## 4. Storage and sharing

Settings, the Fyers App ID and Secret ID, the daily Fyers access token,
recent Open Interest snapshots, the last trend result, calculator
inputs, and panel and window positions and sizes are stored using
Chrome's local storage on the user's browser. Chart position information
is used on the page as it changes and is not stored.

The extension makes authenticated requests directly to Zerodha Kite
services and to the Fyers API. Fyers is called only while the Open
Interest panel or chart bars, or the trend window, are open on a Kite
tab. These requests go to Zerodha's and
Fyers' services, not to a server operated by the extension developer.

The extension does not include its own remote database, analytics, or
advertising service. The extension developer does not receive any of
this information through a developer-operated server. No information is
sold or shared with anyone.

## 5. Authentication

The extension uses the existing Zerodha Kite session to make the
required authenticated requests to Zerodha Kite services.

For Fyers, the user logs in on the official Fyers login page, opened
through Chrome's built-in sign-in window. The extension never sees the
user's Fyers password. The returned access token is valid for the day
and is stored only in the browser.

When the user logs out of Fyers from the extension, the extension
removes the saved token and data and clears the Fyers login cookies in
the browser so the next login starts fresh.

Users should keep their browser, Zerodha account and Fyers account
secure and should not share their credentials.

## 6. Data security and retention

Information saved by the extension remains in the browser's Chrome
storage until it is changed or removed by the user, the user logs out of
Fyers in the extension, or the extension is uninstalled. Open Interest
history is kept only for the current trading day.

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
