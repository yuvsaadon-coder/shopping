// בדיקות: השרת (מפענחים, גודל אריזה, מיזוג, נקודות קצה, הניתוח של Claude) והאפליקציה בדפדפן עם שרת מדומה
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { parseWooStore, parseShopifySuggest, parseShufersal, parseRami, parseHtmlProducts, parseSize, unitPrice, promoText, mergeShop, handle, advicePrompt } from '../worker/worker.js';
import { PRODUCTS } from '../products.js';

// ---------- רשימת הפתיחה ----------
assert.ok(PRODUCTS.length >= 40, 'products from the chat');
assert.equal(new Set(PRODUCTS.map(p => p.id)).size, PRODUCTS.length, 'unique ids');
assert.equal(new Set(PRODUCTS.map(p => p.name)).size, PRODUCTS.length, 'unique names');
assert.ok(PRODUCTS.every(p => p.count >= 3 && p.emoji && p.q), 'each appeared 3+ times and has an icon and a search term');

// ---------- גודל אריזה, מחיר ליחידה, מבצעים ----------
assert.deepEqual(parseSize('טופו טבעי 300 גרם'), { amount: 300, unit: 'g' });
assert.deepEqual(parseSize('בשר טחון 1 ק"ג'), { amount: 1000, unit: 'g' });
assert.deepEqual(parseSize('חלב 3% 1 ליטר'), { amount: 1000, unit: 'ml' });
assert.deepEqual(parseSize('רוטב סויה 250 מ"ל'), { amount: 250, unit: 'ml' });
assert.deepEqual(parseSize('ביצים L 12 יח\''), { amount: 12, unit: 'unit' });
assert.deepEqual(parseSize('מארז 2*500 גרם'), { amount: 1000, unit: 'g' });
assert.equal(parseSize('חסה'), null);
assert.deepEqual(unitPrice(12, { amount: 300, unit: 'g' }), { value: 4, per: 'ל-100 גרם' });
assert.deepEqual(unitPrice(24, { amount: 12, unit: 'unit' }), { value: 2, per: 'ליחידה' });
assert.equal(promoText({ name: 'x', promotionMsg: '2 ב-20 ₪' }), '2 ב-20 ₪');
assert.equal(promoText({ promotions: [{ description: '1+1 על כל המותג' }] }), '1+1 על כל המותג');
assert.equal(promoText({ sale: null, price: 3 }), '');

// ---------- מפענחים ----------
const sh = parseShufersal({ results: [
  { name: 'טופו טבעי', price: { value: 11.9 }, unitDescription: '300 גרם', url: '/online/he/p/P_1', promotionMsg: '2 ב-20 ₪',
    images: [{ format: 'small', url: 'https://res.cloudinary.com/s.jpg' }, { format: 'medium', url: 'https://res.cloudinary.com/m.jpg' }] },
  { name: 'בלי מחיר', price: {} }] });
assert.equal(sh.length, 1);
assert.deepEqual({ ...sh[0], unitPrice: undefined }, { name: 'טופו טבעי', price: 11.9, unit: '300 גרם', image: 'https://res.cloudinary.com/m.jpg', url: 'https://www.shufersal.co.il/online/he/p/P_1', promo: '2 ב-20 ₪', unitPrice: undefined });
assert.deepEqual(sh[0].unitPrice, { value: 3.97, per: 'ל-100 גרם' });
const ra = parseRami({ data: [{ name: 'טופו 250 גרם', price: { price: '9.90' }, images: { small: '/product/1/small.jpg' } }] }, 'טופו');
assert.equal(ra[0].price, 9.9); assert.equal(ra[0].image, 'https://img.rami-levy.co.il/product/1/small.jpg'); assert.equal(ra[0].unitPrice.value, 3.96);
const ld = parseHtmlProducts('<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"טופו קרפור","image":["/i.jpg"],"url":"/p/2","offers":{"price":"10.50"}}]}</script>', 'https://www.carrefour.co.il/search?q=x');
assert.deepEqual(ld.map(x => [x.name, x.price, x.image, x.url]), [['טופו קרפור', 10.5, 'https://www.carrefour.co.il/i.jpg', 'https://www.carrefour.co.il/p/2']]);
const emb = parseHtmlProducts('<script>window.__D={"items":[{"id":1,"name":"טופו חצי חינם","brand":"x","price":8.9},{"name":"English only","price":3}]}</script>', 'https://shop.hazi-hinam.co.il/search?q=x');
assert.deepEqual(emb.map(x => [x.name, x.price]), [['טופו חצי חינם', 8.9]]);
// החישוק: WooCommerce או Shopify
const woo = parseWooStore([{ name: 'טופו 300 גרם', permalink: 'https://hahishook.com/p/1', prices: { price: '890', regular_price: '990', sale_price: '890', currency_minor_unit: 2 }, images: [{ src: 'https://hahishook.com/t.jpg' }] }], 'https://hahishook.com');
assert.deepEqual([woo[0].name, woo[0].price, woo[0].promo, woo[0].unitPrice.value], ['טופו 300 גרם', 8.9, 'מבצע (במקום ₪9.9)', 2.97]);
const shop = parseShopifySuggest({ resources: { results: { products: [{ title: 'טופו', price: '9.50', url: '/products/tofu', image: 'https://cdn.shopify.com/t.jpg' }] } } }, 'https://hahishook.com');
assert.deepEqual([shop[0].name, shop[0].price, shop[0].url], ['טופו', 9.5, 'https://hahishook.com/products/tofu']);
assert.deepEqual(parseShufersal(null), []); assert.deepEqual(parseHtmlProducts('', 'https://x.co.il'), []);

// ---------- מיזוג ----------
const m = mergeShop({ items: { a: { name: 'א', need: true, at: 5 }, b: { name: 'ב', at: 9 } }, compareAt: 7 },
  { items: { a: { name: 'א', need: false, at: 7 }, b: { name: 'ב', need: true, at: 3 }, c: { name: 'ג', deleted: true, at: 1 } }, prefs: { 'a|rami': { name: 'x', at: 1 } }, fees: { rami: { value: 0, at: 2 } } });
assert.equal(m.items.a.need, false); assert.equal(m.items.b.need, undefined); assert.ok(m.items.c.deleted);
assert.equal(m.prefs['a|rami'].name, 'x');
assert.equal(mergeShop({ orders: { o1: { status: 'pending', at: 1 } } }, { orders: { o1: { status: 'done', at: 2 } }, meta: { shopping: { active: true, at: 3 } } }).orders.o1.status, 'done'); assert.equal(m.fees.rami.value, 0); assert.equal(m.compareAt, 7);

