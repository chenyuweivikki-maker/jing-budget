import {
  AI_PRESETS,
  CATEGORIES,
  VERDICT_META,
  addDaysYMD,
  allowanceForDate,
  categoryOf,
  categoryTotals,
  clamp,
  computeStats,
  computeStreak,
  dailySeries,
  dateLabel,
  daysBetween,
  monthDayCN,
  money,
  round2,
  splitMoney,
  sumAmount,
  timeOf,
  todayStr,
  uid,
  weekdayCN,
} from './data.js';
import {
  aiModeLabel,
  analysisInsights,
  chatWithJing,
  getServerAI,
  hasModel,
  localReview,
  localTip,
  refreshServerAI,
  reviewExpense,
  testAI,
} from './ai.js';
import {
  clearState,
  createDefaultState,
  loadState,
  parseBackup,
  saveState,
} from './store.js';

const params = new URLSearchParams(location.search);
const DEMO = params.get('demo') === '1';
const VALID_TABS = ['home', 'ledger', 'analysis', 'settings'];

let state = DEMO ? createDemoState() : loadState();
let reviewSeq = 0;
let toastTimer = 0;

const ui = {
  tab: VALID_TABS.includes(params.get('tab')) ? params.get('tab') : 'home',
  filter: 'all',
  sheet: null,
  sheetWasOpen: false,
  deleteArm: null,
  resetArm: false,
  keyVisible: false,
};

/* ---------------------------------- 工具 ---------------------------------- */

