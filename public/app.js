// KiuFunza 4 Field Command Center: one page, tabs depend on who signed in.
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { ph: null, phDate: null, phRegion: null, phErr: null, daysCache: {}, koboConfirm: null, restoreData: null, rosterMsg: null, daysRows: null, exTab: 'assess', tch: null, linked: null, exErr: null, real: null, viewAs: null, staffList: [], pred: null, brief: null, qOpen: null, cfg: null, code: null, who: null, tab: null, ov: null, pub: null, cmp: null, plan: null, year: null, explore: { q: '', lga: '', sub: 'schools' }, planRegion: null, selVisit: null, adm: null };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };

// Lead Coordinator (LC): the RC of one region who can also read every region of their organization. S.lcRegion is the region they are looking at (null = their own).
const isLead = () => Boolean(S.who && S.who.lead);
const lcRegions = () => (S.who && S.who.regions) || (isLead() ? ((S.ov && S.ov.regions) || (S.cmp && S.cmp.regions) || []).filter((r) => r.partner === S.who.lead).map((r) => r.region) : []);
const viewingOther = () => Boolean(isLead() && S.lcRegion && S.who.region && S.lcRegion !== S.who.region);
const LC_PATHS = /^\/api\/(overview|plan|forecast|brief|schools|phones|map|progress|narratives|teachers|linked|region)\b/;
const posLabel = (position, lead) => (lead ? `${position} · Lead Coordinator (LC)` : position);
async function api(path, opts = {}) {
  if (viewingOther() && (!opts.method || opts.method === 'GET') && LC_PATHS.test(path) && !/[?&]region=/.test(path)) path += (path.includes('?') ? '&' : '?') + 'region=' + encodeURIComponent(S.lcRegion);
  const headers = { ...(opts.headers || {}) };
  if (S.code && S.viewAs !== 'public') headers['x-access-code'] = S.code;
  if (S.viewAs && S.viewAs !== 'public' && !opts.noView) headers['x-view-as'] = /^(guest|hq):/.test(S.viewAs) ? S.viewAs : 'staff:' + S.viewAs;
  if (opts.body) headers['content-type'] = 'application/json';
  const res = await fetch(path, { ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status, data });
  return data;
}

// Treatment / Control is what the program cares about; M&E (baseline school and teacher survey, surprise visits) is added only to the schools that carry it
const armLabel = (s) => `${s.arm || ''}${s.mne === 'M&E' ? ' · M&E' : ''}`;
const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('en-GB'));
const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const nextLabel = (d, t) => (new Date(d + 'T00:00:00Z') - new Date(t + 'T00:00:00Z') === 864e5 ? 'Tomorrow' : 'Next school day');
const dayName = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortDate = (iso) => (iso ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '–');
const title = (s) => String(s || '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const FLAG_LABEL = { qa: 'QA visit finding', assign: 'Assigned vs who did the work', fast: 'Test too fast', slow: 'Test too slow', window: 'Outside school hours', gps: 'Far from school', skilltime: 'Skills skipped', dup: 'Pupil tested twice', notlist: 'Not on sampling list', latesub: 'Sent after the test day', team: 'Team size', over: 'Over the sample', short: 'Short of the sample', nosample: 'No sampling record', offcal: 'Visited off the calendar', headcount: 'Fewer phones than people', devshare: 'One phone, several names', devowner: 'Someone else\'s phone', devoverlap: 'Tests overlap on one phone', devtravel: 'Phone at two schools too fast', devswitch: 'Phone jumping between grades', devnames: 'Names changing on one phone', namedevs: 'One person, several phones', nameoverlap: 'Same person, tests overlap', devpeople: 'One phone, several people', edited: 'Record changed after it was sent' };

// ---------- shared pieces ----------
const kpi = (l, v, s = '', go = '') => `<div class="kpi${go ? ' click' : ''}"${go ? ` data-tab="${go}" title="Open"` : ''}><div class="l">${l}</div><div class="v num">${v}</div><div class="s">${s}</div></div>`;
const bar = (p, color) => `<div class="bar"><i style="width:${Math.min(100, p)}%;${color ? 'background:' + color : ''}"></i></div>`;
const statusPill = (s) => (s.done ? '<span class="pill good">Complete</span>' : s.started ? '<span class="pill warn">In progress</span>' : '<span class="pill mute">Not started</span>');

// finish dates follow this year's plan first (see predict.js); the older run-rate in the summary is only a fallback
const finishOf = (regionOrNull, fallback) => { const x = regionOrNull ? S.pred?.regions?.[regionOrNull] : S.pred?.national; return x && x.likely && (x.plan_finish || fallback !== undefined) ? x.likely : fallback; };
function regionState(r) {
  if (r.total && r.done >= r.total) return 'good';
  if (!r.started) return 'mute';
  const fp = S.pred?.regions?.[r.region];
  if (fp && S.pred.status !== 'waiting') return fp.level;
  if (r.behind) return 'bad';
  return r.pace > 0 ? 'good' : 'warn';
}
function tiles(regions) {
  const word = { good: 'on track', warn: 'slow', bad: 'at risk', mute: 'not started' };
  return `<div class="tiles">${regions.map((r) => { const st = regionState(r); return `<div class="tile ${st}" ${S.who ? `data-open="region:${esc(r.region)}"` : ""} style="${S.who ? "cursor:pointer" : ""}"><b>${esc(r.region)}</b><div class="n num">${r.done}<small>/${r.total}</small></div><small>${word[st]}</small></div>`; }).join('')}</div>
  <div class="legend"><span><i style="background:#2f8f5b"></i>on track</span><span><i style="background:#a87400"></i>slow</span><span><i style="background:#b8432a"></i>projected to miss the close date</span></div>`;
}

function barChart(series, { need, label = 'tests' } = {}) {
  const data = series.slice(-14);
  if (!data.length) return '<div class="empty">No tests yet.</div>';
  const W = 400, H = 170, p = { l: 34, r: 8, t: 12, b: 22 };
  const max = Math.max(10, ...data.map((d) => d[1]), need || 0) * 1.1;
  const iw = W - p.l - p.r, ih = H - p.t - p.b;
  const x = (i) => p.l + ((i + 0.5) * iw) / data.length, y = (v) => p.t + ih - (v / max) * ih;
  const bw = Math.min(26, iw / data.length - 6);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = (max * k) / 4; g += `<line class="gl" x1="${p.l}" x2="${W - p.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${p.l - 5}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`; }
  const bars = data.map((d, i) => `<rect x="${x(i) - bw / 2}" y="${y(d[1])}" width="${bw}" height="${p.t + ih - y(d[1])}" rx="3" fill="var(--teal)"><title>${shortDate(d[0])}: ${d[1]} ${label}</title></rect>`).join('');
  const lab = data.map((d, i) => (i % Math.ceil(data.length / 7) === 0 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${shortDate(d[0])}</text>` : '')).join('');
  const line = need ? `<line x1="${p.l}" x2="${W - p.r}" y1="${y(need)}" y2="${y(need)}" stroke="var(--c2)" stroke-width="2" stroke-dasharray="5 4"/><text x="${W - p.r}" y="${y(need) - 5}" text-anchor="end">needed ${Math.round(need)}/day</text>` : '';
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Tests per day">${g}${bars}${line}${lab}</svg>`;
}

const isOpen = (f) => !f.q || f.q.status !== 'resolved';
const fmtAt = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
// ---- the approval chain on a query: response, team review, first HQ review, final approval ----
const STAGE_IX = { open: 0, rework: 0, team: 1, hq1: 2, final: 3, approved: 4 };
const STAGE_TXT = { open: 'Waiting for the response', rework: 'Sent back for rework', team: 'Team review (RC or ARC)', hq1: 'First HQ review', final: 'Final approval', approved: 'Approved and closed' };
const ACT_TXT = { submitted: 'wrote the response', resubmitted: 'sent the response again', approved: 'approved', edited_approved: 'edited and approved', rejected: 'sent it back', skipped: 'skipped', closed: 'closed it', accepted_as_is: 'accepted it as it is', reopened: 'brought it back' };
const wfOf = (f) => (f.q && f.q.wf) || { stage: 'open', history: [] };
function qAbility(f) {
  const w = wfOf(f), me = S.who || {}, st = w.stage || 'open', H = w.history || []; const out = { respond: false, review: false, remind: false };
  if (S.viewAs || !me.role || viewingOther()) return out; // a Lead Coordinator reads other regions; only that region's own coordinators reply and review
  if (st === 'open' || st === 'rework') { out.respond = me.role === 'volunteer' ? Boolean(f.admin) && f.admin === me.name : (me.role === 'rc' || me.role === 'arc') && !f.vol; out.remind = (me.role === 'rc' || me.role === 'arc') && Boolean(f.vol); }
  else if (st === 'team') out.review = (me.role === 'rc' || me.role === 'arc') && !(w.response && w.response.by_id === me.id);
  else if (st === 'hq1') out.review = me.role === 'hq' && (me.review_level || 0) >= 2 && !/mundo/i.test(me.name || '');
  else if (st === 'final') out.review = me.role === 'hq' && (me.review_level || 0) >= 3 && !H.some((h) => h.level === 'hq1' && h.action !== 'rejected' && h.by_id === me.hq_id);
  return out;
}
function chainHtml(f) {
  const w = wfOf(f), st = w.stage || 'open', H = w.history || [], ix = STAGE_IX[st];
  const lastOf = (lvl) => [...H].reverse().find((h) => h.level === lvl && h.action !== 'skipped');
  const rej = st === 'rework' ? [...H].reverse().find((h) => h.action === 'rejected') : null;
  const steps = [['responder', 'Response'], ['team', 'Team review'], ['hq1', 'First HQ review'], ['final', 'Final approval']].map(([k, label], i) => {
    let cls = 'pending', sub = '';
    if (k === 'responder') { if (w.response && ix > 0) { cls = 'done'; sub = `${esc(w.response.by.split(' ')[0])} · ${fmtAt(w.response.at)}`; } else if (st === 'rework') { cls = 'cur'; sub = 'rework needed'; } else { cls = 'cur'; sub = 'waiting'; } }
    else if (rej && rej.level === k) { cls = 'bad'; sub = `sent back by ${esc(rej.by.split(' ')[0])}`; }
    else if (k === 'team' && H.some((h) => h.level === 'team' && h.action === 'skipped')) { cls = 'skip'; sub = 'not needed'; }
    else if (ix > i) { const h = lastOf(k); cls = 'done'; sub = h ? `${esc(h.by.split(' ')[0])} · ${fmtAt(h.at)}${h.action === 'edited_approved' ? ' · edited' : ''}` : ''; }
    else if (ix === i && st !== 'approved') { cls = 'cur'; sub = 'waiting'; }
    return `<div class="cs ${cls}"><b>${label}</b><small>${sub}</small></div>`;
  }).join('<i>›</i>');
  const resp = w.response ? `<div class="resp"><b>Response</b> by ${esc(w.response.by)}${w.response.on_behalf_of ? ' for ' + esc(w.response.on_behalf_of) : ''} · ${fmtAt(w.response.at)}${w.response.edited_by ? ` · <span class="pill warn">edited by ${esc(w.response.edited_by)}</span>` : ''}<br><span data-nt>${esc(w.response.text)}</span></div>` : '';
  const back = st === 'rework' && w.rework_note ? `<div class="resp bad"><b>Sent back:</b> <span data-nt>${esc(w.rework_note)}</span></div>` : '';
  const hist = H.length ? `<details class="fd"><summary>History (${H.length})</summary>${H.map((h) => `<div class="hrow"><b>${esc(h.by)}</b> <span class="m">${esc(h.role || '')} · ${fmtAt(h.at)}</span> ${esc(ACT_TXT[h.action] || h.action)}${h.on_behalf_of ? ' for ' + esc(h.on_behalf_of) : ''}${h.text ? `<div class="m" ${h.action === 'skipped' ? '' : 'data-nt'}>${esc(h.text)}</div>` : ''}${h.before ? `<div class="m"><span>Was:</span> <span data-nt>${esc(h.before)}</span></div>` : ''}</div>`).join('')}${S.who && S.who.role === 'hq' && hqLevel() === 'admin' && !/mundo|joram/i.test(S.who.name || '') && st !== 'approved' ? `<button class="btn sm ghost" data-act="qClose" data-k="${esc(f.qk)}">Close without the chain (Admin)</button>` : ''}</details>` : '';
  return `<div class="chain" title="${esc(STAGE_TXT[st])}">${steps}</div><div class="m" style="margin:4px 0"><b>${esc(STAGE_TXT[st])}</b></div>${resp}${back}${hist}`;
}
function qActions(f) {
  const a = qAbility(f); if (f.qk && a.remind) return `<div class="note" style="margin-top:6px">Waiting for ${esc(f.vol_name || f.admin)} to write the first response. You review it after.</div><button class="btn sm sec" data-act="qRemind" data-k="${esc(f.qk)}" style="margin-top:6px">Remind ${esc((f.vol_name || f.admin).split(' ')[0])}</button>`;
  if (!f.qk || (!a.respond && !a.review)) return '';
  const k = esc(f.qk), w = wfOf(f);
  if (S.qOpen === f.qk) {
    const mode = S.qMode || 'respond'; const pre = mode === 'edit' ? esc(w.response?.text || '') : mode === 'respond' && w.stage === 'rework' ? esc(w.response?.text || '') : '';
    const ph = mode === 'reject' ? 'Why are you sending it back? What should change?' : mode === 'edit' ? 'The corrected response' : 'What happened, and what was done? A sentence or two is enough.';
    const go = { respond: 'Submit for review', edit: 'Save and approve', reject: 'Send back' }[mode];
    return `<div class="qbox"><textarea id="qText" placeholder="${ph}">${pre}</textarea><div style="display:flex;gap:6px;margin-top:6px"><button class="btn sm" data-act="qSubmit" data-k="${k}" data-m="${mode}">${go}</button><button class="btn sm sec" data-act="qOpen" data-k="">Cancel</button></div></div>`;
  }
  if (a.respond) return `<button class="btn sm" data-act="qOpen" data-k="${k}" data-m="respond" style="margin-top:6px">${w.stage === 'rework' ? 'Rewrite the response' : 'Write the response'}</button>`;
  return `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn sm" data-act="qApprove" data-k="${k}">Approve</button><button class="btn sm sec" data-act="qOpen" data-k="${k}" data-m="edit">Edit and approve</button><button class="btn sm ghost" data-act="qOpen" data-k="${k}" data-m="reject">Send back</button></div>`;
}
const PHONE_HELP = {
  devoverlap: { what: 'One phone recorded two tests, by different people, during the same minutes. For example, Amina\'s test from 10:05 to 10:12 and Juma\'s from 10:08 to 10:15 on the same phone.', why: 'A phone can only test one pupil at a time. Overlapping times can mean a record was typed in afterwards, copied, or edited.', ok: 'Two pupils tested together on one phone by mistake, or the phone clock was wrong.', todo: 'Ask the test admin how the tests were done. If a record was entered later or edited, write it in your response.', sw: 'Simu moja imerekodi vipimo viwili kwa wakati mmoja. Eleza ilivyokuwa.' },
  devtravel: { what: 'The same phone sent tests from two different schools, and the time between them was too short to travel.', why: 'Schools are normally more than 30 minutes apart. It may mean the phone was passed to someone else, or the wrong school was chosen on the form.', ok: 'The wrong school was picked in the form, or the two schools are really next to each other.', todo: 'Ask who held the phone and which school each test was done at. Say it in your response.', sw: 'Simu moja ilituma vipimo kutoka shule mbili kwa muda mfupi sana.' },
  devswitch: { what: 'One phone kept jumping back and forth between two grades at the same school (for example Grade 1, then Grade 2, then Grade 1 again).', why: 'Each person normally works with one class at a time. Jumping around can mean two people shared the phone, or the grade was chosen wrongly.', ok: 'The test admin finished a group in one class and went back for a missing pupil.', todo: 'Ask who tested which class and write what happened.', sw: 'Simu ilihama mara kwa mara kati ya madarasa mawili. Eleza kwa nini.' },
  nameoverlap: { what: 'The same person has two tests running at the same time. For example, pupil A from 10:05 to 10:12 and pupil B from 10:08 to 10:15, both under one name.', why: 'One person can test only one child at a time. Overlapping times can mean a record was typed in afterwards, copied, or another person used this name.', ok: 'Two children finished the same task together by mistake, or the phone clock was wrong.', todo: 'Ask the person how the tests were done. If a record was entered later, or someone else tested under this name, write it in your response.', sw: 'Mtu mmoja ana vipimo viwili kwa wakati mmoja. Eleza ilivyokuwa.' },
  devpeople: { what: 'One phone was used under more than one name on the same day, in the morning and afternoon or at any time.', why: 'Each person should use their own phone and their own name. When people swap, we cannot tell who tested which child.', ok: 'One phone was lent because another was broken, lost or flat.', todo: 'Say who used the phone, when, and why. Each person uses their own name from now on.', sw: 'Simu moja ilitumika na majina tofauti siku moja. Kila mtu atumie simu na jina lake.' },
  qa: { what: 'An HQ observer watched this visit and noted items to follow up.', why: 'The observer\'s checklist is for support. Write what happened and what was done, or what will change, so the visit is understood and the next one goes smoothly.', normal: 'every checklist item answered Yes' },
  devnames: { what: 'Different names were typed on the same phone within a few minutes.', why: 'Each person should use their own phone and their own name. When names change on one phone, we cannot tell who really did the test.', ok: 'Two people took turns on one phone because one phone was broken or flat.', todo: 'Find out who used the phone and why. The next time, each person uses their own name and phone.', sw: 'Majina tofauti yaliandikwa kwenye simu moja. Kila mtu atumie simu na jina lake.' },
  namedevs: { what: 'The same person sent tests from more than one phone, and the times ran together.', why: 'One person cannot test on two phones at once. It may mean another person used this name.', ok: 'The phone ran out of battery and the person continued on a second phone.', todo: 'Ask the person which phones they used and why. If someone else used their name, say who.', sw: 'Mtu mmoja alituma vipimo kutoka simu zaidi ya moja kwa wakati mmoja.' },
  devshare: { what: 'Two or more names were used on one phone on the same day.', why: 'We want to know who did each test. Sharing phones hides that. It also means one person may not have had a phone.', ok: 'One phone was lent because another was broken, lost or flat.', todo: 'Say who shared the phone and why. If a phone is missing, tell your RC.', sw: 'Majina mawili au zaidi yametumika kwenye simu moja siku moja.' },
  headcount: { what: 'More test admins were named at the school than phones that sent tests.', why: 'Each test admin should send their own records from their own phone. A missing phone can mean someone worked on another person\'s phone or name.', ok: 'A person only helped with the children or the register and did not run tests.', todo: 'Confirm who was at the school and who tested. Write the names.', sw: 'Watu waliotajwa ni wengi kuliko simu zilizotuma vipimo.' },
  devowner: { what: 'A phone that is registered to one person was used under another person\'s name.', why: 'Each phone is assigned to its owner, so we can trust who did the test and who is responsible for the phone.', ok: 'The phone was lent for the day, or the wrong name was chosen in the form.', todo: 'Check if the phone was lent. Write who had it, and fix the owner in Phones and people if it changed for good.', sw: 'Simu ya mtu mmoja ilitumika kwa jina la mtu mwingine.' },
};
function phoneHelp(f) {
  const h = PHONE_HELP[f.type]; if (!h) return '';
  return `<details class="fd ph"><summary>What does this mean?</summary><div class="phbox"><p><b>What we saw.</b> ${esc(h.what)}</p><p><b>Why we check.</b> ${esc(h.why)}</p><p><b>It may be harmless if.</b> ${esc(h.ok)}</p><p><b>What to do.</b> ${esc(h.todo)}</p><p class="sw"><b>Kwa kifupi.</b> ${esc(h.sw)}</p></div></details>`;
}
// Where to go to put the problem right: each query type links to the page that holds the real fix
const PHONE_T = new Set(['devoverlap', 'devshare', 'devowner', 'devtravel', 'devswitch', 'devnames', 'namedevs', 'nameoverlap', 'devpeople', 'headcount']);
function fixLinks(f) {
  const has = (tab) => (TABS[roleKey()] || []).some((t) => t[0] === tab) && tabAllowed(tab); const out = [];
  const clean = (mode, kind, label) => { if (has('clean') && S.who.role !== 'volunteer' && !S.viewAs) out.push(`<button class="btn sm sec" data-act="fixClean" data-mode="${mode}" data-kind="${kind}" data-school="${esc(f.school)}" data-date="${esc(f.date || '')}" data-grade="${esc(f.grade || '')}" data-stu="${esc(((f.recs || [])[0] || [])[0] || '')}">${label}</button>`); };
  const tab = (k, label) => { if (has(k)) out.push(`<button class="btn sm ghost" data-tab="${k}">${label}</button>`); };
  if (f.type === 'dup') { clean('edit', 'students', 'Correct the pupil number (opens the form)'); clean('delete', 'students', 'Delete a repeat record (opens the form)'); tab('pupils', 'Open the pupil records'); }
  else if (f.type === 'nosample') { clean('delete', 'sampling', 'Look at the sampling records (opens the form)'); }
  else if (f.type === 'qa') tab('qa', 'Open the QA visit');
  else if (f.type === 'assign') { tab(PILOT_IDS.has(f.school) ? 'pilot' : 'plan', PILOT_IDS.has(f.school) ? 'Open the pilot day page' : 'Open the plan'); }
  else if (f.type === 'offcal' || f.type === 'team') tab('plan', 'Open the plan and calendar');
  else if (PHONE_T.has(f.type) || f.type === 'devtravel') tab('phones', 'Open the phones page');
  else if (['fast', 'slow', 'skilltime', 'window', 'gps', 'notlist', 'edited'].includes(f.type)) tab('pupils', 'Open the pupil records');
  return out.length ? `<div class="fixrow" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><span class="m" style="align-self:center">Fix it:</span>${out.join('')}</div>` : '';
}
const PILOT_IDS = new Set(['PS0302005', 'PS0302057', 'PS0302041', 'PS0302023', 'PS0302089']);
function flagList(all, { limit = 8, names = true, closed = false, more = false } = {}) {
  const flags = closed ? all.slice() : all.filter(isOpen);
  if (!flags.length) return '<div class="empty">No open flags. Nothing needs a call right now.</div>';
  const canResolve = S.who && S.who.role !== 'volunteer';
  const one = (f) => {
    const thread = f.q && f.q.thread.length ? `<div class="thread">${f.q.thread.map((m) => `<div><b>${esc(m.by)}</b> <span>${fmtAt(m.at)}</span><br><span data-nt>${esc(m.text)}</span></div>`).join('')}</div>` : '';
    const box = qActions(f);
    return `<div class="flag ${isOpen(f) ? 'openq' : 'doneq'}"><i class="st ${f.sev}"></i><div style="min-width:0;flex:1"><b>${lk('school', f.school, f.school_name || f.school)} · ${esc(FLAG_LABEL[f.type] || f.type)}${isOpen(f) && f.qk ? (() => { const ab = qAbility(f); return ab.review ? ' <span class="pill good">I review</span>' : ab.respond ? ' <span class="pill warn">I respond</span>' : ''; })() : ''}</b><span>${esc(f.region ? title(f.region) + ' · ' : '')}${esc(f.lga ? title(f.lga) + ' · ' : '')}${f.grade ? 'Grade ' + f.grade + ' · ' : ''}${esc(f.text)}${names && f.admin ? ' · ' + String(f.admin).split(' and ').map((n) => lk('person', n, n)).join(' and ') : ''}${f.date ? ' · ' + shortDate(f.date) : ''}</span>${f.hint ? `<span class="ft">${esc(f.hint)}</span>` : ''}${fixLinks(f)}${phoneHelp(f)}${thread}<details class="fd"><summary>Details to find the records</summary>${flagDetail(f)}</details>${f.qk ? chainHtml(f) : ''}${f.qk ? box : ''}${f.qk && S.who && S.who.role === 'hq' && !S.viewAs ? noteBtn('query:' + f.qk) : ''}</div></div>`;
  };
  return flags.slice(0, limit).map(one).join('') + (flags.length > limit ? (more ? `<div class="acts" style="margin-top:8px"><button class="btn sm" data-act="qMore">Show ${Math.min(20, flags.length - limit)} more (${flags.length - limit} left)</button></div>` : `<div class="note">+ ${flags.length - limit} more in the data explorer.</div>`) : '');
}

// A short prompt with a link to the queries page: what to answer, what to review, what is still moving
function queryPrompt() {
  return ''; // the queries line now lives in the action box at the top of every page
  const me = S.who || {}; if (!S.ov || !S.ov.mine || S.viewAs && false) return '';
  const fl = (S.ov.mine.flags || []).filter((f) => f.qk && isOpen(f)); if (!fl.length) return '';
  const st = (f) => wfOf(f).stage || 'open';
  const act = fl.filter((f) => { const a = qAbility(f); return a.respond || a.review; });
  const mineAnswer = act.filter((f) => qAbility(f).respond).length, toReview = act.filter((f) => qAbility(f).review).length;
  const moving = fl.filter((f) => ['team', 'hq1', 'final'].includes(st(f)) && !act.includes(f)).length;
  const waitVol = me.role !== 'volunteer' ? fl.filter((f) => ['open', 'rework'].includes(st(f)) && f.vol).length : 0;
  const bits = [mineAnswer ? `${mineAnswer} to answer` : '', toReview ? `${toReview} waiting for your review` : '', waitVol ? `${waitVol} waiting for a volunteer to answer` : '', moving ? `${moving} in review (follow them)` : ''].filter(Boolean);
  if (!bits.length) return '';
  const vol = me.role === 'volunteer'; const hot = mineAnswer + toReview > 0;
  return `<div class="banner ${hot ? 'bad' : ''}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:200px"><b>Queries:</b> ${bits.join(' · ')}.</span>${vol ? '<button class="btn sm" data-tab="queries">Open My queries</button>' : '<button class="btn sm" data-act="goMineQ">Open Queries</button>'}</div>`;
}
function briefCard(title0 = "Today's briefing") {
  const b = S.brief; if (!b) return '';
  const qBtn = S.who && S.who.role === 'volunteer' ? '<button class="btn sm ghost" data-tab="queries">Open My queries</button>' : (S.who ? '<button class="btn sm ghost" data-act="goMineQ">Open Queries</button>' : '');
  const items = b.items.length ? b.items.map((i) => `<div class="flag"><i class="st ${i.sev}"></i><div><span style="color:var(--ink);font-size:14px">${esc(i.text)}</span>${i.kind === 'flags' && i.sev !== 'good' ? `<div style="margin-top:4px">${qBtn}</div>` : ''}</div></div>`).join('') : '<div class="empty">Nothing to report yet.</div>';
  const ai = b.ai ? `<div class="aiwrap"><div class="ai-col"><h4>English</h4><ul>${(b.ai.en || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div><div class="ai-col"><h4>Kiswahili</h4><ul>${(b.ai.sw || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : '';
  const tm = Object.entries(b.tomorrow_schools || {}).map(([r, s]) => `<div class="m"><b>${esc(title(r))}</b>: ${s.map(esc).join(', ')}</div>`).join('');
  return `<div class="card brief"><h3>${title0}</h3><div class="sub">Worked out from the data and the plans. ${b.ai ? 'Wording by AI from the same facts.' : ''}</div>${items}${ai}${tm ? `<h4 style="margin:12px 0 4px">${nextLabel(b.tomorrow, b.today)}, ${dayName(b.tomorrow)}</h4>${tm}` : ''}</div>`;
}

function dataBanner() {
  const o = S.ov || S.pub; if (!o) return '';
  const years = o.years || [];
  const sel = years.length > 1 ? `<select id="yearSel" aria-label="Round">${years.map((y) => `<option value="${y}" ${y === o.year ? 'selected' : ''}>${y}${y === (S.cfg && S.cfg.year) ? '' : ' (archive)'}</option>`).join('')}</select>` : '';
  const warn = o.rehearsal ? `<div class="banner"><b>Rehearsal.</b> No 2026 endline data yet, so you are looking at ${esc(o.year)} data. Use it to practice. Live numbers appear after the first 2026 submission.</div>` : '';
  return `${warn}<div class="sel" style="margin-top:10px">${sel}${S.stale ? '<span class="pill warn">Showing the last update, refreshing…</span>' : ''}<span class="pill mute">Updated ${o.as_of ? new Date(o.as_of).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '–'}</span></div>`;
}

// ---------- views ----------
function viewProgress() {
  const o = S.pub; if (!o || o.status === 'waiting') return waiting();
  const n = o.national;
  return `${dataBanner()}<div class="pagehead"><div><h2>KiuFunza 4 · Endline ${esc(o.year)}</h2><p>Progress across ${o.regions.length} regions. Aggregate only: no names, no school results.</p></div></div>
  <div class="grid kpis">${kpi('Schools complete', `${fmt(n.done)}<small> / ${fmt(n.schools)}</small>`, pc(n.done, n.schools) + '% of schools')}${kpi('Pupils tested', fmt(n.tested), 'of ' + fmt(n.target) + ' sampled')}${kpi('Schools started', fmt(n.started), '')}${kpi('Projected finish', n.projected === 'done' ? 'Done' : finishOf(null, n.projected) ? shortDate(finishOf(null, n.projected)) : '–', 'at the last 5 days\' pace')}</div>
  <div class="card" style="margin-top:14px">${ring(n.tested, n.target, { label: `${fmt(n.tested)} of ${fmt(n.target)} sampled pupils tested`, sub: `${n.done} of ${n.schools} schools complete`, size: 112 })}</div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Regions</h3><div class="sub">Schools complete out of planned</div>${tiles(o.regions)}</div>
  <div class="card"><h3>Tests per day</h3><div class="sub">All regions</div>${barChart(n.series)}</div></div>`;
}

// ---- plain-language visuals: each one says in a sentence what it shows ----
function ring(value, total, { label = '', sub = '', size = 96 } = {}) {
  const p = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0; const r = 40, c = 2 * Math.PI * r;
  return `<div class="ringw"><svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--line)" stroke-width="10"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--teal)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/><text x="50" y="56" text-anchor="middle" font-size="22" font-weight="700" fill="var(--ink)">${Math.round(p * 100)}%</text></svg><div><b>${esc(label)}</b><div class="m">${esc(sub)}</div></div></div>`;
}
function rangeChart(items, close) { // each row: earliest to latest, a dot at the likely date, a line at the closing date
  const rows = items.filter((x) => x.likely); if (!rows.length) return '';
  const dt = (d) => Date.parse(d + 'T00:00:00Z') / 864e5; const lo = Math.min(...rows.map((x) => dt(x.earliest || x.likely)), dt(close) - 14), hi = Math.max(...rows.map((x) => dt(x.latest || x.likely)), dt(close) + 7);
  const X = (d) => ((dt(d) - lo) / (hi - lo)) * 100;
  return `<div class="rng">${rows.map((x) => `<div class="rrow"><span class="rl">${esc(x.label)}</span><div class="rt"><i class="rb ${x.level}" style="left:${X(x.earliest || x.likely)}%;width:${Math.max(1.2, X(x.latest || x.likely) - X(x.earliest || x.likely))}%"></i><b class="rd" style="left:${X(x.likely)}%" title="Most likely ${esc(shortDate(x.likely))}"></b><u class="rc" style="left:${X(close)}%" title="Field work closes ${esc(shortDate(close))}"></u></div></div>`).join('')}<div class="rleg"><span><i class="rb good"></i>earliest to latest</span><span><b class="rd"></b>most likely</span><span><u class="rc"></u>closes ${esc(shortDate(close))}</span></div></div>`;
}
function stackBar(parts) { const tot = parts.reduce((n, x) => n + x.v, 0) || 1; return `<div class="stk">${parts.map((x) => `<i style="width:${(100 * x.v) / tot}%;background:${x.c}" title="${esc(x.t)}: ${x.v}"></i>`).join('')}</div><div class="rleg">${parts.map((x) => `<span><i class="sw" style="background:${x.c}"></i>${esc(x.t)} <b>${x.v}</b></span>`).join('')}</div>`; }
function funnelCard() {
  const fl = (flagsAll() || []).filter((f) => f.qk); if (!fl.length) return '';
  const st = (f) => (f.q && f.q.wf && f.q.wf.stage) || 'open'; const c = (k) => fl.filter((f) => k.includes(st(f)) && !(f.q && f.q.status === 'resolved' && st(f) !== 'approved')).length;
  const parts = [{ t: 'Waiting for a reply', v: c(['open', 'rework']), c: 'var(--warn)' }, { t: 'Team review', v: c(['team']), c: 'var(--teal)' }, { t: 'First HQ review', v: c(['hq1']), c: 'var(--c5)' }, { t: 'Final approval', v: c(['final']), c: 'var(--chart-navy)' }, { t: 'Approved', v: fl.filter((f) => st(f) === 'approved').length, c: 'var(--good)' }];
  const days = fl.map((f) => { const w = f.q && f.q.wf; if (!w || !w.response || !w.history || !w.history.length) return null; const t0 = Date.parse(w.history[0].at), t1 = Date.parse(w.response.at); return Number.isFinite(t0) && Number.isFinite(t1) ? Math.max(0, (t1 - t0) / 864e5) : null; }).filter((x) => x !== null).sort((a, b) => a - b);
  const med = days.length ? days[Math.floor(days.length / 2)] : null; const wait = parts[0].v;
  return `<div class="card" style="margin-top:14px"><h3>Where the queries are</h3><div class="sub">${wait ? `${wait} ${wait === 1 ? 'query is' : 'queries are'} waiting for a reply.` : 'No query is waiting for a reply.'}${med !== null ? ` Replies usually take about ${med < 1 ? 'under a day' : med.toFixed(1) + ' days'} once raised.` : ''}</div>${stackBar(parts)}</div>`;
}
function lateCard() {
  const A = (S.ov && S.ov.admins) || []; let same = 0, d1 = 0, d2 = 0, d3 = 0; for (const a of A) { const x = a.sub_all; if (x) { same += x.same || 0; d1 += x.d1 || 0; d2 += x.d2 || 0; d3 += x.d3 || 0; } }
  const n = same + d1 + d2 + d3; if (!n) return '';
  return `<div class="card" style="margin-top:14px"><h3>How fast records are sent</h3><div class="sub"><b>${Math.round((100 * same) / n)}%</b> of records reached us the same day they were taken. Late records are harder to check and fix.</div>${stackBar([{ t: 'Same day', v: same, c: 'var(--good)' }, { t: '1 day later', v: d1, c: 'var(--teal)' }, { t: '2 days later', v: d2, c: 'var(--warn)' }, { t: '3+ days later', v: d3, c: 'var(--bad)' }])}</div>`;
}
function heatCard() { // region by day: how many pupils were tested each day (the last 14 days with testing)
  const R = (S.ov && S.ov.regions) || [];
  const days = [...new Set(R.flatMap((r) => (r.series || []).filter((x) => x[1] > 0).map((x) => x[0])))].sort().slice(-14); if (days.length < 1) return '';
  const grid = R.map((r) => { const m = {}; for (const [d, n] of r.series || []) m[d] = (m[d] || 0) + n; return [r.region, days.map((d) => m[d] || 0)]; });
  const vals = grid.flatMap((g) => g[1]).filter((v) => v > 0).sort((a, b) => a - b); const cap = Math.max(1, vals[Math.floor(0.9 * (vals.length - 1))] || 1); // one very big day (the pilot) must not wash out the rest
  const lvl = (v) => (v ? Math.min(5, Math.max(1, Math.ceil((5 * Math.min(v, cap)) / cap))) : 0);
  const head = (d, i) => { const t = new Date(d + 'T00:00:00Z'); const first = i === 0 || d.slice(5, 7) !== days[i - 1].slice(5, 7); return `<em title="${esc(shortDate(d))}">${t.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}<br>${first ? esc(shortDate(d)) : t.getUTCDate()}</em>`; };
  return `<div class="card" style="margin-top:14px"><h3>Pupils tested, by region and day</h3><div class="sub">One column for each day with testing (the last ${days.length >= 14 ? '14' : days.length}). The stronger the color, the more pupils tested that day. An empty or pale cell on a field day is a region to ask about.</div><div class="heatscroll"><div class="heatw" style="grid-template-columns:minmax(64px,90px) repeat(${days.length},minmax(30px,1fr));min-width:${90 + days.length * 36}px"><span></span>${days.map(head).join('')}${grid.map(([r, vals2]) => `<b>${esc(title(r))}</b>${vals2.map((v) => `<i class="h${lvl(v)}" title="${esc(title(r))}: ${v}">${v || ''}</i>`).join('')}`).join('')}</div></div></div>`;
}
function weekStrip() { // the next seven working days of the region: how many schools each day and whether notices are late
  const P = S.plan && S.plan.plan; if (!P || !P.visits) return ''; const today = (S.ov && S.ov.today) || ''; const days = []; let d = new Date(today + 'T00:00:00Z'); while (days.length < 7) { const w = d.getUTCDay(); if (w && w < 6) days.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  const cells = days.map((x) => { const vs = P.visits.filter((v) => v.date === x); const late = vs.filter((v) => v.aek_state === 'late' || v.ht_state === 'late').length; return `<div class="wd ${vs.length >= 3 ? 'three' : ''}"><em>${esc(dayName(x))}</em><b>${vs.length || '–'}</b><span>${vs.length ? (vs.length === 1 ? 'school' : 'schools') : 'none planned'}</span>${late ? `<u>${late} notice${late > 1 ? 's' : ''} late</u>` : ''}</div>`; }).join('');
  const busy = days.filter((x) => P.visits.filter((v) => v.date === x).length >= 3).length; const lateAll = P.visits.filter((v) => days.includes(v.date) && (v.aek_state === 'late' || v.ht_state === 'late')).length;
  return `<div class="card" style="margin-top:14px"><h3>The week ahead</h3><div class="sub">${busy ? busy + ' day' + (busy > 1 ? 's have' : ' has') + ' three schools. ' : ''}${lateAll ? lateAll + ' notice' + (lateAll > 1 ? 's are' : ' is') + ' late.' : 'No late notices.'}</div><div class="wk">${cells}</div></div>`;
}
const dShort = (d) => (d ? shortDate(d) : 'after 4 Dec');
function forecastCard(regionOnly) {
  const P = S.pred; if (!P || P.status === 'waiting' || !P.regions) return '';
  const regs = Object.entries(P.regions).filter(([r]) => !regionOnly || r === regionOnly);
  const risk = (P.at_risk || []).filter((x) => !regionOnly || x.region === regionOnly);
  const rows = regs.sort((a, b) => a[1].p_on_time - b[1].p_on_time).map(([r, f]) => `<tr class="click" data-open="region:${esc(r)}"><td><b>${esc(title(r))}</b></td><td class="r num">${f.remaining}</td><td class="r num">${f.needed_per_day}</td><td class="r num">${f.recent_pace ?? '–'}</td><td class="r">${chip(f.p_on_time + '%', f.level)}</td><td>${f.remaining ? esc(dShort(f.likely)) : 'done'}</td><td class="hide-s">${f.remaining ? esc(dShort(f.earliest)) + ' – ' + esc(dShort(f.latest)) : ''}</td></tr>`).join('');
  const nat = !regionOnly ? `<p style="margin:0 0 10px">All regions: <b>${P.national.p_on_time}%</b> chance of finishing school visits by ${shortDate(P.close)}${P.national.p_by_close != null ? ` and <b>${P.national.p_by_close}%</b> before schools close on ${shortDate(P.school_close)}` : ''}. Most likely <b>${esc(dShort(P.national.likely))}</b>, range ${esc(dShort(P.national.earliest))} to ${esc(dShort(P.national.latest))}.</p>` : '';
  const rk = risk.length ? `<h4 style="margin:14px 0 4px">Schools to chase</h4>${risk.slice(0, 8).map((x) => `<div class="flag"><i class="st ${x.kind === 'missed' ? 'bad' : 'warn'}"></i><div><b>${lk('school', x.school, x.name)}</b><span>${esc(title(x.lga))} · planned ${shortDate(x.planned)} · ${x.kind === 'missed' ? 'not visited' : 'started, not finished'} · ${x.days_overdue} day(s) ago</span></div></div>`).join('')}` : '';
  return `<div class="card"><h3>Forecast</h3><div class="sub">${P.pre_field ? 'Before field work: if 2026 repeats the ' + esc(P.baseline_year || 'earlier') + ' daily pattern.' : 'From each region\'s recent days and last round\'s daily pattern, 1,500 simulated runs.'} The chance is of finishing the school visits by ${shortDate(P.close)}. Schools close ${shortDate(P.school_close || P.close)}, so no school can be visited after that. Cleaning, payments and reports have their own dates.</div>${nat}${rangeChart(regs.filter(([, f]) => f.remaining).map(([r, f]) => ({ label: title(r), earliest: f.earliest, likely: f.likely, latest: f.latest, level: f.level })).filter((x) => x.likely), P.close)}<div class="tbl"><table><thead><tr><th>Region</th><th class="r">Left</th><th class="r">Need/day</th><th class="r">Pace</th><th class="r">On time</th><th>Likely</th><th class="hide-s">Range</th></tr></thead><tbody>${rows}</tbody></table></div>${rk}</div>`;
}
function waiting() { return `<div class="empty"><h3>Waiting for data</h3><p>The first numbers appear a few minutes after the first submissions reach KoBo.</p></div>`; }

function viewRegion() {
  const o = S.ov; if (!o || o.status === 'waiting') return waiting();
  pgEnsure(); const PG = S.pg.data && S.pg.data.status === 'ok' ? S.pg.data : null;
  const m = o.mine, r = m.region, schools = m.schools;
  const flags = m.flags.filter(isOpen);
  const tpg = r.region === 'DODOMA' ? 40 : 20;
  const remaining = r.total - r.done;
  const rows = schools.slice().sort((a, b) => (a.done - b.done) || (b.started - a.started) || a.name.localeCompare(b.name)).map((s) => {
    const t = s.g[1].av + s.g[2].av + s.g[3].av, tg = s.g[1].target + s.g[2].target + s.g[3].target;
    return `<tr class="click" data-open="school:${esc(s.id)}"><td><b>${esc(s.name)}</b></td><td class="hide-s">${esc(title(s.lga))}</td><td class="hide-s">${esc(armLabel(s))}</td><td class="num hide-s">${s.g[1].av}/${s.g[1].target}</td><td class="num hide-s">${s.g[2].av}/${s.g[2].target}</td><td class="num hide-s">${s.g[3].av}/${s.g[3].target}</td><td>${bar(pc(t, tg))}</td><td>${statusPill(s)}</td></tr>`;
  }).join('');
  const neededPerDay = remaining > 0 ? remaining / Math.max(1, workingLeft(o.today)) : 0;
  return `${dataBanner()}${cvActingBanner()}<div class="pagehead"><div><h2>Habari, ${esc((S.who.name || '').split(' ')[0])}</h2><p>${esc(S.who.role === 'arc' ? 'Assistant Regional Coordinator' : viewingOther() ? 'Lead Coordinator (LC), ' + S.who.lead + ' · reading' : isLead() ? 'Regional Coordinator and Lead Coordinator (LC), ' + S.who.lead : 'Regional Coordinator')} · ${esc(title(r.region))} · ${dayName(o.today)} · ${r.total} schools · target ${tpg} pupils per grade per school</p></div></div>
  <div class="grid kpis">${kpi('Schools complete', `${r.done}<small> / ${r.total}</small>`, pc(r.done, r.total) + '%')}${kpi('Pupils tested', fmt(r.tested), 'of ' + fmt(r.target))}${kpi('Open flags', flags.length, flags.filter((f) => f.sev === 'bad').length + ' need a call', 'allq')}${kpi('Pace', r.pace + ' / day', 'schools per field day, last 5 days')}${(S.who.role === 'rc' || S.who.role === 'arc') && m.sub_rank ? kpi('Your place', m.sub_rank.pos + ' of ' + m.sub_rank.of, 'sending records early, in your region') : ''}${kpi('Projected finish', r.projected === 'done' ? 'Done' : finishOf(r.region, r.projected) ? shortDate(finishOf(r.region, r.projected)) : '–', r.behind ? 'after the 4 Dec close' : 'before the 4 Dec close')}</div>
  ${queryPrompt()}
  ${PG ? '' : `<div class="card" style="margin-top:14px">${ring(r.tested, r.target, { label: `${fmt(r.tested)} of ${fmt(r.target)} pupils tested`, sub: `${r.done} of ${r.total} schools complete` })}</div>`}${PG ? pgTop(PG) : S.pg.err ? `<div class="note" style="margin-top:14px">The progress board could not load (${esc(S.pg.err)}). The rest of this page still works.</div>` : '<div class="card" style="margin-top:14px"><div class="empty">Working out where the region stands…</div></div>'}${weekStrip()}
  ${PG ? pgTracker(PG) + pgFolds(PG) : ''}
  ${ownSection()}
  <div class="grid two" style="margin-top:14px">${PG ? `<div style="display:grid;gap:14px;align-content:start">${briefCard()}${forecastCard(r.region)}</div>` : `<div class="card"><h3>Schools in ${esc(title(r.region))}</h3><div class="sub">Pupils tested against sample, by grade</div><div class="tbl"><table><thead><tr><th>School</th><th class="hide-s">LGA</th><th class="hide-s">Type</th><th class="hide-s">Gr 1</th><th class="hide-s">Gr 2</th><th class="hide-s">Gr 3</th><th>Progress</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`}
  <div style="display:grid;gap:14px;align-content:start">${PG ? '' : `${briefCard()}${forecastCard(r.region)}`}<div class="card"><h3>Needs your call</h3><div class="sub">Checked after every submission</div>${flagList(flags)}</div>
  <div class="card"><h3>Tests per day</h3><div class="sub">Dashed line is the daily pace needed to finish by the 10 Nov target</div>${barChart(r.series, { need: neededPerDay * (tpg * 3 / 1) })}</div></div></div>`;
}
// ---------- region progress: schools against the plan, what is pending and who it waits on, and how the team is doing ----------
S.pg = S.pg || { f: 'all' };
async function loadProgress() {
  try { S.pg = { ...S.pg, err: null, busy: true }; const d = await api('/api/progress'); S.pg = { ...S.pg, data: d.standing ? null : d, standing: d.standing || null, err: null, busy: false, at: Date.now() }; }
  catch (e) { S.pg = { ...S.pg, err: e.message, busy: false, at: Date.now() }; }
  render();
}
function pgEnsure() { const key = String(S.who && S.who.id) + '|' + (S.who && S.who.role); if (S.pg.key !== key) S.pg = { f: 'all', key }; const p = S.pg; if (!p.busy && (!p.at || Date.now() - p.at > 90e3)) loadProgress(); } // one cache per person, so a preview as someone else never shows the previous person's board
const PG_LAB = { done: 'Complete', started: 'In progress', behind: 'Behind plan', today: 'Visit today', planned: 'Planned', unplanned: 'No date yet' };
const PG_COL = { done: 'var(--good)', started: 'var(--c2)', behind: 'var(--bad)', today: 'var(--teal)', planned: 'var(--ink3)', unplanned: 'var(--line)' };
const PG_ORDER = ['done', 'started', 'behind', 'today', 'planned', 'unplanned'];
const pgCat = (s) => (s.status === 'done' ? 'done' : s.status === 'started' ? 'started' : s.plan && s.plan.outcome === 'missed' ? 'behind' : s.plan && s.plan.outcome === 'today' ? 'today' : s.plan ? 'planned' : 'unplanned');
function pgChart(series) { // cumulative schools due by the plan (dashed) against schools complete (solid); the vertical line is today
  if (!series || series.length < 2) return '';
  const W = 320, H = 130, L = 26, Rr = 8, T = 8, B = 22; const mx = Math.max(1, ...series.map((p) => Math.max(p.plan, p.done)));
  const X = (i) => L + (i / (series.length - 1)) * (W - L - Rr), Y = (v) => T + (1 - v / mx) * (H - T - B);
  const pts = (key, keep) => series.map((p, i) => (keep(p) ? `${X(i).toFixed(1)},${Y(p[key]).toFixed(1)}` : null)).filter(Boolean).join(' ');
  const ti = series.findIndex((p) => p.future), tx = ti < 0 ? X(series.length - 1) : X(Math.max(0, ti - 0.5));
  const last = series.filter((p) => !p.future).slice(-1)[0] || series[0];
  return `<svg viewBox="0 0 ${W} ${H}" class="pgc" role="img" aria-label="Schools due by the plan against schools complete, by day"><line x1="${L}" y1="${Y(0)}" x2="${W - Rr}" y2="${Y(0)}" stroke="var(--line)"/><line x1="${L}" y1="${Y(mx)}" x2="${W - Rr}" y2="${Y(mx)}" stroke="var(--line)" stroke-dasharray="2 4"/><line x1="${tx.toFixed(1)}" y1="${T}" x2="${tx.toFixed(1)}" y2="${H - B}" stroke="var(--ink3)" stroke-dasharray="3 3"/><polyline points="${pts('plan', () => true)}" fill="none" stroke="var(--teal)" stroke-width="2.2" stroke-dasharray="5 4"/><polyline points="${pts('done', (p) => !p.future)}" fill="none" stroke="var(--c2)" stroke-width="2.8"/><circle cx="${X(series.indexOf(last)).toFixed(1)}" cy="${Y(last.done).toFixed(1)}" r="4" fill="var(--c2)"/><text x="${L - 4}" y="${Y(mx) + 4}" text-anchor="end" font-size="10" fill="var(--ink3)">${mx}</text><text x="${L - 4}" y="${Y(0) + 4}" text-anchor="end" font-size="10" fill="var(--ink3)">0</text><text x="${L}" y="${H - 6}" font-size="10" fill="var(--ink3)">${esc(shortDate(series[0].date))}</text><text x="${W - Rr}" y="${H - 6}" text-anchor="end" font-size="10" fill="var(--ink3)">${esc(shortDate(series[series.length - 1].date))}</text><text x="${(tx + 3).toFixed(1)}" y="${T + 9}" font-size="10" fill="var(--ink3)">today</text></svg><div class="pglg"><span><i class="ln dash"></i>Schools due by the plan</span><span><i class="ln"></i>Schools complete</span></div>`;
}
function pgTop(P) {
  const c = P.counters, pl = c.plan, r = S.ov.mine.region; const n = P.schools.length || 1; const cnt = {}; for (const s of P.schools) { const k = pgCat(s); cnt[k] = (cnt[k] || 0) + 1; }
  const bar = `<div class="sbar" role="img" aria-label="${esc(PG_ORDER.filter((k) => cnt[k]).map((k) => PG_LAB[k] + ' ' + cnt[k]).join(', '))}">${PG_ORDER.filter((k) => cnt[k]).map((k) => `<i style="width:${((100 * cnt[k]) / n).toFixed(2)}%;background:${PG_COL[k]}"></i>`).join('')}</div>`;
  const leg = `<div class="sleg">${PG_ORDER.filter((k) => cnt[k]).map((k) => `<button class="pgseg${S.pg.f === k ? ' on' : ''}" data-act="pgFilter" data-f="${k}"><i style="background:${PG_COL[k]}"></i>${PG_LAB[k]} <b>${cnt[k]}</b></button>`).join('')}${S.pg.f !== 'all' ? '<button class="pgseg" data-act="pgFilter" data-f="all">Show all</button>' : ''}</div>`;
  const gap = pl.due_before_today - pl.complete_of_due;
  const sum = !pl.submitted ? '<div class="note">The whole-field plan is not submitted yet. The plan line starts as soon as it is.</div>' : `<p class="pgsum">${gap > 0 ? `<b class="bad">${gap} ${gap === 1 ? 'school is' : 'schools are'} behind the plan.</b>` : '<b class="good">On plan.</b>'} ${pl.due_before_today} ${pl.due_before_today === 1 ? 'school was' : 'schools were'} due before today and ${pl.complete_of_due} ${pl.complete_of_due === 1 ? 'is' : 'are'} complete.${c.schools.due_today ? ` ${c.schools.due_today} due today.` : ''}${c.schools.upcoming ? ` ${c.schools.upcoming} planned later.` : ''}</p>`;
  const q = c.queries, qs = c.questions, R = S.ov.mine.region;
  const tiles = `<div class="grid kpis" style="margin-top:12px">${kpi('Queries open', q.open, q.overdue ? `${q.overdue} overdue · oldest ${q.oldest} days` : q.open ? 'none overdue' : 'all clear', 'allq')}${kpi('Waiting for review', q.in_review, q.in_review ? 'responses for the RC or ARC' : 'nothing waiting', 'allq')}${kpi('Questions for you', qs.with_rc, qs.with_rc ? 'from your team' : 'none waiting', 'ask')}${kpi('Data clean', c.clean.pct == null ? '–' : c.clean.pct + '%', c.clean.checks_open + ' open checks', 'allq')}</div>`;
  return `<div class="card pgtop" style="margin-top:14px"><div class="pgrings"><div>${ring(R.tested, R.target, { label: `${fmt(R.tested)} of ${fmt(R.target)} pupils tested`, sub: 'pupils tested' })}</div><div>${ring(c.schools.done, c.schools.total, { label: `${c.schools.done} of ${c.schools.total} schools complete`, sub: `${c.schools.started} in progress · ${c.schools.waiting} not started` })}</div></div><div class="grid two" style="margin-top:12px"><div><h3>Schools in ${esc(title(R.region))}</h3><div class="sub">Tap a colour to list those schools below</div>${bar}${leg}${sum}</div><div><h3>Against the plan</h3><div class="sub">Cumulative schools, by working day</div>${pl.submitted ? pgChart(pl.series) : '<div class="empty">No plan line yet.</div>'}</div></div>${tiles}</div>`;
}
const PG_KIND = { visit: 'Visit', plan: 'Plan', notice: 'Notice', sampling: 'Attendance', query: 'Query', question: 'Question' };
function pgChips(s) {
  const by = {}; for (const p of s.pending) { const b = (by[p.kind] ||= { n: 0, sev: 'warn', text: '' }); b.n += 1; if (p.sev === 'bad') b.sev = 'bad'; b.text += (b.text ? '; ' : '') + p.text; }
  return Object.entries(by).map(([k, b]) => `<span class="chip c-${b.sev}" title="${esc(b.text)}">${esc(PG_KIND[k] || k)}${b.n > 1 ? ' ' + b.n : ''}</span>`).join(' ') || (s.status === 'done' ? '<span class="m">nothing pending</span>' : '<span class="m">–</span>');
}
function pgTracker(P) {
  const f = S.pg.f; const list = P.schools.filter((s) => f === 'all' || pgCat(s) === f);
  const rank = { bad: 0, warn: 1, mute: 2, good: 3 };
  list.sort((a, b) => (rank[a.tone] - rank[b.tone]) || ((a.plan ? a.plan.date : '9') < (b.plan ? b.plan.date : '9') ? -1 : 1) || a.name.localeCompare(b.name));
  const lim = f === 'all' && !S.pg.all ? 8 : 999; const shown = list.slice(0, lim);
  const rows = shown.map((s) => { const k = pgCat(s); return `<tr class="click" data-open="school:${esc(s.id)}"><td><i class="tdot ${s.tone}"></i><b>${esc(s.name)}</b><div class="m">${esc(title(s.lga))}${s.mne === 'M&E' ? ' · M&E' : ''}</div></td><td class="hide-s">${s.plan ? `${esc(shortDate(s.plan.date))}${s.plan.lead ? `<div class="m">led by ${esc(s.plan.lead.split(' ')[0])}</div>` : ''}` : '<span class="m">no date</span>'}</td><td class="hide-s num">${s.g.map((x) => x.av + '/' + x.target).join(' · ')}</td><td>${bar(pc(s.tested, s.target), k === 'done' ? 'var(--good)' : '')}</td><td><span class="pill ${k === 'done' ? 'good' : k === 'behind' ? 'bad' : k === 'started' || k === 'today' ? 'warn' : 'mute'}">${PG_LAB[k]}</span></td><td>${pgChips(s)}</td></tr>`; }).join('');
  return `<div class="card" style="margin-top:12px"><h3>School tracker</h3><div class="sub">${f === 'all' ? (S.pg.all || list.length <= 8 ? 'Every school, most urgent first.' : 'The 8 schools that most need attention.') : PG_LAB[f] + ': ' + list.length + ' school' + (list.length === 1 ? '' : 's') + '.'} Tap a school for its plan, notices, pupils, queries with their answers, and questions.</div><div class="tbl"><table><thead><tr><th>School</th><th class="hide-s">Planned</th><th class="hide-s">Pupils Gr 1 · 2 · 3</th><th>Progress</th><th>Status</th><th>Pending</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">No schools here.</td></tr>'}</tbody></table></div>${f === 'all' && list.length > 8 ? `<div class="acts" style="margin-top:8px"><button class="btn sm sec" data-act="pgAll">${S.pg.all ? 'Show only the 8 most urgent' : `Show all ${list.length} schools`}</button></div>` : ''}</div>`;
}
const PG_STAGE = { open: 'Reply', rework: 'Sent back', team: 'Review', hq1: 'HQ', final: 'HQ' };
function pgWaiting(P) {
  const rows = P.waiting.map((w) => `<div class="wo"><div class="woh"><b>${w.role === 'volunteer' || w.role === 'rc' || w.role === 'arc' ? lk('person', w.who, w.who) : esc(w.who)}</b> ${chip(w.count, w.overdue ? 'bad' : 'warn')}${w.overdue ? ` <span class="m bad">${w.overdue} overdue</span>` : ''}</div><ul>${w.items.slice(0, 4).map((i) => `<li>${esc(String(i.text).slice(0, 90))}${i.school_name ? ` <span class="m">· ${i.school ? lk('school', i.school, i.school_name) : esc(i.school_name)}</span>` : ''}${i.days ? ` <span class="m">· ${i.days} ${i.days === 1 ? 'day' : 'days'}</span>` : ''}</li>`).join('')}${w.count > 4 ? `<li class="m">+ ${w.count - 4} more</li>` : ''}</ul></div>`).join('');
  return `<div class="sub">Everything open, grouped by who has the next step. Start with the red ones.</div>${rows || '<div class="empty">Nothing is waiting. Well done.</div>'}`;
}
function pgStats(r) { return [`${fmt(r.tested)} tested`, r.quality != null ? 'quality ' + r.quality : null, r.same_pct != null ? r.same_pct + '% sent same day' : null].filter(Boolean).join(' · '); }
function pgTeam(P) {
  const give = P.team.filter((r) => r.helps.length >= 2).sort((a, b) => b.helps.length - a.helps.length || b.tested - a.tested);
  const need = P.team.filter((r) => r.costs.length).sort((a, b) => b.queries.overdue - a.queries.overdue || b.costs.length - a.costs.length);
  const one = (r, k) => `<div class="pgp"><div><b>${lk('person', r.name, r.name)}</b> <span class="m">${esc(posLabel(r.position || '', r.lead))}</span></div><div class="m">${esc(pgStats(r))}</div><ul class="${k === 'give' ? 'help' : 'cost'}">${(k === 'give' ? r.helps : r.costs).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  return `<div class="sub">Who is carrying the team and who needs a hand. A person can be in both. These are things to thank and things to help with, not verdicts. People are compared with those in the same region who have tested at least ${PG_MIN} pupils.</div><div class="grid two"><div><h4>Carrying the team (${give.length})</h4>${give.map((r) => one(r, 'give')).join('') || `<div class="empty">Appears once people have tested ${PG_MIN} pupils.</div>`}</div><div><h4>Needs a hand (${need.length})</h4>${need.map((r) => one(r, 'need')).join('') || '<div class="empty">Nobody has anything waiting on them.</div>'}</div></div>`;
}
const PG_MIN = 20;
function pgCoords(P) {
  const rows = P.coordinators.map((c) => { const a = c.active, k = c.clean; return `<div class="pgp"><div><b>${lk('person', c.name, c.name)}</b> ${chip(esc(posLabel(c.position, c.lead)), c.role === 'rc' ? 'navy' : 'teal')}</div><div class="grid two" style="margin-top:6px"><div><h4>How active</h4><ul class="plain"><li>Responses written: <b>${a.replies}</b></li><li>Reviews done: <b>${a.reviewed}</b>${a.avg_review_h != null ? ` <span class="m">(usually within ${a.avg_review_h < 24 ? Math.round(a.avg_review_h) + ' hours' : Math.round((a.avg_review_h / 24) * 10) / 10 + ' days'})</span>` : ''}</li><li>Waiting for their review: <b class="${a.review_waiting ? 'bad' : ''}">${a.review_waiting}</b>${a.review_waiting ? ` <span class="m">(oldest ${a.review_oldest} ${a.review_oldest === 1 ? 'day' : 'days'})</span>` : ''}</li><li>Questions answered <b>${a.questions_answered}</b> · waiting <b class="${a.questions_waiting ? 'bad' : ''}">${a.questions_waiting}</b></li></ul></div><div><h4>How clean</h4>${k.schools ? `<ul class="plain"><li>Schools led: <b>${k.schools}</b> · tests <b>${fmt(k.tests)}</b></li><li>Clean: <b class="${k.pct != null && k.pct < 90 ? 'bad' : ''}">${k.pct == null ? '–' : k.pct + '%'}</b> <span class="m">(${k.checks_open} open ${k.checks_open === 1 ? 'check' : 'checks'})</span></li></ul>${k.led.filter((l) => l.clean_pct != null).slice(0, 4).map((l) => `<div class="m">${lk('school', l.id, l.name)}: ${l.clean_pct}% clean</div>`).join('')}` : '<div class="m">No schools led yet.</div>'}</div></div></div>`; }).join('');
  return `<div class="sub">Responses and reviews, how quickly reviews are done, and how clean the data is in the schools each one leads.</div>${rows}`;
}
function pgFold(id, head, note, body, open) { const st = (S.pg.fold || {})[id]; return `<details class="pgfold card" data-pgf="${id}"${(st === undefined ? open : st) ? ' open' : ''} style="margin-top:12px"><summary><b>${head}</b> <span class="m">${note}</span></summary>${body}</details>`; }
document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.pgf) S.pg.fold = { ...(S.pg.fold || {}), [d.dataset.pgf]: d.open }; }, true);
function pgFolds(P) {
  const q = P.counters.queries, w = P.waiting, od = w.reduce((t, x) => t + x.overdue, 0);
  const give = P.team.filter((r) => r.helps.length >= 2).length, need = P.team.filter((r) => r.costs.length).length, co = P.coordinators;
  return pgFold('wait', 'Waiting on', `${w.length} ${w.length === 1 ? 'person or group' : 'people or groups'} · ${od} overdue`, pgWaiting(P), false)
    + pgFold('team', 'The team', `${give} carrying the team · ${need} need a hand`, pgTeam(P), false)
    + pgFold('coords', 'RC and ARC: how active and how clean', co.map((c) => `${c.name.split(' ')[0]}: ${c.active.review_waiting} to review, ${c.clean.pct == null ? '–' : c.clean.pct + '%'} clean`).join(' · '), pgCoords(P), false);
}
// the school drawer: the plan, the notices, every query with its journey, and the questions asked about it
async function pgSchoolLoad(id) {
  const el = document.getElementById('pgSchool'); if (!el || el.dataset.id !== id) return;
  try { const d = await api('/api/progress/school?id=' + encodeURIComponent(id)); const e2 = document.getElementById('pgSchool'); if (e2 && e2.dataset.id === id) e2.innerHTML = pgSchoolHtml(d); }
  catch (e) { const e2 = document.getElementById('pgSchool'); if (e2) e2.innerHTML = `<div class="note">${esc(e.message)}</div>`; }
}
const pgSchoolOk = () => Boolean(S.who && (['rc', 'arc'].includes(S.who.role) || (S.who.role === 'hq' && !(Array.isArray(S.who.hide) && S.who.hide.length))));
const NOTE_ST = { sent: ['sent', 'good'], late: ['late', 'bad'], due: ['due today', 'warn'], upcoming: ['not due yet', 'mute'] };
const HIST_LAB = { submitted: 'Response sent', resubmitted: 'Response sent again', approved: 'Approved', rejected: 'Sent back', edited_approved: 'Edited and approved', skipped: 'Team review skipped', closed: 'Closed', accepted_as_is: 'Accepted as it is', reopened: 'Brought back' };
const LEVEL_LAB = { responder: 'response', team: 'team review', hq1: 'first HQ review', final: 'final approval', admin: 'admin' };
function pgQuery(q) {
  const tone = q.status === 'open' ? (q.waiting && q.waiting.overdue ? 'bad' : 'warn') : q.status === 'resolved' ? 'good' : 'mute';
  const wait = q.waiting ? `${esc(q.waiting.who)}${q.waiting.days ? ' · ' + q.waiting.days + (q.waiting.days === 1 ? ' day' : ' days') : ''}` : '';
  const hist = q.history.map((h) => `<li><b>${esc(HIST_LAB[h.action] || h.action)}</b> <span class="m">${esc(h.by)}${h.level ? ' · ' + esc(LEVEL_LAB[h.level] || h.level) : ''} · ${esc(fmtAt(h.at))}</span>${h.text ? `<div>${esc(h.text)}</div>` : ''}</li>`).join('');
  const thr = q.thread.map((m) => `<li><b>${esc(m.by)}</b> <span class="m">${esc(fmtAt(m.at))}</span><div>${esc(m.text)}</div></li>`).join('');
  return `<details class="pgq"><summary><span class="pill ${tone}">${esc(q.stage_label)}</span> <b>${esc(FLAG_LABEL[q.type] || q.type)}</b>${q.grade ? ' · Gr ' + q.grade : ''}${q.date ? ' · ' + esc(shortDate(q.date)) : ''}${q.person ? ' · ' + esc(q.person) : ''}${wait ? ` <span class="m">· waiting on ${wait}</span>` : ''}</summary><div class="pgqb">${q.text ? `<p class="m">${esc(q.text)}</p>` : ''}${q.note ? `<div class="note">${esc(q.note)}</div>` : ''}${q.response ? `<div class="resp"><b>Response</b> <span class="m">${esc(q.response.by)}${q.response.on_behalf_of ? ' for ' + esc(q.response.on_behalf_of) : ''} · ${esc(fmtAt(q.response.at))}</span><div>${esc(q.response.text)}</div></div>` : '<div class="m">No response yet.</div>'}${q.rework_note && q.stage === 'rework' ? `<div class="note">Sent back: ${esc(q.rework_note)}</div>` : ''}${hist ? `<h4>Journey</h4><ul class="plain">${hist}</ul>` : ''}${thr ? `<h4>Comments</h4><ul class="plain">${thr}</ul>` : ''}</div></details>`;
}
function pgSchoolHtml(d) {
  const r = d.row;
  const pend = r.pending.length ? `<ul class="pgpend">${r.pending.map((p) => `<li><i class="st ${p.sev}"></i>${esc(p.text)}${p.days ? ` <span class="m">· ${p.days} ${p.days === 1 ? 'day' : 'days'}</span>` : ''}</li>`).join('')}</ul>` : `<div class="note">${r.status === 'done' ? 'Complete, with nothing pending.' : 'Nothing pending.'}</div>`;
  const vis = d.visits.length ? `<div class="tbl"><table><thead><tr><th>Date</th><th>Led by</th><th>Team</th><th>Ward officer</th><th>Head teacher</th><th>Team told</th><th>Result</th></tr></thead><tbody>${d.visits.map((v) => `<tr><td>${esc(shortDate(v.date))}<div class="m">${esc(v.start || '')}</div></td><td>${esc(v.lead || '–')}</td><td class="m">${esc((v.team || []).join(', ') || '–')}</td><td>${chip(NOTE_ST[v.aek.state][0], NOTE_ST[v.aek.state][1])}<div class="m">due ${esc(shortDate(v.aek.due))}</div></td><td>${chip(NOTE_ST[v.ht.state][0], NOTE_ST[v.ht.state][1])}<div class="m">due ${esc(shortDate(v.ht.due))}</div></td><td>${chip(NOTE_ST[v.brief.state][0], NOTE_ST[v.brief.state][1])}</td><td>${v.outcome === 'visited' ? '<span class="pill good">visited</span>' : v.outcome === 'visited_other_day' ? '<span class="pill warn">other day</span>' : v.outcome === 'missed' ? '<span class="pill bad">not visited</span>' : v.outcome === 'today' ? '<span class="pill warn">today</span>' : '<span class="pill mute">planned</span>'}</td></tr>`).join('')}</tbody></table></div>` : `<div class="note">${d.plan_submitted ? 'No visit in the plan for this school.' : 'The whole-field plan is not submitted yet.'}</div>`;
  const chg = d.plan_changes.length ? `<ul class="plain">${d.plan_changes.map((c) => `<li>${esc(fmtAt(c.at))}: moved from ${esc(shortDate(c.from))} to ${esc(shortDate(c.to))} by ${esc(c.by)}${c.late ? ' <span class="pill bad">late change</span>' : ''}${c.reason ? ' · ' + esc(c.reason) : ''}${c.note ? ' · ' + esc(c.note) : ''}</li>`).join('')}</ul>` : '';
  const asks = d.asks.length ? d.asks.map((a) => `<div class="pgp"><div><span class="pill ${a.status === 'answered' ? 'good' : a.status === 'closed' ? 'mute' : 'warn'}">${esc(a.status === 'escalated' ? 'with HQ' : a.status)}</span> <b>${esc(a.by ? a.by.name : '')}</b> <span class="m">${esc(fmtAt(a.at))}</span></div>${a.events.map((e) => `<div class="m"><b>${esc(e.by)}</b> · ${esc(e.kind === 'asked' ? 'asked' : e.kind === 'answered' ? 'answered' : e.kind === 'escalated' ? 'sent to HQ' : e.kind === 'closed' ? 'closed' : 'follow-up')} · ${esc(fmtAt(e.at))}<div style="color:var(--ink);font-size:14px">${esc(e.text)}</div></div>`).join('')}</div>`).join('') : '<div class="note">No questions about this school.</div>';
  return `<h3 style="margin:16px 0 4px">Pending at this school</h3>${pend}<h3 style="margin:16px 0 4px">Plan, notices and result</h3>${vis}${chg}<h3 style="margin:16px 0 4px">Every query and its journey (${d.queries.length})</h3><div class="sub">${d.counts.open} open · ${d.counts.resolved} approved${d.counts.closed ? ' · ' + d.counts.closed + ' closed by a data change' : ''}${d.counts.withdrawn ? ' · ' + d.counts.withdrawn + ' withdrawn' : ''}. Tap one to read the response, the reviews and the comments.</div>${d.queries.map(pgQuery).join('') || '<div class="note">No queries at this school.</div>'}<h3 style="margin:16px 0 4px">Questions about this school (${d.asks.length})</h3>${asks}`;
}
// ---- the volunteer's own standing ----
const SD_TAG = { carrying: ['Carrying the team', 'good'], steady: ['Steady', 'mute'], waiting: ['Needs a hand', 'warn'] };
const ordinal = (r) => `${r.rank} of ${r.of}`;
function standStrip() {
  pgEnsure(); const st = S.pg.standing; if (!st || !st.me) return '';
  const me = st.me, t = SD_TAG[me.tag] || SD_TAG.steady; const rk = me.ranks || {};
  const fact = (l, v) => (v ? `<div class="sfact"><span>${l}</span><b>${esc(v)}</b></div>` : '');
  return `<div class="card stand" style="margin-top:12px"><div class="sth"><b>Your standing</b> <span class="pill ${t[1]}">${t[0]}</span><a href="#" class="lk" data-tab="stats" style="margin-left:auto">Details</a></div><div class="sfacts">${fact('Pupils tested', rk.tested ? ordinal(rk.tested) : fmt(me.tested))}${fact('Records sent early', rk.sent ? ordinal(rk.sent) : '')}${fact('Quality', rk.quality ? ordinal(rk.quality) : '')}${me.queries.owed ? `<div class="sfact warnf"><span>Waiting for you</span><b>${me.queries.owed}</b></div>` : ''}</div></div>`;
}
function standFull() {
  pgEnsure(); const st = S.pg.standing; if (!st) return S.pg.err ? '' : '<div class="card" style="margin-top:14px"><div class="empty">Working out your standing…</div></div>'; if (!st.me) return '';
  const me = st.me, t = SD_TAG[me.tag] || SD_TAG.steady, rk = me.ranks || {};
  const rank = (l, r, v) => `<tr><td>${l}</td><td class="r num">${r ? ordinal(r) : '–'}</td><td class="r num">${v}</td></tr>`;
  const list = (a, cls, empty) => (a.length ? `<ul class="${cls}">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<div class="m">${empty}</div>`);
  return `<div class="card" style="margin-top:14px"><h3>How you help the team</h3><div class="sub">${esc(title(st.region))} · ${st.team.members} test admins · ${st.schools.done} of ${st.schools.total} schools complete</div><p><span class="pill ${t[1]}">${t[0]}</span></p><div class="grid two"><div><h4>What you give the team</h4>${list(me.helps, 'help', 'Your strengths appear after you have tested 20 pupils.')}</div><div><h4>What is waiting on you</h4>${list(me.costs, 'cost', 'Nothing is waiting on you. Thank you.')}</div></div>
  <h4 style="margin-top:12px">Your place in the team</h4><div class="tbl"><table><thead><tr><th>Measure</th><th class="r">Place</th><th class="r">You</th></tr></thead><tbody>${rank('Pupils tested', rk.tested, fmt(me.tested))}${rank('Records sent the same day', rk.sent, me.same_pct == null ? '–' : me.same_pct + '%')}${rank('Test quality', rk.quality, me.quality ?? '–')}</tbody></table></div>
  ${(() => { const pr = (c, k) => `<div class="pgp"><div><b>${esc(c.name)}</b> <span class="m">${esc(c.position || '')}</span></div><div class="m">${esc(pgStats(c))}</div><ul class="${k === 'give' ? 'help' : 'cost'}">${(k === 'give' ? c.helps : c.costs).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`; return `<h4 style="margin-top:12px">Colleagues carrying the team (${st.carrying.length})</h4><div class="sub">Thank them, and ask how they work.</div>${st.carrying.map((c) => pr(c, 'give')).join('') || '<div class="m">Appears once people have tested 20 pupils.</div>'}<h4 style="margin-top:12px">Colleagues who need a hand (${st.needs.length})</h4><div class="sub">Offer help. A query waiting is often a question about what to write.</div>${st.needs.map((c) => pr(c, 'need')).join('') || '<div class="m">Nobody has anything waiting on them.</div>'}`; })()}
  <div class="m" style="margin-top:10px">Your place is compared with the other test admins in your region who have tested at least 20 pupils. A query waits on you when no response has been written 2 working days after the visit.</div></div>`;
}
// ---------- All teams: every region, and everyone's queries and reply speed, shared with the whole field team ----------
S.tg = S.tg || {};
async function loadTogether() {
  try { S.tg = { ...S.tg, err: null, busy: true }; const d = await api('/api/together'); S.tg = { ...S.tg, data: d, err: null, busy: false, at: Date.now() }; }
  catch (e) { S.tg = { ...S.tg, err: e.message, busy: false, at: Date.now() }; }
  render();
}
const speedTxt = (d) => (d == null ? '–' : d === 0 ? 'same day' : d + (d === 1 ? ' day' : ' days'));
const speedChipD = (d) => (d == null ? chip('–', 'mute') : chip(esc(speedTxt(d)), d <= 1 ? 'good' : d <= 2 ? 'warn' : 'bad'));
function tgPerson(p, key) {
  const val = { fastest: speedTxt(p.reply_days) + ` · ${p.answered} replied`, slowest: speedTxt(p.reply_days) + ` · ${p.answered} replied`, fewest: p.per100 + ' per 100 tests', most_open: p.open + ' open' + (p.overdue ? ` · ${p.overdue} overdue` : '') }[key];
  return `<div class="rank ${S.who && p.id === S.who.id ? 'me' : ''}"><span class="nm"><b>${lk('person', p.name, p.name)}</b> <span class="m">${esc(title(p.region))} · ${esc(posLabel(p.position || '', p.lead))}</span></span><span class="num" style="text-align:right">${esc(val)}</span></div>`;
}
function viewTogether() {
  const t = S.tg || {}; if (!t.busy && (!t.at || Date.now() - t.at > 90e3)) loadTogether();
  const head = '<div class="pagehead"><div><h2>All teams</h2><p class="intro">How every region is doing, and how each of us is doing with queries: who has the most, and how fast each person replies. We share it so we can learn from each other: ask the fastest repliers how they work, and offer help to colleagues who have queries waiting.</p></div></div>';
  if (t.err && !t.data) return head + `<div class="banner bad">${esc(t.err)}</div>`;
  if (!t.data) return head + '<div class="empty">Working it out…</div>';
  const D = t.data; if (D.status === 'waiting') return head + '<div class="empty">The data is not ready yet. Try again in a few minutes.</div>';
  const n = D.national, mine = S.who && S.who.region;
  const tiles = `<div class="grid kpis" style="margin-top:10px">${kpi('Queries open', n.open, `${n.overdue} overdue · ${n.queries} raised in all`)}${kpi('Usual reply', speedTxt(n.reply_days), 'working days from the visit')}${kpi('People', n.people, 'test admins and coordinators')}</div>`;
  const regRows = D.regions.map((r) => `<tr class="${r.region === mine ? 'me' : ''}"><td><b>${esc(title(r.region))}</b>${r.region === mine ? ' ' + chip('Your region', 'gold') : ''}<div class="m">${esc(r.partner || '')}</div></td><td class="num">${r.schools.done}/${r.schools.total}</td><td>${bar(r.pupils.pct ?? 0)}<div class="m">${r.pupils.pct ?? 0}% of pupils</div></td><td>${r.plan.submitted ? (r.plan.behind > 0 ? chip(r.plan.behind + ' behind', 'bad') : chip('On plan', 'good')) : chip('no plan yet', 'mute')}</td><td class="num hide-s">${r.queries.open}</td><td class="num hide-s">${r.queries.overdue ? `<b class="bad">${r.queries.overdue}</b>` : 0}</td><td>${speedChipD(r.queries.reply_days)}</td><td class="num hide-s">${r.clean_pct == null ? '–' : r.clean_pct + '%'}</td></tr>`).join('');
  const regions = `<div class="card" style="margin-top:14px"><h3>Regions</h3><div class="sub">Where each region stands against its plan, and how its queries are going.</div><div class="tbl"><table><thead><tr><th>Region</th><th>Schools</th><th>Pupils tested</th><th>Plan</th><th class="hide-s">Open queries</th><th class="hide-s">Overdue</th><th>Reply speed</th><th class="hide-s">Data clean</th></tr></thead><tbody>${regRows}</tbody></table></div></div>`;
  const H = D.highlights; const box = (ttl, sub, key) => `<div class="card"><h3>${ttl}</h3><div class="sub">${sub}</div>${(H[key] || []).map((p) => tgPerson(p, key)).join('') || '<div class="empty">Appears as queries are answered.</div>'}</div>`;
  const hl = `<div class="grid two" style="margin-top:14px">${box('Fastest to reply', 'Working days from the visit to the first response. Ask them how they do it.', 'fastest')}${box('Slowest to reply', 'Offer a hand: often it is a question about what to write.', 'slowest')}${box('Fewest queries', 'Per 100 pupils tested, for people with at least 20 tests.', 'fewest')}${box('Most queries open', 'Queries waiting for a response now.', 'most_open')}</div>`;
  const cols = [
    { k: 'name', label: 'Name', val: (p) => p.name, search: (p) => p.name + ' ' + p.region, html: (p) => `<b>${lk('person', p.name, p.name)}</b>${S.who && p.id === S.who.id ? ' ' + chip('You', 'gold') : ''}<div class="m">${esc(posLabel(p.position || '', p.lead))}</div>` },
    { k: 'region', label: 'Region', val: (p) => p.region, search: (p) => p.region, html: (p) => esc(title(p.region)) },
    { k: 'tested', label: 'Tested', cls: 'r num', small: 1, val: (p) => p.tested, html: (p) => fmt(p.tested) },
    { k: 'queries', label: 'Queries', cls: 'r num', val: (p) => p.queries, html: (p) => p.queries },
    { k: 'open', label: 'Open', cls: 'r num', val: (p) => p.open, html: (p) => (p.open ? `<b>${p.open}</b>` : 0) },
    { k: 'overdue', label: 'Overdue', cls: 'r num', val: (p) => p.overdue, html: (p) => (p.overdue ? chip(p.overdue, 'bad') : 0) },
    { k: 'per100', label: 'Per 100 tests', cls: 'r num', small: 1, val: (p) => p.per100, html: (p) => (p.per100 == null ? '–' : p.per100) },
    { k: 'reply', label: 'Reply speed', cls: 'r', val: (p) => p.reply_days, html: (p) => speedChipD(p.reply_days) },
    { k: 'answered', label: 'Replied', cls: 'r num', small: 1, val: (p) => p.answered, html: (p) => p.answered },
  ];
  const filters = [{ k: 'region', label: 'Region', get: (p) => p.region, options: (r) => [...new Set(r.map((p) => p.region))].sort().map((x) => [x, title(x)]) }, { k: 'role', label: 'Role', get: (p) => p.role, options: () => [['rc', 'Regional coordinator'], ['arc', 'Assistant coordinator'], ['volunteer', 'Test admin']] }];
  const all = `<div class="card" style="margin-top:14px"><h3>Everyone</h3><div class="sub">Click a column to sort: most queries, fewest, fastest or slowest to reply. Reply speed counts only queries that have been answered.</div>${dataTable('together', cols, D.people, { filters, sort: 'open', dir: -1, placeholder: 'Search a name or region', limit: 200 })}</div>`;
  return head + tiles + regions + hl + all;
}
function workingLeft(today) {
  let n = 0, d = new Date(today + 'T00:00:00Z'); const end = new Date(S.cfg.field.end + 'T00:00:00Z');
  while (d < end) { d.setUTCDate(d.getUTCDate() + 1); const w = d.getUTCDay(); if (w && w < 6) n++; }
  return Math.max(1, n);
}

function bandsText() { const b = S.ov?.bands; return b ? [1, 2, 3].map((g) => `Gr ${g}: ${b[g].p3.toFixed(1)}-${b[g].p99.toFixed(0)} min`).join(' · ') : ''; }

// ----- test admin screens -----
function viewDay() {
  const o = S.ov; if (!o || o.status === 'waiting') return waiting();
  const plan = S.plan?.plan;
  const today = o.today;
  const me = S.who;
  const mine = (plan?.visits || []).filter((v) => !v.team?.length || v.team.includes(me.name));
  const planned = mine.filter((v) => v.date === today);
  // schools this person actually tested at today (from their own records), even when the plan says another school
  const workedIds = [...new Set((o.mine.work || []).filter((w) => w[0] === today).map((w) => w[1]))];
  const plannedIds = new Set(planned.map((v) => v.school));
  const moved = workedIds.filter((id) => !plannedIds.has(id)).map((id) => ({ school: id, school_name: schoolName(id), lga: '', start: '', moved: true }));
  // a planned school that has no work yet stays listed, unless the person worked somewhere else today (then it is shown as 'planned, not worked')
  const todays = [...planned, ...moved];
  const next = mine.filter((v) => v.date > today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 4);
  const sch = Object.fromEntries((o.mine.schools || []).map((s) => [s.id, s]));
  const card = (v) => { const s = sch[v.school]; const g = s?.g; return `<div class="sch"><h4>${lk('school', v.school, v.school_name)}</h4><div class="m">${v.moved ? 'You worked here today · Umefanya kazi hapa leo' : `${esc(title(v.lga))} · ${esc(armLabel(v))} · starts ${esc(v.start)}`}</div>${v.moved ? '' : (!(workedIds.length) || workedIds.includes(v.school) ? '' : '<div class="note" style="margin-top:6px">Planned for you, but your records today are from another school. Tell your RC if the plan should change.</div>')}${g ? `<div class="gr">${[1, 2, 3].map((k) => `<div><b>${g[k].av}/${g[k].target}</b><small>Darasa ${k}</small></div>`).join('')}</div>` : ''}${s?.done ? '<div class="note" style="margin-top:8px">Shule imekamilika · School complete</div>' : ''}</div>`; };
  const mf = o.mine.flags.filter(isOpen).length;
  const lead = (o.mine.staff || []).filter((x) => x.role === 'rc' || x.role === 'arc'); const team = lead.length ? lead.map((x) => esc(x.name.split(' ')[0]) + ' (' + x.role.toUpperCase() + ')').join(', ') : '';
  return `${dataBanner()}<div class="pagehead"><div><h2>Habari, ${esc(me.name.split(' ')[0])}</h2><p>${esc(/^volunteer/i.test(me.position || '') || !me.position ? 'Test admin' + (me.position ? ' (' + me.position + ')' : '') : me.position)} · ${esc(title(me.region))} · ${dayName(today)}${team ? ' · ' + team : ''} · ${todays.length ? todays.length + ' school' + (todays.length > 1 ? 's' : '') + ' today' : 'no school today'}</p></div></div>
  ${queryPrompt()}
  ${standStrip()}
  ${(() => { let t = 0, g = 0; const ringSch = workedIds.length ? todays.filter((v) => workedIds.includes(v.school)) : todays; for (const v of ringSch) { const x = sch[v.school]; if (x) for (const k of [1, 2, 3]) { t += x.g[k].av; g += x.g[k].target; } } return g ? `<div class="card" style="margin-top:12px">${ring(t, g, { label: `${t} of ${g} pupils tested today`, sub: t >= g ? 'Well done. Check that every assessment is finished and sent.' : `${g - t} to go at ${ringSch.filter((v) => sch[v.school]).map((v) => esc(v.school_name)).join(' and ')}` })}</div>` : ''; })()}
  <h3 style="margin:14px 0 8px">Leo · Today</h3>${todays.length ? todays.map(card).join('') : '<div class="note">No school in the plan for you today. Check with your RC.</div>'}
  <h3 style="margin:18px 0 8px">Zinazofuata · Coming up</h3>${next.length ? next.map((v) => `<div class="sch"><h4>${esc(v.school_name)}</h4><div class="m">${dayName(v.date)} · ${esc(v.start)} · ${esc(title(v.lga))}</div></div>`).join('') : `<div class="note">${plan && plan.status === 'locked' ? 'No more school visits are planned for you. Schools close ' + shortDate(S.pred?.school_close || '2026-11-13') + '. If a school is left, your RC will tell you.' : 'Nothing planned yet. Your RC has not submitted the plan.'}</div>`}`;
}
// One row per day, school and grade. Tap it to open everything sent for that school and day: the sampling forms and every pupil file (numbers only).
S.wkOpen = S.wkOpen || {}; S.wkf = S.wkf || {};
const wkKey = (name, w) => [name, w[1], w[0]].join('|');
function workRowsHtml(name, rows, o = {}) {
  const seen = new Set();
  return rows.map((w) => {
    const k = wkKey(name, w), open = S.wkOpen[k], first = !seen.has(k); seen.add(k);
    const row = `<tr class="click wkx ${open ? 'open' : ''}" data-act="wkx" data-name="${esc(name)}" data-school="${esc(w[1])}" data-date="${esc(w[0])}"><td><span class="car">${open ? '▾' : '▸'}</span> ${shortDate(w[0])}</td><td>${esc(o.schoolName ? o.schoolName(w[1]) : schoolName(w[1]))}</td><td class="r">${w[2]}</td><td class="num r">${w[3]}</td><td class="num r">${w[4] ?? '–'}</td></tr>`;
    return row + (open && first ? `<tr class="wkd"><td colspan="5">${workDetail(k, w)}</td></tr>` : '');
  }).join('');
}
function workDetail(k, w) {
  const d = S.wkf[k]; if (!d) return '<div class="m">Loading the files…</div>'; if (d.err) return `<div class="need-l">${esc(d.err)}</div>`;
  const smp = d.sampling.length ? `<div class="tbl"><table><thead><tr><th>Grade</th><th class="r">On register</th><th class="r">Drawn</th><th class="r">Started</th><th>Sent</th></tr></thead><tbody>${d.sampling.map((x) => `<tr><td>Gr ${esc(x.grade)}</td><td class="num r">${x.register ?? '–'}</td><td class="num r">${x.drawn || 'all'}</td><td class="num r">${esc(x.at)}</td><td>${esc(x.sub.slice(5))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="m">No sampling form from you for this school and day.</div>';
  const pup = d.pupils.length ? `<div class="tbl"><table><thead><tr><th>Pupil no.</th><th>Grade</th><th class="r">Started</th><th class="r">Min</th><th>Here</th><th>Sent</th></tr></thead><tbody>${d.pupils.map((x) => `<tr><td class="num">${esc(String(x.pupil))}</td><td>Gr ${esc(x.grade)}</td><td class="num r">${esc(x.at)}</td><td class="num r">${x.mins ?? '–'}</td><td class="${x.present === 'absent' ? 'need-l' : ''}">${x.present === 'absent' ? 'Absent' : 'Yes'}</td><td>${esc(x.sub.slice(5))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="m">No pupil files from you for this school and day.</div>';
  return `<div class="wkbox"><h4>Sampling forms (${d.sampling.length})</h4>${smp}<h4>Pupil files (${d.pupils_total}${d.pupils_total ? ` · ${d.present} here, ${d.absent} absent` : ''})</h4>${pup}<p class="m"><a href="#" class="lk" data-open="school:${esc(w[1])}">Open the school</a> · Pupils appear as numbers only.</p></div>`;
}
async function workToggle(t) {
  const w = [t.dataset.date, t.dataset.school]; const k = wkKey(t.dataset.name, w); S.wkOpen[k] = !S.wkOpen[k];
  if (S.wkOpen[k] && !S.wkf[k]) { render(); try { S.wkf[k] = await api('/api/work/files?name=' + encodeURIComponent(t.dataset.name) + '&school=' + encodeURIComponent(t.dataset.school) + '&date=' + encodeURIComponent(t.dataset.date)); } catch (e) { S.wkf[k] = { err: e.message }; } }
  render(); if (S.cur && !document.getElementById('drawer')?.hidden) openDetail(S.cur, false);
}
function viewWork() {
  const rows = workRowsHtml(S.ov.mine.me?.name || S.who.name, S.ov.mine.work || []);
  return `<div class="pagehead"><div><h2>My work</h2><p>Everything you tested, by day and school. Tap a row to open your sampling forms and every pupil file for that day. Pupils appear as numbers only.</p></div></div><div class="card"><div class="tbl"><table><thead><tr><th>Day</th><th>School</th><th class="r">Grade</th><th class="r">Tested</th><th class="r">Avg min</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div></div>`;
}
function schoolName(id) { const s = (S.ov.mine?.schools || []).find((x) => x.id === id); return s ? s.name : schoolNameOf(id); }
function viewQueries() {
  const f = S.ov.mine.flags;
  return `<div class="pagehead"><div><h2>My queries</h2><p>Automatic checks on your records. Write a short, honest response to each one. Your RC or ARC reviews it, then HQ reviews and approves it. You see every step here, and the history stays.</p></div></div><div class="card">${flagList(f.map((x) => ({ ...x, school_name: schoolName(x.school) })), { limit: 50, names: false, closed: true })}</div>`;
}
function viewStats() {
  const me = S.ov.mine.me, b = S.ov.bands;
  if (!me) return `<div class="empty"><h3>No tests yet</h3><p>Your numbers appear after your first submission.</p></div>`;
  const band = (g) => { const lo = b[g].p3, hi = b[g].p99, v = me.by_grade[g]; if (v == null) return ''; const span = hi * 1.3; const left = (lo / span) * 100, width = ((hi - lo) / span) * 100, pos = Math.min(100, (v / span) * 100); return `<div class="m" style="margin-top:8px">Grade ${g}: your average ${v} min · normal ${lo.toFixed(1)}–${hi.toFixed(0)} min</div><div class="band"><i style="left:${left}%;width:${width}%"></i><b style="left:${pos}%"></b></div>`; };
  return `<div class="pagehead"><div><h2>My stats</h2><p>${esc(me.name)}</p></div></div>
  <div class="grid kpis">${kpi('Pupils tested', fmt(me.tested))}${kpi('Avg test time', (me.avg_min ?? '–') + ' min')}${kpi('Quality', me.quality ?? '–', 'out of 100')}${kpi('School days', me.days, me.schools + ' schools')}</div>
  ${standFull()}
  <div class="card" style="margin-top:14px"><h3>Test speed</h3><div class="sub">Your average against the normal range for each grade, from earlier rounds</div>${[1, 2, 3].map(band).join('')}</div>
  <div class="card" style="margin-top:14px"><h3>My submissions</h3><div class="sub">Sending the same day keeps your records safe and helps the team close the school on time.</div>${me.sub_all ? `<div class="grid kpis">${kpi('Sent the same day', me.sub_all.same_pct + '%', me.sub_all.n + ' records')}${kpi('Usual delay', lagText(me.sub_all.avg_h), 'form finished to sent')}${kpi('Longest wait', lagText(me.sub_all.max_h))}${S.who.role !== 'volunteer' ? kpi('Your place', S.ov.mine.sub_rank ? S.ov.mine.sub_rank.pos + ' of ' + S.ov.mine.sub_rank.of : '–', 'earliest first, in your region') : ''}</div>` : '<div class="empty">Appears after your first records are sent.</div>'}</div>
  <div class="card" style="margin-top:14px"><h3>What makes up your quality score</h3><div class="sub">Tests in the normal time range, pupils from the sampling list, clean records</div><div class="m">Too fast: <b>${me.fast}</b> · Too slow: <b>${me.slow}</b> · Outside school hours: <b>${me.late}</b> · Not on sampling list: <b>${me.not_list}</b></div></div>`;
}

// ----- compare -----
function viewCompare() {
  const c = S.cmp; if (!c || c.status === 'waiting') return waiting();
  const reg = c.regions.map((r, i) => `<div class="rank ${S.who?.region === r.region ? 'me' : ''}" ${S.who ? `data-open="region:${esc(r.region)}"` : ''}><span class="p">${i + 1}</span><span class="nm">${esc(title(r.region))}</span>${bar(r.tested_pct, r.behind ? 'var(--bad)' : 'var(--teal)')}<span class="num" style="width:44px;text-align:right">${r.tested_pct}%</span></div>`).join('');
  const ppl = (c.people || []).map((p) => `<div class="rank ${p.you ? 'me' : ''}"><span class="p">${p.rank}</span><span class="nm">${esc(p.name)}${p.region ? ' · ' + esc(title(p.region)) : ''}</span><span class="num">${p.quality}</span></div>`).join('');
  return `<div class="pagehead"><div><h2>Compare and keep pace</h2><p>See what is happening elsewhere. Pupils tested against the sample.</p></div></div>
  <div class="grid three"><div class="card"><h3>Regions</h3><div class="sub">Share of sampled pupils tested</div>${reg}</div>
  ${S.who ? `<div class="card"><h3>${S.who.role === 'hq' ? 'Top test admins' : 'Test admins in my region'}</h3><div class="sub">Quality score out of 100. ${S.who.role === 'volunteer' ? 'The top five are named; you always see your own place.' : ''}</div>${ppl || '<div class="empty">Ranks appear after tests are submitted.</div>'}</div>` : ''}</div>`;
}

// ----- plan & calendar -----
const planFrom = (region) => (region === 'DODOMA' ? S.cfg.training_start : S.cfg.field.start);
function workDays(from, to) { const out = []; let d = new Date(from + 'T00:00:00Z'); const e = new Date(to + 'T00:00:00Z'); for (; d <= e; d.setUTCDate(d.getUTCDate() + 1)) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); } return out; }
function suggest(schools, region, staff) {
  if (region === 'DODOMA') return schools.map((s) => ({ school: s.id, date: S.cfg.pilot_day, start: '07:00', team: [] })); // the pilot timetable has the teams at the schools from 07:00
  const days = workDays(S.cfg.field.start, S.cfg.field.end);
  const sorted = schools.slice().sort((a, b) => a.lga.localeCompare(b.lga) || a.name.localeCompare(b.name));
  // Protocol: 2 schools a day. The RC leads one school with 2 volunteers, the ARC leads the other with 2 volunteers.
  const rc = staff.find((p) => p.position === 'RC'), arc = staff.find((p) => p.position === 'ARC'), vols = staff.filter((p) => /^Volunteer/.test(p.position)).map((p) => p.name);
  const teams = [[rc?.name, ...vols.slice(0, 2)].filter(Boolean), [arc?.name, ...vols.slice(2, 4)].filter(Boolean)];
  return sorted.map((s, i) => ({ school: s.id, date: days[Math.floor(i / 2)], start: '08:00', team: teams[i % 2], lead: teams[i % 2][0] || null }));
}
function dayCountsOf(draft) { const per = {}; for (const v of draft) if (v.date) (per[v.date] ||= []).push(v.school); return per; }
function readDraftFromDom() {
  S.draft = S.plan.schools.map((s) => ({ school: s.id, date: document.querySelector(`[data-pl="date"][data-s="${s.id}"]`)?.value || null, start: document.querySelector(`[data-pl="start"][data-s="${s.id}"]`)?.value || '08:00', team: [...document.querySelectorAll(`[data-pt="${s.id}"]:checked`)].map((c) => c.value), lead: document.querySelector(`[data-pl="lead"][data-s="${s.id}"]`)?.value || null }));
}
function dayReasonPanel(region, draft) {
  if (region === 'DODOMA') return '';
  const per = dayCountsOf(draft); const dates = Object.keys(per).sort();
  const c1 = dates.filter((d) => per[d].length === 1), c3 = dates.filter((d) => per[d].length === 3), c2 = dates.filter((d) => per[d].length === 2);
  const row = (d, kind) => { const n = S.dayNotes[d] || {}; const opts = Object.entries(S.cfg.day_reasons[kind]); return `<tr><td><b>${dayName(d)}</b>${per[d].map((id) => `<div class="m">${esc(SCH(id))}</div>${enrolLine(((S.plan && S.plan.schools) || []).find((x) => x.id === id)?.enrol)}`).join('')}</td><td><select data-dn="code" data-d="${d}"><option value="">Choose a reason</option>${opts.map(([k, t]) => `<option value="${k}" ${n.code === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></td><td><input data-dn="note" data-d="${d}" value="${esc(n.note || '')}" placeholder="${kind === 'three' ? 'Which schools, how far apart, why three is possible' : 'Why only one school this day'}" style="width:100%;min-width:200px"></td></tr>`; };
  return `<div class="card" style="margin-top:12px;border-left:4px solid var(--gold)"><h3>The plan: ${c2.length} day(s) with the standard 2 schools · ${c3.length} with 3 · ${c1.length} with 1</h3><div class="sub">The protocol is 2 schools a day: the Regional Coordinator leads one school and the Assistant leads the other, each with 2 volunteers. Everyone may work in one large school. Three schools in a day is only for small schools that are close together. Any day that is not 2 schools needs a reason, so that the plan shows why.</div>
  ${c3.length ? `<h4 style="margin:10px 0 4px">Days with 3 schools</h4><div class="tbl"><table><tbody>${c3.map((d) => row(d, 'three')).join('')}</tbody></table></div>` : ''}
  ${c1.length ? `<h4 style="margin:10px 0 4px">Days with 1 school</h4><div class="tbl"><table><tbody>${c1.map((d) => row(d, 'one')).join('')}</tbody></table></div>` : ''}
  ${!c1.length && !c3.length ? '<div class="note">Every day has the standard 2 schools. No reasons are needed.</div>' : ''}</div>`;
}
function viewPlan() {
  const P = S.plan; if (!P) return `<div class="banner bad">${S.planErr ? esc(S.planErr) : 'The plan could not be loaded.'} <button class="btn sm sec" data-act="retryPlan">Try again</button></div>`;
  const plan = P.plan, region = S.planRegion || (viewingOther() && S.lcRegion) || S.who.region;
  const canEdit = S.who.role !== 'volunteer' && !viewingOther();
  const head = `<div class="pagehead"><div><h2>Plan and calendar · ${esc(title(region))}</h2><p>The whole field period is planned up front. After you submit, changes need a reason and the team is told.</p></div>${S.who.role === 'hq' ? `<div class="sel"><select id="planRegion">${S.cfg.regions.map((r) => `<option ${r === region ? 'selected' : ''} value="${r}">${title(r)}</option>`).join('')}</select></div>` : ''}</div>`;
  if (plan.status !== 'locked') return head + planBuilder(P, canEdit, region);
  const today = P.today;
  const days = workDays(planFrom(region), S.cfg.field.end);
  const byDate = {}; plan.visits.forEach((v) => (byDate[v.date] ||= []).push(v));
  const weeks = []; for (let i = 0; i < days.length; i += 5) weeks.push(days.slice(i, i + 5));
  const slotCls = (v) => (v.outcome === 'visited' ? 'done' : v.outcome === 'missed' ? 'miss' : v.outcome === 'visited_other_day' || v.status === 'moved' ? 'moved' : '');
  const cal = weeks.map((w, wi) => `<h4 style="margin:14px 0 6px">Week ${wi + 1}</h4><div class="cal">${w.map((d) => `<div class="day ${d === today ? 'today' : ''}"><h5>${dayName(d)}<span title="${esc(plan.day_notes?.[d] ? plan.day_notes[d].note : '')}">${(byDate[d] || []).length || ''}${plan.day_notes?.[d] && (byDate[d] || []).length !== 2 ? ' ⓘ' : ''}</span></h5>${(byDate[d] || []).map((v) => `<button class="slot ${slotCls(v)}" data-act="selVisit" data-id="${v.id}"><b>${esc(v.school_name)}</b>${esc(title(v.lga))} · ${esc(v.start)}${v.status === 'moved' ? ' · moved' : ''}</button>`).join('')}</div>`).join('')}</div>`).join('');
  const notice = (st) => ({ sent: '<span class="pill good">sent</span>', late: '<span class="pill bad">late</span>', due: '<span class="pill warn">due today</span>', upcoming: '<span class="pill mute">upcoming</span>' }[st]);
  const nrows = plan.visits.filter((v) => v.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, S.nAll ? 999 : 14).map((v) => `<tr class="click" data-open="school:${esc(v.school)}"><td><b>${esc(v.school_name)}</b>${enrolLine(v.enrol)}${plan.changes.some((c) => c.visit_id === v.id) ? ' <span class="pill warn">changed</span>' : ''}${v.lead_name ? ` <span class="pill mute">${v.lead_name === S.who?.name ? 'led by you' : 'lead: ' + esc(v.lead_name.split(' ')[0])}</span>` : ''}<br><span class="m" style="font-size:12px;color:var(--ink3)">${dayName(v.date)}</span></td><td>${notice(v.aek_state)} <span style="font-size:12px;color:var(--ink3)">by ${shortDate(v.aek_due)}</span>${canEdit && !v.notices.aek ? ` <button class="btn sm ghost" data-act="copyNotice" data-kind="aek" data-id="${v.id}">Copy message</button> <button class="btn sm sec" data-act="notice" data-kind="aek" data-id="${v.id}">Mark sent</button>` : ''}</td><td>${notice(v.ht_state)} <span style="font-size:12px;color:var(--ink3)">by ${shortDate(v.ht_due)}</span>${canEdit && !v.notices.ht ? ` <button class="btn sm ghost" data-act="copyNotice" data-kind="ht" data-id="${v.id}">Copy message</button> <button class="btn sm sec" data-act="notice" data-kind="ht" data-id="${v.id}">Mark sent</button>` : ''}</td><td>${notice(v.team_state)}${canEdit && !v.notices.team ? ` <button class="btn sm sec" data-act="notice" data-kind="team" data-id="${v.id}">Mark told</button>` : ''}</td></tr>`).join('');
  const changes = plan.changes.slice().reverse().slice(0, 8).map((c) => `<div class="flag"><i class="st ${c.late ? 'bad' : 'warn'}"></i><div><b>${esc(SCH(c.school))} · ${shortDate(c.from.date)} → ${shortDate(c.to.date)}${c.late ? ' · late change' : ''}</b><span>${esc(c.reason)}${c.note ? ': ' + esc(c.note) : ''} · ${esc(c.by)}</span></div></div>`).join('') || '<div class="empty">No changes yet.</div>';
  const v = plan.visits.find((x) => x.id === S.selVisit);
  const editor = v && canEdit ? `<div class="card" style="margin-top:14px"><h3>Change ${esc(v.school_name)}</h3><div class="sub">Planned ${dayName(v.date)} at ${esc(v.start)}. The team and the ward and head teacher notices are re-sent for a new date.</div><div class="f"><label>New date<input type="date" id="chDate" value="${v.date}" min="${planFrom(region)}" max="${S.cfg.field.end}"></label><label>Start<input type="time" id="chStart" value="${esc(v.start)}"></label><label>Reason<select id="chReason">${Object.entries(S.cfg.reasons).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label><textarea id="chNote" placeholder="Short note (required for Other)"></textarea></div><div style="margin-top:10px;display:flex;gap:8px"><button class="btn" data-act="applyChange" data-id="${v.id}">Save change</button><button class="btn sec" data-act="selVisit" data-id="">Cancel</button></div><div id="chErr" class="banner bad" hidden></div></div>` : '';
  const n = plan.visits.length;
  const done = plan.visits.filter((x) => x.outcome === 'visited').length, past = plan.visits.filter((x) => x.date <= today && x.date < today).length;
  return `${head}<div class="grid kpis">${kpi('Schools planned', n, 'submitted ' + (plan.submitted_at ? shortDate(plan.submitted_at.slice(0, 10)) : '') + ' by ' + esc(plan.submitted_by || ''))}${kpi('Changes', plan.changes.length, plan.changes.filter((c) => c.late).length + ' late')}${kpi('On plan so far', past ? pc(done, past) + '%' : '–', done + ' of ' + past + ' visits due')}${kpi('Plan version', 'v' + plan.version)}</div>
  <div class="card" style="margin-top:14px"><h3>Calendar</h3><div class="sub">Planned (gray), done (green), moved (amber), missed (red). Tap a school to change it.</div>${cal}</div>${dayNotesList(plan, byDate)}${editor}
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Notice tracker</h3><div class="sub">Ward officer 5 working days before, head teacher 3 working days before, team told at the same time. The app does not send the messages: tap Copy message, send it by SMS or WhatsApp (or read it out on a call), then tap Mark sent so the reminders stop.${S.noticeMsg ? ` <b>${esc(S.noticeMsg)}</b>` : ''}${plan.visits.filter((v) => v.date >= today).length > 14 ? ` <button class="btn sm ghost" data-act="noticeAll">${S.nAll ? 'Show fewer' : 'Show all ' + plan.visits.filter((v) => v.date >= today).length}</button>` : ''}</div><div class="tbl"><table><thead><tr><th>Visit</th><th>Ward officer</th><th>Head teacher</th><th>Team</th></tr></thead><tbody>${nrows || '<tr><td colspan="4" class="empty">No upcoming visits.</td></tr>'}</tbody></table></div></div>
  <div class="card"><h3>Changes and reasons</h3><div class="sub">Every change is recorded with who made it and why</div>${changes}</div></div>`;
}
function dayNotesList(plan, byDate) {
  const odd = Object.keys(byDate).filter((d) => byDate[d].length !== 2 && plan.region !== 'DODOMA').sort();
  if (!odd.length) return '<div class="note" style="margin-top:12px">Every planned day has the standard 2 schools.</div>';
  return `<div class="card" style="margin-top:14px"><h3>Days that are not 2 schools, and why</h3>${odd.map((d) => `<div class="flag"><i class="st ${byDate[d].length === 3 ? 'warn' : 'good'}"></i><div><b>${dayName(d)} · ${byDate[d].length} school(s)</b><span>${esc(byDate[d].map((v) => v.school_name).join(', '))}</span><span>${esc(plan.day_notes?.[d]?.note || 'No reason recorded')}</span></div></div>`).join('')}</div>`;
}
const SCH = (id) => (S.plan?.schools || []).find((s) => s.id === id)?.name || id;
const enrolLine = (e) => (e ? `<div class="m" style="font-size:12px">Enrollment: ${[1, 2, 3].map((g) => (e[g] ? `Gr${g} <b>${e[g][2]}</b>` : '')).filter(Boolean).join(' · ')}</div>` : '<div class="m" style="font-size:12px">Enrollment: not in the baseline yet</div>');
function planBuilder(P, canEdit, region) {
  if (!canEdit || (fwHeld() && !P.plan.visits.length)) return '<div class="note">The plan has not been submitted yet.</div>'; // on hold, unsaved suggestions are not a plan
  const cur = S.draft || (P.plan.visits.length ? P.plan.visits : suggest(P.schools, region, P.staff));
  S.draft = cur;
  if (!S.dayNotes) S.dayNotes = { ...(P.plan.day_notes || {}) };
  const byId = Object.fromEntries(cur.map((v) => [v.school, v]));
  const people = P.staff.map((p) => p.name);
  const leads = P.staff.filter((p) => /^(RC|ARC)$/.test(p.position)).map((p) => p.name);
  const rows = P.schools.map((s) => { const v = byId[s.id] || { school: s.id, date: '', start: '08:00', team: [] }; return `<tr><td><b>${esc(s.name)}</b>${enrolLine(s.enrol)}</td><td class="hide-s">${esc(title(s.lga))}</td><td class="hide-s">${esc(armLabel(s))}</td><td><input type="date" data-pl="date" data-s="${s.id}" value="${esc(v.date)}" min="${planFrom(region)}" max="${S.cfg.field.end}"></td><td><input type="time" data-pl="start" data-s="${s.id}" value="${esc(v.start)}"></td><td><select data-pl="lead" data-s="${s.id}" title="Who leads this school"><option value="">Lead: auto</option>${leads.map((n) => `<option value="${esc(n)}" ${(v.lead || '') === n ? 'selected' : ''}>Lead: ${esc(n.split(' ')[0])}</option>`).join('')}</select><details class="teamd"><summary>${(v.team || []).length ? esc((v.team || []).map((n) => n.split(' ')[0]).join(', ')) : 'Choose team'}</summary><div class="teamlist">${people.map((n) => `<label><input type="checkbox" data-pt="${s.id}" data-pl="team" data-s="${s.id}" value="${esc(n)}" ${(v.team || []).includes(n) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></details></td></tr>`; }).join('');
  return `${fwHeld() ? '<div class="banner">Not submitted yet. This is the saved draft.</div>' : `<div class="banner">Not submitted yet. The dates and teams below follow the protocol: 2 schools a day, the Regional Coordinator and the Assistant each leading one school with 2 volunteers. The Lead is the RC or the ARC; where both are at one school the RC leads. Change what does not fit. After you submit the plan locks.</div>`}
  <div class="card" style="margin-top:12px"><div class="tbl"><table><thead><tr><th>School</th><th class="hide-s">LGA</th><th class="hide-s">Type</th><th>Date</th><th>Start</th><th>Team</th></tr></thead><tbody>${rows}</tbody></table></div>
  <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-act="resuggest">Re-suggest dates and teams</button></div></div>
  ${dayReasonPanel(region, cur)}
  <div class="card" style="margin-top:12px"><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-act="saveDraft">Save draft</button><button class="btn" data-act="submitPlan">Submit plan</button></div><div id="plErr" class="banner bad" hidden></div></div>`;
}

// ----- HQ -----
function viewHQ() {
  const o = S.ov; if (!o || o.status === 'waiting') return waiting();
  const openF = o.flags.filter(isOpen);
  const n = o.national, bad = openF.filter((f) => f.sev === 'bad').length;
  const atRisk = o.regions.filter((r) => regionState(r) === 'bad').length;
  const byType = {}; openF.forEach((f) => (byType[f.type] = (byType[f.type] || 0) + 1));
  const types = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  const mx = Math.max(1, ...types.map((t) => t[1]));
  return `${dataBanner()}<div class="pagehead"><div><h2>HQ command center</h2><p>All regions · ${esc(o.year)}</p></div></div>
  <div class="grid kpis">${kpi('Schools complete', `${fmt(n.done)}<small> / ${fmt(n.schools)}</small>`, pc(n.done, n.schools) + '%', 'regions')}${kpi('Pupils tested', fmt(n.tested), 'of ' + fmt(n.target), 'compare')}${kpi('Open flags', fmt(openF.length), bad + ' serious', 'allq')}${kpi('Regions at risk', atRisk, 'projected after 4 Dec', 'regions')}${kpi('Projected finish', n.projected === 'done' ? 'Done' : finishOf(null, n.projected) ? shortDate(finishOf(null, n.projected)) : '–', S.pred?.national?.plan_finish ? 'following the plan' : 'at current pace')}</div>
  ${S.brief ? '<div style="margin-top:14px">' + briefCard() + '</div>' : ''}<div style="margin-top:14px">${forecastCard()}</div>${heatCard()}${funnelCard()}${lateCard()}<div class="card" style="margin-top:14px"><h3>Regions</h3><div class="sub">Schools complete out of ${fmt(n.schools)}</div>${tiles(o.regions)}</div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>Flags to act on</h3><div class="sub">Newest checks across all regions</div>${flagList(openF.slice().sort((a, b) => (a.sev === 'bad' ? 0 : 1) - (b.sev === 'bad' ? 0 : 1)), { limit: 12 })}</div>
  <div style="display:grid;gap:14px;align-content:start"><div class="card"><h3>Checks running</h3><div class="sub">Open flags by type</div>${types.map(([t, c]) => `<div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${esc(FLAG_LABEL[t] || t)}</span>${bar(pc(c, mx))}<span class="num" style="width:34px;text-align:right">${c}</span></div>`).join('') || '<div class="empty">No flags.</div>'}</div>
  <div class="card"><h3>Tests per day</h3><div class="sub">All regions</div>${barChart(n.series)}</div></div></div>`;
}
function viewRegionsHQ() {
  const o = S.ov;
  const rows = o.regions.map((r) => { const p = o.plans[r.region] || {}; return `<tr class="click" data-open="region:${esc(r.region)}"><td><b>${esc(title(r.region))}</b> <span class="pill mute">${esc(r.partner || '')}</span></td><td class="num r">${r.done}/${r.total}</td><td class="num r">${fmt(r.tested)}/${fmt(r.target)}</td><td>${bar(pc(r.tested, r.target))}</td><td class="num r">${r.pace}</td><td>${r.projected === 'done' ? 'Done' : finishOf(r.region, r.projected) ? shortDate(finishOf(r.region, r.projected)) : '–'}</td><td>${p.status === 'locked' ? `<span class="pill good">submitted</span> <span style="font-size:12px;color:var(--ink3)">${p.changes} changes${p.late_changes ? ', ' + p.late_changes + ' late' : ''}</span>` : '<span class="pill bad">not submitted</span>'}</td></tr>`; }).join('');
  return `${dataBanner()}<div class="pagehead"><div><h2>Regions and plans</h2><p>Progress, pace and whether each coordinator has submitted the field plan</p></div></div><div class="card"><div class="tbl"><table><thead><tr><th>Region</th><th class="r">Schools</th><th class="r">Pupils</th><th>Progress</th><th class="r">Pace/day</th><th>Finish</th><th>Field plan</th></tr></thead><tbody>${rows}</tbody></table></div></div>${calendarChangesCard(o.calendar_changes || [])}`;
}
function calendarChangesCard(list) {
  const rows = list.length ? list.map((c) => `<div class="flag click" data-open="school:${esc(c.school)}"><i class="st ${c.late ? 'bad' : 'warn'}"></i><div><b>${esc(title(c.region))} · ${esc(c.school_name ? c.school_name.trim() : c.school)}</b> · ${c.from ? shortDate(c.from) : '?'} → ${c.to ? shortDate(c.to) : '?'}${c.late ? ' <span class="pill bad">late change</span>' : ''}<div class="sub">${esc(c.reason || '')}${c.note ? ': ' + esc(c.note) : ''} · ${esc(c.by)} · ${new Date(c.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' })}</div></div></div>`).join('') : '<div class="empty">No calendar changes since plans were submitted.</div>';
  return `<div class="card" style="margin-top:14px"><h3>Calendar changes</h3><div class="sub">Every change an RC makes after submitting, with who, why and when. Late = inside the notice period. Phones use the calendar file, which HQ refreshes from these plans.</div>${rows}</div>`;
}
// ----- data explorer -----
// ----- HQ admin -----
function readinessCard(a) {
  const R = a.ready; if (!R) return '';
  const bad = R.checks.filter((c) => !c.ok).length;
  const pil = R.pilot;
  return `<div class="card" style="margin-bottom:14px;border-left:4px solid var(${bad ? '--gold' : '--good'})"><h3>Go-live readiness ${bad ? `<span class="chip c-warn">${bad} to fix</span>` : '<span class="chip c-good">all clear</span>'}</h3><div class="sub">Checked live. Pilot day is ${esc(R.pilot_day)}: ${pil.with_tests} of ${pil.schools} pilot schools have tests, ${pil.tested} of ${pil.target} pupils.</div>${R.checks.map((c) => `<div class="flag"><i class="st ${c.ok ? 'good' : 'warn'}"></i><div><b>${esc(c.label)}</b><span>${esc(c.detail)}${c.fix ? ' · <b>' + esc(c.fix) + '</b>' : ''}</span></div></div>`).join('')}</div>`;
}
function leadsCard(a) {
  const L = a.leads; if (!L) return '';
  return `<div class="card" style="margin-top:14px"><h3>Lead Coordinators (LC)</h3><div class="sub">One RC for each organization who also reads every region of that organization. They stay the RC of their own region. In the other regions they can read everything, but only that region's own coordinators reply, review or change.</div>${L.orgs.map((o) => `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0"><b style="min-width:110px">${esc(o.org)}</b><span class="m" style="flex:1 1 200px">${o.regions.map((r) => esc(title(r))).join(', ')}</span><select data-ld="${esc(o.org)}" aria-label="Lead Coordinator for ${esc(o.org)}"><option value="">Nobody</option>${o.options.map((x) => `<option value="${x.id}" ${o.lead && o.lead.id === x.id ? 'selected' : ''}>${esc(x.name)} (RC ${esc(title(x.region))})</option>`).join('')}</select><button class="btn sm" data-act="leadSet" data-org="${esc(o.org)}">Save</button></div>`).join('')}${S.leadMsg ? `<div class="note">${esc(S.leadMsg)}</div>` : ''}</div>`;
}
function rosterCard(a) {
  const R = a.roster; if (!R) return '';
  const opt = (list, cur, region) => list.map((x) => `<option value="${esc(x)}" ${x === cur ? 'selected' : ''}>${esc(region ? title(x) : x)}</option>`).join('');
  const sorted = R.staff.slice().sort((x, y) => x.region.localeCompare(y.region) || x.position.localeCompare(y.position));
  const rows = sorted.map((s) => `<tr class="${s.active ? '' : 'sk'}"><td><input data-rs="name" data-id="${s.id}" value="${esc(s.name)}" style="width:100%;min-width:150px"></td><td><select data-rs="region" data-id="${s.id}">${opt(R.options.regions, s.region, true)}</select></td><td><select data-rs="position" data-id="${s.id}">${opt(R.options.positions, s.position)}</select></td><td style="white-space:nowrap"><button class="btn sm" data-act="rosterSave" data-id="${s.id}">Save</button> ${s.active ? `<button class="btn sm sec" data-act="rosterReissue" data-id="${s.id}">New code</button> <button class="btn sm sec" data-act="rosterRemove" data-id="${s.id}">Remove</button>` : `<span class="pill mute">removed</span> <button class="btn sm sec" data-act="rosterRestore" data-id="${s.id}">Restore</button>`}</td></tr>`).join('');
  const act = R.staff.filter((s) => s.active);
  const un = R.unlisted.map((n) => `<tr><td><b>${esc(n)}</b></td><td><select data-ra="${esc(n)}"><option value="">Choose person</option>${act.map((s) => `<option value="${s.id}">${esc(title(s.region))} · ${esc(s.position)} · ${esc(s.name)}</option>`).join('')}</select></td><td><button class="btn sm" data-act="rosterAlias" data-n="${esc(n)}">Assign</button></td></tr>`).join('');
  const alias = Object.entries(R.aliases || {}).map(([k, id]) => { const s = R.staff.find((x) => x.id === id); return `<tr><td>${esc(k)}</td><td>${s ? esc(s.name) : '?'}</td><td><button class="btn sm sec" data-act="rosterUnalias" data-n="${esc(k)}">Undo</button></td></tr>`; }).join('');
  return `<div class="card" style="margin-top:14px"><h3>People and roster</h3><div class="sub">Add or replace people, fix a name or region, and give someone a new code if they lose theirs. A new code stops the old one working. Removed people keep their earlier tests under their name.</div>${S.rosterMsg ? `<div class="banner">${esc(S.rosterMsg)}</div>` : ''}
  <div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Name</th><th>Region</th><th>Position</th><th>Actions</th></tr></thead><tbody>${rows}
  <tr><td><input id="newName" placeholder="New person's name" style="width:100%;min-width:150px"></td><td><select id="newRegion">${opt(R.options.regions, 'TANGA', true)}</select></td><td><select id="newPos">${opt(R.options.positions, 'Volunteer 1')}</select></td><td><button class="btn sm" data-act="rosterAdd">Add person</button></td></tr></tbody></table></div>
  ${un ? `<h4 style="margin:14px 0 6px">Names in KoBo that are not in the roster</h4><div class="sub">Choose who each one is. Their tests are then counted under that person.</div><div class="tbl"><table><tbody>${un}</tbody></table></div>` : ''}
  ${alias ? `<h4 style="margin:14px 0 6px">Names already matched</h4><div class="tbl"><table><tbody>${alias}</tbody></table></div>` : ''}</div>`;
}
function devicesCard(a) {
  const D = a.devices; if (!D) return '';
  const act = (a.roster?.staff || []).filter((s) => s.active);
  const nameOf = (id) => act.find((s) => s.id === id)?.name;
  const rows = D.devices.slice(0, 120).map((d) => `<tr><td class="num"><b>${esc(d.code)}</b></td><td class="r num">${d.tests}</td><td class="r num">${d.days}</td><td>${d.names.map(([n, c]) => `${lk('person', n, n)} <span class="m">(${c})</span>`).join(', ')} ${d.mixed ? chip('several names', 'warn') : ''}</td><td>${d.owner != null ? chip(esc(nameOf(d.owner) || 'assigned'), 'good') : d.suggested != null ? `<span class="m">looks like ${esc(nameOf(d.suggested) || '')}</span>` : '<span class="m">not clear yet</span>'}</td><td><select data-dv="${esc(d.code)}"><option value="">Not assigned</option>${act.map((s) => `<option value="${s.id}" ${(d.owner ?? d.suggested) === s.id ? 'selected' : ''}>${esc(title(s.region))} · ${esc(s.position)} · ${esc(s.name)}</option>`).join('')}</select> <button class="btn sm" data-act="devAssign" data-c="${esc(d.code)}">Save</button></td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Phones and people</h3><div class="sub">Each phone sends an ID with the sampling form, and with the test form once the updated form is installed. A phone is shown by a short code, never the raw ID. Assigning a phone to its owner switches on the check that raises "Someone else's phone" when another name is used on it. "Several names" means more than one name has used the same phone.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Phone</th><th class="r">Records</th><th class="r">Days</th><th>Names used on it</th><th>Owner</th><th>Assign</th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">No phone IDs yet. They appear with the first sampling records.</td></tr>'}</tbody></table></div></div>`;
}
function backupDaysCard(a) {
  const D = S.daysRows;
  return `<div class="card" style="margin-top:14px"><h3>Days worked</h3><div class="sub">For payments. A day counts when at least one test was submitted. Training days, travel days and days without tests are not included.</div><div class="f"><label>From<input type="date" id="dwFrom" value="${S.dwFrom || S.cfg.pilot_day}"></label><label>To<input type="date" id="dwTo" value="${S.dwTo || S.cfg.field.end}"></label></div><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="daysShow">Show totals</button><button class="btn sm sec" data-act="daysCsv">Download detail (CSV)</button></div>
  ${D ? `<div class="tbl" style="margin-top:10px"><table><thead><tr><th>Name</th><th>Region</th><th>Position</th><th class="r">Days</th><th class="r">Schools</th><th class="r">Pupils</th><th>First</th><th>Last</th></tr></thead><tbody>${D.people.map((p) => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(title(p.region))}</td><td>${esc(p.position)}</td><td class="r num">${p.days}</td><td class="r num">${p.schools}</td><td class="r num">${p.pupils}</td><td>${shortDate(p.first)}</td><td>${shortDate(p.last)}</td></tr>`).join('') || '<tr><td colspan="8" class="empty">No tests in that period.</td></tr>'}</tbody></table></div>` : ''}</div>
  <div class="card" style="margin-top:14px"><h3>Backup and restore</h3><div class="sub">Every night at 21:00 a copy is stored inside Cloudflare (separate from the live data): daily copies are kept 3 weeks, Sunday full copies about 4 months. On Monday at 07:00 the Sunday full copy is emailed to the backup recipient with the copy list in cc (set in the recipients list below).</div>${a.backups ? `<div class="m">${a.backups.last ? `Last backup: ${new Date(a.backups.last.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}, ${Math.round(a.backups.last.gz_bytes / 1024)} KB${a.backups.last.emailed ? `, emailed to ${esc(a.backups.last.to)}${a.backups.last.cc?.length ? ' (cc ' + a.backups.last.cc.length + ')' : ''}` : ''}.` : 'No backup yet.'}</div><div class="tbl" style="margin-top:8px"><table><thead><tr><th>Copy</th><th>Kind</th><th class="r">Size</th><th></th></tr></thead><tbody>${a.backups.backups.slice(0, 12).map((b) => `<tr><td>${esc(b.key.slice(3))}</td><td>${b.full ? chip('full', 'teal') : chip('daily', 'mute')}</td><td class="r num">${b.gz_bytes ? Math.round(b.gz_bytes / 1024) + ' KB' : '–'}</td><td><button class="btn sm sec" data-act="backupGet" data-key="${esc(b.key)}">Download</button> <button class="btn sm sec" data-act="backupPick" data-key="${esc(b.key)}">Restore…</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty">No copies yet.</td></tr>'}</tbody></table></div>` : ''}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn sm" data-act="backupDownload">Download a full backup now</button><button class="btn sm sec" data-act="backupNow">Make a copy now</button><button class="btn sm sec" data-act="backupMail">Make a copy and email it now</button></div>${S.pickKey ? `<div class="note" style="margin-top:10px">Restore <b>${esc(S.pickKey.slice(3))}</b> (replaces plans, queries, roster and recipients now in use).<div class="f"><label>Type RESTORE to confirm<input id="restoreConfirmKey"></label></div><button class="btn sm" data-act="restoreKey" style="margin-top:8px">Restore this copy</button> <button class="btn sm sec" data-act="backupPick" data-key="">Cancel</button></div>` : ''}${S.backupMsg ? `<p class="m" style="margin-top:8px">${esc(S.backupMsg)}</p>` : ''}
  <h4 style="margin:14px 0 6px">Restore from a backup file</h4><input type="file" id="restoreFile" accept=".json,.gz">${S.restoreData ? `<p class="m" style="margin-top:8px">File from ${esc(S.restoreData.at)}: ${Object.values(S.restoreData.plans || {}).filter((p) => p.status === 'locked').length} submitted plans, ${Object.keys(S.restoreData.queries || {}).length} queries, ${S.restoreData.roster ? S.restoreData.roster.staff.length : 0} people${S.restoreData.states ? ', stored data for ' + Object.keys(S.restoreData.states).length + ' year(s)' : ''}. This replaces what is there now.</p><div class="f"><label>Type RESTORE to confirm<input id="restoreConfirm"></label></div><button class="btn sm" data-act="restoreRun" style="margin-top:8px">Restore</button>` : ''}</div>
  <div class="card" style="margin-top:14px"><h3>KoBo write access</h3><div class="sub">Needed to mark submissions as approved, not approved or on hold from a query.</div><button class="btn sm sec" data-act="koboCheck">Check access</button>${S.koboWho ? `<p class="m" style="margin-top:8px">${esc(S.koboWho)}</p>` : ''}</div>`;
}
const eatTime = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' }) : '–');
// ---- what emails go out automatically ----
const EMAIL_STATUS = { scheduled: 'good', sent: 'good', finished: 'mute', 'sending is off': 'bad', 'no recipients': 'warn' };
function hqTeamCard(a) {
  const H = a.hqUsers; if (!H) return '';
  const me = S.who.hq_id;
  const rows = H.users.map((u) => `<tr class="${u.active ? '' : 'paused'}"><td><input data-hq="${u.id}" data-f="name" value="${esc(u.name)}"></td><td><input data-hq="${u.id}" data-f="email" type="email" value="${esc(u.email)}" placeholder="email"></td><td><select data-hq="${u.id}" data-f="level">${Object.entries(LEVEL_TXT).map(([k, t]) => `<option value="${k}" ${u.level === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td><select data-hq="${u.id}" data-f="preset" aria-label="Access"><option value="full" ${(u.hide || []).length ? '' : 'selected'}>Full</option><option value="advisor" ${(u.hide || []).length ? 'selected' : ''}>Advisor</option></select></td><td><input data-hq="${u.id}" data-f="expires_at" type="date" value="${esc(u.expires_at || '')}" aria-label="Last day of access"></td><td><select data-hq="${u.id}" data-f="desk">${Object.entries(DESKS).map(([k, t]) => `<option value="${k}" ${u.desk === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td><select data-hq="${u.id}" data-f="review_level" ${u.level === 'viewer' ? 'disabled' : ''}><option value="0" ${!u.review_level ? 'selected' : ''}>No</option><option value="2" ${u.review_level === 2 ? 'selected' : ''}>First review</option><option value="3" ${u.review_level === 3 ? 'selected' : ''}>Final approval</option></select></td><td class="num"><b>${u.code ? esc(u.code) : '–'}</b>${me === u.id ? ' <span class="pill mute">you</span>' : ''}</td><td class="c"><input type="checkbox" data-hq="${u.id}" data-f="active" ${u.active ? 'checked' : ''}></td><td style="white-space:nowrap"><button class="btn sm ghost" data-act="hqReissue" data-id="${u.id}">New code</button> <button class="btn sm ghost" data-act="hqEmail" data-id="${u.id}">Email code</button></td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>HQ team and access levels</h3><div class="sub"><b>Admin</b> does everything. <b>Editor</b> reads everything, writes messages and reports, replies to queries, does reviews, keeps regional plans and updates the Bridge operations list and milestones. <b>Viewer</b> reads and downloads only. Each person has their own code, and every change is recorded under their name. <b>Query review</b> sets who reviews responses to queries: First review is the first HQ step, Final approval the last. The same person cannot do both steps on one query, and the shared code cannot approve.</div>
  <div class="tbl rectbl"><table class="dt"><thead><tr><th>Name</th><th>Email</th><th>Level</th><th title="How this person sees the Bridge and menu. It changes the view only, never access.">Desk</th><th title="Who reviews query responses">Query review</th><th>Code</th><th class="c">On</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
  <div class="f" style="margin-top:10px;display:flex;gap:8px;align-items:end;flex-wrap:wrap"><label>Add a person<input id="hqName" placeholder="Name"></label><label>Email<input id="hqEmail" type="email" placeholder="name@example.org"></label><label>Level<select id="hqLevel"><option value="viewer">Viewer</option><option value="editor">Editor</option><option value="admin">Admin</option></select></label><label>Desk<select id="hqDesk">${Object.entries(DESKS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><button class="btn sm" data-act="hqAdd">Add</button></div>
  <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)"><b>The shared HQ code</b> ${H.shared_enabled ? '<span class="pill warn">still works (Admin level)</span>' : '<span class="pill good">switched off</span>'}<div class="m" style="margin:4px 0 8px">Once everyone in HQ has signed in with their personal code, switch the shared code off so that nobody can use it any more.</div>${H.shared_enabled ? `<button class="btn sm ghost" data-act="hqShared" data-on="">${me ? 'Switch the shared code off' : 'Sign in with your personal code to switch it off'}</button>` : '<button class="btn sm ghost" data-act="hqShared" data-on="1">Switch it back on</button>'}</div>${S.hqMsg ? `<p class="m" style="margin-top:8px">${esc(S.hqMsg)}</p>` : ''}</div>`;
}
function settingsCard(a) {
  const T = a.settings; if (!T) return '';
  const b = T.brand;
  const tr = Object.entries(T.targets).map(([k, t]) => `<tr><td>${esc({ visits: 'Visits on the planned day (%)', notices: 'Notices sent on time (%)', sameday: 'Records sent the same day (%)', quality: 'Test quality score' }[k] || k)}<div class="m" style="font-size:11.5px;color:var(--ink3)">${esc(t.text)}</div></td><td><input type="number" min="1" max="100" data-tg="${k}" data-f="good" value="${t.good}"></td><td><input type="number" min="1" max="100" data-tg="${k}" data-f="warn" value="${t.warn}"></td><td class="m">${t.default.good} / ${t.default.warn}</td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Settings: name and targets</h3><div class="sub">Changes apply everywhere at once (screens, emails, alerts).</div>
  <div class="f"><label>Platform name<input id="stPlatform" maxlength="40" value="${esc(b.platform)}"></label><label>Program shown beside it<input id="stProgramme" maxlength="80" value="${esc(b.programme)}"></label><label style="grid-column:1/-1">Tagline<input id="stTagline" maxlength="160" value="${esc(b.tagline)}"></label><label>Assistant name<input id="stAssistant" maxlength="40" value="${esc(b.assistant)}" placeholder="${esc(T.assistant_name)}"></label></div>
  <h4 style="margin:14px 0 4px">Targets (green at or above the first number, amber at or above the second)</h4><div class="tbl rectbl"><table class="dt"><thead><tr><th>Target</th><th>Green</th><th>Amber</th><th>Standard</th></tr></thead><tbody>${tr}</tbody></table></div>
  <div style="margin-top:10px"><button class="btn sm" data-act="stSave">Save settings</button></div>${S.stMsg ? `<p class="m" style="margin-top:8px">${esc(S.stMsg)}</p>` : ''}</div>`;
}
function activityCard(a) {
  const L = a.activity; if (!L) return '';
  const rows = L.log.slice(0, 200).map((x) => `<tr data-q="${esc((x.who + ' ' + x.action + ' ' + x.detail).toLowerCase())}"><td>${esc(new Date(x.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' }))}</td><td><b>${esc(x.who)}</b> <span class="m">${esc(x.level || '')}</span></td><td>${esc(x.action)}</td><td class="m">${esc(x.detail)}</td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Activity log</h3><div class="sub">Who did what and when. The last 200 changes.</div><div class="recbar"><input id="actQ" placeholder="Search a person or an action" autocomplete="off"></div><div class="tbl rectbl"><table class="dt"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Nothing recorded yet.</td></tr>'}</tbody></table></div></div>`;
}
function emailScheduleCard(a) {
  const E = a.emailSched; if (!E) return '';
  const when = (t) => (t ? `${dayName(t.slice(0, 10))}, ${t.slice(11)}` : '–');
  const rows = E.emails.map((x) => `<div class="emrow"><div><b>${esc(x.name)}</b>${x.once ? ' <span class="pill mute">one-off</span>' : ''}<div class="m" style="font-size:12.5px;color:var(--ink3)">${esc(x.contents)}</div></div><div class="emmeta"><div><span>Goes to</span>${esc(x.to)}</div><div><span>When</span>${esc(x.when)}</div><div><span>Last sent</span>${x.last ? dayName(x.last) : 'not yet'}</div><div><span>Next</span>${x.next ? '<b>' + esc(when(x.next)) + '</b>' : 'none'}</div></div><div>${chip(esc(x.status), EMAIL_STATUS[x.status] || 'mute')}</div></div>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Automatic emails</h3><div class="sub">Everything the system sends by itself, to whom, and when. Times are East Africa Time. ${E.sending_on ? '<span class="pill good">sending is on</span>' : '<span class="pill bad">sending is OFF: nothing is going out</span>'} Now: ${esc(E.now_eat)}.</div>${rows}</div>`;
}
// ---- email recipients as a table ----
const REC_ROLES = [['hq', 'HQ'], ['rc', 'RC'], ['arc', 'ARC']];
function recInit(rec) {
  const order = { hq: 0, rc: 1, arc: 2 };
  S.recRows = Object.entries((rec && rec.recipients) || {}).map(([email, r]) => ({ email, name: r.name || '', role: r.role || 'rc', region: r.region || '', copy: Boolean(r.copy), backup: r.backup || '', from: r.from || '', active: r.active !== false }))
    .sort((x, y) => (order[x.role] - order[y.role]) || (x.region || '').localeCompare(y.region || '') || x.name.localeCompare(y.name));
  S.recDirty = false;
}
function recipientsTable(a) {
  if (!S.recRows) recInit(a.rec);
  const regs = S.cfg?.regions || [];
  const n = S.recRows.length, act = S.recRows.filter((x) => x.active).length;
  const cnt = (role) => S.recRows.filter((x) => x.role === role).length;
  const body = S.recRows.map((r, i) => `<tr data-ri="${i}" data-q="${esc((r.name + ' ' + r.email + ' ' + r.role + ' ' + r.region).toLowerCase())}" class="${r.active ? '' : 'paused'}">
    <td><input data-rr="${i}" data-f="name" value="${esc(r.name)}" placeholder="Name"></td>
    <td><input data-rr="${i}" data-f="email" type="email" value="${esc(r.email)}" placeholder="name@example.org"></td>
    <td><select data-rr="${i}" data-f="role">${REC_ROLES.map(([k, t]) => `<option value="${k}" ${r.role === k ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
    <td><select data-rr="${i}" data-f="region"><option value="">All (HQ)</option>${regs.map((g) => `<option value="${g}" ${r.region === g ? 'selected' : ''}>${esc(title(g))}</option>`).join('')}</select></td>
    <td class="c"><input type="checkbox" data-rr="${i}" data-f="copy" ${r.copy ? 'checked' : ''} title="Gets a copy for information only"></td>
    <td><select data-rr="${i}" data-f="backup"><option value="">No</option><option value="to" ${r.backup === 'to' ? 'selected' : ''}>To</option><option value="cc" ${r.backup === 'cc' ? 'selected' : ''}>Cc</option></select></td>
    <td><input data-rr="${i}" data-f="from" type="date" value="${esc(r.from)}" title="Emails start on this day (empty = now)"></td>
    <td class="c"><input type="checkbox" data-rr="${i}" data-f="active" ${r.active ? 'checked' : ''} title="Untick to pause"></td>
    <td><button class="btn sm ghost" data-act="recDel" data-i="${i}" title="Remove">✕</button></td></tr>`).join('');
  return `<div class="recbar"><input id="recQ" placeholder="Search name, email, role or region" autocomplete="off"><span class="m"><b>${n}</b> people · ${act} active · ${cnt('hq')} HQ · ${cnt('rc')} RC · ${cnt('arc')} ARC ${S.recDirty ? '<span class="pill warn">unsaved changes</span>' : ''}</span><button class="btn sm sec" data-act="recAdd">+ Add a person</button></div>
  <div class="tbl rectbl"><table class="dt"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Region</th><th class="c" title="Copy for information only">Copy</th><th title="Weekly backup email">Backup</th><th title="Emails start on this day">Starts</th><th class="c" title="Untick to pause">On</th><th></th></tr></thead><tbody>${body || '<tr><td colspan="9" class="empty">No recipients yet.</td></tr>'}</tbody></table></div>
  <div class="m" style="margin-top:6px">Copy = gets a copy for information only. Backup = takes part in the Monday 07:00 backup email (To or Cc). Starts = no emails before this day. On = untick to pause without deleting.</div>`;
}
function autoCards(a) {
  const c = a.calsync, f = a.formjob; let out = '';
  if (c) {
    const l = c.last;
    out += `<div class="card" style="margin-top:14px"><h3>Calendar file on the phones (automatic)</h3><div class="sub">When on, the file <b>ref_calendar.csv</b> in the Students and Sampling KoBo projects is replaced about 5 minutes after a plan is submitted or changed. It only uploads once every region has submitted its plan. When it uploads, the calendar check switches on for every school in the file, so switch it on only when you are ready. Nothing is deleted from KoBo except the old calendar file.</div>
    <p style="margin:8px 0">${c.enabled ? '<span class="pill good">ON</span>' : '<span class="pill mute">OFF</span>'} Plans submitted: <b>${c.current.regions_submitted} of ${c.current.regions_total}</b> · schools in the file: <b>${c.current.rows}</b> · version <b>${esc(c.current.version)}</b> ${c.pending ? '<span class="pill warn">changes not yet on phones</span>' : '<span class="pill good">up to date</span>'}</p>
    <p class="m">${l ? (l.skipped ? 'Last check: ' + esc(l.skipped) : 'Last upload ' + eatTime(l.at) + ' · ' + esc(l.version) + ' · ' + l.rows + ' schools · ' + (l.ok ? 'ok' : '<b>FAILED</b>: ' + esc(JSON.stringify(l.results).slice(0, 300)))) : 'No upload yet.'}</p>
    <p style="margin-top:8px">${c.enabled ? '<button class="btn sm ghost" data-act="calsyncOff">Switch off</button>' : '<button class="btn sm" data-act="calsyncOn">Switch on</button>'} <button class="btn sm ghost" data-act="calsyncRun">Upload now</button></p>${S.calSyncMsg ? `<p class="m">${esc(S.calSyncMsg)}</p>` : ''}</div>`;
  }
  if (f) {
    const r = f.result;
    out += `<div class="card" style="margin-top:14px"><h3>Scheduled replacement of the Sampling form</h3><div class="sub">On ${eatTime(f.run_after)} (EAT) the Sampling project in KoBo is replaced with the standard (non-pilot) form, in the same project. It first checks the live form is the pilot form with no draft, imports, checks the name, question count, calendar check, media files and that the number of submissions is unchanged, and only then deploys. If any check fails, nothing is deployed and HQ gets an email. Submissions are never touched.</div>
    <p style="margin:8px 0">${f.done === 'done' ? '<span class="pill good">done</span>' : f.done === 'failed' ? '<span class="pill bad">stopped, nothing deployed</span>' : f.done === 'expired' ? '<span class="pill mute">expired</span>' : f.armed ? '<span class="pill warn">scheduled</span>' : '<span class="pill mute">canceled</span>'}</p>
    ${r ? `<p class="m">${eatTime(r.at)} · ${r.ok ? 'replaced: ' + r.rows + ' rows, ' + r.submissions + ' submissions kept. Previous version (for rollback): <b>' + esc(r.previous_version) + '</b>' : '<b>' + esc(String(r.why || '').slice(0, 400)) + '</b>'}</p>` : ''}
    <p style="margin-top:8px">${f.armed && !f.done ? '<button class="btn sm ghost" data-act="formJobCancel">Cancel the schedule</button>' : !f.done || f.done === 'failed' || f.done === 'expired' ? '<button class="btn sm" data-act="formJobArm">Schedule it</button>' : ''} ${f.done !== 'done' ? '<button class="btn sm ghost" data-act="formJobRun">Run now</button>' : ''}</p>${S.formJobMsg ? `<p class="m">${esc(S.formJobMsg)}</p>` : ''}</div>`;
  }
  return out;
}
function guestsCard() {
  const G = S.guests; if (!G) return '<div class="card" style="margin-top:14px"><h3>Guests</h3><div class="empty">Loading…</div></div>';
  const prof = Object.entries(G.profiles); const fmtD = (d) => (d ? d.slice(0, 10) : 'no end date');
  const rows = G.guests.map((g) => `<tr><td><b>${esc(g.name)}</b><div class="m">${esc(g.org || '')} · ${esc(g.email)}</div></td><td>${esc(G.profiles[g.profile] || g.profile)}${g.can_download ? ' <span class="m">· downloads</span>' : ''}</td><td>${g.status === 'active' ? '<span class="pill good">active</span>' : `<span class="pill bad">${esc(g.status)}</span>`}<div class="m">${esc(fmtD(g.expires_at))}</div></td><td>${g.last_seen ? esc(fmtAt(g.last_seen)) : '<span class="m">not yet</span>'}</td><td class="num">${esc(g.code || '')}</td><td style="white-space:nowrap">${g.status === 'revoked' ? `<button class="btn sm sec" data-act="gvAct" data-op="restore" data-id="${g.id}">Restore</button>` : `<button class="btn sm sec" data-act="gvAct" data-op="extend" data-id="${g.id}">+30 days</button> <button class="btn sm ghost" data-act="gvAct" data-op="noexpiry" data-id="${g.id}">No end date</button> <button class="btn sm ghost" data-act="gvAct" data-op="resend" data-id="${g.id}">Resend</button> <button class="btn sm ghost" data-act="gvAct" data-op="reissue" data-id="${g.id}">New code</button> <button class="btn sm ghost" data-act="gvAct" data-op="revoke" data-id="${g.id}">Revoke</button>`}</td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Guests</h3><div class="sub">Invite board members, collaborators, funders, government and partners to see the public pages of the Command Center. They get a code by email, see figures only, and cannot change anything. Each profile can have its own layout (Layouts).</div>
  <div class="mf" style="display:flex;gap:10px;flex-wrap:wrap"><label>Name<input id="gvName"></label><label>Email<input id="gvEmail" type="email"></label><label>Organization<input id="gvOrg"></label><label>Profile<select id="gvProf">${prof.map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label><label>Access ends<select id="gvDays"><option value="30">after 30 days</option><option value="90" selected>after 90 days</option><option value="180">after 6 months</option><option value="365">after a year</option><option value="0">no end date</option></select></label><label>Partner logo link (https)<input id="gvLogo" placeholder="optional"></label></div>
  <label class="cb"><input type="checkbox" id="gvDl"> Can download the ready-made reports (otherwise view only)</label>
  <p><button class="btn" data-act="gvCreate">Send invitation</button> <span class="m">${esc(S.gvMsg || '')}</span></p>
  ${G.guests.length ? `<div class="tbl"><table class="dt"><thead><tr><th>Guest</th><th>Profile</th><th>Status</th><th>Last seen</th><th>Code</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="m">No guests yet.</div>'}</div>`;
}
async function guestUiAction(a, t) {
  try {
    if (a === 'gvCreate') { const g = (id) => document.getElementById(id); const body = { action: 'create', name: g('gvName').value, email: g('gvEmail').value, org: g('gvOrg').value, profile: g('gvProf').value, days: Number(g('gvDays').value), can_download: g('gvDl').checked, logo_url: g('gvLogo').value }; S.gvMsg = 'Sending…'; render(); await api('/api/admin/guests', { method: 'POST', body }); S.gvMsg = 'Invitation sent.'; }
    else { if (t.dataset.op === 'revoke' && !confirm('Revoke this guest? They lose access immediately.')) return; await api('/api/admin/guests', { method: 'POST', body: { action: t.dataset.op, id: t.dataset.id } }); S.gvMsg = 'Done.'; }
    S.guests = await api('/api/admin/guests');
  } catch (e) { S.gvMsg = e.message; try { S.guests = await api('/api/admin/guests'); } catch {} }
  render();
}
const PAGE_ROLES = [['hq', 'HQ'], ['rc', 'Coordinators (RC and ARC)'], ['volunteer', 'Volunteers (test admins)'], ['public', 'Public visitors'], ['guest_board', 'Guest: Board'], ['guest_collaborator', 'Guest: Collaborator'], ['guest_funder', 'Guest: Funder'], ['guest_government', 'Guest: Government'], ['guest_partner', 'Guest: Partner']];
function layoutsCard() {
  const all = (S.layout && S.layout.all) || {}; S.lyEdit ||= {};
  const card = (r, label) => {
    const base = TABS[r === 'public' ? 'public' : r.startsWith('guest_') ? 'guest' : r] || []; const saved = (all[r] && all[r].tabs) || { hidden: [], order: [] };
    const E = (S.lyEdit[r] ||= { hidden: (saved.hidden || []).slice(), order: (saved.order && saved.order.length ? saved.order : base.map((t) => t[0])).slice() });
    const names = Object.fromEntries(base); const list = E.order.filter((k) => names[k]).concat(base.map((t) => t[0]).filter((k) => !E.order.includes(k)));
    return `<div class="card" style="margin-top:14px"><h3>${esc(label)}</h3><div class="sub">Choose which pages this group sees and in what order. Hiding a page only removes it from their menu. What they are allowed to see is decided separately and does not change. To arrange the cards on one page, open that page and use <b>Arrange this page</b> in your account menu (while you are in "View as" for that group, or as HQ).${all[r] && all[r].updated_by ? ` <span class="m">Last changed by ${esc(all[r].updated_by)}.</span>` : ''}</div>
    ${list.map((k, i) => `<div class="hrow" style="display:flex;gap:8px;align-items:center"><label style="flex:1"><input type="checkbox" data-lyh="${r}:${k}" ${E.hidden.includes(k) ? '' : 'checked'} ${r === 'hq' && ['admin', 'today'].includes(k) ? 'disabled' : ''}> ${esc(names[k])}</label><button class="btn sm ghost" data-act="lyMove" data-r="${r}" data-k="${k}" data-d="-1" ${i === 0 ? 'disabled' : ''}>▲</button><button class="btn sm ghost" data-act="lyMove" data-r="${r}" data-k="${k}" data-d="1" ${i === list.length - 1 ? 'disabled' : ''}>▼</button></div>`).join('')}
    <div style="margin-top:10px;display:flex;gap:8px"><button class="btn sm" data-act="lySave" data-r="${r}">Save for ${esc(label)}</button><button class="btn sm sec" data-act="lyReset" data-r="${r}">Back to default</button></div></div>`;
  };
  return `<div class="banner">Pages and cards can be arranged for each kind of user. Changes show the next time they open or refresh the app.</div>${PAGE_ROLES.map(([r, l]) => card(r, l)).join('')}`;
}
function viewAdmin() {
  const a = S.adm; if (!a) return '<div class="empty">Loading…</div>';
  const sync = Object.entries(a.status.sync).map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${v.configured ? '<span class="pill good">connected</span>' : '<span class="pill bad">not set</span>'}</td><td class="num r">${fmt(v.records_last_pass)}</td><td>${v.in_progress ? `<span class="pill warn">syncing · page ${v.pages}</span>` : '<span class="pill good">idle</span>'}</td><td>${v.last_done ? new Date(v.last_done).toLocaleString('en-GB') : '–'}</td></tr>`).join('');
  const codes = a.codes ? a.codes.codes.map((c) => `<tr><td>${esc(title(c.region))}</td><td>${esc(c.position)}</td><td>${esc(c.name)}</td><td class="num"><b>${esc(c.code)}</b></td></tr>`).join('') : '';
  const SECTIONS = [['health', 'Health'], ['field', 'Field work'], ['people', 'People & access'], ['messages', 'Messages'], ['forms', 'KoBo & forms'], ['safety', 'Data safety'], ['layouts', 'Layouts'], ['settings', 'Settings']];
  const cur = SECTIONS.some((x) => x[0] === S.admSub) ? S.admSub : (store.get('kf_admsub') || 'health');
  const part = {
    health: () => `${readinessCard(a)}<div class="card"><h3>Data connections</h3><div class="sub">Student tests, sampling and teacher forms are read from KoBo every 5 minutes in field hours</div><div class="tbl"><table><thead><tr><th>Form</th><th>Status</th><th class="r">Records read</th><th>State</th><th>Last complete</th></tr></thead><tbody>${sync}</tbody></table></div></div>
  ${S.ov.unlisted?.length ? `<div class="banner" style="margin-top:14px"><b>Names in KoBo that are not in the staff roster:</b> ${S.ov.unlisted.map(esc).join(', ')}. Their tests still count, but they have no region or access code.</div>` : ''}
${storageCard()}${activityCard(a)}`,
    people: () => `${rosterCard(a)}${leadsCard(a)}${hqTeamCard(a)}${guestsCard()}${devicesCard(a)}  <div class="card" style="margin-top:14px"><h3>Access codes</h3><div class="sub">One code per person. Send each person their own code; do not share this list. HQ code stays with you.</div><div class="tbl"><table><thead><tr><th>Region</th><th>Role</th><th>Name</th><th>Code</th></tr></thead><tbody>${codes}</tbody></table></div></div>`,
    messages: () => `${emailScheduleCard(a)}  <div class="card" style="margin-top:14px"><h3>Email list</h3><div class="sub">Who is on the lists. Changes apply after you press Save. This does not send anything.</div>
  ${recipientsTable(a)}
  <div style="margin-top:10px"><button class="btn sm" data-act="saveRec">Save the email list</button></div></div>
  <div class="card" style="margin-top:14px"><h3>Preview and test</h3><div class="sub"><b>Nothing here is sent to people.</b> A preview only shows what an email would look like today, with today's numbers. To check how it arrives, send a test to your own address.</div>
  <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm sec" data-act="prevMail" data-kind="morning" data-region="">Preview: HQ morning brief</button><button class="btn sm sec" data-act="fuPrev">Preview: onboarding follow-up (QR and install)</button><button class="btn sm sec" data-act="prevMail" data-kind="morning" data-region="TANGA">Preview: coordinator morning update (Tanga)</button><button class="btn sm sec" data-act="prevMail" data-kind="evening" data-region="">Preview: end-of-day check</button><button class="btn sm sec" data-act="prevRem" data-region="TANGA">Preview: notice reminder (Tanga)</button></div>
  ${a.preview ? `<div class="banner" style="margin-top:12px;background:var(--warn-bg)"><b>PREVIEW, NOT SENT.</b> Subject: ${esc(a.preview.subject)}</div><iframe sandbox title="Email preview" style="width:100%;height:420px;border:1px solid var(--line);border-radius:8px;background:#fff;margin-top:6px" srcdoc="${esc(a.preview.html)}"></iframe>` : ''}
  <div class="f" style="margin-top:12px;display:flex;gap:8px;align-items:end;flex-wrap:wrap"><label>Send a test of the HQ morning brief to<input id="testTo" type="email" placeholder="your address" value="${esc(store.get('kf_test_to') || '')}"></label><button class="btn sm" data-act="sendTest">Send test (marked [TEST])</button><button class="btn sm sec" data-act="fuTest">Send the follow-up test to this address</button></div><div class="f" style="margin-top:10px"><button class="btn sm" style="background:var(--bad,#b8432a);color:#fff" data-act="fuSend">Send the onboarding follow-up to all coordinators (copy to Michael, Mundo and Joram)</button></div>${S.testMsg ? `<p class="m">${esc(S.testMsg)}</p>` : ''}</div>
  <div class="card" style="margin-top:14px"><h3>Phone alerts</h3><div class="sub">${a.push?.ready ? '<span class="pill good">server ready</span>' : '<span class="pill warn">not set up</span>'} ${a.push ? a.push.devices + ' device(s) subscribed' : ''}${a.push && a.push.devices ? ' (' + Object.entries(a.push.by_role).map(([k, v]) => v + ' ' + k).join(', ') + ')' : ''}. Each person turns alerts on from the header button on their own phone. On iPhone the page must be on the home screen first.</div><button class="btn sm" data-act="pushTest">Send a test alert to HQ devices</button></div>\n`,
    forms: () => `${formsCard()}  <div class="card" style="margin-top:14px"><h3>Calendar for the KoBo forms: manual backup</h3><div class="sub">The standard way is the automatic update below: switch it on once and the file on the phones follows the plans by itself. This is the manual backup if the automatic update is off or fails. <b>Download</b> the file, then in KoBo open each project (Students and Sampling) > Form > Settings > Media and replace <b>ref_calendar.csv</b>. Never delete the file without replacing it: the forms look it up. <b>Download the last automatic copy</b> gives you exactly what the system last uploaded.</div><button class="btn sm" data-act="calCsv">Download the calendar built from today's plans</button> <button class="btn sm ghost" data-act="calCsvLast">Download the last automatic copy</button>${S.calMsg ? `<p class="m" style="margin-top:8px">${esc(S.calMsg)}</p>` : ''}</div>\n${autoCards(a)}`,
    safety: () => `${backupDaysCard(a)}`,
    settings: () => `${settingsCard(a)}`,
    layouts: () => layoutsCard(),
    field: () => fieldSwitchCard(a),
  };
  const nav = `<div class="sel admnav" style="margin:6px 0 12px;flex-wrap:wrap">${SECTIONS.map(([k, t]) => `<button class="btn sm ${k === cur ? '' : 'sec'}" data-act="admSub" data-v="${k}">${t}</button>`).join('')}</div>`;
  return `<div class="pagehead"><div><h2>Admin</h2><p>Readiness, data connections, people, access codes and backups</p></div><button class="btn" data-act="refreshNow">Sync now</button></div>
  ${nav}${(part[cur] || part.health)()}`;
}


// ---------- reusable table: search, filter, sort, click-to-open ----------
S.tbl = {};
const memKey = (id) => 'kf_view:' + (S.who ? S.who.id ?? S.who.name : 'x') + ':' + id;
function tblLoad(id, def) { try { const v = JSON.parse(store.get(memKey('t:' + id)) || 'null'); return v ? { ...def, sort: v.sort ?? def.sort, dir: v.dir ?? def.dir, f: v.f || {} } : def; } catch { return def; } }
function tblSave(id) { const T = S.tbl[id]; if (T) store.set(memKey('t:' + id), JSON.stringify({ sort: T.sort, dir: T.dir, f: T.f })); }
function dataTable(id, cols, rows, opts = {}) {
  const T = (S.tbl[id] ||= tblLoad(id, { q: '', sort: opts.sort || null, dir: opts.dir ?? -1, f: {} }));
  const filters = opts.filters || [];
  const q = T.q.toLowerCase();
  let list = rows.filter((r) => (!q || cols.some((c) => c.search && String(c.search(r) ?? '').toLowerCase().includes(q))) && filters.every((f) => !T.f[f.k] || String(f.get(r)) === T.f[f.k]));
  const sc = cols.find((c) => c.k === T.sort);
  if (sc) list = list.slice().sort((x, y) => { const a = sc.val(x), b = sc.val(y); if (a == null && b == null) return 0; if (a == null) return 1; if (b == null) return -1; return (typeof a === 'string' ? a.localeCompare(b) : a - b) * T.dir; });
  const dirty = Boolean(T.q) || Object.values(T.f).some(Boolean); const tool = `<div class="toolbar"><input data-tq="${id}" type="search" placeholder="${esc(opts.placeholder || 'Search')}" value="${esc(T.q)}" aria-label="Search">${filters.map((f) => `<select data-tf="${id}:${f.k}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: all</option>${f.options(rows).map((o) => `<option value="${esc(o[0])}" ${T.f[f.k] === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`).join('')}${dirty ? `<button class="btn sm ghost" data-act="tblReset" data-id="${id}">Reset</button>` : ''}<span class="count">${list.length} of ${rows.length}</span></div>`;
  const head = cols.map((c) => `<th class="${c.cls || ''} ${c.small ? 'hide-s' : ''} ${c.val ? 'sortable' : ''} ${T.sort === c.k ? 'sorted' : ''}" ${c.val ? `data-ts="${id}:${c.k}"` : ''}>${c.label}${T.sort === c.k ? (T.dir < 0 ? ' ▼' : ' ▲') : ''}</th>`).join('');
  const body = list.slice(0, opts.limit || 300).map((r) => `<tr class="${opts.open && opts.open(r) ? 'click' : ''}" ${opts.open && opts.open(r) ? `data-open="${esc(opts.open(r))}"` : ''}>${cols.map((c) => `<td class="${c.cls || ''} ${c.small ? 'hide-s' : ''}">${c.html(r)}</td>`).join('')}</tr>`).join('');
  return `${tool}<div class="tbl dt-wrap"><table class="dt"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" class="empty">Nothing matches. Clear the search or filters.</td></tr>`}</tbody></table></div>`;
}
const chip = (txt, cls) => `<span class="chip c-${cls}">${txt}</span>`;
const qChip = (v) => (v == null ? chip('–', 'mute') : chip(v, v >= 90 ? 'good' : v >= 75 ? 'warn' : 'bad'));
function speedChip(v, g) {
  if (v == null) return chip('–', 'mute');
  const b = S.ov?.bands?.[g]; if (!b) return chip(v, 'teal');
  return chip(v, v < b.p3 || v > b.p99 ? 'bad' : v < b.p10 || v > b.p90 ? 'warn' : 'good');
}
const partnerOf = (r) => Object.entries(S.cfg.partners).find(([, rs]) => rs.includes(r))?.[0] || '';
const leadOfStaff = (id) => { const l = [...((S.staffList) || []), ...((S.ov && S.ov.mine && S.ov.mine.staff) || [])].find((x) => x.id === id); return l && l.lead ? l.lead : null; };
const roleLabel = (a) => (a.position ? posLabel(a.position, a.lead || (a.staff_id != null ? leadOfStaff(a.staff_id) : null)) : (a.role === 'unlisted' ? 'Not in roster' : a.role));

// ---------- links and the detail panel ----------
const isVol = () => S.who && S.who.role === 'volunteer';
const lk = (kind, id, text) => (kind === 'person' && isVol() && S.ov?.mine?.me?.name !== id ? esc(text) : `<a href="#" class="lk" data-open="${esc(kind)}:${esc(id)}">${esc(text)}</a>`);
const schoolsAll = () => [...(S.who?.role === 'hq' ? S.allSchools || [] : S.ov?.mine?.schools || []), ...(S.pr?.schools || [])];
const adminsAll = () => (S.who?.role === 'hq' ? S.ov.admins : S.ov?.mine?.admins || (S.ov?.mine?.me ? [S.ov.mine.me] : []));
const flagsAll = () => (S.who?.role === 'hq' ? (S.ov && S.ov.flags) || [] : S.ov?.mine?.flags || []);
const workOf = (name) => S.workCache[name] || (S.ov?.mine?.work_all || {})[name] || (S.ov?.mine?.me?.name === name ? S.ov.mine.work : []) || [];
S.stack = []; S.cur = null;

function openDetail(spec, push = true) {
  if (push && S.cur) S.stack.push(S.cur);
  S.cur = spec;
  const [kind, ...rest] = spec.split(':'); const id = rest.join(':');
  const body = kind === 'person' ? personCard(id) : kind === 'school' ? schoolCard(id) : kind === 'region' ? regionCard(id) : kind === 'phone' ? phoneCard(id) : '<p>Not found.</p>';
  $('#drawerBody').innerHTML = `<div class="dnav">${S.stack.length ? '<button class="btn sm sec" data-act="dBack">‹ Back</button>' : ''}<button class="btn sm sec" data-act="dClose" style="margin-left:auto">Close ✕</button></div>${body}`;
  $('#drawerBody').insertAdjacentHTML('beforeend', extrasHtml(kind, id)); hydrateDrawer(kind, id); if (S.who && S.who.role === 'hq') hydrateNotes();
  $('#drawer').hidden = false; if (push !== false || !$('#drawerBody').scrollTop) $('#drawerBody').scrollTop = 0;
  if (kind === 'person' && S.who?.role !== 'volunteer') loadWork(id);
  if ((kind === 'region' || kind === 'school') && S.who?.role === 'hq' && !S.allSchools) ensureSchools();
}
function closeDetail() { $('#drawer').hidden = true; S.cur = null; S.stack = []; }

function phoneCard(code) {
  const P = S.ph; const p = P && (P.phones || []).find((x) => x.c === code);
  if (!p) return `<h2>Phone ${esc(code)}</h2><p class="m">Open the Phones tab for the day to see this phone.</p>`;
  const hm = (t) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
  const flags = (P.flags || []).filter((f) => (f.text || '').includes(code));
  const ev = (P.events || []).filter((e) => e.c === code);
  return `<h2>Phone ${esc(code)}</h2><p class="m">${esc(dayName(P.date))} · ${p.n} records · active ${hm(p.first)} to ${hm(p.last)}</p>
  <h3 style="margin:14px 0 4px">Names used on it</h3><p>${p.names.length ? p.names.map((n) => lk('person', n, n)).join(' · ') : '<span class="m">none recorded</span>'}</p>
  <h3 style="margin:14px 0 4px">Schools</h3><p>${p.schools.map((s) => lk('school', s.id, s.name)).join(' · ') || '<span class="m">none</span>'}</p>
  <h3 style="margin:14px 0 4px">Checks on this phone (${flags.length})</h3>${flags.length ? flagList(flags, { limit: 20 }) : '<div class="note">Nothing to look at.</div>'}
  <h3 style="margin:14px 0 4px">What it did</h3>${timelineChart({ ...P, events: ev })}`;
}
function personCard(name) {
  const a = adminsAll().find((x) => x.name === name);
  if (!a) return `<h2>${esc(name)}</h2><p class="m">No tests recorded for this year yet.</p>`;
  const b = S.ov.bands, flags = flagsAll().filter((f) => f.admin === name && isOpen(f));
  const speed = [1, 2, 3].map((g) => { const v = a.by_grade[g]; const span = b[g].p99 * 1.25; return `<div class="m" style="margin-top:8px">Grade ${g}: ${v ?? '–'} min average ${speedChip(v, g)} · normal ${b[g].p3.toFixed(1)}–${b[g].p99.toFixed(0)} min</div><div class="band"><i style="left:${(b[g].p3 / span) * 100}%;width:${((b[g].p99 - b[g].p3) / span) * 100}%"></i>${v != null ? `<b style="left:${Math.min(100, (v / span) * 100)}%"></b>` : ''}</div>`; }).join('');
  const rows = workRowsHtml(name, workOf(name).slice(0, 25), { schoolName: schoolNameOf });
  return `<h2>${esc(a.name)}</h2><p class="m">${esc(roleLabel(a))}${a.region ? ' · ' + lk('region', a.region, title(a.region)) + ' · ' + esc(partnerOf(a.region)) : ''}</p>
  <div class="grid kpis" style="margin-top:12px">${kpi('Pupils tested', fmt(a.tested))}${kpi('Avg test time', (a.avg_min ?? '–') + ' min')}${kpi('Quality', a.quality ?? '–', 'out of 100')}${kpi('Days · schools', a.days + ' · ' + a.schools)}</div>
  <h3 style="margin:16px 0 4px">Test speed</h3>${speed}
  <h3 style="margin:16px 0 4px">What counts against the score</h3><div class="m">Too fast <b>${a.fast}</b> · too slow <b>${a.slow}</b> · outside school hours <b>${a.late}</b> · not on sampling list <b>${a.not_list}</b> · far from school <b>${a.far}</b></div>
  <h3 style="margin:16px 0 4px">Open queries (${flags.length})</h3>${flags.length ? flagList(flags, { limit: 20, names: false }) : '<div class="note">No open queries.</div>'}
  ${S.daysCache[name]?.length ? `<h3 style="margin:16px 0 4px">Days worked</h3><div class="m"><b>${S.daysCache[name].length}</b> day(s) with tests · first ${shortDate(S.daysCache[name][0][0])} · latest ${shortDate(S.daysCache[name].slice(-1)[0][0])} · ${fmt(S.daysCache[name].reduce((t, d) => t + d[2], 0))} pupils tested. A day counts when at least one test was submitted.</div>` : ''}
  <h3 style="margin:16px 0 4px">Recent work</h3><div class="tbl"><table><thead><tr><th>Day</th><th>School</th><th class="r">Gr</th><th class="r">Tested</th><th class="r">Avg min</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="empty">No work recorded.</td></tr>'}</tbody></table></div>`;
}
const schoolNameOf = (id) => schoolsAll().find((x) => x.id === id)?.name || S.plan?.schools?.find((x) => x.id === id)?.name || (S.pil?.data?.schools || []).find((x) => x.school === id)?.name || id;
function schoolInfo(id) { return infoBlock(id); }
function schoolCard(id) {
  const s = schoolsAll().find((x) => x.id === id);
  if (!s) return `<h2>School</h2><p class="m">Details are not available for ${esc(id)}.</p>`;
  const flags = [...flagsAll(), ...(S.pr?.flags || [])].filter((f) => f.school === id && isOpen(f));
  const rows = [1, 2, 3].map((g) => `<tr><td>Grade ${g}</td><td class="r num">${s.g[g].att ?? '–'}</td><td class="r num">${s.g[g].target}</td><td class="r num">${s.g[g].av}</td><td>${s.g[g].done ? '<span class="pill good">complete</span>' : s.g[g].n ? '<span class="pill warn">in progress</span>' : '<span class="pill mute">not started</span>'}</td></tr>`).join('');
  return `<h2>${esc(s.name)}</h2>${schoolInfo(id)}<p class="m">${s.region ? lk('region', s.region, title(s.region)) + ' · ' : ''}${esc(title(s.lga))} LGA · ${esc(title(s.ward || ''))} ward · ${esc(s.id)}</p>
  <p style="margin:8px 0">${statusPill(s)} <span class="pill mute">${esc(s.arm)}</span> ${s.mne === 'M&E' ? '<span class="pill mute">M&amp;E</span>' : ''}</p>
  <div class="grid kpis">${kpi('Visit', s.first ? shortDate(s.first) + (s.last && s.last !== s.first ? ' – ' + shortDate(s.last) : '') : 'not yet')}${kpi('People by name', s.max_team || '–', 'test admins recorded')}${kpi('Phones', s.max_devices || '–', 'different phones that sent tests')}${kpi('Teacher forms', s.teacher_forms)}${kpi('Test admins', s.admins.length)}</div>
  ${pgSchoolOk() ? `<div id="pgSchool" data-id="${esc(id)}"><div class="empty" style="margin-top:12px">Loading the plan, queries and questions…</div></div>` : ''}
  <h3 style="margin:16px 0 4px">Pupils by grade</h3><div class="tbl"><table><thead><tr><th>Grade</th><th class="r">Attended</th><th class="r">Sample</th><th class="r">Tested</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
  ${s.people && Object.keys(s.people).length ? `<h3 style="margin:16px 0 4px">People at the school, by day</h3><div class="tbl"><table><thead><tr><th>Day</th><th class="r">Names</th><th class="r">Phones</th><th>Tests per phone</th><th></th></tr></thead><tbody>${Object.entries(s.people).sort().map(([d, [nn, dd, per]]) => `<tr><td>${shortDate(d)}</td><td class="r num">${nn}</td><td class="r num">${dd || '–'}</td><td class="num">${(per || []).length ? esc((per || []).join(' · ')) : '–'}</td><td>${dd && dd < nn ? chip('fewer phones than names', 'warn') : dd && dd > nn ? chip('more phones than names', 'mute') : dd ? chip('matches', 'good') : chip('no phone data', 'mute')}</td></tr>`).join('')}</tbody></table></div><div class="m" style="margin-top:4px">Teams are not always the same size. The count here is by phone: how many phones sent records, against how many names were recorded, and how many tests each phone sent. Each person should use their own phone.</div>` : ''}
  <h3 style="margin:16px 0 4px">Who tested here</h3><p>${s.admins.length ? s.admins.map((n) => lk('person', n, n)).join(' · ') : '<span class="m">Nobody yet.</span>'}</p>
  <h3 style="margin:16px 0 4px">Open queries (${flags.length})</h3>${flags.length ? flagList(flags, { limit: 20 }) : '<div class="note">No open queries.</div>'}`;
}
function regionCard(r) {
  const R = (S.ov.regions || []).find((x) => x.region === r); if (!R) return `<h2>${esc(title(r))}</h2>`;
  const schools = schoolsAll().filter((s) => s.region === r || !s.region).slice().sort((a, b) => a.done - b.done || a.name.localeCompare(b.name));
  const p = S.ov.plans?.[r];
  return `<h2>${esc(title(r))}</h2><p class="m">${esc(partnerOf(r) || 'Training region')}</p>
  <div class="grid kpis" style="margin-top:12px">${kpi('Schools complete', `${R.done}<small> / ${R.total}</small>`)}${kpi('Pupils tested', fmt(R.tested), 'of ' + fmt(R.target))}${kpi('Pace', R.pace + ' / day')}${kpi('Projected finish', R.projected === 'done' ? 'Done' : finishOf(R.region, R.projected) ? shortDate(finishOf(R.region, R.projected)) : '–', S.pred?.regions?.[R.region]?.plan_finish ? 'following the plan' : '')}</div>
  ${p ? `<p style="margin-top:10px">Field plan: ${p.status === 'locked' ? `<span class="pill good">submitted</span> ${p.changes} change(s), ${p.late_changes} late` : '<span class="pill bad">not submitted</span>'}</p>` : ''}
  <h3 style="margin:16px 0 4px">Tests per day</h3>${barChart(R.series)}
  <h3 style="margin:16px 0 4px">Schools</h3><div class="tbl"><table><thead><tr><th>School</th><th>LGA</th><th>Status</th></tr></thead><tbody>${schools.map((s) => `<tr><td>${lk('school', s.id, s.name)}</td><td>${esc(title(s.lga))}</td><td>${statusPill(s)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Open the Data explorer to load schools.</td></tr>'}</tbody></table></div>`;
}

// Records a query points at: the short list from the summary at once, then the full detail from KoBo when the box is opened
const frIds = (f) => (f.recs || []).map((r) => r[5]).filter((x) => Number.isInteger(Number(x)) && Number(x) > 0).join(',');
function frTable(f, baseRows) {
  const ids = frIds(f); const D = S.fr && S.fr[ids];
  const base = `<div class="tbl"><table class="dt"><thead><tr><th>Pupil ID</th><th class="r">Pupil no.</th><th class="r">Test min</th><th class="r">Started</th><th class="r">Test set</th><th class="r">KoBo ID</th></tr></thead><tbody>${baseRows}</tbody></table></div>`;
  if (!D) return base + (ids ? '<div class="m">Loading the full detail from KoBo…</div>' : '');
  if (D.err) return base + `<div class="m">${esc(D.err)}</div>`;
  const by = new Map((D.records || []).map((r) => [String(r.id), r])); const rows = (f.recs || []).map((b) => { const r = by.get(String(b[5])); return { b, r }; });
  if (!rows.some((x) => x.r)) return base + '<div class="m">The full detail was not found in KoBo for these records (they may be from the sampling form).</div>';
  const lag = (h) => (h == null ? '–' : h < 1 ? Math.round(h * 60) + ' min' : h + ' h');
  const fl = (f.type || '');
  const line = ({ b, r }) => {
    const mins = r && r.mins !== '' ? r.mins : b[2] === '' || b[2] == null ? '' : b[2];
    const warnT = (fl === 'fast' && mins !== '' && Number(mins) < 3) || (fl === 'slow') ? ' class="r num hot"' : ' class="r num"';
    return `<tr><td class="num">${esc(b[0] || (r && r.stuid) || '–')}</td><td class="r num">${esc(b[1] === '' ? (r && r.rand !== '' ? r.rand : '–') : b[1])}</td><td>${r && r.enumerator ? lk('person', r.enumerator, r.enumerator) : (f.admin ? lk('person', f.admin, f.admin) : '–')}</td><td class="num">${r && r.date ? esc(shortDate(r.date)) : '–'}</td><td class="num">${r && r.start ? esc(r.start) + (r.end ? '–' + esc(r.end) : '') : esc(b[3] || '–')}</td><td${warnT}>${mins === '' ? '–' : esc(mins)}</td><td class="num">${r && r.sub ? esc(r.sub.slice(5)) : '–'}${r && r.lag_h != null ? `<div class="m">${lag(r.lag_h)} after the test</div>` : ''}${r && r.edited_at ? `<div class="m"><span class="pill warn">changed ${esc(r.edited_at.slice(5))}</span></div>` : ''}</td><td class="num">${r && r.phone ? esc(r.phone) : '–'}</td><td class="r num">${esc(r && r.set ? r.set : b[4] === '' || b[4] == null ? '–' : b[4])}</td><td class="num">${[r && r.distance != null && fl === 'gps' ? esc(r.distance) + ' m from school' : '', r && r.present === 'absent' ? 'absent' : ''].filter(Boolean).join(' · ') || '–'}</td><td class="r num">${esc(b[5] === '' ? '–' : b[5])}</td></tr>`;
  };
  if (window.innerWidth <= 640) { // phones: one column per record, so records sit side by side and can be compared; differing rows are shaded
    const cols = rows.map(({ b, r }) => ({ id: b[0] || (r && r.stuid) || '–', no: b[1] === '' ? (r && r.rand !== '' ? r.rand : '–') : b[1], adm: r && r.enumerator ? r.enumerator : f.admin || '–', date: r && r.date ? shortDate(r.date) : '–', time: r && r.start ? r.start + (r.end ? '–' + r.end : '') : b[3] || '–', mins: r && r.mins !== '' ? r.mins : b[2] === '' || b[2] == null ? '–' : b[2], sent: r && r.sub ? r.sub.slice(5) : '–', after: r && r.lag_h != null ? lag(r.lag_h) : '–', phone: r && r.phone ? r.phone : '–', set: r && r.set ? r.set : b[4] === '' || b[4] == null ? '–' : b[4], note: [r && r.distance != null && fl === 'gps' ? r.distance + ' m away' : '', r && r.present === 'absent' ? 'absent' : '', r && r.edited_at ? 'changed ' + r.edited_at.slice(5) : ''].filter(Boolean).join(' · ') || '–', kobo: b[5] === '' ? '–' : b[5] }));
    const F = [['Pupil ID', 'id'], ['Pupil no.', 'no'], ['Test admin', 'adm'], ['Test date', 'date'], ['Started–finished (phone)', 'time'], ['Test min', 'mins'], ['Sent to KoBo', 'sent'], ['Wait: finish to sent', 'after'], ['Phone', 'phone'], ['Test set', 'set'], ['Notes', 'note'], ['KoBo ID', 'kobo']];
    return `<div class="tbl"><table class="cmp nostack"><thead><tr><th></th>${cols.map((c, i) => `<th>Record ${i + 1}</th>`).join('')}</tr></thead><tbody>${F.map(([l, k]) => { const diff = new Set(cols.map((c) => String(c[k]))).size > 1 && cols.length > 1; return `<tr class="${diff ? 'diff' : ''}"><th>${l}${diff ? ' <i title="differs between the records">≠</i>' : ''}</th>${cols.map((c) => `<td>${k === 'adm' && c[k] !== '–' ? lk('person', c[k], c[k]) : esc(c[k])}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div><div class="m">Shaded rows differ between the records.</div>`;
  }
  return `<div class="tbl"><table class="dt"><thead><tr><th>Pupil ID</th><th class="r">Pupil no.</th><th>Test admin</th><th>Test date</th><th>Started–finished (phone)</th><th class="r">Test min</th><th>Sent to KoBo (EAT)</th><th>Phone</th><th class="r">Test set</th><th>Notes</th><th class="r">KoBo ID</th></tr></thead><tbody>${rows.map(line).join('')}</tbody></table></div>`;
}
document.addEventListener('toggle', (e) => {
  const d = e.target; if (!d || d.tagName !== 'DETAILS' || !d.open) return;
  d.querySelectorAll('.frwrap[data-fr]:not([data-done])').forEach(async (w) => {
    const ids = w.dataset.fr; w.dataset.done = '1'; if (!ids) return; S.fr ||= {};
    if (!S.fr[ids]) { try { S.fr[ids] = await api('/api/flag-records?ids=' + encodeURIComponent(ids)); } catch (err) { S.fr[ids] = { err: err.message || 'Could not load the detail' }; } }
    const f = (flagsAll() || []).find((x) => frIds(x) === ids); if (f) w.innerHTML = frTable(f, (f.recs || []).map((r) => `<tr><td class="num">${esc(r[0] || '–')}</td><td class="r num">${esc(r[1] === '' ? '–' : r[1])}</td><td class="r num">${r[2] === '' ? '–' : esc(r[2])}</td><td class="r num">${esc(r[3] || '–')}</td><td class="r num">${esc(r[4] === '' || r[4] == null ? '–' : r[4])}</td><td class="r num">${esc(r[5] === '' ? '–' : r[5])}</td></tr>`).join(''));
    stackTables();
  });
}, true);
function flagDetail(f) {
  const s = SCHOOL_INFO(f.school);
  const recs = (f.recs || []).map((r) => `<tr><td class="num">${esc(r[0] || '–')}</td><td class="r num">${esc(r[1] === '' ? '–' : r[1])}</td><td class="r num">${r[2] === '' ? '–' : esc(r[2])}</td><td class="r num">${esc(r[3] || '–')}</td><td class="r num">${esc(r[4] === '' || r[4] == null ? '–' : r[4])}</td><td class="r num">${esc(r[5] === '' ? '–' : r[5])}</td></tr>`).join('');
  return `<div class="fdetail"><table class="kv"><tbody>
  <tr><th>Region</th><td>${f.region ? lk('region', f.region, title(f.region)) : '–'}</td><th>LGA</th><td>${esc(title(f.lga || s.lga || ''))}</td></tr>
  <tr><th>Ward</th><td>${esc(title(f.ward || s.ward || ''))}</td><th>School</th><td>${lk('school', f.school, f.school_name || s.name || f.school)} <span class="m">(${esc(f.school)})</span></td></tr>
  <tr><th>Grade</th><td>${f.grade ? 'Grade ' + f.grade : 'All grades'}</td><th>Test admin</th><td>${f.admin ? lk('person', f.admin, f.admin) : '–'}</td></tr>
  <tr><th>Test date</th><td>${f.date ? dayName(f.date) : '–'}</td><th>Normal</th><td>${esc(f.normal || '–')}</td></tr></tbody></table>
  ${f.timing && f.timing.length ? `<div class="note" style="margin-top:8px"><b>When things happened</b><table class="kv"><tbody>${f.timing.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${recs ? `<div class="frwrap" data-fr="${esc(frIds(f))}">${frTable(f, recs)}</div>` : '<div class="note">Pupil-level detail is shown for newly submitted data. Older records list only the school, grade, admin and date.</div>'}
  ${f.evs ? `<div class="tbl"><table class="dt"><thead><tr><th>Test started (phone)</th><th>Test finished (phone)</th><th>Phone</th><th>Name</th><th>School</th><th class="r">Grade</th><th>Form</th></tr></thead><tbody>${f.evs.map((r) => `<tr><td class="num">${esc(r[0])}</td><td class="num">${esc(r[1])}</td><td class="num">${esc(r[2])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td><td class="r">${esc(r[5])}</td><td>${r[6] === 's' ? 'Sampling' : 'Test'}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${koboButtons(f)}
  <div class="m" style="margin-top:8px"><b>How to read the times.</b> Started and finished are the times on the phone when the test was done. Sent is the time the record reached KoBo (East Africa Time). After the test is the wait between finishing and sending.</div>
  <div class="note" style="margin-top:8px">To find these in KoBo: open the student form's data table, filter on <b>school</b> ${esc(f.school)}, <b>grade</b> ${esc(f.grade || '')}, <b>date</b> ${esc(f.date || '')}, then look up the Pupil ID (stuid) or the KoBo ID (_id). Pupil names are never shown here.</div></div>`;
}
function koboButtons(f) {
  const ids = (f.recs || []).map((r) => Number(r[5])).filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length || !S.who || S.who.role === 'volunteer' || S.viewAs) return '';
  const lbl = { on_hold: 'Needs re-test (on hold)', not_approved: 'Not approved', approved: 'Approved' };
  const asking = S.koboConfirm && S.koboConfirm.startsWith(f.qk + '|');
  const btn = (st) => { const key = `${f.qk}|${st}`; const sure = S.koboConfirm === key; return `<button class="btn sm ${sure ? '' : 'sec'}" data-act="koboStatus" data-k="${esc(key)}" data-status="${st}" data-ids="${ids.join(',')}">${sure ? 'Click again to confirm' : esc(lbl[st])}</button>`; };
  return `<div class="note" style="margin-top:8px"><b>Mark these ${ids.length} submission(s) in KoBo</b> so the decision stays with the data. Pupils are not affected.<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${btn('on_hold')}${btn('not_approved')}${btn('approved')}</div>${S.koboMsg && S.koboMsg.k === f.qk ? `<div class="m" style="margin-top:6px">${esc(S.koboMsg.t)}</div>` : ''}</div>`;
}
const SCHOOL_INFO = (id) => schoolsAll().find((x) => x.id === id) || {};

// ---------- People (HQ) and My team (coordinator) ----------
// ---- notices to schools: ready-to-send messages (Kiswahili first, then English) ----
const SW_DAYS = ['Jumapili', 'Jumatatu', 'Jumanne', 'Jumatano', 'Alhamisi', 'Ijumaa', 'Jumamosi'];
const SW_MONTHS = ['Januari', 'Februari', 'Machi', 'Aprili', 'Mei', 'Juni', 'Julai', 'Agosti', 'Septemba', 'Oktoba', 'Novemba', 'Desemba'];
function swDate(iso) { const d = new Date(iso + 'T00:00:00Z'); return `${SW_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${SW_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
function swTime(hhmm) { const [h, m] = (hhmm || '08:00').split(':').map(Number); const hs = ((h + 6) % 12) || 12; const per = h >= 6 && h < 12 ? 'asubuhi' : h >= 12 && h < 16 ? 'mchana' : h >= 16 && h < 20 ? 'jioni' : 'usiku'; return `saa ${hs}${m ? ':' + String(m).padStart(2, '0') : ''} ${per}`; }
function noticeMessage(kind, v, region) {
  const school = (v.school_name || '').trim(), ward = title(v.ward || ''), when = swDate(v.date), time = swTime(v.start), en = dayName(v.date), t24 = v.start || '08:00';
  const lead = v.lead_name || 'Timu ya KiuFunza 4', from = v.lead_name ? `${v.lead_name}, KiuFunza 4 (${title(region)})` : `Timu ya KiuFunza 4 (${title(region)})`;
  if (kind === 'aek') return `Habari Afisa Elimu Kata${ward ? ' wa ' + ward : ''}. Tunakuarifu kuwa timu ya KiuFunza 4 itatembelea Shule ya ${school}${ward ? ', kata ya ' + ward : ''}, ${when}, kuanzia ${time}, kwa ajili ya upimaji wa umahiri wa wanafunzi wa darasa la I hadi III (kwa kibali cha halmashauri). Tunaomba ushirikiano wako. Asante sana.\n— ${from}\n\nGood day, Ward Education Officer${ward ? ' of ' + ward : ''}. The KiuFunza 4 team will visit ${school} Primary School on ${en} at ${t24} to assess the reading, writing and arithmetic skills of Grade 1 to 3 pupils (with the council's permission). We ask for your support. Thank you.\n— ${from}`;
  return `Habari Mwalimu Mkuu wa Shule ya ${school}. Timu ya KiuFunza 4 itatembelea shule yako ${when}, kuanzia ${time}. Tafadhali:\n1) Wajulishe walimu kuhusu ziara hii.\n2) Walimu wa darasa la I, II na III wahakikishe vitabu vya mahudhurio vimesasishwa.\n3) Walimu wachukue mahudhurio asubuhi mapema siku hiyo, kabla timu haijafika.\n4) Muandae vyumba vitatu, kimoja kwa kila darasa, kwa ajili ya upimaji.\n5) Msiandae chakula wala vinywaji kwa timu.\nAsante sana kwa ushirikiano wako.\n— ${from}\n\nGood day, Head Teacher of ${school}. The KiuFunza 4 team will visit your school on ${en} from ${t24}. Please:\n1) Tell the teachers about the visit.\n2) Grade 1, 2 and 3 class teachers update the attendance registers.\n3) Take the attendance early that morning, before the team arrives.\n4) Prepare three rooms, one for each grade, for the testing.\n5) Do not prepare food or drinks for the team.\nThank you for your cooperation.\n— ${from}`;
}
async function copyNotice(t) {
  const plan = S.plan?.plan; const v = plan?.visits.find((x) => x.id === t.dataset.id); if (!v) return;
  const text = noticeMessage(t.dataset.kind, v, plan.region || S.planRegion || S.who.region);
  try { await navigator.clipboard.writeText(text); S.noticeMsg = 'Message copied. Paste it into SMS or WhatsApp, send it, then tap Mark sent.'; } catch { window.prompt('Copy this message, send it, then tap Mark sent:', text); S.noticeMsg = ''; }
  render();
}
// ---- coordinators' own work and the regional team block ----
const STATUS_TXT = { good: 'on target', warn: 'close', bad: 'behind' };
function ownRows(rows) {
  return rows.map((x) => `<div class="orow"><div>${esc(x.label)}${x.target ? `<small>Target: ${esc(x.target)}</small>` : ''}</div><div class="v">${esc(x.display)}</div><div>${x.status ? chip(STATUS_TXT[x.status], x.status) : ''}</div></div>`).join('');
}
function ownCard(o, title, sub) {
  if (!o) return '';
  const a = o.assessment, l = o.led;
  const today = (o.today || []).map((t) => `<div class="m"><b>${esc(t.name)}</b> · ${esc(t.start)} · team ${esc((t.team || []).map((n) => n.split(' ')[0]).join(', ') || 'not set')}${t.present.length ? ` · here so far: ${esc(t.present.map((n) => n.split(' ')[0]).join(', '))}` : ''}</div>`).join('');
  return `<div class="card"><h3>${esc(title)}</h3><div class="sub">${esc(sub)}</div>
  <div class="grid kpis" style="margin:8px 0">${kpi('Pupils tested', fmt(a.tested), a.sampling + ' sampling forms')}${kpi('Schools led', l.planned, l.done + ' on the planned day')}${kpi('Teacher forms', fmt(o.baseline.forms), 'baseline and M&E')}${kpi('Plan changes', o.plan.changes, o.plan.late_changes + ' late')}</div>
  ${today ? `<h4 style="margin:10px 0 4px">Today</h4>${today}` : ''}
  <h4 style="margin:12px 0 4px">What is expected</h4>${ownRows(o.rows)}
  <div class="m" style="margin-top:8px">Queries: ${o.queries.replies} replies and ${o.queries.closed} closed by you; ${o.queries.open} open in the region, ${o.queries.overdue} overdue.</div></div>`;
}
function teamBlockCard(tb, title) {
  if (!tb) return '';
  return `<div class="card"><h3>${esc(title || 'Regional coordination team')}</h3><div class="sub">${esc(tb.people.map((p) => p.name + ' (' + p.position + ')').join(' · '))}. The RC is responsible for all of this work, the ARC's included.</div>
  <div class="grid kpis" style="margin:8px 0">${kpi('Pupils tested by the two', fmt(tb.tested), tb.sampling + ' sampling forms')}${kpi('Visits', tb.visits.planned, tb.visits.done + ' on the planned day')}${kpi('Notices', tb.notices.due ? tb.notices.pct + '%' : '–', 'sent on time')}${kpi('Teacher forms', fmt(tb.baseline_forms), 'baseline and M&E')}</div>${ownRows(tb.rows)}</div>`;
}
function ownSection() {
  const m = S.ov?.mine; if (!m || !m.own) return '';
  const rcView = S.who.role === 'rc';
  return `<div class="grid two" style="margin-top:14px">${ownCard(m.own, 'Your own work', rcView ? 'The schools you lead and your own records. As Regional Coordinator you also answer for the Assistant\'s work, shown on the right.' : 'The schools you lead and your own records. You report to ' + (m.own.reports_to || 'your Regional Coordinator') + '.')}${teamBlockCard(m.team_block)}</div>${rcView && m.arc_own ? `<div style="margin-top:14px">${ownCard(m.arc_own, 'Your Assistant: ' + m.arc_own.person.name, 'You are responsible for this work too.')}</div>` : ''}`;
}
// ---- how early records are sent ----
const lagText = (h) => (h == null ? '–' : h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 48 ? (Math.round(h * 10) / 10) + ' h' : Math.round(h / 24) + ' days');
const sameChip = (s) => (s ? chip(s.same_pct + '%', s.same_pct >= 90 ? 'good' : s.same_pct >= 70 ? 'warn' : 'bad') : '<span class="m">–</span>');
function submitBoard(rows) {
  const ok = rows.filter((a) => a.sub_all && a.sub_all.n >= 5);
  if (ok.length < 2) return '<div class="card" style="margin-top:14px"><h3>Who sends records early</h3><div class="sub">Appears once people have sent at least 5 records.</div></div>';
  const ord = ok.slice().sort((x, y) => (y.sub_all.same_pct - x.sub_all.same_pct) || ((x.sub_all.avg_h ?? 1e9) - (y.sub_all.avg_h ?? 1e9)));
  const line = (a, i) => `<tr class="click" data-open="person:${esc(a.name)}"><td class="num">${i}</td><td><b>${lk('person', a.name, a.name)}</b></td><td>${sameChip(a.sub_all)}</td><td class="r num">${lagText(a.sub_all.avg_h)}</td><td class="r num">${lagText(a.sub_all.max_h)}</td><td class="r num">${a.sub_all.d1 + a.sub_all.d2 + a.sub_all.d3}</td></tr>`;
  const head = '<thead><tr><th>#</th><th>Name</th><th>Same day</th><th class="r">Delay</th><th class="r">Longest</th><th class="r">Days late</th></tr></thead>';
  const n = Math.min(5, Math.floor(ord.length / 2));
  return `<div class="grid two"><div class="card"><h3>Earliest to send</h3><div class="sub">Share of records sent the same day as the visit, then the usual wait between finishing a form and sending it. Thank these people.</div><div class="tbl"><table>${head}<tbody>${ord.slice(0, n).map((a, i) => line(a, i + 1)).join('')}</tbody></table></div></div>
  <div class="card"><h3>Latest to send</h3><div class="sub">A record that waits on the phone can be lost. Sending the same day (auto send on) fixes it.</div><div class="tbl"><table>${head}<tbody>${ord.slice(-n).reverse().map((a, i) => line(a, ord.length - i)).join('')}</tbody></table></div></div></div>`;
}
function peopleTable(rows, hq) {
  const cols = [
    { k: 'name', label: 'Name', val: (a) => a.name, search: (a) => a.name, html: (a) => `<b>${lk('person', a.name, a.name)}</b>${S.who && a.staff_id === S.who.id ? ' ' + chip('You', 'gold') : ''}` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (a) => a.region || '', search: (a) => a.region, html: (a) => (a.region ? lk('region', a.region, title(a.region)) : '–') }] : []),
    { k: 'role', label: 'Role', val: (a) => roleLabel(a), search: (a) => roleLabel(a), html: (a) => `<span class="chip c-${a.role === 'rc' ? 'navy' : a.role === 'arc' ? 'teal' : a.role === 'unlisted' ? 'mute' : 'gold'}">${esc(roleLabel(a))}</span>` },
    { k: 'tested', label: 'Tested', cls: 'r', val: (a) => a.tested, html: (a) => `<span class="num">${fmt(a.tested)}</span>` },
    { k: 'sameday', label: 'Same-day sends', cls: 'r', val: (a) => a.sub_all?.same_pct ?? null, html: (a) => sameChip(a.sub_all) },
    { k: 'lag', label: 'Usual delay', cls: 'r', small: true, val: (a) => a.sub_all?.avg_h ?? null, html: (a) => `<span class="num">${lagText(a.sub_all?.avg_h)}</span>` },

    { k: 'g1', label: 'Gr 1 min', cls: 'r', small: true, val: (a) => a.by_grade[1], html: (a) => speedChip(a.by_grade[1], 1) },
    { k: 'g2', label: 'Gr 2 min', cls: 'r', small: true, val: (a) => a.by_grade[2], html: (a) => speedChip(a.by_grade[2], 2) },
    { k: 'g3', label: 'Gr 3 min', cls: 'r', small: true, val: (a) => a.by_grade[3], html: (a) => speedChip(a.by_grade[3], 3) },
    { k: 'fast', label: 'Too fast', cls: 'r', val: (a) => a.fast_share ?? 0, html: (a) => chip((a.fast_share ?? 0) + '%', (a.fast_share ?? 0) >= 8 ? 'bad' : (a.fast_share ?? 0) >= 3 ? 'warn' : 'good') },
    { k: 'notlist', label: 'Not on list', cls: 'r', small: true, val: (a) => a.not_list, html: (a) => chip(a.not_list, a.not_list >= 10 ? 'bad' : a.not_list ? 'warn' : 'good') },
    { k: 'late', label: 'After hours', cls: 'r', small: true, val: (a) => a.late, html: (a) => chip(a.late, a.late >= 10 ? 'bad' : a.late ? 'warn' : 'good') },
    { k: 'days', label: 'Days', cls: 'r', small: true, val: (a) => a.days, html: (a) => `<span class="num">${a.days}</span>` },
    { k: 'quality', label: 'Quality', cls: 'r', val: (a) => a.quality, html: (a) => qChip(a.quality) },
  ];
  const filters = [
    ...(hq ? [{ k: 'region', label: 'Region', get: (a) => a.region || '', options: (r) => [...new Set(r.map((a) => a.region).filter(Boolean))].sort().map((x) => [x, title(x)]) }] : []),
    { k: 'role', label: 'Role', get: (a) => a.role, options: () => [['rc', 'Regional coordinator'], ['arc', 'Assistant coordinator'], ['volunteer', 'Volunteer'], ['unlisted', 'Not in roster']] },
    { k: 'qb', label: 'Quality', get: (a) => (a.quality == null ? 'none' : a.quality >= 90 ? 'good' : a.quality >= 75 ? 'mid' : 'low'), options: () => [['good', '90 and above'], ['mid', '75 to 89'], ['low', 'below 75'], ['none', 'no score yet']] },
  ];
  return dataTable(hq ? 'people' : 'team', cols, rows, { filters, sort: 'quality', dir: 1, open: (a) => 'person:' + a.name, placeholder: 'Search a name or region' });
}
const SHORT_ROW = { plan: 'Plan', visits: 'Visits', notices: 'Notices', changes: 'Changes in time', sameday: 'Same-day sends', queries: 'Overdue queries' };
function coordinatorsBlock() {
  const o = S.ov; if (!o.coordinators) return '';
  const val = (x, k) => (x.rows.find((r) => r.key === k) || {});
  const cell = (r) => (r.status ? chip(esc(r.display), r.status) : esc(r.display || '–'));
  const rowsC = o.coordinators.map((c) => `<tr class="click" data-open="person:${esc(c.person.name)}"><td><b>${esc(c.person.name)}</b></td><td>${esc(title(c.person.region))}</td><td>${chip(esc(posLabel(c.person.position, c.person.lead)), c.person.role === 'rc' ? 'navy' : 'teal')}</td><td class="r num">${fmt(c.assessment.tested)}</td><td class="r num">${c.assessment.sampling}</td><td class="r num">${c.led.done}/${c.led.due || 0}</td><td>${cell(val(c, 'notices'))}</td><td>${cell(val(c, 'changes'))}</td><td>${cell(val(c, 'sameday'))}</td><td>${qChip(c.assessment.quality)}</td><td>${cell(val(c, 'queries'))}</td><td class="r num">${c.baseline.forms}</td></tr>`).join('');
  const rowsT = Object.values(o.team_blocks).map((t) => `<tr class="click" data-open="region:${esc(t.region)}"><td><b>${esc(title(t.region))}</b></td><td>${esc(t.people.map((p) => p.name.split(' ')[0] + ' (' + p.position + ')').join(', '))}</td><td class="chips">${t.rows.map((r) => chip(esc(SHORT_ROW[r.key] || r.label) + ': ' + esc(r.display), r.status || 'mute')).join(' ')}</td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Coordinators' own work</h3><div class="sub">What each RC and ARC did themselves, apart from supervising the team. Chips use the targets in each person's card.</div><div class="tbl"><table><thead><tr><th>Name</th><th>Region</th><th>Role</th><th class="r">Tested</th><th class="r">Sampling</th><th class="r">Led, done</th><th>Notices on time</th><th>Late changes</th><th>Same-day sends</th><th>Quality</th><th>Queries answered in 2 days</th><th class="r">Teacher forms</th></tr></thead><tbody>${rowsC}</tbody></table></div></div>
  <div class="card" style="margin-top:14px"><h3>Regional coordination teams</h3><div class="sub">What each RC and ARC did together for their region</div><div class="tbl"><table class="stk"><thead><tr><th>Region</th><th>Team</th><th>Status</th></tr></thead><tbody>${rowsT}</tbody></table></div></div>`;
}
function viewPeopleHQ() {
  return `${dataBanner()}<div class="pagehead"><div><h2>Coordinators and volunteers</h2><p>Click a name for the full card. Click a column to sort. Chips are colored against the normal range for each grade.</p></div></div>${coordinatorsBlock()}${submitBoard(S.ov.admins)}<div class="card" style="margin-top:14px">${peopleTable(S.ov.admins, true)}<div class="legend"><span><i style="background:var(--good)"></i>normal</span><span><i style="background:var(--c2)"></i>borderline</span><span><i style="background:var(--bad)"></i>outside the normal range</span><span>Normal test time: ${bandsText()}</span></div></div>`;
}
function viewTeam() {
  return `${dataBanner()}<div class="pagehead"><div><h2>My team</h2><p>Pace, test speed and quality for everyone in ${esc(title(S.who.region))}. Click a name for their card.</p></div></div>${submitBoard(S.ov.mine.admins)}<div class="card" style="margin-top:14px">${peopleTable(S.ov.mine.admins, false)}</div>`;
}

// ---------- Data explorer (schools) ----------
function schoolTable(rows, hq) {
  const t = (s) => s.g[1].av + s.g[2].av + s.g[3].av, tg = (s) => s.g[1].target + s.g[2].target + s.g[3].target;
  const cols = [
    { k: 'name', label: 'School', val: (s) => s.name, search: (s) => s.name + ' ' + s.id, html: (s) => `<b>${lk('school', s.id, s.name)}</b>` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (s) => s.region, search: (s) => s.region, html: (s) => lk('region', s.region, title(s.region)) }] : []),
    { k: 'lga', label: 'LGA', val: (s) => s.lga, search: (s) => s.lga + ' ' + (s.ward || ''), small: true, html: (s) => esc(title(s.lga)) },
    { k: 'type', label: 'Group', val: (s) => s.arm, small: true, html: (s) => chip(esc(armLabel(s)), s.arm === 'Treatment' ? 'teal' : 'mute') },
    { k: 'att', label: 'Attended 1/2/3', cls: 'r', small: true, val: (s) => s.g[1].att, html: (s) => `<span class="num">${s.g[1].att ?? '–'}/${s.g[2].att ?? '–'}/${s.g[3].att ?? '–'}</span>` },
    ...[1, 2, 3].map((g) => ({ k: 'g' + g, label: 'Gr ' + g, cls: 'r', small: true, val: (s) => pc(s.g[g].av, s.g[g].target), html: (s) => chip(`${s.g[g].av}/${s.g[g].target}`, s.g[g].done ? 'good' : s.g[g].av ? 'warn' : 'mute') })),
    { k: 'prog', label: 'Progress', val: (s) => pc(t(s), tg(s)), html: (s) => `<div style="min-width:90px">${bar(pc(t(s), tg(s)))}</div>` },
    { k: 'team', label: 'People · phones', cls: 'r', small: true, val: (s) => s.max_team, html: (s) => `<span class="num">${s.max_team || '–'} · ${s.max_devices || '–'}</span>` },
    { k: 'tf', label: 'Teacher forms', cls: 'r', small: true, val: (s) => s.teacher_forms, html: (s) => `<span class="num">${s.teacher_forms}</span>` },
    { k: 'visit', label: 'Visit', small: true, val: (s) => s.first || '', html: (s) => (s.first ? shortDate(s.first) + (s.last && s.last !== s.first ? ' – ' + shortDate(s.last) : '') : '–') },
    { k: 'status', label: 'Status', val: (s) => (s.done ? 2 : s.started ? 1 : 0), html: (s) => statusPill(s) },
  ];
  const filters = [
    ...(hq ? [{ k: 'region', label: 'Region', get: (s) => s.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) }] : [{ k: 'mine', label: 'Mine', get: (s) => ((s.admins || []).includes(S.who.name) ? 'mine' : 'other'), options: () => [['mine', 'Schools I worked in']] }]),
    { k: 'lga', label: 'LGA', get: (s) => s.lga, options: (r) => [...new Set(r.map((s) => s.lga))].sort().map((x) => [x, title(x)]) },
    { k: 'arm', label: 'Group', get: (s) => s.arm, options: () => [['Treatment', 'Treatment'], ['Control', 'Control'], ['Pilot', 'Pilot']] },
    { k: 'type', label: 'M&E', get: (s) => s.mne, options: () => [['M&E', 'M&E schools'], ['No-M&E', 'Without M&E']] },
    { k: 'status', label: 'Status', get: (s) => (s.done ? 'done' : s.started ? 'prog' : 'new'), options: () => [['done', 'Complete'], ['prog', 'In progress'], ['new', 'Not started']] },
  ];
  return dataTable(hq ? 'schools-hq' : 'schools', cols, rows, { filters, sort: 'name', dir: 1, open: (s) => 'school:' + s.id, placeholder: 'Search a school, ward or LGA', limit: 400 });
}
// ---- source tags: every table says which form it comes from and which phase ----
const SRC = {
  assess: { cls: 'src-assess', label: 'Assessments', form: 'Student test form' },
  pupils: { cls: 'src-assess', label: 'Pupil records', form: 'Student test form' },
  samp: { cls: 'src-samp', label: 'Sampling', form: 'Sampling form' },
  teach: { cls: 'src-teach', label: 'Teachers', form: 'Teacher form' },
  school: { cls: 'src-school', label: 'School baseline', form: 'School block of the teacher form' },
  linked: { cls: 'src-linked', label: 'Linked', form: 'Two or more sources joined on the school' },
};
function srcTag(kind, extra) {
  const s = SRC[kind]; const o = S.ov || {}; const T = S.tch?.sources;
  const phase = kind === 'teach' || kind === 'school' ? 'Baseline 2026' : kind === 'linked' ? 'Baseline 2026 + Endline ' + (o.year || '') : 'Endline ' + (o.year || '');
  const recs = (kind === 'teach' || kind === 'school') && T ? ` · ${fmt(T.teachers.records)} teacher records` : '';
  const upd = (kind === 'teach' || kind === 'school') ? T?.teachers.updated : o.as_of;
  return `<div class="srcbar"><span class="src ${s.cls}">${s.label}</span><span class="m">${esc(s.form)} · ${esc(phase)}${recs}${upd ? ' · updated ' + new Date(upd).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : ''}${extra ? ' · ' + extra : ''}</span></div>`;
}
const exTabs = () => [['assess', 'Assessments'], ['pupils', 'Pupil records'], ['samp', 'Sampling'], ['teach', 'Teachers'], ['school', 'School baseline'], ['linked', 'Linked']];
async function loadExplore(tab) {
  S.exTab = tab; S.exErr = null;
  render();
  const hq = S.who.role === 'hq';
  try {
    if ((tab === 'teach' || tab === 'school') && !S.tch) { S.tch = await api('/api/teachers'); render(); }
    if (tab === 'linked' && !S.linked) { S.linked = await api('/api/linked' + (S.year ? '?year=' + S.year : '')); if (!S.tch) S.tch = await api('/api/teachers'); render(); }
  } catch (e) { S.exErr = e.message; render(); }
}
function viewExplore() {
  const o = S.ov; if (!o || o.status === 'waiting') return waiting();
  const hq = S.who.role === 'hq';
  const tab = S.exTab || 'assess';
  const bar = `<div class="tabs2" id="extabs">${exTabs().map(([k, t]) => `<button class="${'x-' + k}" aria-selected="${k === tab}" data-ex="${k}"><i class="dot ${SRC[k].cls}"></i>${t}</button>`).join('')}</div>`;
  const rows = hq ? S.allSchools || [] : o.mine.schools;
  let body;
  if (hq && !S.allSchools && (tab === 'assess' || tab === 'samp')) body = '<div class="empty">Loading schools…</div>';
  else if (tab === 'assess') body = srcTag('assess') + `<div class="card">${schoolTable(rows, hq)}</div>`;
  else if (tab === 'pupils') body = srcTag('assess') + pupilsView();
  else if (tab === 'samp') body = srcTag('samp') + `<div class="card">${samplingTable(rows, hq)}</div>`;
  else if (tab === 'teach') body = S.exErr ? `<div class="banner bad">${esc(S.exErr)}</div>` : !S.tch ? '<div class="empty">Loading teacher data…</div>' : teachersView(hq);
  else if (tab === 'school') body = !S.tch ? '<div class="empty">Loading school baseline…</div>' : schoolBaselineView(hq);
  else body = !S.linked || !S.tch ? '<div class="empty">Linking the sources…</div>' : linkedView(hq);
  return `${dataBanner()}<div class="pagehead"><div><h2>Data explorer</h2><p>Four sources, kept apart, plus the links between them. The color tag on each table says where the numbers come from.</p></div></div>${bar}${body}`;
}

function samplingTable(rows, hq) {
  const cols = [
    { k: 'name', label: 'School', val: (s) => s.name, search: (s) => s.name + ' ' + s.id, html: (s) => `<b>${lk('school', s.id, s.name)}</b>` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (s) => s.region, search: (s) => s.region, html: (s) => lk('region', s.region, title(s.region)) }] : []),
    { k: 'lga', label: 'LGA', small: true, val: (s) => s.lga, search: (s) => s.lga, html: (s) => esc(title(s.lga)) },
    ...[1, 2, 3].map((g) => ({ k: 'a' + g, label: 'Present Gr ' + g, cls: 'r', val: (s) => s.g[g].att, html: (s) => `<span class="num">${s.g[g].att ?? '–'}</span>` })),
    ...[1, 2, 3].map((g) => ({ k: 't' + g, label: 'Tested vs sample Gr ' + g, cls: 'r', small: g > 1, val: (s) => pc(s.g[g].av, s.g[g].target), html: (s) => (s.g[g].att == null && s.g[g].n ? chip('no sampling', 'bad') : chip(`${s.g[g].av}/${s.g[g].target}`, s.g[g].done ? 'good' : s.g[g].av ? 'warn' : 'mute')) })),
    { k: 'sampled', label: 'Sampled', val: (s) => (s.g[1].att != null) + (s.g[2].att != null) + (s.g[3].att != null), html: (s) => { const n = (s.g[1].att != null) + (s.g[2].att != null) + (s.g[3].att != null); return chip(n + ' of 3', n === 3 ? 'good' : n ? 'warn' : 'mute'); } },
  ];
  const filters = [
    ...(hq ? [{ k: 'region', label: 'Region', get: (s) => s.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) }] : [{ k: 'mine', label: 'Mine', get: (s) => ((s.admins || []).includes(S.who.name) ? 'mine' : 'other'), options: () => [['mine', 'Schools I worked in']] }]),
    { k: 'smp', label: 'Sampling', get: (s) => ((s.g[1].att != null) + (s.g[2].att != null) + (s.g[3].att != null)) === 3 ? 'all' : ((s.g[1].att != null) + (s.g[2].att != null) + (s.g[3].att != null)) ? 'part' : 'none', options: () => [['all', 'All 3 grades'], ['part', 'Some grades'], ['none', 'Not sampled']] },
  ];
  return dataTable(hq ? 'samp-hq' : 'samp', cols, rows, { filters, sort: 'name', dir: 1, open: (s) => 'school:' + s.id, placeholder: 'Search a school', limit: 400 });
}

const pctOf = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '–');
function teachersView(hq) {
  const T = S.tch, R = T.regions;
  const sum = (k) => R.reduce((a, r) => a + (r[k] || 0), 0);
  const withF = sum('with_forms'), exp = sum('expected');
  const gap = (r, g, d) => r.gaps[d + g];
  const regRows = R.map((r) => `<tr class="click" data-open="region:${esc(r.region)}"><td><b>${esc(title(r.region))}</b></td><td class="r num">${r.with_forms}/${r.expected}</td><td class="r num">${fmt(r.teachers)}</td><td class="r num">${r.head}</td><td class="r num">${r.subj}</td><td class="r num">${pctOf(r.female, r.male + r.female)}</td><td class="r num">${pctOf(r.smart, r.teachers)}</td><td class="r num">${r.replaced}</td><td class="r">${chip(r.gaps.r1 + r.gaps.a1 + r.gaps.r2 + r.gaps.a2 + r.gaps.r3 + r.gaps.a3, (r.gaps.r1 + r.gaps.a1 + r.gaps.r2 + r.gaps.a2 + r.gaps.r3 + r.gaps.a3) ? 'warn' : 'good')}</td></tr>`).join('');
  const cols = [
    { k: 'name', label: 'School', val: (s) => s.name, search: (s) => s.name + ' ' + s.id, html: (s) => `<b>${lk('school', s.id, s.name)}</b>` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (s) => s.region, search: (s) => s.region, html: (s) => lk('region', s.region, title(s.region)) }] : []),
    { k: 'n', label: 'Teachers', cls: 'r', val: (s) => s.t?.n ?? -1, html: (s) => (s.t ? `<span class="num">${s.t.n}</span>` : chip('no form', 'bad')) },
    { k: 'head', label: 'Head / Subject', cls: 'r', small: true, val: (s) => s.t?.head ?? -1, html: (s) => (s.t ? `<span class="num">${s.t.head} / ${s.t.subj}</span>` : '–') },
    { k: 'sex', label: 'Women', cls: 'r', small: true, val: (s) => (s.t ? s.t.female / Math.max(1, s.t.male + s.t.female) : -1), html: (s) => (s.t ? pctOf(s.t.female, s.t.male + s.t.female) : '–') },
    ...[1, 2, 3].flatMap((g) => [['r', 'Read'], ['a', 'Math']].map(([d, l]) => ({ k: `g${g}${d}`, label: `Gr ${g} ${l}`, cls: 'r', small: g > 1 || d === 'a', val: (s) => s.t?.teach[g][d] ?? -1, html: (s) => (s.t ? chip(s.t.teach[g][d], s.t.teach[g][d] ? 'good' : 'bad') : '–') }))),
    { k: 'smart', label: 'Smartphone', cls: 'r', small: true, val: (s) => (s.t ? s.t.smart / Math.max(1, s.t.n) : -1), html: (s) => (s.t ? pctOf(s.t.smart, s.t.n) : '–') },
    { k: 'rep', label: 'Replaced', cls: 'r', small: true, val: (s) => s.t?.replaced ?? -1, html: (s) => (s.t ? `<span class="num">${s.t.replaced}</span>` : '–') },
  ];
  const filters = [
    ...(hq ? [{ k: 'region', label: 'Region', get: (s) => s.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) }] : []),
    { k: 'has', label: 'Teacher form', get: (s) => (s.t ? 'yes' : 'no'), options: () => [['yes', 'Has teacher forms'], ['no', 'No teacher form yet']] },
    { k: 'gap', label: 'Coverage', get: (s) => (s.t && [1, 2, 3].every((g) => s.t.teach[g].r && s.t.teach[g].a) ? 'full' : s.t ? 'gap' : 'none'), options: () => [['full', 'Every grade and subject covered'], ['gap', 'A grade or subject has no teacher'], ['none', 'No form']] },
  ];
  return `${srcTag('teach')}
  <div class="grid kpis">${kpi('Schools with teacher forms', `${withF}<small> / ${exp}</small>`, 'treatment and pilot schools')}${kpi('Teacher records', fmt(sum('teachers')), sum('head') + ' head · ' + sum('subj') + ' subject teachers')}${kpi('Women', pctOf(sum('female'), sum('male') + sum('female')), 'of teachers with a recorded gender')}${kpi('Own a smartphone', pctOf(sum('smart'), sum('teachers')))}${kpi('Replacement teachers', fmt(sum('replaced')), 'recorded in place of the listed teacher')}</div>
  <div class="card" style="margin-top:14px"><h3>By region</h3><div class="sub">"Gaps" counts school, grade and subject combinations with no teacher recorded (reading or arithmetic, grades 1 to 3).</div><div class="tbl"><table><thead><tr><th>Region</th><th class="r">Schools</th><th class="r">Teachers</th><th class="r">Head</th><th class="r">Subject</th><th class="r">Women</th><th class="r">Smartphone</th><th class="r">Replaced</th><th class="r">Gaps</th></tr></thead><tbody>${regRows}</tbody></table></div></div>
  <div class="card" style="margin-top:14px"><h3>By school</h3><div class="sub">Teachers recorded as teaching reading (Read) and arithmetic (Math) in each grade. Red means nobody is recorded. Names, phone numbers and bank details are never brought into the dashboard.</div>${dataTable(hq ? 'tch-hq' : 'tch', cols, T.schools, { filters, sort: 'name', dir: 1, open: (s) => 'school:' + s.id, placeholder: 'Search a school', limit: 400 })}</div>`;
}

function schoolBaselineView(hq) {
  const T = S.tch, R = T.regions;
  const E = (g, k) => R.reduce((a, r) => a + (r.enrol[g][k] || 0), 0);
  const w = (c) => R.reduce((a, r) => a + (r.weo[c] || 0), 0);
  const wTot = w(1) + w(2) + w(3);
  const regRows = R.map((r) => `<tr class="click" data-open="region:${esc(r.region)}"><td><b>${esc(title(r.region))}</b></td>${[1, 2, 3].map((g) => `<td class="r num">${fmt(r.enrol[g][2])}</td>`).join('')}<td class="r num">${pctOf(r.enrol[1][0] + r.enrol[2][0] + r.enrol[3][0], r.enrol[1][2] + r.enrol[2][2] + r.enrol[3][2])}</td><td class="r num">${r.nsch_nt ? (r.nt / r.nsch_nt).toFixed(1) : '–'}</td><td class="r num">${r.nsch_nt ? (r.nkf / r.nsch_nt).toFixed(1) : '–'}</td><td class="r num">${pctOf(r.weo[1] || 0, (r.weo[1] || 0) + (r.weo[2] || 0) + (r.weo[3] || 0))}</td></tr>`).join('');
  const cols = [
    { k: 'name', label: 'School', val: (s) => s.name, search: (s) => s.name + ' ' + s.id, html: (s) => `<b>${lk('school', s.id, s.name)}</b>` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (s) => s.region, search: (s) => s.region, html: (s) => lk('region', s.region, title(s.region)) }] : []),
    { k: 'lga', label: 'LGA', small: true, val: (s) => s.lga, search: (s) => s.lga, html: (s) => esc(title(s.lga)) },
    ...[1, 2, 3].map((g) => ({ k: 'e' + g, label: 'Enrolled Gr ' + g, cls: 'r', small: g > 1, val: (s) => s.t?.enrol?.[g]?.[2] ?? -1, html: (s) => (s.t?.enrol?.[g] ? `<span class="num">${s.t.enrol[g][2]}</span> <span class="m">(${s.t.enrol[g][0]}G/${s.t.enrol[g][1]}B)</span>` : '–') })),
    { k: 'nt', label: 'Teachers', cls: 'r', small: true, val: (s) => s.t?.nt ?? -1, html: (s) => `<span class="num">${s.t?.nt ?? '–'}</span>` },
    { k: 'nkf', label: 'KiuFunza teachers', cls: 'r', small: true, val: (s) => s.t?.nkf ?? -1, html: (s) => `<span class="num">${s.t?.nkf ?? '–'}</span>` },
    { k: 'weo', label: 'Ward officer', small: true, val: (s) => s.t?.weo || '', html: (s) => (s.t?.weo === '1' ? chip('took part', 'good') : s.t?.weo === '3' ? chip('representative', 'warn') : s.t?.weo === '2' ? chip('did not', 'bad') : chip('–', 'mute')) },
  ];
  const filters = [
    ...(hq ? [{ k: 'region', label: 'Region', get: (s) => s.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) }] : []),
    { k: 'weo', label: 'Ward officer', get: (s) => s.t?.weo || '', options: () => [['1', 'Took part'], ['3', 'Sent a representative'], ['2', 'Did not take part']] },
  ];
  return `${srcTag('school')}
  <div class="grid kpis">${kpi('Pupils enrolled, Grade 1', fmt(E(1, 2)), fmt(E(1, 0)) + ' girls · ' + fmt(E(1, 1)) + ' boys')}${kpi('Grade 2', fmt(E(2, 2)), fmt(E(2, 0)) + ' girls · ' + fmt(E(2, 1)) + ' boys')}${kpi('Grade 3', fmt(E(3, 2)), fmt(E(3, 0)) + ' girls · ' + fmt(E(3, 1)) + ' boys')}${kpi('Ward officer took part', pctOf(w(1), wTot), pctOf(w(3), wTot) + ' sent a representative')}</div>
  <div class="card" style="margin-top:14px"><h3>By region</h3><div class="sub">Enrollment in grades 1 to 3 as counted at the baseline visit. Teachers are the average per school.</div><div class="tbl"><table><thead><tr><th>Region</th><th class="r">Gr 1</th><th class="r">Gr 2</th><th class="r">Gr 3</th><th class="r">Girls</th><th class="r">Teachers</th><th class="r">KiuFunza</th><th class="r">Ward officer</th></tr></thead><tbody>${regRows}</tbody></table></div></div>
  <div class="card" style="margin-top:14px"><h3>By school</h3><div class="sub">G = girls, B = boys.</div>${dataTable(hq ? 'sb-hq' : 'sb', cols, T.schools.filter((s) => s.t), { filters, sort: 'name', dir: 1, open: (s) => 'school:' + s.id, placeholder: 'Search a school', limit: 400 })}</div>`;
}

function linkedView(hq) {
  const L = S.linked, T = S.tch;
  const covRows = L.coverage.map((c) => `<tr class="click" data-open="region:${esc(c.region)}"><td><b>${esc(title(c.region))}</b></td><td class="r num">${c.with_teacher}/${c.expected_teacher}</td><td class="r num">${c.assessed}</td><td class="r">${chip(c.assessed_no_teacher, c.assessed_no_teacher ? 'warn' : 'good')}</td><td class="r">${chip(c.teacher_not_assessed, 'mute')}</td></tr>`).join('');
  const attCols = [
    { k: 'name', label: 'School', val: (a) => a.name, search: (a) => a.name, html: (a) => `<b>${lk('school', a.school, a.name)}</b>` },
    ...(hq ? [{ k: 'region', label: 'Region', val: (a) => a.region, search: (a) => a.region, html: (a) => lk('region', a.region, title(a.region)) }] : []),
    { k: 'grade', label: 'Grade', cls: 'r', val: (a) => a.grade, html: (a) => a.grade },
    { k: 'enrolled', label: 'Enrolled (baseline)', cls: 'r', val: (a) => a.enrolled, html: (a) => `<span class="num">${a.enrolled}</span>` },
    { k: 'attended', label: 'Present on test day', cls: 'r', val: (a) => a.attended, html: (a) => `<span class="num">${a.attended}</span>` },
    { k: 'rate', label: 'Attendance', cls: 'r', val: (a) => a.rate, html: (a) => chip(a.rate + '%', a.rate > 100 ? 'bad' : a.rate < 30 ? 'bad' : a.rate < 55 ? 'warn' : 'good') },
  ];
  const attFilters = [{ k: 'band', label: 'Attendance', get: (a) => (a.rate > 100 ? 'over' : a.rate < 30 ? 'low' : a.rate < 55 ? 'mid' : 'ok'), options: () => [['over', 'Above 100% (check the numbers)'], ['low', 'Below 30%'], ['mid', '30 to 54%'], ['ok', '55% and above']] }];
  const resCols = [
    { k: 'name', label: 'School', val: (a) => a.name, search: (a) => a.name, html: (a) => `<b>${lk('school', a.school, a.name)}</b>` },
    { k: 'region', label: 'Region', val: (a) => a.region, search: (a) => a.region, html: (a) => lk('region', a.region, title(a.region)) },
    { k: 'grade', label: 'Grade', cls: 'r', val: (a) => a.grade, html: (a) => a.grade },
    { k: 'subject', label: 'Subject', val: (a) => a.subject, html: (a) => esc(a.subject) },
    { k: 'teachers', label: 'Teachers recorded', cls: 'r', val: (a) => a.teachers ?? -1, html: (a) => (a.teachers == null ? chip('no form', 'mute') : chip(a.teachers, a.teachers ? 'good' : 'bad')) },
    { k: 'tested', label: 'Pupils tested', cls: 'r', val: (a) => a.tested, html: (a) => `<span class="num">${a.tested}</span>` },
    { k: 'pass', label: 'Skills passed', cls: 'r', val: (a) => a.pass_rate ?? -1, html: (a) => (a.pass_rate == null ? '–' : chip(a.pass_rate + '%', a.pass_rate >= 60 ? 'good' : a.pass_rate >= 35 ? 'warn' : 'bad')) },
  ];
  const resFilters = [
    { k: 'region', label: 'Region', get: (a) => a.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) },
    { k: 'grade', label: 'Grade', get: (a) => String(a.grade), options: () => [['1', 'Grade 1'], ['2', 'Grade 2'], ['3', 'Grade 3']] },
    { k: 'subject', label: 'Subject', get: (a) => a.subject, options: () => [['Reading', 'Reading'], ['Arithmetic', 'Arithmetic']] },
    { k: 'tz', label: 'Teacher', get: (a) => (a.teachers === 0 ? 'none' : 'some'), options: () => [['none', 'No teacher recorded'], ['some', 'Has teacher(s)']] },
  ];
  return `${srcTag('linked')}
  <div class="card"><h3>1. Coverage: teacher forms and assessments</h3><div class="sub">Joined on the school code. "Assessed without teacher form" means tests exist but the school has no teacher record, which matters when teachers are paid on results.</div><div class="tbl"><table><thead><tr><th>Region</th><th class="r">Teacher forms</th><th class="r">Schools assessed</th><th class="r">Assessed, no teacher form</th><th class="r">Teacher form, not yet assessed</th></tr></thead><tbody>${covRows}</tbody></table></div></div>
  <div class="card" style="margin-top:14px"><h3>2. Pupils enrolled at baseline against pupils present on test day</h3><div class="sub">Enrollment from the baseline visit, attendance from the sampling form. Above 100% or very low rates are worth a second look.</div>${dataTable(hq ? 'att-hq' : 'att', attCols, L.attendance, { filters: attFilters, sort: 'rate', dir: -1, placeholder: 'Search a school', limit: 300 })}</div>
  ${hq && L.results ? `<div class="card" style="margin-top:14px;border-left:4px solid var(--terra)"><h3>3. Results by grade and subject, with the teachers recorded <span class="chip c-gold">HQ only</span></h3><div class="sub">Share of skills passed by the pupils tested, next to how many teachers are recorded for that grade and subject. This view is for HQ only. It shows where results and staffing line up or do not. It is not a payment calculation: payments will be added once the payment rules are set up here.</div>${dataTable('res-hq', resCols, L.results, { filters: resFilters, sort: 'pass', dir: 1, placeholder: 'Search a school', limit: 300 })}</div>` : '<div class="note" style="margin-top:14px">Results by grade and subject are shown to HQ only.</div>'}`;
}

// ---------- Queries (all) ----------
function infoBlock(school) {
  const items = (S.info || []).filter((x) => !school || x.school === school); if (!items.length) return '';
  return `<details class="fd" style="margin:10px 0"><summary>For information, no action needed (${items.length})</summary><div class="m" style="margin:6px 0">Helpers, grade differences and planned people with no records. The tests stay credited to whoever sent them.</div>${items.map((x) => `<div class="hrow">${lk('school', x.school, schoolNameOf(x.school))} · ${shortDate(x.date)} · ${esc(x.text)}</div>`).join('')}</details>`;
}
function cvBriefEnsure() { if (!S.who || !['hq', 'rc', 'arc'].includes(S.who.role) || S.viewAs) return; if (S.cvBrAt && Date.now() - S.cvBrAt < 300e3) return; S.cvBrAt = Date.now(); api('/api/cover?brief=1').then((d) => { S.cvBr = d; render(); }).catch(() => { /* try again later */ }); }
function cvBrief() { return ''; /* the banner on every page replaces the old line */ }
function viewAllQueries() {
  const hq = S.who.role === 'hq';
  const all = flagsAll();
  const F = (S.qf ||= (() => { try { return { q: '', type: '', sev: '', region: '', st: 'open', ...JSON.parse(store.get(memKey('qf')) || '{}'), q: '' }; } catch { return { q: '', type: '', sev: '', region: '', st: 'open' }; } })());
  const needsMe = (f) => { const a = qAbility(f); return a.respond || a.review; }; const inReview = (f) => ['team', 'hq1', 'final'].includes(wfOf(f).stage);
  const list = all.filter((f) => (F.st === 'all' || (F.st === 'resolved' ? !isOpen(f) : F.st === 'mine' ? isOpen(f) && needsMe(f) : F.st === 'review' ? isOpen(f) && inReview(f) : isOpen(f))) && (!F.type || f.type === F.type) && (!F.sev || f.sev === F.sev) && (!F.region || f.region === F.region) && (!F.q || [f.school_name, f.school, f.admin, f.lga, f.ward, f.text].join(' ').toLowerCase().includes(F.q.toLowerCase())));
  const types = [...new Set(all.map((f) => f.type))];
  const sel = (key, label, opts) => `<select data-qf="${key}" aria-label="${label}"><option value="">${label}: all</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${F[key] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  return `${dataBanner()}${infoBlock()}${cvBrief()}<div class="pagehead"><div><h2>Queries</h2><p>Automatic checks on submitted tests. Open a query for the exact region, school, pupils and times so the person involved can find the records.</p></div></div><div class="card"><div class="toolbar"><input data-qf="q" type="search" placeholder="Search school, person, LGA" value="${esc(F.q)}">${sel('type', 'Check', types.map((t) => [t, FLAG_LABEL[t] || t]))}${sel('sev', 'Severity', [['bad', 'Serious'], ['warn', 'Review']])}${hq ? sel('region', 'Region', S.cfg.regions.map((r) => [r, title(r)])) : ''}<select data-qf="st"><option value="open" ${F.st === 'open' ? 'selected' : ''}>Open</option><option value="mine" ${F.st === 'mine' ? 'selected' : ''}>I review or respond</option><option value="review" ${F.st === 'review' ? 'selected' : ''}>In review</option><option value="resolved" ${F.st === 'resolved' ? 'selected' : ''}>Approved and closed</option><option value="all" ${F.st === 'all' ? 'selected' : ''}>All</option></select><span class="count">${list.length} shown</span></div>${flagListFull(list, (window.innerWidth <= 640 ? 12 : 60) + (S.qMore || 0))}</div>`;
}
function flagListFull(list, limit) {
  const open = list.filter(() => true);
  if (!open.length) return '<div class="empty">No queries match.</div>';
  return flagList(open.map((f) => ({ ...f, q: f.q && f.q.status === 'resolved' ? { ...f.q, status: 'open' } : f.q })), { limit, more: true });
}

// ---------- Phones: what each phone did during the day ----------
const SCHOOL_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)', 'var(--c8)']; // one set for light and one for dark, each readable on its own cards
async function loadPhones() {
  S.phErr = null;
  try { S.ph = await api(`/api/phones?x=1${S.phDate ? '&date=' + S.phDate : ''}${S.phRegion ? '&region=' + S.phRegion : ''}${S.year ? '&year=' + S.year : ''}`); if (S.ph.date) S.phDate = S.ph.date; } catch (e) { S.phErr = e.message; }
}
function timelineChart(P) {
  const ev = P.events; if (!ev.length) return '<div class="empty">No phone activity in this view.</div>';
  const rows = [...new Set(ev.map((e) => e.c))].sort((x, y) => Math.min(...ev.filter((e) => e.c === x).map((e) => e.s)) - Math.min(...ev.filter((e) => e.c === y).map((e) => e.s)));
  const t0 = Math.floor((Math.min(...ev.map((e) => e.s)) - 900) / 1800) * 1800, t1 = Math.ceil((Math.max(...ev.map((e) => e.e)) + 900) / 1800) * 1800;
  const W = 1000, LX = 150, RH = 26, H = rows.length * RH + 36, X = (t) => LX + ((t - t0) / (t1 - t0)) * (W - LX - 10);
  const schools = [...new Set(ev.map((e) => e.sc))]; const col = (sc) => SCHOOL_COLORS[schools.indexOf(sc) % SCHOOL_COLORS.length];
  const gcol = { 1: 'var(--c1)', 2: 'var(--c2)', 3: 'var(--c3)' };
  const hm = (t) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
  let g = '';
  for (let t = t0; t <= t1; t += 1800) g += `<line class="gl" x1="${X(t)}" x2="${X(t)}" y1="14" y2="${H - 18}"/><text x="${X(t)}" y="${H - 4}" text-anchor="middle">${hm(t)}</text>`;
  rows.forEach((c, i) => {
    const list = ev.filter((e) => e.c === c).sort((a, b) => a.s - b.s); const y = 18 + i * RH;
    const names = [...new Set(list.map((e) => e.w))].map((n) => (n || '').split(' ')[0]).join(', ');
    g += `<text x="4" y="${y + 13}" style="font-weight:700">${esc(c)}</text><text x="4" y="${y + 24}" style="font-size:9px">${esc(names.slice(0, 22))}</text>`;
    list.forEach((e, k) => {
      const sch = (SCHOOL_BY_ID_UI[e.sc] || e.sc);
      g += `<rect x="${X(e.s)}" y="${y + 3}" width="${Math.max(2, X(e.e) - X(e.s))}" height="${RH - 8}" rx="2" fill="${gcol[e.g] || 'var(--teal)'}" fill-opacity=".78" stroke="${col(e.sc)}" stroke-width="2.5" ${e.k === 's' ? 'stroke-dasharray="3 2"' : ''}><title>${hm(e.s)}-${hm(e.e)} · Grade ${e.g} · ${esc(sch)} · ${esc(e.w)} · ${e.k === 's' ? 'sampling' : 'test'}</title></rect>`;
      const nx = list[k + 1];
      if (nx && nx.sc !== e.sc && nx.s - e.e < 1800) g += `<line x1="${X(e.e)}" x2="${X(nx.s)}" y1="${y + RH / 2}" y2="${y + RH / 2}" stroke="var(--bad)" stroke-width="2.5"/><text x="${(X(e.e) + X(nx.s)) / 2}" y="${y + 2}" text-anchor="middle" style="fill:var(--bad);font-size:9px;font-weight:700">${Math.max(0, Math.round((nx.s - e.e) / 60))} min</text>`;
    });
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Phone timeline">${g}</svg>
  <div class="legend"><span><i style="background:var(--c1)"></i>Grade 1</span><span><i style="background:var(--c2)"></i>Grade 2</span><span><i style="background:var(--c3)"></i>Grade 3</span><span>Border color = school: ${schools.map((sc) => `<i style="background:${col(sc)};display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 4px 0 8px"></i>${esc(SCHOOL_BY_ID_UI[sc] || sc)}`).join('')}</span><span>Dashed = sampling form</span><span style="color:var(--bad)"><b>Red line</b> = same phone at a different school within 30 minutes</span></div>`;
}
const SCHOOL_BY_ID_UI = new Proxy({}, { get: (_, id) => (S.ph?.schools || []).find((s) => s.id === id)?.name || schoolNameOf(String(id)) });
function viewPhones() {
  if (S.phErr) return `<div class="banner bad">${esc(S.phErr)}</div>`;
  const P = S.ph; if (!P) return '<div class="empty">Loading phone activity…</div>';
  if (P.status === 'none') return `<div class="pagehead"><div><h2>Phones</h2><p>${esc(P.note)}</p></div></div>`;
  const hq = S.who.role === 'hq';
  const dev = P.flags;
  const sel = `<div class="sel"><select id="phDate" aria-label="Day">${P.dates.slice().reverse().map((d) => `<option value="${d}" ${d === P.date ? 'selected' : ''}>${dayName(d)}</option>`).join('')}</select>${hq ? `<select id="phRegion" aria-label="Region"><option value="">All regions</option>${S.cfg.regions.map((r) => `<option value="${r}" ${r === (S.phRegion || '') ? 'selected' : ''}>${title(r)}</option>`).join('')}</select>` : `<span class="pill mute">${esc(title(S.who.region))}</span>`}</div>`;
  const maxPer = Math.max(0, ...P.schools.map((s) => s.phones));
  const prows = P.phones.slice().sort((a, b) => a.first - b.first).map((p) => { const hm = (t) => `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`; const nflags = dev.filter((f) => (f.text || '').includes(p.c)).length; return `<tr class="click" data-open="phone:${esc(p.c)}"><td class="num"><b>${esc(p.c)}</b>${p.names.includes(S.who.name) ? ' ' + chip('You', 'gold') : ''}</td><td>${p.names.map((n) => lk('person', n, n)).join(', ') || '–'}</td><td>${p.schools.map((s) => lk('school', s.id, s.name)).join(', ')}</td><td class="r num">${p.n}</td><td class="num">${hm(p.first)}–${hm(p.last)}</td><td class="r">${nflags ? chip(nflags + ' flag' + (nflags > 1 ? 's' : ''), 'warn') : chip('clear', 'good')}</td></tr>`; }).join('');
  return `<div class="pagehead"><div><h2>Phones</h2><p>What each phone did on the day. Shown to the whole team so the work is open and fair. A flag means "look at this", not "this is wrong". Open <b>What does this mean?</b> under any check for a plain explanation.</p></div>${sel}</div>
  <div class="grid kpis">${kpi('Phones active', P.phones.length)}${kpi('Schools with tests', P.schools.length, 'on this day')}${kpi('Most phones at one school', maxPer)}${kpi('Phone checks to look at', dev.length, dev.filter((f) => f.sev === 'bad').length + ' serious')}</div>
  <div class="card" style="margin-top:14px"><h3>Timeline</h3><div class="sub">One row per phone. Each bar is a test or sampling record. A phone should do one thing at a time, in one school, and one person normally uses one phone.</div>${window.innerWidth <= 640 ? '<div class="empty">The timeline needs a wider screen. The list at the bottom shows each phone.</div>' : timelineChart(P)}</div>
  <div class="card" style="margin-top:14px"><h3>Checks on phone behavior</h3><div class="sub">We look at phones because each phone should belong to one person, test one pupil at a time, and stay with its team. These checks never mean someone did wrong; they ask for a short explanation so the data can be trusted. Looking for: tests overlapping on one phone, a phone at two schools within 30 minutes, a phone jumping back and forth between grades, names changing on one phone, one person on several phones, fewer phones than people.</div>${dev.length ? flagList(dev, { limit: 30 }) : '<div class="empty">Nothing to look at for this day.</div>'}</div>
  <div class="card" style="margin-top:14px"><h3>Phones and people</h3><div class="tbl"><table><thead><tr><th>Phone</th><th>Names used</th><th>Schools</th><th class="r">Records</th><th>Active</th><th class="r">Checks</th></tr></thead><tbody>${prows}</tbody></table></div></div>`;
}


// ---------- Practice: training schools, open to everyone, never counted in the real numbers ----------
async function loadPractice() {
  S.prErr = null;
  try {
    S.pr = await api('/api/practice');
    S.prPh = null;
    if (S.pr.status === 'ok') { try { S.prPh = await api('/api/phones?year=practice' + (S.prDate ? '&date=' + S.prDate : '')); if (S.prPh.date) S.prDate = S.prPh.date; } catch {} }
  } catch (e) { S.prErr = e.message; }
}
function viewPractice() {
  if (S.prErr) return `<div class="banner bad">${esc(S.prErr)}</div>`;
  const P = S.pr; if (!P) return '<div class="empty">Loading…</div>';
  const banner = '<div class="banner warn"><b>PRACTICE AREA.</b> Everything here comes from the TRAINING region (TRAINING SCHOOL 1, 2 and 3). It is for role-play, training and testing the forms. It never counts in the real progress, forecasts, alerts or emails, and the calendar check is off for these schools. Anyone can use it, from any region.</div>';
  const head = `<div class="pagehead"><div><h2>Practice</h2><p>Submit a test or a sampling record for a TRAINING school and see it here within a few minutes.</p></div>${S.who.role === 'hq' ? '<button class="btn ghost" data-act="practiceClear">Clear practice data</button>' : ''}</div>`;
  if (P.status !== 'ok') return `${banner}${head}<div class="card"><div class="empty">${esc(P.note || 'No practice records yet.')}</div><div class="sub" style="margin-top:8px">${P.schools.map((x) => esc(x.name) + ' (' + esc(x.id) + ')').join(' · ')}</div></div>`;
  const gcell = (x, f) => [1, 2, 3].map((g) => { const v = x.g?.[g]?.[f]; return `<span class="num">${v == null ? '–' : v}</span>`; }).join(' · ');
  const srows = P.schools.map((x) => { const pd = x.people ? Math.max(0, ...Object.values(x.people).map((p) => p[1])) : 0; const nn = x.people ? Math.max(0, ...Object.values(x.people).map((p) => p[0])) : 0; return `<tr class="click" data-open="school:${esc(x.id)}"><td><b>${esc(x.name)}</b><div class="sub">${esc(x.id)}</div></td><td>${gcell(x, 'att')}</td><td>${[1, 2, 3].map((g) => { const G = x.g?.[g]; return `<span class="num">${G ? G.av : 0}${G && G.target ? '/' + G.target : ''}</span>`; }).join(' · ')}</td><td class="r num">${nn || '–'} · ${pd || '–'}</td></tr>`; }).join('');
  const nSamp = P.schools.reduce((a, x) => a + [1, 2, 3].filter((g) => x.g?.[g]?.att != null).length, 0);
  const ppl = (P.people || []).length ? `<div class="card" style="margin-top:14px"><h3>Everyone who took part, by name</h3><div class="sub">Test admins and whoever filled in a sampling form, with what each did and the phones they used. This is what each person looks like on the real dashboard.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Name</th><th>Role</th><th class="r">Tested Gr 1 · 2 · 3</th><th class="r">Pupils</th><th>Sampling</th><th>Phones</th></tr></thead><tbody>${P.people.map((x) => `<tr class="click" ${x.position ? `data-open="person:${esc(x.name)}"` : ''}><td><b>${esc(x.name)}</b></td><td>${x.position ? esc(x.position) + (x.region ? ' · ' + esc(title(x.region)) : '') : '<span class="pill mute">not in the roster</span>'}</td><td class="r num">${x.tests[1]} · ${x.tests[2]} · ${x.tests[3]}</td><td class="r num">${x.tested}</td><td style="white-space:normal">${(x.sampling || []).length ? x.sampling.map(esc).join('<br>') : '–'}</td><td class="num">${(x.phones || []).map(esc).join(', ') || '–'}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const ph = S.prPh && S.prPh.events ? `<div class="card" style="margin-top:14px"><h3>Phones in practice</h3><div class="sub">One row per phone, each bar a record, so people can see how their own phone shows up on the dashboard.</div>${window.innerWidth <= 640 ? '<div class="empty">The timeline needs a wider screen.</div>' : timelineChart(S.prPh)}</div>` : '';
  return `${banner}${head}<div class="grid kpis">${kpi('Sampling forms', fmt(nSamp), 'class lists drawn')}${kpi('Test records', fmt(P.records))}${kpi('Pupils tested', fmt(P.tested))}${kpi('Phones', P.devices || 0)}${kpi('Checks raised', (P.flags || []).length)}</div>
  <div class="card" style="margin-top:14px"><h3>Training schools</h3><div class="tbl"><table><thead><tr><th>School</th><th>Present (sampling) Gr 1 · 2 · 3</th><th>Tested Gr 1 · 2 · 3</th><th class="r">People · phones</th></tr></thead><tbody>${srows}</tbody></table></div></div>
  <div class="card" style="margin-top:14px"><h3>Checks raised on practice records</h3><div class="sub">Open one to see what a real query looks like, and reply to it to practice the process.</div>${flagList(P.flags || [], { limit: 30 })}</div>${ppl}${ph}`;
}


// ---------- Reports: build from live numbers, edit, download ----------
const REP_PARAMS = { period: ['from', 'to'] };
async function openReports() {
  try {
    const [t, l] = await Promise.all([api('/api/reports/templates'), api('/api/reports')]);
    const keep = S.rep || {}; S.rep = { ...keep, templates: t.templates, scope: t.scope, saved: l.reports, formats: keep.formats || { xlsx: true, docx: false, pdf: false, csv: false }, msg: keep.msg || '' };
  } catch (e) { S.rep = { error: e.message }; }
  render();
}
const repCanSave = () => !(S.who.role === 'hq' && hqLevel() === 'viewer');
function repSync() { // read what is typed on the screen into the state, before anything re-renders
  const g = (id) => document.getElementById(id); const R = S.rep; if (!R || !R.edit || !g('repTitle')) return;
  R.edit.title = g('repTitle').value; R.edit.headline = g('repHead').value; R.edit.notes = g('repNotes').value;
  const P = R.params || {}; for (const k of ['region', 'from', 'to', 'date']) { const el = g('rp_' + k); if (el) P[k] = el.value; }
}
async function repPick(id) {
  const R = S.rep; const t = R.templates.find((x) => x.id === id); if (!t) return;
  R.tpl = t; R.id = null; R.frozen = false; R.params = { region: R.scope || '' }; R.edit = { title: t.title, headline: '', notes: '', hidden: [], filter: '', sort: null }; R.msg = '';
  await repBuild();
}
async function repBuild() {
  const R = S.rep; R.busy = true; render();
  try { R.built = await api('/api/reports/preview', { method: 'POST', body: { template: R.tpl.id, params: R.params } }); R.frozen = false; if (!R.id) R.edit.title = R.tpl.title + (R.params.region ? ' · ' + title(R.params.region) : '') + (R.built.params?.date ? ' · ' + R.built.params.date : ''); } catch (e) { R.msg = e.message; }
  R.busy = false; render();
}
async function repOpenSaved(id) {
  const R = S.rep; try { const it = await api('/api/reports/item?id=' + encodeURIComponent(id)); R.tpl = R.templates.find((x) => x.id === it.template) || { id: it.template, title: it.title, desc: '', params: [] }; R.id = it.id; R.frozen = true; R.params = it.params || {}; R.built = { columns: it.snapshot.columns, rows: it.snapshot.rows, kpis: it.snapshot.kpis, generated_at: it.snapshot.generated_at, data_as_of: it.snapshot.data_as_of, params: it.params }; const hidden = it.columns ? it.snapshot.columns.map((c) => c.k).filter((k) => !it.columns.includes(k)) : []; R.edit = { title: it.title, headline: it.headline || '', notes: it.notes || '', hidden, filter: it.filter || '', sort: it.sort || null }; R.msg = 'Showing the saved copy from ' + eatTime(it.snapshot.generated_at) + '. Press "Update with today\'s numbers" for fresh figures.'; } catch (e) { R.msg = e.message; }
  render();
}
function repData() { // what the person sees, and exactly what the files contain
  const R = S.rep, B = R.built, E = R.edit; const hid = new Set(E.hidden || []);
  const columns = B.columns.filter((c) => !hid.has(c.k)); let rows = B.rows.slice(); const q = (E.filter || '').trim().toLowerCase();
  if (q) rows = rows.filter((r) => columns.some((c) => String(r[c.k] ?? '').toLowerCase().includes(q)));
  if (E.sort) { const { k, dir } = E.sort; rows.sort((a, b) => { const x = a[k], y = b[k]; if (x == null || x === '') return 1; if (y == null || y === '') return -1; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; }); }
  const P = R.params || {}; const bits = [R.tpl.title, P.region ? title(P.region) : (R.scope ? title(R.scope) : 'All regions'), B.params?.date ? 'Day ' + B.params.date : '', P.from || P.to ? `${P.from || '…'} to ${P.to || '…'}` : ''].filter(Boolean);
  const b = S.cfg?.brand || {};
  return { title: E.title || R.tpl.title, subtitle: `${bits.join(' · ')} · Generated ${eatTime(B.generated_at)} by ${S.who.name} · Data as of ${eatTime(B.data_as_of)}${B.rehearsal ? ' (rehearsal data)' : ''}`, kpis: B.kpis, headline: E.headline, notes: E.notes, footer: `${b.platform || ''} · ${b.programme || ''}`, columns, rows };
}
function repTable() {
  const R = S.rep, E = R.edit; const d = repData(); const max = 150;
  const head = d.columns.map((c) => `<th class="${c.type === 'num' || c.type === 'pct' ? 'r' : ''}" data-rs="${esc(c.k)}" style="cursor:pointer" title="Sort">${esc(c.label)}${E.sort && E.sort.k === c.k ? (E.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
  const body = d.rows.slice(0, max).map((r) => `<tr${r._sid ? ` class="click" data-open="school:${esc(r._sid)}"` : r._pn ? ` class="click" data-open="person:${esc(r._pn)}"` : ''}>${d.columns.map((c) => `<td class="${c.type === 'num' || c.type === 'pct' ? 'r num' : ''}">${esc(c.type === 'pct' && typeof r[c.k] === 'number' ? r[c.k] + '%' : r[c.k] ?? '')}</td>`).join('')}</tr>`).join('');
  return `<div class="tbl rectbl" style="max-height:480px"><table class="dt"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${d.columns.length}" class="empty">Nothing matches.</td></tr>`}</tbody></table></div><div class="m" style="margin-top:4px">${d.rows.length > max ? `Showing ${max} of ${d.rows.length} rows here. The downloaded files contain all ${d.rows.length}.` : `${d.rows.length} row${d.rows.length === 1 ? '' : 's'}.`}</div>`;
}
function viewReports() {
  const R = S.rep; if (!R) return '<div class="empty">Loading…</div>'; if (R.error) return `<div class="banner bad">${esc(R.error)}</div>`; if (!R.templates) return '<div class="empty">Loading…</div>';
  const tpls = R.templates.map((t) => `<button class="repbtn ${R.tpl && R.tpl.id === t.id ? 'on' : ''}" data-act="repPick" data-id="${t.id}"><b>${esc(t.title)}</b><span>${esc(t.desc)}</span></button>`).join('');
  const saved = (R.saved || []).map((x) => `<div class="repsaved ${R.id === x.id ? 'on' : ''}"><a href="#reports" data-act="repOpen" data-id="${esc(x.id)}"><b>${esc(x.title)}</b></a><span class="m">${esc(x.owner || '')} · ${eatTime(x.updated_at)} · ${x.rows} rows</span>${repCanSave() ? `<button class="btn sm ghost" data-act="repDelete" data-id="${esc(x.id)}">Delete</button>` : ''}</div>`).join('') || '<div class="m">No saved reports yet.</div>';
  const left = `<div><div class="card"><h3>Choose a report</h3><div class="sub">The numbers always come from the live data, so a report can never disagree with the dashboard.</div>${tpls}</div><div class="card" style="margin-top:14px"><h3>Saved reports</h3>${saved}</div></div>`;
  let right = '<div class="card"><div class="empty">Choose a report on the left.</div></div>';
  if (R.tpl && R.built) {
    const E = R.edit, P = R.params || {}, B = R.built; const hq = S.who.role === 'hq';
    const params = `<div class="f" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end">${R.tpl.params.includes('region') ? (hq ? `<label>Region<select id="rp_region"><option value="">All regions</option>${S.cfg.regions.map((g) => `<option value="${g}" ${P.region === g ? 'selected' : ''}>${esc(title(g))}</option>`).join('')}</select></label>` : `<label>Region<input value="${esc(title(R.scope))}" disabled></label>`) : ''}${R.tpl.params.includes('period') ? `<label>From<input id="rp_from" type="date" value="${esc(P.from || '')}"></label><label>To<input id="rp_to" type="date" value="${esc(P.to || '')}"></label>` : ''}${R.tpl.params.includes('date') ? `<label>Day<input id="rp_date" type="date" value="${esc(P.date || B.params?.date || '')}"></label>` : ''}<button class="btn sm sec" data-act="repUpdate">${R.frozen ? "Update with today's numbers" : 'Update'}</button></div>`;
    const chips = B.columns.map((c) => `<label class="cchip ${(E.hidden || []).includes(c.k) ? '' : 'on'}"><input type="checkbox" data-rc="${esc(c.k)}" ${(E.hidden || []).includes(c.k) ? '' : 'checked'}> ${esc(c.label)}</label>`).join('');
    const fm = Object.entries(KFExport.FORMATS).map(([k, v]) => `<label class="cb"><input type="checkbox" data-rf="${k}" ${R.formats[k] ? 'checked' : ''}> ${esc(v[0])}</label>`).join('');
    right = `<div class="card"><h3>${esc(R.tpl.title)}</h3><div class="sub">${esc(R.tpl.desc)}${R.frozen ? ' <span class="pill warn">saved copy</span>' : ''}</div>
    <div class="f"><label style="grid-column:1/-1">Title<input id="repTitle" maxlength="120" value="${esc(E.title)}"></label></div>${params}
    ${B.rehearsal ? '<div class="banner" style="margin-top:8px">These are rehearsal numbers from an earlier year, until 2026 data arrives.</div>' : ''}
    <div class="grid kpis" style="margin-top:10px">${(B.kpis || []).map((k) => kpi(esc(k.label), esc(String(k.value)))).join('')}</div>
    <div class="f"><label style="grid-column:1/-1">Headline (your words, shown above the table)<textarea id="repHead" rows="2" maxlength="1500" placeholder="For example: Eight of ten regions are on plan; Singida and Kigoma need help.">${esc(E.headline)}</textarea></label><label style="grid-column:1/-1">Notes (shown under the table)<textarea id="repNotes" rows="3" maxlength="4000">${esc(E.notes)}</textarea></label></div>
    <details style="margin:8px 0"><summary><b>Columns</b> <span class="m">tick what to show</span></summary><div class="cchips">${chips}</div></details>
    <div class="recbar"><input id="repFilter" placeholder="Filter the rows (type any word)" value="${esc(E.filter || '')}" autocomplete="off"></div>
    <div id="repTable">${repTable()}</div>
    <div style="margin-top:12px;display:flex;gap:14px;flex-wrap:wrap;align-items:center"><b>Download</b> ${fm}<button class="btn sm" data-act="repDownload">Download</button>${repCanSave() ? '<button class="btn sm sec" data-act="repSave">Save report</button>' : ''}${hq && hqLevel() !== 'viewer' ? '<button class="btn sm ghost" data-act="repNews">Post the headline to News (draft)</button>' : ''}</div>
    <div class="m" style="margin-top:6px">Pick one or more formats. With more than one you get a single .zip file. Word and Excel open for editing offline.</div>${R.msg ? `<p class="m" style="margin-top:8px"><b>${esc(R.msg)}</b></p>` : ''}${R.busy ? '<div class="m">Working…</div>' : ''}</div>`;
  }
  return `<div class="pagehead"><div><h2>Reports</h2><p>Build a report from the live numbers, edit the title, columns and your own words, then download it as Excel, Word, PDF or CSV.${S.who.role === 'rc' ? ' You see your own region.' : ''}</p></div></div><div class="grid two repgrid">${left}${right}</div>`;
}
async function repAction(a, t) {
  const R = S.rep; if (a !== 'repOpen' && a !== 'repPick') repSync();
  if (a === 'repPick') { await repPick(t.dataset.id); return; }
  if (a === 'repOpen') { await repOpenSaved(t.dataset.id); return; }
  if (a === 'repUpdate') { await repBuild(); return; }
  if (a === 'repDelete') { if (confirm('Delete this saved report?')) { try { await api('/api/reports/delete', { method: 'POST', body: { id: t.dataset.id } }); if (R.id === t.dataset.id) { R.id = null; } R.saved = (await api('/api/reports')).reports; } catch (e) { R.msg = e.message; } render(); } return; }
  if (a === 'repSave') {
    const E = R.edit; try { const r = await api('/api/reports/save', { method: 'POST', body: { id: R.id, template: R.tpl.id, title: E.title, params: R.params, headline: E.headline, notes: E.notes, columns: R.built.columns.map((c) => c.k).filter((k) => !(E.hidden || []).includes(k)), filter: E.filter, sort: E.sort } }); R.id = r.id; R.frozen = false; R.msg = 'Saved. The saved copy keeps today\'s numbers.'; R.saved = (await api('/api/reports')).reports; } catch (e) { R.msg = e.message; }
    render(); return;
  }
  if (a === 'repDownload') {
    const fmts = Object.keys(R.formats).filter((k) => R.formats[k]); if (!fmts.length) { R.msg = 'Tick at least one format.'; render(); return; }
    try { const files = KFExport.make(repData(), fmts); for (const f of files) { const url = URL.createObjectURL(new Blob([f.data], { type: f.mime })); const link = document.createElement('a'); link.href = url; link.download = f.name; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); } R.msg = files.length ? 'Downloaded ' + files.map((f) => f.name).join(', ') + '.' : ''; } catch (e) { R.msg = 'Could not make the file: ' + e.message; }
    render(); return;
  }
  if (a === 'repNews') {
    const E = R.edit; if (!E.headline.trim()) { R.msg = 'Write a headline first.'; render(); return; }
    try { await api('/api/admin/news', { method: 'POST', body: { action: 'save', title: E.title, body: E.headline + (E.notes ? '\n\n' + E.notes : ''), kind: 'update', to: 'all' } }); R.msg = 'Saved as a draft in News. Open News to read it and send it.'; } catch (e) { R.msg = e.message; }
    render();
  }
}
// ---------- News and announcements ----------
const newsSeen = () => store.get('kf_news_seen') || '';
const unreadNews = () => (S.news?.items || []).filter((i) => i.sent_at > newsSeen());
async function loadNews() { try { S.news = await api('/api/news'); } catch { /* the tab shows what it has */ } updateNewsBadge(); }
function updateNewsBadge() {
  const b = document.querySelector('[data-tab="news"]'); if (!b) return;
  const n = S.tab === 'news' ? 0 : unreadNews().length;
  b.innerHTML = 'News' + (n ? ` <span class="nbadge">${n}</span>` : '');
}
async function openNews() {
  S.newsPrev = newsSeen();
  await loadNews();
  if (!S.viewAs && S.news?.items?.length) { try { await api('/api/news/seen', { method: 'POST', body: { ids: S.news.items.map((i) => i.id) } }); } catch {} }
  if (S.who.role === 'hq' && hqLevel() !== 'viewer') { try { S.newsAdmin = await api('/api/admin/news'); } catch (e) { S.nwMsg = e.message; } }
  const latest = S.news?.latest || ''; if (latest) store.set('kf_news_seen', latest);
}
const nl2br = (t) => esc(t).replace(/\n/g, '<br>');
const KIND_CLS = { announcement: 'navy', goodwill: 'gold', reminder: 'warn', congrats: 'good', update: 'teal' };
function reactBar(i, hq) {
  const em = S.news?.emoji || ['👍', '👏', '🎉', '❤️'];
  return `<div class="rxbar">${em.map((e) => { const n = (i.counts || {})[e] || 0; const who = hq && i.names && i.names[e] ? ` title="${esc(i.names[e].join(', '))}"` : ''; return `<button class="rx ${i.mine === e ? 'on' : ''}" data-act="react" data-id="${esc(i.id)}" data-e="${e}"${who}>${e}${n ? ' <b>' + n + '</b>' : ''}</button>`; }).join('')}</div>${(i.seen || []).length ? `<details class="fd rxwho"><summary>Seen by (${i.seen.length})</summary>${i.seen.map((x) => `<div class="hrow"><b>${esc(x.n)}</b> <span class="m">${esc([x.p, x.r && x.r !== 'HQ' ? title(x.r) : x.r].filter(Boolean).join(' · '))}${x.at ? ' · ' + fmtAt(x.at) : ''}</span></div>`).join('')}</details>` : ''}${i.unseen ? `<details class="fd rxwho"><summary>Not seen yet (${i.unseen.length} of ${i.audience})</summary>${i.unseen.length ? Object.entries(i.unseen.reduce((m, x) => { (m[x.r] ||= []).push(x); return m; }, {})).sort().map(([r, xs]) => `<div class="hrow"><b>${esc(title(r))}</b> <span class="m">${xs.length}</span><div class="m">${xs.map((x) => esc(x.n + (x.p === 'RC' || x.p === 'ARC' ? ' (' + x.p + ')' : ''))).join(', ')}</div></div>`).join('') : '<div class="hrow">Everyone has seen it.</div>'}</details>` : ''}${(i.reacted || []).length ? `<details class="fd rxwho"><summary>Who reacted (${i.reacted.length})</summary>${i.reacted.map((x) => `<div class="hrow"><span style="font-size:16px">${x.e}</span> <b>${esc(x.n)}</b> <span class="m">${esc([x.p, x.r && x.r !== 'HQ' ? title(x.r) : x.r].filter(Boolean).join(' · '))}${x.at ? ' · ' + fmtAt(x.at) : ''}</span></div>`).join('')}</details>` : ''}`;
}
function newsCard(i, hq) {
  const isNew = i.sent_at && i.sent_at > (S.newsPrev || '') && !hq;
  const status = hq && i.status !== 'sent' ? `<span class="pill ${i.status === 'scheduled' ? 'warn' : 'mute'}">${i.status === 'scheduled' ? 'scheduled ' + eatTime(i.publish_at) : 'draft'}</span>` : '';
  const aud = hq ? `<span class="m" style="font-size:12px">To: ${esc({ all: 'everyone', hq: 'HQ only', coordinators: 'RCs and ARCs', volunteers: 'volunteers' }[i.to] || i.to)}${i.regions?.length ? ' · ' + i.regions.map(title).join(', ') : ''}${i.push ? ' · phone alert' : ''}${i.auto ? ' · automatic' : ''}</span>` : '';
  const acts = hq ? `<div class="nacts">${i.status !== 'sent' ? `<button class="btn sm ghost" data-act="nwEdit" data-id="${esc(i.id)}">Edit</button><button class="btn sm" data-act="nwPublish" data-id="${esc(i.id)}">Send now</button>` : `<button class="btn sm ghost" data-act="nwPin" data-id="${esc(i.id)}" data-p="${i.pinned ? '' : '1'}">${i.pinned ? 'Unpin' : 'Pin'}</button>`}<button class="btn sm ghost" data-act="nwDelete" data-id="${esc(i.id)}">Delete</button></div>` : '';
  return `<div class="card newscard ${i.pinned ? 'pinned' : ''}"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${chip(esc(i.kind_label || ''), KIND_CLS[i.kind] || 'mute')}${isNew ? '<span class="pill warn">new</span>' : ''}${i.pinned ? '<span class="pill mute">pinned</span>' : ''}${status}<span class="m" style="margin-left:auto;font-size:12px">${i.sent_at ? eatTime(i.sent_at) : ''}</span></div><h3 style="margin:8px 0 4px">${esc(i.title)}</h3><div class="nbody">${nl2br(i.body)}</div>${aud}${i.status === 'sent' || !hq ? reactBar(i, hq) : ''}${acts}</div>`;
}
function composer() {
  const d = S.nwDraft || {}; const regs = S.cfg?.regions || [];
  return `<div class="card"><h3>Edit message</h3><div class="sub">Change this scheduled message or draft, then save it, schedule it or send it now. To write a new message, close this and use Write a message. <button class="btn sm ghost" data-act="nwClear">Close editor</button></div>
  <div class="f"><label>Title<input id="nwTitle" maxlength="120" value="${esc(d.title || '')}" placeholder="For example: Pilot day is tomorrow"></label></div>
  <div class="f"><label>Message<textarea id="nwBody" rows="6" maxlength="5000" placeholder="Write in English, Kiswahili or both. Keep it short.">${esc(d.body || '')}</textarea></label></div>
  <div class="f" style="display:flex;gap:10px;flex-wrap:wrap"><label>Type<select id="nwKind">${Object.entries({ announcement: 'Announcement', goodwill: 'Good wishes', reminder: 'Reminder', congrats: 'Congratulations', update: 'Update' }).map(([k, t]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>To<select id="nwTo">${[['all', 'Everyone'], ['coordinators', 'RCs and ARCs'], ['volunteers', 'Volunteers'], ['hq', 'HQ only']].map(([k, t]) => `<option value="${k}" ${(d.to || 'all') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Region<select id="nwRegion"><option value="">All regions</option>${regs.map((r) => `<option value="${r}" ${d.regions && d.regions[0] === r ? 'selected' : ''}>${esc(title(r))}</option>`).join('')}</select></label>
  <label>Send later (East Africa time)<input type="datetime-local" id="nwWhen" value="${esc(d.when || '')}"></label></div>
  <div class="f" style="display:flex;gap:16px;flex-wrap:wrap"><label class="cb"><input type="checkbox" id="nwPush" ${d.push === false ? '' : 'checked'}> Phone alert</label><label class="cb"><input type="checkbox" id="nwPin" ${d.pinned ? 'checked' : ''}> Pin to the top</label><label class="cb"><input type="checkbox" id="nwSw" ${d.sw ? 'checked' : ''}> Polish with a Kiswahili version</label></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sec" data-act="nwPolish">Polish with AI</button><button class="btn sec" data-act="nwSave">Save draft</button><button class="btn" data-act="nwSend">Send now</button><button class="btn sec" data-act="nwSchedule">Schedule</button>${d.id ? '<button class="btn ghost" data-act="nwClear">Start a new one</button>' : ''}</div>${S.nwMsg ? `<p class="m" style="margin-top:8px">${esc(S.nwMsg)}</p>` : ''}</div>`;
}
function readComposer() {
  const g = (id) => document.getElementById(id); if (!g('nwTitle')) return S.nwDraft || {};
  const reg = g('nwRegion').value;
  return { id: S.nwDraft?.id, title: g('nwTitle').value, body: g('nwBody').value, kind: g('nwKind').value, to: g('nwTo').value, regions: reg ? [reg] : [], push: g('nwPush').checked, pinned: g('nwPin').checked, sw: g('nwSw').checked, when: g('nwWhen').value };
}
const eatIso = (v) => (v ? new Date(v.length === 16 ? v + ':00+03:00' : v).toISOString() : null);
function viewNews() {
  const hq = S.who.role === 'hq' && hqLevel() !== 'viewer'; const N = S.news;
  if (hq) {
    const A = S.newsAdmin; const all = A ? A.items : []; const view = S.nwView || 'read'; const waiting = all.filter((i) => i.status !== 'sent'); const sent = A ? all.filter((i) => i.status === 'sent') : N ? N.items : null;
    const bar = `<div class="sel" style="margin:6px 0 12px"><button class="btn sm ${view === 'read' ? '' : 'sec'}" data-act="nwView" data-v="read">Read</button><button class="btn sm ${view === 'manage' ? '' : 'sec'}" data-act="nwView" data-v="manage">Scheduled and drafts${waiting.length ? ' (' + waiting.length + ')' : ''}</button><button class="btn sm sec" data-tab="messages" style="margin-left:auto">Write a message</button></div>`;
    const head = `<div class="pagehead"><div><h2>News</h2><p>Messages from HQ to the team. People can react with a thumbs up, a clap, a party or a heart. To write a new message, use Write a message.</p></div></div>${bar}`;
    if (S.nwDraft) return `${head}${composer()}`;
    if (view === 'manage') return `${head}${waiting.length ? waiting.map((i) => newsCard(i, true)).join('') : '<div class="empty">No scheduled messages or drafts.</div>'}`;
    return `${head}${!sent ? '<div class="empty">Loading…</div>' : sent.length ? sent.map((i) => newsCard(i, false)).join('') : '<div class="empty">No news yet.</div>'}`;
  }
  const items = N ? N.items : null;
  return `<div class="pagehead"><div><h2>News</h2><p>Messages from HQ, good wishes and updates for the whole field team. Tap a reaction to say thank you.</p></div></div>${!items ? '<div class="empty">Loading…</div>' : items.length ? items.map((i) => newsCard(i, false)).join('') : '<div class="empty">No news yet. Messages from HQ will appear here.</div>'}`;
}
async function newsAction(a, t) {
  S.nwDraft = { ...(S.nwDraft || {}), ...readComposer() };
  const D = S.nwDraft; const body = { id: D.id, title: D.title, body: D.body, kind: D.kind, to: D.to, regions: D.regions, push: D.push, pinned: D.pinned };
  const refresh = async () => { S.newsAdmin = await api('/api/admin/news'); await loadNews(); };
  try {
    if (a === 'nwPolish') { S.nwMsg = 'Polishing…'; render(); const r = await api('/api/admin/news', { method: 'POST', body: { action: 'polish', title: D.title, body: D.body, kind: D.kind, add_swahili: D.sw } }); S.nwDraft = { ...D, title: r.title, body: r.body }; S.nwMsg = 'Polished. Read it carefully and change anything before you send.'; }
    else if (a === 'nwSave') { const r = await api('/api/admin/news', { method: 'POST', body: { action: 'save', ...body } }); S.nwDraft = { ...D, id: r.id }; S.nwMsg = 'Saved as a draft.'; await refresh(); }
    else if (a === 'nwSend') { if (!D.title || !D.body) { S.nwMsg = 'Write a title and a message first.'; } else if (confirm(`Send "${D.title}" now to ${{ all: 'everyone', coordinators: 'RCs and ARCs', volunteers: 'volunteers', hq: 'HQ only' }[D.to || 'all']}${D.regions?.length ? ' in ' + title(D.regions[0]) : ''}? It cannot be unsent.`)) { await api('/api/admin/news', { method: 'POST', body: { action: 'send', ...body } }); S.nwDraft = null; S.nwMsg = 'Sent.'; await refresh(); } }
    else if (a === 'nwSchedule') { if (!D.when) { S.nwMsg = 'Choose the date and time to send.'; } else { const r = await api('/api/admin/news', { method: 'POST', body: { action: 'save', ...body, publish_at: eatIso(D.when) } }); S.nwDraft = null; S.nwMsg = 'Scheduled for ' + eatTime(eatIso(D.when)) + '.'; await refresh(); } }
    else if (a === 'nwClear') { S.nwDraft = null; S.nwMsg = ''; }
    else if (a === 'nwEdit') { const i = (S.newsAdmin?.items || []).find((x) => x.id === t.dataset.id); if (i) { const w = i.publish_at ? new Date(Date.parse(i.publish_at) + 3 * 3600e3).toISOString().slice(0, 16) : ''; S.nwDraft = { id: i.id, title: i.title, body: i.body, kind: i.kind, to: i.to, regions: i.regions, push: i.push, pinned: i.pinned, when: w }; S.nwMsg = ''; window.scrollTo(0, 0); } }
    else if (a === 'nwPublish') { if (confirm('Send this message now?')) { await api('/api/admin/news', { method: 'POST', body: { action: 'publish', id: t.dataset.id } }); S.nwMsg = 'Sent.'; await refresh(); } }
    else if (a === 'nwDelete') { if (confirm('Delete this message?')) { await api('/api/admin/news', { method: 'POST', body: { action: 'delete', id: t.dataset.id } }); await refresh(); } }
    else if (a === 'nwPin') { await api('/api/admin/news', { method: 'POST', body: { action: 'pin', id: t.dataset.id, pinned: Boolean(t.dataset.p) } }); await refresh(); }
  } catch (e) { S.nwMsg = e.message; }
  render();
}
async function reactTo(t) {
  const r = await api('/api/news/react', { method: 'POST', body: { id: t.dataset.id, emoji: t.dataset.e } }).catch(() => null);
  if (!r) return;
  const apply = (list) => { const k = (list || []).findIndex((x) => x.id === r.item.id); if (k >= 0) list[k] = { ...list[k], counts: r.item.counts, mine: r.item.mine }; };
  apply(S.news?.items);
  if (S.who.role === 'hq' && hqLevel() !== 'viewer') { try { S.newsAdmin = await api('/api/admin/news'); } catch {} }
  render();
}

// ---------- global search ----------
function searchItems() {
  const items = [];
  if (!S.who) return items;
  for (const r of S.cfg.regions) items.push({ kind: 'region', id: r, label: title(r), sub: 'Region' });
  for (const s of schoolsAll()) items.push({ kind: 'school', id: s.id, label: s.name, sub: `School · ${title(s.lga)}${s.region ? ', ' + title(s.region) : ''}` });
  if (!isVol() && !((S.who && S.who.hide) || []).includes('people')) for (const a of adminsAll()) items.push({ kind: 'person', id: a.name, label: a.name, sub: `${roleLabel(a)}${a.region ? ' · ' + title(a.region) : ''}` });
  return items;
}
function doSearch(q) {
  const box = $('#gsr'); q = q.trim().toLowerCase();
  if (q.length < 2) { box.hidden = true; return; }
  const CMDS = S.who && S.who.role === 'hq' ? [['Bridge (landing page)', 'today', ''], ['Queries I review', 'allq', 'mine'], ['Overdue queries', 'allq', 'overdue'], ['Questions from the field', 'questions', ''], ['Data cleaning', 'clean', ''], ['Targets and milestones', 'today', ''], ['Management update', 'today', ''], ['Usage and analytics', 'usage', ''], ['Payments', 'payments', ''], ['Reports', 'reports', '']].filter((c) => c[0].toLowerCase().includes(q)).slice(0, 4) : [];
  const cmdHtml = CMDS.map((c) => `<a href="#" class="gsi" data-act="bvCmd" data-tab="${c[1]}" data-flt="${c[2]}"><b>${esc(c[0])}</b><span>Go to</span></a>`).join('');
  const res = searchItems().filter((i) => i.label.toLowerCase().includes(q) || i.id.toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = cmdHtml + (res.length ? res.map((i) => `<a href="#" class="gsi" data-open="${esc(i.kind)}:${esc(i.id)}"><b>${esc(i.label)}</b><span>${esc(i.sub)}</span></a>`).join('') : (cmdHtml ? '' : '<div class="gsi"><span>No match</span></div>'));
  box.hidden = false;
}

function applyBrand() {
  const b = S.cfg?.brand; if (!b) return;
  const el = document.querySelector('header .brand'); if (el) { el.innerHTML = `<b><span class="bl">${esc(b.platform)}</span><span class="bs">${esc(String(b.platform).split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase())}</span></b><span>${esc(b.programme || '')}</span>`; el.title = [b.programme, b.tagline].filter(Boolean).join(' · '); }
  document.title = b.platform + (b.programme ? ' · ' + b.programme : '');
}
// ---------- shell ----------
const TABS = {
  public: [['progress', 'Progress'], ['compare', 'Compare']],
  guest: [['progress', 'Progress'], ['compare', 'Compare'], ['greports', 'Reports']],
  volunteer: [['day', 'My day'], ['together', 'All teams'], ['pilot', 'Pilot day'], ['news', 'News'], ['map', 'Visit map'], ['box', 'Sanduku la maoni'], ['work', 'My work'], ['queries', 'My queries'], ['stats', 'My stats'], ['phones', 'Phones'], ['pupils', 'Pupil records'], ['compare', 'Compare'], ['practice', 'Practice (Mafunzo)'], ['ask', 'Ask a question'], ['help', 'Help']],
  rc: [['region', 'Region'], ['together', 'All teams'], ['news', 'News'], ['ask', 'Questions'], ['plan', 'Plan & calendar'], ['cover', 'Confirm days'], ['map', 'Visit map'], ['box', 'Sanduku la maoni'], ['team', 'My team'], ['pilot', 'Pilot day'], ['allq', 'Queries'], ['phones', 'Phones'], ['compare', 'Compare'], ['reports', 'Reports'], ['narr', 'School reports'], ['clean', 'Data cleaning'], ['explore', 'Data explorer'], ['practice', 'Practice (Mafunzo)'], ['help', 'Help']],
  hq: [['today', 'Today'], ['together', 'All teams'], ['hq', 'HQ'], ['questions', 'Questions'], ['usage', 'Usage & analytics'], ['news', 'News'], ['messages', 'Write and schedule'], ['boxed', 'Suggestion box (private)'], ['clean', 'Data cleaning'], ['regions', 'Regions & plans'], ['plan', 'Plan & calendar'], ['pilot', 'Pilot day'], ['people', 'People'], ['map', 'Visit map'], ['patterns', 'Team patterns'], ['qa', 'QA visits'], ['cover', 'Coverage'], ['allq', 'Queries'], ['phones', 'Phones'], ['compare', 'Compare'], ['reports', 'Reports'], ['payments', 'Payments'], ['explore', 'Data explorer'], ['admin', 'Admin'], ['help', 'Help'], ['practice', 'Practice (Mafunzo)']],
};
const GROUPS = { public: [['Progress', ['progress']], ['Compare', ['compare']]], guest: [['Progress', ['progress']], ['Compare', ['compare']], ['Reports', ['greports']]], rc: [['Home', ['region', 'together', 'news', 'ask']], ['Plan', ['plan', 'cover', 'map', 'team', 'pilot']], ['Checks', ['allq', 'clean', 'phones', 'compare', 'explore']], ['Reports', ['reports', 'narr']], ['More', ['box', 'practice', 'help']]], volunteer: [['Today', ['day', 'together', 'pilot', 'news', 'ask']], ['My work', ['work', 'queries', 'stats']], ['Team', ['map', 'phones', 'pupils', 'compare']], ['More', ['box', 'practice', 'help']]] };
const HQ_GROUPS = [['Today', ['today', 'together']], ['Field', ['hq', 'regions', 'plan', 'cover', 'pilot', 'people', 'map', 'practice']], ['Checks', ['allq', 'patterns', 'qa', 'clean', 'phones', 'compare', 'explore']], ['Messages', ['news', 'messages', 'questions', 'boxed']], ['Reports', ['reports', 'narr', 'payments']], ['Admin', ['admin', 'usage']], ['Help', ['help']]];
const REPORTS_READY = true;
const LEVEL_TXT = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' };
const hqLevel = () => (S.who?.role === 'hq' ? S.who.level || 'admin' : null);
const canWrite = () => !S.who || S.who.role !== 'hq' || hqLevel() !== 'viewer'; // editors and admins write messages and reports
function tabAllowed(k) {
  { const hid = (S.who && S.who.role === 'hq' && S.who.hide) || []; if (hid.length && ({ messages: 'messages', questions: 'questions', people: 'people', phones: 'phones', usage: 'usage', payments: 'payments', clean: 'clean', pilot: 'pilot', practice: 'practice' }[k] && hid.includes(k))) return false; }
  if (k === 'boxed') return boxReader();
  if (k === 'patterns' || k === 'qa') return Boolean(S.who && S.who.role === 'hq' && !(Array.isArray(S.who.hide) && S.who.hide.length));
  if (k === 'admin') return hqLevel() === 'admin';
  if (k === 'payments') return hqLevel() === 'admin';
  if (k === 'messages') return hqLevel() !== null;
  if (k === 'reports') return REPORTS_READY && S.who && S.who.role !== 'volunteer';
  if (k === 'greports') return isGuest();
  if (k === 'ask') return Boolean(S.who && ['volunteer', 'rc', 'arc'].includes(S.who.role));
  if (k === 'questions') return Boolean(S.who && S.who.role === 'hq');
  if (k === 'usage') return Boolean(S.who && S.who.role === 'hq');
  if (k === 'narr') return Boolean(S.who && S.who.role !== 'volunteer');
  return true;
}
const roleKey = () => (!S.who ? 'public' : S.who.role === 'arc' ? 'rc' : S.who.role);
const isGuest = () => Boolean(S.who && S.who.role === 'guest');
const VIEWS = { together: viewTogether, progress: viewProgress, compare: viewCompare, day: viewDay, work: viewWork, queries: viewQueries, stats: viewStats, region: viewRegion, plan: viewPlan, team: viewTeam, explore: viewExplore, hq: viewHQ, regions: viewRegionsHQ, people: viewPeopleHQ, admin: viewAdmin, allq: viewAllQueries, phones: viewPhones, practice: viewPractice, news: () => dmInboxCard() + viewNews(), pilot: viewPilot, payments: viewPayments, patterns: viewPatterns, qa: viewQa, cover: viewCover, map: viewMap, box: viewBox, boxed: viewBoxED, pupils: viewPupils, messages: viewMessages, reports: viewReports, narr: viewNarr, ask: viewAsk, questions: viewQuestions, greports: viewGuestReports, usage: viewUsage, clean: viewClean, today: viewToday, help: viewHelp };

// Admin is long: each card folds away so you can jump to what you need. The first card stays open; your choices are remembered.
// On a phone, a wide table becomes a stack of small cards so nothing hides behind a sideways scroll
function stackTables() {
  if (window.innerWidth > 640 || S.tab === 'admin') return;
  document.querySelectorAll('#app table:not(.kv):not(.stk)').forEach((t) => {
    if (t.closest('#bv-reg,#bv-targets') || t.classList.contains('nostack')) return;
    const heads = [...t.querySelectorAll('thead th')].map((h) => h.textContent.replace(/[▲▼]/g, '').trim()); if (heads.length < 4) return;
    t.classList.add('stack');
    t.querySelectorAll('tbody tr').forEach((tr) => { [...tr.children].forEach((td, i) => { if (td.colSpan > 1) return; td.setAttribute('data-l', heads[i] || ''); }); });
  });
}
function enhanceCollapsible() {
  if (S.tab !== 'admin' && S.tab !== 'practice' && !(S.tab === 'today' && S.who && S.who.role === 'hq') && !(window.innerWidth <= 640 && ['hq', 'usage', 'compare', 'people', 'regions', 'explore', 'reports'].includes(S.tab))) return;
  let first = true;
  document.querySelectorAll('#app .card').forEach((card) => {
    const h = card.querySelector(':scope > h3'); if (!h || card.closest('details') || card.classList.contains('nofold')) return;
    const key = 'kf_col:' + h.textContent.trim(); const saved = store.get(key);
    const d = document.createElement('details'); d.className = card.className + ' colcard'; d.style.cssText = card.style.cssText; if (card.id) d.id = card.id;
    d.open = saved ? saved === 'o' : (S.tab === 'admin' || S.tab === 'practice' || S.tab !== 'today') ? first : !card.classList.contains('lite'); first = false;
    const sum = document.createElement('summary'); sum.className = 'colsum'; sum.innerHTML = h.innerHTML; h.remove(); d.appendChild(sum);
    while (card.firstChild) d.appendChild(card.firstChild);
    d.addEventListener('toggle', () => store.set(key, d.open ? 'o' : 'c'));
    card.replaceWith(d);
  });
  const ds = [...document.querySelectorAll('#app details.colcard')]; const head = document.querySelector('#app .pagehead');
  if (head && ds.length > 3 && !document.querySelector('#app .jump')) { const j = document.createElement('div'); j.className = 'jump'; const go = (d) => { d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }; const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Jump to a section'); sel.innerHTML = '<option value="">Jump to a section…</option>' + ds.map((d, i) => `<option value="${i}">${esc(d.querySelector('summary').textContent.trim())}</option>`).join(''); sel.onchange = () => { if (sel.value !== '') go(ds[Number(sel.value)]); sel.value = ''; }; j.appendChild(sel); ds.forEach((d) => { const t = d.querySelector('summary').textContent.trim(); const b = document.createElement('button'); b.className = 'jchip'; b.textContent = t.length > 22 ? t.slice(0, 21) + '…' : t; b.onclick = () => go(d); j.appendChild(b); }); head.after(j); }
}
const startKey = () => (S.who && !S.viewAs ? store.get('kf_start:' + roleKey() + ':' + (S.who.id ?? S.who.name)) : null);
const IC = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const GICON = {
  Today: IC('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'), Home: IC('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  Field: IC('<path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'), Plan: IC('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  Checks: IC('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'), Messages: IC('<path d="M21 12a8 8 0 01-11.5 7.2L4 21l1.8-5A8 8 0 1121 12z"/>'),
  Reports: IC('<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'), Admin: IC('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
  Help: IC('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 115 0c0 1.7-2.5 2-2.5 4M12 17h.01"/>'), 'My work': IC('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h6"/>'),
  Team: IC('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5a3 3 0 010 6M21 20c0-2.6-1.6-4.7-4-5.6"/>'), More: IC('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
};
GICON.Progress = GICON.Today; GICON.Compare = GICON.Checks;
function bottomBar(groups, cur, badge) {
  let b = document.getElementById('bbar'); if (!b) { b = document.createElement('nav'); b.id = 'bbar'; b.setAttribute('aria-label', 'Main'); document.body.appendChild(b); }
  let sh = document.getElementById('msheet'); if (!sh) { sh = document.createElement('div'); sh.id = 'msheet'; sh.hidden = true; document.body.appendChild(sh); }
  const lastOf = (g, ks) => (S.grpLast[g] && ks.includes(S.grpLast[g]) ? S.grpLast[g] : ks[0]);
  const over = groups.length > 5; const main = over ? groups.slice(0, 4) : groups; const rest = over ? groups.slice(4) : [];
  const btn = ([g, ks]) => `<button data-tab="${lastOf(g, ks)}" class="${g === cur[0] ? 'on' : ''}" aria-label="${g}">${GICON[g] || ''}<span>${g}${ks.includes('news') ? badge('news') : ''}${ks.includes('cover') ? badge('cover') : ''}</span></button>`;
  const moreOn = rest.some(([g]) => g === cur[0]);
  b.innerHTML = main.map(btn).join('') + (over ? `<button data-act="moreMenu" class="${moreOn ? 'on' : ''}" aria-label="More">${GICON.More}<span>More</span></button>` : '');
  sh.innerHTML = rest.map(([g, ks]) => `<button data-tab="${lastOf(g, ks)}" class="${g === cur[0] ? 'on' : ''}">${GICON[g] || ''}<span>${g}</span></button>`).join('');
  b.hidden = false; if (!over) sh.hidden = true;
}
const REFRESH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/></svg>';
const BELL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
const LANG = () => store.get('kf_lang') || 'en';
const themePref = () => { try { return localStorage.getItem('kf_theme') || ''; } catch { return ''; } };
function setTheme(v) { try { v ? localStorage.setItem('kf_theme', v) : localStorage.removeItem('kf_theme'); } catch {} if (v) document.documentElement.setAttribute('data-theme', v); else document.documentElement.removeAttribute('data-theme'); const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = '#354062'; }
function whoHtml() {
  if (!S.who) return '<button class="ghost" data-act="showLogin">Sign in</button>';
  const w = S.who; const ini = String(w.name || '?').replace(/\(.*?\)/g, '').trim().split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?';
  const sub = [posLabel(w.position, w.lead), w.lead ? w.lead : '', w.region ? title(w.region) : '', w.role === 'hq' ? LEVEL_TXT[hqLevel()] : ''].filter(Boolean).join(' · ');
  const bell = pushSupported() && !isGuest() ? `<button class="ico ${S.alertsOn ? 'on' : ''}" id="alertsBtn" data-act="alerts" title="${esc(alertsLabel())}" aria-label="${esc(alertsLabel())}">${BELL}</button>` : '';
  const back = S.viewAs ? '<button class="ghost" data-act="exitPreview">Back to HQ</button>' : '';
  const rf = `<button class="ico" id="rfb" data-act="refresh" title="Refresh" aria-label="Refresh">${REFRESH}</button>`;
  const bx = boxField() && S.bxOpen ? `<button class="ico" id="boxBtn" data-tab="box" title="Sanduku la maoni" aria-label="Sanduku la maoni">${CHAT}</button>` : '';
  return `${back}${bx}${rf}${bell}<div class="umw"><button class="uav" data-act="umenu" aria-haspopup="true" aria-label="Account menu">${esc(ini)}</button><div class="um" id="um" hidden>
  <div class="who2"><b>${esc(w.name)}</b><span>${esc(sub)}</span></div>
  ${viewAsControl() ? `<div class="row"><label>View the app as</label>${viewAsControl()}</div>` : ''}
  ${S.viewAs ? '' : `<div class="row"><label>Open the app on</label><select id="startSel" aria-label="Start page"><option value="">The first tab (default)</option>${TABS[roleKey()].filter(([k]) => tabAllowed(k)).map(([k, t]) => `<option value="${k}" ${startKey() === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`}
  <div class="row"><label>Lugha · Language</label><select id="langSel" aria-label="Language"><option value="en" ${LANG() === 'en' ? 'selected' : ''}>English</option><option value="sw" ${LANG() === 'sw' ? 'selected' : ''}>Kiswahili</option></select></div>
  <div class="row"><label>Appearance</label><select id="themeSel" aria-label="Appearance"><option value="" ${themePref() === '' ? 'selected' : ''}>Match my phone (automatic)</option><option value="light" ${themePref() === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${themePref() === 'dark' ? 'selected' : ''}>Dark</option></select></div>
  ${isRealHQ() && (S.real || S.who).level === 'admin' && S.who ? '<button class="mbtn" data-act="arrStart">Arrange this page</button>' : ''}
  ${isGuest() ? '' : `<button class="mbtn" data-act="alerts">${esc(alertsLabel())}</button>`}
  ${boxField() && S.bxOpen ? '<button class="mbtn" data-tab="box">Sanduku la maoni · Suggestion box</button>' : ''}
  <button class="mbtn out" data-act="logout">Sign out</button></div></div>`;
}
function pilotBanner() {
  if (!S.who || S.viewAs || !['volunteer', 'rc', 'arc'].includes(S.who.role)) return '';
  if (S.ov && S.ov.today && S.cfg && S.cfg.pilot_day && Date.parse(S.ov.today) > Date.parse(S.cfg.pilot_day) + 2 * 864e5) return ''; // the pilot day is over: the banner has done its job
  if (!S.pil) { S.pil = { loading: true }; loadPilot(); return ''; }
  const d = S.pil.data; if (!d) return ''; const c = d.schools.find((x) => x.mine); if (!c) return '';
  const me = S.who; let line; const mine = [...c.staff[me.region].rc, ...c.staff[me.region].arc, ...c.staff[me.region].volunteers].find((x) => x.id === me.id) || {};
  const leadsG = Object.entries(c.sampling_lead || {}).find(([, id]) => id === me.id)?.[0]; const helpsG = Object.entries(c.samplers || {}).filter(([, ids]) => ids.includes(me.id)).map(([g]) => g)[0];
  if (me.role === 'volunteer') line = mine.grade ? `You test <b>Gr ${mine.grade}</b>.${helpsG ? ' You <b>also run the sampling</b> in Gr ' + helpsG + ', guided by the ARC.' : ''}` : 'Your RC will place you in a grade.';
  else if (me.role === 'rc') line = c.lead === me.id ? 'You <b>lead the day</b>.' : `You <b>support the lead</b> and oversee <b>${mine.support ? 'Gr ' + mine.support : 'one grade (to be set)'}</b>.${leadsG ? ' You <b>lead the sampling</b> in Gr ' + leadsG + '.' : ''}`;
  else line = leadsG ? `You <b>lead the sampling</b> in Gr ${leadsG}.` : helpsG ? `You <b>run the sampling</b> in Gr ${helpsG}.` : 'You <b>oversee the sampling</b> and guide the test admins.';
  return `<div class="banner" style="background:var(--gold);color:var(--on-gold)"><b>Pilot day, ${esc(dayName(d.day))}:</b> ${esc(title(c.name))} with ${esc(c.regions.filter((r) => r !== me.region).map(title).join(''))}${c.start ? ' · starts ' + esc(c.start) : ''}. ${line} <a href="#pilot" data-tab="pilot"><b>Open Pilot day</b></a></div>`;
}
// On phones the long page introductions fold behind a small (i) so the real content starts higher
function collapseIntros() {
  document.querySelectorAll('#app .pagehead').forEach((h) => { const p = h.querySelector('p'), t = h.querySelector('h2'); if (!p || !t || t.querySelector('.ib') || (p.textContent || '').length < 70) return; p.classList.add('intro'); const b = document.createElement('button'); b.type = 'button'; b.className = 'ib'; b.dataset.act = 'introToggle'; b.setAttribute('aria-label', 'About this page'); b.setAttribute('title', 'About this page'); b.textContent = 'i'; t.appendChild(b); });
}
// ---- usage tracking (kept inside the system; only HQ sees the analysis) ----
const isPhone = () => (window.matchMedia && window.matchMedia('(max-width:720px)').matches) || /Mobi|Android|iPhone/i.test(navigator.userAgent);
function trackSend(tab, ms, open) {
  if (!S.who || S.viewAs || !S.code || !tab || tab === 'box' || tab === 'boxed') return; // the suggestion box is never counted, so nobody can tell who opened it
  try { fetch('/api/usage', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json', 'x-access-code': S.code }, body: JSON.stringify({ tab, ms, open: Boolean(open), dev: isPhone() ? 'm' : 'd' }) }).catch(() => {}); } catch { /* tracking never blocks the app */ }
}
function trackTab() {
  if (!S.who || S.viewAs) return; const t = S.tab; const T = (S.trk ||= { tab: null, t0: 0, opened: false });
  if (T.tab === t) return;
  if (T.tab) trackSend(T.tab, Date.now() - T.t0, false);
  T.tab = t; T.t0 = Date.now(); trackSend(t, 0, !T.opened); T.opened = true;
}
document.addEventListener('visibilitychange', () => { const T = S.trk; if (!T || !T.tab) return; if (document.hidden) { trackSend(T.tab, Date.now() - T.t0, false); T.t0 = 0; } else T.t0 = Date.now(); });
// ---- layouts by role, and "Arrange this page" for HQ admins ----
const layoutRole = () => (S.viewAs === 'public' || !S.who ? 'public' : isGuest() ? 'guest_' + S.who.profile : roleKey());
async function loadLayout() { try { S.layout = await api('/api/layouts'); } catch { S.layout = S.layout || { mine: {} }; } if (S.who) render(); }
const myLayout = () => (S.layout && S.layout.mine) || {};
function layoutTabs(tabs) {
  const L = myLayout().tabs; if (!L) return tabs; const hid = new Set(L.hidden || []); const keep = tabs.filter(([k]) => !hid.has(k) || (roleKey() === 'hq' && ['admin', 'today'].includes(k)));
  const ord = L.order || []; return keep.slice().sort((a, b) => { const ia = ord.indexOf(a[0]), ib = ord.indexOf(b[0]); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); }) || keep;
}
const slug = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
function pageCards() { return [...document.querySelectorAll('#app > .card, #app > details.colcard')].map((el) => ({ el, id: slug((el.querySelector(':scope > h3, :scope > summary') || {}).textContent || '') })).filter((c) => c.id); }
function applyLayout() {
  const cards = pageCards(); const A = S.arr && S.arr.on && S.arr.tab === S.tab ? S.arr : null;
  const L = A ? { order: A.order, hidden: A.hidden } : ((myLayout().pages || {})[S.tab] || {});
  const ord = L.order || [], hid = new Set(L.hidden || []);
  if (A) { A.ids = cards.map((c) => c.id); if (!A.order.length) A.order = A.ids.slice(); }
  const parent = document.getElementById('app'); const anchor = cards.length ? cards[0].el : null;
  if (cards.length && ord.length) { const sorted = cards.slice().sort((a, b) => { const ia = ord.indexOf(a.id), ib = ord.indexOf(b.id); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); }); sorted.forEach((c) => parent.insertBefore(c.el, null)); const tail = document.querySelector('#app > .arrbar'); void tail; }
  for (const c of cards) { c.el.classList.toggle('arr-hidden', hid.has(c.id) && Boolean(A)); c.el.hidden = hid.has(c.id) && !A; c.el.querySelectorAll(':scope > .arrctl').forEach((x) => x.remove()); if (A) { const d = document.createElement('div'); d.className = 'arrctl'; d.innerHTML = `<button data-act="arrMove" data-id="${c.id}" data-d="-1" aria-label="Move up">▲</button><button data-act="arrMove" data-id="${c.id}" data-d="1" aria-label="Move down">▼</button><button data-act="arrHide" data-id="${c.id}">${hid.has(c.id) ? 'Show' : 'Hide'}</button>`; c.el.prepend(d); } }
  const old = document.getElementById('arrbar'); if (old) old.remove();
  if (A) { const bar = document.createElement('div'); bar.id = 'arrbar'; bar.className = 'arrbar'; bar.innerHTML = `<b>Arranging this page for ${esc(({ hq: 'HQ', rc: 'coordinators', volunteer: 'volunteers', public: 'public visitors' })[A.role] || A.role)}.</b> Use ▲ ▼ to move a card and Hide to remove it from their view.<span class="sp"></span><button class="btn sm" data-act="arrSave">Save</button><button class="btn sm sec" data-act="arrReset">Reset to default</button><button class="btn sm ghost" data-act="arrOff">Cancel</button>${A.msg ? `<span class="m">${esc(A.msg)}</span>` : ''}`; parent.prepend(bar); }
}
function arrStart() { const cur = (myLayout().pages || {})[S.tab] || {}; S.arr = { on: true, tab: S.tab, role: layoutRole(), order: (cur.order || []).slice(), hidden: (cur.hidden || []).slice(), ids: [], msg: '' }; render(); }
async function arrAction(a, t) {
  const A = S.arr; if (!A) return;
  if (a === 'arrMove') { const o = A.order.length ? A.order : A.ids.slice(); const i = o.indexOf(t.dataset.id); const j = i + Number(t.dataset.d); if (i >= 0 && j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; A.order = o; } render(); }
  else if (a === 'arrHide') { const h = new Set(A.hidden); h.has(t.dataset.id) ? h.delete(t.dataset.id) : h.add(t.dataset.id); A.hidden = [...h]; render(); }
  else if (a === 'arrOff') { S.arr = null; render(); }
  else if (a === 'arrSave' || a === 'arrReset') { try { await api('/api/layouts', { method: 'POST', noView: true, body: a === 'arrReset' ? { role: A.role, tab: A.tab, reset: true } : { role: A.role, tab: A.tab, order: A.order, hidden: A.hidden } }); S.arr = null; await loadLayout(); toast(a === 'arrReset' ? 'Back to the default layout' : 'Layout saved'); } catch (e) { A.msg = e.message; render(); } }
}
// HQ desk: HQ works from its own sidebar of HQ pages on wide screens; field pages (My day, My work) are not part of it
const DESK_GROUPS = [['Today', ['today', 'together']], ['Field operations', ['hq', 'regions', 'plan', 'cover', 'map', 'pilot', 'practice']], ['Data quality', ['allq', 'patterns', 'qa', 'clean', 'phones', 'compare', 'explore']], ['People', ['people']], ['Communication', ['news', 'messages', 'questions', 'boxed']], ['Reports', ['reports', 'narr', 'payments']], ['System', ['admin', 'usage', 'help']]];
function renderSide(tabs, badge) {
  let side = document.getElementById('side'); const on = roleKey() === 'hq' && S.who && (!S.viewAs || /^hq:/.test(S.viewAs));
  document.body.classList.toggle('hqdesk', Boolean(on)); if (!on) { if (side) side.remove(); return; }
  if (!side) { side = document.createElement('aside'); side.id = 'side'; side.setAttribute('aria-label', 'HQ navigation'); document.body.appendChild(side); }
  const ok = new Set(tabs.map((t) => t[0])), lab = Object.fromEntries(tabs);
  const DO = { coordination: ['Today', 'Field operations', 'Data quality', 'People', 'Communication', 'Reports', 'System'], management: ['Today', 'Reports', 'People', 'Data quality', 'Field operations', 'Communication', 'System'], leadership: ['Today', 'Reports', 'Communication', 'Field operations', 'Data quality', 'People', 'System'] }[deskNow()];
  const DG = DO ? DESK_GROUPS.slice().sort((x, y) => (DO.indexOf(x[0]) < 0 ? 99 : DO.indexOf(x[0])) - (DO.indexOf(y[0]) < 0 ? 99 : DO.indexOf(y[0]))) : DESK_GROUPS;
  side.innerHTML = DG.map(([g, ks]) => { const items = ks.filter((k) => ok.has(k)); return items.length ? `<div class="sg"><h4>${esc(g)}</h4>${items.map((k) => `<button data-tab="${k}" class="${k === S.tab ? 'on' : ''}">${esc(lab[k] || k)}${badge(k)}</button>`).join('')}</div>` : ''; }).join('');
}
// ---------- The action box: everything that needs the person, in one place, in one look.
// Red = due today, late, or waiting more than 2 working days. Amber = due in the next 2 working days. Plain = needs you, nothing is due yet.
// act-pure-start
const actNow = () => new Date(Date.now() + 3 * 3600e3);
function actWd(a, b) { if (a === b) return 0; const s = a < b ? 1 : -1; let n = 0; let d = new Date(a + 'T00:00:00Z'); const end = new Date(b + 'T00:00:00Z').getTime(); let g = 0; while (d.getTime() !== end && g++ < 400) { d = new Date(d.getTime() + s * 864e5); const w = d.getUTCDay(); if (w !== 0 && w !== 6) n += s; } return n; }
function actToneDue(due, now = actNow()) { // due: 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM' (East Africa Time)
  const today = now.toISOString().slice(0, 10), d = String(due).slice(0, 10), timed = String(due).length > 10;
  if (timed ? now.toISOString().slice(0, 16) >= due : d < today) return { tone: 'red', label: 'Late' };
  if (d === today) return { tone: 'red', label: 'Due today' };
  const w = actWd(today, d); return w >= 1 && w <= 2 ? { tone: 'amber', label: 'Due soon' } : { tone: 'plain', label: 'To do' };
}
function actToneAge(since, now = actNow()) { const age = actWd(String(since).slice(0, 10), now.toISOString().slice(0, 10)); return age > 2 ? { tone: 'red', label: `Waiting ${age} days` } : { tone: 'plain', label: 'To do' }; }
const actRank = { red: 0, amber: 1, plain: 2 };
const actSort = (items) => items.slice().sort((a, b) => actRank[a.tone] - actRank[b.tone]);
// act-pure-end
function actQueryCounts() { // the same counts the old Queries bar used
  const me = S.who || {}; if (!S.ov || !S.ov.mine) return null; const fl = (S.ov.mine.flags || []).filter((f) => f.qk && isOpen(f)); if (!fl.length) return null;
  const act = fl.filter((f) => { const a = qAbility(f); return a.respond || a.review; }); const mine = act.filter((f) => qAbility(f).respond).length, rev = act.filter((f) => qAbility(f).review).length; if (!mine && !rev) return null;
  const oldest = act.map((f) => f.since || f.date).filter(Boolean).sort()[0] || null; return { mine, rev, oldest, vol: me.role === 'volunteer' };
}
function actItems() {
  const W = S.who; if (!W || S.viewAs) return []; const out = []; const hq = W.role === 'hq'; const T = S.tab;
  const add = (tone, label, text, btn) => out.push({ tone, label, text, btn });
  if (hq) { if (T !== 'today') for (const n of (S.br && S.br.needs) || []) { if (!n.act) continue; add(n.sev === 'bad' ? 'red' : n.sev === 'warn' ? 'amber' : 'plain', n.sev === 'bad' ? 'Urgent' : n.sev === 'warn' ? 'Please check' : 'To do', n.title, { act: 'bvGo', tab: n.act.tab, flt: n.act.filter, card: n.act.card, label: n.act.label || 'Open' }); } }
  else { const q = actQueryCounts(); if (q) { const t = q.oldest ? actToneAge(q.oldest) : { tone: 'amber', label: 'Due soon' }; add(t.tone === 'red' ? 'red' : 'amber', t.tone === 'red' ? t.label : 'Due soon', `Queries: ${[q.mine ? q.mine + ' to answer' : '', q.rev ? q.rev + ' waiting for your review' : ''].filter(Boolean).join(' · ')}`, q.vol ? { tab: 'queries', label: 'Open My queries' } : { act: 'goMineQ', label: 'Open Queries' }); } }
  const pd = S.ov && S.ov.plan_due; if (!hq && pd && !pd.locked) { const t = actToneDue(pd.deadline); add(t.tone, t.label, 'Your whole-field plan is not submitted. Notices to schools depend on it.', { tab: 'plan', label: 'Open Plan & calendar' }); }
  if (['rc', 'arc'].includes(W.role)) { cvBriefEnsure(); const b = S.cvBr; if (b && b.act && T !== 'cover') { const t = b.due ? actToneDue(b.due) : { tone: 'amber', label: 'Due soon' }; add(t.tone, t.label, [b.unclear ? `${b.unclear} day${b.unclear === 1 ? '' : 's'} ${b.unclear === 1 ? 'needs' : 'need'} you: choose who leads each school` : '', b.open ? `${b.open} past day${b.open === 1 ? '' : 's'} ${b.open === 1 ? 'needs' : 'need'} your answer${b.overdue ? ' (' + b.overdue + ' late)' : ''}` : ''].filter(Boolean).join(' · '), { tab: 'cover', label: 'Open Confirm days' }); } }
  if (['rc', 'arc'].includes(W.role) && T !== 'plan') { const b = S.cvBr; if (b && b.late_notices) add('red', 'Late', `${b.late_notices} notice${b.late_notices === 1 ? ' is' : 's are'} late: tell the ward officer and the head teacher now`, { tab: 'plan', label: 'Open Plan & calendar' }); }
  if (T !== 'news') { const un = unreadNews(); if (un.length) { const t = actToneAge(un[un.length - 1].sent_at); add(t.tone, t.label, `News: ${un[0].title}${un.length > 1 ? ' (and ' + (un.length - 1) + ' more)' : ''}`, { tab: 'news', label: 'Read' }); }
    const D = S.dm; if (!hq && D && D.unread) { const m = D.items.filter((x) => !x.read); const t = actToneAge((m[m.length - 1] || {}).at || actNow().toISOString()); add(t.tone, t.label, `${D.unread} new message${D.unread > 1 ? 's' : ''}${m[0] ? ': ' + m[0].from + ' - ' + m[0].text.slice(0, 50) : ''}`, { tab: 'news', label: 'Read' }); } }
  if (typeof boxReader === 'function' && boxReader() && T !== 'boxed' && S.bxSum && S.bxSum.unsaved > 0 && !S.bxHide) add('plain', 'To do', `Suggestion box: ${S.bxSum.unsaved} message${S.bxSum.unsaved === 1 ? '' : 's'} not saved to a file yet`, { tab: 'boxed', label: 'Open the box' });
  const ac = S.askC; if (ac && T !== 'ask' && T !== 'questions') { const n = ac.to_answer || 0, m2 = ac.mine_answered || 0; if (n) add('plain', 'To do', `${n} question${n === 1 ? '' : 's'} to answer`, { tab: hq ? 'questions' : 'ask', label: 'Open Questions' }); else if (m2) add('plain', 'To do', `${m2} answer${m2 === 1 ? '' : 's'} to your question${m2 === 1 ? '' : 's'}`, { tab: hq ? 'questions' : 'ask', label: 'Read' }); }
  return actSort(fwNeeds(out));
}
function actionBox() {
  const items = actItems(); if (!items.length) return ''; const worst = items[0].tone; const n = items.length;
  const row = (x) => `<div class="act-row ${x.tone}"><span class="act-pill ${x.tone === 'amber' ? 'warn' : x.tone === 'plain' ? 'plain' : ''}">${esc(x.label)}</span><span class="tx">${esc(x.text)}</span><button class="btn sm" ${x.btn.act ? `data-act="${esc(x.btn.act)}"` : ''} ${x.btn.tab ? `data-tab="${esc(x.btn.tab)}"` : ''} ${x.btn.flt ? `data-flt="${esc(x.btn.flt)}"` : ''} ${x.btn.card ? `data-card="${esc(x.btn.card)}"` : ''}><span class="lg">${esc(x.btn.label)}</span><span class="sh">Open</span> ›</button></div>`;
  const show = items.slice(0, 3), rest = items.slice(3);
  return `<div class="act-box ${worst}" role="alert"><div class="act-head">${worst === 'red' ? '⚠ ' : ''}${n === 1 ? '1 thing needs you' : n + ' things need you'}</div>${show.map(row).join('')}${rest.length ? `<details class="act-more"><summary>and ${rest.length} more ›</summary>${rest.map(row).join('')}</details>` : ''}</div>`;
}
// Pending work for an HQ person, on every page: reviews first, each button opens the work itself
function remBanner() {
  if (!S.who || S.who.role !== 'hq' || S.viewAs || S.tab === 'today' || !S.br || (S.who.level || 'admin') === 'viewer' || fwHeld()) return '';
  let until = 0; try { until = Number(store.get('kf_rem_until') || 0); } catch { /* ignore */ } if (Date.now() < until) return '';
  const pend = (S.br.needs || []).filter((n) => n.act && ['allq', 'clean', 'questions'].includes(n.act.tab) && /review|waits|wait|request|question|reply/i.test(n.title)); if (!pend.length) return '';
  const old = S.br.queries && S.br.queries.oldest >= 3;
  return `<div class="banner rem"><button class="xbtn" data-act="remSnooze" aria-label="Remind me again in an hour" title="Remind me again in an hour">×</button><b>${pend.length === 1 ? 'Something is waiting for you' : pend.length + ' things are waiting for you'}${old ? ' (the oldest for 3 or more days)' : ''}.</b><div class="acts">${pend.slice(0, 3).map((n) => `<button class="btn sm" data-act="bvGo" data-tab="${esc(n.act.tab)}" ${n.act.filter ? `data-flt="${esc(n.act.filter)}"` : ''}>${esc(n.title.length > 46 ? n.title.slice(0, 45) + '…' : n.title)} ›</button>`).join('')}</div></div>`;
}
function backBar() {
  if (!S.backTo || S.backTo === S.tab) return '';
  const nm = (TABS[roleKey()].find((t) => t[0] === S.backTo) || [])[1]; if (!nm) return '';
  return `<div class="backbar"><button class="btn sm" data-act="goBack" aria-label="Back to ${esc(nm)}">‹ Back to ${esc(nm)}</button></div>`;
}
function render() {
  trackTab();
  const tabs = layoutTabs(TABS[roleKey()].filter(([k]) => tabAllowed(k)));
  if (!tabs.find((t) => t[0] === S.tab)) { const st = startKey(); S.tab = st && tabs.find((t) => t[0] === st) ? st : tabs[0][0]; if (S.tab !== tabs[0][0] && !S.viewAs) { const want = S.tab; setTimeout(() => { if (S.tab === want) selectTab(want); }, 0); } }
  const badge = (k) => { if (fwHeld() && ['cover', 'ask', 'questions'].includes(k)) return ''; if (k === 'cover' && S.tab !== 'cover') { cvBriefEnsure(); const n = (S.cvBr && S.cvBr.act) || 0; return n ? ` <span class="nbadge" style="background:var(--bad);color:var(--bad-bg)">${n}</span>` : ''; } if (k === 'news' && S.tab !== 'news') { const n = unreadNews().length + ((S.dm && S.dm.unread) || 0); return n ? ` <span class="nbadge">${n}</span>` : ''; } if ((k === 'ask' || k === 'questions') && S.tab !== k && S.askC) { const n = (S.askC.to_answer || 0) + (S.askC.mine_answered || 0); return n ? ` <span class="nbadge">${n}</span>` : ''; } return ''; };
  let n2 = $('#nav2'); if (!n2) { n2 = document.createElement('nav'); n2.id = 'nav2'; n2.setAttribute('role', 'tablist'); $('#nav').after(n2); }
  const GRP = roleKey() === 'hq' ? HQ_GROUPS : GROUPS[roleKey()];
  if (GRP) {
    const ok = new Set(tabs.map((t) => t[0])), lab = Object.fromEntries(tabs);
    const groups = GRP.map(([g, ks]) => [g, ks.filter((k) => ok.has(k))]).filter(([, ks]) => ks.length);
    const cur = groups.find(([, ks]) => ks.includes(S.tab)) || groups[0];
    S.grpLast ||= {};
    $('#nav').innerHTML = groups.map(([g, ks]) => `<button role="tab" aria-selected="${g === cur[0]}" data-tab="${S.grpLast[g] && ks.includes(S.grpLast[g]) ? S.grpLast[g] : ks[0]}">${g}${ks.includes('news') ? badge('news') : ''}${ks.includes('cover') ? badge('cover') : ''}</button>`).join('');
    S.grpLast[cur[0]] = S.tab; bottomBar(groups, cur, badge);
    n2.innerHTML = cur[1].length > 1 ? cur[1].map((k) => `<button role="tab" aria-selected="${k === S.tab}" data-tab="${k}">${lab[k]}</button>`).join('') : ''; n2.hidden = cur[1].length < 2;
  } else { const bb = document.getElementById('bbar'); if (bb) bb.hidden = true; $('#nav').innerHTML = tabs.map(([k, t]) => `<button role="tab" aria-selected="${k === S.tab}" data-tab="${k}">${t}${badge(k)}</button>`).join(''); n2.innerHTML = ''; n2.hidden = true; }
  renderSide(tabs, badge);
  $('#who').innerHTML = whoHtml(); $('#gsb').hidden = !S.who;
  const pd = S.ov && S.ov.plan_due;
  let planBanner = '';
  if (pd && !pd.locked && !S.viewAs && !fwHeld()) {
    const left = Math.round((Date.parse(pd.deadline) - Date.parse(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10))) / 86400000);
    const msg = left > 0 ? `Submit your whole-field plan by ${dayName(pd.deadline)} (${left} day${left > 1 ? 's' : ''} left).` : left === 0 ? 'Your whole-field plan is due TODAY.' : `Your whole-field plan is overdue (it was due ${dayName(pd.deadline)}).`;
    planBanner = `<div class="banner ${left <= 0 ? 'bad' : ''}"><b>Plan not submitted.</b> ${left > 0 ? `Due ${dayName(pd.deadline)} (${left} day${left > 1 ? 's' : ''} left).` : left === 0 ? 'Due TODAY.' : 'Overdue.'} Notices to schools depend on it. <a href="#plan" data-tab="plan"><b>Open Plan &amp; calendar</b></a></div>`;
  }
  const un = S.tab !== 'news' && S.who && !S.viewAs ? unreadNews()[0] : null;
  const langBanner = S.who && S.who.role === 'volunteer' && S.tab === 'day' && !S.viewAs && LANG() === 'en' && !store.get('kf_lang_seen') ? '<div class="banner" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:180px"><b>Kiswahili?</b> Unaweza kutumia programu hii kwa Kiswahili. · You can use this app in Swahili.</span><button class="btn sm" data-act="langSw">Tumia Kiswahili</button><button class="btn sm ghost" data-act="langKeep">English</button></div>' : '';
  const newsBanner = un ? `<div class="banner" style="background:var(--surface2)"><b>News:</b> ${esc(un.title)} <a href="#news" data-tab="news"><b>Read</b></a></div>` : '';
  const kept = keepDrafts();
  $('#app').innerHTML = previewBanner() + lcBar() + langBanner + actionBox() + (S.tab === 'pilot' ? '' : pilotBanner()) + backBar() + VIEWS[S.tab]();
  restoreDrafts(kept);
  $('#gswrap').hidden = !S.who;
  applyLayout();
  collapseIntros();
  if (S.who && S.who.role === 'hq' && !S.viewAs) hydrateNotes();
  guestChrome(); fwPaint();
  enhanceCollapsible(); stackTables(); addBoxCard(); if (boxField() && S.bxOpen === undefined) loadBoxOpen();
  document.body.classList.toggle('hasbox', Boolean(boxField() && S.bxOpen)); // the top bar has one more icon, so the platform name gives way on a small phone
  aiRender();
}

// ---------- Today (HQ start page) ----------
// ---------- The HQ Bridge (the HQ landing page) ----------
S.bv ||= { region: 'all', partner: 'all', period: 'field', open: null, sort: ['pctT', -1], row: null, aud: 'ed', upd: null, views: null };
async function loadBridge(fresh) { if (S.brBusy) return S.brBusy; S.brBusy = (async () => { try { S.br = await api('/api/bridge' + (fresh ? '?fresh=1' : '')); S.brErr = null; } catch (e) { S.brErr = e.message; } S.brBusy = null; if (S.tab === 'today') render(); })(); return S.brBusy; }
function bvViews() { try { return JSON.parse(store.get('kf_bviews') || 'null') || [{ name: 'Everything', f: { region: 'all', partner: 'all', period: 'field' } }]; } catch { return [{ name: 'Everything', f: { region: 'all', partner: 'all', period: 'field' } }]; } }
const dl = (iso) => dayName(iso);
function bvRegs() {
  const o = S.ov; const pr = (S.pred && S.pred.regions) || {}; const cl = (S.br && S.br.clean.by_region) || {};
  return (o.regions || []).filter((r) => r.region !== 'DODOMA' && (S.bv.region === 'all' || r.region === S.bv.region) && (S.bv.partner === 'all' || partnerOf(r.region) === S.bv.partner)).map((r) => {
    const f = S.br.field; const planned = f.phase === 'during' ? (r.target * Math.max(0, f.day - 1)) / f.total : 0; /* only days already finished count against the plan */ const ser = (r.series || []).filter((x) => x[0] >= f.start); const last7 = ser.slice(-7).map((x) => x[1]);
    const c = cl[r.region] || { records: 0, not_clean: 0, open: 0, overdue: 0, late_notices: 0 };
    return { ...r, planned, pctT: r.target ? Math.round((100 * r.tested) / r.target) : 0, planPct: f.phase === 'during' ? Math.round((100 * Math.max(0, f.day - 1)) / f.total) : 0, last7, p: pr[r.region] ? pr[r.region].p_on_time : null, likely: pr[r.region] ? pr[r.region].likely : null, needs: pr[r.region] ? pr[r.region].needed_per_day : null, cleanPct: c.records ? Math.round(1000 * (1 - c.not_clean / c.records)) / 10 : null, openQ: c.open, overdue: c.overdue, late: c.late_notices, partner: partnerOf(r.region) };
  });
}
function bvTotals() {
  const regs = bvRegs(); const f = S.br.field; const o = S.ov; const pilot = S.bv.region === 'all' && S.bv.partner === 'all' ? ((o.regions || []).find((r) => r.region === 'DODOMA') || { tested: 0, target: 0, done: 0, total: 0 }) : { tested: 0, target: 0, done: 0, total: 0 };
  const tested = regs.reduce((a, r) => a + r.tested, 0) + pilot.tested, target = regs.reduce((a, r) => a + r.target, 0) + pilot.target, schools = regs.reduce((a, r) => a + r.total, 0) + pilot.total, done = regs.reduce((a, r) => a + r.done, 0) + pilot.done;
  const planned = regs.reduce((a, r) => a + r.planned, 0) + pilot.target * (f.phase === 'before' ? 1 : 1);
  const byDate = {}; for (const r of regs) for (const [d, n] of r.series || []) byDate[d] = (byDate[d] || 0) + n;
  const days = Object.keys(byDate).sort(); const lastN = (n) => days.slice(-n).reduce((a, d) => a + byDate[d], 0);
  return { regs, tested, target, schools, done, planned, today: byDate[(S.ov.today || '')] || 0, last7: lastN(7), byDate };
}
function bvStatus(T) {
  const f = S.br.field, c = S.br.clean;
  if (f.phase === 'before') return { k: 'good', t: 'ready' };
  if (f.phase === 'during' && f.left === 0) return T.done >= T.schools ? { k: 'good', t: 'all schools complete' } : { k: 'warn', t: (T.schools - T.done) + ' school' + (T.schools - T.done === 1 ? '' : 's') + ' left' };
  if (f.phase === 'during') { const gap = T.planned ? (T.tested - T.planned) / T.planned : 0; return gap > -0.03 ? { k: 'good', t: 'on track' } : gap > -0.12 ? { k: 'warn', t: 'watch' } : { k: 'bad', t: 'behind' }; }
  const cl = S.br.milestones.find((m) => m.id === 'cleaning'); return c.rate >= 99.5 ? { k: 'good', t: 'closing well' } : cl && cl.days_left < 0 ? { k: 'bad', t: 'cleaning late' } : { k: 'warn', t: 'cleaning' };
}
const bvProj = () => { const pr = S.pred || {}, nat = pr.national; return nat && nat.likely && (nat.plan_finish || (S.br.field.day >= 3 && !pr.pre_field)) ? nat : null; };
function bvSentence(T, st) {
  const f = S.br.field, c = S.br.clean, pr = S.pred || {}, nat = pr.national; const pct0 = T.target ? Math.round((100 * T.tested) / T.target) : 0;
  if (f.phase === 'before') return `<b>Field work starts ${esc(dl(f.start))}</b> (${f.to_start} working day${f.to_start === 1 ? '' : 's'}). The pilot day is done: ${fmt(T.tested)} of ${fmt(T.target)} pupils tested so far. ${bvProj() ? `Following this year's plan, the last school finishes around <b>${esc(dl(bvProj().likely))}</b>.` : 'No finish projection until a region has a locked plan or three field days of data.'}`;
  const behind = T.regs.filter((r) => r.p != null && r.p < 50).map((r) => title(r.region)); const gap = Math.round(T.tested - T.planned);
  if (f.phase === 'during' && f.day <= 1) return `<b>Day 1 is under way.</b> ${fmt(T.tested)} of ${fmt(T.target)} pupils tested so far (the pilot day included). The pace is judged from the end of day 1.${bvProj() ? ` Following this year's plan, the last school finishes around <b>${esc(dl(bvProj().likely))}</b>.` : ''}`;
  if (f.phase === 'during' && f.left === 0) { const left = T.schools - T.done; const names = T.regs.filter((r) => r.total - r.done > 0).map((r) => title(r.region)); return `<b>The ${esc(dl(f.end))} target for school visits has passed.</b> ${fmt(T.done)} of ${fmt(T.schools)} schools are complete and ${fmt(T.tested)} of ${fmt(T.target)} pupils are tested (${pct0}%). ${left > 0 ? fmt(left) + ' school' + (left > 1 ? 's' : '') + ' still to finish' + (names.length ? ' (' + names.join(', ') + ')' : '') + '; schools close ' + esc(dl(f.school_close)) + '. ' : 'Every school is complete. '}Data is <b>${c.rate}%</b> clean (target 95%).`; }
  if (f.phase === 'during') return `<b>${fmt(T.tested)} of ${fmt(T.target)} pupils tested (${pct0}%)</b>, ${gap >= 0 ? fmt(gap) + ' ahead of plan' : fmt(-gap) + ' behind plan'}. ${bvProj() ? `Following the plan and how well it is being kept, the last school finishes around <b>${esc(dl(nat.likely))}</b> (range ${esc(shortDate(nat.earliest))} to ${esc(shortDate(nat.latest))}). ` : ''}${behind.length ? behind.length + ' region' + (behind.length > 1 ? 's are' : ' is') + ' unlikely to finish on time: ' + behind.join(', ') + '. ' : ''}Data is <b>${c.rate}%</b> clean (target 95%).`;
  return `<b>Field work has closed.</b> ${fmt(T.tested)} of ${fmt(T.target)} pupils tested. Data is ${c.rate}% clean with ${S.br.queries.open} checks still open.`;
}
function bvBar(v, plan, max, cls) { return `<div class="bvbar"><i style="width:${Math.min(100, (100 * v) / (max || 1))}%"></i>${plan ? `<b style="left:${Math.min(100, (100 * plan) / (max || 1))}%"></b>` : ''}</div>`; }
function bvKpis(T) {
  const b = S.br, f = b.field, c = b.clean, q = b.queries; const o = S.ov;
  let same = 0, sn = 0; for (const a of o.admins || []) { const x = a.sub_all; if (x) { same += x.same || 0; sn += x.n || 0; } } const samePct = sn ? Math.round((100 * same) / sn) : null;
  let dn = 0, od = 0; for (const cc of o.coordinators || []) { const l = cc.led || {}; dn += l.done || 0; od += (l.done || 0) + (l.other_day || 0) + (l.missed || 0); } const visitPct = od ? Math.round((100 * dn) / od) : null;
  const pill = (k, t) => `<span class="pill ${k}">${k === 'good' ? '✓' : k === 'warn' ? '!' : '▲'} ${t}</span>`;
  const tst = f.phase === 'during' ? (T.tested >= T.planned * 0.97 ? ['good', 'on plan'] : T.tested >= T.planned * 0.88 ? ['warn', 'behind plan'] : ['bad', 'behind']) : ['good', f.phase === 'before' ? 'not started' : 'closed'];
  const rng = S.bv.period === 'custom' ? Object.entries(T.byDate).filter(([d]) => d >= (S.bv.from || '0') && d <= (S.bv.to || '9')).reduce((a, [, n]) => a + n, 0) : 0;
  const per = S.bv.period === 'today' ? `+${fmt(T.today)} today` : S.bv.period === '7d' ? `+${fmt(T.last7)} in 7 days` : S.bv.period === 'custom' ? `+${fmt(rng)} ${esc(shortDate(S.bv.from || S.ov.today))} to ${esc(shortDate(S.bv.to || S.ov.today))}` : `plan ${T.target ? Math.round((100 * T.planned) / T.target) : 0}%`;
  const cards = [
    ['tested', 'Pupils tested', `${fmt(T.tested)}<small> / ${fmt(T.target)}</small>`, `${T.target ? Math.round((100 * T.tested) / T.target) : 0}% · ${per}`, bvBar(T.tested, T.planned, T.target), tst],
    ['schools', 'Schools complete', `${T.done}<small> / ${T.schools}</small>`, `${T.schools ? Math.round((100 * T.done) / T.schools) : 0}% of schools`, bvBar(T.done, f.phase === 'during' ? (T.schools * Math.max(0, f.day - 1)) / f.total : 0, T.schools), ['good', 'by plan']],
    ['clean', 'Data clean rate', `${c.rate}<small>%</small>`, `target 95% · ${c.not_clean} records not clean`, bvBar(c.rate, 95, 100), c.rate >= 95 ? ['good', 'on target'] : c.rate >= 85 ? ['warn', 'below target'] : ['bad', 'low']],
    ['queries', 'Checks open', `${q.open}<small> open</small>`, `${q.waiting} waiting · ${q.team + q.hq1 + q.final} in review · oldest ${q.oldest} d`, '', q.overdue ? ['bad', q.overdue + ' overdue'] : q.open > 20 ? ['warn', 'backlog'] : ['good', 'in hand']],
    ['send', 'Sent the same day', samePct == null ? '–' : `${samePct}<small>%</small>`, `target 95%${visitPct != null ? ' · visits on the planned day ' + visitPct + '%' : ''}`, samePct == null ? '' : bvBar(samePct, 95, 100), samePct == null ? ['good', 'no data yet'] : samePct >= 95 ? ['good', 'on target'] : samePct >= 80 ? ['warn', 'below target'] : ['bad', 'low']],
    ['people', 'People active today', `${b.people.active_today}<small> / ${b.people.total}</small>`, `${b.people.alerts_on} with alerts on · ${b.questions.hq} question${b.questions.hq === 1 ? '' : 's'}`, bvBar(b.people.active_today, 0, b.people.total), b.people.active_today >= b.people.total * 0.7 ? ['good', 'busy'] : ['warn', 'quiet']],
  ];
  const act = (label, tab, extra) => `<button class="btn sm" data-act="bvGo" data-tab="${tab}" ${extra || ''}>${label}</button>`;
  const lowRegs = T.regs.slice().sort((a, b2) => a.pctT - b2.pctT).slice(0, 5);
  const panels = {
    tested: `<h4>Lowest regions</h4>${lowRegs.map((r) => `<div class="flag"><i class="st ${r.p != null && r.p < 50 ? 'bad' : 'warn'}"></i><div style="flex:1"><b>${lk('region', r.region, title(r.region))}</b> <span class="m">${esc(r.partner)}</span><span>${fmt(r.tested)} of ${fmt(r.target)} (${r.pctT}%) · ${r.needs != null ? 'needs ' + r.needs + ' schools a day' : ''}</span></div>${act('Region', 'regions')}</div>`).join('') || '<div class="empty">Nothing yet.</div>'}`,
    schools: `<h4>Schools complete by region</h4>${T.regs.slice().sort((a, b2) => a.done / a.total - b2.done / b2.total).slice(0, 6).map((r) => `<div class="flag"><i class="st good"></i><div style="flex:1"><b>${lk('region', r.region, title(r.region))}</b><span>${r.done} of ${r.total} complete</span></div>${act('Plan', 'plan')}</div>`).join('')}`,
    clean: `<h4>What holds the clean rate down</h4>${c.by_type.slice(0, 6).map((t) => `<div class="flag"><i class="st ${t.records > 20 ? 'bad' : 'warn'}"></i><div style="flex:1"><b>${esc(FLAG_LABEL[t.type] || t.type)}</b><span>${t.checks} check${t.checks === 1 ? '' : 's'}${t.records ? ' · ' + t.records + ' records' : ''}</span></div>${act('Open', 'allq', `data-f="${esc(t.type)}"`)}</div>`).join('') || '<div class="empty">No open checks.</div>'}<div class="m" style="margin-top:6px">Clean = records with no open check and no pending correction, as a share of all records. ${c.pending_records ? c.pending_records + ' records are inside edit or delete requests. ' : ''}${c.edited ? c.edited + ' edited-after-sending checks are open until approved.' : ''}</div>`,
    queries: `<h4>Who the ball is with</h4>${[['Waiting for the person to reply', q.waiting, 'allq', q.overdue ? 'bad' : 'warn'], ['Team review (RC or ARC)', q.team, 'allq', 'warn'], ['First HQ review (Joram)', q.hq1, 'allq', 'warn'], ['Final approval (Mundo)', q.final, 'allq', 'good']].map(([n, v, tab, k]) => `<div class="flag"><i class="st ${v ? k : 'good'}"></i><div style="flex:1"><b>${n}</b><span>${v} check${v === 1 ? '' : 's'}</span></div>${v ? act('Open', tab) : ''}</div>`).join('')}<div class="m" style="margin-top:6px">First reply takes ${q.median_first_reply ?? 'n/a'} days (median, from the visit). ${q.requests.joram + q.requests.mundo} edit or delete requests are waiting.</div>`,
    send: `<h4>Where sending is slowest</h4><div class="m">Per person: Reports > Who sends records early. ${visitPct != null ? 'Visits on the planned day: ' + visitPct + '%.' : ''}</div><div style="margin-top:6px">${act('Open the report', 'reports')} ${act('Open phones', 'phones')}</div>`,
    people: `<h4>Who is using the app</h4><div class="m">${b.people.active_today} of ${b.people.total} opened it today; ${b.people.alerts_on} have alerts on. ${b.questions.hq} question${b.questions.hq === 1 ? '' : 's'} wait for HQ.</div><div style="margin-top:6px">${tabAllowed('usage') ? act('Usage & analytics', 'usage') : ''} ${tabAllowed('questions') ? act('Questions', 'questions') : ''}</div>`,
  };
  return `<div class="grid kpis" id="bvk">${cards.map(([k, l, v, t2, bar, st]) => `<button class="kpi bvk s-${st[0]}" data-act="bvK" data-k="${k}" aria-expanded="${S.bv.open === k}"><span class="l">${l}</span><span class="v num">${v}</span><span class="t">${t2}</span>${bar}<span>${pill(st[0], st[1])} <span class="t">${S.bv.open === k ? 'tap to close' : 'tap to open here'}</span></span></button>`).join('')}</div>${S.bv.open ? `<div class="bvpanel"><button class="xbtn" data-act="bvK" data-k="${S.bv.open}" aria-label="Close">×</button>${panels[S.bv.open]}</div>` : ''}`;
}
function bvNeeds() {
  const items = [...S.br.needs]; const m = (S.notesIdx && S.notesIdx.mentions) || [];
  for (const n of m) items.push({ sev: 'warn', title: `${n.by} tagged you in a note`, text: n.text.slice(0, 140), act: { seen: n.id, label: 'Got it' } });
  if (!items.length) return '<div class="empty">Nothing needs you right now.</div>';
  const rank = { bad: 0, warn: 1, good: 2 }; items.sort((a, b) => (rank[a.sev] ?? 1) - (rank[b.sev] ?? 1));
  return items.map((x) => `<div class="flag"><i class="st ${x.sev}"></i><div style="flex:1;min-width:0"><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div>${x.act ? (x.act.seen ? `<button class="btn sm sec" data-act="ntSeen" data-id="${esc(x.act.seen)}">${x.act.label}</button>` : `<button class="btn sm ${x.sev === 'bad' ? '' : 'sec'}" data-act="bvGo" data-tab="${esc(x.act.tab || '')}" ${x.act.card ? `data-card="${esc(x.act.card)}"` : ''} ${x.act.filter ? `data-flt="${esc(x.act.filter)}"` : ''} ${x.act.region ? `data-region="${esc(x.act.region)}"` : ''}>${esc(x.act.label)}</button>`) : ''}</div>`).join('');
}
// timeline: cumulative pupils tested against the plan, the finish range and the milestones (including those after field work)
function bvTimeline(T) {
  const f = S.br.field, ms = S.br.milestones; const lastMs = ms.reduce((m, x) => (x.date > m ? x.date : m), f.end);
  const wd = []; for (let d = f.start; d <= lastMs; d = addIso(d, 1)) if (!/^(0|6)$/.test(String(new Date(d + 'T00:00:00Z').getUTCDay()))) wd.push(d);
  const idx = (iso) => { const k = wd.findIndex((d) => d >= iso); return k < 0 ? wd.length - 1 : k; };
  const W = 760, H = 310, mg = { l: 50, r: 16, t: 56, b: 34 }, iw = W - mg.l - mg.r, ih = H - mg.t - mg.b; const N = wd.length - 1; const target = T.target; const maxY = Math.ceil((target * 1.05) / 5000) * 5000 || 5000;
  const X = (i) => mg.l + (i / N) * iw, Y = (v) => mg.t + ih - (v / maxY) * ih;
  const base = T.tested - Object.entries(T.byDate).filter(([d]) => d >= f.start).reduce((a, [, n]) => a + n, 0); let cum = base; const pts = [[0, Math.max(0, base)]]; const today = S.ov.today || '';
  wd.forEach((d, i) => { if (d <= today) { cum += T.byDate[d] || 0; pts.push([i, cum]); } });
  const ti = pts[pts.length - 1][0]; let g = ''; for (let v = 0; v <= maxY; v += 5000) g += `<line x1="${mg.l}" x2="${W - mg.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${mg.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11">${v / 1000}k</text>`;
  const ticks = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45].filter((k) => k <= N).map((k) => `<text x="${X(k)}" y="${H - 14}" text-anchor="middle" font-size="11">${esc(shortDate(wd[k]))}</text>`).join('');
  const closeI = idx(f.end); const pr = S.pred || {}, nat = pr.national; let cone = '';
  if (f.phase !== 'after' && bvProj() && target) { const e = idx(nat.earliest), l = idx(nat.likely), la = idx(nat.latest); const nowV = pts[pts.length - 1][1]; /* range comes from this year's plan, then this year's pace */ cone = `<polygon points="${X(ti)},${Y(nowV)} ${X(e)},${Y(target)} ${X(la)},${Y(target)}" fill="var(--teal)" opacity=".25"/><line x1="${X(ti)}" y1="${Y(nowV)}" x2="${X(l)}" y2="${Y(target)}" stroke="var(--teal)" stroke-width="2" stroke-dasharray="5 4"/>`; }
  const byD = {}; for (const m of ms) (byD[m.date] ||= []).push(m); const short = { field_close: 'Field closes', cleaning: 'Cleaning done', payments: 'Payments done', reports: 'Reports ready', mgmt: 'Management report' };
  const mk = [{ i: 0, n: 'Field starts' }, ...Object.entries(byD).sort().map(([d, l]) => ({ i: idx(d), n: l.map((m) => short[m.id] || m.label.split(' ').slice(0, 2).join(' ')).join(' + '), d, after: d > f.end }))];
  const marks = mk.map((m, k) => `<line x1="${X(m.i)}" x2="${X(m.i)}" y1="${mg.t - 6 + (k % 4) * 0}" y2="${mg.t + ih}" stroke="var(--gold)" stroke-width="2" ${m.after ? 'stroke-dasharray="4 3"' : ''}/><text x="${X(m.i)}" y="${mg.t - 30 + (k % 4) * 12}" text-anchor="${X(m.i) > W - 170 ? 'end' : m.i === 0 ? 'start' : 'middle'}" font-size="10.5" font-weight="700">${esc(m.n)}${m.d ? ' ' + esc(shortDate(m.d)) : ''}</text>`).join('');
  const line = pts.map(([i, v]) => `${X(i)},${Y(v)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Cumulative pupils tested, plan, finish range and milestones"><rect x="${X(closeI)}" y="${mg.t}" width="${Math.max(0, X(N) - X(closeI))}" height="${ih}" fill="var(--surface2)"/><text x="${(X(closeI) + X(N)) / 2}" y="${mg.t + ih - 10}" text-anchor="middle" font-size="11">after field work</text>${g}${ticks}<line x1="${X(0)}" y1="${Y(0)}" x2="${X(closeI)}" y2="${Y(target)}" stroke="var(--ink3)" stroke-width="1.6" stroke-dasharray="6 4"/>${cone}<polyline points="${line}" fill="none" stroke="var(--ink)" stroke-width="2.4" stroke-linejoin="round"/><circle cx="${X(ti)}" cy="${Y(pts[pts.length - 1][1])}" r="5" fill="var(--ink)" stroke="var(--surface)" stroke-width="2"/>${marks}<line x1="${X(ti)}" x2="${X(ti)}" y1="${mg.t}" y2="${mg.t + ih}" stroke="var(--ink3)"/><text x="${X(ti) + 4}" y="${mg.t + ih - 6}" font-size="11">today</text></svg><div class="legend"><span><i style="background:var(--ink)"></i>Actual</span><span><i style="background:var(--ink3)"></i>Plan</span><span><i style="background:var(--teal);opacity:.4"></i>Finish range at today's pace</span><span><i style="background:var(--gold)"></i>Milestone (dashed = after field work)</span></div>`;
}
const addIso = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function bvSpark(arr, w = 84, h = 22) { if (!arr.length) return '<span class="m">no tests yet</span>'; const mx = Math.max(1, ...arr); const pts = arr.map((v, i) => `${(i / Math.max(1, arr.length - 1)) * (w - 4) + 2},${h - 3 - (v / mx) * (h - 6)}`).join(' '); return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--teal)" stroke-width="1.8"/></svg>`; }
function bvBoard(T) {
  const [k, dir] = S.bv.sort; const rows = T.regs.slice().sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k]) * -dir : ((a[k] ?? -1) - (b[k] ?? -1)) * dir));
  const th = (key, lab, cls = '') => `<th class="${cls}" style="cursor:pointer" data-act="bvSort" data-k="${key}">${lab}${S.bv.sort[0] === key ? (S.bv.sort[1] > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const pill = (v, hi, lo) => (v == null ? '<span class="m">–</span>' : `<span class="pill ${v >= hi ? 'good' : v >= lo ? 'warn' : 'bad'}">${v >= hi ? '✓' : v >= lo ? '!' : '▲'} ${v}%</span>`);
  return `<div class="tbl"><table class="dt"><thead><tr>${th('region', 'Region')}${th('partner', 'Partner')}${th('pctT', 'Tested against target')}<th>7-day pace</th>${th('p', 'On time', 'r')}${th('likely', 'Finish', 'r')}${th('cleanPct', 'Clean', 'r')}${th('openQ', 'Checks', 'r')}${th('overdue', 'Overdue', 'r')}${th('late', 'Late notices', 'r')}</tr></thead><tbody>${rows.map((r) => `<tr class="click ${S.bv.row === r.region ? 'on' : ''}" data-act="bvRow" data-r="${r.region}"><td><b>${esc(title(r.region))}</b></td><td>${esc(r.partner)}</td><td style="min-width:150px"><span class="num">${r.pctT}%</span> <span class="m num">(${fmt(r.tested)})</span>${bvBar(r.tested, r.planned, r.target)}</td><td>${bvSpark(r.last7)}</td><td class="r">${pill(r.p, 80, 45)}</td><td class="r num">${r.likely ? esc(shortDate(r.likely)) : '–'}</td><td class="r">${pill(r.cleanPct == null ? null : Math.round(r.cleanPct), 95, 85)}</td><td class="r num">${r.openQ}</td><td class="r num">${r.overdue || 0}</td><td class="r num">${r.late}</td></tr>${S.bv.row === r.region ? `<tr class="bvx"><td colspan="10"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="xbtn" data-act="bvRow" data-r="${r.region}" aria-label="Close">×</button><div class="m" style="flex:1;min-width:220px"><b>${esc(title(r.region))}</b> · ${esc(r.partner)} · ${r.done} of ${r.total} schools complete${r.needs != null ? ' · needs ' + r.needs + ' schools a day' : ''}<br>Predicted finish ${r.likely ? esc(shortDate(r.likely)) : 'n/a'} · clean ${r.cleanPct == null ? 'n/a' : r.cleanPct + '%'} · ${r.openQ} open checks, ${r.overdue || 0} overdue · ${r.late} late notices</div><button class="btn sm" data-open="region:${esc(r.region)}">Open region (message, notes)</button><button class="btn sm sec" data-act="bvGo" data-tab="allq" data-region="${esc(r.region)}">Checks (${r.openQ})</button><button class="btn sm sec" data-act="bvGo" data-tab="plan" data-region="${esc(r.region)}">Plan and notices</button></div></td></tr>` : ''}`).join('')}</tbody></table></div>`;
}
function bvClean() {
  const q = S.br.queries, c = S.br.clean, fu = q.funnel; const steps = [['Checks raised', fu.raised], ['Answered', fu.answered], ['Team reviewed', fu.team], ['First HQ review', fu.hq1], ['Approved', fu.approved]]; const mx = Math.max(1, fu.raised);
  const ages = [['0 to 1 day', q.ages[0]], ['2 days', q.ages[1]], ['3 to 5 days', q.ages[2]], ['6 days or more', q.ages[3]]]; const am = Math.max(1, ...q.ages);
  const cl = S.br.milestones.find((m) => m.id === 'cleaning');
  return `<div class="funnel2">${steps.map(([n, v]) => `<div class="f2"><span>${n}</span><div class="bvbar"><i style="width:${Math.max(2, (100 * v) / mx)}%"></i></div><b class="num">${v}</b></div>`).join('')}</div><h4 style="margin:12px 0 4px">Open checks by age</h4>${ages.map(([n, v], i) => `<div class="f2"><span>${n}</span><div class="bvbar ${i === 3 ? 'bad' : i === 2 ? 'warn' : ''}"><i style="width:${(100 * v) / am}%"></i></div><b class="num">${v}</b></div>`).join('')}
  <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:10px"><div class="note"><b>${q.median_first_reply == null ? 'n/a' : q.median_first_reply + (q.median_first_reply === 1 ? ' day' : ' days')}</b><br>median to a first reply</div><div class="note"><b>${q.median_to_approve == null ? 'n/a' : q.median_to_approve + (q.median_to_approve === 1 ? ' day' : ' days')}</b><br>median to approval</div><div class="note"><b>${q.clean_by ? esc(dl(q.clean_by)) : 'n/a'}</b><br>backlog clears at ${q.closed_per_day} a day${cl ? ' (deadline ' + esc(shortDate(cl.date)) + ')' : ''}</div><div class="note"><b>${c.payment_ready} of ${c.complete}</b><br>complete schools ready for the payment calculation</div></div>`;
}
function bvWarn(T) {
  const w = [...S.br.warnings]; for (const r of T.regs) { if (r.last7.length >= 7) { const a = r.last7.slice(-3).reduce((x, y) => x + y, 0) / 3, b = r.last7.slice(0, 4).reduce((x, y) => x + y, 0) / 4; if (b > 0 && a < 0.75 * b) w.push({ sev: 'warn', title: `${title(r.region)} pace fell ${Math.round(100 - (100 * a) / b)}% in the last 3 days`, text: 'Ask the RC what changed (rain, travel, a team away).', act: { region: r.region, label: 'Open region' } }); } }
  if (!w.length) return '<div class="empty">Nothing above the line.</div>';
  return w.slice(0, 8).map((x) => `<div class="flag"><i class="st ${x.sev}"></i><div style="flex:1;min-width:0"><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div>${x.act ? (x.act.region && !x.act.tab ? `<button class="btn sm sec" data-open="region:${esc(x.act.region)}">${esc(x.act.label)}</button>` : `<button class="btn sm sec" data-act="bvGo" data-tab="${esc(x.act.tab)}" ${x.act.card ? `data-card="${esc(x.act.card)}"` : ''} ${x.act.filter ? `data-flt="${esc(x.act.filter)}"` : ''}>${esc(x.act.label)}</button>`) : ''}</div>`).join('');
}
function bvTargets(T) {
  const b = S.br, f = b.field, c = b.clean; const adm = hqLevel() === 'admin'; const edm = hqLevel() !== 'viewer';
  const row = (n, tg, now, proj, k, owner, date) => `<tr class="click ${S.bv.trow === n ? 'on' : ''}" data-act="bvTRow" data-id="${esc(n)}"><td><b>${n}</b></td><td class="r num">${tg}</td><td class="r num">${now}</td><td class="r num">${proj}</td><td><span class="pill ${k}">${k === 'good' ? '✓ on track' : k === 'warn' ? '! watch' : '▲ behind'}</span></td><td>${esc(owner)}</td><td>${esc(date)}</td></tr>${S.bv.trow === n ? `<tr class="bvx"><td colspan="7"><button class="xbtn" data-act="bvTRow" data-id="${esc(n)}" aria-label="Close">×</button><b>${n}</b>: target ${tg}, now ${now}${proj ? ', projected ' + esc(proj) : ''}. Owner: ${esc(owner)}. Date: ${esc(date)}.</td></tr>` : ''}`;
  let same = 0, sn = 0; for (const a of S.ov.admins || []) { const x = a.sub_all; if (x) { same += x.same || 0; sn += x.n || 0; } } const samePct = sn ? Math.round((100 * same) / sn) : null; const nat = S.pred && S.pred.national;
  const fld = [row('Pupils tested', fmt(T.target), fmt(T.tested), bvProj() ? `by ${shortDate(nat.likely)}` : 'needs a plan', T.tested >= T.planned * 0.97 || f.phase === 'before' ? 'good' : T.tested >= T.planned * 0.88 ? 'warn' : 'bad', 'Regional Coordinators', shortDate(f.end)), row('Schools complete', T.schools, T.done, '', 'good', 'Regional Coordinators', shortDate(f.end)), row('Sent the same day', '95%', samePct == null ? '–' : samePct + '%', '', samePct == null || samePct >= 95 ? 'good' : samePct >= 80 ? 'warn' : 'bad', 'Regional Coordinators', 'ongoing'), row('Data clean rate', '95%', c.rate + '%', '', c.rate >= 95 ? 'good' : c.rate >= 85 ? 'warn' : 'bad', 'HQ', 'ongoing')].join('');
  const after = b.milestones.filter((m) => m.id !== 'field_close').map((m) => { const k = m.status === 'done' ? 'good' : m.days_left < 0 ? 'bad' : m.days_left < 7 && m.status === 'not started' ? 'warn' : 'good'; const st = edm ? `<select data-ms="${esc(m.id)}" aria-label="Status of ${esc(m.label)}">${['not started', 'in progress', 'done'].map((s) => `<option ${m.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` : esc(m.status); return `<tr class="click ${S.bv.trow === m.id ? 'on' : ''}" data-act="bvTRow" data-id="${esc(m.id)}"><td><b>${esc(m.label)}</b></td><td class="r num">${esc(shortDate(m.date))}</td><td class="r num">${m.days_left >= 0 ? m.days_left + ' days' : Math.abs(m.days_left) + ' days late'}</td><td>${st}</td><td><span class="pill ${k}">${k === 'good' ? '✓' : k === 'warn' ? '!' : '▲'} ${m.status === 'done' ? 'done' : m.days_left < 0 ? 'late' : 'ahead'}</span></td><td>${esc(m.owner)}</td></tr>${S.bv.trow === m.id ? `<tr class="bvx"><td colspan="6"><button class="xbtn" data-act="bvTRow" data-id="${esc(m.id)}" aria-label="Close">×</button><b>${esc(m.label)}</b>: ${esc(shortDate(m.date))} (${m.days_left >= 0 ? m.days_left + ' days left' : Math.abs(m.days_left) + ' days late'}), status ${esc(m.status)}, owner ${esc(m.owner)}.</td></tr>` : ''}`; }).join('');
  return `<div class="tbl"><table class="dt"><thead><tr><th>By the end of field work</th><th class="r">Target</th><th class="r">Now</th><th class="r">Projected</th><th>Status</th><th>Owner</th><th>Date</th></tr></thead><tbody>${fld}</tbody></table></div><div class="tbl" style="margin-top:10px"><table class="dt"><thead><tr><th>After field work</th><th class="r">Date</th><th class="r">Left</th><th>Status</th><th>Signal</th><th>Owner</th></tr></thead><tbody>${after}</tbody></table></div>${edm ? `<details class="fd" style="margin-top:8px"><summary>Change dates</summary>${b.milestones.filter((m) => m.id !== 'field_close').map((m) => `<label class="m" style="display:flex;gap:8px;align-items:center;margin:4px 0"><span style="flex:1">${esc(m.label)}</span><input type="date" data-msd="${esc(m.id)}" value="${esc(m.date)}"></label>`).join('')}${adm ? `<label class="m" style="display:flex;gap:8px;margin-top:6px"><input type="checkbox" id="bvEdMail" ${S.bv.edMail === false ? '' : 'checked'}> Email Michael the Monday draft at 07:00</label>` : ''}</details>` : ''}<div class="m" style="margin-top:6px">Dates and statuses can be changed by an HQ Admin or Editor right here. Cleaning is due ${S.br.milestones.find((m) => m.id === 'cleaning') ? esc(shortDate(S.br.milestones.find((m) => m.id === 'cleaning').date)) : ''}, before field work closes: records sent after that date need a final sweep.</div>`;
}
function bvUpdateCard() {
  const U = S.bv.upd; const auds = { ed: 'ED: Monday one-on-one', board: 'Board (after the program)', funder: 'Funders (after the program)', gov: 'Government (after the program)' };
  const snaps = S.bv.snaps || [];
  return `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><label class="m">For <select id="bvAud">${Object.entries(auds).map(([k, v]) => `<option value="${k}" ${S.bv.aud === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><span class="note">${S.bv.aud === 'ed' ? 'A draft is made every Monday at 07:00 and emailed to Michael. Edit it here before the one-on-one.' : 'Aggregate only: no names, no queue details. Share after the program ends.'}</span></div><textarea id="bvText" rows="12" style="width:100%" aria-label="Management update text">${esc(U ? U.text : 'Loading…')}</textarea><div class="acts" style="margin-top:8px"><button class="btn" data-act="bvCopy">Copy text</button><button class="btn sec" data-act="bvDownload">Download (.txt)</button><button class="btn sec" data-act="bvSave">Save as the update for this week</button><button class="btn ghost" data-act="bvReload">Rewrite from the numbers</button></div><span class="m" id="bvMsg"></span>${snaps.length ? `<h4 style="margin:12px 0 4px">Earlier updates</h4>${snaps.slice(0, 5).map((x) => `<div class="m"><b>${esc(fmtAt(x.at))}</b> · ${esc(auds[x.audience] || x.audience)}${x.draft ? ' · Monday draft' : ''} <button class="btn sm ghost" data-act="bvLoad" data-id="${esc(x.id)}">Load</button></div>`).join('')}` : ''}`;
}
const DESKS = { coordination: 'Coordination', management: 'Management', leadership: 'Leadership', systems: 'Systems' };
const deskNow = () => { if (S.viewAs && /^hq:/.test(S.viewAs) && DESKS[S.who.desk]) return S.who.desk; let d = null; try { d = store.get('kf_desk'); } catch { /* ignore */ } return DESKS[d] ? d : (S.who && S.who.desk) || 'systems'; };
function bvOps() {
  const items = S.bv.ops || []; const adm = hqLevel() !== 'viewer'; const rank = { blocked: 0, 'in progress': 1, 'not started': 2, done: 3 }; const today = S.ov.today;
  const days = (d) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  const rows = items.slice().sort((a, b) => (rank[a.status] - rank[b.status]) || String(a.due || '9').localeCompare(String(b.due || '9'))).map((x) => {
    const dd = x.due ? days(x.due) : null; const k = x.status === 'done' ? 'good' : x.status === 'blocked' || (dd != null && dd < 0) ? 'bad' : dd != null && dd <= 7 ? 'warn' : 'mute';
    const chip = x.status === 'done' ? 'done' : dd == null ? 'no date' : dd < 0 ? Math.abs(dd) + ' d late' : dd === 0 ? 'today' : 'in ' + dd + ' d';
    const open = S.bv.opOpen === x.id;
    return `<div class="opr s-${k}"><button class="ophd" data-act="bvOpRow" data-id="${esc(x.id)}" aria-expanded="${open}"><span class="optt">${esc(x.title)}</span><span class="pill ${k}">${chip}</span></button>${open ? `<div class="opbd"><div class="m">${esc(x.owner || 'no owner')} · ${x.due ? 'due ' + esc(shortDate(x.due)) : 'no due date'} · ${esc(x.status)}</div>${x.note ? `<div class="opn">${esc(x.note)}</div>` : ''}${adm ? `<div class="acts"><label class="m">Status <select data-opst="${esc(x.id)}">${['not started', 'in progress', 'blocked', 'done'].map((t2) => `<option ${x.status === t2 ? 'selected' : ''}>${t2}</option>`).join('')}</select></label><button class="btn sm danger" data-act="bvOpDel" data-id="${esc(x.id)}">Remove</button><button class="btn sm sec" data-act="bvOpRow" data-id="${esc(x.id)}">Close ×</button></div>` : `<div class="acts"><button class="btn sm sec" data-act="bvOpRow" data-id="${esc(x.id)}">Close ×</button></div>`}</div>` : ''}</div>`;
  }).join('');
  const names = ((S.ov && S.ov.admins) || []).length ? [] : [];
  const owners = ['Rogate Maro', 'Chogohe Edwin Mundo', 'Joram Joas', 'Michael Kamukulu'];
  return `${items.length ? `<div class="oplist">${rows}</div>` : '<div class="empty">Nothing tracked yet. Add procurement, contracts and other operational items below.</div>'}${adm ? `<details class="opadd"><summary class="btn sm">+ Add an item</summary><div class="opform"><input id="opT" placeholder="Item, for example: Contract for printing" aria-label="Item"><select id="opO" aria-label="Owner">${owners.map((o) => `<option>${esc(o)}</option>`).join('')}</select><input id="opD" type="date" aria-label="Due"><button class="btn sm" data-act="bvOpAdd">Add</button></div></details>` : ''}`;
}
function bvTalk() {
  const q = S.br.questions.hq; const rcs = (S.staffList || []).filter((x) => x.role === 'rc' || x.role === 'arc');
  const regs = (S.cfg.regions || []).filter((r) => r !== 'DODOMA');
  return `<div class="talk"><div class="acts"><button class="btn sm ${q ? '' : 'sec'}" data-act="bvGo" data-tab="questions">Questions${q ? ' (' + q + ' waiting)' : ''}</button><button class="btn sm sec" data-act="bvGo" data-tab="messages">Direct messages</button><button class="btn sm sec" data-act="bvGo" data-tab="news">News</button></div><div class="opform"><select id="tkReg" aria-label="Message a regional team"><option value="">Message a regional team…</option>${regs.map((r) => `<option value="${r}">${title(r)} team</option>`).join('')}</select><select id="tkPer" aria-label="Message a coordinator"><option value="">Message a coordinator…</option>${rcs.map((x) => `<option value="${esc(x.name)}">${esc(x.name)} · ${esc((x.position || x.role).toString().slice(0, 4))} ${esc(title(x.region))}</option>`).join('')}</select></div></div>`;
}
function bvBall() {
  const q = S.br.queries, lvl = (S.who && S.who.review_level) || 0, mundo = /mundo/i.test((S.who && S.who.name) || '');
  const mineStage = lvl >= 3 ? 'final' : lvl >= 2 && !mundo ? 'hq1' : null; const nApproved = q.funnel ? q.funnel.approved : 0;
  const steps = [['waiting', 'Person replies', q.waiting, 'var(--warn)'], ['team', 'Team review', q.team, 'var(--teal)'], ['hq1', 'First HQ review', q.hq1, 'var(--c5)'], ['final', 'Final approval', q.final, 'var(--chart-navy)'], ['done', 'Approved', nApproved, 'var(--good)']];
  const tot = steps.reduce((a, x) => a + x[2], 0) || 1; const mine = mineStage ? q[mineStage] : 0;
  const bar = `<div class="stk">${steps.map((x) => `<i style="width:${(100 * x[2]) / tot}%;background:${x[3]}" title="${esc(x[1])}: ${x[2]}"></i>`).join('')}</div>`;
  const chain = `<div class="chain bvchain" role="list">${steps.map((x, i) => `<button role="listitem" class="stp ${x[0] === mineStage ? 'me' : ''} ${x[2] ? '' : 'zero'}" data-act="bvGo" data-tab="allq" ${x[0] === mineStage ? 'data-flt="mine"' : ''} aria-label="${esc(x[1])}: ${x[2]}${x[0] === mineStage ? ', your step' : ''}"><span class="sd" style="background:${x[3]}"></span><span class="sn">${i + 1}</span><b class="num">${x[2]}</b><span class="sl">${esc(x[1])}</span>${x[0] === mineStage ? '<span class="sy">you</span>' : ''}</button>`).join('')}</div>`;
  const line = mine ? `<b>${mine} ${mine === 1 ? 'query is' : 'queries are'} waiting for you.</b> ` : q.open ? `${q.open} open. ` : 'No open queries. ';
  return `${line}${q.overdue ? `<span class="pill bad">▲ ${q.overdue} with no reply from the field after 2 working days</span> ` : ''}${q.hq_wait && q.hq_wait.late ? `<span class="pill warn">${q.hq_wait.late} waiting more than 2 working days at HQ (oldest ${q.hq_wait.oldest_days} working days)</span> ` : ''}<span class="m">${q.median_first_reply != null ? 'First reply takes about ' + q.median_first_reply + (q.median_first_reply === 1 ? ' day' : ' days') + '. ' : ''}${q.oldest ? 'Oldest open: ' + q.oldest + ' d.' : ''}</span>${bar}${chain}${mine ? `<div class="acts"><button class="btn sm" data-act="bvGo" data-tab="allq" data-flt="mine">Open my reviews (${mine})</button></div>` : ''}`;
}
function bvHealth() {
  const H = S.bv.health; if (!H) return '<div class="empty">Loading…</div>';
  const now = Date.now(); const q = S.br.warnings.find((w) => w.title === 'KoBo submissions');
  const rows = Object.entries(H.sync || {}).map(([k, v]) => { const m = v.last_check ? Math.round((now - new Date(v.last_check)) / 60000) : null; const k2 = m == null ? 'bad' : m > 15 ? 'bad' : m > 6 ? 'warn' : 'good'; return `<div class="flag"><i class="st ${k2}"></i><div style="flex:1"><b>KoBo sync: ${esc(k)}</b><span>${m == null ? 'never checked' : 'checked ' + m + ' min ago'} · ${v.records_last_pass ?? 0} records last pass</span></div></div>`; }).join('');
  return rows + (q ? `<div class="flag"><i class="st ${q.sev}"></i><div style="flex:1"><b>KoBo submissions</b><span>${esc(q.text)}</span></div></div>` : '') + `<div class="acts" style="margin-top:6px"><button class="btn sm sec" data-act="bvGo" data-tab="admin">Admin</button> <button class="btn sm sec" data-act="bvGo" data-tab="usage">Usage</button></div>`;
}
function viewToday() {
  const o = S.ov; if (!o || o.status === 'waiting') return `${dataBanner()}<div class="pagehead"><div><h2>Bridge</h2><p>Field progress, what to act on and what is heading where</p></div></div>${waiting()}`;
  if (S.brErr) return `<div class="banner bad">${esc(S.brErr)} <button class="btn sm sec" data-act="bvReloadAll">Try again</button></div>`; if (!S.br || S.br.status === 'waiting') { if (!S.br) loadBridge(); return `<div class="pagehead"><div><h2>Bridge</h2><p>Loading…</p></div></div><div class="empty">Loading…</div>`; }
  if (!S.bv.snaps) { S.bv.snaps = []; api('/api/bridge/snapshots').then((r) => { S.bv.snaps = r.items; }).catch(() => {}); } if (!S.bv.upd || (!S.bv.upd.text && !S.bv.updBusy)) { S.bv.upd = { text: '' }; loadUpdate(); }
  const desk = deskNow(); if (!S.bv.ops) { S.bv.ops = []; api('/api/bridge/ops').then((r) => { S.bv.ops = r.items; if (S.tab === 'today') render(); }).catch(() => {}); }
  if (desk === 'systems' && !S.bv.health && !S.bv.healthBusy) { S.bv.healthBusy = true; api('/api/admin/status').then((r) => { S.bv.health = r; }).catch(() => { S.bv.health = { sync: {} }; }).then(() => { S.bv.healthBusy = false; if (S.tab === 'today') render(); }); }
  const T = bvTotals(), st = bvStatus(T), f = S.br.field; const views = bvViews();
  const card = (id, h, sub, body, cls = '') => `<div class="card ${cls}" id="bv-${id}"><h3>${h}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}${body}</div>`;
  const sec = {
    status: `<div class="card bvstatus nofold" id="bv-status"><h3>Field status</h3><div class="bvst"><div><div class="m" style="color:inherit;opacity:.8">${f.phase === 'before' ? 'Starts in' : f.phase === 'during' ? 'Field work' : 'Field work closed'}</div><div class="bvbig">${f.phase === 'before' ? f.to_start + ' working day' + (f.to_start === 1 ? '' : 's') : f.phase === 'during' ? 'Day ' + f.day + ' of ' + f.total : esc(shortDate(f.end))}</div><div class="m" style="color:inherit;opacity:.8">${f.phase === 'during' ? (f.left === 0 ? 'Target day was ' + esc(shortDate(f.end)) + ' · schools close ' + esc(shortDate(f.school_close)) : f.left + ' working days left · closes ' + esc(shortDate(f.end))) : 'Closes ' + esc(shortDate(f.end))}</div></div><span class="pill ${st.k}">${st.k === 'good' ? '✓' : st.k === 'warn' ? '!' : '▲'} ${st.t}</span><div class="bvsent">${bvSentence(T, st)}</div></div></div>`,
    ctl: `<div class="ctl2 ${S.bv.ctl ? 'open' : ''}"><button class="btn sm ctltog" data-act="bvCtl" aria-expanded="${Boolean(S.bv.ctl)}">${S.bv.ctl ? 'Hide filters ▴' : 'Filters ▾'} <span class="m">${DESKS[desk]} · ${esc({ today: 'Today', '7d': '7 days', field: 'To date', custom: 'Dates' }[S.bv.period])}${S.bv.region !== 'all' ? ' · ' + esc(title(S.bv.region)) : ''}${S.bv.partner !== 'all' ? ' · ' + esc(S.bv.partner) : ''}</span></button><div class="ctlbody"><label>Desk <select id="bvDesk">${Object.entries(DESKS).map(([k, v]) => `<option value="${k}" ${desk === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label>Period <span class="seg">${[['today', 'Today'], ['7d', '7 days'], ['field', 'To date'], ['custom', 'Dates']].map(([k, n]) => `<button aria-pressed="${S.bv.period === k}" data-act="bvF" data-k="period" data-v="${k}">${n}</button>`).join('')}</span></label>${S.bv.period === 'custom' ? `<label>From <input type="date" id="bvFrom" value="${esc(S.bv.from || '')}"></label><label>To <input type="date" id="bvTo" value="${esc(S.bv.to || '')}"></label>` : ''}<label>Region <select id="bvReg"><option value="all">All</option>${(S.cfg.regions || []).filter((r) => r !== 'DODOMA').map((r) => `<option value="${r}" ${S.bv.region === r ? 'selected' : ''}>${title(r)}</option>`).join('')}</select></label><label>Partner <select id="bvPar"><option value="all">All</option>${Object.keys(S.cfg.partners || {}).map((p2) => `<option ${S.bv.partner === p2 ? 'selected' : ''}>${p2}</option>`).join('')}</select></label><label>View <select id="bvView">${views.map((v, i) => `<option value="${i}">${esc(v.name)}</option>`).join('')}</select></label><button class="btn sm sec" data-act="bvSaveView">Save view</button></div></div>`,
    head: (lite) => card('head', 'Headline numbers', '', bvKpis(T), lite),
    needs: (lite) => card('needs', 'Needs you now', 'Ranked by urgency.', bvNeeds(), lite),
    time: (lite) => card('time', 'Where we are heading', 'Tested against plan, the finish range (from the plan first), and the milestones.', bvTimeline(T), lite),
    reg: (lite) => card('reg', 'Regions', 'Tap a heading to sort, a row to open it. The mark on a bar is today\'s plan.', bvBoard(T), lite),
    clean: (lite) => card('clean', 'Data cleanliness', 'From first submission to payment readiness.', bvClean(), lite),
    warn: (lite) => card('warn', 'Early warnings', 'Each points to the place to act.', bvWarn(T), lite),
    targets: (lite) => card('targets', 'Targets', '', bvTargets(T), lite),
    update: (lite) => card('update', 'Management update', 'Written from the numbers; you edit it, nothing is sent without you.', bvUpdateCard(), lite),
    ops: (lite) => card('ops', 'Operations: procurement, contracting and more', 'Tracked by the management desk.', bvOps(), lite),
    links: (lite) => card('links', 'Reports and analytics', '', `<div class="acts">${[['Reports', 'reports'], ['Compare', 'compare'], ['Data explorer', 'explore'], ['Usage', 'usage'], ['Narratives', 'narr']].filter(([, t2]) => tabAllowed(t2)).map(([n, t2]) => `<button class="btn sm sec" data-act="bvGo" data-tab="${t2}">${n}</button>`).join('')}</div>`, lite),
    ball: (lite) => card('ball', 'Where the queries are', '', bvBall(), lite),
    talk: (lite) => card('talk', 'Team messages', '', bvTalk(), lite),
    health: (lite) => card('health', 'System health', 'Data sync and KoBo quota.', bvHealth(), lite),
  };
  const ORDER = {
    coordination: [['ball'], ['needs'], ['talk'], ['head'], ['reg'], ['clean'], ['warn'], ['time'], ['targets', 1], ['update', 1], ['ops', 1]],
    management: [['ball'], ['needs'], ['talk'], ['head'], ['ops'], ['targets'], ['clean'], ['reg', 1], ['warn', 1], ['time', 1], ['update']],
    leadership: [['head'], ['ball', 1], ['time'], ['reg'], ['targets'], ['links'], ['update'], ['needs', 1], ['clean', 1], ['warn', 1], ['ops', 1]],
    systems: [['health'], ['needs'], ['ball'], ['head'], ['time'], ['reg'], ['clean'], ['warn'], ['targets'], ['update'], ['ops', 1]],
  }[desk];
  if (((S.who && S.who.review_level) || 0) >= 2 && desk !== 'leadership') { const bi = ORDER.findIndex((x) => x[0] === 'ball'); if (bi > 0) ORDER.unshift(ORDER.splice(bi, 1)[0]); } // people in the review chain see it first
  const hid = (S.who && S.who.hide) || []; const body = ORDER.filter(([k]) => !(k === 'ops' && hid.includes('ops')) && !(k === 'talk' && hid.includes('messages'))).map(([k, lite]) => sec[k](lite ? 'lite' : '')).join('');
  return `${dataBanner()}<div class="pagehead"><div><h2>Bridge</h2><p>${esc(dayName(S.ov.today))} · ${DESKS[desk]} desk · practice schools are never counted</p></div></div>${sec.status}${sec.ctl}${body}`;
}
async function loadUpdate() { S.bv.updBusy = true; const aud = S.bv.aud; try { S.bv.upd = await api('/api/bridge/update?audience=' + encodeURIComponent(S.bv.aud)); } catch (e) { S.bv.upd = { text: e.message }; } S.bv.updBusy = false; if (aud !== S.bv.aud) return; if (S.tab === 'today') { const t = document.getElementById('bvText'); if (t && document.activeElement !== t) t.value = S.bv.upd.text || ''; } }
async function bvSaveOps(items) { try { const r = await api('/api/bridge/ops', { method: 'POST', body: { items } }); S.bv.ops = r.items; } catch (e) { alert(e.message); } render(); }
function bvAction(a, t, e) {
  if (a === 'bvK') { S.bv.open = S.bv.open === t.dataset.k ? null : t.dataset.k; render(); }
  else if (a === 'bvF') { S.bv[t.dataset.k] = t.dataset.v; render(); }
  else if (a === 'bvSort') { const k = t.dataset.k; S.bv.sort = S.bv.sort[0] === k ? [k, -S.bv.sort[1]] : [k, ['region', 'partner'].includes(k) ? 1 : -1]; render(); }
  else if (a === 'bvRow') { S.bv.row = S.bv.row === t.dataset.r ? null : t.dataset.r; render(); }
  else if (a === 'bvTRow') { if (e && e.target && e.target.closest && e.target.closest('select')) return; S.bv.trow = S.bv.trow === t.dataset.id ? null : t.dataset.id; render(); }
  else if (a === 'bvCtl') { S.bv.ctl = !S.bv.ctl; render(); }
  else if (a === 'bvOpRow') { S.bv.opOpen = S.bv.opOpen === t.dataset.id ? null : t.dataset.id; render(); }
  else if (a === 'bvOpAdd') { const t2 = ($('#opT').value || '').trim(); if (!t2) return; const items = [...S.bv.ops, { title: t2, owner: $('#opO').value, due: $('#opD').value, status: 'not started' }]; bvSaveOps(items); }
  else if (a === 'bvOpDel') { bvSaveOps(S.bv.ops.filter((x) => x.id !== t.dataset.id)); }
  else if (a === 'bvCmd') { const b = $('#gsr'); if (b) b.hidden = true; t.dataset.f = ''; bvAction('bvGo', t); }
  else if (a === 'remSnooze') { try { store.set('kf_rem_until', String(Date.now() + 3600e3)); } catch { /* ignore */ } toast('Reminder paused for an hour'); render(); }
  else if (a === 'qMore') { S.qMore = (S.qMore || 0) + 20; render(); }
  else if (a === 'goBack') { const b = S.backTo; S.backTo = null; selectTab(b); }
  else if (a === 'bvGo') { const tab = t.dataset.tab; if (t.dataset.card && S.tab === tab) { const el = document.getElementById('bv-' + t.dataset.card); if (el) { if (el.tagName === 'DETAILS') el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; } } if (t.dataset.flt === 'mine') { S.qf = { q: '', type: '', sev: '', region: '', st: 'mine' }; } else if (t.dataset.flt === 'overdue') { S.qf = { q: '', type: '', sev: '', region: '', st: 'open' }; } else if (t.dataset.f) { S.qf = { q: '', type: t.dataset.f, sev: '', region: '', st: 'open' }; } else if (t.dataset.region && tab === 'allq') { S.qf = { q: '', type: '', sev: '', region: t.dataset.region, st: 'open' }; } if (t.dataset.region && tab === 'plan') S.planRegion = t.dataset.region; selectTab(tab, S.tab); }
  else if (a === 'bvSaveView') { const name = prompt('Name this view'); if (!name) return; const v = bvViews().filter((x) => x.name !== name); v.push({ name: name.slice(0, 30), f: { region: S.bv.region, partner: S.bv.partner, period: S.bv.period } }); store.set('kf_bviews', JSON.stringify(v)); render(); }
  else if (a === 'bvCopy') { const el = document.getElementById('bvText'); const m = document.getElementById('bvMsg'); (navigator.clipboard ? navigator.clipboard.writeText(el.value) : Promise.reject()).then(() => { if (m) m.textContent = 'Copied.'; }).catch(() => { el.select(); if (m) m.textContent = 'Press Ctrl+C to copy.'; }); }
  else if (a === 'bvDownload') { const el = document.getElementById('bvText'); const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([el.value], { type: 'text/plain' })); a2.download = `update-${(S.ov.today || '')}.txt`; a2.click(); }
  else if (a === 'bvSave') { const el = document.getElementById('bvText'); api('/api/bridge/snapshot', { method: 'POST', body: { audience: S.bv.aud, text: el.value, numbers: S.bv.upd.numbers || {} } }).then(async () => { S.bv.snaps = (await api('/api/bridge/snapshots')).items; render(); toast('Saved'); }).catch((e) => alert(e.message)); }
  else if (a === 'bvReload') { S.bv.upd = null; render(); }
  else if (a === 'bvLoad') { const x = (S.bv.snaps || []).find((y) => y.id === t.dataset.id); if (x) { S.bv.upd = { text: x.text, numbers: x.numbers }; S.bv.aud = x.audience; render(); } }
  else if (a === 'bvReloadAll') { S.brErr = null; S.br = null; render(); }
}

// ---------- Help ----------
const HELP = {
  common: [
    ['What does "On hold" mean?', 'Field work is switched off for now. You can read everything, but nothing can be added or changed, and the field team gets no alerts or emails. You do not need to do anything.'],
    ['Install the app on your phone (Android)', '<ol style="margin:4px 0 8px;padding-left:20px"><li>Open the link or scan the QR code below in <b>Chrome</b>. (If you tapped the link inside WhatsApp, Facebook or another app, choose <b>Open in Chrome</b> from its menu first.)</li><li>Enter your access code.</li><li>Tap the menu <b>&#8942;</b> (three dots, top right of Chrome), then <b>Install app</b>, or <b>Add to Home screen</b> if you do not see Install. Tap <b>Install</b>.</li><li>Look for the <b>KiuFunza</b> icon on your home screen or in your apps list. From now on open it from the icon, with no link.</li></ol><p><b>If you do not see Install app:</b> update Chrome from the Play Store, make sure you are in Chrome and not another browser, and try again. In <b>Samsung Internet</b>: menu, <b>Add page to</b>, <b>Home screen</b>.</p><p><b>Alerts:</b> tap the bell icon at the top of the app and choose <b>Allow</b>. If you chose Block by mistake: Settings, Apps, KiuFunza (or Chrome), Notifications, switch on.</p><p><b>Updates:</b> tap the refresh icon at the top, or pull the page down from the top. You do not need to close and reopen the app.</p><p style="margin-top:8px"><img src="/api/qr.png" width="160" height="160" alt="QR code for the dashboard" style="border:1px solid var(--line);background:#fff"><br><span class="m">Scan with your camera to open the dashboard.</span></p>'],
    ['Install the app on your phone (iPhone)', '<ol style="margin:4px 0 8px;padding-left:20px"><li>Open the link in <b>Safari</b>, not inside WhatsApp or another app.</li><li>Enter your access code.</li><li>Tap <b>Share</b> (the square with an arrow), scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open the <b>KiuFunza</b> icon from your home screen. Alerts work only when it is opened from that icon.</li></ol>'],
    ['Language and appearance', 'Open the account menu (your initials, top right). Under <b>Lugha · Language</b> choose Kiswahili or English (Kiswahili covers the pages for test admins). Under <b>Appearance</b> choose light, dark or automatic.'],
    ['Visit map', 'Every school in your region as a dot: green is complete, gold is in progress, grey is not started. Tap a dot for the school, how many pupils are tested and the dates of the visits. The dots are school locations, not people. HQ sees every region and extra checks.'],
    ['Sanduku la maoni · Suggestion box', 'Una wazo, tatizo, jambo zuri, wasiwasi, dukuduku, changamoto au pendekezo? Fungua <b>Sanduku la maoni</b> (kwenye ukurasa wako wa kwanza au kwenye More), andika, kisha bonyeza Tuma. Ujumbe unafungwa kwenye simu yako na ni Mkurugenzi Mtendaji (ED) pekee anayeweza kuusoma. Mfumo hauhifadhi jina lako, namba yako wala eneo lako, isipokuwa ukichagua kuandika jina lako ili ED akujue. Usiandike majina ya watu ukitaka kubaki bila kujulikana. · Have an idea, a problem, good news, a worry, something on your mind, a challenge or a suggestion? Open <b>Sanduku la maoni</b> (on your first page or under More), write, and press Send. The message is locked on your phone and only the Executive Director can read it. The system does not store your name, code or region unless you choose to add your name so the ED can know it is you. Do not write other people\'s names if you want to stay anonymous.'],
    ['Messages for you', 'A message from HQ or your coordinator shows at the top of <b>News</b> and as a banner, and you get a phone alert. Press <b>Got it</b> so the sender knows you have read it.'],
    ['What is this?', 'One place for the field work: who is where, which schools are done, what needs a reply, and what is next. It reads the KoBo forms every few minutes. It never shows pupil names.'],
    ['How do I sign in?', 'Use the code you were sent. It is yours alone. Do not share it. If it does not work, ask your RC or HQ for a new one.'],
    ['How do I get alerts on my phone?', 'Press <b>Turn on alerts</b> at the top and allow notifications. On an iPhone, first use Share, then Add to Home Screen, and open the app from there.'],
    ['What do the colors mean?', 'Green is fine. Amber means look at it. Red means it needs an answer soon. A check is a question, not a charge: it asks for a short explanation.'],
    ['What does Treatment, Control and M&E mean?', 'Treatment and Control are the two study groups of schools. M&E is an extra label on some schools that also have monitoring visits or surveys.'],
    ['How to read the times on a query', 'A query can show three different times. <b>Started and finished</b> are the times on the phone when the test was done. <b>Sent</b> is the time the record reached KoBo (East Africa Time). <b>After the test</b> is the wait between finishing and sending. Tests are sent on the day they are done. A record sent on a later day is flagged as <b>Sent after the test day</b>, with the time the testing finished, the time it was sent and, when it applies, how long before the next school started. Please answer why it was not sent on the day of the test. Poor signal is a real problem, so say what you tried (a place with better signal, a hotspot, sending from home that evening) and what you will do next time.'],
  ],
  volunteer: [
    ['Quick start (3 minutes)', '<ol style="margin:4px 0 8px;padding-left:20px"><li>Open the app from its icon and turn on alerts.</li><li><b>My day</b>: your school and today\'s numbers.</li><li>Finish and send every assessment the same day. Never reopen a sent record.</li><li>If a check (query) appears, open <b>My queries</b> and write what happened.</li><li>Stuck? <b>Ask a question</b> (under Today).</li></ol>'],
    ['Ask a question', 'Open <b>Ask a question</b> (under Today). Choose what it is about, write a sentence or two and press Send. Your coordinator answers first and sends it to HQ if needed. You get an alert when there is an answer. If it is not solved, press <b>Ask again</b>.'],
    ['My day', 'Shows the school you are at today, the sampling status and your own test times. Check it in the morning. If you worked at a different school than the plan says, it shows that school too, marked "You worked here today". Tell your RC if the plan should change.'],
    ['Sending your records', 'Turn on auto send in KoBo Collect so records go out on the day of the test. A record sent after the test day is a check: it asks why it waited.'],
    ['My queries: how to respond', 'When a check is raised on your records, press <b>Write the response</b> and say in a sentence or two what happened and what was done. Your RC or ARC reviews it, then HQ reviews and approves it. You can see every step and the history. If it is sent back, read the reason and write it again.'],
    ['Phones', 'Each phone should belong to one person. Do not lend yours. If you must, tell your RC and write it in your response.'],
    ['Your standing', 'On <b>My day</b> and <b>My stats</b>: how you help the team and what is waiting on you. Your place is compared with the other test admins in your region who have tested at least 20 pupils, on three separate measures: pupils tested, records sent the same day, and test quality. A query waits on you when no response has been written 2 working days after the visit. Colleagues who are carrying the team and colleagues who need a hand are both named, so you can thank the first and help the second, and ask someone who is carrying the team how they work. <b>All teams</b> shows every region, and every person\'s queries and reply speed.'],
    ['All teams', 'The page every team shares: how each region is doing against its plan, and for every person across all regions how many queries they have, how many are open or overdue, and how fast they reply (working days from the visit to the first response). Click a column to sort by most queries, fewest, fastest or slowest. It is there so we can learn from each other: ask the fastest repliers how they work, and offer help to colleagues who have queries waiting.'],
    ['Practice', 'Use the TRAINING schools to practice. They do not count in the real numbers.'],
  ],
  rc: [
    ['Quick start (5 minutes)', '<ol style="margin:4px 0 8px;padding-left:20px"><li>Turn on alerts. Open <b>Region</b> each morning: the prompt at the top lists what to answer and review.</li><li>Submit your plan, then keep notices on time.</li><li>Review your team\'s query responses (<b>Queries</b>, filter I review or respond). Volunteers answer first; remind them if they have not.</li><li>After each visit write a short school report (<b>School reports</b>, Kiswahili or English).</li><li>Message a person or team from their detail view. Answer your team\'s <b>Questions</b>, or send them up to HQ.</li></ol>'],
    ['Messages and questions', 'Click a name or school and use <b>Send a message</b> for a short note with a phone alert; you see who has read it. Volunteers\' questions arrive under <b>Questions</b>: answer, send to HQ, or close.'],
    ['School reports', 'After each visit open <b>School reports</b>, choose the school and answer the guiding questions in Kiswahili or English, then <b>Mark complete</b>. At the end the system compiles every school with its numbers. For the pilot schools, RCs and ARCs of both regions can write.'],
    ['Plan and calendar', 'Plan the whole field work before 16 Oct: 2 schools a day is the standard. One or three schools in a day needs a reason. After you submit, a change needs a reason and shows in the history.'],
    ['Notices to schools', 'Ward officers get 5 working days notice and head teachers 3. The tracker has ready messages: copy, send by SMS or WhatsApp, then press Mark sent.'],
    ['Queries: reviewing your team', 'Test admin responses reach you first. Read each, check it makes sense, then <b>Approve</b> (goes to HQ), <b>Edit and approve</b>, or <b>Send back</b> with a reason. Your own queries you answer yourself and they go to HQ. A response is overdue after 2 working days; you get a reminder every day.'],
    ['Lead Coordinator (LC)', 'A Lead Coordinator is the RC of one region who also reads every region of their organization (GEP, KACODA or FAWOCHIWE). A bar at the top of the Region, Plan, My team, Map, Queries, Phones, Data explorer and School reports pages switches between the regions of the organization; your own region comes first. In the other regions you can read everything, including schools, queries with their responses, questions, plans and the team. Only that region\'s own coordinators reply, review, send notices or change the plan. You stay the RC of your own region and work there as before.'],
    ['Your own work', 'Your targets: visits, notices on time, plan changes made early, same-day sending, quality, queries answered. They are the same for RC and ARC.'],
    ['Region progress', 'The top of <b>Region</b> shows pupils tested and schools complete as two counters, how the schools stand (tap a colour to list them), the plan line (schools due by the plan against schools complete) and four tiles: queries open, waiting for review, questions for you and data clean. The <b>School tracker</b> lists the most urgent schools first, with the planned date, who leads, pupils by grade and what is pending (visit, notice, sampling attendance, queries, questions). Tap a school to see its plan and notices, every query with the response, the reviews and the comments, and the questions asked about it. Below it, three folds: <b>Waiting on</b> (everything open, grouped by who has the next step), <b>The team</b> (who is carrying the team and who needs a hand, with the reasons) and <b>RC and ARC: how active and how clean</b> (responses and reviews, how fast, and the clean share in the schools each leads). Use them to thank and to help. Nothing here changes a record.'],
    ['Reports', 'RCs can build, edit and download reports for their region (Excel, Word, PDF, CSV).'],
  ],
  hq: [
    ['Field work ON and OFF', 'Open <b>Admin</b>, then <b>Field work</b>. ON is normal field work. OFF puts everything on hold: KoBo is not read, nothing chases the field team, and they can only look. HQ reviewers can still correct records. Only the two people who hold the switch can change it. Switching on does not set up a new field round.'],
    ['Correct a pupil number', 'Data cleaning, Suggest a deletion or an edit, Edit records. Choose the Students project, find the school, tick the records with the wrong number, choose Pupil number / ID, and type the new number beside each ticked record. Type <b>only the pupil number, from 1 to 400</b>: it is the last digits of the pupil ID, so for 2026PS21030253006 you type 6, not the whole ID. Beside the box you see what the ID will become. Write the reason and press Suggest. What you have typed stays in the boxes if the page refreshes, and the button shows Sending while KoBo is checked (up to a minute): wait, and do not press it again.'],
    ['A record says "in a request"', 'A record that is already in someone\'s open request cannot be put in another one. The row says whose request it is and where it waits (for example Mundo\'s request, waiting for Joram). Press <b>Open it</b> to go to that request and act on it there: Joram confirms what Mundo suggests, Mundo makes the final decision, and the person who suggested it can withdraw it.'],
    ['Correct the attendance on a sampling form', 'Data cleaning, Suggest a deletion or an edit, Edit records. Choose the Sampling project, find the school, tick the form, choose Pupils present on the sampling day, type the right number (1 to 20) and write the reason. Only the attendance answer changes. It works only when 20 or fewer pupils were present (the form draws nobody then, so every present pupil is tested). A class with more than 20 present needs a new random draw, so ask the systems owner. It goes through the same chain as other edits: Joram initiates, Mundo applies, the original is saved and the record is read back and checked.'],
    ['Suggestion box (private)', 'The field team can send anonymous messages through Sanduku la maoni. Each message is locked on the sender\'s phone and only the Executive Director can read it, with a key file kept on his own device. Nobody else in HQ, the systems owner or the builder can open the messages or see who sent them, and the box is not counted in the usage pages or the activity log.'],
    ['The action box at the top of every page', 'Sometimes you see a box at the top of a page that says "N things need you". It gathers everything that needs you in one place: late plans, days to confirm, news and messages to read, questions, queries, and for HQ the items from the Bridge. A red label means it is due today, it is late, or it has waited more than 2 working days. An amber label means it is due in the next 2 working days. A plain label means it needs you but nothing is due yet. Red items come first. Tap the button on a line to go straight to it. The box shows three lines. Tap "and N more" to see the rest. When nothing needs you, the box is not shown.'],
    ['Coverage and Confirm days', 'Every school visit needs an RC or an ARC to lead it. If neither can be there, a volunteer from the team leads instead (the acting coordinator). If the RC and the ARC are both at one school, the RC leads. One person or one team cannot run three schools in one day. HOW IT WORKS: The system checks every day\'s plan. If a day is clear, nobody has to do anything. If a day is not clear, the RC and the ARC get a phone alert that says why. A red banner shows on every page, and a red number shows on the Plan menu, while something needs you. They open Confirm days (under Plan), choose who leads each school, and press Save and confirm. Please do this by 6 pm the day before. If you will not be there, open I will not be there, say why (never write health details) and choose a volunteer to lead in your place. LEAVE: a coordinator can report their own leave, and HQ can save or approve anyone\'s leave. PAST DAYS: sometimes the plan and the test records do not match on a day that has passed. The region then gets one item for that day and has 2 working days to answer. The item finishes by itself if you say the records are right and every school had a coordinator, or if approved leave is on record and you named who led. Other answers go to Joram for a first check, then to Mundo for the last check. They can send it back with a reason. Nobody is blamed. Nothing here changes a test record, a query or a payment.'],
    ['QA visits', 'Under Checks, for HQ only. An HQ observer watches a tester at a school and fills in the Quality Assurance form on KoBo. The visit shows here within one minute. The page updates by itself. Each visit gets a score: the share of checklist items answered Yes. Items answered No are listed. Serious ones are marked. We also compare the visit with the plan, the place of the school on the map, the tests the team sent, and the attendance the team sent. If something does not match, it is a reason to look. It is not a decision, because the records may not have arrived yet. The HQ report card writes a short summary for today, the last 7 days, or all visits. It has a Copy button. A finding goes to the field team as a query only if HQ chooses Send to team as query. When a new visit has a serious item answered No, HQ staff who have phone alerts on get one alert. It names the school and the number of items only. A visit with a comment that starts with TEST shows as Practice and is not counted. Nothing here changes a record, a query or a payment.'],
    ['Team patterns', 'Under Checks. It shows which test administrators may need support, ranked, each with the reasons it flagged them (many fast or slow tests, late first test, few tests a day, phone location missing or away from the school, frequent data-quality checks, answers that look alike within a block, two phones at different schools on one day or a shared phone) and possible causes to check first. It compares people with others in the same role, needs at least 3 days and 20 tests, and looks for repeated patterns (for example fast tests mostly on Tuesdays). It is a prompt for a supportive conversation, never a verdict, and it changes nothing. Add what you learn in the HQ note on each person. Advisors do not see it.'],
    ['Visit map (HQ)', 'All 325 schools coloured by visit status. Tap a school for its tests and, for HQ only, a location check: how many records carry a phone location and how many were recorded within 500 m of the school. A red ring means many tests were recorded away from the school, which can be a wrong school coordinate or a phone that lost its location, so check before assuming anything. A school whose point came from OpenStreetMap says so.'],
    ['Answer patterns and phones (Team patterns)', 'A test is made of blocks of five questions, and a block stops once three are correct. A pupil who is between two levels gives mixed blocks (some right, some wrong). A tester who asks only the first question and marks the rest the same way almost never gives a mixed block. Team patterns compares each person with what is expected for the same grade and question block, adjusted for how strong the class was wherever other testers tested the same grade at the same school, and flags a person with at least 30 full tests whose mixed blocks are at 65% or less of what the others got and whose tests have no mixed block at least 40% of the time. Open Details to see the exact submissions (day, school, grade, KoBo id) to open in KoBo or to re-test a few pupils from; pupil names and numbers are never shown. Phones: it also flags two phones used by one name at different schools on the same day, a phone shared with someone else for a quarter or more of a person\'s tests, and a main phone that keeps changing; the pilot day is not counted. Start with a supportive conversation, a few recordings or a visit, and a small re-test of pupils. If the data itself is in doubt, raise it through the Queries chain. Nothing is deleted or changed from this page.'],
    ['The Bridge (your landing page)', '<p>Today opens on the Bridge: field status, headline numbers (tap one to open it in place), what needs you, the timeline with milestones, the region board, data cleanliness, early warnings, targets and the management update. Filters and saved views sit above the numbers. Type a command such as overdue or targets in the search box to jump. The table <b>Pupils tested, by region and day</b> has one row for each region and one column for each day with testing (the last 14). The stronger the color, the more pupils were tested that day; an empty or pale cell on a field day is a region to ask about. On a phone, slide the table sideways. Each person has a desk (Coordination, Management, Leadership or Systems) that sets the order; change it from the Desk menu. The Monday update for the ED is drafted at 07:00 and can be edited, copied or saved at the bottom of the page.</p>'],
    ['Quick start (5 minutes)', '<ol style="margin:4px 0 8px;padding-left:20px"><li><b>Today</b> lists what needs you: reviews, questions, plans, serious checks.</li><li>Approve queries in order: team, then Joram, then Mundo. Nobody closes a query outside the chain.</li><li><b>Questions</b>: answer what the field sends up. <b>Direct messages</b> (Messages): see who has read what.</li><li>Use HQ notes on any person, school, query or request; tag a colleague to alert them.</li><li><b>Usage & analytics</b> shows who is not opening the app. <b>Admin</b> has six sub-pages and <b>Layouts</b>.</li></ol>'],
    ['Messages, questions and notes', 'Open a person, school or region and use <b>Send a message</b> (phone alert + inbox + read receipt). Field staff and coordinators ask under <b>Questions</b>; answering alerts them. <b>HQ notes</b> are private to HQ and live on people, schools, regions, queries and data-cleaning requests.'],
    ['Today', 'Your start page: queries waiting for your review, plans missing, serious checks and the next scheduled message.'],
    ['Query review (the chain)', 'Test admin writes the response; RC or ARC reviews; the first HQ reviewer (Joram) reviews; the final approver (Mundo) approves. Each step can approve, send back with a reason, or edit and approve. Nothing is deleted: the full history stays. Set who reviews in Admin, HQ team, Query review.'],
    ['News', 'Write a message, polish it with AI, then send now or schedule it. Messages go as phone alerts too.'],
    ['Reports', 'Pick a template, build it, edit the text, then download as Excel, Word, PDF or CSV. Choose several formats to get a zip.'],
    ['The assistant', 'Press the button at the bottom right. Ask about progress, regions, plans, queries. It only reads; it can suggest a News draft or open a screen, but you decide.'],
    ['Admin: people and levels', 'Admin can do everything. Editors write messages and reports and reply to queries. Viewers read and download. Each person has a personal code; switch the shared code off once everyone has theirs.'],
    ['Admin: forms', 'Admin, Forms: choose the XLSX, press Rehearse (it tests on a throwaway copy and rolls back), then Deploy by typing the project name. Roll back is one button. Submissions are never touched.'],
    ['Admin: calendar file', 'When all 11 plans are in, switch on the automatic calendar update. A manual download and upload stay as backup.'],
    ['Activity log', 'Every change by an HQ person is logged with who and when. Look in Admin.'],
  ],
};
async function loadDocs() { try { S.docs = (await api('/api/docs')).docs; } catch { S.docs = []; } if (S.tab === 'help') render(); }
function docsCard() {
  if (!S.who || isGuest()) return ''; if (!S.docs) { loadDocs(); return ''; } if (!S.docs.length) return '';
  const DT = { guide: 'User guide', manual: 'Field operations manual', quick: 'Quick start', guideh: 'User guide (HQ edition, with HQ and admin sections)', manualh: 'Operations manual (HQ edition, confidential)', quickh: 'Quick start (HQ edition, includes the HQ page)' };
  return `<div class="card" style="margin-top:14px"><h3>Guides and manuals</h3><div class="sub">Download them to your phone or computer. They open in Word or any document reader.</div>${S.docs.map((d) => `<div class="flag"><i class="st good"></i><div style="flex:1"><b>${esc(DT[d.id] || d.title)}</b><span>${d.version ? esc(d.version) + ' · ' : ''}${d.size ? Math.round(d.size / 1024) + ' KB' : ''}</span></div><button class="btn sm" data-act="docGet" data-id="${esc(d.id)}">Download</button></div>`).join('')}</div>`;
}
function viewHelp() {
  const role = roleKey(); const mk = (list) => list.map(([q, a]) => `<details class="fd helpq"><summary><b>${q}</b></summary><div class="phbox">${a}</div></details>`).join('');
  const mine = HELP[role] || [];
  return `<div class="pagehead"><div><h2>Help</h2><p>Short answers in plain words. Open any question.</p></div></div>
  ${mine.length ? `<div class="card"><h3>For your role</h3>${mk(mine)}</div>` : ''}<div class="card" style="margin-top:14px"><h3>For everyone</h3>${mk(HELP.common)}</div>
  ${docsCard()}
  <div class="card" style="margin-top:14px"><h3>Still stuck?</h3><div class="sub">Use Ask a question (under Today) or tell your Regional Coordinator. RCs tell HQ.</div></div>`;
}

// ---------- the assistant (HQ) ----------
const AI_SUGGEST = ['Which regions are behind and why?', 'What needs my review today?', 'Which regions have not submitted their plan?', 'Draft a good-luck message for the first field day', 'Summarise this week for Mundo and Joram'];
function aiName() { return (S.cfg?.brand?.assistant || 'Assistant'); }
function aiRender() {
  let el = document.getElementById('ai'); const on = S.who && S.who.role === 'hq' && !S.viewAs;
  if (!on) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'ai'; document.body.appendChild(el); }
  const A = (S.ai ||= { open: false, msgs: [], busy: false });
  const msgs = A.msgs.map((m, i) => `<div class="aim ${m.role}"><div>${esc(m.content).replace(/\n/g, '<br>')}</div>${(m.actions || []).map((x, j) => x.type === 'news_draft' ? (canWrite() ? `<button class="btn sm" data-act="aiDraft" data-i="${i}" data-j="${j}">Save as News draft: ${esc(x.title)}</button>` : `<span class="m">Draft: ${esc(x.title)} (needs an Editor to save)</span>`) : x.type === 'open' ? `<button class="btn sm sec" data-act="aiOpen" data-go="${esc(x.tab)}">${esc(x.label || 'Open')}</button>` : '').join('')}</div>`).join('');
  el.innerHTML = A.open ? `<div class="aipanel" role="dialog" aria-label="${esc(aiName())}"><div class="aihead"><b>${esc(aiName())}</b><span><button class="btn sm ghost" data-act="aiNew">New chat</button> <button class="btn sm ghost" data-act="aiClose" aria-label="Close">✕</button></span></div>
  <div class="aibody" id="aibody">${msgs || `<div class="m">Ask about progress, regions, plans or queries. I read the live numbers and never change anything. I never see pupil or teacher names.</div><div class="aisug">${AI_SUGGEST.map((q) => `<button class="chipbtn" data-act="aiAsk" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`}${A.busy ? '<div class="aim assistant"><div>Thinking…</div></div>' : ''}</div>
  <div class="aiin"><textarea id="aiText" rows="2" placeholder="Ask in plain words" ${A.busy ? 'disabled' : ''}></textarea><button class="btn" data-act="aiSend" ${A.busy ? 'disabled' : ''}>Send</button></div></div>` : `<button class="aibtn" data-act="aiOpen2" aria-label="Ask ${esc(aiName())}">Ask assistant</button>`;
  const b = document.getElementById('aibody'); if (b) b.scrollTop = b.scrollHeight;
}
async function aiAction(a, t) {
  const A = (S.ai ||= { open: false, msgs: [], busy: false });
  if (a === 'aiOpen2') { A.open = true; aiRender(); const x = document.getElementById('aiText'); x && x.focus(); return; }
  if (a === 'aiClose') { A.open = false; aiRender(); return; }
  if (a === 'aiNew') { A.msgs = []; aiRender(); return; }
  if (a === 'aiOpen') { S.tab = t.dataset.go; A.open = false; render(); return; }
  if (a === 'aiDraft') { const x = A.msgs[+t.dataset.i].actions[+t.dataset.j]; try { await api('/api/admin/news', { method: 'POST', body: { action: 'save', title: x.title, body: x.body, kind: x.kind, to: x.to } }); A.msgs.push({ role: 'assistant', content: 'Saved as a draft in News. Open News to polish and send it. Nothing was sent.' }); } catch (e) { A.msgs.push({ role: 'assistant', content: e.message }); } aiRender(); return; }
  if (a === 'aiAsk' || a === 'aiSend') {
    const q = a === 'aiAsk' ? t.dataset.q : (document.getElementById('aiText').value || '').trim(); if (!q || A.busy) return;
    A.msgs.push({ role: 'user', content: q }); A.busy = true; aiRender();
    try { const r = await api('/api/assistant', { method: 'POST', body: { messages: A.msgs.map((m) => ({ role: m.role, content: m.content })) } }); A.msgs.push({ role: 'assistant', content: r.text, actions: r.actions || [] }); }
    catch (e) { A.msgs.push({ role: 'assistant', content: e.message || 'That did not work. Try again.' }); }
    A.busy = false; aiRender();
  }
}

// ---------- Pupil records: every student record with its key information (no pupil names) ----------
const todayEAT = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
function pupilsView() {
  const P = (S.pu ||= { f: { region: '', school: '', from: todayEAT(), to: '', grade: '', enumerator: '', stuid: '', absent: false }, res: null, msg: '' }); const f = P.f; const hq = S.who.role === 'hq';
  const schools = schoolsAll().filter((x) => !String(x.id).startsWith('TRAIN') || true);
  const R = P.res;
  const sum = R ? `<div class="grid kpis" style="margin:10px 0">${kpi('Records', fmt(R.total), R.capped ? 'first ' + fmt(R.records.length) + ' shown' : '')}${kpi('Present', fmt(R.summary.present))}${kpi('Absent', fmt(R.summary.absent))}${R.summary.by_grade.map(([g, n]) => kpi('Grade ' + g, fmt(n))).join('')}</div>
  <details class="fd"><summary>Count by test admin (${R.summary.by_enumerator.length})</summary><div class="tbl"><table><tbody>${R.summary.by_enumerator.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="r num">${c}</td></tr>`).join('')}</tbody></table></div></details>
  <details class="fd"><summary>Count by day (${R.summary.by_date.length})</summary><div class="tbl"><table><tbody>${R.summary.by_date.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="r num">${c}</td></tr>`).join('')}</tbody></table></div></details>` : '';
  const rows = R ? R.records.map((r) => `<tr><td class="num">${esc(r.date)}</td>${hq ? `<td>${esc(title(r.region))}</td>` : ''}<td>${esc(r.school_name)}</td><td>${esc(r.grade)}</td><td>${esc(r.enumerator)}</td><td class="num">${esc(r.stuid)}</td><td class="r num">${esc(r.rand)}</td><td>${r.present === 'absent' ? chip('absent', 'warn') : 'present'}</td><td class="num">${esc(r.at)}</td><td class="r num">${r.mins === '' ? '' : esc(r.mins)}</td><td class="num">${esc(r.phone)}</td></tr>`).join('') : '';
  return `<div class="card"><h3>Pupil records</h3><div class="sub">Every student test record with its key information. No pupil names. Choose where and when, then count or download.</div>
  <div class="mf" style="display:flex;gap:10px;flex-wrap:wrap">${hq ? `<label>Region<select id="puRegion"><option value="">All</option>${(S.cfg?.regions || []).map((r) => `<option value="${r}" ${f.region === r ? 'selected' : ''}>${esc(title(r))}</option>`).join('')}</select></label>` : ''}
  <label>School<input id="puSchool" list="puSchools" value="${esc(f.school)}" placeholder="Name or code (optional)"></label><datalist id="puSchools">${schools.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</datalist>
  <label>From<input type="date" id="puFrom" value="${esc(f.from)}"></label><label>To<input type="date" id="puTo" value="${esc(f.to)}"></label>
  <label>Grade<select id="puGrade"><option value="">All</option>${[1, 2, 3].map((g) => `<option ${f.grade == g ? 'selected' : ''}>${g}</option>`).join('')}</select></label>
  <label>Test admin<input id="puEnum" value="${esc(f.enumerator)}" placeholder="Part of the name"></label><label>Pupil ID<input id="puStu" value="${esc(f.stuid)}"></label></div>
  <label class="cb"><input type="checkbox" id="puAbsent" ${f.absent ? 'checked' : ''}> Absent pupils only</label>
  <p style="margin:10px 0 0"><button class="btn" data-act="puFind">Show records</button> ${R ? '<button class="btn sec" data-act="puCsv">Download as CSV</button>' : ''} ${P.msg ? `<span class="m">${esc(P.msg)}</span>` : ''}</p></div>
  ${R ? `${sum}<div class="card" style="margin-top:12px"><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Date</th>${hq ? '<th>Region</th>' : ''}<th>School</th><th>Gr</th><th>Test admin</th><th>Pupil ID</th><th class="r">No.</th><th>Status</th><th>Start</th><th class="r">Min</th><th>Phone</th></tr></thead><tbody>${rows || '<tr><td colspan="11" class="empty">No records match.</td></tr>'}</tbody></table></div></div>` : ''}`;
}
function viewPupils() { return `${dataBanner()}<div class="pagehead"><div><h2>Pupil records</h2><p>Look at and count every student record for your region.</p></div></div>${pupilsView()}`; }
function puRead() { const g = (i) => document.getElementById(i); const P = (S.pu ||= { f: {}, res: null }); if (!g('puFrom')) return P.f; P.f = { region: g('puRegion')?.value || '', school: g('puSchool').value.trim(), from: g('puFrom').value, to: g('puTo').value, grade: g('puGrade').value, enumerator: g('puEnum').value.trim(), stuid: g('puStu').value.trim(), absent: g('puAbsent').checked }; return P.f; }
async function pupilAction(a) {
  const P = (S.pu ||= { f: {}, res: null, msg: '' });
  try {
    if (a === 'puFind') { const f = puRead(); P.msg = 'Reading from KoBo…'; render(); const q = new URLSearchParams(Object.fromEntries(Object.entries({ region: f.region, school: f.school, from: f.from, to: f.to, grade: f.grade, enumerator: f.enumerator, stuid: f.stuid, absent: f.absent ? '1' : '' }).filter(([, v]) => v))); P.res = await api('/api/pupils?' + q); P.msg = ''; }
    else if (a === 'puCsv') { const hdr = ['Date', 'Region', 'School code', 'School', 'Grade', 'Test admin', 'Pupil ID', 'Pupil no', 'Status', 'Start', 'Minutes', 'Phone', 'Submitted']; const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const lines = [hdr.map(q).join(',')].concat(P.res.records.map((r) => [r.date, title(r.region), r.school, r.school_name, r.grade, r.enumerator, r.stuid, r.rand, r.present, r.at, r.mins, r.phone, r.sub].map(q).join(','))); const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }); const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = `pupil-records-${todayEAT()}.csv`; l.click(); return; }
  } catch (e) { P.msg = e.message; }
  render();
}

// ---------- Team patterns (HQ): who may need support, with possible reasons to check first ----------
async function loadPatterns() { try { S.pt = { ...(S.pt || {}), err: null, busy: true }; const d = await api('/api/patterns'); S.pt = { ...(S.pt || {}), data: d, err: null, busy: false }; } catch (e) { S.pt = { ...(S.pt || {}), err: e.message, busy: false }; } render(); }
const LV = { attention: ['bad', 'Needs attention'], watch: ['warn', 'Worth a conversation'], ok: ['good', 'Within the usual range'], early: ['mute', 'Too early to tell'] };
const hh = (h) => (h == null ? '–' : String(Math.round(h)).padStart(2, '0') + ':00');
function ptDots(people, get, lo, hi, label, fmtv, note) { // one dot per person, the usual range shaded, outliers stand out (no ranking)
  const pts = people.filter((p) => p.level !== 'early' && get(p) != null); if (pts.length < 5) return '';
  const vs = pts.map(get).sort((a, b) => a - b); const q = (f) => vs[Math.min(vs.length - 1, Math.floor(f * vs.length))]; const mn = Math.min(lo, vs[0]), mx = Math.max(hi, vs[vs.length - 1]); const W = 320, X = (v) => 8 + ((v - mn) / (mx - mn || 1)) * (W - 16);
  const col = { attention: 'var(--bad,#b8432a)', watch: 'var(--c2)', ok: 'var(--c1)' };
  const dots = pts.map((p, i) => `<circle cx="${X(get(p)).toFixed(1)}" cy="${(22 + ((i * 7) % 5) * 6).toFixed(1)}" r="4.2" fill="${col[p.level] || col.ok}"><title>${esc(p.name)}: ${esc(fmtv(get(p)))}</title></circle>`).join('');
  return `<div class="ptdot"><div class="m"><b>${esc(label)}</b> <span>${esc(note || '')}</span></div><svg viewBox="0 0 ${W} 58" role="img" aria-label="${esc(label)}"><rect x="${X(q(0.1)).toFixed(1)}" y="8" width="${Math.max(2, X(q(0.9)) - X(q(0.1))).toFixed(1)}" height="42" rx="6" fill="var(--teal,#2f8f9d)" opacity=".12"/><line x1="${X(q(0.5)).toFixed(1)}" x2="${X(q(0.5)).toFixed(1)}" y1="8" y2="50" stroke="var(--ink3,#888)" stroke-dasharray="3 3"/>${dots}</svg></div>`;
}
function ptStrip(p) {
  const rows = (p.strip || []).slice().reverse().map((r) => `<tr><td>${esc(shortDate(r[0]))}</td><td class="r num">${r[1]}</td><td class="r num">${r[2]}</td><td class="r num">${r[3] ?? '–'}</td><td class="r num">${r[4] ? `<b>${r[4]}</b>` : 0}</td><td class="r num">${r[5] || 0}</td><td class="r num">${hh(r[6])} to ${hh(r[7])}</td><td class="r num">${r[8] == null ? '–' : r[8] + '%'}</td><td class="r num">${r[9] == null ? '–' : r[9] + '%'}</td></tr>`).join('');
  return `<div class="tbl"><table class="dt"><thead><tr><th>Day</th><th class="r">Schools</th><th class="r">Tests</th><th class="r">Avg min</th><th class="r">Fast</th><th class="r">Late</th><th class="r">First to last</th><th class="r">Location</th><th class="r">At school</th></tr></thead><tbody>${rows || '<tr><td colspan="9" class="empty">No test days yet.</td></tr>'}</tbody></table></div>`;
}
// answer pattern: counts only, plus the exact submissions to look at in KoBo
function ptAnswers(p) {
  const A = p.ans; if (!A || (!A.recs && !(A.mm >= 3))) return '';
  const shape = { allc: 'every block all correct', allw: 'every block all wrong', nomix: 'each block one result' };
  const ex = (A.ex || []).map((e) => `<tr><td>${esc(shortDate(e[0]))}</td><td>${esc(e[1])}</td><td class="r num">${e[2]}</td><td class="r num">${e[3] ?? '–'}</td><td class="r num">${esc(e[4] || '')}</td><td class="r num">${e[5]}</td><td>${esc(shape[e[6]] || '')}</td></tr>`).join('');
  const mmx = (A.mmx || []).map((e) => `<tr><td>${esc(shortDate(e[0]))}</td><td>${esc(e[1])}</td><td class="r num">${e[2]}</td><td class="r num">${e[4] || ''}</td><td class="r num">${e[3]}</td><td class="r num">${e[5]}</td></tr>`).join('');
  const gr = A.mm >= 3 ? `<div class="m" style="margin-top:6px">Arithmetic grades: ${A.mm} of ${A.mchk} (${A.mm_pct}%) disagree with the typed answer, either marked correct when the typed answer is not the key or marked wrong when it is. Across all testers this is about 0.03%.</div>${mmx ? `<div class="tbl"><table class="dt"><thead><tr><th>Day</th><th>School</th><th class="r">Grade</th><th class="r">Start</th><th class="r">KoBo id</th><th class="r">Answers</th></tr></thead><tbody>${mmx}</tbody></table></div>` : ''}` : '';
  return `<h4 style="margin-top:10px">Answer pattern</h4><div class="m">${A.nomix} of ${A.recs} full tests (${A.nomix_pct}%) had no mixed answer block (all tests: ${p.nat_nomix_pct ?? '–'}%); ${A.whole} (${A.whole_pct}%) had the same result in every block. Mixed blocks: ${A.mixed_pct}% against ${A.exp_pct}% expected for these grades and questions, adjusted for the class where other testers tested the same grade at the school (${A.ratio ?? '–'}×). A block is mixed when some questions are right and some wrong.</div>${gr}${ex ? `<div class="tbl"><table class="dt"><thead><tr><th>Day</th><th>School</th><th class="r">Grade</th><th class="r">Min</th><th class="r">Start</th><th class="r">KoBo id</th><th>Looks like</th></tr></thead><tbody>${ex}</tbody></table></div><div class="m">Open these submissions in KoBo, or have a colleague re-test a few of these pupils. The pupil's name and number are not shown here.</div>` : ''}`;
}
function ptPhones(p) {
  const H = p.ph; if (!H || !H.tests || (H.n < 2 && !H.shared_pct)) return '';
  const rows = H.top.map((t) => `<tr><td>${esc(t[0])}</td><td class="r num">${t[1]}</td><td class="r num">${t[2]}</td><td class="r num">${t[3]}</td></tr>`).join('');
  return `<h4 style="margin-top:10px">Phones used</h4><div class="m">${H.n} phone${H.n === 1 ? '' : 's'} on field days${H.multi ? `; two or more on ${H.multi} day${H.multi === 1 ? '' : 's'}` : ''}${H.split ? `; <b>two phones at different schools on ${H.split} day${H.split === 1 ? '' : 's'}</b> (${H.split_days.map(shortDate).join(', ')})` : ''}${H.changes >= 2 ? `; the main phone changed ${H.changes} times` : ''}${H.shared_pct >= 10 ? `; ${H.shared_pct}% of tests came from a phone also used by ${esc(H.with.join(', ') || 'someone else')}` : ''}. The pilot day is not counted.</div><div class="tbl"><table class="dt"><thead><tr><th>Phone</th><th class="r">Tests</th><th class="r">Days</th><th class="r">Schools</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function ptCard(p) {
  const [cls, lab] = LV[p.level]; const open = S.pt && S.pt.open === p.name;
  const chips = p.signals.map((s) => chip(esc(s.label), p.level === 'attention' ? 'bad' : 'warn')).join(' ') + (p.patterns || []).map((x) => ' ' + chip(esc(x.text), 'teal')).join('');
  return `<div class="card ptcard ${p.level}" style="margin-top:10px"><div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:flex-start"><div style="min-width:0"><h3 style="margin:0"><a href="#" data-open="person:${esc(p.name)}">${esc(p.name)}</a> ${chip(lab, cls)}</h3><div class="m">${esc(p.position || p.role)} · ${esc(title(p.region))}${p.partner ? ' · ' + esc(p.partner) : ''} · ${fmt(p.tests)} tests on ${p.days} days</div></div><button class="btn sm sec" data-act="ptOpen" data-n="${esc(p.name)}" aria-expanded="${open}">${open ? 'Hide details' : 'Details and notes'}</button></div>
  <div style="margin:8px 0">${chips}</div><p style="margin:6px 0">${esc(p.headline || '')}</p>
  ${open ? `<div class="grid two"><div><h4>Worth checking first</h4><ul class="ptl">${p.causes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><div class="m">These are possible reasons to check with the person, not conclusions.</div></div><div><h4>Compared with peers</h4><div class="m">Fast tests ${p.fast_pct ?? '–'}% · slow ${p.slow_pct ?? '–'}% · outside field hours ${p.late_pct ?? '–'}% · pace ${p.pace ?? '–'}× the usual · ${p.tests_per_day ?? '–'} tests a day · first test about ${hh(p.first_h)}, last about ${hh(p.last_h)} · phone location on ${p.gps_pct ?? '–'}% of records${p.at_school_pct == null ? '' : ', ' + p.at_school_pct + '% of those at the school'}</div></div></div>${ptAnswers(p)}${ptPhones(p)}<h4 style="margin-top:10px">Recent days</h4>${ptStrip(p)}<div style="margin-top:8px">${noteBtn('person:' + p.name)}</div>` : ''}</div>`;
}
function viewPatterns() {
  const head = '<div class="pagehead"><div><h2>Team patterns</h2><p class="intro">Where a test administrator is far from their peers, repeatedly, so HQ can offer support early. Each flag shows possible reasons to check first. It is a prompt for a conversation, not a verdict, and it never changes a record or a payment.</p></div></div>';
  const P = S.pt || {}; if (P.err) return head + `<div class="banner bad">${esc(P.err)}</div>`;
  if (!P.data) { if (!P.busy) loadPatterns(); return head + '<div class="empty">Working out the patterns…</div>'; }
  const D = P.data; if (D.status === 'waiting') return head + '<div class="empty">The data is not ready yet. Try again in a few minutes.</div>';
  const c = D.counts; const need = D.people.filter((p) => p.level === 'attention' || p.level === 'watch');
  const tiles = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:10px"><div class="note"><b>${c.attention}</b><br>need attention</div><div class="note"><b>${c.watch}</b><br>worth a conversation</div><div class="note"><b>${c.ok}</b><br>within the usual range</div><div class="note"><b>${c.early}</b><br>too early to tell (under ${D.min_days} days or ${D.min_tests} tests)</div><div class="note"><b>${D.gps_share == null ? '–' : D.gps_share + '%'}</b><br>of records carry a phone location</div></div>`;
  const fair = '<div class="banner" style="margin-top:10px"><b>Fair use.</b> Compared with people in the same role, on repeated evidence, and only after the minimum number of days and tests. Time of day, travel and school size can explain many gaps. Concerns about the data itself still go through the Queries chain.</div>';
  const list = need.length ? need.map(ptCard).join('') : '<div class="empty" style="margin-top:10px">Nobody is outside the usual range right now.</div>';
  const regRows = D.regions.map((r) => `<tr><td><b>${esc(title(r.region))}</b> <span class="m">${esc(r.partner || '')}</span></td><td class="r num">${r.people}</td><td class="r num">${r.attention || ''}</td><td class="r num">${r.watch || ''}</td><td class="r num">${r.fast_pct ?? '–'}%</td><td class="r num">${r.pace ?? '–'}</td><td class="r num">${hh(r.first_h)}</td><td class="r num">${r.gps_pct ?? '–'}%</td><td class="r num">${r.at_school_pct ?? '–'}%</td></tr>`).join('');
  const regs = `<div class="card" style="margin-top:14px"><h3>By region</h3><div class="sub">Middle values for the people in each region. Use it to spot a team or a region that needs help with travel, phones or planning.</div><div class="tbl"><table class="dt"><thead><tr><th>Region</th><th class="r">People</th><th class="r">Attention</th><th class="r">Conversation</th><th class="r">Fast tests</th><th class="r">Pace</th><th class="r">First test</th><th class="r">Location</th><th class="r">At school</th></tr></thead><tbody>${regRows}</tbody></table></div></div>`;
  const wk = Object.entries(D.weekdays).map(([d, v]) => { const mx = Math.max(1, ...Object.values(D.weekdays).map((x) => x.tests)); return `<div class="wd2"><em>${d}</em><div class="wbar"><i style="height:${Math.round((100 * v.tests) / mx)}%" title="${v.tests} tests"></i><u style="height:${Math.round((100 * v.fast) / mx)}%;background:var(--bad,#b8432a)" title="${v.fast} fast tests"></u></div><span>${v.tests ? Math.round((1000 * v.fast) / v.tests) / 10 : 0}% fast</span></div>`; }).join('');
  const dots = `<div class="grid two">${ptDots(D.people, (p) => p.fast_pct, 0, 20, 'Fast tests (%)', (v) => v + '%', 'right means more fast tests')}${ptDots(D.people, (p) => p.pace, 0.5, 1.5, 'Average test time against the usual pace', (v) => v + '×', '1 is the usual pace')}${ptDots(D.people, (p) => p.at_school_pct, 0, 100, 'Tests recorded at the school (%)', (v) => v + '%', 'only for people with located tests')}${ptDots(D.people, (p) => p.first_h, 7, 12, 'Hour of the first test', (v) => hh(v), 'right means later')}</div>`;
  const cols = [
    { k: 'name', label: 'Person', val: (p) => p.name, search: (p) => p.name + ' ' + p.region, html: (p) => `<a href="#" data-open="person:${esc(p.name)}"><b>${esc(p.name)}</b></a><div class="m">${esc(p.position || '')} · ${esc(title(p.region))}</div>` },
    { k: 'level', label: 'Status', val: (p) => ({ attention: 0, watch: 1, ok: 2, early: 3 })[p.level], html: (p) => chip(LV[p.level][1], LV[p.level][0]) },
    { k: 'tests', label: 'Tests', cls: 'r num', val: (p) => p.tests, html: (p) => fmt(p.tests) }, { k: 'days', label: 'Days', cls: 'r num', small: 1, val: (p) => p.days, html: (p) => p.days },
    { k: 'fast', label: 'Fast %', cls: 'r num', val: (p) => p.fast_pct, html: (p) => p.fast_pct ?? '–' }, { k: 'pace', label: 'Pace', cls: 'r num', val: (p) => p.pace, html: (p) => p.pace ?? '–' },
    { k: 'late', label: 'Late %', cls: 'r num', small: 1, val: (p) => p.late_pct, html: (p) => p.late_pct ?? '–' }, { k: 'first', label: 'First test', cls: 'r num', small: 1, val: (p) => p.first_h, html: (p) => hh(p.first_h) },
    { k: 'gps', label: 'Location %', cls: 'r num', small: 1, val: (p) => p.gps_pct, html: (p) => p.gps_pct ?? '–' }, { k: 'at', label: 'At school %', cls: 'r num', small: 1, val: (p) => p.at_school_pct, html: (p) => p.at_school_pct ?? '–' },
  ];
  const filters = [{ k: 'region', label: 'Region', get: (p) => p.region || '', options: (rows) => [...new Set(rows.map((p) => p.region).filter(Boolean))].sort().map((r) => [r, title(r)]) }, { k: 'level', label: 'Status', get: (p) => p.level, options: () => Object.entries(LV).map(([k, v]) => [k, v[1]]) }];
  return `${head}${tiles}${fair}<h3 style="margin-top:14px">Needs attention and worth a conversation (${need.length})</h3>${list}
  <div class="card" style="margin-top:14px"><h3>Where people sit</h3><div class="sub">One dot per person; the shaded band is where most people sit and the dashed line is the middle. Red and gold dots are the people flagged above.</div>${dots}</div>
  <div class="card" style="margin-top:14px"><h3>Which weekdays</h3><div class="sub">All tests by weekday with the share that were fast. A weekday that stands out can point to a travel or planning pattern.</div><div class="wk2">${wk}</div></div>${regs}
  <div class="card" style="margin-top:14px"><h3>Everyone</h3>${dataTable('pt-all', cols, D.people, { filters, sort: 'level', dir: 1, placeholder: 'Search a person or region', limit: 400 })}</div>`;
}

// ---------- QA visits: the observers' quality-assurance form, scored and checked against the plan and the records (HQ) ----------
async function pollQa() { // the page stays current while it is open: new visits appear within seconds, without clearing what the person is typing or reading
  const a = document.activeElement; if (!S.who || document.hidden || S.tab !== 'qa' || S.viewAs || (a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName))) return;
  try { const d = await api('/api/qa'); const P = S.qa || {}; const old = new Set(((P.data || {}).visits || []).map((v) => String(v.id))); if (P.data) { const fresh = d.visits.filter((v) => !old.has(String(v.id))).map((v) => String(v.id)); if (fresh.length) P.fresh = [...(P.fresh || []), ...fresh]; } S.qa = { ...P, data: d, err: null }; render(); } catch { /* try again on the next tick */ }
}
if (!window.__qaTimer) window.__qaTimer = setInterval(pollQa, 20000);
async function loadQa() { try { S.qa = { ...(S.qa || {}), err: null, busy: true }; const d = await api('/api/qa'); S.qa = { ...(S.qa || {}), data: d, err: null, busy: false }; } catch (e) { S.qa = { ...(S.qa || {}), err: e.message, busy: false }; } render(); }
const qaCls = (p) => (p == null ? 'mute' : p >= 90 ? 'good' : p >= 75 ? 'warn' : 'bad');
const QA_FLAG = { date: 'Date', school: 'School', gps: 'Location', person: 'Person', plan: 'Plan', records: 'Records', register: 'Register', dup: 'Repeat', pupil: 'Pupil' };
function qaRaise(v) {
  if (!v.fails.length || v.test) return '';
  if (v.raised) return `<div class="banner" style="margin:10px 0">Sent to the team as a query by ${esc(v.raised.by)} on ${esc(fmtAt(v.raised.at))}. <a href="#" data-tab="allq">Open Queries</a></div>`;
  if (!canWrite()) return '';
  return `<div style="margin:10px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label style="flex:1;min-width:220px">Note for the team (optional)<input id="qaNote" maxlength="300" placeholder="What HQ would like them to explain"></label><button class="btn sm" data-act="qaRaise" data-id="${esc(v.id)}">Send to team as query</button></div><div class="m">The person the visit was about finds it under their queries and answers it. It then follows the normal review chain. Nothing else is sent.</div><div class="m" id="qaRaiseMsg"></div>`;
}
function qaDetail(v) {
  const secs = Object.entries(v.secs || {}).map(([k, x]) => `<tr><td>${esc(QA_SECS[k] || k)}</td><td class="r num">${x.yes} of ${x.n}</td><td class="r num">${chip(x.pct + '%', qaCls(x.pct))}</td></tr>`).join('');
  const fails = (v.fails || []).map((f) => `<li>${f.critical ? chip('Serious', 'bad') + ' ' : ''}${esc(f.label)}${f.pupil ? ` <span class="m">(pupil ${f.pupil})</span>` : ''}</li>`).join('');
  const flags = (v.flags || []).map((f) => `<li>${chip(QA_FLAG[f.t] || f.t, 'warn')} ${esc(f.text)}</li>`).join('');
  return `<div class="grid two" style="margin-top:8px"><div><h4>Score by section</h4><div class="tbl"><table class="dt"><tbody>${secs || '<tr><td class="empty">No items answered.</td></tr>'}</tbody></table></div></div><div><h4>Items answered No</h4>${fails ? `<ul class="ptl">${fails}</ul>` : '<div class="m">None.</div>'}${flags ? `<h4 style="margin-top:10px">Checks against our records</h4><ul class="ptl">${flags}</ul><div class="m">These are prompts to look at, not conclusions. Records may not have arrived yet.</div>` : ''}</div></div>${v.follow ? `<p style="margin:8px 0"><b>Follow-up:</b> ${esc(v.follow)}</p>` : ''}${v.comment ? `<p style="margin:8px 0"><b>Observer's note:</b> ${esc(v.comment)}</p>` : ''}${qaRaise(v)}<div class="m">${(v.rands || []).some((n) => n != null) ? 'Pupil numbers observed: ' + v.rands.filter((n) => n != null).join(', ') + ' · ' : ''}QA record ${esc(v.id)} · ${esc(v.observer)} · assessor ${esc(v.ass)}${v.leader ? ' · team leader ' + esc(v.leader) : ''}${v.arrival ? ' · arrived ' + esc(v.arrival) : ''}</div>`;
}
const QA_SECS = { b: 'Pre-visit compliance', c: 'Arrival and opening meeting', d: 'School readiness', e: 'Assessor and field plan', f: 'Materials', g: 'Attendance check and random selection', h: 'Room setup', i: 'Test administration' };

// the HQ report, written from the visits for the chosen period (nothing is sent anywhere; HQ decides what to do with it)
function qaReport(D, period) {
  const today = (D.sync && D.sync.at ? new Date(new Date(D.sync.at).getTime() + 3 * 3600e3) : new Date(Date.now() + 3 * 3600e3)).toISOString().slice(0, 10);
  const from = period === 'today' ? today : period === 'week' ? new Date(Date.parse(today + 'T00:00:00Z') - 6 * 86400e3).toISOString().slice(0, 10) : '';
  const vs = D.visits.filter((v) => !v.test && (!from || v.date >= from)); const label = period === 'today' ? 'today (' + shortDate(today) + ')' : period === 'week' ? 'the last 7 days' : 'all visits so far';
  if (!vs.length) return { label, lines: [], text: `QA report, ${label}\nNo QA visits in this period.` };
  const avg = Math.round(vs.reduce((a, v) => a + (v.pct || 0), 0) / vs.length); const sch = new Set(vs.map((v) => v.school)).size, ass = new Set(vs.map((v) => v.ass)).size, obs = [...new Set(vs.map((v) => v.observer))].join(', ');
  const ser = vs.filter((v) => v.critical); const flagged = vs.filter((v) => v.flags.length); const fu = vs.filter((v) => v.follow && !/^none$/i.test(v.follow));
  const cnt = {}; for (const v of vs) for (const f of v.fails) { const k = f.label; cnt[k] = (cnt[k] || 0) + 1; }
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const L = [];
  L.push(`${vs.length} visit${vs.length === 1 ? '' : 's'} at ${sch} school${sch === 1 ? '' : 's'}, ${ass} assessor${ass === 1 ? '' : 's'} observed, by ${obs}. Average checklist score ${avg}%.`);
  L.push(ser.length ? `Serious items answered No in ${ser.length} visit${ser.length === 1 ? '' : 's'}:\n` + ser.map((v) => `  - ${v.school_name} (${title(v.region_name)}), ${v.ass}, ${shortDate(v.date)}: ${v.fails.filter((f) => f.critical).map((f) => f.label + (f.pupil ? ' (pupil ' + f.pupil + ')' : '')).join('; ')}`).join('\n') : 'No serious item was answered No.');
  if (top.length) L.push('Most common items answered No: ' + top.map((t) => `${t[0]} (${t[1]})`).join('; ') + '.');
  if (fu.length) L.push(`Follow-up asked for by the observer:\n` + fu.map((v) => `  - ${v.school_name}, ${v.ass}: ${v.follow}`).join('\n'));
  L.push(flagged.length ? `${flagged.length} visit${flagged.length === 1 ? ' has' : 's have'} a record check to look at (these are prompts, not conclusions; records may not have arrived yet):\n` + flagged.slice(0, 8).map((v) => `  - ${v.school_name}, ${v.ass}: ${v.flags.map((f) => f.text).join(' ')}`).join('\n') : 'Every visit agrees with the plan, the school location and the records so far.');
  const coach = [...new Set(ser.map((v) => v.ass))]; L.push(coach.length ? 'For HQ to consider: coaching support for ' + coach.join(', ') + '. If a finding should go to a team as a query, HQ decides and raises it.' : 'For HQ to consider: nothing urgent from the visits in this period.');
  return { label, lines: L, text: `QA report, ${label}\n\n` + L.join('\n\n') };
}
function viewQa() {
  const head = '<div class="pagehead"><div><h2>QA visits</h2><p class="intro">This page shows what the HQ observers saw when they watched a tester at a school. Each visit gets a score from the checklist. It is also checked against the plan, the place of the school on the map, and the records the team sent. It is here to help us coach and follow up. It never changes a record or a payment.</p></div></div>';
  const P = S.qa || {}; if (P.err) return head + `<div class="banner bad">${esc(P.err)}</div>`;
  if (!P.data) { if (!P.busy) loadQa(); return head + '<div class="empty">Reading the QA visits…</div>'; }
  const D = P.data; const F = D.form || {}; const sy = D.sync || {}; const sm = D.summary || {};
  const btns = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${F.url ? `<a class="btn" href="${esc(F.url)}" target="_blank" rel="noopener">Open the QA form</a>` : ''}<button class="btn sec" data-act="qaRefresh" ${P.busy ? 'disabled' : ''}>${P.busy ? 'Reading…' : 'Read new visits now'}</button><span class="m" style="align-self:center">${sy.at ? 'Last read ' + esc(fmtAt(sy.at)) + (sy.ok === false ? ' · <b>could not read the form: ' + esc(sy.error || '') + '</b>' : '') : 'Not read yet'}</span></div>`;
  if (!F.configured) return head + '<div class="banner bad">The QA form is not connected yet.</div>';
  if (!D.visits.length) return `${head}${btns}<div class="empty">No QA visits yet. After the first visit is submitted it appears here within a minute, without refreshing the page.</div><div class="banner" style="margin-top:10px">Observers: open the QA form. Choose the school and the tester. Answer Yes, No or Not applicable for each item. When the form asks, write the pupil number, so the visit can be matched to the test record.</div>`;
  const tiles = `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin-top:10px"><div class="note"><b>${sm.visits}</b><br>visits at ${sm.schools} school${sm.schools === 1 ? '' : 's'}</div><div class="note"><b>${sm.assessors}</b><br>assessors observed</div><div class="note"><b>${sm.avg_pct == null ? '–' : sm.avg_pct + '%'}</b><br>average checklist score</div><div class="note"><b>${sm.critical_visits}</b><br>visits with a serious item answered No</div><div class="note"><b>${sm.flagged}</b><br>visits with a record check to look at</div></div>`;
  const secRows = Object.values(sm.sections || {}).filter((x) => x.pct != null).map((x) => `<tr><td>${esc(x.label)}</td><td class="r num">${chip(x.pct + '%', qaCls(x.pct))}</td></tr>`).join('');
  const topRows = (sm.top_fails || []).map((x) => `<tr><td style="white-space:normal;min-width:0">${x.critical ? chip('Serious', 'bad') + ' ' : ''}${esc(x.label)}</td><td class="r num">${x.fails} of ${x.asked}</td></tr>`).join('');
  const asRows = (sm.by_assessor || []).map((x) => `<tr><td>${esc(x.name)}</td><td class="r num">${x.visits}</td><td class="r num">${x.avg_pct == null ? '–' : chip(x.avg_pct + '%', qaCls(x.avg_pct))}</td><td class="r num">${x.critical || ''}</td></tr>`).join('');
  const rgRows = (sm.by_region || []).map((x) => `<tr><td>${esc(title(x.region))}</td><td class="r num">${x.visits}</td><td class="r num">${x.avg_pct == null ? '–' : chip(x.avg_pct + '%', qaCls(x.avg_pct))}</td><td class="r num">${x.critical || ''}</td></tr>`).join('');
  const cols = [
    { k: 'date', label: 'Date', val: (v) => v.date, search: (v) => v.date, html: (v) => esc(shortDate(v.date)) },
    { k: 'school', label: 'School', val: (v) => v.school_name, search: (v) => v.school_name + ' ' + v.school + ' ' + v.ass + ' ' + v.observer, html: (v) => `${v.test ? chip('Practice', 'mute') + ' ' : ''}${(P.fresh || []).includes(String(v.id)) ? chip('New', 'teal') + ' ' : ''}<b>${esc(v.school_name)}</b><div class="m">${esc(title(v.region_name))}${v.lga_name ? ' · ' + esc(title(v.lga_name)) : ''}</div>` },
    { k: 'ass', label: 'Assessor', val: (v) => v.ass, html: (v) => esc(v.ass) },
    { k: 'obs', label: 'Observer', small: 1, val: (v) => v.observer, html: (v) => esc(v.observer) },
    { k: 'pct', label: 'Score', cls: 'r num', val: (v) => v.pct, html: (v) => (v.pct == null ? '–' : chip(v.pct + '%', qaCls(v.pct))) },
    { k: 'crit', label: 'Serious', cls: 'r num', val: (v) => v.critical, html: (v) => (v.critical ? chip(String(v.critical), 'bad') : '') },
    { k: 'flags', label: 'Checks', cls: 'r num', val: (v) => v.flags.length, html: (v) => (v.flags.length ? chip(String(v.flags.length), 'warn') : '') },
    { k: 'more', label: '', html: (v) => `<button class="btn sm sec" data-act="qaOpen" data-id="${esc(v.id)}" aria-expanded="${P.open === String(v.id)}">${P.open === String(v.id) ? 'Hide' : 'Details'}</button>` },
  ];
  const filters = [{ k: 'region', label: 'Region', get: (v) => v.region_name || '', options: (rows) => [...new Set(rows.map((v) => v.region_name).filter(Boolean))].sort().map((r) => [r, title(r)]) }, { k: 'observer', label: 'Observer', get: (v) => v.observer, options: (rows) => [...new Set(rows.map((v) => v.observer).filter(Boolean))].sort().map((r) => [r, r]) }];
  const open = D.visits.find((v) => String(v.id) === P.open);
  const per = P.period || 'week'; const R = qaReport(D, per);
  const report = `<div class="card" style="margin-top:14px"><h3>HQ report</h3><div class="sub">Written automatically from the visits. Copy it into an email or message if HQ wants to share it.</div><div class="toolbar"><select data-qaper aria-label="Period">${[['today', 'Today'], ['week', 'Last 7 days'], ['all', 'All visits']].map((o) => `<option value="${o[0]}" ${per === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select><button class="btn sm sec" data-act="qaCopy">Copy report</button><span class="m" id="qaMsg"></span></div><div class="qarep">${R.lines.length ? R.lines.map((l) => `<p style="margin:8px 0;white-space:pre-line">${esc(l)}</p>`).join('') : '<p class="m">No QA visits in this period.</p>'}</div></div>`;
  return `${head}${btns}${tiles}${report}
  <div class="card" style="margin-top:14px"><h3>All visits</h3>${dataTable('qa-all', cols, D.visits, { filters, sort: 'date', dir: -1, placeholder: 'Search a school, assessor or observer', limit: 400 })}${open ? `<div class="card" style="margin-top:10px"><h3 style="margin:0">${esc(open.school_name)} · ${esc(shortDate(open.date))} · ${esc(open.ass)}</h3>${qaDetail(open)}</div>` : ''}</div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>By section</h3><div class="sub">Share of items answered Yes, averaged over visits.</div><div class="tbl"><table class="dt"><thead><tr><th>Section</th><th class="r">Yes</th></tr></thead><tbody>${secRows}</tbody></table></div></div><div class="card"><h3>Items most often answered No</h3><div class="sub">Times answered No, out of times asked.</div><div class="tbl"><table class="dt"><thead><tr><th>Item</th><th class="r">No</th></tr></thead><tbody>${topRows || '<tr><td colspan="2" class="empty">None yet.</td></tr>'}</tbody></table></div></div></div>
  <div class="grid two" style="margin-top:14px"><div class="card"><h3>By assessor</h3><div class="sub">Lowest average first. A few visits is not a pattern; use it to plan coaching.</div><div class="tbl"><table class="dt"><thead><tr><th>Assessor</th><th class="r">Visits</th><th class="r">Score</th><th class="r">Serious</th></tr></thead><tbody>${asRows}</tbody></table></div></div><div class="card"><h3>By region</h3><div class="tbl"><table class="dt"><thead><tr><th>Region</th><th class="r">Visits</th><th class="r">Score</th><th class="r">Serious</th></tr></thead><tbody>${rgRows}</tbody></table></div></div></div>`;
}

// ---------- Coverage: every school visit has an RC or ARC (or a volunteer leading in their place). Coordinators settle unclear days; HQ sees all regions ----------
async function loadCover() { try { S.cv = { ...(S.cv || {}), err: null, busy: true }; const r = S.who.role === 'hq' && S.cv.region ? '?region=' + S.cv.region : ''; const d = await api('/api/cover' + r); S.cv = { ...S.cv, data: d, err: null, busy: false }; } catch (e) { S.cv = { ...(S.cv || {}), err: e.message, busy: false }; } render(); }
async function loadCoverMine() { try { S.cvMine = await api('/api/cover'); } catch { S.cvMine = { acting: [] }; } render(); }
function cvActingBanner() { const a = ((S.cvMine || {}).acting || []).filter((x) => x.date >= (S.ov || {}).today); if (!S.cvMine) { loadCoverMine(); return ''; } if (!a.length) return ''; return `<div class="banner" style="margin:10px 0"><b>You will lead a school visit.</b> ${a.map((x) => `${esc(x.school_name)}, ${esc(dayName(x.date))}`).join('; ')}. Your coordinator cannot be there, so they chose you to lead. Lead the visit like the RC or ARC would: greet the head teacher, hold the opening meeting, check the register and the random numbers.<br><b>Utaongoza ziara ya shule.</b> Mratibu wako hawezi kuwepo, hivyo amekuchagua wewe kuongoza. Mkaribishe mwalimu mkuu, endesha kikao cha ufunguzi, kagua daftari la mahudhurio na namba za nasibu.</div>`; }
const cvState = (s) => ({ confirmed: chip('Done', 'good'), absent: chip('Away', 'warn'), leave: chip('On leave', 'warn'), open: chip('Not yet', 'bad') }[s] || chip(esc(s), 'mute'));
const cvDue = (iso) => `${dayName(iso.slice(0, 10))} ${iso.slice(11, 16)}`;
const CV_KIND = { sick: 'Sick leave', leave: 'Approved leave', duty: 'Other duty', other: 'Other' };
function cvIntro() { return `<details style="margin:12px 0"><summary><b>Why this page? (tap to read)</b></summary><div class="banner" style="margin:6px 0">Every school visit needs an RC or an ARC to lead it. Until now, the plan could show one coordinator at several schools on the same day, and nobody checked who was really going where. That was a gap in the system. The teams also did not notice it.<ul style="margin:6px 0 0 18px"><li><b>If a day is clear</b>, you do nothing.</li><li><b>If a day is not clear</b>, we tell you why. Please choose who leads each school.</li><li><b>If you will be away</b>, tell us. Choose a volunteer from the team to lead in your place. We call this person the acting coordinator.</li><li>When the RC and the ARC are at the same school, the RC leads.</li><li>One person or one team cannot run three schools in one day.</li></ul></div></details>`; }
function cvDay(D, data) {
  const hq = data.role === 'hq'; const edit = !hq || canWrite(); const d = D.date; const live = d >= (data.live_from || '0'); const todo = !D.clear && !D.complete;
  const tone = !todo ? 'good' : live ? '' : 'warn';
  const pill = D.clear ? '<span class="act-pill good">Clear: nothing to do</span>' : D.complete ? '<span class="act-pill good">Done</span>' : live ? '<span class="act-pill">Action needed</span>' : '<span class="act-pill warn">Please have a look</span>';
  const rows = D.schools.map((s) => { const opts = [...data.coordinators.map((c) => ({ v: c.name, l: `${c.name} (${c.position})` })), ...s.vols.map((n) => ({ v: n, l: `${n} (acting)` }))]; const cur = s.assigned ? s.assigned.name : s.plan_lead || '';
    const iss = s.issues.filter((i) => ['no_coordinator', 'lead_on_leave', 'shared_team', 'rc_rule', 'overload'].includes(i.t)).map((i) => `<div class="m" style="color:var(--bad);font-weight:600;white-space:normal;max-width:420px">${esc(i.text)}</div>`).join('');
    return `<tr><td><b>${esc(s.name)}</b><div class="m">${esc(title(s.lga))} · starts ${esc(s.start || '')}</div></td><td class="m">${esc(s.team.join(', ') || '–')}</td><td><select data-cv="${esc(d + '|' + s.school)}" ${edit ? '' : 'disabled'}><option value="">Choose…</option>${opts.map((o) => `<option value="${esc(o.v)}" ${o.v === cur ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>${s.assigned ? `<div class="m">Chosen by ${esc(s.assigned.by)}</div>` : ''}${iss}</td></tr>`; }).join('');
  const mine = (data.coordinators.find((c) => String(c.id) === String(data.me)) || null);
  const coords = D.coordinators.map((c) => `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:4px 0"><b>${esc(c.name)}</b> <span class="m">${esc(c.position)}</span> ${cvState(c.state)}${c.confirm && c.confirm.reason ? ` <span class="m">${esc(CV_KIND[c.confirm.reason] || '')}${c.confirm.note ? ': ' + esc(c.confirm.note) : ''}</span>` : ''}${hq && edit && c.state === 'open' ? `<button class="btn sm sec" data-act="cvConfirm" data-date="${esc(d)}" data-id="${esc(c.id)}">Mark ${esc(c.name.split(' ')[0])} as done</button>` : ''}</div>`).join('');
  const away = mine && edit ? `<details style="margin-top:8px"><summary>I will not be there</summary><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-top:6px"><label>Why?<select id="cvR${esc(d)}"><option value="sick">Sick leave</option><option value="leave">Approved leave</option><option value="duty">Other duty</option><option value="other">Other</option></select></label><label style="flex:1;min-width:200px">Short note (please do not write health details)<input id="cvN${esc(d)}" maxlength="200"></label><button class="btn sm sec" data-act="cvAway" data-date="${esc(d)}" data-id="${esc(mine.id)}">Save: I will be away</button></div><div class="m">Next, for each school you would have led, choose a volunteer from the team to lead in your place. Then press <b>Save</b>.</div></details>` : '';
  const why = todo && D.reasons && D.reasons.length ? `<div style="margin:8px 0"><b>Why this day needs you:</b><ul style="margin:4px 0 0 18px">${D.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  const steps = todo ? `<div class="act-steps"><span><b>1</b>Choose who leads each school</span><span><b>2</b>Press ${mine ? 'Save and confirm' : 'Save'}</span></div>` : '';
  return `<div class="act-card ${tone}" id="cvd-${esc(d)}"><div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:center"><h3 style="margin:0">${esc(dayName(d))} ${d === data.today ? chip('Today', 'teal') : ''}</h3><div>${pill}${todo ? ` <span class="m">Please do this by ${esc(cvDue(D.deadline))}</span>` : ''}</div></div>${why}${steps}
  <div class="tbl"><table class="dt"><thead><tr><th>School</th><th>Team in the plan</th><th>Who leads this school?</th></tr></thead><tbody>${rows}</tbody></table></div>${todo ? coords : ''}
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${edit ? `<button class="btn ${todo ? 'big' : 'sm'}" data-act="cvSave" data-date="${esc(d)}" ${mine ? `data-id="${esc(mine.id)}"` : ''}>${mine ? 'Save and confirm' : 'Save'}</button>` : ''}</div>${away}<div class="m" id="cvMsg${esc(d)}"></div></div>`;
}
const CV_LAB = { records_right: 'The records are right. The plan was out of date.', leave: 'A coordinator was away on leave.', other: 'Something else happened.' };
function cvHist(R) { return (R.history || []).length ? `<details style="margin-top:6px"><summary class="m">What happened so far</summary>${R.history.map((h) => `<div class="m">${esc(fmtAt(h.at))} · ${esc(h.by)} · ${esc(h.action)}${h.note ? ': ' + esc(h.note) : ''}</div>`).join('')}</details>` : ''; }
function cvReviewBox(R, data) { const can = data.can_review ? data.can_review[R.stage] : data.role === 'hq' && canWrite(); if (!can) return ''; const k = R.region + '|' + R.date;
  return `<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label style="flex:1;min-width:200px">Note (needed only if you send it back)<input data-cvrn="${esc(k)}" maxlength="300"></label><button class="btn sm" data-act="cvReview" data-r="${esc(R.region)}" data-date="${esc(R.date)}" data-dec="approve">${R.stage === 'hq1' ? 'Approve and send to Mundo' : 'Approve and finish'}</button><button class="btn sm sec" data-act="cvReview" data-r="${esc(R.region)}" data-date="${esc(R.date)}" data-dec="reject">Send back</button></div>`; }
function cvRow(R, data) {
  const edit = data.role === 'hq' ? canWrite() : true; const done = R.response; const open = ['open', 'rework'].includes(R.stage); const wait = ['hq1', 'final'].includes(R.stage);
  const tone = R.stage === 'closed' ? 'good' : wait ? 'wait' : '';
  const pill = R.stage === 'closed' ? `<span class="act-pill good">${R.auto ? 'Done by itself' : 'Done'}</span>` : wait ? `<span class="act-pill wait">${esc(R.stage_label)}: nothing for you to do</span>` : R.overdue ? '<span class="act-pill">Late: please answer now</span>' : `<span class="act-pill">${R.stage === 'rework' ? 'Sent back: please answer again' : 'Action needed'}</span>`;
  const sch = R.schools.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.plan_lead || '–')}</td><td>${esc(s.present.join(', ') || 'nobody')}</td><td class="m">${esc(s.testers.join(', ') || '–')}</td></tr>`).join('');
  const act = R.needs_acting.map((n) => `<label style="display:block;margin:4px 0">Who led the visit at <b>${esc(n.name)}</b>?<select data-cvact="${esc(R.date + '|' + n.school)}"><option value="">Choose…</option>${n.testers.map((t) => `<option>${esc(t)}</option>`).join('')}<option value="nobody">Nobody (please say why in the note)</option></select></label>`).join('');
  const back = R.stage === 'rework' && R.history.length ? `<div style="margin-top:8px"><b>This was sent back to you:</b> ${esc((R.history.filter((h) => h.action === 'sent back').pop() || {}).note || '')}</div>` : '';
  const summary = done ? `<div class="m" style="margin-top:8px"><b>${esc(done.by)}</b> answered: ${esc(CV_LAB[done.choice])}${done.note ? ' ' + esc(done.note) : ''}${Object.keys(done.acting || {}).length ? ' Led the visit: ' + esc(Object.entries(done.acting).map(([k, v]) => `${(R.schools.find((x) => x.school === k) || {}).name || k}: ${v}`).join('; ')) : ''}</div>` : '';
  const steps = open ? '<div class="act-steps"><span><b>1</b>Say what happened</span><span><b>2</b>Press Send my answer</span></div>' : '';
  const form = open && edit ? `<div style="margin-top:8px"><label style="display:block">What happened?<select data-cvch="${esc(R.date)}"><option value="records_right">${CV_LAB.records_right}</option><option value="leave">${CV_LAB.leave}</option><option value="other">${CV_LAB.other}</option></select></label><label style="display:block;margin-top:4px">Which coordinator was away? (only if on leave)<select data-cvwho="${esc(R.date)}">${data.coordinators.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.position)})</option>`).join('')}</select></label>${act}<label style="display:block;margin-top:4px">Note (needed if something else happened)<input data-cvnote="${esc(R.date)}" maxlength="300" style="width:100%"></label><button class="btn big" style="margin-top:8px" data-act="cvRow" data-date="${esc(R.date)}">Send my answer</button><div class="m" id="cvRM${esc(R.date)}"></div></div>` : '';
  const rev = wait ? cvReviewBox(R, data) : '';
  return `<div class="act-card ${tone}" id="cvr-${esc(R.date)}"><div style="display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;align-items:center"><h3 style="margin:0">${esc(dayName(R.date))}</h3><div>${pill}${open ? ` <span class="m">Please answer by ${esc(dayName(R.due))}</span>` : ''}</div></div><div class="m" style="margin-top:4px">On this day the plan and the test records do not match. We only want to understand what happened. Nobody is in trouble.</div>${R.leave_on_record.length ? `<div class="m">Leave on record: ${R.leave_on_record.map((l) => esc(l.name) + (l.approved ? ' (approved)' : ' (waiting for HQ)')).join('; ')}</div>` : ''}${steps}<div class="tbl"><table class="dt"><thead><tr><th>School</th><th>Who the plan said would lead</th><th>Who the records show was there</th><th>Who did the testing</th></tr></thead><tbody>${sch}</tbody></table></div>${back}${summary}${form}${rev}${cvHist(R)}</div>`;
}
function cvLeave(data, people) {
  const L = (data.leave || []).map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.from === l.to ? shortDate(l.from) : shortDate(l.from) + ' to ' + shortDate(l.to))}</td><td>${esc(CV_KIND[l.kind])}</td><td>${l.approved ? chip('Approved', 'good') + ' <span class="m">' + esc(l.approved_by || '') + '</span>' : chip('Waiting for HQ', 'warn')}</td><td>${data.role === 'hq' && canWrite() ? `${l.approved ? '' : `<button class="btn sm sec" data-act="cvLeave" data-op="approve" data-id="${esc(l.id)}">Approve</button> `}<button class="btn sm ghost" data-act="cvLeave" data-op="remove" data-id="${esc(l.id)}">Remove</button>` : !l.approved ? `<button class="btn sm ghost" data-act="cvLeave" data-op="remove" data-id="${esc(l.id)}">Remove</button>` : ''}</td></tr>`).join('');
  const canAdd = data.role === 'hq' ? canWrite() : true; const who = data.role === 'hq' ? `<label>Coordinator<select id="cvLWho">${people.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.position)}${c.region ? ', ' + esc(title(c.region)) : ''})</option>`).join('')}</select></label>` : '';
  const form = canAdd ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-top:8px">${who}<label>First day<input id="cvLFrom" type="date"></label><label>Last day<input id="cvLTo" type="date"></label><label>Kind<select id="cvLKind"><option value="sick">Sick leave</option><option value="leave">Approved leave</option><option value="duty">Other duty</option><option value="other">Other</option></select></label><label style="flex:1;min-width:160px">Note (please do not write health details)<input id="cvLNote" maxlength="120"></label>${data.role === 'hq' ? '<label style="flex:1;min-width:160px">Approved by (name and date of the email)<input id="cvLBy" maxlength="80"></label>' : ''}<button class="btn sm" data-act="cvLeave" data-op="add">${data.role === 'hq' ? 'Save leave' : 'Report my leave'}</button></div><div class="m" id="cvLM"></div>` : '';
  return `<div class="card" style="margin-top:14px"><h3>Leave</h3><div class="sub">${data.role === 'hq' ? 'HQ saves or approves leave here. A coordinator can also report their own leave, and then HQ approves it.' : 'Tell us here when you will be away. HQ will approve it. Please do not write health details.'} We use leave to ask for an acting coordinator on those days.</div>${L ? `<div class="tbl"><table class="dt"><thead><tr><th>Coordinator</th><th>Days</th><th>Kind</th><th>Status</th><th></th></tr></thead><tbody>${L}</tbody></table></div>` : '<div class="m">No leave saved yet.</div>'}${form}</div>`;
}
function cvQueue(D) { if (!(D.review || []).length) return ''; return `<div class="act-card wait" id="cvq"><h3 style="margin:0">Past days waiting for HQ (${D.review.length})</h3><div class="sub">Joram checks first. Then Mundo makes the last check. Answers that finish by themselves are not shown here.</div>${D.review.map((x) => { const R = { ...x, response: x.response, schools: [], history: x.history }; const done = x.response; return `<div style="border-top:1px solid var(--line);padding:8px 0"><b>${esc(title(x.region))}</b> · ${esc(dayName(x.date))} ${chip(x.stage_label, 'teal')}<div class="m">${esc(x.schools.join(', '))}</div>${done ? `<div class="m"><b>${esc(done.by)}</b>: ${esc(CV_LAB[done.choice])}${done.note ? ' ' + esc(done.note) : ''}${Object.keys(done.acting || {}).length ? ' Led the visit: ' + esc(Object.entries(done.acting).map(([k, v]) => v).join(', ')) : ''}</div>` : ''}${cvReviewBox(R, D)}${cvHist(R)}</div>`; }).join('')}</div>`; }
function cvBoard(items, goodText) {
  if (!items.length) return `<div class="act-board good"><span class="act-big">✔ All clear</span><span class="act-sub">${esc(goodText)}</span></div>`;
  return `<div class="act-board" role="alert"><span class="act-big">⚠ Action needed</span><span class="act-sub">${items.length === 1 ? '1 thing needs you.' : items.length + ' things need you.'} Tap one:</span><ol>${items.map((t) => `<li><button class="btn" data-act="${t.act || 'cvGo'}" ${t.to ? `data-to="${esc(t.to)}"` : ''} ${t.r !== undefined ? `data-r="${esc(t.r)}"` : ''}>${esc(t.label)} ›</button></li>`).join('')}</ol></div>`;
}
function viewCover() {
  const head = '<div class="pagehead"><div><h2>' + (S.who.role === 'hq' ? 'Coverage' : 'Confirm days') + '</h2><p class="intro">Who leads each school, each day.</p></div></div>';
  const P = S.cv || {}; if (P.err) return head + `<div class="banner bad">${esc(P.err)}</div>`;
  if (!P.data) { if (!P.busy) loadCover(); return head + '<div class="empty">Loading…</div>'; }
  const D = P.data; const hq = D.role === 'hq'; const live = D.live_from || '0';
  if (hq && !P.region) {
    const mine = (D.review || []).filter((x) => D.can_review && D.can_review[x.stage]);
    const unclear = D.regions.filter((r) => r.next && r.next.state === 'open' && r.next.date >= live);
    const items = [...(mine.length ? [{ label: `Check ${mine.length} answer${mine.length === 1 ? '' : 's'} from the regions`, to: 'cvq' }] : []), ...unclear.map((r) => ({ label: `${title(r.region)}: the plan for ${dayName(r.next.date)} is not clear`, act: 'cvRegion', r: r.region }))];
    const rows = D.regions.map((r) => `<tr><td><b>${esc(title(r.region))}</b> <button class="btn sm sec" data-act="cvRegion" data-r="${esc(r.region)}">Open</button></td><td>${r.next ? esc(dayName(r.next.date)) + ' ' + chip(r.next.state === 'clear' ? 'Clear' : r.next.state === 'complete' ? 'Done' : 'Not clear', r.next.state === 'open' ? 'bad' : 'good') : '<span class="m">no visits</span>'}</td><td>${r.next ? r.next.coordinators.map((c) => `${esc(c.position)} ${cvState(c.state)}`).join(' ') : ''}</td><td class="r num">${r.next ? r.next.unassigned || '' : ''}</td><td class="r num">${r.rows_open ? r.rows_open + (r.rows_overdue ? ' (' + r.rows_overdue + ' late)' : '') : ''}</td><td class="r num">${r.rows_hq || ''}</td></tr>`).join('');
    const people = [...new Map((D.coordinators || []).map((c) => [c.id, c])).values()];
    return `${head}${cvBoard(items, 'Every region has a clear plan, and nothing waits for your check.')}<div class="card"><h3>All regions: next working day${D.next_day ? ', ' + esc(dayName(D.next_day)) : ''}</h3><div class="sub">${D.deadline ? 'Coordinators fix unclear days by ' + esc(cvDue(D.deadline)) + '. ' : ''}A clear day needs nobody. Answers about past days wait here for Joram, then Mundo.</div><div class="tbl"><table class="dt"><thead><tr><th>Region</th><th>Next day</th><th>RC and ARC</th><th class="r">No leader</th><th class="r">To answer</th><th class="r">At HQ</th></tr></thead><tbody>${rows}</tbody></table></div></div>${cvQueue(D)}${cvLeave({ ...D, role: 'hq' }, people)}${cvIntro()}`;
  }
  const back = hq ? '<button class="btn sm sec" data-act="cvRegion" data-r="">Back to all regions</button>' : '';
  const todoDays = D.days.filter((x) => !x.clear && !x.complete); const redDays = todoDays.filter((x) => x.date >= live); const warnDays = todoDays.filter((x) => x.date < live); const okDays = D.days.filter((x) => x.clear || x.complete);
  const openRows = D.rows.filter((r) => ['open', 'rework'].includes(r.stage)); const waitRows = D.rows.filter((r) => ['hq1', 'final'].includes(r.stage)); const doneRows = D.rows.filter((r) => r.stage === 'closed');
  const items = [...redDays.map((x) => ({ label: `Fix ${dayName(x.date)}: choose who leads each school`, to: 'cvd-' + x.date })), ...openRows.map((r) => ({ label: `Answer ${dayName(r.date)} (by ${dayName(r.due)})${r.overdue ? ' · LATE' : ''}`, to: 'cvr-' + r.date }))];
  const sec = (t, inner) => (inner ? `<h3 style="margin:18px 0 0">${t}</h3>${inner}` : '');
  const done = okDays.length + doneRows.length ? `<details style="margin-top:16px"><summary><b>Finished and clear (${okDays.length + doneRows.length})</b></summary>${okDays.map((x) => cvDay(x, D)).join('')}${doneRows.map((r) => cvRow(r, D)).join('')}</details>` : '';
  return `${head}${back}${cvBoard(items, hq ? 'This region has nothing waiting.' : 'Nothing needs you right now. Thank you!')}${sec('Heads-up: please have a look', warnDays.map((x) => cvDay(x, D)).join(''))}${sec('Needs you now', redDays.map((x) => cvDay(x, D)).join('') + openRows.map((r) => cvRow(r, D)).join(''))}${sec('Waiting for HQ', waitRows.map((r) => cvRow(r, D)).join(''))}${done}${cvLeave(D, D.people.filter((p) => p.position !== 'Volunteer').map((p) => ({ ...p, region: '' })))}${cvIntro()}`;
}

// ---------- Visit map: school pins by status. Field teams see their own region; HQ sees every school plus the location checks ----------
async function loadMap() { try { S.mp = { ...(S.mp || {}), err: null, busy: true }; const d = await api('/api/map'); S.mp = { ...(S.mp || {}), data: d, err: null, busy: false, vb: null }; } catch (e) { S.mp = { ...(S.mp || {}), err: e.message, busy: false }; } if (!S.tz) { try { S.tz = await (await fetch('/tz_regions.json')).json(); } catch { S.tz = { paths: {}, k: 0.994 }; } } render(); }
const MP_COL = { done: 'var(--good,#2e8b57)', started: 'var(--gold,#e0a526)', waiting: 'var(--ink3,#8a94a6)' };
const mpK = () => (S.tz && S.tz.k) || 0.994; const mpX = (lon) => lon * mpK() * 100, mpY = (lat) => -lat * 100;
function mpFit(list) { // the view that holds these schools with a little room around them
  const pts = list.length ? list : (S.mp.data.schools || []); if (!pts.length) return [0, 0, 1000, 1000];
  const xs = pts.map((p) => mpX(p.lon)), ys = pts.map((p) => mpY(p.lat)); let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, span = Math.max(60, x1 - x0, y1 - y0) * 1.24; return [cx - span / 2, cy - span / 2, span, span]; // square frame with room around the schools
}
// one marker: a circle for Treatment, a square for Control, a triangle for Pilot (colour still shows the visit status)
function mpShape(el, r) { const cx = +el.dataset.cx, cy = +el.dataset.cy, t = el.tagName.toLowerCase(); if (t === 'circle') el.setAttribute('r', r.toFixed(2)); else if (t === 'rect') { const q = r * 0.9; el.setAttribute('x', (cx - q).toFixed(2)); el.setAttribute('y', (cy - q).toFixed(2)); el.setAttribute('width', (2 * q).toFixed(2)); el.setAttribute('height', (2 * q).toFixed(2)); } else { const q = r * 1.25; el.setAttribute('points', `${cx.toFixed(2)},${(cy - q).toFixed(2)} ${(cx + q).toFixed(2)},${(cy + q * 0.75).toFixed(2)} ${(cx - q).toFixed(2)},${(cy + q * 0.75).toFixed(2)}`); } }
const mpTag = (arm) => (arm === 'Control' ? 'rect' : arm === 'Pilot' ? 'polygon' : 'circle');
function mpApply() { // update the view in place (no full redraw), keeping pins and labels the same size on screen
  const svg = document.getElementById('mpsvg'), M = S.mp; if (!svg || !M || !M.vb) return; const [x, y, w, h] = M.vb; svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  const px = svg.clientWidth || 360, u = w / px; svg.querySelectorAll('[data-r]').forEach((c) => mpShape(c, +c.dataset.r * u)); svg.querySelectorAll('text[data-fs]').forEach((t) => { t.setAttribute('font-size', (+t.dataset.fs * u).toFixed(2)); t.setAttribute('stroke-width', (3 * u).toFixed(2)); });
}
function mpZoom(f, cx, cy) { const M = S.mp; const [x, y, w, h] = M.vb; const nw = Math.min(2600, Math.max(25, w * f)), nh = h * (nw / w); const fx = cx == null ? 0.5 : cx, fy = cy == null ? 0.5 : cy; M.vb = [x + (w - nw) * fx, y + (h - nh) * fy, nw, nh]; mpApply(); }
function viewMap() {
  const head = '<div class="pagehead"><div><h2>Visit map</h2><p class="intro">Every school, coloured by how its visit is going. Pinch or use + and - to zoom, drag to move, tap a school for its details.</p></div></div>';
  const M = S.mp || {}; if (M.err) return head + `<div class="banner bad">${esc(M.err)}</div>`;
  if (!M.data || !S.tz) { if (!M.busy) loadMap(); return head + '<div class="empty">Loading the map…</div>'; }
  const D = M.data; if (D.status === 'waiting') return head + '<div class="empty">The data is not ready yet.</div>';
  const f = M.f || (M.f = { region: '', status: '', arm: '', today: false, check: false }); const list = D.schools.filter((s) => (!f.region || s.region === f.region) && (!f.status || s.status === f.status) && (!f.arm || s.arm === f.arm) && (!f.today || s.today) && (!f.check || s.check));
  const regions = [...new Set(D.schools.map((s) => s.region))].sort(); const sel = D.schools.find((s) => s.id === M.sel) || null;
  if (!M.vb) M.vb = mpFit(f.region || f.status || f.arm || f.today || f.check ? list : D.schools);
  const px = M.px || 360, u = M.vb[2] / px;
  const ours = new Set(D.schools.map((s) => s.region.toLowerCase())); const paths = Object.entries(S.tz.paths || {}).map(([nm, d]) => { const mine = ours.has(nm.toLowerCase()); return `<path d="${d}" fill="${mine ? 'var(--teal-soft,rgba(47,143,157,.13))' : 'var(--card,#fff)'}" stroke="var(--ink3,#8a94a6)" stroke-width="1" stroke-opacity="${mine ? '.75' : '.4'}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`; }).join('');
  const cen = {}; for (const s of D.schools) { const c = (cen[s.region] ||= [0, 0, 0]); c[0] += s.lon; c[1] += s.lat; c[2]++; }
  const labels = Object.entries(cen).filter(([r]) => !f.region || r === f.region).map(([r, c]) => `<text x="${mpX(c[0] / c[2]).toFixed(1)}" y="${mpY(c[1] / c[2]).toFixed(1)}" text-anchor="middle" data-fs="12" font-size="${(12 * u).toFixed(2)}" font-weight="700" fill="var(--ink2,#44506b)" stroke="var(--card,#fff)" stroke-width="${(3 * u).toFixed(2)}" paint-order="stroke" opacity=".85" pointer-events="none">${esc(title(r))}</text>`).join('');
  const rank = { waiting: 0, started: 1, done: 2 };
  const dots = list.slice().sort((a, b) => (a.check ? 1 : 0) - (b.check ? 1 : 0) || rank[a.status] - rank[b.status]).map((s) => { const on = s.id === M.sel, r = on ? 8 : 4.4, tag = mpTag(s.arm), cx = mpX(s.lon), cy = mpY(s.lat); return `<${tag} data-act="mpPick" data-id="${esc(s.id)}" data-r="${r}" data-cx="${cx.toFixed(1)}" data-cy="${cy.toFixed(1)}" ${tag === 'circle' ? `cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * u).toFixed(2)}"` : ''} fill="${MP_COL[s.status]}" stroke="${s.check ? 'var(--bad,#b8432a)' : 'var(--card,#fff)'}" stroke-width="${s.check ? 2.5 : 1.3}" vector-effect="non-scaling-stroke" tabindex="0" role="button" aria-label="${esc(s.name)}"><title>${esc(s.name)} (${esc(title(s.region))}${s.arm ? ', ' + esc(s.arm) : ''}): ${s.status === 'done' ? 'complete' : s.status === 'started' ? 'in progress' : 'not started'}</title></${tag}>`; }).join('');
  const n = (st) => D.schools.filter((s) => s.status === st).length;
  const legend = `<div class="mplg"><span><i style="background:${MP_COL.done}"></i>Complete ${n('done')}</span><span><i style="background:${MP_COL.started}"></i>In progress ${n('started')}</span><span><i style="background:${MP_COL.waiting}"></i>Not started ${n('waiting')}</span>${D.detail ? '<span><i style="background:none;border:2.5px solid var(--bad,#b8432a)"></i>Location check</span>' : ''}</div><div class="mplg"><span><svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="var(--ink3,#8a94a6)"/></svg>Treatment ${D.schools.filter((s) => s.arm === 'Treatment').length}</span><span><svg width="14" height="14" viewBox="0 0 14 14"><rect x="1.5" y="1.5" width="11" height="11" fill="var(--ink3,#8a94a6)"/></svg>Control ${D.schools.filter((s) => s.arm === 'Control').length}</span><span><svg width="14" height="14" viewBox="0 0 14 14"><polygon points="7,1 13.5,12.5 0.5,12.5" fill="var(--ink3,#8a94a6)"/></svg>Pilot ${D.schools.filter((s) => s.arm === 'Pilot').length}</span></div>`;
  const ctl = `<div class="toolbar"><label>Region <select id="mpReg"><option value="">${D.detail ? 'All regions' : 'My region'}</option>${regions.map((r) => `<option value="${esc(r)}" ${f.region === r ? 'selected' : ''}>${esc(title(r))}</option>`).join('')}</select></label><label>Status <select id="mpSt"><option value="">All</option>${[['done', 'Complete'], ['started', 'In progress'], ['waiting', 'Not started']].map(([v, t]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label>Group <select id="mpArm"><option value="">All</option>${[['Treatment', 'Treatment'], ['Control', 'Control'], ['Pilot', 'Pilot']].map(([v, t]) => `<option value="${v}" ${f.arm === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="cb"><input type="checkbox" id="mpToday" ${f.today ? 'checked' : ''}> Visited today</label>${D.detail ? `<label class="cb"><input type="checkbox" id="mpChk" ${f.check ? 'checked' : ''}> Location check needed</label>` : ''}</div>`;
  let card = '<div class="note" style="margin-top:10px">Tap a school on the map to see it here.</div>';
  if (sel) { const L = sel.loc; card = `<div class="card" style="margin-top:10px"><h3 style="margin:0">${D.detail ? `<a href="#" data-open="school:${esc(sel.id)}">${esc(sel.name)}</a>` : esc(sel.name)} ${chip(sel.status === 'done' ? 'Complete' : sel.status === 'started' ? 'In progress' : 'Not started', sel.status === 'done' ? 'good' : sel.status === 'started' ? 'warn' : 'mute')}</h3><div class="m">${esc(title(sel.region))} · ${esc(sel.lga || '')}${sel.arm ? ' · ' + esc(sel.arm) + (sel.mne === 'M&E' ? ' (M&E)' : '') : ''}${sel.today ? ' · visited today' : ''}</div>${sel.approx ? `<div class="m">This school's point comes from ${esc(sel.approx)} and may be a little off.</div>` : ''}${sel.wrong ? `<div class="m"><b>HQ:</b> the school list had a point far outside this school's region (${esc(sel.wrong)}).</div>` : ''}<p style="margin:8px 0">${fmt(sel.tested)} of ${fmt(sel.target)} pupils tested${sel.first ? ` · first visit ${esc(shortDate(sel.first))}` : ''}${sel.last && sel.last !== sel.first ? `, latest ${esc(shortDate(sel.last))}` : ''}</p>${L ? `<div class="note"><b>Location check (HQ).</b> ${L.points} of ${L.records} records carry a phone location; ${L.measured ? `${L.at_school} of ${L.measured} within 500 m of the school${L.far ? `, ${L.far} more than 2 km away` : ''}` : 'none could be measured yet'}.${sel.check ? ' <b>Worth a look:</b> many tests were recorded away from the school. The school coordinates may be off, or the phones may have lost location.' : ''}</div>${sel.people && sel.people.length ? `<div class="m" style="margin-top:6px">Testers: ${sel.people.map((p) => `<a href="#" data-open="person:${esc(p)}">${esc(p)}</a>`).join(', ')}</div>` : ''}` : ''}</div>`; }
  const dropped = D.without_coordinates ? `<div class="m" style="margin-top:6px">${D.without_coordinates} school${D.without_coordinates > 1 ? 's have' : ' has'} no coordinates yet and ${D.without_coordinates > 1 ? 'are' : 'is'} not on the map.</div>` : '';
  requestAnimationFrame(() => { const sv = document.getElementById('mpsvg'); if (sv && S.mp) { S.mp.px = sv.clientWidth; mpApply(); } });
  return `${head}<div class="card">${ctl}${legend}<div class="mpwrap"><svg id="mpsvg" viewBox="${M.vb.map((v) => +v.toFixed(1)).join(' ')}" role="img" aria-label="Map of school visits" class="mpsvg"><rect x="-100000" y="-100000" width="200000" height="200000" fill="var(--soft,#eef3f7)"/>${paths}${dots}${labels}</svg><div class="mpzoom"><button class="btn sm sec" data-act="mpZoom" data-d="in" aria-label="Zoom in">+</button><button class="btn sm sec" data-act="mpZoom" data-d="out" aria-label="Zoom out">−</button><button class="btn sm sec" data-act="mpZoom" data-d="fit" aria-label="Show all">⤢</button></div></div><div class="m">${list.length} school${list.length === 1 ? '' : 's'} shown. Pins are school locations, not people.${D.detail ? '' : ' HQ sees more detail.'}</div>${dropped}<div class="m" style="margin-top:4px;opacity:.75">${esc((S.tz && S.tz.attribution) || '')}</div>${card}</div>`;
}
// drag, pinch and wheel on the map (delegated, so a redraw never loses them)
{
  const ptrs = new Map(); let last = null, moved = 0;
  const svgOf = (e) => (e.target && e.target.closest ? e.target.closest('#mpsvg') : null);
  document.addEventListener('pointerdown', (e) => { const sv = svgOf(e); if (!sv || !S.mp || !S.mp.vb) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]); last = ptrs.size === 2 ? pinchState() : null; moved = 0; S.mp.moved = false; S.mp.px = sv.clientWidth; });
  const pinchState = () => { const p = [...ptrs.values()]; return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); };
  document.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !S.mp || !S.mp.vb) return; const sv = document.getElementById('mpsvg'); if (!sv) return; const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); const r = sv.getBoundingClientRect();
    if (ptrs.size === 2) { const d = pinchState(); if (last) { const c = [...ptrs.values()]; mpZoom(last / d, ((c[0][0] + c[1][0]) / 2 - r.left) / r.width, ((c[0][1] + c[1][1]) / 2 - r.top) / r.height); S.mp.moved = true; } last = d; return; }
    const dx = e.clientX - prev[0], dy = e.clientY - prev[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 6) return; S.mp.moved = true; const [x, y, w, h] = S.mp.vb; S.mp.vb = [x - dx * (w / r.width), y - dy * (h / r.height), w, h]; mpApply();
  });
  const end = (e) => { ptrs.delete(e.pointerId); last = null; };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('wheel', (e) => { const sv = svgOf(e); if (!sv || !S.mp || !S.mp.vb) return; e.preventDefault(); const r = sv.getBoundingClientRect(); mpZoom(e.deltaY > 0 ? 1.18 : 1 / 1.18, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, { passive: false });
}

// ---------- Suggestion box (Sanduku la maoni). The message is locked on this phone (boxcrypto.js) with a key only the Executive Director holds. ----------
const BOX_CATS = { pendekezo: ['Pendekezo · Suggestion', 'teal'], tatizo: ['Tatizo · Problem', 'warn'], zuri: ['Jambo zuri · Good news', 'good'], mzito: ['Wasiwasi mzito · Serious concern (safety, harassment, money)', 'bad'] };
const boxField = () => Boolean(S.who && ['volunteer', 'rc', 'arc'].includes(S.who.role)); // also in a preview (HQ viewing as someone), where sending is off
const boxPreview = () => Boolean(S.viewAs);
const boxReader = () => Boolean(S.who && S.who.role === 'hq' && S.who.hq_id === 'h3' && (S.who.level || 'admin') === 'admin' && !S.viewAs);
const boxNew = () => { try { return !localStorage.getItem('kf_bx_seen'); } catch { return false; } }; // a "new" tag until the page has been opened once on this phone
const boxCard = () => (boxField() ? `<div class="card boxcard" style="margin-top:10px"><h3>${boxNew() ? '<span class="chip c-gold">Mpya · New</span> ' : ''}Sanduku la maoni · Suggestion box</h3><div class="sub">Una wazo, tatizo, jambo zuri, wasiwasi, dukuduku, changamoto au pendekezo? Andika bila jina au utambulisho wowote. Ni Mkurugenzi (ED) pekee anayesoma. · An idea, a problem, good news, a worry, something on your mind, a challenge or a suggestion? Write it without your name or anything that identifies you. Only the ED reads it.</div><button class="btn" data-tab="box">Andika ujumbe · Write a message</button></div>` : '');
const boxStrip = () => (boxField() ? `<div class="boxstrip"><span>💬 <b>Sanduku la maoni</b> · Tell us anything, without your name</span><button class="btn sm" data-tab="box">Andika · Write</button></div>` : '');
const CHAT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5A8 8 0 1 1 21 12z"/></svg>';
async function loadBoxOpen() { if (!boxField() || S.bxOpen !== undefined) return; S.bxOpen = null; try { const k = await api('/api/box/key'); S.bxOpen = Boolean(k && k.open); } catch { S.bxOpen = false; } render(); }
async function loadBoxKey() { const B = (S.bx ||= {}); B.busy = true; try { B.key = await api('/api/box/key'); B.err = null; } catch (e) { B.err = e.message; } B.busy = false; render(); }
function addBoxCard() { // the box is easy to find: a card at the top of the home pages, a one-line link at the bottom of the main pages, an icon in the top bar and an entry in the account menu
  const app = document.getElementById('app'); if (!app || !boxField() || !S.bxOpen || S.tab === 'box') return;
  const land = S.tab === 'day' || S.tab === 'region'; if (!land && !['news', 'work', 'queries', 'stats', 'plan', 'team', 'ask', 'help', 'phones', 'compare', 'pilot', 'map'].includes(S.tab)) return;
  const d = document.createElement('div'); d.className = 'boxslot'; d.innerHTML = land ? boxCard() : boxStrip();
  if (land) { const ph = app.querySelector('.pagehead'); if (ph) ph.insertAdjacentElement('afterend', d); else app.insertBefore(d, app.firstChild); } else app.appendChild(d);
}
function viewBox() {
  const B = (S.bx ||= {}); if (!B.key && !B.err && !B.busy) loadBoxKey();
  const head = '<div class="pagehead"><div><h2>Sanduku la maoni</h2><p>Suggestion box</p></div></div>';
  const prev = boxPreview() ? `<div class="banner" role="status"><b>Preview.</b> You are viewing as ${esc(S.who.name)}. This is what they see. Sending is turned off, so nothing is sent under their name.${B.key && B.key.hidden ? ' <b>The box is still hidden from the field team: only you can see this.</b>' : ''}</div>` : '';
  const promise = prev + `<div class="note" style="margin-top:10px"><p style="margin:0 0 6px"><b>Ujumbe wako unafungwa kwenye simu yako kabla ya kutumwa. Ni Mkurugenzi Mtendaji (ED) pekee anayeweza kuusoma.</b> Mfumo hauhifadhi jina lako, namba yako ya siri wala eneo lako, isipokuwa ukichagua kuviandika.</p><p style="margin:0"><b>Your message is locked on your phone before it is sent. Only the Executive Director can read it.</b> The system does not store your name, your code or your region unless you choose to write them.</p></div>`;
  if (B.err) return head + promise + `<div class="banner bad">${esc(B.err)}</div>`;
  if (!B.key) return head + promise + '<div class="empty">Inapakia… · Loading…</div>';
  if (!B.key.open) return head + promise + '<div class="banner">Sanduku litafunguliwa hivi karibuni. · The box will open soon.</div>';
  const cat = B.cat || 'pendekezo';
  const form = `<div class="card" style="margin-top:12px"><label>Aina ya ujumbe · Type<select id="bxCat" style="width:100%;max-width:100%">${Object.entries(BOX_CATS).map(([k, v]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${esc(v[0])}</option>`).join('')}</select></label>
  <label style="display:block;margin-top:10px">Ujumbe wako · Your message<textarea id="bxText" rows="8" maxlength="1500" placeholder="Andika hapa… · Write here…" style="width:100%">${esc(B.draft || '')}</textarea></label>
  <label class="cb" style="margin-top:10px"><input type="checkbox" id="bxNamed" ${B.named ? 'checked' : ''}> Nataka ED ajue ni mimi (itabaki siri). · I want the ED to know it is me (kept confidential).</label>
  <p style="margin-top:10px"><button class="btn" data-act="bxSend" ${B.sending || boxPreview() ? 'disabled' : ''}>${B.sending ? 'Inatuma… · Sending…' : 'Tuma · Send'}</button></p>
  ${B.msg ? `<div class="banner ${B.bad ? 'bad' : 'good'}" role="status"><b>${esc(B.msg)}</b></div>` : ''}</div>`;
  const care = `<div class="m" style="margin-top:12px"><p><b>Ili ubaki bila kujulikana:</b> usiandike majina ya watu wala taarifa za kibinafsi. Maneno au mtindo wako wa kuandika unaweza kukutambulisha, hasa kwenye timu ndogo. Jambo la dharura ambalo haliwezi kusubiri, mwambie RC wako au HQ moja kwa moja.</p><p><b>To stay anonymous:</b> do not write names or personal details. Your words or writing style can identify you, especially in a small team. For something urgent that cannot wait, tell your RC or HQ directly.</p><p>Alama ya ufunguo · Key code: <b>${esc(B.key.fp)}</b> (ED anaweza kuithibitisha · the ED can confirm it)</p></div>`;
  return head + promise + form + care;
}
async function boxSend() {
  if (boxPreview()) return;
  const B = (S.bx ||= {}), g = (id) => document.getElementById(id); const text = g('bxText').value.trim(), cat = g('bxCat').value, named = g('bxNamed').checked; B.draft = text; B.cat = cat; B.named = named;
  if (text.length < 5) { B.msg = 'Andika ujumbe kwanza. · Write your message first.'; B.bad = true; render(); return; }
  try {
    B.sending = true; B.msg = ''; render();
    const payload = { t: text, c: cat, at: new Date().toISOString() }; if (named) payload.n = { name: S.who.name, position: S.who.position || S.who.role, region: S.who.region || '' };
    const locked = await BoxCrypto.encrypt(B.key.spki, payload);
    await api('/api/box', { method: 'POST', body: { v: 1, kfp: B.key.fp, ...locked } });
    B.draft = ''; B.cat = null; B.named = false; B.bad = false;
    B.msg = named ? 'Imetumwa. Asante. Jina lako litaonekana na ED pekee. · Sent. Thank you. Only the ED will see your name.' : 'Imetumwa. Asante. Hakuna jina lililohifadhiwa. · Sent. Thank you. No name was stored.';
  } catch (e) { B.msg = e.message; B.bad = true; }
  B.sending = false; render();
}
// ---- the Executive Director's private page: reads the locked messages with a key file that never leaves this device ----
async function loadBoxED() {
  const B = (S.bx ||= {}); B.busy = true; render();
  try { B.key = await api('/api/box/key'); B.err = null; if (B.key.open) { B.list = await api('/api/box/items?months=' + (B.months || 3)); await boxDecryptAll(); } } catch (e) { B.err = e.message; }
  B.busy = false; render(); await boxAutoSave(); render();
}
async function boxDecryptAll() {
  const B = S.bx; B.msgs = []; if (!B.list) return;
  for (const it of B.list.items) { const base = { id: it.id, day: it.day, status: it.status, kfp: it.kfp, saved: Boolean(it.saved) };
    if (B.jwk && B.fpMine === it.kfp) { try { B.msgs.push({ ...(await BoxCrypto.decrypt(B.jwk, it)), ...base, ok: true }); } catch { B.msgs.push({ ...base, ok: false, broken: true }); } } else B.msgs.push({ ...base, ok: false }); }
}
function boxDownload(jwk, fp) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(jwk)], { type: 'application/json' })); a.download = `Sanduku_private_key_${fp.replace(/\s/g, '')}.json`; a.click(); }
function viewBoxED() {
  const B = (S.bx ||= {}); const head = '<div class="pagehead"><div><h2>Suggestion box (private)</h2><p>Only you can read these. They are locked on the sender\'s phone and the server cannot open them.</p></div></div>';
  if (B.err) return head + `<div class="banner bad">${esc(B.err)}</div>`;
  if (!B.key) { if (!B.busy) loadBoxED(); return head + '<div class="empty">Loading…</div>'; }
  // 1. no key yet, or making a new one
  if (!B.key.open || B.newKey) {
    const k = B.fresh;
    return head + `<div class="card" style="margin-top:12px"><h3>${B.key.open ? 'Make a new key' : 'Set up your key'}</h3><ol class="ptl"><li>Press <b>Create my key</b>. A key file downloads to this device and a short key code is shown.</li><li><b>Save that file now</b> in your own password manager or phone safe, and keep a sealed paper copy. <b>Do not put it in the shared team vault.</b></li><li>Only then press <b>I saved the file, save my key</b>. The box stays hidden from the field team until you open it yourself.</li></ol><p class="m"><b>If you lose the file, messages sent with that key can never be read.</b> Nobody, including the builder, can recover them. ${B.key.open ? 'Messages sent before a new key stay locked with the old key file, so keep both.' : ''}</p>
    <p><button class="btn ${k ? 'sec' : ''}" data-act="bxGen">${k ? 'Create another key' : 'Create my key'}</button>${k ? ` <button class="btn" data-act="bxPublish">I saved the file, save my key</button>` : ''}${B.key.open ? ' <button class="btn ghost" data-act="bxCancelNew">Cancel</button>' : ''}</p>${k ? `<div class="note">Key code <b>${esc(k.fp)}</b>. The key file was downloaded as <b>Sanduku_private_key_${esc(k.fp.replace(/\s/g, ''))}.json</b>. The field team sees this same code on the box page, so a swapped key can be spotted.</div>` : ''}${B.msg ? `<div class="banner ${B.bad ? 'bad' : 'good'}">${esc(B.msg)}</div>` : ''}</div>`;
  }
  const live = Boolean(B.key.live);
  const liveCard = `<div class="card" style="margin-top:12px;border-left:4px solid ${live ? 'var(--good,#2e8b57)' : 'var(--gold,#e0a526)'}"><h3 style="margin:0">${live ? chip('Open to the field team', 'good') : chip('Hidden from the field team', 'warn')} Sanduku la maoni</h3><p class="m" style="margin:6px 0">${live ? 'The field team can see the card, the top-bar icon and the box page, and can send messages.' : 'Nobody in the field team can see the box, and nothing can be sent. Only you can preview it: account menu, View the app as, then pick a volunteer or coordinator.'}</p><button class="btn ${live ? 'sec' : ''}" data-act="bxLive" data-v="${live ? '0' : '1'}">${live ? 'Hide it again' : 'Open it to the field team'}</button> ${live ? '<span class="m">Hiding stops new messages at once. Messages already sent stay safe and readable by you.</span>' : ''}</div>`;
  const keyInfo = liveCard + `<div class="m" style="margin-top:6px">Current key code <b>${esc(B.key.fp)}</b>${B.key.history && B.key.history.length > 1 ? ` · changed ${B.key.history.length - 1} time(s): ${B.key.history.map((h) => esc(h.fp) + ' (' + esc(String(h.at).slice(0, 10)) + ')').join(', ')}. If you did not make a change, tell the builder at once.` : ''}</div>`;
  // 2. locked: open the key file
  if (!B.jwk) return head + keyInfo + `<div class="card" style="margin-top:12px"><h3>Open my key file</h3><p class="m">The file stays on this device. It is kept in memory only until you close or sign out of the app.</p><input type="file" id="bxFile" accept=".json,application/json"> ${B.msg ? `<div class="banner ${B.bad ? 'bad' : 'good'}">${esc(B.msg)}</div>` : ''}<p style="margin-top:10px"><button class="btn sec" data-act="bxNew">Make a new key</button></p></div>${boxCounts(B)}`;
  // 3. unlocked
  const f = B.filter || 'all'; const all = B.msgs || []; const list = all.filter((m) => f === 'all' || m.status === f);
  const chipS = { new: ['New', 'warn'], read: ['Read', 'mute'], board: ['Above me, for the Board', 'teal'], done: ['Done', 'good'] };
  const cards = list.map((m) => !m.ok ? `<div class="card" style="margin-top:10px"><div class="m">${esc(m.day)} · locked with another key (${esc(m.kfp)})${m.broken ? ' · could not be opened' : ''}. Open the key file that matches.</div></div>` :
    `<div class="card" style="margin-top:10px"><div class="m">${esc(m.day)} · ${chip(esc((BOX_CATS[m.c] || [m.c])[0]), (BOX_CATS[m.c] || [0, 'mute'])[1])} · ${m.n ? `<b>Named: ${esc(m.n.name)}</b> (${esc(m.n.position)}${m.n.region ? ', ' + esc(title(m.n.region)) : ''})` : 'anonymous'} · ${chip(chipS[m.status][0], chipS[m.status][1])}</div><p style="white-space:pre-wrap;margin:8px 0">${esc(m.t)}</p><div class="acts" style="display:flex;gap:6px;flex-wrap:wrap">${['read', 'board', 'done'].map((s) => `<button class="btn sm ${m.status === s ? '' : 'sec'}" data-act="bxMark" data-id="${esc(m.id)}" data-s="${s}">${{ read: 'Read', board: 'Above me', done: 'Done' }[s]}</button>`).join('')}<button class="btn sm ghost" data-act="bxCopy" data-id="${esc(m.id)}">Copy without the name</button><button class="btn sm ghost" data-act="bxDel" data-id="${esc(m.id)}">Delete</button></div></div>`).join('');
  const sel = `<div class="toolbar"><label>Show <select id="bxFilter">${[['all', 'All'], ['new', 'New'], ['read', 'Read'], ['board', 'Above me'], ['done', 'Done']].map(([v, t]) => `<option value="${v}" ${f === v ? 'selected' : ''}>${t} (${v === 'all' ? all.length : all.filter((m) => m.status === v).length})</option>`).join('')}</select></label><label>Period <select id="bxMonths">${[[1, 'This month'], [3, 'Last 3 months'], [12, 'Last 12 months']].map(([v, t]) => `<option value="${v}" ${(B.months || 3) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label><button class="btn sm sec" data-act="bxMonthCopy">Copy without names</button><button class="btn sm sec" data-act="bxSave" data-names="0">Download, no names</button><button class="btn sm sec" data-act="bxSave" data-names="1">Download with names (keep private)</button></div><p class="m">Downloads go to this device only, as a spreadsheet file. Keep the one with names in your own protected place, not in a shared folder.</p><div class="note"><b>Automatic saving.</b> <label class="cb"><input type="checkbox" id="bxAuto" ${boxPrefs().auto ? 'checked' : ''}> Save new messages to a file by themselves each time I open this page with my key</label> <label class="cb"><input type="checkbox" id="bxAutoNames" ${boxPrefs().names ? 'checked' : ''}> Include names in that file (it is marked PRIVATE)</label><div class="m">${all.filter((m) => m.ok && !m.saved).length} message(s) not saved to a file yet. The system also shows a reminder on every page until they are saved, and sends one alert a day with a number, never the text. The system cannot save for you when your key is not open, because it cannot read the messages.</div></div>`;
  return head + keyInfo + sel + (B.msg ? `<div class="banner ${B.bad ? 'bad' : 'good'}">${esc(B.msg)}</div>` : '') + boxCounts(B) + (cards || '<div class="empty" style="margin-top:10px">Nothing here yet.</div>') + '<p class="m" style="margin-top:14px">Delete messages when you no longer need them. These are kept until you delete them. Anything about you or HQ that you decide is above you can be shared with the Board with the name removed.</p>';
}
const boxCounts = (B) => (B.list ? `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));margin-top:10px"><div class="note"><b>${B.list.items.length}</b><br>messages in this period</div><div class="note"><b>${B.list.items.filter((i) => i.status === 'new').length}</b><br>not yet marked</div></div>` : '');
const boxTxt = (m) => `${m.day} · ${(BOX_CATS[m.c] || [m.c])[0]}\n${m.t}`;
const boxPrefs = () => { let p = {}; try { p = JSON.parse(localStorage.getItem('kf_bx_prefs') || '{}'); } catch { /* ignore */ } return { auto: p.auto !== false, names: p.names !== false }; }; // automatic saving is on unless you turn it off
const boxSetPrefs = (p) => { try { localStorage.setItem('kf_bx_prefs', JSON.stringify({ ...boxPrefs(), ...p })); } catch { /* ignore */ } };
const BOX_ST = { new: 'New', read: 'Read', board: 'Above me', done: 'Done' };
function boxCsv(rows, names) { const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const head = ['Date', 'Type', 'Status', 'Message'].concat(names ? ['Name', 'Position', 'Region'] : []); return '\ufeff' + [head.map(q).join(',')].concat(rows.map((m) => [m.day, (BOX_CATS[m.c] || [m.c])[0], BOX_ST[m.status], m.t].concat(names ? [m.n ? m.n.name : '', m.n ? m.n.position : '', m.n ? m.n.region : ''] : []).map(q).join(','))).join('\r\n'); }
function boxFile(csv, name) { const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a2.download = name; a2.click(); }
async function loadBoxSummary(force) { if (!boxReader()) return; if (!force && S.bxSumAt && Date.now() - S.bxSumAt < 60000) return; S.bxSumAt = Date.now(); try { S.bxSum = await api('/api/box/summary'); } catch { /* the page still works */ } if (S.who) render(); }
const boxBanner = () => (boxReader() && S.tab !== 'boxed' && S.bxSum && S.bxSum.unsaved > 0 && !S.bxHide ? `<div class="banner rem"><button class="xbtn" data-act="bxHide" aria-label="Hide for now">×</button><b>Suggestion box:</b> ${S.bxSum.unsaved} message${S.bxSum.unsaved === 1 ? '' : 's'} not saved to a file yet${S.bxSum.new ? ` (${S.bxSum.new} not marked)` : ''}. <span class="acts"><button class="btn sm" data-tab="boxed">Open the box</button></span></div>` : '');
// when the page is open and the key is loaded, the messages not yet saved go to a file by themselves
async function boxAutoSave() {
  const B = S.bx; if (!B || !B.jwk || !B.msgs) return; const p = boxPrefs(); if (!p.auto) return;
  const fresh = B.msgs.filter((m) => m.ok && !m.saved); if (!fresh.length) return;
  try {
    const name = `Sanduku_maoni_new_${new Date().toISOString().slice(0, 10)}_${fresh.length}_${p.names ? 'PRIVATE_with_names' : 'no_names'}.csv`; boxFile(boxCsv(fresh, p.names), name);
    await api('/api/box/saved', { method: 'POST', body: { ids: fresh.map((m) => m.id) } }); fresh.forEach((m) => { m.saved = true; const it = B.list && B.list.items.find((x) => x.id === m.id); if (it) it.saved = true; });
    B.msg = `Saved ${fresh.length} new message${fresh.length === 1 ? '' : 's'} to your Downloads as ${name}. Please check that the file is there; if your browser asked to allow downloads, choose Allow.`; B.bad = false; await loadBoxSummary(true);
  } catch (e) { B.msg = 'The automatic save did not finish: ' + e.message + '. Use Download.'; B.bad = true; }
}
async function boxAction(a, t) {
  const B = (S.bx ||= {});
  try {
    if (a === 'bxGen') { if (B.fresh && !confirm('Create another key? The file you downloaded before will not be used.')) return; B.fresh = await BoxCrypto.genKeys(); boxDownload(B.fresh.jwk, B.fresh.fp); B.msg = ''; }
    else if (a === 'bxPublish') { const k = B.fresh; if (!k) return; await api('/api/box/key', { method: 'POST', body: { spki: k.spki, fp: k.fp } }); B.jwk = k.jwk; B.fpMine = k.fp; B.fresh = null; B.newKey = false; B.msg = 'Your key is saved. The box is still hidden from the field team. Preview it with View the app as, then press Open it to the field team when you are ready.'; B.bad = false; await loadBoxED(); return; }
    else if (a === 'bxLive') { const to = t.dataset.v === '1'; if (to && !confirm('Open the suggestion box to the whole field team now? They will see the card on their home page and the icon in the top bar.')) return; const r = await api('/api/box/live', { method: 'POST', body: { live: to } }); B.key.live = r.live; B.msg = r.live ? 'The box is open to the field team.' : 'The box is hidden from the field team again.'; B.bad = false; S.bxOpen = undefined; }
    else if (a === 'bxNew') { B.newKey = true; B.fresh = null; }
    else if (a === 'bxCancelNew') { B.newKey = false; B.fresh = null; }
    else if (a === 'bxMark') { const m = (B.msgs || []).find((x) => x.id === t.dataset.id); if (m) { const to = m.status === t.dataset.s ? 'new' : t.dataset.s; await api('/api/box/mark', { method: 'POST', body: { id: m.id, status: to } }); m.status = to; const it = B.list && B.list.items.find((x) => x.id === m.id); if (it) it.status = to; } }
    else if (a === 'bxDel') { if (!confirm('Delete this message for good?')) return; await api('/api/box/delete', { method: 'POST', body: { id: t.dataset.id } }); B.msgs = (B.msgs || []).filter((x) => x.id !== t.dataset.id); if (B.list) B.list.items = B.list.items.filter((x) => x.id !== t.dataset.id); }
    else if (a === 'bxCopy') { const m = (B.msgs || []).find((x) => x.id === t.dataset.id); if (m) { await navigator.clipboard.writeText(boxTxt(m)); toast('Copied, without the name'); } return; }
    else if (a === 'bxSave') { const names = t.dataset.names === '1'; const rows = (B.msgs || []).filter((m) => m.ok); if (!rows.length) { B.msg = 'There is nothing to save yet.'; B.bad = true; render(); return; } boxFile(boxCsv(rows, names), `Sanduku_maoni_${new Date().toISOString().slice(0, 10)}_${names ? 'with_names' : 'no_names'}.csv`); toast(names ? 'Saved with names. Keep it private.' : 'Saved without names'); if (names) { const ids = rows.filter((m) => !m.saved).map((m) => m.id); if (ids.length) { await api('/api/box/saved', { method: 'POST', body: { ids } }); rows.forEach((m) => { m.saved = true; }); await loadBoxSummary(true); render(); } } return; }
    else if (a === 'bxHide') { S.bxHide = true; }
    else if (a === 'bxMonthCopy') { await navigator.clipboard.writeText((B.msgs || []).filter((m) => m.ok).map(boxTxt).join('\n\n---\n\n')); toast('Copied, without names'); return; }
  } catch (e) { B.msg = e.message; B.bad = true; }
  render();
}

// ---------- Payments (HQ Admin only): the COD calculation by school; no names or bank details ----------
const SKL = { k: 'Kiswahili', a: 'Arithmetic' };
const tzs = (n) => (n == null ? '–' : Math.round(n).toLocaleString('en-GB'));
async function loadPayments(year) { try { S.pay = { ...(S.pay || {}), data: null, err: null }; render(); S.pay.data = await api('/api/payments' + (year ? '?year=' + year : '')); } catch (e) { S.pay = { ...(S.pay || {}), err: e.message }; } render(); }
function viewPayments() {
  const P = S.pay; if (!P) return '<div class="empty">Loading…</div>'; if (P.err) return `<div class="banner bad">${esc(P.err)}</div>`; const d = P.data; if (!d) return '<div class="empty">Calculating from the stored test results…</div>';
  if (d.status === 'waiting') return '<div class="empty">No data for that year yet.</div>';
  const sel = `<select id="payYear" aria-label="Year">${d.years.map((y) => `<option value="${y}" ${y === d.year ? 'selected' : ''}>${y}</option>`).join('')}</select>`;
  const ok = d.checks.filter((c) => c.ok).length; const prices = d.price_table.map((r) => r.price_per_pass).filter((x) => x != null);
  const note = d.current ? `<div class="banner"><b>Provisional.</b> These are the numbers from the tests so far. They change until every school has been tested and the teacher data is complete. The official payment run is done in Stata.</div>` : `<div class="banner"><b>Rehearsal with ${esc(d.year)} data.</b> The same rules on last round's results, to check the engine. The 2025 official run paid TZS 334,400,000 to teachers and 66,880,000 to head teachers.</div>`;
  const kp = `<div class="grid kpis" style="margin-top:10px">${kpi('Teacher budget (net)', tzs(d.net), 'after 5% tax')}${kpi('Head teacher pool', tzs(d.ht_net), '20% of teacher earnings')}${kpi('Schools in the pool', fmt(d.schools.length), 'control schools left out')}${kpi('Price per pass', prices.length ? tzs(Math.min(...prices)) + ' to ' + tzs(Math.max(...prices)) : '–', 'TZS, by skill')}${kpi('Checks passed', `${ok}<small> / ${d.checks.length}</small>`, ok === d.checks.length ? 'all clear' : 'see below')}</div>`;
  const checks = `<div class="card" style="margin-top:14px"><h3>Checks</h3><div class="sub">All must pass before a payment list is approved.</div>${d.checks.map((c) => `<div class="flag"><i class="st ${c.ok ? 'good' : 'bad'}"></i><div><b>${esc(c.name)}</b><span>${esc(c.detail)}</span></div></div>`).join('')}</div>`;
  const prt = `<div class="card" style="margin-top:14px"><h3>Price per pass, by skill</h3><div class="sub">The skill budget divided by all projected passes in the program. Harder skills have fewer passes, so each pass pays more.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Grade</th><th>Subject</th><th>Skill</th><th class="r">Budget</th><th class="r">Projected passes</th><th class="r">TZS per pass</th></tr></thead><tbody>${d.price_table.map((r) => `<tr><td>${r.grade}</td><td>${r.subject === 'kis' ? 'Kiswahili' : 'Arithmetic'}</td><td>${esc(r.skill.replace(/^[ka]\d_/, '').replace(/_/g, ' '))}</td><td class="r num">${tzs(r.budget)}</td><td class="r num">${tzs(r.projected_passes)}</td><td class="r num">${r.price_per_pass == null ? '–' : tzs(r.price_per_pass)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const reg = `<div class="card" style="margin-top:14px"><h3>By region</h3><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Region</th><th class="r">Schools ready</th><th class="r">Teacher pay (TZS)</th><th class="r">Head teacher pool (TZS)</th></tr></thead><tbody>${d.regions.map((r) => `<tr><td><b>${esc(title(r.region))}</b></td><td class="r num">${r.ready} / ${r.schools}</td><td class="r num">${tzs(r.total)}</td><td class="r num">${tzs(r.ht_pot)}</td></tr>`).join('')}</tbody></table></div></div>`;
  const names = Object.fromEntries(d.schools.map((s) => [s.id, s.name]));
  const inf = `<div class="card" style="margin-top:14px"><h3>Infrastructure bonus: leading school in each region</h3><div class="sub">Highest pass rate over all skill tests. Earlier winners (2023 to 2025) are left out. TZS 5,000,000 each.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Region</th><th>School</th><th class="r">Pass rate</th></tr></thead><tbody>${d.infra.winners.slice().sort((a, b) => a.region.localeCompare(b.region)).map((w) => `<tr><td>${esc(title(w.region))}</td><td><b>${esc(names[w.school] || w.school)}</b></td><td class="r num">${(w.rate * 100).toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>${d.infra.ties.length ? `<p class="m"><b>Tie:</b> ${d.infra.ties.map((t) => esc(title(t.region))).join(', ')}. Decide the tie-break.</p>` : ''}</div>`;
  const cols = [
    { k: 'name', label: 'School', val: (s) => s.name, search: (s) => s.name + ' ' + s.id, html: (s) => `<b>${esc(s.name)}</b>` },
    { k: 'region', label: 'Region', val: (s) => s.region, search: (s) => s.region, html: (s) => esc(title(s.region)) },
    { k: 'arm', label: 'Group', small: true, val: (s) => s.arm, html: (s) => esc(s.arm) },
    { k: 'rate', label: 'Pass rate', cls: 'r', val: (s) => s.pass_rate ?? -1, html: (s) => (s.pass_rate == null ? '–' : (s.pass_rate * 100).toFixed(1) + '%') },
    { k: 'total', label: 'Teacher pay (TZS)', cls: 'r', val: (s) => s.total, html: (s) => `<span class="num">${tzs(s.total)}</span>` },
    { k: 'each', label: 'Average per teacher', cls: 'r', small: true, val: (s) => { const c = s.cells.filter((x) => x.each); return c.length ? c.reduce((a, x) => a + x.each, 0) / c.length : 0; }, html: (s) => { const c = s.cells.filter((x) => x.each); return `<span class="num">${c.length ? tzs(c.reduce((a, x) => a + x.each, 0) / c.length) : '–'}</span>`; } },
    { k: 'ht', label: 'Head teacher (TZS)', cls: 'r', small: true, val: (s) => s.ht_each ?? 0, html: (s) => `<span class="num">${tzs(s.ht_each)}</span>` },
    { k: 'ready', label: 'Ready', val: (s) => s.grades_ready, html: (s) => chip(s.grades_ready + ' of 3', s.grades_ready === 3 ? 'good' : s.grades_ready ? 'warn' : 'bad') },
  ];
  const filters = [{ k: 'region', label: 'Region', get: (s) => s.region, options: (r) => [...new Set(r.map((s) => s.region))].sort().map((x) => [x, title(x)]) }, { k: 'rdy', label: 'Ready', get: (s) => (s.grades_ready === 3 ? 'yes' : 'no'), options: () => [['yes', 'All 3 grades'], ['no', 'Not complete']] }];
  const tbl = `<div class="card" style="margin-top:14px"><h3>Schools</h3><div class="sub">Projected payment per school from the pass rates so far. "Average per teacher" is the school's payment shared by the teachers recorded for each grade and subject. Names of teachers and bank details are never shown here.</div>${dataTable('pay-schools', cols, d.schools, { filters, sort: 'total', dir: -1, placeholder: 'Search a school', limit: 400 })}<p style="margin-top:10px"><button class="btn sm sec" data-act="payCsv">Download the school table (CSV)</button></p></div>`;
  return `<div class="pagehead"><div><h2>Payments</h2><p>The cash-on-delivery bonus worked out from the test results. HQ Admin only.</p></div>${sel}</div>${note}${kp}${checks}${reg}${inf}${prt}${tbl}`;
}
function payCsv() {
  const d = S.pay?.data; if (!d) return; const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['School code', 'School', 'Region', 'Group', 'Pass rate', 'Teacher pay TZS', 'Head teacher pool TZS', 'Head teachers', 'Per head teacher TZS', 'Grades ready'].map(q).join(',')].concat(d.schools.map((s) => [s.id, s.name, title(s.region), s.arm, s.pass_rate == null ? '' : s.pass_rate.toFixed(4), s.total, s.ht_pot, s.head_teachers, s.ht_each ?? '', s.grades_ready].map(q).join(',')));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = `cod-by-school-${d.year}.csv`; a.click();
}

// ---------- Pilot day: who does what at each Dodoma pilot school ----------
async function loadPilot() { try { S.pil = { ...(S.pil || {}), data: await api('/api/pilot'), err: null }; } catch (e) { S.pil = { ...(S.pil || {}), err: e.message }; } render(); }
// progress: the lead, a grade for every test admin, and a sampling lead for each grade
function pilotProgress(c) {
  const vols = c.regions.flatMap((r) => c.staff[r].volunteers); const withGrade = vols.filter((v) => v.grade).length; const sl = Object.keys(c.sampling_lead || {}).length;
  const total = 1 + vols.length + 3; const done = (c.lead_set ? 1 : 0) + withGrade + sl;
  const next = !c.lead_set ? 'Name the lead RC' : withGrade < vols.length ? `Place ${vols.length - withGrade} test admin${vols.length - withGrade > 1 ? 's' : ''} in a grade` : sl < 3 ? `Name ${3 - sl} sampling lead${3 - sl > 1 ? 's' : ''}` : 'All set';
  return { done, total, next, vols, withGrade, sl, pct: Math.round((100 * done) / total) };
}
const pilOpen = (k, dflt) => ((S.pilOpen || {})[k] ?? dflt);
document.addEventListener('toggle', (e) => { const k = e.target?.dataset?.pk; if (k) (S.pilOpen ||= {})[k] = e.target.open; }, true);
const pbar = (pc) => `<div class="pbar"><i style="width:${pc}%"></i></div>`;
// live results for a pilot school: per grade, is the sampling in and how many pupils are tested (target 40)
function pilotLive(c) {
  const L = c.live; const gs = [1, 2, 3].map((g) => { const x = (L && L.g && L.g[g]) || {}; return { g, n: x.av ?? x.n ?? 0, att: x.att, target: x.target ?? 40 }; }); // target = the smaller of 40 and the pupils present on the sampling day; tested = present pupils tested
  const tested = gs.reduce((a, x) => a + x.n, 0), target = gs.reduce((a, x) => a + x.target, 0), samp = gs.filter((x) => x.att != null).length;
  const cell = (x) => `<div class="lg"><b>Gr ${x.g}</b><div class="${x.att != null ? 'ok' : 'need-l'}">${x.att != null ? '✓ Sampling in · ' + x.att + ' on register' : 'Sampling not in yet'}</div><div>${x.n} of ${x.target} tested</div>${pbar(x.target ? Math.min(100, Math.round((100 * x.n) / x.target)) : 100)}</div>`;
  return { tested, target, samp, html: `<div class="plive"><div class="lh"><b>Live from KoBo</b><span class="m">${tested} of ${target} tested · sampling in ${samp} of 3</span></div><div class="lgs">${gs.map(cell).join('')}</div></div>` };
}
// "Your pilot results": the person's own pilot tests, minutes per test against the usual range, and their checks.
// RCs and ARCs see the same for each member of their regional team at this school.
function pilotResults(c) {
  const o = S.ov, me = S.who; if (!o || o.status !== 'ok' || o.year !== '2026' || !o.mine || !me || roleKey() === 'hq') return '';
  const coord = roleKey() === 'rc'; const admins = o.mine.admins || (o.mine.me ? [o.mine.me] : []);
  const nameOf = (staffId) => (admins.find((a) => a.staff_id === staffId) || {}).name;
  const rowsFor = (adminName) => (coord ? (o.mine.work_all || {})[adminName] : o.mine.work) || [];
  const stat = (adminName) => {
    const w = rowsFor(adminName).filter((r) => r[1] === c.school); const n = w.reduce((a, r) => a + r[3], 0);
    const tm = w.filter((r) => r[4] != null); const tn = tm.reduce((a, r) => a + r[3], 0); const avg = tn ? tm.reduce((a, r) => a + r[3] * r[4], 0) / tn : null;
    const g = w.length ? w.slice().sort((x, y) => y[3] - x[3])[0][2] : null; const b = g && o.bands ? o.bands[g] : null;
    let verdict = '', cls = '';
    if (avg != null && b) { if (avg < b.p10) { verdict = `a little fast, usual ${b.p10.toFixed(1)} to ${b.p90.toFixed(1)} min`; cls = 'need-l'; } else if (avg > b.p90) { verdict = `a little slow, usual ${b.p10.toFixed(1)} to ${b.p90.toFixed(1)} min`; cls = 'need-l'; } else { verdict = `in the usual range (${b.p10.toFixed(1)} to ${b.p90.toFixed(1)} min)`; cls = 'okc'; } }
    return { n, avg, g, verdict, cls };
  };
  const flags = (o.mine.flags || []).filter((f) => f.school === c.school);
  const flagLine = flags.length ? `<div class="pflags">${flags.slice(0, 4).map((f) => `<div class="pf"><i class="st ${f.sev === 'bad' ? 'bad' : 'warn'}"></i><span>${esc(f.text)}</span></div>`).join('')}<button class="btn sm" data-tab="${coord ? 'allq' : 'queries'}">Open ${flags.length} check${flags.length > 1 ? 's' : ''}</button></div>` : '<div class="m">No checks on your pilot records. Good.</div>';
  let body;
  if (coord) {
    const team = (c.staff[me.region] ? [...c.staff[me.region].rc, ...c.staff[me.region].arc, ...c.staff[me.region].volunteers] : []);
    const rows = team.map((p) => { const an = nameOf(p.id) || p.name; const st = stat(an); const fl = flags.filter((f) => String(f.admin || '').split(' and ').includes(an)).length; return `<tr><td>${esc(p.name.split(' ')[0])} ${esc((p.name.split(' ').slice(1).join(' ') || '').slice(0, 1))}.</td><td class="r">${p.grade ? 'Gr ' + p.grade : '–'}</td><td class="num r">${st.n}</td><td class="num r ${st.cls}">${st.avg != null ? st.avg.toFixed(1) : '–'}</td><td class="r ${fl ? 'need-l' : ''}">${fl || '–'}</td></tr>`; }).join('');
    body = `<div class="tbl"><table><thead><tr><th>Name</th><th class="r">Grade</th><th class="r">Pupils</th><th class="r">Min</th><th class="r">Flags</th></tr></thead><tbody>${rows}</tbody></table></div>${flagLine}`;
  } else {
    const st = stat(o.mine.me?.name || me.name);
    body = st.n ? `<div class="big2">${st.n}<small> pupils tested${st.g ? ' · Gr ' + st.g : ''}</small></div><div>Average ${st.avg != null ? st.avg.toFixed(1) + ' min per test' : '–'}${st.verdict ? ': <span class="' + st.cls + '">' + st.verdict + '</span>' : ''}.</div>${flagLine}` : '<div class="m">Your tests will show here a few minutes after you submit them.</div>';
  }
  return `<div class="plive pres"><div class="lh"><b>Your pilot results</b><span class="m">Real data, same checks as a live school</span></div>${body}</div>`;
}
function pilotBody(c) {
  const gsel = (kind, sid, id, cur, ok, label) => (ok ? `<select data-${kind}="${sid}:${id}" aria-label="${esc(label)}"><option value="">None</option>${[1, 2, 3].map((g) => `<option value="${g}" ${cur === g ? 'selected' : ''}>Gr ${g}</option>`).join('')}</select>` : cur ? 'Gr ' + cur : '–');
  const rcs = c.regions.flatMap((r) => c.staff[r].rc.map((p) => ({ ...p, r }))); const arcs = c.regions.flatMap((r) => c.staff[r].arc.map((p) => ({ ...p, r })));
  const vols = c.regions.flatMap((r) => c.staff[r].volunteers.map((v) => ({ ...v, r }))); const me = S.who?.id; const SL = c.sampling_lead || {}; const SM = c.samplers || {};
  const nm = (p) => `<b>${esc(p.name.split(' ')[0])} ${esc((p.name.split(' ').slice(1).join(' ') || '').slice(0, 1))}.</b> <span class="m">${esc(title(p.r || p.region))}</span>${me === p.id ? ' ' + chip('You', 'gold') : ''}`;
  const prow = (p, role, ctl) => `<div class="prow ${me === p.id ? 'me' : ''}"><div class="pl"><div>${nm(p)}</div><div class="m">${role}</div></div><div class="pr">${ctl}</div></div>`;
  const P = pilotProgress(c); const leadRc = rcs.find((p) => p.id === c.lead); const assistant = rcs.find((p) => p.id !== c.lead);
  const canTeam = (r) => c.can_set_sampling || c.editable.includes(r); const isSampler = (g, id) => (SM[g] || []).includes(id);
  const step = (n, ok, title0, body) => `<div class="step ${ok ? 'ok' : ''}"><div class="sn">${ok ? '✓' : n}</div><div class="sb"><b>${title0}</b>${body}</div></div>`;
  const s1 = step(1, c.lead_set, 'Lead RC', `<div>${leadRc ? nm(leadRc) : '–'} </div>${c.lead_set ? '' : '<div class="need-l">Tap a name below to choose</div>'}${c.can_set_lead ? `<div>${rcs.filter((p) => p.id !== c.lead).map((p) => `<button class="btn sm sec" data-act="pilLead" data-school="${c.school}" data-staff="${p.id}">Make ${esc(p.name.split(' ')[0])} lead</button>`).join(' ')}${!c.lead_set && leadRc ? ` <button class="btn sm" data-act="pilLead" data-school="${c.school}" data-staff="${leadRc.id}">Confirm ${esc(leadRc.name.split(' ')[0])}</button>` : ''}</div>` : ''}`);
  // step 2: place every test admin in a grade
  const unplaced = vols.filter((v) => !v.grade);
  const place = (v) => prow(v, '<span class="need-l">Tests · pick a grade</span>', c.editable.includes(v.r) ? `<select class="need" data-pg="${c.school}:${v.id}" aria-label="Place ${esc(v.name)} in a grade"><option value="" disabled selected>Place in…</option>${[1, 2, 3].map((g) => `<option value="${g}">Gr ${g}</option>`).join('')}</select>` : '<span class="m">their RC places them</span>');
  const s2 = step(2, unplaced.length === 0 && vols.length > 0, 'Place test admins in grades', `<div class="${unplaced.length ? 'need-l' : ''}">${P.withGrade} of ${vols.length} placed</div>${c.editable.length && unplaced.length ? `<div>${c.editable.map((r) => `<button class="btn sm sec" data-act="pilSpread" data-school="${c.school}" data-region="${r}">Place the rest evenly: ${esc(title(r))}</button>`).join(' ')}</div>` : ''}${unplaced.length ? `<details class="fd" data-pk="unp:${c.school}" ${pilOpen('unp:' + c.school, c.mine) ? 'open' : ''}><summary class="need-l">Not placed yet (${unplaced.length}) · tap to open</summary>${unplaced.map(place).join('')}</details>` : ''}`);
  // step 3: per grade: sampling lead, test admins (some also sample), ARCs who can sample
  const leadOpts = (g) => { const taken = Object.entries(SL).filter(([gg]) => Number(gg) !== g).map(([, id]) => id); return [...arcs, ...(assistant ? [assistant] : [])].filter((p) => !taken.includes(p.id)); };
  const gradeCard = (g) => {
    const lead = [...arcs, ...rcs].find((p) => p.id === SL[g]); const tv = vols.filter((v) => v.grade === g);
    const leadCtl = c.can_set_sampling ? `<select class="${SL[g] ? '' : 'need'}" data-psl="${c.school}:${g}" aria-label="Sampling lead, grade ${g}"><option value="">${SL[g] ? 'Not set' : 'Choose…'}</option>${leadOpts(g).map((p) => `<option value="${p.id}" ${SL[g] === p.id ? 'selected' : ''}>${esc(p.name)} (${p.role === 'rc' || rcs.some((x) => x.id === p.id) ? 'assistant RC' : 'ARC'}, ${esc(title(p.r))})</option>`).join('')}</select>` : lead ? esc(lead.name) : '<span class="m">not set</span>';
    const rows = tv.map((v) => prow(v, `<span class="chip c-navy">Tests</span> ${isSampler(g, v.id) ? '<span class="chip c-good">Samples</span>' : ''}`, `${canTeam(v.r) ? `<label class="cb"><input type="checkbox" data-psm="${c.school}:${g}:${v.id}" ${isSampler(g, v.id) ? 'checked' : ''}> Also samples</label>` : ''}${c.editable.includes(v.r) ? `<select data-pg="${c.school}:${v.id}" aria-label="Move ${esc(v.name)} to another grade"><option value="" disabled selected>Move…</option>${[1, 2, 3].filter((x) => x !== g).map((x) => `<option value="${x}">Gr ${x}</option>`).join('')}<option value="0">Unplace</option></select>` : ''}`)).join('') || '<div class="m">No test admins placed in this grade yet.</div>';
    const arcRows = arcs.map((p) => prow(p, SL[g] === p.id ? chip('Sampling lead', 'good') : 'Can run the sampling', canTeam(p.r) ? `<label class="cb"><input type="checkbox" data-psm="${c.school}:${g}:${p.id}" ${isSampler(g, p.id) || SL[g] === p.id ? 'checked' : ''} ${SL[g] === p.id ? 'disabled' : ''}> Runs sampling</label>` : (isSampler(g, p.id) || SL[g] === p.id ? 'Yes' : '–'))).join('');
    const ar = assistant && assistant.support === g ? `<div class="m">Assistant RC ${esc(assistant.name.split(' ')[0])} oversees this grade.</div>` : '';
    return `<div class="gcard"><h4>Grade ${g} <span class="m">${tv.length} test admin${tv.length === 1 ? '' : 's'} · ${(SM[g] || []).filter((id) => vols.some((v) => v.id === id)).length} sampling</span></h4>${ar}<div class="prow stack"><div class="pl"><b class="${lead ? '' : 'need-l'}">Sampling lead${lead ? '' : ' · choose one'}</b><div class="m">ARC or assistant RC</div></div><div class="pr">${leadCtl}</div></div>${rows}<details class="fd" data-pk="arc:${c.school}:${g}" ${pilOpen('arc:' + c.school + ':' + g, false) ? 'open' : ''}><summary>ARCs who can run the sampling</summary>${arcRows}</details></div>`;
  };
  const s3 = step(3, P.sl === 3, 'Sampling and testing, grade by grade', `<div class="m">Each grade has a sampling lead. Test admins can also run the sampling, but only in the grade they test.</div>${[1, 2, 3].map(gradeCard).join('')}`);
  const rcRows = rcs.map((p) => { const lead = p.id === c.lead; return prow(p, lead ? chip('Lead RC', 'good') : 'Assistant RC · oversees', gsel('ps', c.school, p.id, p.support, c.editable.includes(p.r), 'Grade for ' + p.name)); }).join('');
  const arcRows2 = arcs.map((p) => prow(p, Object.entries(SL).filter(([, id]) => id === p.id).map(([g]) => 'Leads sampling Gr ' + g).join('') || 'Sampling · tests if needed', gsel('ps', c.school, p.id, p.support, c.editable.includes(p.r), 'Grade for ' + p.name))).join('');
  return `${pilotLive(c).html}${c.mine ? pilotResults(c) : ''}<div class="pnext ${P.next === 'All set' ? 'ok' : ''}"><b>${P.next === 'All set' ? '✓ All set' : 'Next: ' + esc(P.next)}</b><div>${P.done} of ${P.total} done</div>${pbar(P.pct)}</div>${s1}${s2}${s3}
  <details class="fd" data-pk="rc:${c.school}" ${pilOpen('rc:' + c.school, false) ? 'open' : ''}><summary>RCs and ARCs: grade they also oversee or test (${rcs.length + arcs.length})</summary><h4 style="margin:6px 0 2px">RCs</h4>${rcRows}<h4 style="margin:8px 0 2px">ARCs</h4>${arcRows2}</details>`;
}
function pilotMine(c) { return `<div class="card pilot" style="margin-top:12px;border-left:4px solid var(--gold)"><h3 style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span>${esc(title(c.name))} ${chip('your school', 'gold')}</span><span class="m" style="font-weight:400">${esc(c.regions.map(title).join(' + '))}${c.start ? ' · ' + esc(c.start) : ''}</span></h3>${pilotBody(c)}</div>`; }
function pilotFold(c, open) { const P = pilotProgress(c); const LV = pilotLive(c); return `<details class="card pilot pfold" style="margin-top:8px" data-pk="fold:${c.school}" ${pilOpen('fold:' + c.school, open) ? 'open' : ''}><summary><div class="psum"><b>${esc(title(c.name))}</b><span class="m">${esc(c.regions.map(title).join(' + '))} · ${LV.tested}/${LV.target} tested</span></div><div class="pmeta"><span class="m ${P.next === 'All set' ? '' : 'need-l'}">${P.next === 'All set' ? '✓ all set' : P.done + ' of ' + P.total + ' · tap to fill'}</span>${pbar(P.pct)}</div></summary>${pilotBody(c)}</details>`; }
function pilotTotal(d) {
  const all = d.schools.map(pilotLive); const t = all.reduce((a, x) => a + x.tested, 0), tg = all.reduce((a, x) => a + x.target, 0), sp = all.reduce((a, x) => a + x.samp, 0);
  return `<div class="card plivetot"><div class="lh"><b>Pilot day, live</b><span class="m">Updates every minute</span></div><div class="big">${t}<small> of ${tg} pupils tested</small></div>${pbar(Math.min(100, Math.round((100 * t) / (tg || 1))))}<div class="m">Sampling in for ${sp} of ${all.length * 3} school grades.</div></div>`;
}
function viewPilot() {
  const P = S.pil; if (!P) return '<div class="empty">Loading…</div>'; if (P.err) return `<div class="banner bad">${esc(P.err)}</div>`; const d = P.data; if (!d) return '<div class="empty">Loading…</div>';
  const mine = d.schools.filter((c) => c.mine), rest = roleKey() !== 'hq' ? [] : d.schools.filter((c) => !c.mine); // field staff see only their own school; HQ sees all five
  return `<div class="pagehead"><div><h2>Pilot day</h2><p>${esc(dayName(d.day))}: two regional teams at each school.</p><ul class="brief"><li><b>Lead RC</b> leads the day. The <b>assistant RC</b> supports, oversees one grade and can lead the sampling in one grade.</li><li>Each grade has a <b>sampling lead</b>: an ARC or the assistant RC.</li><li><b>Test admins</b> test one grade. Some also run the sampling in that same grade, guided by the ARC. ARCs can run the sampling too.</li></ul></div></div>
  ${pilotTotal(d)}
  ${mine.map(pilotMine).join('')}${!mine.length && roleKey() !== 'hq' ? '<div class="card" style="margin-top:12px"><b class="need-l">We could not find your pilot school.</b><div class="m">Every RC, ARC and volunteer is placed at one. Tell HQ so your record can be checked.</div></div>' : ''}${rest.length ? `<h3 style="margin:18px 0 0">${mine.length ? 'The other pilot schools' : 'The five pilot schools'}</h3>${rest.map((c) => pilotFold(c, false)).join('')}` : ''}`;
}
async function pilotAction(a, t) {
  try { if (a === 'pilSpread') await api('/api/pilot', { method: 'POST', body: { action: 'spread', school: t.dataset.school, region: t.dataset.region } }); else if (a === 'pilLead') await api('/api/pilot', { method: 'POST', body: { action: 'lead', school: t.dataset.school, staff_id: t.dataset.staff } }); await loadPilot(); }
  catch (e) { alert(e.message); await loadPilot(); }
}

// ---------- Admin: KoBo storage and deleting photos ----------
const gb = (b) => (b == null ? '–' : (b / 1e9).toFixed(2) + ' GB');
function storageCard() {
  const T = S.storage; if (!T) return '';
  const can = hqLevel() === 'admin' && S.who?.hq_id && (S.who.review_level || 0) >= 3; S.stMsg ||= {};
  const rows = T.projects.map((p) => `<div class="formbox"><b>${esc(p.name)}</b> <span class="pill mute">${esc(p.status || '')}</span> · ${gb(p.bytes)} · ${fmt(p.submissions)} submissions${p.protected ? ' <span class="pill good">protected: files here are never deleted</span>' : ''}
    ${!p.protected && can ? `<div class="mf"><label class="cb"><input type="checkbox" id="stk-${esc(p.asset)}"> I saved all the files of this project and checked them</label><label>Type the project name to confirm<input id="stc-${esc(p.asset)}" placeholder="${esc(p.name)}"></label></div><button class="btn sm sec" data-act="stDel" data-asset="${esc(p.asset)}" data-n="3">1. Test with 3 photos</button> <button class="btn sm" style="background:var(--bad,#b8432a);color:#fff" data-act="stDel" data-asset="${esc(p.asset)}" data-n="0">2. Delete all the photos</button><p class="m">Only photos go. The records and the small audit-log files stay. This cannot be undone from KoBo.</p>` : !p.protected ? `<p class="m">Deleting files needs <b>Final approval</b> rights. Yours are: ${S.who?.hq_id ? (['No review', 'No review', 'First review', 'Final approval'][S.who.review_level || 0]) : 'the shared code'}. An Admin can change this in <b>HQ team and access levels</b>, Query review column. Only Michael or Mundo should have it.</p>` : ''}${S.stMsg[p.asset] ? `<p class="m"><b>${esc(S.stMsg[p.asset])}</b></p>` : ''}</div>`).join('');
  const hrs = T.dash ? Object.entries(T.dash.hours).sort() : []; const dsum = hrs.reduce((a, [, x]) => a + x.n, 0);
  const dashLine = T.dash ? `<p class="m" style="margin-top:10px"><b>This dashboard's own load</b> (Cloudflare free plan allows 100,000 storage requests a day; the count restarts at 03:00 East Africa time): ${fmt(dsum)} in the last ${hrs.length} hour(s) since ${esc(new Date(T.dash.since).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}. Busiest hour: ${hrs.length ? esc(hrs.slice().sort((a, b) => b[1].n - a[1].n)[0][0].replace('T', ' ') + ':00 UTC') + ' with ' + fmt(hrs.slice().sort((a, b) => b[1].n - a[1].n)[0][1].n) : '–'}.</p>` : '';
  return `<div class="card" style="margin-top:14px"><h3>KoBo storage and files</h3><div class="sub">Used <b>${gb(T.used)}</b> of <b>${gb(T.limit)}</b>${T.exceeded ? ' · <span class="pill bad">over the limit: KoBo refuses new submissions</span>' : ' · <span class="pill good">within the limit</span>'} · Submissions this 30-day period: ${fmt(T.submissions_period ?? 0)} of ${fmt(T.submissions_limit ?? 0)}. Photos are what fills the space. Save a copy of the files before deleting.</div>${rows || '<p class="m">No project holds more than 1 MB.</p>'}${dashLine}</div>`;
}
async function storageAction(t) {
  const asset = t.dataset.asset, n = Number(t.dataset.n); S.stMsg ||= {};
  const name = (S.storage.projects.find((p) => p.asset === asset) || {}).name; const typed = (document.getElementById('stc-' + asset)?.value || '').trim(); const ok = document.getElementById('stk-' + asset)?.checked;
  if (!ok) { S.stMsg[asset] = 'Tick the box: confirm the files were saved and checked.'; render(); return; }
  if (typed !== name) { S.stMsg[asset] = 'Type the project name exactly.'; render(); return; }
  if (!confirm(n ? `Delete ${n} photos as a test?` : 'Delete ALL the photos in this project now? The records stay. This cannot be undone from KoBo.')) return;
  S.stMsg[asset] = 'Working… this can take a few minutes.'; render();
  try {
    let total = 0, gone = 0, first = null, last = null;
    for (let i = 0; i < 40; i++) {
      const r = await api('/api/admin/attach', { method: 'POST', body: { asset, confirm: typed, copy_ok: true, ...(n ? { batch_limit: n } : {}), reason: 'Free KoBo storage. Records kept. Files saved first. Approved by Michael Kamukulu 12 Oct 2026.' } });
      first = first || r; last = r; total += r.deleted || 0; gone += r.already_gone || 0; S.stMsg[asset] = `Deleted ${total} photo(s) so far, ${r.remaining} left…`; render();
      if (n || r.done || r.remaining === 0 || r.problems?.length || (!r.deleted && !r.already_gone)) break;
    }
    S.stMsg[asset] = `Deleted ${total} photo(s)${gone ? ` (${gone} were already gone from KoBo)` : ''}. Photos left in the project: ${last.remaining}. Storage ${gb(first.storage_before)} to ${gb(last.storage_after)}${last.problems?.length ? ' · problems: ' + last.problems.join('; ') : ''}. KoBo can take a little while to update the storage figure.${last.remaining ? ' Press the button again to continue.' : ''}`;
  } catch (e) { S.stMsg[asset] = e.message; }
  try { S.storage = await api('/api/admin/storage'); } catch { /* keep the old figures */ }
  render();
}

// ---------- Admin: Forms ----------
function formsCard() {
  const F = S.forms; if (!F) return '';
  S.formRes ||= {}; S.formMsg ||= {}; S.formFile ||= {};
  const cards = F.forms.map((f) => {
    if (f.error) return `<div class="orow"><b>${esc(f.label)}</b> <span class="pill bad">${esc(f.error)}</span></div>`;
    const res = S.formRes[f.asset] || f.rehearsal; const file = S.formFile[f.asset];
    const okReh = res && res.ok && file && res.hash === file.hash;
    const last = (F.history || []).find((h) => h.asset === f.asset && h.ok && h.previous_version && h.file !== 'ROLLBACK') || (F.history || []).find((h) => h.asset === f.asset && h.ok && h.previous_version);
    const probs = res ? `${res.ok ? '<div class="banner" style="background:var(--good-bg,#e8f5ec)"><b>Rehearsal passed</b> for ' + esc(res.file || '') + ' (' + esc(new Date(res.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })) + ')</div>' : `<div class="banner bad"><b>Rehearsal found problems.</b></div>`}${(res.problems || []).map((x) => `<p class="m" style="color:var(--bad)">• ${esc(x)}</p>`).join('')}${(res.notes || []).map((x) => `<p class="m">• ${esc(x)}</p>`).join('')}<p class="m">Rows: live ${res.rows_live ?? '–'}, new ${res.rows_new ?? '–'}. ${(res.log || []).map(esc).join(' ')}</p>` : '';
    return `<div class="formbox"><h4 style="margin:0 0 4px">${esc(f.label)} <span class="pill mute">${esc(f.name || '')}</span></h4><div class="sub">${f.rows} rows · ${fmt(f.submissions)} submissions · deployed ${f.date_deployed ? new Date(f.date_deployed).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '–'}${f.draft ? ' · <b>has an undeployed draft</b>' : ''}</div>
    <div class="f" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input type="file" accept=".xlsx" data-ffile="${esc(f.asset)}">${file ? `<span class="m">${esc(file.name)}</span>` : ''}<button class="btn sm sec" data-act="fmRehearse" data-asset="${esc(f.asset)}">1. Rehearse on a throwaway copy</button></div>
    ${S.formMsg[f.asset] ? `<p class="m">${esc(S.formMsg[f.asset])}</p>` : ''}${probs}
    ${okReh ? `<div class="f" style="margin-top:8px"><label>2. To deploy to the LIVE project, type its name: <b>${esc(f.name)}</b><input id="fmc-${esc(f.asset)}" placeholder="${esc(f.name)}"></label><button class="btn sm" data-act="fmDeploy" data-asset="${esc(f.asset)}">Deploy to the live project</button></div>` : '<p class="m">Deploying unlocks after a passing rehearsal of the same file.</p>'}
    ${last ? `<div style="margin-top:8px"><button class="btn sm ghost" data-act="fmRollback" data-asset="${esc(f.asset)}">Roll back to the earlier version</button> <span class="m">earlier version from ${esc(new Date(last.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}</span></div>` : ''}</div>`;
  }).join('');
  const hist = (F.history || []).slice(0, 8).map((h) => `<tr><td>${esc(new Date(h.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }))}</td><td>${esc(h.label)}</td><td>${esc(h.file || '')}</td><td>${esc(h.by)}</td><td>${h.ok ? '<span class="pill good">done</span>' : '<span class="pill bad">stopped</span>'}</td></tr>`).join('');
  return `<div class="card" style="margin-top:14px"><h3>Forms in KoBo</h3><div class="sub">Replace a form without leaving the dashboard. The file is first tried on a throwaway copy (import, deploy, roll back, delete). Only then can you deploy it to the live project, by typing the project name. Submissions are never touched, and a roll back puts the earlier version back.</div>${cards}${hist ? `<h4 style="margin:14px 0 4px">Recent form changes</h4><div class="tbl"><table><thead><tr><th>When</th><th>Form</th><th>File</th><th>By</th><th></th></tr></thead><tbody>${hist}</tbody></table></div>` : ''}</div>`;
}
async function formsAction(a, t) {
  const asset = t.dataset.asset; S.formMsg ||= {}; S.formRes ||= {}; S.formFile ||= {};
  try {
    if (a === 'fmRehearse') {
      const F = S.formFile[asset]; if (!F) { S.formMsg[asset] = 'Choose the XLSX file first.'; render(); return; }
      S.formMsg[asset] = 'Rehearsing on a throwaway copy. This takes about a minute…'; render();
      const r = await api('/api/admin/forms', { method: 'POST', body: { action: 'rehearse', asset, filename: F.name, xlsx_b64: F.b64 } }); S.formRes[asset] = r; S.formMsg[asset] = r.ok ? 'Rehearsal passed.' : 'Rehearsal found problems. Fix the file and rehearse again.';
    } else if (a === 'fmDeploy') {
      const F = S.formFile[asset]; const typed = (document.getElementById('fmc-' + asset)?.value || '').trim();
      if (!confirm('Deploy this file to the LIVE project now? Phones pick it up the next time they refresh forms. Submissions are not touched.')) return;
      S.formMsg[asset] = 'Deploying…'; render();
      const r = await api('/api/admin/forms', { method: 'POST', body: { action: 'deploy', asset, filename: F.name, xlsx_b64: F.b64, confirm: typed } }); S.formMsg[asset] = `Deployed. ${r.rows} rows, ${fmt(r.submissions)} submissions kept. Earlier version id kept for roll back.`; S.formRes[asset] = null; S.formFile[asset] = null;
    } else if (a === 'fmRollback') {
      const typed = prompt('To roll back, type the project name exactly:'); if (!typed) return;
      S.formMsg[asset] = 'Rolling back…'; render();
      const r = await api('/api/admin/forms', { method: 'POST', body: { action: 'rollback', asset, confirm: typed } }); S.formMsg[asset] = `Rolled back. ${r.rows} rows, ${fmt(r.submissions)} submissions kept.`;
    }
  } catch (e) { S.formMsg[asset] = e.message; }
  try { S.forms = await api('/api/admin/forms'); } catch { /* keep the old list */ }
  render();
}

// ---------- Messages hub (compose, schedule, templates, built-in emails, log) ----------
const MS_TABS = [['compose', 'Compose'], ['direct', 'Direct messages'], ['jobs', 'Scheduled and repeating'], ['tpl', 'Templates'], ['builtin', 'Built-in emails'], ['log', 'Sent log']];
const DOW = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const BUILTIN_TXT = { morning: ['Morning brief and update', 'Progress, plans, calendar changes, checks, today and tomorrow. To HQ and coordinators, Monday to Friday.'], evening: ['End-of-day check', 'Schools that started and are not complete. Field days only. Not sent when nothing is open.'], reminder: ['Reminders', 'Plan not submitted, notices due, queries waiting. Not sent when nothing is due.'] };
const msBlank = () => ({ id: null, name: '', subject: '', body: '', channels: { email: true, push: false, news: false }, audience: { roles: ['rc', 'arc'], regions: [], people: [] }, schedule: { type: 'now', at: '', time: '08:00', days: [1, 2, 3, 4, 5], from: '', until: '' } });
async function loadMsgs() { try { const d = await api('/api/admin/messages'); S.msg = { ...(S.msg || {}), data: d, tab: S.msg?.tab || 'compose', draft: S.msg?.draft || msBlank(), note: S.msg?.note || '' }; } catch (e) { S.msg = { ...(S.msg || {}), err: e.message }; } }
function msRead() {
  const D = (S.msg.draft ||= msBlank()); const g = (id) => document.getElementById(id); if (!g('mcSubj')) return D;
  D.subject = g('mcSubj').value; D.body = g('mcBody').value; D.name = g('mcName')?.value || D.name;
  D.channels = { email: g('mcEmail').checked, push: g('mcPush').checked, news: g('mcNews').checked }; D.cc_hq = g('mcCc') ? g('mcCc').checked : D.cc_hq;
  D.audience = { roles: ['hq', 'rc', 'arc', 'volunteer'].filter((r) => g('mcR-' + r)?.checked), regions: [...document.querySelectorAll('[data-mreg]')].filter((x) => x.checked).map((x) => x.dataset.mreg), people: [...document.querySelectorAll('[data-mpe]')].filter((x) => x.checked).map((x) => x.dataset.mpe) };
  const t = document.querySelector('input[name=mcWhen]:checked')?.value || 'now';
  D.schedule = { type: t, at: g('mcAt').value, time: g('mcTime').value || '08:00', days: [...document.querySelectorAll('[data-mday]')].filter((x) => x.checked).map((x) => Number(x.dataset.mday)), from: g('mcFrom').value, until: g('mcUntil').value };
  return D;
}
const msBody = (D) => ({ ...D, name: D.name || D.subject, schedule: { ...D.schedule, at: D.schedule.type === 'once' && D.schedule.at ? eatIso(D.schedule.at) : null } });
function msCount(D) {
  const A = D.audience, P = S.msg.data.people; const regs = new Set(A.regions.map((r) => r.toUpperCase()));
  const em = P.filter((p) => A.people.includes(p.email) || (A.roles.includes(p.role) && (p.role === 'hq' || !regs.size || regs.has(String(p.region || '').toUpperCase())))).length;
  return em;
}
function viewMessages() {
  const M = S.msg; if (!M) return '<div class="empty">Loading…</div>'; if (M.err) return `<div class="banner bad">${esc(M.err)}</div>`; if (!M.data) return '<div class="empty">Loading…</div>';
  const t = M.tab || 'compose'; const d = M.data; const pend = d.jobs.filter((j) => j.status === 'pending').length;
  const bar = `<div class="sel" style="margin:8px 0 12px;flex-wrap:wrap">${MS_TABS.map(([k, n]) => `<button class="btn sm ${k === t ? '' : 'sec'}" data-act="msTab" data-t="${k}">${n}${k === 'jobs' && d.jobs.filter((j) => ['scheduled', 'pending', 'paused'].includes(j.status)).length ? ` (${d.jobs.filter((j) => ['scheduled', 'pending', 'paused'].includes(j.status)).length})` : ''}${k === 'jobs' && pend ? ' ⚑' : ''}</button>`).join('')}</div>`;
  const head = `<div class="pagehead"><div><h2>Messages</h2><p>Write a message, send it now, schedule it once or repeat it. Emails, phone alerts and News all work from here.</p></div></div>${d.sending_on ? '' : '<div class="banner bad"><b>Email sending is switched off in this system.</b> Phone alerts and News still work.</div>'}${M.note ? `<div class="banner" style="background:var(--surface2)">${esc(M.note)}</div>` : ''}`;
  return head + bar + ({ direct: dmSentCard, compose: msCompose, jobs: msJobs, tpl: msTpl, builtin: msBuiltin, log: msLog }[t] || msCompose)();
}
function msCompose() {
  const M = S.msg, d = M.data, D = M.draft || msBlank(); const can = canWrite(); const sc = D.schedule;
  const chips = d.fields.map((f) => `<button type="button" class="chipbtn" data-act="msInsert" data-f="${f}">{${f}}</button>`).join(' ');
  const roleBox = [['hq', 'HQ'], ['rc', 'RCs'], ['arc', 'ARCs'], ['volunteer', 'Volunteers (phone alert and News only)']].map(([k, n]) => `<label class="cb"><input type="checkbox" id="mcR-${k}" ${D.audience.roles.includes(k) ? 'checked' : ''}> ${n}</label>`).join(' ');
  const regBox = d.regions.map((r) => `<label class="cb"><input type="checkbox" data-mreg="${r}" ${D.audience.regions.includes(r) ? 'checked' : ''}> ${esc(title(r))}</label>`).join(' ');
  const peBox = d.people.map((p) => `<label class="cb"><input type="checkbox" data-mpe="${esc(p.email)}" ${D.audience.people.includes(p.email) ? 'checked' : ''}> ${esc(p.name)} <span class="m">${esc((p.role || '').toUpperCase())}${p.region ? ' · ' + esc(title(p.region)) : ''}</span></label>`).join(' ');
  const n = msCount(D);
  return `<div class="card"><h3>${D.id ? 'Edit message' : 'New message'}</h3>
  <div class="mf"><label>Start from a template<select id="mcTpl"><option value="">None</option>${d.templates.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label></div>
  <div class="mf"><label>Subject<input id="mcSubj" value="${esc(D.subject)}" placeholder="What is it about?"></label></div>
  <div class="mf"><label>Message<textarea id="mcBody" rows="8" placeholder="Write it as you would speak to the person.">${esc(D.body)}</textarea></label><div class="m" style="margin-top:4px">Fields filled for each person: ${chips}</div></div>
  <div class="mf"><b>How</b><div>${['email:Email', 'push:Phone alert', 'news:News feed'].map((x) => { const [k, nme] = x.split(':'); return `<label class="cb"><input type="checkbox" id="mc${k[0].toUpperCase() + k.slice(1)}" ${D.channels[k] ? 'checked' : ''}> ${nme}</label>`; }).join(' ')}</div></div>
  <div class="mf"><label class="cb"><input type="checkbox" id="mcCc" ${D.cc_hq === false ? '' : 'checked'}> Copy Michael, Mundo and Joram on each email</label></div>
  <div class="mf"><b>Who</b><div>${roleBox}</div>
  <details class="fd"><summary>Regions (everyone if none ticked)</summary><div>${regBox}</div></details><details class="fd"><summary>Add named people (emails)${D.audience.people.length ? ' · ' + D.audience.people.length + ' chosen' : ''}</summary><div style="columns:2;min-width:0">${peBox}</div></details>
  <div class="m" style="margin-top:6px">Email goes to <b>${n}</b> address${n === 1 ? '' : 'es'} on the email list.</div></div>
  <div class="mf"><b>When</b><div><label class="cb"><input type="radio" name="mcWhen" value="now" ${sc.type === 'now' ? 'checked' : ''}> Send now</label> <label class="cb"><input type="radio" name="mcWhen" value="once" ${sc.type === 'once' ? 'checked' : ''}> Once, later</label> <label class="cb"><input type="radio" name="mcWhen" value="repeat" ${sc.type === 'repeat' ? 'checked' : ''}> Repeat</label></div>
  <div style="${sc.type === 'once' ? '' : 'display:none'}" id="mcOnce"><label>Date and time (East Africa time)<input type="datetime-local" id="mcAt" value="${esc(sc.at || '')}"></label></div>
  <div style="${sc.type === 'repeat' ? '' : 'display:none'}" id="mcRep"><div>${DOW.map(([k, nme]) => `<label class="cb"><input type="checkbox" data-mday="${k}" ${sc.days.includes(k) ? 'checked' : ''}> ${nme}</label>`).join(' ')}</div><div style="display:flex;gap:10px;flex-wrap:wrap"><label>At<input type="time" id="mcTime" value="${esc(sc.time)}"></label><label>From<input type="date" id="mcFrom" value="${esc(sc.from || '')}"></label><label>Until<input type="date" id="mcUntil" value="${esc(sc.until || '')}"></label></div><div class="m">${can && S.who.level !== 'admin' ? 'A repeating message waits for an Admin to approve it.' : ''}</div></div></div>
  <div class="mf"><label>Name for the list (optional)<input id="mcName" value="${esc(D.name || '')}"></label></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sec" data-act="msPolish">Polish with AI</button><button class="btn sec" data-act="msPreview">Preview</button><input id="mcTest" type="email" placeholder="test to my email" value="${esc(store.get('kf_test_to') || '')}" style="max-width:220px"><button class="btn sec" data-act="msTest">Send test</button><button class="btn sec" data-act="msTplSave">Save as template</button>${D.id ? '<button class="btn ghost" data-act="msNew">Start a new one</button>' : ''}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${can ? `<button class="btn" data-act="msSend">${sc.type === 'now' ? 'Send now' : sc.type === 'once' ? 'Schedule' : 'Start repeating'}</button>` : '<span class="m">Viewers can read only.</span>'}</div>
  ${M.preview ? `<div style="margin-top:12px"><div class="banner" style="background:var(--warn-bg)"><b>PREVIEW, NOT SENT.</b> Subject: ${esc(M.preview.subject)} · shown for ${esc(M.preview.sample)}</div><iframe sandbox title="Preview" style="width:100%;height:380px;border:1px solid var(--line);border-radius:8px" srcdoc="${esc(M.preview.html)}"></iframe></div>` : ''}</div>`;
}
const msWhen = (j) => { const s = j.schedule; return s.type === 'once' ? 'Once, ' + (s.at ? eatTime(s.at) : '') : s.type === 'repeat' ? `${s.days.length === 5 && [1, 2, 3, 4, 5].every((x) => s.days.includes(x)) ? 'Every working day' : DOW.filter(([k]) => s.days.includes(k)).map(([, n]) => n).join(', ')} at ${s.time}${s.from ? ' from ' + s.from : ''}${s.until ? ' until ' + s.until : ''}` : 'Sent now'; };
const msWho = (j) => [...j.audience.roles.map((r) => ({ hq: 'HQ', rc: 'RCs', arc: 'ARCs', volunteer: 'Volunteers' }[r])), j.audience.regions.length ? 'in ' + j.audience.regions.map(title).join(', ') : '', j.audience.people.length ? `+${j.audience.people.length} named` : ''].filter(Boolean).join(' ');
function msJobs() {
  const d = S.msg.data, can = canWrite(), admin = S.who.level === 'admin' || !S.who.level;
  const rows = d.jobs.slice().sort((a, b) => (a.status === 'sent') - (b.status === 'sent') || (b.created_at > a.created_at ? 1 : -1)).map((j) => `<tr><td><b>${esc(j.name)}</b><div class="m">${esc(j.subject)}</div></td><td>${['email', 'push', 'news'].filter((k) => j.channels[k]).map((k) => ({ email: 'Email', push: 'Phone alert', news: 'News' }[k])).join(', ')}</td><td>${esc(msWho(j))}</td><td>${esc(msWhen(j))}${j.next ? `<div class="m">Next: ${esc(j.next)}</div>` : ''}${j.last_at ? `<div class="m">Last: ${esc(eatTime(j.last_at))}</div>` : ''}</td><td>${chip(({ scheduled: 'scheduled', pending: 'needs approval', paused: 'paused', sent: 'sent', ended: 'ended', draft: 'draft' })[j.status] || j.status, j.status === 'scheduled' ? 'good' : j.status === 'pending' ? 'warn' : 'mute')}<div class="m">by ${esc(j.by || '')}</div></td><td style="white-space:nowrap">${can ? `${j.status !== 'sent' ? `<button class="btn sm sec" data-act="msEdit" data-id="${j.id}">Edit</button> ` : `<button class="btn sm sec" data-act="msEdit" data-id="${j.id}" data-copy="1">Copy</button> `}${j.status === 'pending' && admin ? `<button class="btn sm" data-act="msJob" data-op="job_approve" data-id="${j.id}">Approve</button> ` : ''}${j.status === 'scheduled' ? `<button class="btn sm ghost" data-act="msJob" data-op="job_pause" data-id="${j.id}">Pause</button> ` : ''}${j.status === 'paused' ? `<button class="btn sm ghost" data-act="msJob" data-op="job_resume" data-id="${j.id}">Resume</button> ` : ''}${['scheduled', 'paused'].includes(j.status) ? `<button class="btn sm ghost" data-act="msJob" data-op="job_run" data-id="${j.id}" data-ask="Send this message now to everyone it is set for?">Send now</button> ` : ''}<button class="btn sm ghost" data-act="msJob" data-op="job_delete" data-id="${j.id}" data-ask="Delete this message?">Delete</button>` : ''}</td></tr>`).join('');
  return `<div class="card"><h3>Scheduled and repeating</h3><div class="sub">Everything written here. Pause a repeating message any time. A repeating message from an Editor waits for an Admin.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Message</th><th>How</th><th>Who</th><th>When</th><th>Status</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="empty">Nothing yet. Write one in Compose.</td></tr>'}</tbody></table></div></div>`;
}
function msTpl() {
  const d = S.msg.data, can = canWrite(); const E = S.msg.tplEdit;
  const rows = d.templates.map((t) => `<tr><td><b>${esc(t.name)}</b><div class="m">${esc(t.subject)}</div></td><td class="m">${esc(t.body.slice(0, 120))}${t.body.length > 120 ? '…' : ''}</td><td style="white-space:nowrap">${can ? `<button class="btn sm" data-act="msUse" data-id="${t.id}">Use</button> <button class="btn sm sec" data-act="msTplEdit" data-id="${t.id}">Edit</button> <button class="btn sm ghost" data-act="msTplDel" data-id="${t.id}">Delete</button>` : ''}</td></tr>`).join('');
  const form = E ? `<div class="card" style="margin-top:14px"><h3>${E.id ? 'Edit template' : 'New template'}</h3><div class="mf"><label>Name<input id="tpN" value="${esc(E.name)}"></label></div><div class="mf"><label>Subject<input id="tpS" value="${esc(E.subject)}"></label></div><div class="mf"><label>Message<textarea id="tpB" rows="7">${esc(E.body)}</textarea></label><div class="m">Fields: ${d.fields.map((f) => '{' + f + '}').join(' ')}</div></div><div style="display:flex;gap:8px"><button class="btn" data-act="msTplOk">Save template</button><button class="btn ghost" data-act="msTplCancel">Cancel</button></div></div>` : '';
  return `<div class="card"><h3>Templates</h3><div class="sub">Ready-made wording you can edit. Fields like {first_name} fill in for each person.</div>${can ? '<p><button class="btn sm" data-act="msTplEdit" data-id="">New template</button></p>' : ''}<div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Name</th><th>Message</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>${form}`;
}
function msBuiltin() {
  const d = S.msg.data; const admin = S.who.level === 'admin' || !S.who.level; const sched = S.adm?.emailSched;
  const rows = Object.entries(d.builtin).map(([k, c]) => `<tr><td><b>${BUILTIN_TXT[k][0]}</b><div class="m">${BUILTIN_TXT[k][1]}</div></td><td class="c"><input type="checkbox" data-bi="${k}" data-f="enabled" ${c.enabled ? 'checked' : ''} ${admin ? '' : 'disabled'}></td><td><input type="time" data-bi="${k}" data-f="time" value="${esc(c.time)}" ${admin ? '' : 'disabled'}></td><td><input data-bi="${k}" data-f="note" value="${esc(c.note || '')}" placeholder="Optional note at the top" ${admin ? '' : 'disabled'}></td><td>${admin ? `<button class="btn sm" data-act="msBuiltin" data-k="${k}">Save</button>` : ''}</td></tr>`).join('');
  return `<div class="card"><h3>Built-in emails</h3><div class="sub">These go out by themselves on working days (the other automatic emails, such as the weekly backup, are listed in Admin under Automatic emails). An Admin can switch one off, change its time (East Africa time) or add a note at the top. The contents (numbers, plans, your day) are filled in automatically.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>Email</th><th class="c">On</th><th>Time</th><th>Note</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
function msLog() {
  const rows = S.msg.data.log.map((l) => `<tr><td>${esc(eatTime(l.at))}</td><td><b>${esc(l.name)}</b></td><td>${esc(l.by || '')}</td><td>${l.email ? `Email: ${l.email.sent}/${l.email.people}${l.email.errors?.length ? ` <span class="pill bad">${l.email.errors.length} problem${l.email.errors.length > 1 ? 's' : ''}</span>` : ''}` : ''}${l.push ? ` Alert: ${l.push.sent ?? 0}${l.push.skipped ? ' (' + esc(l.push.skipped) + ')' : ''}` : ''}${l.news ? ' News: ' + (l.news.ok ? 'posted' : esc(l.news.error || 'not posted')) : ''}</td></tr>`).join('');
  return `<div class="card"><h3>Sent log</h3><div class="sub">Every message sent from here, newest first. Built-in emails are listed in Admin.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>When</th><th>Message</th><th>By</th><th>Result</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Nothing sent yet.</td></tr>'}</tbody></table></div></div>`;
}
async function msAction(a, t) {
  const M = S.msg; M.note = '';
  try {
    if (a === 'msTab') { msRead(); M.tab = t.dataset.t; M.preview = null; }
    else if (a === 'msInsert') { msRead(); M.draft.body += (M.draft.body && !/\s$/.test(M.draft.body) ? ' ' : '') + '{' + t.dataset.f + '}'; }
    else if (a === 'msNew') { M.draft = msBlank(); M.preview = null; }
    else if (a === 'msPreview') { const D = msRead(); M.preview = await api('/api/admin/messages', { method: 'POST', body: { action: 'preview', ...msBody(D) } }); }
    else if (a === 'msTest') { const D = msRead(); const to = document.getElementById('mcTest').value.trim(); store.set('kf_test_to', to); const r = await api('/api/admin/messages', { method: 'POST', body: { action: 'test', to, ...msBody(D) } }); M.note = 'Test sent to ' + r.sent_to + '.'; }
    else if (a === 'msPolish') { const D = msRead(); M.note = 'Polishing…'; render(); const r = await api('/api/admin/messages', { method: 'POST', body: { action: 'polish', subject: D.subject, body: D.body } }); D.subject = r.title || D.subject; D.body = r.body || D.body; M.note = 'Polished. Read it carefully before you send.'; }
    else if (a === 'msSend') {
      const D = msRead(); const n = msCount(D); const sc = D.schedule.type;
      if (sc === 'now' && !confirm(`Send "${D.subject}" now? ${D.channels.email ? n + ' email address' + (n === 1 ? '' : 'es') + '. ' : ''}${D.channels.push ? 'Phone alerts too. ' : ''}${D.channels.news ? 'It will be posted in News. ' : ''}`)) return;
      const r = await api('/api/admin/messages', { method: 'POST', body: { action: sc === 'now' ? 'job_send' : 'job_save', ...msBody(D) } });
      M.note = sc === 'now' ? `Sent. ${r.sent?.email ? 'Emails: ' + r.sent.email.sent + ' of ' + r.sent.email.people + '. ' : ''}${r.sent?.push ? 'Phone alerts: ' + (r.sent.push.sent ?? 0) + '. ' : ''}${r.sent?.news ? 'Posted in News.' : ''}` : r.status === 'pending' ? 'Saved. It waits for an Admin to approve it.' : 'Scheduled.';
      M.draft = msBlank(); M.tab = sc === 'now' ? 'log' : 'jobs'; M.preview = null;
    }
    else if (a === 'msTplSave') { const D = msRead(); const name = prompt('Name for this template:', D.subject); if (!name) return; await api('/api/admin/messages', { method: 'POST', body: { action: 'template_save', name, subject: D.subject, body: D.body } }); M.note = 'Template saved.'; }
    else if (a === 'msUse') { const tp = M.data.templates.find((x) => x.id === t.dataset.id); M.draft = { ...msBlank(), subject: tp.subject, body: tp.body }; M.tab = 'compose'; }
    else if (a === 'msTplEdit') { const tp = M.data.templates.find((x) => x.id === t.dataset.id); M.tplEdit = tp ? { ...tp } : { id: null, name: '', subject: '', body: '' }; }
    else if (a === 'msTplCancel') { M.tplEdit = null; }
    else if (a === 'msTplOk') { const E = M.tplEdit; await api('/api/admin/messages', { method: 'POST', body: { action: 'template_save', id: E.id, name: document.getElementById('tpN').value, subject: document.getElementById('tpS').value, body: document.getElementById('tpB').value } }); M.tplEdit = null; M.note = 'Template saved.'; }
    else if (a === 'msTplDel') { if (!confirm('Delete this template?')) return; await api('/api/admin/messages', { method: 'POST', body: { action: 'template_delete', id: t.dataset.id } }); }
    else if (a === 'msEdit') { const j = M.data.jobs.find((x) => x.id === t.dataset.id); const cp = Boolean(t.dataset.copy); M.draft = { ...msBlank(), ...JSON.parse(JSON.stringify(j)), id: cp ? null : j.id, name: j.name, schedule: { ...j.schedule, at: j.schedule.at ? new Date(Date.parse(j.schedule.at) + 3 * 3600e3).toISOString().slice(0, 16) : '', from: j.schedule.from || '', until: j.schedule.until || '' } }; if (cp) M.draft.schedule.type = 'now'; M.tab = 'compose'; }
    else if (a === 'msJob') { if (t.dataset.ask && !confirm(t.dataset.ask)) return; const r = await api('/api/admin/messages', { method: 'POST', body: { action: t.dataset.op, id: t.dataset.id } }); if (t.dataset.op === 'job_run') M.note = 'Sent.'; }
    else if (a === 'msBuiltin') { const k = t.dataset.k; const g = (f) => document.querySelector(`[data-bi="${k}"][data-f="${f}"]`); await api('/api/admin/messages', { method: 'POST', body: { action: 'builtin_save', id: k, enabled: g('enabled').checked, time: g('time').value, note: g('note').value } }); M.note = 'Saved. It applies from the next run.'; try { S.adm.emailSched = await api('/api/admin/email-schedule'); } catch { /* shown on next Admin visit */ } }
    await loadMsgs();
  } catch (e) { M.note = e.message; }
  render();
}

// ---------- Data cleaning: suggest, review and carry out deletions through the approval chain ----------
const DEL_STEPS = [['suggested', 'Suggested'], ['initiated', 'Initiated by Joram'], ['deleted', 'Decided by Mundo']];
const DEL_IX = { suggested: 0, initiated: 1, rework: 0, deleted: 2, done: 2, rejected: 2, withdrawn: 0 };
async function loadClean() { try { S.cl = { ...(S.cl || {}), data: await api('/api/deletions'), err: null }; } catch (e) { S.cl = { ...(S.cl || {}), err: e.message }; } if (S.who?.role === 'hq' && !S.allSchools) ensureSchools(); }
const meId = () => String(S.who?.id ?? S.who?.hq_id ?? '');
const chainNext = () => { const lv = S.who?.role === 'hq' ? S.who.review_level || 0 : 0, mundo = /mundo/i.test(S.who?.name || '') || S.who?.hq_id === 'h1'; return mundo ? 'Joram confirms it, then you make the final decision.' : lv >= 3 ? 'It goes straight to Mundo for the final decision. You can give it too.' : lv === 2 ? 'It goes straight to Mundo for the final decision.' : 'Joram reviews it, then Mundo makes the final decision.'; };
const myLvl = () => (S.who?.role === 'hq' ? S.who.review_level || 0 : 0);
function delAbility(r) {
  const me = meId(), lv = myLvl(), open = ['suggested', 'initiated', 'rework'].includes(r.stage); const o = { initiate: false, del: false, back: false, resub: false, withdraw: false };
  if (!open || S.viewAs) return o;
  const mundo = /mundo/i.test(S.who?.name || '') || S.who?.hq_id === 'h1', ed = S.who?.role === 'hq' && lv >= 3 && !mundo, mundoSuggested = r.by_level >= 3 && /mundo/i.test(r.by || '');
  if (r.stage === 'suggested') { o.initiate = lv >= 2 && !mundo && r.by_id !== me && !(mundoSuggested && lv >= 3); o.back = lv >= 2; } // Joram confirms (the Executive Director can stand in, except for Mundo's own suggestions)
  if (r.stage === 'initiated') { o.del = lv >= 3 && (r.initiated_by !== me || (ed && r.by_id === me)); o.back = lv >= 3; } // Mundo decides; the Executive Director can too
  if (r.stage === 'rework') o.resub = r.by_id === me;
  o.withdraw = r.by_id === me;
  return o;
}
function delChain(r) {
  const ix = DEL_IX[r.stage] ?? 0; const bad = ['rejected', 'withdrawn'].includes(r.stage);
  return `<div class="chain">${DEL_STEPS.map(([k, t], i) => { const done = (r.stage === 'deleted' || r.stage === 'done') ? true : i < ix; const cur = !done && i === ix && !bad; return `<div class="cs ${done ? 'done' : cur ? 'cur' : 'pending'}"><b>${t}</b><span>${done || cur ? '' : 'later'}${i === 0 ? ' ' + esc(r.by.split(' ')[0]) : ''}</span></div>${i < 2 ? '<i>›</i>' : ''}`; }).join('')}</div><div class="m"><b>${esc(r.stage_label)}</b>${bad ? '' : ''}</div>`;
}
const CHECK_NAME = { over: 'More tested than the sample', short: 'Fewer tested than the sample', dup: 'Pupil tested twice', notlist: 'Pupil not on the sampling list', nosample: 'No sampling form', edited: 'Record changed after it was sent' };
function closedChecks(r) { // what the finished change did to the queries
  if (r.stage !== 'done' && r.stage !== 'deleted') return '';
  if (!r.closed_checked_at) return '<div class="note" style="margin:8px 0">The dashboard is rebuilding the affected totals. Within a few minutes this card shows which checks the change cleared.</div>';
  const c = r.closed_checks || []; if (!c.length) return '<div class="note" style="margin:8px 0"><b>Checks.</b> No open check was waiting on this change.</div>';
  return `<div class="note" style="margin:8px 0"><b>Checks cleared by this change (${c.length}).</b> The numbers now agree, so ${c.length === 1 ? 'it no longer shows' : 'they no longer show'} on the Queries page. ${c.length === 1 ? 'Its' : 'Their'} replies are kept.${c.map((x) => `<div class="m" style="margin-top:4px">${esc(CHECK_NAME[x.type] || x.type)}, Grade ${esc(x.grade)}${x.replied_by ? `. Reply by ${esc(x.replied_by)}, it was ${x.status === 'resolved' ? 'approved' : 'waiting at ' + esc(({ open: 'the reply', rework: 'rework', team: 'team review', hq1: 'first HQ review', final: 'final approval' })[x.stage] || x.stage)}` : '. No reply had been written'}.</div>`).join('')}</div>`;
}
const cardMsgHtml = (id) => { const m = S.cl && S.cl.cardMsg; return m && m.id === id && m.text ? `<div class="banner ${m.bad ? 'bad' : 'good'}" role="status"><b>${esc(m.text)}</b></div>` : ''; };
function delCard(r) {
  const a = delAbility(r); const cl = S.cl; const open = cl.open === r.id; const tx = `dtx-${r.id}`;
  const items = r.items.map((i) => `<tr>${a.initiate || a.resub ? `<td><input type="checkbox" data-drm="${r.id}" value="${i.id}" title="Tick to REMOVE this record from the request"></td>` : ''}<td class="num">${i.id}</td><td>${esc(i.school_name || i.school)}</td><td>${esc(i.grade)}</td><td>${esc(i.date)}</td><td>${esc(i.enumerator)}</td><td class="num">${esc(i.stuid || i.att || '')}</td><td>${esc(i.at || '')}</td></tr>`).join('');
  const hist = r.history.map((h) => `<div style="padding:6px 0;border-top:1px solid var(--line,#e3e7ee)"><b>${esc(h.by)}</b> <span class="m">${esc(h.role)} · ${fmtAt(h.at)}</span><br>${esc(h.action)}${h.text ? ': ' + esc(h.text) : ''}</div>`).join('');
  const actions = !open ? '' : `<div class="qbox" style="margin-top:8px"><textarea id="${tx}" placeholder="${a.del ? 'Optional note' : a.resub ? 'The reason, written again' : 'A note or the reason (needed to send back or reject)'}"></textarea><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
  ${a.initiate ? `<button class="btn sm" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="initiate" data-id="${r.id}">Initiate (send to Mundo)</button>` : ''}
  ${a.del ? `<label class="m">Type ${r.ids.length} to confirm <input id="dcf-${r.id}" style="width:60px"></label><button class="btn sm" style="${r.type === 'edit' ? '' : 'background:var(--bad,#b8432a);color:#fff'}" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="${r.type === 'edit' ? 'apply' : 'delete'}" data-id="${r.id}">${r.type === 'edit' ? 'Apply the edit in KoBo' : 'Delete from KoBo'}</button>` : ''}
  ${a.resub ? `<button class="btn sm" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="resubmit" data-id="${r.id}">Resubmit</button>` : ''}
  ${a.back ? `<button class="btn sm sec" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="send_back" data-id="${r.id}">Send back</button><button class="btn sm ghost" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="reject" data-id="${r.id}">Reject</button>` : ''}
  <button class="btn sm ghost" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="comment" data-id="${r.id}">Add a note</button>${a.withdraw ? `<button class="btn sm ghost" data-act="dlAct"${S.cl && S.cl.sending ? ' disabled' : ''} data-op="withdraw" data-id="${r.id}">Withdraw</button>` : ''}</div></div>`;
  return `<div class="card ${S.cl && S.cl.hl === r.id ? 'reqhl' : ''}" id="req-${esc(r.id)}" style="margin-top:12px;border-left:4px solid ${r.stage === 'deleted' || r.stage === 'done' ? 'var(--good,#2e8b57)' : 'var(--gold)'}"><h3 style="display:flex;justify-content:space-between;gap:8px"><span>${r.type === 'edit' ? chip('Edit: ' + esc(r.field_label || ''), 'teal') + ' ' : ''}${r.ids.length} record${r.ids.length > 1 ? 's' : ''} · ${esc(r.kind === 'sampling' ? 'Sampling' : 'Students assessment')} · ${esc((r.regions || []).map(title).join(', '))}</span><button class="btn sm ghost" style="white-space:nowrap" data-act="dlOpen" data-id="${open ? '' : r.id}">${open ? 'Close' : 'Open'}</button></h3>
  <div class="sub">Suggested by ${esc(r.by)} (${esc(r.by_role)}) · ${fmtAt(r.created_at)}</div>${cardMsgHtml(r.id)}${S.who && S.who.role === 'hq' && !S.viewAs ? noteBtn('dr:' + r.id) : ''}${delChain(r)}<div class="m" style="margin-top:4px">${({ suggested: 'Next: Joram confirms it.', initiated: 'Next: Mundo makes the final decision.', rework: 'Next: the person who suggested it answers the questions and sends it again.', done: 'Finished: the change was made in KoBo and read back to check.', deleted: 'Finished: the records were deleted from KoBo (a full copy is saved).', rejected: 'Closed: it was rejected.', withdrawn: 'Closed: it was withdrawn.' })[r.stage] || ''}</div>${r.type === 'edit' ? `<div class="note" style="margin:8px 0"><b>What changes.</b> ${(r.edit_lines || []).slice(0, open ? 60 : 3).map((l) => esc(l.text) + ' <span class="m">(record ' + l.id + ')</span>').join('<br>')}${!open && (r.edit_lines || []).length > 3 ? '<br>…' : ''}${r.edit && r.edit.field === 'grade' ? '<br><span class="m">Only the grade label and the pupil ID change. The questions the pupil was asked stay as they were.</span>' : ''}</div>` : ''}${closedChecks(r)}<p style="margin:8px 0"><b>Reason.</b> ${esc(r.reason)}${r.link ? ` <span class="m">Link: ${esc(r.link)}</span>` : ''}</p>
  ${open ? `<details class="fd" open><summary>Records (${r.ids.length})</summary><div class="tbl"><table><thead><tr>${a.initiate || a.resub ? '<th>Remove</th>' : ''}<th>Id</th><th>School</th><th>Grade</th><th>Date</th><th>Enumerator</th><th>${r.kind === 'sampling' ? 'Present' : 'Pupil ID'}</th><th>Time</th></tr></thead><tbody>${items}</tbody></table></div></details><details class="fd" open><summary>History (${r.history.length})</summary>${hist}</details>${r.applied ? `<p class="m">Applied ${r.applied.n} record(s). ${S.who?.role === 'hq' && myLvl() >= 2 ? `<a href="/api/deletions/copy?id=${r.id}" data-dl="${r.id}">Download the saved originals</a>` : ''}</p>` : ''}${r.deleted ? `<p class="m">KoBo count ${r.deleted.before} to ${r.deleted.after}. ${S.who?.role === 'hq' && myLvl() >= 2 ? `<a href="/api/deletions/copy?id=${r.id}" data-dl="${r.id}">Download the saved copy</a>` : ''}</p>` : ''}${actions}` : ''}</div>`;
}
function viewClean() {
  const C = S.cl; if (!C) return '<div class="empty">Loading…</div>'; if (C.err) return `<div class="banner bad">${esc(C.err)}</div>`; if (!C.data) return '<div class="empty">Loading…</div>';
  const d = C.data; const mine = d.requests.filter((r) => { const a = delAbility(r); return a.initiate || a.del || a.resub; }); const rest = d.requests.filter((r) => !mine.includes(r));
  const head = `<div class="pagehead"><div><h2>Data cleaning</h2><p>Duplicates, test records and wrong answers are changed only through this chain. Mundo, Joram and the regional coordinators can suggest. Joram confirms what Mundo and the field suggest, and Mundo gives the final decision. What Joram or the Executive Director suggests goes straight to Mundo. A full copy is saved first, and every step stays in the history.</p></div></div>${d.rebuilding ? '<div class="banner"><b>Dashboard totals are being rebuilt</b> after a deletion. The numbers update when it finishes.</div>' : ''}`;
  const what = (l) => (l.type === 'edit' ? `Edit: ${esc(l.change || '')}` : /^Files only/.test(l.kind || '') ? 'Files deleted' : 'Deletion');
  const hqLog = d.log.length ? `<div class="card" style="margin-top:14px"><h3>Change log: deletions and edits</h3><div class="sub">Every approved change to KoBo records, newest first. For an edit the check column says the records were read back and matched.</div><div class="tbl dt-wrap"><table class="dt"><thead><tr><th>When</th><th>Project</th><th>Change</th><th class="r">Records</th><th>Suggested</th><th>Initiated</th><th>Decided by</th><th class="r">Check</th></tr></thead><tbody>${d.log.map((l) => `<tr><td>${esc(eatTime(l.at))}</td><td>${esc(l.kind)}</td><td>${what(l)}</td><td class="r num">${l.type === 'edit' ? (l.ids || []).length : l.ids.length}</td><td>${esc(l.suggested_by)}</td><td>${esc(l.initiated_by)}</td><td>${esc(l.approved_by)}</td><td class="r num">${l.type === 'edit' ? (l.ok ? 'Read back, matched' : '<span class="pill bad">check</span>') : `${l.count_before} to ${l.count_after} ${l.ok ? '' : '<span class="pill bad">check</span>'}`}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const cnt = (st) => d.requests.filter((r) => r.stage === st).length; const fin = d.requests.filter((r) => r.stage === 'done' || r.stage === 'deleted').length;
  const strip = d.requests.length ? `<div class="reqstrip" role="status"><span class="${cnt('suggested') ? 'on' : ''}"><b>${cnt('suggested')}</b> waiting for Joram</span><span class="${cnt('initiated') ? 'on' : ''}"><b>${cnt('initiated')}</b> waiting for Mundo</span><span class="${cnt('rework') ? 'on' : ''}"><b>${cnt('rework')}</b> sent back</span><span><b>${fin}</b> finished</span></div>` : '';
  const flash = C.flash ? `<div class="banner good" role="status"><b>${esc(C.flash.text)}</b></div>` : '';
  const arrived = C.arrived && !C.flash ? '<div class="banner" role="status"><b>Step 1 of 2.</b> Choose the record, write the reason and press Suggest at the bottom of the form. <b>Nothing has been sent yet.</b></div>' : '';
  const needsYou = mine.length ? `<h3 style="margin:16px 0 0">Needs you (${mine.length})</h3>${mine.map(delCard).join('')}` : '';
  return head + flash + strip + arrived + needsYou + (d.me.can_suggest ? delNew() : '') + groupedReqs(rest, mine.length) + hqLog;
}
function groupedReqs(list, hasMine) {
  if (!list.length) return `<h3 style="margin:16px 0 0">${hasMine ? 'Other requests' : 'Requests'} (0)</h3><div class="empty">No requests yet.</div>`;
  const firstSchool = (r) => (r.items[0] && (r.items[0].school_name || r.items[0].school)) || '';
  const sec = (title0, rs) => (rs.length ? `<h3 style="margin:16px 0 0">${title0} (${rs.length})</h3>${rs.slice().sort((a, b) => (r0(a) === r0(b) ? firstSchool(a).localeCompare(firstSchool(b)) : r0(a) < r0(b) ? -1 : 1)).map(delCard).join('')}` : '');
  const r0 = (r) => (r.stage === 'done' || r.stage === 'deleted' || r.stage === 'rejected' || r.stage === 'withdrawn' ? 'z' : 'a');
  return sec(hasMine ? 'Other edits' : 'Edits', list.filter((r) => r.type === 'edit')) + sec(hasMine ? 'Other deletions' : 'Deletions', list.filter((r) => r.type !== 'edit'));
}
function delNew() {
  const C = S.cl; const f = C.form || (C.form = { kind: 'students', school: '', date: '', grade: '', stuid: '', dups: true }); const F = C.found;
  const schools = schoolsAll().filter((s) => !String(s.id).startsWith('TRAIN') || true);
  const rows = F ? F.records.map((r) => `<tr><td><input type="checkbox" data-dsel="${r.id}" ${C.sel?.includes(r.id) ? 'checked' : ''} ${r.pending ? 'disabled' : ''}></td><td class="num">${r.id}</td><td>${esc(r.grade)}</td><td>${esc(r.date)}</td><td>${esc(r.enumerator)}</td><td class="num">${esc(r.stuid || r.att || '')}</td><td>${esc(r.at)}</td><td>${r.pending ? chip('in a request', 'warn') + (r.pending_in ? ` <span class="m">${esc(/mundo/i.test(r.pending_in.by || '') ? 'Mundo' : String(r.pending_in.by || '').split(' ')[0])}'s request, ${esc(String(r.pending_in.stage_label || '').toLowerCase())}</span> <button class="btn sm ghost" data-act="dlGo" data-id="${esc(r.pending_in.id)}">Open it</button>` : '') : ''}</td></tr>`).join('') : '';
  const mode = C.mode || 'delete'; const sel = C.sel || [];
  const fld = C.editField || 'school'; C.drawnField = fld;
  const editBox = mode === 'edit' && F ? `<div class="mf" style="display:flex;gap:10px;flex-wrap:wrap;align-items:end"><label>What to change<select id="dfField" data-act="dfField">${[['school', 'School'], ['grade', 'Grade'], ['tester', 'Test administrator (who did the test)'], ['lga', 'District (LGA)'], ['region', 'Region'], ['pupil', 'Pupil number / ID'], ['att', 'Pupils present on the sampling day (20 or fewer)']].filter(([k]) => !(k === 'pupil' && F.kind === 'sampling') && !(k === 'att' && F.kind !== 'sampling')).map(([k, t]) => `<option value="${k}" ${fld === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${fld === 'att' ? `<label>Correct number present<input id="dfValue" type="number" min="1" max="20" step="1" inputmode="numeric" placeholder="1 to 20"></label>` : ''}
    ${fld === 'grade' ? `<label>New grade<select id="dfValue"><option>1</option><option>2</option><option>3</option></select></label>` : ''}
    ${fld === 'tester' ? `<label>New name (as in the roster)<input id="dfValue" list="dfStaff" placeholder="Type the name"></label><datalist id="dfStaff">${(S.staffNames || []).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>` : ''}
    ${fld === 'region' ? `<label>Correct region<select id="dfValue">${S.cfg.regions.map((r) => `<option value="${esc(r)}">${esc(title(r))}</option>`).join('')}</select></label>` : ''}
    ${fld === 'lga' ? `<label>Correct district (LGA)<input id="dfValue" list="dfLgas" placeholder="Type the LGA"></label><datalist id="dfLgas">${[...new Set(schoolsAll().map((x) => x.lga).filter(Boolean))].sort().map((l) => `<option value="${esc(l)}">`).join('')}</datalist>` : ''}
    ${fld === 'school' ? `<label>Correct school<input id="dfValue" list="dfSchools" placeholder="School name or code"></label>` : ''}</div>
    ${fld === 'pupil' ? `<div class="note">Type only the pupil number, from 1 to 400. It is the last digits of the pupil ID: for 2026PS21030253006 type 6, not the whole ID. A number you type stays here if the page refreshes.</div>${sel.map((id) => { const rc = (F && F.records.find((x) => x.id === id)) || {}; return `<div class="dpn" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0"><span class="m">Record ${id}, now number <b>${esc(rc.rand ?? '')}</b> (${esc(rc.stuid || '')})</span><label class="m">New pupil number <input type="number" min="1" max="400" step="1" inputmode="numeric" data-dpn="${id}" placeholder="1 to 400" style="width:90px"></label><span class="m" data-dpv="${id}"></span></div>`; }).join('') || '<div class="m">Tick the records first.</div>'}` : ''}
    ${fld === 'att' ? '<div class="note">Only the attendance answer changes, and only for classes where 20 or fewer pupils were present (the form draws nobody then, so every present pupil is tested). A class with more than 20 present needs a new random draw: ask the systems owner. The reason is required and goes through Joram and Mundo.</div>' : ''}
    ${fld === 'grade' ? '<div class="note">Only the grade label and the pupil ID change. The questions the pupil was asked do not change, so use this only when the wrong grade was recorded by mistake.</div>' : ''}` : '';
  return `<div class="card" style="margin-top:14px"><h3>Suggest a deletion or an edit</h3><div class="sel" style="margin:6px 0"><button class="btn sm ${mode === 'delete' ? '' : 'sec'}" data-act="dlMode" data-m="delete">Delete records</button><button class="btn sm ${mode === 'edit' ? '' : 'sec'}" data-act="dlMode" data-m="edit">Edit records</button></div><div class="sub">${mode === 'edit' ? 'Find the records, tick the ones to correct, choose what changes, and say why. ' + chainNext() : 'Find the records, tick the ones to delete, and say why. ' + chainNext()}</div>
  <div class="mf"><label>Project<select id="dfKind"><option value="students" ${f.kind === 'students' ? 'selected' : ''}>Students assessment</option><option value="sampling" ${f.kind === 'sampling' ? 'selected' : ''}>Sampling</option></select></label></div>
  <div class="mf"><label>School<input id="dfSchool" list="dfSchools" value="${esc(f.school)}" placeholder="Type the school name or code"></label><datalist id="dfSchools">${schools.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</datalist></div>
  <div class="mf" style="display:flex;gap:10px;flex-wrap:wrap"><label>Date<input type="date" id="dfDate" value="${esc(f.date)}"></label><label>Grade<select id="dfGrade"><option value="">All</option>${[1, 2, 3].map((g) => `<option ${f.grade == g ? 'selected' : ''}>${g}</option>`).join('')}</select></label><label>Pupil ID contains<input id="dfStu" value="${esc(f.stuid)}"></label></div>
  <label class="cb"><input type="checkbox" id="dfDups" ${f.dups ? 'checked' : ''}> Show only records that look like duplicates (same pupil ID in the same grade; or two sampling forms for one grade)</label>
  <p><button class="btn" data-act="dlFind">Find records</button> ${C.msg ? `<span class="m">${esc(C.msg)}</span>` : ''}</p>
  ${F ? `<div class="m">${F.total} record${F.total === 1 ? '' : 's'} found${F.total > F.records.length ? ' (showing the first ' + F.records.length + ')' : ''}. Ticked: <b>${(C.sel || []).length}</b>.</div><div class="tbl"><table><thead><tr><th></th><th>Id</th><th>Grade</th><th>Date</th><th>Enumerator</th><th>${F.kind === 'sampling' ? 'Present' : 'Pupil ID'}</th><th>Time</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="8" class="empty">Nothing found.</td></tr>'}</tbody></table></div>
  ${editBox}<div class="mf"><label>${mode === 'edit' ? 'Why is this correction needed?' : 'Why should these be deleted?'}<textarea id="dfReason" rows="3" placeholder="${mode === 'edit' ? 'For example: the tester chose Grade 2 by mistake; the pupil is in Grade 1.' : 'For example: the same pupil was tested twice on 20 Oct; the second record is a repeat entry.'}">${esc(C.reasonDraft || '')}</textarea></label></div><button class="btn" data-act="dlSuggest" ${(C.sel || []).length && !C.sending ? '' : 'disabled'}>${C.sending ? 'Sending…' : `${mode === 'edit' ? 'Suggest editing' : 'Suggest deleting'} ${(C.sel || []).length} record${(C.sel || []).length === 1 ? '' : 's'}`}</button><div class="m" style="margin-top:6px">${(C.sel || []).length ? 'Nothing is sent until you press this button.' : 'Tick at least one record above to continue.'}</div>${C.sending ? '<div class="banner" role="status"><b>Working…</b> KoBo is being checked. This can take up to a minute. Please wait and do not press the button again.</div>' : ''}${C.msg ? `<div class="banner ${C.bad ? 'bad' : ''}" role="status">${esc(C.msg)}</div>` : ''}` : ''}</div>`;
}
// What was typed on the Data cleaning page and not yet sent (new pupil numbers, the value to change to, the reason, the confirm number, notes) is kept when the
// page redraws (a new message arrives, another record is ticked), and the cursor goes back where it was. On 26 Oct 2026 typed pupil numbers were lost this way.
const DRAFT_SEL = '#dfValue, #dfReason, [data-dpn], [id^="dcf-"], [id^="dtx-"]';
const draftKey = (el) => (el.id === 'dfValue' ? 'dfValue:' + ((S.cl && S.cl.drawnField) || '') : el.dataset.dpn ? 'dpn:' + el.dataset.dpn : el.id);
function dropDrafts(...keys) { const C = (S.cl ||= {}); C.skip = [...(C.skip || []), ...keys]; } // '*' = everything (after a successful send)
function keepDrafts() {
  const C = S.cl; if (!C || S.tab !== 'clean') return null;
  const skip = C.skip || []; C.skip = [];
  if (skip.includes('*')) { C.drafts = {}; return null; }
  const d = C.drafts || (C.drafts = {}); const act = document.activeElement; let focus = null;
  document.querySelectorAll(DRAFT_SEL).forEach((el) => {
    const k = draftKey(el); if (skip.includes(k)) { delete d[k]; return; }
    if (el.value !== '') d[k] = el.value; else delete d[k];
    if (el.id === 'dfReason') C.reasonDraft = el.value;
    if (el === act) focus = { k, pos: el.selectionStart };
  });
  return focus;
}
function restoreDrafts(focus) {
  const C = S.cl; if (!C || S.tab !== 'clean' || !C.drafts) return;
  const els = [...document.querySelectorAll(DRAFT_SEL)];
  for (const el of els) { const v = C.drafts[draftKey(el)]; if (v !== undefined && el.value !== v) el.value = v; if (el.dataset.dpn !== undefined) dpnPreview(el); }
  if (focus) { const el = els.find((x) => draftKey(x) === focus.k); if (el) { el.focus(); try { const at = focus.pos ?? el.value.length; el.setSelectionRange(at, at); } catch { /* number boxes have no cursor position */ } } }
}
// beside each pupil-number box: what the pupil ID will become, or what is wrong with what was typed
function dpnPreview(el) {
  const id = Number(el.dataset.dpn); const sp = document.querySelector(`[data-dpv="${id}"]`); if (!sp) return;
  const v = el.value.trim(); sp.style.color = ''; if (!v) { sp.textContent = ''; return; }
  const n = Number(v); if (!/^\d{1,3}$/.test(v) || n < 1 || n > 400) { sp.textContent = 'Type only the number, 1 to 400'; sp.style.color = 'var(--bad,#b8432a)'; return; }
  const rc = ((S.cl && S.cl.found && S.cl.found.records) || []).find((x) => x.id === id) || {}; const cur = String(rc.stuid || ''); const old = String(rc.rand ?? '').padStart(3, '0');
  sp.textContent = cur.endsWith(old) ? 'The ID becomes ' + cur.slice(0, -3) + String(n).padStart(3, '0') : '';
}
async function cleanAction(a, t) {
  const C = (S.cl ||= {}); if (a !== 'dlOpen') C.bad = false;
  if (C.sending && (a === 'dlSuggest' || a === 'dlAct')) return;
  if (a === 'dlAct') C.cardMsg = null; // a step is already running: a second press would only send it twice
  const busy = async (fn) => { C.sending = true; render(); try { return await fn(); } finally { C.sending = false; } }; // KoBo is checked on the way, which can take a minute
  try {
    if (a === 'dlOpen') { C.open = t.dataset.id || null; }
    else if (a === 'dlGo') { C.open = t.dataset.id; C.hl = t.dataset.id; } // from a record that is in someone's request: open that request below
    else if (a === 'dlMode') { C.mode = t.dataset.m; C.found = null; C.sel = []; dropDrafts('*'); if (C.form) C.form.dups = C.mode === 'delete'; }
    else if (a === 'dlFind') {
      const g = (id) => document.getElementById(id); const f = C.form = { kind: g('dfKind').value, school: g('dfSchool').value.trim(), date: g('dfDate').value, grade: g('dfGrade').value, stuid: g('dfStu').value.trim(), dups: g('dfDups').checked };
      C.msg = 'Searching…'; render(); const q = new URLSearchParams({ kind: f.kind, school: f.school, ...(f.date ? { date: f.date } : {}), ...(f.grade ? { grade: f.grade } : {}), ...(f.stuid ? { stuid: f.stuid } : {}), ...(f.dups ? { dups: '1' } : {}) });
      C.found = await api('/api/deletions/find?' + q); C.sel = []; C.msg = '';
    } else if (a === 'dlSuggest') {
      const reason = (document.getElementById('dfReason').value || '').trim(); if (reason.length < 15) { C.msg = 'Write the reason clearly (a sentence), then press Suggest again. Nothing was sent.'; C.bad = true; render(); return; }
      let extra = {}; if (C.mode === 'edit') { const field = (document.getElementById('dfField') || {}).value || 'grade'; const value = ((document.getElementById('dfValue') || {}).value || '').trim(); const values = {}; document.querySelectorAll('[data-dpn]').forEach((x) => { if (x.value.trim()) values[x.dataset.dpn] = x.value.trim(); });
        const stop = (m) => { C.msg = m + ' Nothing was sent.'; C.bad = true; render(); };
        if (field === 'pupil') {
          const miss = C.sel.filter((id) => !values[id]); if (miss.length) return stop(`Type the new pupil number for record ${miss.join(', ')} first.`);
          const wrong = Object.entries(values).find(([, v]) => !/^\d{1,3}$/.test(v) || Number(v) < 1 || Number(v) > 400); if (wrong) return stop(`Record ${wrong[0]}: "${wrong[1]}" is not a pupil number. Type only the number from 1 to 400, the last digits of the ID (for 2026PS21030253006 type 6).`);
          if (C.sel.every((id) => { const rc = C.found.records.find((x) => x.id === id); return rc && String(rc.rand) === String(Number(values[id])); })) return stop('Every ticked record already has the number you typed, so nothing would change. Tick the record with the wrong number and type the right one.');
        }
        extra = { type: 'edit', field, value, values }; C.editField = field; if (!confirm(`Suggest editing ${C.sel.length} record(s)? Nothing changes yet. ${chainNext()}`)) return; }
      else if (!confirm(`Suggest deleting ${C.sel.length} record(s)? Nothing is deleted yet. ${chainNext()}`)) return;
      const sent = await busy(() => api('/api/deletions', { method: 'POST', body: { action: 'suggest', kind: C.found.kind, ids: C.sel, reason, ...extra } })); const n = C.sel.length; C.found = null; C.sel = []; C.reasonDraft = ''; dropDrafts('*'); C.arrived = false; C.hl = sent.id; C.msg = '';
      C.flash = { id: sent.id, text: sent.stage === 'initiated' ? `Sent: ${n} record(s). It goes straight to Mundo for the final decision. You can follow it below.` : /mundo/i.test(S.who?.name || '') ? `Sent: ${n} record(s). Joram confirms it next, then you make the final decision. You can follow it below.` : `Sent: ${n} record(s). Joram reviews it next, then Mundo makes the final decision. You can follow it below.` };
    } else if (a === 'dlAct') {
      const id = t.dataset.id, op = t.dataset.op; const text = (document.getElementById('dtx-' + id)?.value || '').trim(); const remove = [...document.querySelectorAll(`[data-drm="${id}"]:checked`)].map((x) => Number(x.value));
      const need = (S.cl.data?.requests || []).find((x) => x.id === id)?.ids.length; const noConfirm = () => { C.cardMsg = { id, text: `Type ${need} in the box beside the button to confirm the number of records. Nothing was sent.`, bad: true }; C.hl = id; render(); };
      if (op === 'apply') { const n = document.getElementById('dcf-' + id)?.value; if (need && Number(n) !== need) return noConfirm(); if (!confirm('Apply this edit in KoBo now? The originals are saved first and every record is checked afterwards.')) return; const r = await busy(() => api('/api/deletions', { method: 'POST', body: { action: 'apply', id, confirm: Number(n) } })); C.cardMsg = { id, text: r.ok ? `Done: ${r.changed} record(s) edited in KoBo and read back to check. The dashboard rebuilds the affected totals.` : `Stopped. ${(r.failed || []).join('; ')}`, bad: !r.ok }; C.hl = id; }
      else if (op === 'delete') { const n = document.getElementById('dcf-' + id)?.value; if (need && Number(n) !== need) return noConfirm(); if (!confirm('Delete these records from KoBo now? A full copy is saved first. This cannot be undone from KoBo.')) return; const r = await busy(() => api('/api/deletions', { method: 'POST', body: { action: 'delete', id, confirm: Number(n) } })); C.cardMsg = { id, text: `Done: ${r.deleted} record(s) deleted from KoBo (a full copy is saved). KoBo count ${r.before} to ${r.after}.`, bad: false }; C.hl = id; }
      else { await busy(() => api('/api/deletions', { method: 'POST', body: { action: op, id, text, remove } })); C.cardMsg = { id, bad: false, text: { initiate: 'Passed to Mundo for the final decision.', send_back: 'Sent back to the person who suggested it, with your reason.', reject: 'Rejected. The person who suggested it is told.', comment: 'Note added.', withdraw: 'Withdrawn.', resubmit: 'Resubmitted for review.' }[op] || '' }; C.hl = id; }
    }
    if (a === 'dlAct') dropDrafts('dcf-' + t.dataset.id, 'dtx-' + t.dataset.id); // sent: the confirm number and the note start empty again (kept when the step failed)
    if (a !== 'dlOpen' && a !== 'dlFind') await loadClean();
  } catch (e) { if (a === 'dlAct') { C.cardMsg = { id: t.dataset.id, text: e.message, bad: true }; C.hl = t.dataset.id; } else { C.msg = e.message; C.bad = true; } }
  render();
  if (C.hl && a !== 'dlOpen' && a !== 'dlFind') requestAnimationFrame(() => { const el = document.getElementById('req-' + C.hl); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
}

// ---------- Guests: view-only pages, partner logo, "Powered by" footer ----------
async function loadGuestReports() { try { S.gr = { ...(S.gr || {}), list: await api('/api/guest/reports'), err: null }; } catch (e) { S.gr = { ...(S.gr || {}), err: e.message }; } render(); }
function viewGuestReports() {
  const G = S.gr; const head = '<div class="pagehead"><div><h2>Reports</h2><p>Summaries prepared for sharing. Figures only: no names of people or of individual school results.</p></div></div>';
  if (!G || (!G.list && !G.err)) { loadGuestReports(); return head + '<div class="empty">Loading…</div>'; } if (G.err) return head + `<div class="banner bad">${esc(G.err)}</div>`;
  if (G.open && G.doc) { const d = G.doc; const cols = d.columns || []; return `${head}<button class="btn sm ghost" data-act="grBack">‹ All reports</button><div class="card" style="margin-top:10px"><h3>${esc(d.title)}</h3><div class="tbl"><table class="dt"><thead><tr>${cols.map((c) => `<th class="${c.type === 'num' || c.type === 'pct' ? 'r' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${d.rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.type === 'num' || c.type === 'pct' ? 'r num' : ''}">${esc(c.type === 'pct' && typeof r[c.k] === 'number' ? r[c.k] + '%' : r[c.k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${S.who.can_download ? '<p style="margin-top:10px"><button class="btn sm" data-act="grCsv">Download as a spreadsheet (CSV)</button></p>' : '<p class="m" style="margin-top:8px">This report is for viewing only.</p>'}</div>`; }
  return head + G.list.reports.map((r) => `<div class="card" style="margin-top:12px"><h3>${esc(r.title)}</h3><div class="sub">${esc(r.desc)}</div><button class="btn sm" data-act="grOpen" data-id="${esc(r.id)}">Open</button></div>`).join('');
}
function guestChrome() {
  const g = isGuest() ? S.who : null; document.body.classList.toggle('guestview', Boolean(g));
  let foot = document.getElementById('gfoot'); let wm = document.getElementById('gwm');
  if (!g) { if (foot) foot.remove(); if (wm) wm.remove(); document.querySelectorAll('.plogo').forEach((x) => x.remove()); return; }
  if (!foot) { foot = document.createElement('footer'); foot.id = 'gfoot'; document.body.appendChild(foot); }
  foot.innerHTML = `Powered by <b>LearnImpact Command Center</b>${g.org ? ' · Shared with ' + esc(g.org) : ''}`;
  const hdr = document.querySelector('header .brand'); let pl = document.querySelector('.plogo');
  if (g.logo && hdr) { if (!pl) { pl = document.createElement('img'); pl.className = 'plogo'; pl.alt = g.org || 'Partner'; hdr.parentNode.insertBefore(pl, hdr.nextSibling); } if (pl.getAttribute('src') !== g.logo) pl.src = g.logo; } else if (pl) pl.remove();
  if (!g.can_download) { if (!wm) { wm = document.createElement('div'); wm.id = 'gwm'; document.body.appendChild(wm); } const t = esc(g.name).replace(/'/g, ''); wm.style.backgroundImage = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><text x='20' y='110' transform='rotate(-24 160 100)' font-family='sans-serif' font-size='15' fill='%23354062' fill-opacity='0.09'>${encodeURIComponent(t)} · LearnImpact</text></svg>")`; } else if (wm) wm.remove();
}
// ---------- Talking: direct messages, questions to HQ, HQ-only notes ----------
const hqWrite = () => S.who && S.who.role === 'hq' && hqLevel() !== 'viewer';
const notGiven = (k) => Boolean(S.who && Array.isArray(S.who.hide) && S.who.hide.includes(k)); // parts an Advisor is not given
const ageDays = (iso) => Math.floor((Date.now() - Date.parse(iso)) / 864e5);
async function loadTalk() {
  if (!S.who || S.viewAs || isGuest()) return; let changed = false;
  try {
    if (S.who.role !== 'hq') { const d = await api('/api/dm/inbox'); if (JSON.stringify(d) !== JSON.stringify(S.dm)) { S.dm = d; changed = true; } }
    else if (!notGiven('notes')) { const n = await api('/api/hqnotes'); if (JSON.stringify([n.counts, n.mentions]) !== JSON.stringify([S.notesIdx && S.notesIdx.counts, S.notesIdx && S.notesIdx.mentions])) { S.notesIdx = n; changed = true; } }
    if (!notGiven('questions')) { const c = await api('/api/ask/counts'); if (JSON.stringify(c) !== JSON.stringify(S.askC)) { S.askC = c; changed = true; } }
  } catch { /* the pages work without it */ }
  if (changed && !document.activeElement?.closest?.('#app textarea, #drawer textarea')) render();
}
// ---- inbox ----
function dmInboxCard() {
  const D = S.dm; if (!D || !D.items.length || !S.who || S.who.role === 'hq') return '';
  return `<div class="card" style="margin-top:12px;border-left:4px solid var(--gold)"><h3>Messages for you</h3>${D.items.slice(0, 8).map((m) => `<div class="flag"><i class="st ${m.read ? 'good' : 'warn'}"></i><div style="flex:1"><b>${esc(m.from)}</b> <span class="m">${esc(fmtAt(m.at))}</span><span style="color:var(--ink);font-size:14px">${esc(m.text)}</span>${m.read ? '' : `<button class="btn sm" data-act="dmAck" data-id="${m.id}" style="margin-top:6px">Got it</button>`}</div></div>`).join('')}</div>`;
}
function dmBanner() {
  const D = S.dm; if (!D || !D.unread || S.tab === 'news' || S.viewAs || !S.who || S.who.role === 'hq') return '';
  const m = D.items.find((x) => !x.read); return `<div class="banner" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span style="flex:1;min-width:200px"><b>${D.unread} new message${D.unread > 1 ? 's' : ''}</b> · ${esc(m ? m.from + ': ' + m.text.slice(0, 70) + (m.text.length > 70 ? '…' : '') : '')}</span><button class="btn sm" data-tab="news">Read</button></div>`;
}
// ---- drawer extras: message box and HQ notes ----
function extrasHtml(kind, id) {
  const w = S.who; if (!w || S.viewAs || isGuest() || !['person', 'school', 'region'].includes(kind)) return '';
  const canMsg = w.role === 'hq' ? hqLevel() !== 'viewer' : ['rc', 'arc'].includes(w.role) && !viewingOther(); let out = '';
  if (canMsg) {
    const what = kind === 'person' ? 'this person' : kind === 'school' ? 'the team at this school' : 'this region';
    out += `<div class="card dx" style="margin-top:12px"><h3>Send a message</h3><div class="sub">A short note to ${what}. They get a phone alert and see it under News, and you can see who has read it.</div><textarea id="dmText" maxlength="280" rows="2" placeholder="Write the message (up to 280 characters)" style="width:100%"></textarea>${kind === 'region' ? '<label class="m">To <select id="dmRoles"><option value="">Everyone in the region</option><option value="volunteer">Volunteers</option><option value="rc,arc">Coordinators (RC and ARC)</option></select></label>' : ''}<div style="margin-top:6px"><button class="btn sm" data-act="dmSend" data-kind="${kind}" data-id="${esc(id)}">Send</button> <span id="dmMsg" class="m"></span></div><div id="dmSent"></div></div>`;
  }
  if (w.role === 'hq') out += `<div class="card dx" style="margin-top:12px" data-notes="${esc(kind + ':' + id)}"><h3>HQ notes</h3><div class="empty">Loading…</div></div>`;
  return out;
}
async function hydrateDrawer(kind, id) {
  if (kind === 'school' && pgSchoolOk()) pgSchoolLoad(id);
  if (kind === 'person' && S.who && (S.who.role === 'hq' || ['rc', 'arc'].includes(S.who.role))) {
    const st = [...((S.ov && S.ov.staff) || []), ...((S.ov && S.ov.mine && S.ov.mine.staff) || [])].find((x) => x.name === id); if (!st) return;
    try { const d = await api('/api/dm/sent?person=' + st.id); const el = document.getElementById('dmSent'); if (el) el.innerHTML = d.items.length ? '<h4 style="margin:10px 0 4px">Recent messages to this person</h4>' + d.items.slice(0, 5).map((m) => `<div class="m"><b>${esc(fmtAt(m.at))}</b> · ${esc(m.text)} <span class="pill ${m.unread_names.length ? 'warn' : 'good'}">${m.unread_names.length ? 'not read' : 'read'}</span></div>`).join('') : ''; } catch { /* optional */ }
  }
}
// ---- HQ notes ----
S.notes ||= {};
function notesHtml(target) {
  const N = S.notes[target]; if (!N) return '<div class="empty">Loading…</div>';
  const list = N.notes.map((n) => `<div class="flag"><i class="st ${n.pinned ? 'warn' : 'good'}"></i><div style="flex:1"><b>${esc(n.by)}</b> <span class="m">${esc(fmtAt(n.at))}${n.pinned ? ' · pinned' : ''}${(n.mentions || []).length ? ' · tagged ' + n.mentions.map((m) => esc((N.people.find((p) => p.id === m) || {}).name || '')).join(', ') : ''}</span><div style="color:var(--ink);font-size:14px;white-space:pre-wrap">${esc(n.text)}</div>${N.can_write ? `<button class="btn sm ghost" data-act="ntAct" data-op="pin" data-id="${n.id}">${n.pinned ? 'Unpin' : 'Pin'}</button> <button class="btn sm ghost" data-act="ntAct" data-op="delete" data-id="${n.id}">Delete</button>` : ''}</div></div>`).join('');
  const me = String(S.who.id);
  const form = N.can_write ? `<div class="ntform" style="margin-top:8px"><textarea class="ntText" rows="2" maxlength="800" placeholder="A private note for HQ (field staff never see it)" style="width:100%"></textarea><div class="m" style="margin:4px 0">Tag a colleague: ${N.people.filter((p) => p.id !== me).map((p) => `<label style="margin-right:10px"><input type="checkbox" class="ntM" value="${esc(p.id)}"> ${esc(p.name.split(' ')[0])}</label>`).join('')}</div><button class="btn sm" data-act="ntAdd" data-target="${esc(target)}">Add note</button></div>` : '';
  return (list || '<div class="m">No notes yet.</div>') + form;
}
async function loadNotes(target) { if (notGiven('notes')) return; try { S.notes[target] = await api('/api/hqnotes?target=' + encodeURIComponent(target)); } catch { S.notes[target] = { notes: [], people: [], can_write: false }; } paintNotes(target); }
function paintNotes(target) { document.querySelectorAll('[data-notes]').forEach((el) => { if (el.dataset.notes !== target) return; const h = el.querySelector(':scope > h3'); el.innerHTML = (h ? h.outerHTML : '') + notesHtml(target); }); }
function hydrateNotes() { if (((S.who && S.who.hide) || []).includes('notes')) return; document.querySelectorAll('[data-notes]').forEach((el) => { const t = el.dataset.notes; if (S.notes[t]) { if (!el.querySelector('.ntform, .flag, .m')) paintNotes(t); } else if (!el.dataset.loading) { el.dataset.loading = '1'; loadNotes(t); } }); }
const noteBtn = (target) => { if (notGiven('notes')) return ''; const n = (S.notesIdx && S.notesIdx.counts && S.notesIdx.counts[target]) || 0; return `<details class="fd" data-nd="${esc(target)}"><summary>HQ notes${n ? ' (' + n + ')' : ''}</summary><div data-notes="${esc(target)}"><div class="empty">Loading…</div></div></details>`; };
document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.nd && d.open) { const t = d.dataset.nd; const el = d.querySelector('[data-notes]'); if (S.notes[t]) paintNotes(t); else loadNotes(t); void el; } }, true);
// ---- questions ----
async function loadAsk() { try { S.ask = await api('/api/ask'); S.askC = S.ask.counts; S.askErr = null; } catch (e) { S.askErr = e.message; } render(); }
const ASK_ST = { open: ['waiting', 'warn'], escalated: ['with HQ', 'warn'], answered: ['answered', 'good'], closed: ['closed', 'mute'] };
function askCard(q, mode) {
  const st = ASK_ST[q.status] || ['', 'mute']; const old = ageDays(q.at); const w = S.ask || {}; const open = q.status === 'open' || q.status === 'escalated';
  const handler = (S.who.role === 'hq' ? hqWrite() : ['rc', 'arc'].includes(S.who.role) && q.owner === 'rc' && mode === 'team');
  const ev = q.events.slice(1).map((e) => `<div class="m"><b>${esc(e.by)}</b> · ${esc(fmtAt(e.at))} · ${e.kind === 'answered' ? 'answered' : e.kind === 'escalated' ? 'sent to HQ' : e.kind === 'closed' ? 'closed' : 'follow-up'}<div style="color:var(--ink);font-size:14px">${esc(e.text)}</div></div>`).join('');
  const own = mode === 'mine';
  return `<div class="card" style="margin-top:12px;${q.urgent && open ? 'border-left:4px solid var(--bad)' : ''}"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="pill ${st[1]}">${st[0]}</span>${q.urgent ? '<span class="pill bad">urgent</span>' : ''}<span class="m">${esc((w.cats || {})[q.cat] || '')}${q.school ? ' · ' + lk('school', q.school, schoolNameOf(q.school)) : ''}</span><span class="m" style="margin-left:auto">${old ? old + ' d ago' : 'today'}${open && old >= 2 ? ' · waiting' : ''}</span></div>${own ? '' : `<div style="margin-top:4px"><b>${lk('person', q.by.name, q.by.name)}</b> <span class="m">${esc(q.by.position || q.by.role)} · ${esc(title(q.by.region || ''))}</span></div>`}<div style="margin:6px 0;white-space:pre-wrap">${esc(q.text)}</div>${ev}
  ${handler && open ? `<textarea id="aq-${q.id}" rows="2" maxlength="800" placeholder="Write the answer" style="width:100%;margin-top:6px"></textarea><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn sm" data-act="askAct" data-op="answer" data-id="${q.id}">Answer</button>${S.who.role !== 'hq' && q.owner === 'rc' ? `<button class="btn sm sec" data-act="askAct" data-op="escalate" data-id="${q.id}">Send to HQ</button>` : ''}<button class="btn sm ghost" data-act="askAct" data-op="close" data-id="${q.id}">Close</button></div>` : ''}
  ${own && q.status === 'answered' ? `<div class="banner" style="margin-top:6px"><b>Answer:</b> ${esc(q.answer.text)}<div class="m">${esc(q.answer.by)} · ${esc(fmtAt(q.answer.at))}</div></div><textarea id="aq-${q.id}" rows="2" maxlength="800" placeholder="Still stuck? Write a follow-up" style="width:100%;margin-top:6px"></textarea><div style="display:flex;gap:6px;margin-top:6px"><button class="btn sm sec" data-act="askAct" data-op="followup" data-id="${q.id}">Ask again</button><button class="btn sm" data-act="askAct" data-op="close" data-id="${q.id}">That solved it</button></div>` : ''}
  ${own && open ? `<div class="m" style="margin-top:6px">${q.owner === 'rc' ? 'Your coordinator will answer.' : 'HQ will answer.'}</div>` : ''}</div>`;
}
function viewAsk() {
  const A = S.ask; const head = `<div class="pagehead"><div><h2>${S.who.role === 'volunteer' ? 'Ask a question' : 'Questions'}</h2><p>${S.who.role === 'volunteer' ? 'Stuck or unsure? Ask here. Your coordinator answers first and sends it to HQ if needed. You are told when there is an answer.' : 'Ask HQ a question, and answer the questions your team asks. Anything you cannot answer you can send up to HQ.'}</p></div></div>`;
  if (S.askErr) return head + `<div class="banner bad">${esc(S.askErr)}</div>`; if (!A) return head + '<div class="empty">Loading…</div>';
  const schools = ((S.ov && S.ov.mine && S.ov.mine.schools) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const form = `<div class="card"><h3>New question</h3><div class="mf"><label>About<select id="aqCat">${Object.entries(A.cats).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select></label>${schools.length ? `<label>School (if it is about one)<select id="aqSchool"><option value="">No particular school</option>${schools.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>` : ''}</div><textarea id="aqText" rows="3" maxlength="600" placeholder="Write your question in a sentence or two" style="width:100%"></textarea><label class="cb"><input type="checkbox" id="aqUrgent"> This is urgent (it blocks my work today)</label><p><button class="btn" data-act="askSend">Send</button> <span class="m">${esc(S.askMsg || '')}</span></p></div>`;
  const team = A.others.length ? `<h3 style="margin:16px 0 0">From my team (${A.others.filter((q) => q.status === 'open' || q.status === 'escalated').length} waiting)</h3>${A.others.map((q) => askCard(q, 'team')).join('')}` : '';
  return head + form + (A.mine.length ? `<h3 style="margin:16px 0 0">My questions</h3>${A.mine.map((q) => askCard(q, 'mine')).join('')}` : '') + team;
}
function viewQuestions() {
  const A = S.ask; const head = `<div class="pagehead"><div><h2>Questions</h2><p>Questions from the field. Volunteers ask their coordinator first; what reaches you was sent up or asked by a coordinator. Answer here and the person gets an alert.</p></div></div>`;
  if (S.askErr) return head + `<div class="banner bad">${esc(S.askErr)}</div>`; if (!A) return head + '<div class="empty">Loading…</div>';
  const f = S.qaF || 'todo'; const open = (q) => q.status === 'open' || q.status === 'escalated';
  const list = A.others.filter((q) => f === 'all' ? true : f === 'todo' ? open(q) && (q.owner === 'hq' || q.status === 'escalated') : f === 'team' ? open(q) && q.owner === 'rc' : q.status === f).sort((a, b) => (Number(b.urgent) - Number(a.urgent)) || (a.at < b.at ? -1 : 1));
  const cnt = (fn) => A.others.filter(fn).length; const fb = (k, t, n) => `<button class="btn sm ${f === k ? '' : 'sec'}" data-act="qaF" data-v="${k}">${t}${n != null ? ' (' + n + ')' : ''}</button>`;
  return head + `<div class="sel" style="margin:6px 0 10px;flex-wrap:wrap">${fb('todo', 'For HQ', cnt((q) => open(q) && (q.owner === 'hq' || q.status === 'escalated')))}${fb('team', 'With coordinators', cnt((q) => open(q) && q.owner === 'rc'))}${fb('answered', 'Answered', cnt((q) => q.status === 'answered'))}${fb('closed', 'Closed', cnt((q) => q.status === 'closed'))}${fb('all', 'All', A.others.length)}</div>` + (list.map((q) => askCard(q, 'team')).join('') || '<div class="empty">Nothing here.</div>');
}
// ---- HQ: direct messages sent ----
function dmSentCard() {
  if (!S.dmSent) { api('/api/dm/sent').then((r) => { S.dmSent = r; render(); }).catch(() => { S.dmSent = { items: [] }; }); return '<div class="card" style="margin-top:14px"><h3>Direct messages</h3><div class="empty">Loading…</div></div>'; }
  const it = S.dmSent.items; return `<div class="card" style="margin-top:14px"><h3>Direct messages</h3><div class="sub">Short messages sent to a person, team or school from their detail views. Open a person, school or region and use "Send a message".</div>${it.length ? it.slice(0, 15).map((m) => `<div class="flag"><i class="st ${m.unread_names.length ? 'warn' : 'good'}"></i><div style="flex:1"><b>${esc(m.by)}</b> to ${esc(m.label)} <span class="m">${esc(fmtAt(m.at))} · read ${m.read} of ${m.n} · ${m.alerts} phone alert${m.alerts === 1 ? '' : 's'}</span><div style="font-size:14px">${esc(m.text)}</div>${m.unread_names.length ? `<div class="m">Not read yet: ${m.unread_names.map(esc).join(', ')}</div>` : ''}</div></div>`).join('') : '<div class="empty">No messages sent yet.</div>'}</div>`;
}
// ---------- Usage and analytics (HQ only) ----------
async function loadUsage() { try { S.us = await api('/api/usage/report'); S.usErr = null; } catch (e) { S.usErr = e.message; } render(); }
// ---------- Usage Explorer: filter, compare, drill down, message ----------
S.ux ||= { preset: '14', from: '', to: '', role: '', region: '', partner: '', tab: '', dev: '', q: '', sort: ['views', -1], sel: new Set(), open: null, ctl: false, status: '', data: null, key: '', busy: false };
const uxQuery = () => { const u = S.ux; const t = S.ov?.today || new Date().toISOString().slice(0, 10); const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); let from = u.from, to = u.to || t;
  if (u.preset === 'today') from = to = t; else if (u.preset === '7') from = add(t, -6); else if (u.preset === '14') from = add(t, -13); else if (u.preset === '30') from = add(t, -29); else if (u.preset === 'field') from = '2026-10-19'; else if (u.preset === 'all') from = add(t, -89);
  const q = new URLSearchParams({ from: from || add(t, -13), to: u.preset === 'custom' ? u.to || t : t }); for (const k of ['role', 'region', 'partner', 'tab', 'dev', 'q']) if (u[k]) q.set(k, u[k]); return q.toString(); };
async function uxLoad() { const key = uxQuery(); if (S.ux.key === key && (S.ux.data || S.ux.busy)) return; S.ux.key = key; S.ux.busy = true; try { S.ux.data = await api('/api/usage/explore?' + key); S.ux.err = null; } catch (e) { S.ux.err = e.message; } S.ux.busy = false; if (S.tab === 'usage') render(); }
const uxDelta = (a, b, inv) => { if (b == null || a == null) return ''; if (!b && !a) return '<span class="m">no change</span>'; if (!b) return '<span class="m">new</span>'; const d = Math.round((100 * (a - b)) / b); if (!d) return '<span class="m">same as before</span>'; const good = inv ? d < 0 : d > 0; return `<span class="pill ${good ? 'good' : 'warn'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}%</span> <span class="m">vs previous</span>`; };
const TAB_NAME = { cover: 'Coverage', qa: 'QA visits', together: 'All teams', today: 'Bridge', day: 'My day', work: 'My work', queries: 'My queries', stats: 'My stats', news: 'News', pilot: 'Pilot day', plan: 'Plan', allq: 'Queries', phones: 'Phones', reports: 'Reports', narr: 'School reports', clean: 'Data cleaning', explore: 'Data explorer', compare: 'Compare', region: 'Region', regions: 'Regions', hq: 'HQ', people: 'People', usage: 'Usage', questions: 'Questions', ask: 'Ask', messages: 'Write', admin: 'Admin', help: 'Help', practice: 'Practice', payments: 'Payments', pupils: 'Pupil records', team: 'My team', patterns: 'Team patterns', map: 'Visit map' };
function uxChart(D) {
  const days = D.days, n = days.length; const W = 760, H = 230, mg = { l: 38, r: 38, t: 14, b: 26 }, iw = W - mg.l - mg.r, ih = H - mg.t - mg.b; const mv = Math.max(5, ...days.map((d) => d.views)), mu = Math.max(3, ...days.map((d) => d.users));
  const bw = Math.max(3, iw / n - 3), X = (i) => mg.l + (i + 0.5) * (iw / n), Yv = (v) => mg.t + ih - (v / mv) * ih, Yu = (v) => mg.t + ih - (v / mu) * ih;
  const bars = days.map((d, i) => `<g><title>${esc(dayName(d.date))}: ${d.views} page views, ${d.users} people, ${d.sessions} visits, ${d.minutes} min${d.approx ? ' (earlier days come from saved actions)' : ''}</title><rect x="${X(i) - bw / 2}" y="${Yv(d.views)}" width="${bw}" height="${Math.max(0, mg.t + ih - Yv(d.views))}" rx="2" fill="var(--teal)" opacity="${d.approx ? 0.4 : 0.85}"/></g>`).join('');
  const line = days.map((d, i) => `${X(i)},${Yu(d.users)}`).join(' '); const pts = days.map((d, i) => `<circle cx="${X(i)}" cy="${Yu(d.users)}" r="3" fill="var(--ink)" stroke="var(--surface)" stroke-width="1.5"><title>${esc(dayName(d.date))}: ${d.users} people</title></circle>`).join('');
  const step = Math.ceil(n / 8); const xl = days.map((d, i) => (i % step === 0 || i === n - 1 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="10.5">${esc(shortDate(d.date))}</text>` : '')).join('');
  const gl = [0, 0.5, 1].map((f) => `<line x1="${mg.l}" x2="${W - mg.r}" y1="${mg.t + ih - f * ih}" y2="${mg.t + ih - f * ih}" stroke="var(--line)"/><text x="${mg.l - 5}" y="${mg.t + ih - f * ih + 4}" text-anchor="end" font-size="10.5">${Math.round(mv * f)}</text><text x="${W - mg.r + 5}" y="${mg.t + ih - f * ih + 4}" font-size="10.5">${Math.round(mu * f)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Page views per day (bars) and people active per day (line)">${gl}${bars}<polyline points="${line}" fill="none" stroke="var(--ink)" stroke-width="2"/>${pts}${xl}</svg><div class="legend"><span><i style="background:var(--teal)"></i>Page views (left scale)</span><span><i style="background:var(--ink)"></i>People active (right scale)</span></div>`;
}
function uxHeat(D) {
  const mx = Math.max(1, ...D.heat.flat()); const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']; if (!D.heat.flat().some((x) => x)) return `<div class="empty">${S.ux.data && S.ux.data.detail_since ? 'Hours are not split by page, so this is empty while a page filter is on.' : 'Hour detail starts building from the first visit counted after this update; it fills in over the next days.'}</div>`;
  const hrs = [...Array(24).keys()].slice(5, 23);
  return `<div class="heat"><div class="hr"><span></span>${hrs.map((h) => `<b>${h % 3 === 0 ? h : ''}</b>`).join('')}</div>${D.heat.map((row, d) => `<div class="hr"><span>${names[d]}</span>${hrs.map((h) => { const v = row[h]; return `<i title="${names[d]} ${String(h).padStart(2, '0')}:00 EAT: ${v} views" style="background:color-mix(in srgb,var(--teal) ${v ? Math.max(12, Math.round((100 * v) / mx)) : 0}%,var(--surface2))"></i>`; }).join('')}</div>`).join('')}</div><div class="m">East Africa Time. Darker means more page views.</div>`;
}
function viewUsageExplorer() {
  const u = S.ux; uxLoad(); const D = u.data;
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(label)}</option>`;
  const regs = (S.cfg.regions || []).filter((r) => r !== 'DODOMA');
  const sum = [{ today: 'Today', 7: '7 days', 14: '14 days', 30: '30 days', field: 'Field to date', all: '90 days', custom: 'Dates' }[u.preset], u.role && ({ rc: 'RCs', arc: 'ARCs', volunteer: 'Volunteers', hq: 'HQ' }[u.role]), u.region && title(u.region), u.partner, u.tab && (TAB_NAME[u.tab] || u.tab), u.dev && ({ m: 'phones', d: 'computers' }[u.dev]), u.q && '“' + u.q + '”'].filter(Boolean).join(' · ');
  const ctl = `<div class="ctl2 ${u.ctl ? 'open' : ''}"><button class="btn sm ctltog" data-act="uxCtl" aria-expanded="${u.ctl}">${u.ctl ? 'Hide filters ▴' : 'Filters ▾'} <span class="m">${esc(sum)}</span></button><div class="ctlbody">
   <label>Period <select id="uxPre">${[['today', 'Today'], ['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days'], ['field', 'Field to date'], ['all', 'Last 90 days'], ['custom', 'Choose dates']].map(([v, l]) => opt(v, l, u.preset)).join('')}</select></label>
   ${u.preset === 'custom' ? `<label>From <input type="date" id="uxFrom" value="${esc(u.from)}"></label><label>To <input type="date" id="uxTo" value="${esc(u.to)}"></label>` : ''}
   <label>Who <select id="uxRole">${[['', 'Everyone'], ['rc', 'RCs'], ['arc', 'ARCs'], ['volunteer', 'Volunteers'], ['hq', 'HQ']].map(([v, l]) => opt(v, l, u.role)).join('')}</select></label>
   <label>Region <select id="uxReg"><option value="">All regions</option>${regs.map((r) => opt(r, title(r), u.region)).join('')}</select></label>
   <label>Partner <select id="uxPar"><option value="">All partners</option>${Object.keys(S.cfg.partners || {}).map((x) => opt(x, x, u.partner)).join('')}</select></label>
   <label>Page <select id="uxTab"><option value="">All pages</option>${Object.entries(TAB_NAME).map(([k, l]) => opt(k, l, u.tab)).join('')}</select></label>
   <label>Device <select id="uxDev">${[['', 'All devices'], ['m', 'Phones'], ['d', 'Computers']].map(([v, l]) => opt(v, l, u.dev)).join('')}</select></label>
   <label>Name <input id="uxQ" value="${esc(u.q)}" placeholder="Search a name" style="min-width:120px"></label>
   <button class="btn sm ghost" data-act="uxReset">Reset</button></div></div>`;
  if (u.err) return `${ctl}<div class="banner bad">${esc(u.err)}</div>`; if (!D) return `${ctl}<div class="empty">Loading…</div>`;
  const T = D.totals, P = D.prev_totals; const minutesAvg = T.people ? Math.round(T.minutes / T.people) : 0;
  const kpis = `<div class="grid kpis"><div class="kpi bvk"><span class="l">Page views</span><span class="v num">${fmt(T.views)}</span><span class="t">${uxDelta(T.views, P.views)}</span></div><div class="kpi bvk"><span class="l">People active</span><span class="v num">${T.people}<small> of ${D.funnel[0][1]}</small></span><span class="t">${uxDelta(T.people, P.people)}</span></div><div class="kpi bvk"><span class="l">Visits</span><span class="v num">${fmt(T.sessions)}</span><span class="t">${uxDelta(T.sessions, P.sessions)}</span></div><div class="kpi bvk"><span class="l">Time in the app</span><span class="v num">${fmt(T.minutes)}<small> min</small></span><span class="t">about ${minutesAvg} min each</span></div><div class="kpi bvk"><span class="l">On phones</span><span class="v num">${T.mobile == null ? '–' : T.mobile + '%'}</span><span class="t">of page views</span></div></div>`;
  const noteDays = D.days.some((d) => d.approx) ? `<div class="m">Lighter bars are days before page counting started (${esc(D.live_since)}); they come from saved actions, so they show fewer pages and no hours.</div>` : '';
  const mxT = Math.max(1, ...D.tabs.map((t) => t.views)); const tabsH = D.tabs.length ? D.tabs.slice(0, 12).map((t) => `<div class="f2 f3"><button class="linkish" data-act="uxPick" data-k="tab" data-v="${esc(t.tab)}" title="Show only this page">${esc(TAB_NAME[t.tab] || t.tab)}</button><div class="bvbar"><i style="width:${(100 * t.views) / mxT}%"></i></div><b class="num" title="${t.users} people">${t.views}</b></div>`).join('') : `<div class="empty">${D.detail_since ? 'No page views in this period.' : 'Page-by-page detail starts building from the first visit counted after this update. Until then see the Overview tab for all-time page totals.'}</div>`;
  const fm = Math.max(1, D.funnel[0][1]); const funnel = D.funnel.map(([n, v], i) => `<div class="f2"><span>${n}</span><div class="bvbar"><i style="width:${Math.max(2, (100 * v) / fm)}%"></i></div><b class="num">${v}${i ? ` <span class="m">${Math.round((100 * v) / fm)}%</span>` : ''}</b></div>`).join('');
  const grp = (G, key, lab) => `<div class="tbl"><table class="nostack"><thead><tr><th>${lab}</th><th class="r">People</th><th class="r">Active</th><th class="r">Views</th></tr></thead><tbody>${G.map((g) => `<tr class="click" data-act="uxPick" data-k="${key}" data-v="${esc(g.name === '–' ? '' : g.name)}"><td><b>${esc(key === 'region' ? title(g.name) : g.name)}</b></td><td class="r num">${g.people}</td><td class="r num">${g.active}${g.people ? ` <span class="m">${Math.round((100 * g.active) / g.people)}%</span>` : ''}</td><td class="r num">${g.views}</td></tr>`).join('')}</tbody></table></div>`;
  const [sk, sd] = u.sort; const rows = D.people.slice().sort((a, b) => (typeof a[sk] === 'string' || typeof b[sk] === 'string' ? String(a[sk] ?? '').localeCompare(String(b[sk] ?? '')) * sd * -1 : ((a[sk] ?? -1) - (b[sk] ?? -1)) * sd));
  const th = (k, l, c = '') => `<th class="${c}" style="cursor:pointer" data-act="uxSort" data-k="${k}">${l}${sk === k ? (sd > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const stl = { never: ['bad', 'never opened'], quiet: ['warn', 'quiet'], rising: ['good', 'rising'], falling: ['warn', 'falling'], steady: ['good', 'steady'] };
  const sel = u.sel; const selectable = rows.filter((r) => r.messageable);
  const tbl = `<div class="tbl"><table><thead><tr>${th('name', 'Person')}${th('region', 'Region')}${th('views', 'Views', 'r')}${th('days', 'Days', 'r')}${th('minutes', 'Minutes', 'r')}${th('ago', 'Last seen', 'r')}<th>Top page</th>${th('status', 'Trend')}<th>Alerts</th><th class="c"><input type="checkbox" data-act="uxAll" aria-label="Select everyone shown" ${selectable.length && selectable.every((r) => sel.has(r.key)) ? 'checked' : ''}></th></tr></thead><tbody>${rows.map((r) => `<tr class="${u.open === r.key ? 'on' : ''}"><td><a href="#" data-open="person:${esc(r.name)}"><b>${esc(r.name)}</b></a><div class="m">${esc(r.position)}${r.partner ? ' · ' + esc(r.partner) : ''}</div></td><td>${esc(title(r.region) || '–')}</td><td class="r num">${r.views}${r.prev_views ? ` <span class="m">(${r.prev_views})</span>` : ''}</td><td class="r num">${r.days}</td><td class="r num">${r.minutes}</td><td class="r num">${r.ago == null ? 'never' : r.ago === 0 ? 'today' : r.ago + ' d ago'}</td><td>${r.top_tab ? esc(TAB_NAME[r.top_tab] || r.top_tab) : '–'}</td><td><span class="pill ${stl[r.status][0]}">${stl[r.status][1]}</span></td><td>${r.alerts ? '✓ on' : '<span class="m">off</span>'}</td><td class="c">${r.messageable ? `<input type="checkbox" data-uxsel="${esc(r.key)}" aria-label="Select ${esc(r.name)}" ${sel.has(r.key) ? 'checked' : ''}>` : ''}</td></tr>`).join('')}</tbody></table></div><div class="m">Bracketed numbers are the previous period of the same length. “Quiet” means no views in this period; “never opened” means no use since counting began.</div>`;
  const nsel = [...sel].filter((k) => rows.some((r) => r.key === k)).length;
  const msg = `<div class="uxmsg ${nsel ? 'on' : ''}"><b>${nsel ? nsel + ' selected' : 'Select people in the table to message them'}</b>${nsel ? `<textarea id="uxText" maxlength="280" rows="2" placeholder="Write the message (up to 280 characters)" style="width:100%"></textarea><div class="acts"><button class="btn sm" data-act="uxSend">Send to ${nsel}</button><button class="btn sm sec" data-act="uxClear">Clear</button><button class="btn sm ghost" data-act="uxQuiet">Select the quiet ones</button> <span class="m" id="uxMsg"></span></div>` : `<div class="acts"><button class="btn sm sec" data-act="uxQuiet">Select the quiet and never-opened</button></div>`}</div>`;
  return `${ctl}${u.busy ? '<div class="m">Updating…</div>' : ''}${kpis}
  <div class="card" id="ux-days"><h3>Activity by day</h3>${uxChart(D)}${noteDays}</div>
  <div class="grid two"><div class="card" id="ux-heat"><h3>When people open it</h3>${uxHeat(D)}</div><div class="card" id="ux-pages"><h3>Pages used</h3><div class="sub">Tap a page to filter to it.</div>${tabsH}</div></div>
  <div class="grid two"><div class="card" id="ux-funnel"><h3>From roster to regular use</h3>${funnel}</div><div class="card" id="ux-groups"><h3>By region and partner</h3><div class="sub">Tap a row to filter.</div>${grp(D.by_partner, 'partner', 'Partner')}<div style="height:8px"></div>${grp(D.by_region, 'region', 'Region')}</div></div>
  <div class="card" id="ux-people"><h3>People (${rows.length})</h3>${msg}${tbl}<div class="acts" style="margin-top:8px"><button class="btn sm sec" data-act="uxCsv">Download as CSV</button></div></div>`;
}
function uxAction(a, t) {
  const u = S.ux;
  if (a === 'uxCtl') { u.ctl = !u.ctl; render(); }
  else if (a === 'uxReset') { Object.assign(u, { preset: '14', from: '', to: '', role: '', region: '', partner: '', tab: '', dev: '', q: '' }); render(); }
  else if (a === 'uxPick') { u[t.dataset.k] = t.dataset.v; render(); }
  else if (a === 'uxSort') { const k = t.dataset.k; u.sort = u.sort[0] === k ? [k, -u.sort[1]] : [k, ['name', 'region'].includes(k) ? 1 : -1]; render(); }
  else if (a === 'uxAll') { const rows = (u.data?.people || []).filter((r) => r.messageable); if (t.checked) rows.forEach((r) => u.sel.add(r.key)); else rows.forEach((r) => u.sel.delete(r.key)); render(); }
  else if (a === 'uxClear') { u.sel.clear(); render(); }
  else if (a === 'uxQuiet') { (u.data?.people || []).filter((r) => r.messageable && (r.status === 'quiet' || r.status === 'never')).forEach((r) => u.sel.add(r.key)); render(); }
  else if (a === 'uxCsv') { const rows = u.data?.people || []; const csv = ['Name,Position,Region,Partner,Views,Previous views,Days active,Visits,Minutes,Last seen days ago,Top page,Trend,Alerts on'].concat(rows.map((r) => [r.name, r.position, r.region, r.partner, r.views, r.prev_views, r.days, r.sessions, r.minutes, r.ago ?? '', r.top_tab || '', r.status, r.alerts ? 'yes' : 'no'].map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(','))).join('\n'); const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a2.download = `usage-${u.data.range.from}_to_${u.data.range.to}.csv`; a2.click(); }
  else if (a === 'uxSend') { const text = ($('#uxText') || {}).value || ''; const ids = [...u.sel].filter((k) => /^\d+$/.test(k)).map(Number); const m = $('#uxMsg'); if (!text.trim()) { if (m) m.textContent = 'Write the message first.'; return; } if (!confirm(`Send this message to ${ids.length} people? They will get a phone alert.`)) return; api('/api/dm', { method: 'POST', body: { text, to: { kind: 'people', ids } } }).then((r) => { u.sel.clear(); S.uxDone = `Sent to ${r.recipients} people (${r.alerts} phone alerts).`; render(); toast(S.uxDone); }).catch((e) => { if (m) m.textContent = e.message; }); }
}
function uxChange(e) {
  const u = S.ux, id = e.target.id; const map = { uxPre: 'preset', uxRole: 'role', uxReg: 'region', uxPar: 'partner', uxTab: 'tab', uxDev: 'dev', uxFrom: 'from', uxTo: 'to' };
  if (map[id]) { u[map[id]] = e.target.value; render(); return true; }
  if (e.target.dataset && e.target.dataset.uxsel) { e.target.checked ? u.sel.add(e.target.dataset.uxsel) : u.sel.delete(e.target.dataset.uxsel); render(); return true; }
  if (id === 'uxQ') { u.q = e.target.value; render(); return true; }
  return false;
}
function viewUsage() {
  const head = '<div class="pagehead"><div><h2>Usage & analytics</h2><p>How the Command Center is used: who opens it, which pages, when, on what device, and who has phone alerts on. This stays inside the system and only HQ sees it.</p></div></div>';
  const modeBar = `<div class="seg" style="margin:0 0 10px">${[['overview', 'Overview'], ['explorer', 'Explorer']].map(([k, n]) => `<button aria-pressed="${(S.usMode || 'overview') === k}" data-act="usMode" data-k="${k}">${n}</button>`).join('')}</div>`;
  if (S.usMode === 'explorer') return head + modeBar + viewUsageExplorer();
  if (S.usErr) return head + modeBar + `<div class="banner bad">${esc(S.usErr)}</div>`; const U = S.us; if (!U) return head + modeBar + '<div class="empty">Loading…</div>';
  const k = U.kpis; const mx = (a) => Math.max(1, ...a);
  const bars = (vals, labels, cls = '') => { const m = mx(vals); return `<div class="ubars ${cls}">${vals.map((v, i) => `<div class="ub" title="${esc(labels[i])}: ${v}"><i style="height:${Math.round((v / m) * 100)}%"></i><span>${esc(labels[i])}</span></div>`).join('')}</div>`; };
  const trend = bars(U.days.map((d) => d.users), U.days.map((d) => d.date.slice(8))); const actHrs = bars(U.hours_actions.slice(5, 23), U.hours_actions.slice(5, 23).map((_, i) => String(i + 5)));
  const hrs = bars(U.hours.slice(5, 23), U.hours.slice(5, 23).map((_, i) => String(i + 5)));
  const tabLabel = (t) => ({ cover: 'Coverage', qa: 'QA visits', together: 'All teams', day: 'My day', work: 'My work', queries: 'My queries', allq: 'Queries', news: 'News', plan: 'Plan & calendar', region: 'Region', hq: 'HQ', today: 'Today', pilot: 'Pilot day', phones: 'Phones', reports: 'Reports', narr: 'School reports', clean: 'Data cleaning', explore: 'Data explorer', compare: 'Compare', stats: 'My stats', pupils: 'Pupil records', practice: 'Practice', help: 'Help', admin: 'Admin', usage: 'Usage', team: 'My team', people: 'People', regions: 'Regions & plans', messages: 'Messages', payments: 'Payments', progress: 'Progress', patterns: 'Team patterns', map: 'Visit map' }[t] || t);
  const topTabs = U.tabs.slice(0, 10); const tm = mx(topTabs.map((x) => x[1]));
  const tabsHtml = topTabs.map(([t, n]) => `<div class="hbar"><span>${esc(tabLabel(t))}</span><i style="width:${Math.round((n / tm) * 100)}%"></i><b>${n}</b></div>`).join('') || '<div class="empty">No page views yet. They appear as people use the app.</div>';
  const reg = U.by_region.filter((r) => r.people).map((r) => `<tr><td><b>${esc(title(r.region))}</b></td><td class="r num">${r.people}</td><td class="r num">${r.active7}</td><td class="r num">${r.never}</td><td class="r num">${r.alerts}</td></tr>`).join('');
  const ago = (r) => (!r.seen ? '<span class="pill bad">never</span>' : r.ago === 0 ? '<span class="pill good">today</span>' : `${r.ago} d ago`);
  const rows = U.rows.filter((r) => S.usF === 'quiet' ? (!r.seen || r.ago >= 3) && r.position !== 'AI assistant' : S.usF === 'hq' ? r.role === 'hq' || r.position === 'AI assistant' : true).slice(0, 400).map((r) => `<tr class="click" data-open="person:${esc(r.name)}"><td><b>${esc(r.name)}</b><div class="m">${esc(r.position)}${r.region ? ' · ' + esc(title(r.region)) : ''}</div></td><td>${ago(r)}</td><td class="r num">${r.sessions}</td><td class="r num">${r.views}${r.api ? ` <span class="m">+${r.api} calls</span>` : ''}</td><td class="r num">${r.acts}</td><td class="r num">${r.minutes}</td><td>${esc(tabLabel(r.top))}</td><td>${esc(r.device)}</td><td>${r.alerts ? chip('on', 'good') : chip('off', 'warn')}</td></tr>`).join('');
  const ins = U.insights.length ? `<div class="card" style="margin-top:12px;border-left:4px solid var(--gold)"><h3>What this suggests</h3>${U.insights.map((t) => `<div class="flag"><i class="st good"></i><div><span style="color:var(--ink);font-size:14px">${esc(t)}</span></div></div>`).join('')}</div>` : '';
  const f = S.usF || 'all'; const fb = (v, t) => `<button class="btn sm ${f === v ? '' : 'sec'}" data-act="usFilter" data-v="${v}">${t}</button>`;
  return `${head}<div class="kpis"><div class="kpi"><div class="l">Field staff who opened it today</div><div class="v num">${k.active_today}<small> of ${k.people}</small></div></div><div class="kpi"><div class="l">Opened in the last 7 days</div><div class="v num">${k.active_7d}<small> of ${k.people}</small></div></div><div class="kpi"><div class="l">No activity recorded yet</div><div class="v num">${k.never}</div></div><div class="kpi"><div class="l">Phone alerts on</div><div class="v num">${k.alerts_on}<small> of ${k.people}</small></div></div><div class="kpi"><div class="l">HQ active in 7 days</div><div class="v num">${k.hq_active_7d}<small> of ${k.hq_total}</small></div></div></div>${ins}
  <div class="pgrid"><div class="card"><h3>People opening it, last 14 days</h3>${trend}</div><div class="card"><h3>Busy hours (East Africa Time)</h3>${hrs}<div class="m">Phones: ${U.device.m} page views · computers: ${U.device.d}</div></div></div>
  <div class="card" style="margin-top:12px"><h3>When people act (saved actions since ${esc(U.actions_since)})</h3><div class="sub">Plans, replies, reviews, changes and turning alerts on. Days before ${esc(U.live_since)} in the chart above come from these actions, not page views.</div>${actHrs}</div>
  <div class="card" style="margin-top:12px"><h3>Pages people open most</h3>${tabsHtml}</div>
  <div class="card" style="margin-top:12px"><h3>By region</h3><div class="tbl"><table><thead><tr><th>Region</th><th class="r">People</th><th class="r">Opened in 7 days</th><th class="r">Never opened</th><th class="r">Alerts on</th></tr></thead><tbody>${reg}</tbody></table></div></div>
  <div class="card" style="margin-top:12px"><h3>Everyone</h3><div class="sel" style="margin:6px 0">${fb('all', 'All')}${fb('quiet', 'Not using it (3+ days or never)')}${fb('hq', 'HQ and AI assistants')}</div><div class="tbl"><table><thead><tr><th>Person</th><th>Last opened</th><th class="r">Sessions</th><th class="r">Page views</th><th class="r">Actions saved</th><th class="r">Minutes</th><th>Most used page</th><th>Device</th><th>Alerts</th></tr></thead><tbody>${rows}</tbody></table></div><div class="m" style="margin-top:6px">Counting started ${esc(U.as_of.slice(0, 10))}; earlier use is not included. AI assistants are counted by their calls to the system.</div></div>`;
}

// ---------- School narrative reports (RC and ARC write, after the visit) ----------
async function loadNarr(school) {
  const N = (S.nr ||= { lang: store.get('kf_nlang') || 'en' }); N.err = null;
  try {
    if (!N.region) N.region = S.who.role === 'hq' ? (S.cfg.regions[0] && (S.cfg.regions[0].id || S.cfg.regions[0])) : S.who.region;
    N.list = await api('/api/narratives?region=' + encodeURIComponent(N.region));
    if (school || N.open) N.doc = await api('/api/narratives/school?school=' + encodeURIComponent(school || N.open));
  } catch (e) { N.err = e.message; }
  render();
}
function viewNarr() {
  const N = S.nr; const hq = S.who.role === 'hq';
  const head = `<div class="pagehead"><div><h2>School reports</h2><p>After each school visit the RC or ARC writes a short narrative: a few guiding questions and a free space. You can write in Kiswahili or English. At the end the system compiles every school, with its numbers, into one report.</p></div></div>`;
  if (!N || (!N.list && !N.err)) return head + '<div class="empty">Loading…</div>';
  if (N.err) return head + `<div class="banner bad">${esc(N.err)}</div>`;
  const regSel = hq ? `<div class="mf"><label>Region<select id="nrRegion">${S.cfg.regions.map((r) => { const id = r.id || r; return `<option value="${esc(id)}" ${id === N.region ? 'selected' : ''}>${esc(title(r.name || id))}</option>`; }).join('')}</select></label></div>` : '';
  const L = N.list; const done = L.schools.filter((x) => x.n_done).length;
  const rows = L.schools.slice().sort((a, b) => (b.visited - a.visited) || String(b.last || '').localeCompare(String(a.last || ''))).map((x) => `<tr class="click" data-act="nrOpen" data-s="${esc(x.id)}"><td><b>${esc(x.name)}</b><div class="m">${esc(title(x.lga))}${x.last ? ' · visited ' + shortDate(x.last) : x.visited ? '' : ' · not visited yet'}</div></td><td>${x.n_done ? chip('written', 'good') : x.n_draft ? chip('draft', 'warn') : x.visited ? chip('please write', 'bad') : '<span class="m">after the visit</span>'}</td></tr>`).join('');
  const compiled = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sm" data-act="nrCompiled" data-all="">Open the compiled report for ${esc(title(N.region))}</button>${hq ? '<button class="btn sm sec" data-act="nrCompiled" data-all="1">Open the compiled report for all regions</button>' : ''}</div>`;
  return `${head}${regSel}<div class="kpis"><div class="kpi"><div class="v">${done}</div><div class="l">of ${L.schools.length} schools have a written report</div></div></div>${compiled}${N.doc ? narrEditor(N) : ''}<div class="card" style="margin-top:12px"><div class="tbl"><table><tbody>${rows}</tbody></table></div></div>`;
}
function narrEditor(N) {
  const D = N.doc; const lang = N.lang; const me = D.mine; const can = D.can_write; const ans = (me && me.answers) || {};
  const others = D.entries.filter((e) => !me || e.by_id !== me.by_id);
  const T = lang === 'sw' ? { open: 'Mengineyo (chochote ambacho hakijaulizwa hapo juu)', save: 'Hifadhi rasimu', fin: 'Maliza na uwasilishe', hint: 'Andika sentensi chache kwa kila swali. Unaweza kuandika kwa Kiswahili au Kiingereza.' } : { open: 'Anything else (whatever the questions above did not ask)', save: 'Save draft', fin: 'Mark complete', hint: 'A few sentences for each question is enough. Write in Kiswahili or English, whichever is easier.' };
  const qs = D.questions.map((q) => `<div class="f"><label>${esc(q[lang])}<textarea data-nq="${q.k}" rows="3">${esc(ans[q.k] || '')}</textarea></label></div>`).join('');
  const oth = others.map((e) => `<details class="fd"><summary>${esc(e.by)} (${esc(e.role)}) · ${e.done ? 'complete' : 'draft'} · ${e.lang === 'sw' ? 'Kiswahili' : 'English'}</summary>${D.questions.filter((q) => e.answers[q.k]).map((q) => `<p><b>${esc(q[e.lang === 'sw' ? 'sw' : 'en'])}</b><br>${esc(e.answers[q.k])}</p>`).join('')}${e.open ? `<p>${esc(e.open)}</p>` : ''}</details>`).join('');
  return `<div class="card" style="margin-top:12px;border-left:4px solid var(--gold)"><h3 style="display:flex;justify-content:space-between;gap:8px"><span>${esc(D.name)}</span><button class="btn sm ghost" data-act="nrClose">Close</button></h3>
  <div class="sel" style="margin:6px 0"><button class="btn sm ${lang === 'en' ? '' : 'sec'}" data-act="nrLang" data-l="en">English</button><button class="btn sm ${lang === 'sw' ? '' : 'sec'}" data-act="nrLang" data-l="sw">Kiswahili</button></div>
  ${can ? `<div class="sub">${T.hint}</div>${qs}<div class="f"><label>${T.open}<textarea data-nq="__open" rows="4">${esc((me && me.open) || '')}</textarea></label></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-act="nrSave" data-done="">${T.save}</button><button class="btn" data-act="nrSave" data-done="1">${T.fin}</button></div>${N.msg ? `<p class="m">${esc(N.msg)}</p>` : ''}` : '<div class="note">Only the RC or ARC of the region can write this report.</div>'}
  ${oth ? `<h4 style="margin:12px 0 4px">Written by others</h4>${oth}` : ''}</div>`;
}
async function narrAction(a, t) {
  const N = (S.nr ||= { lang: 'en' });
  try {
    if (a === 'nrOpen') { N.open = t.dataset.s; N.msg = ''; N.doc = await api('/api/narratives/school?school=' + encodeURIComponent(N.open)); }
    else if (a === 'nrClose') { N.open = null; N.doc = null; }
    else if (a === 'nrLang') { keepNarr(); N.lang = t.dataset.l; store.set('kf_nlang', N.lang); }
    else if (a === 'nrSave') {
      keepNarr(); const D = N.doc; const body = { school: D.school, lang: N.lang, done: Boolean(t.dataset.done), answers: N.draft.answers, open: N.draft.open };
      await api('/api/narratives', { method: 'POST', body }); N.msg = body.done ? 'Saved as complete. Thank you.' : 'Draft saved.'; await loadNarr(D.school); return;
    }
    else if (a === 'nrCompiled') {
      const q = t.dataset.all ? '' : '?region=' + encodeURIComponent(N.region); const res = await fetch('/api/narratives/compiled' + q, { headers: { 'x-access-code': S.code } });
      if (!res.ok) throw new Error('Could not build the report'); const blob = new Blob([await res.text()], { type: 'text/html' }); window.open(URL.createObjectURL(blob), '_blank'); return;
    }
  } catch (e) { N.msg = e.message; }
  render();
}
function keepNarr() { const N = S.nr; const answers = {}; let open = ''; document.querySelectorAll('[data-nq]').forEach((x) => { if (x.dataset.nq === '__open') open = x.value; else if (x.value.trim()) answers[x.dataset.nq] = x.value; }); N.draft = { answers, open }; if (N.doc) { N.doc.mine = { ...(N.doc.mine || {}), answers, open }; } }

// ---------- phone alerts ----------
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function alertsLabel() {
  if (!pushSupported()) return 'Alerts: not on this device';
  if (Notification.permission === 'denied') return 'Alerts blocked';
  return S.alertsOn ? 'Alerts on' : 'Turn on alerts';
}
const keyBytes = (b64) => { const p = '='.repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
async function checkAlerts() {
  try { if (!pushSupported()) return; const reg = await navigator.serviceWorker.ready; S.alertsOn = Boolean(await reg.pushManager.getSubscription()) && Notification.permission === 'granted'; const b = document.getElementById('alertsBtn'); if (b) { b.classList.toggle('on', S.alertsOn); b.title = alertsLabel(); } } catch {}
}
async function toggleAlerts() {
  if (!pushSupported()) { alert('Alerts need a newer browser. On iPhone, first add this page to the home screen (Share, then Add to Home Screen), then open it from there.'); return; }
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing && S.alertsOn) { await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: existing.endpoint } }); await existing.unsubscribe(); S.alertsOn = false; render(); return; }
  const cfg = await api('/api/push/config');
  if (!cfg.ready) { alert('Alerts are not switched on at the server yet.'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { render(); return; }
  const sub = existing || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(cfg.public_key) }));
  await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  S.alertsOn = true; render();
}

// ---------- HQ: preview the app as another person (training and support) ----------
const isRealHQ = () => (S.real || S.who)?.role === 'hq';
function viewAsControl() {
  if (!isRealHQ() || !S.staffList.length) return '';
  const canHq = (S.real || S.who)?.desk === 'systems' && ((S.real || S.who).level || 'admin') === 'admin';
  if (canHq && !S.hqTeam) { S.hqTeam = []; api('/api/admin/hq-users', { noView: true }).then((r) => { S.hqTeam = (r.users || []).filter((u) => u.active); render(); }).catch(() => {}); }
  const hqOpts = canHq && S.hqTeam && S.hqTeam.length ? `<optgroup label="HQ team (by desk)">${S.hqTeam.map((u) => `<option value="hq:${esc(u.id)}" ${S.viewAs === 'hq:' + u.id ? 'selected' : ''}>${esc(u.name)} · ${esc(DESKS[u.desk] || u.desk)} · ${esc(u.level)}</option>`).join('')}</optgroup>` : '';
  const groups = [['rc', 'Regional coordinators'], ['arc', 'Assistant coordinators'], ['volunteer', 'Test admins (volunteers)']];
  const opts = groups.map(([r, l]) => `<optgroup label="${l}">${S.staffList.filter((s) => s.role === r).map((s) => `<option value="${s.id}" ${String(S.viewAs) === String(s.id) ? 'selected' : ''}>${esc(title(s.region))} · ${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
  return `<select id="viewAsSel" class="vsel" aria-label="View as"><option value="">View as: HQ (me)</option><option value="public" ${S.viewAs === 'public' ? 'selected' : ''}>View as: Public visitor</option>${['board', 'collaborator', 'funder', 'government', 'partner'].map((g) => `<option value="guest:${g}" ${S.viewAs === 'guest:' + g ? 'selected' : ''}>View as: Guest (${g})</option>`).join('')}${hqOpts}${opts}</select>`;
}
async function setViewAs(val) {
  if (!val) { S.viewAs = null; if (S.real) S.who = S.real; S.real = null; }
  else {
    if (!S.real) S.real = S.who;
    if (val === 'public') { S.viewAs = 'public'; S.who = null; }
    else if (/^hq:/.test(val)) { const u = (S.hqTeam || []).find((x) => 'hq:' + x.id === val); if (!u) return; S.viewAs = val; S.who = { role: 'hq', level: u.level, name: u.name, desk: u.desk, hide: u.hide || [], review_level: u.review_level || 0, hq_id: u.id, id: 'hq:' + u.id, region: null, viewAs: true }; }
    else if (/^guest:/.test(val)) { S.viewAs = val; S.who = { role: 'guest', name: 'Preview: ' + val.slice(6), profile: val.slice(6), org: '', can_download: false, logo: '', viewAs: true }; }
    else { const p = S.staffList.find((s) => String(s.id) === val); if (!p) return; S.viewAs = val; S.who = { role: p.role, name: p.name, region: p.region, position: p.position, id: p.id, viewAs: true, ...(p.lead ? { lead: p.lead, title: 'Lead Coordinator (LC)' } : {}) }; }
  }
  S.lcRegion = undefined; S.planRegion = null; S.ov = null; S.pub = null; S.cmp = null; S.pred = null; S.brief = null; S.plan = null; S.allSchools = null; S.workCache = {}; S.tbl = {}; S.qf = null; S.tch = null; S.linked = null; S.exTab = 'assess'; S.exErr = null; S.tab = null; S.cur = null; closeDetail(); S.stale = null;
  await go();
}
const previewBanner = () => (S.viewAs ? `<div class="banner preview"><b>Preview.</b> You are looking at the app as ${S.viewAs === 'public' ? 'a public visitor' : /^hq:/.test(S.viewAs) ? esc(S.who.name) + ' (HQ, ' + esc(DESKS[S.who.desk] || '') + ' desk, ' + esc(S.who.level) + ')' : esc(S.who.name) + ' (' + esc(S.who.position || S.who.role) + ', ' + esc(title(S.who.region)) + ')'}. Nothing you do here changes anything. <button class="btn sm sec" data-act="exitPreview">Back to HQ</button></div>` : '');

function loginScreen(msg) {
  $('#nav').innerHTML = ''; $('#who').innerHTML = '';
  $('#app').innerHTML = `<div class="login"><img src="/learnimpact-logo.png" alt="LearnImpact" style="filter:none"><h2 style="margin-top:14px">Karibu · Welcome</h2><p style="color:var(--ink2)">Enter your access code. Your coordinator or HQ gives you one.</p><input id="code" maxlength="12" autocomplete="off" autocapitalize="characters" aria-label="Access code"><button class="btn" data-act="login" style="width:100%">Sign in</button>${msg ? `<div class="banner bad">${esc(msg)}</div>` : ''}<p style="margin-top:20px"><button class="btn sec sm" data-act="goPublic">See public progress</button></p></div>`;
  $('#code')?.focus();
}

// the switcher: a Lead Coordinator picks which region of their organization to read; their own region first
const LC_TABS = ['region', 'plan', 'team', 'map', 'allq', 'phones', 'explore', 'narr'];
function lcBar() {
  if (!isLead() || S.viewAs === 'public' || !LC_TABS.includes(S.tab)) return '';
  const regs = lcRegions(); if (regs.length < 2) return '';
  const cur = S.lcRegion || S.who.region; const other = viewingOther();
  return `<div class="card lcbar"><div class="lcmsg"><b>Lead Coordinator · ${esc(S.who.lead)}</b><div class="m">${other ? `You are reading <b>${esc(title(cur))}</b>. You can read everything here; only its own coordinators reply, review or change. Pick your own region to work as its RC.` : `You are the RC of ${esc(title(S.who.region))} and you can read every region of ${esc(S.who.lead)}. Pick one to follow it.`}</div></div><div class="lcsw" role="group" aria-label="Region">${regs.map((r) => `<button class="pgseg${r === cur ? ' on' : ''}" data-act="lcRegion" data-r="${esc(r)}" aria-pressed="${r === cur}">${esc(title(r))}${r === S.who.region ? ' (yours)' : ''}</button>`).join('')}</div></div>`;
}
async function lcSwitch(r) {
  S.lcRegion = r === S.who.region ? null : r; try { localStorage.setItem('kf_lc_region', S.lcRegion || ''); } catch { /* ignore */ }
  S.ov = null; S.plan = null; S.planRegion = null; S.brief = null; S.allSchools = null; S.workCache = {}; S.tbl = {}; S.qf = null; S.tch = null; S.linked = null; S.ph = null; S.mp = null; S.pg = { f: 'all', key: S.pg && S.pg.key }; S.stale = null; closeDetail(); render();
  await loadData(); if (S.tab === 'plan') await loadPlan(); render(); ensureSchools();
}
async function loadData() {
  if (isLead() && S.lcRegion === undefined) { let v = ''; try { v = localStorage.getItem('kf_lc_region') || ''; } catch { /* ignore */ } S.lcRegion = v && v !== S.who.region && lcRegions().includes(v) ? v : null; }
  const q = S.year ? '?year=' + S.year : '';
  if (!S.who || isGuest()) { S.pub = await api('/api/public' + q); S.cmp = publicCompare(S.pub); loadLayout(); loadField(); return; }
  loadLayout(); loadTalk(); await loadField();
  const vol = S.who.role === 'volunteer';
  if (!vol) api('/api/assign-info').then((r) => { S.info = r.items || []; }).catch(() => { S.info = S.info || []; }); // for information: helpers, grade differences
  // everything the first screen needs is fetched at the same time, not one after another
  const late = (p2, set) => p2.then((r) => { set(r); if (S.tab && ['hq', 'region', 'regions', 'today', 'compare'].includes(S.tab)) render(); }).catch(() => {});
  const gen = S.gen = (S.gen || 0) + 1; // a later load (another year, a preview) makes these results stale
  const [ov, cmp] = await Promise.all([
    api('/api/overview' + q),
    api('/api/compare' + q).catch(() => null),
  ]);
  if (!vol) { late(api('/api/predict'), (r) => { if (gen === S.gen) S.pred = r; }); late(api('/api/brief'), (r) => { if (gen === S.gen) S.brief = r; }); }
  if (S.who.role === 'hq' && !S.viewAs) loadBridge(false);
  S.ov = ov; S.pub = ov; S.cmp = cmp;
  if (ov.staff) S.staffList = ov.staff;
  if (S.tab === 'plan' || vol) await loadPlan();
  if (S.tab === 'admin') await loadAdmin();
  saveSnapshot();
}
// The big school list is only needed for search, the explorer and region cards, so it loads after the first screen.
async function ensureSchools() {
  if (S.who?.role !== 'hq' || S.allSchools || S.loadingSchools) return;
  S.loadingSchools = true;
  try { S.allSchools = (await api('/api/schools' + (S.year ? '?year=' + S.year : ''))).schools; } catch { S.allSchools = null; }
  S.loadingSchools = false;
  if (S.allSchools) { render(); if (S.cur) openDetail(S.cur, false); }
}
S.workCache = {};
async function loadWork(name) {
  if (S.workCache[name]) return;
  try { const r = await api('/api/work?name=' + encodeURIComponent(name) + (S.year ? '&year=' + S.year : '')); S.workCache[name] = r.work; S.daysCache[name] = r.days || []; } catch { S.workCache[name] = []; S.daysCache[name] = []; }
  if (S.cur === 'person:' + name) openDetail(S.cur, false);
}
// Last good screen is kept on the device so the app opens instantly, then refreshes behind it.
function saveSnapshot() { try { if (S.code && S.ov && !S.viewAs) localStorage.setItem('kf_snap', JSON.stringify({ code: S.code, t: Date.now(), ov: S.ov, cmp: S.cmp, pred: S.pred, brief: S.brief })); } catch {} }
function loadSnapshot() { try { const s = JSON.parse(localStorage.getItem('kf_snap') || 'null'); return s && s.code === S.code && Date.now() - s.t < 12 * 3600 * 1000 ? s : null; } catch { return null; } }
function publicCompare(pub) {
  if (!pub || !pub.regions) return { status: 'waiting' };
  return { regions: pub.regions.map((r) => ({ ...r, tested_pct: pc(r.tested, r.target) })).sort((a, b) => b.tested_pct - a.tested_pct), people: [] };
}
async function loadPlan(region) {
  const r = (S.who.role === 'volunteer' && S.who.region) || region || S.planRegion || (viewingOther() && S.lcRegion) || S.who.region || S.cfg.regions[0]; // a volunteer always reads their own region's plan (also when HQ views as them)
  S.planRegion = r;
  S.planErr = null;
  try { S.plan = await api('/api/plan?region=' + r); } catch (e) { S.plan = null; S.planErr = e.message; }
}
// Admin opens at once with the two things that matter first (status and readiness); every other card fills in as its data arrives, all at the same time.
let adminTimer = null;
const adminPaint = () => { clearTimeout(adminTimer); adminTimer = setTimeout(() => { if (S.tab === 'admin' && !document.activeElement?.closest?.('#app input, #app textarea, #app select')) render(); }, 250); };
async function loadAdmin() {
  const [status, ready] = await Promise.all([api('/api/admin/status'), api('/api/admin/readiness').catch(() => null)]);
  S.recRows = null; S.adm = { status, ready, preview: S.adm?.preview || null };
  const set = (k, path) => api(path).then((v) => { if (!S.adm) return; S.adm[k] = v; if (k === 'rec') S.recRows = null; adminPaint(); }).catch(() => { adminPaint(); });
  for (const [k, path] of [['leads', '/api/admin/leads'], ['hqUsers', '/api/admin/hq-users'], ['settings', '/api/admin/settings'], ['emailSched', '/api/admin/email-schedule'], ['rec', '/api/admin/recipients'], ['push', '/api/admin/push-status'], ['calsync', '/api/admin/calsync'], ['formjob', '/api/admin/formjob'], ['codes', '/api/admin/codes'], ['roster', '/api/admin/roster'], ['devices', '/api/admin/devices'], ['backups', '/api/admin/backup?list=1'], ['activity', '/api/admin/activity'], ['fw', '/api/admin/field']]) set(k, path);
  api('/api/admin/storage').then((r) => { S.storage = r; adminPaint(); }).catch(() => {});
  api('/api/admin/forms').then((r) => { S.forms = r; adminPaint(); }).catch(() => {});
  api('/api/admin/guests').then((r) => { S.guests = r; adminPaint(); }).catch(() => {});
}

if (!window.__pilTimer) window.__pilTimer = setInterval(() => { const a = document.activeElement; if (S.who && !document.hidden && S.tab === 'pilot' && !(a && /^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName))) { api('/api/overview' + (S.year ? '?year=' + S.year : '')).then((ov) => { if (ov && ov.status === 'ok') { S.ov = ov; S.pub = ov; } }).catch(() => {}).finally(loadPilot); } }, 60000);
if (!window.__newsTimer) window.__newsTimer = setInterval(() => { if (S.who && !document.hidden) { loadNews(); loadTalk(); } }, 180000);
async function go() {
  const exm = /^#explore\/(\w+)$/.exec(location.hash);
  if (exm) { S.tab = 'explore'; S.exTab = exm[1]; }
  else if (!S.tab && location.hash && !location.hash.includes(':')) S.tab = location.hash.slice(1);
  if (S.who && !S.ov && !S.viewAs) { const snap = loadSnapshot(); if (snap) { S.ov = snap.ov; S.pub = snap.ov; S.cmp = snap.cmp; S.pred = snap.pred; S.brief = snap.brief; S.stale = snap.t; render(); } }
  try { await loadData(); S.stale = null; render(); ensureSchools(); if (S.tab === 'explore' && ['teach', 'school', 'linked'].includes(S.exTab)) loadExplore(S.exTab); if (S.tab === 'phones' && !S.ph) loadPhones().then(render); if (S.tab === 'practice' && !S.pr) loadPractice().then(render); if (S.tab === 'reports' && !S.rep) openReports(); loadNews().then(() => { if (S.tab === 'news') openNews().then(render); }); if (location.hash.includes(':')) { try { openDetail(decodeURIComponent(location.hash.slice(1))); } catch {} } } catch (e) { if (e.status === 401 && S.code) { S.code = null; S.who = null; store.set('kf_code', null); loginScreen('Your code was not recognized. Try again.'); } else $('#app').innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
}

async function selectTab(k, from) {
  S.backTo = from && from !== k ? from : null; S.qMore = 0;
  if (k === 'pilot') { S.tab = k; render(); await loadPilot(); return; }
  if (boxReader()) loadBoxSummary(k === 'boxed');
  if (boxField()) loadBoxOpen();
  if (k === 'box') { try { localStorage.setItem('kf_bx_seen', '1'); } catch { /* ignore */ } }
  if (S.tab === 'boxed' && k !== 'boxed' && S.bx) { S.bx.msgs = null; S.bx.list = null; } // what was read is not kept once you leave the page
  S.tab = k; S.selVisit = null; if (S.tab === 'messages') { render(); await loadMsgs(); } if (S.tab === 'clean') { if (S.cl) { S.cl.flash = null; S.cl.arrived = false; S.cl.hl = null; } render(); await loadClean(); } if (S.tab === 'payments') { await loadPayments();  return; } if (S.tab === 'box') { S.bx = { ...(S.bx || {}), key: null, err: null, msg: '', bad: false }; render(); await loadBoxKey(); return; } if (S.tab === 'boxed') { S.bx = { ...(S.bx || {}), key: null, err: null, msg: '', bad: false, newKey: false }; render(); await loadBoxED(); return; } if (S.tab === 'patterns') { S.pt = { ...(S.pt || {}), data: null }; render(); await loadPatterns(); return; } if (S.tab === 'qa') { S.qa = { ...(S.qa || {}), data: null }; render(); await loadQa(); return; } if (S.tab === 'cover') { S.cv = { ...(S.cv || {}), data: null }; render(); await loadCover(); return; } if (S.tab === 'map') { S.mp = { ...(S.mp || {}), data: null, sel: null }; render(); await loadMap(); return; } if (S.tab === 'plan') { await loadPlan(); } if (S.tab === 'phones') { S.ph = null; render(); await loadPhones(); } if (S.tab === 'practice') { S.pr = null; render(); await loadPractice(); } if (S.tab === 'news') { await openNews(); } if (S.tab === 'reports') { render(); await openReports(); } if (S.tab === 'narr') { render(); await loadNarr(); } if (S.tab === 'today') { S.bv.upd = null; render(); await loadBridge(false); } if (S.tab === 'ask' || S.tab === 'questions') { render(); await loadAsk(); } if (S.tab === 'usage') { S.ux.key = ''; render(); await loadUsage(); } if (S.tab === 'admin') await loadAdmin(); render();
}

// ---------- refresh: a button and pull-down; also picks up a new version of the app ----------
const sigOf = (t) => { let h = 0; for (let i = 0; i < t.length; i++) h = (Math.imul(31, h) + t.charCodeAt(i)) | 0; return t.length + ':' + h; };
async function appSig() { try { const r = await fetch('/app.js', { cache: 'no-store' }); return r.ok ? sigOf(await r.text()) : null; } catch { return null; } }
function toast(msg) { let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); } t.textContent = msg; t.className = 'show'; clearTimeout(t._h); t._h = setTimeout(() => { t.className = ''; }, 2200); }
async function refreshApp() {
  if (S.refreshing) return; S.refreshing = true; const b = document.getElementById('rfb'); if (b) b.classList.add('spin');
  try {
    try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.update(); } catch { /* offline: carry on */ }
    const now = await appSig();
    if (now && S.sig && now !== S.sig) { toast('New version found. Loading it…'); setTimeout(() => location.reload(), 500); return; }
    if (now && !S.sig) S.sig = now;
    await selectTab(S.tab); await go(); try { await loadNews(); } catch { /* the tab shows what it has */ }
    toast('Up to date');
  } catch { toast('Could not refresh. Check the connection.'); }
  finally { S.refreshing = false; const b2 = document.getElementById('rfb'); if (b2) b2.classList.remove('spin'); }
}
appSig().then((x) => { S.sig = x; });
(() => { // pull down at the top of the page to refresh
  let y0 = null, dy = 0; const bar = () => { let p = document.getElementById('ptr'); if (!p) { p = document.createElement('div'); p.id = 'ptr'; p.innerHTML = '<span></span>'; document.body.appendChild(p); } return p; };
  const skip = (t) => t.closest && t.closest('select,input,textarea,.tbl,.aipanel,#drawer,details[open] summary+*,iframe');
  document.addEventListener('touchstart', (e) => { y0 = window.scrollY <= 0 && e.touches.length === 1 && !skip(e.target) ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  document.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy <= 0) { bar().style.transform = 'translateY(-60px)'; return; } const p = bar(); p.style.transform = `translateY(${Math.min(dy, 110) - 60}px)`; p.classList.toggle('ready', dy > 80); }, { passive: true });
  document.addEventListener('touchend', () => { if (y0 === null) return; const p = document.getElementById('ptr'); if (p) { p.style.transform = 'translateY(-60px)'; p.classList.remove('ready'); } if (dy > 80) refreshApp(); y0 = null; dy = 0; }, { passive: true });
})();

document.addEventListener('click', async (e) => {
  if (!e.target.closest('#msheet,[data-act=moreMenu]')) { const m = document.getElementById('msheet'); if (m && !m.hidden) m.hidden = true; }
  if (!e.target.closest('.umw')) { const m = document.getElementById('um'); if (m && !m.hidden) m.hidden = true; }
  const dl = e.target.closest('[data-dl]'); if (dl) { e.preventDefault(); try { const res = await fetch('/api/deletions/copy?id=' + dl.dataset.dl, { headers: { 'x-access-code': S.code } }); if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Not allowed'); const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = 'deleted-records-' + dl.dataset.dl + '.json.gz'; a.click(); } catch (er) { alert(er.message); } return; }
  const ex = e.target.closest('[data-ex]'); if (ex) { await loadExplore(ex.dataset.ex); return; }
  const op = e.target.closest('[data-open]');
  if (op && !e.target.closest('summary,button,select,input,textarea')) { e.preventDefault(); $('#gsr') && ($('#gsr').hidden = true); openDetail(op.dataset.open); return; }
  const rs = e.target.closest('[data-rs]'); if (rs && S.rep?.edit) { repSync(); const E = S.rep.edit; E.sort = E.sort && E.sort.k === rs.dataset.rs ? { k: rs.dataset.rs, dir: -E.sort.dir } : { k: rs.dataset.rs, dir: 1 }; const el = document.getElementById('repTable'); if (el) el.innerHTML = repTable(); return; }
  const th = e.target.closest('[data-ts]');
  if (th) { const [id, k] = th.dataset.ts.split(':'); const T = S.tbl[id]; if (T.sort === k) T.dir = -T.dir; else { T.sort = k; T.dir = 1; } tblSave(id); render(); return; }
  const t = e.target.closest('[data-tab],[data-act]'); if (!t) return;
  if (t.dataset.tab && !t.dataset.act) { await selectTab(t.dataset.tab, t.closest('#nav,#nav2,#bbar,#msheet,#side') ? null : S.tab); return; } // a button with an action (bvGo) runs its action, which then opens the tab
  const a = t.dataset.act;
  try {
    if (a === 'login') { const c = $('#code').value.trim().toUpperCase(); if (!c) return; S.code = c; try { const r = await api('/api/login'); S.who = r.who; store.set('kf_code', c); S.tab = null; await go(); } catch { S.code = null; loginScreen('That code was not recognized.'); } }
    else if (a === 'logout') { S.lcRegion = undefined; S.bx = null; S.bxOpen = undefined; S.bxSum = null; S.code = null; S.who = null; S.ov = null; S.plan = null; S.draft = null; store.set('kf_code', null); try { localStorage.removeItem('kf_snap'); } catch {} S.tab = null; S.field = null; loginScreen(); fwPaint(); }
    else if (a === 'showLogin') loginScreen();
    else if (a === 'tblReset') { const T = S.tbl[t.dataset.id]; if (T) { T.f = {}; T.q = ''; store.set(memKey('t:' + t.dataset.id), null); } render(); }
    else if (a === 'moreMenu') { const m = document.getElementById('msheet'); if (m) m.hidden = !m.hidden; }
    else if (a === 'refresh') await refreshApp();
    else if (a === 'fuPrev') { S.adm.preview = await api('/api/admin/followup'); render(); }
    else if (a === 'fuTest') { const to = ($('#testTo').value || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { S.testMsg = 'Type a valid email address first.'; render(); return; } store.set('kf_test_to', to); try { const r = await api('/api/admin/followup', { method: 'POST', body: { action: 'test', to } }); S.testMsg = 'Follow-up test sent to ' + to + '. ' + r.note; } catch (e) { S.testMsg = e.message; } render(); }
    else if (a === 'fuSend') { try { const c = await api('/api/admin/followup', { method: 'POST', body: { action: 'count' } }); if (!confirm(`Send the onboarding follow-up now to ${c.recipients} coordinators? Each email contains the person's own access code, and ${c.cc} HQ people are copied on each one.`)) return; S.testMsg = 'Sending…'; render(); const r = await api('/api/admin/followup', { method: 'POST', body: { action: 'send' } }); S.testMsg = `Sent ${r.results.filter((x) => x.sent).length} of ${r.results.length}.${r.results.some((x) => x.error) ? ' Problems: ' + r.results.filter((x) => x.error).map((x) => x.email + ': ' + x.error).join('; ') : ''}`; } catch (e) { S.testMsg = e.message; } render(); }
    else if (a === 'umenu') { const m = document.getElementById('um'); if (m) m.hidden = !m.hidden; }
    else if (a === 'searchToggle') { const g = document.getElementById('gswrap'); g.classList.toggle('open'); if (g.classList.contains('open')) document.getElementById('gs').focus(); }
    else if (a === 'alerts') await toggleAlerts();
    else if (a === 'exitPreview') await setViewAs('');
    else if (a === 'hqAdd') { const name = $('#hqName').value.trim(); if (!name) { S.hqMsg = 'Write the name first.'; render(); return; } try { await api('/api/admin/hq-users', { method: 'POST', body: { action: 'add', name, email: $('#hqEmail').value, level: $('#hqLevel').value, desk: $('#hqDesk').value } }); S.hqMsg = name + ' was added. Their code is in the table: send it to them (Email code).'; await loadAdmin(); } catch (e) { S.hqMsg = e.message; } render(); }
    else if (a === 'hqReissue') { if (confirm('Give this person a new code? The old one stops working at once.')) { try { await api('/api/admin/hq-users', { method: 'POST', body: { action: 'reissue', id: t.dataset.id } }); S.hqMsg = 'New code issued.'; await loadAdmin(); } catch (e) { S.hqMsg = e.message; } render(); } }
    else if (a === 'hqEmail') { try { const r = await api('/api/admin/hq-users', { method: 'POST', body: { action: 'email', id: t.dataset.id } }); S.hqMsg = 'The code was emailed to ' + r.sent_to + '.'; } catch (e) { S.hqMsg = e.message; } render(); }
    else if (a === 'hqShared') { const on = Boolean(t.dataset.on); if (!on && !confirm('Switch the shared HQ code off? Everyone in HQ must then use their personal code.')) return; try { await api('/api/admin/hq-users', { method: 'POST', body: { action: 'shared', enabled: on } }); S.hqMsg = on ? 'The shared code is on again.' : 'The shared code is off.'; await loadAdmin(); } catch (e) { S.hqMsg = e.message; } render(); }
    else if (a === 'stSave') { const g = (id) => document.getElementById(id).value; const targets = {}; document.querySelectorAll('[data-tg]').forEach((i) => { (targets[i.dataset.tg] ||= {})[i.dataset.f] = Number(i.value); }); try { await api('/api/admin/settings', { method: 'POST', body: { brand: { platform: g('stPlatform'), programme: g('stProgramme'), tagline: g('stTagline'), assistant: g('stAssistant') }, targets } }); S.cfg = await api('/api/config'); applyBrand(); S.stMsg = 'Saved. The new name shows everywhere.'; await loadAdmin(); } catch (e) { S.stMsg = e.message; } render(); }
    else if (/^rep[A-Z]/.test(a)) await repAction(a, t);
    else if (a === 'goMineQ') { S.qf = { q: '', type: '', sev: '', region: '', st: 'mine' }; S.tab = 'allq'; render(); }
    else if (a === 'payCsv') payCsv();
    else if (a === 'wkx') await workToggle(t);
    else if (/^pil[A-Z]/.test(a)) await pilotAction(a, t);
    else if (/^pu[A-Z]/.test(a)) await pupilAction(a);
    else if (a === 'fixClean') {
      const C = (S.cl ||= {}); C.arrived = true; C.flash = null; C.bad = false; C.mode = t.dataset.mode; C.form = { kind: t.dataset.kind, school: t.dataset.school, date: t.dataset.date, grade: t.dataset.grade, stuid: t.dataset.mode === 'edit' || t.dataset.mode === 'delete' ? t.dataset.stu : '', dups: false }; C.found = null; C.sel = []; C.msg = 'Searching…';
      await selectTab('clean'); C.arrived = true;
      try { const f = C.form; const q = new URLSearchParams({ kind: f.kind, school: f.school, ...(f.date ? { date: f.date } : {}), ...(f.grade ? { grade: f.grade } : {}), ...(f.stuid ? { stuid: f.stuid } : {}) }); C.found = await api('/api/deletions/find?' + q); C.sel = []; C.msg = C.found.records.length ? 'Tick the record to correct or remove.' : ''; if (C.mode === 'edit') C.editField = 'pupil'; } catch (e) { C.msg = e.message; }
      render();
    }
    else if (/^dl[A-Z]/.test(a)) await cleanAction(a, t);
    else if (/^nr[A-Z]/.test(a)) await narrAction(a, t);
    else if (a === 'grOpen') { S.gr.open = t.dataset.id; S.gr.doc = null; render(); try { S.gr.doc = await api('/api/guest/report?id=' + encodeURIComponent(t.dataset.id)); } catch (e) { S.gr.err = e.message; } render(); }
    else if (a === 'grBack') { S.gr.open = null; S.gr.doc = null; render(); }
    else if (a === 'grCsv') { const d = S.gr.doc; const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const csv = [d.columns.map((c) => q(c.label)).join(','), ...d.rows.map((r) => d.columns.map((c) => q(r[c.k])).join(','))].join('\n'); const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a2.download = 'report.csv'; a2.click(); }
    else if (a === 'gvCreate' || a === 'gvAct') await guestUiAction(a, t);
    else if (a === 'langSw') { store.set('kf_lang', 'sw'); store.set('kf_lang_seen', '1'); location.reload(); }
    else if (a === 'langKeep') { store.set('kf_lang_seen', '1'); render(); }
    else if (a === 'introToggle') { const p = t.closest('.pagehead').querySelector('p.intro'); if (p) p.classList.toggle('open'); }
    else if (a === 'dmSend') {
      const tx = (document.getElementById('dmText') || {}).value || ''; const kind = t.dataset.kind, id = t.dataset.id; const roles = ((document.getElementById('dmRoles') || {}).value || '').split(',').filter(Boolean);
      const to = kind === 'person' ? { kind, name: id } : kind === 'school' ? { kind, school: id } : { kind, region: id, roles }; const m = document.getElementById('dmMsg'); if (m) m.textContent = 'Sending…';
      try { const r = await api('/api/dm', { method: 'POST', body: { to, text: tx } }); if (m) m.textContent = `Sent to ${r.recipients} (${r.label}). ${r.alerts} phone alert${r.alerts === 1 ? '' : 's'} sent.`; const ta = document.getElementById('dmText'); if (ta) ta.value = ''; S.dmSent = null; hydrateDrawer(kind, id); } catch (e) { if (m) m.textContent = e.message; }
    }
    else if (a === 'dmAck') { try { await api('/api/dm/ack', { method: 'POST', body: { id: t.dataset.id } }); S.dm = await api('/api/dm/inbox'); } catch {} render(); }
    else if (a === 'ntAdd') {
      const box = t.closest('[data-notes]'); const target = t.dataset.target; const text = (box.querySelector('.ntText') || {}).value || ''; const mentions = [...box.querySelectorAll('.ntM:checked')].map((x) => x.value);
      try { await api('/api/hqnotes', { method: 'POST', body: { action: 'add', target, text, mentions } }); await loadNotes(target); loadTalk(); } catch (e) { alert(e.message); }
    }
    else if (a === 'ntAct') { const box = t.closest('[data-notes]'); const target = box.dataset.notes; if (t.dataset.op === 'delete' && !confirm('Delete this note?')) return; try { await api('/api/hqnotes', { method: 'POST', body: { action: t.dataset.op, id: t.dataset.id } }); await loadNotes(target); loadTalk(); } catch (e) { alert(e.message); } }
    else if (a === 'bxSend') await boxSend();
    else if (/^bx[A-Z]/.test(a)) await boxAction(a, t);
    else if (a === 'lcRegion') await lcSwitch(t.dataset.r);
    else if (a === 'leadSet') { const sel = document.querySelector(`[data-ld="${CSS.escape(t.dataset.org)}"]`); try { const r = await api('/api/admin/leads', { method: 'POST', body: { org: t.dataset.org, staff_id: sel && sel.value ? Number(sel.value) : null } }); S.adm.leads = r; S.leadMsg = 'Saved. They see the change the next time they open the app.'; } catch (e) { S.leadMsg = e.message; } render(); }
    else if (a === 'pgAll') { S.pg.all = !S.pg.all; render(); }
    else if (a === 'pgFilter') { S.pg.f = t.dataset.f || 'all'; render(); }
    else if (a === 'qaRaise') { const m = document.getElementById('qaRaiseMsg'); const note = (document.getElementById('qaNote') || {}).value || ''; if (m) m.textContent = 'Sending…'; try { await api('/api/qa/raise', { method: 'POST', body: { id: t.dataset.id, note } }); await loadQa(); toast('Sent to the team as a query'); } catch (e) { if (m) m.textContent = e.message; } }
    else if (a === 'qaCopy') { const m = document.getElementById('qaMsg'); (navigator.clipboard ? navigator.clipboard.writeText(qaReport(S.qa.data, S.qa.period || 'week').text) : Promise.reject()).then(() => { if (m) m.textContent = 'Copied.'; }).catch(() => { if (m) m.textContent = 'Could not copy here; select the text above and copy it.'; }); }
    else if (a === 'cvGo') { const el = document.getElementById(t.dataset.to); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (a === 'cvRegion') { S.cv = { ...S.cv, region: t.dataset.r || '', data: null }; render(); await loadCover(); }
    else if (a === 'cvSave' || a === 'cvAway' || a === 'cvConfirm') {
      const d = t.dataset.date; const m = document.getElementById('cvMsg' + d); const region = S.cv.data.region; const sel = [...document.querySelectorAll(`[data-cv^="${d}|"]`)]; const assignments = sel.filter((x) => x.value).map((x) => ({ school: x.dataset.cv.split('|')[1], name: x.value }));
      try { if (m) m.textContent = 'Saving…'; if (a !== 'cvConfirm' && assignments.length) await api('/api/cover/assign', { method: 'POST', body: { region, date: d, assignments } });
        if (a === 'cvAway') await api('/api/cover/confirm', { method: 'POST', body: { region, date: d, staff_id: t.dataset.id, status: 'absent', reason: document.getElementById('cvR' + d).value, note: document.getElementById('cvN' + d).value } });
        else if (t.dataset.id) { const dd = (S.cv.data.days || []).find((x) => x.date === d); const me = dd && dd.coordinators.find((c) => String(c.id) === String(t.dataset.id)); if (!me || !['absent', 'leave'].includes(me.state)) await api('/api/cover/confirm', { method: 'POST', body: { region, date: d, staff_id: t.dataset.id, status: 'ok' } }); } // never replace "I will be away" with "I will be there"
        await loadCover(); toast('Saved'); } catch (e) { if (m) m.textContent = e.message; } }
    else if (a === 'cvRow') {
      const d = t.dataset.date; const m = document.getElementById('cvRM' + d); const acting = {}; document.querySelectorAll(`[data-cvact^="${d}|"]`).forEach((x) => { if (x.value) acting[x.dataset.cvact.split('|')[1]] = x.value; });
      try { await api('/api/cover/row', { method: 'POST', body: { region: S.cv.data.region, date: d, choice: document.querySelector(`[data-cvch="${d}"]`).value, staff_id: document.querySelector(`[data-cvwho="${d}"]`).value, note: document.querySelector(`[data-cvnote="${d}"]`).value, acting } }); await loadCover(); toast('Sent'); } catch (e) { if (m) m.textContent = e.message; } }
    else if (a === 'cvReview') { const reg = t.dataset.r || S.cv.data.region; const k = reg + '|' + t.dataset.date; const note = (document.querySelector(`[data-cvrn="${k}"]`) || {}).value || ''; try { await api('/api/cover/row', { method: 'POST', body: { action: 'review', decision: t.dataset.dec, region: reg, date: t.dataset.date, note } }); await loadCover(); toast(t.dataset.dec === 'approve' ? 'Done' : 'Sent back'); } catch (e) { toast(e.message); } }
    else if (a === 'cvLeave') {
      const g = (id) => (document.getElementById(id) || {}).value; const m = document.getElementById('cvLM'); const op = t.dataset.op;
      try { const body = op === 'add' ? { action: 'add', staff_id: S.cv.data.role === 'hq' ? g('cvLWho') : S.cv.data.me, from: g('cvLFrom'), to: g('cvLTo'), kind: g('cvLKind'), note: g('cvLNote'), approved_by: g('cvLBy') } : { action: op, id: t.dataset.id }; await api('/api/cover/leave', { method: 'POST', body }); await loadCover(); toast('Saved'); } catch (e) { if (m) m.textContent = e.message; else toast(e.message); } }
    else if (a === 'qaOpen') { S.qa.open = S.qa.open === t.dataset.id ? null : t.dataset.id; render(); }
    else if (a === 'qaRefresh') { S.qa = { ...S.qa, busy: true }; render(); try { S.qa = { ...S.qa, data: await api('/api/qa/refresh', { method: 'POST', body: {} }), err: null, busy: false }; } catch (e) { S.qa = { ...S.qa, err: e.message, busy: false }; } render(); }
    else if (a === 'ptOpen') { S.pt.open = S.pt.open === t.dataset.n ? null : t.dataset.n; render(); }
    else if (a === 'mpPick') { if (S.mp.moved) { S.mp.moved = false; return; } S.mp.sel = t.dataset.id; render(); }
    else if (a === 'mpZoom') { const d = t.dataset.d; if (d === 'fit') { S.mp.vb = null; render(); } else mpZoom(d === 'in' ? 1 / 1.5 : 1.5); }
    else if (a === 'ntSeen') { try { await api('/api/hqnotes', { method: 'POST', body: { action: 'seen', id: t.dataset.id } }); await loadTalk(); } catch {} render(); }
    else if (a === 'askSend') {
      const g = (id) => document.getElementById(id); S.askMsg = 'Sending…'; render();
      try { await api('/api/ask', { method: 'POST', body: { action: 'create', text: g('aqText').value, cat: g('aqCat').value, school: g('aqSchool') ? g('aqSchool').value : '', urgent: g('aqUrgent').checked } }); S.askMsg = 'Sent. You will get an alert when it is answered.'; } catch (e) { S.askMsg = e.message; }
      await loadAsk();
    }
    else if (a === 'askAct') { const tx = (document.getElementById('aq-' + t.dataset.id) || {}).value || ''; try { await api('/api/ask', { method: 'POST', body: { action: t.dataset.op, id: t.dataset.id, text: tx } }); } catch (e) { alert(e.message); } await loadAsk(); }
    else if (a === 'qaF') { S.qaF = t.dataset.v; render(); }
    else if (a === 'docGet') { try { const res = await fetch('/api/docs/file?id=' + encodeURIComponent(t.dataset.id), { headers: { 'x-access-code': S.code } }); if (!res.ok) throw new Error('Could not download'); const blob = await res.blob(); const d = (S.docs || []).find((x) => x.id === t.dataset.id) || {}; const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = d.filename || 'document.docx'; a2.click(); } catch (e) { alert(e.message); } }
    else if (/^(bv[A-Z]|goBack$|remSnooze$|qMore$)/.test(a)) bvAction(a, t, e);
    else if (a === 'usMode') { S.usMode = t.dataset.k; render(); }
    else if (/^ux[A-Z]/.test(a)) uxAction(a, t);
    else if (a === 'usFilter') { S.usF = t.dataset.v; render(); }
    else if (a === 'lyMove') { const E = S.lyEdit[t.dataset.r]; const o = E.order; const i = o.indexOf(t.dataset.k); const j = i + Number(t.dataset.d); if (i >= 0 && j >= 0 && j < o.length) { [o[i], o[j]] = [o[j], o[i]]; } render(); }
    else if (a === 'lySave' || a === 'lyReset') { const r = t.dataset.r; const E = S.lyEdit[r]; try { await api('/api/layouts', { method: 'POST', noView: true, body: a === 'lyReset' ? { role: r, reset: true } : { role: r, tabs: { hidden: E.hidden, order: E.order } } }); delete S.lyEdit[r]; await loadLayout(); toast('Saved'); } catch (e) { alert(e.message); } }
    else if (a === 'arrStart') { const um = document.getElementById('um'); if (um) um.hidden = true; arrStart(); }
    else if (/^arr[A-Z]/.test(a)) await arrAction(a, t);
    else if (a === 'admSub') { S.admSub = t.dataset.v; try { store.set('kf_admsub', S.admSub); } catch {} render(); window.scrollTo(0, 0); }
    else if (/^ms[A-Z]/.test(a)) await msAction(a, t);
    else if (/^ai[A-Z]/.test(a)) await aiAction(a, t);
    else if (a === 'stDel') await storageAction(t);
    else if (/^fm[A-Z]/.test(a)) await formsAction(a, t);
    else if (a === 'react') await reactTo(t);
    else if (a === 'sendTest') { const to = ($('#testTo').value || '').trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { S.testMsg = 'Type a valid email address first.'; render(); return; } store.set('kf_test_to', to); try { await api('/api/admin/test-email', { method: 'POST', body: { to } }); S.testMsg = 'A test was sent to ' + to + '. It is marked [TEST] and goes only to that address.'; } catch (e) { S.testMsg = e.message; } render(); }
    else if (a === 'copyNotice') await copyNotice(t);
    else if (a === 'noticeAll') { S.nAll = !S.nAll; render(); }
    else if (a === 'nwView') { S.nwView = t.dataset.v; render(); }
    else if (/^nw[A-Z]/.test(a)) await newsAction(a, t);
    else if (a === 'calsyncOn' || a === 'calsyncOff') { if (a === 'calsyncOn' && !confirm('Switch on? When enough regions have submitted, the calendar check turns on in the forms for every planned school.')) return; await api('/api/admin/calsync', { method: 'POST', body: { action: a === 'calsyncOn' ? 'enable' : 'disable' } }); await loadAdmin(); render(); }
    else if (a === 'calsyncRun') { S.calSyncMsg = 'Uploading…'; render(); try { const r = await api('/api/admin/calsync', { method: 'POST', body: { action: 'run' } }); S.calSyncMsg = r.ran?.skipped || (r.ran?.ok ? 'Uploaded ' + r.ran.version : 'Failed: ' + JSON.stringify(r.ran?.results)); } catch (e) { S.calSyncMsg = e.message; } await loadAdmin(); render(); }
    else if (a === 'formJobCancel' || a === 'formJobArm') { await api('/api/admin/formjob', { method: 'POST', body: { action: a === 'formJobArm' ? 'arm' : 'disarm' } }); await loadAdmin(); render(); }
    else if (a === 'formJobRun') { if (!confirm('Replace the live Sampling form with the standard form now? Submissions are kept; the checks run first.')) return; S.formJobMsg = 'Running…'; render(); try { const r = await api('/api/admin/formjob', { method: 'POST', body: { action: 'run' } }); S.formJobMsg = r.ran?.ok ? 'Done.' : 'Stopped: ' + (r.ran?.why || r.ran?.skipped); } catch (e) { S.formJobMsg = e.message; } await loadAdmin(); render(); }
    else if (a === 'practiceClear') { if (prompt('This removes every practice record from the dashboard (KoBo keeps them). Type CLEAR to confirm.') === 'CLEAR') { await api('/api/admin/practice-clear', { method: 'POST', body: { confirm: 'CLEAR' } }); await loadPractice(); render(); } }
    else if (a === 'pushTest') { const r = await api('/api/admin/push-test', { method: 'POST', body: { role: 'hq' } }); alert(r.skipped || `Sent to ${r.sent} device(s)` + (r.errors?.length ? ', errors: ' + r.errors.join(', ') : '')); }
    else if (a === 'prevRem') { S.adm.preview = await api('/api/admin/reminder-preview?region=' + t.dataset.region); render(); }
    else if (a === 'retryPlan') { await loadPlan(); render(); }
    else if (a === 'dClose') closeDetail();
    else if (a === 'dBack') { const prev = S.stack.pop(); openDetail(prev, false); }
    else if (a === 'goPublic') { S.tab = null; await go(); }
    else if (a === 'selVisit') { S.selVisit = t.dataset.id || null; render(); if (S.selVisit) $('#chDate')?.scrollIntoView({ block: 'center' }); }
    else if (a === 'notice') { S.plan = await api('/api/plan?region=' + S.planRegion, { method: 'POST', body: { action: 'notice', visit_id: t.dataset.id, kind: t.dataset.kind } }).then(async () => api('/api/plan?region=' + S.planRegion)); render(); }
    else if (a === 'applyChange') {
      try { await api('/api/plan?region=' + S.planRegion, { method: 'POST', body: { action: 'change', visit_id: t.dataset.id, new_date: $('#chDate').value, new_start: $('#chStart').value, reason_code: $('#chReason').value, note: $('#chNote').value } }); S.selVisit = null; await loadPlan(); render(); }
      catch (er) { const b = $('#chErr'); b.hidden = false; b.textContent = er.message; }
    }
    else if (a === 'resuggest') { S.draft = suggest(S.plan.schools, S.planRegion, S.plan.staff); S.dayNotes = {}; render(); }
    else if (a === 'saveDraft' || a === 'submitPlan') {
      readDraftFromDom(); const visits = S.draft;
      try { await api('/api/plan?region=' + S.planRegion, { method: 'POST', body: { action: a === 'submitPlan' ? 'submit' : 'draft', visits, day_notes: S.dayNotes || {} } }); if (a === 'submitPlan') { S.draft = null; S.dayNotes = null; } await loadPlan(); render(); }
      catch (er) { const b = $('#plErr'); b.hidden = false; b.innerHTML = esc(er.message) + (er.data?.errors ? '<ul>' + er.data.errors.slice(0, 8).map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : ''); }
    }
    else if (a === 'qOpen') { S.qOpen = t.dataset.k || null; S.qMode = t.dataset.m || 'respond'; render(); $('#qText')?.focus(); }
    else if (a === 'qRemind') { try { await api('/api/query', { method: 'POST', body: { key: t.dataset.k, action: 'remind' } }); alert('Reminder sent'); await loadData(); } catch (e) { alert(e.message); } render(); }
    else if (a === 'qSubmit' || a === 'qApprove' || a === 'qClose') {
      const m = t.dataset.m; const text = ($('#qText') || {}).value || '';
      let body = { key: t.dataset.k };
      if (a === 'qApprove') { if (!confirm('Approve this response and pass it on?')) return; body = { ...body, action: 'review', decision: 'approve' }; }
      else if (a === 'qClose') { const why = prompt('Why is this being closed without the review chain? (recorded in the history)'); if (!why) return; body = { ...body, action: 'resolve', text: why }; }
      else if (m === 'respond') body = { ...body, action: 'respond', text };
      else if (m === 'edit') body = { ...body, action: 'review', decision: 'edit', text };
      else body = { ...body, action: 'review', decision: 'reject', note: text };
      try { await api('/api/query', { method: 'POST', body }); S.qOpen = null; await loadData(); }
      catch (e) { if (e.data && e.data.needs_accept) { const why = prompt(e.message + '\n\nIf you accept it as it is, write why here. Otherwise press Cancel and correct the records first.'); if (why && why.trim().length >= 15) { try { await api('/api/query', { method: 'POST', body: { ...body, accept_note: why.trim() } }); S.qOpen = null; await loadData(); } catch (e2) { alert(e2.message); } } else if (why) alert('Please write at least 15 characters, or correct the records first.'); } else alert(e.message); }
      render();
    }
    else if (a === 'saveRec') { const bad = S.recRows.find((r) => r.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email.trim())); if (bad) { alert('This email address is not valid: ' + bad.email); return; } const rows = S.recRows.filter((r) => r.email.trim()).map((r) => ({ email: r.email.trim(), name: r.name.trim(), role: r.role, region: r.role === 'hq' ? '' : r.region, copy: r.copy, paused: !r.active, from: r.from, backup: r.backup })); const lost = S.recRows.filter((r) => r.email.trim() && r.role !== 'hq' && !r.region); if (lost.length && !confirm(lost.length + ' RC/ARC row(s) have no region and will get no regional emails. Save anyway?')) return; await api('/api/admin/recipients', { method: 'POST', body: { rows } }); S.recRows = null; await loadAdmin(); render(); }
    else if (a === 'recAdd') { S.recRows.unshift({ email: '', name: '', role: 'rc', region: '', copy: false, backup: '', from: '', active: true }); S.recDirty = true; render(); const f = document.querySelector('[data-rr="0"][data-f="name"]'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }
    else if (a === 'recDel') { const i = Number(t.dataset.i); const r = S.recRows[i]; if (r && (!r.email || confirm('Remove ' + (r.name || r.email) + ' from the email list? (Save to apply.)'))) { S.recRows.splice(i, 1); S.recDirty = true; render(); } }
    else if (a === 'prevMail') { const p = await api(`/api/admin/digest-preview?kind=${t.dataset.kind}&region=${t.dataset.region}`); S.adm.preview = p; render(); }
    else if (a === 'calCsvLast') {
      const res = await fetch('/api/admin/calendar-csv?which=last', { headers: { 'x-access-code': S.code } });
      if (!res.ok) { S.calMsg = 'Nothing has been uploaded automatically yet, so there is no copy to download.'; render(); return; }
      const blob = await res.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = 'ref_calendar.csv'; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      S.calMsg = 'Downloaded the copy the system last uploaded by itself.'; render();
    }
    else if (a === 'calCsv') {
      const res = await fetch('/api/admin/calendar-csv', { headers: { 'x-access-code': S.code } });
      if (!res.ok) throw new Error('Could not build the calendar file');
      const rows = res.headers.get('x-calendar-rows'), ver = res.headers.get('x-calendar-version');
      const blob = await res.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a');
      link.href = url; link.download = 'ref_calendar.csv'; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      S.calMsg = `Downloaded ${rows} planned school visits (${ver}). Upload it to the form as ref_calendar.csv.`; render();
    }
    else if (a === 'koboStatus') {
      if (S.koboConfirm !== t.dataset.k) { S.koboConfirm = t.dataset.k; render(); if (S.cur) openDetail(S.cur, false); return; }
      const qk = t.dataset.k.split('|').slice(0, -1).join('|');
      try { const r = await api('/api/kobo/status', { method: 'POST', body: { ids: t.dataset.ids.split(',').map(Number), status: t.dataset.status, year: S.ov?.year } }); S.koboMsg = { k: qk, t: `Done: ${r.updated} submission(s) set to "${t.dataset.status.replace('_', ' ')}" in KoBo.` }; }
      catch (er) { S.koboMsg = { k: qk, t: 'Not done: ' + er.message }; }
      S.koboConfirm = null; render(); if (S.cur) openDetail(S.cur, false);
    }
    else if (a === 'rosterSave') { const id = t.dataset.id; const g = (k) => document.querySelector(`[data-rs="${k}"][data-id="${id}"]`).value; await api('/api/admin/roster', { method: 'POST', body: { action: 'update', id, name: g('name'), region: g('region'), position: g('position') } }); S.rosterMsg = 'Saved.'; await loadAdmin(); render(); }
    else if (a === 'rosterRemove' || a === 'rosterRestore') { await api('/api/admin/roster', { method: 'POST', body: { action: a === 'rosterRemove' ? 'remove' : 'restore', id: t.dataset.id } }); S.rosterMsg = a === 'rosterRemove' ? 'Removed. Their code no longer works.' : 'Restored.'; await loadAdmin(); render(); }
    else if (a === 'rosterReissue') { const r = await api('/api/admin/roster', { method: 'POST', body: { action: 'reissue', id: t.dataset.id } }); S.rosterMsg = `New code: ${r.code}. The old code no longer works. Send it to the person privately.`; await loadAdmin(); render(); }
    else if (a === 'rosterAdd') { try { await api('/api/admin/roster', { method: 'POST', body: { action: 'add', name: $('#newName').value, region: $('#newRegion').value, position: $('#newPos').value } }); S.rosterMsg = 'Person added. Their code is in the Access codes list below.'; } catch (er) { S.rosterMsg = er.message; } await loadAdmin(); render(); }
    else if (a === 'rosterAlias') { const n = t.dataset.n; const sel = document.querySelector(`[data-ra="${CSS.escape(n)}"]`); if (!sel || !sel.value) return; await api('/api/admin/roster', { method: 'POST', body: { action: 'alias', kobo_name: n, staff_id: sel.value } }); S.rosterMsg = `"${n}" is now counted under the chosen person.`; await loadAdmin(); render(); }
    else if (a === 'rosterUnalias') { await api('/api/admin/roster', { method: 'POST', body: { action: 'unalias', kobo_name: t.dataset.n } }); await loadAdmin(); render(); }
    else if (a === 'daysShow') { S.dwFrom = $('#dwFrom').value; S.dwTo = $('#dwTo').value; S.daysRows = await api(`/api/admin/days-worked?from=${S.dwFrom}&to=${S.dwTo}`); render(); }
    else if (a === 'daysCsv') { S.dwFrom = $('#dwFrom').value; S.dwTo = $('#dwTo').value; await downloadFile(`/api/admin/days-worked?format=csv&from=${S.dwFrom}&to=${S.dwTo}`, 'days-worked.csv'); }
    else if (a === 'backupDownload') { await downloadFile('/api/admin/backup?full=1', `kf4-backup-${new Date().toISOString().slice(0, 10)}-full.json`); S.backupMsg = 'Downloaded. Keep the file somewhere safe.'; render(); }
    else if (a === 'devAssign') { const sel = document.querySelector(`[data-dv="${CSS.escape(t.dataset.c)}"]`); await api('/api/admin/devices', { method: 'POST', body: { code: t.dataset.c, staff_id: sel.value || null } }); await loadAdmin(); render(); }
    else if (a === 'backupGet') { await downloadFile('/api/admin/backup?key=' + encodeURIComponent(t.dataset.key), t.dataset.key.slice(3) + '.json.gz'); }
    else if (a === 'backupPick') { S.pickKey = t.dataset.key || null; render(); }
    else if (a === 'restoreKey') { const r = await api('/api/admin/restore', { method: 'POST', body: { confirm: ($('#restoreConfirmKey') || {}).value, key: S.pickKey, states: S.pickKey.endsWith('-full') } }); S.backupMsg = 'Restored: ' + Object.entries(r.restored).map(([k, v]) => `${v} ${k}`).join(', '); S.pickKey = null; await loadAdmin(); render(); }
    else if (a === 'backupMail') { const r = await api('/api/admin/backup', { method: 'POST', body: { full: true, email: true } }); S.backupMsg = r.emailed ? `Copy stored and emailed to ${r.to}${r.cc.length ? ' with ' + r.cc.length + ' in copy' : ''}.` : 'Copy stored, but no email sent (check the backup recipient).'; await loadAdmin(); render(); }
    else if (a === 'backupNow') { const r = await api('/api/admin/backup', { method: 'POST', body: { full: true } }); S.backupMsg = `Copy stored inside Cloudflare (${Math.round(r.gz_bytes / 1024)} KB).`; await loadAdmin(); render(); }
    else if (a === 'restoreRun') { const r = await api('/api/admin/restore', { method: 'POST', body: { confirm: ($('#restoreConfirm') || {}).value, backup: S.restoreData, states: Boolean(S.restoreData.states) } }); S.backupMsg = 'Restored: ' + Object.entries(r.restored).map(([k, v]) => `${v} ${k}`).join(', '); S.restoreData = null; await loadAdmin(); render(); }
    else if (a === 'koboCheck') { const r = await api('/api/admin/kobo-check'); S.koboWho = r.username ? `The connection signs in to KoBo as "${r.username}". The form belongs to "${r.owner}". ${r.username === r.owner ? 'Same account, so writing approved or on-hold status should work.' : 'Different account: writing status needs edit permission on the form for this account.'}` : 'Could not read the KoBo account.'; render(); }
    else if (a === 'refreshNow') { t.disabled = true; const r = await api('/api/admin/refresh', { method: 'POST' }); if (r && r.on_hold) toast('Reading KoBo once. The numbers update in a few minutes.'); await loadField(); await loadAdmin(); render(); }
  } catch (er) { alert(er.message); }
});
async function downloadFile(path, name) {
  const res = await fetch(path, { headers: { 'x-access-code': S.code } });
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob(); const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
}
document.addEventListener('change', async (e) => {
  if (S.tab === 'usage' && S.usMode === 'explorer' && uxChange(e)) return;
  if (e.target.id === 'bvFrom' || e.target.id === 'bvTo') { S.bv[e.target.id === 'bvFrom' ? 'from' : 'to'] = e.target.value; render(); return; }
  if (e.target.id === 'tkReg' || e.target.id === 'tkPer') { const v = e.target.value; e.target.value = ''; if (v) openDetail((e.target.id === 'tkReg' ? 'region:' : 'person:') + v); return; }
  if (e.target.id === 'bvDesk') { try { store.set('kf_desk', e.target.value); } catch { /* ignore */ } render(); return; }
  if (e.target.dataset && e.target.dataset.opst) { bvSaveOps(S.bv.ops.map((x) => (x.id === e.target.dataset.opst ? { ...x, status: e.target.value } : x))); return; }
  if (e.target.id === 'bxFile') { const file = e.target.files && e.target.files[0]; if (file) { const B = (S.bx ||= {}); try { const jwk = JSON.parse(await file.text()); B.fpMine = await BoxCrypto.fingerprintOfJwk(jwk); B.jwk = jwk; B.bad = B.fpMine !== B.key.fp; B.msg = B.bad ? 'This is not the current key. Messages locked with this key code can be opened; the others stay locked.' : ''; await boxDecryptAll(); render(); await boxAutoSave(); } catch { B.msg = 'That file is not a key file.'; B.bad = true; } render(); } return; }
  if (e.target.id === 'bxAuto') { boxSetPrefs({ auto: e.target.checked }); if (e.target.checked) { await boxAutoSave(); } render(); return; }
  if (e.target.id === 'bxAutoNames') { boxSetPrefs({ names: e.target.checked }); render(); return; }
  if (e.target.id === 'bxFilter') { S.bx.filter = e.target.value; render(); return; }
  if (e.target.id === 'bxMonths') { S.bx.months = Number(e.target.value); await loadBoxED(); return; }
  if (e.target.id === 'mpReg') { S.mp.f.region = e.target.value; S.mp.sel = null; S.mp.vb = null; render(); return; }
  if (e.target.id === 'mpArm') { S.mp.f.arm = e.target.value; S.mp.vb = null; render(); return; }
  if (e.target.id === 'mpSt') { S.mp.f.status = e.target.value; S.mp.vb = null; render(); return; }
  if (e.target.id === 'mpToday') { S.mp.f.today = e.target.checked; S.mp.vb = null; render(); return; }
  if (e.target.id === 'mpChk') { S.mp.f.check = e.target.checked; S.mp.vb = null; render(); return; }
  if (e.target.id === 'bvReg') { S.bv.region = e.target.value; S.bv.partner = 'all'; S.bv.row = null; render(); return; }
  if (e.target.id === 'bvPar') { S.bv.partner = e.target.value; S.bv.region = 'all'; S.bv.row = null; render(); return; }
  if (e.target.id === 'bvView') { const v = bvViews()[Number(e.target.value)]; if (v) { Object.assign(S.bv, v.f); render(); } return; }
  if (e.target.id === 'bvAud') { S.bv.aud = e.target.value; S.bv.upd = null; render(); return; }
  if (e.target.id === 'bvEdMail') { S.bv.edMail = e.target.checked; try { await api('/api/bridge/milestones', { method: 'POST', body: { ed_email: e.target.checked } }); toast('Saved'); } catch (err) { alert(err.message); } return; }
  if (e.target.dataset && e.target.dataset.msd) { const list = S.br.milestones.map((m) => ({ ...m, date: m.id === e.target.dataset.msd ? e.target.value : m.date })); try { await api('/api/bridge/milestones', { method: 'POST', body: { milestones: list } }); await loadBridge(true); } catch (err) { alert(err.message); } return; }
  if (e.target.dataset && e.target.dataset.ms) { const list = S.br.milestones.map((m) => ({ ...m, status: m.id === e.target.dataset.ms ? e.target.value : m.status })); try { await api('/api/bridge/milestones', { method: 'POST', body: { milestones: list } }); await loadBridge(true); } catch (err) { alert(err.message); } return; }
  if (e.target.id === 'langSel') { store.set('kf_lang', e.target.value); store.set('kf_lang_seen', '1'); location.reload(); return; }
  if (e.target.dataset && e.target.dataset.lyh) { const [r, k] = e.target.dataset.lyh.split(':'); const E = S.lyEdit[r]; const h = new Set(E.hidden); e.target.checked ? h.delete(k) : h.add(k); E.hidden = [...h]; return; }
  if (e.target.id === 'themeSel') { setTheme(e.target.value); return; }
  if (e.target.id === 'nrRegion') { S.nr.region = e.target.value; S.nr.open = null; S.nr.doc = null; await loadNarr(); return; }
  if (e.target.id === 'dfField') { (S.cl ||= {}).editField = e.target.value; render(); return; }
  if (e.target.dataset?.rc !== undefined && S.rep?.edit) { const k = e.target.dataset.rc; const H = new Set(S.rep.edit.hidden || []); if (e.target.checked) H.delete(k); else H.add(k); S.rep.edit.hidden = [...H]; repSync(); render(); return; }
  if (e.target.dataset?.rf !== undefined && S.rep) { S.rep.formats[e.target.dataset.rf] = e.target.checked; return; }
  if (e.target.dataset?.hq) { const f = e.target.dataset.f; const body = { action: 'update', id: e.target.dataset.hq, [f]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }; try { await api('/api/admin/hq-users', { method: 'POST', body }); S.hqMsg = 'Saved.'; } catch (err) { S.hqMsg = err.message; } await loadAdmin(); render(); return; }
  if (e.target.dataset?.rr !== undefined && S.recRows) { const r = S.recRows[Number(e.target.dataset.rr)]; const f = e.target.dataset.f; if (r) { r[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (f === 'role' && r.role === 'hq') r.region = ''; S.recDirty = true; if (f === 'active' || f === 'role') render(); else { const tr = e.target.closest('tr'); if (tr) tr.dataset.q = (r.name + ' ' + r.email + ' ' + r.role + ' ' + r.region).toLowerCase(); } } return; }
  if (e.target.id === 'phDate') { S.phDate = e.target.value; S.ph = null; render(); await loadPhones(); render(); return; }
  if (e.target.id === 'phRegion') { S.phRegion = e.target.value; S.ph = null; render(); await loadPhones(); render(); return; }
  if (e.target.dataset?.pl && S.plan && S.plan.plan.status !== 'locked') { readDraftFromDom(); render(); return; }
  if (e.target.dataset?.dn) { S.dayNotes ||= {}; const d = e.target.dataset.d; (S.dayNotes[d] ||= {})[e.target.dataset.dn] = e.target.value; return; }
  if (e.target.id === 'restoreFile' && e.target.files[0]) {
    try { const f = e.target.files[0]; let text; if (/\.gz$/i.test(f.name)) text = await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text(); else text = await f.text(); S.restoreData = JSON.parse(text); if (S.restoreData.format !== 'kf4-backup-1') throw new Error('not a backup'); } catch { S.restoreData = null; S.backupMsg = 'That file is not a KiuFunza backup.'; }
    render(); return;
  }
  if (e.target.dataset?.ffile && e.target.files[0]) { const f = e.target.files[0]; const buf = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192)); const b64 = btoa(bin); const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16); (S.formFile ||= {})[e.target.dataset.ffile] = { name: f.name, b64, hash: h }; (S.formMsg ||= {})[e.target.dataset.ffile] = ''; render(); return; }
  if (e.target.id === 'mcTpl' && e.target.value) { const tp = S.msg.data.templates.find((x) => x.id === e.target.value); msRead(); S.msg.draft.subject = tp.subject; S.msg.draft.body = tp.body; render(); return; }
  if (e.target.name === 'mcWhen') { msRead(); render(); return; }
  if (e.target.dataset?.mreg || e.target.dataset?.mpe || e.target.id?.startsWith('mcR-')) { msRead(); render(); return; }
  if (e.target.dataset?.dsel) { const id = Number(e.target.dataset.dsel); const C = S.cl; const g0 = (i) => document.getElementById(i); if (g0('dfSchool')) C.form = { kind: g0('dfKind').value, school: g0('dfSchool').value.trim(), date: g0('dfDate').value, grade: g0('dfGrade').value, stuid: g0('dfStu').value.trim(), dups: g0('dfDups').checked }; const rs0 = g0('dfReason'); if (rs0) C.reasonDraft = rs0.value; C.sel = (C.sel || []).filter((x) => x !== id); if (e.target.checked) C.sel.push(id); render(); return; }
  if (e.target.dataset && 'qaper' in e.target.dataset) { S.qa = { ...S.qa, period: e.target.value }; render(); return; }
  const tf = e.target.dataset?.tf; if (tf) { const [id, k] = tf.split(':'); S.tbl[id].f[k] = e.target.value; tblSave(id); render(); return; }
  const qf = e.target.dataset?.qf; if (qf) { S.qf[qf] = e.target.value; store.set(memKey('qf'), JSON.stringify(S.qf)); render(); return; }
  if (e.target.id === 'startSel') { store.set('kf_start:' + roleKey() + ':' + (S.who.id ?? S.who.name), e.target.value || null); return; }
  if (e.target.dataset?.psm) { const [school, g, sid] = e.target.dataset.psm.split(':'); try { await api('/api/pilot', { method: 'POST', body: { action: 'sampler', school, grade: g, staff_id: sid, on: e.target.checked } }); } catch (er) { alert(er.message); } await loadPilot(); return; }
  if (e.target.dataset?.psl) { const [school, g] = e.target.dataset.psl.split(':'); try { await api('/api/pilot', { method: 'POST', body: { action: 'sampling_lead', school, grade: g, staff_id: e.target.value || null } }); } catch (er) { alert(er.message); } await loadPilot(); return; }
  if (e.target.dataset?.ps) { const [school, sid] = e.target.dataset.ps.split(':'); try { await api('/api/pilot', { method: 'POST', body: { action: 'support', school, staff_id: sid, grade: e.target.value || null } }); } catch (er) { alert(er.message); } await loadPilot(); return; }
  if (e.target.dataset?.pg) { const [school, sid] = e.target.dataset.pg.split(':'); try { await api('/api/pilot', { method: 'POST', body: { action: 'grade', school, staff_id: sid, grade: e.target.value && e.target.value !== '0' ? e.target.value : null } }); } catch (er) { alert(er.message); } await loadPilot(); return; }
  if (e.target.id === 'payYear') { await loadPayments(e.target.value); return; }
  if (e.target.id === 'viewAsSel') { await setViewAs(e.target.value); return; }
  if (e.target.id === 'yearSel') { S.year = e.target.value; S.allSchools = null; S.workCache = {}; S.linked = null; await go(); }
  else if (e.target.id === 'planRegion') { S.draft = null; S.dayNotes = null; await loadPlan(e.target.value); render(); }
  else if (e.target.id === 'exLga') { S.explore.lga = e.target.value; render(); }
});
document.addEventListener('input', (e) => {
  if (e.target.dataset?.dpn !== undefined) { dpnPreview(e.target); return; }
  if (e.target.id === 'repFilter' && S.rep?.edit) { S.rep.edit.filter = e.target.value; const el = document.getElementById('repTable'); if (el) el.innerHTML = repTable(); return; }
  if (e.target.id === 'actQ') { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('tr[data-q]').forEach((tr) => { tr.hidden = Boolean(q) && !tr.dataset.q.includes(q); }); return; }
  if (e.target.id === 'recQ') { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('tr[data-ri]').forEach((tr) => { tr.hidden = Boolean(q) && !tr.dataset.q.includes(q); }); return; }
  if (e.target.dataset?.rr !== undefined && S.recRows && e.target.type !== 'checkbox') { const r = S.recRows[Number(e.target.dataset.rr)]; if (r) { r[e.target.dataset.f] = e.target.value; S.recDirty = true; } return; }
  if (e.target.id === 'gs') { doSearch(e.target.value); return; }
  const tq = e.target.dataset?.tq; if (tq) { S.tbl[tq].q = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector(`[data-tq="${tq}"]`); if (el) { el.focus(); el.setSelectionRange(pos, pos); } return; }
  if (e.target.dataset?.qf === 'q') { S.qf.q = e.target.value; const pos = e.target.selectionStart; render(); const el = document.querySelector('[data-qf="q"]'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } return; } if (e.target.id === 'exQ') { S.explore.q = e.target.value; const pos = e.target.selectionStart; render(); const el = $('#exQ'); el.focus(); el.setSelectionRange(pos, pos); } });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDetail(); if (e.key === 'Enter' && e.target.id === 'code') document.querySelector('[data-act="login"]').click(); });

(async function boot() {
  setTimeout(() => { checkAlerts(); }, 1500);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  try { S.cfg = await api('/api/config'); applyBrand(); } catch { $('#app').innerHTML = '<div class="banner bad">Cannot reach the server.</div>'; return; }
  { const m = /[#&?]code=([A-Za-z0-9]{6,8})/.exec(location.hash + location.search); if (m) { store.set('kf_code', m[1].toUpperCase()); try { history.replaceState(null, '', location.pathname); } catch {} } }
  const saved = store.get('kf_code');
  if (saved) { S.code = saved; try { S.who = (await api('/api/login')).who; } catch (e) { S.who = null; if (e && (e.status === 401 || e.status === 403)) { S.code = null; store.set('kf_code', null); } else { $('#app').innerHTML = '<div class="banner bad">Cannot reach the server right now. Your code is kept. <button class="btn sm" onclick="location.reload()">Try again</button></div>'; return; } } }
  if (!S.who) { loginScreen(); return; }
  const asHash = /^#as=(\w+)(?:\/(\w+))?$/.exec(location.hash);
  if (asHash && S.who.role === 'hq') { S.tab = 'hq'; await go(); history.replaceState(null, '', location.pathname); await setViewAs(asHash[1]); if (asHash[2]) { S.tab = asHash[2]; if (S.tab === 'plan') await loadPlan(); render(); } return; }
  await go();
  { const m = /^#(?:go=)?([a-z]{2,14})(?:\.(\w+))?$/.exec(location.hash); if (m && TABS[roleKey()] && TABS[roleKey()].some((t) => t[0] === m[1])) { if (m[2] === 'mine' || m[2] === 'overdue') S.qf = { q: '', type: '', sev: '', region: '', st: m[2] === 'mine' ? 'mine' : 'open' }; try { history.replaceState(null, '', location.pathname); } catch { /* ignore */ } await selectTab(m[1]); } }
})();

setInterval(() => { if (S.who && S.who.role === 'hq' && !S.viewAs && !document.hidden) loadBridge(false); }, 300e3);

// ---------- connection dot (green online, red offline) ----------
(() => {
  const dot = document.getElementById('net'); if (!dot) return;
  const set = (on) => { dot.classList.toggle('on', on); const t = on ? 'Online' : 'Offline: showing the last saved data'; dot.title = t; dot.setAttribute('aria-label', t); };
  const ping = async () => { if (!navigator.onLine) return set(false); try { const r = await fetch('/manifest.json?ping=' + Date.now(), { cache: 'no-store' }); set(r.ok || r.status < 500); } catch { set(false); } };
  addEventListener('online', ping); addEventListener('offline', () => set(false)); setInterval(ping, 30000); ping();
})();

(function () { const el = document.getElementById('tdate'); if (!el) return; const t = () => { const d = new Date(Date.now() + 3 * 3600e3); const f = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(d); const g = (t) => (f.find((x) => x.type === t) || {}).value || ''; el.innerHTML = `<span class="dw">${g('weekday')} </span>${g('day')} ${g('month')}`; el.title = 'Today, East Africa Time'; }; t(); setInterval(t, 60000); })();

if (store.get('kf_lang') === 'sw' && window.swStart) window.swStart();
