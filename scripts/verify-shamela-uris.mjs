#!/usr/bin/env node
/**
 * Live-verify every non-null `external_uris.shamela` entry in `data/graph/books.json`
 * against https://shamela.ws/book/<id> and check zero duplicates.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, '..');
const booksPath = join(rootDir, 'data', 'graph', 'books.json');
const books = JSON.parse(readFileSync(booksPath, 'utf-8'));

const STOP = new Set([
  'كتاب', 'في', 'على', 'الى', 'عن', 'من', 'شرح', 'حاشية', 'حاشيتا',
  'مختصر', 'متن', 'فقه', 'مذهب', 'الامام', 'المسمى', 'المكتبة', 'الشاملة',
  'ط', 'ت', 'دار', 'بن', 'ابن', 'ابي', 'ابو', 'للامام', 'للشيخ'
]);

function normAr(s) {
  return String(s || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FF0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function keywords(titleAr) {
  return normAr(titleAr)
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP.has(w))
    .map((w) => (w.startsWith('ال') && w.length > 4 ? w.slice(2) : w));
}

// 1. Uniqueness check across all 94 books
const seen = new Map();
const targets = [];
for (const b of books) {
  const uri = b?.external_uris?.shamela ?? null;
  if (uri === null) continue;
  const m = /^shamela:(\d+)(?::\d+:\d+)?$/.exec(uri);
  if (!m) {
    console.error(`[FAIL] Invalid shamela URI format on ${b.slug}: ${uri}`);
    process.exit(1);
  }
  if (seen.has(uri)) {
    console.error(`[FAIL] Duplicate shamela URI ${uri} on ${seen.get(uri)} and ${b.slug}`);
    process.exit(1);
  }
  seen.set(uri, b.slug);
  targets.push({ book: b, uri, shamelaId: m[1] });
}

console.log(`Checking ${targets.length}/${books.length} populated Shamela URIs against shamela.ws (concurrency=4)...`);

const CONCURRENCY = 4;
let cursor = 0;
let passed = 0;
let blocked = 0;
const failures = [];

async function verifyOne(item) {
  const { book, uri, shamelaId } = item;
  const url = `https://shamela.ws/book/${shamelaId}`;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: {
          'User-Agent': 'turath-graph-verifier/0.1 (+https://github.com/ridloabelian/turath-graph)',
          'Accept-Language': 'ar,en;q=0.5'
        },
        signal: AbortSignal.timeout(15000)
      });
      if (resp.status === 403 || resp.status === 429) {
        blocked += 1;
        failures.push({ slug: book.slug, uri, reason: `HTTP ${resp.status} (rate-limit/block)` });
        return;
      }
      if (resp.status !== 200) {
        failures.push({ slug: book.slug, uri, reason: `HTTP ${resp.status}` });
        return;
      }
      const html = await resp.text();
      if (/cf-turnstile|captcha|verify you are human/i.test(html)) {
        blocked += 1;
        failures.push({ slug: book.slug, uri, reason: 'Anti-bot/CAPTCHA gate' });
        return;
      }
      const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
      const pageTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
      const normPageTitle = normAr(pageTitle);
      const kws = keywords(book.title_ar);
      const matched = kws.filter((k) => normPageTitle.includes(k));
      if (matched.length === 0) {
        failures.push({
          slug: book.slug,
          uri,
          reason: `Title mismatch: expected keyword from ${JSON.stringify(kws)} in ${JSON.stringify(pageTitle)}`
        });
        return;
      }
      passed += 1;
      console.log(`[PASS] ${book.slug} -> ${uri} | ${pageTitle} (matched: ${matched.slice(0, 3).join(',')})`);
      return;
    } catch (err) {
      if (attempt === 2) {
        failures.push({ slug: book.slug, uri, reason: String(err) });
      }
    }
  }
}

async function worker() {
  while (cursor < targets.length) {
    const idx = cursor++;
    await verifyOne(targets[idx]);
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

console.log(`\nSummary: ${passed}/${targets.length} verified PASS, ${failures.length} failed (${blocked} blocked/rate-limited).`);
if (failures.length > 0) {
  for (const f of failures) {
    console.error(`[FAIL] ${f.slug} (${f.uri}): ${f.reason}`);
  }
  process.exit(blocked > 0 ? 3 : 2);
}
