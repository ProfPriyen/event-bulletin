# Event Bulletin: Ahmedabad & Gandhinagar

A live notice board of hackathons, tech fests, conferences and meetups, with registration deadlines.
It runs on its own: it finds new events online, checks them, publishes the ones that pass, imports events from Excel files you drop in a Drive folder, and removes each event once it is over. The page is free to host and can be embedded in a Google Site.

> © 2026 Prof. Priyen S. Patel. For educational use only.

---

## 1. How it works

```
 Google News / Alerts ──> Apps Script checks ──pass──> Sheet "Events" (Published) ──> published CSV ──> web page
     (every 2 days)            │                              ^      ^                                  (every 10 min)
                               └─fail─> "Pending Review" ─────┘      │
                                        (reason in notes;            │
                                         set status = Published)     │
 Excel / CSV in Drive folder ──> imported every hour ────────────────┘
 Event's last day ends ──> hidden on the page at once, moved to "Archive" by the next hourly run
```

**Three ways an event goes live, all automatic once set up:**

| Route | What you do | What happens |
|---|---|---|
| Found online | Nothing | Checked automatically (see below). Passes → published. Fails → waits in **Pending Review** with the reason. |
| Excel / CSV | Drop the file in the Drive folder **Event Bulletin Inbox** | Imported within an hour. Complete rows are published, incomplete ones go to Pending Review, rows that match an existing event update it. |
| Sheet | Type a row in **Events**, or set a Pending Review row's status to **Published** | Live on the page within about 10 minutes. A Pending Review row is checked first and set back to Draft if something is missing. |

**What "verified" means for events found online.** An item is published without a person only if **all** of these hold:
1. An event date was found in the text and the event is not over.
2. A registration deadline was found ("last date", "register by", "deadline" …), it hasn't passed, and it isn't after the event.
3. The link is from a **trusted site** (event platforms such as Unstop, Devfolio, Internshala, or any `.ac.in` / `.edu.in` college site), **or** at least two different publishers report the same event.

No program can prove an event is real, so these rules are deliberately strict. Most news stories don't mention a deadline, so many items will still be held for you. You get an email listing what was published (so you can spot-check) and what was held. Set `AUTO_PUBLISH: false` in `Code.gs` to approve everything yourself.

**Removal.** The page hides an event as soon as its last day ends (Indian time). The hourly run then moves it to the **Archive** tab. Drafts whose event has passed are marked Rejected.

## 2. What's in this repository

| File | Purpose |
|---|---|
| `index.html` | The bulletin page. This is what GitHub Pages serves. |
| `Code.gs` | The Google Apps Script (paste into the sheet). v3.1: auto-verify and publish, Excel inbox import, hourly archive, publish by status, Tentative column. |
| `seed_events.csv` | Current list of 7 Ahmedabad–Gandhinagar events (checked 13 Dec 2026) to import into the sheet. 5 are marked Tentative. |
| `README.md` | This guide. |

---

## 3. Setup from scratch (about 30 minutes)

You need: one Google account (this owns the Sheet, Script and Alerts), one GitHub account, and edit rights to the Google Site.

### Step 1: Create the Google Sheet
1. Go to **sheets.new** and name it `Event Bulletin DB`.
2. Click **Extensions → Apps Script**. Delete the sample code, paste all of `Code.gs`, and press **Ctrl+S**. Optionally rename the project to `Event Bulletin`.
3. Return to the sheet and reload. After a few seconds an **Event Bulletin** menu appears.
4. Click **Event Bulletin → 1. Set up sheets**. Approve the permissions when asked: choose your account → **Advanced → Go to project → Select all → Allow**. All the permissions are needed: Sheets, Google Drive (for the Excel inbox folder), connecting to external services (to read the feeds), sending email (the digest) and running when you aren't present (for the timers).
5. Check that the **Events** and **Pending Review** tabs exist. If not, click the menu item again.
6. **For Excel (.xlsx) import only:** in Apps Script, click **Services (+)** in the left bar → **Drive API** → **Add**. CSV files and Google Sheets work without this.