// ---------- נקודות קצה ----------
const kv = new Map();
const env = { LIBRARY: { get: async (k, t) => kv.has(k) ? (t === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null, put: async (k, v) => { kv.set(k, v); } } };
const call = (path, init) => handle(new Request('https://w.dev' + path, init), env);
assert.equal((await call('/list', { method: 'OPTIONS' })).status, 204);
// משתמשים: יצירה, אותו שם = אותו משתמש, רשימה נפרדת לכל משתמש
let us = await (await call('/users')).json();
assert.deepEqual(us.users.map(x => x.id), ['main']);
const dana = await (await call('/users', { method: 'POST', body: JSON.stringify({ name: 'משפחת כהן' }) })).json();
assert.ok(/^[a-z0-9]{3,20}$/.test(dana.id));
assert.equal((await (await call('/users', { method: 'POST', body: JSON.stringify({ name: 'משפחת כהן' }) })).json()).id, dana.id);
await call('/list?u=' + dana.id, { method: 'PUT', body: JSON.stringify({ items: { x: { name: 'חומוס', need: true, at: 5 } } }) });
assert.ok((await (await call('/list?u=' + dana.id)).json()).items.x);
assert.equal((await (await call('/list')).json()).items, undefined, 'main list untouched');
assert.equal((await call('/list?u=../x')).status, 400);
assert.equal((await call('/list', { method: 'PUT', body: JSON.stringify({ items: { tofu: { name: 'טופו', need: true, at: 10 } } }) })).status, 200);
let merged = await (await call('/list', { method: 'PUT', body: JSON.stringify({ items: { tofu: { name: 'טופו', need: false, at: 4 }, eggs: { name: 'ביצים', need: true, at: 11 } }, compareAt: 999 }) })).json();
assert.equal(merged.items.tofu.need, true, 'older change does not win'); assert.equal(merged.items.eggs.need, true);
assert.equal(merged.compareAt, 0, 'compareAt only changes through /compare');
assert.equal((await call('/compare', { method: 'PUT', body: JSON.stringify({ at: 50, prices: {} }) })).status, 200);
assert.equal((await (await call('/compare', { method: 'PUT', body: JSON.stringify({ at: 40, prices: { old: 1 } }) })).json()).ok, false, 'older comparison is ignored');
assert.equal((await (await call('/list')).json()).compareAt, 50);
assert.equal((await (await call('/compare')).json()).at, 50);
assert.equal((await call('/list', { method: 'PUT', body: 'x'.repeat(1100 * 1024) })).status, 413);

const orig = globalThis.fetch; const hosts = []; let aiBody = null;
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(u); hosts.push(url.hostname);
  if (url.hostname === 'www.shufersal.co.il') return Response.json({ results: [{ name: 'טופו', price: { value: 12 }, images: [] }] });
  if (url.hostname === 'www.rami-levy.co.il') { assert.equal(JSON.parse(o.body).q, 'טופו'); return Response.json({ data: [{ name: 'טופו', price: { price: 10 } }] }); }
  if (url.hostname === 'www.carrefour.co.il') return new Response('blocked', { status: 403 });
  if (url.hostname === 'hahishook.com' && url.pathname.startsWith('/wp-json/')) return Response.json([{ name: 'טופו', permalink: 'https://hahishook.com/p/1', prices: { price: '890', currency_minor_unit: 2 } }]);
  if (url.hostname === 'api.anthropic.com') {
    aiBody = JSON.parse(o.body);
    assert.equal(o.headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
    return Response.json({ model: aiBody.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({
      best_chain: 'rami', summary: 'ברמי לוי הסל הכי זול.', split: '', tips: ['טופו במבצע'],
      picks: [{ item: 'tofu', chain: 'rami', index: 0, note: '' }, { item: 'tofu', chain: 'shufersal', index: 7, note: 'מומצא' }, { item: 'ghost', chain: 'rami', index: 0, note: '' }] }) }] });
  }
  return new Response('<html></html>');
};
let r = await (await call('/prices?q=' + encodeURIComponent('טופו'))).json();
assert.equal(r.chains.shufersal[0].price, 12); assert.equal(r.chains.rami[0].price, 10); assert.equal(r.chains.hachishuk[0].price, 8.9);
assert.deepEqual(r.chains.carrefour, []); assert.ok(r.errors.carrefour);
const priceHosts = hosts.length;
assert.ok(['www.shufersal.co.il', 'www.rami-levy.co.il', 'www.carrefour.co.il', 'shop.hazi-hinam.co.il', 'hahishook.com'].every(h => hosts.includes(h)), 'all five chains searched');
r = await (await call('/prices?q=' + encodeURIComponent('טופו'))).json();
assert.ok(r.cached, 'a second press within minutes comes from KV'); assert.equal(hosts.length, priceHosts);
await call('/prices?fresh=1&q=' + encodeURIComponent('טופו'));
assert.equal(hosts.length, priceHosts * 2, 'fresh=1 searches again');
// הניתוח: בלי מפתח → 503; עם מפתח → רק בחירות שמצביעות על מוצר אמיתי
assert.equal((await call('/advice', { method: 'POST', body: JSON.stringify({ items: [{ id: 'tofu', name: 'טופו' }] }) })).status, 503);
env.ANTHROPIC_API_KEY = 'k';
const prices = { tofu: { rami: [{ name: 'טופו', price: 10, promo: '2 ב-18' }], shufersal: [{ name: 'טופו', price: 12 }] } };
const adv = await (await call('/advice', { method: 'POST', body: JSON.stringify({ items: [{ id: 'tofu', name: 'טופו', qty: 2 }], prices, fees: { rami: 25 } }) })).json();
assert.equal(adv.best_chain, 'rami'); assert.deepEqual(adv.picks.map(p => p.chain), ['rami'], 'invented index and unknown item dropped');
assert.equal(aiBody.model, 'claude-opus-5-5'); assert.equal(aiBody.fallbacks, 'default'); assert.equal(aiBody.output_config.format.type, 'json_schema');
assert.ok(aiBody.messages[0].content.includes('מבצע: 2 ב-18') && aiBody.messages[0].content.includes('rami (רמי לוי): ₪25') && aiBody.messages[0].content.includes('qty=2'));
assert.ok(advicePrompt([{ id: 'x', name: 'x', qty: 1 }], {}, {}).includes('(no results)'));
globalThis.fetch = orig;
delete env.ANTHROPIC_API_KEY;
console.log('worker: ok');

// ---------- בדפדפן ----------
const root = new URL('..', import.meta.url).pathname;
const TYPES = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json', woff2: 'font/woff2' };
const http = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/shopping\//, '/').replace(/\/$/, '/index.html');
  try { const body = await readFile(root + path.slice(1)); res.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] || 'application/octet-stream' }); res.end(body); }
  catch (e) { res.writeHead(404); res.end(); }
});
await new Promise(ok => http.listen(0, ok));
const BASE = `http://localhost:${http.address().port}/shopping/`;

