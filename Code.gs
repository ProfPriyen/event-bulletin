/**
 * Event Bulletin - Backend (Google Apps Script)  |  v2.0
 * (c) 2026 Prof. Priyen S. Patel. For educational use only.
 * ------------------------------------------------------------------------------
 * WHAT IT DOES (every FETCH_EVERY_HOURS hours, no human needed):
 *   1. Searches Google News by keyword (place x event type) and reads any Google Alerts feeds.
 *   2. Keeps only items that mention a Gujarat place AND an event word, drops noise and old items.
 *   3. Removes duplicates, guesses category and dates, and adds candidates to "Pending Review".
 *   4. Emails the owner a short digest when there is something new to review.
 *   5. Cleans up after itself (archives finished events, expires unreviewed drafts).
 * A person then approves each candidate (menu: Event Bulletin > Approve selected rows).
 *
 * TABS:  Events (published to the page) | Pending Review | Keywords (editable) | Run Log
 * KEYWORDS: after "Set up", edit the "Keywords" tab instead of this file. Values there replace
 *           the defaults below. Types: place, event, exclude, search_place, search_query, feed, domain, fetch_domain.
 */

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
                  'recruitment', 'admit card', 'result declared', 'election'],
  MAX_ITEM_AGE_DAYS: 45,                        // ignore stories older than this

  // --- 4. Behaviour ---
  MAX_NEW_PER_RUN: 40,
  FETCH_EVERY_HOURS: 6,                         // Apps Script allows 1, 2, 4, 6, 8 or 12
  SIMILARITY_LIMIT: 0.8,                        // title word-overlap above this = duplicate
  ARCHIVE_AFTER_DAYS: 60,                       // published events that ended this long ago -> Archived
  EXPIRE_DRAFTS_AFTER_DAYS: 30,                 // unreviewed candidates older than this -> Rejected
  PURGE_REJECTED_AFTER_DAYS: 120,               // rejected rows older than this are deleted
  NOTIFY_EMAIL: 'me'                            // 'me' = sheet owner, '' = no email, or an address
};

const CATEGORIES = ['Hackathon', 'Conference', 'Meetup', 'Tech Fest / Expo'];
const STATUSES = ['Published', 'Draft', 'Rejected', 'Archived'];
const DOMAINS = ['Computer / IT', 'Electrical / Electronics', 'Mechanical / Automobile', 'Civil / Architecture', 'Management / Business', 'Startup / Innovation', 'General'];
// "domain" sits right next to "category". Existing sheets are migrated by setupSheets() without losing data.
const BASE_HEADERS = ['id', 'status', 'title', 'host', 'venue', 'eventStart', 'eventEnd', 'deadline',
                      'category', 'domain', 'audience', 'fee', 'summary', 'description', 'prizes', 'tracks', 'notes', 'sourceUrl'];
const HEADERS = BASE_HEADERS;
const PENDING_HEADERS = BASE_HEADERS.concat(['foundOn']);
const KEYWORD_TYPES = { place: 'PLACE_WORDS', event: 'EVENT_WORDS', exclude: 'EXCLUDE_WORDS',
                        search_place: 'SEARCH_PLACES', search_query: 'SEARCH_EXTRA_QUERIES', feed: 'FEEDS',
                        domain: 'DOMAIN_RULES', fetch_domain: 'FETCH_DOMAINS' };

/* =============================== MENU =============================== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Event Bulletin')
    .addItem('1. Set up / repair sheets', 'setupSheets')
    .addItem('Fetch new events now', 'fetchFeeds')
    .addItem('Fill blank domains', 'fillBlankDomains')
    .addSeparator()
    .addItem('Approve selected rows (in Pending Review)', 'approveSelected')
    .addItem('Reject selected rows (in Pending Review)', 'rejectSelected')
    .addSeparator()
    .addItem('2. Turn on auto-fetch', 'installTrigger')
    .addItem('Turn off auto-fetch', 'removeTrigger')
    .addItem('Health check', 'healthCheck')
    .addToUi();
}

/* =============================== SETUP =============================== */
function setupSheets() {
  const ss = SpreadsheetApp.getActive();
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
  installTrigger();
  toast_('Setup complete. Import seed_events.csv into "Events", then try "Fetch new events now".');
}

