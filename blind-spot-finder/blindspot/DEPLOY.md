# Put Blind-Spot Finder in the cloud

The web server runs on **Render** and the data lives in a **Supabase** database, so reports are kept even when the
server restarts. Both have free plans (check their current limits). Total time: about 20 minutes.

How the pieces link: phones and browsers talk only to your server. The server talks to the database with a secret key
stored in the host's settings. The key is never in the website code.

## A. Create the database (Supabase)
1. Go to supabase.com, sign in, **New project**. Choose a region near your users (for India, Mumbai).
2. Open **SQL Editor > New query**, paste the contents of `cloud/supabase_setup.sql`, click **Run**.
3. Open **Project Settings > API**. Copy two things:
   - **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - the **service_role** key (the secret one, not the anon key)

## B. Put the code on GitHub
1. Create a new GitHub repository and upload the whole project folder. The `.gitignore` keeps `data/db.json` out.
2. Do **not** upload any keys or passwords.
3. To start with your own villages, sensors and history instead of the demo data, put `villages.csv`, `sensors.csv`
   and `reports.csv` in the `data/` folder before the first deploy (formats are in README.md).

## C. Start the server (Render)
1. Go to render.com, sign in, **New > Blueprint**, pick your repository. Render reads `render.yaml`.
2. Fill in the three secret values when asked:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_KEY` = the service_role key
   - `OFFICER_PASSWORD` = a strong password of your choice
3. Click **Apply**. After a few minutes you get an address like `https://blind-spot-finder.onrender.com`.

## D. First use
1. Open the address. Sign in as `officer1` with your `OFFICER_PASSWORD`.
2. Open **Admin**. The first line should say `Storage: cloud database (...supabase.co)`. If it does not, see Troubleshooting.
3. In **Admin**, create accounts for ASHA workers, PHC staff and pharmacies, and add alert contacts (phone or email).
4. Give each field worker the address and their account. On the phone: Android Chrome > **Install app**, iPhone Safari >
   Share > **Add to Home Screen**. HTTPS is provided by Render, so installing and offline mode work.

## E. Sending real alerts (optional)
In Render > your service > **Environment**, add either:
- `TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM` to send SMS through Twilio, and/or
- `ALERT_WEBHOOK_URL` to send each alert as JSON to Zapier, Make or n8n (email, WhatsApp, Slack).
Without them, alerts are only recorded in the Outbox. SMS and webhook delivery were written but not tested against a live account.

## F. Backups and changes
- **Backup:** Supabase > Table Editor > `app_state` > the single row holds everything. Copy the `data` cell or run
  `select data from app_state;` in the SQL Editor.
- **Start over with new base data:** delete the row in `app_state`, then restart the service in Render.
- **Update the app:** push changes to GitHub. Render redeploys. Your data stays in Supabase.

## Troubleshooting
| Message in Render logs | Meaning |
|---|---|
| `Cloud load failed: HTTP 401` | Wrong `SUPABASE_KEY`. Copy the service_role key again. |
| `Cloud load failed: HTTP 404` | The table is missing or `SUPABASE_URL` is wrong. Run the SQL from step A2. |
| `Storage: local file` in Admin | `SUPABASE_URL` or `SUPABASE_KEY` is empty. Data would be lost on restart. Fix the settings. |
| First page is slow after a quiet period | Free plans may sleep when idle and wake on the next visit. |

## Limits to know
- All data is one JSON document in one table row. This suits a pilot of thousands of reports. For a large rollout,
  move to proper tables.
- Run **one** server instance only (two instances would overwrite each other's saves).
- Docker: a `Dockerfile` is included for hosts that use containers (build and run it with the same environment
  variables). It was not built or tested here.
