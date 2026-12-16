/**
 * Event Bulletin - Backend (Google Apps Script)  |  v3.6
 * (c) 2026 Prof. Priyen S. Patel. For educational use only.
 * ------------------------------------------------------------------------------
 * FULLY AUTOMATIC PIPELINE
 *   A. Every FETCH_EVERY_DAYS days: search Google News / Alerts, keep Gujarat event items, then
 *      CHECK each one. Items that pass every check are published straight to "Events"
 *      (AUTO_PUBLISH). The rest wait in "Pending Review" with the reason they were held.
 *   B. Every hour: import any Excel / CSV / Google Sheet dropped in the Drive folder
 *      "Event Bulletin Inbox", and move events whose last day has ended to "Archive".
 *   C. In the sheet: set a Pending Review row's status to "Published" and it is checked and
 *      moved to Events at once (no menu needed). Editing Events directly also works.
 * The web page hides an event as soon as its last day ends, even before the hourly run.
 * TRUST RULE: an item found online is written to the sheet ONLY if at least one real detail was found
 *   (venue, registration deadline, start date or end date). Items with nothing found are skipped and
 *   looked at again next run. Assumed deadlines and "venue to be confirmed" do not count.
 * TENTATIVE (the column right after status) is Yes by default. Set it to No once you have checked the
 *   event on its official site; the page then removes the Tentative label.
 * DATES: 2027-01-14, 14-01-2027 and 14/01/2027 are all accepted (day first).
 * DETAILS: for each new item the script opens the event page and fills in dates, deadline, venue and
 *   organiser (from the page's event data or its text). With a Gemini API key (menu: Set AI key) it
 *   also asks Gemini to read the page. If only the deadline is missing, it is assumed to be
 *   ASSUME_DEADLINE_DAYS_BEFORE day(s) before the event and the event is marked Tentative.
 *
 * DUPLICATES: an item is the same event as an existing one when the URL matches, the titles are nearly
 *   identical, or they share the event's distinctive name (e.g. "HackIEEE") with matching dates. Checked
 *   before and after details are filled in; existing duplicates are cleaned up every hour (kept: the most
 *   complete / confirmed copy; others become Rejected with a note).
 * STUDENT RULE: business / government events (investment summits such as Vibrant Gujarat, MoUs,
 *   roadshows) are excluded, and non-hackathon items must mention students, colleges or developers.
 * ONLINE: online/virtual hackathons that mention no Gujarat place are also accepted (venue "Online").
 *
 * TABS:  Events (published) | Pending Review | Archive | Keywords (editable) | Run Log
 * KEYWORDS types: place, event, exclude, search_place, search_query, feed, domain, fetch_domain, trusted.
 */

// Business / government events that are not for students (added to "exclude"; also added once to an existing Keywords tab).
const BUSINESS_EXCLUDES_ = ['vibrant gujarat summit', 'vibrant gujarat global summit', 'global summit', 'investor summit',
  'investors summit', 'investment', 'investments', 'mou', 'mous', 'roadshow', 'road show',
  'trade fair', 'trade show', 'business summit', 'partner country', 'delegation', 'b2b'];
const KEYWORD_UPDATE_ID_ = 'kw-3.6';                              // bump when new default keywords must reach existing sheets

const CONFIG = {
  EVENTS_SHEET: 'Events',
  PENDING_SHEET: 'Pending Review',
  KEYWORDS_SHEET: 'Keywords',
  LOG_SHEET: 'Run Log',
  TIMEZONE: 'Asia/Kolkata',

  // --- 1. Automatic keyword search (Google News RSS, no account or key needed) ---
  SEARCH_ENABLED: true,
  SEARCH_WINDOW_DAYS: 30,                       // only look at stories from the last N days
  SEARCH_PLACES: ['Ahmedabad', 'Gandhinagar', 'Gujarat', 'Vadodara', 'Surat', 'Rajkot', 'GTU', 'DA-IICT',
                  'Nirma University', 'IIT Gandhinagar', 'PDEU', 'CEPT', 'CHARUSAT', 'Parul University',
                  'Marwadi University', 'SVNIT', 'Adani University', 'IIM Ahmedabad', 'NFSU', 'GLS University',
                  'MS University Baroda'],
  SEARCH_EVENT_TERMS: ['hackathon', 'techfest', 'tech fest', 'conference', 'summit', 'workshop', 'meetup',
                       'symposium', 'bootcamp', 'webinar'],
  SEARCH_EXTRA_QUERIES: ['"GDG Ahmedabad" OR "DevFest Ahmedabad"', '"Smart India Hackathon" Gujarat',
                         'SSIP Gujarat hackathon', 'Gujarat ideathon OR datathon OR codeathon'],

  // --- 2. Optional Google Alerts RSS links (still supported) ---
  FEEDS: [
    // 'https://www.google.com/alerts/feeds/XXXXXXXX/YYYYYYYY',
  ],

  // --- 3. Filters: an item needs one PLACE word AND one EVENT word, no EXCLUDE word, and a wanted DOMAIN ---
  PLACE_WORDS: ['ahmedabad', 'gandhinagar', 'gujarat', 'vadodara', 'surat', 'rajkot', 'gtu', 'da-iict',
                'nirma', 'iit gandhinagar', 'pdeu', 'pandit deendayal', 'cept', 'charusat', 'parul university',
                'marwadi', 'svnit', 'baroda', 'adani university', 'iim ahmedabad', 'nfsu', 'gls university'],
  EVENT_WORDS: ['hackathon', 'techfest', 'tech fest', 'devfest', 'conference', 'summit', 'workshop', 'meetup',
                'symposium', 'codeathon', 'competition', 'bootcamp', 'expo', 'ideathon', 'datathon',
                'webinar', 'seminar', 'challenge'],
  // Domain tagging: "Name = keywords". The domain with the most matching keywords wins; none = General.
  DOMAIN_RULES: [
    'Computer / IT = hackathon, codeathon, datathon, devfest, techfest, tech fest, gdg, coding, programming, software, developer, computer, computer science, computing, information technology, ai, generative ai, genai, llm, artificial intelligence, machine learning, deep learning, data science, data analytics, big data, cloud, aws, azure, google cloud, cyber, cybersecurity, cyber security, ethical hacking, devops, full stack, web development, app development, android, python, java, blockchain, iot, open source',
    'Electrical / Electronics = electrical, electronics, embedded, vlsi, semiconductor, power system, renewable energy, solar, drone, robotics, automation, arduino, microcontroller, pcb',
    'Mechanical / Automobile = mechanical, automobile, automotive, cad, 3d printing, manufacturing, thermal, cfd, mechatronics, aerospace, go-kart, baja, formula student, electric vehicle, ev',
    'Civil / Architecture = civil, construction, structural, architecture, urban planning, smart city, surveying, bim',
    'Management / Business = management, business, marketing, finance, mba, leadership, hr, case study, business plan, supply chain, e-commerce, banking',
    'Startup / Innovation = startup, start-up, innovation, incubator, incubation, pitch, ideathon, venture, funding, ssip, entrepreneurship, entrepreneur'
  ],
  // Which domains to bring in. [] = all domains (they are tagged, so you can approve what you need).
  // For computer-field only use: ['Computer / IT']
  FETCH_DOMAINS: [],
  // Used when no domain keyword matches an event. Set to 'General' if you prefer.
  DEFAULT_DOMAIN: 'Computer / IT',
  EXCLUDE_WORDS: ['cricket', 'ipl', 'murder', 'arrested', 'accident', 'sensex', 'stock market', 'vacancy',
                  'recruitment', 'admit card', 'result declared', 'election'].concat(BUSINESS_EXCLUDES_),
  // Items that are not hackathon-type must mention one of these, so business conferences stay out.
  STUDENT_WORDS: ['student', 'students', 'college', 'colleges', 'university', 'universities', 'campus', 'engineering',
                  'institute', 'school', 'youth', 'developer', 'developers', 'gdg', 'devfest', 'coding', 'programmers',
                  'ieee', 'acm', 'csi', 'techfest', 'tech fest', 'fresher', 'freshers', 'innovators', 'researchers',
                  'research scholars', 'faculty', 'b.tech', 'btech', 'mca', 'bca', 'diploma'],
  MAX_ITEM_AGE_DAYS: 45,                        // ignore stories older than this

  // --- 3b. Online events (no Gujarat place needed) ---
  ONLINE_ENABLED: true,
  ONLINE_WORDS: ['online', 'virtual', 'remote', 'hybrid', 'pan india', 'pan-india', 'nationwide', 'across india'],
  ONLINE_EVENT_WORDS: ['hackathon', 'codeathon', 'ideathon', 'datathon', 'buildathon', 'coding challenge', 'coding contest'],
  ONLINE_QUERIES: ['"online hackathon" India students', '"virtual hackathon" India', 'national online hackathon registration open',
                   'online ideathon OR datathon India students'],

  // --- 4. Behaviour ---
  MAX_NEW_PER_RUN: 40,
  FETCH_EVERY_DAYS: 2,                          // how often the timer runs (1 = daily, 2 = every two days, 7 = weekly)
  SIMILARITY_LIMIT: 0.8,                        // title word-overlap above this = duplicate
  ARCHIVE_AFTER_DAYS: 0,                        // 0 = an event moves to Archive the day after its last day
  PURGE_ARCHIVE_AFTER_DAYS: 365,                // Archive rows older than this are deleted for good (0 = keep forever)
  EXPIRE_DRAFTS_AFTER_DAYS: 30,                 // unreviewed candidates older than this -> Rejected
  PURGE_REJECTED_AFTER_DAYS: 120,               // rejected rows older than this are deleted
  NOTIFY_EMAIL: 'me',                           // 'me' = sheet owner, '' = no email, or an address
  NOTIFY_MIN_NEW: 1,                            // send the digest when at least this many events are published or held
  ARCHIVE_SHEET: 'Archive',

  // --- 5. Automatic verification and publishing ---
  // An auto-fetched item is published without a person only if ALL of these hold:
  //   event date found and not past | registration deadline found, not past, not after the event |
  //   source is a TRUSTED site, OR at least AUTO_PUBLISH_MIN_SOURCES different publishers report it.
  AUTO_PUBLISH: true,                           // false = everything waits in Pending Review (old behaviour)
  AUTO_PUBLISH_MIN_SOURCES: 2,
  TRUSTED_SOURCES: ['internshala.com', 'unstop.com', 'devfolio.co', 'devpost.com', 'hackerearth.com', 'hack2skill.com',
                    'konfhub.com', 'commudle.com', 'gdg.community.dev', 'meetup.com', 'knowafest.com', 'sih.gov.in',
                    'aicte-india.org', 'ssipgujarat.in', 'gtu.ac.in', 'ac.in', 'edu.in', 'hackathon.odoo.com'],

  // --- 5b. Filling in missing details ---
  BING_NEWS_ENABLED: true,                      // second news search whose links open the real article page
  ENRICH_PAGES: true,                           // open each new item's page to read dates, deadline, venue, organiser
  ENRICH_MAX_PER_RUN: 30,
  ASSUME_DEADLINE_DAYS_BEFORE: 1,               // no deadline published -> this many days before the event (0 = never assume)
  AI_MODEL: 'gemini-2.5-flash',                 // used only if a Gemini API key is set (menu: Set AI key)
  AI_MAX_PER_RUN: 15,

  // --- 6. Excel / CSV import from Google Drive ---
  IMPORT_ENABLED: true,
  IMPORT_FOLDER_NAME: 'Event Bulletin Inbox',    // created in your Drive by "Set up"; processed files go to its "Imported" subfolder
  MAINTAIN_EVERY_HOURS: 1                        // how often import + archive run
};

