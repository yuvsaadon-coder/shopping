// קניות בבית: מה חסר, רשימה אחת לכל הבית (מסתנכרנת בין המכשירים), מצב קניות עם אישור בקופה,
// משלוחים עם תזכורת לבדיקה, "כנראה נגמר" לפי הקצב שבו קונים כל מוצר,
// ובלחיצה – חיפוש מחירים ומבצעים עדכניים בשופרסל, רמי לוי, קרפור, חצי חינם והחישוק, והמלצה איפה כדאי להזמין.
import { CATS, PRODUCTS, EMOJI_HINTS, STORES, storeOf, SEEN } from './products.js';

// השרת ב-Cloudflare: shopping123 (או kniyot / shopping אם אחד מהם הוא הפעיל). נבחר לפי מי שעונה ל-/ping.
const SERVERS = ['https://shopping123.yuvsaadon.workers.dev', 'https://kniyot.yuvsaadon.workers.dev', 'https://shopping.yuvsaadon.workers.dev'];
let SERVER = (() => { try { return localStorage.getItem('shop-server') || SERVERS[0]; } catch (e) { return SERVERS[0]; } })();
let lastFind = 0;
async function findServer() {
  if (now() - lastFind < 60000) return false;
  lastFind = now();
  for (const u of SERVERS) {
    try {
      const r = await fetch(u + '/ping', { signal: AbortSignal.timeout(5000) });
      const d = r.ok ? await r.json() : null;
      if (d && d.ok && d.kv) { if (u !== SERVER) { SERVER = u; try { localStorage.setItem('shop-server', u); } catch (e) { /* חסום */ } } return true; }
    } catch (e) { /* לא עונה */ }
  }
  return false;
}
// משתמשים: בלי סיסמה. נבחר פעם אחת ונזכר במכשיר (shop-user). מכשיר שכבר היו בו נתונים לפני שהיו משתמשים = "main".
export const USER = (() => {
  let u = null;
  try {
    u = JSON.parse(localStorage.getItem('shop-user') || 'null');
    if (!u && localStorage.getItem('shop-state-v2')) { u = { id: 'main', name: 'הבית של יובל' }; localStorage.setItem('shop-user', JSON.stringify(u)); }
  } catch (e) { /* חסום */ }
  return u && u.id ? u : null;
})();
const KEY = !USER || USER.id === 'main' ? 'shop-state-v2' : 'shop-state-v2:' + USER.id;
const UQ = '?u=' + (USER ? USER.id : 'main');
const POLL_MS = 10000;
const USE_AI = false;   // הניתוח של Claude (/advice) כבוי בינתיים; ההמלצה לפי מחיר, סל משותף ומשלוח
const DAY = 86400000;
const REMIND_HOUR = 20;   // ביום המשלוח, ב-20:00: לבדוק שהגיע כל מה שהוזמן
export const CHAINS = [
  { id: 'shufersal', name: 'שופרסל', color: '#d8232a', url: 'https://www.shufersal.co.il/online/he/search?text=' },
  { id: 'rami', name: 'רמי לוי', color: '#0a58a8', url: 'https://www.rami-levy.co.il/he/online/search?q=' },
  { id: 'carrefour', name: 'קרפור', color: '#1d4f9c', url: 'https://www.carrefour.co.il/search?q=' },
  { id: 'hazi', name: 'חצי חינם', color: '#e07b00', url: 'https://shop.hazi-hinam.co.il/search?q=' },
  { id: 'hachishuk', name: 'החישוק', color: '#7b3fa0', url: 'https://hahishook.com/?post_type=product&s=' }
];
const ONLINE = CHAINS;
const DEFAULT_FEE = 30;   // דמי משלוח משוערים; אפשר לשנות בהגדרות

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// עולה תמיד, גם בשתי פעולות באותה אלפית שנייה – כדי שהשינוי האחרון ינצח במיזוג
let lastNow = 0;
const now = () => (lastNow = Math.max(Date.now(), lastNow + 1));
const money = (n) => '₪' + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '');
const catOf = (id) => CATS.find(c => c.id === id) || CATS[3];
const chainOf = (id) => CHAINS.find(c => c.id === id);
const searchUrl = (c, i) => c.url + encodeURIComponent(i.q || i.name);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* מלא או חסום */ } }
};
function ago(t) {
  const m = Math.round((now() - t) / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return m === 1 ? 'לפני דקה' : `לפני ${m} דקות`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : `לפני ${h} שעות`;
  const d = Math.round(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}
const pad = (n) => String(n).padStart(2, '0');
const DAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
function whenText(t) {
  const d = new Date(t), today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d).setHours(0, 0, 0, 0) - today) / DAY);
  const day = diff === 0 ? 'היום' : diff === 1 ? 'מחר' : diff === -1 ? 'אתמול' : `יום ${DAYS_HE[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  return `${day} ב-${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const dateOnly = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// ניקוי חד-פעמי: הבדיקות האוטומטיות (שעון מדומה של 13.10.2026, 09:00–20:10 שעון ישראל – לפני שהאפליקציה עלתה לאוויר)
// הגיעו בטעות לשרת האמיתי וכתבו לרשימה (למשל "אקמול" שחזר כמה פעמים). כל רשומה עם חותמת זמן בחלון הזה היא נתון בדיקה.
const TEST_WINDOW = [Date.parse('2026-10-13T06:00:00Z'), Date.parse('2026-10-13T18:30:00Z')];
const isTestStamp = (t) => t >= TEST_WINDOW[0] && t <= TEST_WINDOW[1];
export function cleanTestData(st) {
  if (Date.now() <= TEST_WINDOW[1] + 86400000) return 0;   // רק בשימוש אמיתי (לא בבדיקות עצמן, שרצות בשעון המדומה)
  let n = 0;
  for (const [id, i] of Object.entries(st.items)) {
    const hist = (i.hist || []).filter(t => !isTestStamp(t));
    if (!isTestStamp(i.at || 0)) { if (hist.length !== (i.hist || []).length) { st.items[id] = { ...i, hist }; n++; } continue; }
    const seed = PRODUCTS.find(p => p.id === id);
    st.items[id] = seed ? { ...i, ...seed, need: false, got: false, qty: 1, ordered: '', note: '', snooze: 0, deleted: false, hist, at: now() } : { ...i, need: false, deleted: true, hist, at: now() };
    n++;
  }
  for (const [k, v] of Object.entries(st.prefs)) if (v && isTestStamp(v.at || 0)) { st.prefs[k] = { at: now() }; n++; }
  for (const [k, v] of Object.entries(st.fees)) if (v && isTestStamp(v.at || 0)) { st.fees[k] = { value: DEFAULT_FEE, at: now() }; n++; }
  for (const [k, o] of Object.entries(st.orders)) if (o && isTestStamp(o.at || 0)) { st.orders[k] = { ...o, status: 'deleted', at: now() }; n++; }
  for (const [k, v] of Object.entries(st.meta)) if (v && isTestStamp(v.at || 0)) { st.meta[k] = k === 'address' ? { text: '', at: now() } : { active: false, at: now() }; n++; }
  if (st.compare && isTestStamp(st.compare.at || 0)) { st.compare = null; n++; }
  return n;
}
// ---------- מצב ----------
const S = store.get(KEY) || {};
for (const k of ['items', 'prefs', 'fees', 'orders', 'meta']) S[k] = S[k] || {};
S.compare = S.compare || null;
// היסטוריית הקנייה מתחילה מהימים שבהם המוצר הופיע בקבוצה (בצהריים, שעון מקומי)
// (רק לרשימה המקורית – למשתמשים אחרים זו לא ההיסטוריה שלהם)
const seenHist = (id) => USER && USER.id !== 'main' ? [] : (SEEN[id] || []).map(d => new Date(d + 'T12:00:00').getTime());
// רשימת ברירת המחדל (המוצרים של "main") – רק למי שלא בנה רשימה מהצ'אט שלו
if (!(S.meta.catalog && S.meta.catalog.src === 'chat')) for (const p of PRODUCTS) {
  if (!S.items[p.id]) S.items[p.id] = { ...p, kind: 'fixed', need: false, qty: 1, got: false, hist: seenHist(p.id), at: 0 };
  else if (!S.items[p.id].hist) S.items[p.id].hist = seenHist(p.id);
}
const cleanedAtLoad = cleanTestData(S);
if (cleanedAtLoad) store.set(KEY, S);
let view = S.view || 'home', filter = '', catFilter = '', comparing = null, syncState = 'idle', installEvt = null;

// מוצרים שקונים במשקל (ק"ג) ולא ביחידות: ירקות ופירות בתפזורת ובשר. אפשר לשנות בעריכת המוצר (unit).
const WEIGHT_DEFAULT = ['tomatoes', 'cucumbers', 'potatoes', 'sweetpotato', 'onion', 'oranges', 'lemon', 'pepper', 'mince', 'schnitzel', 'breast'];
export const isKg = (i) => i && (i.unit ? i.unit === 'kg' : WEIGHT_DEFAULT.includes(i.id));
const fmtQ = (q) => String(Math.round(q * 100) / 100);
// "1.5 ק״ג" / "×3" (ריק ליחידה אחת)
export const qtyLabel = (i, q = i.qty || 1) => isKg(i) ? `${fmtQ(q)} ק״ג` : q > 1 ? `×${fmtQ(q)}` : '';
const qtySuffix = (i, q) => { const t = qtyLabel(i, q); return t ? ' ' + t : ''; };
const clampQty = (i, q) => isKg(i) ? Math.max(0.25, Math.min(50, Math.round(q * 4) / 4)) : Math.max(1, Math.min(99, Math.round(q)));
const live = () => Object.values(S.items).filter(i => !i.deleted);
const isOrdered = (i) => !!(i.ordered && S.orders[i.ordered] && S.orders[i.ordered].status === 'pending');
// מה צריך לקנות עכשיו (בלי מה שכבר בדרך במשלוח)
const needed = () => live().filter(i => i.need && !isOrdered(i));
const superNeeded = () => needed().filter(i => storeOf(i.cat) === 'super');
const pendingOrders = () => Object.values(S.orders).filter(o => o.status === 'pending').sort((a, b) => a.when - b.when);
const fee = (c) => (S.fees[c] && Number.isFinite(S.fees[c].value)) ? S.fees[c].value : DEFAULT_FEE;
const me = () => store.get('shop-me') || '';
function save(sync = true) { store.set(KEY, S); if (sync) scheduleSync(); }
function touch(id, patch) { S.items[id] = { ...S.items[id], ...patch, at: now() }; save(); render(); }
// נקנה: יורד מהרשימה ונרשם בהיסטוריה. מוצר חד-פעמי נמחק אחרי שנקנה.
function bought(id, when = now()) {
  const i = S.items[id];
  const hist = [...(i.hist || []), when].slice(-30);
  S.items[id] = { ...i, need: false, got: false, qty: 1, ordered: '', hist, snooze: 0, deleted: i.kind === 'once' ? true : i.deleted, at: now() };
}

// ---------- כל כמה זמן קונים (מההיסטוריה) ----------
// קניות שקרובות זו לזו (עד 3 ימים) נחשבות סבב אחד; הקצב = החציון של הפערים בין הסבבים
export function cycleOf(hist, snooze = 0, at = now()) {
  const ev = [];
  for (const t of [...(hist || [])].sort((a, b) => a - b)) if (!ev.length || t - ev[ev.length - 1] > 3 * DAY) ev.push(t); else ev[ev.length - 1] = t;
  if (ev.length < 2) return null;
  const gaps = ev.slice(1).map((t, k) => (t - ev[k]) / DAY).sort((a, b) => a - b);
  const every = gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
  const last = Math.max(ev[ev.length - 1], snooze || 0);
  return { every: Math.max(1, Math.round(every)), since: Math.floor((at - last) / DAY) };
}
// "כנראה נגמר": מוצר קבוע שעבר כמעט כל הזמן שבדרך כלל עובר בין קנייה לקנייה
function runningOut() {
  return live().filter(i => !i.need && i.kind !== 'once')
    .map(i => ({ i, c: cycleOf(i.hist, i.snooze) }))
    // מה שעבר הרבה יותר מהרגיל כנראה נקנה בלי שנרשם – לא מציקים עליו
    .filter(x => x.c && x.c.every >= 3 && x.c.since >= x.c.every * 0.85 && x.c.since <= x.c.every * 2.5 + 7)
    .sort((a, b) => b.c.since / b.c.every - a.c.since / a.c.every).slice(0, 6);
}

// ---------- סנכרון: השרת ממזג לפי at לכל רשומה; ההשוואה האחרונה נשמרת בנפרד ----------
let syncTimer = null, syncing = false, dirty = false, compareDirty = false;
const SYNC_KEYS = ['items', 'prefs', 'fees', 'orders', 'meta'];
function merge(remote) {
  let changed = false;
  for (const key of SYNC_KEYS) {
    for (const [id, it] of Object.entries((remote && remote[key]) || {})) {
      if (it && (!S[key][id] || (it.at || 0) > (S[key][id].at || 0))) { S[key][id] = it; changed = true; }
    }
  }
  return changed;
}
function scheduleSync() { dirty = true; clearTimeout(syncTimer); syncTimer = setTimeout(sync, 800); }
async function sync() {
  if (!USER) return;
  if (syncing) { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 800); return; }
  syncing = true;
  let send = false, sendCompare = false;
  try {
    send = dirty; dirty = false;
    sendCompare = compareDirty; compareDirty = false;
    if (sendCompare && S.compare) await fetch(SERVER + '/compare' + UQ, { method: 'PUT', body: JSON.stringify(S.compare) }).then(r => { if (!r.ok) throw new Error(r.status); });
    const body = { items: Object.fromEntries(Object.entries(S.items).filter(([, i]) => i.at)), prefs: S.prefs, fees: S.fees, orders: S.orders, meta: S.meta };
    const r = send ? await fetch(SERVER + '/list' + UQ, { method: 'PUT', body: JSON.stringify(body) }) : await fetch(SERVER + '/list' + UQ);
    if (!r.ok) throw new Error(r.status);
    const remote = await r.json();
    let changed = merge(remote);
    if (cleanTestData(S)) { changed = true; dirty = true; clearTimeout(syncTimer); syncTimer = setTimeout(sync, 800); }
    // מכשיר אחר חיפש מחירים: מביאים את ההשוואה שלו
    if ((remote.compareAt || 0) > ((S.compare && S.compare.at) || 0)) {
      const c = await fetch(SERVER + '/compare' + UQ).then(x => x.ok ? x.json() : null);
      if (c && c.at > ((S.compare && S.compare.at) || 0)) { S.compare = c; changed = true; }
    }
    store.set(KEY, S);
    syncState = 'ok';
    if (changed && !comparing && !document.querySelector('dialog[open]') && document.activeElement?.id !== 'q') render();
  } catch (e) {
    syncState = 'off';
    if (send) dirty = true;
    findServer().then(found => { if (found) scheduleSync(); });
    if (sendCompare) compareDirty = true;
  }
  syncing = false;
  paintSync();
}
function paintSync() { const d = $('#sync'); if (d) { d.dataset.s = syncState; d.title = { ok: 'מסונכרן עם כל המכשירים', off: 'אין חיבור – נשמר בטלפון ויסתנכרן כשיחזור', idle: '' }[syncState]; } }

