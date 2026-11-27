import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkOffer, hasEnded, isSafeUrl } from '../scripts/checks.mjs';
import { devEvents } from '../scripts/sources/dev-events.mjs';
import { countryCode } from '../scripts/sources/common.mjs';

const TODAY = '2026-11-27';
const good = {
  id: 'canva-free', title: 'Canva free plan', provider: 'Canva', category: 'apps', type: 'free',
  summary: 'Design anything for free.', url: 'https://www.canva.com/', checked: '2026-11-20',
};

test('a correct offer passes', () => {
  assert.deepEqual(checkOffer(good, TODAY), []);
});

test('hostile or careless offers are refused with a reason', () => {
  const cases = [
    [{ ...good, url: 'http://canva.com' }, /https/],
    [{ ...good, url: 'javascript:alert(1)' }, /https/],
    [{ ...good, url: 'https://1.2.3.4/' }, /https/],
    [{ ...good, url: 'https://user:pw@canva.com/' }, /https/],
    [{ ...good, title: '<img src=x onerror=alert(1)>' }, /control/],
    [{ ...good, title: 'Canva ‮gnp.exe' }, /control/],
    [{ ...good, id: 'Bad ID!' }, /"id"/],
    [{ ...good, category: 'gambling' }, /category/],
    [{ ...good, type: 'trial' }, /trial_days/],
    [{ ...good, type: 'trial', trial_days: 30 }, /card: true/],
    [{ ...good, type: 'student-free' }, /proof/],
    [{ ...good, checked: '2026-11-29' }, /future/],
    [{ ...good, checked: undefined }, /checked/],
    [{ ...good, where: ['XX'] }, /where/],
    [{ ...good, titel: 'typo' }, /unknown field/],
    [{ ...good, discount: 150 }, /discount/],
    [{ ...good, category: 'events', event: { mode: 'in-person', starts: '2026-12-01' } }, /country/],
    [{ ...good, category: 'events', event: { mode: 'online', starts: '2026-12-05', ends: '2026-12-01' } }, /before/],
    [{ ...good, summary: 'x'.repeat(421) }, /421/],
  ];
  for (const [row, why] of cases) {
    const p = checkOffer(row, TODAY);
    assert.ok(p.some((m) => why.test(m)), `expected ${why} for ${JSON.stringify(row).slice(0, 80)}, got ${JSON.stringify(p)}`);
  }
});

test('a "checked" date one day ahead is accepted (GitHub runs on UTC, Egypt is ahead)', () => {
  assert.deepEqual(checkOffer({ ...good, checked: '2026-11-28' }, TODAY), []);
});

test('a trial with the card warning passes', () => {
  assert.deepEqual(checkOffer({ ...good, type: 'trial', trial_days: 30, card: true }, TODAY), []);
});

test('ended offers and events are recognised', () => {
  assert.equal(hasEnded({ ...good, ends: '2026-11-26' }, TODAY), true);
  assert.equal(hasEnded({ ...good, ends: TODAY }, TODAY), false);
  assert.equal(hasEnded({ ...good, event: { starts: '2026-11-20', ends: '2026-11-21' } }, TODAY), true);
  assert.equal(hasEnded({ ...good, event: { schedule: 'Every Friday' } }, TODAY), false);
});

test('safe urls', () => {
  assert.equal(isSafeUrl('https://gdg.community.dev/e/abc/'), true);
  assert.equal(isSafeUrl('https://[::1]/'), false);
  assert.equal(isSafeUrl('https://localhost/'), false);
});

test('country names from the sources become codes', () => {
  assert.equal(countryCode('Egypt'), 'EG');
  assert.equal(countryCode('U.S.A.'), 'US');
  assert.equal(countryCode('United Kingdom'), 'GB');
  assert.equal(countryCode('UAE'), 'AE');
  assert.equal(countryCode('Atlantis'), null);
});

test('dev.events feed is read correctly, masterclasses and hostile items are skipped', async () => {
  const item = (title, link, desc, cats, pic = '') => `<item><title><![CDATA[${title}]]></title><link>${link}</link>
    <guid>${link.split('/').pop()}</guid><description><![CDATA[${desc}]]></description>
    ${cats.map((c) => `<category>${c}</category>`).join('')}${pic}</item>`;
  const pic = '<enclosure url="https://res.cloudinary.com/x/l_text:Lato_40:Dec%252010-11%25202026,g_north_west/y.png" length="0" type="image/png"/>';
  const xml = '<rss><channel>' + [
    item('Cairo AI Summit', 'https://dev.events/conferences/cairo-ai-summit-abc123', 'Cairo AI Summit is happening on December 10, 2026 in Cairo, Egypt, Africa. More information: x', ['AI', 'conference'], pic),
    item('React Online', 'https://dev.events/conferences/react-online-x1', 'React Online is happening on January 5, 2027, Online. More information: x', ['React', 'conference']),
    item('Paid Masterclass', 'https://dev.events/conferences/paid-1', 'Paid Masterclass is happening on December 10, 2026, Online.', ['Java', 'masterclass']),
    item('Evil', 'javascript:alert(1)', 'Evil is happening on December 10, 2026, Online.', ['conference']),
    item('Past Conf', 'https://dev.events/conferences/past-1', 'Past Conf is happening on October 1, 2026, Online.', ['conference']),
  ].join('') + '</channel></rss>';
  const list = await devEvents(TODAY, 120, xml);
  assert.deepEqual(list.map((o) => o.title), ['Cairo AI Summit', 'React Online']);
  const cairo = list[0];
  assert.deepEqual(cairo.event, { starts: '2026-12-10', ends: '2026-12-11', mode: 'in-person', country: 'EG', city: 'Cairo', city_ar: 'القاهرة' });
  for (const o of list) assert.deepEqual(checkOffer(o, TODAY), [], o.id);
});
