// Developer conferences, meetups and hackathons from dev.events (RSS). Links go to dev.events.
import { fetchText, plain, slug, compactDate, countryCode, countryName, countryNameAr, cityAr, addDays } from './common.mjs';
import { isDate } from '../checks.mjs';

const RSS = 'https://dev.events/rss.xml';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Masterclasses and workshops on dev.events are usually paid trainings, not events to tell people about.
const KEEP = ['conference', 'meetup', 'hackathon', 'summit', 'devfest'];

const tag = (item, name) => {
  const m = item.match(new RegExp(`<${name}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${name}>`));
  return m ? m[1].trim() : '';
};
const iso = (y, mon, d) => {
  const m = MONTHS.indexOf(String(mon).slice(0, 3).toLowerCase());
  return m < 0 ? null : `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** "Dec 10-11 2026", "Nov 30 - Dec 2 2026" or "Sep 20 2027" from the picture's caption, else null. */
function endFromPicture(item, starts) {
  const url = (item.match(/<enclosure url="([^"]+)"/) || [])[1];
  if (!url) return null;
  let caption;
  try { caption = decodeURIComponent(decodeURIComponent(url)); } catch { return null; }
  const m = caption.match(/Lato_40:([A-Za-z]{3}) (\d{1,2})(?:\s*-\s*(?:([A-Za-z]{3}) )?(\d{1,2}))? (\d{4})/);
  if (!m) return null;
  const end = m[4] ? iso(m[5], m[3] ?? m[1], m[4]) : iso(m[5], m[1], m[2]);
  if (!isDate(end)) return null;
  // "Dec 30 - Jan 2 2027": the year belongs to the end.
  return end >= starts ? end : null;
}

/** `sample` lets the tests pass a saved copy of the feed instead of downloading it. */
export async function devEvents(today, days = 120, sample = null) {
  const until = addDays(today, days);
  const xml = sample ?? await fetchText(RSS);
  const items = xml.split('<item>').slice(1, 400);
  if (items.length === 0) throw new Error('dev.events feed was empty');
  const out = [];
  for (const item of items) {
    const title = plain(tag(item, 'title'), 90);
    const link = tag(item, 'link');
    const guid = tag(item, 'guid');
    const desc = plain(tag(item, 'description'), 400);
    const cats = [...item.matchAll(/<category>(?:<!\[CDATA\[)?([^<\]]+)/g)].map((m) => m[1].trim().toLowerCase());
    if (!title || !/^https:\/\/dev\.events\/[a-z0-9/_-]+$/i.test(link) || !/^[a-z0-9-]{3,120}$/i.test(guid)) continue;
    if (!cats.some((c) => KEEP.includes(c))) continue;
    // "X is happening on December 10, 2026, Online." / "... on September 20, 2027 in Glasgow, United Kingdom, Europe."
    const m = desc.match(/happening on ([A-Za-z]+) (\d{1,2}), (\d{4})(?:, (Online)| in ([^.]+))/);
    if (!m) continue;
    const starts = iso(m[3], m[1], m[2]);
    if (!isDate(starts) || starts < today || starts > until) continue;
    const ends = endFromPicture(item, starts) ?? starts;
    const online = m[4] === 'Online';
    let event;
    let place = '';
    let placeAr = '';
    if (online) event = { starts, ends, mode: 'online' };
    else {
      const parts = m[5].split(',').map((x) => x.trim()).filter(Boolean);
      // "City, Country, Continent" (sometimes "Country, Continent")
      const code = countryCode(parts[1]) ?? countryCode(parts[0]);
      if (!code) continue;
      const city = countryCode(parts[0]) ? null : plain(parts[0], 40) || null;
      event = { starts, ends, mode: 'in-person', country: code, ...(city ? { city } : {}), ...(cityAr(city) ? { city_ar: cityAr(city) } : {}) };
      place = ` in ${[city, countryName(code)].filter(Boolean).join(', ')}`;
      placeAr = ` في ${[cityAr(city) ?? city, countryNameAr(code)].filter(Boolean).join('، ')}`;
    }
    const kind = cats.includes('hackathon') ? ['hackathon', 'هاكاثون'] : cats.includes('meetup') ? ['developer meetup', 'لقاء مطورين'] : ['developer conference', 'مؤتمر مطورين'];
    const topic = cats.find((c) => !KEEP.includes(c));
    out.push({
      id: `dev-${slug(guid, 40)}-${compactDate(starts)}`.slice(0, 60).replace(/-+$/, ''),
      title, title_ar: title, provider: 'dev.events', category: 'events', type: 'event',
      summary: `${online ? 'An online ' : 'A '}${kind[0]}${topic ? ` about ${plain(topic, 30)}` : ''}${place}. Check the event page for tickets; many offer student or free passes.`,
      summary_ar: `${kind[1]}${online ? ' أونلاين' : placeAr}. راجع صفحة الفعالية لمعرفة التذاكر؛ كثير منها يقدم تذاكر للطلاب أو مجانية.`,
      needs: 'none', card: false, url: link, checked: today,
      tags: [...new Set([topic ? slug(topic, 30) : 'tech', 'conference', 'tech'])].filter(Boolean),
      source: 'dev.events', event,
    });
  }
  return out;
}