// ---------- תצוגה ----------
function tileArt(i, small = false) {
  const c = catOf(i.cat);
  const img = i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy" onerror="this.parentNode.classList.remove('img');this.remove()">` : '';
  return `<span class="art${img ? ' img' : ''}${small ? ' sm' : ''}" style="--c:${c.color}">${img}<b>${i.emoji || c.icon}</b></span>`;
}
function render() {
  if (!USER) return;
  document.body.dataset.view = view;
  document.body.dataset.shopping = S.mode === 'shop' ? '1' : '';
  const n = needed().length;
  $('#count').textContent = n ? String(n) : '';
  for (const b of document.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.v === view ? 'page' : 'false');
  $('main').innerHTML = banners() + (view === 'home' ? homeView() : view === 'list' ? listView() : view === 'compare' ? compareView() : settingsView());
  paintSync();
}

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
function installBanner() {
  if (standalone() || store.get('shop-install-dismissed')) return '';
  if (!installEvt && !isIOS()) return '';
  return `<div class="install"><span>📲 להתקין את האפליקציה בטלפון?</span><button class="btn primary sm" data-install>התקנה</button><button class="icon" data-install-x aria-label="לא עכשיו">✕</button></div>`;
}
const remindAt = (o) => { const d = new Date(o.when); d.setHours(REMIND_HOUR, 0, 0, 0); return Math.max(d.getTime(), o.when + 3600000); };
function banners() {
  let out = '';
  // משלוח שהגיע זמן לבדוק אותו
  for (const o of pendingOrders().filter(o => now() >= remindAt(o))) {
    out += `<div class="banner warn"><span>📦 המשלוח מ${esc(o.chainName)} (${whenText(o.when)}) הגיע כמו שהוזמן?</span><button class="btn primary sm" data-verify="${o.id}">בדיקה</button></div>`;
  }
  // מישהו אחר בקניות עכשיו
  const sh = S.meta.shopping;
  if (sh && sh.active && sh.by !== me() && now() - sh.at < 3 * 3600000) {
    out += `<div class="banner"><span>🛒 ${esc(sh.by || 'מישהו')} ${sh.kind === 'delivery' ? 'מזמין/ה משלוח' : 'בקניות'} עכשיו – מה שתוסיפו יופיע אצלו/ה ברשימה</span></div>`;
  }
  return out;
}

function homeView() {
  const f = filter.trim();
  const items = live().filter(i => (!catFilter || i.cat === catFilter) && (!f || i.name.includes(f)));
  const groups = CATS.map(c => ({ c, list: items.filter(i => i.cat === c.id).sort((a, b) => (b.count || 0) - (a.count || 0) || a.name.localeCompare(b.name, 'he')) })).filter(g => g.list.length);
  const chips = `<div class="chips">${[{ id: '', name: 'הכול', icon: '🛒' }, ...CATS].map(c => `<button class="chip" data-cat="${c.id}" aria-pressed="${catFilter === c.id}">${c.icon} ${esc(c.name)}</button>`).join('')}</div>`;
  const add = f && !live().some(i => i.name === f) ? `<button class="tile add" data-add="${esc(f)}">${tileArt({ emoji: '➕', cat: 'home' })}<span class="nm">הוספת "${esc(f)}"</span></button>` : '';
  const out = !f && !catFilter ? runningOut() : [];
  const soon = out.length ? `<section class="soon"><div class="soon-h"><b>⏳ כנראה נגמר בקרוב</b><button class="btn sm" data-addsoon>הוספת הכול</button></div>
    <ul class="soon-list">${out.map(({ i, c }) => `<li>${tileArt(i, true)}<span class="nm">${esc(i.name)}<small>בדרך כלל כל ${c.every} ימים · לפני ${c.since} ימים</small></span>
      <button class="btn sm primary" data-soon-add="${i.id}">חסר</button><button class="btn sm ghost" data-snooze="${i.id}">עוד יש</button></li>`).join('')}</ul></section>` : '';
  const badge = (i) => isOrdered(i) ? '<span class="badge truck" title="בדרך במשלוח">🚚</span>'
    : i.need ? `<span class="badge">${qtyLabel(i) || '✓'}</span>` : '';
  return installBanner() + `<section class="hero"><h1>מה חסר בבית?</h1><p>${needed().length ? `${needed().length} מוצרים ברשימה` : 'לוחצים על מה שנגמר, וזה עובר לרשימה · לחיצה ארוכה על מוצר לעריכה'}</p></section>
    <div class="search"><input id="q" type="search" placeholder="חיפוש או הוספת מוצר…" value="${esc(filter)}" aria-label="חיפוש מוצר" enterkeyhint="done"></div>
    ${chips}${soon}
    ${groups.map(g => `<h2 class="cat" style="--c:${g.c.color}">${g.c.icon} ${esc(g.c.name)}</h2><div class="grid">${g.list.map(i => `
      <button class="tile${i.need ? ' on' : ''}${isOrdered(i) ? ' ordered' : ''}" data-toggle="${i.id}" aria-pressed="${!!i.need}">
        ${tileArt(i)}<span class="nm">${esc(i.name)}</span>${i.kind === 'once' ? '<span class="once">חד פעמי</span>' : ''}${badge(i)}
      </button>`).join('')}</div>`).join('')}
    <div class="grid">${add || `<button class="tile add" data-add="">${tileArt({ emoji: '➕', cat: 'home' })}<span class="nm">מוצר חדש</span></button>`}</div>`;
}

// ---------- הרשימה: רגיל / מצב קניות ----------
function groupByStore(list, row) {
  const stores = STORES.map(s => ({ s, list: list.filter(i => storeOf(i.cat) === s.id) })).filter(g => g.list.length);
  return stores.map(({ s, list }) => (stores.length > 1 ? `<h2 class="store">${s.icon} ${s.name}</h2>` : '') +
    CATS.map(c => ({ c, l: list.filter(i => i.cat === c.id) })).filter(g => g.l.length)
      .map(g => `<h2 class="cat" style="--c:${g.c.color}">${g.c.icon} ${esc(g.c.name)}</h2><ul class="list">${g.l.map(row).join('')}</ul>`).join('')).join('');
}
function listView() {
  const list = needed(), orders = pendingOrders();
  const ordersHtml = orders.map(o => {
    const its = Object.keys(o.items).map(id => S.items[id]).filter(Boolean);
    return `<div class="card order"><div class="order-h"><b>🚚 משלוח מ${esc(o.chainName)}</b><span>${whenText(o.when)}</span></div>
      <p class="note">${its.map(i => esc(i.name)).join(' · ')}</p>
      <div class="row-btns"><button class="btn sm primary" data-verify="${o.id}">הגיע – בדיקה</button><button class="btn sm" data-remind="${o.id}">📅 תזכורת ביומן</button><button class="btn sm ghost" data-cancel-order="${o.id}">ביטול המשלוח</button></div></div>`;
  }).join('');
  if (S.mode === 'shop') return shopView(list) + ordersHtml;
  if (!list.length) return `<section class="hero"><h1>הרשימה ריקה</h1><p>בוחרים מוצרים במסך "מה חסר"</p></section>${ordersHtml}<button class="btn primary wide" data-go="home">למסך מה חסר</button><div class="row-btns">${scanButton('📷 קניתי – סריקת קבלה', 'sm', 'data-scan-free')}</div>`;
  const row = (i) => `<li>
      ${tileArt(i, true)}<span class="nm">${esc(i.name)}${i.note || i.by || i.kind === 'once' ? `<small>${[i.kind === 'once' ? 'חד פעמי' : '', i.note, i.by ? 'הוסיף/ה: ' + i.by : ''].filter(Boolean).map(esc).join(' · ')}</small>` : ''}</span>
      <span class="qty"><button data-qty="${i.id}" data-d="-1" aria-label="פחות">−</button><b>${isKg(i) ? qtyLabel(i) : i.qty || 1}</b><button data-qty="${i.id}" data-d="1" aria-label="יותר">+</button></span>
      <button class="icon" data-edit="${i.id}" aria-label="עריכה">✎</button>
    </li>`;
  return `<section class="hero"><h1>רשימת קניות</h1><p>${list.length} מוצרים</p></section>
    <div class="modes"><button class="mode" data-start-shop><span>🛒</span>אני בקניות</button><button class="mode" data-start-delivery><span>🚚</span>הזמנתי משלוח</button></div>
    <div class="row-btns"><button class="btn sm" data-share>שליחה בווטסאפ</button><button class="btn sm" data-go="compare">איפה כדאי להזמין?</button>${scanButton('📷 קניתי – סריקת קבלה', 'sm', 'data-scan-free')}</div>
    ${ordersHtml}${groupByStore(list, row)}
    <button class="btn ghost wide" data-clear>ניקוי כל הרשימה</button>`;
}
// מצב קניות: נגיעה בשורה = נכנס לסל. בסוף מאשרים מה נקנה.
function shopView(list) {
  const todo = list.filter(i => !i.got), cart = list.filter(i => i.got);
  const row = (i) => `<li class="${i.got ? 'got' : ''}"><button class="shop-row" data-cart="${i.id}" aria-pressed="${!!i.got}">
      <span class="tick">${i.got ? '✓' : ''}</span>${tileArt(i, true)}<span class="nm">${esc(i.name)}${qtySuffix(i)}${i.note ? `<small>${esc(i.note)}</small>` : ''}</span></button></li>`;
  const order = routeOf(S.shopAt);
  const br = branchOf(S.shopAt);
  const byRoute = order.map(c => ({ c: catOf(c), l: todo.filter(i => i.cat === c) })).filter(g => g.l.length)
    .map((g, k) => `<h2 class="cat stop" style="--c:${g.c.color}"><b>${k + 1}</b> ${g.c.icon} ${esc(g.c.name)}</h2><ul class="list">${g.l.map(row).join('')}</ul>`).join('');
  return `<section class="hero shop-hero"><h1>🛒 בקניות${br ? ` · ${esc(br.short)}` : ''}</h1><p>${cart.length} בסל · ${todo.length} נשארו</p></section>
    <div class="route-box">${routeMap(list, order)}${br ? `<button class="linkish" data-route-edit="${br.id}">✏️ סדר האזורים בסניף</button>` : ''}</div>
    ${todo.length ? byRoute : '<p class="note done-note">הכול בסל! 🎉</p>'}
    ${cart.length ? `<h2 class="cat">בסל (${cart.length})</h2><ul class="list">${cart.map(row).join('')}</ul>` : ''}
    <div class="checkout"><button class="btn primary wide big" data-checkout>סיום קניות${cart.length ? ` (${cart.length})` : ''}</button><button class="btn ghost" data-stop-shop>יציאה בלי לסיים</button></div>`;
}

// ---------- חלונות: אישור בקופה, משלוח, בדיקת משלוח ----------
function sheet(html, onClose) {
  const dlg = $('#sheet');
  dlg.innerHTML = `<form method="dialog" class="sheet">${html}</form>`;
  dlg.returnValue = '';
  dlg.onclose = () => { const f = $('form', dlg); onClose(dlg.returnValue, f); if ($('form', dlg) === f) dlg.innerHTML = ''; };
  const pick = $('input[data-scan-input]', dlg);
  if (pick) pick.addEventListener('change', () => { if (!pick.files.length) return; $('form', dlg)._files = [...pick.files]; dlg.close('scan'); });
  if (!dlg.open) dlg.showModal();
  return $('form', dlg);
}
function checkout() {
  const list = needed(), cart = list.filter(i => i.got), rest = list.filter(i => !i.got);
  if (!cart.length) { if (confirm('הסל ריק. לצאת ממצב קניות?')) stopShop(); return; }
  sheet(`<h3>לאשר שקנית?</h3>
    <p class="note">מה שמסומן יורד מהרשימה ונרשם כנקנה. אפשר להוריד סימון ממה שבסוף לא נקנה.</p>
    <ul class="list compact">${cart.map(i => `<li><label class="check"><input type="checkbox" name="b" value="${i.id}" checked><span>${tileArt(i, true)}<span class="nm">${esc(i.name)}${qtySuffix(i)}</span></span></label></li>`).join('')}</ul>
    ${rest.length ? `<p class="note">נשארים ברשימה: ${rest.map(i => esc(i.name)).join(', ')}</p>` : ''}
    ${scanButton('📷 צילום הקבלה – לזהות מה נקנה')}
    <div class="row-btns"><button class="btn primary" value="ok">אישור – קניתי</button><button class="btn" value="back">חזרה לקניות</button></div>`,
  (v, form) => {
    if (v === 'scan') { runScan(form._files, { mode: 'shop', expect: cart.map(i => i.id) }); return; }
    if (v !== 'ok') return;
    const ids = [...form.querySelectorAll('input[name=b]:checked')].map(x => x.value);
    for (const id of ids) bought(id);
    if (branchOf(S.shopAt) && (S.trail || []).length > 1) S.prefs['route|' + S.shopAt] = { order: learnRoute(routeOf(S.shopAt), S.trail), at: now() };
    for (const i of cart) if (!ids.includes(i.id)) S.items[i.id] = { ...S.items[i.id], got: false, at: now() };
    stopShop(false);
    toast(ids.length === 1 ? 'מוצר אחד נרשם כנקנה' : `${ids.length} מוצרים נרשמו כנקנו`);
  });
}
function startShop(storeId) {
  if (!storeId) { chooseStore(); return; }
  S.mode = 'shop';
  S.shopAt = storeId; S.trail = [];
  S.meta.shopping = { by: me(), active: true, kind: 'shop', store: branchOf(storeId) ? branchOf(storeId).name : '', at: now() };
  view = 'list'; S.view = view; save(); render(); scrollTo(0, 0);
}
function stopShop(keepCart = true) {
  S.mode = '';
  if (!keepCart) { /* הסל כבר טופל */ } else for (const i of needed()) if (i.got) S.items[i.id] = { ...i, got: false, at: now() };
  S.meta.shopping = { by: me(), active: false, at: now() };
  save(); render();
}
function startDelivery() {
  const list = needed();
  if (!list.length) { toast('הרשימה ריקה'); return; }
  const plan0 = S.compare && S.compare.prices ? orderPlan(basket(superNeeded(), S.compare, S.prefs, {}), Object.fromEntries(CHAINS.map(c => [c.id, fee(c.id)]))) : null;
  const best = plan0 ? { chain: plan0.chains[0] } : null;
  const t = new Date(now() + DAY); t.setHours(10, 0, 0, 0);
  const form = sheet(`<h3>🚚 הזמנתי משלוח</h3>
    <label class="field">מאיפה<select name="chain">${CHAINS.map(c => `<option value="${c.id}"${best && best.chain.id === c.id ? ' selected' : ''}>${c.name}</option>`).join('')}<option value="other">אחר</option></select></label>
    <div class="row2"><label class="field">מתי מגיע<input type="date" name="date" required value="${dateOnly(t)}"></label><label class="field">שעה<input type="time" name="time" required value="10:00"></label></div>
    <p class="note">מה בהזמנה (אפשר להוריד סימון ממה שלא הוזמן):</p>
    <ul class="list compact">${list.map(i => `<li><label class="check"><input type="checkbox" name="o" value="${i.id}" checked><span>${tileArt(i, true)}<span class="nm">${esc(i.name)}${qtySuffix(i)}</span></span></label></li>`).join('')}</ul>
    <p class="note">ביום המשלוח ב-20:00 תופיע תזכורת לבדוק שהגיע הכול.</p>
    <div class="row-btns"><button class="btn primary" value="ok">שמירה</button><button class="btn" value="cancel" formnovalidate>ביטול</button></div>`,
  (v, f) => {
    if (v !== 'ok') return;
    const ids = [...f.querySelectorAll('input[name=o]:checked')].map(x => x.value);
    const when = new Date(f.date.value + 'T' + (f.time.value || '10:00')).getTime();
    if (!ids.length || !Number.isFinite(when)) return;
    const chain = chainOf(f.chain.value);
    const id = 'o' + now().toString(36);
    S.orders[id] = { id, chain: f.chain.value, chainName: chain ? chain.name : 'משלוח', when, items: Object.fromEntries(ids.map(x => [x, S.items[x].qty || 1])), status: 'pending', by: me(), at: now() };
    for (const x of ids) S.items[x] = { ...S.items[x], ordered: id, got: false, at: now() };
    S.meta.shopping = { by: me(), active: false, at: now() };
    save(); render();
    askNotify();
    reminderSheet(id, true);
  });
  form.chain.focus();
}
// תזכורת: ביומן (Google או קובץ ics לאייפון), ובנוסף התראה מהאפליקציה כשהיא פתוחה
function calTimes(o) { const s = remindAt(o), e = s + 15 * 60000; const z = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); return [z(s), z(e)]; }
const appUrl = (o) => location.origin + location.pathname + '?verify=' + o.id;
function googleCalUrl(o) {
  const [s, e] = calTimes(o);
  const its = Object.keys(o.items).map(id => S.items[id] && S.items[id].name).filter(Boolean).join(', ');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(`בדיקת המשלוח מ${o.chainName}`) +
    '&dates=' + s + '/' + e + '&details=' + encodeURIComponent(`לבדוק שהגיע כל מה שהוזמן: ${its}\n${appUrl(o)}`);
}
export function icsText(o, names = []) {
  const [s, e] = calTimes(o);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const summary = `בדיקת המשלוח מ${o.chainName}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//kniyot-babayit//he', 'BEGIN:VEVENT', `UID:${o.id}@kniyot-babayit`, `DTSTAMP:${stamp}`,
    `DTSTART:${s}`, `DTEND:${e}`, `SUMMARY:${summary}`, `DESCRIPTION:${('לבדוק שהגיע: ' + names.join(', ')).replace(/[,;]/g, '\\$&')}`, `URL:${appUrl(o)}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${summary}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function downloadIcs(o) {
  const names = Object.keys(o.items).map(id => S.items[id] && S.items[id].name).filter(Boolean);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([icsText(o, names)], { type: 'text/calendar' }));
  a.download = 'tizkoret-mishloach.ics';
  document.body.appendChild(a); a.click(); a.remove();
}
function reminderSheet(id, fresh = false) {
  const o = S.orders[id]; if (!o) return;
  const r = new Date(remindAt(o));
  sheet(`<h3>${fresh ? '✓ המשלוח נשמר' : '📅 תזכורת'}</h3>
    <p>${esc(o.chainName)} · ${whenText(o.when)}</p>
    <p class="note">התזכורת לבדוק את המשלוח: ${whenText(r.getTime())}. כדי לקבל אותה גם כשהאפליקציה סגורה, כדאי להוסיף אותה ליומן:</p>
    <div class="row-btns"><a class="btn primary" href="${esc(googleCalUrl(o))}" target="_blank" rel="noopener">יומן Google</a><button class="btn" value="ics">יומן באייפון (ics)</button><button class="btn ghost" value="close">סגירה</button></div>`,
  (v) => { if (v === 'ics') downloadIcs(o); });
}
function verifyOrder(id) {
  const o = S.orders[id]; if (!o || o.status !== 'pending') return;
  const its = Object.keys(o.items).map(x => S.items[x]).filter(Boolean);
  sheet(`<h3>📦 המשלוח מ${esc(o.chainName)}</h3>
    <p class="note">מה הגיע כמו שהוזמן? מה שלא מסומן חוזר לרשימה.</p>
    <ul class="list compact">${its.map(i => `<li><label class="check"><input type="checkbox" name="v" value="${i.id}" checked><span>${tileArt(i, true)}<span class="nm">${esc(i.name)}${qtySuffix(i, o.items[i.id])}</span></span></label></li>`).join('')}</ul>
    <label class="field">היו החלפות או שינויים? (רשות)<input name="changes" placeholder="למשל: הביאו טופו של מותג אחר"></label>
    ${scanButton('📷 צילום הקבלה או המוצרים שהגיעו')}
    <div class="row-btns"><button class="btn primary" value="ok">אישור</button><button class="btn" value="later">אחר כך</button></div>`,
  (v, f) => {
    if (v === 'scan') { runScan(f._files, { mode: 'order', orderId: id, expect: its.map(i => i.id) }); return; }
    if (v !== 'ok') return;
    const ok = new Set([...f.querySelectorAll('input[name=v]:checked')].map(x => x.value));
    for (const i of its) {
      if (ok.has(i.id)) bought(i.id, o.when);
      else S.items[i.id] = { ...S.items[i.id], ordered: '', need: true, note: [S.items[i.id].note, 'לא הגיע במשלוח'].filter(Boolean).join(' · '), at: now() };
    }
    S.orders[id] = { ...o, status: 'done', missing: its.filter(i => !ok.has(i.id)).map(i => i.id), changes: f.changes.value.trim(), at: now() };
    save(); render();
    const miss = its.length - ok.size;
    toast(miss ? (miss === 1 ? 'מוצר אחד חזר לרשימה' : `${miss} מוצרים חזרו לרשימה`) : 'מעולה, הכול הגיע ✓');
  });
}
function cancelOrder(id) {
  const o = S.orders[id]; if (!o || !confirm('לבטל את המשלוח? המוצרים יחזרו לרשימה.')) return;
  for (const x of Object.keys(o.items)) if (S.items[x] && S.items[x].ordered === id) S.items[x] = { ...S.items[x], ordered: '', at: now() };
  S.orders[id] = { ...o, status: 'cancelled', at: now() };
  save(); render();
}
// התראה כשהאפליקציה פתוחה (או ברקע) בזמן התזכורת
function askNotify() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }
function checkReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const shown = store.get('shop-notified') || {};
  for (const o of pendingOrders()) {
    if (now() < remindAt(o) || shown[o.id]) continue;
    shown[o.id] = 1; store.set('shop-notified', shown);
    const opts = { body: 'לבדוק שהגיע כל מה שהוזמן', tag: o.id, data: { url: appUrl(o) }, icon: 'icon-192.png' };
    navigator.serviceWorker && navigator.serviceWorker.getRegistration ? navigator.serviceWorker.getRegistration().then(r => r ? r.showNotification(`המשלוח מ${o.chainName} הגיע?`, opts) : new Notification(`המשלוח מ${o.chainName} הגיע?`, opts)).catch(() => {}) : null;
  }
}

