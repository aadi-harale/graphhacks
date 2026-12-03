function toPaise(value) {
  if (!Number.isFinite(value) || value < 0) return null;
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  if (!Number.isSafeInteger(rounded) || Math.abs(scaled - rounded) > 1e-7) return null;
  return rounded;
}

function isQuantity(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function analyze(input = {}) {
  if (!input) return null;
  const {
    count, target, budget, price, minimum, pending, arrivalMin, arrivalMax, isQuoteOpen,
  } = input;
  const budgetPaise = toPaise(budget);
  const unitPaise = toPaise(price);

  if (
    ![count, target, minimum, pending, arrivalMin, arrivalMax].every(isQuantity) ||
    arrivalMin > arrivalMax || arrivalMax > pending ||
    budgetPaise === null || unitPaise === null || typeof isQuoteOpen !== 'boolean'
  ) return null;

  const needed = Math.max(0, target - count);
  const maxUseful = Math.max(needed, minimum);
  const maxAffordable = unitPaise === 0 ? maxUseful : Math.floor(budgetPaise / unitPaise);
  const available = isQuoteOpen && maxAffordable >= minimum ? maxAffordable : 0;
  const threshold = Math.max(0, needed - available);

  function orderAt(arrival) {
    const gap = needed - arrival;
    if (gap <= 0) return 0;
    return Math.min(available, Math.max(gap, minimum));
  }

  const order = orderAt(arrivalMin);
  const fallback = {
    arrivalMin,
    arrivalMax,
    order,
    cost: (order * unitPaise) / 100,
    shortage: Math.max(0, needed - arrivalMin - order),
    oversupplyMax: Math.max(0, count - target + arrivalMax + order),
  };
  const needsClarification = order !== orderAt(arrivalMax);

  return { needed, maxAffordable, threshold, fallback, needsClarification };
}

function normalizeReply(text) {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[–—]/g, '-').trim();
}

export function parseSampleReply(text, { pending, opening } = {}) {
  if (typeof text !== 'string' || !isQuantity(pending)) return null;
  const reply = normalizeReply(text);
  if (reply.includes('?')) return null;

  const escapedOpening = typeof opening === 'string'
    ? normalizeReply(opening).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    : '';
  const deadlines = ['(?:store\\s+)?opening(?:\\s+time)?', 'the store opens'];
  if (escapedOpening) deadlines.push(escapedOpening);
  const deadline = new RegExp(`\\b(?:by|before)\\s+(?:tomorrow\\s+)?(?:${deadlines.join('|')})(?:\\s+tomorrow)?(?=\\s*(?:[.!?,;]|\\n|$))`, 'g');
  const quantity = /(?<![\d.,-])\b(?:(?<none>no|none|nothing)|(?<all>all)(?:\s+(?<allCount>\d+))?|(?<min>\d+)(?:\s*(?:-|to)\s*(?<max>\d+))?)\s*(?:packets?|packs?|bags?|units?)?\s*(?:(?:will|can)\s+)?(?:arrive|come|be delivered|be there)?\s*$/;
  const uncertainty = /\b(?:maybe|might|probably|around|about|at least|up to|try|hope|should|expect|cannot|can't|can not|won't|not|never)\b/;
  const pastEvidence = /\b(?:yesterday|earlier|ago|already|delivered|arrived|received|sent|were|was|had)\b/;

  let result = null;
  for (const match of reply.matchAll(deadline)) {
    const clause = reply.slice(0, match.index).split(/[.!?;:]\s+|\n/).at(-1);
    const quantityMatch = clause.match(quantity);
    if (!quantityMatch || uncertainty.test(clause) || pastEvidence.test(clause.slice(0, quantityMatch.index))) return null;
    const parsed = quantityMatch.groups;

    let arrivalMin;
    let arrivalMax;
    if (parsed.none) arrivalMin = arrivalMax = 0;
    else if (parsed.all) {
      if (parsed.allCount !== undefined && Number(parsed.allCount) !== pending) return null;
      arrivalMin = arrivalMax = pending;
    } else {
      arrivalMin = Number(parsed.min);
      arrivalMax = Number(parsed.max ?? parsed.min);
    }

    if (!isQuantity(arrivalMin) || !isQuantity(arrivalMax) || arrivalMin > arrivalMax || arrivalMax > pending) return null;
    if (result && (result.arrivalMin !== arrivalMin || result.arrivalMax !== arrivalMax)) return null;
    result = { arrivalMin, arrivalMax };
  }
  return result;
}
