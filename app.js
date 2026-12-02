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
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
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
const habitFields = (h) => ({ name: h.name, type: h.type, track: h.track, unit: h.unit || '', ask_photo: !!h.askPhoto, leaderboard: !!h.leaderboard, ...(canGoals() ? { week_goal: h.type === 'good' ? h.weekGoal || 0 : 0 } : {}) });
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
    habits: habits.filter((h) => h.group_id === g.id).map((h) => ({ id: h.id, name: h.name, type: h.type, track: h.track, unit: h.unit, askPhoto: h.ask_photo, leaderboard: h.leaderboard, weekGoal: h.week_goal || 0 })),
    lastSeen: prev?.groups.find((x) => x.id === g.id)?.lastSeen ?? Date.now(),
  })).sort((a, b) => gids.indexOf(a.id) - gids.indexOf(b.id));

  const propsBy = new Map(), commentsBy = new Map();
  for (const p of props) (propsBy.get(p.log_id) || propsBy.set(p.log_id, []).get(p.log_id)).push(p.user_id);
  for (const c of comments) (commentsBy.get(c.log_id) || commentsBy.set(c.log_id, []).get(c.log_id)).push({ id: c.id, memberId: c.user_id, text: c.text, ts: Date.parse(c.created_at) });
  st.logs = logs.map((l) => ({
    id: l.id, groupId: l.group_id, habitId: l.habit_id, memberId: l.user_id, ts: Date.parse(l.ts),
    note: l.note, amount: l.amount, photo: l.photo, photos: l.photos || [], editedAt: l.edited_at ? Date.parse(l.edited_at) : null, props: propsBy.get(l.id) || [], comments: commentsBy.get(l.id) || [],
  }));
  // Several photos per post need a database update; until it has run, posts take one.
  st.canPhotos = logs.length ? 'photos' in logs[0] : !(await sb.from('logs').select('photos').limit(1)).error;
  // Editing posts and weekly goals need the 2 Dec database update; until it has run, both stay hidden.
  st.canEdit = logs.length ? 'edited_at' in logs[0] : !(await sb.from('logs').select('edited_at').limit(1)).error;
  st.canGoals = habits.length ? 'week_goal' in habits[0] : !(await sb.from('habits').select('week_goal').limit(1)).error;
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
    if (typing()) deferredRefresh = true; else renderMain();
  })();
  await refreshing;
  refreshing = null;
  if (refreshQueued) { refreshQueued = false; refresh(); }
}

// Re-render from the server when anything changes, but don't wipe out what someone is typing.
let refreshTimer = null, deferredRefresh = false;
const typing = () => document.activeElement?.closest('#app form, #app input, #app textarea');
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    if (typing()) { deferredRefresh = true; return; }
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
let push = null; // what push_status returns, plus `on`; null until the notifications update has run
const pushPlus = () => !!push && 'recapAt' in push; // recap, quiet hours and groups arrived in a later update

