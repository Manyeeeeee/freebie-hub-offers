// Builds the published site from offers.yml and the automatic event sources.
//
//   node scripts/build.mjs            full build (downloads automatic events), writes site/
//   node scripts/build.mjs --offline  checks offers.yml and builds without downloading anything
//
// Nothing is written when offers.yml has a mistake: the build stops and says what to fix.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
import { checkOffer, COUNTRY_CODES, hasEnded, localToday, urlKey } from './checks.mjs';
import { confsTech } from './sources/confs-tech.mjs';
import { ctftime } from './sources/ctftime.mjs';
import { devEvents } from './sources/dev-events.mjs';
import { gdg } from './sources/gdg.mjs';
import { fetchJson } from './sources/common.mjs';
import { addPictures, cleanImageUrl } from './pictures.mjs';

const OFFLINE = process.argv.includes('--offline');
const OUT = 'site';
const SITE_URL = process.env.SITE_URL || 'https://manyeeeeee.github.io/freebie-hub-offers/';
const MAX_OFFERS = 500;          // the app reads at most 500
const MAX_ONLINE_AUTO = 60;      // automatic online events in the main list
const MAX_PER_COUNTRY = 60;      // automatic in-person events per country file
const today = process.env.TODAY || localToday();
const generated = new Date().toISOString();

function fail(lines) {
  console.error('\nThe offer list was NOT published. Please fix:\n');
  for (const l of lines) console.error('  - ' + l);
  console.error('');
  process.exit(1);
}

// ---------- 1. Hand-checked offers ----------
let doc;
try {
  doc = parse(readFileSync('offers.yml', 'utf8'), { prettyErrors: true, uniqueKeys: true });
} catch (e) {
  fail([`offers.yml is not valid YAML: ${e.message.split('\n')[0]}`]);
}
const rows = Array.isArray(doc?.offers) ? doc.offers : fail(['offers.yml must start with "offers:" followed by a list']);
const problems = [];
const ids = new Set();
const hand = [];
let ended = 0;
rows.forEach((row, i) => {
  const name = row && typeof row.id === 'string' ? row.id : `item ${i + 1}`;
  if (row && row.source != null) problems.push(`${name}: "source" is only for automatic events; remove it from offers.yml`);
  for (const p of checkOffer(row, today)) problems.push(`${name}: ${p}`);
  if (row && typeof row.id === 'string') {
    if (ids.has(row.id)) problems.push(`${name}: the id is used twice`);
    ids.add(row.id);
  }
  if (row && hasEnded(row, today)) ended++;
  else hand.push(row);
});
if (problems.length) fail(problems);
console.log(`offers.yml: ${rows.length} offers checked, ${ended} already ended (left out; delete them from offers.yml when convenient)`);

// ---------- 2. Automatic events ----------
const SOURCES = { 'confs.tech': confsTech, ctftime, 'dev.events': devEvents, gdg };
let previous = null;
async function lastPublished(source) {
  if (previous == null) {
    try { previous = (await fetchJson(SITE_URL + 'auto.json')).offers ?? []; } catch { previous = []; }
  }
  return previous.filter((o) => o && o.source === source);
}

