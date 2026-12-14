// The field-work switch.
//   ON  (field work): KoBo is read, alerts and emails go out, the field team works in the system.
//   OFF (on hold):    nothing new comes in and nothing chases anyone. Everything stays open to read.
// The server decides who may still change something while on hold (HOLD_RULES). The screens only hide what would be refused.
// The switch does not set up a new field round: dates, roster, targets and forms are fixed in config.js.
import { kv } from './store.js';
import { fieldState, FIELD_KEY } from './fieldstate.js';
import { CURRENT_YEAR } from './config.js';
import { tick, recomputeSummaries } from './sync.js';
import { syncQa } from './qa.js';
import { runBackup } from './backup.js';
import { loadQueries, decorate, DATA_FIX } from './queries.js';
import { coverAttention } from './cover.js';
import { heldNews, settleNews, waitingNews, checkMilestones } from './news.js';
import { heldJobs, settleJobs, waitingJobs, skipPassedRepeats } from './messages.js';

export { fieldState, onHold } from './fieldstate.js';

export const SWITCH_HOLDERS = ['h1', 'h3']; // the two HQ accounts that hold the switch, each signed in with their own code
const GIVE_UP_MS = 30 * 60e3; // if KoBo cannot be read for this long at switch-off, go on hold with what is there
const RESUME_MAX_MS = 2 * 3600e3; // never hold alerts longer than this after switching on

const level = (w) => w.level || 'admin';
const realHq = (w) => Boolean(w && w.role === 'hq' && !w.viewAs);
export const isHqAdmin = (w) => realHq(w) && level(w) === 'admin';
export const isHqReviewer = (w) => realHq(w) && level(w) !== 'viewer' && (w.review_level || 0) >= 2;
export const canSwitch = (w) => isHqAdmin(w) && SWITCH_HOLDERS.includes(w.hq_id);

