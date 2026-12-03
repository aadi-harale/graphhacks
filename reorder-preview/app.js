import { analyze, parseSampleReply } from './engine.js';

const samples = {
  vague: 'Ten are packed. I’ll check with the driver.',
  ten: 'We can deliver 10 packets before opening.',
  seven: 'We can deliver 7 packets before opening.',
  six: 'We can deliver 6 packets before opening.',
  all: 'We can deliver 20 packets before opening.',
  late: 'No packets will arrive before opening.',
};

const byId = (id) => document.getElementById(id);
const form = byId('planner-form');
const reply = byId('reply');
const scenario = byId('scenario-select');
const evidence = byId('evidence');
const result = byId('result');
const toast = byId('toast');
const money = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const timeFormat = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

let appliedReply = '';
let orderApproved = false;

function showTime(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return timeFormat.format(new Date(2020, 0, 1, hours, minutes));
}

function getInputs() {
  const stock = Object.fromEntries(['count', 'target', 'pending', 'budget', 'price', 'minimum']
    .map((id) => [id, byId(id).valueAsNumber]));
  const now = byId('order-time').value;
  const cutoff = byId('cutoff-time').value;
  const delivery = byId('delivery-time').value;
  const opening = byId('opening-time').value;
  if (!form.checkValidity() || !now || !cutoff || !delivery || !opening) return null;

  let quoteBlock = '';
  if (now >= cutoff) quoteBlock = `The backup quote closed at ${showTime(cutoff)}.`;
  else if (delivery > opening) quoteBlock = `The backup arrives at ${showTime(delivery)}, after the ${showTime(opening)} opening.`;

  return { ...stock, cutoff, delivery, opening, quoteBlock, isQuoteOpen: !quoteBlock };
}

function stockMeter(input, plan) {
  const parts = [
    { label: 'On shelf', kind: 'shelf', count: input.count },
    { label: 'Supplier by opening', kind: 'arrival', count: plan.arrivalMin },
    { label: 'Backup order', kind: 'backup', count: plan.order },
    { label: 'Still missing', kind: 'shortfall', count: plan.shortage },
  ];
  const scale = Math.max(1, parts.reduce((total, part) => total + part.count, 0));
  const bars = parts.filter((part) => part.count).map((part) =>
    `<span class="${part.kind}" style="width:${part.count / scale * 100}%"></span>`).join('');
  const labels = parts.map((part) => `<li><span class="${part.kind}" aria-hidden="true"></span>${part.label}<strong>${part.count}</strong></li>`).join('');
  return `<div class="stock-meter" aria-hidden="true">${bars}</div><ul class="meter-key">${labels}</ul>`;
}

function quantity(n) {
  return `${n} ${n === 1 ? 'packet' : 'packets'}`;
}