const CATEGORIES = ['Hackathon', 'Conference', 'Meetup', 'Tech Fest / Expo'];
const STATUSES = ['Published', 'Draft', 'Rejected', 'Archived'];
const DOMAINS = ['Computer / IT', 'Electrical / Electronics', 'Mechanical / Automobile', 'Civil / Architecture', 'Management / Business', 'Startup / Innovation', 'General'];
// "domain" sits right next to "category". Existing sheets are migrated by setupSheets() without losing data.
const BASE_HEADERS = ['id', 'status', 'tentative', 'title', 'host', 'venue', 'eventStart', 'eventEnd', 'deadline',
                      'category', 'domain', 'audience', 'fee', 'summary', 'description', 'prizes', 'tracks', 'notes', 'sourceUrl'];
const HEADERS = BASE_HEADERS;                       // existing sheets are rearranged by name, data is kept
const PENDING_HEADERS = HEADERS.concat(['foundOn']);
const YES_NO = ['Yes', 'No'];
const KEYWORD_TYPES = { place: 'PLACE_WORDS', event: 'EVENT_WORDS', exclude: 'EXCLUDE_WORDS',
                        search_place: 'SEARCH_PLACES', search_query: 'SEARCH_EXTRA_QUERIES', feed: 'FEEDS',
                        domain: 'DOMAIN_RULES', fetch_domain: 'FETCH_DOMAINS', trusted: 'TRUSTED_SOURCES',
                        online: 'ONLINE_WORDS', online_event: 'ONLINE_EVENT_WORDS', online_query: 'ONLINE_QUERIES',
                        student: 'STUDENT_WORDS' };
const DATE_COLS = ['eventStart', 'eventEnd', 'deadline', 'foundOn', 'archivedOn'];

/* =============================== MENU =============================== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Event Bulletin')
    .addItem('1. Set up / repair sheets', 'setupSheets')
    .addItem('Fetch new events now', 'fetchFeeds')
    .addItem('Import Excel inbox now', 'importInbox')
    .addItem('Show Excel inbox folder link', 'showInbox')
    .addItem('Archive ended events now', 'autoMaintain')
    .addItem('Fill blank domains', 'fillBlankDomains')
    .addItem('Remove duplicate events', 'removeDuplicates')
    .addSeparator()
    .addItem('Approve selected rows (in Pending Review)', 'approveSelected')
    .addItem('Publish all rows marked Published', 'publishMarked')
    .addItem('Reject selected rows (in Pending Review)', 'rejectSelected')
    .addSeparator()
    .addItem('2. Turn on automation', 'installTrigger')
    .addItem('Turn off automation', 'removeTrigger')
    .addItem('Health check', 'healthCheck')
    .addItem('Set AI key (optional)', 'setAiKey')
    .addToUi();
}

/* =============================== SETUP =============================== */
function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  adoptImportedTab_(ss);
  ss.setSpreadsheetTimeZone(CONFIG.TIMEZONE);
  prepSheet_(ss, CONFIG.EVENTS_SHEET, HEADERS);
  prepSheet_(ss, CONFIG.PENDING_SHEET, PENDING_HEADERS);
  prepKeywords_(ss);
  fillDomains_(ss);
  const log = ss.getSheetByName(CONFIG.LOG_SHEET) || ss.insertSheet(CONFIG.LOG_SHEET);
  if (log.getLastRow() === 0) {
    log.getRange(1, 1, 1, 6).setValues([['time', 'sources', 'items seen', 'new candidates', 'errors', 'seconds']])
      .setFontWeight('bold').setBackground('#e6f4f1');
    log.setFrozenRows(1);
  }
  if (CONFIG.IMPORT_ENABLED) inboxFolder_();                      // create the Drive inbox folder
  installTrigger();
  toast_('Setup complete. Automation is on. Drop Excel files into the "' + CONFIG.IMPORT_FOLDER_NAME + '" Drive folder.');
}

function prepSheet_(ss, name, headers) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  placeDomainColumn_(sh);                                         // tentative after status, domain after category
  const head = ensureColumns_(sh, headers);
  sh.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#e6f4f1');
  sh.setFrozenRows(1);
  const rows = Math.max(sh.getMaxRows() - 1, 1);
  const col = h => head.indexOf(h) + 1;
  ['eventStart', 'eventEnd', 'deadline', 'foundOn'].forEach(h => { // keep dates as plain text
    if (col(h)) sh.getRange(2, col(h), rows, 1).setNumberFormat('@');
  });
  setList_(sh.getRange(2, col('status'), rows, 1), STATUSES);
  setList_(sh.getRange(2, col('category'), rows, 1), CATEGORIES);
  setList_(sh.getRange(2, col('domain'), rows, 1), DOMAINS);
  setList_(sh.getRange(2, col('tentative'), rows, 1), YES_NO);
  return sh;
}

// Writes headers on an empty sheet; on an existing sheet only appends the missing ones at the end,
// so existing columns and their data never shift. Returns the final header row.
function ensureColumns_(sh, headers) {
  if (sh.getLastColumn() < 1 || !headerRow_(sh).some(String)) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    return headers.slice();
  }
  const head = headerRow_(sh);
  const missing = headers.filter(h => head.indexOf(h) < 0);
  if (missing.length) {
    const start = head.length + 1;
    if (sh.getMaxColumns() < start + missing.length - 1) sh.insertColumnsAfter(sh.getMaxColumns(), start + missing.length - 1 - sh.getMaxColumns());
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
  }
  return head.concat(missing);
}

function prepKeywords_(ss) {
  const sh = ss.getSheetByName(CONFIG.KEYWORDS_SHEET) || ss.insertSheet(CONFIG.KEYWORDS_SHEET);
  if (sh.getLastRow() < 1) {
    sh.getRange(1, 1, 1, 2).setValues([['type', 'value']]).setFontWeight('bold').setBackground('#e6f4f1');
    sh.setFrozenRows(1);
    sh.setColumnWidth(2, 380);
  }
  sh.getRange(1, 4).setValue('Types: place, event, exclude, search_place, search_query, feed, domain ("Name = word, word"), fetch_domain (blank = all domains), trusted (site that can auto-publish, e.g. unstop.com), online / online_event / online_query (online hackathons).')
    .setFontStyle('italic');
  // Update the dropdown FIRST: an older sheet only allows the old types, so new rows would be rejected.
  setList_(sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), 1), Object.keys(KEYWORD_TYPES));
  if (sh.getLastRow() > 1) {                                      // retire the old "topic" type (replaced by domain)
    const types = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (let i = types.length - 1; i >= 0; i--) if (String(types[i][0]).trim().toLowerCase() === 'topic') sh.deleteRow(i + 2);
  }
  addKeywordUpdates_(sh);
  const have = {};                                                // add defaults only for types not present yet
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(r => have[String(r[0]).trim().toLowerCase()] = true);
  const rows = [];
  Object.keys(KEYWORD_TYPES).forEach(t => { if (!have[t]) (CONFIG[KEYWORD_TYPES[t]] || []).forEach(v => rows.push([t, v])); });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
}

// Adds new default "exclude" words to an existing Keywords tab once (rows you delete later stay deleted).
function addKeywordUpdates_(sh) {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('KW_UPDATE') === KEYWORD_UPDATE_ID_ || sh.getLastRow() < 2) { props.setProperty('KW_UPDATE', KEYWORD_UPDATE_ID_); return; }
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  const hasExclude = rows.some(r => String(r[0]).trim().toLowerCase() === 'exclude');
  if (hasExclude) {
    const have = rows.filter(r => String(r[0]).trim().toLowerCase() === 'exclude').map(r => String(r[1]).trim().toLowerCase());
    const add = BUSINESS_EXCLUDES_.filter(w => have.indexOf(w) < 0).map(w => ['exclude', w]);
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 2).setValues(add);
  }
  props.setProperty('KW_UPDATE', KEYWORD_UPDATE_ID_);
}
function ensureKeywords_(ss) {
  const sh = ss.getSheetByName(CONFIG.KEYWORDS_SHEET);
  if (sh && PropertiesService.getScriptProperties().getProperty('KW_UPDATE') !== KEYWORD_UPDATE_ID_) prepKeywords_(ss);
}

function setList_(range, list) {
  range.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build());
}

// If the CSV was imported as a new tab (e.g. "seed_events"), that tab becomes "Events".
// Its published link keeps working (renaming keeps the tab id). Rows already in an "Events" tab are moved into it.
function adoptImportedTab_(ss) {
  const seed = ss.getSheets().find(sh => /^seed[\s_-]*events?$/i.test(sh.getName().trim()));
  if (!seed) return;
  const ev = ss.getSheetByName(CONFIG.EVENTS_SHEET);
  if (ev && ev.getSheetId() !== seed.getSheetId()) {
    if (ev.getLastRow() > 1) {                                    // keep anything already approved
      const sHead = ensureColumns_(seed, headerRow_(ev).filter(String));
      const eHead = headerRow_(ev);
      const vals = ev.getRange(2, 1, ev.getLastRow() - 1, eHead.length).getValues();
      writeRows_(seed, sHead, vals.map(r => sHead.map(h => { const i = eHead.indexOf(h); return i < 0 ? '' : fmt_(r[i]); })));
    }
    ss.deleteSheet(ev);
  }
  const oldName = seed.getName();
  seed.setName(CONFIG.EVENTS_SHEET);
  toast_('The imported tab "' + oldName + '" is now the Events tab. Its published link still works.');
}

/* ============================ SETTINGS =============================== */
// Defaults from CONFIG; any type present in the Keywords tab replaces that default list.
function getSettings_() {
  const s = {};
  Object.keys(KEYWORD_TYPES).forEach(t => s[KEYWORD_TYPES[t]] = (CONFIG[KEYWORD_TYPES[t]] || []).slice());
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.KEYWORDS_SHEET);
  if (sh && sh.getLastRow() > 1) {
    const found = {};
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(r => {
      const t = String(r[0]).trim().toLowerCase(), v = String(r[1]).trim();
      if (KEYWORD_TYPES[t] && v) (found[KEYWORD_TYPES[t]] = found[KEYWORD_TYPES[t]] || []).push(v);
    });
    Object.keys(found).forEach(k => s[k] = found[k]);
  }
  return s;
}

