import {
  VERDICT_META,
  categoryOf,
  categoryTotals,
  computeStats,
  computeStreak,
  dateLabel,
  money,
  monthDayCN,
  pickBySeed,
  round2,
  timeOf,
  todayStr,
} from './data.js';

const TREAT_RE = /奶茶|咖啡|甜品|蛋糕|冰淇淋|雪糕|零食|薯片|炸鸡|烧烤|夜宵|宵夜|可乐|气泡水|盲盒|手办|谷子|游戏|皮肤|会员|追剧|电影|演出|livehouse|酒吧|喝酒|口红|香水|衣服|鞋|包包|饰品|玩具|鲜花/i;
const FIXED_RE = /房租|租金|水电|电费|水费|燃气|物业|话费|网费|宽带|药|医院|挂号|体检|医保/i;
const MEAL_RE = /饭|餐|食堂|外卖|面|粉|米线|包子|早餐|午餐|晚餐|水果|菜|超市|买菜/i;

const TITLES = {
  worth: ['这笔花得值', '该花，别纠结', '稳稳的花费', '这点小确幸可以有'],
  neutral: ['可以花，但别上头', '不算亏，留个心眼', '还行，记得收着点', '花可以，先定个上限'],
  avoid: ['先别急，放一放', '这笔可以省下来', '小鲸替你心疼', '再想想，真的需要吗'],
};

const TITLE_BY_CATEGORY = {
  shopping: '先放购物车，48 小时后再看',
  fun: '这场快乐，可以晚点再买',
  food: '这杯可以先省下来',
  transport: '这趟车，能不能换个走法',
  other: '小钱也别顺手花掉',
};

const ENCOURAGEMENT = {
  worth: ['钱花在让生活变好的地方，就不算浪费。', '该花的花，该省的省，这叫会过日子。', '照顾好自己的胃和身体，比省小钱重要。'],
  neutral: ['不是不能花，是别让“顺手”变成习惯。', '小鲸不拦你，只提醒你留一点给明天。', '快乐可以有，预算也要有。'],
  avoid: ['忍住不是委屈自己，是把钱留给更想要的。', '现在放回去，明天的你会谢谢今天的你。', '省下的不是一杯奶茶，是一次说走就走的底气。'],
};

const SWAPS = {
  food: '想喝奶茶时先喝一杯水，等 20 分钟，还想喝再买。',
  transport: '3 公里以内改骑共享单车或走路，顺便看看晚霞。',
  shopping: '加入购物车，48 小时后还想要再买。',
  fun: '找点免费的快乐：公园散步、图书馆、朋友家看电影。',
  study: '教材先找图书馆或二手书，能省一半。',
  home: '固定开销提前记，月底对账不慌。',
  health: '健康优先，这笔不用省，提前留出来就好。',
  other: '问自己一句：不买会怎样？如果答案是“也没事”，就省下。',
};

let serverAI = { checked: false, hasKey: false, model: '', baseUrlHost: '' };
let proxyAvailable = null;
const FORCE_DIRECT = typeof location !== 'undefined' && new URLSearchParams(location.search).get('direct') === '1';
const STATIC_HOST = typeof location !== 'undefined' && /(^|\.)github\.io$|(^|\.)pages\.dev$/i.test(location.hostname);

export function getServerAI() {
  return serverAI;
}

export function setServerAI(info) {
  serverAI = { checked: true, hasKey: false, model: '', baseUrlHost: '', ...(info || {}) };
}

