/* Lock-In — group habit tracker (installable PWA).
   Two modes:
   - Local: no Supabase details in config.js → everything is stored on this device.
   - Sync:  Supabase details present → sign in with an emailed code, groups and posts are shared live. */
'use strict';

// ---------------------------------------------------------------- utilities
const DAY = 864e5;
const $ = (sel, root = document) => root.querySelector(sel);
const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = (name) => {
  const parts = (name || '?').trim().split(/\s+/);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
};
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const startOfWeek = (t) => { const d = startOfDay(t); return addDays(d, -((new Date(d).getDay() + 6) % 7)); };
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const newCode = () => 'LOCK-' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('');
const CODE_RE = /^LOCK-[A-Z0-9]{8}$/;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } };

function timeAgo(t) {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(t);
}

const ICON = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
};

// ---------------------------------------------------------------- storage (IndexedDB)
const DB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('lockin', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('photos'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    get: (store, key) => tx(store, 'readonly', (s) => s.get(key)),
    set: (store, key, val) => tx(store, 'readwrite', (s) => s.put(val, key)),
    del: (store, key) => tx(store, 'readwrite', (s) => s.delete(key)),
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
  };
})();

// ---------------------------------------------------------------- sync (Supabase)
const CFG = window.LOCKIN_CONFIG || {};
const SYNC = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const STATE_KEY = SYNC ? 'sync-state' : 'state';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
let sb = null;        // Supabase client
let session = null;   // signed-in session (sync mode)

let S = null; // app state (in sync mode: a cached copy of what the server has)
const save = () => DB.set('kv', STATE_KEY, S).catch((e) => console.error(e));

const must = (res) => { if (res.error) throw res.error; return res.data; };
// Run a server write. Returns false (after telling the person) if it failed; local mode always succeeds.
async function remote(fn) {
  if (!SYNC) return true;
  try { await fn(); return true; } catch (e) {
    console.error(e);
    toast(navigator.onLine ? 'That didn’t go through. Try again.' : 'You’re offline. Try again when you’re connected.');
    return false;
  }
}

function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

// Supabase returns at most 1,000 rows per request, so ask page by page. `query` must use a fixed order.
const PAGE = 1000;
async function fetchAll(query) {
  const rows = [];
  for (;;) {
    const page = must(await query().range(rows.length, rows.length + PAGE - 1));
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

// The fields people can edit. A new habit also needs its id and group.
const habitFields = (h) => ({ name: h.name, type: h.type, track: h.track, unit: h.unit || '', ask_photo: !!h.askPhoto, leaderboard: !!h.leaderboard });
const habitRow = (h, groupId) => ({ id: h.id, group_id: groupId, ...habitFields(h) });

// Pull everything for the signed-in person's groups and shape it like local state.
async function remoteLoad() {
  const me = session.user.id;
  const memberships = must(await sb.from('group_members').select('group_id').eq('user_id', me));
  const gids = memberships.map((m) => m.group_id);
  const myProfile = must(await sb.from('profiles').select('*').eq('id', me).maybeSingle());
  const prev = S && S.meId === me ? S : null;
  const st = { v: 2, meId: me, email: session.user.email, canAvatar: !!myProfile && 'avatar' in myProfile, members: [{ id: me, name: myProfile?.name || '', avatar: myProfile?.avatar || '' }], groups: [], logs: [], activeGroupId: prev?.activeGroupId || null };
  if (!gids.length) return st;

  const since = new Date(Date.now() - 70 * DAY).toISOString();
  const [groups, allMembers, habits, logs, props, comments] = await Promise.all([
    fetchAll(() => sb.from('groups').select('id,name,code,created_by').in('id', gids).order('id')),
    fetchAll(() => sb.from('group_members').select('group_id,user_id,joined_at').in('group_id', gids).order('joined_at').order('group_id').order('user_id')),
    fetchAll(() => sb.from('habits').select('*').in('group_id', gids).order('created_at').order('id')),
    fetchAll(() => sb.from('logs').select('*').in('group_id', gids).gte('ts', since).order('ts', { ascending: false }).order('id')),
    // Only for posts recent enough to be shown.
    fetchAll(() => sb.from('props').select('log_id,user_id,logs!inner(ts)').in('group_id', gids).gte('logs.ts', since).order('log_id').order('user_id')),
    fetchAll(() => sb.from('comments').select('*,logs!inner(ts)').in('group_id', gids).gte('logs.ts', since).order('created_at').order('id')),
  ]);

  const people = [...new Set(allMembers.map((m) => m.user_id))];
  const profiles = must(await sb.from('profiles').select('*').in('id', people));
  st.members = people.map((id) => {
    const p = profiles.find((x) => x.id === id) || (id === me ? myProfile : null);
    return { id, name: p?.name || (id === me ? '' : 'New member'), avatar: p?.avatar || '' };
  });

  st.groups = groups.map((g) => ({
    id: g.id, name: g.name, code: g.code, createdBy: g.created_by,
    memberIds: allMembers.filter((m) => m.group_id === g.id).map((m) => m.user_id),
    habits: habits.filter((h) => h.group_id === g.id).map((h) => ({ id: h.id, name: h.name, type: h.type, track: h.track, unit: h.unit, askPhoto: h.ask_photo, leaderboard: h.leaderboard })),
    lastSeen: prev?.groups.find((x) => x.id === g.id)?.lastSeen ?? Date.now(),
  })).sort((a, b) => gids.indexOf(a.id) - gids.indexOf(b.id));

  const propsBy = new Map(), commentsBy = new Map();
  for (const p of props) (propsBy.get(p.log_id) || propsBy.set(p.log_id, []).get(p.log_id)).push(p.user_id);
  for (const c of comments) (commentsBy.get(c.log_id) || commentsBy.set(c.log_id, []).get(c.log_id)).push({ id: c.id, memberId: c.user_id, text: c.text, ts: Date.parse(c.created_at) });
  st.logs = logs.map((l) => ({
    id: l.id, groupId: l.group_id, habitId: l.habit_id, memberId: l.user_id, ts: Date.parse(l.ts),
    note: l.note, amount: l.amount, photo: l.photo, props: propsBy.get(l.id) || [], comments: commentsBy.get(l.id) || [],
  }));
  if (!st.groups.some((g) => g.id === st.activeGroupId)) st.activeGroupId = st.groups[0].id;
  return st;
}

let refreshing = null, refreshQueued = false, realtime = null;
async function refresh() {
  if (!SYNC || !session) return;
  if (refreshing) { refreshQueued = true; return refreshing; }
  refreshing = (async () => {
    try {
      S = await remoteLoad();
      ui.loadError = false;
      await save();
    } catch (e) {
      console.warn('Sync failed', e);
      if (!S) ui.loadError = true;
    }
    ensureRealtime();
    await maybeAutoJoin();
    renderMain();
  })();
  await refreshing;
  refreshing = null;
  if (refreshQueued) { refreshQueued = false; refresh(); }
}

// Re-render from the server when anything changes, but don't wipe out what someone is typing.
let refreshTimer = null, deferredRefresh = false;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (document.activeElement?.closest('#app form, #app input, #app textarea')) { deferredRefresh = true; return; }
    refresh();
  }, 500);
}
document.addEventListener('focusout', () => { if (deferredRefresh) { deferredRefresh = false; scheduleRefresh(); } });

function ensureRealtime() {
  if (!SYNC || !session || realtime) return;
  realtime = sb.channel('lockin-' + session.user.id)
    .on('postgres_changes', { event: '*', schema: 'public' }, scheduleRefresh)
    .subscribe();
}

async function photoBlobFromServer(path, bucket) {
  const { data, error } = await sb.storage.from(bucket).download(path);
  if (error) return null;
  DB.set('photos', path, data).catch(() => {});
  return data;
}

// ---------------------------------------------------------------- notifications
const PUSH_OK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const INSTALLED = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
let push = null; // { key, posts, props, comments, remindAt, on }, or null until the notifications update has run