/* ============================ AUTO-FETCH ============================= */
function fetchFeeds() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  const t0 = Date.now();
  try {
    const ss = SpreadsheetApp.getActive();
    const events = ss.getSheetByName(CONFIG.EVENTS_SHEET) || prepSheet_(ss, CONFIG.EVENTS_SHEET, HEADERS);
    const pending = ss.getSheetByName(CONFIG.PENDING_SHEET) || prepSheet_(ss, CONFIG.PENDING_SHEET, PENDING_HEADERS);
    [events, pending].forEach(placeDomainColumn_);
    ensureColumns_(events, HEADERS); ensureColumns_(pending, PENDING_HEADERS);
    ensureKeywords_(ss);
    const cfg = getSettings_();
    const sources = buildSources_(cfg);
    if (!sources.length) { toast_('No keywords or feeds configured. Check the Keywords tab.'); return; }

    const filt = {
      place: wordRegex_(cfg.PLACE_WORDS), event: wordRegex_(cfg.EVENT_WORDS),
      domains: parseDomainRules_(cfg.DOMAIN_RULES), fetchDomains: cfg.FETCH_DOMAINS,
      exclude: cfg.EXCLUDE_WORDS.length ? wordRegex_(cfg.EXCLUDE_WORDS) : null,
      online: CONFIG.ONLINE_ENABLED && cfg.ONLINE_WORDS.length ? wordRegex_(cfg.ONLINE_WORDS) : null,
      onlineEvent: wordRegex_(cfg.ONLINE_EVENT_WORDS),
      student: cfg.STUDENT_WORDS.length ? wordRegex_(cfg.STUDENT_WORDS) : null
    };
    const known = existingKeys_(events, pending, ss.getSheetByName(CONFIG.ARCHIVE_SHEET));
    const today = ymd_(new Date());
    const added = [], errors = [];
    let seen = 0;

    const pool = [];                                              // every relevant item seen, for cross-checking
    fetchSources_(sources).forEach(r => {
      if (r.error) { errors.push(r.source.label + ': ' + r.error); return; }
      r.items.forEach(it => {
        seen++;
        const hay = it.title + ' ' + it.summary;
        if (relevant_(hay, filt)) pool.push(it);
        if (added.length >= CONFIG.MAX_NEW_PER_RUN) return;
        const row = candidate_(it, r.source, filt, known, today);
        if (row) added.push(row);
      });
    });

    let enriched = 0;
    try { enriched = enrichCandidates_(added, filt, today); } catch (e) { errors.push('Details lookup: ' + e.message); }
    const publish = [], hold = [];
    let skipped = 0, dupes = 0;
    const kept = [];                                             // second duplicate check, now that dates are known
    added.forEach(row => {
      if (isSameEvent_(row, known.records) || kept.some(k => isSameEvent_(row, [recordOf_(k)]))) { dupes++; return; }
      kept.push(row);
    });
    kept.forEach(row => {
      if (row._over) return;                                     // page showed the event has already happened
      if (!row._evidence) {                                      // nothing trustworthy found: don't add, retry next run
        skipped++;
        delete known.urls[row.sourceUrl];
        return;
      }
      assumeDeadline_(row);
      const v = verify_(row, pool, cfg.TRUSTED_SOURCES, today);
      if (CONFIG.AUTO_PUBLISH && v.ok) {
        row.notes = 'Auto-published after checks (' + v.why + '). ' + row.notes;
        row.tentative = 'Yes';
        publish.push(row);
      } else {
        row.notes = (v.problems.length ? 'Held: ' + v.problems.join('; ') + '. ' : '') + row.notes;
        hold.push(row);
      }
    });
    const pHead = headerRow_(pending);
    if (hold.length) writeRows_(pending, pHead, hold.map(row => pHead.map(h => row[h] || '')));
    if (publish.length) publishRecords_(ss, publish);
    archiveOld_(ss, events);
    purgeArchive_(ss);
    cleanupPending_(pending, today);
    let imp = null;
    if (CONFIG.IMPORT_ENABLED) { try { imp = importInbox_(ss); } catch (e) { errors.push('Excel import: ' + e.message); } }
    writeLog_(ss, sources.length, seen, publish.length + hold.length, errors.concat(skipped ? [skipped + ' skipped: no venue or dates found'] : [], dupes ? [dupes + ' duplicates ignored'] : []), (Date.now() - t0) / 1000, publish.length);
    if (publish.length + hold.length >= CONFIG.NOTIFY_MIN_NEW) notify_(publish, hold);
    toast_(publish.length + ' published, ' + hold.length + ' held for review, ' + skipped + ' skipped (no venue or dates found), ' + dupes + ' duplicate(s) ignored.' + (imp && imp.files ? ' Excel: ' + importSummary_(imp) + '.' : '') +
           (errors.length ? ' ' + errors.length + ' problem(s), see Run Log.' : ''));
  } finally {
    lock.releaseLock();
  }
}

function buildSources_(cfg) {
  const src = [];
  if (CONFIG.SEARCH_ENABLED) {
    const terms = '(' + CONFIG.SEARCH_EVENT_TERMS.map(t => /\s/.test(t) ? '"' + t + '"' : t).join(' OR ') + ')';
    const queries = cfg.SEARCH_PLACES.map(p => ({ label: p, q: (/\s/.test(p) ? '"' + p + '"' : p) + ' ' + terms }))
      .concat(cfg.SEARCH_EXTRA_QUERIES.map(q => ({ label: q, q: q })))
      .concat(CONFIG.ONLINE_ENABLED ? cfg.ONLINE_QUERIES.map(q => ({ label: 'Online: ' + q, q: q })) : []);
    queries.forEach(x => src.push({ label: 'News: ' + x.label, url: newsUrl_(x.q) }));
    if (CONFIG.BING_NEWS_ENABLED) queries.forEach(x => src.push({ label: 'Bing: ' + x.label, url: bingUrl_(x.q) }));
  }
  cfg.FEEDS.forEach((u, i) => src.push({ label: 'Alert ' + (i + 1), url: u }));
  return src;
}
function bingUrl_(query) {
  return 'https://www.bing.com/news/search?q=' + encodeURIComponent(query) + '&format=rss&setlang=en-IN&cc=IN&qft=sortbydate%3d%221%22';
}

function newsUrl_(query) {
  return 'https://news.google.com/rss/search?q=' + encodeURIComponent(query + ' when:' + CONFIG.SEARCH_WINDOW_DAYS + 'd') +
         '&hl=en-IN&gl=IN&ceid=IN:en';
}

// Parallel fetch with a sequential fallback and one retry for temporary errors.
function fetchSources_(sources) {
  const opts = { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EventBulletin/2.0)' } };
  let resp;
  try { resp = UrlFetchApp.fetchAll(sources.map(s => Object.assign({ url: s.url }, opts))); }
  catch (e) { resp = sources.map(s => { try { return UrlFetchApp.fetch(s.url, opts); } catch (err) { return { error: String(err) }; } }); }
  return sources.map((s, i) => {
    let r = resp[i];
    if (r && !r.error && (r.getResponseCode() >= 500 || r.getResponseCode() === 429)) {
      Utilities.sleep(1500);
      try { r = UrlFetchApp.fetch(s.url, opts); } catch (e) { r = { error: String(e) }; }
    }
    if (!r || r.error) return { source: s, error: (r && r.error) || 'no response' };
    if (r.getResponseCode() !== 200) return { source: s, error: 'HTTP ' + r.getResponseCode() };
    try { return { source: s, items: parseFeed_(r.getContentText()) }; }
    catch (e) { return { source: s, error: 'parse error: ' + e }; }
  });
}

function parseFeed_(xml) {
  const root = XmlService.parse(xml).getRootElement();
  const items = [];
  if (root.getName() === 'feed') {                                // Atom (Google Alerts)
    const ns = root.getNamespace();
    root.getChildren('entry', ns).forEach(e => {
      const link = e.getChild('link', ns), content = e.getChild('content', ns) || e.getChild('summary', ns);
      items.push({
        title: clean_(e.getChildText('title', ns)),
        url: realUrl_(link && link.getAttribute('href') ? link.getAttribute('href').getValue() : ''),
        summary: clean_(content ? content.getText() : ''),
        published: toDate_(e.getChildText('published', ns) || e.getChildText('updated', ns)), publisher: ''
      });
      items[items.length - 1].domain = host_(items[items.length - 1].url);
    });
  } else {                                                        // RSS 2.0 (Google News)
    const ch = root.getChild('channel');
    (ch ? ch.getChildren('item') : []).forEach(e => {
      const pub = clean_(e.getChildText('source') || '');
      const srcEl = e.getChild('source'), srcUrl = srcEl && srcEl.getAttribute('url') ? srcEl.getAttribute('url').getValue() : '';
      let title = clean_(e.getChildText('title'));
      if (pub && title.slice(-(pub.length + 3)) === ' - ' + pub) title = title.slice(0, -(pub.length + 3));
      items.push({
        title: title, url: realUrl_(e.getChildText('link') || ''),
        summary: clean_(e.getChildText('description') || ''), published: toDate_(e.getChildText('pubDate')), publisher: pub,
        domain: host_(srcUrl || e.getChildText('link') || '')
      });
    });
  }
  return items.filter(i => i.title && i.url);
}

// Returns a Pending Review row object, or null if the item should be skipped.
function candidate_(it, source, filt, known, today) {
  const hay = it.title + ' ' + it.summary;
  if (it.published && Date.now() - it.published.getTime() > CONFIG.MAX_ITEM_AGE_DAYS * 86400000) return null;
  if (!relevant_(hay, filt)) return null;
  const online = !filt.place.test(hay);                           // accepted only through the online rule
  const matched = guessDomain_(hay, filt.domains);
  if (filt.fetchDomains.length && filt.fetchDomains.indexOf(matched) < 0) return null;   // unwanted domain
  const domain = matched || CONFIG.DEFAULT_DOMAIN;
  if (filt.exclude && filt.exclude.test(hay)) return null;
  if (isDuplicate_(it, known)) return null;
  if (isSameEvent_({ title: it.title, sourceUrl: it.url }, known.records)) return null;

  const g = guessDates_(hay, it.published || new Date());
  if (g && (g.end || g.start) < today) return null;               // event already over

  const dl = guessDeadline_(hay, it.published || new Date());
  known.urls[it.url] = true; known.titles.push(words_(it.title));
  return {
    status: 'Draft', tentative: 'Yes', title: it.title, category: guessCategory_(hay), domain: domain,
    eventStart: g ? g.start : '', eventEnd: g ? g.end : '', deadline: dl, summary: it.summary.slice(0, 300),
    _site: it.domain || '', _hay: hay, _online: online,
    notes: 'Auto-fetched (' + source.label + (it.publisher ? ', ' + it.publisher : '') + '). ' +
           (g || dl ? 'Dates were read from the text. ' : '') + 'Check venue and fee on the source page.',
    sourceUrl: it.url, foundOn: today
  };
}

