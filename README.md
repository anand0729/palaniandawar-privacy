# Tamil Naatkaatti – தமிழ் நாள்காட்டி (Chrome extension)

Click the toolbar icon to see a Tamil daily calendar for any date.

## What it shows
- English date, Tamil date (month + day), Tamil year (60-year cycle), valarpirai / theipirai, ayanam, ruthu
- Tithi, nakshatra, yogam, karanam — with end times and what comes next
- Sunrise, sunset, Rahu kalam, Yamagandam, Kuligai
- Moon rasi, chandrashtamam, soolam and parikaram
- Special days: Amavasai, Pournami, Ekadasi, Sashti, Pradosham, Sankatahara Chathurthi, Karthigai, Thiruvonam, month start, Pongal, Tamil New Year
- Hijri and Saka dates, day of the year

## How the data is made
Nothing is downloaded. Everything is calculated inside the extension from the date and your city:
sun and moon positions (Jean Meeus, *Astronomical Algorithms*) with the Lahiri ayanamsa — the
Thirukanitha (drik) method. Old-style Vakya calendars can show tithi / star end times a few hours
different. Rahu kalam, Yamagandam and Kuligai use the fixed tables printed in Tamil calendars.
Hijri date follows the Umm al-Qura calendar minus one day (usual Indian moon sighting).

## Use
- ‹ › buttons or ← → keys: previous / next day. Date box: jump to any date. இன்று: back to today.
- City list changes sunrise, sunset and end times. All times are Indian time (IST).

## Privacy
No data leaves your computer. The only thing saved is your chosen city (Chrome sync storage).
No network calls, no tracking.

## Files
`manifest.json`, `popup.html`, `popup.css`, `popup.js` (screen), `astro.js` (calculations), `icon*.png`.

Load for testing: `chrome://extensions` → Developer mode → Load unpacked → pick this folder.