const $ = (selector, root = document) => root.querySelector(selector);

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function icon(name, className = 'ico') {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

function whaleSVG(size = 70, className = '') {
  return `<svg class="whale ${className}" width="${size}" height="${Math.round(size * 0.9)}" viewBox="0 0 120 108" aria-hidden="true">
    <path d="M23 56c-8-6-18-3-19 4 8 0 9 6 9 11 8-1 12-7 12-14z" fill="#6EC1ED"/>
    <path d="M26 58c0-22 18-38 43-38 26 0 44 15 44 36 0 20-18 34-43 34-22 0-37-9-44-21-2-3-3-7-3-11z" fill="#8FD3F7"/>
    <path d="M38 79c8 9 21 14 37 14 20 0 35-9 40-22-4 17-19 28-40 28-18 0-30-7-37-20z" fill="#DFF4FF"/>
    <path d="M66 78c-2 8 3 14 11 15-2-6 0-11 5-15z" fill="#63B9EA"/>
    <circle cx="97" cy="50" r="4.6" fill="#1F4664"/>
    <circle cx="98.6" cy="48.3" r="1.45" fill="#fff"/>
    <ellipse cx="108" cy="62" rx="6.2" ry="3.6" fill="#FFB7C5" opacity=".85"/>
    <path d="M100 65c2.6 2.2 5.4 2.2 8 0" stroke="#5A9DC4" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <path d="M74 22c0-7 5-11 10-15M74 22c-2-7-7-9-12-11" stroke="#8FD3F7" stroke-width="4" stroke-linecap="round" fill="none"/>
    <circle cx="65" cy="12" r="3" fill="#8FD3F7" opacity=".7"/>
    <circle cx="88" cy="7" r="2.2" fill="#8FD3F7" opacity=".5"/>
    <path d="M42 64c2.5 2.5 5 3.5 8 3.5" stroke="#6EC1ED" stroke-width="2" stroke-linecap="round" fill="none"/>
  </svg>`;
}

function whaleMini(size = 30) {
  return whaleSVG(size, 'whale-mini');
}

function money0(n) {
  return money(n, 0);
}

function percent(n) {
  return `${Math.max(0, Math.min(100, Number(n) || 0)).toFixed(1)}%`;
}

function greetingText() {
  const hour = new Date().getHours();
  if (hour < 5) return '夜深了，也要好好睡觉';
  if (hour < 11) return '早上好，今天也要';
  if (hour < 14) return '中午好，今天也要';
  if (hour < 18) return '下午好，今天也要';
  return '晚上好，今天也要';
}

function todayLongLine() {
  const d = new Date();
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · ${weekdayCN(todayStr())}`;
}

function persist() {
  if (DEMO) return true;
  const ok = saveState(state);
  if (!ok) toast('保存失败了，检查一下浏览器存储空间');
  return ok;
}

function toast(message) {
  const root = $('#toast-root');
  if (!root) return;
  root.innerHTML = `<div class="toast">${esc(message)}</div>`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    root.innerHTML = '';
  }, 2600);
}

function clearToast() {
  clearTimeout(toastTimer);
  const root = $('#toast-root');
  if (root) root.innerHTML = '';
}

function flashSaved(selector, text) {
  const el = $(selector);
  if (!el) return;
  el.textContent = `✓ ${text}`;
  setTimeout(() => {
    if (el.isConnected) el.textContent = '';
  }, 2600);
}

function setTab(tab) {
  if (!VALID_TABS.includes(tab)) return;
  stopVoiceInput();
  clearToast();
  ui.tab = tab;
  ui.sheet = null;
  ui.sheetWasOpen = false;
  ui.deleteArm = null;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
}

/* ------------------------------- 演示数据 ------------------------------- */

function isoAt(ymd, time) {
  return new Date(`${ymd}T${time}:00`).toISOString();
}

function createDemoState() {
  const today = todayStr();
  const start = addDaysYMD(today, -6);
  const end = addDaysYMD(start, 30);
  const base = createDefaultState();
  const demo = {
    ...base,
    settings: { ...base.settings, budget: 2000, cash: 3600, start, end },
    meta: { demo: true },
    expenses: [],
  };
  const rows = [
    [6, '08:15', 18, 'food', '食堂', '一楼食堂'],
    [6, '08:40', 4, 'transport', '地铁', '去公司'],
    [5, '12:10', 22, 'food', '午饭', '番茄鸡蛋面'],
    [5, '15:20', 16, 'food', '奶茶', '三分糖'],
    [5, '19:05', 38.5, 'shopping', '超市', '纸巾和洗衣液'],
    [4, '12:30', 26, 'food', '外卖', '轻食'],
    [4, '20:10', 42, 'fun', '电影', '和朋友'],
    [3, '08:20', 15, 'food', '食堂', '早餐'],
    [3, '14:40', 22, 'food', '咖啡', '续命'],
    [3, '18:30', 4, 'transport', '地铁', '回家'],
    [2, '12:00', 24, 'food', '午饭', '盖饭'],
    [2, '16:10', 12, 'food', '水果', '草莓'],
    [2, '19:30', 6, 'study', '打印', '资料'],
    [1, '12:20', 68, 'food', '火锅', '和室友'],
    [1, '18:10', 18, 'transport', '打车', '下雨'],
    [0, '08:20', 8, 'food', '早餐', '包子豆浆'],
    [0, '08:45', 4, 'transport', '地铁', '去公司'],
    [0, '15:05', 18, 'food', '奶茶', '下午茶'],
    [0, '12:20', 24, 'food', '午饭', '鸡腿饭'],
  ];
  for (const [back, time, amount, category, note, detail] of rows) {
    const date = addDaysYMD(today, -back);
    const expense = {
      id: `demo-${back}-${time.replace(':', '')}`,
      amount,
      category,
      note,
      date,
      createdAt: isoAt(date, time),
      meta: { detail },
    };
    expense.ai = localReview(expense, demo);
    demo.expenses.push(expense);
  }
  return demo;
}

/* --------------------------------- 渲染 --------------------------------- */

function render() {
  const view = $('#view');
  if (!view) return;
  view.className = `view view-${ui.tab}`;
  view.innerHTML = {
    home: homeView,
    ledger: ledgerView,
    analysis: analysisView,
    settings: settingsView,
  }[ui.tab]();
  renderTabbar();
  renderSheet();
  document.body.classList.toggle('is-locked', Boolean(ui.sheet));
}

function renderTabbar() {
  const root = $('#tabbar');
  if (!root) return;
  const items = [
    { tab: 'home', label: '首页', icon: 'home' },
    { tab: 'ledger', label: '账本', icon: 'book' },
    { type: 'fab' },
    { tab: 'analysis', label: '分析', icon: 'chart' },
    { tab: 'settings', label: '我的', icon: 'user' },
  ];
  root.innerHTML = items.map((item) => {
    if (item.type === 'fab') {
      return `<button class="fab" data-action="open-add" aria-label="记一笔">${icon('plus')}</button>`;
    }
    return `<button class="tab ${ui.tab === item.tab ? 'is-active' : ''}" data-nav="${item.tab}" aria-label="${item.label}">
      <span class="tab-icon">${icon(item.icon)}</span><span>${item.label}</span>
    </button>`;
  }).join('');
}

function topbar() {
  const model = hasModel(state.settings);
  return `<header class="topbar">
    <div class="brand" data-nav="home" role="button" tabindex="0" aria-label="回到首页">
      <span class="brand-badge">${whaleMini(27)}</span>
      <span class="brand-text">鲸打细算</span>
    </div>
    <div class="top-actions">
      ${model ? `<span class="ai-online" title="AI 已连接"><i></i>AI</span>` : ''}
      ${ui.tab === 'settings' ? '' : `<button class="icon-btn" data-nav="settings" aria-label="打开设置">${icon('gear')}</button>`}
    </div>
  </header>`;
}

function homeView() {
  const stats = computeStats(state);
  const streak = computeStreak(state);
  const tip = localTip(state);
  const today = todayStr();
  const todayList = state.expenses
    .filter((e) => e.date === today)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const totals = categoryTotals(state);
  const balance = splitMoney(stats.remaining);
  const spentToday = stats.spentToday;
  const progress = stats.budget > 0 ? clamp((stats.spentTotal / stats.budget) * 100, 0, 100) : 0;
  const over = stats.todayLeft < -0.005 || stats.remaining < -0.005;
  const dayLabel = stats.phase === 'before' ? '待开始' : stats.phase === 'after' ? '已收官' : `DAY ${stats.dayIndex}<i>/${stats.totalDays}</i>`;
  const futureLabel = stats.phase === 'before' ? '开始后每天' : stats.phase === 'after' ? '挑战已结束' : stats.daysAfter > 0 ? '明天起每天' : '今天最后一天';
  const futureValue = stats.phase === 'before' ? money(stats.dailyBase, 1) : stats.phase === 'after' ? '—' : stats.daysAfter > 0 ? money(stats.futureDaily, 1) : '—';

  let paceNote;
  if (stats.phase === 'before') {
    paceNote = `挑战从 ${monthDayCN(stats.start)} 开始，每天大约 ${money(stats.dailyBase)}`;
  } else if (stats.phase === 'after') {
    paceNote = `挑战已结束 · 共花 ${money(stats.spentTotal)}${stats.remaining >= 0 ? `，剩 ${money(stats.remaining)}` : ''}`;
  } else if (stats.remaining < 0) {
    paceNote = `挑战金已用完，正在动用安全垫 ${money(-stats.remaining)}`;
  } else if (stats.todayLeft < 0) {
    const newDaily = stats.daysAfter > 0 ? round2(Math.max(0, stats.remaining) / stats.daysAfter) : 0;
    paceNote = stats.daysAfter > 0
      ? `今天额度用完了，接下来 ${stats.daysAfter} 天每天约 ${money(newDaily)}`
      : `挑战最后一天，超出的 ${money(-stats.todayLeft)} 只能从安全垫里扣`;
  } else {
    paceNote = stats.daysAfter > 0
      ? `今天额度 ${money(stats.todayAllowance)}，没花完会摊到明天起；明天起每天约 ${money(stats.futureDaily)}`
      : `今天是最后一天，今天额度 ${money(stats.todayAllowance)}`;
  }

  const freshStart = stats.dayIndex === 1 && stats.spentTotal === 0;
  const streakText = freshStart
    ? '今天开个头'
    : streak.streak > 0 ? `${streak.streak} 天达标` : '今天重新开始';
  const streakHot = !freshStart && streak.streak > 0;

  return `${topbar()}
  <section class="home-head">
    <div>
      <p class="date-line">${todayLongLine()}</p>
      <h1>${greetingText()}<br><em>鲸打细算</em>呀</h1>
    </div>
    <div class="streak-badge ${streakHot ? 'is-hot' : ''}">
      <span>${streakHot ? '🔥' : '🌱'}</span>
      <strong>${streakText}</strong>
    </div>
  </section>

  <section class="budget-card ${over ? 'is-alert' : ''}">
    <div class="card-bubbles" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="challenge-row">
      <span class="challenge-pill">🐳 ${money0(stats.budget)} 过 ${stats.totalDays} 天</span>
      <span class="day-count">${dayLabel}</span>
    </div>

    <p class="balance-label">当前余额</p>
    <div class="balance ${balance.negative ? 'is-negative' : ''}">
      <span class="cur">${balance.negative ? '-¥' : '¥'}</span><span class="int">${balance.int}</span><span class="cents">.${balance.cents}</span>
    </div>
    <p class="balance-sub">已花 ${money(stats.spentTotal)} · 总现金 ${money(stats.cashLeft)}</p>

    <div class="today-grid">
      <div class="today-cell">
        <span>${stats.phase === 'before' ? '开始后每天' : stats.todayLeft < 0 ? '今日超支' : '今日还能花'}</span>
        <strong class="${stats.phase !== 'before' && stats.todayLeft < 0 ? 'is-coral' : 'is-blue'}">${money(stats.phase === 'before' ? stats.dailyBase : Math.abs(stats.todayLeft), 1)}</strong>
      </div>
      <div class="today-cell">
        <span>今天已花</span>
        <strong>${money(spentToday, 0)}</strong>
      </div>
      <div class="today-cell">
        <span>${futureLabel}</span>
        <strong>${futureValue}</strong>
      </div>
    </div>

    <div class="wave-track" aria-hidden="true">
      <div class="wave-fill" style="width:${progress}%"></div>
      <span class="track-whale" style="left:${clamp(progress, 2, 97)}%">${whaleSVG(34)}</span>
      <span class="track-bubble tb1"></span><span class="track-bubble tb2"></span>
    </div>
    <div class="track-labels"><span>已用 ${percent(progress)}</span><span>${money(stats.spentTotal, 0)} / ${money(stats.budget, 0)}</span></div>

    <p class="pace-note ${over ? 'is-coral' : ''}">${paceNote}</p>
  </section>

  <div class="quick-row">
    <button class="quick-btn primary" data-action="open-add">${icon('plus')}<span>记一笔</span></button>
    <button class="quick-btn ghost" data-action="open-ai-check">${icon('sparkle')}<span>花前问小鲸</span></button>
  </div>

  <section class="tip-card">
    <div class="tip-whale">${whaleSVG(74)}</div>
    <div class="tip-bubble">
      <div class="tip-head"><span>小鲸说</span><i>${stats.phase === 'active' ? `第 ${stats.dayIndex} 天` : ''}</i></div>
      <h3>${esc(tip.title)}</h3>
      <p>${esc(tip.text)}</p>
    </div>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>今天的账</h2>
      <span class="section-meta">${todayList.length ? `共 ${money(sumAmount(todayList), 0)}` : '还没花'}</span>
    </div>
    <div class="card list-card">
      ${todayList.length ? todayList.map((e) => entryRow(e)).join('') : emptyToday()}
    </div>
  </section>

  ${totals.length ? `<section class="section">
    <div class="section-head">
      <h2>挑战分类</h2>
      <button class="text-link" data-nav="analysis">看分析 ${icon('arrow')}</button>
    </div>
    <div class="card cat-mini-card">${totals.slice(0, 3).map(catMiniRow).join('')}</div>
  </section>` : ''}

  <p class="home-footer">${whaleMini(20)} 小鲸会一直帮你看着钱包</p>
  `;
}

function emptyToday() {
  return `<div class="empty-inline">
    <div class="empty-whale">${whaleSVG(86)}</div>
    <div class="empty-copy"><strong>钱包平安无事</strong><span>今天的第一笔准备花在哪？</span></div>
    <button class="mini-btn" data-action="open-add">记一笔</button>
  </div>`;
}

const NOTE_EMOJI = [
  [/奶茶|珍珠|果茶|喜茶|奈雪/, '🧋'],
  [/咖啡|拿铁|美式|瑞幸|星巴克/, '☕'],
  [/火锅|麻辣烫|串串/, '🍲'],
  [/烧烤|炸鸡|烤肉/, '🍗'],
  [/早餐|包子|豆浆|油条/, '🥟'],
  [/午饭|午餐|盖饭|面|米线|粉|饺子/, '🍜'],
  [/晚饭|晚餐|炒菜/, '🍛'],
  [/外卖|便当/, '🥡'],
  [/水果|草莓|西瓜|芒果|葡萄/, '🍓'],
  [/超市|日用|洗衣液|纸巾/, '🛒'],
  [/地铁|轻轨/, '🚇'],
  [/公交|巴士/, '🚌'],
  [/打车|出租|滴滴|网约车/, '🚕'],
  [/单车|骑车/, '🚲'],
  [/电影|影院/, '🎬'],
  [/游戏|皮肤|会员/, '🎮'],
  [/书|教材|课程/, '📖'],
  [/打印|文具/, '🖨️'],
  [/房租|租金/, '🏠'],
  [/水电|电费|水费|燃气/, '💡'],
  [/药|医院|挂号|体检/, '💊'],
  [/衣服|鞋|包包|护肤/, '👕'],
  [/快递|包裹/, '📦'],
];

function emojiFor(expense) {
  const note = String(expense?.note || '');
  for (const [re, emoji] of NOTE_EMOJI) {
    if (re.test(note)) return emoji;
  }
  return categoryOf(expense?.category).emoji;
}

function entryRow(expense, options = {}) {
  const cat = categoryOf(expense.category);
  const ai = expense.ai;
  const mark = ai
    ? `<span class="ai-mark ${ai.verdict}" title="${esc(VERDICT_META[ai.verdict]?.label || '')}">${esc(VERDICT_META[ai.verdict]?.short || '')}</span>`
    : '';
  return `<button class="entry ${options.compact ? 'is-compact' : ''}" data-action="open-detail" data-id="${esc(expense.id)}">
    <span class="entry-icon" style="--tint:${cat.color}">${emojiFor(expense)}</span>
    <span class="entry-body">
      <span class="entry-title">${esc(expense.note || cat.name)} ${mark}</span>
      <span class="entry-meta">${timeOf(expense.createdAt)} · ${cat.name}</span>
    </span>
    <span class="entry-amt">-${money(expense.amount)}</span>
  </button>`;
}

function catMiniRow(cat) {
  return `<div class="cat-mini-row">
    <span class="mini-cat-badge" style="--tint:${cat.color}">${cat.emoji}</span>
    <span class="mini-cat-name">${cat.name}</span>
    <span class="mini-bar"><i style="width:${Math.max(6, cat.pct)}%;background:${cat.color}"></i></span>
    <strong>${money0(cat.amount)}</strong>
    <em>${Math.round(cat.pct)}%</em>
  </div>`;
}

/* --------------------------------- 账本 --------------------------------- */

function ledgerView() {
  const stats = computeStats(state);
  const all = [...state.expenses].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
  const filtered = ui.filter === 'all' ? all : all.filter((e) => e.category === ui.filter);
  const groups = new Map();
  for (const e of filtered) {
    if (!groups.has(e.date)) groups.set(e.date, []);
    groups.get(e.date).push(e);
  }
  const dates = [...groups.keys()].sort().reverse();
  const progress = stats.budget > 0 ? clamp((stats.spentTotal / stats.budget) * 100, 0, 100) : 0;

  return `${topbar()}
  <section class="page-head">
    <p class="date-line">每一笔都算数</p>
    <h1>账本</h1>
    <p class="page-sub">共 ${all.length} 笔 · 挑战期间已花 ${money(stats.spentTotal)}</p>
  </section>

  <section class="card ledger-summary">
    <div class="ls-top">
      <div><span>挑战已花</span><strong>${money(stats.spentTotal)}</strong></div>
      <span class="soft-pill">剩 ${money(stats.remaining, 0)}</span>
    </div>
    <div class="progress"><i style="width:${progress}%"></i></div>
    <div class="ls-foot"><span>预算 ${money0(stats.budget)}</span><span>${stats.daysLeft} 天后结束</span></div>
  </section>

  <div class="filter-scroll">
    <button class="filter-chip ${ui.filter === 'all' ? 'is-active' : ''}" data-action="filter" data-filter="all">全部</button>
    ${CATEGORIES.map((c) => `<button class="filter-chip ${ui.filter === c.id ? 'is-active' : ''}" data-action="filter" data-filter="${c.id}"><span>${c.emoji}</span>${c.name}</button>`).join('')}
  </div>

  ${dates.length ? dates.map((date) => {
    const list = groups.get(date);
    const total = sumAmount(list);
    const allowance = allowanceForDate(state, date);
    const ok = total <= allowance + 0.005;
    const isToday = date === todayStr();
    return `<section class="day-group">
      <div class="day-head">
        <div>
          <strong>${isToday ? '今天' : dateLabel(date)}</strong>
          <span>${monthDayCN(date)} · ${weekdayCN(date)}</span>
        </div>
        <div class="day-right">
          <span class="day-allow ${ok ? 'ok' : 'over'}">${ok ? '额度内' : '超支'}</span>
          <strong>${money(total)}</strong>
        </div>
      </div>
      <div class="card list-card">
        ${list.map((e) => entryRow(e, { compact: true })).join('')}
      </div>
    </section>`;
  }).join('') : `<div class="card empty-card">
    <div class="empty-whale">${whaleSVG(108)}</div>
    <h3>${all.length ? '这个分类还没有记录' : '账本还是空空的'}</h3>
    <p>${all.length ? '换个分类看看，或者记下新的一笔。' : '不用记成流水账，先记金额和分类就够啦。'}</p>
    <button class="btn btn-primary" data-action="open-add">${icon('plus')} 记下第一笔</button>
  </div>`}

  <p class="home-footer">${whaleMini(20)} 数据只保存在这台设备上</p>
  `;
}

/* --------------------------------- 分析 --------------------------------- */

function analysisView() {
  const stats = computeStats(state);
  const totals = categoryTotals(state);
  const insights = analysisInsights(state);
  const series = dailySeries(state, 7);
  const progress = stats.budget > 0 ? clamp((stats.spentTotal / stats.budget) * 100, 0, 100) : 0;
  const paceGood = stats.paceDelta >= 0;
  const perDay = stats.daysAfter > 0 ? stats.futureDaily : 0;

  return `${topbar()}
  <section class="page-head">
    <p class="date-line">花得明白，才省得安心</p>
    <h1>花得明白</h1>
    <p class="page-sub">第 ${stats.dayIndex} / ${stats.totalDays} 天 · 还剩 ${stats.daysLeft} 天</p>
  </section>

  <section class="card analysis-summary">
    <div class="as-top">
      <div><span>挑战已花</span><strong>${money(stats.spentTotal)}</strong><small>/ ${money0(stats.budget)}</small></div>
      <span class="pace-pill ${paceGood ? 'good' : 'bad'}">${paceGood ? '省着 ' : '超速 '}${money(Math.abs(stats.paceDelta), 1)}</span>
    </div>
    <div class="progress"><i style="width:${progress}%"></i></div>
    <div class="as-foot"><span>剩余 ${money(stats.remaining)}</span><span>基准日均 ${money(stats.dailyBase, 1)}</span></div>
    <div class="forecast ${stats.remaining >= 0 && stats.todayLeft >= 0 ? 'good' : 'bad'}">
      <span>${stats.remaining >= 0 ? '📅' : '⚠️'}</span>
      <p>${stats.remaining >= 0
        ? (stats.daysAfter > 0
          ? `${stats.todayLeft >= 0 ? `今天还能花 ${money(stats.todayLeft)}` : `今天已超 ${money(-stats.todayLeft)}`}；明天起 ${stats.daysAfter} 天每天约 ${money(perDay)}。`
          : `今天是最后一天，${stats.todayLeft >= 0 ? `还能花 ${money(stats.todayLeft)}` : `已超 ${money(-stats.todayLeft)}`}。`)
        : `已超出预算 ${money(-stats.remaining)}，先保证吃饭和刚需，再慢慢补。`}</p>
    </div>
  </section>

  ${!totals.length ? `<div class="card empty-card">
    <div class="empty-whale">${whaleSVG(108)}</div>
    <h3>还没有可分析的账</h3>
    <p>记几笔之后，小鲸就能画出钱都去哪儿了。</p>
    <button class="btn btn-primary" data-action="open-add">${icon('plus')} 去记一笔</button>
  </div>` : `
  <section class="card insight-card">
    <div class="insight-head">
      <div><span class="eyebrow">小鲸体检</span><h2>这份月报，说人话</h2></div>
      <div class="insight-whale">${whaleSVG(60)}</div>
    </div>
    <ul class="insight-list">
      ${insights.map((it) => `<li><span class="insight-emoji">${it.emoji}</span><div><strong>${esc(it.title)}</strong><p>${esc(it.text)}</p></div></li>`).join('')}
    </ul>
  </section>

  <section class="card chart-card">
    <div class="section-head"><h2>钱都去哪儿了</h2><span class="section-meta">${totals.length} 个分类</span></div>
    <div class="donut-row">
      ${donutHTML(totals)}
      <ul class="legend">
        ${totals.slice(0, 5).map((c) => `<li>
          <i style="background:${c.color}"></i>
          <span>${c.name}</span>
          <strong>${money0(c.amount)}</strong>
          <em>${Math.round(c.pct)}%</em>
        </li>`).join('')}
      </ul>
    </div>
  </section>

  <section class="card chart-card">
    <div class="section-head"><h2>最近 7 天</h2><span class="section-meta">虚线 = 基准日均 ${money(stats.dailyBase, 1)}</span></div>
    ${barsHTML(series, stats)}
  </section>`}

  <p class="home-footer">${whaleMini(20)} 不追求完美，只追求有数</p>
  `;
}

function donutHTML(totals) {
  const total = totals.reduce((s, c) => s + c.amount, 0);
  const R = 46;
  const C = 2 * Math.PI * R;
  let acc = 0;
  const segments = totals.map((c) => {
    const len = (c.pct / 100) * C;
    const visible = Math.max(0, len - 2.4);
    const seg = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${c.color}" stroke-width="14" stroke-dasharray="${visible} ${C - visible}" stroke-dashoffset="${-acc}" />`;
    acc += len;
    return seg;
  }).join('');
  return `<div class="donut">
    <svg viewBox="0 0 120 120" role="img" aria-label="分类占比">
      <circle cx="60" cy="60" r="${R}" fill="none" stroke="#EDF7FD" stroke-width="14" />
      <g transform="rotate(-90 60 60)">${segments}</g>
    </svg>
    <div class="donut-center"><span>已花</span><strong>${money0(total)}</strong></div>
  </div>`;
}