### Step 2: Load the starter events
1. Open the **Events** tab and click cell **A1**.
2. **File → Import → Upload** and choose `seed_events.csv`.
3. Choose **Replace data at selected cell**. Untick **Convert text to numbers, dates and formulas**. Click **Import data**.
4. You should see 7 rows with `Published` in the status column, dates like `14-01-2027` and a `tentative` column with Yes or No.
5. Run **Event Bulletin → 1. Set up / repair sheets** once more. It adds any missing columns (such as `tentative`) at the end without moving your data.

### Step 3: Publish the Events tab as a link
1. **File → Share → Publish to web**.
2. In the first dropdown choose the **Events** tab (not "Entire document"). In the second choose **Comma-separated values (.csv)**.
3. Click **Publish** and copy the link.

### Step 4: Connect the page to the sheet
1. Open `index.html` in a text editor and find `const LIVE_FEED_URL = '';` in the CONFIGURATION block near the top of the scripts.
2. Paste your link between the quotes and save.
3. Open the file in a browser. The chip at the top should read **● Live · synced** followed by the time. "Built-in data" means the link is missing or wrong.

### Step 5: Check the keywords (no Alerts needed)
Searching is automatic. **Set up / repair sheets** creates a **Keywords** tab filled with defaults. Edit it any time instead of editing the code:

| type | meaning |
|---|---|
| `place` | an item must mention one of these (for example `ahmedabad`, `nirma`) |
| `event` | an item must also mention one of these (for example `hackathon`, `workshop`) |
| `domain` | tags an item with a field. Format `Name = word, word` (for example `Computer / IT = ai, software, cloud`). The domain with the most matching words wins, and no match means `General` |
| `fetch_domain` | which domains to bring in. Leave empty for all domains, or add `Computer / IT` for computer events only (items that match no domain keyword are then skipped) |
| `exclude` | items mentioning these are dropped (for example `cricket`, `recruitment`) |
| `search_place` | places to search for. Each one becomes a Google News search with the event terms |
| `search_query` | any extra search, for example `"GDG Ahmedabad" OR "DevFest Ahmedabad"` |
| `feed` | optional Google Alerts RSS link |

If a type has rows in the Keywords tab, those rows replace the built-in defaults for that type. Add a new college by adding it as both a `place` and a `search_place`.

### Step 6: Check the automation
1. **Set up / repair sheets** already turned on two timers: the search (every 2 days, about 7 AM) and the hourly import + archive. It also created the Drive folder **Event Bulletin Inbox**.
2. Click **Event Bulletin → Health check**. Both timers should say ON, and it shows the inbox folder link. If a timer says OFF, click **2. Turn on automation**.
3. Click **Event Bulletin → Fetch new events now** once to try it. Check **Run Log** for failed sources.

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

## 4. Everyday use

Nothing is required day to day. When you want to:

- **Add events from Excel:** use the same column names as the Events tab (order doesn't matter; extra columns are ignored). Dates as `2027-01-14` or `14/01/2027`. Put `Published` in `status` (or leave it blank) for rows that are ready. Drop the file into **Event Bulletin Inbox** in Google Drive (menu **Show Excel inbox folder link**). Within an hour it is imported and moved to the **Imported** subfolder. Use **Import Excel inbox now** to skip the wait. Your `event_bulletin_checked.xlsx` workbook already has the right format.
- **Fix a held event:** open **Pending Review**. The `notes` column says why it was held. Fill in what's missing (`eventStart`, `deadline`, `category` are required), then set `status` to **Published**. It moves to Events immediately.
- **Correct a live event:** edit its row in **Events**, or drop an Excel file with the same title (or `sourceUrl`). Non-empty cells in the file overwrite the sheet.
- **Remove an event early:** set its `status` to `Archived` or `Rejected`.
- **Reject a candidate:** select it → **Event Bulletin → Reject selected rows**. It is never fetched again.

Archive rows older than a year are deleted for good. Change `PURGE_ARCHIVE_AFTER_DAYS` in `Code.gs` (set `0` to keep history forever). `ARCHIVE_AFTER_DAYS: 0` means an event leaves the Events tab the day after it ends.

### Column guide (Events tab)

| Column | Notes |
|---|---|
| `id` | Number, filled automatically when you approve. |
| `status` | Only `Published` rows appear on the page. Others: `Draft`, `Rejected`, `Archived`. |
| `title` | **Required.** |
| `host`, `venue` | Organiser and place. |
| `eventStart`, `eventEnd` | **`eventStart` required.** `14-01-2027`, `14/01/2027` (day first) or `2027-01-14`. Leave `eventEnd` blank for one-day events. |
| `deadline` | **Required.** Same formats as above (counts to 11:59 PM IST), or add a time: `14-01-2027 18:00`. |
| `domain` | Field of the event: `Computer / IT`, `Electrical / Electronics`, `Mechanical / Automobile`, `Civil / Architecture`, `Management / Business`, `Startup / Innovation` or `General`. Sits right next to `category`. Filled in automatically from the search keywords (the domain with the most matches). If nothing matches, `DEFAULT_DOMAIN` in `Code.gs` is used (`Computer / IT`). Editable with the dropdown. The page shows it as a badge and filter |
| `category` | **Must be exactly one of:** `Hackathon`, `Conference`, `Meetup`, `Tech Fest / Expo`. Otherwise the category filter won't find it. |
| `audience`, `fee`, `prizes`, `summary`, `description`, `notes` | Optional text shown on the card and the details window. |
| `tracks` | Comma-separated list. |
| `sourceUrl` | Link to the event page. Shown on the card as **Event Page** (otherwise the page offers a Google search). Use a full `https://` link. |
| `tentative` | `Yes` or `No`. **Yes** shows an amber **TENTATIVE** badge, a "Verification required" note on the card and a warning in Event Details, and the event appears under the **Tentative** filter. Use it when dates or the deadline come from one listing or past editions. Events published automatically are always Yes. |
| `eventDateText` (optional extra column) | Overrides the date text shown, for example `Feb 6–7, 2027 (Virtual: Jan 2)`. |

Keep the date columns formatted as **Plain text** so the sheet never changes your dates into another format. Always write the day first (`04-12-2026` is 4 December).

---

## 5. What you may need to change by hand

| When | What to change | Where |
|---|---|---|
| New academic session | Nothing. The "Session" label updates itself every June | – |
| Events change a lot | Paste the contents of `seed_events.csv` (or a CSV download of the Events tab) into `BUILTIN_CSV`. These events only show if the sheet has never loaded on that device | `index.html` |
| You stopped publishing and published again | Paste the new link into `LIVE_FEED_URL` and commit | `index.html` |
| You want more or fewer searches | Add or delete rows in the **Keywords** tab | Sheet |
| Trust another site for auto-publishing | Add a `trusted` row (for example `konfhub.com`) | Keywords tab |
| Stop auto-publishing | Set `AUTO_PUBLISH: false` | `Code.gs` |
| Keep ended events on the page | Set `HIDE_ENDED_EVENTS = false` | `index.html` |
| Results include the wrong places, or miss events | Edit the `place`, `event` and `exclude` rows | Keywords tab |
| Too many or too few candidates per run | Change `MAX_NEW_PER_RUN` | `Code.gs` |
| Change how often it searches or imports | Change `FETCH_EVERY_DAYS` or `MAINTAIN_EVERY_HOURS`, then run **Turn on automation** again | `Code.gs` |
| Change how often the page checks the sheet | Edit `LIVE_REFRESH_MS` (milliseconds) | `index.html` |
| Change the mentor's name, title or email | Edit `MENTOR` in the CONFIGURATION block. The banner, footer, share text and **Ask Mentor** button update from it | `index.html` |
| Change the footer copyright name | Edit the `site-footer` and `print-footer` blocks | `index.html` |
| After changing any file on GitHub | Reload with **Ctrl+Shift+R** | Browser |
| After changing `Code.gs` | Save in Apps Script. No redeploy is needed for the menu and trigger | Apps Script |

### Keeping it running
- **Check the timer now and then.** Open **Apps Script → Executions**. If runs are failing, open the error message. If the Triggers list is empty (for example, after a password or permission change), click **Event Bulletin → 2. Turn on automation** again.
- **Use a department or long-term Google account** to own the sheet, script and alerts. If the owner's account is removed, the timer stops.
- **Google News search is an unofficial feed.** It has worked for years but Google could change it. If **Run Log** shows errors for every search, add Google Alerts feeds as a backup (`feed` rows in Keywords).
- **Published links are cached by Google** for a few minutes, so a new row may take that long to appear.
- **Do not publish** the Pending Review tab or "Entire document". Only the Events tab should be published.
- **Styles are built into the page.** `index.html` carries its own compiled CSS (Tailwind v3), so it loads fast and needs no outside style script. Editing text, events or settings needs nothing extra.

### Changing the design
Only needed if you add **new** Tailwind class names that the page doesn't already use (existing ones keep working). On any computer with Node.js:

```
npm i -D tailwindcss@3
npx tailwindcss -c tailwind.config.js -i in.css -o out.css --minify
```
`in.css` holds the three `@tailwind base; @tailwind components; @tailwind utilities;` lines. `tailwind.config.js` sets `content: ['index.html']` and the colours and fonts used by the page. Paste `out.css` into the `<style id="tw">` block.

- **Security headers.** The page sets a Content-Security-Policy that only allows Google Fonts and Google Sheets/Apps Script connections. If you change `LIVE_FEED_URL` to another host, add it to `connect-src` in that `<meta>` tag.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| Chip says "Built-in data" | `LIVE_FEED_URL` is empty or wrong. Re-copy the published link. |
| Chip says "Offline · showing last saved copy" | The link is wrong, publishing was stopped, or the network failed. |
| Excel file not imported | Check **Run Log** for the error. `.xlsx` needs the Drive API service (Setup step 1.6). The file must have `title` and `eventStart` columns. |
| Approved event not visible | Check `status = Published`, and that `title`, `eventStart` and `deadline` are filled. Incomplete rows are skipped. Then wait a few minutes. |
| Event missing from a category filter | `category` isn't exactly one of the four names above. |
| Page looks old after an edit | Hard-reload with Ctrl+Shift+R. GitHub Pages can take 1–2 minutes. |
| "0 new candidates" every time | There may be no new matches yet, or the words are not in the `place` and `event` rows of the Keywords tab. Check **Run Log** and **Executions** for errors. |
| Dates show as `04/12/2026` in the CSV | The date cells were not plain text. Select the date columns → **Format → Number → Plain text**, then retype the dates as `YYYY-MM-DD`. |
| Google Sites embed is blank | Use **Insert → Embed → By URL** with the `github.io` address, and make the repo public with Pages turned on. |
| Menu doesn't appear in the sheet | Reload the sheet and wait a few seconds. Check the script was saved. |

---

## 7. Privacy and safety

- The published CSV link is read-only and exposes only the Events tab, which is already shown on the public page. It cannot be used to change your data.
- Treat every column in the Events tab as public. Don't put private details in `notes`.
- Events found online are published automatically only when they pass all three checks in section 1. Everything else waits for a person. You receive an email listing each automatically published event so you can spot-check it, and you can switch auto-publishing off with `AUTO_PUBLISH: false`.

---

## 8. Credits

Created and maintained by **Prof. Priyen S. Patel**, Academic & Innovation Mentor.
For educational use only.