export async function refreshServerAI() {
  if (FORCE_DIRECT || STATIC_HOST) {
    proxyAvailable = false;
    setServerAI({ hasKey: false });
    return serverAI;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('/api/status', { cache: 'no-store', signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error('status unavailable');
    const data = await res.json();
    proxyAvailable = true;
    setServerAI(data);
    return serverAI;
  } catch {
    // 静态托管（GitHub Pages / Pages.dev）没有 /api，改用浏览器直连模型。
    proxyAvailable = false;
    setServerAI({ hasKey: false });
    return serverAI;
  }
}

export function hasModel(settings) {
  if (!settings?.ai?.enabled) return false;
  return Boolean(settings.ai?.apiKey?.trim()) || Boolean(serverAI.hasKey);
}

export function aiModeLabel(settings) {
  if (!settings?.ai?.enabled) return 'AI 已关闭';
  if (settings.ai?.apiKey?.trim()) return `已接入 · ${settings.ai.model || '大模型'}`;
  if (serverAI.hasKey) return `服务器 AI · ${serverAI.model || settings.ai.model || '大模型'}`;
  return '小鲸本地智能';
}

export function canUseAI(settings) {
  return hasModel(settings);
}

// 如果这笔已经写进账本，先把它拿掉，得到“花之前”的账本，避免重复计算。
function stateBeforeExpense(state, expense) {
  if (!expense?.id) return state;
  const exists = state.expenses?.some((e) => e.id === expense.id);
  if (!exists) return state;
  return { ...state, expenses: state.expenses.filter((e) => e.id !== expense.id) };
}

function amountText(n) {
  const value = Number(n) || 0;
  const digits = Number.isInteger(value) ? 0 : Math.abs(value * 10 - Math.round(value * 10)) < 0.001 ? 1 : 2;
  return money(value, digits);
}

function buildReviewContext(state, expense) {
  const baseState = stateBeforeExpense(state, expense);
  const stats = computeStats(baseState);
  const cat = categoryOf(expense.category);
  const amount = round2(Number(expense.amount) || 0);
  const note = String(expense.note || '').trim();
  const isFixed = FIXED_RE.test(note) || cat.id === 'home' || cat.id === 'health';
  const isTreat = !isFixed && (TREAT_RE.test(note) || cat.id === 'fun' || cat.id === 'shopping');
  const isMeal = cat.id === 'food' && !isTreat;
  const isEssential = isFixed || isMeal || ['transport', 'study', 'health'].includes(cat.id);
  const leftAfter = round2(stats.todayLeft - amount);
  const overrun = Math.max(0, round2(amount - stats.todayLeft));
  const dailyCut = stats.daysAfter > 0
    ? Math.ceil((overrun / stats.daysAfter) * 10) / 10
    : round2(overrun);
  const newDaily = stats.daysAfter > 0
    ? round2(Math.max(0, stats.remaining - amount) / stats.daysAfter)
    : 0;
  return { stats, cat, amount, note, isFixed, isTreat, isMeal, isEssential, leftAfter, overrun, dailyCut, newDaily };
}

export function localReview(expense, state) {
  const ctx = buildReviewContext(state, expense);
  const { stats, cat, amount, note, isFixed, isTreat, isMeal, leftAfter, overrun, dailyCut, newDaily } = ctx;

  let score = 66;
  if (isFixed) score += 22;
  else if (isMeal) score += 14;
  else if (ctx.isEssential) score += 8;
  if (cat.id === 'health') score += 8;
  if (cat.id === 'study') score += 5;
  if (cat.id === 'home') score += 4;
  if (isTreat) score -= 16;

  const ratio = amount / Math.max(stats.todayAllowance, 1);
  if (ratio <= 0.35) score += 6;
  else if (ratio <= 0.7) score += 2;
  else if (ratio <= 1) score -= 4;
  else if (ratio <= 1.5) score -= 10;
  else score -= 18;

  if (amount <= 15) score += 4;
  else if (amount <= 30) score += 2;
  if (amount > stats.remaining * 0.12) score -= 8;
  if (amount > stats.remaining * 0.25) score -= 8;
  if (leftAfter < 0) score -= 8;
  if (stats.paceDelta > 0) score += 4;
  else if (stats.paceDelta < 0) score -= 3;

  if (isFixed) score = Math.max(score, 76);
  score = Math.round(Math.max(18, Math.min(97, score)));

  let verdict = score >= 74 ? 'worth' : score >= 52 ? 'neutral' : 'avoid';
  if (isFixed) verdict = 'worth';

  let title;
  if (isFixed) title = cat.id === 'health' ? '健康优先，这笔该花' : '固定开销，安心花';
  else if (verdict === 'worth') title = pickBySeed(TITLES.worth, `${expense.category}${expense.note}${amount}`);
  else if (verdict === 'avoid') title = TITLE_BY_CATEGORY[cat.id] || pickBySeed(TITLES.avoid, `${expense.category}${expense.note}${amount}`);
  else title = pickBySeed(TITLES.neutral, `${expense.category}${expense.note}${amount}`);

  const pct = stats.todayAllowance > 0 ? Math.round((amount / stats.todayAllowance) * 100) : 100;
  const firstSentence = isFixed
    ? `这笔 ${amountText(amount)}${note ? `（${note}）` : ''}是${cat.name}里的固定/必要开销，直接从月度预算里出。`
    : `这笔 ${amountText(amount)}${note ? `（${note}）` : ''}，占今天额度 ${amountText(stats.todayAllowance)} 的 ${pct}%。`;
  let secondSentence;
  if (isFixed) {
    secondSentence = '该花就花，不用拿每日额度吓自己；把注意力放在能调整的吃喝玩乐上。';
  } else if (isMeal) {
    secondSentence = leftAfter >= 0
      ? `吃饭是刚需，花完今天还剩 ${amountText(leftAfter)}，正餐吃饱反而能少买零食。`
      : `吃饭是刚需，但花完今天会超 ${amountText(-leftAfter)}，下一顿可以吃简单一点。`;
  } else if (isTreat) {
    secondSentence = leftAfter >= 0
      ? `花完今天还剩 ${amountText(leftAfter)}，属于额度内的小确幸，但别让它变成每天的固定节目。`
      : `花完今天会超 ${amountText(-leftAfter)}，它属于“想要”而不是“需要”，下次先设个上限。`;
  } else if (cat.id === 'shopping') {
    secondSentence = '购物最容易上头，先放购物车 48 小时，还想要再买。';
  } else if (cat.id === 'study') {
    secondSentence = '学习算投资，不过可以先看看图书馆和二手资源，把钱花在刀刃上。';
  } else if (cat.id === 'fun') {
    secondSentence = '娱乐可以有，但要给快乐设个预算上限，别让一次开心吃掉三天额度。';
  } else if (cat.id === 'transport') {
    secondSentence = '出行是刚需，这笔花得不冤；能走路或骑车的时候再省一点。';
  } else {
    secondSentence = `花完今天还剩 ${amountText(Math.max(leftAfter, 0))}，小钱最容易悄悄溜走，记下来就已经赢了一半。`;
  }

  const plan = [];
  const preview = String(expense.id || '').startsWith('preview_');
  if (isFixed) {
    if (overrun > 0 && stats.daysAfter > 0) {
      plan.push(`这笔固定开销后，剩下 ${amountText(Math.max(0, stats.remaining - amount))} 元分给 ${stats.daysAfter} 天，每天约 ${amountText(newDaily)}。先从吃饭/娱乐里调整。`);
    } else if (overrun > 0) {
      plan.push(`这是挑战最后一天，超出的 ${amountText(overrun)} 只能从安全垫里扣。`);
    } else {
      plan.push('固定开销记下就好，不用额外补；把注意力放在能调整的吃喝玩乐上。');
    }
  } else if (overrun > 0) {
    if (stats.daysAfter > 0) {
      plan.push(`${preview ? '这笔会让你今天超' : '今天超了'} ${amountText(overrun)}。从明天起每天少花 ${amountText(dailyCut)}，之后每天约 ${amountText(newDaily)}。`);
    } else {
      plan.push(`这是挑战最后一天，超出的 ${amountText(overrun)} 只能从安全垫里扣。下次记得提前设上限。`);
    }
  } else {
    plan.push(`这笔在今天的额度里，不用额外补；今天还剩 ${amountText(Math.max(leftAfter, 0))}。`);
  }

  if (isFixed) {
    plan.push(cat.id === 'health' ? '健康优先，下次提前给医药留出一笔，别硬省。' : '固定开销提前记，月底对账不慌。');
  } else if (isTreat) {
    plan.push(overrun > 0 ? '接下来两天把奶茶/咖啡换成自带水，能省回 ¥20 左右。' : '给奶茶设个每周 2 杯的上限，超了就换免费的快乐。');
  } else if (isMeal) {
    plan.push(overrun > 0 ? '两顿外卖换成食堂或自己做，能省 ¥15–25。' : '下一顿正常吃，别为了省几块钱饿肚子。');
  } else if (cat.id === 'transport') {
    plan.push('3 公里内改骑车或走路，一周能省 ¥10–20。');
  } else if (cat.id === 'shopping') {
    plan.push('去购物车删掉一件可买可不买的，先回一点血。');
  } else if (cat.id === 'fun') {
    plan.push('这周少安排一次付费娱乐，把预算留给更想去的。');
  } else if (cat.id === 'study') {
    plan.push('教材先找图书馆或二手，能省一半。');
  } else {
    plan.push('想买的东西先记在备忘录，48 小时后再看。');
  }

  const tags = [cat.name];
  if (isFixed) tags.push('刚需');
  else if (isTreat) tags.push('想要');
  else if (isMeal) tags.push('正餐');
  else if (cat.id === 'transport') tags.push('刚需');
  else if (cat.id === 'study') tags.push('投资');
  else tags.push('弹性');
  if (isFixed) tags.push('月度固定');
  else if (overrun > 0) tags.push('超今日额度');
  else if (leftAfter < 0) tags.push('额度外');
  else tags.push('额度内');

  return {
    verdict,
    score,
    title,
    reason: `${firstSentence}${secondSentence}`,
    tags: tags.slice(0, 3),
    compensation: {
      dailyCut: round2(dailyCut),
      days: stats.daysAfter,
      overrun,
      newDaily: round2(newDaily),
      kind: isFixed ? 'fixed' : 'normal',
      plan: plan.slice(0, 3),
      swap: SWAPS[cat.id] || SWAPS.other,
    },
    encouragement: pickBySeed(ENCOURAGEMENT[verdict], `${expense.category}${expense.note}${amount}${verdict}`),
    source: 'local',
    generatedAt: new Date().toISOString(),
  };
}

function extractJSON(text) {
  if (!text) return null;
  let cleaned = String(text).trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

function normalizeVerdict(value, score) {
  const raw = String(value || '').toLowerCase();
  if (['worth', 'good', 'yes', '值得', '值'].includes(raw)) return 'worth';
  if (['neutral', 'ok', 'maybe', '一般', '再想想'].includes(raw)) return 'neutral';
  if (['avoid', 'bad', 'no', '忍住', '不建议'].includes(raw)) return 'avoid';
  if (Number.isFinite(score)) {
    if (score >= 74) return 'worth';
    if (score >= 52) return 'neutral';
    return 'avoid';
  }
  return 'neutral';
}

function cleanString(value, max = 160) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function mergeAIReview(parsed, local, model) {
  const scoreRaw = Number(parsed?.score);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, Math.round(scoreRaw))) : local.score;
  const verdict = normalizeVerdict(parsed?.verdict, score);
  const meta = VERDICT_META[verdict] || VERDICT_META.neutral;
  const comp = parsed?.compensation || {};
  const dailyCutRaw = Number(comp.dailyCut);
  const plan = Array.isArray(comp.plan)
    ? comp.plan.map((p) => cleanString(p, 90)).filter(Boolean).slice(0, 3)
    : [];
  const tags = Array.isArray(parsed?.tags)
    ? parsed.tags.map((t) => cleanString(t, 12)).filter(Boolean).slice(0, 3)
    : local.tags;

  return {
    verdict,
    score,
    title: cleanString(parsed?.title, 26) || local.title,
    reason: cleanString(parsed?.reason, 220) || local.reason,
    tags: tags.length ? tags : local.tags,
    compensation: {
      dailyCut: Number.isFinite(dailyCutRaw) ? round2(Math.max(0, dailyCutRaw)) : local.compensation.dailyCut,
      days: local.compensation.days,
      overrun: local.compensation.overrun,
      newDaily: local.compensation.newDaily,
      kind: local.compensation.kind,
      plan: plan.length ? plan : local.compensation.plan,
      swap: cleanString(comp.swap, 100) || local.compensation.swap,
    },
    encouragement: cleanString(parsed?.encouragement, 60) || local.encouragement,
    source: 'ai',
    model,
    badge: meta.label,
    generatedAt: new Date().toISOString(),
  };
}

function buildPrompt(expense, state) {
  const baseState = stateBeforeExpense(state, expense);
  const stats = computeStats(baseState);
  const cat = categoryOf(expense.category);
  const streak = computeStreak(baseState);
  const totals = categoryTotals(baseState).slice(0, 4)
    .map((c) => `${c.name}${money(c.amount)}(${Math.round(c.pct)}%)`)
    .join('、') || '暂无';
  const recent = (baseState.expenses || [])
    .filter((e) => e.date <= todayStr())
    .slice(0, 6)
    .map((e) => `${e.date} ${categoryOf(e.category).name} ${money(e.amount)} ${e.note || ''}`.trim())
    .join('；') || '暂无';
  const note = String(expense.note || '').trim().slice(0, 40);
  const preview = String(expense.id || '').startsWith('preview_');

  return `你叫小鲸，是用户的中文记账搭子。说话温柔、具体、不爹味，偶尔可爱，但判断要清醒。
【挑战】${stats.start} 至 ${stats.end}，共 ${stats.totalDays} 天，预算 ${money(stats.budget)}；手上的总现金 ${money(stats.cash)}，安全垫 ${money(stats.cushion)}。
【今天】${todayStr()}，第 ${stats.dayIndex}/${stats.totalDays} 天，还剩 ${stats.daysLeft} 天（含今天）。
【账本】挑战期间已花 ${money(stats.spentTotal)}，剩余 ${money(stats.remaining)}；今天已花 ${money(stats.spentToday)}；今天额度 ${money(stats.todayAllowance)}；今天还剩 ${money(stats.todayLeft)}；连续达标 ${streak.streak} 天。分类：${totals}。
【最近】${recent}
【场景】${preview ? '花之前的咨询，这笔还没有花出去' : '已经记进账本，请做复盘'}。
【这笔】${money(expense.amount)} / ${cat.name} / 备注：${note || '无'} / ${dateLabel(expense.date)} ${timeOf(expense.createdAt)}。
请判断这笔该不该花，并给出花掉之后怎么补回来的方案。如果是刚需或健康支出，不要制造焦虑；如果是冲动消费，温柔但直接地提醒。所有建议必须具体、可执行、引用真实数字。
只输出一个 JSON 对象，不要 markdown，不要解释：
{"verdict":"worth|neutral|avoid","score":0到100的整数,"title":"不超过14个字","reason":"2句话，引用具体金额和今日剩余额度，不超过90字","tags":["标签1","标签2"],"compensation":{"dailyCut":0.0,"plan":["具体动作1","具体动作2"],"swap":"一个替代方案"},"encouragement":"不超过24字"}
规则：dailyCut 是接下来每个剩余日需要少花的钱（只有超支才大于 0，否则为 0）；plan 要具体到品类和金额；不要建议借钱、分期或投资。房租、水电、医药等固定/必要开销，不要用“占每日额度百分比”制造焦虑，重点看月度预算和从哪一类挪。`;
}

function chatEndpoint(baseUrl) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(base)) throw new Error('接口地址要以 http:// 或 https:// 开头');
  if (base.endsWith('/chat/completions')) return base;
  return `${base}/chat/completions`;
}