function barsHTML(series, stats) {
  const max = Math.max(
    stats.dailyBase * 1.2,
    ...series.map((d) => d.spent),
    1,
  );
  const lineBottom = (stats.dailyBase / max) * 100;
  return `<div class="bars-chart">
    <div class="bars-area">
      <div class="budget-line" style="bottom:${lineBottom}%"><span>日均</span></div>
      <div class="bars">
        ${series.map((d) => {
          const underDaily = d.spent <= stats.dailyBase + 0.005;
          return `<div class="bar-col ${d.isToday ? 'is-today' : ''}" title="${esc(d.date || '')} 花 ${money(d.spent)} · 日均 ${money(stats.dailyBase, 1)}">
            <div class="bar-fill ${underDaily ? 'ok' : 'over'}" style="height:${d.spent > 0 ? Math.max(3, (d.spent / max) * 100) : 0}%"></div>
          </div>`;
        }).join('')}
      </div>
    </div>
    <div class="bar-labels">
      ${series.map((d) => `<span class="${d.isToday ? 'is-today' : ''}">${d.label}</span>`).join('')}
    </div>
    <div class="bars-foot">
      <span>最近 7 天共 ${money(sumAmount(series.map((d) => ({ amount: d.spent }))))}</span>
      <span class="legend-dots"><i class="dot-ok"></i>低于日均 <i class="dot-over"></i>高于日均</span>
    </div>
  </div>`;
}

/* --------------------------------- 设置 --------------------------------- */

function isStandaloneApp() {
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
}

function installCardHTML() {
  if (isStandaloneApp()) {
    return `<section class="install-card installed">
      <span class="install-icon">✅</span>
      <div><strong>已经在桌面啦</strong><p>小鲸会一直在这里，离线也能打开账本。</p></div>
    </section>`;
  }
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  return `<section class="install-card">
    <span class="install-icon">📲</span>
    <div>
      <strong>放到手机桌面</strong>
      <p>${isIOS ? '在 Safari 里点底部「分享」→「添加到主屏幕」' : '浏览器菜单 → 添加到主屏幕 / 安装应用'}</p>
    </div>
  </section>`;
}