const deviceSub = async () => (PUSH_OK ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
async function saveSub(sub) {
  const k = sub.toJSON();
  must(await sb.rpc('push_subscribe', { p_endpoint: k.endpoint, p_p256dh: k.keys.p256dh, p_auth: k.keys.auth }));
}
async function savePushPrefs(p) {
  const tz = timeZone();
  must(await sb.rpc('push_save_prefs', { p_posts: p.posts, p_props: p.props, p_comments: p.comments, p_remind_at: p.remindAt || '', p_tz: tz }));
  lsSet('pushTz', tz);
}
async function loadPush() {
  if (!SYNC || !session) return;
  const { data, error } = await sb.rpc('push_status').then((r) => r, (e) => ({ error: e }));
  if (error || !data) return; // not set up yet, or offline
  const sub = await Promise.resolve(deviceSub()).catch(() => null);
  if (!session) return;
  push = { ...data, on: !!sub && Notification.permission === 'granted' };
  if (push.on) {
    // Keep the server's copy current: phones renew subscriptions, and people travel.
    saveSub(sub).catch((e) => console.warn(e));
    if (lsGet('pushTz') !== timeZone()) savePushPrefs(push).catch((e) => console.warn(e));
  }
  if (ui.tab === 'group' && !ui.sheet) renderMain();
}
async function stopPush() {
  const sub = await Promise.resolve(deviceSub()).catch(() => null);
  if (sub) {
    await Promise.resolve(sb.rpc('push_unsubscribe', { p_endpoint: sub.endpoint })).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  if (push) push.on = false;
}

function sheetPush() {
  const help = (t) => `<p class="note-box">${t}</p>`;
  const tog = (k, label, on) => `<button type="button" class="toggle ${on ? 'on' : ''}" data-action="push-toggle" data-k="${k}" aria-pressed="${on}"><span>${label}</span><span class="check">${ICON.check}</span></button>`;
  let body;
  if (!PUSH_OK) body = help(IOS && !INSTALLED() ? 'On iPhone, add Lock-In to your home screen first: in Safari, tap Share, then Add to Home Screen. Open it from there and come back here.' : 'This browser can’t show notifications. On iPhone you need iOS 16.4 or later.');
  else if (Notification.permission === 'denied') body = help('Notifications are blocked for Lock-In. Turn them on in your phone’s Settings, under Notifications, then come back.');
  else if (!push.key) body = help('Notifications are still being set up. Close this and try again in a minute.');
  else if (!push.on) body = `${help('Hear when friends lock in, and get a nudge when you haven’t. You choose which.')}<button class="btn-primary push-start" data-action="push-on" ${ui.sheet.busy ? 'disabled' : ''}>${ui.sheet.busy ? 'Turning on' : 'Turn on notifications'}</button>`;
  else body = `
    ${tog('posts', 'Friends’ posts', push.posts)}${tog('props', 'Props on your posts', push.props)}${tog('comments', 'Comments on your posts', push.comments)}
    ${tog('remind', 'Daily reminder', !!push.remindAt)}
    ${push.remindAt ? `<div class="push-time"><label for="push-time">Remind me at</label><input class="field" id="push-time" type="time" value="${esc(push.remindAt)}" required></div>${help('Only if you haven’t locked in a good habit that day.')}` : ''}
    <button class="btn-secondary btn-danger" data-action="push-off">Turn off on this device</button>`;
  return `<div class="sheet"><div class="sheet-inner">${sheetHead('Notifications', 'Done')}${body}</div></div>`;
}
async function changePush(change) {
  const before = { ...push };
  Object.assign(push, change); renderSheet();
  if (!(await remote(() => savePushPrefs(push)))) { Object.assign(push, before); renderSheet(); }
}

// ---------------------------------------------------------------- photos
const photoUrls = new Map();
async function photoUrl(id, bucket = 'photos') {
  if (photoUrls.has(id)) return photoUrls.get(id);
  let blob = await DB.get('photos', id).catch(() => null);
  if (!blob && SYNC && session && id.includes('/')) blob = await photoBlobFromServer(id, bucket);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  photoUrls.set(id, url);
  return url;
}
async function dropPhotoIfUnused(photoId) {
  if (photoId && !S.logs.some((l) => l.photo === photoId)) await DB.del('photos', photoId).catch(() => {});
}

// ---------------------------------------------------------------- habit templates & seed data (local mode)
const TEMPLATES = [
  { key: 'gym', name: 'Gym', type: 'good', track: 'checkin', unit: '', askPhoto: false, leaderboard: true },
  { key: 'cooked', name: 'Cooked', type: 'good', track: 'checkin', unit: 'meals', askPhoto: true, leaderboard: true },
  { key: 'read', name: 'Read', type: 'good', track: 'time', unit: 'min', askPhoto: false, leaderboard: true },
  { key: 'ran', name: 'Ran', type: 'good', track: 'amount', unit: 'km', askPhoto: false, leaderboard: true },
  { key: 'water', name: 'Drank 2L water', type: 'good', track: 'checkin', unit: '', askPhoto: false, leaderboard: true },
  { key: 'ateout', name: 'Ate out', type: 'bad', track: 'amount', unit: '$', askPhoto: false, leaderboard: true },
  { key: 'napped', name: 'Napped', type: 'bad', track: 'time', unit: 'hours', askPhoto: false, leaderboard: false },
  { key: 'scrolled', name: 'Doomscrolled', type: 'bad', track: 'time', unit: 'min', askPhoto: false, leaderboard: true },
];
const STARTER = ['gym', 'cooked', 'read', 'ateout', 'napped'];
const fromTemplate = (key) => { const { key: k, ...t } = TEMPLATES.find((x) => x.key === key); return { ...t, key: k, id: uid() }; };

function makeGroup(name, habitKeys, memberIds) {
  return { id: uid(), name, code: newCode(), memberIds, habits: habitKeys.map(fromTemplate), lastSeen: Date.now() };
}

function newState({ myName, groupName, demo }) {
  const st = { v: 2, meId: 'me', members: [{ id: 'me', name: myName || 'You' }], groups: [], logs: [], activeGroupId: null };
  const g = makeGroup(groupName || 'The Lock-In Crew', STARTER, ['me']);
  st.groups.push(g);
  st.activeGroupId = g.id;
  if (demo) seedDemo(st);
  return st;
}

function seedDemo(st) {
  st.members.push({ id: 'maya', name: 'Maya' }, { id: 'dev', name: 'Dev' }, { id: 'jordan', name: 'Jordan' }, { id: 'sam', name: 'Sam' });
  const crew = st.groups[0];
  crew.memberIds = ['me', 'maya', 'dev', 'jordan', 'sam'];
  st.groups.push(makeGroup('Morning Runners', ['ran', 'gym', 'water', 'scrolled'], ['me', 'jordan', 'sam']));

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const notes = {
    gym: ['Leg day. Stairs are my enemy now.', 'Hit a new PR on bench', '6am session done before work', 'Quick 30 min push day', ''],
    cooked: ['First time making butter chicken from scratch. Never ordering it again (maybe).', 'Meal-prepped chicken and rice for the week', 'Pasta night', ''],
    read: ['Finally finished chapter 4', 'Read on the train instead of scrolling', ''],
    ran: ['Easy 5k along the river', 'Hill repeats. Never again. Until Thursday.', 'Sunrise run, worth it', ''],
    water: ['', 'Big bottle strategy is working'],
    ateout: ['Caved at 1am. The streak is dead. Long live the streak.', 'Team lunch, it counts I guess', 'Sushi was worth it', ''],
    napped: ['Accidental 2 hour nap', ''],
    scrolled: ['Lost an hour to reels again', ''],
  };
  const amountFor = (key) => ({
    ateout: () => `$${Math.round(12 + rnd() * 30)}`,
    read: () => `${10 + Math.round(rnd() * 4) * 5} min`,
    napped: () => (rnd() > 0.5 ? '2 hours' : '1 hour'),
    ran: () => `${(3 + rnd() * 7).toFixed(1)} km`,
    scrolled: () => `${20 + Math.round(rnd() * 6) * 10} min`,
    cooked: () => (rnd() > 0.6 ? `${1 + Math.round(rnd() * 3)} meals` : ''),
  }[key] || (() => ''))();
  const odds = { me: 0.5, maya: 0.5, dev: 0.3, jordan: 0.45, sam: 0.35 };
  const today = startOfDay(Date.now());
  for (const g of st.groups) {
    for (let d = 20; d >= 0; d--) {
      const day = addDays(today, -d);
      for (const mid of g.memberIds) {
        for (const h of g.habits) {
          const p = odds[mid] * (h.type === 'bad' ? 0.35 : 1) * (h.key === 'water' ? 1.4 : 1);
          if (rnd() > p) continue;
          let ts = day + (7 + rnd() * 15) * 3600e3;
          if (ts > Date.now()) ts = Date.now() - rnd() * 3 * 3600e3;
          if (ts < day) continue;
          const n = notes[h.key] || [''];
          const props = g.memberIds.filter((x) => x !== mid && x !== 'me' && rnd() > 0.55);
          st.logs.push({ id: uid(), groupId: g.id, memberId: mid, habitId: h.id, ts, note: mid === 'me' ? '' : n[Math.floor(rnd() * n.length)], amount: amountFor(h.key), photo: null, props, comments: [] });
        }
      }
    }
  }
  const lines = ['Respect', 'Recipe pls', 'Love this', 'We go again tomorrow', 'lol'];
  for (const g of st.groups) {
    const recent = st.logs.filter((l) => l.groupId === g.id && l.memberId !== 'me' && l.note).sort((a, b) => b.ts - a.ts).slice(0, 5);
    recent.forEach((l, i) => {
      const others = g.memberIds.filter((x) => x !== l.memberId && x !== 'me');
      l.comments.push({ id: uid(), memberId: others[i % others.length], text: lines[i % lines.length], ts: Math.min(Date.now(), l.ts + 40 * 60e3) });
    });
    const mine = st.logs.filter((l) => l.groupId === g.id && l.memberId === 'me').sort((a, b) => b.ts - a.ts)[0];
    const fan = g.memberIds.find((x) => x !== 'me');
    if (mine && fan) mine.comments.push({ id: uid(), memberId: fan, text: 'Locked in', ts: Math.min(Date.now(), mine.ts + 20 * 60e3) });
    g.lastSeen = Date.now() - 6 * 3600e3;
  }
}

// Older local saves had a single group; wrap it so nothing is lost.
function migrate(st) {
  if (!st || st.v >= 2) return st;
  const g = { id: uid(), name: st.group.name, code: st.group.code, memberIds: st.members.map((m) => m.id), habits: st.habits, lastSeen: st.lastSeenActivity || Date.now() };
  return { v: 2, meId: st.meId, members: st.members, groups: [g], activeGroupId: g.id, logs: st.logs.map((l) => ({ ...l, groupId: g.id })) };
}

// ---------------------------------------------------------------- selectors
const G = () => S.groups.find((g) => g.id === S.activeGroupId) || S.groups[0];
const groupById = (id) => S.groups.find((g) => g.id === id);
const habitIn = (groupId, habitId) => groupById(groupId)?.habits.find((h) => h.id === habitId);
const H = (l) => habitIn(l.groupId, l.habitId);
const member = (id) => S.members.find((m) => m.id === id) || { id, name: 'Former member' };
const memberName = (id) => (id === S.meId ? 'You' : member(id).name || 'New member');
const groupLogs = (g = G()) => S.logs.filter((l) => l.groupId === g.id && H(l));
const logsIn = (from, to, filter = () => true, g = G()) => groupLogs(g).filter((l) => l.ts >= from && l.ts < to && filter(l));

function goodStreak(groupId, memberId, habitId, asOf = Date.now()) {
  const days = new Set(S.logs.filter((l) => l.groupId === groupId && l.memberId === memberId && l.habitId === habitId).map((l) => dayKey(l.ts)));
  let d = startOfDay(asOf);
  if (!days.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return n;
}
function cleanStreak(groupId, memberId, habitId) {
  const mine = S.logs.filter((l) => l.groupId === groupId && l.memberId === memberId && l.habitId === habitId);
  if (!mine.length) return null;
  return Math.round((startOfDay(Date.now()) - startOfDay(Math.max(...mine.map((l) => l.ts)))) / DAY);
}
function weekScore(g, from = startOfWeek(Date.now())) {
  const wk = logsIn(from, addDays(from, 7), () => true, g);
  const wins = wk.filter((l) => H(l).type === 'good').length;
  return { wins, slips: wk.length - wins };
}

// ---------------------------------------------------------------- UI state
const ui = {
  tab: 'feed', filter: 'all', openComments: new Set(), weekOffset: 0, lbIndex: 0, sheet: null,
  auth: { step: 'email', email: '', error: '', busy: false }, setup: { error: '', busy: false }, loadError: false,
  pendingJoin: null,
  monthOffset: 0, dayFilter: null, // calendar: month shown, day the feed is filtered to
};
let installPrompt = null;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2400);
}

function switchGroup(id) {
  if (!groupById(id)) return;
  S.activeGroupId = id;
  ui.filter = 'all'; ui.lbIndex = 0; ui.openComments.clear();
  ui.monthOffset = 0; ui.dayFilter = null;
  save();
}

// ---------------------------------------------------------------- render: main
function render() { renderMain(); renderSheet(); }

function renderMain() {
  const app = $('#app');
  if (SYNC && !sb) { app.innerHTML = renderSplash(ui.loadError ? 'Can’t reach Lock-In. Check your connection.' : ''); return; }
  if (SYNC && !session) { app.innerHTML = renderSignIn(); return; }
  if (!S) { app.innerHTML = SYNC ? renderSplash(ui.loadError ? 'Couldn’t load your groups.' : '') : renderOnboarding(); return; }
  if (SYNC && !member(S.meId).name) { app.innerHTML = renderNameStep(); return; }
  if (!S.groups.length) { app.innerHTML = renderFirstGroup(); return; }
  const body = { feed: renderFeed, stats: renderStats, group: renderGroup }[ui.tab]();
  app.innerHTML = body + renderNav();
  hydratePhotos(app);
}

function renderSplash(error) {
  return `<div class="stage">${WAVE}<div class="stage-form ${error ? '' : 'busy'}">${lockMark()}
    <h1 class="stage-title">${error ? esc(error) : 'One second.'}</h1>
    ${error ? '<button class="btn-primary" data-action="retry">Try again</button>' : '<p class="stage-hint">Getting your groups.</p>'}
  </div></div>`;
}

function renderSignIn() {
  const a = ui.auth;
  const email = a.step === 'email';
  return `<div class="stage">${WAVE}
    <form class="stage-form ${a.busy ? 'busy' : ''}" id="${email ? 'email-form' : 'code-form'}">
      ${lockMark()}
      <h1 class="stage-title">${email ? 'Lock in with your friends.' : 'Check your email.'}</h1>
      ${email ? `
        <label class="label" for="si-email">Email</label>
        <input class="field" id="si-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" value="${esc(a.email)}" required>`
      : `
        <label class="label" for="si-code">Code sent to ${esc(a.email)}</label>
        <input class="field code-input" id="si-code" name="code" inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="8" placeholder="123456" required>`}
      ${a.error ? `<p class="form-error">${esc(a.error)}</p>` : ''}
      <button class="btn-primary" type="submit" ${a.busy ? 'disabled' : ''}>${a.busy ? (email ? 'Sending' : 'Checking') : email ? 'Send code' : 'Sign in'}</button>
    </form>
    <p class="stage-hint">${email ? 'We’ll email you a code. No password needed.' : '<button class="link" data-action="auth-back">Use a different email</button>'}</p>
    ${ui.pendingJoin ? `<p class="stage-hint">You’ll join the group with code <b>${esc(ui.pendingJoin)}</b>.</p>` : ''}
  </div>`;
}

function renderNameStep() {
  return `<div class="stage">${WAVE}
    <form class="stage-form ${ui.setup.busy ? 'busy' : ''}" id="name-form">
      ${lockMark()}
      <h1 class="stage-title">What should friends call you?</h1>
      <label class="label" for="nm">Your name</label>
      <input class="field" id="nm" name="name" maxlength="24" autocomplete="given-name" placeholder="Alex" required>
      <button class="btn-primary" type="submit" ${ui.setup.busy ? 'disabled' : ''}>Continue</button>
    </form>
    <p class="stage-hint">Your groups will see this name on your posts.</p>
  </div>`;
}

function renderFirstGroup() {
  const s = ui.setup;
  return `<div class="stage">${WAVE}
    <form class="stage-form ${s.busy ? 'busy' : ''}" id="first-join-form">
      ${lockMark()}
      <h1 class="stage-title">Join your crew.</h1>
      <label class="label" for="fj-code">Invite code</label>
      <input class="field code-input" id="fj-code" name="code" minlength="13" maxlength="13" placeholder="LOCK-7Q2MX4KP" autocomplete="off" autocapitalize="characters" value="${esc(ui.pendingJoin || '')}" required>
      ${s.error ? `<p class="form-error">${esc(s.error)}</p>` : ''}
      <button class="btn-primary" type="submit" ${s.busy ? 'disabled' : ''}>Join group</button>
    </form>
    <div class="divider"><span>or start one</span></div>
    <form id="first-create-form" class="row-form">
      <label class="sr" for="fc-name">New group name</label>
      <input class="field" id="fc-name" name="name" maxlength="32" placeholder="The Lock-In Crew" required>
      <button class="btn-small" type="submit" ${s.busy ? 'disabled' : ''}>Create</button>
    </form>
    <p class="stage-hint"><button class="link" data-action="sign-out">Sign out</button></p>
  </div>`;
}

function renderNav() {
  const b = (tab, label) => `<button class="${ui.tab === tab ? 'on' : ''}" data-action="tab" data-tab="${tab}">${label}</button>`;
  return `<nav class="nav"><div class="nav-inner">
    ${b('feed', 'Feed')}
    ${b('stats', 'Stats')}
    ${b('group', 'Group')}
    <button class="fab" data-action="open-log" aria-label="Log a habit">${ICON.plus}</button>
  </div></nav>`;
}

function renderOnboarding() {
  return `<div class="stage">${WAVE}
    <form class="stage-form" id="onboard-form">
      ${lockMark()}
      <h1 class="stage-title">Lock in with your friends.</h1>
      <label class="label" for="ob-name">Your name</label>
      <input class="field" id="ob-name" name="name" placeholder="Alex" maxlength="24" autocomplete="given-name" required>
      <label class="label" for="ob-group">Your first group</label>
      <input class="field" id="ob-group" name="group" value="The Lock-In Crew" maxlength="32" required>
      <button class="btn-primary" type="submit">Start</button>
    </form>
    <p class="stage-hint"><button class="link" type="button" data-action="demo">Try it with demo friends</button></p>
  </div>`;
}

function groupSwitcher() {
  return `<button class="group-switch" data-action="open-groups" aria-label="Switch group">
    <span>${esc(G().name)}</span>${ICON.chev}</button>`;
}

function renderFeed() {
  const g = G();
  const posts = groupLogs(g)
    .filter((l) => (ui.filter === 'all' || l.habitId === ui.filter) && (ui.dayFilter == null || startOfDay(l.ts) === ui.dayFilter))
    .sort((a, b) => b.ts - a.ts).slice(0, 80);
  const chip = (id, label) => `<button class="chip ${ui.filter === id ? 'on' : ''}" data-action="filter" data-id="${id}" aria-pressed="${ui.filter === id}">${esc(label)}</button>`;
  const unread = activityItems().some((a) => a.ts > (g.lastSeen || 0));
  return `
    <header class="top">
      ${groupSwitcher()}
      <button class="icon-btn" data-action="open-activity" aria-label="Activity${unread ? ', new' : ''}">${ICON.bell}${unread ? '<span class="dot"></span>' : ''}</button>
    </header>
    ${renderCalendar()}
    ${installPrompt ? `<div class="notice"><div><b>Install Lock-In</b>Add it to your home screen.</div><button class="btn-small" data-action="install">Install</button></div>` : ''}
    ${g.memberIds.length === 1 ? `<div class="notice"><div><b>It’s just you so far</b>Invite code ${esc(g.code)}</div><button class="btn-small" data-action="share">Invite</button></div>` : ''}
    <div class="chips">${chip('all', 'All')}${g.habits.map((h) => chip(h.id, h.name)).join('')}</div>
    ${ui.dayFilter != null ? `<div class="day-filter"><b>${fmtLongDate(ui.dayFilter)}</b><button class="link" data-action="clear-day">Show all days</button></div>` : ''}
    <div class="feed">${posts.length ? posts.map(renderPost).join('') : `<div class="empty">${ui.dayFilter != null || ui.filter !== 'all' ? '<b>Nothing here</b>No posts match.' : `<b>Start the feed</b>Tap + to log your first habit in ${esc(g.name)}.`}</div>`}</div>
  `;
}

function avatar(id, size = '') {
  const tone = id === S.meId ? 'me' : ['a', 'b', 'c', 'd'][[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % 4];
  const m = member(id);
  const url = m.avatar && photoUrls.get(m.avatar);
  return `<div class="avatar ${size} t-${tone}">${esc(initials(m.name || '?'))}${m.avatar ? `<img data-avatar="${esc(m.avatar)}" ${url ? `src="${url}"` : ''} alt="">` : ''}</div>`;
}

function renderPost(l) {
  const h = H(l);
  const streak = h.type === 'good' ? goodStreak(l.groupId, l.memberId, h.id, l.ts) : 0;
  const meta = [l.amount ? esc(l.amount) : '', streak > 1 ? `${streak}-day streak` : ''].filter(Boolean).join(' · ');
  const propped = l.props.includes(S.meId);
  const mine = l.memberId === S.meId;
  const open = ui.openComments.has(l.id);
  const nc = l.comments.length;
  return `<article class="post ${inkOf(h).k}">
    ${rosette(h, 'mark')}
    <div class="post-head">
      ${avatar(l.memberId, 'sm')}<b>${esc(memberName(l.memberId))}</b><span class="habit">${esc(h.name)}</span>
      <time>${timeAgo(l.ts)}</time>
    </div>
    ${l.photo ? `<div class="photo"><img data-photo="${esc(l.photo)}" alt="Photo for ${esc(h.name)}"></div>` : ''}
    ${l.note ? `<p class="note">${esc(l.note)}</p>` : ''}
    ${meta ? `<p class="meta">${meta}</p>` : ''}
    <div class="post-actions">
      <button class="act ${propped ? 'on' : ''}" data-action="prop" data-id="${l.id}" ${mine ? 'disabled' : ''} aria-label="Props, ${l.props.length}" aria-pressed="${propped}">${ICON.heart}<span>${l.props.length || ''}</span></button>
      <button class="act" data-action="toggle-comments" data-id="${l.id}" aria-label="Comments, ${nc}" aria-expanded="${open}">${ICON.chat}<span>${nc || ''}</span></button>
      ${mine ? `<button class="act ghost" data-action="delete-log" data-id="${l.id}">Delete</button>` : ''}
    </div>
    ${open ? `<div class="comments">
      ${l.comments.map((c) => `<div class="comment"><b>${esc(memberName(c.memberId))}</b> ${esc(c.text)}</div>`).join('')}
      <form class="comment-form" data-log="${l.id}">
        <input class="field" name="text" placeholder="Add a comment" aria-label="Add a comment" maxlength="280" autocomplete="off">
        <button class="btn-small" type="submit">Post</button>
      </form>
    </div>` : ''}
  </article>`;
}

function renderStats() {
  const g = G();
  const now = Date.now();
  const ws = addDays(startOfWeek(now), ui.weekOffset * 7);
  const we = addDays(ws, 7);
  const mine = (from, to) => logsIn(from, to, (l) => l.memberId === S.meId);
  const cur = mine(ws, we), prev = mine(addDays(ws, -7), ws);
  const count = (arr, type) => arr.filter((l) => H(l).type === type).length;
  const wins = count(cur, 'good'), slips = count(cur, 'bad');
  const dw = wins - count(prev, 'good'), ds = slips - count(prev, 'bad');
  const sign = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const todayKey = dayKey(now);
  const grid = g.habits.map((h) => {
    const set = new Set(cur.filter((l) => l.habitId === h.id).map((l) => dayKey(l.ts)));
    const cells = days.map((d) => {
      const cls = ['cell'];
      const hit = set.has(dayKey(d));
      if (hit) cls.push('hit');
      if (d > now) cls.push('future');
      if (dayKey(d) === todayKey) cls.push('today');
      return `<div class="${cls.join(' ')}" title="${esc(h.name)} · ${fmtDate(d)}">${hit ? rosette(h) : ''}</div>`;
    }).join('');
    return `<div class="name">${esc(h.name)}</div>${cells}`;
  }).join('');

  const streaks = g.habits.map((h) => {
    if (h.type === 'good') { const n = goodStreak(g.id, S.meId, h.id); return n ? { n, label: h.name, k: inkOf(h).k } : null; }
    const n = cleanStreak(g.id, S.meId, h.id);
    return n ? { n, label: /^ate /i.test(h.name) ? `No ${h.name.toLowerCase().replace(/^ate /, 'eating ')}` : `Clean from ${h.name.toLowerCase()}`, k: inkOf(h).k } : null;
  }).filter(Boolean).sort((a, b) => b.n - a.n);

  const lbHabits = g.habits.filter((h) => h.leaderboard);
  let lb = '';
  if (lbHabits.length) {
    const h = lbHabits[ui.lbIndex % lbHabits.length];
    const rows = g.memberIds.map((id) => ({ id, n: logsIn(ws, we, (l) => l.memberId === id && l.habitId === h.id).length }));
    rows.sort((a, b) => (h.type === 'good' ? b.n - a.n : a.n - b.n) || memberName(a.id).localeCompare(memberName(b.id)));
    const max = Math.max(1, ...rows.map((r) => r.n));
    lb = `<div class="block">
      <div class="card-head"><h3>Leaderboard: ${esc(h.name)}</h3>
        ${lbHabits.length > 1 ? '<button class="btn-small light" data-action="lb-next">Change habit</button>' : ''}</div>
      ${h.type === 'bad' ? '<div class="sub">Fewer is better</div>' : ''}
      ${rows.map((r) => `<div class="lb ${r.id === S.meId ? 'me' : ''}"><span class="nm">${esc(memberName(r.id))}</span>
        <div class="bar ${inkOf(h).k}"><i style="width:${(r.n / max) * 100}%"></i></div><span class="val">${r.n}</span></div>`).join('')}
    </div>`;
  }

  return `
    <header class="top">${groupSwitcher()}</header>
    ${WAVE}
    <h1 class="big">${ui.weekOffset === 0 ? 'This week' : ui.weekOffset === -1 ? 'Last week' : 'Your week'}</h1>
    <div class="week-nav">
      <button data-action="week" data-d="-1" aria-label="Previous week">${ICON.left}</button>
      <span>${fmtDate(ws)} – ${fmtDate(addDays(we, -1))}</span>
      <button data-action="week" data-d="1" aria-label="Next week" ${ui.weekOffset >= 0 ? 'disabled' : ''}>${ICON.right}</button>
    </div>
    <div class="totals">
      <div class="k0"><b>${wins}</b><span>${wins === 1 ? 'win' : 'wins'}</span><small>${sign(dw)} vs last week</small></div>
      <div class="kb"><b>${slips}</b><span>${slips === 1 ? 'slip' : 'slips'}</span><small>${sign(ds)} vs last week</small></div>
    </div>
    <div class="block">
      <div class="hgrid"><h3>Habits</h3>${'MTWTFSS'.split('').map((d) => `<div class="dow">${d}</div>`).join('')}${grid}</div>
    </div>
    ${ui.weekOffset === 0 ? `<div class="block"><h3>Streaks</h3>${streaks.length
      ? `<div class="streaks">${streaks.slice(0, 4).map((s) => `<div class="streak ${s.k}"><b>${plural(s.n, 'day')}</b><small>${esc(s.label)}</small></div>`).join('')}</div>`
      : '<div class="sub">Log a habit two days in a row to start a streak.</div>'}</div>` : ''}
    ${lb}
  `;
}

function habitSubtitle(h) {
  return h.track === 'checkin' ? (h.askPhoto ? 'Photo encouraged' : 'Check-in')
    : h.track === 'amount' ? `Amount${h.unit ? ` in ${h.unit}` : ''}`
    : ({ min: 'Minutes', mins: 'Minutes', minutes: 'Minutes', hours: 'Hours', hrs: 'Hours', h: 'Hours' }[(h.unit || 'min').toLowerCase()] || `Time in ${h.unit}`);
}

function renderGroup() {
  const g = G();
  const canLeave = SYNC || S.groups.length > 1;
  return `
    <header class="top">${groupSwitcher()}</header>
    ${WAVE}
    <div class="group-title"><h1 class="big">${esc(g.name)}</h1><button class="icon-btn" data-action="rename-group" aria-label="Rename group">${ICON.pencil}</button></div>
    <div class="invite"><div><span class="sub">Invite code</span><div class="code">${esc(g.code)}</div></div>
      <button class="btn-small" data-action="share">Share</button></div>
    ${SYNC && g.createdBy === S.meId ? '<button class="link reset-code" data-action="reset-code">Get a new code</button>' : ''}
    <div class="section-title"><h2>${plural(g.memberIds.length, 'member')}</h2></div>
    <div class="members">${g.memberIds.map((id) => id === S.meId && canAvatar()
      ? `<button class="member" data-action="edit-pfp" aria-label="Change your picture">${avatar(id, 'lg')}${esc(memberName(id))}</button>`
      : `<div class="member">${avatar(id, 'lg')}${esc(memberName(id))}</div>`).join('')}
      <button class="member" data-action="share"><div class="avatar lg add">${ICON.plus}</div>Invite</button></div>
    <div class="section-title"><h2>Habits we track</h2><button class="link" data-action="new-habit">New habit</button></div>
    ${g.habits.map((h) => `<button class="habit-row" data-action="edit-habit" data-id="${h.id}">
      ${rosette(h, 'bullet')}
      <span class="info"><b>${esc(h.name)}</b><small>${esc(habitSubtitle(h))}</small></span>
    </button>`).join('') || '<div class="empty">Add the first habit for this group.</div>'}
    ${canLeave ? `<button class="btn-secondary btn-danger" data-action="leave-group">Leave ${esc(g.name)}</button>` : ''}
    <div class="section-title"><h2>Settings</h2></div>
    <div>
      ${canAvatar() ? `<button class="list-btn" data-action="edit-pfp"><span>Your picture</span>${avatar(S.meId)}</button>` : ''}
      ${push ? `<button class="list-btn" data-action="open-push"><span>Notifications</span><span>${push.on ? 'On' : 'Off'}</span></button>` : ''}
      <button class="list-btn" data-action="rename-me"><span>Your name</span><span>${esc(member(S.meId).name)}</span></button>
      ${SYNC ? `
        <div class="list-btn static"><span>Signed in as</span><span>${esc(S.email || session?.user.email || '')}</span></div>
        <button class="list-btn btn-danger" data-action="sign-out"><span>Sign out</span><span></span></button>` : `
        <button class="list-btn" data-action="export"><span>Back up data</span><span>Download</span></button>
        <button class="list-btn" data-action="import"><span>Restore from backup</span><span>Choose file</span></button>
        <button class="list-btn btn-danger" data-action="reset"><span>Reset everything</span><span></span></button>`}
    </div>
    <p class="note-box">${SYNC ? 'Your groups sync live across your devices and with your friends.' : 'Your groups and posts are stored on this device only. Use “Back up data” to move them to another device.'}</p>
  `;
}

// ---------------------------------------------------------------- sheets
function openSheet(sheet) { ui.sheet = sheet; renderSheet(); }
function closeSheet() { ui.sheet = null; renderSheet(); }

function renderSheet() {
  const root = $('#sheet-root');
  const sh = ui.sheet;
  if (!sh || !S) { root.innerHTML = ''; document.body.style.overflow = ''; return; }
  document.body.style.overflow = 'hidden';
  root.innerHTML = { log: sheetLog, habit: sheetHabit, activity: sheetActivity, groups: sheetGroups, 'new-group': sheetNewGroup, join: sheetJoin, pfp: sheetPfp, push: sheetPush }[sh.kind](sh);
  hydratePhotos(root);
}

// Profile pictures need the avatars database update; until it has run, the option stays hidden.
const canAvatar = () => !SYNC || !!S.canAvatar;

function sheetPfp(sh) {
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('Your picture')}
    <div class="pfp-view">${sh.url ? `<img src="${sh.url}" alt="New picture preview">` : avatar(S.meId, 'xl')}</div>
    <label class="btn-secondary pfp-pick" for="pfp-input">Choose a photo</label>
    <input id="pfp-input" type="file" accept="image/*" class="sr">
    <button class="btn-secondary" data-action="pfp-pattern">${sh.pattern ? 'Draw another' : 'Draw me one'}</button>
    ${member(S.meId).avatar && !sh.blob ? '<button class="btn-secondary btn-danger" data-action="pfp-remove">Remove picture</button>' : ''}
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="pfp-save" ${sh.blob && !sh.busy ? '' : 'disabled'}>${sh.busy ? 'Saving' : 'Save picture'}</button></div></div>`;
}

function setPfpDraft(blob, pattern = false) {
  const sh = ui.sheet;
  if (sh?.kind !== 'pfp' || sh.busy) return;
  if (sh.url) URL.revokeObjectURL(sh.url);
  Object.assign(sh, { blob, pattern, url: URL.createObjectURL(blob) });
  renderSheet();
}

// Point your profile at a new picture ('' removes it), then clean up the old one.
async function setAvatar(id) {
  const old = member(S.meId).avatar;
  if (!(await remote(async () => must(await sb.from('profiles').update({ avatar: id }).eq('id', S.meId))))) return false;
  member(S.meId).avatar = id;
  if (old) {
    if (SYNC) sb.storage.from('avatars').remove([old]).catch(() => {});
    DB.del('photos', old).catch(() => {});
    if (photoUrls.has(old)) { URL.revokeObjectURL(photoUrls.get(old)); photoUrls.delete(old); }
  }
  await save();
  return true;
}

function sheetHead(title, cancel = 'Cancel') {
  return `<div class="sheet-head"><button class="cancel" data-action="close-sheet">${cancel}</button><h1>${title}</h1><span></span></div>`;
}

// Other groups that have a habit with the same name, so the post can go there too.
function crossPostTargets(habitId) {
  const h = habitIn(G().id, habitId);
  if (!h) return [];
  const name = h.name.trim().toLowerCase();
  return S.groups.filter((g) => g.id !== G().id).map((g) => ({ g, h: g.habits.find((x) => x.name.trim().toLowerCase() === name) })).filter((x) => x.h);
}

function sheetLog(sh) {
  const g = G();
  const group = (type) => g.habits.filter((h) => h.type === type)
    .map((h) => `<button class="chip ${sh.habitId === h.id ? 'on inked ' + inkOf(h).k : ''}" data-action="pick-habit" data-id="${h.id}" aria-pressed="${sh.habitId === h.id}">${esc(h.name)}</button>`).join('');
  const h = habitIn(g.id, sh.habitId);
  const ph = !h ? '' : h.track === 'amount' ? (h.unit === '$' ? '$18' : `3 ${h.unit || ''}`.trim())
    : h.track === 'time' ? `20 ${h.unit || 'min'}` : h.unit ? `4 ${h.unit}` : '45 min';
  const targets = sh.habitId ? crossPostTargets(sh.habitId) : [];
  const word = h?.type === 'bad' ? 'own it' : 'lock in';
  return `<div class="sheet log ${sh.busy ? 'busy' : ''} ${inkOf(h).k}"><div class="sheet-inner">
    ${sheetHead('Log a habit')}
    ${!g.habits.length ? `<div class="empty"><b>No habits yet</b>Add one in the Group tab first.</div>` : ''}
    <div class="chips wrap">${group('good')}${group('bad')}</div>
    <div class="slip">
      <label class="sr" for="log-note">What happened?</label>
      <textarea class="field line" id="log-note" maxlength="500" rows="2" placeholder="What happened?">${esc(sh.note || '')}</textarea>
      <div class="slip-row">
        <label class="sr" for="log-amount">Amount (optional)</label>
        <input class="field line" id="log-amount" maxlength="40" placeholder="${esc(ph)}" value="${esc(sh.amount || '')}">
        <label class="slip-photo" for="photo-input">${sh.photoUrl ? `<img src="${sh.photoUrl}" alt="Selected photo">` : `${ICON.camera}<span>${h && h.askPhoto ? 'Add photo' : 'Photo'}</span>`}</label>
        <input id="photo-input" type="file" accept="image/*" class="sr">
      </div>
      ${sh.photoUrl ? '<button class="link" data-action="remove-photo" type="button">Remove photo</button>' : ''}
      <div class="target"><span>Stamp here</span><div class="impression">${h ? seal(h) : ''}</div></div>
    </div>
    ${targets.length ? `<div class="label">Also post to</div>
      ${targets.map(({ g: tg }) => `<button type="button" class="toggle ${sh.also.includes(tg.id) ? 'on' : ''}" data-action="toggle-also" data-id="${tg.id}" aria-pressed="${sh.also.includes(tg.id)}"><span>${esc(tg.name)}</span><span class="check">${ICON.check}</span></button>`).join('')}` : ''}
  </div>
  <div class="stamp-dock"><button class="stamper" data-hold aria-label="${h ? `Post ${esc(h.name)}` : 'Pick a habit first'}" ${sh.habitId && !sh.busy ? '' : 'disabled'}>
    ${BUTTON_WAVE}
    <span class="stamp-tool" aria-hidden="true"><i class="knob"></i><i class="neck"></i><i class="base"></i></span>
    <span class="stamp-label">Hold to ${word}</span><span class="stamp-fill" aria-hidden="true"></span>
  </button></div></div>`;
}

// Deleting a habit deletes everyone's posts for it, so others' posts protect it. The database enforces this too.
const canDeleteHabit = (g, id) => !SYNC || g.createdBy === S.meId || !S.logs.some((l) => l.habitId === id && l.memberId !== S.meId);

function sheetHabit(sh) {
  const d = sh.draft;
  const seg = (v, label) => `<button type="button" class="${d.track === v ? 'on' : ''}" data-action="draft" data-k="track" data-v="${v}">${label}</button>`;
  const tog = (k, label) => `<button type="button" class="toggle ${d[k] ? 'on' : ''}" data-action="draft-toggle" data-k="${k}"><span>${label}</span><span class="check">${ICON.check}</span></button>`;
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead(sh.editId ? 'Edit habit' : 'New habit')}
    <label class="label" for="h-name">Name</label>
    <input class="field" id="h-name" data-k="name" maxlength="28" placeholder="Drank 2L of water" value="${esc(d.name)}">
    <div class="label">This is a…</div>
    <div class="choice">
      <button type="button" class="good ${d.type === 'good' ? 'on' : ''}" data-action="draft" data-k="type" data-v="good"><b>Good habit</b><small>More is better</small></button>
      <button type="button" class="bad ${d.type === 'bad' ? 'on' : ''}" data-action="draft" data-k="type" data-v="bad"><b>Bad habit</b><small>Less is better</small></button>
    </div>
    <div class="label">Track it as</div>
    <div class="seg">${seg('checkin', 'Check-in')}${seg('amount', 'Amount')}${seg('time', 'Time')}</div>
    ${d.track !== 'checkin' ? `<label class="label" for="h-unit">Unit</label>
      <input class="field" id="h-unit" data-k="unit" maxlength="12" placeholder="${d.track === 'amount' ? '$, meals, km' : 'min or hours'}" value="${esc(d.unit)}">` : ''}
    <div class="label">Posts</div>
    ${tog('askPhoto', 'Ask for a photo')}
    ${tog('leaderboard', 'Show on leaderboard')}
    ${!sh.editId ? '' : canDeleteHabit(G(), sh.editId) ? '<button class="btn-secondary btn-danger" data-action="delete-habit">Delete habit</button>' : '<p class="note-box">Friends have posted to this habit, so only the group’s creator can delete it.</p>'}
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="save-habit">${sh.editId ? 'Save changes' : `Add habit to ${esc(G().name)}`}</button></div></div>`;
}

function sheetGroups() {
  return `<div class="overlay" data-action="close-sheet"></div>
  <div class="panel" role="dialog" aria-label="Your groups">
    <div class="panel-grip"></div>
    <h2>Your groups</h2>
    ${S.groups.map((g) => {
      const { wins } = weekScore(g);
      return `<button class="group-row ${g.id === G().id ? 'on' : ''}" data-action="pick-group" data-id="${g.id}">
        <span class="group-badge">${esc(initials(g.name))}</span>
        <span class="info"><b>${esc(g.name)}</b><small>${plural(g.memberIds.length, 'member')} · ${plural(wins, 'win')} this week</small></span>
        ${g.id === G().id ? `<span class="tick">${ICON.check}</span>` : ''}
      </button>`;
    }).join('')}
    <div class="panel-actions">
      <button class="btn-secondary" data-action="new-group">${ICON.users}Create group</button>
      <button class="btn-secondary" data-action="join-group">${ICON.key}Join with code</button>
    </div>
  </div>`;
}

function sheetNewGroup(sh) {
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('New group')}
    <label class="label" for="g-name">Group name</label>
    <input class="field" id="g-name" maxlength="32" placeholder="Morning Runners" value="${esc(sh.name)}">
    <div class="label">Start with these habits</div>
    <div class="chips wrap">${TEMPLATES.map((t) => `<button type="button" class="chip ${sh.picked.includes(t.key) ? 'on ' + t.type : ''}" data-action="pick-template" data-id="${t.key}">${esc(t.name)}</button>`).join('')}</div>
    <p class="note-box">You can add your own habits later from the Group tab.</p>
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="create-group" ${sh.busy ? 'disabled' : ''}>${sh.busy ? 'Creating…' : 'Create group'}</button></div></div>`;
}

function sheetJoin(sh) {
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('Join a group')}
    <label class="label" for="j-code">Invite code</label>
    <input class="field code-input" id="j-code" maxlength="13" placeholder="LOCK-7Q2MX4KP" value="${esc(sh.code)}" autocomplete="off" autocapitalize="characters">
    ${sh.error ? `<p class="form-error">${esc(sh.error)}</p>` : ''}
    <p class="note-box">Ask a friend for the code from their Group tab.</p>
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="join-submit" ${sh.busy ? 'disabled' : ''}>${sh.busy ? 'Joining…' : 'Join group'}</button></div></div>`;
}

