# Event Bulletin: Ahmedabad & Gandhinagar

A live notice board of hackathons, tech fests, conferences and meetups, with registration deadlines.
It updates itself from a Google Sheet, finds new events automatically through Google Alerts, and shows them on a free web page that can be embedded in a Google Site.

> © 2026 Prof. Priyen S. Patel. For educational use only.

---

## 1. How it works

```
Google Alerts (RSS)  ->  Apps Script (every 6 h)  ->  Sheet: "Pending Review" (Draft)
                                                            |  faculty fills dates, clicks Approve
                                                            v
Web page (index.html on GitHub Pages)  <-  published CSV  <-  Sheet: "Events" (Published)
         |
         +-> embedded in Google Sites
```

- **Google Alerts** finds new Gujarat tech events on the web and gives them as RSS feeds.
- **Apps Script** (`Code.gs`) reads the feeds, removes duplicates and adds candidates to **Pending Review**.
- A **faculty member approves** each event. Nothing reaches the public page without approval.
- **The page** (`index.html`) reads the published Events tab every 10 minutes, so it needs no manual updating.
- If the sheet can't be reached, the page shows its last saved copy, then the built-in events.

## 2. What's in this repository

| File | Purpose |
|---|---|
| `index.html` | The bulletin page. This is what GitHub Pages serves. |
| `Code.gs` | The Google Apps Script (paste into the sheet). |
| `seed_events.csv` | Starter list of events to import into the sheet. |
| `README.md` | This guide. |

---

## 3. Setup from scratch (about 30 minutes)

You need: one Google account (this owns the Sheet, Script and Alerts), one GitHub account, and edit rights to the Google Site.

### Step 1: Create the Google Sheet
1. Go to **sheets.new** and name it `Event Bulletin DB`.
2. Click **Extensions → Apps Script**. Delete the sample code, paste all of `Code.gs`, and press **Ctrl+S**. Optionally rename the project to `Event Bulletin`.
3. Return to the sheet and reload. After a few seconds an **Event Bulletin** menu appears.
4. Click **Event Bulletin → 1. Set up sheets**. Approve the permissions when asked: choose your account → **Advanced → Go to project → Select all → Allow**. All three permissions are needed: Sheets access, connecting to external services (to read the feeds) and running when you aren't present (for the timer).
5. Check that the **Events** and **Pending Review** tabs exist. If not, click the menu item again.

### Step 2: Load the starter events
1. Open the **Events** tab and click cell **A1**.
2. **File → Import → Upload** and choose `seed_events.csv`.
3. Choose **Replace data at selected cell**. Untick **Convert text to numbers, dates and formulas**. Click **Import data**.
4. You should see 18 rows with `Published` in the status column and dates like `2026-12-04`.

### Step 3: Publish the Events tab as a link
1. **File → Share → Publish to web**.
2. In the first dropdown choose the **Events** tab (not "Entire document"). In the second choose **Comma-separated values (.csv)**.
3. Click **Publish** and copy the link.

### Step 4: Connect the page to the sheet
1. Open `index.html` in a text editor and find `const LIVE_FEED_URL = '';` in the CONFIGURATION block near the top of the scripts.
2. Paste your link between the quotes and save.
3. Open the file in a browser. The chip at the top should read **● Live · synced** followed by the time. "Built-in data" means the link is missing or wrong.

### Step 5: Set up Google Alerts (auto-fetch sources)
1. Open **alerts.google.com** in the same Google account.
2. For each alert, type the query, click **Show options** and set: **Deliver to: RSS feed**, **Region: India**, **Language: English**, **How many: All results**. Then click **Create Alert**.
3. Right-click the orange **RSS icon** next to each alert and choose **Copy link address**.

Suggested queries (use one alert per line):
```
Ahmedabad hackathon OR Gandhinagar hackathon
Gujarat hackathon OR "Gujarat codeathon" OR "Gujarat ideathon"
Ahmedabad techfest OR "Gujarat tech fest" OR "Gujarat techfest"
"GDG Ahmedabad" OR "GDG Gandhinagar" OR "DevFest Ahmedabad"
Ahmedabad "tech conference" OR "tech summit" OR "developer conference"
GTU hackathon OR "GTU techfest" OR "GTU symposium"
"DA-IICT" OR "IIT Gandhinagar" OR "Nirma University" hackathon OR techfest OR workshop
```

### Step 6: Add the feeds to the script and start the timer
1. In Apps Script, find `FEEDS: [ ... ]` in `Code.gs`. Paste each link in quotes with a comma:
   ```js
   FEEDS: [
     'https://www.google.com/alerts/feeds/111/222',
     'https://www.google.com/alerts/feeds/333/444',
   ],
   ```
   Save with **Ctrl+S**.
2. In the sheet, click **Event Bulletin → Fetch new events now**. Matches appear in **Pending Review**. Zero results on day one is normal.
3. Click **Event Bulletin → 2. Turn on auto-fetch**. It now runs every 6 hours, even when your laptop is off. Check **Apps Script → Triggers** (clock icon) to see `fetchFeeds` listed.

### Step 7: Deploy the page on GitHub Pages
1. Sign in at github.com. Create a new **public** repository (for example `event-bulletin`). A free account can only publish Pages from a public repo, and nothing in this repo is secret.
2. Click **Add file → Upload files** and upload `index.html` (with your link pasted in), `README.md`, `Code.gs` and `seed_events.csv`. Click **Commit changes**.
3. Go to **Settings → Pages**. Set **Source: Deploy from a branch**, **Branch: main**, **Folder: / (root)**, then **Save**.
4. After about a minute, your address appears: `https://<username>.github.io/<repository>/`. Open it and confirm the chip says **● Live**.

