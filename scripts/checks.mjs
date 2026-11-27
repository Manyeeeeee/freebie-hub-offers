// Rules every offer must pass before it is published. They match what the app itself accepts
// (src/lib/catalog.ts in the app), plus a few publishing rules that keep the list honest.
import { readFileSync } from 'node:fs';

const countries = JSON.parse(readFileSync(new URL('../data/countries.json', import.meta.url), 'utf8'));
export const COUNTRY_CODES = new Set(countries.codes);

export const CATEGORIES = ['apps', 'tech', 'shopping', 'courses', 'health', 'entertainment', 'services', 'events'];
export const TYPES = ['free', 'trial', 'student-free', 'student-discount', 'event'];
export const NEEDS = ['none', 'account', 'school-email', 'student-proof'];
export const SOURCES = ['ctftime', 'dev.events', 'confs.tech', 'gdg'];
const ID = /^[a-z0-9][a-z0-9-]{1,59}$/;
const FIELDS = new Set([
  'id', 'title', 'title_ar', 'provider', 'category', 'type', 'summary', 'summary_ar', 'needs', 'card', 'trial_days',
  'discount', 'ends', 'url', 'checked', 'tags', 'affiliate', 'source', 'event', 'image', 'logo', 'where',
]);
const EVENT_FIELDS = new Set(['starts', 'ends', 'mode', 'country', 'city', 'city_ar', 'venue', 'schedule', 'schedule_ar']);
// Tags, control characters and text-direction tricks are never allowed in visible text.
const BAD_TEXT = /[<>\u0000-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩﻿]/;

export function isDate(v) {
  if (typeof v !== 'string') return false;
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 2020 && +m[1] <= 2100;
}

