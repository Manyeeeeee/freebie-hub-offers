// Cybersecurity competitions (CTFs) from the CTFtime API. Only open, online events; links go to ctftime.org.
import { fetchJson, plain, slug, compactDate } from './common.mjs';
import { isDate } from '../checks.mjs';

const API = 'https://ctftime.org/api/v1/events/';

export async function ctftime(today, days = 45, max = 15) {
  const start = Math.floor(Date.parse(today + 'T00:00:00Z') / 1000);
  const finish = start + days * 86400;
  const list = await fetchJson(`${API}?limit=100&start=${start}&finish=${finish}`);
  if (!Array.isArray(list)) throw new Error('CTFtime returned something unexpected');
  const out = [];
  for (const r of list.slice(0, 300)) {
    if (!r || typeof r !== 'object' || r.onsite === true) continue;
    if (typeof r.restrictions === 'string' && r.restrictions !== 'Open') continue;
    const id = Number(r.id);
    const title = plain(r.title, 90);
    const starts = typeof r.start === 'string' ? r.start.slice(0, 10) : null;
    const ends = typeof r.finish === 'string' ? r.finish.slice(0, 10) : starts;
    const page = `https://ctftime.org/event/${id}/`;
    if (!Number.isSafeInteger(id) || id <= 0 || !title || !isDate(starts) || !isDate(ends) || ends < starts || starts < today) continue;
    const format = plain(r.format, 20);
    out.push({
      id: `ctf-${slug(title, 36)}-${compactDate(starts)}`,
      title, title_ar: title, provider: 'CTFtime', category: 'events', type: 'event',
      summary: `An online cybersecurity competition (Capture The Flag${format ? ', ' + format : ''}). Teams of any level can usually take part for free; read the rules and sign up on CTFtime.`,
      summary_ar: `مسابقة أمن سيبراني أونلاين (التقاط العلم${format ? '، ' + format : ''}). غالباً يمكن لأي فريق المشاركة مجاناً؛ اقرأ القواعد وسجّل من CTFtime.`,
      needs: 'account', card: false, url: page, checked: today, tags: ['security', 'ctf', 'competition'], source: 'ctftime',
      event: { starts, ends, mode: 'online' },
      // Popular competitions first, so a busy week does not fill the list with tiny ones.
      _rank: (Number(r.participants) || 0) + (Number(r.weight) || 0) * 20,
    });
  }
  return out.sort((a, b) => b._rank - a._rank).slice(0, max).map(({ _rank, ...o }) => o);
}
