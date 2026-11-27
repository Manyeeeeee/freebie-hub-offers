// Shared helpers for the automatic event sources.
import { COUNTRY_CODES } from '../checks.mjs';

const UA = 'freebie-hub-offers-build (+https://github.com/Manyeeeeee/freebie-hub-offers)';
const MAX_BYTES = 5_000_000;

/** GET with a timeout and a size cap. Throws on any HTTP error. */
export async function fetchText(url, { timeoutMs = 20000, headers = {} } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': UA, ...headers }, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new Error(`Response too large from ${url}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url, opts) {
  return JSON.parse(await fetchText(url, opts));
}

/** Plain text: tags, entities, control and direction characters removed, whitespace squeezed, length capped. */
export function plain(v, max) {
  if (typeof v !== 'string') return '';
  let s = v.replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, ' ');
  s = s.replace(/[<>\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

export function slug(s, max = 30) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
}

/** 2026-12-19 -> 261219, used to keep ids unique across editions of the same event. */
export const compactDate = (d) => d.slice(2).replace(/-/g, '');

const display = new Intl.DisplayNames(['en'], { type: 'region' });
const BY_NAME = new Map();
for (const code of COUNTRY_CODES) {
  try { BY_NAME.set(display.of(code).toLowerCase(), code); } catch { /* skip */ }
}
const ALIASES = {
  'usa': 'US', 'u.s.a.': 'US', 'u.s.': 'US', 'united states of america': 'US', 'uk': 'GB', 'u.k.': 'GB', 'england': 'GB',
  'scotland': 'GB', 'wales': 'GB', 'uae': 'AE', 'u.a.e.': 'AE', 'south korea': 'KR', 'korea': 'KR', 'czech republic': 'CZ',
  'russia': 'RU', 'vietnam': 'VN', 'turkey': 'TR', 'türkiye': 'TR', 'the netherlands': 'NL', 'holland': 'NL',
  'hong kong sar china': 'HK', 'taiwan': 'TW', 'ivory coast': 'CI', 'macedonia': 'MK', 'bosnia': 'BA',
};
/** "Germany", "U.S.A.", "UAE" -> ISO code, or null. */
export function countryCode(name) {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase();
  if (/^[a-z]{2}$/.test(n) && COUNTRY_CODES.has(n.toUpperCase())) return n.toUpperCase();
  return ALIASES[n] ?? BY_NAME.get(n) ?? null;
}

export function countryName(code) {
  try { return display.of(code); } catch { return code; }
}

const display_ar = new Intl.DisplayNames(['ar'], { type: 'region' });
export function countryNameAr(code) {
  try { return display_ar.of(code); } catch { return code; }
}

// Arabic names for cities that often host events near the app's main audience. Others stay in English.
const CITY_AR = {
  cairo: 'القاهرة', giza: 'الجيزة', alexandria: 'الإسكندرية', 'new cairo': 'القاهرة الجديدة', mansoura: 'المنصورة',
  assiut: 'أسيوط', aswan: 'أسوان', luxor: 'الأقصر', damanhour: 'دمنهور', tanta: 'طنطا', zagazig: 'الزقازيق',
  'port said': 'بورسعيد', ismailia: 'الإسماعيلية', suez: 'السويس', 'beni suef': 'بني سويف', minya: 'المنيا', sohag: 'سوهاج',
  dubai: 'دبي', 'abu dhabi': 'أبوظبي', sharjah: 'الشارقة', riyadh: 'الرياض', jeddah: 'جدة', dammam: 'الدمام',
  doha: 'الدوحة', 'kuwait city': 'مدينة الكويت', manama: 'المنامة', muscat: 'مسقط', amman: 'عمّان', beirut: 'بيروت',
  casablanca: 'الدار البيضاء', rabat: 'الرباط', tunis: 'تونس', algiers: 'الجزائر', istanbul: 'إسطنبول',
  london: 'لندن', paris: 'باريس', berlin: 'برلين', amsterdam: 'أمستردام', barcelona: 'برشلونة', madrid: 'مدريد',
  'new york': 'نيويورك', 'san francisco': 'سان فرانسيسكو', singapore: 'سنغافورة', toronto: 'تورونتو',
};
export const cityAr = (city) => (typeof city === 'string' ? CITY_AR[city.trim().toLowerCase()] ?? null : null);

/** Sorts events by start date and keeps at most `max`. */
export function soonest(list, max) {
  return [...list].sort((a, b) => a.event.starts.localeCompare(b.event.starts)).slice(0, max);
}

export const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
