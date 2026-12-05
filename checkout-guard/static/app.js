// Checkout Guard demo front end (vanilla JS, no build step).
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const eur = (x) =>
  '€' + Number(x).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x) => Math.round(x * 100) + '%';

let CFG = null,
  STATE = null,
  stripe = null,
  elements = null,
  busy = false;

async function api(path, body) {
  const opts =
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  const r = await fetch(path, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3500);
}

async function refresh(state) {
  STATE = state || (await api('/api/state'));
  render();
}
function render() {
  renderCard();
  renderBank();
  renderSettings();
  renderChat();
  renderOrders();
  renderPhone();
  renderRoutine();
  renderApiLog();
}

// ---------------- header ----------------
function renderChips() {
  const chip = (on, text) => `<span class="chip ${on ? 'on' : 'off'}">${esc(text)}</span>`;
  $('#chips').innerHTML =
    chip(CFG.stripe_enabled, CFG.stripe_enabled ? 'Stripe: test mode' : 'Stripe: simulated') +
    chip(
      CFG.claude_enabled,
      CFG.claude_enabled ? `Claude: ${CFG.claude_model}` : 'Claude: offline (built-in agent)',
    ) +
    `<span class="chip">Risk model: ${esc(CFG.risk_model)}</span>`;
}

// ---------------- 1. card ----------------
function renderCard() {
  const box = $('#card-box'),
    c = STATE.card;
  if (c) {
    box.dataset.mounted = '';
    box.innerHTML = `<div class="card-visual"><div class="sub">${c.simulated ? 'Demo card · no real money' : 'Saved with Stripe · test mode'}</div>
      <div class="num">${esc(c.label)}</div><div class="sub">${esc(STATE.consumer)}</div></div>
      <p class="muted small">Claude pays with this card. Your app never sees the full number: Stripe stores it.</p>
      <button class="link" id="card-remove">Replace card</button>`;
    $('#card-remove').onclick = async () => refresh((await api('/api/card/remove', {})).state);
    return;
  }
  if (CFG.stripe_enabled) {
    if (box.dataset.mounted === '1') return;
    box.dataset.mounted = '1';
    mountPaymentElement(box);
  } else {
    box.innerHTML = `<p class="muted">Add Stripe test keys to collect a real (test) card. For now:</p>
      <button class="btn primary full" id="demo-card">Use demo card · Visa •••• 4242</button>`;
    $('#demo-card').onclick = async () => refresh((await api('/api/card/demo', {})).state);
  }
}

async function mountPaymentElement(box) {
  box.innerHTML = `<div id="payment-element"></div>
    <button class="btn primary full" id="save-card">Save card securely with Stripe</button>
    <p class="hint">Test mode: card <b>4242 4242 4242 4242</b>, any future date, any CVC.</p><p class="error" id="card-error"></p>`;
  try {
    const { client_secret } = await api('/api/card/setup-intent', {});
    elements = stripe.elements({
      clientSecret: client_secret,
      appearance: { theme: 'stripe', variables: { colorPrimary: '#635bff' } },
    });
    elements.create('payment').mount('#payment-element');
  } catch (e) {
    $('#card-error').textContent = e.message;
    return;
  }
  $('#save-card').onclick = async () => {
    const btn = $('#save-card');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    const { error, setupIntent } = await stripe.confirmSetup({
      elements,
      redirect: 'if_required',
      confirmParams: { return_url: location.href.split('?')[0] },
    });
    if (error) {
      $('#card-error').textContent = error.message;
      btn.disabled = false;
      btn.textContent = 'Save card securely with Stripe';
      return;
    }
    await finishSetup(setupIntent.id);
  };
}
async function finishSetup(id) {
  const res = await api('/api/card/confirm', { setup_intent_id: id });
  toast('Card connected ✓');
  refresh(res.state);
}