async function directChat(ai, messages, maxTokens) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  let res;
  try {
    res = await fetch(chatEndpoint(ai.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ai.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: ai.model,
        messages,
        temperature: 0.65,
        max_tokens: maxTokens,
        stream: false,
      }),
    });
  } catch (error) {
    clearTimeout(timer);
    if (error?.name === 'AbortError') throw new Error('小鲸想太久啦，请再试一次');
    throw new Error('浏览器直连模型失败，可能是接口不支持跨域；可换 DeepSeek 或改用本地 server.py 代理');
  }
  clearTimeout(timer);

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error?.message || data?.error || `AI 请求失败（${res.status}）`;
    throw new Error(cleanString(message, 120));
  }
  const content = data?.choices?.[0]?.message?.content
    || data?.choices?.[0]?.text
    || data?.content
    || '';
  if (!content) throw new Error('AI 返回了空内容');
  return { content, model: data?.model || ai.model, raw: data };
}

async function callChat(settings, messages, maxTokens = 800) {
  const ai = settings?.ai || {};
  if (!ai.enabled) throw new Error('AI 已关闭');
  if (!ai.apiKey?.trim() && !serverAI.hasKey) throw new Error('还没有配置 API Key');
  if (typeof location !== 'undefined' && location.protocol === 'file:') throw new Error('请先用 python3 server.py 启动，再使用 AI');

  const useServerEnv = !ai.apiKey?.trim() && serverAI.hasKey;
  if (useServerEnv && proxyAvailable === false) {
    throw new Error('当前是静态部署，没有服务器 AI；请在 AI 设置里填自己的 API Key');
  }
  if (!useServerEnv && proxyAvailable === false) {
    return directChat(ai, messages, maxTokens);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  let res;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        baseUrl: useServerEnv ? '' : ai.baseUrl,
        model: useServerEnv ? '' : ai.model,
        apiKey: useServerEnv ? '' : (ai.apiKey || ''),
        messages,
        temperature: 0.65,
        max_tokens: maxTokens,
      }),
    });
  } catch (error) {
    clearTimeout(timer);
    if (error?.name === 'AbortError') throw new Error('小鲸想太久啦，请再试一次');
    if (!useServerEnv && ai.apiKey?.trim()) {
      proxyAvailable = false;
      return directChat(ai, messages, maxTokens);
    }
    throw new Error('连不上本地 AI 代理，请确认 server.py 正在运行');
  }
  clearTimeout(timer);

  // 静态托管通常会对 /api/ai 返回 404，此时切到浏览器直连。
  if ((res.status === 404 || res.status === 405) && !useServerEnv && ai.apiKey?.trim()) {
    proxyAvailable = false;
    return directChat(ai, messages, maxTokens);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = data?.error || `AI 请求失败（${res.status}）`;
    throw new Error(cleanString(message, 120));
  }
  const content = data?.choices?.[0]?.message?.content
    || data?.choices?.[0]?.text
    || data?.content
    || '';
  if (!content) throw new Error('AI 返回了空内容');
  return { content, model: data?.model || ai.model, raw: data };
}

