// Opens every link in offers.yml and writes a short report of the ones that look broken,
// plus offers that have ended and can be deleted. Writes nothing when everything is fine.
//   node scripts/check-links.mjs [report.md]
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'yaml';
import { hasEnded, localToday } from './checks.mjs';

const out = process.argv[2] || 'link-report.md';
const today = localToday();
const offers = parse(readFileSync('offers.yml', 'utf8')).offers ?? [];
// Many big sites refuse automated visitors; those answers do not mean the page is gone.
const BLOCKED = new Set([401, 403, 405, 406, 429, 451, 503]);

async function probe(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch(url, {
      redirect: 'follow', signal: ctl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (link check for the Freebie Hub offer list)', Accept: 'text/html,*/*' },
    });
    res.body?.cancel().catch(() => {});
    if (res.ok || BLOCKED.has(res.status)) return null;
    return `HTTP ${res.status}`;
  } catch (e) {
    return e.name === 'AbortError' ? 'no answer within 20 seconds' : 'could not connect';
  } finally {
    clearTimeout(timer);
  }
}

const broken = [];
const queue = offers.filter((o) => o && typeof o.url === 'string' && !hasEnded(o, today));
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const o = queue.shift();
    let why = await probe(o.url);
    if (why) why = await probe(o.url); // one retry: sites have bad minutes too
    if (why) broken.push(`- **${o.id}**: ${why} - ${o.url}`);
  }
}));
const ended = offers.filter((o) => o && hasEnded(o, today)).map((o) => `- **${o.id}** (${o.ends ?? o.event?.ends ?? o.event?.starts})`);
const stale = offers.filter((o) => o && typeof o.checked === 'string' && !hasEnded(o, today)
  && Date.parse(today) - Date.parse(o.checked) > 90 * 86_400_000).map((o) => `- **${o.id}** (last checked ${o.checked})`);

let report = '';
if (broken.length) report += `## Links that look broken\nOpen each one. If the offer is gone, delete it from offers.yml; if it moved, update the url.\n\n${broken.sort().join('\n')}\n\n`;
if (ended.length) report += `## Offers that have ended\nThe app already hides these. Delete them from offers.yml when convenient.\n\n${ended.join('\n')}\n\n`;
if (stale.length) report += `## Not checked for over 3 months\nOpen the page, confirm the offer still works, and update "checked".\n\n${stale.join('\n')}\n`;
writeFileSync(out, report);
console.log(report || 'All links look fine.');