function prepSheet_(ss, name, headers) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  placeDomainColumn_(sh);                                         // move/insert 'domain' next to 'category' first
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e6f4f1');
  sh.setFrozenRows(1);
  const rows = Math.max(sh.getMaxRows() - 1, 1);
  ['eventStart', 'eventEnd', 'deadline'].forEach(h => {          // keep dates as plain text
    sh.getRange(2, headers.indexOf(h) + 1, rows, 1).setNumberFormat('@');
  });
  setList_(sh.getRange(2, headers.indexOf('status') + 1, rows, 1), STATUSES);
  setList_(sh.getRange(2, headers.indexOf('category') + 1, rows, 1), CATEGORIES);
  setList_(sh.getRange(2, headers.indexOf('domain') + 1, rows, 1), DOMAINS);
  return sh;
}

function prepKeywords_(ss) {
  const sh = ss.getSheetByName(CONFIG.KEYWORDS_SHEET) || ss.insertSheet(CONFIG.KEYWORDS_SHEET);
  if (sh.getLastRow() < 1) {
    sh.getRange(1, 1, 1, 2).setValues([['type', 'value']]).setFontWeight('bold').setBackground('#e6f4f1');
    sh.setFrozenRows(1);
    sh.setColumnWidth(2, 380);
  }
  sh.getRange(1, 4).setValue('Types: place, event, exclude, search_place, search_query, feed, domain ("Name = word, word"), fetch_domain (blank = all domains).')
    .setFontStyle('italic');
  // Update the dropdown FIRST: an older sheet only allows the old types, so new rows would be rejected.
  setList_(sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), 1), Object.keys(KEYWORD_TYPES));
  if (sh.getLastRow() > 1) {                                      // retire the old "topic" type (replaced by domain)
    const types = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (let i = types.length - 1; i >= 0; i--) if (String(types[i][0]).trim().toLowerCase() === 'topic') sh.deleteRow(i + 2);
  }
  const have = {};                                                // add defaults only for types not present yet
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(r => have[String(r[0]).trim().toLowerCase()] = true);
  const rows = [];
  Object.keys(KEYWORD_TYPES).forEach(t => { if (!have[t]) (CONFIG[KEYWORD_TYPES[t]] || []).forEach(v => rows.push([t, v])); });
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
}

function setList_(range, list) {
  range.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build());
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
    const cfg = getSettings_();
    const sources = buildSources_(cfg);
    if (!sources.length) { toast_('No keywords or feeds configured. Check the Keywords tab.'); return; }

    const filt = {
      place: wordRegex_(cfg.PLACE_WORDS), event: wordRegex_(cfg.EVENT_WORDS),
      domains: parseDomainRules_(cfg.DOMAIN_RULES), fetchDomains: cfg.FETCH_DOMAINS,
      exclude: cfg.EXCLUDE_WORDS.length ? wordRegex_(cfg.EXCLUDE_WORDS) : null
    };
    const known = existingKeys_(events, pending);
    const today = ymd_(new Date());
    const added = [], errors = [];
    let seen = 0;

    fetchSources_(sources).forEach(r => {
      if (r.error) { errors.push(r.source.label + ': ' + r.error); return; }
      r.items.forEach(it => {
        seen++;
        if (added.length >= CONFIG.MAX_NEW_PER_RUN) return;
        const row = candidate_(it, r.source, filt, known, today);
        if (row) added.push(row);
      });
    });

    if (added.length) {
      const values = added.map(row => PENDING_HEADERS.map(h => row[h] || ''));
      pending.getRange(pending.getLastRow() + 1, 1, values.length, PENDING_HEADERS.length).setValues(values);
    }
    archiveOld_(events);
    cleanupPending_(pending, today);
    writeLog_(ss, sources.length, seen, added.length, errors, (Date.now() - t0) / 1000);
    if (added.length) notify_(added);
    toast_(added.length + ' new candidate(s) added.' + (errors.length ? ' ' + errors.length + ' source(s) failed, see Run Log.' : ''));
  } finally {
    lock.releaseLock();
  }
}