export async function reviewExpense(expense, state, options = {}) {
  const local = localReview(expense, state);
  if (options.forceLocal || !hasModel(state.settings)) return local;
  try {
    const prompt = buildPrompt(expense, state);
    const { content, model } = await callChat(state.settings, [
      { role: 'system', content: '你是温柔、清醒、会算账的记账搭子小鲸。只输出合法 JSON。' },
      { role: 'user', content: prompt },
    ], 850);
    const parsed = extractJSON(content);
    if (!parsed) throw new Error('AI 返回的格式不太对');
    return mergeAIReview(parsed, local, model);
  } catch (error) {
    return {
      ...local,
      aiError: error?.message || 'AI 暂时没连上，先用小鲸的本地判断',
    };
  }
}

export async function chatWithJing(question, state) {
  const stats = computeStats(state);
  const streak = computeStreak(state);
  const recent = (state.expenses || [])
    .filter((e) => e.date <= todayStr())
    .slice(0, 5)
    .map((e) => `${e.date} ${categoryOf(e.category).name} ${money(e.amount)} ${e.note || ''}`.trim())
    .join('；') || '暂无';
  const prompt = `你叫小鲸，是用户的中文记账搭子。说话温柔、具体、不爹味，偶尔可爱，但判断要清醒。
【挑战】${stats.start} 至 ${stats.end}，共 ${stats.totalDays} 天，预算 ${money(stats.budget)}；总现金 ${money(stats.cash)}，安全垫 ${money(stats.cushion)}。
【今天】${todayStr()}，第 ${stats.dayIndex}/${stats.totalDays} 天，还剩 ${stats.daysLeft} 天（含今天）。
【账本】已花 ${money(stats.spentTotal)}，剩余 ${money(stats.remaining)}；今天已花 ${money(stats.spentToday)}；今天额度 ${money(stats.todayAllowance)}；今天还剩 ${money(stats.todayLeft)}；连续达标 ${streak.streak} 天。
【最近】${recent}
【用户问】${String(question || '').slice(0, 200)}
请用 2–4 句中文回答。引用真实数字，具体、可执行。如果用户想买东西但没说金额/东西，先问清楚。不要输出 JSON，不要用 markdown，不要建议借钱、分期或投资。`;
  const { content, model } = await callChat(state.settings, [
    { role: 'system', content: '你是温柔、清醒、会算账的记账搭子小鲸。只输出自然中文。' },
    { role: 'user', content: prompt },
  ], 320);
  return { text: cleanString(content, 500), model, source: 'ai' };
}

