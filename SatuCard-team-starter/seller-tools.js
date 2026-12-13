'use strict';

// The calculator is local. Only the final selling price or the confirmed features
// can cross the boundary into an editor project.
(() => {
  function calculate(sale, cost, delivery, commission, discount) {
    if (![sale,cost,delivery,commission,discount].every(n => Number.isFinite(n) && n >= 0) ||
        Math.max(sale,cost,delivery) > 999999999.99 || commission >= 100 || discount >= 100) return null;
    const price = Math.round(sale * (100 - discount)) / 100;
    if (price <= 0) return null;
    const fee = Math.round(price * commission) / 100;
    const profit = Math.round((price - cost - delivery - fee) * 100) / 100;
    const minimum = Math.ceil((cost + delivery) / (1 - commission / 100) - 1e-7);
    return { price, fee, profit, margin: profit / price * 100, minimum };
  }

  const niches = {
    beauty: ['Красота|Сұлулық', 'Объём|Көлемі', 'Тип кожи|Тері түрі', 'Состав|Құрамы'],
    shoes: ['Обувь|Аяқ киім', 'Размер|Өлшемі', 'Стелька|Ұлтарақ', 'Материал|Материалы'],
    clothing: ['Одежда|Киім', 'Размер|Өлшемі', 'Ткань|Матасы', 'Крой|Пішімі'],
    electronics: ['Электроника|Электроника', 'Модель|Моделі', 'Питание|Қуат көзі', 'Гарантия|Кепілдік'],
    home: ['Для дома|Үйге арналған', 'Габариты|Өлшемдері', 'Материал|Материалы', 'Цвет|Түсі'],
    accessory: ['Аксессуары|Аксессуарлар', 'Материал|Материалы', 'Цвет|Түсі', 'Размер|Өлшемі'],
    jewelry: ['Украшения|Әшекейлер', 'Металл|Металы', 'Вставка|Қондырмасы', 'Вес|Салмағы'],
    food: ['Продукты|Азық-түлік', 'Вес|Салмағы', 'Состав|Құрамы', 'Хранение|Сақтау'],
    flowers: ['Цветы|Гүлдер', 'Состав|Құрамы', 'Высота|Биіктігі', 'Упаковка|Қаптамасы']
  };
  const local = (text, kk) => text.split('|')[kk ? 1 : 0];
  const labelsFor = (niche, kk) => niches[niche].slice(1).map(field => local(field, kk));
  function formatFacts(niche, values, kk) {
    return labelsFor(niche, kk).map((name, index) => {
      const value = values[index]?.trim();
      return value ? name + ': ' + value : '';
    }).filter(Boolean);
  }
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = { calculate, formatFacts, niches };
    return;
  }
  const editor = window.SATUCARD_EDITOR;
  const shelf = document.getElementById('seller-actions');
  const dialog = document.getElementById('seller-tool');
  if (!editor || !shelf || !dialog) return;
  const kk = () => document.documentElement.lang === 'kk';
  const t = value => local(value, kk());
  const money = n => new Intl.NumberFormat(kk() ? 'kk-KZ' : 'ru-RU', { maximumFractionDigits: 2 }).format(n) + ' ₸';
  const element = (tag, text = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const input = (container, name, max) => {
    const label = element('label',name);
    const field = element('input');
    field.maxLength = max;
    field.autocomplete = 'off';
    label.append(field);
    container.append(label);
    return field;
  };
  const firstNiche = new URLSearchParams(location.search).get('niche');
  let category = Object.hasOwn(niches, firstNiche) ? firstNiche : '';
  const shortcuts = { sneaker:'shoes', jewelry:'jewelry', bag:'accessory', leather_wallet:'accessory' };
  const actions = shelf.querySelectorAll('button');
  const actionTitle = () => {
    actions[0].querySelector('span').textContent = category ? t(niches[category][0]) + ' · ' + t('поля|өрістер') : t('Поля по нише|Санат өрістері');
    actions[1].querySelector('span').textContent = t('Расчёт прибыли|Пайданы есептеу');
  };
  actionTitle();
  document.addEventListener('satucard:language-change', actionTitle);
  document.addEventListener('DOMContentLoaded', () => document.querySelector('.motion-palette')?.append(shelf), { once: true });
  shelf.hidden = false;

  function openTool(useProfit) {
    const revision = editor.revision;
    const { model, sampleKey } = editor.snapshot();
    const card = model.settings;
    const heading = element('h2', useProfit ? t('Прибыль с продажи|Сатудан түскен пайда') : t('Характеристики товара|Тауар сипаттамалары'));
    heading.id = 'seller-tool-title';
    const close = element('button','×');
    close.type = 'button';
    close.className = 'seller-close';
    close.setAttribute('aria-label',t('Закрыть|Жабу'));
    close.onclick = () => dialog.close();
    const intro = element('p', useProfit
      ? t('Расчёт за одну штуку. Расходы остаются в этом окне.|Бір дана үшін есеп. Шығындар тек осы терезеде қалады.')
      : t('Заполните нужные поля. Они заменят преимущества на карточке.|Қажетті өрістерді толтырыңыз. Олар карточкадағы артықшылықтарды алмастырады.'));
    const form = element('form');
    const fields = element('div');
    fields.className = 'seller-fields';
    const preview = element('div');
    preview.className = 'seller-preview';
    preview.setAttribute('aria-live','polite');
    const error = element('p');
    error.setAttribute('role','alert');
    const apply = element('button');
    apply.className = 'studio-primary-button';
    apply.type = 'submit';
    form.append(fields, preview, error, apply);
    dialog.replaceChildren(heading, close, intro, form);
    let commit;
    if (!useProfit) {
      const label = element('label', t('Категория|Санат'));
      const select = element('select');
      for (const [id,[name]] of Object.entries(niches)) select.add(new Option(t(name),id));
      select.value = category || shortcuts[sampleKey] || (Object.hasOwn(niches,card.category) ? card.category : 'home');
      label.append(select);
      fields.before(label);
      const drafts = new Map();
      function populate() {
        const id = select.value;
        const labels = labelsFor(id,kk());
        fields.replaceChildren();
        const controls = labels.map((name,i) => {
          const field = input(fields, name, 38 - name.length - 2);
          field.value = drafts.get(id)?.[i] ?? (card.features.find(text => text.startsWith(name + ': '))?.slice(name.length + 2) || '');
          return field;
        });
        function paint() {
          const values = controls.map(field => field.value);
          drafts.set(id,values);
          const facts = formatFacts(id, values, kk());
          apply.disabled = !facts.length;
          preview.replaceChildren(...(facts.length ? facts : [t('Здесь появится текст для карточки|Карточка мәтіні осында көрсетіледі')]).map(text => element('p',text)));
          commit = () => {
            editor.applyCopy({features:facts},revision,{fields:['features']});
            category = id;
            actionTitle();
          };
        }
        controls.forEach(field => field.addEventListener('input',paint));
        paint();
      }
      select.onchange = populate;
      populate();
      apply.textContent = t('Заменить преимущества|Артықшылықтарды ауыстыру');
    } else {
      fields.classList.add('seller-numbers');
      const controls = ['Цена, ₸|Бағасы, ₸','Себестоимость, ₸|Өзіндік құн, ₸','Прочие расходы, ₸|Басқа шығындар, ₸','Комиссия, %|Комиссия, %','Скидка, %|Жеңілдік, %'].map((name,i) => {
        const field = input(fields,t(name),15);
        field.inputMode = 'decimal';
        field.value = i === 0 ? (card.price ?? '') : '';
        field.placeholder = i < 2 ? t('Укажите сумму|Сома енгізіңіз') : '0';
        field.required = i < 2;
        return field;
      });
      const row = (label,value) => {
        const item = element('p',t(label));
        item.append(element('strong',value));
        preview.append(item);
      };
      function paint() {
        const args = controls.map((field,i) => {
          const value = field.value.trim().replace(/[ \u00a0\u202f]/g,'').replace(',','.');
          return !value && i >= 2 ? 0 : /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : NaN;
        });
        const result = calculate(...args);
        apply.disabled = !result;
        preview.replaceChildren();
        if (!result) {
          preview.textContent = controls.slice(0,2).some(el=>!el.value.trim())
            ? t('Укажите цену и себестоимость.|Бағасы мен өзіндік құнын енгізіңіз.')
            : t('Проверьте суммы и проценты. Цена должна быть выше нуля, проценты от 0 до 99,99.|Сомалар мен пайыздарды тексеріңіз. Баға нөлден жоғары, пайыз 0 мен 99,99 аралығында болуы керек.');
          return;
        }
        row('Цена продажи|Сату бағасы', money(result.price));
        row('Комиссия|Комиссия', money(result.fee));
        row('Без убытка от|Залалсыз баға',money(result.minimum));
        row('Прибыль|Пайда', money(result.profit) + ' · ' + result.margin.toFixed(1).replace('.',',') + '%');
        preview.lastChild.dataset.loss = String(result.profit < 0);
        commit = () => editor.applySellingPrice(result.price, args[4] ? args[0] : null, revision);
      }
      fields.addEventListener('input',paint);
      paint();
      apply.textContent = t('Обновить цену на карточке|Карточкадағы бағаны өзгерту');
    }
    form.onsubmit = event => {
      event.preventDefault();
      if (apply.disabled) return;
      try { commit(); dialog.close(); }
      catch { error.textContent = t('Карточка изменилась. Откройте окно заново.|Карточка өзгерді. Терезені қайта ашыңыз.'); }
    };
    dialog.showModal();
    fields.querySelector('input')?.focus({preventScroll:true});
  }
  actions[0].onclick = () => openTool(false);
  actions[1].onclick = () => openTool(true);
})();