const server = { leaks: [], users: [], others: {}, chatCalls: [], voiceCalls: [], voiceOff: false, scanCalls: [], list: null, compare: null, priceCalls: [], adviceCalls: [], adviceOff: false };
const PRICES = {   // קרפור לא מוצאת ביצים
  'ביצים L': { shufersal: 30, rami: 26, hazi: 25 }, 'טופו': { shufersal: 12, rami: 10, carrefour: 11, hazi: 13 }, 'עגבניות שרי': { shufersal: 9, rami: 8, carrefour: 10, hazi: 9 }
};
const BRANCH_DATA = {
  index: { updated: '2026-10-13T03:20+00:00', branches: [{ id: 'rami-talpiot' }, { id: 'shufersal-nayot' }] },
  'rami-talpiot': { updated: '2026-10-13T03:20+00:00', items: [['טופו טבעי 300 גרם', 9.9, '300 גרם', '3.30 ל100 גרם', '2 ב-18'], ['ביצים L 12 יח', 24, '12 יח', '', ''], ['עגבניות שרי ארוז', 8, '', '', ''], ['שום', 5, '', '', ''], ['שוקולד חלב', 6, '', '', '']] },
  'shufersal-nayot': { updated: '2026-10-13T03:20+00:00', items: [['טופו', 12.9, '', '', ''], ['ביצים L', 26, '', '', ''], ['עגבניות שרי', 9, '', '', '']] }
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
async function mock(ctx) {
  // שום בקשה מהבדיקות לא יוצאת לרשת האמיתית (פעם הבדיקות הגיעו לשרת האמיתי דרך החיפוש של שרת גיבוי וכתבו לרשימה שלכם).
  // נרשם ראשון – הנתיבים המדומים שנרשמים אחריו גוברים עליו.
  await ctx.route(url => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname), r => { server.leaks.push(r.request().url()); return r.abort(); });
  await ctx.route('https://shopping123.yuvsaadon.workers.dev/**', async (route) => {
    const u = new URL(route.request().url()), method = route.request().method();
    const h = { 'access-control-allow-origin': '*' };
    if (u.pathname === '/users') {
      if (method === 'POST') { const b = JSON.parse(route.request().postData()); const id = 'u' + (server.users.length + 1); server.users.push({ id, name: b.name }); return route.fulfill({ json: { id, name: b.name }, headers: h }); }
      return route.fulfill({ json: { users: [{ id: 'main', name: 'הבית של יובל' }, ...server.users] }, headers: h });
    }
    const uid = u.searchParams.get('u') || 'main';
    if (uid !== 'main' && (u.pathname === '/list' || u.pathname === '/compare')) {
      server.others[uid] = server.others[uid] || { items: {} };
      if (method === 'PUT' && u.pathname === '/list') server.others[uid] = mergeShop(server.others[uid], { ...JSON.parse(route.request().postData()), compareAt: 0 });
      return route.fulfill({ json: u.pathname === '/list' ? { ...server.others[uid], compareAt: 0 } : null, headers: h });
    }
    if (u.pathname === '/list') {
      if (method === 'PUT') server.list = mergeShop(server.list, { ...JSON.parse(route.request().postData()), compareAt: 0 });
      return route.fulfill({ json: { ...(server.list || { items: {} }), compareAt: server.compare ? server.compare.at : 0 }, headers: h });
    }
    if (u.pathname === '/compare') {
      if (method === 'PUT') server.compare = JSON.parse(route.request().postData());
      return route.fulfill({ json: method === 'PUT' ? { ok: true } : server.compare, headers: h });
    }
    if (u.pathname === '/prices') {
      const q = u.searchParams.get('q'); server.priceCalls.push(q + (u.searchParams.get('fresh') ? '!' : ''));
      const p = PRICES[q] || {};
      const chains = Object.fromEntries(['shufersal', 'rami', 'carrefour', 'hazi'].map(c => [c, p[c] ? [
        { name: q + ' ' + c, price: p[c], image: c === 'rami' ? 'https://img.example/' + encodeURIComponent(q) + '.png' : '', url: '', promo: c === 'hazi' && q === 'טופו' ? '2 ב-22' : '', unitPrice: { value: p[c] / 3, per: 'ל-100 גרם' } },
        { name: 'משהו אחר', price: 1 }] : []]));
      return route.fulfill({ json: { q, chains }, headers: h });
    }
    if (u.pathname === '/advice') {
      const b = JSON.parse(route.request().postData()); server.adviceCalls.push(b);
      if (server.adviceOff) return route.fulfill({ status: 503, json: { error: 'no_key' }, headers: h });
      // Claude בוחר את התוצאה הראשונה בכל מקום, ובחצי חינם מוצא שהביצים לא מתאימות
      const picks = [];
      for (const [id, chains] of Object.entries(b.prices)) for (const [c, list] of Object.entries(chains)) if (list.length) picks.push({ item: id, chain: c, index: id === 'eggs' && c === 'hazi' ? -1 : 0, note: id === 'tofu' && c === 'hazi' ? 'במבצע 2 ב-22' : '' });
      return route.fulfill({ json: { best_chain: 'rami', summary: 'ברמי לוי הסל הכי זול, גם עם המשלוח.', split: '', tips: ['כדאי לבדוק את מבצע הטופו בחצי חינם'], picks, at: Date.now() }, headers: h });
    }
    return route.fulfill({ status: 404, json: {}, headers: h });
  });
  await ctx.route('https://books.yuvsaadon.workers.dev/v1/messages', async (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const b = JSON.parse(route.request().postData());
    if (JSON.stringify(b).includes('WhatsApp shopping group')) {
      server.chatCalls.push(b);
      return route.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ products: [
        { name: 'חומוס', cat: 'pantry', emoji: '🫘', q: 'חומוס', variants: ['חומוס', 'חומס'] },
        { name: 'לחם מלא', cat: 'bread', emoji: '🍞', q: 'לחם מלא', variants: ['לחם מלא'] },
        { name: 'נדיר', cat: 'pantry', emoji: '🧂', q: 'נדיר', variants: ['נדיר'] },
        { name: 'מומצא', cat: 'pantry', emoji: '❓', q: 'x', variants: ['שורה שלא קיימת'] }] }) }] }, headers: cors });
    }
    if (JSON.stringify(b).includes('VOICE COMMANDS')) {
      server.voiceCalls.push(b);
      if (server.voiceOff) return route.fulfill({ status: 500, json: { error: { type: 'x' } }, headers: cors });
      return route.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ actions: [
        { op: 'need', id: 'milk', name: 'חלב', qty: 0 }, { op: 'need', id: 'eggs', name: 'ביצים', qty: 2 }, { op: 'remove', id: 'tofu', name: 'טופו', qty: 0 },
        { op: 'need', id: '', name: 'פופקורן', qty: 0 }, { op: 'need', id: 'ghost', name: 'מומצא', qty: 0 }] }) }] }, headers: cors });
    }
    server.scanCalls.push(b);
    const text = JSON.stringify({ store: 'רמי לוי', items: [
      { text: 'ביצים L 12', id: 'eggs', qty: 2, price: 50 }, { text: 'חלב 3% 1ל', id: 'milk', qty: 1, price: 6.9 }, { text: 'שקית', id: '', qty: 1, price: 0.1 }, { text: 'בדוי', id: 'nope', qty: 1, price: 1 }] });
    return route.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text }] }, headers: cors });
  });
  await ctx.route('https://img.example/**', r => r.fulfill({ body: PNG, contentType: 'image/png' }));
  await ctx.route('https://gemini.google.com/**', r => r.fulfill({ body: '<html>gemini</html>', contentType: 'text/html' }));
  // מחירי הסניפים (בפועל: data/branches/*.json שנבנה כל בוקר מקבצי שקיפות המחירים)
  await ctx.route(/\/data\/branches\/.+\.json/, r => {
    const name = new URL(r.request().url()).pathname.split('/').pop().replace('.json', '');
    return BRANCH_DATA[name] ? r.fulfill({ json: BRANCH_DATA[name] }) : r.fulfill({ status: 404, body: '' });
  });
}
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const T0 = new Date('2026-10-13T09:00:00+03:00');
const phone = async (name, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.clock.setFixedTime(T0);
  await ctx.addInitScript(([n, user]) => { if (!localStorage.getItem('shop-me')) localStorage.setItem('shop-me', JSON.stringify(n)); if (user && !localStorage.getItem('shop-user')) localStorage.setItem('shop-user', JSON.stringify(user)); }, [name, opts.user === undefined ? { id: 'main', name: 'הבית של יובל' } : opts.user]);
  await mock(ctx);
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(e.message));
  return p;
};
const count = (p) => p.locator('#count').textContent();
const waitCount = (p, n) => p.waitForFunction((n) => document.querySelector('#count').textContent === n, n);
const a = await phone('יובל');
await a.goto(BASE);
await a.getByRole('heading', { name: 'מה חסר בבית?' }).waitFor();
assert.equal(await a.locator('[data-toggle]').count(), PRODUCTS.length, 'all products as tiles');
for (const id of ['eggs', 'tofu', 'cherry']) await a.click(`[data-toggle="${id}"]`);
assert.equal(await count(a), '3');
// "כנראה נגמר": לפי הימים שבהם כל מוצר הופיע בקבוצה; "עוד יש" דוחה לסבב הבא
const soonFirst = a.locator('.soon-list li').first();
assert.match(await soonFirst.textContent(), /בדרך כלל כל \d+ ימים · לפני \d+ ימים/);
const soonId = await soonFirst.locator('[data-snooze]').getAttribute('data-snooze');
await soonFirst.locator('[data-snooze]').click();
assert.equal(await a.locator(`.soon [data-snooze="${soonId}"]`).count(), 0, 'snoozed item leaves the list');
assert.equal(await count(a), '3');
// מוצר חדש מהחיפוש: חובה לבחור חד פעמי או קבוע
await a.fill('#q', 'במבה');
await a.getByRole('button', { name: 'הוספת "במבה"' }).click();
assert.equal(await a.locator('#editor input[name=emoji]').inputValue(), '🍿', 'emoji guessed from the name');
await a.locator('#editor').getByRole('button', { name: 'שמירה' }).click();
assert.ok(await a.locator('#editor[open]').count(), 'cannot save before choosing one-time or fixed');
await a.locator('#editor .seg label', { hasText: 'חד פעמי' }).click();
await a.locator('#editor').getByRole('button', { name: 'שמירה' }).click();
await waitCount(a, '4');
// מיד אחרי ההוספה: "עריכה" בהודעה – תיקון שגיאת כתיב וקטגוריה
await a.locator('#toast .toast-act').click();
await a.locator('#editor input[name=name]').fill('במבה נוגט');
await a.locator('#editor select[name=cat]').selectOption('frozen');
await a.locator('#editor').getByRole('button', { name: 'שמירה' }).click();
await a.locator('h2.cat', { hasText: 'קפואים' }).locator('xpath=following-sibling::div[1]').locator('.tile', { hasText: 'במבה נוגט' }).waitFor();
// לחיצה ארוכה על אריח פותחת עריכה (ולא מסמנת/מורידה מהרשימה)
await a.locator('[data-toggle="tofu"]').scrollIntoViewIfNeeded();
const box = await a.locator('[data-toggle="tofu"]').boundingBox();
await a.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await a.mouse.down(); await a.waitForTimeout(800); await a.mouse.up();
await a.locator('#editor[open]').waitFor();
assert.equal(await a.locator('#editor input[name=name]').inputValue(), 'טופו');
await a.locator('#editor').getByRole('button', { name: 'ביטול' }).click();
assert.equal(await count(a), '4', 'long press did not toggle');
await a.locator('#editor').getByRole('button', { name: 'ביטול' }).waitFor({ state: 'hidden' });
// להחזיר את השם, כי שאר הבדיקות מחפשות "במבה"
await a.locator('[data-toggle]', { hasText: 'במבה נוגט' }).click({ button: 'right' });
await a.locator('#editor input[name=name]').fill('במבה');
await a.locator('#editor select[name=cat]').selectOption('pantry');
await a.locator('#editor').getByRole('button', { name: 'שמירה' }).click();