export async function testAI(config) {
  const useServerEnv = !config.apiKey?.trim() && serverAI.hasKey;
  const fake = {
    ai: {
      enabled: true,
      baseUrl: useServerEnv ? '' : config.baseUrl,
      model: useServerEnv ? '' : config.model,
      apiKey: useServerEnv ? '' : (config.apiKey || ''),
    },
  };
  const started = Date.now();
  const { content } = await callChat(fake, [
    { role: 'system', content: '你是一个简洁的连接测试助手。' },
    { role: 'user', content: '请只回复四个字：小鲸在线' },
  ], 30);
  return { ok: true, ms: Date.now() - started, reply: cleanString(content, 40), viaServer: useServerEnv };
}

export function localTip(state) {
  const stats = computeStats(state);
  const streak = computeStreak(state);

  if (stats.phase === 'before') {
    return {
      title: '挑战还没开始',
      text: `从 ${monthDayCN(stats.start)} 开始，每天大约 ${amountText(stats.dailyBase)}，小鲸已经准备好啦。`,
      mood: 'ready',
    };
  }
  if (stats.phase === 'after') {
    return {
      title: '这一程，辛苦啦',
      text: `挑战结束，共花了 ${amountText(stats.spentTotal)}，${stats.remaining >= 0 ? `还剩 ${amountText(stats.remaining)}，完美收官。` : `超了 ${amountText(-stats.remaining)}，但记下来的每一笔都算数。`}`,
      mood: 'done',
    };
  }
  if (stats.remaining < 0) {
    return {
      title: '挑战金用完了，别慌',
      text: `已动用安全垫 ${amountText(-stats.remaining)}。接下来每天少花一点，先把生活稳住，再慢慢补回来。`,
      mood: 'warn',
    };
  }
  if (stats.todayLeft < 0) {
    const newDaily = stats.daysAfter > 0 ? Math.max(0, stats.remaining) / stats.daysAfter : 0;
    return {
      title: '今天额度用完了',
      text: stats.daysAfter > 0
        ? `超出 ${amountText(-stats.todayLeft)}。接下来 ${stats.daysAfter} 天每天约 ${amountText(newDaily)}，先保证吃饭，再慢慢补。小鲸陪你。`
        : `挑战最后一天，超出的 ${amountText(-stats.todayLeft)} 只能从安全垫里扣。`,
      mood: 'warn',
    };
  }
  if (stats.spentToday === 0) {
    return {
      title: '钱包平安无事',
      text: `今天还没出手，额度 ${amountText(stats.todayAllowance)} 元。先安排好正餐，再奖励自己一点小快乐。`,
      mood: 'calm',
    };
  }
  if (stats.todayLeft < stats.dailyBase * 0.25) {
    return {
      title: '今天花得有点满',
      text: `已经花了 ${amountText(stats.spentToday)}，只剩 ${amountText(stats.todayLeft)}。剩下的时间，用免费的快乐收尾。`,
      mood: 'careful',
    };
  }
  return {
    title: '节奏刚刚好',
    text: `今天花了 ${amountText(stats.spentToday)}，还剩 ${amountText(stats.todayLeft)}。${streak.todayOK ? '按这个节奏，今天也是达标的一天。' : '接下来收着点。'} `,
    mood: 'good',
  };
}

