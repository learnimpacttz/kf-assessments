// The field-work switch: who may still write while on hold, what the once-a-minute job stops doing, and the two flips.
import fs from 'node:fs';
import { env, mem, ok, done } from './_kit.mjs';
import worker from '../src/index.js';
import { holdNeeds, HOLD_RULES, ruleFor, holdGate, fieldView, pullStep, rereading, stillResuming, fieldState } from '../src/field.js';
import { loadHq, codeFor } from '../src/hq.js';
import { staffCodes } from '../src/auth.js';
import { pushTo } from '../src/push.js';
import { clearForRebuild } from '../src/ingest.js';
import { SCHOOLS_BY_REGION } from '../src/config.js';

// ---- every address the server answers must say what happens to it on hold ----
const src = fs.readFileSync('../src/index.js', 'utf8');
const routes = [...new Set([...src.matchAll(/path(?:\.startsWith\(| === )'(\/api\/[^']*)'/g)].map((m) => m[1]))].sort();
const missing = routes.filter((r) => HOLD_RULES[r] === undefined);
ok('every API address is classified for the hold', routes.length > 120 && !missing.length, missing.join(' ') || routes.length + ' addresses');
const stale = Object.keys(HOLD_RULES).filter((r) => !routes.includes(r));
ok('no rule points at an address that is gone', !stale.length, stale.join(' '));
ok('an address nobody listed is treated as field work', ruleFor('/api/something-new') === 'on');
ok('a reminder is field work, a review is the approval chain', ruleFor('/api/query', { action: 'remind' }) === 'on' && ruleFor('/api/query', { action: 'review' }) === 'chain');

// ---- the rule by person ----
const off = { on: false };
const holder = { role: 'hq', level: 'admin', hq_id: 'h3', review_level: 3 }, reviewer = { role: 'hq', level: 'admin', hq_id: 'h2', review_level: 2 };
const shared = { role: 'hq', level: 'admin', hq_id: null, review_level: 0 }, editor = { role: 'hq', level: 'editor', hq_id: 'h9', review_level: 0 }, rc = { role: 'rc', region: 'TANGA' };
const may = (w, p, b) => holdGate(off, w, p, b) === null;
ok('when ON nothing is held', holdGate({ on: true }, rc, '/api/plan') === null);
ok('the field team cannot write on hold, query replies included', !may(rc, '/api/plan') && !may(rc, '/api/query', { action: 'comment' }) && !may(rc, '/api/deletions') && !may(rc, '/api/box') && !may(rc, '/api/cover/assign') && !may(rc, '/api/narratives'));
ok('the field team keeps sign-in, usage, own alerts and report previews', may(rc, '/api/usage') && may(rc, '/api/push/subscribe') && may(rc, '/api/reports/preview') && may(rc, '/api/news/seen'));
ok('an HQ reviewer can still correct records and review', may(reviewer, '/api/deletions') && may(reviewer, '/api/corrections') && may(reviewer, '/api/query', { action: 'review' }) && !may(reviewer, '/api/query', { action: 'remind' }));
ok('an HQ admin keeps sign-ins, one refresh, reports and backups', may(shared, '/api/admin/hq-users') && may(shared, '/api/admin/roster') && may(shared, '/api/admin/refresh') && may(shared, '/api/reports/save') && may(shared, '/api/admin/backup'));
ok('but not messages, settings or forms', !may(holder, '/api/admin/news') && !may(holder, '/api/admin/messages') && !may(holder, '/api/admin/settings') && !may(holder, '/api/admin/forms') && !may(holder, '/api/dm'));
ok('the shared code is not a reviewer; an editor without a review role only reads', !may(shared, '/api/deletions') && !may(editor, '/api/query', { action: 'comment' }) && !may(editor, '/api/reports/save'));
ok('only the two holders may use the switch', may(holder, '/api/admin/field') && !may(reviewer, '/api/admin/field') && !may(shared, '/api/admin/field'));
ok('the screen is told who is view only', fieldView(off, rc).you.view_only === true && fieldView(off, reviewer).you.view_only === false && fieldView(off, holder).you.switch === true && fieldView({ on: true }, rc).you.view_only === false);
ok('field staff are not told the reason or who flipped it', fieldView({ on: false, by: 'X', reason: 'Y' }, rc).reason === undefined);

const needs = [{ title: '3 queries wait for your review', act: { tab: 'allq' } }, { title: '9 queries have no reply from the field after 2 working days', act: { tab: 'allq' } }, { title: '2 questions from the field', act: { tab: 'questions' } }, { title: '1 request waiting for the final decision', act: { tab: 'clean' } }, { title: '4 past days waiting for the coordinators to answer', act: { tab: 'cover' } }];
ok('on hold the Bridge keeps only what HQ can still finish', holdNeeds(needs).map((n) => n.title[0]).join('') === '31');

// ---- end to end through the Worker, with a pretend KoBo and pretend phones ----
let koboDown = false; const calls = [], pushed = []; const DATA = { a1: [], s1: [], t1: [] }; // what the pretend KoBo holds per form
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.startsWith('https://push.test/')) { pushed.push(u.slice('https://push.test/'.length)); return new Response('', { status: 201 }); }
  calls.push(u);
  if (koboDown) return new Response('no', { status: 401 });
  if (!u.includes('/data/')) return Response.json({ content: { survey: [], choices: [] }, version_id: 'v1' });
  const after = Number(/"\$gt":\s*(\d+)/.exec(decodeURIComponent(u))?.[1] || 0);
  const rows = (DATA[/assets\/(\w+)\//.exec(u)?.[1]] || []).filter((x) => x._id > after);
  return Response.json({ count: rows.length, results: rows, next: null });
};
const kvStore = new Map();
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
Object.assign(env, {
  KOBO_TOKEN: 'x', KOBO_ASSET_ID: 'a1', KOBO_ASSET_SAMPLING: 's1', KOBO_ASSET_TEACHER: 't1', KOBO_ASSET_QA: 'q1',
  VAPID_PUBLIC: 'p', VAPID_PRIVATE_JWK: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
  ASSETS: { fetch: async () => new Response('page') },
  DASHBOARD_KV: { get: async (k) => kvStore.get(k) ?? null, put: async (k, v) => void kvStore.set(k, v), delete: async (k) => void kvStore.delete(k), list: async ({ prefix }) => ({ keys: [...kvStore.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) },
});
const get = (k) => JSON.parse(mem.get(k) ?? 'null'); const put = (k, v) => mem.set(k, JSON.stringify(v));
const users = (await loadHq(env, true)).users;
const code = {}; for (const u of users) code[u.id] = await codeFor(env, u);
const rcCode = Object.entries(await staffCodes(env)).find(([, s]) => s.role === 'rc' && s.region === 'TANGA')[0];
const jobs = []; const ctx = { waitUntil: (p) => jobs.push(p) };
const call = async (who, path, body) => {
  const r = await worker.fetch(new Request('https://cc.test' + path, { method: body ? 'POST' : 'GET', headers: { 'x-access-code': who, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, ctx);
  await Promise.all(jobs.splice(0)); return { status: r.status, d: await r.json().catch(() => null) };
};
const cron = async () => { await worker.scheduled({}, env, ctx); await Promise.all(jobs.splice(0)); };

let r = await call(rcCode, '/api/field');
ok('with nothing saved the switch is ON', r.status === 200 && r.d.on === true && r.d.you.view_only === false);
r = await call(rcCode, '/api/plan?region=TANGA', { action: 'draft', visits: [] });
ok('when ON the field team writes as before', r.status !== 403, String(r.status));

const past = new Date(Date.now() - 3600e3).toISOString();
put('v2:news', { seeded: true, items: [] });
put('v2:push:subs', { a: { endpoint: 'https://push.test/rc', who: { id: 5, role: 'rc', region: 'TANGA' } }, b: { endpoint: 'https://push.test/hq', who: { id: 'hq:h3', role: 'hq' } } });

ok('the shared code cannot switch it', (await call('HQTEST', '/api/admin/field', { action: 'off', reason: 'testing' })).status === 403);
ok('an HQ admin who does not hold it cannot switch it', (await call(code.h2, '/api/admin/field', { action: 'off', reason: 'testing' })).status === 403);
ok('a coordinator cannot switch it', (await call(rcCode, '/api/admin/field', { action: 'off', reason: 'testing' })).status === 403);
ok('a reason is needed', (await call(code.h3, '/api/admin/field', { action: 'off', reason: ' ' })).status === 422 && get('v2:field') === null);
r = await call(code.h3, '/api/admin/field', { action: 'off', reason: 'Field work has ended' });
let st = get('v2:field');
ok('a holder switches it off; what is open is written down', r.status === 200 && st.on === false && st.log[0].to === 'off' && 'queries' in st.log[0].open && st.pull && st.pull.backup === true, JSON.stringify(r.d));
ok('the flip is in the activity log with its reason', get('v2:activity').some((x) => x.action === 'Switched field work OFF' && x.detail === 'Field work has ended'));
r = await call(code.h3, '/api/admin/field');
ok('the switch screen shows holders and the history', r.d.on === false && r.d.holders.length === 2 && r.d.log.length === 1 && r.d.by);

// messages that fall due while on hold wait
put('v2:news', { seeded: true, items: [{ id: 'n1', kind: 'announcement', title: 'Held post', body: 'b', to: 'all', regions: [], status: 'scheduled', publish_at: past, push: true, rx: {} }] });
put('v2:msgs', { templates: [], jobs: [{ id: 'm1', name: 'Held note', subject: 'Held note', body: 'b', status: 'scheduled', schedule: { type: 'once', at: past }, channels: { push: true }, audience: { roles: ['rc'], regions: [], people: [] } }], log: [] });

await cron();
st = get('v2:field');
ok('the once-a-minute job takes the last reading and finishes the switch-off', !st.pull && st.data_as_of && st.last_pull.ok === true, JSON.stringify(st.last_pull));
ok('with a full backup taken then', st.last_pull.backup && kvStore.has(st.last_pull.backup), st.last_pull.backup);
ok('every KoBo form was read once', ['a1', 's1', 't1', 'q1'].every((a) => calls.some((u) => u.includes(`/assets/${a}/data/`))));
ok('held News and messages were not sent', get('v2:news').items[0].status === 'scheduled' && get('v2:msgs').jobs[0].status === 'scheduled' && !get('v2:msgs').jobs[0].sent_count);
calls.length = 0; await cron(); await cron();
ok('while on hold KoBo is not read again', !calls.length, calls.join(' '));

pushed.length = 0; await pushTo(env, () => true, { title: 't', body: 'b' });
ok('on hold a phone alert reaches HQ only', pushed.join() === 'hq', pushed.join());

r = await call(rcCode, '/api/plan?region=TANGA', { action: 'draft', visits: [] });
ok('the server refuses a field write and says why', r.status === 403 && r.d.on_hold === true && /on hold/.test(r.d.error));
ok('a query reply from the field is refused', (await call(rcCode, '/api/query', { key: 'over|x|1||', action: 'comment', text: 'hello' })).d.on_hold === true);
ok('a reminder is refused for HQ too', (await call(code.h3, '/api/query', { key: 'over|x|1||', action: 'remind' })).d.on_hold === true);
ok('reading stays open', (await call(rcCode, '/api/overview')).status === 200 && (await call(rcCode, '/api/plan?region=TANGA')).status === 200);
ok('a reviewer still reaches data cleaning', (await call(code.h2, '/api/deletions', { action: 'nothing', id: 'none' })).d.on_hold === undefined);
ok('settings are locked', (await call(code.h3, '/api/admin/settings', { brand: { platform: 'x' } })).d.on_hold === true);
ok('an HQ admin can still manage sign-ins', (await call(code.h3, '/api/admin/hq-users', { action: 'add', name: 'New Person', level: 'viewer' })).status === 200);
const qaBefore = calls.length; await call(code.h3, '/api/qa');
ok('opening QA visits does not read KoBo on hold', calls.length === qaBefore);

r = await call(code.h3, '/api/admin/refresh', {});
ok('Sync now on hold asks for one reading', r.d.on_hold === true && get('v2:field').pull.backup === false);
calls.length = 0; await cron();
ok('which the job does once, then stops', !get('v2:field').pull && calls.length > 0);

// a correction asks for a re-read: that still runs on hold
put('v2:state:2026', { cells: {}, sg: {}, tf: { X: { n: 1 } }, tfp: { someone: 1 }, tl: {}, n: 0 });
put('v2:rebuild', [{ kind: 'sampling', year: '2026' }]); calls.length = 0; await cron();
ok('a re-read asked for by a correction still runs on hold', calls.some((u) => u.includes('/assets/s1/')) && !calls.some((u) => u.includes('/assets/a1/')) && !(await rereading(env)), calls.join(' '));

// KoBo down during "Sync now": it keeps trying, then gives up and keeps the old date
const asOf = get('v2:field').data_as_of; await call(code.h3, '/api/admin/refresh', {}); koboDown = true;
let s = await pullStep(env);
ok('if KoBo does not answer it tries again later', s.waiting && get('v2:field').pull.error);
s = await pullStep(env, { now: () => Date.now() + 31 * 60e3 });
ok('after half an hour it stops trying and keeps the last good date', s.done && s.ok === false && !get('v2:field').pull && get('v2:field').data_as_of === asOf);

// ---- switching on ----
r = await call(code.h1, '/api/admin/field', { action: 'on', reason: 'back to the field', decisions: {} });
ok('switching on is refused while KoBo does not answer', r.status === 502 && get('v2:field').on === false);
koboDown = false;
r = await call(code.h1, '/api/admin/field', { action: 'on', reason: 'back to the field', decisions: {} });
ok('each held message needs Send or Drop first', r.status === 422 && r.d.held.length === 2 && get('v2:field').on === false, JSON.stringify(r.d.held));
pushed.length = 0;
r = await call(code.h1, '/api/admin/field', { action: 'on', reason: 'back to the field', decisions: { 'news:n1': 'send', 'msg:m1': 'drop' } });
ok('then it switches on', r.status === 200 && get('v2:field').on === true, JSON.stringify(r.d));
ok('the chosen post goes out, to the field too', get('v2:news').items[0].status === 'sent' && pushed.includes('rc'));
ok('the dropped message is kept, paused, not sent', get('v2:msgs').jobs[0].status === 'paused' && !get('v2:msgs').jobs[0].sent_count);
const rb = get('v2:rebuild').map((x) => x.kind + ':' + x.year);
ok('all of this year is queued to be read again, teachers too', ['students:2026', 'sampling:2026', 'teachers:2026'].every((k) => rb.includes(k)), rb.join(' '));
ok('alerts wait while that runs', await stillResuming(env, await fieldState(env)));
for (let i = 0; i < 8 && (await rereading(env)); i++) await cron();
await cron();
ok('and resume when it is done', !(await rereading(env)) && !get('v2:field').resuming);
ok('the field team can write again', (await call(rcCode, '/api/plan?region=TANGA', { action: 'draft', visits: [] })).status !== 403);

// the same KoBo records give the same numbers after an OFF and ON: nothing is lost or counted twice by the full re-read
const sid = SCHOOLS_BY_REGION.TANGA[0].id; let nid = 100;
for (const grade of ['1', '2', '3']) {
  const base = { year: '2026', today: '2026-10-19', 'id_data/school': sid, 'id_data/grade': grade, 'id_data/enumerator': 'Tester One', deviceid: 'p1', _submission_time: '2026-10-19T10:00:00' };
  DATA.s1.push({ ...base, _id: nid++, date: '2026-10-19', 'att_gr/att': '30' });
  for (let n = 1; n <= 8; n++) DATA.a1.push({ ...base, _id: nid++, 'group_intro/date': '2026-10-19', 'stu_info/rand_nr': String(n), stuid: `S${grade}${n}`, start: `2026-10-19T09:1${n}:00+03:00`, stu_avail: '1' });
  DATA.t1.push({ ...base, _id: nid++, 'group_intro/date': '2026-03-23', 't/gr_teacher_info/position': '2' });
}
const numbers = () => { const sum = get('v2:sum:2026'), y = get('v2:state:2026'); return JSON.stringify({ national: sum.national, flags: sum.flags.map((f) => [f.type, f.school, f.grade]), tf: y.tf, tfp: y.tfp, n: y.n, pupils: Object.values(y.sg).map((g) => g.rn.length) }); };
await call(code.h3, '/api/admin/field', { action: 'off', reason: 'comparing numbers' }); await cron(); await cron();
const before = numbers(), seen = get('v2:state:2026');
r = await call(code.h1, '/api/admin/field', { action: 'on', reason: 'comparing numbers', decisions: {} });
for (let i = 0; i < 12 && (await rereading(env)); i++) await cron();
await cron();
ok('records were really read', seen.n === 24 && seen.tf[sid].n === 3, `${seen.n} tests`);
ok('after OFF and ON the numbers are the same: nothing lost, nothing twice', r.status === 200 && !(await rereading(env)) && numbers() === before, numbers() === before ? '' : before + ' <> ' + numbers());

const Y = { tf: { X: { n: 2 } }, tfp: { a: 1 }, cells: {}, sg: {} }; clearForRebuild(Y, 'teachers');
ok('a teacher re-read starts from empty, so nothing is counted twice', !Object.keys(Y.tf).length && !Object.keys(Y.tfp).length);
done();