// הרשימה
await a.getByRole('button', { name: /הרשימה/ }).click();
await a.getByRole('heading', { name: 'רשימת קניות' }).waitFor();
assert.equal(await a.locator('.list li').count(), 4);
await a.locator('li', { hasText: 'ביצים' }).getByRole('button', { name: 'יותר' }).click();
assert.equal(await a.locator('li', { hasText: 'ביצים' }).locator('.qty b').textContent(), '2');

// מכשיר שני פותח את אותה כתובת ורואה את אותה רשימה; שינוי שלו מגיע לראשון בלי לרענן
await a.waitForFunction(() => document.querySelector('#sync').dataset.s === 'ok');
await a.waitForTimeout(1200);
assert.ok(server.list && server.list.items.tofu.need, 'list reached the server');
const b = await phone('יעל');
await b.goto(BASE);
await waitCount(b, '4');
await b.locator('.tile', { hasText: 'במבה' }).waitFor();
await b.click('[data-toggle="lemon"]');
await waitCount(b, '5');
await a.waitForFunction(() => document.querySelector('#count').textContent === '5', null, { timeout: 15000 });
await b.click('[data-toggle="lemon"]');
await waitCount(b, '4');
await a.waitForFunction(() => document.querySelector('#count').textContent === '4', null, { timeout: 15000 });