function buildSources_(cfg) {
  const src = [];
  if (CONFIG.SEARCH_ENABLED) {
    const terms = '(' + CONFIG.SEARCH_EVENT_TERMS.map(t => /\s/.test(t) ? '"' + t + '"' : t).join(' OR ') + ')';
    cfg.SEARCH_PLACES.forEach(p => src.push({ label: 'News: ' + p, url: newsUrl_((/\s/.test(p) ? '"' + p + '"' : p) + ' ' + terms) }));
    cfg.SEARCH_EXTRA_QUERIES.forEach(q => src.push({ label: 'News: ' + q, url: newsUrl_(q) }));
  }
  cfg.FEEDS.forEach((u, i) => src.push({ label: 'Alert ' + (i + 1), url: u }));
  return src;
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
        url: realUrl_(link ? link.getAttribute('href').getValue() : ''),
        summary: clean_(content ? content.getText() : ''),
        published: toDate_(e.getChildText('published', ns) || e.getChildText('updated', ns)), publisher: ''
      });
    });
  } else {                                                        // RSS 2.0 (Google News)
    const ch = root.getChild('channel');
    (ch ? ch.getChildren('item') : []).forEach(e => {
      const pub = clean_(e.getChildText('source') || '');
      let title = clean_(e.getChildText('title'));
      if (pub && title.slice(-(pub.length + 3)) === ' - ' + pub) title = title.slice(0, -(pub.length + 3));
      items.push({
        title: title, url: realUrl_(e.getChildText('link') || ''),
        summary: clean_(e.getChildText('description') || ''), published: toDate_(e.getChildText('pubDate')), publisher: pub
      });
    });
  }
  return items.filter(i => i.title && i.url);
}

// Returns a Pending Review row object, or null if the item should be skipped.
function candidate_(it, source, filt, known, today) {
  const hay = it.title + ' ' + it.summary;
  if (it.published && Date.now() - it.published.getTime() > CONFIG.MAX_ITEM_AGE_DAYS * 86400000) return null;
  if (!filt.place.test(hay) || !filt.event.test(hay)) return null;
  const matched = guessDomain_(hay, filt.domains);
  if (filt.fetchDomains.length && filt.fetchDomains.indexOf(matched) < 0) return null;   // unwanted domain
  const domain = matched || CONFIG.DEFAULT_DOMAIN;
  if (filt.exclude && filt.exclude.test(hay)) return null;
  if (isDuplicate_(it, known)) return null;

  const g = guessDates_(hay, it.published || new Date());
  if (g && (g.end || g.start) < today) return null;               // event already over

  known.urls[it.url] = true; known.titles.push(words_(it.title));
  return {
    status: 'Draft', title: it.title, category: guessCategory_(hay), domain: domain,
    eventStart: g ? g.start : '', eventEnd: g ? g.end : '', summary: it.summary.slice(0, 300),
    notes: 'Auto-fetched (' + source.label + (it.publisher ? ', ' + it.publisher : '') + '). ' +
           (g ? 'Dates were guessed from the text. ' : '') + 'Verify dates, venue and deadline on the source page.',
    sourceUrl: it.url, foundOn: today
  };
}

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
  if (sh.getLastColumn() < 1) return;
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const c = head.indexOf('category'), d = head.indexOf('domain');
  if (c < 0 || d === c + 1) return;
  if (d < 0) { sh.insertColumnAfter(c + 1); sh.getRange(1, c + 2).setValue('domain'); return; }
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

