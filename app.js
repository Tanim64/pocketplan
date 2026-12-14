/* ==========================================================
   PocketPlan — Family Budget Assistant
   Vanilla JS frontend. No build step, no dependencies.
   ========================================================== */
'use strict';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const BN_MONTH_SHORT = ['জানু', 'ফেব', 'মার্চ', 'এপ্রি', 'মে', 'জুন',
  'জুলা', 'আগ', 'সেপ', 'অক্টো', 'নভে', 'ডিসে'];
const BN_WEEK = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const QUICK_AMOUNTS = [20, 50, 100, 200, 500, 1000];

const SCREENS = [
  { id: 'dashboard', icon: '🏠', label: 'ড্যাশবোর্ড' },
  { id: 'transactions', icon: '🧾', label: 'খরচ' },
  { id: 'budgets', icon: '🎯', label: 'বাজেট' },
  { id: 'family', icon: '👨‍👩‍👧', label: 'পরিবার' },
  { id: 'insights', icon: '📊', label: 'ইনসাইট' },
  { id: 'reports', icon: '📈', label: 'রিপোর্ট' },
  { id: 'settings', icon: '⚙️', label: 'সেটিংস' },
];

const app = {
  data: null,
  month: null,
  screen: 'dashboard',
  pendingAmount: null,
  sheet: null,
  filters: { q: '', member: 'all', category: 'all', day: 'all' },
  report: null,
  reportRange: null,
  auth: { authenticated: false, user: null },
  draft: null,
  draftMonth: null,
  recFormOpen: false,
  busy: false,
};

/* ---------------- helpers ---------------- */

const $ = (id) => document.getElementById(id);

function toBn(value) {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[+d]);
}

function money(value) {
  const n = Math.round(Number(value) || 0);
  const sign = n < 0 ? '−' : '';
  return sign + '৳' + toBn(String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
}

function moneyShort(value) {
  const n = Math.round(Math.abs(Number(value) || 0));
  if (n >= 100000) return '৳' + toBn((n / 100000).toFixed(1).replace(/\.0$/, '')) + ' লাখ';
  if (n >= 10000) return '৳' + toBn((n / 1000).toFixed(1).replace(/\.0$/, '')) + ' হাজার';
  return money(n);
}

function compactAmount(value) {
  const n = Math.round(Math.abs(Number(value) || 0));
  if (n >= 1000) return toBn((n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '')) + 'ক';
  return toBn(n);
}

function esc(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function pct(part, whole) {
  if (!whole || whole <= 0) return part > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, (part / whole) * 100));
}

function isoDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');
}

function parseISO(iso) {
  return new Date(iso.slice(0, 4) + '-' + iso.slice(5, 7) + '-' + iso.slice(8, 10) + 'T00:00:00');
}

function bnDate(iso) {
  const d = parseISO(iso);
  return toBn(d.getDate()) + ' ' + BN_MONTHS[d.getMonth()] + ', ' + BN_WEEK[d.getDay()];
}

function monthTitle(month) {
  return BN_MONTHS[Number(month.slice(5, 7)) - 1] + ' ' + toBn(Number(month.slice(0, 4)));
}

function monthChipLabel(month) {
  const short = window.matchMedia('(max-width: 460px)').matches;
  const names = short ? BN_MONTH_SHORT : BN_MONTHS;
  return names[Number(month.slice(5, 7)) - 1] + ' ' + toBn(Number(month.slice(0, 4)));
}

function shiftMonth(month, delta) {
  let year = Number(month.slice(0, 4));
  let mon = Number(month.slice(5, 7)) + delta;
  while (mon > 12) { mon -= 12; year += 1; }
  while (mon < 1) { mon += 12; year -= 1; }
  return String(year).padStart(4, '0') + '-' + String(mon).padStart(2, '0');
}

function lastDayISO(month) {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const day = new Date(year, mon, 0).getDate();
  return month + '-' + String(day).padStart(2, '0');
}

function addDays(iso, delta) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  return isoDate(d);
}

function catMeta(id) {
  const list = (app.data && app.data.categories_meta) || [];
  return list.find((c) => c.id === id) || { id: id, bn: id, icon: '🧾', color: '#94a3b8' };
}

function memberName(id) {
  const found = ((app.data && app.data.members) || []).find((m) => m.id === id);
  return found ? found.name : 'অসংযুক্ত';
}

// The member list is ordered by spending, so members[0] is the top spender —
// not a safe default. Quick-add should belong to the phone's owner ("আমি").
function defaultMemberId() {
  const members = (app.data && app.data.members) || [];
  if (!members.length) return null;
  const self = members.find((m) => m.name === 'আমি');
  if (self) return self.id;
  return members.reduce((min, m) => (m.id < min ? m.id : min), members[0].id);
}

function roundupOf(amount) {
  const n = Number(amount) || 0;
  if (n <= 0 || n > 1000) return 0;
  return Math.round((Math.ceil(n / 10) * 10 - n) * 100) / 100;
}

function readNumber(value) {
  const text = String(value == null ? '' : value).replace(/[^\d.]/g, '');
  const number = parseFloat(text);
  return isFinite(number) ? number : 0;
}

let toastTimer = null;
function toast(message) {
  const node = $('toast');
  node.textContent = message;
  node.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.add('hidden'), 2800);
}

async function api(path, options) {
  const opts = Object.assign({}, options || {});
  opts.credentials = 'same-origin';
  opts.headers = Object.assign(
    { 'Content-Type': 'application/json', 'X-PocketPlan': '1' },
    opts.headers || {}
  );
  let response;
  try {
    response = await fetch(path, opts);
  } catch (err) {
    throw new Error('সার্ভারের সাথে সংযোগ হচ্ছে না — উইন্ডোতে python app.py চলছে কি না দেখুন।');
  }
  let payload = null;
  try { payload = await response.json(); } catch (err) { payload = null; }
  if (response.status === 401 && payload && payload.need_login) {
    app.data = null;
    app.auth = { authenticated: false, user: null, demo_available: false };
    showAuth();
    throw new Error(payload.error || 'আবার লগইন করুন।');
  }
  if (!response.ok) {
    throw new Error(payload && payload.error ? payload.error : 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।');
  }
  return payload;
}

/* ---------------- theme ---------------- */

function applyTheme(theme) {
  app.theme = theme;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#060e1c' : '#0b1f3a');
  const btn = $('themeBtn');
  if (btn) {
    btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    btn.setAttribute('aria-label', theme === 'dark' ? 'লাইট থিমে যান' : 'ডার্ক থিমে যান');
  }
  try { localStorage.setItem('pp-theme', theme); } catch (err) { /* ignore */ }
}

function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('pp-theme'); } catch (err) { saved = null; }
  if (!saved) {
    saved = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  applyTheme(saved === 'dark' ? 'dark' : 'light');
}

/* ---------------- state ---------------- */

function applyState(next) {
  app.data = next;
  app.month = next.month;
  clearBootError();
  if (!app.reportRange || app.reportRange.preset === 'month') {
    app.report = next.reports;
    app.reportRange = { from: next.month + '-01', to: next.is_current_month ? next.today : lastDayISO(next.month), preset: 'month' };
  }
  app.draft = null;
  app.draftMonth = null;
  renderHeader();
  renderScreen(app.screen);
}

async function boot() {
  initTheme();
  buildNav();
  bindEvents();
  await checkAuth();
}

async function checkAuth() {
  let status;
  try {
    status = await api('/api/auth/status');
  } catch (err) {
    showAppShell();
    renderBootError(err);
    return;
  }
  app.auth = status;
  if (status.authenticated) {
    hideAuth();
    await loadInitial();
  } else {
    showAuth();
  }
}

async function loadInitial() {
  try {
    applyState(await api('/api/state'));
  } catch (err) {
    if (app.auth && app.auth.authenticated) renderBootError(err);
  }
}

/* ---------------- authentication UI ---------------- */

function showAppShell() {
  $('appShell').classList.remove('hidden');
  $('tabbar').classList.remove('hidden');
  $('skipLink').classList.remove('hidden');
  $('authScreen').classList.add('hidden');
}

function hideAuth() {
  showAppShell();
  const screen = $('authScreen');
  screen.classList.add('hidden');
  screen.setAttribute('aria-hidden', 'true');
}

function showAuth(status) {
  if (status) app.auth = status;
  $('appShell').classList.add('hidden');
  $('tabbar').classList.add('hidden');
  $('skipLink').classList.add('hidden');
  const screen = $('authScreen');
  screen.classList.remove('hidden');
  screen.setAttribute('aria-hidden', 'false');
  $('loginError').classList.add('hidden');
  $('regError').classList.add('hidden');
  $('loginForm').classList.remove('hidden');
  $('registerForm').classList.add('hidden');
  $('switchToRegister').classList.remove('hidden');
  $('switchToLogin').classList.add('hidden');
  $('authTitle').textContent = 'লগইন করুন';
  $('authSub').textContent = 'পরিবারের আর্থিক তথ্য সুরক্ষিত — পাসওয়ার্ড দিয়ে ঢুকুন।';
  const demo = $('demoHint');
  demo.classList.toggle('hidden', !(app.auth && app.auth.demo_available));
  const focusTarget = app.auth && app.auth.user ? $('loginPass') : $('loginUser');
  if (!(app.auth && app.auth.user) && app.auth && app.auth.lastUser) $('loginUser').value = app.auth.lastUser;
  setTimeout(() => { if (focusTarget) focusTarget.focus(); }, 120);
}

function showAuthError(id, message) {
  const node = $(id);
  node.textContent = message;
  node.classList.remove('hidden');
}

function passwordProblem(password, username) {
  if (!password) return 'পাসওয়ার্ড দিন।';
  if (password.length < 8) return 'পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।';
  if (!/[^\W\d_]/.test(password) || !/\d/.test(password)) {
    return 'পাসওয়ার্ডে অন্তত একটি অক্ষর ও একটি সংখ্যা থাকতে হবে।';
  }
  if (username && password.toLowerCase() === String(username).toLowerCase()) {
    return 'পাসওয়ার্ড ব্যবহারকারীর নামের মতো হতে পারে না।';
  }
  return null;
}

function passwordScore(password) {
  let score = 0;
  if (!password) return 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[^\W\d_]/.test(password) && /\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(4, score);
}

function updateStrength() {
  const value = $('regPass').value;
  const score = passwordScore(value);
  const fill = $('strengthFill');
  const label = $('strengthText');
  const colors = ['var(--line)', 'var(--red)', 'var(--amber)', 'var(--brand-2)', 'var(--brand)'];
  const texts = ['অন্তত ৮ অক্ষর, একটি অক্ষর ও একটি সংখ্যা', 'খুব দুর্বল', 'দুর্বল', 'ভালো', 'শক্তিশালী'];
  fill.style.width = (score * 25) + '%';
  fill.style.background = colors[score];
  label.textContent = texts[score];
}

async function doLogin(event) {
  event.preventDefault();
  const username = $('loginUser').value.trim();
  const password = $('loginPass').value;
  $('loginError').classList.add('hidden');
  if (!username || !password) {
    showAuthError('loginError', 'ব্যবহারকারীর নাম ও পাসওয়ার্ড দুটোই দিন।');
    return;
  }
  const button = $('loginBtn');
  button.disabled = true;
  button.textContent = 'লগইন হচ্ছে…';
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: username, password: password }),
    });
    app.auth = { authenticated: true, user: result.user };
    $('loginPass').value = '';
    $('loginUser').value = '';
    hideAuth();
    await loadInitial();
    toast('স্বাগতম, ' + (result.user.display_name || result.user.username));
  } catch (err) {
    showAuthError('loginError', err.message);
    $('loginPass').value = '';
    $('loginPass').focus();
  } finally {
    button.disabled = false;
    button.textContent = 'লগইন';
  }
}