// אין חיפוש מחירים עד שלוחצים
await a.getByRole('button', { name: /איפה זול/ }).click();
assert.deepEqual(server.priceCalls, [], 'no automatic price search');
await a.getByRole('button', { name: /חיפוש מחירים ל-4 מוצרים/ }).click();
await a.locator('.rec').waitFor();
assert.equal(server.priceCalls.length, 4); assert.ok(server.priceCalls.every(q => q.endsWith('!')), 'always fresh prices');
assert.equal(server.adviceCalls.length, 0, 'Claude analysis is off for now');
// בלי Claude: ההמלצה לפי הסל המשותף (טופו + שרי, כי בקרפור אין ביצים) + משלוח: רמי 18+30, שופרסל 21+30
assert.match(await a.locator('.rec').textContent(), /הכי משתלם: רמי לוי[\s\S]*בערך ₪100 כולל משלוח · זול ב-₪2 מחצי חינם · מוצר אחד לא נמצא באף רשת/);
assert.match(await a.locator('.checked').textContent(), /נבדק עכשיו/);
// תיבת ההוראה ל-Claude in Chrome: רשת אחת (רמי לוי 100 מול חצי חינם 102), עם המוצרים המדויקים
assert.match(await a.locator('.claude').textContent(), /הזמנה אחת ברמי לוי/);
const prompt = await a.locator('textarea[data-prompt="rami"]').inputValue();
assert.match(prompt, /rami-levy\.co\.il[\s\S]*אל תמשיך לתשלום ואל תשלים את ההזמנה[\s\S]*ביצים L rami – כמות 2[\s\S]*טופו rami – כמות 1[\s\S]*במבה – כמות 1$/m);
assert.doesNotMatch(prompt, /לא נמצא בהשוואה/);
assert.match(prompt, /עבור על ההזמנות הקודמות שלנו[\s\S]*העדפות:[\s\S]*"הוספה לסל"[\s\S]*בלי לחכות לאישור שלי[\s\S]*מבצע[\s\S]*תשאל אותי על כל הספקות יחד בסוף/);
// כתובת המשלוח מההגדרות נכנסת להוראה
assert.doesNotMatch(prompt, /כתובת המשלוח/);
await a.getByRole('button', { name: /הגדרות/ }).click();
await a.locator('#addr').fill('רחוב הבדיקה 1, דירה 2, ירושלים');
await a.locator('#addr').dispatchEvent('change');
await a.getByRole('button', { name: /איפה זול/ }).click();
assert.match(await a.locator('textarea[data-prompt="rami"]').inputValue(), /כתובת המשלוח: רחוב הבדיקה 1, דירה 2, ירושלים\. ודא שזו הכתובת/);
// ההעדפות שנלמדו נשמרות לרשת הזו, ובפעם הבאה בלי לסקור שוב
await a.locator('.taste summary').first().click();
await a.locator('textarea[data-taste-input="rami"]').fill('העדפות: טופו – טופו טבעי 300 גרם, ביצים – L 12');
await a.locator('[data-taste-save="rami"]').click();
const prompt2 = await a.locator('textarea[data-prompt="rami"]').inputValue();
assert.match(prompt2, /ההעדפות שלנו \(מההזמנות הקודמות שלנו\): טופו – טופו טבעי 300 גרם, ביצים – L 12/);
assert.doesNotMatch(prompt2, /עבור על ההזמנות הקודמות/);
await a.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await a.locator('[data-copy-prompt="rami"]').click();
// שליחה ל-Gemini: מעתיק ופותח את Gemini בלשונית חדשה
const [gem] = await Promise.all([a.context().waitForEvent('page'), a.locator('[data-gemini="rami"]').click()]);
await gem.waitForURL(/gemini\.google\.com/); await gem.close();
assert.equal(await a.evaluate(() => navigator.clipboard.readText()), prompt2);
assert.equal(await a.evaluate(() => navigator.clipboard.readText()), prompt2);
// פיצול: רק כשזה חוסך יותר מהמשלוח הנוסף
const split = await a.evaluate(async () => {
  const { orderPlan, CHAINS } = await import('./app.js');
  const cell = (n, total) => ({ name: n, total });
  const row = (id, sh, ra) => ({ item: { id, name: id, qty: 1 }, cells: { shufersal: sh && cell(id + '-sh', sh), rami: ra && cell(id + '-ra', ra) } });
  const b = { rows: [row('x', 100, 160), row('y', 160, 100)] };
  const p1 = orderPlan(b, { shufersal: 30, rami: 30, carrefour: 30, hazi: 30 });
  const p2 = orderPlan({ rows: [row('x', 100, 104), row('y', 104, 100)] }, { shufersal: 30, rami: 30, carrefour: 30, hazi: 30 });
  return [p1.chains.map(c => c.id).join('+'), Math.round(p1.saving), p2.chains.length];
});
assert.deepEqual(split, ['rami+shufersal', 30, 1]);
// ביצים ×2: הזול בשורה חצי חינם 50
const eggs = a.locator('tr', { hasText: 'ביצים' });
assert.match(await eggs.locator('td.min').textContent(), /₪50/);
assert.match(await eggs.locator('td').nth(2).textContent(), /לא נמצא/);
// מבצע ומחיר ליחידה בתא
const tofuHazi = a.locator('tr', { hasText: 'טופו' }).locator('td').nth(3);
assert.match(await tofuHazi.textContent(), /₪4\.33 ל-100 גרם[\s\S]*2 ב-22/);
assert.match(await a.locator('tr', { hasText: 'במבה' }).textContent(), /לא נמצא/);
assert.ok(await a.locator('tr', { hasText: 'טופו' }).locator('.art.img img').count(), 'store image used');
if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/prices.png`, fullPage: true });
// בחירה ידנית של מוצר אחר
await a.locator('select[data-pref="tofu|shufersal"]').selectOption('משהו אחר');
assert.match(await a.locator('tr', { hasText: 'טופו' }).locator('td').first().textContent(), /₪1/);
assert.match(await a.locator('.rec').textContent(), /הכי משתלם: שופרסל/, 'manual ₪1 tofu makes Shufersal cheapest');
// ההמלצה, התגית "מומלץ" והתיבה ל-Claude תמיד על אותה רשת
assert.match(await a.locator('.claude').textContent(), /הזמנה אחת בשופרסל/);
assert.equal(await a.locator('textarea[data-prompt]').count(), 1); assert.ok(await a.locator('textarea[data-prompt="shufersal"]').count());
assert.match(await a.locator('.chain.best').textContent(), /שופרסל/);
// המכשיר השני מקבל את ההשוואה בלי לחפש שוב
await b.getByRole('button', { name: /איפה זול/ }).click();
await b.locator('.rec').waitFor({ timeout: 15000 });
assert.equal(server.priceCalls.length, 4, 'second phone did not search again');
// שינוי ברשימה אחרי החיפוש מסומן
await a.getByRole('button', { name: /מה חסר/ }).click();
await a.click('[data-toggle="garlic"]');
await a.getByRole('button', { name: /איפה זול/ }).click();
assert.match(await a.locator('.checked').textContent(), /הרשימה השתנתה מאז/);
assert.match(await a.locator('main').textContent(), /מוצר אחד נוסף אחרי החיפוש: שום/);
await a.getByRole('button', { name: /חיפוש מחדש/ }).click();
await a.locator('.rec').waitFor();
assert.equal(server.priceCalls.length, 9);
// דמי משלוח מההגדרות
await a.getByRole('button', { name: /הגדרות/ }).click();
await a.locator('input[data-fee="rami"]').fill('0');
await a.locator('input[data-fee="rami"]').dispatchEvent('change');
await a.getByRole('button', { name: /איפה זול/ }).click();
assert.match(await a.locator('.chain.best').textContent(), /רמי לוי[\s\S]*₪18[\s\S]*\+ משלוח ₪0/);

// מצב קניות: מה שנכנס לסל מסומן, ובסוף מאשרים. המכשיר השני רואה שמישהו בקניות.
await a.getByRole('button', { name: /הרשימה/ }).click();
assert.equal(await count(a), '5');
await a.getByRole('button', { name: /אני בקניות/ }).click();
await a.locator('#sheet').getByRole('button', { name: 'רמי לוי תלפיות' }).click();
assert.match(await a.locator('.shop-hero').textContent(), /בקניות · רמי לוי תלפיות/);
// המסלול בסניף: האזורים לפי הסדר (ברירת מחדל: ירקות ופירות קודם)
assert.match(await a.locator('.route').textContent(), /^1🥬ירקות ופירות · 2[\s\S]*2🥛מקרר · 2[\s\S]*3🫙מזווה · 1/);
assert.match(await a.locator('h2.stop').first().textContent(), /1 🥬 ירקות ופירות/);
await a.locator('[data-cart="tofu"]').click();
await a.locator('li', { hasText: 'במבה' }).locator('[data-cart]').click();
assert.match(await a.locator('.shop-hero').textContent(), /2 בסל · 3 נשארו/);
if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/shopping.png`, fullPage: true });
await b.getByRole('button', { name: /מה חסר/ }).click();
await b.locator('.banner', { hasText: 'יובל בקניות עכשיו' }).waitFor({ timeout: 15000 });
await a.getByRole('button', { name: /סיום קניות \(2\)/ }).click();
await a.locator('#sheet').getByRole('button', { name: 'אישור – קניתי' }).click();
await waitCount(a, '3');
assert.equal(await a.locator('[data-toggle]', { hasText: 'במבה' }).count(), 0, 'one-time product is gone after buying');
// המסלול נלמד: קנו קודם במקרר ואז במזווה, אז המקרר עולה לפני הבשר
const learned = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).prefs['route|rami-talpiot'].order);
assert.ok(learned.indexOf('fridge') < learned.indexOf('meat') && learned[0] === 'veg', learned.join(','));
// השוואה בין סניפים: ביצים ×2: רמי לוי תלפיות 48+8+5 מול שופרסל ניות 52+9 + שום שאין שם
await a.getByRole('button', { name: /איפה זול/ }).click();
await a.locator('[data-cmp-mode="branch"]').click();
await a.getByRole('button', { name: /השוואה בין הסניפים ל-3 מוצרים/ }).click();
await a.locator('.rec').waitFor();
assert.match(await a.locator('.rec').textContent(), /הכי משתלם: רמי לוי תלפיות[\s\S]*בערך ₪61 על מה שנמצא · זול ב-₪5 משופרסל ניות/);
assert.match(await a.locator('tr', { hasText: 'ביצים' }).locator("td").first().textContent(), /₪48/);
assert.match(await a.locator('tr', { hasText: 'שום' }).textContent(), /לא נמצא/);
await a.getByRole('button', { name: /יוצאים לקניות ברמי לוי תלפיות/ }).click();
assert.match(await a.locator('.shop-hero').textContent(), /רמי לוי תלפיות/);
// עריכת סדר האזורים בסניף
await a.locator('[data-route-edit]').click();
await a.locator('#sheet li[data-c="fridge"] [data-mv="-1"]').click();
await a.locator('#sheet').getByRole('button', { name: 'שמירה' }).click();
await a.locator('#toast', { hasText: 'המסלול נשמר' }).waitFor();
const edited = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).prefs['route|rami-talpiot'].order);
assert.equal(edited.indexOf('fridge'), learned.indexOf('fridge') - 1);
await a.getByRole('button', { name: 'יציאה בלי לסיים' }).click();
await a.getByRole('button', { name: /איפה זול/ }).click();
await a.locator('[data-cmp-mode="online"]').click();
await a.getByRole('button', { name: /הרשימה/ }).click();
const tofuHist = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).items.tofu.hist.length);
assert.ok(tofuHist > 5, 'purchase recorded in the history');
await b.locator('.banner', { hasText: 'בקניות עכשיו' }).waitFor({ state: 'detached', timeout: 15000 });