### Step 8: Embed it in Google Sites
1. Open your Site in edit mode → **Insert → Embed → By URL**.
2. Paste the GitHub Pages address and click **Insert**.
3. Make the embed full width and tall, then click **Publish**.

---

## 4. Everyday use (the only manual task)

1. Open the **Pending Review** tab. Each row is a candidate event with a source link in `sourceUrl`.
2. Open the link and check the event is real and in Gujarat. Fill in `eventStart`, `eventEnd` and `deadline` as `2026-12-30` (or `2026-12-30 18:00`). Add venue, host, `category`, fee, and so on.
3. Select the row(s) → **Event Bulletin → Approve selected rows**. The row moves to **Events** as `Published`.
4. The page shows it within about 10 minutes.

To reject a candidate, delete its row. To take a published event down, change its `status` to `Archived` or `Rejected`.
Events that ended more than 60 days ago are archived automatically.

### Column guide (Events tab)

| Column | Notes |
|---|---|
| `id` | Number, filled automatically when you approve. |
| `status` | Only `Published` rows appear on the page. Others: `Draft`, `Rejected`, `Archived`. |
| `title` | **Required.** |
| `host`, `venue` | Organiser and place. |
| `eventStart`, `eventEnd` | **`eventStart` required.** Format `YYYY-MM-DD`. Leave `eventEnd` blank for one-day events. |
| `deadline` | **Required.** `YYYY-MM-DD` (counts to 11:59 PM IST) or `YYYY-MM-DD HH:mm`. |
| `category` | **Must be exactly one of:** `Hackathon`, `Conference`, `Meetup`, `Tech Fest / Expo`. Otherwise the category filter won't find it. |
| `audience`, `fee`, `prizes`, `summary`, `description`, `notes` | Optional text shown on the card and the details window. |
| `tracks` | Comma-separated list. |
| `sourceUrl` | For your reference. |
| `eventDateText` (optional extra column) | Overrides the date text shown, for example `Feb 6–7, 2027 (Virtual: Jan 2)`. |

Keep the date columns formatted as **Plain text** so the sheet never changes `2026-12-04` into another format.

---

## 5. What you may need to change by hand

| When | What to change | Where |
|---|---|---|
| New academic session | Update "Session 2026–2027" in the header, the page title, and the copyright year in the footer and print footer | `index.html` |
| New academic session | Update or clear the built-in fallback events (the `eventsData` list). They only show if the sheet has never loaded | `index.html` |
| You stopped publishing and published again | Paste the new link into `LIVE_FEED_URL` and commit | `index.html` |
| You want more or fewer feeds | Add or remove links in `FEEDS` and save | `Code.gs` |
| Results include the wrong places, or miss events | Edit `PLACE_WORDS` and `EVENT_WORDS` | `Code.gs` |
| Too many or too few candidates per run | Change `MAX_NEW_PER_RUN` | `Code.gs` |
| Change how often it fetches | Change `FETCH_EVERY_HOURS`, then run **Turn on auto-fetch** again | `Code.gs` |
| Change how often the page checks the sheet | Edit `LIVE_REFRESH_MS` (milliseconds) | `index.html` |
| Change the mentor note or footer name | Edit the "Mentor note" and `site-footer` blocks | `index.html` |
| After changing any file on GitHub | Reload with **Ctrl+Shift+R** | Browser |
| After changing `Code.gs` | Save in Apps Script. No redeploy is needed for the menu and trigger | Apps Script |

### Keeping it running
- **Check the timer now and then.** Open **Apps Script → Executions**. If runs are failing, open the error message. If the Triggers list is empty (for example, after a password or permission change), click **Event Bulletin → 2. Turn on auto-fetch** again.
- **Use a department or long-term Google account** to own the sheet, script and alerts. If the owner's account is removed, the timer stops.
- **Google Alerts can go quiet** if an alert is deleted or a query is too narrow. Check the alerts list on alerts.google.com every few months.
- **Published links are cached by Google** for a few minutes, so a new row may take that long to appear.
- **Do not publish** the Pending Review tab or "Entire document". Only the Events tab should be published.
- **The console message** `cdn.tailwindcss.com should not be used in production` is a harmless warning for this small site.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| Chip says "Built-in data" | `LIVE_FEED_URL` is empty or wrong. Re-copy the published link. |
| Chip says "Offline · showing last saved copy" | The link is wrong, publishing was stopped, or the network failed. |
| Approved event not visible | Check `status = Published`, and that `title`, `eventStart` and `deadline` are filled. Incomplete rows are skipped. Then wait a few minutes. |
| Event missing from a category filter | `category` isn't exactly one of the four names above. |
| Page looks old after an edit | Hard-reload with Ctrl+Shift+R. GitHub Pages can take 1–2 minutes. |
| "0 new candidates" every time | Alerts may have no new matches yet, or the words are not in `PLACE_WORDS` and `EVENT_WORDS`. Check **Executions** for errors. |
| Google Sites embed is blank | Use **Insert → Embed → By URL** with the `github.io` address, and make the repo public with Pages turned on. |
| Menu doesn't appear in the sheet | Reload the sheet and wait a few seconds. Check the script was saved. |

---

## 7. Privacy and safety

- The published CSV link is read-only and exposes only the Events tab, which is already shown on the public page. It cannot be used to change your data.
- Treat every column in the Events tab as public. Don't put private details in `notes`.
- Auto-fetched events always wait in Pending Review, so unverified or fake events are never published automatically.

---

## 8. Credits

Created and maintained by **Prof. Priyen S. Patel**, Academic & Innovation Mentor.
For educational use only.