// ---- who may still change something while on hold ----
// Every API address in index.js must be listed here; test/field_switch_test.mjs fails if a new one is not.
//   read   nothing to change there (a write to it is refused while on hold)
//   any    anyone signed in: their own device, their own view, a read receipt
//   admin  HQ admins: sign-ins, one refresh from KoBo, reports, backups, documents, the suggestion box reader
//   chain  HQ reviewers: correcting or deleting records through the approval steps
//   switch only the two people who hold the switch
//   on     field work: nobody until it is switched on again
export const HOLD_RULES = {
  '/api/login': 'any', '/api/usage': 'any', '/api/push/subscribe': 'any', '/api/push/unsubscribe': 'any', '/api/news/seen': 'any', '/api/dm/ack': 'any', '/api/layouts': 'any',
  '/api/reports/preview': 'any', '/api/assistant': 'any', '/api/assistant/draft': 'any',

  '/api/admin/roster': 'admin', '/api/admin/leads': 'admin', '/api/admin/hq-users': 'admin', '/api/admin/guests': 'admin', '/api/admin/hq-onboarding': 'admin', '/api/admin/recipients': 'admin',
  '/api/admin/refresh': 'admin', '/api/admin/rebuild': 'admin', '/api/admin/recompute': 'admin', '/api/qa/refresh': 'admin',
  '/api/reports/save': 'admin', '/api/reports/delete': 'admin', '/api/bridge/snapshot': 'admin',
  '/api/admin/backup': 'admin', '/api/admin/doc': 'admin',
  '/api/box/key': 'admin', '/api/box/live': 'admin', '/api/box/mark': 'admin', '/api/box/saved': 'admin', '/api/box/delete': 'admin',

  '/api/query': (b) => (b.action === 'remind' ? 'on' : 'chain'), // a reminder chases someone
  '/api/deletions': 'chain', '/api/corrections': 'chain', '/api/kobo/status': 'chain', '/api/hqnotes': 'chain',
  '/api/admin/queries-withdraw': 'chain', '/api/admin/queries-reopen': 'chain',

  '/api/admin/field': 'switch', '/api/admin/restore': 'switch',

  '/api/plan': 'on', '/api/cover/': 'on', '/api/narratives': 'on', '/api/pilot': 'on', '/api/ask': 'on', '/api/dm': 'on', '/api/box': 'on', '/api/news/react': 'on',
  '/api/qa/raise': 'on', '/api/bridge/ops': 'on', '/api/bridge/milestones': 'on',
  '/api/admin/news': 'on', '/api/admin/messages': 'on', '/api/admin/settings': 'on', '/api/admin/devices': 'on', '/api/admin/attach': 'on', '/api/admin/forms': 'on', '/api/admin/formjob': 'on',
  '/api/admin/kobo-form': 'on', '/api/admin/kobo-test': 'on', '/api/admin/calsync': 'on', '/api/admin/resync': 'on', '/api/admin/full-resync': 'on', '/api/admin/practice-clear': 'on', '/api/admin/archive': 'on',
  '/api/admin/digest-run': 'on', '/api/admin/reminders': 'on', '/api/admin/followup': 'on', '/api/admin/test-email': 'on', '/api/admin/team-note': 'on', '/api/admin/push-test': 'on', '/api/admin/push-field': 'on',

  '/api/': 'read', '/api/admin/activity': 'read', '/api/admin/answer-scan': 'read', '/api/admin/archive-export': 'read', '/api/admin/calendar-csv': 'read', '/api/admin/codes': 'read', '/api/admin/days-worked': 'read',
  '/api/admin/digest-preview': 'read', '/api/admin/do-usage': 'read', '/api/admin/email-schedule': 'read', '/api/admin/fields': 'read', '/api/admin/form-content': 'read', '/api/admin/form-meta': 'read', '/api/admin/kobo-check': 'read',
  '/api/admin/location-check': 'read', '/api/admin/onboarding-preview': 'read', '/api/admin/push-status': 'read', '/api/admin/readiness': 'read', '/api/admin/reminder-preview': 'read', '/api/admin/state-size': 'read', '/api/admin/status': 'read', '/api/admin/storage': 'read',
  '/api/ask/counts': 'read', '/api/assign-info': 'read', '/api/box/': 'read', '/api/box/items': 'read', '/api/box/summary': 'read', '/api/bridge': 'read', '/api/bridge/snapshots': 'read', '/api/bridge/update': 'read', '/api/brief': 'read',
  '/api/compare': 'read', '/api/config': 'read', '/api/corrections/copy': 'read', '/api/cover': 'read', '/api/deletions/copy': 'read', '/api/deletions/find': 'read', '/api/dm/inbox': 'read', '/api/dm/sent': 'read', '/api/docs': 'read', '/api/docs/file': 'read',
  '/api/field': 'read', '/api/flag-records': 'read', '/api/guest/': 'read', '/api/guest/report': 'read', '/api/guest/reports': 'read', '/api/linked': 'read', '/api/map': 'read', '/api/narratives/compiled': 'read', '/api/narratives/school': 'read', '/api/news': 'read',
  '/api/overview': 'read', '/api/patterns': 'read', '/api/payments': 'read', '/api/phones': 'read', '/api/practice': 'read', '/api/predict': 'read', '/api/progress': 'read', '/api/progress/school': 'read', '/api/public': 'read', '/api/pupils': 'read',
  '/api/push/alert': 'read', '/api/push/config': 'read', '/api/qa': 'read', '/api/qr.png': 'read', '/api/region': 'read', '/api/reports': 'read', '/api/reports/item': 'read', '/api/reports/templates': 'read', '/api/schools': 'read', '/api/teachers': 'read',
  '/api/together': 'read', '/api/usage/explore': 'read', '/api/usage/report': 'read', '/api/work': 'read', '/api/work/files': 'read',
};
export function ruleFor(path, body = {}) {
  let r = HOLD_RULES[path];
  if (r === undefined) r = path.startsWith('/api/cover/') ? HOLD_RULES['/api/cover/'] : 'on'; // anything not listed is treated as field work
  return typeof r === 'function' ? r(body || {}) : r;
}
export const NEEDS_BODY = new Set(Object.entries(HOLD_RULES).filter(([, r]) => typeof r === 'function').map(([p]) => p));
export const HELD_FIELD = 'Field work is on hold. You can read everything, but nothing can be added or changed. Nothing was saved.';
export const HELD_HQ = 'Field work is on hold, so this is locked. Nothing was changed. It works again when field work is switched on (Admin, Field work).';

// why a write is refused just now, or null when it may go ahead
export function holdGate(state, who, path, body) {
  if (!state || state.on !== false) return null;
  const rule = ruleFor(path, body);
  if (rule === 'any') return null;
  if (rule === 'admin' && isHqAdmin(who)) return null;
  if (rule === 'chain' && isHqReviewer(who)) return null;
  if (rule === 'switch' && canSwitch(who)) return null;
  return who && who.role === 'hq' ? HELD_HQ : HELD_FIELD;
}

// on hold the Bridge stops asking people to chase the field: only reviews and corrections HQ can still finish stay
export const holdNeeds = (needs) => (needs || []).filter((n) => n.act && (n.act.tab === 'clean' || (n.act.tab === 'allq' && /your review|at HQ|approved check/i.test(n.title))));

// what every signed-in screen needs to know
export function fieldView(state, who) {
  const on = state.on !== false;
  const you = { admin: isHqAdmin(who), chain: isHqReviewer(who), switch: canSwitch(who) };
  you.view_only = !on && !you.admin && !you.chain;
  const out = { on, since: state.since || null, data_as_of: on ? null : state.data_as_of || null, reading: Boolean(state.pull), you };
  if (who && who.role === 'hq') { out.by = state.by || null; out.reason = state.reason || null; }
  return out;
}