function activityItems(g = G()) {
  const items = [];
  for (const l of groupLogs(g)) {
    const h = H(l);
    if (l.memberId === S.meId) {
      l.comments.filter((c) => c.memberId !== S.meId).forEach((c) => items.push({ ts: c.ts, who: c.memberId, text: `commented on your ${h.name} post: “${c.text}”` }));
    } else {
      items.push({ ts: l.ts, who: l.memberId, text: h.type === 'good' ? `logged ${h.name}` : `slipped: ${h.name}` });
    }
  }
  return items.filter((i) => i.ts <= Date.now() + 60e3).sort((a, b) => b.ts - a.ts).slice(0, 40);
}

function sheetActivity() {
  const items = activityItems();
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('Activity', 'Close')}
    <div class="sub" style="margin:-8px 0 8px">${esc(G().name)}</div>
    ${items.length ? items.map((a) => `<div class="activity">${avatar(a.who)}
      <div><p><b>${esc(memberName(a.who))}</b> ${esc(a.text)}</p><small>${timeAgo(a.ts)}</small></div></div>`).join('')
      : '<div class="empty"><b>All quiet</b>Activity from your group shows up here.</div>'}
  </div></div>`;
}

async function hydratePhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const url = await photoUrl(img.dataset.photo);
    if (url) img.src = url; else img.closest('.photo')?.remove();
  }
  for (const img of root.querySelectorAll('img[data-avatar]:not([src])')) {
    const url = await photoUrl(img.dataset.avatar, 'avatars');
    if (url) img.src = url; else img.remove(); // the initials underneath show instead
  }
}

// ---------------------------------------------------------------- image handling
async function compressImage(file, max = 1280, quality = 0.82) {
  const bmp = await createImageBitmap(file).catch(() => null);
  let w, h, src;
  if (bmp) { w = bmp.width; h = bmp.height; src = bmp; }
  else {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    w = src.naturalWidth; h = src.naturalHeight;
  }
  const scale = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}

const toJpeg = (c) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/jpeg', 0.86));

// Centre square of a photo, small enough for a profile picture.
async function squareImage(file, size = 320) {
  const img = await createImageBitmap(await compressImage(file));
  const side = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
  return toJpeg(c);
}

// A random engraved rosette, like the fine linework on banknotes.
function drawRosette(size = 320) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d'), pick = (a) => a[Math.floor(Math.random() * a.length)];
  const [ground, ...inks] = pick([['#0d3b40', '#9fe3d6', '#f2a7c3'], ['#2c1a3d', '#c9b6f2', '#8fe0e6'], ['#dfece7', '#12565a', '#b4386e'], ['#e7e4f1', '#4a2f80', '#12808a'], ['#12303f', '#a9d7ee', '#f5c27a']]);
  x.fillStyle = ground; x.fillRect(0, 0, size, size);
  x.lineWidth = size / 260;
  const n = 5 + Math.floor(Math.random() * 9), m = n * pick([2, 3]), depth = 0.1 + Math.random() * 0.16;
  for (let k = 0; k < 26; k++) {
    const R = size * (0.08 + 0.4 * (k / 25)), ph = k * 0.21;
    x.strokeStyle = inks[k % 2];
    x.beginPath();
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * Math.PI * 2;
      const r = R * (1 + depth * Math.cos(n * t + ph) + 0.06 * Math.cos(m * t - ph));
      x.lineTo(size / 2 + r * Math.cos(t), size / 2 + r * Math.sin(t));
    }
    x.stroke();
  }
  return toJpeg(c);
}

// ---------------------------------------------------------------- joining & creating groups
// Returns an error message, or '' on success.
async function joinByCode(rawCode) {
  const code = rawCode.trim().toUpperCase();
  if (!CODE_RE.test(code)) return 'Codes look like LOCK-7Q2MX4KP. Check it and try again.';
  const already = S.groups.find((g) => g.code === code);
  if (already) { switchGroup(already.id); toast(`You’re already in ${already.name}`); return ''; }
  if (!SYNC) return 'Couldn’t find that group. Joining a friend’s group needs online sync, which isn’t set up in this copy of the app.';
  try {
    const { data, error } = await sb.rpc('join_group', { p_code: code });
    if (error) return /too many attempts/i.test(error.message) ? 'Too many wrong codes. Try again in an hour.' : 'That didn’t go through. Try again.';
    if (!data?.id) return 'Couldn’t find a group with that code. Check it and try again.';
    await refresh();
    switchGroup(data.id);
    toast(`Welcome to ${data.name}`);
    return '';
  } catch { return 'You’re offline. Try again when you’re connected.'; }
}

async function createGroup(name, templateKeys) {
  const g = makeGroup(name.slice(0, 32), templateKeys, [S.meId]);
  if (SYNC) {
    try {
      const row = must(await sb.rpc('create_group', { p_id: g.id, p_name: g.name, p_habits: g.habits.map((h) => ({ ...h, key: undefined })) }));
      g.code = row.code; g.createdBy = S.meId;
    } catch (e) { console.error(e); toast('Couldn’t create the group. Try again.'); return null; }
  }
  S.groups.push(g);
  switchGroup(g.id);
  await save();
  return g;
}

async function maybeAutoJoin() {
  if (!ui.pendingJoin || !S || !member(S.meId).name) return;
  const code = ui.pendingJoin;
  ui.pendingJoin = null; lsSet('pendingJoin', null);
  const err = await joinByCode(code);
  if (err) { if (S.groups.length) toast(err); else ui.setup.error = err; }
}

// ---------------------------------------------------------------- lock & stamp
// The open padlock on sign-in closes by itself (CSS) once the form is filled in.
function lockMark() {
  return `<svg class="lock-mark" viewBox="0 0 96 112" aria-hidden="true"><path class="shackle" d="M26 54V34a22 22 0 0 1 44 0v20" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>
    <rect x="10" y="50" width="76" height="58" rx="15" fill="currentColor"/><circle class="keyhole" cx="48" cy="74" r="7"/><rect class="keyhole" x="45" y="76" width="6" height="16" rx="3"/></svg>`;
}

// ---------------------------------------------------------------- engraving
// Fine linework like the patterns on banknotes. Each habit gets its own ink and rosette.
const TAU = Math.PI * 2;
// A closed curve around (c,c): radius R with n lobes of depth d, turned by p.
function ring(R, n, d, p, steps, c) {
  let s = '';
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * TAU, r = R * (1 + d * Math.cos(n * t + p));
    s += (i ? 'L' : 'M') + (c + r * Math.cos(t)).toFixed(1) + ' ' + (c + r * Math.sin(t)).toFixed(1);
  }
  return s + 'Z';
}
const ROSETTES = [[9, 0.07], [12, 0.05], [6, 0.1], [16, 0.045]]; // the last one is for bad habits
// Ink (k0-k2, or kb for bad) and rosette for a habit. The first nine good habits in a group all differ.
function inkOf(h) {
  if (!h) return { k: 'k0', r: 0 };
  if (h.type === 'bad') return { k: 'kb', r: 3 };
  const list = S.groups.find((g) => g.habits.some((x) => x.id === h.id))?.habits.filter((x) => x.type === 'good') || [];
  const i = Math.max(0, list.findIndex((x) => x.id === h.id));
  return { k: 'k' + (i % 3), r: (i + Math.floor(i / 3)) % 3 };
}
const rosette = (h, cls = '') => { const { k, r } = inkOf(h); return `<svg class="ros ${k} ${cls}" viewBox="0 0 100 100" aria-hidden="true"><use href="#ros${r}"/></svg>`; };
function waves(w, h, rows, amp) {
  let out = '';
  for (let r = 0; r < rows; r++) {
    let s = '';
    for (let x = 0; x <= w; x += 4) s += (x ? 'L' : 'M') + x + ' ' + (h * (0.16 + 0.66 * r / rows) + amp * Math.sin(x / 34 + r * 0.34) * Math.cos(x / 97 - r * 0.1) + amp * 0.35 * Math.sin(x / 13 - r * 0.2)).toFixed(1);
    out += `<path class="k${r % 3}" d="${s}"/>`;
  }
  return out;
}
const WAVE = `<svg class="wave" viewBox="0 0 440 80" preserveAspectRatio="none" aria-hidden="true">${waves(440, 80, 18, 10)}</svg>`;
const BUTTON_WAVE = `<svg class="stamp-lines" viewBox="0 0 440 64" preserveAspectRatio="none" aria-hidden="true">${waves(440, 64, 14, 9)}</svg>`;
const SEAL_OUTER = [...Array(9)].map((_, i) => ring(85, 22, 0.06, (i * TAU) / 9, 264, 100)).join('');
const SEAL_INNER = [...Array(10)].map((_, i) => ring(30 + i * 1.7, 12, 0.1, i * 0.35, 180, 100)).join('');
// Rosettes are drawn once and reused; their colors come from the ink class where they're used.
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${ROSETTES.map(([n, d], i) =>
  `<symbol id="ros${i}" viewBox="0 0 100 100" overflow="visible"><path d="${ring(46, n, d, 0, 120, 50)}" style="fill:var(--c)"/><path d="${[0, 1, 2, 3].map((q) => ring(37, n, d * 2.1, (q * TAU) / 4, 120, 50)).join('')}" style="fill:none;stroke:var(--bg);stroke-width:1.5;opacity:.75"/><circle cx="50" cy="50" r="25" style="fill:var(--c)"/></symbol>`).join('')}</svg>`);

