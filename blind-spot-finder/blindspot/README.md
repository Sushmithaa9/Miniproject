# Blind-Spot Finder

Health-signal-guided discovery of unmonitored water contamination sources.
Field workers report illness counts, the server finds space-time clusters, checks them against
water-sensor coverage, ranks the ones no sensor could see, and alerts district officials.

## Two dashboards

| Dashboard | Who | What they do |
|---|---|---|
| `/asha.html` | ASHA workers, PHC staff, pharmacies | Report case totals in four taps. English and Tamil. Reports made offline are saved on the phone and sent when the network returns. They see only their own recent reports. |
| `/official.html` | District officials | Map, ranked clusters with explanations, alert levels and statuses, one-click notification, contact list, field-worker accounts, outbox. Refreshes every 30 seconds. |

Role separation is enforced on the server: field workers cannot read the analysis, officials cannot submit reports.

## Run it

Needs Node 18 or newer. No packages to install.

    node server.js          # http://localhost:3000
    node test.js            # end-to-end check

First start creates `data/db.json` with demo accounts. **Change them before real use**
(officials can create and remove field accounts in Admin; set `OFFICER_PASSWORD` before the first start).

| Username | Password | Role |
|---|---|---|
| officer1 | officer123 | official |
| asha1 | asha123 | ASHA |
| pharmacy1 | pharmacy123 | pharmacy |

## Using your own CSV data

Put these files in `data/`, delete `data/db.json`, and start the server again:

    data/villages.csv   village,lat,lon,population
    data/sensors.csv    sensor,lat,lon
    data/reports.csv    date,village,symptom,channel,cases     (optional history)

Without `villages.csv` the server builds a synthetic demo with hidden outbreaks.
Symptoms must be: Diarrhoea, Vomiting, Fever, ORS/anti-diarrhoeal sales. Channels: ASHA, PHC, Pharmacy.

## Alerts

When a new report creates a High-severity zone outside sensor coverage, every contact is notified once.
Every notification is recorded in the Outbox. Delivery depends on environment variables:

| Variable | Effect |
|---|---|
| `TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM` | Sends SMS to each contact phone through Twilio |
| `ALERT_WEBHOOK_URL` | POSTs JSON `{to, level, zone, message}` for each contact. Point it at Zapier, Make, n8n or your own service to fan out to email, WhatsApp or Slack |
| none | Alerts are only logged in the Outbox |

The Twilio and webhook calls are written but were not tested against live services.

## How the analysis works (`analysis.js`)

1. Each report row becomes individual cases, placed near the village with coarse jitter (no personal data is stored).
2. Space-time DBSCAN: two cases are neighbours if (distance/eps_space)^2 + (days/eps_time)^2 <= 1.
3. Each cluster is normalised by the population within 2 km.
4. If no sensor is within the coverage radius the cluster is a candidate zone, otherwise it corroborates a monitored source.
5. Severity = 40% case count, 35% cases per 1,000, 25% time tightness (0-100). High and Medium thresholds are adjustable.

## Cloud deployment

See **DEPLOY.md** for the full step-by-step guide (Supabase database + Render web server, about 20 minutes).
Set `SUPABASE_URL` and `SUPABASE_KEY` and the server stores everything in the cloud database; leave them empty to use the
local file. With `NODE_ENV=production` there are no demo accounts. `GET /healthz` is the health check, and the Admin tab
shows which storage is in use. `node test_cloud.js` checks the cloud storage against a local stand-in for the database.

## Deploying

Any host that runs Node works (Render, Railway, Fly.io, a college server or a VPS). Set `PORT` if required,
keep `data/` on persistent storage, and put the site behind HTTPS (the host usually does this).

## Install it as a phone app (PWA)

The site is an installable app: it has an icon, opens full screen, and the ASHA dashboard works without a network
(reports are saved on the phone and sent when the network returns).

Phones only allow installing and offline mode over **HTTPS** (or on `localhost`). Plain `http://192.168.x.x:3000` on Wi-Fi
works as a website but will not offer Install. Deploy it first (see Deploying), then:

- **Android (Chrome):** open the site, tap **Install app** (or the menu, then Install app).
- **iPhone (Safari):** tap Share, then **Add to Home Screen**.
- **Laptop (Chrome or Edge):** click the install icon in the address bar.

## Make a real Android APK (optional)

`mobile/capacitor.config.json` wraps the deployed site in a native Android shell with Capacitor. This needs Android Studio,
a deployed HTTPS address, and was not built or tested in this project:

    cd mobile
    npm init -y && npm i @capacitor/core @capacitor/cli @capacitor/android
    # edit capacitor.config.json: set server.url to your deployed address
    npx cap add android
    npx cap open android      # build and run the APK from Android Studio

The PWA install above is the simpler route and needs no Play Store.

## Evaluation (reproduces the paper)

`evaluation/run_evaluation.js` runs 100 synthetic scenarios with hidden outbreaks and compares the DBSCAN method,
a space-time scan statistic and random placement. See `evaluation/README.md`.

## Known limits

- Storage is one JSON file. Fine for a pilot of thousands of reports, not for a state-wide rollout (move to PostgreSQL).
- Sessions are 12-hour signed tokens kept in the browser, with no password reset or two-factor login.
- A cluster of illness is a signal, not proof. Field water testing must confirm every alert.
- The Tamil text should be reviewed by a native speaker.