// ---- reading KoBo ----
const FORMS = [['students', 'KOBO_ASSET_ID', 'Student tests'], ['sampling', 'KOBO_ASSET_SAMPLING', 'Sampling'], ['teachers', 'KOBO_ASSET_TEACHER', 'Teachers'], ['qa', 'KOBO_ASSET_QA', 'QA visits']];
const syncKinds = (env) => ['students', 'sampling', 'teachers'].filter((k) => env.KOBO_TOKEN && env[FORMS.find((f) => f[0] === k)[1]]);
const wmOf = (env, k) => kv(env).get(`v2:wm:${k}`);

export async function koboAnswers(env) {
  if (!env.KOBO_TOKEN || !env.KOBO_ASSET_ID) return { ok: false, forms: [], error: 'The KoBo token or the form is not set up.' };
  const server = env.KOBO_SERVER || 'kf.kobotoolbox.org'; const forms = [];
  for (const [, key, label] of FORMS) {
    if (!env[key]) continue;
    try { const r = await fetch(`https://${server}/api/v2/assets/${env[key]}/data/?format=json&limit=1`, { headers: { Authorization: `Token ${env.KOBO_TOKEN}` } }); forms.push({ label, ok: r.ok, detail: r.ok ? 'answers' : 'KoBo said ' + r.status }); }
    catch (e) { forms.push({ label, ok: false, detail: String((e && e.message) || e).slice(0, 120) }); }
  }
  const bad = forms.filter((f) => !f.ok);
  return { ok: !bad.length, forms, error: bad.length ? `KoBo did not answer for ${bad.map((f) => f.label).join(', ')} (${bad[0].detail}).` : null };
}

// is a full re-read still running?
export async function rereading(env) {
  if (((await kv(env).get('v2:rebuild')) || []).length) return true;
  for (const k of syncKinds(env)) if ((await wmOf(env, k))?.only) return true;
  return false;
}

// One slice of the reading asked for at switch-off (or by "Sync now" while on hold): every form once, then recalculate
// and, at switch-off, take a full backup. Called by the once-a-minute job until it is done.
export async function pullStep(env, { sliceMs = 20000, now = () => Date.now() } = {}) {
  const st = await fieldState(env); const p = st.pull; if (!p) return null;
  if (!(await kv(env).acquire('fieldpull', 55000))) return { skipped: 'already reading' };
  try {
    const pending = async () => { for (const k of syncKinds(env)) { const wm = await wmOf(env, k); if (wm?.cursor || !wm?.last_check || wm.last_check < p.since) return { k, wm }; } return null; };
    let next = await pending(), error = null; const t0 = now();
    for (let i = 0; next && i < 40 && now() - t0 < sliceMs; i++) {
      try { const r = await tick(env, { kind: next.k, force: !next.wm?.cursor }); if (!r.length || r.some((x) => x.skipped)) break; } catch (e) { error = String((e && e.message) || e).slice(0, 200); break; }
      next = await pending();
    }
    if (next && now() - Date.parse(p.since) < GIVE_UP_MS) {
      const cur = await fieldState(env); if (cur.pull?.since === p.since) await kv(env).put(FIELD_KEY, { ...cur, pull: { ...cur.pull, error } });
      return { waiting: next.k, error };
    }
    const done = { at: new Date(now()).toISOString(), ok: !next, error: next ? error || 'KoBo could not be read in time.' : null };
    try { const q = await syncQa(env, { force: true }); if (q?.error) done.qa_error = q.error; } catch (e) { done.qa_error = String((e && e.message) || e).slice(0, 200); }
    try { await recomputeSummaries(env, [CURRENT_YEAR]); } catch (e) { done.ok = false; done.error = String((e && e.message) || e).slice(0, 200); }
    if (p.backup) { try { done.backup = (await runBackup(env, { full: true })).key; } catch (e) { done.backup_error = String((e && e.message) || e).slice(0, 200); } }
    const cur = await fieldState(env); if (cur.on !== false || cur.pull?.since !== p.since) return { dropped: true }; // switched on, or asked again, meanwhile
    const out = { ...cur, last_pull: done }; delete out.pull; if (done.ok) out.data_as_of = done.at;
    await kv(env).put(FIELD_KEY, out);
    return { done: true, ...done };
  } finally { await kv(env).release('fieldpull'); }
}

// "Sync now" while on hold: read everything once more
export async function pullOnce(env, who) {
  const st = await fieldState(env); if (st.on !== false) return { error: 'Field work is on.' };
  if (!st.pull) await kv(env).put(FIELD_KEY, { ...st, pull: { since: new Date().toISOString(), by: who.name, backup: false } });
  return { ok: true };
}