// ---------- השוואת מחירים ----------
const words = (s) => String(s).replace(/[^֐-׿a-zA-Z0-9% ]/g, ' ').split(/\s+/).filter(w => w.length > 1);
// המוצר בכל רשת: מה שנבחר ידנית → מה ש-Claude בחר → התוצאה שמכילה הכי הרבה ממילות החיפוש
export function pickProduct(item, chain, results, prefs = {}, advice = null) {
  if (!results || !results.length) return null;
  const pref = prefs[item.id + '|' + chain];
  if (pref) { const hit = results.find(r => r.name === pref.name); if (hit) return { ...hit, how: 'manual' }; }
  const ai = advice && (advice.picks || []).find(p => p.item === item.id && p.chain === chain);
  if (ai) return ai.index >= 0 && results[ai.index] ? { ...results[ai.index], how: 'ai', note: ai.note || '' } : null;
  const ws = words(item.name + ' ' + (item.q || ''));
  let best = null, bestScore = 0;
  for (const r of results) {
    const score = ws.filter(w => r.name.includes(w)).length;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}
export function basket(items, compare, prefs = {}, fees = {}, CHAINS = ONLINE) {
  const prices = (compare && compare.prices) || {}, advice = compare && compare.advice;
  const rows = items.filter(i => prices[i.id]).map(i => {
    const cells = {};
    for (const c of CHAINS) { const pick = pickProduct(i, c.id, prices[i.id][c.id], prefs, advice); cells[c.id] = pick ? { ...pick, total: pick.price * (i.qty || 1) } : null; }
    const vals = Object.values(cells).filter(Boolean).map(x => x.total);
    return { item: i, cells, min: vals.length ? Math.min(...vals) : 0 };
  });
  // "סל משותף": רק מוצרים שנמצאו בכל הרשתות שענו – כך ההשוואה הוגנת
  const answered = CHAINS.filter(c => rows.some(r => r.cells[c.id]));
  const common = rows.filter(r => answered.every(c => r.cells[c.id]));
  const totals = CHAINS.map(c => {
    const found = rows.filter(r => r.cells[c.id]);
    const f = Number.isFinite(fees[c.id]) ? fees[c.id] : DEFAULT_FEE;
    return { chain: c, found: found.length, sum: found.reduce((s, r) => s + r.cells[c.id].total, 0), common: common.reduce((s, r) => s + (r.cells[c.id] ? r.cells[c.id].total : 0), 0), fee: f };
  }).filter(t => t.found);
  const maxFound = Math.max(0, ...totals.map(t => t.found));
  const ranked = [...totals].sort((a, b) => (a.common + a.fee) - (b.common + b.fee));
  const best = ranked.find(t => t.found >= maxFound - 1) || ranked[0] || null;
  return { rows, totals: ranked, best, commonCount: common.length, chains: CHAINS };
}

// שומרים רק את מה שצריך מכל תוצאה, כדי שההשוואה תעבור מהר לשאר המכשירים
const slim = (list) => (list || []).slice(0, 6).map(p => ({ name: p.name, price: p.price, unit: p.unit || '', image: p.image || '', url: p.url || '', promo: p.promo || '', unitPrice: p.unitPrice || null }));
async function runCompare() {
  const list = superNeeded();
  if (!list.length) return;
  comparing = { stage: 'prices', done: 0, total: list.length, failed: 0 };
  render();
  const prices = {};
  let k = 0;
  const worker = async () => {
    while (k < list.length) {
      const it = list[k++];
      try {
        const r = await fetch(SERVER + '/prices?fresh=1&q=' + encodeURIComponent(it.q || it.name));
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        prices[it.id] = Object.fromEntries(CHAINS.map(c => [c.id, slim(d.chains && d.chains[c.id])]));
        // תמונה אמיתית מהחנות, אם עוד אין למוצר
        if (!S.items[it.id].img) {
          const img = CHAINS.map(c => pickProduct(it, c.id, prices[it.id][c.id])).find(x => x && x.image);
          if (img) S.items[it.id] = { ...S.items[it.id], img: img.image, at: now() };
        }
      } catch (e) { comparing.failed++; }
      comparing.done++;
      const bar = $('#progress'); if (bar) { bar.value = comparing.done; $('#progress-t').textContent = `${comparing.done}/${comparing.total}`; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (comparing.failed === list.length) {
    comparing = null; render();
    toast('אין חיבור לשרת המחירים. אפשר לחפש בכל רשת דרך הקישורים');
    return;
  }
  let advice = null, adviceError = USE_AI ? '' : 'off';
  if (USE_AI) try {
    comparing.stage = 'advice'; render();
    const r = await fetch(SERVER + '/advice', { method: 'POST', body: JSON.stringify({
      items: list.filter(i => prices[i.id]).map(i => ({ id: i.id, name: i.name, qty: i.qty || 1, note: i.note || '' })),
      prices, fees: Object.fromEntries(CHAINS.map(c => [c.id, fee(c.id)])) }) });
    const d = await r.json();
    if (r.ok && !d.error) advice = d; else adviceError = d.error || String(r.status);
  } catch (e) { adviceError = 'network'; }
  S.compare = { at: now(), qty: Object.fromEntries(list.map(i => [i.id, i.qty || 1])), prices, advice, adviceError };
  compareDirty = true;
  comparing = null;
  save();
  render();
}

function compareView() {
  const mode = S.cmpMode === 'branch' ? 'branch' : 'online';
  const tabs = `<div class="tabs" role="tablist"><button role="tab" data-cmp-mode="online" aria-selected="${mode === 'online'}">🌐 משלוח אונליין</button><button role="tab" data-cmp-mode="branch" aria-selected="${mode === 'branch'}">🏬 קנייה בסניף</button></div>`;
  return tabs + (mode === 'branch' ? branchView() : onlineView());
}
function onlineView() {
  const list = superNeeded();
  const head = `<section class="hero"><h1>איפה כדאי להזמין?</h1><p>שופרסל · רמי לוי · קרפור · חצי חינם · החישוק</p></section>`;
  if (comparing) return head + (comparing.stage === 'prices'
    ? `<div class="wait"><b>מחפש מחירים ומבצעים עדכניים…</b><div class="progress"><progress id="progress" max="${comparing.total}" value="${comparing.done}"></progress><span id="progress-t">${comparing.done}/${comparing.total}</span></div></div>`
    : `<div class="wait"><b>Claude משווה בין המוצרים והמבצעים…</b><div class="dots"><i></i><i></i><i></i></div></div>`);
  if (!list.length) return head + `<p class="note">קודם בוחרים מה חסר, ואז מחפשים כאן.</p><button class="btn primary wide" data-go="home">למסך מה חסר</button>`;
  const C = S.compare;
  const btn = `<button class="btn primary wide big" data-compare>🔎 ${C ? 'חיפוש מחדש' : 'חיפוש מחירים'} ל-${list.length} מוצרים</button>`;
  if (!C) return head + btn + `<p class="note">החיפוש רץ רק כשלוחצים, ובודק את המחירים והמבצעים שמופיעים עכשיו באתרים.</p>` + linksTable(list);
  const b = basket(list, C, S.prefs, Object.fromEntries(CHAINS.map(c => [c.id, fee(c.id)])));
  const unchecked = list.filter(i => !C.prices[i.id]);
  const stale = unchecked.length || list.some(i => C.qty && C.qty[i.id] && C.qty[i.id] !== (i.qty || 1));
  const A = C.advice;
  // מקור אחד להמלצה: אותה תוכנית קובעת את הכותרת, את התגית "מומלץ" ואת התיבה ל-Claude in Chrome
  const plan = orderPlan(b, Object.fromEntries(CHAINS.map(c => [c.id, fee(c.id)])));
  const planIds = plan ? plan.chains.map(c => c.id) : [];
  const bestChain = A && A.best_chain ? chainOf(A.best_chain) : plan && plan.chains[0];
  const isBest = (id) => A && A.best_chain ? id === A.best_chain : planIds.includes(id);
  const adviceCard = A ? `<div class="rec">
      <div class="rec-h">🏆 כדאי להזמין ב<b>${esc(bestChain ? bestChain.name : '')}</b></div>
      <p>${esc(A.summary)}</p>
      ${A.split ? `<p class="split">✂️ ${esc(A.split)}</p>` : ''}
      ${A.tips && A.tips.length ? `<ul class="tips">${A.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    </div>` : plan ? `<div class="rec"><div class="rec-h">${plan.chains.length === 2 ? `✂️ הכי משתלם: לפצל בין <b>${plan.chains.map(c => c.name).join(' + ')}</b>` : `🏆 הכי משתלם: <b>${plan.chains[0].name}</b>`}</div>
      <p>${recText(b, plan)}</p></div>` : '';
  const cards = b.totals.map(t => `
    <div class="chain${isBest(t.chain.id) ? ' best' : ''}" style="--c:${t.chain.color}">
      <div class="chain-h"><b>${t.chain.name}</b>${isBest(t.chain.id) ? '<span class="tag">מומלץ</span>' : ''}</div>
      <div class="sum">${money(t.common + t.fee)}</div>
      <div class="sub">סל משותף (${b.commonCount} מוצרים) ${money(t.common)} + משלוח ${money(t.fee)}</div>
      <div class="sub">נמצאו ${t.found} מתוך ${b.rows.length} · כל מה שנמצא: ${money(t.sum)}</div>
      <a class="sub" href="${t.chain.url.replace(/search\?.*$/, '')}" target="_blank" rel="noopener">לאתר ↗</a>
    </div>`).join('');
  const table = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>מוצר</th>${CHAINS.map(c => `<th style="--c:${c.color}">${c.name}</th>`).join('')}</tr></thead><tbody>
    ${b.rows.map(r => `<tr><th>${tileArt(r.item, true)}<span>${esc(r.item.name)}${qtySuffix(r.item)}</span></th>${CHAINS.map(c => {
      const x = r.cells[c.id], res = C.prices[r.item.id][c.id] || [];
      if (!x) return `<td class="none"><a href="${searchUrl(c, r.item)}" target="_blank" rel="noopener">לא נמצא ↗</a></td>`;
      return `<td class="${x.total === r.min ? 'min' : ''}"><div class="price">${money(x.total)}</div>
        ${x.unitPrice ? `<div class="pn">${money(x.unitPrice.value)} ${esc(x.unitPrice.per)}</div>` : ''}
        ${x.promo ? `<div class="promo">🏷️ ${esc(x.promo)}</div>` : ''}
        ${x.note ? `<div class="ai-note">${esc(x.note)}</div>` : ''}
        ${res.length > 1 ? `<select data-pref="${r.item.id}|${c.id}" aria-label="מוצר אחר ב${c.name}">${res.map(o => `<option value="${esc(o.name)}"${o.name === x.name ? ' selected' : ''}>${esc(o.name)} – ${money(o.price)}</option>`).join('')}</select>` : `<div class="pn">${esc(x.name)}</div>`}
        <a class="pn" href="${esc(x.url || searchUrl(c, r.item))}" target="_blank" rel="noopener">לאתר ↗</a></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  return head + `<p class="checked">נבדק ${ago(C.at)}${stale ? ' · <b>הרשימה השתנתה מאז</b>' : ''}</p>` + btn + adviceCard + claudeBox(b, list, plan) + `<div class="chains">${cards}</div>` +
    (unchecked.length ? `<p class="note">${unchecked.length === 1 ? 'מוצר אחד נוסף' : unchecked.length + ' מוצרים נוספו'} אחרי החיפוש: ${unchecked.map(i => esc(i.name)).join(', ')}</p>` : '') + table +
    `<p class="note">המחירים והמבצעים מאתרי הרשתות בזמן החיפוש. מבצעי מועדון ודמי משלוח מדויקים מופיעים רק בקופה; דמי המשלוח המשוערים נקבעים בהגדרות. אפשר לבחור מוצר אחר בכל תא.</p>`;
}
// ---------- איך להזמין: רשת אחת, או פיצול לשתיים כשזה חוסך יותר מהמשלוח הנוסף ----------
const SPLIT_MIN_SAVING = 5;   // מתחת לזה לא שווה את הטרחה של שתי הזמנות
export function orderPlan(b, fees, { split = true } = {}) {
  const CHAINS = b.chains || ONLINE;
  const rows = b.rows.filter(r => CHAINS.some(c => r.cells[c.id]));
  if (!rows.length) return null;
  // מוצר שלא נמצא בתוכנית ייקנה בכל זאת במקום אחר: "קנס" = החציון של המחירים שלו
  const penalty = (r) => { const v = CHAINS.map(c => r.cells[c.id] && r.cells[c.id].total).filter(Boolean).sort((x, y) => x - y); return v[Math.floor(v.length / 2)] || 0; };
  const fee = (id) => Number.isFinite(fees[id]) ? fees[id] : DEFAULT_FEE;
  const plans = [];
  for (const a of CHAINS) for (const c of [null, ...(split ? CHAINS : [])]) {
    if (c && c.id <= a.id) continue;
    const parts = { [a.id]: [] }; if (c) parts[c.id] = [];
    let cost = fee(a.id) + (c ? fee(c.id) : 0), missing = [];
    for (const r of rows) {
      const opts = [a, c].filter(Boolean).map(ch => ({ ch, x: r.cells[ch.id] })).filter(o => o.x).sort((p, q) => p.x.total - q.x.total);
      if (opts.length) { parts[opts[0].ch.id].push(r); cost += opts[0].x.total; } else { missing.push(r); cost += penalty(r); }
    }
    if (c && (!parts[a.id].length || !parts[c.id].length)) continue;
    plans.push({ chains: c ? [a, c] : [a], parts, cost, missing });
  }
  const singles = plans.filter(p => p.chains.length === 1).sort((x, y) => x.cost - y.cost);
  const pairs = plans.filter(p => p.chains.length === 2).sort((x, y) => x.cost - y.cost);
  const single = singles[0];
  return pairs[0] && pairs[0].cost < single.cost - SPLIT_MIN_SAVING ? { ...pairs[0], saving: single.cost - pairs[0].cost, single, singles } : { ...single, singles };
}
const SITE = { shufersal: 'https://www.shufersal.co.il/online/he/', rami: 'https://www.rami-levy.co.il/he/online', carrefour: 'https://www.carrefour.co.il/', hazi: 'https://shop.hazi-hinam.co.il/', hachishuk: 'https://hahishook.com/' };
// כמות להוראה: במשקל – ק"ג (לבחור "לפי משקל" באתר), אחרת מספר יחידות/אריזות
const amount = (i) => isKg(i) ? `${fmtQ(i.qty || 1)} ק"ג (במשקל – לא יחידות)` : `כמות ${fmtQ(i.qty || 1)}`;
// taste: ההעדפות שכבר נלמדו מההזמנות הקודמות ברשת הזו. בלעדיהן (פעם ראשונה) – Claude סוקר את ההיסטוריה ומחזיר סיכום לשמירה.
export function claudePrompt(chain, rows, extra = [], taste = '', address = '') {
  const lines = rows.map((r, k) => { const x = r.cells[chain.id], i = r.item;
    return `${k + 1}. ${x.name}${x.unit ? ` (${x.unit})` : ''} – ${amount(i)}${i.note ? ` – הערה: ${i.note}` : ''}`; });
  const more = extra.map((i, k) => `${rows.length + k + 1}. ${i.q || i.name} – ${amount(i)}${i.note ? ` – הערה: ${i.note}` : ''}`);
  const history = taste
    ? `ההעדפות שלנו (מההזמנות הקודמות שלנו): ${taste}
העדף את המותגים והגדלים האלה כשהם מתאימים. אין צורך לעבור שוב על ההזמנות הקודמות.`
    : `לפני שמתחילים: עבור על ההזמנות הקודמות שלנו באתר (באזור האישי) כדי להבין אילו מותגים וגדלים אנחנו קונים, והעדף אותם.
בסיכום שבסוף, הוסף שורה אחת שמתחילה ב"העדפות:" – מוצר: מותג/גודל, מופרד בפסיקים – כדי שאשמור ולא תצטרך לבדוק שוב.`;
  return `משימה: למלא את סל הקניות שלי באתר ${chain.name} – בפועל, באתר עצמו.

1. עבור לאתר ${SITE[chain.id]}. אם צריך להתחבר לחשבון – עצור ובקש ממני להתחבר (או להשתלט על המסך), ואז המשך.${address ? `
   כתובת המשלוח: ${address}. ${chain.id === 'hachishuk' ? 'בחר את נקודת האיסוף הקרובה ביותר לכתובת הזו.' : 'ודא שזו הכתובת שמוגדרת למשלוח באתר (אם לא – עדכן אותה).'}` : ''}
2. ${history.replace(/\n/g, '\n   ')}
3. לכל מוצר ברשימה למטה, לפי הסדר:
   א. הקלד את שם המוצר בתיבת החיפוש של האתר.
   ב. בחר את המוצר המתאים בתוצאות ולחץ על הכפתור "הוספה לסל" (או "+"), עד שהכמות בסל שווה לכמות שמצוינת. כשכתוב ק"ג – בחר באתר מכירה לפי משקל והגדר את המשקל, ולא מספר יחידות.
   ג. ודא שהסל התעדכן, ועבור מיד למוצר הבא – בלי לחכות לאישור שלי.
   ד. אם יש מבצע על המוצר או על חלופה שווה (1+1, מותג אחר שאנחנו קונים) – העדף אותו.
   ה. אם אין התאמה מדויקת – בחר את החלופה הכי דומה (אותו סוג, גודל דומה). אם באמת לא ברור מה לבחור – דלג, ותשאל אותי על כל הספקות יחד בסוף.
4. בסוף פתח את עמוד הסל. אל תמשיך לתשלום ואל תשלים את ההזמנה.
5. תן לי סיכום: מה נוסף, מה הוחלף, אילו מבצעים נוצלו, מה לא נמצא${address ? ', לאיזו כתובת המשלוח' : ''} – ואת השאלות על מה שדילגת.

הרשימה:
${[...lines, ...more].join('\n')}`;
}
// כתובת המשלוח: נשמרת ברשימה המשותפת (לא בקוד – המאגר ציבורי)
const addressOf = () => (S.meta.address && S.meta.address.text) || '';
const tasteOf = (chainId) => (S.prefs['taste|' + chainId] && S.prefs['taste|' + chainId].text) || '';
function claudeBox(b, list, plan) {
  if (!plan) return '';
  const priced = new Set(b.rows.filter(r => CHAINS.some(c => r.cells[c.id])).map(r => r.item.id));
  const unpriced = list.filter(i => !priced.has(i.id));
  const extraFor = (k) => k === 0 ? [...unpriced, ...plan.missing.map(r => r.item)] : [];
  const boxes = plan.chains.map((ch, k) => {
    const taste = tasteOf(ch.id);
    const text = claudePrompt(ch, plan.parts[ch.id], extraFor(k), taste, addressOf());
    const sum = plan.parts[ch.id].reduce((s, r) => s + r.cells[ch.id].total, 0);
    return `<div class="cbox" style="--c:${ch.color}"><div class="cbox-h"><b>${ch.name}</b><span>${plan.parts[ch.id].length} מוצרים · ${money(sum)} + משלוח</span></div>
      <textarea readonly rows="6" data-prompt="${ch.id}">${esc(text)}</textarea>
      <div class="row-btns"><button class="btn primary sm" data-gemini="${ch.id}">✨ שליחה ל-Gemini</button><button class="btn sm" data-copy-prompt="${ch.id}">📋 העתקה (ל-Claude in Chrome)</button><a class="btn sm" href="${SITE[ch.id]}" target="_blank" rel="noopener">לאתר ${ch.name} ↗</a></div>
      ${taste ? `<p class="note taste">⭐ ההעדפות שלכם ב${ch.name} נשמרו, ולא צריך לסקור שוב את ההזמנות. <button class="linkish" data-taste-reset="${ch.id}">לסקור מחדש</button></p>`
        : `<details class="taste"><summary>⭐ בפעם הראשונה Claude יעבור על ההזמנות הקודמות ב${ch.name}. כשיסיים – להדביק כאן את שורת ה"העדפות" שלו</summary>
          <textarea rows="3" data-taste-input="${ch.id}" placeholder="העדפות: טופו – טופו טבעי 300 גרם, חלב – תנובה 3% קרטון…"></textarea>
          <button class="btn sm" data-taste-save="${ch.id}">שמירה</button></details>`}</div>`;
  }).join('');
  const head = plan.chains.length === 2
    ? `✂️ <b>כדאי לפצל:</b> ${plan.chains.map(c => c.name).join(' + ')} – חיסכון של כ-${money(plan.saving)} גם אחרי שני משלוחים`
    : `🛒 <b>הזמנה אחת ב${plan.chains[0].name}</b>`;
  return `<section class="claude"><h2 class="cat">🤖 מילוי הסל עם סוכן (Gemini או Claude in Chrome)</h2>
    <p>${head}</p>
    <p class="note">✨ <b>Gemini:</b> הכפתור מעתיק את ההוראה ופותח את Gemini – מדביקים, מדליקים את מצב הסוכן (Agent) ושולחים. אפשר לראות מה הוא עושה ולהשתלט (למשל כדי להתחבר לחשבון או להקליד קוד SMS). 📋 <b>Claude in Chrome:</b> מעתיקים ומדביקים בחלון של אתר הרשת. בשני המקרים הסוכן עוצר לפני התשלום.</p>
    ${addressOf() ? `<p class="note">🏠 משלוח ל: ${esc(addressOf())}</p>` : `<p class="note">🏠 כדאי להוסיף כתובת למשלוח בהגדרות, כדי ש-Claude יוודא אותה.</p>`}${boxes}</section>`;
}
// ההמלצה בלי Claude: הזולה בסל המשותף כולל משלוח, ובכמה היא זולה מהבאה אחריה
// הסבר להמלצה: כמה יעלה (מוצרים + משלוח), בכמה זה זול מהאפשרות הבאה, מה חסר ומה במבצע
function recText(b, plan) {
  const parts = [];
  const inStore = b.chains && b.chains !== CHAINS;
  const sum = plan.chains.reduce((t, ch) => t + plan.parts[ch.id].reduce((x, r) => x + r.cells[ch.id].total, 0) + (inStore ? 0 : fee(ch.id)), 0);
  parts.push(inStore ? `בערך ${money(sum)} על מה שנמצא` : `בערך ${money(sum)} כולל ${plan.chains.length === 2 ? 'שני משלוחים' : 'משלוח'}`);
  const next = plan.chains.length === 2 ? plan.singles[0] : plan.singles[1];
  if (next) { const d = next.cost - plan.cost; if (d >= 1) parts.push(`זול ב-${money(d)} מ${next.chains[0].name}`); }
  if (plan.missing.length) parts.push(plan.missing.length === 1 ? 'מוצר אחד לא נמצא שם' : `${plan.missing.length} מוצרים לא נמצאו שם`);
  const none = b.rows.filter(r => !(b.chains || CHAINS).some(c => r.cells[c.id])).length;
  if (none) parts.push(none === 1 ? 'מוצר אחד לא נמצא באף רשת' : `${none} מוצרים לא נמצאו באף רשת`);
  const promos = plan.chains.reduce((t, ch) => t + plan.parts[ch.id].filter(r => r.cells[ch.id].promo).length, 0);
  if (promos) parts.push(promos === 1 ? 'מוצר אחד במבצע' : `${promos} מוצרים במבצע`);
  return esc(parts.join(' · ')) + '.';
}
function linksTable(list) {
  return `<h2 class="cat">חיפוש ידני בכל רשת</h2><ul class="list links">${list.map(i => `<li>${tileArt(i, true)}<span class="nm">${esc(i.name)}</span><span class="lk">${CHAINS.map(c => `<a style="--c:${c.color}" href="${searchUrl(c, i)}" target="_blank" rel="noopener">${c.name}</a>`).join('')}</span></li>`).join('')}</ul>`;
}


// ---------- סניפים: השוואת מחירים בסניף עצמו (קבצי שקיפות המחירים, מתעדכנים כל בוקר) ----------
// הנתונים: data/branches/*.json, נבנים ב-GitHub Actions (tools/branch_prices.py) ומתפרסמים עם האתר
export const BRANCHES = [
  { id: 'rami-givat-shaul', name: 'רמי לוי גבעת שאול', short: 'רמי לוי ג. שאול', color: '#0a58a8' },
  { id: 'rami-talpiot', name: 'רמי לוי תלפיות', short: 'רמי לוי תלפיות', color: '#2f7fd0' },
  { id: 'shufersal-talpiot', name: 'שופרסל תלפיות', short: 'שופרסל תלפיות', color: '#d8232a' },
  { id: 'shufersal-nayot', name: 'שופרסל ניות', short: 'שופרסל ניות', color: '#a8151b' },
  { id: 'osherad-talpiot', name: 'אושר עד תלפיות', short: 'אושר עד תלפיות', color: '#1b8a4c' },
  { id: 'osherad-givat-shaul', name: 'אושר עד גבעת שאול', short: 'אושר עד ג. שאול', color: '#0f6a37' }
];
const branchOf = (id) => BRANCHES.find(b => b.id === id);
const norm = (s) => String(s || '').replace(/[״"'׳`]/g, '').replace(/[^֐-׿a-zA-Z0-9% ]/g, ' ').replace(/\s+/g, ' ').trim();
// חיפוש מוצר בקטלוג של סניף: כל מילות החיפוש בשם (או הכי הרבה שאפשר), שם שמתחיל במילה הראשונה קודם, ואז הזול
export function searchCatalog(rows, item, n = 6) {
  const qw = norm(item.q || item.name).split(' ').filter(w => w.length > 1);
  const nw = norm(item.name).split(' ').filter(w => w.length > 1);
  const words = [...new Set([...qw, ...nw])];
  if (!words.length) return [];
  const scored = [];
  for (const r of rows) {
    const nm = r._n || (r._n = ' ' + norm(r[0]) + ' ');
    let sc = 0; for (const w of words) if (nm.includes(w)) sc++;
    if (!sc) continue;
    const allQ = qw.every(w => nm.includes(w));
    scored.push({ r, sc: sc + (allQ ? 2 : 0) + (nm.startsWith(' ' + (qw[0] || nw[0]) + ' ') ? 1 : 0) });
  }
  if (!scored.length) return [];
  const top = Math.max(...scored.map(x => x.sc));
  return scored.filter(x => x.sc >= top - 0.5 && x.sc >= Math.min(2, words.length))
    .sort((a, b) => b.sc - a.sc || a.r[1] - b.r[1]).slice(0, n)
    .map(({ r }) => { const m = /^([\d.]+)\s*(.*)$/.exec(r[3] || ''); return { name: r[0], price: r[1], unit: r[2] || '', promo: r[4] || '', image: '', url: '', unitPrice: m ? { value: Number(m[1]), per: m[2] } : null }; });
}
let branchIndex = null;
async function loadBranchIndex() {
  if (branchIndex) return branchIndex;
  try { const r = await fetch('data/branches/index.json', { cache: 'no-store' }); branchIndex = r.ok ? await r.json() : { branches: [] }; }
  catch (e) { branchIndex = { branches: [] }; }
  return branchIndex;
}
let branchCmp = null;   // מצב ריצה
async function runBranchCompare() {
  const list = needed().filter(i => storeOf(i.cat) === 'super');
  if (!list.length) return;
  branchCmp = { done: 0, total: 0 }; render();
  const idx = await loadBranchIndex();
  const avail = (idx.branches || []).filter(b => branchOf(b.id));
  if (!avail.length) { branchCmp = null; render(); toast('עוד אין נתוני מחירים לסניפים. הם מתעדכנים כל בוקר'); return; }
  branchCmp.total = avail.length; render();
  const prices = {}, got = [];
  await Promise.all(avail.map(async (b) => {
    try {
      const d = await fetch(`data/branches/${b.id}.json`).then(r => r.json());
      for (const it of list) (prices[it.id] = prices[it.id] || {})[b.id] = searchCatalog(d.items || [], it);
      got.push({ id: b.id, updated: d.updated, store: d.storeName, address: d.address });
    } catch (e) { /* הסניף הזה לא נטען */ }
    branchCmp.done++; const bar = $('#progress'); if (bar) { bar.value = branchCmp.done; $('#progress-t').textContent = `${branchCmp.done}/${branchCmp.total}`; }
  }));
  S.branchCompare = { at: now(), updated: idx.updated, qty: Object.fromEntries(list.map(i => [i.id, i.qty || 1])), prices, branches: got.map(g => g.id), info: got };
  branchCmp = null; save(false); render();
}
function branchView() {
  const list = needed().filter(i => storeOf(i.cat) === 'super');
  const head = `<section class="hero"><h1>באיזה סניף הכי זול?</h1><p>${BRANCHES.map(b => b.short).join(' · ')}</p></section>`;
  if (branchCmp) return head + `<div class="wait"><b>טוען את המחירים של הסניפים…</b><div class="progress"><progress id="progress" max="${branchCmp.total || 1}" value="${branchCmp.done}"></progress><span id="progress-t">${branchCmp.done}/${branchCmp.total}</span></div></div>`;
  if (!list.length) return head + `<p class="note">קודם בוחרים מה חסר, ואז משווים כאן.</p><button class="btn primary wide" data-go="home">למסך מה חסר</button>`;
  const C = S.branchCompare;
  const btn = `<button class="btn primary wide big" data-branch-compare>🏬 ${C ? 'השוואה מחדש' : 'השוואה בין הסניפים'} ל-${list.length} מוצרים</button>`;
  if (!C) return head + btn + `<p class="note">המחירים מהקבצים שכל סניף מפרסם לפי חוק (כולל מבצעים), ומתעדכנים כל בוקר.</p>`;
  const chains = BRANCHES.filter(b => C.branches.includes(b.id));
  const b = basket(list, C, S.prefs, {}, chains);
  const plan = orderPlan(b, Object.fromEntries(chains.map(c => [c.id, 0])), { split: false });
  const stale = list.some(i => !C.prices[i.id]);
  const rec = plan ? `<div class="rec"><div class="rec-h">🏆 הכי משתלם: <b>${plan.chains[0].name}</b></div><p>${recText(b, plan)}</p>
    <div class="row-btns"><button class="btn primary" data-start-shop-at="${plan.chains[0].id}">🛒 יוצאים לקניות ב${plan.chains[0].short}</button></div></div>` : '';
  const ranked = plan ? [...plan.singles].sort((x, y) => x.cost - y.cost) : [];
  const cards = ranked.map(p => { const ch = p.chains[0]; const found = b.rows.filter(r => r.cells[ch.id]); const sum = found.reduce((t, r) => t + r.cells[ch.id].total, 0);
    return `<div class="chain${plan && ch.id === plan.chains[0].id ? ' best' : ''}" style="--c:${ch.color}"><div class="chain-h"><b>${ch.name}</b>${plan && ch.id === plan.chains[0].id ? '<span class="tag">מומלץ</span>' : ''}</div>
      <div class="sum">${money(sum)}</div><div class="sub">נמצאו ${found.length} מתוך ${b.rows.length}${found.filter(r => r.cells[ch.id].promo).length ? ` · ${found.filter(r => r.cells[ch.id].promo).length} במבצע` : ''}</div></div>`; }).join('');
  const table = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>מוצר</th>${chains.map(c => `<th style="--c:${c.color}">${c.short}</th>`).join('')}</tr></thead><tbody>
    ${b.rows.map(r => `<tr><th>${tileArt(r.item, true)}<span>${esc(r.item.name)}${qtySuffix(r.item)}</span></th>${chains.map(c => {
      const x = r.cells[c.id], res = (C.prices[r.item.id] || {})[c.id] || [];
      if (!x) return '<td class="none">לא נמצא</td>';
      return `<td class="${x.total === r.min ? 'min' : ''}"><div class="price">${money(x.total)}</div>
        ${x.unitPrice ? `<div class="pn">${money(x.unitPrice.value)} ${esc(x.unitPrice.per)}</div>` : ''}${x.promo ? `<div class="promo">🏷️ ${esc(x.promo)}</div>` : ''}
        ${res.length > 1 ? `<select data-pref="${r.item.id}|${c.id}" aria-label="מוצר אחר ב${c.name}">${res.map(o => `<option value="${esc(o.name)}"${o.name === x.name ? ' selected' : ''}>${esc(o.name)} – ${money(o.price)}</option>`).join('')}</select>` : `<div class="pn">${esc(x.name)}</div>`}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
  const upd = C.updated ? new Date(C.updated) : null;
  return head + `<p class="checked">מחירי הסניפים מ-${upd ? `${upd.getDate()}/${upd.getMonth() + 1}` : '?'} · נבדק ${ago(C.at)}${stale ? ' · <b>הרשימה השתנתה מאז</b>' : ''}</p>` + btn + rec + `<div class="chains">${cards}</div>` + table +
    `<p class="note">המחירים מקבצי שקיפות המחירים של כל סניף. מבצעי מועדון ומחירים בקופה יכולים להיות שונים. אפשר לבחור מוצר אחר בכל תא.</p>`;
}

// ---------- המסלול בסניף: סדר האזורים (נלמד מהקניות, אפשר לסדר ידנית) ----------
// אין מפות רשמיות של הסניפים. ברירת המחדל = סדר נפוץ בסופר; בכל קנייה בסניף נרשם הסדר שבו המוצרים נכנסו לסל, והמסלול מתעדכן.
const DEFAULT_ROUTE = ['veg', 'bread', 'meat', 'fridge', 'frozen', 'pantry', 'drinks', 'home', 'pharm', 'tools'];
export function routeOf(storeId) {
  const saved = storeId && S.prefs['route|' + storeId] && S.prefs['route|' + storeId].order;
  const order = (saved || DEFAULT_ROUTE).filter(c => CATS.some(x => x.id === c));
  for (const c of CATS) if (!order.includes(c.id)) order.push(c.id);
  return order;
}
// מיזוג: 60% הסדר הקיים, 40% הסדר שבו קנו הפעם
export function learnRoute(order, trail) {
  if (!trail || trail.length < 2) return order;
  const first = []; for (const c of trail) if (!first.includes(c)) first.push(c);
  const pos = (arr, c) => arr.indexOf(c) / Math.max(1, arr.length - 1);
  return [...order].map(c => ({ c, p: first.includes(c) ? 0.6 * pos(order, c) + 0.4 * pos(first, c) : pos(order, c) }))
    .sort((a, b) => a.p - b.p).map(x => x.c);
}
function routeMap(list, order) {
  const stops = order.map(c => ({ c: catOf(c), n: list.filter(i => i.cat === c && !i.got).length, all: list.filter(i => i.cat === c).length })).filter(x => x.all);
  return `<ol class="route">${stops.map((x, k) => `<li class="${x.n ? '' : 'done'}" style="--c:${x.c.color}"><b>${k + 1}</b><span>${x.c.icon}</span><small>${esc(x.c.name)}${x.n ? ` · ${x.n}` : ' ✓'}</small></li>`).join('')}</ol>`;
}
function routeEditor(storeId) {
  const order = routeOf(storeId);
  const draw = (ord) => `<h3>✏️ סדר האזורים${storeId && branchOf(storeId) ? ` ב${branchOf(storeId).name}` : ''}</h3>
    <p class="note">מהכניסה לסניף ועד הקופות. המסלול מתעדכן לבד גם לפי הסדר שבו אתם קונים.</p>
    <ul class="list compact route-edit">${ord.map((c, k) => { const x = catOf(c); return `<li data-c="${c}"><b class="rnum">${k + 1}</b><span class="nm">${x.icon} ${esc(x.name)}</span>
      <button type="button" class="icon" data-mv="-1" aria-label="למעלה"${k === 0 ? ' disabled' : ''}>↑</button><button type="button" class="icon" data-mv="1" aria-label="למטה"${k === ord.length - 1 ? ' disabled' : ''}>↓</button></li>`; }).join('')}</ul>
    <div class="row-btns"><button class="btn primary" value="ok">שמירה</button><button class="btn" value="cancel" formnovalidate>ביטול</button><button class="btn ghost" value="reset" formnovalidate>חזרה לברירת המחדל</button></div>`;
  let cur = [...order];
  const form = sheet(draw(cur), (v) => {
    if (!storeId) return;
    if (v === 'ok') { S.prefs['route|' + storeId] = { order: cur, at: now() }; save(); render(); toast('המסלול נשמר'); }
    if (v === 'reset') { S.prefs['route|' + storeId] = { order: DEFAULT_ROUTE, at: now() }; save(); render(); }
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const c = b.closest('li').dataset.c, k = cur.indexOf(c), j = k + Number(b.dataset.mv);
    if (j < 0 || j >= cur.length) return;
    [cur[k], cur[j]] = [cur[j], cur[k]];
    form.innerHTML = draw(cur);
  });
}
function chooseStore() {
  sheet(`<h3>🛒 איפה קונים?</h3><p class="note">לפי הסניף נבנה המסלול – באיזה סדר לעבור בין האזורים.</p>
    <div class="store-pick">${BRANCHES.map(b => `<button class="btn" value="${b.id}" style="--c:${b.color}">${esc(b.name)}</button>`).join('')}<button class="btn ghost" value="other">סופר אחר</button></div>
    <div class="row-btns"><button class="btn ghost" value="cancel" formnovalidate>ביטול</button></div>`,
  (v) => { if (v && v !== 'cancel') startShop(v); });
}

// ---------- זיהוי מה נקנה מצילום קבלה או מוצרים ----------
// Claude דרך השרת של "מה שנקרא" (אותו אתר, המפתח שמור שם). כשהשרת של הקניות יחובר אפשר להעביר לכאן.
const AI_SERVER = 'https://books.yuvsaadon.workers.dev';
const AI_MODEL = 'claude-opus-5';   // הדגם החזק ביותר שהשרת הזה מאפשר
const SCAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['store', 'items'],
  properties: {
    store: { type: 'string' },
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'id', 'qty', 'price'],
      properties: { text: { type: 'string' }, id: { type: 'string' }, qty: { type: 'number' }, price: { type: 'number' } } } }
  }
};
function scanButton(label, size = '', attr = 'data-scan-input') {
  return `<label class="btn ${size} scan-btn">${label}<input type="file" accept="image/*" multiple hidden ${attr}></label>`;
}
// מקטינים כל תמונה (עד 1600 פיקסלים, JPEG) כדי שהשליחה תהיה מהירה
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.82).split(',')[1];
}
export function scanPrompt(products, expect) {
  return `These photos show a supermarket receipt and/or grocery products that a family in Israel just bought (Hebrew; receipt lines are often abbreviated, e.g. "עגב שרי 250ג").
Match every purchased line or visible product to the family's product list below, by id. Use id "" when nothing in the list is really that product (do not force a match).
qty: how many units were bought (default 1). price: the line total in shekels if visible, else 0. text: the line as written (or the product's name if it's a photo of a product).
store: the store or chain name if visible, else "".
${expect.length ? `They expected to have bought: ${expect.map(id => S.items[id] && S.items[id].name).filter(Boolean).join(', ')}.\n` : ''}
Product list (id: name):
${products.map(i => `${i.id}: ${i.name}${i.q && i.q !== i.name ? ` (${i.q})` : ''}`).join('\n')}`;
}
async function runScan(files, opts) {
  if (!files || !files.length) return;
  sheet(`<h3>📷 מזהה מה נקנה…</h3><div class="dots"><i></i><i></i><i></i></div><p class="note">זה לוקח כמה שניות</p>
    <div class="row-btns"><button class="btn ghost" value="cancel">ביטול</button></div>`, (v) => { if (v === 'cancel') opts.cancelled = true; });
  let res = null, err = '';
  try {
    const images = await Promise.all(files.slice(0, 4).map(shrink));
    const products = live();
    const r = await fetch(AI_SERVER + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: 8000, output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCAN_SCHEMA } },
        messages: [{ role: 'user', content: [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: scanPrompt(products, opts.expect) }] }] }) });
    const msg = await r.json();
    if (!r.ok) throw new Error((msg.error && msg.error.type) || r.status);
    if (msg.stop_reason === 'refusal' || msg.stop_reason === 'max_tokens') throw new Error(msg.stop_reason);
    res = JSON.parse((msg.content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
  } catch (e) { err = String(e.message || e); }
  if (opts.cancelled) return;
  if (!res) { const dlg = $('#sheet'); dlg.onclose = null; if (dlg.open) dlg.close(); dlg.innerHTML = ''; toast(err === 'daily_limit' ? 'הגענו למכסת הזיהויים היומית. אפשר לסמן ידנית' : 'הזיהוי לא הצליח. אפשר לנסות שוב או לסמן ידנית'); return; }
  receiptSheet(res, opts);   // מחליף את חלון ההמתנה (בלי לסגור – אחרת אירוע הסגירה מגיע לחלון החדש)
}
// מה זוהה: מוצרים מהרשימה (מסומנים), מה שציפינו ולא נמצא (לא מסומן), ושורות שלא התאימו לאף מוצר
function receiptSheet(res, opts) {
  const found = new Map();
  for (const x of res.items || []) {
    if (!x.id || !S.items[x.id] || S.items[x.id].deleted) continue;
    const f = found.get(x.id) || { qty: 0, price: 0 };
    found.set(x.id, { qty: f.qty + (Number(x.qty) || 1), price: f.price + (Number(x.price) || 0) });
  }
  const missing = opts.expect.filter(id => !found.has(id));
  const other = (res.items || []).filter(x => !x.id || !S.items[x.id]).map(x => x.text).filter(Boolean);
  const row = (id, checked, tag) => { const i = S.items[id]; const f = found.get(id);
    return `<li><label class="check"><input type="checkbox" name="r" value="${id}"${checked ? ' checked' : ''}><span>${tileArt(i, true)}<span class="nm">${esc(i.name)}${f && f.qty > 1 ? ` ×${f.qty}` : ''}${f && f.price ? ` · ${money(f.price)}` : ''}${tag ? `<small>${tag}</small>` : ''}</span></span></label></li>`; };
  const title = opts.mode === 'order' ? 'מה הגיע במשלוח' : 'מה נקנה';
  sheet(`<h3>🧾 ${title}${res.store ? ` · ${esc(res.store)}` : ''}</h3>
    <p class="note">זה מה שזוהה. אפשר לתקן לפני האישור.</p>
    <ul class="list compact">${[...found.keys()].map(id => row(id, true, opts.expect.length && !opts.expect.includes(id) ? (S.items[id].need ? 'מהרשימה' : 'לא היה ברשימה') : '')).join('')}
      ${missing.map(id => row(id, false, opts.mode === 'order' ? 'לא זוהה – יחזור לרשימה' : 'לא זוהה בקבלה')).join('')}</ul>
    ${other.length ? `<details><summary>שורות שלא התאימו למוצר ברשימה (${other.length})</summary><p class="note">${other.map(esc).join(' · ')}</p></details>` : ''}
    <div class="row-btns"><button class="btn primary" value="ok">אישור</button><button class="btn" value="cancel">ביטול</button></div>`,
  (v, f) => {
    if (v !== 'ok') return;
    const ok = new Set([...f.querySelectorAll('input[name=r]:checked')].map(x => x.value));
    const when = opts.mode === 'order' && S.orders[opts.orderId] ? S.orders[opts.orderId].when : now();
    for (const id of ok) {
      const p = found.get(id);
      bought(id, when);
      if (p && p.price) S.items[id] = { ...S.items[id], prices: [...(S.items[id].prices || []), { v: Math.round(p.price / Math.max(1, p.qty) * 100) / 100, at: when, store: res.store || '' }].slice(-10), at: now() };
    }
    if (opts.mode === 'shop') {
      for (const id of opts.expect) if (!ok.has(id) && S.items[id]) S.items[id] = { ...S.items[id], got: false, at: now() };
      stopShop(false);
    }
    if (opts.mode === 'order') {
      const o = S.orders[opts.orderId];
      const back = opts.expect.filter(id => !ok.has(id) && S.items[id]);
      for (const id of back) S.items[id] = { ...S.items[id], ordered: '', need: true, note: [S.items[id].note, 'לא הגיע במשלוח'].filter(Boolean).join(' · '), at: now() };
      if (o) S.orders[o.id] = { ...o, status: 'done', missing: back, changes: '', at: now() };
    }
    save(); render();
    toast(ok.size === 1 ? 'מוצר אחד נרשם כנקנה' : `${ok.size} מוצרים נרשמו כנקנו`);
  });
}

// ---------- הקלטה: "חסר חלב ושתי ביצים, תוריד את הטופו, עגבניות שלוש" ----------
// זיהוי דיבור של הדפדפן (עברית) → Claude מתרגם לפעולות על הרשימה → מאשרים. בלי Claude: פענוח פשוט לפי מילים.
const VOICE_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['actions'],
  properties: { actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['op', 'id', 'name', 'qty'],
    properties: { op: { type: 'string', enum: ['need', 'remove', 'qty'] }, id: { type: 'string' }, name: { type: 'string' }, qty: { type: 'number' } } } } }
};
const HE_NUM = { 'אחד': 1, 'אחת': 1, 'שניים': 2, 'שתיים': 2, 'שני': 2, 'שתי': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4, 'חמש': 5, 'חמישה': 5, 'שש': 6, 'שישה': 6, 'שבע': 7, 'שבעה': 7, 'שמונה': 8, 'תשע': 9, 'תשעה': 9, 'עשר': 10, 'עשרה': 10, 'זוג': 2 };
const REMOVE_RE = /(תוריד|להוריד|תורידי|תמחק|למחוק|תמחקי|לא צריך|לא צריכים|יש כבר|כבר יש|קנינו|בלי)/;
// פענוח מקומי (גיבוי): פסיקים / "ו" מחברים, מספר במילים או בספרות, ומילות הורדה
export function parseVoiceLocal(text, products) {
  const out = [];
  let mode = 'need';
  // מוצרים קיימים, מהשם הארוך לקצר (כדי ש"עגבניות שרי" ייתפס לפני "עגבניות")
  const known = products.map(p => ({ p, n: norm(p.name) })).filter(x => x.n).sort((a, b) => b.n.length - a.n.length);
  for (let part of String(text).split(/[,.;\n]+|\s+וגם\s+/)) {
    part = part.trim(); if (!part) continue;
    if (REMOVE_RE.test(part)) mode = 'remove'; else if (/(חסר|צריך|תוסיף|להוסיף|תוסיפי|נגמר)/.test(part)) mode = 'need';
    let rest = ' ' + norm((' ' + part.replace(REMOVE_RE, ' ') + ' ').replace(/(?<=\s)(חסר|חסרים|חסרה|צריך|צריכים|תוסיף|תוסיפי|להוסיף|נגמר|נגמרו|את|גם|עוד|לרשימה|מהרשימה|כמות|יחידות|של)(?=\s)/g, ' ')) + ' ';
    // כמות: "שתי ביצים", "3 עגבניות", "קילו עגבניות", "חצי קילו"
    const pieces = [];
    for (const { p, n } of known) {
      const variants = [n, n.replace(/^ה/, ''), 'ה' + n, 'ו' + n, 'וה' + n];
      for (const v of variants) {
        const at = rest.indexOf(' ' + v + ' ');
        if (at < 0) continue;
        pieces.push({ at, p });
        rest = rest.slice(0, at) + ' ' + '\u0000'.repeat(v.length) + ' ' + rest.slice(at + v.length + 2);
        break;
      }
    }
    // מה שנשאר (מילים רצופות שלא מוצר קיים) = מוצר חדש
    for (const seg of rest.split(/\u0000+/)) {
      const words = seg.trim().split(' ').map(w => w.replace(/^ו(?=[\u0590-\u05FF]{2})/, '')).filter(w => w.length > 1 && !HE_NUM[w] && !/^\d+$/.test(w) && !['קילו', 'חצי', 'גרם', 'גם'].includes(w));
      if (words.length && mode !== 'remove') pieces.push({ at: rest.indexOf(seg), name: words.join(' ') });
    }
    pieces.sort((a, b) => a.at - b.at);
    // כמות לכל מוצר: המספר שנאמר ממש לפניו
    const raw = ' ' + norm(part) + ' ';
    for (const pc of pieces) {
      const nm = pc.p ? norm(pc.p.name) : pc.name;
      const idx = raw.indexOf(nm.split(' ')[0]);
      const before = idx > 0 ? raw.slice(Math.max(0, idx - 14), idx).trim().split(' ').slice(-2).join(' ') : '';
      let qty = 0;
      const d = before.match(/(\d+(?:\.\d+)?)\s*(קילו|ק"ג)?$/); if (d) qty = Number(d[1]);
      if (/חצי קילו$/.test(before)) qty = 0.5; else if (/קילו$/.test(before) && !qty) qty = 1;
      const w = (before.split(' ').pop() || '').replace(/^ו/, ''); if (!qty && HE_NUM[w]) qty = HE_NUM[w];
      if (pc.p) out.push({ op: mode === 'remove' ? 'remove' : (qty && pc.p.need ? 'qty' : 'need'), id: pc.p.id, name: pc.p.name, qty });
      else out.push({ op: 'need', id: '', name: pc.name, qty });
    }
  }
  return out;
}
async function parseVoice(text) {
  const products = live();
  try {
    const prompt = `VOICE COMMANDS for a family's Hebrew shopping list. Turn what was said into actions on the list.
IMPORTANT: speech recognition gives no punctuation – split the words into SEPARATE products (e.g. "כרוב פטריות גזר" = three products), and always prefer an existing product from the list (match spelling variants, singular/plural, with/without ה or ו) over creating a new one. Only use id "" for something that really is not in the list.
op "need": the item is missing / should be added (qty if a number was said, else 0; for products sold by weight, qty is in kg – "קילו" = 1, "חצי קילו" = 0.5). op "remove": take it off the list (said they have it, bought it, or asked to remove). op "qty": change the quantity of an item already on the list.
id: the matching product id from the list below, or "" if it is a new product (then name = the product name as said, cleaned up). name: the product's name. Never invent products that were not said. Ignore filler words.

What was said: "${text.replace(/"/g, "'")}"

Products (id: name${products.some(p => p.need) ? ' – [on list ×qty]' : ''}):
${products.map(p => `${p.id}: ${p.name}${isKg(p) ? ' (by weight, kg)' : ''}${p.need ? ` [on list ×${p.qty || 1}]` : ''}`).join('\n')}`;
    const r = await fetch(AI_SERVER + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: 'claude-sonnet-4-6', max_tokens: 2000, output_config: { format: { type: 'json_schema', schema: VOICE_SCHEMA } }, messages: [{ role: 'user', content: prompt }] }) });
    const msg = await r.json();
    if (!r.ok || msg.stop_reason === 'refusal') throw new Error('ai');
    const res = JSON.parse((msg.content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
    const acts = (res.actions || []).filter(a => a && (a.id ? S.items[a.id] && !S.items[a.id].deleted : a.name && a.op === 'need'));
    acts.ai = true;
    return acts;
  } catch (e) {
    return parseVoiceLocal(text, products);
  }
}
let recog = null;
function voiceSheet() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const form = sheet(`<h3>🎤 מה חסר?</h3>
    <p class="note">${SR ? 'מדברים, למשל: "חסר חלב ושתי ביצים, תוריד את הטופו, עגבניות שלוש".' : 'הדפדפן הזה לא תומך בהקלטה – אפשר לכתוב, למשל: "חסר חלב ושתי ביצים, תוריד את הטופו".'}</p>
    ${SR ? '<button type="button" class="mic-big" data-rec aria-label="הקלטה">🎤</button><p class="rec-state" aria-live="polite"></p>' : ''}
    <textarea name="said" rows="3" placeholder="מה שנאמר יופיע כאן (אפשר גם לכתוב או לתקן)"></textarea>
    <div class="row-btns"><button class="btn primary" value="go">המשך</button><button class="btn" value="cancel" formnovalidate>ביטול</button></div>`,
  (v, f) => { stopRec(); if (v === 'go' && f.said.value.trim()) runVoice(f.said.value.trim()); });
  if (!SR) return;
  const btn = $('[data-rec]', form), state = $('.rec-state', form);
  const start = () => {
    try {
      recog = new SR(); recog.lang = 'he-IL'; recog.continuous = true; recog.interimResults = true;
      const base = form.said.value ? form.said.value + ' ' : '';
      recog.onresult = (e) => { let t = ''; for (let k = 0; k < e.results.length; k++) t += e.results[k][0].transcript; form.said.value = base + t; };
      recog.onend = () => { btn.classList.remove('on'); state.textContent = form.said.value ? 'אפשר לתקן ולהמשיך' : ''; recog = null; };
      recog.onerror = (e) => { state.textContent = e.error === 'not-allowed' ? 'צריך לאשר גישה למיקרופון' : 'ההקלטה נעצרה'; };
      recog.start(); btn.classList.add('on'); state.textContent = 'מקשיב… (לחיצה נוספת – עצירה)';
    } catch (e) { state.textContent = 'ההקלטה לא התחילה'; }
  };
  btn.addEventListener('click', () => { if (recog) stopRec(); else start(); });
  start();
}
function stopRec() { if (recog) { try { recog.stop(); } catch (e) { /* כבר נעצר */ } } }
async function runVoice(text) {
  sheet(`<h3>🎤 מבין מה ביקשת…</h3><div class="dots"><i></i><i></i><i></i></div><p class="note">"${esc(text)}"</p>`, () => {});
  const acts = await parseVoice(text);
  if (!acts.length) { const dlg = $('#sheet'); dlg.onclose = null; dlg.close(); toast('לא הבנתי איזה מוצרים. אפשר לנסות שוב'); return; }
  const label = (a) => { const i = a.id && S.items[a.id];
    if (a.op === 'remove') return `➖ להוריד מהרשימה: <b>${esc(i ? i.name : a.name)}</b>`;
    if (a.op === 'qty') return `🔢 <b>${esc(i ? i.name : a.name)}</b>: ${i && isKg(i) ? qtyLabel(i, a.qty || 1) : 'כמות ' + (a.qty || 1)}`;
    return `➕ חסר: <b>${esc(i ? i.name : a.name)}</b>${a.qty ? qtySuffix(i || {}, a.qty) : ''}${i ? '' : ' <small>(מוצר חדש)</small>'}`; };
  sheet(`<h3>🎤 לעדכן את הרשימה?</h3><p class="note">"${esc(text)}"${acts.ai ? '' : ' · <small>(פענוח בסיסי – Claude לא היה זמין)</small>'}</p>
    <ul class="list compact">${acts.map((a, k) => `<li><label class="check"><input type="checkbox" name="a" value="${k}" checked><span><span class="nm">${label(a)}</span></span></label>
      ${!a.id && a.op === 'need' ? `<select name="kind${k}" aria-label="חד פעמי או קבוע"><option value="once">חד פעמי</option><option value="fixed">קבוע</option></select>` : ''}</li>`).join('')}</ul>
    <div class="row-btns"><button class="btn primary" value="ok">עדכון</button><button class="btn" value="again" formnovalidate>להקליט שוב</button><button class="btn ghost" value="cancel" formnovalidate>ביטול</button></div>`,
  (v, f) => {
    if (v === 'again') { voiceSheet(); return; }
    if (v !== 'ok') return;
    let n = 0;
    for (const k of [...f.querySelectorAll('input[name=a]:checked')].map(x => Number(x.value))) {
      const a = acts[k], i = a.id && S.items[a.id]; n++;
      if (a.op === 'remove' && i) S.items[i.id] = { ...i, need: false, got: false, qty: 1, at: now() };
      else if (i) S.items[i.id] = { ...i, need: true, qty: clampQty(i, a.qty || (a.op === 'qty' ? 1 : i.qty || 1)), snooze: 0, by: i.need ? i.by : me(), at: now() };
      else if (a.name) {
        const nid = 'u' + now().toString(36) + Math.random().toString(36).slice(2, 5);
        S.items[nid] = { id: nid, name: a.name, kind: (f['kind' + k] && f['kind' + k].value) || 'once', cat: 'pantry', emoji: guessEmoji(a.name), q: '', note: '', count: 0, need: true, qty: Math.max(1, a.qty || 1), got: false, hist: [], by: me(), at: now() };
      }
    }
    save(); render(); toast(n === 1 ? 'עודכן מוצר אחד' : `עודכנו ${n} מוצרים`);
  });
}