// ---------------- 2. purchase history ----------------
function renderBank() {
  const b = STATE.bank,
    demo = b.source.startsWith('Demo');
  $('#bank-box').innerHTML = `<div class="bank-src"><b>${esc(b.source)}</b><br>
      <span class="muted small">${b.purchases} purchases · ${b.merchants} merchants. Both AIs learn ${STATE.consumer === 'you' ? 'your' : esc(STATE.consumer) + "'s"} habits from this.</span></div>
    <button class="btn full" id="obp-import" ${CFG.obp_configured ? '' : 'disabled'}>🏦 Import from Open Bank Project</button>
    ${CFG.obp_configured ? '' : `<p class="hint">Add OBP_USERNAME, OBP_PASSWORD and OBP_CONSUMER_KEY to .env to connect.</p>`}
    <button class="btn full" id="csv-upload">📄 Upload bank statement (CSV)</button>
    ${demo ? '' : `<button class="link" id="use-demo" style="margin-top:8px">Back to demo data</button>`}
    <p class="muted small">Statements are read on this computer only.</p>`;
  $('#obp-import').onclick = () =>
    bankAction('Importing from Open Bank Project…', () => api('/api/bank/obp/import', {}));
  $('#csv-upload').onclick = () => $('#csv-file').click();
  if (!demo)
    $('#use-demo').onclick = () =>
      bankAction('Loading demo data…', () => api('/api/bank/demo', {}));
}
async function bankAction(msg, fn) {
  toast(msg);
  try {
    const res = await fn();
    refresh(res.state);
    if (res.imported)
      toast(
        `Imported ${res.imported.purchases} purchases from ${res.imported.merchants} merchants (${res.imported.months} months)`,
      );
  } catch (e) {
    toast("Couldn't import: " + e.message);
  }
}
async function uploadCSV(file) {
  const fd = new FormData();
  fd.append('file', file);
  await bankAction('Reading statement…', async () => {
    const r = await fetch('/api/bank/csv', { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  });
}

// ---------------- 3 & 4. settings ----------------
let settingsBound = false;
function renderSettings() {
  const s = STATE.settings;
  if (!settingsBound) bindSettings();
  for (const k of ['autonomy', 'spend_cap', 'warn', 'verify', 'cancel'])
    if (document.activeElement !== $('#' + k)) $('#' + k).value = s[k];
  document
    .querySelectorAll('#measure button')
    .forEach((b) => b.classList.toggle('active', b.dataset.m === s.measure));
  updateSettingLabels();
}
function currentSettings() {
  return {
    autonomy: +$('#autonomy').value,
    spend_cap: +$('#spend_cap').value,
    warn: +$('#warn').value,
    verify: +$('#verify').value,
    cancel: +$('#cancel').value,
  };
}
function updateSettingLabels() {
  const s = currentSettings(),
    lvl = STATE.levels[s.autonomy],
    m = STATE.settings.measure;
  $('#level-name').textContent = `Level ${s.autonomy}: ${lvl.name}`;
  $('#level-desc').textContent = lvl.desc;
  $('#cap-val').textContent = '€' + s.spend_cap;
  $('#cap-field').style.opacity = s.autonomy === 2 ? 1 : 0.45;
  const unit = m === 'probability' ? '%' : ' / 100';
  for (const k of ['warn', 'verify', 'cancel']) $('#' + k + '-val').textContent = s[k] + unit;
  $('#measure-help').textContent =
    m === 'probability'
      ? 'Thresholds apply to how likely the payment is to be fraud.'
      : 'Thresholds apply to the risk score: likelihood × amount, so the money at stake counts.';
  $('#band').innerHTML = bandHTML(s, true);
}
function bandHTML(s, labels) {
  const z = [
    ['none', s.warn, 'Pay silently'],
    ['warn', s.verify - s.warn, 'Warn'],
    ['verify', s.cancel - s.verify, 'Verify'],
    ['cancel', 100 - s.cancel, 'Cancel'],
  ];
  return z
    .map(
      ([k, w, l]) =>
        `<div class="z-${k} zone" style="width:${Math.max(w, 0)}%">${labels && w >= 13 ? l : ''}</div>`,
    )
    .join('');
}
function bindSettings() {
  settingsBound = true;
  const order = ['warn', 'verify', 'cancel'];
  for (const k of ['autonomy', 'spend_cap', ...order]) {
    $('#' + k).addEventListener('input', () => {
      if (order.includes(k)) {
        // keep warn ≤ verify ≤ cancel while dragging
        const i = order.indexOf(k),
          v = +$('#' + k).value;
        order.forEach((o, j) => {
          if (j < i && +$('#' + o).value > v) $('#' + o).value = v;
          if (j > i && +$('#' + o).value < v) $('#' + o).value = v;
        });
      }
      updateSettingLabels();
    });
    $('#' + k).addEventListener('change', saveSettings);
  }
  document
    .querySelectorAll('#measure button')
    .forEach((b) => (b.onclick = () => saveSettings({ measure: b.dataset.m })));
}
async function saveSettings(extra) {
  const res = await api('/api/settings', {
    ...currentSettings(),
    ...(extra && extra.measure ? extra : {}),
  });
  refresh(res.state);
}

// ---------------- chat ----------------
function renderChat(typing) {
  const el = $('#chat');
  const msgs = STATE.chat.map((m) => `<div class="bubble ${m.role}">${esc(m.text)}</div>`).join('');
  el.innerHTML =
    msgs || `<div class="muted">Ask Claude to buy something, or try the buttons below.</div>`;
  if (typing)
    el.innerHTML += `<div class="bubble user">${esc(typing)}</div><div class="bubble assistant typing">${CFG.claude_enabled ? 'Claude is shopping…' : 'Shopping…'}</div>`;
  el.scrollTop = el.scrollHeight;
}
function setBusy(b) {
  busy = b;
  document.querySelectorAll('#quick button, #composer button').forEach((x) => (x.disabled = b));
}
async function send(text) {
  if (busy || !text.trim()) return;
  if (!STATE.card) toast('Tip: connect a card first so Claude can pay.');
  setBusy(true);
  renderChat(text);
  try {
    const res = await api('/api/chat', { message: text });
    refresh(res.state);
  } catch (e) {
    toast('Error: ' + e.message);
    refresh();
  } finally {
    setBusy(false);
  }
}
async function runScenario(name) {
  if (busy) return;
  setBusy(true);
  try {
    refresh((await api('/api/scenario/' + name, {})).state);
  } catch (e) {
    toast('Error: ' + e.message);
  } finally {
    setBusy(false);
  }
}

// ---------------- orders ----------------
const KIND = {
  paid: ['paid', 'b-paid', 'Paid'],
  needs_approval: ['pending', 'b-pending', 'Needs your approval'],
  needs_verification: ['pending', 'b-pending', 'Held: verify'],
  verifying: ['pending', 'b-pending', 'Verifying'],
  cancelled: ['stopped', 'b-stopped', 'Cancelled'],
  blocked: ['stopped', 'b-stopped', 'Blocked'],
  rejected: ['', 'b-neutral', 'You declined'],
  payment_failed: ['stopped', 'b-stopped', 'Payment failed'],
  no_card: ['', 'b-neutral', 'No card'],
};
const ACTION = {
  none: 'Low risk → pay silently',
  warn: 'Warn by text',
  verify: 'Verify with you',
  cancel: 'Cancel order',
};
function renderOrders() {
  const st = STATE.stats;
  $('#stats').textContent =
    `${st.paid} paid (${eur(st.paid_eur)}) · ${st.stopped} stopped (${eur(st.stopped_eur)}) · ${st.pending} waiting`;
  if (!STATE.orders.length) {
    $('#orders').innerHTML = `<div class="empty">No payments yet.</div>`;
    return;
  }
  $('#orders').innerHTML = STATE.orders.map(orderHTML).join('');
}
function orderHTML(o) {
  let [cls, badge, label] = KIND[o.status] || ['', 'b-neutral', o.status_label];
  if (o.status === 'paid' && o.risk_action === 'warn') {
    cls = 'warned';
  }
  const isProb = o.measure === 'probability';
  const mval = isProb ? Math.round(o.measure_value) + '%' : Math.round(o.measure_value) + '/100';
  const marker = Math.min(99.5, Math.max(0.5, o.measure_value));
  const factors = o.factors
    .map((f) => {
      const w = Math.min(Math.abs(f.llr) / 4, 1) * 50,
        left = f.llr >= 0 ? 50 : 50 - w;
      return `<div class="factor" title="${esc(f.reason)}"><span>${esc(f.factor)}</span><div class="fbar"><div class="mid"></div>
      <div class="fill" style="left:${left}%;width:${w}%;background:${f.llr >= 0 ? 'var(--bad)' : 'var(--good)'}"></div></div></div>`;
    })
    .join('');
  return `<div class="order ${cls}">
    <div class="top"><div><div class="title">${esc(o.item)}</div>
      <div class="meta">${esc(o.merchant)} · ${esc(o.time)} · ${esc(o.made_by)}</div></div>
      <div class="amount">${eur(o.amount)}</div></div>
    <div style="margin-top:8px"><span class="badge ${badge}">${esc(label)}</span><span class="meta">Policy: ${ACTION[o.risk_action]}${o.needs_approval && !['cancel', 'verify'].includes(o.risk_action) ? ' · needs approval under your autonomy setting' : ''}</span></div>
    <div class="meter">${bandHTML(o.thresholds, false)}<div class="marker" style="left:${marker}%"></div></div>
    <div class="nums"><span>Fraud probability <b>${pct(o.p)}</b></span><span>Risk score <b>${Math.round(o.score)}</b></span><span>€ at risk <b>${eur(o.eur_at_risk)}</b></span><span>Measured: <b>${mval}</b></span></div>
    ${o.note ? `<div class="note">${esc(o.note)}</div>` : ''}
    ${o.error ? `<div class="note">${esc(o.error)}</div>` : ''}
    <details class="why"><summary>Why?</summary>
      ${o.reasons.length ? `<b>Red flags</b><ul class="flags">${o.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      ${o.reassuring.length ? `<b>Looks like her</b><ul class="flags">${o.reassuring.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      <div style="margin-top:6px"><b>Evidence</b> <span class="muted">(green = looks like her, red = looks like fraud)</span>${factors}</div>
    </details></div>`;
}

// ---------------- phone ----------------
function renderPhone() {
  $('#phone-time').textContent = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const n = STATE.notifications;
  if (!n.length) {
    $('#phone').innerHTML = `<div class="phone-empty">No messages yet</div>`;
    return;
  }
  $('#phone').innerHTML = n
    .map((m) => {
      const actions = m.actionable
        ? `<div class="actions"><button class="yes" data-approve="${m.order_id}">${m.kind === 'verify' ? "Yes, it's me" : 'Approve'}</button>
         <button class="no" data-reject="${m.order_id}">${m.kind === 'verify' ? 'No, block it' : 'Decline'}</button></div>`
        : '';
      return `<div class="sms ${m.kind}"><div class="t">${esc(m.title)}<span>${esc(m.time)}</span></div><div>${esc(m.body)}</div>${actions}</div>`;
    })
    .join('');
}
async function approve(id) {
  try {
    const res = await api(`/api/orders/${id}/approve`, {});
    if (res.client_secret && stripe) {
      // Stripe asks for 3D Secure: show the bank's challenge
      const { error } = await stripe.handleNextAction({ clientSecret: res.client_secret });
      if (error) toast(error.message);
      return refresh((await api(`/api/orders/${id}/payment-complete`, {})).state);
    }
    refresh(res.state);
  } catch (e) {
    toast('Error: ' + e.message);
  }
}
async function reject(id) {
  refresh((await api(`/api/orders/${id}/reject`, {})).state);
}

// ---------------- routine ----------------
function renderRoutine() {
  $('#consumer-name').textContent = STATE.consumer;
  $('#routine').innerHTML = STATE.preferences
    .map(
      (
        p,
      ) => `<div class="routine-row"><span>${esc(p.product)}${p.due_now ? '<span class="due">due</span>' : ''}<br>
    <span class="muted small">${p.usual_merchant !== p.product ? esc(p.usual_merchant) + ' · ' : ''}every ~${Math.round(p.every_days)} days</span></span><b>${eur(p.typical_price)}</b></div>`,
    )
    .join('');
}

// ---------------- requests from the Agent Wallet website ----------------
function renderApiLog() {
  if (!$('#api-log')) return;
  const L = STATE.api_log || [];
  const color = { ok: 'b-paid', 'one-tap': 'b-pending', blocked: 'b-stopped' };
  $('#api-log').innerHTML = L.length
    ? L.slice(0, 8)
        .map(
          (r) => `<div class="routine-row"><span>${esc(r.name)}
      <br><span class="muted small">${esc(r.time)} · ${esc(r.action)} · ${esc(r.reasons.map((x) => x.replace(/_/g, ' ').toLowerCase()).join(', ') || 'no flags')}</span></span>
      <span style="text-align:right"><b>${eur(r.amount)}</b><br><span class="badge ${color[r.tier]}">${Math.round(r.score * 100)}% · ${esc(r.tier)}</span></span></div>`,
        )
        .join('')
    : `<p class="muted small">None yet. Set the website's RISK_MODEL_URL to this server's /risk/score and its checks appear here live.</p>`;
}

// ---------------- boot ----------------
setInterval(() => {
  if (!busy && STATE)
    api('/api/state')
      .then((s) => {
        STATE = s;
        renderApiLog();
        renderPhone();
      })
      .catch(() => {});
}, 4000);

async function init() {
  CFG = await api('/api/config');
  renderChips();
  if (CFG.stripe_enabled) {
    await new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://js.stripe.com/v3/';
      s.onload = ok;
      s.onerror = fail;
      document.head.appendChild(s);
    })
      .then(() => (stripe = Stripe(CFG.stripe_publishable_key)))
      .catch(() => toast("Couldn't load Stripe.js — are you online?"));
  }
  const qs = new URLSearchParams(location.search); // back from a redirect-based bank method
  if (qs.get('setup_intent')) {
    history.replaceState({}, '', location.pathname);
    await finishSetup(qs.get('setup_intent')).catch((e) => toast(e.message));
  }
  await refresh();
  $('#composer').onsubmit = (e) => {
    e.preventDefault();
    const v = $('#msg').value;
    $('#msg').value = '';
    send(v);
  };
  document
    .querySelectorAll('#quick button')
    .forEach(
      (b) =>
        (b.onclick = () =>
          b.dataset.scenario ? runScenario(b.dataset.scenario) : send(b.dataset.msg)),
    );
  $('#phone').addEventListener('click', (e) => {
    const a = e.target.closest('[data-approve]'),
      r = e.target.closest('[data-reject]');
    if (a) approve(a.dataset.approve);
    if (r) reject(r.dataset.reject);
  });
  $('#csv-file').onchange = (e) => {
    if (e.target.files[0]) uploadCSV(e.target.files[0]);
    e.target.value = '';
  };
  $('#reset').onclick = async () => {
    refresh((await api('/api/reset', {})).state);
    toast('Demo reset');
  };
}
init().catch((e) => toast("Couldn't start: " + e.message));