// Finds "deadline: Dec 20", "last date to register is 20 Dec 2026", "register by Jan 5" ... -> yyyy-MM-dd or ''.
function guessDeadline_(text, ref) {
  const re = /(deadline|last date|register (?:by|before)|registrations? (?:close|closes|closing|ends?|open till|till)|apply (?:by|before)|submit (?:by|before)|submission deadline)/ig;
  let m;
  while ((m = re.exec(text))) {
    const g = guessDates_(text.slice(m.index + m[0].length, m.index + m[0].length + 45), ref);
    if (g) return g.start;
  }
  return '';
}

// The automatic "verification". Returns { ok, why, problems[] }.
function verify_(row, pool, trusted, today) {
  const problems = [];
  if (row._aiNo) problems.push(row._aiNo);
  if (row._over) problems.push('event is over');
  if (!row.eventStart) problems.push('no event date found');
  else if ((row.eventEnd || row.eventStart) < today) problems.push('event is over');
  if (!row.deadline) problems.push('no registration deadline found');
  else if (row.deadline.slice(0, 10) < today) problems.push('deadline has passed');
  else if (row.deadline.slice(0, 10) > (row.eventEnd || row.eventStart || '9999')) problems.push('deadline is after the event');
  if (CATEGORIES.indexOf(row.category) < 0) problems.push('unknown category');

  const w = words_(row.title), pubs = {};
  pool.forEach(it => { if (jaccard_(w, words_(it.title)) >= 0.5) pubs[String(it.domain || it.publisher || it.url).toLowerCase()] = true; });
  const nSrc = Object.keys(pubs).length;
  const site = trustedSite_(row._site, trusted);
  if (!site && nSrc < CONFIG.AUTO_PUBLISH_MIN_SOURCES)
    problems.push('only ' + nSrc + ' source(s) and not a trusted site (' + (row._site || 'unknown') + ')');
  return { ok: !problems.length, problems: problems, why: site ? 'trusted site ' + row._site : nSrc + ' independent sources' };
}
function trustedSite_(host, list) {
  host = String(host || '').toLowerCase();
  if (!host) return false;
  return (list || []).some(t => { t = String(t).trim().toLowerCase().replace(/^\.+/, ''); return t && (host === t || host.slice(-(t.length + 1)) === '.' + t); });
}
function host_(u) { const m = String(u || '').match(/^https?:\/\/([^\/?#:]+)/i); return m ? m[1].toLowerCase().replace(/^www\./, '') : ''; }

function guessCategory_(t) {
  t = t.toLowerCase();
  if (/hackathon|codeathon|ideathon|datathon/.test(t)) return 'Hackathon';
  if (/tech ?fest|expo|exhibition/.test(t)) return 'Tech Fest / Expo';
  if (/conference|summit|symposium|conclave/.test(t)) return 'Conference';
  return 'Meetup';
}

// Finds "Dec 20", "Dec 20-21, 2026", "20 Dec 2026" ... Returns {start, end} as yyyy-MM-dd, or null.
function guessDates_(text, ref) {
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  const day = '(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?';
  const rng = '(?:\\s*(?:-|\u2013|to)\\s*' + day + ')?';
  const yr = '(?:,?\\s*(20\\d\\d))?';
  let d1, d2, mm, yy, m = new RegExp('\\b' + mon + '\\s+' + day + rng + yr, 'i').exec(text);
  if (m) { mm = m[1]; d1 = m[2]; d2 = m[3]; yy = m[4]; }
  else if ((m = new RegExp('\\b' + day + rng + '\\s+' + mon + yr, 'i').exec(text))) { d1 = m[1]; d2 = m[2]; mm = m[3]; yy = m[4]; }
  if (!m) return null;
  const mi = MON[mm.slice(0, 3).toLowerCase()];
  let y = yy ? +yy : ref.getUTCFullYear();
  if (!yy && Date.UTC(y, mi, +d1) < ref.getTime() - 30 * 86400000) y++;
  const a = new Date(Date.UTC(y, mi, +d1)), b = new Date(Date.UTC(y, mi, +(d2 || d1)));
  if (a.getUTCMonth() !== mi || b.getUTCMonth() !== mi) return null;   // invalid day, e.g. "Feb 31"
  return { start: iso_(a), end: iso_(b < a ? a : b) };
}

// Puts the 'domain' column directly after 'category' in an existing sheet, keeping every row's data.
function placeDomainColumn_(sh) {
  placeColumnAfter_(sh, 'tentative', 'status');
  placeColumnAfter_(sh, 'domain', 'category');
}
// Moves (or inserts) column `name` directly after column `after`, keeping every row's data.
function placeColumnAfter_(sh, name, after) {
  if (sh.getLastColumn() < 1) return;
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const c = head.indexOf(after), d = head.indexOf(name);
  if (c < 0 || d === c + 1) return;
  if (d < 0) { sh.insertColumnAfter(c + 1); sh.getRange(1, c + 2).setValue(name); return; }
  try {
    sh.moveColumns(sh.getRange(1, d + 1, 1, 1), c + 2);
  } catch (e) {                                                   // fallback: copy, insert, delete the old column
    const vals = sh.getRange(1, d + 1, sh.getMaxRows(), 1).getValues();
    sh.insertColumnAfter(c + 1);
    sh.getRange(1, c + 2, vals.length, 1).setValues(vals);
    sh.deleteColumn(d + (d > c ? 2 : 1));
  }
}

// Fills blank domain cells (Events and Pending Review) from the row's own text.
function fillDomains_(ss) {
  const rules = parseDomainRules_(getSettings_().DOMAIN_RULES);
  [CONFIG.EVENTS_SHEET, CONFIG.PENDING_SHEET].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const dCol = head.indexOf('domain');
    if (dCol < 0) return;
    const col = n => head.indexOf(n);
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues();
    const out = vals.map(r => {
      if (String(r[dCol]).trim()) return [r[dCol]];
      const text = [r[col('title')], r[col('host')], r[col('summary')], r[col('tracks')]].join(' ');
      return [guessDomain_(text, rules) || CONFIG.DEFAULT_DOMAIN];
    });
    sh.getRange(2, dCol + 1, out.length, 1).setValues(out);
  });
}
// Public menu entry
function fillBlankDomains() { fillDomains_(SpreadsheetApp.getActive()); toast_('Blank domains filled.'); }

// "Computer / IT = ai, software, cloud"  ->  [{ name, res: [regex per keyword] }]
function parseDomainRules_(lines) {
  return lines.map(l => {
    const i = String(l).indexOf('=');
    if (i < 1) return null;
    const words = String(l).slice(i + 1).split(',').map(w => w.trim()).filter(Boolean);
    return { name: String(l).slice(0, i).trim(), res: words.map(w => wordRegex_([w])) };
  }).filter(r => r && r.res.length);
}
function guessDomain_(text, rules) {                              // most keyword matches wins, none = '' (caller applies the default)
  let best = '', max = 0;
  rules.forEach(r => { const n = r.res.filter(re => re.test(text)).length; if (n > max) { max = n; best = r.name; } });
  return best;
}

/* ===================== FILLING IN MISSING DETAILS ===================== */
// Opens each new item's page and fills blank fields. Returns how many items gained details.
function enrichCandidates_(rows, filt, today) {
  const todo = rows.filter(r => !/news\.google\.com/.test(r.sourceUrl)).slice(0, CONFIG.ENRICH_PAGES ? CONFIG.ENRICH_MAX_PER_RUN : 0);
  const pages = {};
  if (todo.length) {
    const opts = { muteHttpExceptions: true, followRedirects: true,
                   headers: { 'User-Agent': 'Mozilla/5.0 (compatible; EventBulletin/3.2)', 'Accept-Language': 'en-IN,en' } };
    let resp = [];
    try { resp = UrlFetchApp.fetchAll(todo.map(r => Object.assign({ url: r.sourceUrl }, opts))); } catch (e) { resp = []; }
    todo.forEach((r, i) => {
      const x = resp[i];
      if (!x || x.getResponseCode() !== 200) return;
      const type = String(x.getHeaders()['Content-Type'] || x.getHeaders()['content-type'] || '');
      if (type && !/html/i.test(type)) return;
      pages[r.sourceUrl] = x.getContentText().slice(0, 400000);
    });
  }
  let n = 0;
  rows.forEach(r => {
    const before = [r.eventStart, r.deadline, r.venue, r.host].join('|');
    const html = pages[r.sourceUrl];
    let text = r._hay || '';
    if (html) {
      const ev = jsonLdEvent_(html);
      if (ev) {
        if (!r.eventStart && ev.start) r.eventStart = ev.start;
        if (!r.eventEnd && ev.end) r.eventEnd = ev.end;
        if (!r.venue && ev.venue) r.venue = ev.venue;
        if (!r.host && ev.host) r.host = ev.host;
      }
      const meta = metaDescription_(html);
      text = pageText_(html);
      if (meta && (!r.summary || r.summary.length < 60 || r.summary === r.title)) r.summary = meta.slice(0, 300);
      fillFromText_(r, meta + ' . ' + text, today);
    }
    r._text = (r.title + ' . ' + (r.summary || '') + ' . ' + text).slice(0, 12000);
    if ([r.eventStart, r.deadline, r.venue, r.host].join('|') !== before) n++;
  });
  n += aiFill_(rows.filter(r => !r.eventStart || !r.deadline || !r.venue || !r.host), today);
  rows.forEach(r => {
    // Trust rule: at least one real detail must have been found (before any assumption or placeholder).
    r._evidence = !!(r.eventStart || r.eventEnd || r.deadline || r.venue);
    if (!r.venue) r.venue = r._online ? 'Online' : placeName_(r._hay || r.title, filt);
  });
  rows.forEach(r => {                                           // drop items that turned out to be over
    if (r.eventStart && (r.eventEnd || r.eventStart) < today) r._over = true;
    const c = guessCategory_(r.title + ' ' + (r.summary || ''));
    r.category = c !== 'Meetup' ? c : guessCategory_(r._text || r.title);
  });
  return n;
}

// Reads schema.org Event data that most event platforms embed in their pages.
function jsonLdEvent_(html) {
  const re = /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data; try { data = JSON.parse(m[1].trim()); } catch (e) { continue; }
    const stack = [].concat(data);
    while (stack.length) {
      const o = stack.shift();
      if (!o || typeof o !== 'object') continue;
      if (o['@graph']) stack.push.apply(stack, [].concat(o['@graph']));
      const type = [].concat(o['@type'] || []).join(' ');
      if (!/Event|Hackathon/i.test(type) || !o.startDate) continue;
      const loc = [].concat(o.location || [])[0] || {};
      const addr = loc.address || {};
      const venue = typeof loc === 'string' ? loc : [loc.name, typeof addr === 'string' ? addr : [addr.streetAddress, addr.addressLocality].filter(Boolean).join(', ')]
        .filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      const org = [].concat(o.organizer || [])[0];
      return {
        start: normDate_(String(o.startDate).slice(0, 10)), end: o.endDate ? normDate_(String(o.endDate).slice(0, 10)) : '',
        venue: clean_(venue).slice(0, 150), host: clean_(org ? (typeof org === 'string' ? org : org.name || '') : '').slice(0, 120)
      };
    }
  }
  return null;
}
function metaDescription_(html) {
  const m = html.match(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]*content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["'](?:og:)?description["']/i);
  return m ? clean_(m[1]) : '';
}
function pageText_(html) {
  return clean_(html.replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, ' . ')).slice(0, 20000);
}
// Regex reading of page text: event dates near date words, deadline, venue, organiser.
function fillFromText_(r, text, today) {
  const ref = new Date();
  const ok = g => g && g.start >= today && g.start <= ymd_(new Date(Date.now() + 400 * 86400000));
  if (!r.eventStart) {
    const re = /(event date|date of event|dates?\s*:|held on|will be held|scheduled (?:for|on)|takes place|happening on|starts? on|grand finale|from)\s*/ig;
    let m, g = null;
    while (!g && (m = re.exec(text))) { const t = guessDates_(text.slice(m.index + m[0].length, m.index + m[0].length + 60), ref); if (ok(t)) g = t; }
    if (!g) { const t = guessDates_(text.slice(0, 4000), ref); if (ok(t)) g = t; }
    if (g) { r.eventStart = g.start; if (!r.eventEnd && g.end !== g.start) r.eventEnd = g.end; }
  }
  if (!r.deadline) { const d = guessDeadline_(text, ref); if (d && d >= today) r.deadline = d; }
  if (!r.venue) { const v = text.match(/\b(?:venue|location|place)\s*[:\-]\s*([^.|\n]{4,120})/i); if (v) r.venue = v[1].trim(); }
  if (!r.host) {
    const h = text.match(/\b(?:organi[sz]ed by|hosted by|presented by|organi[sz]er\s*[:\-])\s*(?:the\s)?([A-Z][^.|\n,;()]{3,100})/);
    if (h) r.host = h[1].trim();
  }
}
// "Ahmedabad", "Nirma University" ... -> a readable venue hint when nothing better is known.
function placeName_(text, filt) {
  const m = String(text).match(filt.place);
  if (!m) return '';
  const name = m[0].replace(/^[^a-z0-9]+/i, '').trim().replace(/\b\w/g, c => c.toUpperCase()).replace(/\bIit\b/, 'IIT').replace(/\bGtu\b/, 'GTU');
  return /gujarat/i.test(name) ? 'Gujarat (venue to be confirmed)' : name + ', Gujarat (venue to be confirmed)';
}
// Deadline missing but event date known -> assume N days before and mark Tentative.
function assumeDeadline_(r) {
  const n = CONFIG.ASSUME_DEADLINE_DAYS_BEFORE;
  if (!n || r.deadline || !r.eventStart) return;
  const s = normDate_(r.eventStart);
  if (!s) return;
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - n * 86400000);
  r.deadline = iso_(d);
  r.tentative = 'Yes';
  r.notes = 'Deadline not published; assumed ' + n + ' day(s) before the event. ' + (r.notes || '');
}