const deviceSub = async () => (PUSH_OK ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() : null);
async function saveSub(sub) {
  const k = sub.toJSON();
  must(await sb.rpc('push_subscribe', { p_endpoint: k.endpoint, p_p256dh: k.keys.p256dh, p_auth: k.keys.auth }));
}
async function savePushPrefs(p) {
  const tz = timeZone();
  if ('recapAt' in p) must(await sb.rpc('push_save', { p: { posts: p.posts, props: p.props, comments: p.comments, remindAt: p.remindAt || '', recapAt: p.recapAt || '', quietFrom: p.quietFrom || '', quietTo: p.quietTo || '', muted: p.muted || [], tz } }));
  else must(await sb.rpc('push_save_prefs', { p_posts: p.posts, p_props: p.props, p_comments: p.comments, p_remind_at: p.remindAt || '', p_tz: tz }));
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
  const tog = (k, label, on, id = '') => `<button type="button" class="toggle ${on ? 'on' : ''}" data-action="push-toggle" data-k="${k}" data-id="${id}" aria-pressed="${on}"><span>${label}</span><span class="check">${ICON.check}</span></button>`;
  const time = (k, label) => `<div class="push-time"><label for="push-${k}">${label}</label><input class="field" id="push-${k}" data-push="${k}" type="time" value="${esc(push[k])}" required></div>`;
  let body;
  if (!PUSH_OK) body = help(IOS && !INSTALLED() ? 'On iPhone, add Lock-In to your home screen first: in Safari, tap Share, then Add to Home Screen. Open it from there and come back here.' : 'This browser can’t show notifications. On iPhone you need iOS 16.4 or later.');
  else if (Notification.permission === 'denied') body = help('Notifications are blocked for Lock-In. Turn them on in your phone’s Settings, under Notifications, then come back.');
  else if (!push.key) body = help('Notifications are still being set up. Close this and try again in a minute.');
  else if (!push.on) body = `${help('Hear when friends lock in, and get a nudge when you haven’t. You choose which.')}<button class="btn-primary push-start" data-action="push-on" ${ui.sheet.busy ? 'disabled' : ''}>${ui.sheet.busy ? 'Turning on' : 'Turn on notifications'}</button>`;
  else body = `
    ${tog('posts', 'Friends’ posts', push.posts)}${tog('props', 'Props on your posts', push.props)}${tog('comments', pushPlus() ? 'Comments and replies' : 'Comments on your posts', push.comments)}
    ${pushPlus() ? help('Friends’ posts are gathered for 10 minutes and sent as one. Everything about you comes right away.') : ''}
    ${tog('remind', 'Daily reminder', !!push.remindAt)}
    ${push.remindAt ? time('remindAt', 'Remind me at') + help('Only if you haven’t locked in a good habit that day.') : ''}
    ${pushPlus() ? `${tog('recap', 'Yesterday’s stats', !!push.recapAt)}
    ${push.recapAt ? time('recapAt', 'Send them at') : ''}
    ${tog('quiet', 'Quiet hours', !!push.quietFrom)}
    ${push.quietFrom ? time('quietFrom', 'From') + time('quietTo', 'Until') + help('Anything sent in between waits until quiet hours end. Your reminder and stats still come at the times you chose.') : ''}
    <div class="label push-groups">Groups</div>
    ${S.groups.map((g) => tog('group', esc(g.name), !push.muted.includes(g.id), g.id)).join('')}` : ''}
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
const MAX_PHOTOS = 6;
const photosOf = (l) => (l.photos?.length ? l.photos : l.photo ? [l.photo] : []);
const canPhotos = () => !SYNC || !!S.canPhotos;
const canEdit = () => !SYNC || !!S.canEdit;
const canGoals = () => !SYNC || !!S?.canGoals;
async function dropPhotos(ids) {
  for (const id of ids) if (!S.logs.some((l) => photosOf(l).includes(id))) await DB.del('photos', id).catch(() => {});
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
// Weekly goal: days in the week with at least one post. 0 means no goal.
const goalOf = (h) => (h?.type === 'good' && canGoals() && h.weekGoal) || 0;
const goalDays = (h, memberId, ws = startOfWeek(Date.now())) => new Set(logsIn(ws, addDays(ws, 7), (l) => l.habitId === h.id && l.memberId === memberId).map((l) => dayKey(l.ts))).size;
const ring = (h, n, cls = '') => `<i class="ring ${inkOf(h).k} ${cls}" style="--p:${Math.min(1, n / goalOf(h))}" aria-hidden="true"></i>`;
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

// ---------------------------------------------------------------- money
// A habit tracked as an amount in a currency adds up. The daily recap (SQL money_of) reads amounts the same way.
const SIGN = { eur: '€', euros: '€', gbp: '£', pounds: '£', usd: '$', cad: '$', aud: '$', dollars: '$', dollar: '$', bucks: '$' };
const signOf = (h) => (h?.track === 'amount' ? (h.unit || '').match(/[$€£¥₩₹]/)?.[0] || SIGN[(h.unit || '').trim().toLowerCase()] || '' : '');
function moneyOf(amount) {
  let x = (String(amount).match(/\d[\d.,]*/)?.[0] || '').replace(/[.,]+$/, '');
  if (/,\d{1,2}$/.test(x) && !x.includes('.')) x = x.replace(/,(\d{1,2})$/, '.$1');
  return parseFloat(x.replace(/,/g, '')) || 0;
}
function fmtMoney(n, sign) {
  const v = Math.round(n * 100) / 100;
  return sign + v.toLocaleString(undefined, Number.isInteger(v) ? {} : { minimumFractionDigits: 2 });
}
const startOfMonth = (t, o = 0) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + o, 1).getTime(); };
const monthName = (t) => new Date(t).toLocaleDateString(undefined, { month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const sumMoney = (logs) => logs.reduce((n, l) => n + moneyOf(l.amount), 0);
// Everyone who logged it, best first: the least for a bad habit, the most for a good one.
function moneyRows(h, logs) {
  return G().memberIds.map((id) => { const mine = logs.filter((l) => l.memberId === id); return { id, n: sumMoney(mine), posts: mine.length }; })
    .filter((r) => r.posts).sort((a, b) => (h.type === 'good' ? b.n - a.n : a.n - b.n) || memberName(a.id).localeCompare(memberName(b.id)));
}
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// ---------------------------------------------------------------- UI state
const ui = {
  tab: 'today', view: null, filter: 'all', weekOffset: 0, lb: 'all', lbOpen: null, sheet: null,
  auth: { step: 'email', email: '', error: '', busy: false }, setup: { error: '', busy: false }, loadError: false,
  pendingJoin: null, pendingOpen: null,
  log: null, // the card on the press: what's being logged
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
  ui.filter = 'all'; ui.lb = 'all'; ui.lbOpen = null; ui.view = null;
  ui.monthOffset = 0; ui.dayFilter = null;
  save();
}

// ---------------------------------------------------------------- render: main
function render() { renderMain(); renderSheet(); }

function renderMain() {
  const app = $('#app');
  captureLogFields();
  captureComment();
  const strips = {};
  app.querySelectorAll('.strip').forEach((s) => { if (s.scrollLeft) strips[s.dataset.id] = s.scrollLeft; });
  // Don't swap the button out from under a finger, or the card out of a moving press.
  if (S && ui.tab === 'today' && !ui.view && $('#today')?.dataset.g === S.activeGroupId && (hold || ui.log?.busy)) { ui.stale = true; return; }
  ui.stale = false;
  if (SYNC && !sb) { app.innerHTML = renderSplash(ui.loadError ? 'Can’t reach Lock-In. Check your connection.' : ''); return; }
  if (SYNC && !session) { app.innerHTML = renderSignIn(); return; }
  if (!S) { app.innerHTML = SYNC ? renderSplash(ui.loadError ? 'Couldn’t load your groups.' : '') : renderOnboarding(); return; }
  if (SYNC && !member(S.meId).name) { app.innerHTML = renderNameStep(); return; }
  if (!S.groups.length) { app.innerHTML = renderFirstGroup(); return; }
  const view = ui.view && { post: renderPostPage, money: renderMoney, recap: renderRecap, wrap: renderWrap }[ui.view.kind]();
  if (!view) ui.view = null;
  const body = view || { today: renderToday, feed: renderFeed, stats: renderStats, group: renderGroup }[ui.tab]();
  app.innerHTML = body + (ui.view?.kind === 'post' ? '' : renderNav());
  hydratePhotos(app);
  app.querySelectorAll('.strip').forEach((s) => { if (strips[s.dataset.id]) s.scrollLeft = strips[s.dataset.id]; });
  mountPress();
}

function renderSplash(error) {
  return `<div class="stage"><div class="stage-form ${error ? '' : 'busy'}">${sealMark()}
    <h1 class="stage-title">${error ? esc(error) : 'One second.'}</h1>
    ${error ? '<button class="btn-primary" data-action="retry">Try again</button>' : '<p class="stage-hint">Getting your groups.</p>'}
  </div></div>`;
}

function renderSignIn() {
  const a = ui.auth;
  const email = a.step === 'email';
  return `<div class="stage">
    <form class="stage-form ${a.busy ? 'busy' : ''}" id="${email ? 'email-form' : 'code-form'}">
      ${sealMark()}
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
  return `<div class="stage">
    <form class="stage-form ${ui.setup.busy ? 'busy' : ''}" id="name-form">
      ${sealMark()}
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
  return `<div class="stage">
    <form class="stage-form ${s.busy ? 'busy' : ''}" id="first-join-form">
      ${sealMark()}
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
    ${b('today', 'Today')}
    ${b('feed', 'Feed')}
    ${b('stats', 'Stats')}
    ${b('group', 'Group')}
  </div></nav>`;
}

function renderOnboarding() {
  return `<div class="stage">
    <form class="stage-form" id="onboard-form">
      ${sealMark()}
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

function topBar() {
  const unread = activityItems().some((a) => a.ts > (G().lastSeen || 0));
  return `<header class="top">
      ${groupSwitcher()}
      <button class="icon-btn" data-action="open-activity" aria-label="Activity${unread ? ', new' : ''}">${ICON.bell}${unread ? '<span class="dot"></span>' : ''}</button>
    </header>`;
}

// ---------------------------------------------------------------- today: the seal press
function newLog() {
  const g = G(), first = g.habits.find((h) => h.type === 'good') || g.habits[0];
  return { gid: g.id, habitId: first?.id, note: '', amount: '', photos: [], also: [], busy: false, sealed: null };
}
function currentLog() {
  if (ui.log?.gid !== G().id || (!ui.log.sealed && !habitIn(G().id, ui.log.habitId))) ui.log = newLog();
  return ui.log;
}
const cardFor = (h) => ({ holder: member(S.meId).name, habit: h?.name || '', date: new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short' }), ink: inkOf(h).k });

// Put the 3D press (or, if it couldn't start, a picture of it) into the Today tab.
function mountPress() {
  const slot = $('#press-slot');
  if (!slot || !ui.log) return;
  const p = window.Press, sealed = ui.log.sealed;
  if (!p) { if (window.pressFailed) slot.innerHTML = `<img class="press-still ${sealed ? 'seal-still' : ''}" src="foil/${sealed ? `seal-${sealed.k}` : 'press'}.webp" alt="">`; return; }
  if (p.introducing) return;
  p.mount(slot);
  if (p.busy || ui.log.busy || sealed || hold) return;
  if (p.out || p.at) p.reset();
  p.set(cardFor(habitIn(G().id, ui.log.habitId)));
}

function renderToday() {
  const g = G(), sh = currentLog();
  const h = habitIn(g.id, sh.habitId);
  const chips = (type) => g.habits.filter((x) => x.type === type)
    .map((x) => `<button class="chip ${tone(x)} ${sh.habitId === x.id ? 'on' : ''}" data-action="pick-habit" data-id="${x.id}" aria-pressed="${sh.habitId === x.id}">${goalOf(x) ? ring(x, goalDays(x, S.meId)) : `<i class="${inkOf(x).k}"></i>`}${esc(x.name)}</button>`).join('');
  const ph = !h ? '' : h.track === 'amount' ? (signOf(h) ? `${signOf(h)}18` : `3 ${h.unit || ''}`.trim())
    : h.track === 'time' ? `20 ${h.unit || 'min'}` : h.unit ? `4 ${h.unit}` : '45 min';
  const targets = sh.habitId ? crossPostTargets(sh.habitId) : [];
  const sign = signOf(h), spent = sign ? sumMoney(S.logs.filter((l) => l.habitId === h.id && l.memberId === S.meId && l.ts >= startOfMonth(Date.now()))) : 0;
  const room = (canPhotos() ? MAX_PHOTOS : 1) - sh.photos.length;
  const last = S.logs.filter((l) => l.groupId === g.id && l.memberId === S.meId && H(l)).sort((a, b) => b.ts - a.ts)[0];
  const form = sh.sealed ? `<div class="sealed" role="status"><h1 class="big">${sh.sealed.type === 'good' ? 'Locked in.' : 'Owned it.'}</h1>
      <p>${esc(sh.sealed.name)}${sh.sealed.streak > 1 ? `, ${sh.sealed.streak} days in a row` : sh.sealed.type === 'good' ? ', sealed for today' : '. Tomorrow’s a new day.'}</p>
      <button class="btn-primary" data-action="next-card">Next card</button>
      <button class="link" data-action="see-feed">See it in the feed</button></div>`
    : !g.habits.length ? '<div class="empty"><b>No habits yet</b>Add one in the Group tab first.</div>'
    : `<div class="chips wrap">${chips('good')}${chips('bad')}</div>
      ${goalOf(h) ? `<p class="so-far">${goalLine(h)}</p>` : ''}
      ${sign ? `<p class="so-far">${h.type === 'bad' ? `You’ve spent <b>${fmtMoney(spent, sign)}</b> on this in` : `<b>${fmtMoney(spent, sign)}</b> so far in`} ${monthName(Date.now())}</p>` : ''}
      <label class="sr" for="log-note">What happened?</label>
      <textarea class="field line" id="log-note" maxlength="500" rows="1" placeholder="What happened?">${esc(sh.note || '')}</textarea>
      <div class="slip-row">
        <label class="sr" for="log-amount">Amount (optional)</label>
        <input class="field line" id="log-amount" maxlength="40" autocomplete="off" ${sign ? 'inputmode="decimal"' : ''} placeholder="${esc(ph)}" value="${esc(sh.amount || '')}">
        ${sh.photos.length ? '' : `<label class="slip-photo" for="photo-input">${ICON.camera}<span>${h && h.askPhoto ? 'Add photos' : 'Photos'}</span></label>`}
        <input id="photo-input" type="file" accept="image/*" ${room > 1 ? 'multiple' : ''} class="sr">
      </div>
      ${sh.photos.length ? `<div class="thumbs">${sh.photos.map((p, i) => `<div><img src="${p.url}" alt="Photo ${i + 1}"><button type="button" data-action="remove-photo" data-i="${i}" aria-label="Remove photo ${i + 1}"><span>${ICON.x}</span></button></div>`).join('')}${room > 0 ? `<label for="photo-input" class="add">${ICON.plus}<span class="sr">Add another photo</span></label>` : ''}</div>` : ''}
      ${targets.length ? `<div class="label also">Also post to</div>
        ${targets.map(({ g: tg }) => `<button type="button" class="toggle ${sh.also.includes(tg.id) ? 'on' : ''}" data-action="toggle-also" data-id="${tg.id}" aria-pressed="${sh.also.includes(tg.id)}"><span>${esc(tg.name)}</span><span class="check">${ICON.check}</span></button>`).join('')}` : ''}
      <button class="btn-primary hold ${inkOf(h).k}" data-hold aria-label="${h ? `Post ${esc(h.name)}` : 'Pick a habit first'}" ${h ? '' : 'disabled'}><i aria-hidden="true"></i><span>Hold to ${h?.type === 'bad' ? 'own it' : 'lock in'}</span></button>`;
  const lastMonth = startOfMonth(Date.now(), -1);
  const wrapCard = new Date().getDate() <= 7 && logsIn(lastMonth, startOfMonth(Date.now()), (l) => l.memberId === S.meId).length
    ? `<button class="wrap-card" data-action="open-wrap"><small>Your month</small><b>${esc(monthName(lastMonth))} is ready</b><span>See your wins, best streak and more ${ICON.right}</span></button>` : '';
  return `${topBar()}
    ${wrapCard}
    <div id="today" data-g="${g.id}">
      <div id="press-slot" class="press"></div>
      ${form}
    </div>
    ${renderCalendar()}
    ${last ? `<h2 class="latest">Latest seal</h2><article class="paper ${tone(H(last))}" data-action="open-post" data-id="${last.id}" tabindex="0" role="button" aria-label="Open your latest post">${paperBody(last)}</article>` : ''}`;
}

function goalLine(h) {
  const n = goalDays(h, S.meId), left = goalOf(h) - n;
  return `${esc(h.name)}: <b>${n} of ${goalOf(h)}</b> this week. ${left <= 0 ? 'Goal hit.' : `${left === 1 ? 'One' : left} more to hit your goal.`}`;
}

function renderFeed() {
  const g = G();
  const posts = groupLogs(g)
    .filter((l) => (ui.filter === 'all' || l.habitId === ui.filter) && (ui.dayFilter == null || startOfDay(l.ts) === ui.dayFilter))
    .sort((a, b) => b.ts - a.ts).slice(0, 80);
  const chip = (id, label, cls = '') => `<button class="chip ${cls} ${ui.filter === id ? 'on' : ''}" data-action="filter" data-id="${id}" aria-pressed="${ui.filter === id}">${esc(label)}</button>`;
  return `
    ${topBar()}
    <h1 class="big">Feed</h1>
    ${installPrompt ? `<div class="notice"><div><b>Install Lock-In</b>Add it to your home screen.</div><button class="btn-small" data-action="install">Install</button></div>` : ''}
    ${g.memberIds.length === 1 ? `<div class="notice"><div><b>It’s just you so far</b>Invite code ${esc(g.code)}</div><button class="btn-small" data-action="share">Invite</button></div>` : ''}
    <div class="chips">${chip('all', 'All')}${g.habits.map((h) => chip(h.id, h.name, tone(h))).join('')}</div>
    ${ui.dayFilter != null ? `<div class="day-filter"><b>${fmtLongDate(ui.dayFilter)}</b><button class="link" data-action="clear-day">Show all days</button></div>` : ''}
    <div class="feed">${posts.length ? posts.map(renderPost).join('') : `<div class="empty">${ui.dayFilter != null || ui.filter !== 'all' ? '<b>Nothing here</b>No posts match.' : `<b>Start the feed</b>Seal your first card on Today and it shows up here.`}</div>`}</div>
  `;
}

function avatar(id, size = '') {
  const tone = id === S.meId ? 'me' : ['a', 'b', 'c', 'd'][[...String(id)].reduce((n, c) => n + c.charCodeAt(0), 0) % 4];
  const m = member(id);
  const url = m.avatar && photoUrls.get(m.avatar);
  return `<div class="avatar ${size} t-${tone}">${esc(initials(m.name || '?'))}${m.avatar ? `<img data-avatar="${esc(m.avatar)}" ${url ? `src="${url}"` : ''} alt="">` : ''}</div>`;
}

// Bad habits are only an outline; good ones are solid.
const tone = (h) => (h?.type === 'bad' ? 'isbad' : 'isgood');
function photoStrip(l) {
  const ids = photosOf(l), many = ids.length > 1;
  if (!ids.length) return '';
  const one = (id, i) => `<div class="photo"><img data-photo="${esc(id)}" ${photoUrls.has(id) ? `src="${photoUrls.get(id)}"` : ''} alt="Photo${many ? ` ${i + 1}` : ''} for ${esc(H(l).name)}">${many ? `<span class="count">${i + 1} of ${ids.length}</span>` : ''}</div>`;
  return many ? `<div class="strip" data-id="${l.id}" tabindex="0" role="group" aria-label="${ids.length} photos">${ids.map(one).join('')}</div>` : one(ids[0], 0);
}
// The printed side of a card: what, when, and the seal, tilted the same way every time.
function paperBody(l) {
  const h = H(l);
  const streak = h.type === 'good' ? goodStreak(l.groupId, l.memberId, h.id, l.ts) : 0;
  const sign = signOf(h), month = startOfMonth(Date.now());
  const soFar = sign && moneyOf(l.amount) && l.ts >= month ? sumMoney(S.logs.filter((x) => x.habitId === h.id && x.memberId === l.memberId && x.ts >= month && x.ts <= l.ts)) : 0;
  const meta = [l.amount ? esc(l.amount) : '', soFar ? `${fmtMoney(soFar, sign)} this month` : '', streak > 1 ? `${streak}-day streak` : ''].filter(Boolean).join(', ');
  const tilt = [...String(l.id)].reduce((n, c) => n + c.charCodeAt(0), 0) % 31 - 15;
  return `${photoStrip(l)}
    <div class="print"><div>
      <dl><div><dt>Habit</dt><dd>${esc(h.name)}</dd></div><div><dt>Date</dt><dd>${esc(new Date(l.ts).toLocaleDateString(undefined, { day: '2-digit', month: 'short' }))}</dd></div></dl>
      ${l.note ? `<p class="note">${esc(l.note)}</p>` : ''}
      ${meta ? `<p class="meta">${meta}</p>` : ''}
    </div><img class="seal" src="foil/seal-${inkOf(h).k}.webp" alt="" style="--r:${tilt}deg"></div>`;
}

function renderPost(l) {
  const nc = l.comments.length, last = l.comments.at(-1);
  return `<article class="paper post ${tone(H(l))}" data-action="open-post" data-id="${l.id}">
    <div class="post-head">
      ${avatar(l.memberId, 'sm')}<b>${esc(memberName(l.memberId))}</b>
      <time>${timeAgo(l.ts)}${l.editedAt ? ' · Edited' : ''}</time>
    </div>
    ${paperBody(l)}
    <div class="post-actions">
      ${propButton(l)}
      <button class="act" data-action="open-post" data-id="${l.id}" data-focus="1">${ICON.chat}<span>${nc ? plural(nc, 'comment') : 'Comment'}</span></button>
    </div>
    ${last ? `<p class="last-comment"><b>${esc(memberName(last.memberId))}</b> ${commentText(last.text)}</p>` : ''}
  </article>`;
}

function propButton(l) {
  const on = l.props.includes(S.meId);
  return `<button class="act ${on ? 'on' : ''}" data-action="prop" data-id="${l.id}" ${l.memberId === S.meId ? 'disabled' : ''} aria-label="Props, ${l.props.length}" aria-pressed="${on}">${ICON.heart}<span>${l.props.length || ''}</span></button>`;
}
// A name at the start of a comment stands out when it belongs to someone here.
function commentText(text) {
  const hit = S.members.filter((m) => m.name && text.toLowerCase().startsWith('@' + m.name.toLowerCase()) && !/[\p{L}\p{N}]/u.test(text[m.name.length + 1] || ''))
    .sort((a, b) => b.name.length - a.name.length)[0];
  return hit ? `<i class="at">${esc(text.slice(0, hit.name.length + 1))}</i>${esc(text.slice(hit.name.length + 1))}` : esc(text);
}

// ---------------------------------------------------------------- pages that open on top of a tab
const backBar = (right = '') => `<header class="top"><button class="back" data-action="back">${ICON.left}Back</button>${right}</header>`;
function openView(view) {
  ui.view = { ...view, prev: ui.view, y: window.scrollY };
  if (ui.log?.sealed) ui.log = null;
  history.pushState({ view: true }, '');
  render(); window.scrollTo(0, 0);
}
function leaveView() {
  const v = ui.view;
  if (!v) return;
  ui.view = v.prev || null;
  render(); window.scrollTo(0, v.y || 0);
}

// A comment that starts with @Name answers that person's latest earlier comment, so it sits under it.
function threadOf(comments) {
  const top = [], kids = new Map();
  comments.forEach((c, i) => {
    const to = c.text.match(/^@(\S+)/)?.[1]?.toLowerCase();
    const parent = to && comments.slice(0, i).reverse().find((p) => (member(p.memberId).name || '').toLowerCase().split(/\s/)[0] === to && p.memberId !== c.memberId);
    const root = parent && (parent.root || parent);
    if (root) { c.root = root; kids.get(root.id).push(c); } else { c.root = null; top.push(c); kids.set(c.id, []); }
  });
  return top.flatMap((c) => [c, ...kids.get(c.id)]);
}
function renderPostPage() {
  const v = ui.view, l = S.logs.find((x) => x.id === v.id), h = l && H(l);
  if (!h) return '';
  const mine = l.memberId === S.meId;
  const label = mine ? 'Add a comment' : `Comment to ${esc(memberName(l.memberId))}`;
  const list = threadOf(l.comments.map((c) => ({ ...c })));
  return `${backBar(mine ? `<span class="top-links">${canEdit() ? `<button class="link" data-action="edit-post" data-id="${l.id}">Edit</button>` : ''}<button class="link" data-action="delete-log" data-id="${l.id}">Delete</button></span>` : '')}
    <article class="paper post ${tone(h)}" id="post" data-id="${l.id}">
      <div class="post-head">${avatar(l.memberId, 'sm')}<b>${esc(memberName(l.memberId))}</b><time>${timeAgo(l.ts)}${l.editedAt ? ' · Edited' : ''}</time></div>
      ${paperBody(l)}
      <div class="post-actions">${propButton(l)}<span class="props">${l.props.length ? esc(l.props.map(memberName).join(', ')) : mine ? 'No props yet' : 'Give props'}</span></div>
      <div class="notes">
        ${list.map((c) => `<div class="note-c ${c.root ? 'reply' : ''}">${avatar(c.memberId, 'xs')}<div>
          <p><b>${esc(memberName(c.memberId))}</b> ${commentText(c.text)}</p>
          <small>${timeAgo(c.ts)}${c.memberId === S.meId ? `<button class="link" data-action="delete-comment" data-id="${c.id}">Delete</button>` : `<button class="link" data-action="reply" data-name="${esc((member(c.memberId).name || '').split(/\s/)[0])}">Reply</button>`}</small>
        </div></div>`).join('')}
        <form class="comment-form" data-log="${l.id}">
          ${avatar(S.meId, 'xs')}
          <input id="comment-text" name="text" placeholder="${label}" aria-label="${label}" maxlength="280" autocomplete="off" enterkeyhint="send" value="${esc(v.draft || '')}">
          <button type="submit" ${v.busy ? 'disabled' : ''}>Post</button>
        </form>
      </div>
    </article>`;
}
function captureComment() {
  const el = $('#comment-text');
  if (el && ui.view?.kind === 'post' && el.form.dataset.log === ui.view.id) ui.view.draft = el.value;
}
async function sendComment(text, typed) {
  const v = ui.view;
  text = text.trim().slice(0, 280);
  if (!text || v?.kind !== 'post' || v.busy) return;
  const find = () => S?.logs.find((x) => x.id === v.id);
  const l = find(), c = { id: uid(), memberId: S.meId, text, ts: Date.now() };
  if (!l) return;
  v.busy = true;
  const ok = await remote(async () => must(await sb.from('comments').insert({ id: c.id, log_id: l.id, group_id: l.groupId, user_id: S.meId, text })));
  v.busy = false;
  const now = find(); // a live refresh may have replaced everything
  if (ok && now && !now.comments.some((x) => x.id === c.id)) now.comments.push(c);
  if (ok) await save();
  if (ui.view !== v) { render(); return; }
  captureComment();
  // Clear what was sent, but keep anything typed since.
  if (ok && typed) { if (v.draft.trim() === text) v.draft = ''; $('#comment-text').value = v.draft; }
  const before = $('#comment-text')?.getBoundingClientRect().top;
  renderMain();
  const box = $('#comment-text');
  if (box && before != null) window.scrollBy(0, box.getBoundingClientRect().top - before);
  if (typed) box?.focus({ preventScroll: true });
}

// Months older than the synced 70 days are fetched when someone looks at them.
const moneyCache = new Map();
async function loadMoney(h, from, to) {
  const key = h.id + from;
  moneyCache.set(key, 'loading');
  try {
    const rows = await fetchAll(() => sb.from('logs').select('id,user_id,ts,note,amount').eq('habit_id', h.id).gte('ts', new Date(from).toISOString()).lt('ts', new Date(to).toISOString()).order('ts', { ascending: false }).order('id'));
    moneyCache.set(key, rows.map((l) => ({ id: l.id, memberId: l.user_id, ts: Date.parse(l.ts), note: l.note, amount: l.amount })));
  } catch (e) { console.warn(e); moneyCache.set(key, 'failed'); }
  if (ui.view?.kind === 'money') renderMain();
}
function renderMoney() {
  const v = ui.view, h = habitIn(G().id, v.habitId), sign = signOf(h);
  if (!sign) return '';
  const from = startOfMonth(Date.now(), v.month), to = startOfMonth(Date.now(), v.month + 1);
  let logs = S.logs.filter((l) => l.habitId === h.id && l.ts >= from && l.ts < to).sort((a, b) => b.ts - a.ts), state = '';
  if (SYNC && v.month < -1) {
    const got = moneyCache.get(h.id + from);
    if (Array.isArray(got)) logs = got;
    else { logs = []; state = got === 'failed' ? 'Couldn’t load this month. Check your connection.' : 'Loading'; if (!got) loadMoney(h, from, to); }
  }
  const mine = logs.filter((l) => l.memberId === S.meId), rows = moneyRows(h, logs), max = Math.max(1, ...rows.map((r) => r.n));
  const prev = startOfMonth(Date.now(), -1);
  const before = v.month === 0 ? sumMoney(S.logs.filter((l) => l.habitId === h.id && l.memberId === S.meId && l.ts >= prev && l.ts < from)) : 0;
  return `${backBar(`<div class="month-nav"><button data-action="money-month" data-d="-1" aria-label="Previous month" ${v.month <= -24 ? 'disabled' : ''}>${ICON.left}</button><span>${monthName(from)}</span><button data-action="money-month" data-d="1" aria-label="Next month" ${v.month >= 0 ? 'disabled' : ''}>${ICON.right}</button></div>`)}
    <h1 class="big">${esc(h.name)}</h1>
    ${state ? `<p class="sub">${state}</p>` : `<div class="money-total ${inkOf(h).k}">${fmtMoney(sumMoney(mine), sign)}</div>
    <p class="sub">Your total${v.month === 0 ? ' so far this month' : ''}${before ? `. ${monthName(prev)} came to ${fmtMoney(before, sign)}` : ''}.</p>
    <div class="block"><h3>Leaderboard</h3>${rows.length ? `<div class="sub">${h.type === 'good' ? 'Highest first' : 'Least spent first'}</div>
      ${rows.map((r) => `<div class="lb money ${r.id === S.meId ? 'me' : ''}"><span class="nm">${esc(memberName(r.id))}</span><div class="bar ${inkOf(h).k}">${r.n ? `<i style="width:${(r.n / max) * 100}%"></i>` : ''}</div><span class="val">${fmtMoney(r.n, sign)}</span></div>`).join('')}`
      : '<div class="sub">Nobody logged this in that month.</div>'}</div>
    ${mine.length ? `<div class="block"><h3>What added up</h3>${mine.map((l) => {
      const row = `<span>${esc(fmtDate(l.ts))}${l.note ? `, ${esc(l.note)}` : ''}</span><span>${moneyOf(l.amount) ? fmtMoney(moneyOf(l.amount), sign) : 'No amount'}</span>`;
      return S.logs.some((x) => x.id === l.id) ? `<button class="list-btn sum" data-action="open-post" data-id="${l.id}">${row}</button>` : `<div class="list-btn sum static">${row}</div>`;
    }).join('')}</div>` : ''}`}`;
}

function renderRecap() {
  const g = G(), from = ui.view.day, to = addDays(from, 1);
  const logs = logsIn(from, to), mine = logs.filter((l) => l.memberId === S.meId);
  const wins = mine.filter((l) => H(l).type === 'good').length, slips = mine.length - wins;
  const rows = g.memberIds.map((id) => ({ id, n: logs.filter((l) => l.memberId === id && H(l).type === 'good').length }))
    .sort((a, b) => b.n - a.n || memberName(a.id).localeCompare(memberName(b.id)));
  const max = Math.max(1, ...rows.map((r) => r.n));
  const money = g.habits.map((h) => ({ h, sign: signOf(h), n: sumMoney(mine.filter((l) => l.habitId === h.id)) })).filter((x) => x.sign && x.n);
  return `${backBar(`<span class="sub">${esc(fmtLongDate(from))}</span>`)}
    <h1 class="big">${from === addDays(startOfDay(Date.now()), -1) ? 'Yesterday' : 'That day'}</h1>
    <p class="sub recap-group">${esc(g.name)}</p>
    <div class="totals"><div class="k0"><b>${wins}</b><span>${wins === 1 ? 'win' : 'wins'}</span></div><div class="kb"><b>${slips}</b><span>${slips === 1 ? 'slip' : 'slips'}</span></div></div>
    <div class="block"><h3>Wins</h3>${rows.map((r) => `<div class="lb ${r.id === S.meId ? 'me' : ''}"><span class="nm">${esc(memberName(r.id))}</span><div class="bar k0">${r.n ? `<i style="width:${(r.n / max) * 100}%"></i>` : ''}</div><span class="val">${r.n}</span></div>`).join('')}</div>
    ${money.length ? `<div class="block"><h3>Money</h3>${money.map((x) => `<button class="list-btn" data-action="open-money" data-id="${x.h.id}"><span>${esc(x.h.name)}</span><span>${fmtMoney(x.n, x.sign)}</span></button>`).join('')}</div>` : ''}
    <button class="btn-secondary" data-action="day" data-t="${from}">See that day in the feed</button>`;
}

// Where a tapped notification leads: post/ID, feed/GROUP, recap/GROUP/DATE or today.
function openTarget(path) {
  const [kind, id, date] = String(path).split('/');
  const l = kind === 'post' && S.logs.find((x) => x.id === id);
  const gid = l ? l.groupId : id;
  if (ui.log?.busy || !S.groups.length) return;
  ui.sheet = null; ui.view = null;
  if (kind !== 'today' && groupById(gid) && gid !== S.activeGroupId) switchGroup(gid);
  ui.tab = kind === 'today' ? 'today' : kind === 'recap' ? 'stats' : 'feed';
  ui.filter = 'all'; ui.dayFilter = null;
  if (ui.log?.sealed) ui.log = null;
  render(); window.scrollTo(0, 0);
  if (l) openView({ kind: 'post', id });
  else if (kind === 'post') toast('That post isn’t there anymore');
  else if (kind === 'recap' && groupById(gid) && /^\d{4}-\d\d-\d\d$/.test(date)) { const [y, m, d] = date.split('-').map(Number); openView({ kind: 'recap', day: new Date(y, m - 1, d).getTime() }); }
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
    return `<div class="name ${tone(h)}">${esc(h.name)}</div>${cells}`;
  }).join('');

  const streaks = g.habits.map((h) => {
    if (h.type === 'good') { const n = goodStreak(g.id, S.meId, h.id); return n ? { n, label: h.name, k: inkOf(h).k } : null; }
    const n = cleanStreak(g.id, S.meId, h.id);
    return n ? { n, label: /^ate /i.test(h.name) ? `No ${h.name.toLowerCase().replace(/^ate /, 'eating ')}` : `Clean from ${h.name.toLowerCase()}`, k: inkOf(h).k } : null;
  }).filter(Boolean).sort((a, b) => b.n - a.n);

  const goals = g.habits.filter(goalOf);
  const goalsBlock = goals.length ? `<div class="block"><h3>Goals</h3>${goals.map((h) => {
    const n = goalDays(h, S.meId, ws), gl = goalOf(h), hit = g.memberIds.filter((id) => goalDays(h, id, ws) >= gl);
    return `<div class="goal-row">${ring(h, n, 'big')}<div><b>${esc(h.name)}</b><small>${n >= gl ? 'Goal hit' : ui.weekOffset ? 'Missed' : `${gl - n} more to go`}</small></div><span class="val">${n} of ${gl}</span></div>
      ${g.memberIds.length > 1 ? `<div class="goal-who">${hit.length ? `<span>Hit it</span>${hit.map((id) => `<span class="pal">${avatar(id, 'xs')}${esc(memberName(id))}</span>`).join('')}` : `<span>Nobody’s hit it ${ui.weekOffset ? 'that week' : 'yet'}</span>`}</div>` : ''}`;
  }).join('')}</div>` : '';

  return `
    <header class="top">${groupSwitcher()}</header>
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
    <button class="list-btn recap-link" data-action="open-recap"><span>Yesterday’s stats</span>${ICON.right}</button>
    <button class="list-btn recap-link" data-action="open-wrap"><span>${esc(monthName(startOfMonth(Date.now(), -1)))} wrap-up</span>${ICON.right}</button>
    ${renderMoneyCards()}
    <div class="block">
      <div class="hgrid"><h3>Habits</h3>${'MTWTFSS'.split('').map((d) => `<div class="dow">${d}</div>`).join('')}${grid}</div>
    </div>
    ${ui.weekOffset === 0 ? `<div class="block"><h3>Streaks</h3>${streaks.length
      ? `<div class="streaks">${streaks.slice(0, 4).map((s) => `<div class="streak ${s.k}"><img src="foil/seal-${s.k}.webp" alt=""><div><b>${plural(s.n, 'day')}</b><small>${esc(s.label)}</small></div></div>`).join('')}</div>`
      : '<div class="sub">Log a habit two days in a row to start a streak.</div>'}</div>` : ''}
    ${goalsBlock}
    ${renderLeaderboard(ws)}
  `;
}

// One table: everyone's week as seven dots and a total. "All habits" scores a point per win and takes one off per slip.
function renderLeaderboard(ws) {
  const g = G(), lbHabits = g.habits.filter((h) => h.leaderboard);
  if (!lbHabits.length) return '';
  if (ui.lb !== 'all' && !lbHabits.some((h) => h.id === ui.lb)) ui.lb = 'all';
  const h = ui.lb === 'all' ? null : habitIn(g.id, ui.lb), we = addDays(ws, 7);
  const days = [...Array(7)].map((_, i) => dayKey(addDays(ws, i)));
  const rows = g.memberIds.map((id) => {
    const wk = logsIn(ws, we, (l) => l.memberId === id && (h ? l.habitId === h.id : H(l).leaderboard));
    const good = h ? wk : wk.filter((l) => H(l).type === 'good');
    const on = new Set(good.map((l) => dayKey(l.ts)));
    const by = lbHabits.map((x) => ({ x, n: wk.filter((l) => l.habitId === x.id).length })).filter((b) => b.n);
    return { id, n: h ? wk.length : good.length - (wk.length - good.length), dots: days.map((d) => on.has(d)), by };
  });
  const better = (a, b) => (h?.type === 'bad' ? a.n - b.n : b.n - a.n);
  rows.sort((a, b) => better(a, b) || memberName(a.id).localeCompare(memberName(b.id)));
  const first = rows[0], tied = rows.filter((r) => r.n === first.n), me = rows.find((r) => r.id === S.meId);
  const level = me && rows.filter((r) => r !== me && r.n === me.n);
  const lines = [];
  if (rows.length > 1 && rows.some((r) => r.n)) {
    if (tied.length === 1) lines.push(`${first.id === S.meId ? 'You lead' : `${esc(memberName(first.id))} leads`} by ${Math.abs(first.n - rows[1].n)}.`);
    else lines.push(`${tied.length === rows.length ? 'Everyone’s level' : `${tied.map((r) => esc(memberName(r.id))).join(' and ').replace(/^You and (.*)$/, 'You and $1')} are level at the top`}.`);
    if (level?.length && tied.length === 1 && me !== first) lines.push(`You’re level with ${level.map((r) => esc(memberName(r.id))).join(' and ')}.`);
  }
  const chip = (id, label, cls = '') => `<button class="chip ${cls} ${ui.lb === id ? 'on' : ''}" data-action="lb-pick" data-id="${id}" aria-pressed="${ui.lb === id}">${esc(label)}</button>`;
  return `<div class="block">
    <h3>Leaderboard</h3>
    <div class="chips lb-chips">${chip('all', 'All habits')}${lbHabits.map((x) => chip(x.id, x.name, tone(x))).join('')}</div>
    <div class="sub">${h ? (h.type === 'bad' ? 'Fewer is better' : 'Posts this week') : 'A point for each win, minus one for each slip'}</div>
    <div class="stand">
      <div class="stand-head"><span></span><span></span><span class="days" aria-hidden="true">${'MTWTFSS'.split('').map((d) => `<i>${d}</i>`).join('')}</span><span>${h ? 'Total' : 'Score'}</span></div>
      ${rows.map((r, i) => {
        const open = !h && ui.lbOpen === r.id;
        const place = i && better(r, rows[i - 1]) === 0 ? '=' : i + 1;
        const inner = `<span class="rk">${place}</span><span class="who">${avatar(r.id, 'xs')}<span>${esc(memberName(r.id))}</span></span>
          <span class="days" aria-label="${r.dots.filter(Boolean).length} of 7 days">${r.dots.map((d) => `<i class="${d ? 'on' : ''}"></i>`).join('')}</span><b>${r.n}</b>`;
        return `${h ? `<div class="srow ${r.id === S.meId ? 'me' : ''} ${inkOf(h).k}">${inner}</div>`
          : `<button class="srow ${r.id === S.meId ? 'me' : ''}" data-action="lb-open" data-id="${r.id}" aria-expanded="${open}">${inner}</button>`}
          ${open ? `<div class="brk">${r.by.length ? r.by.map((b) => `<span class="${tone(b.x)}"><i class="${inkOf(b.x).k}"></i>${esc(b.x.name)} ${b.x.type === 'bad' ? `−${b.n}` : b.n}</span>`).join('') : '<span>Nothing yet this week</span>'}</div>` : ''}`;
      }).join('')}
    </div>
    ${lines.length ? `<p class="sub lb-note">${lines.join(' ')}</p>` : ''}
  </div>`;
}

// ---------------------------------------------------------------- monthly wrap-up
function bestRun(set, from, to) {
  let best = 0, n = 0;
  for (let d = from; d < to; d = addDays(d, 1)) { n = set.has(dayKey(d)) ? n + 1 : 0; best = Math.max(best, n); }
  return best;
}
function renderWrap() {
  const g = G(), from = ui.view.month, to = startOfMonth(from, 1), prevFrom = startOfMonth(from, -1);
  const of = (id, a = from, b = to) => logsIn(a, b, (l) => l.memberId === id);
  const mine = of(S.meId), good = mine.filter((l) => H(l).type === 'good'), slips = mine.length - good.length;
  const streak = g.habits.filter((h) => h.type === 'good').map((h) => ({ h, n: bestRun(new Set(good.filter((l) => l.habitId === h.id).map((l) => dayKey(l.ts))), from, to) })).sort((a, b) => b.n - a.n)[0];
  const wins = g.memberIds.map((id) => ({ id, n: of(id).filter((l) => H(l).type === 'good').length })).sort((a, b) => b.n - a.n);
  const place = 1 + wins.filter((w) => w.n > good.length).length;
  const top = mine.filter((l) => l.props.length).sort((a, b) => b.props.length - a.props.length || photosOf(b).length - photosOf(a).length || b.ts - a.ts)[0];
  const byHabit = g.habits.filter((h) => h.type === 'good').map((h) => ({ h, n: good.filter((l) => l.habitId === h.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...byHabit.map((x) => x.n));
  const money = g.habits.filter(signOf).map((h) => {
    const rows = moneyRows(h, logsIn(from, to, (l) => l.habitId === h.id)), me = rows.find((r) => r.id === S.meId);
    return me && { h, me, place: 1 + rows.filter((r) => (h.type === 'good' ? r.n > me.n : r.n < me.n)).length, of: rows.length };
  }).filter(Boolean);
  // Posts are only loaded for the last 70 days, so compare with the month before only when it's all here.
  const before = of(S.meId, prevFrom, from), prevSlips = before.length && (!SYNC || prevFrom >= Date.now() - 70 * DAY) ? before.filter((l) => H(l).type === 'bad').length : null;
  const name = monthName(from);
  if (!mine.length) return `${backBar()}<div class="empty"><b>Nothing in ${esc(name)}</b>Post this month and next month’s wrap-up fills itself in.</div>`;
  return `${backBar(`<span class="sub">${esc(g.name)}</span>`)}
    <div class="wrap-page">
      <p class="wrap-kicker">Your ${esc(name)}</p>
      <div class="wrap-big"><b>${good.length}</b><span>${good.length === 1 ? 'win' : 'wins'}</span></div>
      <div class="wrap-two">
        ${streak?.n ? `<div><b>${streak.n}</b><span>day best streak</span><small>${esc(streak.h.name)}</small></div>` : ''}
        ${wins.length > 1 ? `<div><b>${ordinal(place)}</b><span>of ${wins.length} in the group</span><small>${place === 1 ? 'Most wins' : `${esc(memberName(wins[0].id))} ${wins[0].id === S.meId ? 'were' : 'was'} 1st`}</small></div>` : ''}
      </div>
      ${top ? `<h2 class="latest">Your most-propped post</h2><article class="paper ${tone(H(top))}" data-action="open-post" data-id="${top.id}" tabindex="0" role="button">${paperBody(top)}<p class="meta">${plural(top.props.length, 'prop')}</p></article>` : ''}
      ${byHabit.length ? `<div class="block"><h3>By habit</h3>${byHabit.map((x) => `<div class="lb me"><span class="nm">${esc(x.h.name)}</span><div class="bar ${inkOf(x.h).k}"><i style="width:${(x.n / max) * 100}%"></i></div><span class="val">${x.n}</span></div>`).join('')}</div>` : ''}
      ${money.length ? `<div class="block"><h3>Money</h3>${money.map((m) => `<div class="wrap-line"><span>${esc(m.h.name)}</span><span><b>${fmtMoney(m.me.n, signOf(m.h))}</b>${m.of > 1 ? `, ${ordinal(m.place)} ${m.h.type === 'bad' ? 'least' : 'most'} of ${m.of}` : ''}</span></div>`).join('')}</div>` : ''}
      <div class="block"><h3>Slips</h3><p class="wrap-slips">${slips}${prevSlips != null ? `<span>${slips < prevSlips ? `down from ${prevSlips}` : slips > prevSlips ? `up from ${prevSlips}` : 'same as'} in ${esc(monthName(prevFrom))}</span>` : ''}</p></div>
    </div>`;
}

function renderMoneyCards() {
  const g = G(), from = startOfMonth(Date.now()), list = g.habits.filter(signOf);
  if (!list.length) return '';
  return `<div class="block"><div class="card-head"><h3>Money so far</h3><span class="sub">${monthName(from)}</span></div>
    ${list.map((h) => {
      const rows = moneyRows(h, logsIn(from, Infinity, (l) => l.habitId === h.id)), me = rows.find((r) => r.id === S.meId);
      const place = me && 1 + rows.filter((r) => (h.type === 'good' ? r.n > me.n : r.n < me.n)).length;
      return `<button class="paper money-card ${tone(h)}" data-action="open-money" data-id="${h.id}"><span class="row"><b>${esc(h.name)}</b><span>${me && rows.length > 1 ? `${ordinal(place)} of ${rows.length}` : ''}${ICON.right}</span></span>
        <strong class="${inkOf(h).k}">${fmtMoney(me?.n || 0, signOf(h))}</strong><span class="sub">${me ? `${plural(me.posts, 'post')} this month` : 'Nothing yet this month'}</span></button>`;
    }).join('')}</div>`;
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
    ${g.habits.map((h) => `<button class="habit-row ${tone(h)}" data-action="edit-habit" data-id="${h.id}">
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
  root.innerHTML = { habit: sheetHabit, edit: sheetEdit, activity: sheetActivity, groups: sheetGroups, 'new-group': sheetNewGroup, join: sheetJoin, pfp: sheetPfp, push: sheetPush }[sh.kind](sh);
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
    ${d.type === 'good' && canGoals() ? `<div class="label">Weekly goal</div>
    <div class="stepper">
      <button type="button" data-action="goal" data-d="-1" aria-label="Fewer days" ${d.weekGoal ? '' : 'disabled'}>−</button>
      <b>${d.weekGoal || 'Off'}</b>
      <button type="button" data-action="goal" data-d="1" aria-label="More days" ${d.weekGoal >= 7 ? 'disabled' : ''}>+</button>
      <span>${d.weekGoal ? `day${d.weekGoal > 1 ? 's' : ''} a week` : 'No goal'}</span>
    </div>
    <p class="hint">Everyone sees their own progress, and Stats shows who hit it.</p>` : ''}
    <div class="label">Track it as</div>
    <div class="seg">${seg('checkin', 'Check-in')}${seg('amount', 'Amount')}${seg('time', 'Time')}</div>
    ${d.track !== 'checkin' ? `<label class="label" for="h-unit">Unit</label>
      <input class="field" id="h-unit" data-k="unit" maxlength="12" placeholder="${d.track === 'amount' ? '$, meals, km' : 'min or hours'}" value="${esc(d.unit)}">${d.track === 'amount' ? '<p class="hint">Use $ (or € or £) and Lock-In adds it up each month.</p>' : ''}` : ''}
    <div class="label">Posts</div>
    ${tog('askPhoto', 'Ask for a photo')}
    ${tog('leaderboard', 'Show on leaderboard')}
    ${!sh.editId ? '' : canDeleteHabit(G(), sh.editId) ? '<button class="btn-secondary btn-danger" data-action="delete-habit">Delete habit</button>' : '<p class="note-box">Friends have posted to this habit, so only the group’s creator can delete it.</p>'}
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="save-habit">${sh.editId ? 'Save changes' : `Add habit to ${esc(G().name)}`}</button></div></div>`;
}

function sheetEdit(sh) {
  const l = S.logs.find((x) => x.id === sh.id), h = l && H(l);
  if (!h) return '';
  const room = (canPhotos() ? MAX_PHOTOS : 1) - sh.photos.length, sign = signOf(h);
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('Edit post')}
    <p class="hint">${esc(h.name)} · ${esc(fmtLongDate(l.ts))}. The habit and day stay as posted.</p>
    <label class="label" for="e-note">Note</label>
    <textarea class="field" id="e-note" maxlength="500" rows="3" placeholder="What happened?">${esc(sh.note)}</textarea>
    <label class="label" for="e-amount">Amount</label>
    <input class="field" id="e-amount" maxlength="40" autocomplete="off" ${sign ? 'inputmode="decimal"' : ''} placeholder="Optional" value="${esc(sh.amount)}">
    <div class="label">Photos</div>
    <div class="thumbs">${sh.photos.map((p, i) => `<div><img ${p.url ? `src="${p.url}"` : `data-photo="${esc(p.id)}" ${photoUrls.has(p.id) ? `src="${photoUrls.get(p.id)}"` : ''}`} alt="Photo ${i + 1}"><button type="button" data-action="edit-remove-photo" data-i="${i}" aria-label="Remove photo ${i + 1}"><span>${ICON.x}</span></button></div>`).join('')}${room > 0 ? `<label for="edit-photo-input" class="add">${ICON.plus}<span class="sr">Add a photo</span></label>` : ''}</div>
    <input id="edit-photo-input" type="file" accept="image/*" ${room > 1 ? 'multiple' : ''} class="sr">
  </div></div>
  <div class="sheet-foot"><div><button class="btn-primary" data-action="save-edit" ${sh.busy ? 'disabled' : ''}>${sh.busy ? 'Saving' : 'Save changes'}</button></div></div>`;
}
function captureEdit() {
  const sh = ui.sheet;
  if (sh?.kind !== 'edit') return;
  sh.note = $('#e-note')?.value ?? sh.note;
  sh.amount = $('#e-amount')?.value ?? sh.amount;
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
      l.comments.filter((c) => c.memberId !== S.meId).forEach((c) => items.push({ id: l.id, ts: c.ts, who: c.memberId, text: `commented on your ${h.name} post: “${c.text}”` }));
    } else {
      const first = l.comments.find((c) => c.memberId === S.meId);
      if (first) l.comments.filter((c) => c.memberId !== S.meId && c.ts > first.ts).forEach((c) => items.push({ id: l.id, ts: c.ts, who: c.memberId, text: `replied on ${l.memberId === c.memberId ? 'their' : `${memberName(l.memberId)}’s`} ${h.name} post: “${c.text}”` }));
      items.push({ id: l.id, ts: l.ts, who: l.memberId, text: h.type === 'good' ? `logged ${h.name}` : `slipped: ${h.name}` });
    }
  }
  return items.filter((i) => i.ts <= Date.now() + 60e3).sort((a, b) => b.ts - a.ts).slice(0, 40);
}

function sheetActivity() {
  const items = activityItems();
  return `<div class="sheet"><div class="sheet-inner">
    ${sheetHead('Activity', 'Close')}
    <div class="sub" style="margin:-8px 0 8px">${esc(G().name)}</div>
    ${items.length ? items.map((a) => `<button class="activity" data-action="open-post" data-id="${a.id}">${avatar(a.who)}
      <span><span class="p"><b>${esc(memberName(a.who))}</b> ${esc(a.text)}</span><small>${timeAgo(a.ts)}</small></span></button>`).join('')
      : '<div class="empty"><b>All quiet</b>Activity from your group shows up here.</div>'}
  </div></div>`;
}

// Photos load as they come near the screen.
let seen = null;
async function fillPhoto(img) {
  const url = await photoUrl(img.dataset.photo);
  if (url) img.src = url; else img.closest('.photo')?.classList.add('missing');
}
async function hydratePhotos(root) {
  seen?.disconnect();
  for (const img of root.querySelectorAll('img[data-photo]:not([src])')) {
    if (window.IntersectionObserver) (seen ||= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); fillPhoto(e.target); } }), { rootMargin: '500px' })).observe(img);
    else fillPhoto(img);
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

// ---------------------------------------------------------------- foil
// Each habit gets its own foil: a color (k0-k2, or kb for bad) and a pattern. Pictures are made by tools/foil.html.
// The first nine good habits in a group all differ.
function inkOf(h) {
  if (!h) return { k: 'k0', r: 0 };
  if (h.type === 'bad') return { k: 'kb', r: 3 };
  const list = S.groups.find((g) => g.habits.some((x) => x.id === h.id))?.habits.filter((x) => x.type === 'good') || [];
  const i = Math.max(0, list.findIndex((x) => x.id === h.id));
  return { k: 'k' + (i % 3), r: (i + Math.floor(i / 3)) % 3 };
}
const rosette = (h, cls = '') => { const { k, r } = inkOf(h); return `<img class="ros ${cls}" src="foil/day-${k}-${r}.webp" alt="">`; };
const sealMark = () => '<img class="seal-mark" src="foil/seal-k0.webp" alt="">';
// Hold to bring the press down. Keyboard and assistive tech press it normally; a tap asks for a second tap.
const HOLD_MS = 700;
let hold = null, lastTap = 0;
function endHold(e) {
  if (!hold || (e && e.pointerId !== hold.id)) return;
  const { el, done } = hold;
  cancelAnimationFrame(hold.raf);
  hold = null;
  el.style.setProperty('--k', 0);
  if (done) return;
  window.Press?.release();
  if (ui.stale) renderMain();
  if (!e || e.type !== 'pointerup') return;
  if (Date.now() - lastTap < 2600) { lastTap = 0; actions['post-log'](); } else { lastTap = Date.now(); toast('Hold it down, or tap again'); }
}
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-hold]');
  if (!el || el.disabled || e.button || hold || window.Press?.busy || ui.log?.busy) return;
  document.activeElement?.blur?.();
  const t0 = performance.now();
  hold = { el, id: e.pointerId, done: false };
  const step = () => {
    if (!hold) return;
    const k = Math.min(1, (performance.now() - t0) / HOLD_MS);
    el.style.setProperty('--k', k);
    window.Press?.lever(k);
    if (k < 1) { hold.raf = requestAnimationFrame(step); return; }
    hold.done = true;
    endHold();
    actions['post-log']();
  };
  hold.raf = requestAnimationFrame(step);
});
document.addEventListener('pointerup', endHold);
document.addEventListener('pointercancel', endHold);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
document.addEventListener('click', (e) => { // detail 0 = keyboard or assistive tech
  const el = e.target.closest('[data-hold]');
  if (el && !el.disabled && e.detail === 0) actions['post-log']();
});

// ---------------------------------------------------------------- month of seals
// Synced data goes back 70 days, which always covers this month and last month in full.
const fmtLongDate = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
function renderCalendar() {
  const now = new Date(), today = startOfDay(now);
  const first = new Date(now.getFullYear(), now.getMonth() + ui.monthOffset, 1);
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const day = (i) => new Date(first.getFullYear(), first.getMonth(), i).getTime();
  const all = logsIn(day(1), day(n + 1), () => true);
  const wins = all.filter((l) => H(l).type === 'good').length, slips = all.length - wins;
  const cells = [...Array(n)].map((_, k) => {
    const t = day(k + 1), logs = all.filter((l) => startOfDay(l.ts) === t);
    const mine = logs.filter((l) => l.memberId === S.meId);
    const good = mine.some((l) => H(l).type === 'good'), bad = mine.some((l) => H(l).type === 'bad');
    const stamp = mine.filter((l) => H(l).type === (good ? 'good' : 'bad')).sort((x, y) => x.ts - y.ts)[0];
    const friends = new Set(logs.filter((l) => l.memberId !== S.meId).map((l) => l.memberId)).size;
    const cls = [good ? 'good' : bad ? 'bad' : '', good && bad ? 'both' : '', t === today ? 'today' : ''].join(' ');
    const said = [good && 'you locked in', bad && 'you slipped', friends && `${plural(friends, 'friend')} posted`].filter(Boolean).join(', ') || 'nothing logged';
    return `<button class="day ${cls}" style="--r:${((k * 47) % 25) - 12}deg" data-action="day" data-t="${t}" ${t > today ? 'disabled' : ''} aria-label="${esc(fmtLongDate(t))}: ${said}">
      <span class="ink">${stamp ? rosette(H(stamp)) : ''}<b>${k + 1}</b></span><span class="pals">${'<i></i>'.repeat(Math.min(friends, 5))}</span></button>`;
  }).join('');
  const mon = (o) => `<button class="${ui.monthOffset === o ? 'on' : ''}" data-action="month" data-o="${o}" aria-pressed="${ui.monthOffset === o}">${new Date(now.getFullYear(), now.getMonth() + o, 1).toLocaleDateString(undefined, { month: 'short' })}</button>`;
  return `<section class="cal" aria-label="Month">
    <div class="cal-head"><div><h2>${first.toLocaleDateString(undefined, { month: 'long' })}</h2><p>${plural(wins, 'win')}, ${plural(slips, 'slip')}</p></div><div class="months">${mon(-1)}${mon(0)}</div></div>
    <div class="sheet-month">${'MTWTFSS'.split('').map((d) => `<span class="dow" aria-hidden="true">${d}</span>`).join('')}${'<span></span>'.repeat((first.getDay() + 6) % 7)}${cells}</div>
  </section>`;
}

// ---------------------------------------------------------------- actions
function captureLogFields() {
  if (!ui.log || !$('#log-note') || $('#today')?.dataset.g !== ui.log.gid) return;
  ui.log.note = $('#log-note').value;
  ui.log.amount = $('#log-amount').value;
}
function captureDraft() {
  if (ui.sheet?.kind !== 'habit') return;
  document.querySelectorAll('#sheet-root [data-k]').forEach((el) => {
    if (el.tagName === 'INPUT') ui.sheet.draft[el.dataset.k] = el.value;
  });
}

const actions = {
  tab: (el) => {
    ui.tab = el.dataset.tab; ui.view = null; ui.dayFilter = null;
    if (ui.log?.sealed) ui.log = null;
    window.scrollTo(0, 0); render();
  },
  filter: (el) => { ui.filter = el.dataset.id; render(); },
  week: (el) => { ui.weekOffset = Math.min(0, ui.weekOffset + Number(el.dataset.d)); render(); },
  'lb-pick': (el) => { ui.lb = el.dataset.id; ui.lbOpen = null; renderMain(); },
  'lb-open': (el) => { ui.lbOpen = ui.lbOpen === el.dataset.id ? null : el.dataset.id; renderMain(); },
  'open-wrap': () => openView({ kind: 'wrap', month: startOfMonth(Date.now(), -1) }),
  'edit-post': (el) => {
    const l = S.logs.find((x) => x.id === el.dataset.id);
    if (l) openSheet({ kind: 'edit', id: l.id, note: l.note, amount: l.amount, photos: photosOf(l).map((id) => ({ id })), busy: false });
  },
  'edit-remove-photo': (el) => {
    captureEdit();
    const sh = ui.sheet;
    if (sh.busy) return;
    const [p] = sh.photos.splice(Number(el.dataset.i), 1);
    if (p?.url) URL.revokeObjectURL(p.url);
    renderSheet();
  },
  'save-edit': async () => {
    captureEdit();
    const sh = ui.sheet, l = S.logs.find((x) => x.id === sh?.id), h = l && H(l);
    if (!h || sh.busy) return;
    const sign = signOf(h), amount = sh.amount.trim(), note = sh.note.trim();
    const fresh = sh.photos.filter((p) => p.blob);
    const ids = [];
    if (!SYNC) for (const p of fresh) { p.id = uid(); try { await DB.set('photos', p.id, p.blob); } catch { toast('A photo couldn’t be saved'); } }
    else for (const p of fresh) p.id = `${l.groupId}/${l.id}-${uid().slice(0, 8)}.jpg`;
    const photos = sh.photos.map((p) => p.id);
    const gone = photosOf(l).filter((id) => !photos.includes(id));
    const next = { note, amount: sign && /^[\d.,]+$/.test(amount) && moneyOf(amount) ? sign + amount : amount, photo: photos[0] || null, photos };
    sh.busy = true; renderSheet();
    const uploaded = [];
    const ok = await remote(async () => {
      for (const p of fresh) { must(await sb.storage.from('photos').upload(p.id, p.blob, { contentType: 'image/jpeg', upsert: false })); uploaded.push(p.id); }
      must(await sb.from('logs').update({ note: next.note, amount: next.amount, photo: next.photo, ...(canPhotos() ? { photos } : {}) }).eq('id', l.id).select('id'));
      fresh.forEach((p) => DB.set('photos', p.id, p.blob).catch(() => {}));
    });
    if (!ok) {
      if (uploaded.length) Promise.resolve(sb.storage.from('photos').remove(uploaded)).catch(() => {});
      if (ui.sheet === sh) { sh.busy = false; renderSheet(); }
      return;
    }
    if (SYNC && gone.length) Promise.resolve(sb.storage.from('photos').remove(gone)).catch(() => {});
    Object.assign(l, next, { editedAt: Date.now() });
    fresh.forEach((p) => { if (p.url) { photoUrls.set(p.id, p.url); } });
    await dropPhotos(gone);
    await save(); closeSheet(); render(); toast('Post updated');
  },
  month: (el) => { ui.monthOffset = Number(el.dataset.o); ui.dayFilter = null; render(); },
  day: (el) => { ui.dayFilter = Number(el.dataset.t); ui.filter = 'all'; ui.tab = 'feed'; ui.view = null; if (ui.log?.sealed) ui.log = null; window.scrollTo(0, 0); render(); },
  'next-card': () => {
    if (window.Press?.busy) return;
    ui.log = newLog();
    window.Press?.next(cardFor(habitIn(ui.log.gid, ui.log.habitId))).then(mountPress);
    render();
  },
  'see-feed': () => { ui.log = null; ui.tab = 'feed'; ui.filter = 'all'; ui.dayFilter = null; window.scrollTo(0, 0); render(); },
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
    closeSheet(); ui.tab = 'today'; render();
  },
  'leave-group': async () => {
    const g = G();
    if (!SYNC && S.groups.length < 2) return;
    if (!confirm(SYNC ? `Leave ${g.name}? You can rejoin later with the invite code.` : `Leave ${g.name}? Its habits and posts will be removed from this device.`)) return;
    if (!(await remote(async () => must(await sb.from('group_members').delete().eq('group_id', g.id).eq('user_id', S.meId))))) return;
    const photos = S.logs.filter((l) => l.groupId === g.id).flatMap(photosOf);
    S.logs = S.logs.filter((l) => l.groupId !== g.id);
    S.groups = S.groups.filter((x) => x.id !== g.id);
    await dropPhotos(photos);
    if (S.groups.length) switchGroup(S.groups[0].id);
    await save(); ui.tab = 'today'; render(); toast(`Left ${g.name}`);
  },

  // logging
  'pick-habit': (el) => {
    captureLogFields();
    if (ui.log.busy) return;
    ui.log.habitId = el.dataset.id;
    const valid = crossPostTargets(el.dataset.id).map((t) => t.g.id);
    ui.log.also = ui.log.also.filter((id) => valid.includes(id));
    renderMain();
    $(`.chip[data-id="${el.dataset.id}"]`)?.focus({ preventScroll: true });
  },
  'toggle-also': (el) => {
    if (ui.log.busy) return;
    const a = ui.log.also, id = el.dataset.id;
    a.includes(id) ? a.splice(a.indexOf(id), 1) : a.push(id);
    renderMain();
  },
  'remove-photo': (el) => {
    if (ui.log.busy) return;
    const [p] = ui.log.photos.splice(Number(el.dataset.i), 1);
    if (p) URL.revokeObjectURL(p.url);
    renderMain();
  },
  'post-log': async () => {
    captureLogFields();
    const sh = ui.log;
    if (!sh?.habitId || sh.busy || sh.sealed) return;
    sh.busy = true;
    $('#today')?.classList.add('busy');
    const down = window.Press?.pull();
    const ts = Date.now();
    const targets = [{ g: G(), h: habitIn(G().id, sh.habitId) }, ...crossPostTargets(sh.habitId).filter((t) => sh.also.includes(t.g.id))];
    const blobs = sh.photos.map((p) => p.blob);
    const localIds = [];
    if (!SYNC) for (const b of blobs) { const pid = uid(); try { await DB.set('photos', pid, b); localIds.push(pid); } catch { toast('A photo couldn’t be saved'); } }
    const newLogs = targets.map(({ g, h }) => {
      const id = uid();
      // Sync: photos are stored per group so only that group's members can open them.
      const photos = SYNC ? blobs.map((b, i) => `${g.id}/${id}${i ? `-${i + 1}` : ''}.jpg`) : localIds;
      const sign = signOf(h), amount = sh.amount.trim();
      return { id, groupId: g.id, habitId: h.id, memberId: S.meId, ts, note: sh.note.trim(), amount: sign && /^[\d.,]+$/.test(amount) && moneyOf(amount) ? sign + amount : amount, photo: photos[0] || null, photos, props: [], comments: [] };
    });
    const uploaded = [];
    const ok = await remote(async () => {
      for (const l of newLogs) {
        for (const [i, id] of l.photos.entries()) {
          must(await sb.storage.from('photos').upload(id, blobs[i], { contentType: 'image/jpeg', upsert: false }));
          uploaded.push(id);
        }
      }
      must(await sb.from('logs').insert(newLogs.map((l) => ({ id: l.id, group_id: l.groupId, habit_id: l.habitId, user_id: S.meId, ts: new Date(l.ts).toISOString(), note: l.note, amount: l.amount, photo: l.photo, ...(blobs.length > 1 ? { photos: l.photos } : {}) }))));
      newLogs.forEach((l) => l.photos.forEach((id, i) => DB.set('photos', id, blobs[i]).catch(() => {})));
    });
    if (!ok && uploaded.length) Promise.resolve(sb.storage.from('photos').remove(uploaded)).catch(() => {});
    if (!ok) { await down; await window.Press?.release(); sh.busy = false; render(); return; }
    // A live refresh may already have brought these in.
    S.logs.push(...newLogs.filter((l) => !S.logs.some((x) => x.id === l.id)));
    await save();
    const { g, h } = targets[0];
    await down;
    navigator.vibrate?.(35);
    if (ui.tab === 'today') window.scrollTo({ top: 0, behavior: 'smooth' });
    await window.Press?.seal();
    sh.photos.forEach((p) => URL.revokeObjectURL(p.url));
    sh.photos = [];
    sh.busy = false;
    sh.sealed = { name: h.name, type: h.type, k: inkOf(h).k, streak: h.type === 'good' ? goodStreak(g.id, S.meId, h.id) : 0 };
    if (ui.tab !== 'today' && ui.log === sh) ui.log = null;
    ui.monthOffset = 0; ui.dayFilter = null;
    render();
    if (ui.tab !== 'today') toast(`${h.name} sealed`);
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
  'open-post': (el) => {
    const { id, focus } = el.dataset;
    if (!S.logs.some((l) => l.id === id)) return;
    ui.sheet = null;
    openView({ kind: 'post', id });
    const box = focus && $('#comment-text');
    if (box) { box.scrollIntoView({ block: 'center' }); box.focus({ preventScroll: true }); }
  },
  'open-money': (el) => openView({ kind: 'money', habitId: el.dataset.id, month: 0 }),
  'money-month': (el) => {
    ui.view.month = Math.min(0, ui.view.month + Number(el.dataset.d));
    const key = ui.view.habitId + startOfMonth(Date.now(), ui.view.month);
    if (moneyCache.get(key) === 'failed') moneyCache.delete(key);
    render();
  },
  'open-recap': () => openView({ kind: 'recap', day: addDays(startOfDay(Date.now()), -1) }),
  back: () => (history.state?.view ? history.back() : leaveView()),
  reply: (el) => {
    const input = $('#comment-text');
    if (!input) return;
    input.value = `@${el.dataset.name} ${input.value.replace(/^@\S+\s*/, '')}`;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  },
  'delete-comment': async (el) => {
    if (!confirm('Delete this comment?')) return;
    const id = el.dataset.id;
    if (!(await remote(async () => must(await sb.from('comments').delete().eq('id', id))))) return;
    S.logs.forEach((l) => { l.comments = l.comments.filter((c) => c.id !== id); });
    await save(); renderMain();
  },
  'delete-log': async (el) => {
    if (!confirm('Delete this post?')) return;
    const l = S.logs.find((x) => x.id === el.dataset.id);
    if (!l) return;
    if (!(await remote(async () => must(await sb.from('logs').delete().eq('id', l.id))))) return;
    const photos = photosOf(l);
    if (SYNC && photos.length) sb.storage.from('photos').remove(photos).catch(() => {});
    S.logs = S.logs.filter((x) => x.id !== l.id);
    await dropPhotos(photos);
    await save();
    if (ui.view?.kind === 'post') actions.back(); else render();
    toast('Post deleted');
  },

  'open-activity': async () => { G().lastSeen = Date.now(); await save(); openSheet({ kind: 'activity' }); renderMain(); },
  'close-sheet': () => {
    if (ui.sheet?.photoUrl) URL.revokeObjectURL(ui.sheet.photoUrl);
    closeSheet();
  },

  // habits
  'new-habit': () => openSheet({ kind: 'habit', editId: null, draft: { name: '', type: 'good', track: 'checkin', unit: '', askPhoto: false, leaderboard: true, weekGoal: 0 } }),
  'edit-habit': (el) => { const h = habitIn(G().id, el.dataset.id); openSheet({ kind: 'habit', editId: h.id, draft: { ...h } }); },
  draft: (el) => {
    captureDraft();
    const { k, v } = el.dataset;
    ui.sheet.draft[k] = v;
    if (k === 'track' && v === 'time' && !ui.sheet.draft.unit) ui.sheet.draft.unit = 'min';
    renderSheet();
  },
  goal: (el) => { captureDraft(); const d = ui.sheet.draft; d.weekGoal = Math.max(0, Math.min(7, (d.weekGoal || 0) + Number(el.dataset.d))); renderSheet(); },
  'draft-toggle': (el) => { captureDraft(); const k = el.dataset.k; ui.sheet.draft[k] = !ui.sheet.draft[k]; renderSheet(); },
  'save-habit': async () => {
    captureDraft();
    const d = ui.sheet.draft, g = G();
    d.name = d.name.trim();
    if (!d.name) { toast('Give the habit a name'); $('#h-name')?.focus(); return; }
    if (d.track === 'checkin') d.unit = '';
    if (d.type !== 'good') d.weekGoal = 0;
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
    await dropPhotos(gone.flatMap(photosOf));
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
    const id = el.dataset.id;
    changePush(k === 'remind' ? { remindAt: push.remindAt ? null : '20:00' }
      : k === 'recap' ? { recapAt: push.recapAt ? null : '09:00' }
      : k === 'quiet' ? (push.quietFrom ? { quietFrom: null, quietTo: null } : { quietFrom: '22:00', quietTo: '08:00' })
      : k === 'group' ? { muted: push.muted.includes(id) ? push.muted.filter((x) => x !== id) : [...push.muted, id] }
      : { [k]: !push[k] });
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
    for (const id of [...S.logs.flatMap(photosOf), ...S.members.map((m) => m.avatar)]) {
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
        await save(); ui.tab = 'today'; render(); toast('Backup restored');
      } catch { toast('That file isn’t a Lock-In backup'); }
    };
    input.click();
  },
  reset: async () => {
    if (!confirm('Delete all groups, habits, posts and photos on this device? This can’t be undone.')) return;
    await DB.clear('photos'); await DB.del('kv', STATE_KEY);
    S = null; ui.log = null; photoUrls.clear(); ui.tab = 'today'; ui.filter = 'all'; render();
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
    sendComment(f.text.value, true);
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.dataset.push) {
    const k = e.target.dataset.push, v = e.target.value.slice(0, 5);
    if (!v) return;
    if (k.startsWith('quiet') && v === push[k === 'quietFrom' ? 'quietTo' : 'quietFrom']) { toast('Quiet hours need two different times'); renderSheet(); return; }
    changePush({ [k]: v });
    return;
  }
  if (e.target.id === 'pfp-input' && e.target.files[0]) {
    try { setPfpDraft(await squareImage(e.target.files[0])); } catch { toast('Couldn’t read that image'); }
    return;
  }
  if (e.target.id === 'edit-photo-input') {
    const files = [...e.target.files], sh = ui.sheet;
    e.target.value = '';
    if (!files.length || sh?.kind !== 'edit' || sh.busy) return;
    captureEdit();
    const cap = canPhotos() ? MAX_PHOTOS : 1;
    if (files.length > cap - sh.photos.length) toast(`Up to ${plural(cap, 'photo')} per post`);
    for (const file of files.slice(0, cap - sh.photos.length)) {
      try {
        const blob = await compressImage(file);
        if (ui.sheet !== sh || sh.busy || sh.photos.length >= cap) return;
        captureEdit();
        sh.photos.push({ blob, url: URL.createObjectURL(blob) });
        renderSheet();
      } catch { toast('Couldn’t read that image'); }
    }
    return;
  }
  if (e.target.id !== 'photo-input') return;
  const files = [...e.target.files], sh = ui.log;
  e.target.value = '';
  if (!files.length || !sh || sh.busy) return;
  const room = (canPhotos() ? MAX_PHOTOS : 1) - sh.photos.length;
  if (files.length > room) toast(`Up to ${plural(canPhotos() ? MAX_PHOTOS : 1, 'photo')} per post`);
  for (const file of files.slice(0, room)) {
    try {
      const blob = await compressImage(file);
      if (ui.log !== sh || sh.busy || sh.sealed || sh.photos.length >= MAX_PHOTOS) return;
      sh.photos.push({ blob, url: URL.createObjectURL(blob) });
      renderMain();
    } catch { toast('Couldn’t read that image'); }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (ui.sheet) actions['close-sheet'](); else if (ui.view) actions.back(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('article[data-action]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Enter' && ui.sheet?.kind === 'join' && e.target.id === 'j-code') actions['join-submit']();
});

window.addEventListener('popstate', leaveView);
// A tapped notification, when the app is already open.
navigator.serviceWorker?.addEventListener('message', async (e) => {
  if (!e.data?.open) return;
  if (!S || (SYNC && !session)) { ui.pendingOpen = e.data.open; return; }
  await refresh();
  openTarget(e.data.open);
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (S) renderMain(); });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Installed'); if (S) renderMain(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && SYNC && session) scheduleRefresh(); });
window.addEventListener('online', () => { if (SYNC && session) scheduleRefresh(); });

setInterval(() => { if (S && !ui.sheet && !ui.view && ui.tab === 'feed' && !document.activeElement?.closest('form')) renderMain(); }, 60e3);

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
  if (ui.pendingOpen && S?.groups.length) { const to = ui.pendingOpen; ui.pendingOpen = null; openTarget(to); }
  if (!push) loadPush();
}

async function onSignedOut() {
  session = null; S = null; push = null;
  if (realtime) { sb.removeChannel(realtime); realtime = null; }
  await DB.del('kv', STATE_KEY).catch(() => {});
  await DB.clear('photos').catch(() => {});
  photoUrls.clear(); moneyCache.clear(); ui.tab = 'today'; ui.view = null; ui.log = null; ui.sheet = null;
  render();
}

async function boot() {
  const to = location.hash.match(/^#open=([\w/-]+)$/)?.[1];
  if (to) { ui.pendingOpen = to; history.replaceState(null, '', location.pathname + location.search); }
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