// ---------- כניסה: משתמשים בלי סיסמה ----------
async function fetchUsers() {
  for (let k = 0; k < 2; k++) {
    try { const r = await fetch(SERVER + '/users', { signal: AbortSignal.timeout(6000) }); if (r.ok) return (await r.json()).users || []; } catch (e) { /* לא עונה */ }
    if (!(await findServer())) break;
  }
  return null;
}
function enterAs(u, isNew) {
  try { localStorage.setItem('shop-user', JSON.stringify({ id: u.id, name: u.name })); if (isNew) localStorage.setItem('shop-onboard', u.id); } catch (e) { /* חסום */ }
  location.reload();
}
async function loginView() {
  document.body.dataset.view = 'login';
  const main = $('main');
  const draw = (users) => {
    main.innerHTML = `<section class="hero login"><img src="icon.svg" alt="" class="login-logo"><h1>קניות בבית</h1><p>מי נכנס? אין סיסמה – ובפעם הבאה המכשיר כבר יזכור אותך.</p></section>
      ${users && users.length ? `<div class="card"><h3>משתמשים קיימים</h3><div class="user-list">${users.map(u => `<button class="btn user-btn" data-login="${esc(u.id)}" data-name="${esc(u.name)}">👤 ${esc(u.name)}</button>`).join('')}</div></div>` : ''}
      <div class="card"><h3>משתמש חדש</h3>
        <label class="field">השם (של הבית או שלך)<input id="new-user" placeholder="למשל: משפחת כהן" autocomplete="off" maxlength="40"></label>
        <button class="btn primary wide" data-new-user>כניסה</button>
        <p class="note">אחרי הכניסה אפשר להעלות את צ'אט הקניות מהווטסאפ, והאפליקציה תבנה ממנו את הרשימה הקבועה שלך.</p></div>
      ${users === null ? '<p class="note">אין חיבור לשרת כרגע – משתמש חדש יישמר בטלפון ויסתנכרן כשהחיבור יחזור.</p>' : ''}`;
  };
  draw([]);
  draw(await fetchUsers());
  main.onclick = async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.login) enterAs({ id: t.dataset.login, name: t.dataset.name }, false);
    if ('newUser' in t.dataset) {
      const name = $('#new-user').value.trim();
      if (!name) { $('#new-user').focus(); return; }
      t.disabled = true;
      try {
        const r = await fetch(SERVER + '/users', { method: 'POST', body: JSON.stringify({ name }) });
        const d = await r.json();
        if (!r.ok || !d.id) throw new Error('x');
        enterAs(d, !d.existing);
      } catch (err) { enterAs({ id: 'l' + Math.random().toString(36).slice(2, 10), name }, true); }
    }
  };
  $('main').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'new-user') $('[data-new-user]').click(); });
}
function switchUser() {
  if (!confirm('לצאת מהמשתמש הזה? הרשימה נשמרת, ואפשר לחזור אליה מהמסך הראשון.')) return;
  try { localStorage.removeItem('shop-user'); } catch (e) { /* חסום */ }
  location.reload();
}