/* ---------- Optional: Gemini reads the page (key stored in Script Properties) ---------- */
function aiKey_() { return PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY') || ''; }
function setAiKey() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Gemini API key (optional)', 'Paste a key from aistudio.google.com to let the script read event pages with AI.\nLeave empty and press OK to turn AI off.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const k = r.getResponseText().trim();
  if (k) PropertiesService.getScriptProperties().setProperty('GEMINI_API_KEY', k); else PropertiesService.getScriptProperties().deleteProperty('GEMINI_API_KEY');
  toast_(k ? 'AI key saved. New items will be read by ' + CONFIG.AI_MODEL + '.' : 'AI turned off.');
}
function aiFill_(rows, today) {
  const key = aiKey_();
  if (!key || !rows.length) return 0;
  let n = 0;
  for (const r of rows.slice(0, CONFIG.AI_MAX_PER_RUN)) {
    const prompt = 'Today is ' + today + ' (India). Read the text about a possible event and return JSON with keys: ' +
      'is_student_event (boolean: a hackathon, tech fest, expo, conference, workshop or meetup students can join), ' +
      'in_gujarat (boolean), is_online (boolean: can be joined online from anywhere in India), host, venue, start, end, deadline (registration deadline), category ' +
      '(one of "Hackathon", "Conference", "Meetup", "Tech Fest / Expo"). Dates as YYYY-MM-DD. ' +
      'Use "" for anything the text does not state. Never guess or invent dates.\n\nTEXT:\n' + r._text;
    let res;
    try {
      res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + CONFIG.AI_MODEL + ':generateContent', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
        payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0, responseMimeType: 'application/json' } })
      });
    } catch (e) { break; }
    if (res.getResponseCode() === 429) break;                     // rate limit: try the rest next run
    if (res.getResponseCode() !== 200) { console.warn('AI: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200)); break; }
    let j;
    try { j = JSON.parse(JSON.parse(res.getContentText()).candidates[0].content.parts[0].text); } catch (e) { continue; }
    if (Array.isArray(j)) j = j[0] || {};
    const before = [r.eventStart, r.deadline, r.venue, r.host].join('|');
    const d = k => normDate_(j[k] || '');
    if (!r.eventStart && d('start') >= today) r.eventStart = d('start');
    if (!r.eventEnd && d('end')) r.eventEnd = d('end');
    if (!r.deadline && d('deadline') >= today) r.deadline = d('deadline');
    if (!r.venue && j.venue) r.venue = clean_(j.venue).slice(0, 150);
    if (!r.host && j.host) r.host = clean_(j.host).slice(0, 120);
    if (j.is_student_event === false) r._aiNo = 'AI: not a student event';
    else if (j.in_gujarat === false && j.is_online !== true) r._aiNo = 'AI: not in Gujarat and not online';
    if (j.is_online === true && !r.venue) r.venue = 'Online';
    if ([r.eventStart, r.deadline, r.venue, r.host].join('|') !== before) n++;
    Utilities.sleep(800);
  }
  return n;
}

/* ====================== APPROVE / REJECT (menu) ====================== */
function approveSelected() {
  const ctx = pendingSelection_(); if (!ctx) return;
  const r = approveRows_(ctx.ss, ctx.pending, ctx.rows);
  toast_(r.done + ' event(s) published.' + (r.skipped.length ? ' Skipped: ' + r.skipped.join('; ') : ''));
}

// Checks rows of Pending Review and moves the complete ones to Events. Returns { done, skipped[] }.
function approveRows_(ss, pending, rows) {
  const pHead = headerRow_(pending), recs = [], ok = [], skipped = [];
  rows.slice().sort((a, b) => a - b).forEach(r => {
    const vals = pending.getRange(r, 1, 1, pHead.length).getValues()[0];
    const rec = {}; pHead.forEach((h, i) => { if (h) rec[h] = fmt_(vals[i]); });
    const bad = checkRecord_(rec);
    if (bad.length) { skipped.push('row ' + r + ' needs ' + bad.join(', ')); return; }
    recs.push(rec); ok.push(r);
  });
  if (recs.length) publishRecords_(ss, recs);
  ok.sort((a, b) => b - a).forEach(r => pending.deleteRow(r));     // bottom-up so rows don't shift
  return { done: ok.length, skipped: skipped };
}

// Required fields for a published event. Also normalises category, domain and dates in place.
function checkRecord_(rec) {
  const missing = [];
  ['eventStart', 'eventEnd', 'deadline'].forEach(k => rec[k] = normDate_(rec[k]));
  assumeDeadline_(rec);
  ['title', 'eventStart', 'deadline'].forEach(k => { if (!String(rec[k] || '').trim()) missing.push(k); });
  const cat = CATEGORIES.find(c => c.toLowerCase() === String(rec.category || '').trim().toLowerCase());
  if (!cat) missing.push('category'); else rec.category = cat;
  const dom = DOMAINS.find(d => d.toLowerCase() === String(rec.domain || '').trim().toLowerCase());
  rec.domain = dom || CONFIG.DEFAULT_DOMAIN;
  rec.tentative = /^(n|no|false|0|confirmed|verified)$/i.test(String(rec.tentative || '').trim()) ? 'No' : 'Yes';   // blank = Yes
  return missing;
}

// Appends records to Events with new ids and status Published.
function publishRecords_(ss, recs) {
  const events = ss.getSheetByName(CONFIG.EVENTS_SHEET), eHead = headerRow_(events);
  let nextId = Math.max(maxId_(events), maxId_(ss.getSheetByName(CONFIG.ARCHIVE_SHEET))) + 1;
  const rows = recs.map(rec => {
    checkRecord_(rec);
    rec.id = nextId++; rec.status = 'Published';
    return eHead.map(h => (h && rec[h] != null) ? rec[h] : '');
  });
  writeRows_(events, eHead, rows);
}

// Choosing "Published" in the status column of Pending Review publishes the row at once.
// The hourly run also publishes any row left as "Published" (pasted values, edits from apps).
function onEdit(e) {
  try {
    const sh = e.range.getSheet();
    if (sh.getName() !== CONFIG.PENDING_SHEET || e.range.getLastRow() < 2) return;
    const col = headerRow_(sh).indexOf('status') + 1;
    if (col < 1 || e.range.getColumn() > col || e.range.getLastColumn() < col) return;
    const rows = [];
    for (let r = Math.max(e.range.getRow(), 2); r <= e.range.getLastRow(); r++)
      if (String(sh.getRange(r, col).getValue()).trim().toLowerCase() === 'published') rows.push(r);
    if (rows.length) reportPublish_(e.source, sh, approveRows_(e.source, sh, rows));
  } catch (err) { console.warn('onEdit: ' + err); }
}
function publishMarked() { publishMarked_(SpreadsheetApp.getActive()); }
function publishMarked_(ss, quiet) {
  const sh = ss.getSheetByName(CONFIG.PENDING_SHEET);
  if (!sh || sh.getLastRow() < 2) return;
  const col = headerRow_(sh).indexOf('status') + 1;
  const rows = sh.getRange(2, col, sh.getLastRow() - 1, 1).getValues()
    .map((v, i) => String(v[0]).trim().toLowerCase() === 'published' ? i + 2 : 0).filter(Boolean);
  if (rows.length) reportPublish_(ss, sh, approveRows_(ss, sh, rows));
  else if (!quiet) toast_('No rows marked Published in Pending Review.');
}
// Incomplete rows go back to Draft with the reason as a note on the status cell, highlighted.
function reportPublish_(ss, sh, res) {
  const col = headerRow_(sh).indexOf('status') + 1;
  res.skipped.forEach(msg => {
    const r = +msg.match(/row (\d+)/)[1];
    sh.getRange(r, col).setValue('Draft').setNote('Not published: ' + msg.replace(/^row \d+ /, '') + '. Fill it in, then choose Published again.')
      .setBackground('#fdecea');
  });
  ss.toast(res.skipped.length ? res.done + ' published. Not published (see the red cells): ' + res.skipped.join('; ')
                              : res.done + ' event(s) moved to the Events tab.', 'Event Bulletin', 10);
}