// The big ink impression: habit around the top, date around the bottom, padlock in the middle.
function seal(h) {
  const good = h.type === 'good';
  const date = new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  const name = h.name.toUpperCase();
  const word = good ? 'LOCKED IN' : 'OWNED IT';
  return `<svg class="seal ${inkOf(h).k}" viewBox="0 0 200 200" aria-hidden="true">
    <defs><path id="seal-top" d="M39 100a61 61 0 0 1 122 0"/><path id="seal-bot" d="M29 100a71 71 0 0 0 142 0"/></defs>
    <g fill="currentColor">
      <path d="${SEAL_OUTER}" fill="none" stroke="currentColor" stroke-width=".9"/>
      <circle cx="100" cy="100" r="96" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="100" cy="100" r="77" fill="none" stroke="currentColor" stroke-width="1.5"/>
      <path d="${SEAL_INNER}" fill="none" stroke="currentColor" stroke-width=".8"/><circle cx="100" cy="100" r="27" class="seal-hole"/>
      <text font-size="${Math.min(14, 260 / name.length).toFixed(1)}"><textPath href="#seal-top" startOffset="50%" text-anchor="middle">${esc(name)}</textPath></text>
      <text font-size="11"><textPath href="#seal-bot" startOffset="50%" text-anchor="middle">${word}, ${esc(date)}</textPath></text>
      <path d="M89 97v-8a11 11 0 0 1 22 0v8" fill="none" stroke="currentColor" stroke-width="5.5"/><rect x="82" y="95" width="36" height="26" rx="6"/>
      <circle cx="100" cy="106" r="3.6" class="seal-hole"/><rect x="98.4" y="107" width="3.2" height="8" rx="1.6" class="seal-hole"/>
    </g></svg>`;
}