async function doRegister(event) {
  event.preventDefault();
  $('regError').classList.add('hidden');
  const displayName = $('regName').value.trim();
  const username = $('regUser').value.trim();
  const password = $('regPass').value;
  const again = $('regPass2').value;

  if (!/^[A-Za-z0-9._@-]{3,32}$/.test(username)) {
    showAuthError('regError', 'ব্যবহারকারীর নাম ৩–৩২ অক্ষর, শুধু A-Z, 0-9, . _ @ - দিয়ে দিন।');
    return;
  }
  const problem = passwordProblem(password, username);
  if (problem) {
    showAuthError('regError', problem);
    return;
  }
  if (password !== again) {
    showAuthError('regError', 'দুইবার লেখা পাসওয়ার্ড মিলছে না।');
    return;
  }

  const button = $('regBtn');
  button.disabled = true;
  button.textContent = 'তৈরি হচ্ছে…';
  try {
    const result = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username: username, password: password, display_name: displayName }),
    });
    app.auth = { authenticated: true, user: result.user };
    ['regName', 'regUser', 'regPass', 'regPass2'].forEach((id) => { $(id).value = ''; });
    hideAuth();
    await loadInitial();
    toast('অ্যাকাউন্ট তৈরি হয়েছে — স্বাগতম!');
  } catch (err) {
    showAuthError('regError', err.message);
  } finally {
    button.disabled = false;
    button.textContent = 'অ্যাকাউন্ট তৈরি করুন';
  }
}

async function doLogout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch (err) {
    /* the local session is dropped even if the network call fails */
  }
  app.data = null;
  app.auth = { authenticated: false, user: null, demo_available: app.auth ? app.auth.demo_available : false };
  showAuth();
  toast('লগআউট হয়েছে');
}

const PASSWORD_PROBLEM_LOCAL = passwordProblem;

async function savePassword() {
  const current = $('pwCurrent').value;
  const next = $('pwNew').value;
  const again = $('pwNew2').value;
  const message = $('pwMsg');
  if (!message) return;

  const fail = (text) => {
    message.className = 'form-error';
    message.textContent = text;
  };
  if (!current) return fail('বর্তমান পাসওয়ার্ড দিন।');
  const problem = PASSWORD_PROBLEM_LOCAL(next, app.auth && app.auth.user ? app.auth.user.username : '');
  if (problem) return fail(problem);
  if (next !== again) return fail('দুইবার লেখা নতুন পাসওয়ার্ড মিলছে না।');

  try {
    await api('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify({ current: current, new: next }),
    });
    ['pwCurrent', 'pwNew', 'pwNew2'].forEach((id) => { if ($(id)) $(id).value = ''; });
    message.className = 'roundup-hint';
    message.textContent = '✅ পাসওয়ার্ড বদলানো হয়েছে — অন্য সব ডিভাইসের সেশন বন্ধ হয়ে গেছে।';
    if (app.auth) app.auth.demo_available = false;
  } catch (err) {
    fail(err.message);
  }
}

function renderBootError(err) {
  SCREENS.forEach((s) => {
    const section = $('screen-' + s.id);
    if (section) section.classList.add('hidden');
  });
  const host = $('bootError');
  if (!host) return;
  host.innerHTML = '<div class="card">' +
    '<div class="card-head"><h2>সার্ভারে সংযোগ হচ্ছে না</h2></div>' +
    '<p class="muted">' + esc(err.message) + '</p>' +
    '<div class="banner" style="margin-top:12px">' +
      '১) স্ক্রিনে <b>পকেটপ্ল্যান চালু হচ্ছে…</b> লেখা কালো উইন্ডোটি খোলা আছে কি না দেখুন।<br>' +
      '২) উইন্ডোতে লেখা <b>http://localhost:8000</b> ঠিকানাটি খুলুন — অন্য পোর্ট (যেমন 8001) হলেও সেটিই ব্যবহার করুন।<br>' +
      '৩) উইন্ডো বন্ধ হয়ে গেলে আবার <b>start.bat</b> ডাবল ক্লিক করুন।' +
    '</div>' +
    '<div class="btn-row"><button class="btn btn-primary" id="retryBoot" type="button">আবার চেষ্টা করুন</button></div>' +
  '</div>';
  host.classList.remove('hidden');
  const retry = $('retryBoot');
  if (retry) retry.addEventListener('click', loadInitial);
}

function clearBootError() {
  const host = $('bootError');
  if (!host) return;
  host.classList.add('hidden');
  host.innerHTML = '';
}