// ---------- בניית הרשימה מצ'אט הווטסאפ ----------
// ייצוא צ'אט (בלי מדיה) נותן קובץ txt, או zip שיש בו txt (באייפון). קוראים את השורות, סופרים כל שורה פעם אחת ביום,
// Claude מאחד כתיבים שונים ("תפוא" = "תפוחי אדמה") ומסנן מה שלא מוצר, ונשארים מוצרים שהופיעו ב-3 ימים לפחות.
const WA_LINE = /^\[?(\d{1,2})[./](\d{1,2})[./](\d{2,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?\]?\s*(?:-\s*)?([^:]{1,40}):\s?(.*)$/;
export function parseWhatsApp(text) {
  const days = new Map();   // שורה → קבוצת ימים
  let day = null;
  const skip = /(<המדיה לא נכללה>|<Media omitted>|ההודעה הזו נמחקה|מחקת את ההודעה|This message was deleted|image omitted|‎)/;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/[‎‏‪-‮]/g, '');
    const m = line.match(WA_LINE);
    let msg;
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; day = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; msg = m[5]; }
    else if (/^\[?\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(line)) continue;   // הודעת מערכת
    else msg = line;
    if (!day || !msg || skip.test(msg)) continue;
    const t = msg.replace(/[*_~]/g, '').replace(/^[\s\-–•·:]+|[\s?!.,:]+$/g, '').trim();
    if (t.length < 2 || t.length > 40 || t.split(/\s+/).length > 6 || !/[֐-׿a-zA-Z]/.test(t)) continue;
    if (!days.has(t)) days.set(t, new Set());
    days.get(t).add(day);
  }
  return days;
}
// zip של ייצוא מהאייפון: מוצאים את קובץ ה-txt ופותחים אותו (deflate) עם DecompressionStream של הדפדפן
async function unzipText(buf) {
  const v = new DataView(buf);
  for (let i = 0; i + 30 < buf.byteLength;) {
    if (v.getUint32(i, true) !== 0x04034b50) break;
    const method = v.getUint16(i + 8, true), size = v.getUint32(i + 18, true), nl = v.getUint16(i + 26, true), xl = v.getUint16(i + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, i + 30, nl));
    const start = i + 30 + nl + xl, data = new Uint8Array(buf, start, size);
    if (/\.txt$/i.test(name)) {
      if (method === 0) return new TextDecoder().decode(data);
      const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return new TextDecoder().decode(out);
    }
    i = start + size;
  }
  throw new Error('no txt in zip');
}
export async function readChatFile(file) {
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, 2);
  return head[0] === 0x50 && head[1] === 0x4b ? unzipText(buf) : new TextDecoder().decode(buf);
}
const CHAT_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['products'],
  properties: { products: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'cat', 'emoji', 'q', 'variants'],
    properties: { name: { type: 'string' }, cat: { type: 'string', enum: CATS.map(c => c.id) }, emoji: { type: 'string' }, q: { type: 'string' }, variants: { type: 'array', items: { type: 'string' } } } } } }
};
async function analyzeChat(text) {
  const days = parseWhatsApp(text);
  const lines = [...days.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 600);
  if (!lines.length) throw new Error('empty');
  let products = null;
  try {
    const prompt = `These are short lines from a family's WhatsApp shopping group in Israel (Hebrew), each with the number of different days it was written.
Group the lines that mean the same grocery, household or pharmacy product (spelling variants and typos, singular/plural, with or without a quantity or brand, e.g. "תפוא" = "תפוחי אדמה", "בזילוקום" = "בזיליקום").
Leave out lines that are not products to buy: conversation, questions, plans, travel packing, clothes and gadgets that are not regular shopping.
For each product: name – a clear, short Hebrew name; cat – one of: ${CATS.map(c => `${c.id} (${c.name})`).join(', ')}; emoji – one fitting emoji; q – a good search term for supermarket websites; variants – the exact lines from the list that belong to it (copy them exactly).
Only include products that appear in the list. Do not invent.

Lines (days × line):
${lines.map(([t, d]) => `${d.size} × ${t}`).join('\n')}`;
    const r = await fetch(AI_SERVER + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: AI_MODEL, max_tokens: 16000, output_config: { effort: 'medium', format: { type: 'json_schema', schema: CHAT_SCHEMA } }, messages: [{ role: 'user', content: prompt }] }) });
    const msg = await r.json();
    if (!r.ok || msg.stop_reason === 'refusal' || msg.stop_reason === 'max_tokens') throw new Error('ai');
    products = JSON.parse((msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('')).products || [];
  } catch (e) { products = null; }
  // בלי Claude: כל שורה שחוזרת על עצמה היא מוצר
  if (!products) products = lines.filter(([, d]) => d.size >= 3).map(([t]) => ({ name: t, cat: 'pantry', emoji: guessEmoji(t), q: t, variants: [t] }));
  // את הספירה עושים כאן, לפי הימים של השורות עצמן (לא סומכים על מספר שהמודל כתב)
  return products.map(p => {
    const set = new Set();
    for (const v of p.variants || []) for (const d of days.get(v) || []) set.add(d);
    return { name: String(p.name).trim().slice(0, 40), cat: CATS.some(c => c.id === p.cat) ? p.cat : 'pantry', emoji: String(p.emoji || '').slice(0, 4) || guessEmoji(p.name), q: String(p.q || p.name).slice(0, 50), count: set.size, days: [...set].sort() };
  }).filter(p => p.name && p.count >= 3).sort((a, b) => b.count - a.count);
}
async function chatUpload(file) {
  sheet(`<h3>💬 מנתח את הצ'אט…</h3><div class="dots"><i></i><i></i><i></i></div><p class="note">Claude מאחד כתיבים שונים ומסנן מה שלא מוצר. זה יכול לקחת חצי דקה.</p>`, () => {});
  let found;
  try { found = await analyzeChat(await readChatFile(file)); }
  catch (e) { const dlg = $('#sheet'); dlg.onclose = null; dlg.close(); toast('לא הצלחתי לקרוא את הקובץ. צריך את קובץ הייצוא של הצ\'אט (txt או zip)'); return; }
  if (!found.length) { const dlg = $('#sheet'); dlg.onclose = null; dlg.close(); toast('לא נמצאו מוצרים שחוזרים 3 פעמים לפחות'); return; }
  const defaults = !(S.meta.catalog && S.meta.catalog.src === 'chat');
  sheet(`<h3>💬 נמצאו ${found.length} מוצרים</h3><p class="note">מוצרים שהופיעו בצ'אט ב-3 ימים שונים לפחות. אפשר להוריד סימון ממה שלא מתאים.</p>
    <ul class="list compact">${found.map((p, k) => `<li><label class="check"><input type="checkbox" name="p" value="${k}" checked><span>${tileArt({ emoji: p.emoji, cat: p.cat }, true)}<span class="nm">${esc(p.name)}<small>${esc(catOf(p.cat).name)} · ${p.count} פעמים</small></span></span></label></li>`).join('')}</ul>
    ${defaults ? '<label class="check"><input type="checkbox" name="replace" checked><span>להחליף את רשימת ברירת המחדל ברשימה הזו</span></label>' : ''}
    <div class="row-btns"><button class="btn primary" value="ok">שמירה</button><button class="btn" value="cancel" formnovalidate>ביטול</button></div>`,
  (v, f) => {
    if (v !== 'ok') return;
    const chosen = [...f.querySelectorAll('input[name=p]:checked')].map(x => found[Number(x.value)]);
    const replace = f.replace && f.replace.checked;
    const byName = new Map(live().map(i => [norm(i.name), i]));
    const keep = new Set();
    for (const p of chosen) {
      const hist = p.days.map(d => new Date(d + 'T12:00:00').getTime());
      const ex = byName.get(norm(p.name));
      if (ex) { S.items[ex.id] = { ...ex, hist: [...new Set([...(ex.hist || []), ...hist])].sort((a, b) => a - b).slice(-30), count: Math.max(ex.count || 0, p.count), at: now() }; keep.add(ex.id); continue; }
      const id = 'c' + Math.abs([...p.name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)).toString(36);
      S.items[id] = { id, name: p.name, cat: p.cat, emoji: p.emoji, q: p.q, count: p.count, kind: 'fixed', need: false, qty: 1, got: false, hist, at: now() };
      keep.add(id);
    }
    if (replace) for (const i of live()) if (!keep.has(i.id) && !i.need && PRODUCTS.some(p => p.id === i.id)) S.items[i.id] = { ...i, deleted: true, at: now() };
    S.meta.catalog = { src: replace || !defaults ? 'chat' : 'default', at: now() };
    try { localStorage.removeItem('shop-onboard'); } catch (e) { /* חסום */ }
    save(); view = 'home'; render(); toast(`נשמרו ${chosen.length} מוצרים מהצ'אט`);
  });
}
const chatHowTo = `<details class="howto"><summary>איך מייצאים צ'אט מהווטסאפ?</summary><ol>
  <li>פותחים בווטסאפ את קבוצת הקניות (או הצ'אט שבו כותבים מה לקנות).</li>
  <li>באנדרואיד: ⋮ ← עוד ← ייצוא צ'אט. באייפון: לוחצים על שם הקבוצה ← ייצוא צ'אט.</li>
  <li>בוחרים "ללא מדיה", ושומרים את הקובץ בטלפון (או שולחים לעצמכם).</li>
  <li>חוזרים לכאן ובוחרים את הקובץ (txt או zip).</li></ol></details>`;
