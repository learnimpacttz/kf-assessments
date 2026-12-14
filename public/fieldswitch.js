// The field-work switch on screen: the "On hold" bar, greyed buttons for what a person cannot do just now, and the
// switch page in Admin. The server enforces all of it (src/field.js); this file only shows it.
// Loaded before app.js; it uses S, api, esc, store, toast, render and loadAdmin from there when called.

// buttons that change something, and who may still use them on hold (the same classes as HOLD_RULES on the server)
const HOLD_ACTS = {
  on: ['react', 'qRemind', 'submitPlan', 'saveDraft', 'notice', 'applyChange', 'cvAway', 'cvConfirm', 'cvLeave', 'cvReview', 'cvRow', 'cvSave', 'nrSave', 'pilLead', 'pilSpread', 'askSend', 'askAct', 'dmSend', 'uxSend',
    'nwSave', 'nwSend', 'nwSchedule', 'nwPublish', 'nwDelete', 'nwPin', 'nwPolish', 'aiDraft', 'repNews', 'msSend', 'msJob', 'msTest', 'msPreview', 'msPolish', 'msBuiltin', 'msTplSave', 'msTplOk', 'msTplDel',
    'bvOpAdd', 'bvOpDel', 'bxSend', 'qaRaise', 'fuSend', 'fuTest', 'sendTest', 'pushTest', 'stSave', 'stDel', 'calsyncOn', 'calsyncOff', 'calsyncRun', 'formJobArm', 'formJobCancel', 'formJobRun', 'fmDeploy', 'fmRehearse', 'fmRollback', 'devAssign', 'practiceClear'],
  chain: ['qOpen', 'qSubmit', 'qApprove', 'qClose', 'koboStatus', 'dlSuggest', 'dlAct', 'dlGo', 'resuggest', 'ntAdd', 'ntAct'],
  admin: ['refreshNow', 'repSave', 'repDelete', 'bvSave', 'hqAdd', 'hqReissue', 'hqEmail', 'hqShared', 'leadSet', 'rosterAdd', 'rosterAlias', 'rosterReissue', 'rosterRemove', 'rosterRestore', 'rosterSave', 'rosterUnalias', 'gvCreate', 'gvAct', 'saveRec',
    'backupMail', 'backupNow', 'bxPublish', 'bxLive', 'bxMark', 'bxDel', 'qaRefresh'],
  switch: ['restoreKey', 'restoreRun'],
};
// boxes and drop-downs that save as soon as they are changed
const HOLD_INPUTS = { on: '[data-pl],[data-dn],[data-opst],[data-ms],[data-msd],#bvEdMail', admin: 'select[data-hq],input[data-hq]' };
const HOLD_RULE_OF = Object.fromEntries(Object.entries(HOLD_ACTS).flatMap(([rule, acts]) => acts.map((a) => [a, rule])));
const HOLD_MSG = 'Field work is on hold. Nothing was changed.';

const fwState = () => (typeof S === 'undefined' ? null : S.who ? S.field : S.pub && S.pub.on_hold ? { on: false, data_as_of: S.pub.on_hold.data_as_of, you: { view_only: true } } : null);
const fwHeld = () => { const f = fwState(); return Boolean(f && f.on === false); };
const fwMay = (rule) => { if (!fwHeld()) return true; const y = fwState().you || {}; return (rule === 'admin' && Boolean(y.admin)) || (rule === 'chain' && Boolean(y.chain)) || (rule === 'switch' && Boolean(y.switch)); };
const fwWhen = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' });

async function loadField() {
  const was = fwHeld();
  if (S.who && !isGuest()) { try { S.field = await api('/api/field'); } catch { /* keep what we had */ } } else S.field = null;
  fwPaint();
  return was !== fwHeld();
}

function fwPaint() {
  const head = document.querySelector('header.top'); if (!head) return;
  let bar = document.getElementById('holdbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'holdbar'; bar.setAttribute('role', 'status'); head.appendChild(bar);
    new ResizeObserver(fwSide).observe(head); }
  const held = fwHeld(); bar.hidden = !held; document.body.classList.toggle('onhold', held);
  if (held) {
    const f = fwState(); const y = f.you || {};
    const data = f.reading ? 'Taking a last reading from KoBo.' : f.data_as_of ? `Data as of ${fwWhen(f.data_as_of)}.` : '';
    const you = y.view_only ? 'You can look, but you cannot add or change anything.' : y.chain ? 'You can still correct or delete records.' : '';
    const html = `<b>On hold.</b> <span>${data}</span> <span class="hb-you">${you}</span>`;
    if (bar.dataset.html !== html) { bar.dataset.html = html; bar.innerHTML = html; }
  }
  fwSide(); fwApply();
}

// the HQ side menu is fixed under the header, which is taller while the bar shows
function fwSide() { const side = document.getElementById('side'), head = document.querySelector('header.top'); if (side && head) side.style.top = fwHeld() ? head.offsetHeight + 'px' : ''; }