async function loadMonth(month) {
  try {
    const data = await api('/api/state?month=' + encodeURIComponent(month));
    app.reportRange = null;
    applyState(data);
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- navigation ---------------- */

function buildNav() {
  const sides = SCREENS.map((s) =>
    '<button class="side-link" type="button" data-screen="' + s.id + '">' +
    '<span aria-hidden="true">' + s.icon + '</span>' + s.label + '</button>').join('');
  $('sideNav').innerHTML = sides;
  $('tabbar').innerHTML = SCREENS.map((s) =>
    '<button class="tab" type="button" data-screen="' + s.id + '" aria-label="' + s.label + '">' +
    '<span aria-hidden="true">' + s.icon + '</span>' + s.label + '</button>').join('');
}

function syncNav() {
  document.querySelectorAll('[data-screen]').forEach((node) => {
    node.classList.toggle('active', node.dataset.screen === app.screen);
  });
}

function syncScreens() {
  SCREENS.forEach((s) => {
    const section = $('screen-' + s.id);
    if (section) section.classList.toggle('hidden', s.id !== app.screen);
  });
}

function showScreen(id) {
  if (!SCREENS.some((s) => s.id === id)) return;
  app.screen = id;
  syncScreens();
  syncNav();
  renderScreen(id);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderHeader() {
  const d = app.data;
  if (!d) return;
  $('monthChip').textContent = monthChipLabel(d.month);
  $('householdName').textContent = d.household || 'পকেটপ্ল্যান';
  $('brandSub').textContent = d.is_current_month
    ? 'আজ খরচ করতে পারেন ' + money(d.safe_today)
    : monthTitle(d.month) + ' • ' + money(Math.max(0, d.remaining)) + ' বাকি';
  const total = d.money ? d.money.total : d.income - d.spent + d.savings.total;
  $('sidebarFoot').textContent = 'মোট টাকা ' + money(total) + ' • আয় ' + money(d.income) +
    ' • খরচ ' + money(d.spent) + ' • হাতে ' + money(Math.max(0, d.remaining));
  renderUserChip();
}

function renderUserChip() {
  const chip = $('userInitial');
  if (!chip) return;
  const user = app.auth && app.auth.user;
  if (!user) return;
  const name = user.display_name || user.username || '?';
  chip.textContent = name.trim().slice(0, 1).toUpperCase();
  const button = $('userChip');
  if (button) {
    button.title = name + ' — অ্যাকাউন্ট ও নিরাপত্তা';
    button.setAttribute('aria-label', name + ' — অ্যাকাউন্ট ও নিরাপত্তা');
  }
}

function render() {
  renderHeader();
  renderScreen(app.screen);
}

function renderScreen(id) {
  if (!app.data) return;
  const boot = $('bootError');
  if (boot && !boot.classList.contains('hidden')) return;
  syncScreens();
  if (id === 'dashboard') renderDashboard();
  else if (id === 'transactions') renderTransactions();
  else if (id === 'budgets') renderBudgets();
  else if (id === 'family') renderFamily();
  else if (id === 'insights') renderInsights();
  else if (id === 'reports') renderReports();
  else if (id === 'settings') renderSettings();
}

/* ---------------- shared fragments ---------------- */

function statusInfo(status) {
  if (status === 'over') return { pill: 'বাজেট শেষ', cls: 'danger' };
  if (status === 'survival') return { pill: 'টিকে থাকার মোড', cls: 'danger' };
  if (status === 'caution') return { pill: 'সতর্ক', cls: 'warn' };
  return { pill: 'ভালো পথে', cls: '' };
}

function expenseRow(item) {
  const meta = catMeta(item.category);
  const title = item.note ? item.note : meta.bn;
  const sub = meta.bn + ' • ' + item.member + ' • ' + item.method;
  return '<li><button class="exp-item" type="button" data-expense="' + item.id + '">' +
    '<span class="exp-emoji" aria-hidden="true">' + meta.icon + '</span>' +
    '<span class="exp-main"><span class="exp-title">' + esc(title) + '</span>' +
    '<span class="exp-sub">' + esc(sub) + '</span></span>' +
    '<span class="exp-amt">' + money(item.amount) + '</span>' +
    '</button></li>';
}

function categoryBars(categories, limit) {
  const rows = categories.filter((c) => c.spent > 0 || c.budget > 0)
    .sort((a, b) => b.spent - a.spent)
    .slice(0, limit || 6);
  if (!rows.length) return '<p class="empty">এখনো কোনো খরচ লেখা হয়নি।</p>';
  return rows.map((c) => {
    const used = pct(c.spent, c.budget || c.spent);
    const color = c.over ? 'var(--red)' : c.color;
    return '<div class="cat-row' + (c.over ? ' over' : '') + '">' +
      '<span class="cat-emoji" aria-hidden="true">' + c.icon + '</span>' +
      '<span class="cat-body">' +
        '<span class="cat-top"><span class="cat-name">' + esc(c.bn) + '</span>' +
        '<span class="cat-amt">' + money(c.spent) + ' / ' + money(c.budget) + '</span></span>' +
        '<span class="bar"><span class="bar-fill" style="width:' + used + '%;background:' + color + '"></span></span>' +
      '</span>' +
      '<span class="cat-count">' + toBn(c.count) + '×</span>' +
    '</div>';
  }).join('');
}

function donutCard(title, items, total, centerLabel) {
  if (!items.length) {
    return '<div class="card"><div class="card-head"><h2>' + title + '</h2></div>' +
      '<p class="empty">ডেটা নেই।</p></div>';
  }
  let acc = 0;
  const stops = items.map((item) => {
    const start = acc;
    acc += (item.total / total) * 100;
    return item.color + ' ' + start.toFixed(2) + '% ' + acc.toFixed(2) + '%';
  });
  const legend = items.slice(0, 6).map((item) =>
    '<div class="legend-row"><span class="dot" style="background:' + item.color + '" aria-hidden="true"></span>' +
    '<span class="legend-name">' + (item.icon ? item.icon + ' ' : '') + esc(item.name || item.bn) + '</span>' +
    '<span class="legend-val">' + toBn(Math.round(item.pct)) + '%</span></div>').join('');
  return '<div class="card"><div class="card-head"><h2>' + title + '</h2>' +
    '<span class="muted">' + moneyShort(total) + '</span></div>' +
    '<div class="donut-wrap">' +
      '<div class="donut" style="background:conic-gradient(' + stops.join(',') + ')">' +
        '<div class="donut-center"><b>' + moneyShort(total) + '</b><span>' + esc(centerLabel) + '</span></div>' +
      '</div>' +
      '<div class="legend">' + legend + '</div>' +
    '</div></div>';
}

/* ---------------- dashboard ---------------- */

function heroBreakdown(d, usable, headline) {
  if (!d.is_current_month) {
    return '<details class="hero-details"><summary>ⓘ ' + money(headline) + ' কীভাবে হলো?</summary>' +
      '<div class="hero-breakdown">' +
        '<div><span>মাসিক আয়</span><b>' + money(d.income) + '</b></div>' +
        (d.reserved > 0 ? '<div><span>− রিজার্ভ (আলাদা রাখা)</span><b>' + money(d.reserved) + '</b></div>' : '') +
        '<div><span>− খরচ হয়েছে</span><b>' + money(d.spent) + '</b></div>' +
        '<div class="total"><span>= এই মাসে বাকি</span><b>' + money(d.remaining) + '</b></div>' +
      '</div></details>';
  }
  const days = Math.max(1, d.days_left);
  const left = d.remaining;
  const shown = Math.max(0, left);
  return '<details class="hero-details"><summary>ⓘ ' + money(headline) +
    ' কীভাবে হলো? (এটি হাতে থাকা টাকা নয় — দৈনিক সীমা)</summary>' +
    '<div class="hero-breakdown">' +
      '<div><span>মাসিক আয়</span><b>' + money(d.income) + '</b></div>' +
      (d.reserved > 0 ? '<div><span>− রিজার্ভ (' + d.reserves.map((r) => esc(r.name)).join(' + ') + ')</span><b>' +
        money(d.reserved) + '</b></div>' : '') +
      '<div><span>− এই মাসের খরচ</span><b>' + money(d.spent) + '</b></div>' +
      '<div class="total"><span>= খরচযোগ্য বাকি</span><b>' + money(left) + '</b></div>' +
      '<div><span>÷ মাসে বাকি দিন (আজসহ)</span><b>' + toBn(days) + '</b></div>' +
      '<div class="total"><span>= আজকের সীমা</span><b>' + money(headline) + '</b></div>' +
      '<p class="hero-note">' + (left > 0
        ? 'পূর্ণ টাকায় নামানো হয়েছে (' + toBn((shown / days).toFixed(1)) + ' → ' + money(d.safe_today) + ')। ' +
          'আজ এই সীমার মধ্যে থাকলে মাস শেষে বাজেট ঠিক শূন্যে পৌঁছাবে; মোট হাতে থাকা ' + money(shown) +
          ' এখনই একসাথে খরচ করার জন্য নয়।'
        : 'বাজেট শেষ — খরচযোগ্য কিছু বাকি নেই, তাই আজকের সীমা ০।') +
      '</p>' +
    '</div></details>';
}

function ledgerRow(label, value, cls, hint) {
  return '<div class="ledger-row ' + (cls || '') + '">' +
    '<span>' + label + (hint ? ' <span class="muted">' + hint + '</span>' : '') + '</span>' +
    '<b>' + money(value) + '</b></div>';
}

function ledgerCard(d) {
  const money_ = d.money || {
    income: d.income, reserved: d.reserved, spent: d.spent, available: d.remaining,
    savings: d.savings.total, total: d.income - d.spent + d.savings.total,
    available_now: d.remaining + d.savings.total,
  };
  const leftAfterSpending = money_.income - money_.spent;
  const over = money_.available < 0;
  return '<div class="card full">' +
    '<div class="card-head"><h2>💰 মোট টাকা</h2><span class="muted">' + monthTitle(d.month) + '</span></div>' +
    '<div class="big-stat"><b>' + money(money_.total) + '</b><span>সর্বমোট — এখন যে টাকা আছে</span></div>' +
    '<p class="ledger-note">এখন ব্যবহারযোগ্য <b>' + money(money_.available_now) + '</b> = ' +
      'খরচযোগ্য ' + money(Math.max(0, money_.available)) + ' + মাটির ব্যাংক ' + money(money_.savings) + '</p>' +
    '<div class="ledger">' +
      ledgerRow('মাসিক আয়', money_.income, 'plus') +
      ledgerRow('খরচ হয়েছে', -money_.spent, 'minus') +
      ledgerRow('বাকি (রিজার্ভ সহ)', leftAfterSpending, 'sum') +
      ledgerRow('এর মধ্যে রিজার্ভ', money_.reserved, 'muted-row', '— আলাদা রাখা') +
      ledgerRow('খরচযোগ্য হাতে আছে', money_.available, over ? 'minus' : '') +
      ledgerRow('🫙 মাটির ব্যাংক', money_.savings, 'plus') +
      ledgerRow('সর্বমোট', money_.total, 'sum') +
    '</div>' +
    (over
      ? '<p class="form-error" style="margin-top:10px">⚠️ খরচ বাজেট ছাড়িয়েছে ' + money(Math.abs(money_.available)) +
        ' — রিজার্ভ বা সঞ্চয় থেকে মেটাতে হবে।</p>'
      : '') +
    '<div class="btn-row">' +
      '<button class="btn btn-ghost btn-sm" type="button" data-goto="reports">বিস্তারিত রিপোর্ট</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-goto="budgets">আয়/বাজেট বদলান</button>' +
      '<a class="btn btn-ghost btn-sm" href="/api/export.csv?month=' + d.month + '" download>⬇ CSV</a>' +
    '</div>' +
  '</div>';
}

function renderDashboard() {
  const d = app.data;
  const host = $('screen-dashboard');
  const usable = Math.max(0, d.income - d.reserved);
  const info = statusInfo(d.status);
  const over = d.status === 'over';
  const headline = d.is_current_month ? (over ? 0 : d.safe_today) : Math.max(0, d.remaining);

  let hint;
  if (!d.is_current_month) {
    hint = monthTitle(d.month) + ' • খরচ ' + money(d.spent) + ' • বাকি ' + toBn(d.days_left) + ' দিন';
  } else if (over) {
    hint = 'বরাদ্দ শেষ — নতুন খরচ চাইলে অন্য খাত থেকে কাটুন';
  } else {
    hint = toBn(d.days_left) + ' দিন বাকি • হাতে ' + money(Math.max(0, d.remaining)) +
      ' • প্রতিদিন এই হিসাবেই চললে মাস শেষ হবে';
  }

  let alertHtml = '';
  if (d.status === 'over') {
    alertHtml = '<div class="banner danger">🚨 <strong>বাজেট শেষ!</strong> এখন খরচ করলে সঞ্চয় বা ঋণ থেকে যাবে। বাজেট থেকে অন্য খাতে টাকা সরিয়ে নিন।</div>';
  } else if (d.status === 'survival') {
    alertHtml = '<div class="banner danger">🔴 <strong>টিকে থাকার মোড</strong> — বাকি ' + toBn(d.days_left) +
      ' দিনে দিনে মাত্র ' + money(d.safe_today) + ' করে খরচ করলে মাস শেষে হাতে থাকবে ' + money(Math.max(0, d.remaining)) + '।</div>';
  } else if (d.status === 'caution') {
    alertHtml = '<div class="banner">🟡 <strong>সতর্ক</strong> — বাজেটের বড় অংশ শেষ। দিনে ' + money(d.safe_today) +
      ' এর মধ্যে থাকলে মাস শেষে প্রায় ' + money(Math.max(0, d.remaining)) + ' হাতে থাকবে।</div>';
  }

  const dueRecurring = d.recurring.filter((r) => r.due);
  if (dueRecurring.length) {
    alertHtml += '<div class="banner info">🔁 <strong>' + toBn(dueRecurring.length) +
      ' টি নিয়মিত বিল</strong> এই মাসে এখনো যোগ করা হয়নি — <button class="link" type="button" data-goto="budgets">বাজেট থেকে যোগ করুন</button></div>';
  }

  const health = d.health;
  const healthColor = health.score >= 65 ? 'var(--brand-2)' : (health.score >= 45 ? 'var(--amber)' : 'var(--red)');

  const quickCats = ['bazar', 'transport', 'tea', 'food_out', 'medicine', 'other'];
  const templates = d.templates.length
    ? '<div class="tpl-row" aria-label="আবার একই খরচ">' + d.templates.map((t) =>
        '<button class="tpl-chip" type="button" data-tpl-cat="' + t.category + '" data-tpl-amount="' + t.amount +
        '" data-tpl-note="' + esc(t.note) + '"><span aria-hidden="true">' + t.icon + '</span>' +
        '<span>' + esc(t.bn) + '</span><b>' + money(t.amount) + '</b></button>').join('') + '</div>'
    : '';

  const recent = d.expenses.slice(0, 5);

  host.innerHTML =
    '<div class="hero ' + info.cls + '">' +
      '<div class="hero-head"><span class="hero-label">' +
        (d.is_current_month ? 'আজ খরচ করতে পারেন' : 'এই মাসে হাতে আছে') +
      '</span><span class="pill">' + info.pill + '</span></div>' +
      '<div class="hero-amount">' + money(headline) + '</div>' +
      '<p class="hero-hint">' + hint + '</p>' +
      heroBreakdown(d, usable, headline) +
      '<div class="hero-bar"><div class="hero-bar-fill" style="width:' + pct(d.spent, usable) + '%"></div></div>' +
      '<div class="hero-stats">' +
        '<div><small>হাতে আছে</small><strong>' + money(Math.max(0, d.remaining)) + '</strong></div>' +
        '<div><small>এই মাসে খরচ</small><strong>' + money(d.spent) + '</strong></div>' +
        '<div><small>মাস বাকি</small><strong>' + toBn(d.days_left) + ' দিন</strong></div>' +
      '</div>' +
    '</div>' +
    alertHtml +
    ledgerCard(d) +
    '<div class="card full">' +
      '<div class="card-head"><h2>বাজেটের স্বাস্থ্য</h2><span class="muted">স্কোর ' + toBn(health.score) + '/১০০</span></div>' +
      '<div class="health">' +
        '<div class="ring" style="background:conic-gradient(' + healthColor + ' 0 ' + health.score + '%, var(--line) ' + health.score + '% 100%)">' +
          '<span>' + (health.grade === '—' ? '—' : toBn(health.score)) + '</span></div>' +
        '<div class="health-body"><strong>' + esc(health.label) + (health.grade !== '—' ? ' (গ্রেড ' + health.grade + ')' : '') + '</strong>' +
          '<span class="muted">' + esc(health.note) + '</span></div>' +
      '</div>' +
      '<div class="report-stats" style="margin-top:14px">' +
        '<div class="stat"><small>দৈনিক গড় খরচ</small><b>' + money(d.avg_daily) + '</b></div>' +
        '<div class="stat"><small>মাস শেষে আন্দাজ</small><b>' + money(d.est_month_end) + '</b></div>' +
        '<div class="stat"><small>নিরাপদ / দিন</small><b>' + money(d.safe_today) + '</b></div>' +
      '</div>' +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2><span class="bolt">⚡</span> ২ ট্যাপে খরচ</h2>' +
        '<button class="link" type="button" data-open-sheet="1">বিস্তারিত +</button></div>' +
      '<p class="quick-hint">' + (app.pendingAmount
        ? 'এখন খরচের ধরন বাছুন — সাথে সাথেই যোগ হবে।'
        : 'টাকার পরিমাণ বাছুন, তারপর খরচের ধরন — ব্যস।') + '</p>' +
      '<div class="chips">' + QUICK_AMOUNTS.map((amount) =>
        '<button class="chip' + (app.pendingAmount === amount ? ' selected' : '') + '" type="button" data-amount="' +
        amount + '" aria-pressed="' + (app.pendingAmount === amount) + '">' + money(amount) + '</button>').join('') +
        '<button class="chip" type="button" data-open-sheet="1">অন্য…</button>' +
      '</div>' +
      '<div class="cat-grid quick" role="group" aria-label="খরচের ধরন">' + quickCats.map((id) => {
        const meta = catMeta(id);
        return '<button class="cat-chip' + (app.pendingAmount ? ' ready' : '') + '" type="button" data-quickcat="' + id + '">' +
          '<span class="emoji" aria-hidden="true">' + meta.icon + '</span><span>' + esc(meta.bn) + '</span></button>';
      }).join('') + '</div>' +
    '</div>' +
    (templates ? templates : '') +
    '<div class="grid-2">' +
      '<button class="card mini mini-btn" type="button" data-today="1" aria-label="আজকের সব খরচ দেখুন">' +
        '<small>আজকের খরচ ›</small><strong>' + money(d.today_spent) + '</strong>' +
        '<span class="muted">' + (d.today_spent === 0
          ? 'আজ এখনো কিছু লেখা হয়নি'
          : 'আজকের নিরাপদ সীমা ' + money(d.safe_today)) + '</span></button>' +
      '<div class="card mini jar"><small>🫙 মাটির ব্যাংক</small><strong>' + money(d.savings.total) + '</strong>' +
        '<span class="muted">' + (d.savings.count > 0
          ? toBn(d.savings.count) + ' বার রাউন্ড-আপ'
          : 'ছোট খরচ থেকে জমবে') + '</span></div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>খরচ কোথায় যাচ্ছে</h2>' +
        '<button class="link" type="button" data-goto="insights">বিস্তারিত →</button></div>' +
      '<div class="cat-list">' + categoryBars(d.categories, 6) + '</div>' +
    '</div>' +
    '<div class="card teaser">' + teacaserHtml(d) + '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>সাম্প্রতিক খরচ</h2>' +
        '<button class="link" type="button" data-goto="transactions">সব দেখুন →</button></div>' +
      '<ul class="exp-list">' + (recent.length ? recent.map(expenseRow).join('')
        : '<li class="empty">এখনো কোনো খরচ নেই। উপরের ⚡ থেকে যোগ করুন।</li>') + '</ul>' +
    '</div>';
}

function teacaserHtml(d) {
  const small = d.insights.small;
  if (!small.total) {
    return '🔍 ছোট খরচের হিসাব এখানে দেখাবে — চা, রিকশা, ফুটপাতের খরচ।';
  }
  return '🔍 এই মাসে <strong>' + toBn(Math.round(small.pct)) + '%</strong> খরচ গেছে ' +
    toBn(small.count) + ' টি ছোট খরচে (' + money(small.total) + ')।<br>' +
    'এগুলোর অর্ধেক কমানো গেলে মাসে প্রায় <strong>' + money(small.potential) + '</strong> বাঁচবে।';
}

/* ---------------- transactions ---------------- */

function dayMatches(item, day) {
  const d = app.data;
  if (day === 'today') return item.spent_on === d.today;
  if (day === 'yesterday') return item.spent_on === addDays(d.today, -1);
  if (day === 'week') {
    const from = addDays(d.today, -6);
    return item.spent_on >= from && item.spent_on <= d.today;
  }
  return true;
}

function filteredExpenses() {
  const d = app.data;
  const q = app.filters.q.trim().toLowerCase();
  return d.expenses.filter((item) => {
    if (!dayMatches(item, app.filters.day)) return false;
    if (app.filters.member !== 'all' && String(item.member_id) !== app.filters.member) return false;
    if (app.filters.category !== 'all' && item.category !== app.filters.category) return false;
    if (!q) return true;
    const meta = catMeta(item.category);
    const haystack = [item.note, meta.bn, meta.en, item.member, item.method, String(item.amount)].join(' ').toLowerCase();
    return haystack.indexOf(q) !== -1;
  });
}

function renderTxnList() {
  const host = $('txnList');
  if (!host) return;
  const d = app.data;
  const rows = filteredExpenses();
  const total = rows.reduce((sum, item) => sum + item.amount, 0);
  const counter = $('txnCount');
  if (counter) {
    const scope = app.filters.day === 'today' ? 'আজকের'
      : app.filters.day === 'yesterday' ? 'গতকালের'
        : app.filters.day === 'week' ? 'গত ৭ দিনের' : 'এই মাসের';
    counter.innerHTML = '<span class="scope">' + scope + ' খরচ <b>' + money(total) + '</b></span>' +
      '<span class="scope-sub">' + toBn(rows.length) + ' টি লেনদেন' +
      (app.filters.day === 'today' ? ' • আজকের নিরাপদ সীমা ' + money(d.safe_today) : '') +
      '</span>';
  }
  if (!rows.length) {
    host.innerHTML = '<p class="empty">' + (d.expenses.length
      ? (app.filters.day === 'today'
        ? 'আজ এখনো কোনো খরচ লেখা হয়নি। উপরের ⚡ থেকে যোগ করুন।'
        : 'এই ফিল্টারে কিছু পাওয়া যায়নি। ফিল্টার মুছে দেখুন।')
      : 'এই মাসে এখনো কোনো খরচ লেখা হয়নি।') + '</p>';
    return;
  }
  const groups = [];
  let lastDay = null;
  let bucket = null;
  rows.forEach((item) => {
    if (item.spent_on !== lastDay) {
      lastDay = item.spent_on;
      bucket = { day: item.spent_on, items: [], total: 0 };
      groups.push(bucket);
    }
    bucket.items.push(item);
    bucket.total += item.amount;
  });
  host.innerHTML = groups.map((group) => {
    const label = group.day === d.today ? 'আজ, ' + bnDate(group.day) : bnDate(group.day);
    return '<div class="day-head"><span>' + esc(label) + '</span><span>' + money(group.total) + '</span></div>' +
      '<ul>' + group.items.map(expenseRow).join('') + '</ul>';
  }).join('');
}

function renderTransactions() {
  const d = app.data;
  const host = $('screen-transactions');
  const memberOptions = '<option value="all">সব সদস্য</option>' + d.members.map((m) =>
    '<option value="' + m.id + '"' + (app.filters.member === String(m.id) ? ' selected' : '') + '>' +
    esc(m.name) + '</option>').join('');
  const catOptions = '<option value="all">সব ধরন</option>' + d.categories_meta.map((c) =>
    '<option value="' + c.id + '"' + (app.filters.category === c.id ? ' selected' : '') + '>' +
    esc(c.bn) + '</option>').join('');
  const dayPresets = [['all', 'সব'], ['today', 'আজ'], ['yesterday', 'গতকাল'], ['week', 'গত ৭ দিন']];
  const todayCount = d.expenses.filter((e) => e.spent_on === d.today).length;

  host.innerHTML = '<div class="card full">' +
    '<div class="card-head"><h2>' + (app.filters.day === 'today' ? 'আজকের খরচ' : 'এই মাসের সব খরচ') + '</h2>' +
      '<button class="link" type="button" data-open-sheet="1">＋ যোগ করুন</button></div>' +
    '<div class="preset-row">' + dayPresets.map((p) =>
      '<button class="preset' + (app.filters.day === p[0] ? ' active' : '') + '" type="button" data-day="' + p[0] + '">' +
      p[1] + (p[0] === 'today' ? ' (' + toBn(todayCount) + ')' : '') + '</button>').join('') + '</div>' +
    '<div class="filter-bar" style="margin-top:10px">' +
      '<input id="txnSearch" class="search-input" type="search" placeholder="খুঁজুন — নোট, ধরন, সদস্য" value="' +
        esc(app.filters.q) + '" aria-label="খরচ খুঁজুন" />' +
      '<div class="filter-row" style="grid-column:1/-1">' +
        '<select id="txnMember" class="select-input" aria-label="সদস্য ফিল্টার">' + memberOptions + '</select>' +
        '<select id="txnCat" class="select-input" aria-label="ধরন ফিল্টার">' + catOptions + '</select>' +
      '</div>' +
    '</div>' +
    '<p class="muted" id="txnCount"></p>' +
    '<div id="txnList" class="exp-list-full"></div>' +
    '<p class="muted" style="margin-top:12px">যেকোনো খরচে ট্যাপ করলে সম্পাদনা বা মুছে ফেলা যাবে।</p>' +
  '</div>';
  renderTxnList();
}

/* ---------------- budgets ---------------- */

function ensureDraft() {
  const d = app.data;
  if (app.draftMonth === d.month && app.draft) return app.draft;
  const budgets = {};
  d.categories.forEach((c) => { budgets[c.id] = c.budget; });
  app.draft = { income: d.income, budgets: budgets, reserves: d.reserves.map((r) => ({ name: r.name, amount: r.amount })) };
  app.draftMonth = d.month;
  return app.draft;
}

function renderBudgets() {
  const d = app.data;
  const draft = ensureDraft();
  const host = $('screen-budgets');

  const incomeCard = '<div class="card">' +
    '<div class="card-head"><h2>মাসিক আয়</h2><span class="muted">' + monthTitle(d.month) + '</span></div>' +
    '<div class="amount-display"><span class="taka">৳</span>' +
      '<input id="incomeInput" type="text" inputmode="numeric" value="' + draft.income + '" aria-label="মাসিক আয়" /></div>' +
    '<p class="muted" style="margin-top:8px">পরিবারের সব আয় মিলিয়ে লিখুন — বেতন, ভাড়া, ব্যবসা।</p>' +
    '<p class="muted">খরচ হয়েছে ' + money(d.spent) + ' • হাতে আছে ' + money(d.remaining) + '</p>' +
  '</div>';

  const rows = d.categories.map((c) =>
    '<div class="setup-row">' +
      '<span class="cat-emoji" aria-hidden="true">' + c.icon + '</span>' +
      '<span><span class="nm">' + esc(c.bn) + '</span><br><span class="sub">খরচ ' + money(c.spent) +
        (c.over ? ' • সীমা ছাড়িয়েছে' : ' • বাকি ' + money(Math.max(0, c.left))) + '</span></span>' +
      '<input class="money-input" type="text" inputmode="numeric" data-budget="' + c.id + '" value="' +
        (draft.budgets[c.id] || 0) + '" aria-label="' + esc(c.bn) + ' বাজেট" />' +
    '</div>').join('');

  const budgetCard = '<div class="card">' +
    '<div class="card-head"><h2>খাতভিত্তিক বাজেট</h2><span class="muted">মোট ' + money(d.budget_total) + '</span></div>' +
    '<div class="setup-group" id="budgetRows">' + rows + '</div>' +
    '<div class="total-line"><span>খাতের মোট</span><b id="budgetTotal">৳০</b></div>' +
  '</div>';

  const reserveRows = draft.reserves.map((r, index) =>
    '<div class="res-row">' +
      '<input class="text-input" type="text" maxlength="40" data-res-name="' + index + '" value="' + esc(r.name) +
        '" aria-label="রিজার্ভের নাম" placeholder="যেমন: ঈদ ফান্ড" />' +
      '<input class="money-input" type="text" inputmode="numeric" data-res-amount="' + index + '" value="' + r.amount +
        '" aria-label="রিজার্ভের পরিমাণ" />' +
      '<button class="icon-btn" type="button" data-res-del="' + index + '" aria-label="রিজার্ভ মুছুন">✕</button>' +
    '</div>').join('');

  const reserveCard = '<div class="card">' +
    '<div class="card-head"><h2>আগেই আলাদা রাখুন</h2><span class="muted">' + money(d.reserved) + '</span></div>' +
    '<p class="muted" style="margin-bottom:10px">ঈদ, স্কুল ফি, জরুরি খরচ — যে টাকা “হাতে আছে” দেখে ভুলে খরচ হয়ে যায়।</p>' +
    '<div class="setup-group">' + reserveRows + '</div>' +
    '<button class="btn btn-ghost btn-sm" type="button" data-add-reserve="1" style="margin-top:10px">＋ নতুন রিজার্ভ</button>' +
  '</div>';

  const recRows = d.recurring.map((r) =>
    '<div class="rec-row">' +
      '<span class="cat-emoji" aria-hidden="true">' + r.icon + '</span>' +
      '<span><span class="rec-title">' + esc(r.title) + '</span>' +
        (r.posted ? '<span class="tag done">যোগ হয়েছে</span>' : (r.due ? '<span class="tag">বাকি</span>' : '')) +
        '<br><span class="rec-sub">প্রতি মাসের ' + toBn(r.due_day) + ' তারিখ • ' + esc(r.member) + ' • ' +
        esc(r.method) + '</span></span>' +
      '<span style="display:flex;align-items:center;gap:6px">' +
        '<b style="font-variant-numeric:tabular-nums">' + money(r.amount) + '</b>' +
        (r.posted ? '' : '<button class="btn btn-primary btn-sm" type="button" data-rec-post="' + r.id + '">যোগ</button>') +
        '<button class="icon-btn" type="button" data-rec-del="' + r.id + '" aria-label="' + esc(r.title) + ' মুছুন">✕</button>' +
      '</span>' +
    '</div>').join('');

  const recForm = app.recFormOpen ? '<div class="setup-group" style="margin-top:12px">' +
      '<input class="text-input" id="recTitle" type="text" maxlength="60" placeholder="নাম (যেমন: ইন্টারনেট)" aria-label="নিয়মিত খরচের নাম" />' +
      '<div class="row-2">' +
        '<input class="text-input" id="recAmount" type="text" inputmode="numeric" placeholder="টাকা" aria-label="পরিমাণ" />' +
        '<input class="text-input" id="recDay" type="text" inputmode="numeric" placeholder="তারিখ (১-৩১)" aria-label="মাসের তারিখ" />' +
      '</div>' +
      '<div class="row-2">' +
        '<select class="select-input" id="recCategory" aria-label="ধরন">' + d.categories_meta.map((c) =>
          '<option value="' + c.id + '">' + esc(c.bn) + '</option>').join('') + '</select>' +
        '<select class="select-input" id="recMember" aria-label="সদস্য">' + d.members.map((m) =>
          '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') + '</select>' +
      '</div>' +
      '<div class="btn-row"><button class="btn btn-primary" type="button" data-save-rec="1">সেভ করুন</button>' +
        '<button class="btn btn-ghost" type="button" data-cancel-rec="1">বাতিল</button></div>' +
    '</div>' : '';

  const recCard = '<div class="card">' +
    '<div class="card-head"><h2>🔁 নিয়মিত খরচ</h2>' +
      '<button class="link" type="button" data-toggle-rec="1">' + (app.recFormOpen ? 'বন্ধ করুন' : '＋ নতুন') + '</button></div>' +
    '<p class="muted" style="margin-bottom:8px">ভাড়া, বিল, স্কুল ফি — একবার সেট করুন, প্রতি মাসে এক ট্যাপে যোগ হবে (ডুপ্লিকেট হবে না)।</p>' +
    (recRows || '<p class="empty">এখনো কোনো নিয়মিত খরচ নেই।</p>') +
    recForm +
  '</div>';

  const summary = '<div class="card full">' +
    '<div class="total-line" style="padding-top:0"><span>মাসিক আয়</span><b id="sumIncome">৳০</b></div>' +
    '<div class="total-line"><span>বাজেট + রিজার্ভ</span><b id="sumPlan">৳০</b></div>' +
    '<div class="total-line"><span>পরিকল্পনার বাইরে</span><b id="sumLeft">৳০</b></div>' +
    '<div class="total-line"><span>হাতে আছে (খরচের পর)</span><b>' + money(Math.max(0, d.remaining)) + '</b></div>' +
    '<p id="setupMsg" class="muted" style="margin-top:8px"></p>' +
    '<div class="btn-row"><button class="btn btn-primary grow" id="saveSetup" type="button" data-save-budget="1">বাজেট সেভ করুন</button></div>' +
  '</div>';

  host.innerHTML = incomeCard + budgetCard + reserveCard + recCard + summary;
  updateTotals();
}

function collectDraft() {
  const draft = app.draft;
  if (!draft) return null;
  const incomeInput = $('incomeInput');
  if (incomeInput) draft.income = readNumber(incomeInput.value);
  document.querySelectorAll('[data-budget]').forEach((input) => {
    draft.budgets[input.dataset.budget] = readNumber(input.value);
  });
  draft.reserves.forEach((reserve, index) => {
    const nameInput = document.querySelector('[data-res-name="' + index + '"]');
    const amountInput = document.querySelector('[data-res-amount="' + index + '"]');
    if (nameInput) reserve.name = nameInput.value;
    if (amountInput) reserve.amount = readNumber(amountInput.value);
  });
  return draft;
}

function updateTotals() {
  const draft = collectDraft();
  if (!draft) return;
  const budgetTotal = Object.keys(draft.budgets).reduce((sum, key) => sum + draft.budgets[key], 0);
  const reserveTotal = draft.reserves.reduce((sum, r) => sum + r.amount, 0);
  const plan = budgetTotal + reserveTotal;
  const left = draft.income - plan;

  if ($('budgetTotal')) $('budgetTotal').textContent = money(budgetTotal);
  if ($('sumIncome')) $('sumIncome').textContent = money(draft.income);
  if ($('sumPlan')) $('sumPlan').textContent = money(plan);
  if ($('sumLeft')) {
    $('sumLeft').textContent = money(left);
    $('sumLeft').className = left < 0 ? 'total-bad' : 'total-ok';
  }
  const message = $('setupMsg');
  if (message) {
    if (draft.income <= 0) {
      message.className = 'muted';
      message.textContent = 'মাসিক আয় লিখুন।';
    } else if (left < 0) {
      message.className = 'form-error';
      message.textContent = '⚠️ বাজেট আয়ের চেয়ে ' + money(Math.abs(left)) + ' বেশি — এভাবে সেভ হবে না।';
    } else {
      message.className = 'muted';
      message.textContent = '✅ পরিকল্পনার বাইরে ' + money(left) + ' থাকছে সঞ্চয় বা জরুরি খরচের জন্য।';
    }
  }
  const button = $('saveSetup');
  if (button) button.disabled = left < 0 || draft.income <= 0;
}

async function saveSetup() {
  const draft = collectDraft();
  if (!draft) return;
  const button = $('saveSetup');
  if (button) { button.disabled = true; button.textContent = 'সেভ হচ্ছে…'; }
  try {
    const payload = {
      month: app.data.month,
      income: draft.income,
      budgets: draft.budgets,
      reserves: draft.reserves
        .filter((r) => String(r.name).trim() && r.amount > 0)
        .map((r) => ({ name: String(r.name).trim(), amount: r.amount })),
    };
    applyState(await api('/api/setup', { method: 'POST', body: JSON.stringify(payload) }));
    toast('বাজেট সেভ হয়েছে');
  } catch (err) {
    const message = $('setupMsg');
    if (message) { message.className = 'form-error'; message.textContent = err.message; }
    else toast(err.message);
    if (button) { button.disabled = false; button.textContent = 'বাজেট সেভ করুন'; }
  }
}

/* ---------------- family ---------------- */

function renderFamily() {
  const d = app.data;
  const host = $('screen-family');
  const top = d.members[0];

  const cards = d.members.map((m) => {
    const initial = m.name.slice(0, 1);
    return '<div class="member-card">' +
      '<span class="avatar" style="background:' + m.color + '" aria-hidden="true">' + esc(initial) + '</span>' +
      '<span class="member-meta"><strong>' + esc(m.name) + '</strong>' +
        '<small>' + esc(m.role || 'সদস্য') + ' • ' + toBn(m.count) + ' টি খরচ</small>' +
        '<span class="bar" style="margin-top:5px"><span class="bar-fill" style="width:' + m.pct +
          '%;background:' + m.color + '"></span></span></span>' +
      '<span class="member-amt">' + money(m.spent) + '<small>' + toBn(Math.round(m.pct)) + '%</small></span>' +
    '</div>' +
    '<div class="btn-row" style="margin:-4px 0 8px 51px">' +
      '<button class="btn btn-ghost btn-sm" type="button" data-member-view="' + m.id + '">খরচ দেখুন</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-member-del="' + m.id + '">মুছুন</button>' +
    '</div>';
  }).join('');

  host.innerHTML =
    '<div class="card">' +
      '<div class="card-head"><h2>পরিবারের সদস্য</h2><span class="muted">' + toBn(d.members.length) + ' জন</span></div>' +
      (cards || '<p class="empty">সদস্য যোগ করুন।</p>') +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>নতুন সদস্য</h2></div>' +
      '<label class="field-label" for="memberName">নাম</label>' +
      '<input class="text-input" id="memberName" type="text" maxlength="30" placeholder="যেমন: দাদা" />' +
      '<label class="field-label" for="memberRole">ভূমিকা (ঐচ্ছিক)</label>' +
      '<input class="text-input" id="memberRole" type="text" maxlength="30" placeholder="যেমন: অবসরপ্রাপ্ত" />' +
      '<div class="btn-row"><button class="btn btn-primary" type="button" data-add-member="1">যোগ করুন</button></div>' +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>পরিবারের সারসংক্ষেপ</h2></div>' +
      '<div class="report-stats">' +
        '<div class="stat"><small>মোট খরচ</small><b>' + money(d.spent) + '</b></div>' +
        '<div class="stat"><small>সদস্য</small><b>' + toBn(d.members.length) + ' জন</b></div>' +
        '<div class="stat"><small>সবচেয়ে বেশি</small><b>' + (top ? esc(top.name) : '—') + '</b></div>' +
      '</div>' +
      '<p class="muted" style="margin-top:10px">প্রতিটি খরচে কে দিয়েছেন সেটি বাছাই করা যায় — ফলে বোঝা যায় কে কোথায় বেশি খরচ করছেন।</p>' +
    '</div>';
}

/* ---------------- insights ---------------- */

function renderInsights() {
  const d = app.data;
  const host = $('screen-insights');
  const cats = d.categories.filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent)
    .map((c) => ({ name: c.bn, bn: c.bn, icon: c.icon, color: c.color, total: c.spent, pct: (c.spent / d.spent) * 100 }));

  const daily = d.daily.filter((x) => x.day <= d.day);
  const maxDaily = Math.max.apply(null, daily.map((x) => x.total).concat([1]));
  const avg = daily.length ? daily.reduce((sum, x) => sum + x.total, 0) / daily.length : 0;
  const bars = daily.length ? daily.slice(-21).map((x) => {
    const height = Math.max(3, (x.total / maxDaily) * 100);
    const hot = x.total > avg * 1.6;
    return '<div class="bar-col' + (hot ? ' hot' : '') + (x.date === d.today ? ' today' : '') +
      '" title="' + esc(bnDate(x.date)) + ': ' + money(x.total) + '">' +
      '<div class="fill" style="height:' + height.toFixed(1) + '%"></div>' +
      '<span class="lbl">' + toBn(x.day) + '</span></div>';
  }).join('') : '';

  const small = d.insights.small;
  const topSmall = small.top
    ? '<p class="muted" style="margin-top:8px">সবচেয়ে বেশি: ' + small.top.icon + ' ' + esc(small.top.bn) +
      ' — ' + money(small.top.total) + ' (' + toBn(small.top.count) + ' বার)</p>' : '';

  const compare = d.insights.compare.slice(0, 6);
  const compareHtml = compare.length ? compare.map((c) =>
    '<div class="compare-row"><span aria-hidden="true">' + c.icon + '</span>' +
    '<span class="name">' + esc(c.bn) + '</span>' +
    '<span class="diff ' + (c.diff > 0 ? 'up' : 'down') + '">' + (c.diff > 0 ? '▲ ' : '▼ ') +
    money(Math.abs(c.diff)) + '</span></div>').join('')
    : '<p class="empty">গত মাসের ডেটা নেই।</p>';

  const tips = d.insights.tips.map((tip) =>
    '<div class="tip"><span class="ico" aria-hidden="true">•</span><span>' + esc(tip) + '</span></div>').join('');

  host.innerHTML =
    donutCard('খরচের ভাগ', cats, Math.max(d.spent, 1), 'মোট খরচ') +
    '<div class="card">' +
      '<div class="card-head"><h2>দিনভিত্তিক খরচ</h2><span class="muted">গড় ' + money(avg) + '</span></div>' +
      (bars ? '<div class="bars">' + bars + '</div>' : '<p class="empty">ডেটা নেই।</p>') +
      '<p class="muted" style="margin-top:10px">🟡 লম্বা হলুদ দিন = গড়ের চেয়ে অনেক বেশি খরচ</p>' +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>🔍 ফাঁকফোকর ডিটেক্টর</h2></div>' +
      '<div class="big-stat"><b>' + toBn(Math.round(small.pct)) + '%</b><span>খরচ গেছে ছোট খরচে</span></div>' +
      '<p class="muted" style="margin-top:6px">' + toBn(small.count) + ' টি খরচ, মোট ' + money(small.total) +
        ' (প্রতিটি ৳১০০ বা তার কম)</p>' + topSmall +
      (small.potential > 0 ? '<p class="roundup-hint" style="margin-top:10px">অর্ধেক কমানো গেলে মাসে ' +
        money(small.potential) + ' বাঁচবে — বছরে ' + money(small.potential * 12) + '।</p>' : '') +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>গত মাসের সাথে তুলনা</h2><span class="muted">একই সময় পর্যন্ত</span></div>' +
      compareHtml +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>মাস শেষে আন্দাজ</h2><span class="muted">গড়ে ভিত্তি করে</span></div>' +
      '<div class="big-stat"><b>' + money(d.est_month_end) + '</b><span>খরচ হতে পারে</span></div>' +
      '<p class="muted" style="margin-top:6px">এই গতিতে চললে বাজেট ' + money(d.budget_total) + ' এর ' +
        toBn(Math.round(pct(d.est_month_end, d.budget_total || 1))) + '% ব্যবহার হবে।</p>' +
      (d.est_month_end > d.budget_total
        ? '<p class="form-error" style="margin-top:10px">⚠️ বাজেট ছাড়িয়ে যেতে পারে — এখনই খরচ কমান।</p>'
        : '<p class="roundup-hint" style="margin-top:10px">✅ বাজেটের মধ্যেই থাকবে।</p>') +
      (d.streak > 0 ? '<p class="muted" style="margin-top:10px">🔥 টানা ' + toBn(d.streak) + ' দিন খরচ লিখেছেন।</p>' : '') +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>💡 আপনার জন্য পরামর্শ</h2><span class="muted">আসল ডেটা থেকে</span></div>' +
      '<div class="tips">' + tips + '</div>' +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>কীভাবে হিসাব হয়</h2><span class="muted">কোনো লুকানো সংখ্যা নেই</span></div>' +
      '<p class="muted">আজকের নিরাপদ খরচ = (আয় − রিজার্ভ − এ মাসের খরচ) ÷ মাসে বাকি দিন। ' +
        'এখন হিসাব: (' + money(d.income) + ' − ' + money(d.reserved) + ' − ' + money(d.spent) + ') ÷ ' +
        toBn(Math.max(1, d.days_left)) + ' দিন = <b>' + money(d.safe_today) + '</b>।</p>' +
      '<p class="muted" style="margin-top:8px">“মাস শেষে আন্দাজ” হলো এখনকার দৈনিক গড় × মাসের দিন — এটি অনুমান, কোনো নিশ্চিত ভবিষ্যদ্বাণী নয়।</p>' +
    '</div>';
}

/* ---------------- reports ---------------- */

async function loadReport(range, preset) {
  app.reportRange = { from: range.from, to: range.to, preset: preset };
  try {
    app.report = await api('/api/reports?from=' + range.from + '&to=' + range.to);
    if (app.screen === 'reports') renderReports();
  } catch (err) {
    toast(err.message);
  }
}

function rangeFor(preset) {
  const d = app.data;
  const today = d.today;
  if (preset === 'prev') {
    const prev = shiftMonth(d.month, -1);
    return { from: prev + '-01', to: lastDayISO(prev) };
  }
  if (preset === '7') return { from: addDays(today, -6), to: today };
  if (preset === '30') return { from: addDays(today, -29), to: today };
  return { from: d.month + '-01', to: d.is_current_month ? today : lastDayISO(d.month) };
}

function renderReports() {
  const d = app.data;
  const host = $('screen-reports');
  const report = app.report || d.reports;
  const range = app.reportRange || { from: d.month + '-01', to: d.today, preset: 'month' };

  const presets = [['month', 'এই মাস'], ['prev', 'গত মাস'], ['7', 'গত ৭ দিন'], ['30', 'গত ৩০ দিন']];
  const presetRow = presets.map((p) =>
    '<button class="preset' + (range.preset === p[0] ? ' active' : '') + '" type="button" data-preset="' + p[0] + '">' +
    p[1] + '</button>').join('');

  const weeklyMax = Math.max.apply(null, report.weekly.map((w) => w.total).concat([1]));
  const weeklyHtml = report.weekly.map((w) =>
    '<div class="bar-col" title="' + esc(w.from) + ' → ' + esc(w.to) + ': ' + money(w.total) + '">' +
    '<div class="fill" style="height:' + Math.max(3, (w.total / weeklyMax) * 100).toFixed(1) + '%"></div>' +
    '<span class="lbl">' + esc(w.label.replace('সপ্তাহ ', 'স')) + '</span></div>').join('');

  const monthMax = Math.max.apply(null, report.monthly.map((m) => Math.max(m.income, m.spent)).concat([1]));
  const monthlyHtml = report.monthly.map((m) =>
    '<div class="mbar-col" title="' + esc(m.label) + ': আয় ' + money(m.income) + ', খরচ ' + money(m.spent) + '">' +
      '<div class="mbar-pair">' +
        '<div class="mbar income" style="height:' + Math.max(3, (m.income / monthMax) * 100).toFixed(1) + '%"></div>' +
        '<div class="mbar spent" style="height:' + Math.max(3, (m.spent / monthMax) * 100).toFixed(1) + '%"></div>' +
      '</div>' +
      '<span class="mbar-label">' + esc(BN_MONTH_SHORT[Number(m.month.slice(5, 7)) - 1]) + '</span>' +
    '</div>').join('');

  const memberRows = report.by_member.length ? report.by_member.map((m) =>
    '<div class="compare-row"><span class="dot" style="background:' + m.color + '"></span>' +
    '<span class="name">' + esc(m.name) + '</span>' +
    '<span class="muted">' + toBn(m.count) + ' টি</span>' +
    '<span class="diff">' + money(m.total) + '</span></div>').join('')
    : '<p class="empty">এই সময়ে কোনো খরচ নেই।</p>';

  const calMax = Math.max.apply(null, d.daily.map((x) => x.total).concat([1]));
  const firstWeekday = new Date(Number(d.month.slice(0, 4)), Number(d.month.slice(5, 7)) - 1, 1).getDay();
  const blanks = Array.from({ length: firstWeekday }, () => '<div class="cal-cell blank" aria-hidden="true"></div>').join('');
  const calCells = d.daily.map((x) => {
    const ratio = x.total / calMax;
    const alpha = x.total > 0 ? 0.12 + ratio * 0.55 : 0;
    return '<div class="cal-cell' + (x.total > 0 ? ' has' : '') + (x.date === d.today ? ' today' : '') +
      '" style="background:' + (x.total > 0 ? 'rgba(5,150,105,' + alpha.toFixed(2) + ')' : 'var(--bg-soft)') + '"' +
      ' title="' + esc(bnDate(x.date)) + ': ' + money(x.total) + '">' +
      '<span class="cal-day">' + toBn(x.day) + '</span>' +
      (x.total > 0 ? '<span class="cal-amt">' + compactAmount(x.total) + '</span>' : '') +
    '</div>';
  }).join('');

  host.innerHTML =
    '<div class="card full">' +
      '<div class="card-head"><h2>রিপোর্ট</h2>' +
        '<a class="link" href="/api/export.csv?month=' + d.month + '" download>⬇ CSV ডাউনলোড</a></div>' +
      '<div class="preset-row">' + presetRow + '</div>' +
      '<div class="filter-row" style="margin-top:10px">' +
        '<input class="select-input" type="date" id="reportFrom" value="' + esc(range.from) + '" aria-label="শুরুর তারিখ" />' +
        '<input class="select-input" type="date" id="reportTo" value="' + esc(range.to) + '" aria-label="শেষের তারিখ" />' +
      '</div>' +
      '<div class="btn-row"><button class="btn btn-ghost btn-sm" type="button" data-apply-range="1">এই সময়ের রিপোর্ট দেখুন</button></div>' +
      '<div class="report-stats" style="margin-top:14px">' +
        '<div class="stat"><small>মোট খরচ</small><b>' + money(report.total) + '</b></div>' +
        '<div class="stat"><small>লেনদেন</small><b>' + toBn(report.count) + '</b></div>' +
        '<div class="stat"><small>দৈনিক গড়</small><b>' + money(report.avg_daily) + '</b></div>' +
      '</div>' +
      '<p class="muted" style="margin-top:8px">' + esc(report.range.from) + ' → ' + esc(report.range.to) +
        ' • রাউন্ড-আপ জমেছে ' + money(report.savings_total) + '</p>' +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>সাপ্তাহিক খরচ</h2><span class="muted">' + money(report.total) + '</span></div>' +
      (report.weekly.length ? '<div class="bars">' + weeklyHtml + '</div>' : '<p class="empty">ডেটা নেই।</p>') +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>আয় vs খরচ (৬ মাস)</h2></div>' +
      '<div class="monthly-bars">' + monthlyHtml + '</div>' +
      '<div class="legend-key"><span><i style="background:var(--line)"></i>আয়</span>' +
        '<span><i style="background:var(--brand-2)"></i>খরচ</span></div>' +
    '</div>' +
    donutCard('ধরন অনুযায়ী', report.by_category.map((c) => ({
      name: c.bn, icon: c.icon, color: c.color, total: c.total, pct: c.pct })), Math.max(report.total, 1), 'নির্বাচিত সময়') +
    '<div class="card">' +
      '<div class="card-head"><h2>সদস্য অনুযায়ী</h2></div>' + memberRows +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>মাসিক ক্যালেন্ডার</h2><span class="muted">' + monthTitle(d.month) + '</span></div>' +
      '<div class="calendar">' + BN_WEEK.map((w) => '<div class="cal-head">' + w + '</div>').join('') +
        blanks + calCells + '</div>' +
      '<p class="muted" style="margin-top:10px">গাঢ় সবুজ = ওই দিনে বেশি খরচ।</p>' +
    '</div>';
}

/* ---------------- settings ---------------- */

function accountCard() {
  const user = (app.auth && app.auth.user) || {};
  const name = user.display_name || user.username || '—';
  const initial = String(name).trim().slice(0, 1).toUpperCase();
  let last = '—';
  if (user.last_login) {
    const when = new Date(user.last_login);
    if (!isNaN(when.getTime())) {
      last = toBn(when.getDate()) + ' ' + BN_MONTHS[when.getMonth()] + ' ' +
        toBn(String(when.getFullYear())) + ', ' + toBn(String(when.getHours()).padStart(2, '০')) +
        ':' + toBn(String(when.getMinutes()).padStart(2, '০'));
    }
  }
  return '<div class="card full">' +
    '<div class="card-head"><h2>🔐 অ্যাকাউন্ট ও নিরাপত্তা</h2>' +
      '<span class="muted">session ১২ ঘণ্টা</span></div>' +
    '<div class="account-row">' +
      '<span class="account-avatar" aria-hidden="true">' + esc(initial) + '</span>' +
      '<span class="account-meta"><strong>' + esc(name) + '</strong>' +
        '<small>@' + esc(user.username || '') + (user.is_owner ? ' • পরিবারের মালিক' : '') + '</small>' +
        '<small>শেষ লগইন: ' + last + '</small></span>' +
    '</div>' +
    '<p class="muted" style="margin-top:6px">পাসওয়ার্ড বদলালে অন্য সব ডিভাইসের সেশন বন্ধ হয়ে যায়। ' +
      'পাসওয়ার্ড scrypt দিয়ে হ্যাশ করা — কোথাও প্লেইন টেক্সটে রাখা নেই।</p>' +
    '<div class="pw-grid">' +
      '<input id="pwCurrent" class="text-input" type="password" maxlength="128" ' +
        'placeholder="বর্তমান পাসওয়ার্ড" autocomplete="current-password" aria-label="বর্তমান পাসওয়ার্ড" />' +
      '<input id="pwNew" class="text-input" type="password" maxlength="128" ' +
        'placeholder="নতুন পাসওয়ার্ড (৮+ অক্ষর, একটি সংখ্যা)" autocomplete="new-password" aria-label="নতুন পাসওয়ার্ড" />' +
      '<input id="pwNew2" class="text-input" type="password" maxlength="128" ' +
        'placeholder="নতুন পাসওয়ার্ড আবার" autocomplete="new-password" aria-label="নতুন পাসওয়ার্ড আবার" />' +
    '</div>' +
    '<p id="pwMsg" class="muted" style="margin-top:8px"></p>' +
    '<div class="btn-row">' +
      '<button class="btn btn-primary btn-sm" type="button" data-save-password="1">পাসওয়ার্ড বদলান</button>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-logout="1">লগআউট</button>' +
    '</div>' +
  '</div>';
}

function renderSettings() {
  const d = app.data;
  const host = $('screen-settings');
  host.innerHTML =
    accountCard() +
    '<div class="card">' +
      '<div class="card-head"><h2>পরিবারের নাম</h2></div>' +
      '<label class="field-label" for="householdInput">নাম</label>' +
      '<input class="text-input" id="householdInput" type="text" maxlength="60" value="' + esc(d.household) + '" />' +
      '<div class="btn-row"><button class="btn btn-primary btn-sm" type="button" data-save-household="1">সেভ করুন</button></div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>পছন্দ</h2></div>' +
      '<div class="setting-row"><span><strong>ডার্ক মোড</strong><small>রাতে চোখের আরাম</small></span>' +
        '<button class="switch' + (app.theme === 'dark' ? ' on' : '') + '" type="button" data-theme-toggle="1" ' +
        'role="switch" aria-checked="' + (app.theme === 'dark') + '" aria-label="ডার্ক মোড"></button></div>' +
      '<div class="setting-row"><span><strong>মাসের রিপোর্ট ডাউনলোড</strong><small>CSV — Excel-এ খুলবে</small></span>' +
        '<a class="btn btn-ghost btn-sm" href="/api/export.csv?month=' + d.month + '" download>⬇ CSV</a></div>' +
      '<div class="setting-row"><span><strong>প্রিন্ট / PDF</strong><small>রিপোর্ট পেজ থেকে প্রিন্ট করুন</small></span>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-goto="reports">রিপোর্ট</button></div>' +
    '</div>' +
    '<div class="card">' +
      '<div class="card-head"><h2>ডেটা</h2></div>' +
      '<p class="muted">সব তথ্য আপনার কম্পিউটারের <b>data/pocketplan.db</b> ফাইলে থাকে। সার্ভার বন্ধ করলেও হারাবে না।</p>' +
      '<div class="btn-row"><button class="btn btn-danger btn-sm" type="button" data-reset="1">ডেমো ডেটা রিসেট করুন</button></div>' +
    '</div>' +
    '<div class="card full">' +
      '<div class="card-head"><h2>অ্যাপ সম্পর্কে</h2></div>' +
      '<p class="muted">পকেটপ্ল্যান — বাংলাদেশের মধ্যবিত্ত পরিবারের জন্য স্মার্ট বাজেট অ্যাসিস্ট্যান্ট। ' +
        'এখানকার প্রতিটি সংখ্যা আসল লেনদেন থেকে হিসাব করা — কোনো নকল দেখানো সংখ্যা নেই।</p>' +
      '<div class="report-stats" style="margin-top:12px">' +
        '<div class="stat"><small>এই মাসের লেনদেন</small><b>' + toBn(d.expenses.length) + '</b></div>' +
        '<div class="stat"><small>সদস্য</small><b>' + toBn(d.members.length) + '</b></div>' +
        '<div class="stat"><small>নিয়মিত খরচ</small><b>' + toBn(d.recurring.length) + '</b></div>' +
      '</div>' +
    '</div>';
}

/* ---------------- confirm ---------------- */

function confirmAction(title, text, okLabel) {
  return new Promise((resolve) => {
    const dialog = $('confirmDialog');
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmOk').textContent = okLabel || 'হ্যাঁ, নিশ্চিত';
    const done = (value) => {
      dialog.close();
      $('confirmOk').onclick = null;
      $('confirmCancel').onclick = null;
      resolve(value);
    };
    $('confirmOk').onclick = () => done(true);
    $('confirmCancel').onclick = () => done(false);
    dialog.showModal();
  });
}

/* ---------------- expense sheet ---------------- */

function defaultDateFor(month) {
  const d = app.data;
  if (d && month === d.month) return d.today;
  return month + '-' + String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, '0');
}

function openSheet(options) {
  const opts = options || {};
  const d = app.data;
  const editing = opts.expense || null;
  app.sheet = editing ? { mode: 'edit', id: editing.id, category: editing.category }
    : { mode: 'create', id: null, category: opts.category || null };

  $('sheetTitle').textContent = editing ? 'খরচ সম্পাদনা' : 'খরচ যোগ করুন';
  $('amountInput').value = editing ? editing.amount : (opts.amount || '');
  $('noteInput').value = editing ? editing.note : '';
  $('dateInput').value = editing ? editing.spent_on : defaultDateFor(app.month);
  $('sheetError').classList.add('hidden');
  $('deleteBtn').classList.toggle('hidden', !editing);

  $('memberSelect').innerHTML = d.members.map((m) =>
    '<option value="' + m.id + '"' + ((editing ? editing.member_id : defaultMemberId()) === m.id ? ' selected' : '') +
    '>' + esc(m.name) + '</option>').join('');
  $('methodSelect').innerHTML = d.methods.map((method) =>
    '<option value="' + esc(method) + '"' + ((editing ? editing.method : 'ক্যাশ') === method ? ' selected' : '') +
    '>' + esc(method) + '</option>').join('');

  $('sheetAmountChips').innerHTML = [20, 50, 100, 200, 500, 1000].map((amount) =>
    '<button class="chip" type="button" data-sheet-amount="' + amount + '">' + money(amount) + '</button>').join('');

  $('sheetCatGrid').innerHTML = d.categories_meta.map((c) =>
    '<button class="cat-chip' + (app.sheet.category === c.id ? ' picked' : '') + '" type="button" data-sheet-cat="' + c.id + '"' +
    ' aria-pressed="' + (app.sheet.category === c.id) + '">' +
    '<span class="emoji" aria-hidden="true">' + c.icon + '</span><span>' + esc(c.bn) + '</span></button>').join('');

  updateRoundup();
  $('overlay').classList.remove('hidden');
  $('sheet').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('amountInput').focus(), 70);
}