function render() {
  const input = getInputs();
  if (!input) {
    result.innerHTML = '<h2 class="outcome-title">Check the shop details</h2><p class="outcome-copy">Enter valid stock, price, and time values to calculate a plan.</p>';
    return;
  }

  const parsed = parseSampleReply(appliedReply, { pending: input.pending, opening: showTime(input.opening) });
  const range = parsed ?? { arrivalMin: 0, arrivalMax: input.pending };
  const decision = analyze({ ...input, ...range });
  if (!decision) {
    result.innerHTML = '<h2 class="outcome-title">Check the shop details</h2><p class="outcome-copy">Stock counts and quote values must be within the planner’s supported range.</p>';
    return;
  }

  const needsReply = decision.needsClarification;
  const uncertain = range.arrivalMin !== range.arrivalMax;
  const plan = decision.fallback;
  const question = `How many of the ${input.pending} ordered sugar packets can you deliver by ${showTime(input.opening)} tomorrow?`;
  const order = `Please deliver ${quantity(plan.order)} of 1 kg sugar by ${showTime(input.delivery)} tomorrow for ${money.format(plan.cost)} total.`;
  const state = needsReply ? 'Supplier clarification needed' : plan.shortage ? 'Shortage at opening' : 'Opening target covered';
  const title = needsReply ? 'Confirm the delivery first' : plan.order ? `Buy ${quantity(plan.order)}` : 'No backup order';
  const lowArrival = range.arrivalMin ? `if only ${quantity(range.arrivalMin)} arrive from the original order` : 'if the original delivery misses opening';
  const fallbackLabel = uncertain ? `Projected at opening ${lowArrival}` : 'Projected at opening';
  const waiting = needsReply ? `“${question}”` : '';
  const alert = plan.shortage
    ? `${quantity(plan.shortage)} still missing at opening${uncertain ? ` ${lowArrival}` : ''}.`
    : 'No projected shortage.';
  const reason = input.quoteBlock || (decision.maxAffordable < input.minimum
    ? 'The quote minimum exceeds this budget.'
    : `Order before ${showTime(input.cutoff)} today for delivery by ${showTime(input.delivery)} tomorrow.`);

  evidence.textContent = reply.value.trim() !== appliedReply
    ? 'Message edited. Check it to update the plan.'
    : parsed ? (parsed.arrivalMin === parsed.arrivalMax
      ? `${quantity(parsed.arrivalMin)} due by opening.`
      : `${parsed.arrivalMin}–${parsed.arrivalMax} packets due by opening.`)
      : 'No quantity confirmed by opening.';

  const questionButton = needsReply ? '<button type="button" class="secondary-button" data-action="copy-question">Copy supplier question</button>' : '';
  const orderButton = plan.order ? `<button type="button" class="primary-button" data-action="${orderApproved ? 'copy-order' : 'approve'}">${orderApproved ? 'Copy approved order' : needsReply ? 'Approve backup option' : 'Approve backup order'}</button>` : '';

  result.innerHTML = `
    <p class="receipt-status${plan.shortage && !needsReply ? ' is-short' : ''}">${state}</p>
    <h2 class="outcome-title">${title}</h2>
    ${waiting ? `<p class="outcome-copy">${waiting}</p>` : ''}
    <p class="small-note">${fallbackLabel}</p>
    ${stockMeter(input, plan)}
    <dl class="receipt-details">
      <div class="receipt-row"><dt>${needsReply ? 'Backup option' : 'Backup order'}</dt><dd>${quantity(plan.order)}</dd></div>
      <div class="receipt-row"><dt>Additional spend</dt><dd>${money.format(plan.cost)} of ${money.format(input.budget)}</dd></div>
      <div class="receipt-row"><dt>Projected stock</dt><dd>${plan.arrivalMin + plan.order + input.count} / ${input.target}</dd></div>
    </dl>
    <p class="small-note">${reason}</p>
    <p class="outcome-copy${plan.shortage ? ' shortfall-note' : ''}">${alert}</p>
    ${questionButton || orderButton ? `<div class="actions">${questionButton}${orderButton}</div>` : ''}
  `;

  result.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.action;
      if (action === 'approve') {
        orderApproved = true;
        toast.textContent = 'Draft approved. Copy it to share with your supplier.';
        render();
        result.querySelector('[data-action="copy-order"]')?.focus();
        return;
      }
      await copyText(action === 'copy-question' ? question : order);
    });
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast.textContent = 'Copied.';
  } catch {
    window.prompt('Copy the draft below', text);
  }
}

function applyReply() {
  appliedReply = reply.value.trim();
  orderApproved = false;
  toast.textContent = '';
  render();
}

function loadSample() {
  if (!Object.hasOwn(samples, scenario.value)) return;
  reply.value = samples[scenario.value];
  applyReply();
}

scenario.addEventListener('change', loadSample);
reply.addEventListener('input', () => {
  appliedReply = '';
  orderApproved = false;
  toast.textContent = '';
  render();
});
byId('apply-reply').addEventListener('click', applyReply);
form.addEventListener('input', () => {
  orderApproved = false;
  toast.textContent = '';
  render();
});
form.addEventListener('submit', (event) => event.preventDefault());
loadSample();