// Hold the stamp to post. Keyboard and assistive tech press it normally; a tap asks for a second tap.
const HOLD_MS = 550;
let hold = null, lastTap = 0;
function endHold(e) {
  if (!hold || (e && e.pointerId !== hold.id)) return;
  clearTimeout(hold.timer);
  const { el, done } = hold;
  hold = null;
  el.classList.remove('holding');
  if (done || !e || e.type !== 'pointerup') return;
  if (Date.now() - lastTap < 2600) { lastTap = 0; actions['post-log'](); } else { lastTap = Date.now(); toast('Hold it down, or tap again'); }
}
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-hold]');
  if (!el || el.disabled || e.button || hold) return;
  document.activeElement?.blur?.();
  el.classList.add('holding');
  hold = { el, id: e.pointerId, done: false };
  hold.timer = setTimeout(() => { hold.done = true; navigator.vibrate?.(10); endHold(); actions['post-log'](); }, HOLD_MS);
});
document.addEventListener('pointerup', endHold);
document.addEventListener('pointercancel', endHold);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
document.addEventListener('click', (e) => { // detail 0 = keyboard or assistive tech
  const el = e.target.closest('[data-hold]');
  if (el && !el.disabled && e.detail === 0) actions['post-log']();
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Lift the stamp over the slip while the post is sending; slam it only once the post is saved.
function raiseStamp() {
  const sheet = $('.sheet.log'), tool = $('.stamp-tool'), target = $('.target');
  sheet.classList.add('busy');
  target.scrollIntoView({ block: 'center' });
  const a = tool.getBoundingClientRect(), b = target.getBoundingClientRect();
  tool.style.setProperty('--x', `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
  tool.style.setProperty('--y', `${b.top + b.height / 2 - a.bottom + 34}px`);
  sheet.classList.add('raised');
  return wait(420);
}
async function slamStamp() {
  const sheet = $('.sheet.log');
  if (!sheet) return;
  sheet.classList.add('slam');
  await wait(130);
  navigator.vibrate?.(35);
  sheet.classList.add('hit');
  await wait(230);
  sheet.classList.add('lifted');
  await wait(1000);
}

// ---------------------------------------------------------------- month of stamps
// Synced data goes back 70 days, which always covers this month and last month in full.
const fmtLongDate = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
function renderCalendar() {
  const now = new Date(), today = startOfDay(now);
  const first = new Date(now.getFullYear(), now.getMonth() + ui.monthOffset, 1);
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const day = (i) => new Date(first.getFullYear(), first.getMonth(), i).getTime();
  const all = logsIn(day(1), day(n + 1), (l) => ui.filter === 'all' || l.habitId === ui.filter);
  const wins = all.filter((l) => H(l).type === 'good').length, slips = all.length - wins;
  const cells = [...Array(n)].map((_, k) => {
    const t = day(k + 1), logs = all.filter((l) => startOfDay(l.ts) === t);
    const mine = logs.filter((l) => l.memberId === S.meId);
    const good = mine.some((l) => H(l).type === 'good'), bad = mine.some((l) => H(l).type === 'bad');
    const stamp = mine.filter((l) => H(l).type === (good ? 'good' : 'bad')).sort((x, y) => x.ts - y.ts)[0];
    const friends = new Set(logs.filter((l) => l.memberId !== S.meId).map((l) => l.memberId)).size;
    const cls = [good ? 'good' : bad ? 'bad' : '', good && bad ? 'both' : '', t === today ? 'today' : '', t === ui.dayFilter ? 'sel' : ''].join(' ');
    const said = [good && 'you locked in', bad && 'you slipped', friends && `${plural(friends, 'friend')} posted`].filter(Boolean).join(', ') || 'nothing logged';
    return `<button class="day ${cls}" style="--r:${((k * 47) % 25) - 12}deg" data-action="day" data-t="${t}" ${t > today ? 'disabled' : ''} aria-pressed="${t === ui.dayFilter}" aria-label="${esc(fmtLongDate(t))}: ${said}">
      <span class="ink">${stamp ? rosette(H(stamp)) : ''}<b>${k + 1}</b></span><span class="pals">${'<i></i>'.repeat(Math.min(friends, 5))}</span></button>`;
  }).join('');
  const mon = (o) => `<button class="${ui.monthOffset === o ? 'on' : ''}" data-action="month" data-o="${o}" aria-pressed="${ui.monthOffset === o}">${new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString(undefined, { month: 'short' })}</button>`;
  return `${WAVE}<section class="cal" aria-label="Month">
    <div class="cal-head"><div><h1>${first.toLocaleDateString(undefined, { month: 'long' })}</h1><p>${plural(wins, 'win')}, ${plural(slips, 'slip')}</p></div><div class="months">${mon(-1)}${mon(0)}</div></div>
    <div class="sheet-month">${'MTWTFSS'.split('').map((d) => `<span class="dow" aria-hidden="true">${d}</span>`).join('')}${'<span></span>'.repeat((first.getDay() + 6) % 7)}${cells}</div>
  </section>`;
}

// ---------------------------------------------------------------- actions
function captureLogFields() {
  if (ui.sheet?.kind !== 'log') return;
  ui.sheet.note = $('#log-note')?.value ?? ui.sheet.note;
  ui.sheet.amount = $('#log-amount')?.value ?? ui.sheet.amount;
}
function captureDraft() {
  if (ui.sheet?.kind !== 'habit') return;
  document.querySelectorAll('#sheet-root [data-k]').forEach((el) => {
    if (el.tagName === 'INPUT') ui.sheet.draft[el.dataset.k] = el.value;
  });
}

const actions = {
  tab: (el) => { ui.tab = el.dataset.tab; window.scrollTo(0, 0); render(); },
  filter: (el) => { ui.filter = el.dataset.id; render(); },
  week: (el) => { ui.weekOffset = Math.min(0, ui.weekOffset + Number(el.dataset.d)); render(); },
  'lb-next': () => { ui.lbIndex++; render(); },
  month: (el) => { ui.monthOffset = Number(el.dataset.o); ui.dayFilter = null; render(); },
  day: (el) => { const t = Number(el.dataset.t); ui.dayFilter = ui.dayFilter === t ? null : t; render(); $(`.day[data-t="${t}"]`)?.focus({ preventScroll: true }); },
  'clear-day': () => { ui.dayFilter = null; render(); },
  retry: () => { ui.loadError = false; render(); boot(); },

  demo: async () => {
    const name = $('#ob-name')?.value.trim();
    S = newState({ myName: name || 'You', groupName: $('#ob-group')?.value.trim(), demo: true });
    await save(); render();
  },

  // auth (sync mode)
  'auth-back': () => { ui.auth = { step: 'email', email: ui.auth.email, error: '', busy: false }; render(); },
  'sign-out': async () => {
    if (!confirm('Sign out of Lock-In on this device?')) return;
    await stopPush(); // so this phone stops getting this person's notifications
    await sb.auth.signOut().catch(() => {});
  },

  // groups
  'open-groups': () => openSheet({ kind: 'groups' }),
  'pick-group': (el) => { switchGroup(el.dataset.id); closeSheet(); window.scrollTo(0, 0); render(); },
  'new-group': () => openSheet({ kind: 'new-group', name: '', picked: ['gym', 'cooked', 'ateout'], busy: false }),
  'pick-template': (el) => {
    ui.sheet.name = $('#g-name').value;
    const k = el.dataset.id, p = ui.sheet.picked;
    p.includes(k) ? p.splice(p.indexOf(k), 1) : p.push(k);
    renderSheet();
  },
  'create-group': async () => {
    const name = $('#g-name').value.trim();
    if (!name) { toast('Give the group a name'); $('#g-name').focus(); return; }
    ui.sheet.name = name; ui.sheet.busy = true; renderSheet();
    const g = await createGroup(name, TEMPLATES.map((t) => t.key).filter((k) => ui.sheet.picked.includes(k)));
    if (!g) { ui.sheet.busy = false; renderSheet(); return; }
    closeSheet(); ui.tab = 'group'; render();
    toast(`${g.name} created. Share the code to invite friends`);
  },
  'join-group': () => openSheet({ kind: 'join', code: '', error: '', busy: false }),
  'join-submit': async () => {
    ui.sheet.code = $('#j-code').value;
    ui.sheet.busy = true; ui.sheet.error = ''; renderSheet();
    const err = await joinByCode(ui.sheet.code);
    if (!ui.sheet) return;
    if (err) { ui.sheet.busy = false; ui.sheet.error = err; renderSheet(); return; }
    closeSheet(); ui.tab = 'feed'; render();
  },
  'leave-group': async () => {
    const g = G();
    if (!SYNC && S.groups.length < 2) return;
    if (!confirm(SYNC ? `Leave ${g.name}? You can rejoin later with the invite code.` : `Leave ${g.name}? Its habits and posts will be removed from this device.`)) return;
    if (!(await remote(async () => must(await sb.from('group_members').delete().eq('group_id', g.id).eq('user_id', S.meId))))) return;
    const photos = S.logs.filter((l) => l.groupId === g.id && l.photo).map((l) => l.photo);
    S.logs = S.logs.filter((l) => l.groupId !== g.id);
    S.groups = S.groups.filter((x) => x.id !== g.id);
    for (const p of photos) await dropPhotoIfUnused(p);
    if (S.groups.length) switchGroup(S.groups[0].id);
    await save(); ui.tab = 'feed'; render(); toast(`Left ${g.name}`);
  },

  // logging
  'open-log': () => {
    const g = G();
    const first = g.habits.find((h) => h.type === 'good') || g.habits[0];
    openSheet({ kind: 'log', habitId: ui.filter !== 'all' ? ui.filter : first?.id, note: '', amount: '', photoBlob: null, photoUrl: null, also: [], busy: false });
  },
  'pick-habit': (el) => {
    captureLogFields();
    ui.sheet.habitId = el.dataset.id;
    const valid = crossPostTargets(el.dataset.id).map((t) => t.g.id);
    ui.sheet.also = ui.sheet.also.filter((id) => valid.includes(id));
    renderSheet();
  },
  'toggle-also': (el) => {
    captureLogFields();
    const a = ui.sheet.also, id = el.dataset.id;
    a.includes(id) ? a.splice(a.indexOf(id), 1) : a.push(id);
    renderSheet();
  },
  'remove-photo': (el, e) => {
    e.preventDefault(); captureLogFields();
    if (ui.sheet.photoUrl) URL.revokeObjectURL(ui.sheet.photoUrl);
    ui.sheet.photoBlob = null; ui.sheet.photoUrl = null; renderSheet();
  },
  'post-log': async () => {
    captureLogFields();
    const sh = ui.sheet;
    if (!sh.habitId || sh.busy) return;
    sh.busy = true;
    const raised = raiseStamp();
    const ts = Date.now();
    const targets = [{ g: G(), h: habitIn(G().id, sh.habitId) }, ...crossPostTargets(sh.habitId).filter((t) => sh.also.includes(t.g.id))];
    const newLogs = targets.map(({ g, h }) => {
      const id = uid();
      // Sync: photos are stored per group so only that group's members can open them.
      const photo = sh.photoBlob ? (SYNC ? `${g.id}/${id}.jpg` : null) : null;
      return { id, groupId: g.id, habitId: h.id, memberId: S.meId, ts, note: sh.note.trim(), amount: sh.amount.trim(), photo, props: [], comments: [] };
    });
    if (sh.photoBlob && !SYNC) {
      const pid = uid();
      try { await DB.set('photos', pid, sh.photoBlob); newLogs.forEach((l) => { l.photo = pid; }); } catch { toast('Photo couldn’t be saved'); }
    }
    const ok = await remote(async () => {
      for (const l of newLogs) {
        if (l.photo) {
          must(await sb.storage.from('photos').upload(l.photo, sh.photoBlob, { contentType: 'image/jpeg', upsert: false }));
          DB.set('photos', l.photo, sh.photoBlob).catch(() => {});
        }
      }
      must(await sb.from('logs').insert(newLogs.map((l) => ({ id: l.id, group_id: l.groupId, habit_id: l.habitId, user_id: S.meId, ts: new Date(l.ts).toISOString(), note: l.note, amount: l.amount, photo: l.photo }))));
    });
    if (!ok) { await raised; sh.busy = false; renderSheet(); return; }
    // A live refresh may already have brought these in.
    S.logs.push(...newLogs.filter((l) => !S.logs.some((x) => x.id === l.id)));
    await save();
    const h = targets[0].h;
    await raised;
    await slamStamp();
    if (sh.photoUrl) URL.revokeObjectURL(sh.photoUrl);
    closeSheet();
    ui.tab = 'feed'; ui.filter = 'all'; ui.monthOffset = 0; ui.dayFilter = null;
    render(); window.scrollTo(0, 0);
    toast(h.type === 'good' ? `Nice, ${h.name} logged` : 'Logged. Tomorrow’s a new day.');
  },

  prop: async (el) => {
    const l = S.logs.find((x) => x.id === el.dataset.id);
    if (!l || l.memberId === S.meId) return;
    const had = l.props.includes(S.meId);
    const ok = await remote(async () => must(had
      ? await sb.from('props').delete().eq('log_id', l.id).eq('user_id', S.meId)
      : await sb.from('props').insert({ log_id: l.id, user_id: S.meId, group_id: l.groupId })));
    if (!ok) return;
    had ? l.props.splice(l.props.indexOf(S.meId), 1) : l.props.push(S.meId);
    await save(); render();
  },
  'toggle-comments': (el) => {
    const id = el.dataset.id;
    ui.openComments.has(id) ? ui.openComments.delete(id) : ui.openComments.add(id);
    render();
    if (ui.openComments.has(id)) $(`form[data-log="${id}"] input`)?.focus();
  },
  'delete-log': async (el) => {
    if (!confirm('Delete this post?')) return;
    const l = S.logs.find((x) => x.id === el.dataset.id);
    if (!l) return;
    if (!(await remote(async () => must(await sb.from('logs').delete().eq('id', l.id))))) return;
    if (SYNC && l.photo) sb.storage.from('photos').remove([l.photo]).catch(() => {});
    S.logs = S.logs.filter((x) => x.id !== l.id);
    await dropPhotoIfUnused(l.photo);
    await save(); render(); toast('Post deleted');
  },

  'open-activity': async () => { G().lastSeen = Date.now(); await save(); openSheet({ kind: 'activity' }); renderMain(); },
  'close-sheet': () => {
    if (ui.sheet?.kind === 'log' && ui.sheet.busy) return;
    if (ui.sheet?.photoUrl) URL.revokeObjectURL(ui.sheet.photoUrl);
    closeSheet();
  },

  // habits
  'new-habit': () => openSheet({ kind: 'habit', editId: null, draft: { name: '', type: 'good', track: 'checkin', unit: '', askPhoto: false, leaderboard: true } }),
  'edit-habit': (el) => { const h = habitIn(G().id, el.dataset.id); openSheet({ kind: 'habit', editId: h.id, draft: { ...h } }); },
  draft: (el) => {
    captureDraft();
    const { k, v } = el.dataset;
    ui.sheet.draft[k] = v;
    if (k === 'track' && v === 'time' && !ui.sheet.draft.unit) ui.sheet.draft.unit = 'min';
    renderSheet();
  },
  'draft-toggle': (el) => { captureDraft(); const k = el.dataset.k; ui.sheet.draft[k] = !ui.sheet.draft[k]; renderSheet(); },
  'save-habit': async () => {
    captureDraft();
    const d = ui.sheet.draft, g = G();
    d.name = d.name.trim();
    if (!d.name) { toast('Give the habit a name'); $('#h-name')?.focus(); return; }
    if (d.track === 'checkin') d.unit = '';
    const editId = ui.sheet.editId;
    const h = editId ? { ...habitIn(g.id, editId), ...d } : { ...d, id: uid() };
    const ok = await remote(async () => must(editId
      ? await sb.from('habits').update(habitFields(h)).eq('id', editId)
      : await sb.from('habits').insert(habitRow(h, g.id))));
    if (!ok) return;
    if (editId) Object.assign(habitIn(g.id, editId), d); else g.habits.push(h);
    await save(); closeSheet(); render(); toast('Habit saved');
  },
  'delete-habit': async () => {
    const id = ui.sheet.editId, g = G();
    const gone = S.logs.filter((l) => l.groupId === g.id && l.habitId === id);
    if (!confirm(`Delete this habit${gone.length ? ` and its ${plural(gone.length, 'post')}` : ''}${SYNC ? ' for everyone in the group' : ''}?`)) return;
    let removed = true; // the database skips the delete, without an error, if it isn't allowed
    if (!(await remote(async () => { removed = must(await sb.from('habits').delete().eq('id', id).select('id')).length > 0; }))) return;
    if (!removed) { toast('Friends have posted to this habit, so only the group’s creator can delete it'); return; }
    g.habits = g.habits.filter((h) => h.id !== id);
    S.logs = S.logs.filter((l) => !(l.groupId === g.id && l.habitId === id));
    for (const l of gone) await dropPhotoIfUnused(l.photo);
    if (ui.filter === id) ui.filter = 'all';
    await save(); closeSheet(); render(); toast('Habit deleted');
  },

  // group & settings
  'rename-group': async () => {
    const g = G();
    const n = (prompt('Group name', g.name) || '').trim().slice(0, 32);
    if (!n || n === g.name) return;
    if (!(await remote(async () => must(await sb.from('groups').update({ name: n }).eq('id', g.id))))) return;
    g.name = n; await save(); render();
  },
  'reset-code': async () => {
    const g = G();
    if (!confirm('Get a new invite code? The old code and links will stop working. Current members stay.')) return;
    let code;
    if (!(await remote(async () => { code = must(await sb.rpc('reset_invite_code', { p_group: g.id })); }))) return;
    g.code = code; await save(); render(); toast('New invite code ready');
  },
  'open-push': () => { openSheet({ kind: 'push', busy: false }); loadPush().then(() => { if (ui.sheet?.kind === 'push' && !ui.sheet.busy) renderSheet(); }); },
  'push-on': async () => {
    const sh = ui.sheet;
    const asked = Notification.requestPermission(); // must be the first thing after the tap, or iPhones refuse
    sh.busy = true; renderSheet();
    try {
      if ((await asked) === 'granted') {
        const reg = await navigator.serviceWorker.ready;
        const key = Uint8Array.from(atob(push.key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        try { await saveSub(sub); await savePushPrefs(push); } catch (e) { await sub.unsubscribe().catch(() => {}); throw e; }
        push.on = true; toast('Notifications are on');
      }
    } catch (e) { console.error(e); toast('Couldn’t turn on notifications. Try again.'); }
    sh.busy = false;
    render();
  },
  'push-off': async () => { await stopPush(); render(); toast('Notifications are off'); },
  'push-toggle': (el) => {
    const k = el.dataset.k;
    changePush(k === 'remind' ? { remindAt: push.remindAt ? null : '20:00' } : { [k]: !push[k] });
  },
  'edit-pfp': () => openSheet({ kind: 'pfp', blob: null, url: null, pattern: false, busy: false }),
  'pfp-pattern': async () => setPfpDraft(await drawRosette(), true),
  'pfp-save': async () => {
    const sh = ui.sheet;
    sh.busy = true; renderSheet();
    const id = SYNC ? `${S.meId}/${uid()}.jpg` : uid();
    let ok = await remote(async () => must(await sb.storage.from('avatars').upload(id, sh.blob, { contentType: 'image/jpeg', cacheControl: '31536000' })));
    if (ok) {
      await DB.set('photos', id, sh.blob).catch(() => {});
      ok = await setAvatar(id);
      if (!ok) { if (SYNC) sb.storage.from('avatars').remove([id]).catch(() => {}); DB.del('photos', id).catch(() => {}); }
    }
    if (!ok) { sh.busy = false; renderSheet(); return; }
    if (sh.url) URL.revokeObjectURL(sh.url);
    if (ui.sheet === sh) closeSheet();
    render(); toast('Picture saved');
  },
  'pfp-remove': async () => { if (await setAvatar('')) { closeSheet(); render(); toast('Picture removed'); } },
  'rename-me': async () => {
    const me = member(S.meId);
    const n = (prompt('Your name', me.name) || '').trim().slice(0, 24);
    if (!n || n === me.name) return;
    if (!(await remote(async () => must(await sb.from('profiles').upsert({ id: S.meId, name: n }))))) return;
    me.name = n; await save(); render();
  },
  share: async () => {
    const g = G();
    const link = `${location.origin}${location.pathname}?join=${encodeURIComponent(g.code)}`;
    const text = `Join ${g.name} on Lock-In. Invite code: ${g.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Lock-In', text, url: link });
      else { await navigator.clipboard.writeText(`${text}\n${link}`); toast('Invite link copied'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Couldn’t share'); }
  },
  install: async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null; render();
  },
  export: async () => {
    const photos = {};
    for (const id of [...S.logs.map((l) => l.photo), ...S.members.map((m) => m.avatar)]) {
      if (!id || photos[id]) continue;
      const blob = await DB.get('photos', id);
      if (blob) photos[id] = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
    }
    const blob = new Blob([JSON.stringify({ app: 'lockin', state: S, photos })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lockin-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  import: () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'application/json,.json';
    input.onchange = async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        const st = migrate(data.state);
        if (data.app !== 'lockin' || !st?.groups) throw new Error('bad file');
        if (!confirm('Replace all current data with this backup?')) return;
        await DB.clear('photos');
        for (const [id, dataUrl] of Object.entries(data.photos || {})) await DB.set('photos', id, await (await fetch(dataUrl)).blob());
        S = st; photoUrls.clear();
        await save(); ui.tab = 'feed'; render(); toast('Backup restored');
      } catch { toast('That file isn’t a Lock-In backup'); }
    };
    input.click();
  },
  reset: async () => {
    if (!confirm('Delete all groups, habits, posts and photos on this device? This can’t be undone.')) return;
    await DB.clear('photos'); await DB.del('kv', STATE_KEY);
    S = null; photoUrls.clear(); ui.tab = 'feed'; ui.filter = 'all'; render();
  },
};

// ---------------------------------------------------------------- forms
const forms = {
  'onboard-form': async (f) => {
    S = newState({ myName: f.name.value.trim(), groupName: f.group.value.trim(), demo: false });
    await save(); render();
  },
  'email-form': async (f) => {
    const email = f.email.value.trim();
    ui.auth = { step: 'email', email, error: '', busy: true }; render();
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }).catch((e) => ({ error: e }));
    ui.auth.busy = false;
    if (error) { ui.auth.error = /rate|seconds/i.test(error.message) ? 'Too many codes requested. Wait a minute and try again.' : 'Couldn’t send the code. Check the email and try again.'; render(); return; }
    ui.auth.step = 'code'; render();
    $('#si-code')?.focus();
  },
  'code-form': async (f) => {
    const token = f.code.value.replace(/\s/g, '');
    ui.auth.busy = true; ui.auth.error = ''; render();
    const { error } = await sb.auth.verifyOtp({ email: ui.auth.email, token, type: 'email' }).catch((e) => ({ error: e }));
    ui.auth.busy = false;
    if (error) { ui.auth.error = 'That code didn’t work. Check it, or go back and send a new one.'; render(); return; }
    // onAuthStateChange takes it from here.
  },
  'name-form': async (f) => {
    const name = f.name.value.trim().slice(0, 24);
    if (!name) return;
    ui.setup.busy = true; render();
    const ok = await remote(async () => must(await sb.from('profiles').upsert({ id: S.meId, name })));
    ui.setup.busy = false;
    if (ok) { member(S.meId).name = name; await save(); await maybeAutoJoin(); }
    render();
  },
  'first-join-form': async (f) => {
    ui.setup = { error: '', busy: true }; renderMain();
    const err = await joinByCode(f.code.value);
    ui.setup = { error: err, busy: false }; render();
  },
  'first-create-form': async (f) => {
    ui.setup = { error: '', busy: true }; renderMain();
    const g = await createGroup(f.name.value.trim(), STARTER);
    ui.setup = { error: '', busy: false };
    if (g) { ui.tab = 'group'; toast(`${g.name} created. Share the code to invite friends`); }
    render();
  },
};

// ---------------------------------------------------------------- events
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn) fn(el, e);
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (forms[f.id]) return forms[f.id](f);
  if (f.matches('.comment-form')) {
    const text = f.text.value.trim();
    if (!text) return;
    const l = S.logs.find((x) => x.id === f.dataset.log);
    const c = { id: uid(), memberId: S.meId, text, ts: Date.now() };
    if (!(await remote(async () => must(await sb.from('comments').insert({ id: c.id, log_id: l.id, group_id: l.groupId, user_id: S.meId, text }))))) return;
    l.comments.push(c);
    await save(); render();
    $(`form[data-log="${l.id}"] input`)?.focus();
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'push-time') { if (e.target.value) changePush({ remindAt: e.target.value.slice(0, 5) }); return; }
  if (e.target.id === 'pfp-input' && e.target.files[0]) {
    try { setPfpDraft(await squareImage(e.target.files[0])); } catch { toast('Couldn’t read that image'); }
    return;
  }
  if (e.target.id !== 'photo-input') return;
  const file = e.target.files[0];
  if (!file) return;
  captureLogFields();
  try {
    const blob = await compressImage(file);
    if (ui.sheet?.photoUrl) URL.revokeObjectURL(ui.sheet.photoUrl);
    ui.sheet.photoBlob = blob;
    ui.sheet.photoUrl = URL.createObjectURL(blob);
    renderSheet();
  } catch { toast('Couldn’t read that image'); }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.sheet) actions['close-sheet']();
  if (e.key === 'Enter' && ui.sheet?.kind === 'join' && e.target.id === 'j-code') actions['join-submit']();
});

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (S) renderMain(); });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Installed'); if (S) renderMain(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && SYNC && session) scheduleRefresh(); });
window.addEventListener('online', () => { if (SYNC && session) scheduleRefresh(); });