function closeSheet() {
  $('overlay').classList.add('hidden');
  $('sheet').classList.add('hidden');
  document.body.style.overflow = '';
  app.sheet = null;
}

function updateRoundup() {
  const amount = readNumber($('amountInput').value);
  const extra = roundupOf(amount);
  const host = $('roundupHint');
  if (extra > 0) {
    host.classList.remove('hidden');
    host.textContent = '🫙 রাউন্ড-আপ: ' + money(amount) + ' কে ' + money(amount + extra) +
      ' ধরা হবে — ' + money(extra) + ' মাটির ব্যাংকে জমবে।';
  } else {
    host.classList.add('hidden');
  }
}

function showSheetError(message) {
  const host = $('sheetError');
  host.textContent = message;
  host.classList.remove('hidden');
}

async function saveExpense() {
  if (app.busy) return;
  const amount = readNumber($('amountInput').value);
  if (amount <= 0) { showSheetError('টাকার পরিমাণ লিখুন (শূন্যের বেশি)।'); $('amountInput').focus(); return; }
  if (!app.sheet || !app.sheet.category) { showSheetError('খরচের ধরন বাছুন।'); return; }
  $('sheetError').classList.add('hidden');
  app.busy = true;
  const button = $('saveBtn');
  button.disabled = true;
  button.textContent = 'সেভ হচ্ছে…';

  const payload = {
    amount: amount,
    category: app.sheet.category,
    note: $('noteInput').value,
    member_id: Number($('memberSelect').value),
    method: $('methodSelect').value,
    spent_on: $('dateInput').value || defaultDateFor(app.month),
  };

  try {
    const editing = app.sheet.mode === 'edit';
    const next = editing
      ? await api('/api/expenses/' + app.sheet.id, { method: 'PATCH', body: JSON.stringify(payload) })
      : await api('/api/expenses', { method: 'POST', body: JSON.stringify(payload) });
    const saved = next.saved || { roundup: 0 };
    closeSheet();
    applyState(next);
    toast((editing ? 'আপডেট হয়েছে' : money(amount) + ' যোগ হয়েছে') +
      (saved.roundup > 0 && !editing ? ' • 🫙 ' + money(saved.roundup) + ' জমল' : ''));
  } catch (err) {
    showSheetError(err.message);
  } finally {
    app.busy = false;
    button.disabled = false;
    button.textContent = 'সেভ করুন';
  }
}