function rejectSelected() {                                        // kept as "Rejected" so it is never fetched again
  const ctx = pendingSelection_(); if (!ctx) return;
  const col = headerRow_(ctx.pending).indexOf('status') + 1;
  ctx.rows.forEach(r => ctx.pending.getRange(r, col).setValue('Rejected'));
  toast_(ctx.rows.length + ' candidate(s) rejected.');
}

// Returns the selected data rows (several separate selections allowed), sorted bottom-up.
function pendingSelection_() {
  const ss = SpreadsheetApp.getActive(), pending = ss.getSheetByName(CONFIG.PENDING_SHEET);
  if (!pending || !ss.getSheetByName(CONFIG.EVENTS_SHEET)) { toast_('Run "Set up / repair sheets" first.'); return null; }
  if (ss.getActiveSheet().getName() !== CONFIG.PENDING_SHEET) { toast_('Open "Pending Review" and select the rows first.'); return null; }
  const list = ss.getActiveRangeList(), last = pending.getLastRow(), set = {};
  (list ? list.getRanges() : [ss.getActiveRange()]).forEach(rg => {
    for (let r = Math.max(rg.getRow(), 2); r <= Math.min(rg.getLastRow(), last); r++) set[r] = true;
  });
  const rows = Object.keys(set).map(Number).sort((x, y) => y - x);
  if (!rows.length) { toast_('Select one or more rows below the header.'); return null; }
  return { ss: ss, pending: pending, rows: rows };
}

/* ============================ JSON WEB APP =========================== */
function doGet() {
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.EVENTS_SHEET);
  const data = sh.getDataRange().getValues();
  const head = data.shift().map(String);
  const events = data.map(row => { const o = {}; head.forEach((h, i) => o[h] = fmt_(row[i])); return o; })
    .filter(o => String(o.status).toLowerCase() === 'published');
  return ContentService.createTextOutput(JSON.stringify({ updated: new Date().toISOString(), events: events }))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================== TRIGGER ============================== */
function installTrigger() {
  removeTrigger();
  ScriptApp.newTrigger('fetchFeeds').timeBased().everyDays(CONFIG.FETCH_EVERY_DAYS).atHour(7).create();
  ScriptApp.newTrigger('autoMaintain').timeBased().everyHours(CONFIG.MAINTAIN_EVERY_HOURS).create();
  toast_('Automation is on: search every ' + CONFIG.FETCH_EVERY_DAYS + ' day(s) at about 7 AM; Excel import and archiving every ' +
         CONFIG.MAINTAIN_EVERY_HOURS + ' hour(s).');
}
function removeTrigger() {
  ScriptApp.getProjectTriggers().filter(t => ['fetchFeeds', 'autoMaintain'].indexOf(t.getHandlerFunction()) > -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
}

// Hourly: import Excel inbox, archive ended events, tidy Pending Review.
function autoMaintain() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const ss = SpreadsheetApp.getActive(), events = ss.getSheetByName(CONFIG.EVENTS_SHEET);
    const pending = ss.getSheetByName(CONFIG.PENDING_SHEET);
    if (!events || !pending) return;
    [events, pending].forEach(placeDomainColumn_);
    ensureColumns_(events, HEADERS); ensureColumns_(pending, PENDING_HEADERS);
    let imp = null, err = '';
    if (CONFIG.IMPORT_ENABLED) { try { imp = importInbox_(ss); } catch (e) { err = 'Excel import: ' + e.message; } }
    ensureKeywords_(ss);
    publishMarked_(ss, true);                                     // rows set to Published that an edit trigger missed
    dedupeSheets_(ss);                                            // duplicates already in the sheet
    const moved = archiveOld_(ss, events);
    purgeArchive_(ss);
    cleanupPending_(pending, ymd_(new Date()));
    if ((imp && imp.files) || err) writeLog_(ss, 'Excel inbox', imp ? imp.rows : 0, imp ? imp.pending : 0,
                                              (imp ? imp.errors : []).concat(err ? [err] : []), 0, imp ? imp.published : 0);
    if (imp && imp.files) notifyImport_(imp);
    toast_((imp && imp.files ? 'Excel: ' + importSummary_(imp) + '. ' : '') + moved + ' ended event(s) archived.' + (err ? ' ' + err : ''));
  } finally { lock.releaseLock(); }
}

function healthCheck() {
  const ss = SpreadsheetApp.getActive(), cfg = getSettings_();
  const count = n => { const s = ss.getSheetByName(n); return s ? Math.max(s.getLastRow() - 1, 0) : 'missing'; };
  const log = ss.getSheetByName(CONFIG.LOG_SHEET);
  const last = log && log.getLastRow() > 1 ? log.getRange(log.getLastRow(), 1, 1, 5).getValues()[0].join('  |  ') : 'no runs yet';
  const handlers = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
  const trig = handlers.indexOf('fetchFeeds') > -1, maint = handlers.indexOf('autoMaintain') > -1;
  let inbox = 'off';
  if (CONFIG.IMPORT_ENABLED) { try { inbox = inboxFolder_().getUrl(); } catch (e) { inbox = 'error: ' + e.message; } }
  SpreadsheetApp.getUi().alert('Event Bulletin - health check',
    'Search timer: ' + (trig ? 'ON' : 'OFF (use "Turn on automation")') + '\n' +
    'Hourly import + archive: ' + (maint ? 'ON' : 'OFF (use "Turn on automation")') + '\n' +
    'Auto-publish: ' + (CONFIG.AUTO_PUBLISH ? 'ON (trusted site or ' + CONFIG.AUTO_PUBLISH_MIN_SOURCES + '+ sources)' : 'OFF') + '\n' +
    'Excel inbox: ' + inbox + '\n' +
    'AI details (Gemini): ' + (aiKey_() ? 'ON (' + CONFIG.AI_MODEL + ')' : 'off (optional: menu "Set AI key")') + '\n' +
    'Search sources: ' + buildSources_(cfg).length + '\n' +
    'Rows in Events (all statuses): ' + count(CONFIG.EVENTS_SHEET) + '\n' +
    'Rows in Pending Review: ' + count(CONFIG.PENDING_SHEET) + '\n' +
    'Email digest to: ' + (CONFIG.NOTIFY_EMAIL === 'me' ? Session.getEffectiveUser().getEmail() : (CONFIG.NOTIFY_EMAIL || 'off')) + '\n' +
    'Last run: ' + last, SpreadsheetApp.getUi().ButtonSet.OK);
}

/* ============================ MAINTENANCE ============================ */
function archiveOld_(ss, sh) {                                     // ended events -> Archive tab, removed from Events
  if (sh.getLastRow() < 2) return 0;
  const head = headerRow_(sh);
  const sCol = head.indexOf('status'), eCol = head.indexOf('eventEnd'), stCol = head.indexOf('eventStart');
  const today = ymd_(new Date());
  const cutoff = ymd_(new Date(Date.now() - CONFIG.ARCHIVE_AFTER_DAYS * 86400000));  // archive when last day < cutoff
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues();
  const move = [];
  rows.forEach((r, i) => {
    const st = String(r[sCol]).toLowerCase();
    const last = normDate_(fmt_(r[eCol])) || normDate_(fmt_(r[stCol]));
    if ((st === 'published' || st === 'archived') && last && last.slice(0, 10) < cutoff) {
      const rec = {}; head.forEach((h, k) => { if (h) rec[h] = fmt_(r[k]); });
      rec.status = 'Archived'; rec.archivedOn = today;
      move.push({ row: i + 2, rec: rec });
    }
  });
  if (!move.length) return 0;
  const arc = prepArchive_(ss), aHead = headerRow_(arc);
  writeRows_(arc, aHead, move.map(m => aHead.map(h => (h && m.rec[h] != null) ? m.rec[h] : '')));
  move.reverse().forEach(m => sh.deleteRow(m.row));                // bottom-up so row numbers stay valid
  return move.length;
}

function prepArchive_(ss) {
  const sh = ss.getSheetByName(CONFIG.ARCHIVE_SHEET) || ss.insertSheet(CONFIG.ARCHIVE_SHEET);
  placeDomainColumn_(sh);
  ensureColumns_(sh, HEADERS.concat(['archivedOn']));
  sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#e6f4f1');
  sh.setFrozenRows(1);
  return sh;
}

function purgeArchive_(ss) {                                       // erase very old history for good
  const sh = ss.getSheetByName(CONFIG.ARCHIVE_SHEET);
  if (!sh || sh.getLastRow() < 2 || !CONFIG.PURGE_ARCHIVE_AFTER_DAYS) return;
  const col = headerRow_(sh).indexOf('archivedOn');
  if (col < 0) return;
  const vals = sh.getRange(2, col + 1, sh.getLastRow() - 1, 1).getValues();
  const cutoff = Date.now() - CONFIG.PURGE_ARCHIVE_AFTER_DAYS * 86400000;
  for (let i = vals.length - 1; i >= 0; i--) {
    const d = new Date(String(fmt_(vals[i][0])).slice(0, 10));
    if (!isNaN(d) && d.getTime() < cutoff) sh.deleteRow(i + 2);
  }
}

function cleanupPending_(sh, today) {                              // expire stale drafts, purge old rejects
  if (sh.getLastRow() < 2) return;
  const head = headerRow_(sh);
  const sCol = head.indexOf('status'), fCol = head.indexOf('foundOn');
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues();
  const age = v => { const d = new Date(String(fmt_(v)).slice(0, 10)); return isNaN(d) ? 0 : (Date.now() - d.getTime()) / 86400000; };
  const drop = [];
  vals.forEach((r, i) => {
    const st = String(r[sCol]).toLowerCase(), a = age(r[fCol]);
    const last = normDate_(fmt_(r[head.indexOf('eventEnd')])) || normDate_(fmt_(r[head.indexOf('eventStart')]));
    if (st === 'rejected' && a > CONFIG.PURGE_REJECTED_AFTER_DAYS) drop.push(i + 2);
    else if ((st === 'draft' || st === '') && (a > CONFIG.EXPIRE_DRAFTS_AFTER_DAYS || (last && last.slice(0, 10) < today)))
      sh.getRange(i + 2, sCol + 1).setValue('Rejected');
  });
  drop.reverse().forEach(r => sh.deleteRow(r));
}

function writeLog_(ss, nSources, seen, added, errors, secs, published) {
  const log = ss.getSheetByName(CONFIG.LOG_SHEET) || ss.insertSheet(CONFIG.LOG_SHEET);
  if (log.getRange(1, 7).getValue() !== 'published') log.getRange(1, 7).setValue('published').setFontWeight('bold').setBackground('#e6f4f1');
  log.appendRow([new Date(), nSources, seen, added, errors.join(' | ').slice(0, 500), Math.round(secs * 10) / 10, published || 0]);
  if (log.getLastRow() > 300) log.deleteRows(2, log.getLastRow() - 250);
}