/* ====================== APPROVE / REJECT (menu) ====================== */
function approveSelected() {
  const ctx = pendingSelection_(); if (!ctx) return;
  const events = ctx.ss.getSheetByName(CONFIG.EVENTS_SHEET);
  const head = ctx.pending.getRange(1, 1, 1, PENDING_HEADERS.length).getValues()[0];
  let nextId = maxId_(events) + 1, moved = 0; const skipped = [];

  for (let r = ctx.last; r >= ctx.first; r--) {                   // bottom-up so deletes don't shift rows
    const vals = ctx.pending.getRange(r, 1, 1, head.length).getValues()[0];
    const rec = {}; head.forEach((h, i) => rec[h] = fmt_(vals[i]));
    const missing = ['title', 'eventStart', 'deadline'].filter(k => !String(rec[k]).trim());
    if (CATEGORIES.indexOf(rec.category) < 0) missing.push('category');
    if (DOMAINS.indexOf(rec.domain) < 0) rec.domain = CONFIG.DEFAULT_DOMAIN;
    if (missing.length) { skipped.push('row ' + r + ' needs ' + missing.join(', ')); continue; }
    rec.id = nextId++; rec.status = 'Published';
    events.appendRow(HEADERS.map(h => rec[h]));
    ctx.pending.deleteRow(r); moved++;
  }
  toast_(moved + ' event(s) published.' + (skipped.length ? ' Skipped: ' + skipped.join('; ') : ''));
}

function rejectSelected() {                                        // kept as "Rejected" so it is never fetched again
  const ctx = pendingSelection_(); if (!ctx) return;
  const col = PENDING_HEADERS.indexOf('status') + 1;
  ctx.pending.getRange(ctx.first, col, ctx.last - ctx.first + 1, 1).setValue('Rejected');
  toast_((ctx.last - ctx.first + 1) + ' candidate(s) rejected.');
}

function pendingSelection_() {
  const ss = SpreadsheetApp.getActive(), pending = ss.getSheetByName(CONFIG.PENDING_SHEET);
  if (!pending || !ss.getSheetByName(CONFIG.EVENTS_SHEET)) { toast_('Run "Set up / repair sheets" first.'); return null; }
  if (ss.getActiveSheet().getName() !== CONFIG.PENDING_SHEET) { toast_('Open "Pending Review" and select the rows first.'); return null; }
  const range = ss.getActiveRange();
  const first = Math.max(range.getRow(), 2), last = range.getRow() + range.getNumRows() - 1;
  if (last < 2) { toast_('Select one or more rows below the header.'); return null; }
  return { ss: ss, pending: pending, first: first, last: last };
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
  ScriptApp.newTrigger('fetchFeeds').timeBased().everyHours(CONFIG.FETCH_EVERY_HOURS).create();
  toast_('Auto-fetch is on: every ' + CONFIG.FETCH_EVERY_HOURS + ' hours.');
}
function removeTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'fetchFeeds').forEach(t => ScriptApp.deleteTrigger(t));
}

function healthCheck() {
  const ss = SpreadsheetApp.getActive(), cfg = getSettings_();
  const count = n => { const s = ss.getSheetByName(n); return s ? Math.max(s.getLastRow() - 1, 0) : 'missing'; };
  const log = ss.getSheetByName(CONFIG.LOG_SHEET);
  const last = log && log.getLastRow() > 1 ? log.getRange(log.getLastRow(), 1, 1, 5).getValues()[0].join('  |  ') : 'no runs yet';
  const trig = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'fetchFeeds');
  SpreadsheetApp.getUi().alert('Event Bulletin - health check',
    'Auto-fetch timer: ' + (trig ? 'ON' : 'OFF (use "Turn on auto-fetch")') + '\n' +
    'Search sources: ' + buildSources_(cfg).length + '\n' +
    'Rows in Events (all statuses): ' + count(CONFIG.EVENTS_SHEET) + '\n' +
    'Rows in Pending Review: ' + count(CONFIG.PENDING_SHEET) + '\n' +
    'Email digest to: ' + (CONFIG.NOTIFY_EMAIL === 'me' ? Session.getEffectiveUser().getEmail() : (CONFIG.NOTIFY_EMAIL || 'off')) + '\n' +
    'Last run: ' + last, SpreadsheetApp.getUi().ButtonSet.OK);
}

/* ============================ MAINTENANCE ============================ */
function archiveOld_(sh) {                                         // finished events -> Archived
  if (sh.getLastRow() < 2) return;
  const head = sh.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  const sCol = head.indexOf('status'), eCol = head.indexOf('eventEnd'), stCol = head.indexOf('eventStart');
  const cutoff = Date.now() - CONFIG.ARCHIVE_AFTER_DAYS * 86400000;
  sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS.length).getValues().forEach((r, i) => {
    const d = new Date(String(fmt_(r[eCol]) || fmt_(r[stCol])).slice(0, 10));
    if (String(r[sCol]).toLowerCase() === 'published' && !isNaN(d) && d.getTime() < cutoff) {
      sh.getRange(i + 2, sCol + 1).setValue('Archived');
    }
  });
}

