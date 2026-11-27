// Tech conferences from confs.tech (github.com/tech-conferences/conference-data, MIT licence).
import { fetchJson, plain, slug, compactDate, countryCode, countryName, countryNameAr, cityAr, addDays } from './common.mjs';
import { isDate, isSafeUrl } from '../checks.mjs';

const RAW = 'https://raw.githubusercontent.com/tech-conferences/conference-data/main/conferences';
const API = 'https://api.github.com/repos/tech-conferences/conference-data/contents/conferences';
// Used when the GitHub API is rate-limited: the topics confs.tech has had for years.
const FALLBACK_TOPICS = ['accessibility', 'android', 'api', 'data', 'devops', 'dotnet', 'general', 'golang', 'graphql', 'ios',
  'java', 'javascript', 'kotlin', 'leadership', 'networking', 'opensource', 'performance', 'php', 'product', 'python', 'ruby',
  'rust', 'security', 'sre', 'testing', 'typescript', 'ux'];

// [English phrase, Arabic phrase, tag]
const TOPIC = {
  data: ['data and AI conference', 'مؤتمر البيانات والذكاء الاصطناعي', 'data'],
  javascript: ['JavaScript conference', 'مؤتمر JavaScript', 'javascript'],
  typescript: ['TypeScript conference', 'مؤتمر TypeScript', 'javascript'],
  python: ['Python conference', 'مؤتمر Python', 'python'],
  android: ['Android conference', 'مؤتمر أندرويد', 'android'],
  ios: ['iOS conference', 'مؤتمر iOS', 'ios'],
  kotlin: ['Kotlin conference', 'مؤتمر Kotlin', 'android'],
  java: ['Java conference', 'مؤتمر Java', 'java'],
  security: ['security conference', 'مؤتمر الأمن السيبراني', 'security'],
  devops: ['DevOps conference', 'مؤتمر DevOps', 'devops'],
  sre: ['site reliability conference', 'مؤتمر موثوقية الأنظمة', 'devops'],
  ux: ['design and UX conference', 'مؤتمر التصميم وتجربة المستخدم', 'design'],
  accessibility: ['accessibility conference', 'مؤتمر إتاحة الوصول', 'design'],
  product: ['product conference', 'مؤتمر إدارة المنتجات', 'product'],
  leadership: ['tech leadership conference', 'مؤتمر القيادة التقنية', 'leadership'],
  opensource: ['open source conference', 'مؤتمر المصادر المفتوحة', 'open-source'],
};
const GENERIC = ['tech conference', 'مؤتمر تقني', 'tech'];

async function topics(year) {
  try {
    const headers = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
    const list = await fetchJson(`${API}/${year}`, { headers });
    return list.map((f) => f.name).filter((n) => /^[a-z0-9-]+\.json$/.test(n)).map((n) => n.slice(0, -5));
  } catch {
    return FALLBACK_TOPICS;
  }
}

/** Upcoming conferences in the next `days` days, converted to offers. */
export async function confsTech(today, days = 120) {
  const until = addDays(today, days);
  const years = [...new Set([today.slice(0, 4), until.slice(0, 4)])];
  const rows = [];
  for (const year of years) {
    for (const topic of await topics(year)) {
      try {
        const list = await fetchJson(`${RAW}/${year}/${topic}.json`);
        if (Array.isArray(list)) for (const r of list.slice(0, 2000)) rows.push([topic, r]);
      } catch { /* one topic file missing is fine */ }
    }
  }
  if (rows.length === 0) throw new Error('confs.tech returned nothing');
  const out = new Map();
  for (const [topic, r] of rows) {
    if (!r || typeof r !== 'object') continue;
    const starts = r.startDate, ends = isDate(r.endDate) ? r.endDate : r.startDate;
    if (!isDate(starts) || starts < today || starts > until || ends < starts) continue;
    const url = typeof r.url === 'string' ? r.url.trim() : '';
    const name = plain(r.name, 90);
    if (!name || !isSafeUrl(url)) continue;
    const online = r.online === true && !r.city;
    const code = online ? null : countryCode(r.country);
    if (!online && !code) continue;
    const city = online ? null : plain(r.city, 40) || null;
    const [phrase, phraseAr, tag] = TOPIC[topic] ?? GENERIC;
    const where = online ? '' : ` in ${[city, countryName(code)].filter(Boolean).join(', ')}`;
    const whereAr = online ? '' : ` في ${[cityAr(city) ?? city, countryNameAr(code)].filter(Boolean).join('، ')}`;
    const id = `conf-${slug(name)}-${compactDate(starts)}`;
    if (out.has(id)) continue;
    out.set(id, {
      id, title: name, title_ar: name, provider: 'confs.tech', category: 'events', type: 'event',
      summary: `${online ? 'An online ' : 'A '}${phrase}${where}. Tickets are often paid; check the page for prices, student discounts and free passes.`,
      summary_ar: `${phraseAr}${online ? ' أونلاين' : whereAr}. التذاكر غالباً مدفوعة؛ راجع الصفحة لمعرفة الأسعار وخصومات الطلاب والتذاكر المجانية.`,
      needs: 'none', card: false, url, checked: today, tags: [tag, 'conference', 'tech'], source: 'confs.tech',
      event: online
        ? { starts, ends, mode: 'online' }
        : { starts, ends, mode: 'in-person', country: code, ...(city ? { city } : {}), ...(cityAr(city) ? { city_ar: cityAr(city) } : {}) },
    });
  }
  return [...out.values()];
}