function sendMail_(subject, body) {
  let to = CONFIG.NOTIFY_EMAIL;
  if (!to) return;
  try {
    if (to === 'me') to = Session.getEffectiveUser().getEmail();
    MailApp.sendEmail(to, subject, body + '\n\nSheet: ' + SpreadsheetApp.getActive().getUrl());
  } catch (e) { console.warn('Email not sent: ' + e); }            // never let email problems stop a run
}
function list_(rows) {
  return rows.slice(0, 15).map(r => '- ' + r.title + (r.eventStart ? ' (' + r.eventStart + ')' : '') + (r.sourceUrl ? '\n  ' + r.sourceUrl : '')).join('\n') +
         (rows.length > 15 ? '\n...and ' + (rows.length - 15) + ' more' : '');
}
function notify_(published, held) {
  sendMail_('Event Bulletin: ' + published.length + ' published, ' + held.length + ' to review',
    (published.length ? 'PUBLISHED AUTOMATICALLY (passed all checks; open the link to spot-check):\n' + list_(published) + '\n\n' : '') +
    (held.length ? 'HELD IN "Pending Review" (reason is in the notes column):\n' + list_(held) + '\n\nFill in what is missing and set status to Published.' : ''));
}
function notifyImport_(imp) {
  sendMail_('Event Bulletin: Excel import - ' + importSummary_(imp),
    'Files: ' + imp.names.join(', ') + '\n' + importSummary_(imp) + (imp.errors.length ? '\n\nProblems:\n' + imp.errors.join('\n') : ''));
}

/* ======================= EXCEL / CSV IMPORT ========================= */
// Accepts .xlsx (needs the Drive API service), .csv and Google Sheets dropped in the inbox folder.
// Columns are matched by name (same headers as the Events tab; order and extra columns don't matter).
// Every tab with "title" and "eventStart" headers is read. Per row:
//   status Archived / Rejected -> ignored
//   same title or sourceUrl already in Events -> that row is UPDATED with the non-empty cells
//   status Published (or blank) and complete and not over -> published to Events
//   anything else -> Pending Review with the reason
function importInbox() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { toast_('Busy, try again in a minute.'); return; }
  try {
    const imp = importInbox_(SpreadsheetApp.getActive());
    toast_(imp.files ? importSummary_(imp) + (imp.errors.length ? ' Problems: ' + imp.errors.join('; ') : '') : 'No new files in the inbox folder.');
  } finally { lock.releaseLock(); }
}
function showInbox() {
  SpreadsheetApp.getUi().alert('Excel inbox folder', 'Drop .xlsx, .csv or Google Sheets files here:\n' + inboxFolder_().getUrl() +
    '\n\nThey are imported within ' + CONFIG.MAINTAIN_EVERY_HOURS + ' hour(s), then moved to the "Imported" subfolder.', SpreadsheetApp.getUi().ButtonSet.OK);
}
function inboxFolder_() {
  const props = PropertiesService.getScriptProperties();
  let f = null;
  const id = props.getProperty('INBOX_ID');
  if (id) { try { f = DriveApp.getFolderById(id); if (f.isTrashed()) f = null; } catch (e) { f = null; } }
  if (!f) {
    const it = DriveApp.getFoldersByName(CONFIG.IMPORT_FOLDER_NAME);
    f = it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.IMPORT_FOLDER_NAME);
    props.setProperty('INBOX_ID', f.getId());
  }
  return f;
}
function importSummary_(imp) {
  return imp.files + ' file(s): ' + imp.published + ' published, ' + imp.updated + ' updated, ' + imp.pending + ' to review, ' + imp.skipped + ' skipped';
}

function importInbox_(ss) {
  const res = { files: 0, names: [], rows: 0, published: 0, updated: 0, pending: 0, skipped: 0, errors: [] };
  const inbox = inboxFolder_();
  const doneIt = inbox.getFoldersByName('Imported'), done = doneIt.hasNext() ? doneIt.next() : inbox.createFolder('Imported');
  const files = inbox.getFiles();
  while (files.hasNext()) {
    const f = files.next(), name = f.getName(), mt = f.getMimeType();
    let tables;
    try {
      if (mt === MimeType.CSV || /\.csv$/i.test(name)) tables = [Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8'))];
      else if (mt === MimeType.GOOGLE_SHEETS) tables = readBook_(SpreadsheetApp.openById(f.getId()));
      else if (mt === MimeType.MICROSOFT_EXCEL || /\.xlsx?$/i.test(name)) tables = readExcel_(f);
      else continue;                                                // not a data file: leave it alone
      importTables_(ss, tables, name, res);
      res.files++; res.names.push(name);
      f.moveTo(done);
    } catch (e) { res.errors.push(name + ': ' + e.message); }
  }
  return res;
}
function readExcel_(file) {
  if (typeof Drive === 'undefined') throw new Error('turn on the Drive API service (Apps Script > Services > Drive API) to read .xlsx files');
  let id;
  if (Drive.Files.create) id = Drive.Files.create({ name: 'tmp-import ' + file.getName(), mimeType: MimeType.GOOGLE_SHEETS }, file.getBlob()).id;
  else id = Drive.Files.insert({ title: 'tmp-import ' + file.getName(), mimeType: MimeType.GOOGLE_SHEETS }, file.getBlob(), { convert: true }).id;
  try { return readBook_(SpreadsheetApp.openById(id)); }
  finally { DriveApp.getFileById(id).setTrashed(true); }
}
function readBook_(book) {
  return book.getSheets().filter(sh => sh.getLastRow() > 1)
    .map(sh => sh.getDataRange().getValues().map(r => r.map(fmt_)));
}

function importTables_(ss, tables, fileName, res) {
  const events = ss.getSheetByName(CONFIG.EVENTS_SHEET), pending = ss.getSheetByName(CONFIG.PENDING_SHEET);
  const eHead = headerRow_(events), pHead = headerRow_(pending);
  const canon = {}; eHead.concat(['eventDateText', 'shortSummary']).forEach(h => { if (h) canon[key_(h)] = h; });
  canon[key_('event date text')] = 'eventDateText';

  // index of existing published rows for updates
  const eVals = events.getLastRow() > 1 ? events.getRange(2, 1, events.getLastRow() - 1, eHead.length).getValues() : [];
  const byKey = {};
  eVals.forEach((r, i) => {
    const t = key_(r[eHead.indexOf('title')]), u = String(r[eHead.indexOf('sourceUrl')] || '').trim();
    if (t) byKey['t:' + t] = i + 2; if (u) byKey['u:' + u] = i + 2;
  });
  const known = existingKeys_(events, pending, ss.getSheetByName(CONFIG.ARCHIVE_SHEET));
  const today = ymd_(new Date()), toPublish = [], toPending = [];

  tables.forEach(t => {
    if (!t || t.length < 2) return;
    const head = t[0].map(h => canon[key_(h)] || '');
    if (head.indexOf('title') < 0 || head.indexOf('eventStart') < 0) return;   // not an events table
    t.slice(1).forEach(cells => {
      const rec = {}; head.forEach((h, i) => { if (h && String(cells[i] == null ? '' : cells[i]).trim() !== '') rec[h] = String(cells[i]).trim(); });
      if (!rec.title) return;
      res.rows++;
      const st = String(rec.status || '').toLowerCase();
      if (st === 'archived' || st === 'rejected') { res.skipped++; return; }
      if (rec.shortSummary && !rec.summary) rec.summary = rec.shortSummary;

      const hit = byKey['u:' + (rec.sourceUrl || '')] || byKey['t:' + key_(rec.title)];
      if (hit) { updateRow_(events, eHead, hit, rec); res.updated++; return; }
      if (isDuplicate_({ url: rec.sourceUrl || '#none', title: rec.title }, known) ||
          isSameEvent_({ title: rec.title, sourceUrl: rec.sourceUrl, eventStart: normDate_(rec.eventStart || '') }, known.records)) { res.skipped++; return; }
      known.titles.push(words_(rec.title)); if (rec.sourceUrl) known.urls[rec.sourceUrl] = true;
      known.records.push(recordOf_({ title: rec.title, sourceUrl: rec.sourceUrl, eventStart: normDate_(rec.eventStart || '') }));

      const missing = checkRecord_(rec);
      const over = rec.eventStart && (rec.eventEnd || rec.eventStart).slice(0, 10) < today;
      if (over) { res.skipped++; return; }
      if (!missing.length && (st === 'published' || st === '')) { toPublish.push(rec); res.published++; }
      else {
        rec.status = 'Draft'; rec.foundOn = today;
        rec.notes = 'Imported from ' + fileName + (missing.length ? '. Missing: ' + missing.join(', ') : '. Marked Draft in the file') + '. ' + (rec.notes || '');
        toPending.push(pHead.map(h => (h && rec[h] != null) ? rec[h] : ''));
        res.pending++;
      }
    });
  });
  if (toPublish.length) publishRecords_(ss, toPublish);
  if (toPending.length) writeRows_(pending, pHead, toPending);
}
// Overwrites an Events row with the non-empty values of rec (id and status are kept).
function updateRow_(sh, head, row, rec) {
  ['eventStart', 'eventEnd', 'deadline'].forEach(k => { if (rec[k]) rec[k] = normDate_(rec[k]); });
  const range = sh.getRange(row, 1, 1, head.length), cur = range.getValues()[0].map(fmt_);
  const out = head.map((h, i) => (h && h !== 'id' && h !== 'status' && rec[h] != null && rec[h] !== '') ? rec[h] : cur[i]);
  DATE_COLS.forEach(h => { const c = head.indexOf(h); if (c > -1) sh.getRange(row, c + 1).setNumberFormat('@'); });
  range.setValues([out]);
}
function key_(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, ''); }

// Any common date text -> "yyyy-MM-dd" (or "yyyy-MM-dd HH:mm"). Day-first for dd/mm/yyyy (India). '' if unreadable.
function normDate_(v) {
  if (v instanceof Date) return fmt_(v);
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const p2 = n => String(n).padStart(2, '0');
  const ok = (y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d)); return t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d; };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (!m) { const k = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (k) m = [k[0], k[3], k[2], k[1], k[4], k[5]]; }
  if (m) return ok(m[1], m[2], m[3]) ? m[1] + '-' + p2(m[2]) + '-' + p2(m[3]) + (m[4] ? ' ' + p2(m[4]) + ':' + m[5] : '') : '';
  const g = guessDates_(s, new Date());
  return g ? g.start : '';
}

