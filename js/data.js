// 鲸打细算 · 数据与计算
export const STORAGE_KEY = 'jing-budget-v1';
export const VERSION = 1;

export const CATEGORIES = [
  { id: 'food', name: '吃饭', emoji: '🍱', color: '#FFB49A', hint: '正餐、外卖、奶茶', notes: ['食堂', '外卖', '奶茶', '咖啡', '水果'] },
  { id: 'transport', name: '出行', emoji: '🚌', color: '#8ED1FC', hint: '地铁、公交、打车', notes: ['地铁', '公交', '打车', '单车'] },
  { id: 'shopping', name: '购物', emoji: '🛍️', color: '#C7B8FF', hint: '日用、衣服、小玩意', notes: ['日用品', '衣服', '护肤', '小玩意'] },
  { id: 'fun', name: '娱乐', emoji: '🎮', color: '#FFD78A', hint: '电影、游戏、聚会', notes: ['电影', '游戏', '聚会', '演出'] },
  { id: 'study', name: '学习', emoji: '📚', color: '#9BE3D3', hint: '书、课程、文具', notes: ['买书', '课程', '打印', '文具'] },
  { id: 'home', name: '居住', emoji: '🏠', color: '#B7D8FF', hint: '房租、水电、话费', notes: ['房租', '水电', '话费', '网费'] },
  { id: 'health', name: '健康', emoji: '💊', color: '#FFC2D4', hint: '药、看病、运动', notes: ['买药', '看病', '运动', '体检'] },
  { id: 'other', name: '其他', emoji: '✨', color: '#D9E3EC', hint: '人情、快递、杂项', notes: ['人情', '快递', '杂项'] },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
const FALLBACK_CATEGORY = { id: 'other', name: '其他', emoji: '✨', color: '#D9E3EC', hint: '杂项', notes: [] };

export const DEFAULT_SETTINGS = {
  budget: 2000,
  cash: 3600,
  start: '2026-12-11',
  end: '2027-01-10',
  ai: {
    provider: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: '',
    enabled: true,
  },
};

export const AI_PRESETS = {
  deepseek: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { name: '自定义', baseUrl: '', model: '' },
};

export const VERDICT_META = {
  worth: { label: '值得花', emoji: '✅', tone: 'mint', short: '值' },
  neutral: { label: '再想想', emoji: '🤔', tone: 'amber', short: '想' },
  avoid: { label: '建议忍住', emoji: '🛑', tone: 'coral', short: '忍' },
};

const CN_NUM = ['零', '一', '二', '三', '四', '五', '六'];
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function ymdToUTC(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function addDaysYMD(ymd, days) {
  const d = new Date(ymdToUTC(ymd) + days * 86400000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function daysBetween(from, to) {
  return Math.round((ymdToUTC(to) - ymdToUTC(from)) / 86400000);
}

export function weekdayCN(ymd) {
  return WEEKDAYS[new Date(ymdToUTC(ymd)).getUTCDay()];
}

export function monthDayCN(ymd) {
  const [, m, d] = String(ymd).split('-').map(Number);
  return `${m}月${d}日`;
}

export function dateLabel(ymd, today = todayStr()) {
  const diff = daysBetween(ymd, today);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  if (diff === -1) return '明天';
  return monthDayCN(ymd);
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function sumAmount(list) {
  return round2(list.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
}

export function num(n, digits = 2) {
  const value = Number(n) || 0;
  return value.toLocaleString('zh-CN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function money(n, digits = 2) {
  const value = Number(n) || 0;
  return `${value < 0 ? '-' : ''}¥${num(Math.abs(value), digits)}`;
}

export function splitMoney(n) {
  const value = Number(n) || 0;
  const negative = value < -0.004;
  const centsTotal = Math.round(Math.abs(value) * 100);
  return {
    negative,
    int: Math.floor(centsTotal / 100).toLocaleString('zh-CN'),
    cents: String(centsTotal % 100).padStart(2, '0'),
  };
}

export function categoryOf(id) {
  return CATEGORY_MAP[id] || FALLBACK_CATEGORY;
}

export function uid() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function timeOf(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function getPeriodExpenses(state) {
  const { start, end } = state.settings;
  return state.expenses
    .filter((e) => e && e.date >= start && e.date <= end)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
}

export function getExpensesOn(state, ymd) {
  return getPeriodExpenses(state).filter((e) => e.date === ymd);
}

export function sumBefore(state, ymd) {
  const list = getPeriodExpenses(state).filter((e) => e.date < ymd);
  return sumAmount(list);
}

export function allowanceForDate(state, ymd) {
  const { start, end, budget } = state.settings;
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const index = daysBetween(start, ymd) + 1;
  if (index < 1 || index > totalDays) return 0;
  const remainingBefore = Math.max(0, (Number(budget) || 0) - sumBefore(state, ymd));
  const daysLeft = totalDays - index + 1;
  return round2(remainingBefore / daysLeft);
}

/**
 * 核心预算统计。
 * “今日额度” = 今天开始前剩下的预算 ÷ 剩下的天数。
 * 省下来的钱会摊到后面的日子，固定大额支出也不会把每日额度算成负数。
 */
export function computeStats(state, date = todayStr()) {
  const { start, end } = state.settings;
  const budget = round2(Number(state.settings.budget) || 0);
  const cash = round2(Number(state.settings.cash) || 0);
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const relative = daysBetween(start, date) + 1;
  const phase = relative < 1 ? 'before' : relative > totalDays ? 'after' : 'active';
  const dayIndex = clamp(relative, 1, totalDays);
  const periodExpenses = getPeriodExpenses(state);

  const spentTotal = sumAmount(periodExpenses);
  const spentBeforeToday = sumAmount(periodExpenses.filter((e) => e.date < date));
  const spentToday = sumAmount(periodExpenses.filter((e) => e.date === date));
  const idealThroughToday = round2(budget * (dayIndex / totalDays));
  const dailyBase = round2(budget / totalDays);
  const daysLeft = phase === 'active' ? Math.max(0, totalDays - dayIndex + 1) : phase === 'before' ? totalDays : 0;
  const daysAfter = phase === 'active' ? Math.max(0, totalDays - dayIndex) : 0;
  // 把“今天开始之前剩下的钱”平摊给剩下的天数，固定大额支出也不会把每日额度算成负数。
  const remainingBeforeToday = Math.max(0, budget - spentBeforeToday);
  const todayAllowance = phase === 'active'
    ? (daysLeft > 0 ? round2(remainingBeforeToday / daysLeft) : 0)
    : phase === 'before'
      ? dailyBase
      : 0;
  const todayLeft = round2(todayAllowance - spentToday);
  const remaining = round2(budget - spentTotal);
  const futureDaily = daysAfter > 0 ? round2(Math.max(0, remaining) / daysAfter) : 0;
  const paceDelta = round2(idealThroughToday - spentTotal);
  const allSpent = sumAmount(state.expenses || []);
  const cashLeft = round2(cash - allSpent);
  const cushion = round2(cash - budget);
  const projectedSpend = phase === 'active' ? round2((spentTotal / dayIndex) * totalDays) : spentTotal;
  const projectedRemaining = round2(budget - projectedSpend);

  return {
    budget,
    cash,
    start,
    end,
    totalDays,
    phase,
    relative,
    dayIndex,
    daysLeft,
    daysAfter,
    dailyBase,
    spentTotal,
    spentBeforeToday,
    spentToday,
    spentTodayCount: periodExpenses.filter((e) => e.date === date).length,
    idealThroughToday,
    todayAllowance,
    todayLeft,
    futureDaily,
    remaining,
    paceDelta,
    cashLeft,
    cushion,
    projectedSpend,
    projectedRemaining,
    date,
  };
}

export function computeStreak(state) {
  const { start, end, budget } = state.settings;
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const stats = computeStats(state);
  if (stats.phase === 'before') return { streak: 0, todayOK: true };
  const periodExpenses = getPeriodExpenses(state);
  const todayOK = stats.phase === 'active' ? stats.todayLeft >= -0.005 : true;
  let endIndex = stats.dayIndex;
  if (stats.phase === 'active' && !todayOK) endIndex -= 1;

  let streak = 0;
  for (let i = endIndex; i >= 1; i -= 1) {
    const d = addDaysYMD(start, i - 1);
    const before = sumAmount(periodExpenses.filter((e) => e.date < d));
    const remainingBefore = Math.max(0, (Number(budget) || 0) - before);
    const allowance = remainingBefore / (totalDays - i + 1);
    const spent = sumAmount(periodExpenses.filter((e) => e.date === d));
    if (spent <= allowance + 0.005) streak += 1;
    else break;
  }
  return { streak, todayOK };
}

export function dailySeries(state, n = 7) {
  const { start, end } = state.settings;
  const totalDays = Math.max(1, daysBetween(start, end) + 1);
  const periodExpenses = getPeriodExpenses(state);
  const stats = computeStats(state);
  const items = [];
  for (let k = n - 1; k >= 0; k -= 1) {
    const index = stats.dayIndex - k;
    if (index < 1) {
      items.push({ date: null, label: '—', spent: 0, allowance: 0, ok: true, isToday: false, beforeStart: true });
      continue;
    }
    const d = addDaysYMD(start, Math.min(index, totalDays) - 1);
    const before = sumAmount(periodExpenses.filter((e) => e.date < d));
    const remainingBefore = Math.max(0, (Number(state.settings.budget) || 0) - before);
    const allowance = round2(remainingBefore / (totalDays - index + 1));
    const spent = sumAmount(periodExpenses.filter((e) => e.date === d));
    items.push({
      date: d,
      label: `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`,
      spent,
      allowance,
      ok: spent <= allowance + 0.005,
      isToday: d === todayStr(),
      beforeStart: false,
    });
  }
  return items;
}

export function categoryTotals(state, expenses = null) {
  const list = expenses || getPeriodExpenses(state);
  const total = sumAmount(list);
  const map = new Map();
  for (const e of list) {
    const cat = categoryOf(e.category);
    map.set(cat.id, round2((map.get(cat.id) || 0) + (Number(e.amount) || 0)));
  }
  return [...map.entries()]
    .map(([id, amount]) => {
      const cat = categoryOf(id);
      return { ...cat, amount, pct: total > 0 ? (amount / total) * 100 : 0 };
    })
    .sort((a, b) => b.amount - a.amount || CATEGORIES.findIndex((c) => c.id === a.id) - CATEGORIES.findIndex((c) => c.id === b.id));
}

export function topCategories(state, limit = 3) {
  return categoryTotals(state).slice(0, limit);
}

export function dailyCutFor(state, overrun) {
  const stats = computeStats(state);
  if (overrun <= 0) return 0;
  if (stats.daysAfter <= 0) return round2(overrun);
  return Math.ceil((overrun / stats.daysAfter) * 10) / 10;
}

export function aiMode(settings) {
  if (!settings.ai?.enabled) return 'off';
  if (settings.ai?.apiKey?.trim()) return 'key';
  return 'local';
}

export function hashString(str) {
  let hash = 0;
  for (let i = 0; i < String(str).length; i += 1) {
    hash = (hash * 31 + String(str).charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function pickBySeed(list, seed) {
  if (!list.length) return '';
  return list[hashString(String(seed)) % list.length];
}

// 供演示/测试使用
export const _internal = { CN_NUM, WEEKDAYS };
