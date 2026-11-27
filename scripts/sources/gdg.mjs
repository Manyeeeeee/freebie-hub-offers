// Events from Google Developer Groups (gdg.community.dev) for chosen chapters.
// To add a chapter: open its page, view the page source, search for chapter_id, and add [id, country, city] below.
import { fetchJson, plain, slug, compactDate, cityAr } from './common.mjs';
import { isDate, isSafeUrl } from '../checks.mjs';

export const CHAPTERS = [
  // Egypt
  [653, 'EG', 'Cairo'], [704, 'EG', 'Alexandria'], [684, 'EG', 'New Cairo'], [3396, 'EG', 'Giza'], [1248, 'EG', 'Assiut'],
  [188, 'EG', 'Aswan'], [422, 'EG', 'Beni Suef'], [145, 'EG', 'Damanhour'], [1322, 'EG', 'Port Said'], [682, 'EG', 'Ismailia'],
];

// Only each chapter's own events: co-hosted ones can belong to chapters in other countries.
const api = (id) => `https://gdg.community.dev/api/event_slim/for_chapter/${id}/?page_size=50&status=Live&include_cohosted_events=false&visible_on_parent_chapter_only=true&order=-start_date`;
const PAGE = /^https:\/\/gdg\.community\.dev\/(events\/details\/[a-z0-9-]+|e\/[a-z0-9]+)\/?$/i;

/** The calendar date where the event happens ("2026-12-09T22:30:00Z" in Cairo is 10 December). */
function localDate(stamp, timeZone) {
  if (typeof stamp !== 'string') return null;
  const t = Date.parse(stamp);
  if (!Number.isFinite(t)) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  } catch {
    return new Date(t).toISOString().slice(0, 10);
  }
}

export async function gdg(today, chapters = CHAPTERS) {
  const out = new Map();
  let answered = 0;
  for (const [chapter, country, chapterCity] of chapters) {
    let json;
    try { json = await fetchJson(api(chapter)); answered++; } catch { continue; }
    for (const r of Array.isArray(json?.results) ? json.results.slice(0, 50) : []) {
      const id = Number(r.id);
      const title = plain(r.title, 90);
      const url = [r.url, r.static_url].find((u) => typeof u === 'string' && PAGE.test(u)) ?? '';
      const zone = typeof r.event_timezone === 'string' ? r.event_timezone : 'Africa/Cairo';
      const starts = localDate(r.start_date, zone);
      const endDay = localDate(r.end_date, zone);
      const ends = isDate(endDay) ? endDay : starts;
      if (!Number.isSafeInteger(id) || !title || !isDate(starts) || starts < today || ends < starts) continue;
      if (!isSafeUrl(url)) continue;
      const key = `gdg-${slug(title, 40)}-${compactDate(starts)}`;
      if (out.has(key)) continue; // co-hosted events show up under every host chapter
      const online = r.audience_type === 'VIRTUAL' || r.is_virtual_event === true;
      const city = plain(r.city, 40) || chapterCity;
      const group = plain(r.chapter_title, 60) || 'Google Developer Groups';
      // The feed does not say whether a ticket costs money, so it is never labelled "free" automatically.
      const free = false;
      const blurb = plain(r.description_short, 220).replace(/\.\.\.$|…$/, '').trim();
      const devfest = /devfest/i.test(title);
      out.set(key, {
        id: key, title, title_ar: title, provider: group, category: 'events', type: free ? 'free' : 'event',
        summary: `${devfest ? 'A DevFest: a community developer conference' : 'A developer event'} by ${group}${online ? ', online' : ''}.${blurb ? ' ' + blurb + '.' : ''} Register (RSVP) on the event page.`.slice(0, 420),
        summary_ar: `${devfest ? 'DevFest: مؤتمر مجتمعي للمطورين' : 'فعالية للمطورين'} من ${group}${online ? ' أونلاين' : ''}. سجّل حضورك من صفحة الفعالية.`,
        needs: 'account', card: false, url, checked: today, tags: ['coding', 'google', 'community'], source: 'gdg',
        event: online
          ? { starts, ends, mode: 'online' }
          : { starts, ends, mode: 'in-person', country, city, ...(cityAr(city) ? { city_ar: cityAr(city) } : {}), ...(plain(r.venue_name, 80) ? { venue: plain(r.venue_name, 80) } : {}) },
      });
    }
  }
  if (answered === 0) throw new Error('No GDG chapter answered');
  return [...out.values()];
}