async function quickAdd(category, amount, note, memberId) {
  if (app.busy) return;
  app.busy = true;
  try {
    const payload = {
      amount: amount,
      category: category,
      note: note || '',
      member_id: memberId || defaultMemberId(),
      method: 'ক্যাশ',
      spent_on: defaultDateFor(app.month),
    };
    const next = await api('/api/expenses', { method: 'POST', body: JSON.stringify(payload) });
    app.pendingAmount = null;
    const saved = next.saved || { roundup: 0 };
    applyState(next);
    toast(money(amount) + ' যোগ হয়েছে' + (saved.roundup > 0 ? ' • 🫙 ' + money(saved.roundup) + ' জমল' : ''));
  } catch (err) {
    toast(err.message);
  } finally {
    app.busy = false;
  }
}

async function deleteExpense() {
  if (!app.sheet || app.sheet.mode !== 'edit' || app.busy) return;
  const okay = await confirmAction('খরচ মুছবেন?', 'মুছে ফেললে এই খরচটি আর ফেরত আনা যাবে না।', 'হ্যাঁ, মুছুন');
  if (!okay) return;
  app.busy = true;
  try {
    const next = await api('/api/expenses/' + app.sheet.id, { method: 'DELETE' });
    closeSheet();
    applyState(next);
    toast('খরচটি মুছে ফেলা হয়েছে');
  } catch (err) {
    showSheetError(err.message);
  } finally {
    app.busy = false;
  }
}