// grey out what this person cannot do just now, and give it back when they can
function fwApply() {
  document.querySelectorAll('[data-held]').forEach((el) => { if (!fwMay(el.dataset.held)) return; el.disabled = false; el.removeAttribute('data-held'); el.removeAttribute('aria-disabled'); el.removeAttribute('title'); });
  if (!fwHeld()) return;
  for (const rule of ['on', 'chain', 'admin', 'switch']) {
    if (fwMay(rule)) continue;
    const sel = [...(HOLD_ACTS[rule] || []).map((a) => `[data-act="${a}"]`), HOLD_INPUTS[rule]].filter(Boolean).join(',');
    document.querySelectorAll(sel).forEach((el) => { if (el.dataset.held) return; el.dataset.held = rule; el.disabled = true; el.setAttribute('aria-disabled', 'true'); el.title = 'Field work is on hold'; });
  }
}
let fwQueued = false;
new MutationObserver(() => { if (fwQueued) return; fwQueued = true; setTimeout(() => { fwQueued = false; if (fwHeld()) fwApply(); }, 0); }).observe(document.documentElement, { childList: true, subtree: true });
// things that are not buttons can carry an action too: stop those before app.js sees the click
document.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-act]'); const rule = t && HOLD_RULE_OF[t.dataset.act]; if (rule && !fwMay(rule)) { e.preventDefault(); e.stopImmediatePropagation(); toast(HOLD_MSG); } }, true);

// on hold, nothing asks a person to act, except HQ reviewers for the corrections they can still make
function fwNeeds(items) {
  if (!fwHeld()) return items;
  const chain = Boolean(fwState().you?.chain);
  return items.filter((x) => ['news', 'boxed'].includes(x.btn.tab) || (chain && ['allq', 'clean'].includes(x.btn.tab)));
}

// ---------- the switch page (Admin, Field work) ----------
const FW_OPEN = [['queries', 'Queries waiting for an answer'], ['reviews', 'Answers waiting to be checked'], ['corrections', 'Data cleaning requests not finished'], ['mismatches', 'Open checks where the numbers do not match'], ['coverage', 'Coverage days waiting for an answer'], ['messages', 'Messages not yet sent']];
const fwNames = (list) => list.join(' and ');

