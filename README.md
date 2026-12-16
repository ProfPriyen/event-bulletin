# Event Bulletin: Ahmedabad & Gandhinagar

A live notice board of hackathons, tech fests, conferences and meetups for students, with registration deadlines.

Once set up, it runs on its own. It finds new events online, fills in their details, publishes the ones that pass its checks and imports events from Excel files you drop in a Drive folder. It removes each event when it is over. The page is free to host on GitHub Pages and can be embedded in a Google Site.

> © 2026 Prof. Priyen S. Patel. For educational use only.

---

## Contents

1. [How it works](#1-how-it-works)
2. [Files](#2-files)
3. [Setup (about 30 minutes)](#3-setup-about-30-minutes)
4. [Everyday use](#4-everyday-use)
5. [Column guide](#5-column-guide)
6. [Settings you can change](#6-settings-you-can-change)
7. [Keeping it running](#7-keeping-it-running)
8. [Troubleshooting](#8-troubleshooting)
9. [Privacy and safety](#9-privacy-and-safety)

---

## 1. How it works

```
 Google News + Bing News + Alerts      Excel / CSV dropped in Drive folder
          │  (every 2 days)                      │  (every hour)
          ▼                                      ▼
   Apps Script: filter ─ fill details ─ check ───┤
          │ passes                    │ fails    │
          ▼                           ▼          │
   Sheet "Events" (Published) ◄── "Pending Review" (reason in notes;
          │                        set status to Published to approve)
          ▼
   Published CSV link ──► web page (index.html, checks every 10 minutes)
          │
   Event's last day ends ──► hidden on the page at once, moved to "Archive" within the hour
```

### Three ways an event goes live

| Route | What you do | What happens |
|---|---|---|
| Found online | Nothing | Details are filled in and checked (below). Passes: published. Fails: waits in **Pending Review** with the reason. |
| Excel / CSV | Drop the file in the Drive folder **Event Bulletin Inbox** | Imported within an hour. Complete rows are published, incomplete rows go to Pending Review, and rows matching an existing event update it. |
| Sheet | Type a row in **Events**, or set a Pending Review row's `status` to **Published** | Live within about 10 minutes. A Pending Review row is checked first and set back to Draft if something required is missing. |

### How missing details are filled in

News headlines rarely include dates or venues, so for each new item the script:

1. **Opens the event's own page.** Bing News, Google Alerts and older Google News links lead there. Event platforms (Unstop, Devfolio, KonfHub, college sites and others) embed start date, end date, venue and organiser in a standard format, and the script reads it.
2. **Reads the page text** for phrases such as "will be held on", "last date to register", "Venue:" and "Organised by".
3. **Optionally asks Gemini (AI)** to read the page and fill what is still blank. Turn it on with **Event Bulletin → Set AI key** and a free key from aistudio.google.com. Gemini is told never to guess dates. It also holds back items that are not student events or not in Gujarat.
4. **Assumes a deadline** only when the event date is known but no deadline is published: 1 day before the event (`ASSUME_DEADLINE_DAYS_BEFORE`). The event is then marked **Tentative**. This also applies when you approve a row or import Excel with a blank deadline.
5. **Uses the place mentioned** when no venue is found, for example "Nirma University, Gujarat (venue to be confirmed)".

**Only trustworthy items are added.** An item is written to the sheet only if at least one real detail was found: venue, registration deadline, start date or end date. An assumed deadline or a "venue to be confirmed" placeholder does not count. Items with nothing found are skipped (the Run Log shows how many) and looked at again on the next run, so you never have to check empty rows by hand. Items that have details but no event date wait in Pending Review, because the page needs a date to sort events and remove them when they end.

### Only student events

Business and government events are not for students, even when they happen in Gandhinagar. Vibrant Gujarat Global Summit, investor summits, MoU signings, roadshows and trade fairs are on the `exclude` list. Items that are not hackathon-type (conferences, summits, meetups) must also mention students, colleges, universities, developers, IEEE/CSI or similar (`student` rows in the Keywords tab). A hackathon held *at* such a summit, like the Gujarat SpaceTech Hackathon finale, still counts.

Existing sheets get the new exclude words added once, automatically. Rows the script added earlier that fail this rule are marked **Rejected** by the hourly cleanup (or **Remove duplicate events**), with the reason in `notes`. Rows you added yourself are never touched by this rule.

### Duplicates

The same event is often reported many times under different headlines. An item counts as a duplicate of an event already in the sheet (Events, Pending Review or Archive) or found earlier in the same run when:

- the link is the same, or
- the titles are nearly identical, or
- they share the event's own name (a capitalised word such as "HackIEEE", "SpaceTech" or "Vibrant") and the dates match within 2 days, or one of them has no date yet. Generic words ("hackathon", "2027", "registration"), news words ("held", "inaugurate", "January", "countries"), venues ("Mahatma Mandir") and college or city names don't count as a name.

The check runs twice: when an item is found, and again after its dates are filled in. Duplicates are never added. Every hour, and from **Event Bulletin → Remove duplicate events**, the script also cleans up any duplicates already in the sheet. It keeps the best copy (published, confirmed, most details) and marks the others **Rejected** with a note naming the copy it kept.

### Online hackathons

Online and virtual hackathons usually don't mention a Gujarat city, so they have their own rule. An item is accepted if it mentions an online word (`online`, `virtual`, `remote`, `hybrid`, `pan India` …) **and** a hackathon word (`hackathon`, `ideathon`, `datathon`, `coding challenge` …). The script also runs a few extra searches for national online hackathons. Such events get the venue **Online** (unless the page gives one) and an **Online** badge on the card. Edit the `online`, `online_event` and `online_query` rows in the Keywords tab, or set `ONLINE_ENABLED: false` in `Code.gs` to stay local only.

### What "checked" means for events found online

An item is published without a person only if **all** of these hold:

1. An event date is known and the event is not over.
2. A registration deadline is known (found or assumed), has not passed and is not after the event.
3. The link is from a **trusted site** (Unstop, Devfolio, Internshala, any `.ac.in` / `.edu.in` college site and others in the `trusted` list), **or** at least two different publishers report the same event.

Every event published this way is marked **Tentative**, and you get an email listing what was published (to spot-check) and what was held. Set `AUTO_PUBLISH: false` in `Code.gs` to approve everything yourself.

### Tentative events

`tentative` sits right after `status` and is **Yes by default**: new items, imported rows and approvals with a blank cell all count as Yes. When `tentative` is **Yes**, the page shows a dashed amber **Tentative** badge. The card says "Verification required" and the details window asks students to check the official page before registering. These events also appear under the **Tentative** filter. Change it to **No** once you have confirmed the details, and the label disappears.

### Removal

The page hides an event as soon as its last day ends (Indian time). The hourly run then moves it from **Events** to **Archive**. Drafts whose event has passed are marked Rejected. Archive rows older than a year are deleted.

---

## 2. Files

| File | Purpose |
|---|---|
| `index.html` | The bulletin page served by GitHub Pages. Self-contained: its own CSS, no build step. |
| `Code.gs` | Google Apps Script (v3.6) to paste into the sheet: search, detail filling, checks, auto-publish, Excel import, archiving, email digest. |
| `seed_events.csv` | Current list of 7 Ahmedabad–Gandhinagar events (checked 13 Dec 2026), 5 marked Tentative. Import it into the Events tab. |
| `README.md` | This guide. |

---

## 3. Setup (about 30 minutes)

You need one Google account (it owns the sheet and script; a department account is best), one GitHub account and edit rights to the Google Site.

### Step 1: Create the sheet and script
1. Go to **sheets.new** and name it `Event Bulletin DB`.
2. Click **Extensions → Apps Script**. Delete the sample code, paste all of `Code.gs` and press **Ctrl+S**.
3. **For .xlsx import only:** in Apps Script, click **Services (+)** → **Drive API** → **Add**. CSV files and Google Sheets work without this.
4. Return to the sheet and reload it. An **Event Bulletin** menu appears after a few seconds.
5. Click **Event Bulletin → 1. Set up / repair sheets** and approve the permissions: choose your account → **Advanced → Go to project → Select all → Allow**. The script needs Sheets, Drive (inbox folder), external requests (news feeds and event pages), email (digest) and background running (timers).
6. Check that the **Events**, **Pending Review**, **Keywords** and **Run Log** tabs exist.

### Step 2: Load the events
1. Open the **Events** tab and click cell **A1**.
2. **File → Import → Upload** and choose `seed_events.csv`.
3. Choose **Replace data at selected cell** (not "Insert new sheet"), untick **Convert text to numbers, dates and formulas**, and click **Import data**.
   If you already imported it as a new tab such as `seed_events`, step 5 fixes that: it renames that tab to **Events** and moves in anything from the old Events tab. The published link keeps working.
4. You should see 7 rows with `Published` in `status`, dates such as `14-01-2027` and a `tentative` column.
5. Run **Event Bulletin → 1. Set up / repair sheets** again. It puts `tentative` right after `status` and `domain` right after `category` (moving existing columns with their data), adds any other missing columns and restores the dropdowns. This also updates an older sheet that had `tentative` at the end.

### Step 3: Publish the Events tab
1. **File → Share → Publish to web**.
2. First dropdown: the **Events** tab (not "Entire document"). Second dropdown: **Comma-separated values (.csv)**.
3. Click **Publish** and copy the link.

### Step 4: Connect the page
1. Open `index.html` in a text editor and find the **SETTINGS** block near the end of the file.
2. Paste the link between the quotes of `const LIVE_FEED_URL = '…';` and save.

### Step 5: Check the keywords
**Set up / repair sheets** fills a **Keywords** tab with defaults. Edit it any time instead of editing code. If a type has rows here, they replace the built-in defaults for that type.

| type | meaning |
|---|---|
| `place` | an item must mention one of these (for example `ahmedabad`, `nirma`) |
| `event` | it must also mention one of these (for example `hackathon`, `workshop`) |
| `exclude` | items mentioning these are dropped (for example `cricket`, `recruitment`) |
| `search_place` | each becomes a Google News and a Bing News search together with the event words |
| `search_query` | any extra search, for example `"GDG Ahmedabad" OR "DevFest Ahmedabad"` |
| `feed` | an optional Google Alerts RSS link (these give direct article links, which helps detail filling) |
| `domain` | field tagging, as `Name = word, word`. The field with the most matching words wins |
| `fetch_domain` | fields to bring in. Empty means all fields |
| `trusted` | sites whose events may be auto-published on their own, for example `konfhub.com` |
| `online` | words that mark an online event (accepted without a Gujarat place) |
| `online_event` | event words an online item must also mention, for example `hackathon` |
| `online_query` | extra searches for online events, for example `"online hackathon" India students` |
| `student` | conferences, summits and meetups must mention one of these (for example `students`, `college`, `developers`) |

To add a college, add it as both a `place` and a `search_place`. To keep the focus on Ahmedabad–Gandhinagar, delete other cities from `search_place`.

### Step 6: Check the automation
1. **Set up** turned on two timers: the search (every 2 days, around 7 AM) and the hourly import + archive. It also created the Drive folder **Event Bulletin Inbox**.
2. Click **Event Bulletin → Health check**. Both timers should say ON. It also shows the inbox link and whether AI is on.
3. Optional: **Event Bulletin → Set AI key** and paste a Gemini key.
4. Click **Event Bulletin → Fetch new events now** to try it. The message shows how many were published, held for review and skipped for having no venue or dates. Check **Run Log** for any failed source.

### Step 7: Put the page on GitHub Pages
1. On github.com create a **public** repository (for example `event-bulletin`). A free account publishes Pages only from public repositories. Nothing in these files is secret.
2. **Add file → Upload files**: `index.html` (with your link), `Code.gs`, `seed_events.csv`, `README.md`. Click **Commit changes**.
3. **Settings → Pages**: Source **Deploy from a branch**, Branch **main**, Folder **/ (root)**, **Save**.
4. After about a minute your address appears: `https://<username>.github.io/<repository>/`. Open it. Under the title it should say **Live, updated** and the time.

Opening `index.html` directly from your computer shows "Offline list", because Google blocks those requests. Always check on the GitHub Pages address.

### Step 8: Embed in Google Sites
1. Open the Site in edit mode → **Insert → Embed → By URL**.
2. Paste the GitHub Pages address → **Insert**.
3. Make the embed full width and tall, then **Publish**.

---

## 4. Everyday use

Nothing is required day to day. When you want to:

- **Add events from Excel:** use the Events tab column names (order doesn't matter; extra columns are ignored). Write dates day first (`14-01-2027` or `14/01/2027`). Put `Published` in `status`, or leave it blank, for rows that are ready. Drop the file into **Event Bulletin Inbox** (menu **Show Excel inbox folder link**). Within an hour it is imported and moved to the **Imported** subfolder. **Import Excel inbox now** skips the wait.
- **Approve a held event:** open **Pending Review**. The `notes` column says why it was held. Fill in what is missing (`eventStart` and `category`; `deadline` is assumed if blank), then set `status` to **Published**. The row moves to the **Events** tab at once. If something required is still missing, the status goes back to Draft and the cell turns red with the reason as a note (hover over it). Rows left as Published, for example after pasting, are moved by the hourly run or by **Event Bulletin → Publish all rows marked Published**.
- **Confirm a tentative event:** check the official page, correct anything wrong, then set `tentative` to **No**. In an Excel update, write **No**, because blank cells never overwrite existing values.
- **Correct a live event:** edit its row in **Events**, or drop an Excel file with the same title or `sourceUrl`. Non-empty cells in the file replace the sheet values.
- **Remove an event early:** set its `status` to `Archived` or `Rejected`.
- **Remove duplicates now:** **Event Bulletin → Remove duplicate events**. The extra copies become Rejected, with a note naming the copy that was kept.
- **Reject a candidate:** select its row(s) → **Event Bulletin → Reject selected rows**. It is never fetched again.

---

## 5. Column guide

| Column | Notes |
|---|---|
| `id` | Filled automatically. |
| `status` | Only `Published` rows appear on the page. Others: `Draft`, `Rejected`, `Archived`. |
| `tentative` | Right after `status`. `Yes` (default, also when blank) or `No`. Set **No** after checking the official page (see section 1). |
| `title` | **Required.** |
| `host`, `venue` | Organiser and place. Filled automatically when found. |
| `eventStart`, `eventEnd` | **`eventStart` required.** `14-01-2027`, `14/01/2027` or `2027-01-14`. Leave `eventEnd` blank for one-day events. |
| `deadline` | Same formats. Counts to 11:59 PM IST, or add a time: `14-01-2027 18:00`. If blank, it is assumed 1 day before the event and the event is marked Tentative. |
| `category` | One of `Hackathon`, `Conference`, `Meetup`, `Tech Fest / Expo`. |
| `domain` | Field: `Computer / IT`, `Electrical / Electronics`, `Mechanical / Automobile`, `Civil / Architecture`, `Management / Business`, `Startup / Innovation` or `General`. Shown as a badge and in the page's **Field** filter. |
| `audience`, `fee`, `summary`, `description`, `prizes`, `notes` | Optional text for the card and the details window. A team size in brackets in `audience`, such as "(teams of 2-4)", appears as a badge. |
| `tracks` | Comma-separated topics. |
| `sourceUrl` | Full `https://` link to the event page. Used for the **Event page** button. Without it, the page offers a Google search. |
| `eventDateText` | Optional extra column that replaces the date text shown, for example `6–7 Feb 2027 (online round 2 Jan)`. |

Keep the date columns formatted as **Plain text** (Set up does this) so the sheet never converts your dates. Always write the day first: `04-12-2026` is 4 December.

---

## 6. Settings you can change

| To | Change | Where |
|---|---|---|
| Change the mentor's name, title or email | `MENTOR` in the SETTINGS block | `index.html` |
| Show another field first when the page opens | `DEFAULT_FIELD` (a field name, or `'all'`) | `index.html` |
| Keep ended events on the page | `HIDE_ENDED_EVENTS = false` | `index.html` |
| Check the sheet more or less often | `LIVE_REFRESH_MS` (milliseconds) | `index.html` |
| Use a new published link | Paste it into `LIVE_FEED_URL` and upload the file again | `index.html` |
| Update the offline backup list | Paste the contents of `seed_events.csv` into `BUILTIN_CSV`. It only shows if the sheet has never loaded on that device | `index.html` |
| Change the copyright line | The `<footer class="panel foot">` and `print-foot` lines | `index.html` |
| Change colours | The variables in `:root` at the top of the `<style>` block | `index.html` |
| Stop auto-publishing | `AUTO_PUBLISH: false` | `Code.gs` |
| Never assume a deadline | `ASSUME_DEADLINE_DAYS_BEFORE: 0` | `Code.gs` |
| Turn Bing search off | `BING_NEWS_ENABLED: false` | `Code.gs` |
| Turn AI on or off | Menu **Set AI key** (empty = off). Update `AI_MODEL` if Google retires the model name | Sheet / `Code.gs` |
| Change how often it searches or imports | `FETCH_EVERY_DAYS`, `MAINTAIN_EVERY_HOURS`, then menu **2. Turn on automation** | `Code.gs` |
| Get more or fewer candidates per run | `MAX_NEW_PER_RUN` | `Code.gs` |
| Change how long history is kept | `PURGE_ARCHIVE_AFTER_DAYS` (`0` = forever) | `Code.gs` |
| Change who receives the digest email | `NOTIFY_EMAIL` (`'me'`, an address, or `''` for none) | `Code.gs` |
| Trust another site | Add a `trusted` row | Keywords tab |
| Stop accepting online events | `ONLINE_ENABLED: false` | `Code.gs` |
| Make duplicate matching stricter or looser | `SIMILARITY_LIMIT` (title overlap, default 0.8) | `Code.gs` |

After editing `Code.gs`, just save it in Apps Script. After uploading a new `index.html`, reload the page with **Ctrl+Shift+R**.

---

## 7. Keeping it running

- **Look at Health check once a month.** If a timer says OFF (for example after a password change), click **2. Turn on automation**.
- **Use a department or long-term account** as the owner. If the owner's account is removed, the timers stop.
- **News feeds are unofficial.** Google and Bing could change them. If **Run Log** shows errors for every "News:" or "Bing:" source, add Google Alerts feeds (`feed` rows) or set `BING_NEWS_ENABLED: false`.
- **Published links are cached by Google** for a few minutes, so a change can take a short while to appear.
- **Publish only the Events tab**, never Pending Review or "Entire document".
- **Security:** the page only connects to Google Fonts and Google Sheets / Apps Script (Content-Security-Policy in the `<head>`). If you move the data to another host, add it to `connect-src` there.

---

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| Page says "Offline list" | `LIVE_FEED_URL` is empty or wrong, or you opened the file from your computer. Re-copy the published link and test on GitHub Pages. |
| Page says "Offline, last updated …" | Publishing was stopped or the network failed. The page keeps showing the last list it loaded. |
| Approved rows never reach the page | The tab you published must be the one named **Events**. If your tab is called `seed_events` (from importing the CSV as a new sheet), run **1. Set up / repair sheets**: it renames it to Events and moves in the rows from the other Events tab. |
| Event not on the page | `status` must be `Published`, and `title` and `eventStart` must be filled. Also check the **Field** and **Month** filters, and that the event has not already ended. |
| A business event (summit, investment, MoU) appeared | Run **Remove duplicate events**: it rejects such rows the script added. To block a specific event name, add an `exclude` row with it. |
| The same event appears twice | Run **Event Bulletin → Remove duplicate events** (it also runs every hour). If two different events were merged by mistake, set the rejected one back to `Published` and give it a more specific title. |
| Event missing from a type filter | `category` is not one of the four names. |
| Dates look wrong | Write the day first and keep the date columns as **Plain text** (Format → Number → Plain text). |
| Excel file not imported | See **Run Log**. `.xlsx` needs the Drive API service (Setup step 1.3). The file needs `title` and `eventStart` columns. |
| Few new items, many "skipped: no venue or dates found" in Run Log | Normal for news headlines: only items with real details are added. Add Google Alerts feeds or a Gemini key to find more details. |
| "0 new candidates" every time | No new matches yet, or the words are missing from the `place` / `event` rows. Check **Run Log** and **Apps Script → Executions**. |
| Page looks old after an upload | Reload with Ctrl+Shift+R. GitHub Pages can take 1–2 minutes. |
| Google Sites embed is blank | Use **Insert → Embed → By URL** with the `github.io` address, and make sure the repository is public with Pages on. |
| Menu missing in the sheet | Reload the sheet and wait a few seconds. Check that the script was saved. |

---

## 9. Privacy and safety

- The published CSV link is read-only and shows only the Events tab, which is already public on the page.
- Treat every Events column as public. Don't put private details in `notes`.
- Events found online are auto-published only after the checks in section 1, always marked Tentative and listed in your email digest. Switch this off with `AUTO_PUBLISH: false`.
- A Gemini key is stored in the script's private properties, not in the sheet or on the page.

---

Created and maintained by **Prof. Priyen S. Patel**, Academic & Innovation Mentor. For educational use only.
