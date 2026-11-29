// Finds the preview picture and icon that a page publishes for link previews (the same ones WhatsApp,
// Facebook or Slack show when someone shares the link): <meta property="og:image"> and the page's
// touch icon. Nothing is copied: the app shows the picture straight from the brand's own site.
//
// Results are cached in the published pictures.json, so each page is opened at most every two weeks.
// The app keeps a copy in loot-alert/tools/pictures.mjs for its built-in lists (keep the two in step).
function isHttps(url) {
  if (typeof url !== 'string' || url.length > 600) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const h = u.hostname;
  if (!h.includes('.') || /^\d+(\.\d+){3}$/.test(h) || h.startsWith('[')) return false;
  return u.href === url || u.href === url + '/';
}

export const PICTURE_UA = 'FreebieHubBot/1.0 (+https://manyeeeeee.github.io/freebie-hub-offers/; link previews)';
const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 10_000;
export const REFRESH_DAYS = 14;

const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? m[5] ?? '');
  }
  return out;
}

/** An absolute, clean https address, or null. */
export function cleanImageUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let u;
  try { u = new URL(value.trim(), base); } catch { return null; }
  if (u.protocol === 'http:') u.protocol = 'https:';
  u.hash = '';
  const href = u.href;
  if (href.length > 600 || /\.svg(\?|$)/i.test(u.pathname)) return null;
  return isHttps(href) ? href : null;
}

/** Reads the preview picture and the best icon from a page's HTML. */
export function readPictures(html, pageUrl) {
  const head = html.slice(0, 400_000);
  let image = null;
  let icon = null;
  let iconSize = -1;
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || '').toLowerCase();
    if (!image && ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src'].includes(key)) {
      image = cleanImageUrl(a.content, pageUrl);
    }
  }
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase().split(/\s+/);
    if (!rel.includes('apple-touch-icon') && !rel.includes('icon') && !rel.includes('apple-touch-icon-precomposed')) continue;
    const url = cleanImageUrl(a.href, pageUrl);
    if (!url || /\.ico(\?|$)/i.test(new URL(url).pathname)) continue;
    const sizes = (a.sizes || '').match(/(\d+)x\d+/);
    const size = sizes ? +sizes[1] : rel.includes('apple-touch-icon') ? 180 : 32;
    if (size > iconSize) { icon = url; iconSize = size; }
  }
  return { image, logo: iconSize >= 64 ? icon : null };
}

async function fetchHtml(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': PICTURE_UA, Accept: 'text/html' }, redirect: 'follow', signal: ctrl.signal });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) return null;
    const reader = res.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      chunks.push(value);
      if (size > MAX_BYTES) { ctrl.abort(); break; }
    }
    return { html: Buffer.concat(chunks).toString('utf8'), finalUrl: res.url || url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Adds `image` and `logo` to every item that has none, using the cache where possible.
 * @param {object[]} items   offers or events (each with .url)
 * @param {Record<string, {at:number, image:string|null, logo:string|null}>} cache  updated in place
 * @param {{now:number, maxNew?:number, fetchPage?:typeof fetchHtml}} opts
 */
export async function addPictures(items, cache, { now, maxNew = 250, fetchPage = fetchHtml } = {}) {
  const fresh = (e) => e && Number(e.at) > now - REFRESH_DAYS * 86_400_000;
  const want = [...new Set(items.filter((o) => !o.image && o.url).map((o) => o.url))].filter((u) => !fresh(cache[u]));
  const todo = want.slice(0, maxNew);
  let found = 0;
  const queue = [...todo];
  const worker = async () => {
    while (queue.length) {
      const url = queue.shift();
      const page = await fetchPage(url);
      if (!page) {
        // Keep the old answer if the page is down today; otherwise remember that it has none.
        if (!cache[url]) cache[url] = { at: now, image: null, logo: null };
        continue;
      }
      const pics = readPictures(page.html, page.finalUrl);
      cache[url] = { at: now, image: pics.image, logo: pics.logo };
      if (pics.image) found += 1;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  for (const o of items) {
    const hit = cache[o.url];
    if (!o.image && hit?.image) o.image = hit.image;
    if (!o.logo && hit?.logo) o.logo = hit.logo;
  }
  return { checked: todo.length, found, waiting: want.length - todo.length };
}
