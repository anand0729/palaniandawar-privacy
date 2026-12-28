# Tamil Calendar – தமிழ் நாள்காட்டி (Chrome extension)

Click the toolbar icon to see a Tamil daily calendar for any date.

## What it shows
- English date, Tamil date (month + day), Tamil year (60-year cycle), valarpirai / theipirai, ayanam, ruthu
- Tithi, nakshatra, nithya yogam, karanam — with end times and what comes next
- Amirtha / Siddha / Marana yogam (weekday + nakshatra, via the 28 Anandadi yogas)
- Nalla neram and Gowri nalla neram (morning / evening) and karanam time — the fixed weekday tables used by Tamil sheet calendars
- Sunrise, sunset, Rahu kalam, Yamagandam, Kuligai, Abhijit muhurtham, Brahma muhurtham
- Nazhigai (from sunrise) for each end time
- Gowri panchangam (day and night good slots from sunrise, Pambu panchangam order)
- Lagnam at sunrise with irruppu, thiyajyam, nokku naal (mel / keezh / sama)
- Moon rasi, chandrashtamam (stars and rasi), soolam and parikaram
- Planet chart (South Indian style) at sunrise: Sun, Moon, Mars, Mercury, Jupiter, Venus, Saturn, Rahu, Ketu, lagnam
- Rasi palan for all 12 rasis: today's words from the printed calendar (Dinamalar), the same words daily sheet
  calendars print. They are published only for the current day; a day opened earlier keeps its words.
  For other days (or offline) it shows the classical moon-transit rule, marked "பொதுக் கணிப்பு / general rule".
- Festivals and notes from the printed calendar (temple festivals, kari naal, subha muhurtham day, vaastu day)
- A Thirukkural for the day, with a short meaning in Tamil or English (our own simple wording)
- Special days: Amavasai, Pournami, Ekadasi, Sashti, Pradosham, Sankatahara Chathurthi, Karthigai, Thiruvonam, month start, Pongal, Tamil New Year
- Hijri and Saka dates, day of the year

## Settings (gear button, bottom right)
View (Compact / Comfortable), language (Tamil / English), colour theme (7 presets or any custom colour), dark mode, popup width
(S / M / L / XL), text size (90–120%), 12 / 24 hour clock, city, and which sections to show.
The layout adjusts to the chosen width and text size (two columns when wide, one column when narrow).
Saved in Chrome sync storage.

## How the data is made
**Printed calendar times (setting, on by default).** Tamil sheet calendars use Vakya times, which can be
hours away from the calculated (Thirukanitha) ones. With this setting on, the extension reads Dinamalar's daily
calendar page (`www.dinamalar.com/dailycalendar/<date>`) for the date, the day before and the day after, and takes
from it: tithi and nakshatra end times, Amirtha/Siddha/Marana yogam, Tamil date, Hijri date, festivals and
today's rasi palan. Karanam, moon rasi, chandrashtamam and thiyajyam then follow those printed times.
Results are saved in local storage (last 300 days), so a day is read only once.
Off, or without internet, everything below is used instead.

**Calculated.** Everything is calculated inside the extension from the date and your city:
sun and moon positions (Jean Meeus, *Astronomical Algorithms*) with the Lahiri ayanamsa — the
Thirukanitha (drik) method. Old-style Vakya calendars can show tithi / star end times a few hours
different. Rahu kalam, Yamagandam and Kuligai use the fixed tables printed in Tamil calendars.
Planets use the JPL approximate orbital elements (good for 1800–2050); Rahu / Ketu use the mean node.
Gowri slots, thiyajyam (BPHS table), nokku naal and the rasi palan rule are fixed tables inside the extension.
Hijri date follows the Umm al-Qura calendar minus one day (usual Indian moon sighting).

## Checked against
17 Dec 2026, Chennai: tithi, nakshatra, nithya yogam, karanam and thiyajyam match Drik Panchang /
Prokerala within 1 minute; all nine planets within 0.2°; Amirtha/Siddha/Marana yogam matched
Prokerala on 18 days of Dec 2026. Printed Vakya calendars (e.g. daily sheet calendars) can differ by
a few hours for tithi / nakshatra and by a sign for fast planets like Mercury.
With printed calendar times on, Dec 2026 tithi / nakshatra times, yogam and chandrashtamam match the
mahacalendar daily sheets (e.g. 17 Dec: Ashtami till 6:29 pm, Poorattathi till 11:31 am, Siddha yogam,
thiyajyam 9:16 pm vs sheet 37.15 naz. = 9:17 pm). The planet chart is still calculated (Thirukanitha), so
Mercury and Rahu can sit in a different rasi than on Vakya sheets.
Nalla neram, Gowri nalla neram and karanam time follow the mahacalendar sheets (Dinamalar's own nalla neram differs).

## Use
- ‹ › buttons or ← → keys: previous / next day. EN / தமிழ் button in the top bar: switch language. Date box: jump to any date. இன்று: back to today.
- City list changes sunrise, sunset and end times. All times are Indian time (IST).

## Privacy
No personal data leaves your computer unless you send a question: the message icon (bottom right) sends the
email and message you type to the developer through Google Apps Script, only on Submit. Settings are saved in Chrome sync storage.
With "Printed calendar times" on, the only other network call is a plain page request to `www.dinamalar.com`
for the dates you view (no cookies sent, nothing about you included). Turn it off in settings to stop these calls.
No tracking.

## Files
`manifest.json`, `popup.html`, `popup.css`, `popup.js` (screen + settings), `astro.js` (calculations), `printed.js` (printed calendar data: read, save), `data.js` (Tamil names and fixed tables), `feedback.js` (question box), `icon*.png`.

Load for testing: `chrome://extensions` → Developer mode → Load unpacked → pick this folder.