// ---- what is still open (shown before switching off; it never blocks the switch, it is written down) ----
export async function openItems(env, sum) {
  const flags = decorate((sum && sum.flags) || [], await loadQueries(env));
  const stage = (f) => f.q?.wf?.stage || 'open';
  const live = flags.filter((f) => !(f.q && f.q.status === 'resolved') && stage(f) !== 'approved');
  let cover = 0; try { const c = await coverAttention(env, sum); cover = (c.rows_open || 0) + (c.hq_first || 0) + (c.hq_final || 0); } catch { /* the other numbers still show */ }
  return {
    queries: live.filter((f) => ['open', 'rework'].includes(stage(f))).length,
    reviews: live.filter((f) => ['team', 'hq1', 'final'].includes(stage(f))).length,
    corrections: ((await kv(env).get('v2:delreq')) || []).filter((r) => ['suggested', 'initiated', 'rework'].includes(r.stage)).length,
    mismatches: live.filter((f) => DATA_FIX.has(f.type)).length,
    coverage: cover,
    messages: (await waitingNews(env)).length + (await waitingJobs(env)).length,
  };
}

export async function heldMessages(env) {
  return [...(await heldNews(env)), ...(await heldJobs(env))].sort((a, b) => (a.due_at > b.due_at ? 1 : -1));
}

// ---- the two flips ----
const logged = (st, entry) => [entry, ...(st.log || [])].slice(0, 50);

export async function switchOff(env, who, { reason }, sum) {
  if (!canSwitch(who)) return { error: 'Only the two people who hold the switch can use it, signed in with their own code.', status: 403 };
  const st = await fieldState(env); if (st.on === false) return { error: 'Field work is already on hold.', status: 409 };
  const why = String(reason || '').trim().slice(0, 300); if (why.length < 5) return { error: 'Write why you are switching field work off.' };
  const open = await openItems(env, sum); const at = new Date().toISOString();
  let last = null; for (const k of syncKinds(env)) { const wm = await wmOf(env, k); const t = wm?.done_at || wm?.last_check || null; if (t && (!last || t < last)) last = t; }
  await kv(env).put(FIELD_KEY, { on: false, since: at, by: who.name, reason: why, data_as_of: last, pull: { since: at, by: who.name, backup: true }, log: logged(st, { at, by: who.name, to: 'off', reason: why, open }) });
  return { ok: true, open };
}

// decisions: { "<held message id>": "send" | "drop" }. Every held message needs one, so nothing old goes out by itself.
export async function switchOn(env, who, { reason, decisions = {} }) {
  if (!canSwitch(who)) return { error: 'Only the two people who hold the switch can use it, signed in with their own code.', status: 403 };
  const st = await fieldState(env); if (st.on !== false) return { error: 'Field work is already on.', status: 409 };
  const kobo = await koboAnswers(env); if (!kobo.ok) return { error: kobo.error + ' Field work stays on hold.', status: 502, kobo };
  const held = await heldMessages(env);
  const undecided = held.filter((h) => !['send', 'drop'].includes(decisions[h.id]));
  if (undecided.length) return { error: `Choose Send or Drop for each held message (${undecided.length} left).`, status: 422, held };
  // before anything runs again: note milestones already reached and pass over repeating messages whose time has gone by today
  try { await checkMilestones(env, { quiet: true }); } catch { /* not worth stopping the switch for */ }
  await skipPassedRepeats(env);
  const at = new Date().toISOString(); const why = String(reason || '').trim().slice(0, 300);
  // the normal reading only takes new records, so edits and deletions made in KoBo during the hold would be missed: read this year again in full
  const rb = (await kv(env).get('v2:rebuild')) || [];
  for (const kind of syncKinds(env)) for (const year of [CURRENT_YEAR, 'practice']) if (!rb.find((x) => x.kind === kind && x.year === year)) rb.push({ kind, year });
  await kv(env).put('v2:rebuild', rb);
  await kv(env).put(FIELD_KEY, { on: true, since: at, by: who.name, reason: why, resuming: at, log: logged(st, { at, by: who.name, to: 'on', reason: why, sent: held.filter((h) => decisions[h.id] === 'send').length, dropped: held.filter((h) => decisions[h.id] === 'drop').length }) });
  const sent = [...(await settleNews(env, decisions, who)), ...(await settleJobs(env, decisions, who))];
  return { ok: true, kobo, messages: sent };
}

// Right after switching on, alerts and emails wait until the full re-read has finished, so nobody is chased on half-read numbers.
export async function stillResuming(env, state, now = Date.now()) {
  if (!state.resuming) return false;
  if (now - Date.parse(state.resuming) < RESUME_MAX_MS && (await rereading(env))) return true;
  const cur = await fieldState(env); if (cur.resuming) { delete cur.resuming; await kv(env).put(FIELD_KEY, cur); }
  return false;
}