// משלוח: מתי מגיע, מה בהזמנה; תזכורת ב-20:00 באותו יום לבדוק שהגיע הכול
await a.getByRole('button', { name: /הזמנתי משלוח/ }).click();
const dl = a.locator('#sheet');
await dl.locator('input[name=date]').fill('2026-10-13');
await dl.locator('input[name=time]').fill('12:00');
await dl.locator('label', { hasText: 'שום' }).locator('input').uncheck();
if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}/delivery.png` });
await dl.getByRole('button', { name: 'שמירה' }).click();
await dl.getByRole('heading', { name: /המשלוח נשמר/ }).waitFor();
const gcal = await dl.getByRole('link', { name: 'יומן Google' }).getAttribute('href');
assert.ok(gcal.includes('dates=20261013T170000Z/20261013T171500Z'), 'reminder at 20:00 Israel time: ' + gcal);
await dl.getByRole('button', { name: 'סגירה' }).click();
await waitCount(a, '1');
assert.match(await a.locator('.order').textContent(), /היום ב-12:00[\s\S]*ביצים/);
await a.getByRole('button', { name: /מה חסר/ }).click();
assert.ok(await a.locator('[data-toggle="eggs"] .truck').count(), 'ordered items marked on the tile');
assert.equal(await a.locator('.banner.warn').count(), 0, 'no check before 20:00');
await a.context().clock.setFixedTime(new Date('2026-10-13T20:05:00+03:00'));
await a.locator('.banner.warn', { hasText: 'הגיע כמו שהוזמן' }).waitFor({ timeout: 15000 });
await a.locator('.banner.warn').getByRole('button', { name: 'בדיקה' }).click();
await dl.locator('label', { hasText: 'ביצים' }).locator('input').uncheck();
await dl.locator('input[name=changes]').fill('הביאו שרי בקופסה אחרת');
await dl.getByRole('button', { name: 'אישור' }).click();
await waitCount(a, '2');
assert.equal(await a.locator('.banner.warn').count(), 0);
await a.getByRole('button', { name: /הרשימה/ }).click();
assert.match(await a.locator('li', { hasText: 'ביצים' }).textContent(), /לא הגיע במשלוח/);
await a.getByRole('button', { name: /הגדרות/ }).click();
assert.match(await a.locator('.card', { hasText: 'משלוחים אחרונים' }).textContent(), /לא הגיעו: ביצים[\s\S]*הביאו שרי/);

// קניתי בלי האפליקציה: מצלמים את הקבלה, Claude מזהה מה נקנה, מאשרים
const milkHist = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).items.milk.hist.length);
await a.getByRole('button', { name: /הרשימה/ }).click();
await a.locator('input[data-scan-free]').setInputFiles({ name: 'kabala.png', mimeType: 'image/png', buffer: PNG });
await dl.getByRole('heading', { name: /מה נקנה · רמי לוי/ }).waitFor();
const scanReq = server.scanCalls[0];
assert.equal(scanReq.model, 'claude-opus-5'); assert.equal(scanReq.output_config.format.type, 'json_schema');
assert.equal(scanReq.messages[0].content[0].type, 'image');
assert.match(scanReq.messages[0].content.at(-1).text, /eggs: ביצים/);
assert.match(await dl.textContent(), /ביצים ×2 · ₪50[\s\S]*חלב · ₪6\.9[\s\S]*שורות שלא התאימו/);
await dl.getByRole('button', { name: 'אישור' }).click();
await waitCount(a, '1');
const st = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).items);
assert.equal(st.milk.hist.length, milkHist + 1, 'milk recorded as bought even though it was not on the list');
assert.deepEqual(st.eggs.prices.at(-1).v, 25); assert.equal(st.eggs.prices.at(-1).store, 'רמי לוי');
// מחיר אחרון מהקבלה מופיע בעריכת המוצר
await a.getByRole('button', { name: /מה חסר/ }).click();
await a.click('[data-toggle="eggs"]');
await waitCount(a, '2');
await a.getByRole('button', { name: /הרשימה/ }).click();
await a.locator('li', { hasText: 'ביצים' }).getByRole('button', { name: 'עריכה' }).click();
assert.match(await a.locator('#editor').textContent(), /🧾 ₪25 ברמי לוי/);
await a.locator('#editor').getByRole('button', { name: 'ביטול' }).click();
await a.getByRole('button', { name: /מה חסר/ }).click();

// מוצר לפארם: נרשם תחת "פארם" ולא נכנס להשוואת המחירים ברשתות
await a.getByRole('button', { name: /מה חסר/ }).click();
await a.fill('#q', 'אקמול');
await a.keyboard.press('Enter');
assert.equal(await a.locator('#editor select[name=cat]').inputValue(), 'pantry');
await a.locator('#editor select[name=cat]').selectOption('pharm');
await a.locator('#editor .seg label', { hasText: 'קבוע' }).click();
await a.locator('#editor').getByRole('button', { name: 'שמירה' }).click();
await waitCount(a, '3');
await a.getByRole('button', { name: /הרשימה/ }).click();
assert.match(await a.locator('main').textContent(), /🛒 סופר[\s\S]*💊 פארם[\s\S]*אקמול/);
assert.match(await a.locator('li', { hasText: 'אקמול' }).textContent(), /הוסיף\/ה: יובל/);
await a.getByRole('button', { name: /איפה זול/ }).click();
assert.match(await a.locator('[data-compare]').textContent(), /ל-2 מוצרים/, 'pharmacy items are not compared');

// עריכה ומחיקה, והחזרה מההגדרות
await a.getByRole('button', { name: /הרשימה/ }).click();
await a.locator('li', { hasText: 'שום' }).getByRole('button', { name: 'עריכה' }).click();
await a.locator('#editor').getByRole('button', { name: 'מחיקה' }).click();
await waitCount(a, '2');
await a.getByRole('button', { name: /הגדרות/ }).click();
await a.locator('details summary', { hasText: 'מוצרים שנמחקו' }).click();
await a.getByRole('button', { name: 'החזרה' }).click();
assert.ok(await a.locator('.compact li', { hasText: 'שום' }).count());
// שרת לא זמין: האפליקציה ממשיכה לעבוד מהטלפון
await a.context().unroute('https://shopping123.yuvsaadon.workers.dev/**');
await a.context().route('https://shopping123.yuvsaadon.workers.dev/**', r => r.abort());
await a.getByRole('button', { name: /מה חסר/ }).click();
await a.click('[data-toggle="mushrooms"]');
await a.waitForFunction(() => document.querySelector('#sync').dataset.s === 'off');
assert.equal(await count(a), '3');
// הקלטה / כתיבה חופשית: Claude מתרגם לפעולות, מאשרים
await a.context().route('https://shopping123.yuvsaadon.workers.dev/**', r => r.abort());
await a.getByRole('button', { name: /מה חסר/ }).click();
await a.locator('[data-toggle="tofu"]').evaluate(el => { if (el.getAttribute('aria-pressed') !== 'true') el.click(); });
await a.locator('.fab').click();
await a.locator('#sheet textarea[name=said]').fill('חסר חלב ושתי ביצים, תוריד את הטופו, וגם פופקורן');
await a.locator('#sheet').getByRole('button', { name: 'המשך' }).click();
await a.locator('#sheet').getByRole('heading', { name: /לעדכן את הרשימה/ }).waitFor();
assert.ok(server.voiceCalls[0].messages[0].content.includes('milk: חלב'));
const voiceText = await a.locator('#sheet').textContent();
assert.match(voiceText, /חסר: חלב[\s\S]*חסר: ביצים ×2[\s\S]*להוריד מהרשימה: טופו[\s\S]*חסר: פופקורן \(מוצר חדש\)/);
assert.doesNotMatch(voiceText, /מומצא/, 'unknown id dropped');
await a.locator('#sheet').getByRole('button', { name: 'עדכון' }).click();
await a.locator('#toast', { hasText: 'עודכנו 4 מוצרים' }).waitFor();
const vs = await a.evaluate(() => JSON.parse(localStorage.getItem('shop-state-v2')).items);
assert.ok(vs.milk.need && vs.eggs.need && vs.eggs.qty === 2 && !vs.tofu.need);
const pop = Object.values(vs).find(i => i.name === 'פופקורן');
assert.ok(pop && pop.need && pop.kind === 'once' && pop.emoji === '🍿');
// בלי Claude: פענוח פשוט לפי מילים
server.voiceOff = true;
await a.locator('.fab').click();
await a.locator('#sheet textarea[name=said]').fill('תוריד את החלב');
await a.locator('#sheet').getByRole('button', { name: 'המשך' }).click();
await a.locator('#sheet').getByRole('heading', { name: /לעדכן את הרשימה/ }).waitFor();
assert.match(await a.locator('#sheet').textContent(), /להוריד מהרשימה: חלב/);
await a.locator('#sheet').getByRole('button', { name: 'עדכון' }).click();
await a.waitForFunction(() => !JSON.parse(localStorage.getItem('shop-state-v2')).items.milk.need);
const local = await a.evaluate(async () => { const m = await import('./app.js'); return m.parseVoiceLocal('חסר עגבניות שרי ושלוש ביצים, תוריד טופו', [{ id: 'cherry', name: 'עגבניות שרי' }, { id: 'eggs', name: 'ביצים', need: false }, { id: 'tofu', name: 'טופו' }, { id: 'tomatoes', name: 'עגבניות' }]); });
assert.deepEqual(local.map(x => [x.op, x.id, x.qty]), [['need', 'cherry', 0], ['need', 'eggs', 3], ['remove', 'tofu', 0]]);
// בלי פסיקים (כמו שזיהוי הדיבור מחזיר): כל מוצר בנפרד, מוצרים קיימים מסומנים ולא נוספים כחדשים
const vsplit = await a.evaluate(async () => { const m = await import("./app.js"); const P = [{ id: 'cabbage', name: 'כרוב' }, { id: 'mushrooms', name: 'פטריות' }, { id: 'tomatoes', name: 'עגבניות' }, { id: 'milk', name: 'חלב' }];
  return [m.parseVoiceLocal('כרוב פטריות גזר', P), m.parseVoiceLocal('חסר קילו עגבניות וגזר', P), m.parseVoiceLocal('תוריד את הפטריות והכרוב', P)]; });
assert.deepEqual(vsplit[0].map(x => [x.op, x.id, x.name]), [['need', 'cabbage', 'כרוב'], ['need', 'mushrooms', 'פטריות'], ['need', '', 'גזר']]);
assert.deepEqual(vsplit[1].map(x => [x.id, x.name, x.qty]), [['tomatoes', 'עגבניות', 1], ['', 'גזר', 0]]);
assert.deepEqual(vsplit[2].map(x => [x.op, x.id]), [['remove', 'mushrooms'], ['remove', 'cabbage']]);
// במשקל: עגבניות בק"ג, ובהוראה לסוכן "ק"ג (במשקל)"
const kg = await a.evaluate(async () => { const m = await import('./app.js'); return [m.isKg({ id: 'tomatoes' }), m.isKg({ id: 'eggs' }), m.qtyLabel({ id: 'tomatoes', qty: 1.5 }), m.qtyLabel({ id: 'eggs', qty: 2 }), m.isKg({ id: 'eggs', unit: 'kg' })]; });
assert.deepEqual(kg, [true, false, '1.5 ק״ג', '×2', true]);
// משתמש חדש: מסך כניסה, ואחריו הצעה להעלות את צ'אט הווטסאפ
const fresh = await phone('דנה', { user: null });
await fresh.goto(BASE);
await fresh.getByRole('heading', { name: 'קניות בבית' }).waitFor();
assert.ok(await fresh.locator('[data-login="main"]').count(), 'existing users listed');
if (process.env.SHOTS) await fresh.screenshot({ path: `${process.env.SHOTS}/login.png`, fullPage: true });
await fresh.fill('#new-user', 'משפחת כהן');
await fresh.locator('[data-new-user]').click();
await fresh.locator('#sheet').getByRole('heading', { name: /ברוכים הבאים, משפחת כהן/ }).waitFor();
assert.equal(await fresh.evaluate(() => JSON.parse(localStorage.getItem('shop-user')).name), 'משפחת כהן');
if (process.env.SHOTS) await fresh.screenshot({ path: `${process.env.SHOTS}/onboard.png` });
const CHAT = ['20.10.2025, 21:14 - דנה: חומוס', '21.10.2025, 09:00 - דנה: לחם מלא', 'חומס', '22.10.2025, 10:00 - אבי: חומוס', '22.10.2025, 10:01 - אבי: לחם מלא',
  '23.10.2025, 11:00 - דנה: נדיר', '24.10.2025, 12:00 - דנה: לחם מלא', '24.10.2025, 12:01 - דנה: נסיעה לאילת מחר בבוקר?', '25.10.2025, 08:00 - אבי: נדיר', '25.10.2025, 08:30 - דנה: <המדיה לא נכללה>'].join('\n');
await fresh.locator('#sheet input[data-chat-file]').setInputFiles({ name: 'chat.txt', mimeType: 'text/plain', buffer: Buffer.from(CHAT) });
await fresh.locator('#sheet').getByRole('heading', { name: /נמצאו 2 מוצרים/ }).waitFor();
const chatPrompt = server.chatCalls[0].messages[0].content;
assert.match(chatPrompt, /2 × חומוס/); assert.doesNotMatch(chatPrompt, /המדיה/);
const found = await fresh.locator('#sheet').textContent();
assert.match(found, /חומוס[\s\S]*3 פעמים[\s\S]*לחם מלא[\s\S]*3 פעמים/);
assert.doesNotMatch(found, /נדיר|מומצא/, 'only 3+ days, only real lines');
await fresh.locator('#sheet').getByRole('button', { name: 'שמירה' }).click();
await fresh.locator('#toast', { hasText: 'נשמרו 2 מוצרים' }).waitFor();
assert.equal(await fresh.locator('[data-toggle]').count(), 2, 'chat products replace the defaults');
await fresh.locator('[data-toggle]', { hasText: 'חומוס' }).click();
await fresh.waitForTimeout(1500);
const cohen = server.others[server.users[0].id];
assert.ok(Object.values(cohen.items).some(i => i.name === 'חומוס' && i.need), 'own list on the server');
const hummusId = Object.keys(cohen.items).find(k => cohen.items[k].name === 'חומוס');
assert.ok(!server.list.items[hummusId] && !server.list.items.cherry.deleted, 'main list untouched');
// ייצוא מהאייפון מגיע כ-zip: קוראים ממנו את ה-txt
const { deflateRawSync } = await import('node:zlib');
const zipOf = (name, text) => { const data = deflateRawSync(Buffer.from(text)), nm = Buffer.from(name); const h = Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(Buffer.byteLength(text), 22); h.writeUInt16LE(nm.length, 26);
  return Buffer.concat([h, nm, data]); };
const zipped = zipOf('_chat.txt', CHAT);
assert.equal(await fresh.evaluate(async (b64) => { const m = await import('./app.js'); const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return m.readChatFile(new File([bytes], 'chat.zip')); }, zipped.toString('base64')), CHAT);
// בפעם הבאה נכנסים ישר
await fresh.reload();
await fresh.getByRole('heading', { name: 'מה חסר בבית?' }).waitFor();
assert.equal(await fresh.locator('[data-toggle]').count(), 2);
await fresh.getByRole('button', { name: /הגדרות/ }).click();
assert.match(await fresh.locator('main').textContent(), /המשתמש: משפחת כהן[\s\S]*רשימה מהצ'אט בווטסאפ/);
if (process.env.SHOTS) for (const v of ['home', 'list', 'settings']) { await b.evaluate((v) => document.querySelector(`nav [data-v="${v}"]`).click(), v); await b.waitForTimeout(300); await b.screenshot({ path: `${process.env.SHOTS}/${v}.png`, fullPage: true }); }
// אם השרת פעיל בשם shopping (ולא kniyot), האפליקציה מוצאת אותו לבד
const c = await phone('יעל');
await c.context().unroute('https://shopping123.yuvsaadon.workers.dev/**');
await c.context().route('https://shopping123.yuvsaadon.workers.dev/**', r => r.abort());
await c.context().route('https://shopping.yuvsaadon.workers.dev/**', async (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === '/ping') return route.fulfill({ json: { ok: true, kv: true }, headers: { 'access-control-allow-origin': '*' } });
  return route.fulfill({ json: { ...(server.list || {}), compareAt: 0 }, headers: { 'access-control-allow-origin': '*' } });
});
await c.goto(BASE);
await c.waitForFunction(() => document.querySelector('#sync').dataset.s === 'ok', null, { timeout: 20000 });
assert.equal(await c.evaluate(() => localStorage.getItem('shop-server')), 'https://shopping.yuvsaadon.workers.dev');
// ניקוי נתוני הבדיקות שהגיעו פעם לשרת האמיתי (חותמות זמן בחלון של השעון המדומה, 13.10.2026)
await fresh.context().clock.setFixedTime(new Date('2026-12-04T10:00:00Z'));
const cleaned = await fresh.evaluate(async () => {
  const m = await import('./app.js'), T = Date.parse('2026-10-13T08:00:00Z'), REAL = Date.parse('2026-11-20T08:00:00Z');
  const st = { items: { u1: { name: 'אקמול', need: true, at: T }, tofu: { id: 'tofu', name: 'טופו', need: true, qty: 3, at: T, hist: [REAL, T + 5] }, eggs: { id: 'eggs', name: 'ביצים', need: true, at: REAL, hist: [T + 1, REAL] }, u2: { name: 'אמיתי', need: true, at: REAL } },
    prefs: { 'taste|rami': { text: 'בדיקה', at: T }, 'route|x': { order: ['veg'], at: REAL } }, fees: { rami: { value: 0, at: T } }, orders: { o1: { status: 'done', at: T } }, meta: { address: { text: 'רחוב הבדיקה 1', at: T } }, compare: null };
  const n = m.cleanTestData(st);
  return { n, st };
});
assert.ok(cleaned.n >= 7);
assert.ok(cleaned.st.items.u1.deleted, 'test-created product removed');
assert.deepEqual([cleaned.st.items.tofu.need, cleaned.st.items.tofu.qty, cleaned.st.items.tofu.hist.length, cleaned.st.items.tofu.deleted], [false, 1, 1, false], 'default product restored');
assert.deepEqual([cleaned.st.items.eggs.need, cleaned.st.items.eggs.hist.length], [true, 1], 'real data kept, test purchase dropped');
assert.ok(cleaned.st.items.u2.need && !cleaned.st.items.u2.deleted);
assert.equal(cleaned.st.prefs['taste|rami'].text, undefined); assert.deepEqual(cleaned.st.prefs['route|x'].order, ['veg']);
assert.equal(cleaned.st.fees.rami.value, 30); assert.equal(cleaned.st.orders.o1.status, 'deleted'); assert.equal(cleaned.st.meta.address.text, '');
// הבקשות היחידות שנחסמו הן ניסיונות למצוא שרת גיבוי כשהשרת המדומה "נפל" – והן נחסמו, לא הגיעו לשרת האמיתי
assert.ok(server.leaks.every(u => /\/ping$|kniyot|shopping\.yuvsaadon/.test(u)), 'unexpected network: ' + server.leaks.filter(u => !/\/ping$|kniyot|shopping\.yuvsaadon/.test(u)).join(', '));
assert.deepEqual(errors, []);
await browser.close();
http.close();
console.log('app: ok');