/* ============================== HELPERS ============================== */
function existingKeys_(events, pending, archive) {                          // every status counts, so rejects never return
  const k = { urls: {}, titles: [], records: [] };
  [events, pending, archive].forEach(sh => {
    if (!sh || sh.getLastRow() < 2) return;
    const head = headerRow_(sh);
    const t = head.indexOf('title'), u = head.indexOf('sourceUrl'), st = head.indexOf('eventStart');
    sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues().forEach(r => {
      if (t > -1 && r[t]) k.titles.push(words_(r[t]));
      if (u > -1 && r[u]) k.urls[r[u]] = true;
      if (t > -1 && r[t]) k.records.push(recordOf_({ title: r[t], sourceUrl: u > -1 ? r[u] : '', eventStart: st > -1 ? normDate_(fmt_(r[st])) : '' }));
    });
  });
  return k;
}
/* ---------- Same-event detection ---------- */
// Words that say nothing about WHICH event it is: event words, news verbs, months, venues, filler.
const GENERIC_WORDS_ = ('hackathon hackathons codeathon ideathon datathon buildathon techfest tech fest fest summit conference conclave ' +
  'meetup workshop symposium bootcamp webinar seminar expo exhibition challenge competition contest event events edition annual ' +
  'national state level international global world india indian gujarat ahmedabad gandhinagar university college institute ' +
  'school students student registration registrations register open opens opened begins begin begun launch launched launches ' +
  'announced announces announce organised organized organises organizes organising hosted hosts host hosting held hold holds ' +
  'hour hours online offline virtual hybrid grand finale round final the and for with from this that will are has have its ' +
  'new day days week month year 2024 2025 2026 2027 2028 prize prizes win wins winners lakh crore worth team teams apply last ' +
  'date deadline innovation technology tech over under into onto about after before during among across more than also all ' +
  'their them they top key major mega big first second third edition likely expected set says said says amid ahead upcoming ' +
  'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec ' +
  'inaugurate inaugurates inaugurated inauguration modi minister chief govt government state centre center central city district ' +
  'participate participates participated participation participants countries country delegates signs signed sign mou mous ' +
  'mahatma mandir convention hall auditorium campus hotel venue stadium celebrate celebrates celebrated celebration').split(' ');
const PLACE_TOKENS_ = words_(CONFIG.PLACE_WORDS.concat(CONFIG.SEARCH_PLACES).join(' '));   // college/city names are not event names
function sigWords_(title) {
  return words_(title).filter(w => GENERIC_WORDS_.indexOf(w) < 0 && PLACE_TOKENS_.indexOf(w) < 0 && !/^\d+$/.test(w) && !/^\d+(st|nd|rd|th)$/.test(w));
}
// Name-like words: written with a capital letter in the original title (Vibrant, HackIEEE, SpaceTech, Odoo).
function nameWords_(title) {
  const caps = {};
  String(title).replace(/[A-Za-z0-9][A-Za-z0-9'.-]*/g, w => { if (/[A-Z]/.test(w)) caps[w.toLowerCase().replace(/[^a-z0-9]/g, '')] = true; return w; });
  return sigWords_(title).filter(w => caps[w] && w.length >= 3);
}
function recordOf_(r) {
  return { url: String(r.sourceUrl || '').trim(), words: words_(r.title), sig: sigWords_(r.title), names: nameWords_(r.title),
           start: String(r.eventStart || '').slice(0, 10) };
}
const dayDiff_ = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
// True when row describes the same event as one of the records.
function isSameEvent_(row, records) {
  const me = recordOf_(row);
  return records.some(o => {
    if (me.url && o.url && me.url === o.url) return true;
    if (jaccard_(me.words, o.words) >= CONFIG.SIMILARITY_LIMIT) return true;
    const sharedNames = me.names.filter(w => o.names.indexOf(w) > -1).length;
    const shared = me.sig.filter(w => o.sig.indexOf(w) > -1).length;
    const cover = me.sig.length && o.sig.length ? shared / Math.min(me.sig.length, o.sig.length) : 0;
    if (me.start && o.start) {                                   // both dated: dates must agree
      return dayDiff_(me.start, o.start) <= 2 && (sharedNames >= 1 || cover >= 0.5);
    }
    if (!sharedNames) return false;                              // one or both undated: need the same name
    return sharedNames / Math.max(me.names.length, o.names.length, 1) >= 0.5 || sharedNames >= 2;
  });
}
// Accepts local items (Gujarat place + event word) and online hackathons (online word + hackathon word).
// Accepts local items (Gujarat place + event word) and online hackathons (online word + hackathon word).
// Items that are not hackathon-type must also mention students, colleges or developers.
function relevant_(hay, filt) {
  const local = filt.place.test(hay) && filt.event.test(hay);
  const online = !!(filt.online && filt.online.test(hay) && filt.onlineEvent.test(hay));
  if (!local && !online) return false;
  if (filt.exclude && filt.exclude.test(hay)) return false;
  if (filt.student && !filt.onlineEvent.test(hay) && !filt.student.test(hay)) return false;
  return true;
}

// Duplicates already in Events / Pending Review: keep the best copy, mark the rest Rejected.
function removeDuplicates() {
  const n = dedupeSheets_(SpreadsheetApp.getActive());
  toast_(n ? n + ' row(s) marked Rejected: duplicates or non-student events (see notes).' : 'No duplicates or non-student events found.');
}
function dedupeSheets_(ss) {
  let n = 0;
  const all = [];
  const cfg = getSettings_();
  const exclude = cfg.EXCLUDE_WORDS.length ? wordRegex_(cfg.EXCLUDE_WORDS) : null;
  const student = cfg.STUDENT_WORDS.length ? wordRegex_(cfg.STUDENT_WORDS) : null, hack = wordRegex_(cfg.ONLINE_EVENT_WORDS);
  // Rows the script added itself must pass the same student rule as new items.
  const notForStudents = text => (exclude && exclude.test(text)) || (student && !hack.test(text) && !student.test(text));
  [CONFIG.EVENTS_SHEET, CONFIG.PENDING_SHEET].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 2) return;
    const head = headerRow_(sh), col = h => head.indexOf(h);
    sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues().forEach((r, i) => {
      const st = String(r[col('status')]).toLowerCase();
      if (st === 'rejected' || st === 'archived' || !r[col('title')]) return;
      const note = col('notes') > -1 ? String(r[col('notes')]) : '';
      const auto = /^(Held: .*)?(Auto-fetched|Auto-published|Deadline not published)/.test(note) || /Auto-(fetched|published)/.test(note);
      if (auto && notForStudents(r[col('title')] + ' ' + (col('summary') > -1 ? r[col('summary')] : ''))) {
        sh.getRange(i + 2, col('status') + 1).setValue('Rejected');
        if (col('notes') > -1) sh.getRange(i + 2, col('notes') + 1).setValue('Not a student event (business/government event, or no students, colleges or developers mentioned). ' + note);
        n++; return;
      }
      const filled = ['host', 'venue', 'eventStart', 'eventEnd', 'deadline', 'summary', 'description', 'prizes', 'sourceUrl']
        .filter(h => col(h) > -1 && String(r[col(h)]).trim()).length;
      all.push({ sh: sh, head: head, row: i + 2, id: r[col('id')], title: r[col('title')],
        rec: recordOf_({ title: r[col('title')], sourceUrl: col('sourceUrl') > -1 ? r[col('sourceUrl')] : '', eventStart: normDate_(fmt_(r[col('eventStart')])) }),
        score: (name === CONFIG.EVENTS_SHEET ? 100 : 0) + (st === 'published' ? 50 : 0) +
               (String(r[col('tentative')]).toLowerCase() === 'no' ? 30 : 0) + filled });
    });
  });
  all.sort((a, b) => b.score - a.score || (Number(a.id) || 1e9) - (Number(b.id) || 1e9));
  const keep = [];
  all.forEach(x => {
    const twin = keep.find(k => isSameEvent_({ title: x.title, sourceUrl: x.rec.url, eventStart: x.rec.start }, [k.rec]));
    if (!twin) { keep.push(x); return; }
    const sC = x.head.indexOf('status') + 1, nC = x.head.indexOf('notes') + 1;
    x.sh.getRange(x.row, sC).setValue('Rejected');
    if (nC) x.sh.getRange(x.row, nC).setValue('Duplicate of "' + twin.title + '"' + (twin.id ? ' (id ' + twin.id + ')' : '') + '. ' + x.sh.getRange(x.row, nC).getValue());
    n++;
  });
  return n;
}

function isDuplicate_(it, known) {
  if (known.urls[it.url]) return true;
  const w = words_(it.title);
  return known.titles.some(o => jaccard_(w, o) >= CONFIG.SIMILARITY_LIMIT);
}
// Whole-word matching so "cept" does not match "concept" and "expo" does not match "exposure".
function wordRegex_(list) {
  const parts = list.map(w => String(w).trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).filter(Boolean);
  return new RegExp('(?:^|[^a-z0-9])(?:' + (parts.join('|') || '$^') + ')(?:s|es)?(?![a-z0-9])', 'i');
}
function words_(s) { return String(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(x => x.length > 2); }
function jaccard_(a, b) {
  if (!a.length || !b.length) return 0;
  const A = new Set(a), B = new Set(b); let inter = 0;
  A.forEach(x => { if (B.has(x)) inter++; });
  return inter / (A.size + B.size - inter);
}
function maxId_(sh) {
  if (!sh || sh.getLastRow() < 2) return 0;
  return Math.max.apply(null, sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => Number(r[0]) || 0).concat([0]));
}
function clean_(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
function realUrl_(u) {                                             // unwrap Alerts / Bing redirects and old-style Google News links
  u = String(u || '');
  const m = u.match(/[?&]url=([^&]+)/i);
  if (m) { try { return decodeURIComponent(m[1]); } catch (e) { return u; } }
  const g = u.match(/news\.google\.com\/(?:rss\/)?articles\/([A-Za-z0-9_-]+)/);
  if (g) {
    try {
      const bytes = Utilities.base64DecodeWebSafe(g[1] + '==='.slice((g[1].length + 3) % 4));
      const txt = bytes.map(b => (b >= 32 && b < 127) ? String.fromCharCode(b) : ' ').join('');
      const h = txt.match(/https?:\/\/[^\s"'<>]+/);
      if (h) return h[0];
    } catch (e) {}
  }
  return u;
}
function toDate_(s) { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d : null; }
function ymd_(d) { return Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd'); }
function iso_(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
function fmt_(v) {                                                 // Date cells -> plain text
  if (v instanceof Date) {
    const hasTime = Utilities.formatDate(v, CONFIG.TIMEZONE, 'HH:mm') !== '00:00';
    return Utilities.formatDate(v, CONFIG.TIMEZONE, hasTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  return v == null ? '' : v;
}
function headerRow_(sh) {
  return sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim());
}
// Appends rows, formatting the date columns as plain text first so Sheets never turns
// "2026-12-04" into a locale date (which the published CSV would then show as 04/12/2026).
function writeRows_(sh, headers, values) {
  if (!values.length) return;
  const start = sh.getLastRow() + 1;
  DATE_COLS.forEach(h => {
    const c = headers.indexOf(h);
    if (c > -1) sh.getRange(start, c + 1, values.length, 1).setNumberFormat('@');
  });
  sh.getRange(start, 1, values.length, headers.length).setValues(values);
}
function toast_(msg) { SpreadsheetApp.getActive().toast(msg, 'Event Bulletin', 8); }