function chatButton(label) { return `<label class="btn primary chat-btn">${label}<input type="file" accept=".txt,.zip,text/plain,application/zip" hidden data-chat-file></label>`; }
function onboardSheet() {
  sheet(`<h3>👋 ברוכים הבאים${USER ? `, ${esc(USER.name)}` : ''}!</h3>
    <p>אפשר לבנות את הרשימה הקבועה שלכם מצ'אט הקניות בווטסאפ: מעלים את הקובץ, ו-Claude מוצא את המוצרים שאתם קונים שוב ושוב (לפחות 3 פעמים) – וגם כל כמה זמן.</p>
    ${chatHowTo}${chatButton('💬 העלאת צ\'אט מהווטסאפ')}
    <p class="note">אפשר לעשות את זה גם אחר כך, מההגדרות. בינתיים מתחילים עם רשימת מוצרים נפוצים.</p>
    <div class="row-btns"><button class="btn" value="skip">דילוג – להתחיל עם הרשימה המוכנה</button></div>`,
  (v, f) => { if (v === 'skip') { try { localStorage.removeItem('shop-onboard'); } catch (e) { /* חסום */ } } });
  const inp = $('#sheet input[data-chat-file]');
  inp.addEventListener('change', () => { if (inp.files[0]) { const file = inp.files[0]; const dlg = $('#sheet'); dlg.onclose = null; chatUpload(file); } });
}

