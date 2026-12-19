import { SUPPORT } from './support.js';
import { ACCESS_DAYS, BILLING_PLANS, YEARLY_BILLING_PLANS } from './billing-plans.js';

const $ = id => document.getElementById(id);
const money = amount => new Intl.NumberFormat('ru-RU').format(amount) + ' ₸';
const date = value => new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Qyzylorda'
}).format(new Date(value));
const labels = { pending: 'На проверке', confirmed: 'Подтверждена', cancelled: 'Отменена', rejected: 'Отклонена' };
const status = $('billing-status');
const receiptEmail = $('billing-receipt-email');
receiptEmail.textContent = SUPPORT.emails[0];
receiptEmail.href = 'mailto:' + SUPPORT.emails[0] + '?subject=' + encodeURIComponent('SatuCard · Чек об оплате тарифа');
let busy = false;
let pendingCreate = null;
let generation = 0;
let accountId;
let availablePlans = [];
let pendingOrders = [];
let transferCard = '';
let orderingAvailable = false;
let transferState = 'loading';
const catalogPlans = [...BILLING_PLANS, ...YEARLY_BILLING_PLANS];

function renderTransfer() {
  const planId = $('billing-plan').value;
  const plan = availablePlans.find(item => item.id === planId) || catalogPlans.find(item => item.id === planId);
  $('billing-transfer-amount').textContent = plan ? money(plan.priceKzt) : '—';
  $('billing-transfer-period').textContent = plan ? (plan.months === 12 ? 'За год · новый лимит каждый месяц' : 'За ' + (plan.days || ACCESS_DAYS) + ' дней') : '';
  const supported = availablePlans.some(item => item.id === planId);
  const pending = pendingOrders.find(order => order.planId === planId);
  const payable = orderingAvailable && supported && pending && pending.amountKzt === plan.priceKzt && transferCard;
  const showCard = transferState === 'ready' && accountId && transferCard;
  $('billing-requisites').hidden = !showCard;
  $('billing-transfer-steps').hidden = !payable;
  $('billing-amount-label').textContent = payable ? 'Сумма перевода' : 'Стоимость тарифа';
  $('billing-transfer-card').value = showCard ? transferCard : '';
  $('billing-copy-status').textContent = '';
  $('billing-create').hidden = !orderingAvailable || !supported || Boolean(pending);
  $('billing-transfer-note').textContent = transferState === 'loading'
    ? 'Проверяем доступность оплаты. Пока не переводите деньги.'
    : transferState === 'error' ? 'Не удалось проверить доступность оплаты. Пока не переводите деньги; повторите проверку.'
    : !orderingAvailable ? ''
    : !supported ? 'Этот тариф пока недоступен для покупки. Выберите другой тариф. Пока не переводите деньги.'
    : pending ? (payable ? '' : 'Уточните оплату в поддержке по заявке.')
    : 'Сначала создайте заявку, затем переведите сумму, указанную в ней.';
  $('billing-transfer-note').hidden = !$('billing-transfer-note').textContent;
}