setInterval(() => { if (S && !ui.sheet && ui.tab === 'feed' && !document.activeElement?.closest('form')) renderMain(); }, 60e3);

// ---------------------------------------------------------------- boot
async function onSignedIn(s) {
  const changedUser = !session || session.user.id !== s.user.id;
  session = s;
  if (changedUser) {
    const cached = await DB.get('kv', STATE_KEY).catch(() => null);
    S = cached && cached.meId === s.user.id ? cached : null;
    ui.auth = { step: 'email', email: '', error: '', busy: false };
    render();
  }
  await refresh();
  if (!push) loadPush();
}

async function onSignedOut() {
  session = null; S = null; push = null;
  if (realtime) { sb.removeChannel(realtime); realtime = null; }
  await DB.del('kv', STATE_KEY).catch(() => {});
  await DB.clear('photos').catch(() => {});
  photoUrls.clear(); ui.tab = 'feed'; ui.sheet = null;
  render();
}

async function boot() {
  // Invite links look like …/?join=LOCK-7Q2MX4KP
  const join = new URLSearchParams(location.search).get('join');
  if (join) { ui.pendingJoin = join.toUpperCase(); lsSet('pendingJoin', ui.pendingJoin); history.replaceState(null, '', location.pathname); }
  else ui.pendingJoin = lsGet('pendingJoin');

  if (!SYNC) {
    try { const raw = await DB.get('kv', STATE_KEY); S = migrate(raw) || null; if (S && raw && raw.v !== S.v) await save(); } catch (e) { console.error(e); }
    render();
    if (S && ui.pendingJoin) { const code = ui.pendingJoin; ui.pendingJoin = null; lsSet('pendingJoin', null); openSheet({ kind: 'join', code, error: '', busy: false }); }
    return;
  }

  render(); // splash while the sync library loads
  try {
    if (!window.supabase) await loadScript(SUPABASE_JS);
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch (e) {
    console.error(e); ui.loadError = true; render(); return;
  }
  sb.auth.onAuthStateChange((event, s) => {
    if (s && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) setTimeout(() => onSignedIn(s));
    else if (s) session = s;
    else if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !s)) setTimeout(() => (session ? onSignedOut() : render()));
  });
}

boot();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
}
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