// ---------- הגדרות ----------
function settingsView() {
  const removed = Object.values(S.items).filter(i => i.deleted && i.kind !== 'once');
  const install = standalone() ? '<p>✓ האפליקציה מותקנת במכשיר הזה.</p>'
    : installEvt ? '<button class="btn primary" data-install>התקנה בטלפון</button>'
    : isIOS() ? '<p>באייפון: לוחצים על כפתור השיתוף <b>⎋</b> בספארי ← <b>הוספה למסך הבית</b>.</p>'
    : '<p>בכרום: תפריט ⋮ ← <b>התקנת אפליקציה</b> (או "הוספה למסך הבית").</p>';
  const done = Object.values(S.orders).filter(o => o.status === 'done').sort((a, b) => b.when - a.when).slice(0, 5);
  return `<section class="hero"><h1>הגדרות</h1><p>רשימה אחת לכל הבית – כל שינוי מופיע בכל המכשירים</p></section>
    <div class="card"><h3>👤 המשתמש: ${esc(USER ? USER.name : '')}</h3>
      <p class="note">כל משתמש מקבל רשימה משלו. מי שנכנס עם אותו משתמש בטלפון אחר רואה את אותה רשימה.</p>
      <div class="row-btns"><button class="btn" data-rename-user>שינוי שם</button><button class="btn ghost" data-switch-user>החלפת משתמש</button></div></div>
    <div class="card"><h3>💬 רשימה מהצ'אט בווטסאפ</h3>
      <p>מעלים את צ'אט הקניות, ו-Claude בונה ממנו את המוצרים הקבועים (מה שהופיע לפחות 3 פעמים) וגם את הקצב של כל מוצר.</p>
      ${chatHowTo}${chatButton('💬 העלאת צ\'אט')}</div>
    <div class="card"><h3>🙋 מי משתמש בטלפון הזה?</h3>
      <label class="field inline">השם שלי<span class="row"><input id="me" value="${esc(me())}" placeholder="למשל: יעל" autocomplete="off"></span></label>
      <p class="note">השם מופיע ליד מוצרים שהוספת, וכשאת/ה בקניות.</p></div>
    <div class="card"><h3>🏠 כתובת למשלוח</h3>
      <label class="field">הכתובת (נכנסת להוראה ל-Claude, ומשותפת לכל הבית)<input id="addr" value="${esc(addressOf())}" placeholder="רחוב, מספר, כניסה, דירה, עיר" autocomplete="street-address"></label></div>
    <div class="card"><h3>📲 התקנה בטלפון</h3>${install}
      <p>כדי שעוד מכשיר יראה את אותה רשימה, פשוט פותחים בו את הכתובת הזו:</p>
      <div class="code">${esc(location.origin + location.pathname)}</div>
      <div class="row-btns"><button class="btn" data-sharelink>שליחת הקישור בווטסאפ</button></div>
      <p class="status">סנכרון: <span id="sync-t">${{ ok: 'מחובר ✓', off: 'אין חיבור לשרת', idle: 'בודק…' }[syncState]}</span></p>
    </div>
    <div class="card"><h3>🚚 דמי משלוח משוערים</h3>
      ${CHAINS.map(c => `<label class="field inline">${c.name}<span class="row">₪<input type="number" min="0" step="0.1" inputmode="decimal" data-fee="${c.id}" value="${fee(c.id)}"></span></label>`).join('')}
    </div>
    ${done.length ? `<div class="card"><h3>📦 משלוחים אחרונים</h3><ul class="plain">${done.map(o => `<li><b>${esc(o.chainName)}</b> · ${whenText(o.when)}${o.missing && o.missing.length ? ` · <span class="warn-t">לא הגיעו: ${o.missing.map(x => esc(S.items[x] ? S.items[x].name : '')).join(', ')}</span>` : ' · הכול הגיע'}${o.changes ? ` · ${esc(o.changes)}` : ''}</li>`).join('')}</ul></div>` : ''}
    <div class="card"><h3>🖼️ תמונות</h3><p>תמונות המוצרים נלקחות מאתרי הרשתות כשמחפשים מחירים.</p>
      <button class="btn ghost" data-noimgs>חזרה לאיורים</button></div>
    <div class="card"><h3>🧺 מוצרים קבועים</h3><ul class="list compact">${live().filter(i => i.kind !== 'once').sort((a, b) => a.name.localeCompare(b.name, 'he')).map(i => { const c = cycleOf(i.hist, i.snooze); return `<li>${tileArt(i, true)}<span class="nm">${esc(i.name)}${c ? `<small>בערך כל ${c.every} ימים</small>` : ''}</span><button class="icon" data-edit="${i.id}" aria-label="עריכה">✎</button></li>`; }).join('')}</ul>
      <button class="btn wide" data-add="">מוצר חדש</button>
      ${removed.length ? `<details><summary>מוצרים שנמחקו (${removed.length})</summary><ul class="list compact">${removed.map(i => `<li>${tileArt(i, true)}<span class="nm">${esc(i.name)}</span><button class="btn" data-restore="${i.id}">החזרה</button></li>`).join('')}</ul></details>` : ''}
    </div>
    <p class="note">הרשימה ההתחלתית: ${PRODUCTS.length} מוצרים שהופיעו לפחות 3 פעמים בקבוצה "קניות מקסימות", וממנה גם הקצב ההתחלתי של כל מוצר.</p>`;
}