function fieldSwitchCard(a) {
  const w = a.fw; if (!w) return '<div class="card"><h3>Field work</h3><div class="sub">Loading…</div></div>';
  const on = w.on; const can = Boolean(w.you && w.you.switch);
  const state = `<div class="card fw-now ${on ? 'on' : 'off'}">
    <div class="fw-word">${on ? 'Field work is ON' : 'Field work is OFF (on hold)'}</div>
    <div class="sub">${on ? 'KoBo is read, alerts and emails go out, and the field team works in the system.' : `Nothing new comes in and nothing chases anyone. Everything stays open to read.`}</div>
    ${w.since ? `<div class="fw-meta">${on ? 'Switched on' : 'Switched off'} ${esc(fwWhen(w.since))} by ${esc(w.by || '')}${w.reason ? ': ' + esc(w.reason) : ''}</div>` : ''}
    ${!on ? `<div class="fw-meta">${w.reading ? 'Reading KoBo now. This takes a few minutes.' : w.data_as_of ? 'Data as of ' + esc(fwWhen(w.data_as_of)) + '.' : ''}</div>` : ''}
    ${!on && w.pull_error ? `<div class="banner bad">KoBo did not answer yet: ${esc(w.pull_error)}. It keeps trying for half an hour.</div>` : ''}
    ${!on && w.last_pull && w.last_pull.ok === false ? `<div class="banner bad">The last reading from KoBo did not finish: ${esc(w.last_pull.error || '')} Press Sync now to try again.</div>` : ''}
    ${!on && w.last_pull && w.last_pull.backup_error ? `<div class="banner bad">The backup at switch-off did not work: ${esc(w.last_pull.backup_error)}. Take one under Data safety.</div>` : ''}
    ${on && w.rereading ? '<div class="banner">Reading this year again from KoBo. Alerts and emails start when it is done.</div>' : ''}
  </div>`;
  const msg = S.fwMsg && (S.fwBad || w.reading || w.rereading) ? `<div class="banner ${S.fwBad ? 'bad' : ''}">${esc(S.fwMsg)}</div>` : '';
  const who = `<div class="card"><h3>${on ? 'Switch off' : 'Switch on'}</h3><div class="sub">Only ${esc(fwNames(w.holders || []))} can do this, signed in with their own code.</div></div>`;
  let act = who;
  if (can && on) {
    const open = w.open || {};
    act = `<div class="card"><h3>Switch field work off</h3><div class="sub">Still open now. These do not stop the switch; they are written down.</div>
      <table class="kv fw-open"><tbody>${FW_OPEN.map(([k, t]) => `<tr><td>${t}</td><td class="num">${Number(open[k] || 0)}</td></tr>`).join('')}</tbody></table>
      <p class="m">When you switch off, the system reads KoBo one last time, adds up the numbers and takes a backup. The field team can then look but not change anything.</p>
      <label class="fw-l">Why are you switching off?<input id="fwWhy" maxlength="300" placeholder="For example: field work has ended"></label>
      <button class="btn" data-act="fwOff">Switch field work off</button>${msg}</div>`;
  } else if (can) {
    const held = w.held || []; const past = w.field_end && w.today > w.field_end;
    act = `<div class="card"><h3>Switch field work on</h3><div class="sub">First the system checks that KoBo answers. Then it reads this year again in full, so changes made in KoBo during the hold are not missed.</div>
      ${past ? `<div class="banner bad">This round's school visits ended on ${esc(dayName(w.field_end))}. The switch does not set up a new round: dates, staff list, targets and forms stay as they are.</div>` : ''}
      ${held.length ? `<h4 class="fw-h">Messages held while off (${held.length}). Choose for each one.</h4>${held.map((h) => `<div class="fw-held"><div><b>${esc(h.title)}</b><div class="m">${esc(h.kind)} · was due ${esc(fwWhen(h.due_at))} · to ${esc(h.to)}</div></div>
        <select data-fwd="${esc(h.id)}" aria-label="What to do with ${esc(h.title)}"><option value="">Choose…</option><option value="send">Send now</option><option value="drop">Do not send (keep it)</option></select></div>`).join('')}` : '<p class="m">No messages are waiting.</p>'}
      <label class="fw-l">Why are you switching on?<input id="fwWhy" maxlength="300" placeholder="For example: a follow-up visit"></label>
      <button class="btn" data-act="fwOn">Check KoBo and switch on</button>${msg}</div>`;
  } else act += msg;
  const log = (w.log || []).length ? `<div class="card"><h3>History</h3><div class="tbl"><table><thead><tr><th>When</th><th>Who</th><th>Switched</th><th>Why</th></tr></thead><tbody>${w.log.map((l) => `<tr><td>${esc(fwWhen(l.at))}</td><td>${esc(l.by)}</td><td><span class="pill ${l.to === 'on' ? 'good' : 'warn'}">${l.to === 'on' ? 'ON' : 'OFF'}</span></td><td>${esc(l.reason || '')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  return `<div class="fw">${state}${act}${log}</div>`;
}

async function fwReload() { try { S.adm.fw = await api('/api/admin/field'); } catch { /* keep what we had */ } await loadField(); render(); }
document.addEventListener('click', async (e) => {
  const t = e.target.closest && e.target.closest('[data-act="fwOff"],[data-act="fwOn"]'); if (!t || t.disabled) return;
  const off = t.dataset.act === 'fwOff'; const reason = (document.getElementById('fwWhy')?.value || '').trim();
  const body = { action: off ? 'off' : 'on', reason };
  if (off) {
    if (reason.length < 5) { toast('Write why first'); document.getElementById('fwWhy')?.focus(); return; }
    if (!confirm('Switch field work OFF? The field team will only be able to look, and no alerts or emails will go to them.')) return;
  } else {
    body.decisions = {}; document.querySelectorAll('[data-fwd]').forEach((s) => { if (s.value) body.decisions[s.dataset.fwd] = s.value; });
    const left = document.querySelectorAll('[data-fwd]').length - Object.keys(body.decisions).length; if (left) { toast(`Choose for ${left} held message${left > 1 ? 's' : ''} first`); return; }
    if (!confirm('Switch field work ON? KoBo is read again and alerts and emails start.')) return;
  }
  t.disabled = true; S.fwMsg = off ? 'Switching off…' : 'Checking KoBo…'; S.fwBad = false; t.insertAdjacentHTML('afterend', `<div class="banner">${S.fwMsg}</div>`);
  try { await api('/api/admin/field', { method: 'POST', body }); S.fwMsg = off ? 'Field work is off. The last reading from KoBo runs now.' : 'Field work is on. This year is being read again.'; }
  catch (err) { S.fwMsg = err.message; S.fwBad = true; }
  await fwReload();
});

// keep the bar right on screens that stay open
setInterval(async () => {
  if (!S.who || document.hidden) return;
  const reading = S.field && (S.field.reading || (S.adm?.fw?.rereading));
  S.fwTick = (S.fwTick || 0) + 1; if (!reading && S.fwTick % 6) return; // every 20 seconds while reading, else every 2 minutes
  const flipped = await loadField();
  if (S.tab === 'admin' && S.admSub === 'field' && reading && !document.activeElement?.closest?.('#app input, #app select')) await fwReload(); else if (flipped) render();
}, 20000);