function settingsView() {
  const stats = computeStats(state);
  const ai = state.settings.ai;
  const connected = hasModel(state.settings);
  const preset = Object.entries(AI_PRESETS).find(([, p]) => p.baseUrl && p.baseUrl === ai.baseUrl)?.[0] || 'custom';
  const mode = aiModeLabel(state.settings);

  return `${topbar()}
  <section class="page-head">
    <p class="date-line">把规则定好，就成功一半</p>
    <h1>我的小鲸</h1>
    <p class="page-sub">挑战 ${monthDayCN(state.settings.start)} — ${monthDayCN(state.settings.end)} · ${stats.totalDays} 天</p>
  </section>

  <section class="profile-card">
    <div class="profile-whale">${whaleSVG(92)}</div>
    <div class="profile-info">
      <span>手上的总现金</span>
      <strong>${money(stats.cash)}</strong>
      <p>挑战金 ${money0(stats.budget)} · 安全垫 ${money0(stats.cushion)}</p>
    </div>
    <div class="profile-badge">🐳</div>
  </section>

  ${installCardHTML()}
  <section class="card settings-card">
    <div class="card-title"><span class="num-badge">1</span><div><h2>挑战设置</h2><p>改完会按新规则重新计算</p></div></div>
    <form id="settings-form" autocomplete="off">
      <div class="form-grid">
        <label class="field"><span>挑战预算</span><div class="input-wrap"><i>¥</i><input name="budget" type="number" min="1" step="1" value="${esc(state.settings.budget)}" required></div></label>
        <label class="field"><span>手上的总现金</span><div class="input-wrap"><i>¥</i><input name="cash" type="number" min="0" step="1" value="${esc(state.settings.cash)}" required></div></label>
        <label class="field"><span>开始日期</span><input name="start" type="date" value="${esc(state.settings.start)}" required></label>
        <label class="field"><span>结束日期</span><input name="end" type="date" value="${esc(state.settings.end)}" required></label>
      </div>
      <button class="btn btn-primary btn-wide" type="submit">保存挑战设置</button>
      <p class="save-feedback" id="settings-feedback" role="status"></p>
    </form>
  </section>

  <section class="card settings-card">
    <div class="card-title"><span class="num-badge">2</span><div><h2>AI 搭子</h2><p>让大模型帮你判断值不值</p></div></div>
    <div class="ai-status ${connected ? 'is-on' : ''}">
      <span class="status-dot"></span>
      <div><strong>${esc(mode)}</strong><small>${connected ? '记账后会自动给出一份判断' : '没填 Key 时使用小鲸本地判断，也很好用'}</small></div>
    </div>
    ${ai.enabled && getServerAI().hasKey && !ai.apiKey ? `<p class="privacy-note server-hint">服务器已配置 ${esc(getServerAI().model || 'AI')}，不填 Key 时会优先使用服务器配置。</p>` : ''}

    <form id="ai-form" autocomplete="off">
      <div class="seg" id="ai-preset">
        ${Object.entries(AI_PRESETS).map(([key, p]) => `<button type="button" class="${preset === key ? 'is-active' : ''}" data-action="ai-preset" data-preset="${key}">${p.name}</button>`).join('')}
      </div>
      <label class="field"><span>接口地址（OpenAI 兼容）</span><input id="ai-base" value="${esc(ai.baseUrl)}" placeholder="https://api.deepseek.com/v1"></label>
      <label class="field"><span>模型名</span><input id="ai-model" value="${esc(ai.model)}" placeholder="deepseek-chat"></label>
      <label class="field"><span>API Key</span>
        <div class="key-wrap">
          <input id="ai-key" type="password" value="" placeholder="${ai.apiKey ? '已保存在本机，留空则不修改' : 'sk-...'}" autocomplete="off">
          <button type="button" class="key-toggle" data-action="toggle-key">显示</button>
        </div>
      </label>
      <label class="switch-row">
        <span><strong>记账后自动判断</strong><small>关掉就只记一笔，不调用模型</small></span>
        <input type="checkbox" id="ai-enabled" ${ai.enabled ? 'checked' : ''}><i></i>
      </label>
      <div class="ai-actions">
        <button type="button" class="btn btn-soft" data-action="test-ai">测试连接</button>
        <button type="submit" class="btn btn-primary">保存 AI 设置</button>
      </div>
      <p class="save-feedback" id="ai-feedback" role="status"></p>
      <div id="ai-test-result" class="test-result"></div>
      ${ai.apiKey ? `<button type="button" class="text-link danger-link" data-action="clear-key">清除已保存的 Key</button>` : ''}
    </form>
    <p class="privacy-note">🔒 Key 只存在这台设备的浏览器里。本地运行时经 server.py 转发；部署在 GitHub Pages 时由浏览器直连你填的接口（DeepSeek 支持跨域）。服务器部署也可以设置 AI_API_KEY 环境变量。</p>
  </section>

  <section class="card settings-card">
    <div class="card-title"><span class="num-badge">3</span><div><h2>账本数据</h2><p>${state.expenses.length} 笔记录，只存在本机</p></div></div>
    <div class="data-actions">
      <button class="btn btn-soft" data-action="export">${icon('download')} 导出备份</button>
      <label class="btn btn-soft file-label">${icon('upload')} 导入备份<input id="import-file" type="file" accept="application/json,.json" hidden></label>
      <button class="btn btn-soft ${ui.resetArm ? 'danger' : ''}" data-action="reset">${icon('refresh')} ${ui.resetArm ? '再点一次清空' : '清空账本'}</button>
    </div>
    <p class="privacy-note">换手机/换浏览器前，记得先导出备份。</p>
  </section>

  <section class="about-card">
    ${whaleMini(36)}
    <div><strong>鲸打细算 v1.0</strong><p>用 ${money0(stats.budget)}，认真生活 ${stats.totalDays} 天。</p></div>
  </section>
  <p class="home-footer">${DEMO ? '当前是演示数据 · ' : ''}小鲸会一直帮你看着钱包</p>
  `;
}

/* --------------------------------- 弹层 --------------------------------- */

function renderSheet() {
  const root = $('#sheet-root');
  if (!root) return;
  if (!ui.sheet) {
    root.innerHTML = '';
    ui.sheetWasOpen = false;
    return;
  }
  const wasOpen = ui.sheetWasOpen;
  let inner = '';
  if (ui.sheet.type === 'form') inner = formSheetHTML();
  else if (ui.sheet.type === 'review') inner = reviewSheetHTML();
  else if (ui.sheet.type === 'detail') inner = detailSheetHTML();
  else if (ui.sheet.type === 'chat') inner = chatSheetHTML();
  const isChat = ui.sheet.type === 'chat';
  root.innerHTML = `<div class="sheet-backdrop ${wasOpen ? 'no-anim' : ''}" data-action="close-sheet"></div>
    <div class="sheet ${isChat ? 'sheet-chat' : ''} ${wasOpen ? 'no-anim' : ''}" role="dialog" aria-modal="true" aria-label="${isChat ? '花前问小鲸' : '记账'}">
      <div class="sheet-grab"></div>
      ${inner}
    </div>`;
  ui.sheetWasOpen = true;
  if (isChat) setTimeout(scrollChatToBottom, 30);
}

function scrollChatToBottom() {
  const el = $('#chat-scroll');
  if (el) el.scrollTop = el.scrollHeight;
}

function chatTypingHTML() {
  return `<div class="chat-row assistant">
    <span class="chat-avatar">${whaleMini(27)}</span>
    <div class="chat-bubble chat-typing"><i></i><i></i><i></i><span>小鲸正在算…</span></div>
  </div>`;
}

function refreshChatUI() {
  const sheet = ui.sheet;
  if (!sheet || sheet.type !== 'chat') return;
  const messages = sheet.messages || [];
  const scroll = $('#chat-scroll');
  if (scroll) {
    scroll.innerHTML = `${messages.map(chatMessageHTML).join('')}${sheet.pending ? chatTypingHTML() : ''}`;
  }
  const input = $('#chat-input');
  if (input) input.readOnly = Boolean(sheet.pending);
  const send = $('.chat-send');
  if (send) send.disabled = Boolean(sheet.pending);
  const mic = $('.chat-mic');
  if (mic) mic.disabled = Boolean(sheet.pending);
  requestAnimationFrame(scrollChatToBottom);
}

function chatSheetHTML() {
  const sheet = ui.sheet;
  const messages = sheet.messages || [];
  const connected = hasModel(state.settings);

  return `<div class="sheet-head chat-sheet-head">
    <div><p class="eyebrow">花之前，先聊两句</p><h2>花前问小鲸</h2></div>
    <button class="sheet-close" data-action="close-sheet" aria-label="关闭">${icon('close')}</button>
  </div>
  <div class="chat-mode ${connected ? 'is-ai' : ''}">
    <i></i><span>${connected ? esc(aiModeLabel(state.settings)) : '小鲸本地判断'}</span><em>结合你的账本</em>
  </div>
  <div class="chat-scroll" id="chat-scroll">
    ${messages.map(chatMessageHTML).join('')}
    ${sheet.pending ? chatTypingHTML() : ''}
  </div>
  <form id="chat-form" class="chat-composer" autocomplete="off">
    <input id="chat-input" maxlength="120" placeholder="想买什么？比如：奶茶 28" ${sheet.pending ? 'readonly' : ''} aria-label="想买什么">
    <button class="chat-mic" type="button" data-action="chat-mic" aria-label="语音输入" aria-pressed="false" title="语音输入">${icon('mic')}</button>
    <button class="chat-send" type="submit" aria-label="发送" ${sheet.pending ? 'disabled' : ''}>${icon('arrow')}</button>
  </form>
  <p class="chat-footnote">${connected ? 'AI 结合你的预算回答，仅供参考' : '不联网也能问；接入 AI 后更懂你'}</p>`;
}

function chatMessageHTML(msg) {
  if (msg.role === 'user') {
    return `<div class="chat-row user"><div class="chat-bubble chat-bubble-user">${esc(msg.text)}</div></div>`;
  }
  if (msg.review) {
    return `<div class="chat-row assistant">
      <span class="chat-avatar">${whaleMini(27)}</span>
      <div class="chat-bubble chat-review-bubble">
        ${chatVerdictCard(msg.review)}
        ${chatReviewActions(msg)}
      </div>
    </div>`;
  }
  return `<div class="chat-row assistant">
    <span class="chat-avatar">${whaleMini(27)}</span>
    <div class="chat-bubble">${esc(msg.text || '')}${msg.chips ? chatQuickChipsHTML() : ''}</div>
  </div>`;
}