// ---------- עריכה / הוספה ----------
function guessEmoji(name) { const h = EMOJI_HINTS.find(([re]) => re.test(name)); return h ? h[1] : ''; }
function openEditor(id, name = '') {
  const isNew = id === 'new';
  const it = isNew ? { id: 'new', name, cat: 'pantry', emoji: guessEmoji(name), q: '', note: '', kind: '' } : S.items[id];
  const c = !isNew && cycleOf(it.hist, it.snooze);
  const dlg = $('#editor');
  dlg.innerHTML = `<form method="dialog" class="sheet">
    <h3>${isNew ? 'מוצר חדש' : 'עריכת מוצר'}</h3>
    <label class="field">שם<input name="name" required value="${esc(it.name)}" autocomplete="off"></label>
    <fieldset class="seg"><legend>זה מוצר…</legend>
      <label><input type="radio" name="kind" value="once" required${it.kind === 'once' ? ' checked' : ''}><span>חד פעמי<small>יורד אחרי שקונים</small></span></label>
      <label><input type="radio" name="kind" value="fixed" required${it.kind === 'fixed' || (!isNew && !it.kind) ? ' checked' : ''}><span>קבוע<small>נשאר במסך "מה חסר"</small></span></label>
    </fieldset>
    <fieldset class="seg"><legend>קונים…</legend>
      <label><input type="radio" name="unit" value="unit"${isKg(it) ? '' : ' checked'}><span>ביחידות<small>אריזות / יחידות</small></span></label>
      <label><input type="radio" name="unit" value="kg"${isKg(it) ? ' checked' : ''}><span>במשקל<small>ק״ג</small></span></label>
    </fieldset>
    <label class="field">קטגוריה<select name="cat">${CATS.map(c => `<option value="${c.id}"${c.id === it.cat ? ' selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select></label>
    <label class="field">סמל (אימוג'י)<input name="emoji" value="${esc(it.emoji || '')}" maxlength="4" placeholder="${catOf(it.cat).icon}"></label>
    <label class="field">מה לחפש באתרי הרשתות<input name="q" value="${esc(it.q || '')}" placeholder="${esc(it.name || 'למשל: חלב 3% 1 ליטר')}"></label>
    <label class="field">הערה<input name="note" value="${esc(it.note || '')}" placeholder="למשל: בלי גלעין, 1 ק״ג"></label>
    ${c ? `<p class="note">⏳ נקנה בערך כל ${c.every} ימים · לאחרונה לפני ${c.since} ימים</p>` : ''}
    ${!isNew && it.prices && it.prices.length ? `<p class="note">🧾 ${it.prices.slice(-3).reverse().map(p => `${money(p.v)}${p.store ? ' ב' + esc(p.store) : ''} (${ago(p.at)})`).join(' · ')}</p>` : ''}
    <div class="row-btns"><button class="btn primary" value="save">שמירה</button><button class="btn" value="cancel" formnovalidate>ביטול</button>${!isNew ? '<button class="btn danger" value="delete" formnovalidate>מחיקה</button>' : ''}</div>
  </form>`;
  const form = $('form', dlg);
  form.name.addEventListener('input', () => { if (!form.emoji.value) form.emoji.placeholder = guessEmoji(form.name.value) || catOf(form.cat.value).icon; });
  dlg.onclose = () => {
    const v = dlg.returnValue;
    if (v === 'delete') { touch(id, { deleted: true, need: false }); toast('נמחק. אפשר להחזיר מההגדרות'); return; }
    if (v !== 'save') return;
    const nm = form.name.value.trim(); if (!nm) return;
    const data = { name: nm, kind: form.kind.value || 'fixed', unit: form.unit.value || 'unit', cat: form.cat.value, emoji: form.emoji.value.trim() || guessEmoji(nm), q: form.q.value.trim(), note: form.note.value.trim() };
    if (isNew) {
      const nid = 'u' + now().toString(36) + Math.random().toString(36).slice(2, 5);
      S.items[nid] = { id: nid, ...data, count: 0, need: true, qty: 1, got: false, hist: [], by: me(), at: now() };
      filter = ''; save(); render(); toast(`"${nm}" נוסף לרשימה${data.kind === 'once' ? ' (חד פעמי)' : ''}`, { label: 'עריכה', fn: () => openEditor(nid) });
    } else touch(id, data);
  };
  dlg.returnValue = '';
  if (!dlg.open) dlg.showModal();
  form.name.focus();
}

let toastTimer;
// action: { label, fn } – כפתור בתוך ההודעה (למשל "עריכה" מיד אחרי הוספה)
function toast(t, action) {
  const el = $('#toast');
  el.textContent = t;
  if (action) { const b = document.createElement('button'); b.className = 'toast-act'; b.textContent = action.label; b.onclick = () => { el.hidden = true; action.fn(); }; el.append(' ', b); }
  el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, action ? 5000 : 3200);
}

function shareText() {
  const groups = CATS.map(c => ({ c, list: needed().filter(i => i.cat === c.id) })).filter(g => g.list.length);
  return 'רשימת קניות 🛒\n' + groups.map(g => `\n${g.c.icon} ${g.c.name}\n` + g.list.map(i => `• ${i.name}${qtySuffix(i)}${i.note ? ' (' + i.note + ')' : ''}`).join('\n')).join('\n');
}
async function share(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
async function install() {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r && r.outcome === 'accepted') toast('האפליקציה הותקנה 🎉'); render(); }
  else { view = 'settings'; S.view = view; save(false); render(); }
}
function setNeed(id, on) {
  const i = S.items[id];
  touch(id, { need: on, got: false, qty: on ? (i.qty || 1) : 1, by: on ? me() : i.by, snooze: 0 });
}

// ---------- אירועים ----------
// לחיצה ארוכה (או קליק ימני) על מוצר – עריכה: שם, קטגוריה, חד פעמי/קבוע וכו'
let pressTimer = null, pressStart = null, suppressClick = false;
const pressTarget = (e) => e.target.closest && e.target.closest('[data-toggle], [data-cart]');
document.addEventListener('pointerdown', (e) => {
  const t = pressTarget(e); if (!t) return;
  pressStart = { x: e.clientX, y: e.clientY };
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { suppressClick = true; if (navigator.vibrate) navigator.vibrate(20); openEditor(t.dataset.toggle || t.dataset.cart); }, 550);
});
const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
document.addEventListener('pointerup', cancelPress);
document.addEventListener('pointercancel', cancelPress);
document.addEventListener('pointermove', (e) => { if (pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) cancelPress(); });
document.addEventListener('contextmenu', (e) => { const t = pressTarget(e); if (!t) return; e.preventDefault(); cancelPress(); openEditor(t.dataset.toggle || t.dataset.cart); });
document.addEventListener('click', (e) => {
  if (suppressClick) { suppressClick = false; if (pressTarget(e)) { e.preventDefault(); return; } }
  const t = e.target.closest('button');
  if (!t || t.closest('dialog')) return;
  const d = t.dataset;
  if (d.v || d.go) { view = d.v || d.go; S.view = view; save(false); render(); scrollTo(0, 0); }
  else if (d.toggle) {
    const i = S.items[d.toggle];
    if (isOrdered(i)) { toast(`"${i.name}" כבר בדרך במשלוח`); return; }
    setNeed(d.toggle, !i.need); if (navigator.vibrate) navigator.vibrate(10);
  }
  else if (d.cat !== undefined && t.classList.contains('chip')) { catFilter = d.cat; render(); }
  else if (d.add !== undefined) openEditor('new', d.add);
  else if (d.edit) openEditor(d.edit);
  else if (d.qty) { const i = S.items[d.qty]; touch(d.qty, { qty: clampQty(i, (i.qty || 1) + Number(d.d) * (isKg(i) ? 0.5 : 1)) }); }
  else if (d.cart) {
    const i = S.items[d.cart];
    if (!i.got) { S.trail = S.trail || []; if (S.trail[S.trail.length - 1] !== i.cat) S.trail.push(i.cat); }
    touch(d.cart, { got: !i.got }); if (navigator.vibrate) navigator.vibrate(10);
  }
  else if ('voice' in d) voiceSheet();
  else if ('switchUser' in d) switchUser();
  else if ('renameUser' in d) {
    const name = (prompt('השם החדש:', USER.name) || '').trim(); if (!name) return;
    fetch(SERVER + '/users', { method: 'POST', body: JSON.stringify({ id: USER.id, name }) }).catch(() => {});
    USER.name = name; try { localStorage.setItem('shop-user', JSON.stringify(USER)); } catch (e) { /* חסום */ } render();
  }
  else if ('startShop' in d) startShop();
  else if (d.startShopAt) startShop(d.startShopAt);
  else if (d.routeEdit) routeEditor(d.routeEdit);
  else if (d.cmpMode) { S.cmpMode = d.cmpMode; save(false); render(); }
  else if ('branchCompare' in d) runBranchCompare();
  else if ('stopShop' in d) stopShop();
  else if ('checkout' in d) checkout();
  else if ('startDelivery' in d) startDelivery();
  else if (d.verify) verifyOrder(d.verify);
  else if (d.remind) reminderSheet(d.remind);
  else if (d.cancelOrder) cancelOrder(d.cancelOrder);
  else if (d.soonAdd) setNeed(d.soonAdd, true);
  else if (d.snooze) { touch(d.snooze, { snooze: now() }); toast('נרשם. נזכיר שוב בסבב הבא'); }
  else if ('addsoon' in d) { for (const { i } of runningOut()) S.items[i.id] = { ...i, need: true, by: me(), snooze: 0, at: now() }; save(); render(); toast('נוסף לרשימה'); }
  else if ('clear' in d) { if (confirm('לנקות את כל הרשימה?')) { for (const i of needed()) S.items[i.id] = { ...i, need: false, got: false, qty: 1, at: now() }; save(); render(); } }
  else if ('share' in d) share(shareText());
  else if ('compare' in d) runCompare();
  else if (d.tasteSave) {
    const v = $(`textarea[data-taste-input="${d.tasteSave}"]`).value.replace(/^\s*העדפות\s*:\s*/, '').trim();
    if (!v) { toast('צריך להדביק את שורת ההעדפות'); return; }
    S.prefs['taste|' + d.tasteSave] = { text: v.slice(0, 1500), at: now() }; save(); render(); toast('נשמר – בפעם הבאה בלי לסקור שוב');
  }
  else if (d.tasteReset) { S.prefs['taste|' + d.tasteReset] = { text: '', at: now() }; save(); render(); }
  else if (d.gemini) {
    // העתקה סינכרונית (לפני שהלשונית החדשה לוקחת את הפוקוס), ואז פתיחת Gemini – באנדרואיד נפתחת האפליקציה
    const ta = $(`textarea[data-prompt="${d.gemini}"]`);
    ta.select(); try { document.execCommand('copy'); } catch (e) { /* ננסה גם את ה-API */ }
    if (navigator.clipboard) navigator.clipboard.writeText(ta.value).catch(() => {});
    // ?q= – אם Gemini תומך בזה, ההוראה כבר תופיע בתיבה; אם לא, היא בלוח ומדביקים
    window.open('https://gemini.google.com/app?q=' + encodeURIComponent(ta.value.slice(0, 3500)), '_blank', 'noopener');
    toast('ההוראה הועתקה – להדביק ב-Gemini ולהדליק את מצב הסוכן');
  }
  else if (d.copyPrompt) {
    const ta = $(`textarea[data-prompt="${d.copyPrompt}"]`);
    const done = () => { toast('הועתק – להדביק ב-Claude in Chrome'); t.textContent = '✓ הועתק'; };
    if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
    else { ta.select(); document.execCommand('copy'); done(); }
  }
  else if ('sharelink' in d) share('הרשימה המשותפת שלנו לקניות 🛒\n' + location.origin + location.pathname);
  else if (d.restore) touch(d.restore, { deleted: false });
  else if ('noimgs' in d) { for (const i of live()) if (i.img) S.items[i.id] = { ...i, img: '', at: now() }; save(); render(); }
  else if ('install' in d) install();
  else if ('installX' in d) { store.set('shop-install-dismissed', true); render(); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { filter = e.target.value; const pos = e.target.selectionStart; render(); const s = $('#q'); s.focus(); s.setSelectionRange(pos, pos); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.closest('dialog')) return;
  if (t.matches('[data-chat-file]') && t.files.length) { chatUpload(t.files[0]); t.value = ''; return; }
  if (t.matches('[data-scan-free]') && t.files.length) { runScan([...t.files], { mode: 'free', expect: [] }); t.value = ''; return; }
  if (t.dataset.pref) { S.prefs[t.dataset.pref] = { name: t.value, at: now() }; save(); render(); }
  else if (t.dataset.fee) { const n = Number(t.value); S.fees[t.dataset.fee] = { value: Number.isFinite(n) && n >= 0 ? n : DEFAULT_FEE, at: now() }; save(); }
  else if (t.id === 'addr') { S.meta.address = { text: t.value.trim().slice(0, 200), at: now() }; save(); toast('הכתובת נשמרה'); }
  else if (t.id === 'me') { store.set('shop-me', t.value.trim()); toast('נשמר'); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'q' && filter.trim()) {
    const f = filter.trim(), hit = live().find(i => i.name === f);
    if (hit) { filter = ''; setNeed(hit.id, true); toast(`"${f}" ברשימה`); } else openEditor('new', f);
  }
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (view === 'home' || view === 'settings') render(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sync(); checkReminders(); } });
let lastRemindRender = 0;
setInterval(() => {
  if (!USER) return;
  if (!document.hidden && !syncing) sync();
  checkReminders();
  // כשמגיע זמן הבדיקה של משלוח, הבאנר מופיע בלי לרענן
  const due = pendingOrders().filter(o => now() >= remindAt(o)).length;
  if (due !== lastRemindRender && !document.querySelector('dialog[open]') && document.activeElement?.id !== 'q') { lastRemindRender = due; render(); }
}, POLL_MS);

lastRemindRender = pendingOrders().filter(o => now() >= remindAt(o)).length;
if (!USER) loginView(); else {
render();
// קישור חד-פעמי להגדרת כתובת המשלוח (?addr=...), כדי שהכתובת לא תישב בקוד הציבורי
if (cleanedAtLoad) dirty = true;   // לשלוח את הניקוי לשרת בסנכרון הראשון
{ const ad = new URLSearchParams(location.search).get('addr');
  if (ad) { S.meta.address = { text: ad.trim().slice(0, 200), at: now() }; save(); history.replaceState(null, '', location.pathname); toast('כתובת המשלוח נשמרה'); } }
sync().then(() => {
  // קישור מהתזכורת ביומן: ?verify=<משלוח>
  const v = new URLSearchParams(location.search).get('verify');
  if (v) { history.replaceState(null, '', location.pathname); view = 'list'; render(); verifyOrder(v); }
});
checkReminders();
// משתמש חדש: הצעה לבנות את הרשימה מהצ'אט של הווטסאפ
try { if (localStorage.getItem('shop-onboard') === USER.id) onboardSheet(); } catch (e) { /* חסום */ }
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