function cleanupPending_(sh, today) {                              // expire stale drafts, purge old rejects
  if (sh.getLastRow() < 2) return;
  const head = sh.getRange(1, 1, 1, PENDING_HEADERS.length).getValues()[0];
  const sCol = head.indexOf('status'), fCol = head.indexOf('foundOn');
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, PENDING_HEADERS.length).getValues();
  const age = v => { const d = new Date(String(fmt_(v)).slice(0, 10)); return isNaN(d) ? 0 : (Date.now() - d.getTime()) / 86400000; };
  const drop = [];
  vals.forEach((r, i) => {
    const st = String(r[sCol]).toLowerCase(), a = age(r[fCol]);
    if (st === 'rejected' && a > CONFIG.PURGE_REJECTED_AFTER_DAYS) drop.push(i + 2);
    else if ((st === 'draft' || st === '') && a > CONFIG.EXPIRE_DRAFTS_AFTER_DAYS) sh.getRange(i + 2, sCol + 1).setValue('Rejected');
  });
  drop.reverse().forEach(r => sh.deleteRow(r));
}

function writeLog_(ss, nSources, seen, added, errors, secs) {
  const log = ss.getSheetByName(CONFIG.LOG_SHEET) || ss.insertSheet(CONFIG.LOG_SHEET);
  log.appendRow([new Date(), nSources, seen, added, errors.join(' | ').slice(0, 500), Math.round(secs * 10) / 10]);
  if (log.getLastRow() > 300) log.deleteRows(2, log.getLastRow() - 250);
}

function notify_(added) {
  let to = CONFIG.NOTIFY_EMAIL;
  if (!to) return;
  try {
    if (to === 'me') to = Session.getEffectiveUser().getEmail();
    const list = added.slice(0, 15).map(r => '- ' + r.title + (r.eventStart ? ' (' + r.eventStart + ')' : '')).join('\n');
    MailApp.sendEmail(to, 'Event Bulletin: ' + added.length + ' new candidate(s) to review',
      added.length + ' new event candidate(s) are waiting in "Pending Review":\n\n' + list +
      (added.length > 15 ? '\n...and ' + (added.length - 15) + ' more' : '') +
      '\n\nOpen the sheet, check each source link, fill in missing dates, then approve:\n' + SpreadsheetApp.getActive().getUrl());
  } catch (e) { console.warn('Email not sent: ' + e); }            // never let email problems stop a run
}

/* ============================== HELPERS ============================== */
function existingKeys_(events, pending) {                          // every status counts, so rejects never return
  const k = { urls: {}, titles: [] };
  [events, pending].forEach(sh => {
    if (sh.getLastRow() < 2) return;
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    const t = head.indexOf('title'), u = head.indexOf('sourceUrl');
    sh.getRange(2, 1, sh.getLastRow() - 1, head.length).getValues().forEach(r => {
      if (t > -1 && r[t]) k.titles.push(words_(r[t]));
      if (u > -1 && r[u]) k.urls[r[u]] = true;
    });
  });
  return k;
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
  if (sh.getLastRow() < 2) return 0;
  return Math.max.apply(null, sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => Number(r[0]) || 0).concat([0]));
}
function clean_(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
function realUrl_(u) {                                             // unwrap Google Alerts redirect links
  const m = String(u).match(/[?&]url=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : String(u);
}
function toDate_(s) { const d = s ? new Date(s) : null; return d && !isNaN(d) ? d : null; }
function ymd_(d) { return Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd'); }
function iso_(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
function fmt_(v) {                                                 // Date cells -> plain text
  if (v instanceof Date) {
    const hasTime = v.getHours() || v.getMinutes();
    return Utilities.formatDate(v, CONFIG.TIMEZONE, hasTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  return v == null ? '' : v;
}
function toast_(msg) { SpreadsheetApp.getActive().toast(msg, 'Event Bulletin', 8); }