function chatVerdictCard(review) {
  const meta = VERDICT_META[review.verdict] || VERDICT_META.neutral;
  const comp = review.compensation || {};
  const dailyCut = Number(comp.dailyCut) || 0;
  const newDaily = Number(comp.newDaily) || 0;
  const days = Math.max(0, Number(comp.days) || 0);
  const plan = Array.isArray(comp.plan) ? comp.plan : [];
  const digits = Number.isInteger(dailyCut) ? 0 : 1;
  let compLine;
  if (comp.kind === 'fixed' && dailyCut > 0) {
    compLine = `之后每天约 ${money(newDaily, 2)}，共 ${days} 天`;
  } else if (dailyCut > 0) {
    compLine = `每天少花 ${money(dailyCut, digits)}，之后每天约 ${money(newDaily, 2)}`;
  } else {
    compLine = '今天额度内，不用额外补';
  }
  const source = review.source === 'ai'
    ? `🤖 ${esc(review.model || 'AI')}`
    : '🐳 本地判断';

  return `<div class="chat-verdict verdict-${review.verdict}">
    <div class="chat-verdict-top">
      <span class="verdict-badge">${meta.emoji} ${meta.label}</span>
      <span class="chat-score">${Math.round(review.score || 0)}<i>分</i></span>
    </div>
    <h3>${esc(review.title)}</h3>
    <p class="chat-reason">${esc(review.reason)}</p>
    <div class="chat-comp-line"><span>怎么补</span><strong>${compLine}</strong></div>
    ${plan[0] ? `<p class="chat-plan">✓ ${esc(plan[0])}</p>` : ''}
    <p class="chat-source">${source}</p>
  </div>`;
}

function chatQuickChipsHTML() {
  const chips = ['奶茶 18', '打车 35', '买件衣服 199', '今天还能花多少'];
  return `<div class="chat-quick-chips">${chips.map((text) => `<button type="button" data-action="chat-quick" data-text="${esc(text)}">${esc(text)}</button>`).join('')}</div>`;
}

function chatReviewActions(msg) {
  if (msg.saved) return `<div class="chat-result-note">✓ 已记下 ${money(msg.expense.amount)}</div>`;
  if (msg.declined) return `<div class="chat-result-note is-muted">好，先不买 · 省下 ${money(msg.expense.amount)}</div>`;
  const avoid = msg.review?.verdict === 'avoid';
  return `<div class="chat-result-actions">
    <button class="btn ${avoid ? 'btn-soft' : 'btn-primary'}" data-action="chat-save" data-mid="${esc(msg.id)}">记下这笔</button>
    <button class="btn ${avoid ? 'btn-primary' : 'btn-soft'}" data-action="chat-decline" data-mid="${esc(msg.id)}">先不买</button>
  </div>`;
}

function formSheetHTML() {
  const editing = ui.sheet.editId ? state.expenses.find((e) => e.id === ui.sheet.editId) : null;
  const selected = editing?.category || ui.sheet.category || 'food';
  const stats = computeStats(state);
  const date = editing?.date || ui.sheet.date || todayStr();
  const hint = stats.todayLeft < 0
    ? `今天已经超了 ${money(-stats.todayLeft)}，记完这笔小鲸帮你算怎么补`
    : `今天还能花 ${money(stats.todayLeft)}，记完这笔会自动更新`;

  return `<div class="sheet-head">
    <div><p class="eyebrow">${editing ? '改一改' : '今天花了多少'}</p><h2>${editing ? '修改这一笔' : '记一笔'}</h2></div>
    <button class="sheet-close" data-action="close-sheet" aria-label="关闭">${icon('close')}</button>
  </div>

  <form id="expense-form" class="expense-form" autocomplete="off" novalidate>
    <div class="amount-field">
      <span class="yen">¥</span>
      <input id="amount-input" name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" value="${editing ? esc(editing.amount) : ''}" aria-label="金额">
    </div>
    <p class="amount-hint" id="amount-hint">${esc(hint)}</p>

    <p class="field-label">花在哪儿</p>
    <div class="cat-grid">
      ${CATEGORIES.map((c) => `<button type="button" class="cat-btn ${selected === c.id ? 'is-selected' : ''}" data-action="pick-cat" data-cat="${c.id}" style="--tint:${c.color}">
        <span class="cat-emoji">${c.emoji}</span><span>${c.name}</span>
      </button>`).join('')}
    </div>

    <p class="field-label">备注 <i>可选</i></p>
    <input class="note-input" id="note-input" maxlength="40" placeholder="比如：楼下奶茶、和朋友吃火锅" value="${esc(editing?.note || '')}">
    <div class="note-chips">
      ${['食堂', '外卖', '奶茶', '打车', '超市', '电影'].map((n) => `<button type="button" data-action="quick-note" data-note="${n}">${n}</button>`).join('')}
    </div>

    <label class="date-field">
      <span>${icon('calendar')} 日期</span>
      <input id="date-input" type="date" value="${esc(date)}" min="${esc(state.settings.start)}" max="${esc(state.settings.end)}">
    </label>

    <div class="sheet-actions">
      <button type="submit" class="btn btn-primary">${editing ? '保存修改' : '记下来'}</button>
    </div>
    <p class="form-tip">${hasModel(state.settings) ? '记完自动让 AI 复盘；想先问，回首页点「花前问小鲸」' : '记完自动给小鲸复盘；想先问，回首页点「花前问小鲸」'}</p>
  </form>`;
}

function reviewSheetHTML() {
  const sheet = ui.sheet;
  const expense = sheet.expense;
  const cat = categoryOf(expense.category);
  const precheck = sheet.mode === 'precheck';
  const loading = sheet.loading || !sheet.review;

  return `<div class="sheet-head">
    <div><p class="eyebrow">${precheck ? '花之前，先停三秒' : '已经记下啦'}</p><h2>${precheck ? '先别急着付钱' : '这笔记好了'}</h2></div>
    <button class="sheet-close" data-action="close-sheet" aria-label="关闭">${icon('close')}</button>
  </div>

  <div class="review-expense">
    <span class="entry-icon big" style="--tint:${cat.color}">${emojiFor(expense)}</span>
    <div><strong>${esc(expense.note || cat.name)}</strong><span>${dateLabel(expense.date)} · ${cat.name}</span></div>
    <b>-${money(expense.amount)}</b>
  </div>

  ${loading ? `<div class="ai-loading">
    <div class="loading-whale">${whaleSVG(96)}<i class="lb lb1"></i><i class="lb lb2"></i><i class="lb lb3"></i></div>
    <h3>小鲸正在翻账本…</h3>
    <p>看看这笔该不该花，花了又怎么补</p>
  </div>` : verdictCard(sheet.review)}

  ${loading ? '' : `<div class="sheet-actions review-actions">
    ${precheck
      ? `<button class="btn btn-soft" data-action="discard-precheck">听劝，不花了</button>
         <button class="btn btn-primary" data-action="accept-precheck">还是花了，记下来</button>`
      : `<button class="btn btn-primary btn-wide" data-action="close-sheet">完成</button>`}
  </div>
  ${precheck ? `<p class="form-tip">${sheet.review?.source === 'ai' ? '以上由 AI 结合你的预算给出，最终决定权在你。' : '以上是小鲸的本地判断，接入大模型后会更懂你。'}</p>` : ''}`}
  `;
}