/* ---------------- member / recurring actions ---------------- */

async function addMember() {
  const nameInput = $('memberName');
  const roleInput = $('memberRole');
  if (!nameInput) return;
  const name = nameInput.value.trim();
  if (!name) { toast('সদস্যের নাম লিখুন'); nameInput.focus(); return; }
  try {
    applyState(await api('/api/members', {
      method: 'POST',
      body: JSON.stringify({ name: name, role: roleInput ? roleInput.value.trim() : '' }),
    }));
    toast(name + ' যোগ হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function deleteMember(memberId) {
  const member = app.data.members.find((m) => m.id === memberId);
  if (!member) return;
  const okay = await confirmAction('সদস্য মুছবেন?', member.name + ' কে মুছে ফেললে সদস্য তালিকা থেকে সরে যাবে।', 'হ্যাঁ, মুছুন');
  if (!okay) return;
  try {
    applyState(await api('/api/members/' + memberId, { method: 'DELETE' }));
    toast('সদস্য মুছে ফেলা হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function postRecurring(recurringId) {
  try {
    const next = await api('/api/recurring/' + recurringId + '/post', { method: 'POST' });
    applyState(next);
    toast('নিয়মিত খরচটি এই মাসে যোগ হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function deleteRecurring(recurringId) {
  const okay = await confirmAction('নিয়মিত খরচ মুছবেন?', 'এটি মুছলে ভবিষ্যতে আর নিজে থেকে যোগ হবে না।', 'হ্যাঁ, মুছুন');
  if (!okay) return;
  try {
    applyState(await api('/api/recurring/' + recurringId, { method: 'DELETE' }));
    toast('মুছে ফেলা হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function saveRecurring() {
  const title = ($('recTitle') || {}).value || '';
  const amount = readNumber(($('recAmount') || {}).value);
  const day = readNumber(($('recDay') || {}).value);
  if (!title.trim()) { toast('নিয়মিত খরচের নাম লিখুন'); return; }
  if (amount <= 0) { toast('পরিমাণ লিখুন'); return; }
  if (day < 1 || day > 31) { toast('তারিখ ১ থেকে ৩১ এর মধ্যে দিন'); return; }
  try {
    applyState(await api('/api/recurring', {
      method: 'POST',
      body: JSON.stringify({
        title: title.trim(),
        amount: amount,
        day_of_month: day,
        category: $('recCategory').value,
        member_id: Number($('recMember').value),
      }),
    }));
    app.recFormOpen = false;
    render();
    toast('নিয়মিত খরচ যোগ হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function saveHousehold() {
  const input = $('householdInput');
  if (!input) return;
  const value = input.value.trim();
  if (!value) { toast('পরিবারের নাম লিখুন'); input.focus(); return; }
  try {
    applyState(await api('/api/settings', { method: 'POST', body: JSON.stringify({ household: value }) }));
    toast('নাম সেভ হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

async function resetDemo() {
  const okay = await confirmAction('ডেমো ডেটা রিসেট করবেন?', 'আপনার সব খরচ, বাজেট ও সদস্য মুছে নতুন ডেমো ডেটা বসবে। এটি ফেরানো যাবে না।', 'হ্যাঁ, রিসেট');
  if (!okay) return;
  try {
    app.reportRange = null;
    applyState(await api('/api/reset-demo', { method: 'POST' }));
    toast('ডেমো ডেটা রিসেট হয়েছে');
  } catch (err) {
    toast(err.message);
  }
}

/* ---------------- events ---------------- */

function bindEvents() {
  document.addEventListener('click', (event) => {
    const target = event.target;

    const screenBtn = target.closest('[data-screen]');
    if (screenBtn) { showScreen(screenBtn.dataset.screen); return; }

    const goto = target.closest('[data-goto]');
    if (goto) { showScreen(goto.dataset.goto); return; }

    if (target.closest('[data-open-sheet]')) { openSheet({ amount: app.pendingAmount || '' }); return; }

    if (target.closest('[data-today]')) {
      app.filters.day = 'today';
      app.filters.q = '';
      app.filters.member = 'all';
      app.filters.category = 'all';
      showScreen('transactions');
      return;
    }

    const dayBtn = target.closest('[data-day]');
    if (dayBtn) {
      app.filters.day = dayBtn.dataset.day;
      renderTransactions();
      return;
    }

    const amountBtn = target.closest('[data-amount]');
    if (amountBtn) {
      const value = Number(amountBtn.dataset.amount);
      app.pendingAmount = app.pendingAmount === value ? null : value;
      render();
      return;
    }

    const quickCat = target.closest('[data-quickcat]');
    if (quickCat) {
      if (!app.pendingAmount) { toast('আগে টাকার পরিমাণ বাছুন'); return; }
      quickAdd(quickCat.dataset.quickcat, app.pendingAmount);
      return;
    }

    const tpl = target.closest('[data-tpl-cat]');
    if (tpl) {
      quickAdd(tpl.dataset.tplCat, Number(tpl.dataset.tplAmount), tpl.dataset.tplNote);
      return;
    }

    const expenseBtn = target.closest('[data-expense]');
    if (expenseBtn) {
      const item = app.data.expenses.find((e) => e.id === Number(expenseBtn.dataset.expense));
      if (item) openSheet({ expense: item });
      return;
    }

    const sheetCat = target.closest('[data-sheet-cat]');
    if (sheetCat) {
      if (!app.sheet) return;
      app.sheet.category = sheetCat.dataset.sheetCat;
      document.querySelectorAll('[data-sheet-cat]').forEach((node) => {
        const picked = node.dataset.sheetCat === app.sheet.category;
        node.classList.toggle('picked', picked);
        node.setAttribute('aria-pressed', String(picked));
      });
      return;
    }

    const sheetAmount = target.closest('[data-sheet-amount]');
    if (sheetAmount) {
      $('amountInput').value = sheetAmount.dataset.sheetAmount;
      updateRoundup();
      return;
    }

    const resDelete = target.closest('[data-res-del]');
    if (resDelete) {
      collectDraft();
      app.draft.reserves.splice(Number(resDelete.dataset.resDel), 1);
      renderBudgets();
      return;
    }

    if (target.closest('[data-add-reserve]')) {
      collectDraft();
      app.draft.reserves.push({ name: '', amount: 0 });
      renderBudgets();
      const inputs = document.querySelectorAll('[data-res-name]');
      if (inputs.length) inputs[inputs.length - 1].focus();
      return;
    }

    if (target.closest('[data-save-budget]')) { saveSetup(); return; }

    if (target.closest('[data-toggle-rec]')) {
      app.recFormOpen = !app.recFormOpen;
      renderBudgets();
      return;
    }
    if (target.closest('[data-cancel-rec]')) { app.recFormOpen = false; renderBudgets(); return; }
    if (target.closest('[data-save-rec]')) { saveRecurring(); return; }

    const recPost = target.closest('[data-rec-post]');
    if (recPost) { postRecurring(Number(recPost.dataset.recPost)); return; }

    const recDelete = target.closest('[data-rec-del]');
    if (recDelete) { deleteRecurring(Number(recDelete.dataset.recDel)); return; }

    if (target.closest('[data-add-member]')) { addMember(); return; }

    const memberView = target.closest('[data-member-view]');
    if (memberView) {
      app.filters.member = memberView.dataset.memberView;
      app.filters.q = '';
      app.filters.category = 'all';
      showScreen('transactions');
      return;
    }

    const memberDelete = target.closest('[data-member-del]');
    if (memberDelete) { deleteMember(Number(memberDelete.dataset.memberDel)); return; }

    const preset = target.closest('[data-preset]');
    if (preset) {
      const kind = preset.dataset.preset;
      loadReport(rangeFor(kind), kind);
      return;
    }

    if (target.closest('[data-apply-range]')) {
      const from = ($('reportFrom') || {}).value;
      const to = ($('reportTo') || {}).value;
      if (!from || !to) { toast('দুটি তারিখই বাছুন'); return; }
      if (to < from) { toast('শেষের তারিখ শুরুর তারিখের পরে হতে হবে'); return; }
      loadReport({ from: from, to: to }, 'custom');
      return;
    }

    if (target.closest('[data-theme-toggle]')) {
      applyTheme(app.theme === 'dark' ? 'light' : 'dark');
      if (app.screen === 'settings') renderSettings();
      return;
    }

    if (target.closest('[data-save-household]')) { saveHousehold(); return; }
    if (target.closest('[data-reset]')) { resetDemo(); return; }

    if (target.closest('#prevMonth')) { loadMonth(shiftMonth(app.month, -1)); return; }
    if (target.closest('#nextMonth')) {
      const next = shiftMonth(app.month, 1);
      if (next > shiftMonth(app.data.today.slice(0, 7), 1)) { toast('এর পরের মাসের হিসাব এখনো দরকার নেই'); return; }
      loadMonth(next);
      return;
    }
  });

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'txnSearch') {
      app.filters.q = target.value;
      renderTxnList();
      return;
    }
    if (target.id === 'incomeInput' || target.dataset.budget !== undefined ||
        target.dataset.resAmount !== undefined || target.dataset.resName !== undefined) {
      updateTotals();
      return;
    }
    if (target.id === 'amountInput') {
      target.value = target.value
        .replace(/[০-৯]/g, (ch) => String(BN_DIGITS.indexOf(ch)))
        .replace(/[^\d.]/g, '')
        .replace(/(\..*)\./g, '$1');
      updateRoundup();
      return;
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (target.id === 'txnMember') { app.filters.member = target.value; renderTxnList(); }
    if (target.id === 'txnCat') { app.filters.category = target.value; renderTxnList(); }
  });

  $('themeBtn').addEventListener('click', () => {
    applyTheme(app.theme === 'dark' ? 'light' : 'dark');
    if (app.screen === 'settings') renderSettings();
  });

  $('sheetClose').addEventListener('click', closeSheet);
  $('overlay').addEventListener('click', closeSheet);
  $('saveBtn').addEventListener('click', saveExpense);
  $('deleteBtn').addEventListener('click', deleteExpense);

  $('amountInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveExpense();
  });
  $('noteInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') saveExpense();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('sheet').classList.contains('hidden')) closeSheet();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    const id = (event.target && event.target.id) || '';
    if (id === 'memberName' || id === 'memberRole') addMember();
    if (id === 'householdInput') saveHousehold();
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (app.data) renderHeader();
    }, 150);
  });

  // ---------------- authentication ----------------
  $('loginForm').addEventListener('submit', doLogin);
  $('registerForm').addEventListener('submit', doRegister);

  $('switchToRegister').addEventListener('click', () => {
    $('loginForm').classList.add('hidden');
    $('registerForm').classList.remove('hidden');
    $('switchToRegister').classList.add('hidden');
    $('switchToLogin').classList.remove('hidden');
    $('demoHint').classList.add('hidden');
    $('authTitle').textContent = 'নতুন অ্যাকাউন্ট';
    $('authSub').textContent = 'এই ডিভাইসে পরিবারের সদস্যদের জন্য আলাদা লগইন তৈরি করুন।';
    $('regError').classList.add('hidden');
    $('regName').focus();
  });

  $('switchToLogin').addEventListener('click', () => {
    showAuth();
    $('loginUser').focus();
  });

  $('demoHint').addEventListener('click', () => {
    $('loginUser').value = 'family';
    $('loginPass').value = 'Demo@2026';
    $('loginBtn').focus();
  });

  $('regPass').addEventListener('input', updateStrength);

  $('userChip').addEventListener('click', () => {
    showScreen('settings');
  });

  document.addEventListener('click', (event) => {
    const toggle = event.target.closest('[data-toggle-pass]');
    if (toggle) {
      const input = $(toggle.dataset.togglePass);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? '🙈' : '👁';
      toggle.setAttribute('aria-label', show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন');
      return;
    }
    if (event.target.closest('[data-save-password]')) { savePassword(); return; }
    if (event.target.closest('[data-logout]')) {
      confirmAction('লগআউট করবেন?', 'আবার ঢুকতে পাসওয়ার্ড লাগবে। ডেটা নিরাপদে থাকবে।', 'হ্যাঁ, লগআউট')
        .then((okay) => { if (okay) doLogout(); });
      return;
    }
  });
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  });
}

boot();
