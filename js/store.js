import { DEFAULT_SETTINGS, STORAGE_KEY, VERSION } from './data.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createDefaultState() {
  return {
    version: VERSION,
    settings: clone(DEFAULT_SETTINGS),
    expenses: [],
    createdAt: new Date().toISOString(),
  };
}

function normalizeSettings(settings = {}) {
  const base = clone(DEFAULT_SETTINGS);
  const merged = {
    ...base,
    ...settings,
    budget: Math.max(1, Number(settings.budget) || base.budget),
    cash: Number.isFinite(Number(settings.cash)) ? Math.max(0, Number(settings.cash)) : base.cash,
    start: /^\d{4}-\d{2}-\d{2}$/.test(settings.start || '') ? settings.start : base.start,
    end: /^\d{4}-\d{2}-\d{2}$/.test(settings.end || '') ? settings.end : base.end,
    ai: {
      ...base.ai,
      ...(settings.ai || {}),
      enabled: settings.ai?.enabled !== false,
    },
  };
  if (merged.end < merged.start) merged.end = merged.start;
  merged.ai.apiKey = typeof merged.ai.apiKey === 'string' ? merged.ai.apiKey : '';
  merged.ai.baseUrl = typeof merged.ai.baseUrl === 'string' ? merged.ai.baseUrl : base.ai.baseUrl;
  merged.ai.model = typeof merged.ai.model === 'string' ? merged.ai.model : base.ai.model;
  merged.ai.provider = typeof merged.ai.provider === 'string' ? merged.ai.provider : base.ai.provider;
  return merged;
}

function normalizeExpense(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    id: String(raw.id || `e_${Math.random().toString(36).slice(2, 10)}`),
    amount: Math.round(amount * 100) / 100,
    category: String(raw.category || 'other'),
    note: String(raw.note || '').slice(0, 60),
    date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date || '') ? raw.date : new Date().toISOString().slice(0, 10),
    createdAt: raw.createdAt || new Date().toISOString(),
    ai: raw.ai && typeof raw.ai === 'object' ? raw.ai : null,
  };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const settings = normalizeSettings(raw.settings || {});
  const expenses = Array.isArray(raw.expenses)
    ? raw.expenses.map(normalizeExpense).filter(Boolean)
    : [];
  return {
    version: VERSION,
    settings,
    expenses,
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

export function loadState() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return createDefaultState();
    const parsed = JSON.parse(text);
    return normalizeState(parsed) || createDefaultState();
  } catch (error) {
    console.warn('读取本地账本失败：', error);
    return createDefaultState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('保存本地账本失败：', error);
    return false;
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('清空本地账本失败：', error);
  }
}

export function parseBackup(text) {
  try {
    const parsed = JSON.parse(text);
    const state = normalizeState(parsed);
    if (!state) return { ok: false, error: '文件里没有可识别的账本数据' };
    return { ok: true, state };
  } catch (error) {
    return { ok: false, error: '不是有效的 JSON 备份文件' };
  }
}

export function isDemoState(state) {
  return state?.meta?.demo === true;
}