function verdictCard(review) {
  const meta = VERDICT_META[review.verdict] || VERDICT_META.neutral;
  const comp = review.compensation || {};
  const days = Math.max(0, Number(comp.days) || 0);
  const dailyCut = Number(comp.dailyCut) || 0;
  const tags = Array.isArray(review.tags) ? review.tags : [];
  const plan = Array.isArray(comp.plan) ? comp.plan : [];
  const amountDigits = Number.isInteger(dailyCut) ? 0 : 1;
  const compKind = comp.kind || 'normal';
  const newDaily = Number(comp.newDaily) || 0;

  return `<div class="verdict verdict-${review.verdict}">
    <div class="verdict-top">
      <span class="verdict-badge">${meta.emoji} ${meta.label}</span>
      <span class="verdict-score"><strong>${Math.round(review.score || 0)}</strong><i>分</i></span>
    </div>
    <h3>${esc(review.title)}</h3>
    <p class="verdict-reason">${esc(review.reason)}</p>
    ${tags.length ? `<div class="tag-row">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}

    <div class="comp-box">
      <div class="comp-head"><span>怎么补回来</span>${dailyCut > 0 && days > 0 ? `<i>剩 ${days} 天</i>` : ''}</div>
      <div class="comp-big">
        ${compKind === 'fixed' && dailyCut > 0
          ? `<span>之后每天约</span><strong>${money(newDaily, 2)}</strong>${days > 0 ? `<em>共 ${days} 天</em>` : ''}`
          : dailyCut > 0
            ? `<span>每天少花</span><strong>${money(dailyCut, amountDigits)}</strong>${days > 0 ? `<em>× ${days} 天</em>` : ''}`
            : `<span>今日额度内</span><strong class="comp-none">不用补</strong>`}
      </div>
      ${compKind !== 'fixed' && dailyCut > 0 && newDaily > 0 ? `<p class="comp-newdaily">之后每天约 ${money(newDaily, 2)}</p>` : ''}
      <ul class="comp-plan">${plan.map((p) => `<li><span>✓</span><p>${esc(p)}</p></li>`).join('')}</ul>
      ${comp.swap ? `<p class="swap-tip">💡 ${esc(comp.swap)}</p>` : ''}
    </div>

    <p class="encourage">${esc(review.encouragement || '')}</p>
    ${review.aiError ? `<p class="ai-error">大模型暂时没连上，这是小鲸的本地判断。可以到「我的」里检查 AI 设置。</p>` : ''}
    <p class="source-line">${review.source === 'ai'
      ? `🤖 ${esc(review.model || 'AI')} · 结合你的账本给出`
      : '🐳 小鲸本地判断 · 不联网也能用'}</p>
  </div>`;
}

function detailSheetHTML() {
  const sheet = ui.sheet;
  const expense = state.expenses.find((e) => e.id === sheet.id);
  if (!expense) {
    return `<div class="sheet-head"><div><p class="eyebrow">这笔账</p><h2>找不到了</h2></div><button class="sheet-close" data-action="close-sheet">${icon('close')}</button></div>
      <p class="empty-detail">可能已经被删掉了。</p>`;
  }
  const cat = categoryOf(expense.category);
  const review = expense.ai;
  const loading = sheet.loading;

  return `<div class="sheet-head">
    <div><p class="eyebrow">${dateLabel(expense.date)} ${timeOf(expense.createdAt)}</p><h2>这笔账</h2></div>
    <button class="sheet-close" data-action="close-sheet" aria-label="关闭">${icon('close')}</button>
  </div>

  <div class="detail-hero">
    <span class="entry-icon big" style="--tint:${cat.color}">${emojiFor(expense)}</span>
    <div class="detail-amount">-${money(expense.amount)}</div>
    <p>${esc(expense.note || cat.name)} · ${cat.name}</p>
  </div>

  ${loading ? `<div class="ai-loading small"><div class="loading-whale">${whaleSVG(74)}<i class="lb lb1"></i><i class="lb lb2"></i></div><h3>小鲸在复盘…</h3></div>`
    : review ? verdictCard(review)
      : `<div class="no-review">
        <div>${whaleMini(34)}</div>
        <p>小鲸还没看过这笔，要现在复盘一下吗？</p>
        <button class="btn btn-soft" data-action="review-existing">让小鲸看看</button>
      </div>`}

  <div class="detail-actions">
    <button class="btn btn-soft" data-action="edit-expense">${icon('edit')} 修改</button>
    <button class="btn btn-soft ${ui.deleteArm === expense.id ? 'danger' : ''}" data-action="delete-expense">
      ${icon('trash')} ${ui.deleteArm === expense.id ? '再点一次确认' : '删除'}
    </button>
  </div>
  `;
}

/* -------------------------------- 交互逻辑 -------------------------------- */

function lastCategory() {
  const latest = [...state.expenses].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  return latest?.category || 'food';
}

function defaultDate() {
  const today = todayStr();
  if (today < state.settings.start) return state.settings.start;
  if (today > state.settings.end) return state.settings.end;
  return today;
}

const CATEGORY_HINTS = [
  ['food', /奶茶|咖啡|饭|餐|外卖|食堂|水果|零食|火锅|烧烤|早餐|午餐|晚餐|面|粉|米线|包子|蛋糕|甜品|冰淇淋/],
  ['transport', /地铁|公交|打车|滴滴|单车|高铁|机票|车票|加油|停车/],
  ['shopping', /超市|日用|衣服|鞋|包|护肤|彩妆|淘宝|京东|拼多多/],
  ['fun', /电影|游戏|演出|聚会|KTV|酒吧|剧本杀|桌游/],
  ['study', /书|课程|教材|打印|文具|考试|网课/],
  ['home', /房租|租金|水电|电费|水费|话费|网费|物业|燃气/],
  ['health', /药|医院|挂号|体检|看病|牙医|疫苗/],
  ['other', /人情|礼物|快递|杂项|红包/],
];

function guessCategoryFromNote(note) {
  const text = String(note || '');
  for (const [id, re] of CATEGORY_HINTS) {
    if (re.test(text)) return id;
  }
  return null;
}

function autoCategorize(note) {
  if (!ui.sheet || ui.sheet.type !== 'form' || ui.sheet.catTouched) return;
  const id = guessCategoryFromNote(note);
  if (!id) return;
  document.querySelectorAll('.cat-btn').forEach((el) => {
    el.classList.toggle('is-selected', el.dataset.cat === id);
  });
}

let chatRecognition = null;
let chatListening = false;

function setChatListening(on) {
  chatListening = Boolean(on);
  const button = $('.chat-mic');
  if (button) {
    button.classList.toggle('is-listening', chatListening);
    button.setAttribute('aria-pressed', chatListening ? 'true' : 'false');
    button.setAttribute('aria-label', chatListening ? '停止语音输入' : '语音输入');
  }
  const input = $('#chat-input');
  if (input) {
    input.placeholder = chatListening ? '正在听，说完会自动填进来…' : '想买什么？比如：奶茶 28';
  }
}

function stopVoiceInput() {
  if (chatRecognition) {
    try { chatRecognition.stop(); } catch (error) { /* ignore */ }
  }
  chatRecognition = null;
  setChatListening(false);
}

function startVoiceInput() {
  if (!ui.sheet || ui.sheet.type !== 'chat') return;
  if (chatListening) {
    stopVoiceInput();
    return;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    toast('这个浏览器不支持语音输入，先用键盘打字吧');
    return;
  }
  if (!window.isSecureContext) {
    toast('语音输入需要 HTTPS 页面');
    return;
  }
  try {
    const recognition = new Recognition();
    chatRecognition = recognition;
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    const input = $('#chat-input');
    const base = input?.value.trim() || '';
    let finalText = '';

    recognition.onstart = () => setChatListening(true);
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (input) {
        input.value = [base, (finalText + interim).trim()].filter(Boolean).join(' ').slice(0, 120);
      }
    };
    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': '麦克风权限没开，去 Safari 设置里允许麦克风',
        'service-not-allowed': '语音识别不可用，检查 Safari 麦克风权限',
        'no-speech': '没听到声音，再说一次',
        'network': '语音识别需要联网，检查一下网络',
        'audio-capture': '找不到麦克风，检查一下设备',
      };
      if (event.error !== 'aborted') toast(messages[event.error] || '语音识别没成功，再试一次');
    };
    recognition.onend = () => {
      chatRecognition = null;
      setChatListening(false);
      $('#chat-input')?.focus();
    };
    setChatListening(true);
    recognition.start();
  } catch (error) {
    chatRecognition = null;
    setChatListening(false);
    toast('麦克风启动失败，先用键盘打字吧');
  }
}

function openChat(prefill = '') {
  stopVoiceInput();
  clearToast();
  ui.sheet = {
    type: 'chat',
    messages: [{
      id: uid(),
      role: 'assistant',
      text: '想买什么？把金额和东西告诉我就行，比如「奶茶 28」。也可以问我今天还能花多少。',
      chips: true,
    }],
    pending: false,
  };
  ui.sheetWasOpen = false;
  render();
  setTimeout(() => {
    const input = $('#chat-input');
    if (input && prefill) input.value = prefill;
    if (input && !window.matchMedia?.('(pointer: coarse)').matches) input.focus();
    scrollChatToBottom();
  }, 240);
}

function parseChatPurchase(text) {
  const raw = String(text || '').trim();
  const match = raw.match(/(?:¥|￥)?\s*(\d+(?:\.\d{1,2})?)\s*(?:元|块(?:钱)?|rmb|RMB)?/);
  if (!match) return null;
  const amount = round2(Number(match[1]));
  if (!Number.isFinite(amount) || amount <= 0) return { error: '金额没看清，再说一次？' };
  if (amount > 100000) return { error: '金额太大啦，检查一下小数点。' };
  let note = raw
    .replace(match[0], ' ')
    .replace(/(我想|想要|想买|要买|买|一个|一杯|一份|一件|今天|可以|吗|呢|啊|呀|块钱|块|元|钱|，|。|！|!|？|\?)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30);
  const category = guessCategoryFromNote(note) || guessCategoryFromNote(raw)
    || (/买|购物|衣服|鞋|包|护肤/.test(raw) ? 'shopping' : 'other');
  return { amount, category, note, date: defaultDate() };
}

function localChatAnswer(text) {
  const stats = computeStats(state);
  const q = String(text || '').replace(/\s/g, '');
  const perDay = stats.daysAfter > 0 ? stats.futureDaily : 0;

  if (stats.phase === 'before') {
    return `挑战从 ${monthDayCN(stats.start)} 才开始，预算是 ${money(stats.budget)}，每天大约 ${money(stats.dailyBase)}。`;
  }
  if (stats.phase === 'after') {
    return stats.remaining >= 0
      ? `挑战结束啦，一共花了 ${money(stats.spentTotal)}，还剩 ${money(stats.remaining)}。`
      : `挑战结束啦，一共花了 ${money(stats.spentTotal)}，超出 ${money(-stats.remaining)}。`;
  }
  if (/还能花|剩多少|余额|额度|还能买/.test(q)) {
    if (stats.remaining < 0) {
      const next = stats.daysAfter > 0
        ? `明天起 ${stats.daysAfter} 天每天约 ${money(perDay)}`
        : '今天是最后一天';
      return `挑战金已经用完了，正在动用安全垫 ${money(-stats.remaining)}。今天额度也只剩 ${money(Math.max(0, stats.todayLeft))}，${next}。`;
    }
    if (stats.todayLeft < 0) {
      return `今天额度用完了，超出 ${money(-stats.todayLeft)}。挑战余额还剩 ${money(stats.remaining)}，${stats.daysAfter > 0 ? `明天起 ${stats.daysAfter} 天每天约 ${money(perDay)}。` : '今天是最后一天。'}`;
    }
    return stats.daysAfter > 0
      ? `今天还能花 ${money(stats.todayLeft)}。挑战余额 ${money(stats.remaining)}，明天起 ${stats.daysAfter} 天每天约 ${money(perDay)}。`
      : `今天是最后一天，还能花 ${money(stats.todayLeft)}。`;
  }
  if (/今天.*花|花了多少/.test(q)) {
    return `今天已经花了 ${money(stats.spentToday)}，${stats.todayLeft >= 0 ? `额度还剩 ${money(stats.todayLeft)}` : `超出 ${money(-stats.todayLeft)}`}。`;
  }
  if (/超|补|怎么办/.test(q)) {
    if (stats.todayLeft < 0) {
      return stats.daysAfter > 0
        ? `今天超出 ${money(-stats.todayLeft)}。明天起 ${stats.daysAfter} 天每天约 ${money(perDay)}，先从奶茶、外卖这种可调整的地方收一收。`
        : `今天超出 ${money(-stats.todayLeft)}，这是最后一天，只能从安全垫里补。`;
    }
    return '今天还在额度里，不用补。先把接下来几天的正餐安排好，再奖励自己一点小快乐。';
  }
  if (/预算/.test(q)) {
    return `挑战预算是 ${money(stats.budget)}，已经花了 ${money(stats.spentTotal)}，还剩 ${money(stats.remaining)}。`;
  }
  return '告诉我想买什么、多少钱，比如「奶茶 28」，我帮你判断该不该花、花了怎么补。';
}

async function handleChatSend(raw) {
  const text = String(raw || '').trim().slice(0, 120);
  if (!text || !ui.sheet || ui.sheet.type !== 'chat' || ui.sheet.pending) return;
  stopVoiceInput();
  const sheet = ui.sheet;

  sheet.messages.push({ id: uid(), role: 'user', text });
  sheet.pending = true;
  refreshChatUI();

  const parsed = parseChatPurchase(text);
  try {
    if (parsed?.error) {
      appendChatAssistant(parsed.error);
    } else if (!parsed) {
      let answer = localChatAnswer(text);
      if (hasModel(state.settings)) {
        try {
          const reply = await chatWithJing(text, state);
          answer = reply.text;
        } catch (error) {
          answer += '\n\n（AI 暂时没接上，先用本地数字回答）';
        }
      }
      if (ui.sheet !== sheet) return;
      sheet.messages.push({ id: uid(), role: 'assistant', text: answer });
    } else if (!parsed.note) {
      appendChatAssistant(`这 ${money(parsed.amount)} 花在什么上？补一句「奶茶」「打车」之类的，我就能判断。`);
    } else {
      const draft = {
        id: `chat_${uid()}`,
        amount: parsed.amount,
        category: parsed.category,
        note: parsed.note,
        date: parsed.date,
        createdAt: new Date().toISOString(),
        ai: null,
      };
      let review;
      try {
        review = await reviewExpense(draft, state);
      } catch (error) {
        review = localReview(draft, state);
      }
      if (ui.sheet !== sheet) return;
      sheet.messages.push({ id: uid(), role: 'assistant', review, expense: draft });
    }
  } catch (error) {
    appendChatAssistant('小鲸刚刚走神了，再说一次？');
  }

  if (ui.sheet !== sheet) return;
  sheet.pending = false;
  refreshChatUI();
  if (!window.matchMedia?.('(pointer: coarse)').matches) {
    setTimeout(() => $('#chat-input')?.focus(), 20);
  }
}

function appendChatAssistant(text) {
  if (!ui.sheet || ui.sheet.type !== 'chat') return;
  ui.sheet.messages.push({ id: uid(), role: 'assistant', text });
}

function saveChatMessage(mid) {
  const msg = ui.sheet?.messages?.find((m) => m.id === mid);
  if (!msg?.expense || msg.saved) return;
  const expense = {
    ...msg.expense,
    id: uid(),
    createdAt: new Date().toISOString(),
    ai: msg.review || null,
  };
  state.expenses.unshift(expense);
  persist();
  msg.saved = true;
  msg.savedId = expense.id;
  refreshChatUI();
}

function declineChatMessage(mid) {
  const msg = ui.sheet?.messages?.find((m) => m.id === mid);
  if (!msg || msg.declined) return;
  msg.declined = true;
  refreshChatUI();
}

function openAdd(editId = null) {
  clearToast();
  const editing = editId ? state.expenses.find((e) => e.id === editId) : null;
  ui.sheet = {
    type: 'form',
    editId: editing?.id || null,
    category: editing?.category || lastCategory(),
    date: editing?.date || defaultDate(),
    catTouched: Boolean(editing),
  };
  ui.sheetWasOpen = false;
  render();
  setTimeout(() => {
    const input = $('#amount-input');
    if (input) {
      input.focus();
      if (editing) input.select();
    }
  }, 260);
}

function readExpenseForm() {
  const amountRaw = $('#amount-input')?.value || '';
  const amount = round2(Number.parseFloat(amountRaw));
  if (!Number.isFinite(amount) || amount <= 0) {
    shakeAmount();
    toast('先填一个大于 0 的金额');
    return null;
  }
  if (amount > 100000) {
    toast('金额太大啦，检查一下小数点');
    return null;
  }
  const selected = $('.cat-btn.is-selected')?.dataset.cat || 'other';
  const note = ($('#note-input')?.value || '').trim().slice(0, 40);
  const date = $('#date-input')?.value || todayStr();
  if (date < state.settings.start || date > state.settings.end) {
    toast('日期不在这次挑战期间');
    return null;
  }
  return { amount, category: selected, note, date };
}

function shakeAmount() {
  const field = $('.amount-field');
  if (!field) return;
  field.classList.remove('shake');
  void field.offsetWidth;
  field.classList.add('shake');
  $('#amount-input')?.focus();
}

function openReviewForDraft(draft, mode) {
  ui.sheet = {
    type: 'review',
    mode,
    expense: draft,
    loading: true,
    review: null,
  };
  ui.sheetWasOpen = true;
  render();
  runReview(draft, mode === 'saved');
}

async function runReview(expense, saved) {
  const token = ++reviewSeq;
  const review = await reviewExpense(expense, state);
  if (token !== reviewSeq) return;
  if (saved) {
    const target = state.expenses.find((e) => e.id === expense.id);
    if (target) {
      target.ai = review;
      persist();
    }
  }
  if (!ui.sheet || ui.sheet.type !== 'review' || ui.sheet.expense?.id !== expense.id) return;
  ui.sheet.review = review;
  ui.sheet.loading = false;
  render();
}

function saveExpenseFromForm() {
  const data = readExpenseForm();
  if (!data) return;
  const editingId = ui.sheet?.editId;
  let expense;

  if (editingId) {
    const target = state.expenses.find((e) => e.id === editingId);
    if (!target) return;
    Object.assign(target, data, { ai: null });
    expense = target;
    persist();
  } else {
    expense = {
      id: uid(),
      ...data,
      createdAt: new Date().toISOString(),
      ai: null,
    };
    state.expenses.unshift(expense);
    persist();
  }

  openReviewForDraft(expense, 'saved');
}

async function precheckFromForm() {
  const data = readExpenseForm();
  if (!data) return;
  const draft = {
    id: `preview_${Date.now()}`,
    ...data,
    createdAt: new Date().toISOString(),
    ai: null,
  };
  openReviewForDraft(draft, 'precheck');
}

function acceptPrecheck() {
  const sheet = ui.sheet;
  if (!sheet?.expense) return;
  const draft = sheet.expense;
  const expense = {
    ...draft,
    id: uid(),
    createdAt: new Date().toISOString(),
    ai: sheet.review || null,
  };
  state.expenses.unshift(expense);
  persist();
  ui.sheet = null;
  ui.sheetWasOpen = false;
  render();
  toast(`记下了 ${money(expense.amount)}，小鲸帮你盯着后面的日子`);
}

function discardPrecheck() {
  const amount = ui.sheet?.expense?.amount || 0;
  ui.sheet = null;
  ui.sheetWasOpen = false;
  render();
  toast(`省下 ${money(amount)}，小鲸给今天的你点个赞`);
}

function openDetail(id) {
  clearToast();
  ui.sheet = { type: 'detail', id, loading: false };
  ui.sheetWasOpen = false;
  render();
}

async function reviewExisting() {
  if (ui.sheet?.type !== 'detail') return;
  const expense = state.expenses.find((e) => e.id === ui.sheet.id);
  if (!expense) return;
  ui.sheet.loading = true;
  render();
  const review = await reviewExpense(expense, state);
  const target = state.expenses.find((e) => e.id === expense.id);
  if (target) {
    target.ai = review;
    persist();
  }
  if (ui.sheet?.type !== 'detail' || ui.sheet.id !== expense.id) return;
  ui.sheet.loading = false;
  render();
}

function deleteExpense(id) {
  if (ui.deleteArm !== id) {
    ui.deleteArm = id;
    render();
    setTimeout(() => {
      if (ui.deleteArm === id) {
        ui.deleteArm = null;
        if (ui.sheet?.type === 'detail') render();
      }
    }, 3800);
    return;
  }
  state.expenses = state.expenses.filter((e) => e.id !== id);
  ui.deleteArm = null;
  persist();
  ui.sheet = null;
  ui.sheetWasOpen = false;
  render();
  toast('删掉了，账本轻了一点');
}

function updateAmountHint() {
  const wrap = $('#amount-hint');
  if (!wrap) return;
  const stats = computeStats(state);
  const value = Number.parseFloat($('#amount-input')?.value || '0');
  if (!Number.isFinite(value) || value <= 0) {
    wrap.textContent = stats.todayLeft < 0
      ? `今天已经超了 ${money(-stats.todayLeft)}，记完这笔小鲸帮你算怎么补`
      : `今天还能花 ${money(stats.todayLeft)}，记完这笔会自动更新`;
    wrap.classList.remove('is-warn');
    return;
  }
  const after = round2(stats.todayLeft - value);
  if (after < 0) {
    wrap.textContent = `花完这笔，今天会超 ${money(-after)}，小鲸会帮你算弥补方案`;
    wrap.classList.add('is-warn');
  } else {
    wrap.textContent = `花完这笔，今天还剩 ${money(after)}`;
    wrap.classList.remove('is-warn');
  }
}

function saveSettings() {
  const budget = Number.parseFloat($('input[name="budget"]')?.value);
  const cash = Number.parseFloat($('input[name="cash"]')?.value);
  const start = $('input[name="start"]')?.value;
  const end = $('input[name="end"]')?.value;
  if (!Number.isFinite(budget) || budget <= 0) return toast('预算要大于 0');
  if (!Number.isFinite(cash) || cash < 0) return toast('总现金不能是负数');
  if (!start || !end) return toast('把日期填完整');
  if (end < start) return toast('结束日期不能早于开始日期');
  if (daysBetween(start, end) + 1 > 366) return toast('挑战最长一年哦');
  state.settings = { ...state.settings, budget: round2(budget), cash: round2(cash), start, end };
  persist();
  toast('挑战设置更新啦');
  render();
  flashSaved('#settings-feedback', '挑战设置已保存');
}

function saveAISettings() {
  const baseUrl = ($('#ai-base')?.value || '').trim();
  const model = ($('#ai-model')?.value || '').trim();
  const keyInput = ($('#ai-key')?.value || '').trim();
  const enabled = Boolean($('#ai-enabled')?.checked);
  if (!/^https?:\/\//i.test(baseUrl)) return toast('接口地址要以 http:// 或 https:// 开头');
  if (!model) return toast('模型名不能为空');
  state.settings.ai = {
    ...state.settings.ai,
    baseUrl,
    model,
    enabled,
    apiKey: keyInput || state.settings.ai.apiKey || '',
  };
  persist();
  toast(keyInput ? 'AI 设置已保存，记账时会自动判断' : 'AI 设置已保存');
  render();
  flashSaved('#ai-feedback', 'AI 设置已保存');
}

function clearKey() {
  state.settings.ai.apiKey = '';
  persist();
  toast('已清除本机保存的 Key');
  render();
}

async function testConnection() {
  const result = $('#ai-test-result');
  const button = $('[data-action="test-ai"]');
  const baseUrl = ($('#ai-base')?.value || '').trim();
  const model = ($('#ai-model')?.value || '').trim();
  const typedKey = ($('#ai-key')?.value || '').trim();
  const key = typedKey || state.settings.ai.apiKey;
  if (!/^https?:\/\//i.test(baseUrl)) {
    if (result) result.innerHTML = '<span class="error">接口地址格式不对</span>';
    return;
  }
  if (!key && !getServerAI().hasKey) {
    if (result) result.innerHTML = '<span class="error">先填 API Key，或者用服务器环境变量配置</span>';
    return;
  }
  if (result) result.innerHTML = '<span class="testing">小鲸正在敲门…</span>';
  if (button) button.disabled = true;
  try {
    const info = await testAI({ baseUrl, model, apiKey: key });
    if (result) result.innerHTML = `<span class="ok">连接成功 · ${info.ms}ms · ${esc(info.reply || '小鲸在线')}</span>`;
  } catch (error) {
    if (result) result.innerHTML = `<span class="error">${esc(error.message || '连接失败')}</span>`;
  } finally {
    if (button) button.disabled = false;
  }
}

function exportBackup() {
  const snapshot = JSON.parse(JSON.stringify(state));
  if (snapshot.settings?.ai) snapshot.settings.ai.apiKey = '';
  const payload = {
    ...snapshot,
    exportedAt: new Date().toISOString(),
    app: '鲸打细算',
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `鲸打细算备份-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('备份已导出（不含 API Key）');
}