export function analysisInsights(state) {
  const stats = computeStats(state);
  const totals = categoryTotals(state);
  const streak = computeStreak(state);
  if (!totals.length) {
    return [
      { emoji: '🌊', title: '还没开始', text: '记下第一笔，小鲸就能帮你看出钱都去哪儿了。' },
      { emoji: '🎯', title: '目标', text: `${stats.start} 到 ${stats.end}，用 ${money(stats.budget)} 认真生活 ${stats.totalDays} 天。` },
      { emoji: '🐳', title: '小鲸在', text: '不用记成流水账，先记金额和分类就够啦。' },
    ];
  }
  const top = totals[0];
  const paceText = stats.paceDelta >= 0
    ? `整体比计划少花 ${amountText(stats.paceDelta)}，节奏很稳。`
    : `整体比计划多花 ${amountText(-stats.paceDelta)}，接下来每天收着点。`;
  const perDay = stats.daysAfter > 0 ? stats.futureDaily : 0;
  const nextText = stats.remaining >= 0
    ? (stats.daysAfter > 0
      ? `${stats.todayLeft >= 0 ? `今天还能花 ${amountText(stats.todayLeft)}` : `今天已超 ${amountText(-stats.todayLeft)}`}；明天起 ${stats.daysAfter} 天每天约 ${amountText(perDay)}。`
      : `今天是最后一天，${stats.todayLeft >= 0 ? `还能花 ${amountText(stats.todayLeft)}` : `已超 ${amountText(-stats.todayLeft)}`}。`)
    : `已超出预算 ${amountText(-stats.remaining)}，先保证吃饭和刚需。`;
  return [
    { emoji: stats.paceDelta >= 0 ? '🌊' : '⚠️', title: '节奏', text: paceText },
    { emoji: top.emoji, title: '大头', text: `钱主要花在${top.name}（${amountText(top.amount)}，占 ${Math.round(top.pct)}%），连续达标 ${streak.streak} 天。` },
    { emoji: '📅', title: '接下来', text: nextText },
  ];
}

export { buildReviewContext, amountText };