function renderSelectedPlanBenefits(plans, planId) {
  const list = $('billing-plan-benefits');
  if (!list) return;
  const plan = plans.find(item => item.id === planId);
  if (!plan) {
    list.hidden = true;
    list.replaceChildren();
    return;
  }
  const items = [];
  if (plan.months === 12) items.push('12 месяцев, новый лимит каждый месяц. Неиспользованный остаток не переносится.');
  if (plan.includes) items.push('Включает «' + plan.includes + '»');
  for (const benefit of (plan.benefits || [])) items.push(benefit);
  for (const model of (plan.models || [])) items.push('Модель: ' + model);
  list.replaceChildren(...items.map(text => element('li', text)));
  list.hidden = items.length === 0;
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function link(text, href, className) {
  const node = element('a', text);
  node.href = href;
  if (className) node.className = className;
  return node;
}

function button(text, action) {
  const node = element('button', text);
  node.type = 'button';
  node.className = 'button button-light';
  node.addEventListener('click', action);
  return node;
}

async function request(path = '', body) {
  const session = await window.SATUCARD_AUTH?.getSession();
  if (!session?.access_token) throw new Error('Войдите, чтобы посмотреть тариф.');
  const response = await fetch('/api/billing' + path, {
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + session.access_token, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Сервис тарифов временно недоступен.');
  return data;
}

async function update(body, onSuccess) {
  if (busy) return;
  busy = true;
  const version = ++generation;
  orderingAvailable = false;
  transferState = 'loading';
  renderTransfer();
  document.querySelectorAll('.billing-panel button').forEach(control => { control.disabled = true; });
  status.textContent = 'Обновляем данные…'; status.dataset.state = 'loading';
  try {
    await request('', body);
    if (version !== generation) return;
    onSuccess?.();
    await refresh();
  } catch (error) {
    if (version !== generation) return;
    transferState = 'error';
    renderTransfer();
    $('billing-orders').replaceChildren();
    status.textContent = error.message;
    status.dataset.state = 'error';
    if ($('billing-retry')) $('billing-retry').hidden = false;
  }
  finally { busy = false; document.querySelectorAll('.billing-panel button').forEach(control => { control.disabled = false; }); }
}

function adminActions(order) {
  const details = element('details');
  details.append(element('summary', 'Проверить поступление'));
  const form = element('form');
  form.className = 'billing-form';
  function field(label, type, limit) {
    const wrapper = element('label', label);
    const input = element('input');
    input.type = type;
    input.required = true;
    if (limit) input.maxLength = limit;
    wrapper.append(input);
    form.append(wrapper);
    return input;
  }
  const amount = field('Сумма поступления, ₸', 'number');
  amount.min = '1';
  const ref = field('Номер банковской операции', 'text', 128);
  const checked = field('Поступление проверено в банке', 'checkbox');
  const confirm = element('button', 'Подтвердить оплату');
  confirm.className = 'button button-orange';
  form.append(confirm);
  form.addEventListener('submit', event => {
    event.preventDefault();
    update({ action: 'confirm', orderId: order.id, paymentReference: ref.value,
      receivedAmountKzt: amount.valueAsNumber, receiptChecked: checked.checked });
  });
  const rejection = element('form');
  rejection.className = 'billing-form';
  const reasonLabel = element('label', 'Причина отклонения');
  const reason = element('input');
  reason.required = true;
  reason.maxLength = 240;
  reasonLabel.append(reason);
  const reject = element('button', 'Отклонить заявку');
  reject.className = 'button button-light';
  rejection.append(reasonLabel, reject);
  rejection.addEventListener('submit', event => {
    event.preventDefault();
    update({ action: 'reject', orderId: order.id, reason: reason.value });
  });
  if (order.retired) details.append(element('p', 'Шаблоны бесплатны. Эту архивную заявку можно только отклонить.'));
  else details.append(form);
  details.append(rejection);
  return details;
}

function orderRow(order, payment, isAdmin) {
  const row = element('article');
  row.className = 'billing-order';
  row.append(element('strong', order.planName + ' · ' + money(order.amountKzt)),
    element('p', (labels[order.status] || order.status) + ' · ' + date(order.createdAt)),
    element('p', 'Номер заявки ' + order.id));
  if (order.reviewNote) row.append(element('p', order.reviewNote));
  if (order.email && isAdmin) row.append(element('p', order.email));
  if (order.status !== 'pending') return row;
  if (isAdmin) {
    row.append(adminActions(order));
    return row;
  }
  const actions = element('div');
  actions.className = 'billing-order-actions';
  if (orderingAvailable && !order.retired && availablePlans.some(plan => plan.id === order.planId && plan.priceKzt === order.amountKzt)) {
    actions.append(button('К заявке', () => {
      $('billing-plan').value = order.planId;
      $('billing-plan').dispatchEvent(new Event('change'));
      $('billing-plan').focus();
    }));
    if (payment?.checkoutUrl) actions.append(link('Открыть страницу оплаты', payment.checkoutUrl, 'button button-orange'));
  }
  const subject = 'Заявка SatuCard ' + order.id;
  actions.append(link('Уточнить оплату в поддержке', 'mailto:' + SUPPORT.emails[0] + '?subject=' + encodeURIComponent(subject)),
    button('Отменить заявку', () => update({ action: 'cancel', orderId: order.id })));
  row.append(actions);
  return row;
}

async function refresh() {
  const version = ++generation;
  const panel = document.querySelector('.billing-panel');
  panel?.setAttribute('aria-busy', 'true');
  $('billing-refresh').disabled = true;
  if ($('billing-retry')) { $('billing-retry').hidden = true; $('billing-retry').disabled = true; }
  status.dataset.state = 'loading';
  orderingAvailable = false;
  pendingOrders = [];
  transferCard = '';
  $('billing-orders').replaceChildren();
  $('billing-admin-orders').replaceChildren();
  transferState = 'loading';
  renderTransfer();
  try {
    const data = await request();
    if (version !== generation) return;
    status.dataset.state = 'ready';
    if ($('billing-plan-badge')) {
      $('billing-plan-badge').textContent = data.isAdmin ? 'Администратор' : data.active?.planName || 'Бесплатный';
      $('billing-plan-badge').dataset.state = data.isAdmin || data.active ? 'active' : 'free';
    }
    status.textContent = data.isAdmin ? 'Доступ администратора'
      : data.active ? data.active.planName + ' · до ' + date(data.active.expiresAt) + ' по времени Казахстана'
      : data.message || (data.annualReady ? 'Бесплатный план. Для sAI можно выбрать тариф на 30 дней или на год.' : 'Бесплатный план. Для sAI можно подключить тариф на 30 дней.');
    $('billing-usage').hidden = !data.active;
    if (data.active) {
      const remaining = data.active.remainingPercent;
      $('billing-progress').value = remaining;
      $('billing-remaining').textContent = data.active.exhausted ? 'Лимит исчерпан'
        : 'Осталось ' + (remaining === 0 ? 'менее 1' : remaining) + '% лимита';
    }
    $('billing-next').hidden = !data.scheduled.length;
    $('billing-next').textContent = data.scheduled.length ? 'Следующий лимит: ' + data.scheduled[0].planName + ' · ' + date(data.scheduled[0].startsAt) + (data.scheduled.length > 1 ? ' · следующих периодов: ' + data.scheduled.length : '') : '';
    const activePlan = data.active ? data.plans.find(item => item.id === data.active.planId) : null;
    const activeBenefits = (activePlan?.benefits || []).map(text => element('li', text));
    const modelItems = [...activeBenefits, ...data.models.map(model => element('li', model.label))];
    $('billing-models').hidden = !modelItems.length;
    $('billing-model-list').replaceChildren(...modelItems);
    orderingAvailable = Boolean(accountId) && data.ready === true && data.ordering === true;
    pendingOrders = data.orders.filter(order => order.status === 'pending' && !order.retired);
    transferCard = data.payment?.transferCard || '';
    transferState = 'ready';
    availablePlans = Array.isArray(data.plans) ? data.plans : [];
    const select = $('billing-plan');
    const selected = select.value || new URLSearchParams(location.search).get('plan');
    select.replaceChildren(...availablePlans.map(plan => {
      const option = element('option', plan.name + ' · ' + money(plan.priceKzt) + (plan.permanent ? ' · навсегда' : plan.months === 12 ? ' за год · лимит каждый месяц' : ' за ' + plan.days + ' дней'));
      option.value = plan.id;
      return option;
    }));
    if (availablePlans.some(plan => plan.id === selected)) select.value = selected;
    else if (selected?.endsWith('_yearly')) {
      const unavailable = element('option', 'Годовая покупка пока не подключена'); unavailable.value = selected; unavailable.disabled = true; select.prepend(unavailable); select.value = selected;
      status.textContent = 'Годовая покупка пока не подключена. Выберите тариф на 30 дней или вернитесь позже.';
    }
    renderSelectedPlanBenefits(availablePlans, select.value);
    renderTransfer();
    $('billing-orders').replaceChildren(...(data.orders.length
      ? data.orders.map(order => orderRow(order, data.payment, false)) : [element('p', 'Пока нет покупок.')]));
    $('billing-admin').hidden = !(data.isAdmin && data.ready);
    const management = document.querySelector('.billing-management');
    if (management && (data.isAdmin || data.orders.some(order => order.status === 'pending') || new URLSearchParams(location.search).has('plan'))) management.open = true;
    if (data.isAdmin && data.ready) {
      const queue = await request('?admin=1');
      if (version !== generation) return;
      $('billing-admin-orders').replaceChildren(...(queue.orders.length
        ? queue.orders.map(order => orderRow(order, data.payment, true)) : [element('p', 'Нет заявок на проверку.')]));
    }
  } catch (error) {
    if (version === generation) {
      status.textContent = error.message;
      status.dataset.state = 'error';
      orderingAvailable = false;
      transferState = 'error';
      renderTransfer();
      $('billing-usage').hidden = true;
      $('billing-next').hidden = true;
      $('billing-models').hidden = true;
      if ($('billing-retry')) $('billing-retry').hidden = false;
      if ($('billing-plan-badge')) { $('billing-plan-badge').textContent = 'Нет данных'; $('billing-plan-badge').dataset.state = 'error'; }
    }
  } finally {
    if (version === generation) {
      panel?.setAttribute('aria-busy', 'false');
      $('billing-refresh').disabled = false;
      if ($('billing-retry')) $('billing-retry').disabled = false;
    }
  }
}

document.addEventListener('satucard:authchange', event => {
  const next = event.detail?.user?.id || null;
  if (next === accountId) return;
  accountId = next;
  pendingCreate = null;
  orderingAvailable = false;
  transferState = 'loading';
  renderTransfer();
  status.textContent = 'Проверяем доступ…';
  if ($('billing-plan-badge')) { $('billing-plan-badge').textContent = 'Проверяем доступ'; delete $('billing-plan-badge').dataset.state; }
  for (const id of ['billing-admin', 'billing-create', 'billing-usage', 'billing-next', 'billing-models', 'billing-plan-benefits']) {
    const el = $(id);
    if (el) el.hidden = true;
  }
  for (const id of ['billing-orders', 'billing-admin-orders', 'billing-model-list', 'billing-plan-benefits']) {
    const el = $(id);
    if (el) el.replaceChildren();
  }
  refresh();
});

$('billing-support').append(link(SUPPORT.phone, SUPPORT.phoneHref),
  ...SUPPORT.emails.map(email => link(email, 'mailto:' + email)));
$('billing-plan').addEventListener('change', event => {
  renderSelectedPlanBenefits(availablePlans, event.target.value);
  renderTransfer();
});
$('billing-refresh').addEventListener('click', refresh);
$('billing-retry')?.addEventListener('click', refresh);
$('billing-create').addEventListener('submit', event => {
  event.preventDefault();
  const planId = $('billing-plan').value;
  if (busy || !orderingAvailable || pendingOrders.some(order => order.planId === planId) || !planId || !availablePlans.some(plan => plan.id === planId)) return;
  if (pendingCreate?.planId !== planId) pendingCreate = { action: 'create', planId, requestId: crypto.randomUUID() };
  update(pendingCreate, () => { pendingCreate = null; });
});
$('billing-copy-card').addEventListener('click', async () => {
  try {
    if ($('billing-requisites').hidden || !transferCard) return;
    await navigator.clipboard.writeText(transferCard.replace(/\s/g, ''));
    $('billing-copy-status').textContent = 'Номер карты скопирован.';
  } catch {
    $('billing-copy-status').textContent = 'Не удалось скопировать. Выделите номер карты и скопируйте вручную.';
  }
});
const requestedPlan = new URLSearchParams(location.search).get('plan');
const initialPlans = [...BILLING_PLANS, ...YEARLY_BILLING_PLANS.filter(plan => plan.id === requestedPlan)];
$('billing-plan').replaceChildren(...initialPlans.map(plan => {
  const option = element('option', plan.name + ' · ' + money(plan.priceKzt));
  option.value = plan.id;
  return option;
}));
if (initialPlans.some(plan => plan.id === requestedPlan)) $('billing-plan').value = requestedPlan;
renderTransfer();
const initialSession = await window.SATUCARD_AUTH?.getSession();
if (accountId === undefined) {
  accountId = initialSession?.user?.id || null;
  refresh();
}