async function importBackup(file) {
  if (!file) return;
  const text = await file.text();
  const result = parseBackup(text);
  if (!result.ok) {
    toast(result.error);
    return;
  }
  if (!window.confirm(`导入后会用备份里的 ${result.state.expenses.length} 笔记录覆盖当前账本，确定吗？`)) return;
  const currentKey = state.settings.ai?.apiKey || '';
  state = result.state;
  if (!state.settings.ai.apiKey && currentKey) state.settings.ai.apiKey = currentKey;
  persist();
  ui.tab = 'home';
  ui.sheet = null;
  render();
  toast('备份导入成功');
}

function resetAll() {
  if (!ui.resetArm) {
    ui.resetArm = true;
    toast('再点一次「清空账本」就会全部删除');
    render();
    setTimeout(() => {
      if (ui.resetArm) {
        ui.resetArm = false;
        if (ui.tab === 'settings') render();
      }
    }, 4200);
    return;
  }
  clearState();
  state = createDefaultState();
  ui.resetArm = false;
  ui.sheet = null;
  ui.sheetWasOpen = false;
  ui.tab = 'home';
  render();
  toast('账本清空了，重新开始吧');
}

/* -------------------------------- 事件绑定 -------------------------------- */

document.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-nav]');
  if (nav) {
    setTab(nav.dataset.nav);
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;

  if (action === 'close-sheet') {
    stopVoiceInput();
    ui.sheet = null;
    ui.sheetWasOpen = false;
    render();
    return;
  }
  if (action === 'open-add') {
    openAdd();
    return;
  }
  if (action === 'open-ai-check') {
    openChat();
    return;
  }
  if (action === 'chat-mic') {
    startVoiceInput();
    return;
  }
  if (action === 'chat-quick') {
    handleChatSend(actionEl.dataset.text || '');
    return;
  }
  if (action === 'chat-save') {
    saveChatMessage(actionEl.dataset.mid);
    return;
  }
  if (action === 'chat-decline') {
    declineChatMessage(actionEl.dataset.mid);
    return;
  }
  if (action === 'pick-cat') {
    if (ui.sheet?.type === 'form') ui.sheet.catTouched = true;
    document.querySelectorAll('.cat-btn').forEach((el) => el.classList.toggle('is-selected', el === actionEl));
    return;
  }
  if (action === 'quick-note') {
    const input = $('#note-input');
    if (input) {
      input.value = actionEl.dataset.note || '';
      input.focus();
      autoCategorize(input.value);
    }
    return;
  }
  if (action === 'precheck') {
    precheckFromForm();
    return;
  }
  if (action === 'accept-precheck') {
    acceptPrecheck();
    return;
  }
  if (action === 'discard-precheck') {
    discardPrecheck();
    return;
  }
  if (action === 'open-detail') {
    openDetail(actionEl.dataset.id);
    return;
  }
  if (action === 'review-existing') {
    reviewExisting();
    return;
  }
  if (action === 'edit-expense') {
    if (ui.sheet?.type === 'detail') openAdd(ui.sheet.id);
    return;
  }
  if (action === 'delete-expense') {
    if (ui.sheet?.type === 'detail') deleteExpense(ui.sheet.id);
    return;
  }
  if (action === 'filter') {
    ui.filter = actionEl.dataset.filter || 'all';
    render();
    return;
  }
  if (action === 'ai-preset') {
    const preset = AI_PRESETS[actionEl.dataset.preset];
    if (!preset) return;
    document.querySelectorAll('#ai-preset button').forEach((el) => el.classList.toggle('is-active', el === actionEl));
    if (actionEl.dataset.preset !== 'custom') {
      $('#ai-base').value = preset.baseUrl;
      $('#ai-model').value = preset.model;
    }
    return;
  }
  if (action === 'toggle-key') {
    const input = $('#ai-key');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    actionEl.textContent = show ? '隐藏' : '显示';
    return;
  }
  if (action === 'test-ai') {
    testConnection();
    return;
  }
  if (action === 'clear-key') {
    clearKey();
    return;
  }
  if (action === 'export') {
    exportBackup();
    return;
  }
  if (action === 'reset') {
    resetAll();
  }
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'chat-form') {
    const input = $('#chat-input');
    const text = input?.value || '';
    if (text.trim()) {
      if (input) input.value = '';
      handleChatSend(text);
    }
    return;
  }
  if (event.target.id === 'expense-form') saveExpenseFromForm();
  else if (event.target.id === 'settings-form') saveSettings();
  else if (event.target.id === 'ai-form') saveAISettings();
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'amount-input') updateAmountHint();
  if (event.target.id === 'note-input') autoCategorize(event.target.value);
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'import-file') {
    importBackup(event.target.files?.[0]);
    event.target.value = '';
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && ui.sheet) {
    stopVoiceInput();
    ui.sheet = null;
    ui.sheetWasOpen = false;
    render();
  }
});