/** An https address on a real host name: no IP addresses, no user names or passwords, no other schemes. */
export function isSafeUrl(v) {
  if (typeof v !== 'string' || v.length > 2048) return false;
  let u;
  try { u = new URL(v); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  if (!u.hostname.includes('.') || /^\d+(\.\d+){3}$/.test(u.hostname) || u.hostname.startsWith('[')) return false;
  return true;
}

function text(problems, row, field, max, required) {
  const v = row[field];
  if (v == null || v === '') { if (required) problems.push(`"${field}" is missing`); return; }
  if (typeof v !== 'string') return problems.push(`"${field}" must be text`);
  if (v.length > max) problems.push(`"${field}" is ${v.length} characters; the most is ${max}`);
  if (BAD_TEXT.test(v)) problems.push(`"${field}" contains < > or hidden control characters`);
}

/**
 * Checks one offer. Returns a list of problems in plain words (empty = fine).
 * `today` is 'YYYY-MM-DD'. Hand-written offers must say when they were last checked.
 */
export function checkOffer(row, today) {
  const p = [];
  if (!row || typeof row !== 'object' || Array.isArray(row)) return ['is not an offer (expected a list item with fields)'];
  for (const k of Object.keys(row)) if (!FIELDS.has(k)) p.push(`unknown field "${k}" (typo?)`);
  if (typeof row.id !== 'string' || !ID.test(row.id)) p.push('"id" must be 2-60 lowercase letters, digits or dashes, starting with a letter or digit');
  if (!CATEGORIES.includes(row.category)) p.push(`"category" must be one of: ${CATEGORIES.join(', ')}`);
  if (!TYPES.includes(row.type)) p.push(`"type" must be one of: ${TYPES.join(', ')}`);
  text(p, row, 'title', 90, true);
  text(p, row, 'title_ar', 90, false);
  text(p, row, 'provider', 60, true);
  text(p, row, 'summary', 420, true);
  text(p, row, 'summary_ar', 420, false);
  if (!isSafeUrl(row.url)) p.push('"url" must be a full https:// address on a real web site (no IP addresses or passwords)');
  if (row.needs != null && !NEEDS.includes(row.needs)) p.push(`"needs" must be one of: ${NEEDS.join(', ')}`);
  if (row.card != null && typeof row.card !== 'boolean') p.push('"card" must be true or false');
  if (row.affiliate != null && typeof row.affiliate !== 'boolean') p.push('"affiliate" must be true or false');
  if (row.type === 'trial') {
    if (!Number.isInteger(row.trial_days) || row.trial_days < 1 || row.trial_days > 365) p.push('a trial needs "trial_days" (a whole number from 1 to 365)');
    if (row.card !== true) p.push('a trial must say "card: true" so the app shows the payment-card warning');
  } else if (row.trial_days != null) p.push('"trial_days" only belongs on a trial');
  if ((row.type === 'student-free' || row.type === 'student-discount') && row.needs !== 'school-email' && row.needs !== 'student-proof') {
    p.push('a student offer must say what proof is needed: "needs: school-email" or "needs: student-proof"');
  }
  if (row.discount != null && (!Number.isInteger(row.discount) || row.discount < 1 || row.discount > 99)) p.push('"discount" must be a whole number from 1 to 99');
  if (row.ends != null && !isDate(row.ends)) p.push('"ends" must be a date like 2026-12-31');
  if (row.source == null) {
    if (!isDate(row.checked)) p.push('"checked" must be the date you last opened the page, like 2026-11-27');
    // GitHub's clock is UTC, a few hours behind Egypt: a date one day ahead is your local "today", not a typo.
    else if (row.checked > nextDay(today)) p.push('"checked" is in the future');
  } else if (!SOURCES.includes(row.source)) p.push(`"source" must be one of: ${SOURCES.join(', ')} (leave it out for offers you checked by hand)`);
  for (const f of ['image', 'logo']) if (row[f] != null && !isSafeUrl(row[f])) p.push(`"${f}" must be an https address`);
  if (row.tags != null) {
    if (!Array.isArray(row.tags) || row.tags.length > 12) p.push('"tags" must be a list of at most 12 words');
    else for (const t of row.tags) if (typeof t !== 'string' || t.length > 30 || BAD_TEXT.test(t)) p.push(`tag "${t}" is not a short plain word`);
  }
  if (row.where != null && row.where !== 'worldwide' && row.where !== 'selected') {
    if (!Array.isArray(row.where) || row.where.length === 0 || !row.where.every((c) => COUNTRY_CODES.has(c))) {
      p.push('"where" must be worldwide, selected, or a list of two-letter country codes like [EG, SA]');
    }
  }
  if (row.category === 'events') checkEvent(p, row.event);
  else if (row.event != null) p.push('"event" only belongs on offers in the events category');
  return p;
}

function checkEvent(p, e) {
  if (e == null) return; // no block: the app shows it as an ongoing online event (programmes like MLH Global Hack Week)
  if (typeof e !== 'object' || Array.isArray(e)) return p.push('"event" must be a block with mode and dates (or a schedule)');
  for (const k of Object.keys(e)) if (!EVENT_FIELDS.has(k)) p.push(`unknown event field "${k}"`);
  if (e.mode !== 'online' && e.mode !== 'in-person') p.push('"event.mode" must be online or in-person');
  if (e.mode === 'in-person' && !COUNTRY_CODES.has(e.country)) p.push('an in-person event needs "event.country" as a two-letter code like EG');
  for (const [f, max] of [['city', 40], ['city_ar', 40], ['venue', 80], ['schedule', 80], ['schedule_ar', 80]]) {
    if (e[f] != null && (typeof e[f] !== 'string' || e[f].length > max || BAD_TEXT.test(e[f]))) p.push(`"event.${f}" must be plain text of at most ${max} characters`);
  }
  if (e.starts == null) {
    if (!e.schedule) p.push('an event needs "event.starts" (a date) or, for a repeating event, "event.schedule"');
    return;
  }
  if (!isDate(e.starts)) p.push('"event.starts" must be a date like 2026-12-19');
  if (e.ends != null && !isDate(e.ends)) p.push('"event.ends" must be a date like 2026-12-19');
  if (isDate(e.starts) && isDate(e.ends) && e.ends < e.starts) p.push('"event.ends" is before "event.starts"');
}

/** True when the offer (or its event) has already ended. Ended offers are left out of the published list. */
export function hasEnded(row, today) {
  if (isDate(row.ends) && row.ends < today) return true;
  const e = row.event;
  if (e && typeof e === 'object') {
    const end = isDate(e.ends) ? e.ends : isDate(e.starts) ? e.starts : null;
    if (end && end < today) return true;
  }
  return false;
}

/** Normalised address, used to spot the same page listed twice. */
export function urlKey(u) {
  try {
    const x = new URL(u);
    return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch {
    return String(u);
  }
}

const nextDay = (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);

export function localToday(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}