const handUrls = new Set(hand.map((o) => urlKey(o.url)));
// The same event can have two addresses (a long and a short link): also match on title and start date.
const eventKey = (o) => (o.event?.starts ? o.title.toLowerCase().replace(/[^a-z0-9]+/g, '') + '|' + o.event.starts : null);
const handEvents = new Set(hand.map(eventKey).filter(Boolean));
const titleKey = (o) => o.title.toLowerCase().replace(/[^a-z0-9]+/g, '');
const handByTitle = new Map(hand.filter((o) => o.event?.starts).map((o) => [titleKey(o), o]));
const dateWarnings = [];
const auto = [];
const report = [];
if (!OFFLINE) {
  for (const [source, run] of Object.entries(SOURCES)) {
    let list;
    let note = '';
    try {
      list = await run(today);
    } catch (e) {
      list = await lastPublished(source);
      note = ` (source failed: ${e.message}; reused ${list.length} from the last build)`;
    }
    let kept = 0;
    for (const o of list) {
      if (hasEnded(o, today) || checkOffer(o, today).length) continue;
      // Same event name, different dates: the organiser may have moved it, or offers.yml has a typo.
      const twin = handByTitle.get(titleKey(o));
      if (twin && twin.event.starts !== o.event.starts) {
        dateWarnings.push(`${twin.id}: offers.yml says ${twin.event.starts}, ${source} says ${o.event.starts} (${o.url})`);
        continue;
      }
      // A hand-checked entry wins; the first automatic source to list an event wins over later ones.
      if (ids.has(o.id) || handUrls.has(urlKey(o.url)) || handEvents.has(eventKey(o))) continue;
      ids.add(o.id);
      handUrls.add(urlKey(o.url));
      handEvents.add(eventKey(o));
      auto.push(o);
      kept++;
    }
    report.push(`${source}: ${kept}${note}`);
  }
  console.log('automatic events: ' + report.join(', '));
  if (dateWarnings.length) {
    console.log('\nPlease check these dates in offers.yml:\n' + dateWarnings.map((w) => '  - ' + w).join('\n') + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) {
      writeFileSync(process.env.GITHUB_STEP_SUMMARY, '### Dates to check in offers.yml\n' + dateWarnings.map((w) => '- ' + w).join('\n') + '\n', { flag: 'a' });
    }
  }
}

// ---------- 3. Write the site ----------
const soonest = (a, b) => a.event.starts.localeCompare(b.event.starts);
const onlineAuto = auto.filter((o) => o.event.mode === 'online').sort(soonest).slice(0, MAX_ONLINE_AUTO);
const main = [...hand, ...onlineAuto].slice(0, MAX_OFFERS);
const byCountry = new Map();
for (const o of auto.filter((x) => x.event.mode === 'in-person').sort(soonest)) {
  const list = byCountry.get(o.event.country) ?? [];
  if (list.length < MAX_PER_COUNTRY) list.push(o);
  byCountry.set(o.event.country, list);
}

// ---------- 3b. Preview pictures (the thumbnails on the app's cards) ----------
// Each brand's own link-preview picture and icon. The cache is the pictures.json published by the last build,
// so a page is opened at most every two weeks. Best effort: a page that does not answer keeps no picture.
const pictureCache = {};
if (!OFFLINE) {
  try {
    const last = await fetchJson(SITE_URL + 'pictures.json');
    for (const [url, e] of Object.entries(last?.pages ?? {})) {
      if (typeof url === 'string' && e && typeof e === 'object') {
        pictureCache[url] = { at: Number(e.at) || 0, image: cleanImageUrl(e.image), logo: cleanImageUrl(e.logo) };
      }
    }
  } catch { /* first build, or the site is down: start with an empty cache */ }
  const withPictures = [...main, ...[...byCountry.values()].flat()];
  const r = await addPictures(withPictures, pictureCache, { now: Date.now(), maxNew: 250 });
  const shown = withPictures.filter((o) => o.image).length;
  console.log(`pictures: ${shown} of ${withPictures.length} items have one (${r.checked} pages read${r.waiting ? `, ${r.waiting} left for the next build` : ''})`);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/events`, { recursive: true });
cpSync('static', OUT, { recursive: true });
const write = (file, data) => writeFileSync(`${OUT}/${file}`, JSON.stringify(data));
write('offers.json', { v: 1, generated, count: main.length, offers: main });
// Every country gets a file, so the app never sees a "not found" for a country with no events yet.
for (const code of COUNTRY_CODES) write(`events/${code}.json`, { v: 1, country: code, generated, offers: byCountry.get(code) ?? [] });
write('auto.json', { v: 1, generated, offers: auto });
write('pictures.json', { v: 1, generated, pages: pictureCache });
const inPerson = [...byCountry.values()].reduce((n, l) => n + l.length, 0);
console.log(`site/: ${main.length} offers (${onlineAuto.length} automatic online events), ${inPerson} in-person events in ${byCountry.size} countries${OFFLINE ? ' [offline build]' : ''}`);