/* --------------------------------- 启动 --------------------------------- */

function applyDemoShot() {
  if (!DEMO) return;
  const shot = params.get('shot');
  if (!shot) return;
  if (shot === 'add') {
    openAdd();
    setTimeout(() => {
      const amount = params.get('amount');
      const note = params.get('note');
      const cat = params.get('cat');
      if (amount) $('#amount-input').value = amount;
      if (note) $('#note-input').value = note;
      if (cat) {
        document.querySelectorAll('.cat-btn').forEach((el) => el.classList.toggle('is-selected', el.dataset.cat === cat));
      }
      updateAmountHint();
    }, 80);
  } else if (shot === 'review') {
    const target = state.expenses.find((e) => e.date === todayStr() && e.note === '奶茶')
      || state.expenses.find((e) => e.date === todayStr());
    if (target) {
      ui.sheet = { type: 'review', mode: 'saved', expense: target, loading: false, review: target.ai };
      ui.sheetWasOpen = false;
      render();
    }
  } else if (shot === 'detail') {
    const target = state.expenses.find((e) => e.date === todayStr());
    if (target) openDetail(target.id);
  }
}

function syncAIStatusUI() {
  const actions = $('.top-actions');
  if (!actions) return;
  const badge = actions.querySelector('.ai-online');
  const connected = hasModel(state.settings);
  if (connected && !badge) {
    actions.insertAdjacentHTML('afterbegin', '<span class="ai-online" title="AI 已连接"><i></i>AI</span>');
  } else if (!connected && badge) {
    badge.remove();
  }
}

let dayMark = todayStr();

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!secure) return;
  if (location.protocol !== 'https:' && params.get('sw') !== '1') return;
  navigator.serviceWorker.register('./sw.js').catch((error) => {
    console.warn('Service worker 注册失败：', error);
  });
}

function init() {
  render();
  applyDemoShot();
  registerServiceWorker();
  setInterval(() => {
    const now = todayStr();
    if (now === dayMark) return;
    dayMark = now;
    if (ui.sheet) return;
    render();
    toast('新的一天，额度已经刷新');
  }, 60000);
  refreshServerAI().then(() => {
    if (ui.sheet) return;
    if (ui.tab === 'settings') render();
    else syncAIStatusUI();
  });
}

init();
