// IEVIETO ŠEIT SAVU GOOGLE APPS SCRIPT WEB APP SAITI (beidzas ar /exec)
const API_URL = 'https://script.google.com/macros/s/AKfycbw4fV6Zmhop4eVZEkPBuYdTtG9mr17yoA6BjRqFxAypstctgS_oAPfx71qPkj3NT7_t/exec';

const TAB_CONFIG = {
  // 0. tabs: galvenais skats — Prombūtne (iepriekš 1. tabs)
  0: { spreadsheetId: '16hoIgZSWfIR2FkdG-2_mIZCEoDcT22ulvKEe4OB5BAI', sheetIndex: 0, mode: 'vacation' },
  // 1. tabs: Office / pašreizējā tabula (pēdējā lapa)
  1: { spreadsheetId: null, sheetIndex: -1, mode: 'office' },
  // 2. tabs: Naudas plūsma / Budžets
  2: { spreadsheetId: '1SiE2BNBcWSqRGsuW3ossesLbIWMETK0CT2AEnm12gnk', sheetIndex: 0, mode: 'budget' }
};

const TABS = [
  { id: 0, label: 'Prombūtne', icon: 'supervisor_account' },
  { id: 1, label: 'Biroja preces', icon: 'inventory_2' },
  { id: 2, label: 'Budžets', icon: 'account_balance_wallet' }
];

const STORAGE_KEY = 'sd_tabs_cache_v1';

let currentTab = 0;
let productsCache = [];
let vacationItemsCache = [];
const tabDataCache = {};

let officeSubView = 'products'; // 'products' vai 'parishes'
const openParishesSet = new Set();
const issuedStateCache = {};

window.onload = function () {
  loadFromLocalStorage();
  renderBottomNav();

  if (tabDataCache[0]) {
    renderTabData(0, tabDataCache[0]);
    prefetchAllTabs(true);
  } else {
    switchTab(0);
    prefetchAllTabs(true);
  }
};

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    Object.keys(parsed).forEach(k => {
      tabDataCache[Number(k)] = parsed[k];
    });
  } catch (e) { }
}

function saveToLocalStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tabDataCache));
  } catch (e) { }
}

async function prefetchAllTabs(silent = false) {
  try {
    const res = await fetch(`${API_URL}?action=getAllData`, { redirect: 'follow' });
    if (!res.ok) return;
    const allData = await res.json();
    [0, 1, 2].forEach(idx => {
      if (allData[idx]) tabDataCache[idx] = allData[idx];
    });
    saveToLocalStorage();
    if (tabDataCache[currentTab]) {
      renderTabData(currentTab, tabDataCache[currentTab]);
    }
  } catch (e) {
    if (!silent) console.warn('Prefetch error:', e);
  }
}

function renderBottomNav() {
  const nav = document.getElementById('bottomNav');
  nav.innerHTML = '';

  TABS.forEach(t => {
    const btn = document.createElement('button');
    btn.className = 'nav-btn' + (t.id === currentTab ? ' active' : '');
    btn.dataset.tab = t.id;
    btn.onclick = () => switchTab(t.id);
    btn.innerHTML = `
      <span class="material-icons">${t.icon}</span>
      <span>${t.label}</span>
    `;
    nav.appendChild(btn);
  });
}

async function refreshCurrentTab() {
  const btn = document.getElementById('refreshBtn');
  if (btn) btn.classList.add('spinning');

  delete tabDataCache[currentTab];
  saveToLocalStorage();

  document.getElementById('content').style.display = 'none';
  const loader = document.getElementById('loader');
  loader.style.display = 'block';
  loader.innerText = 'Atsvaidzina datus...';

  try {
    let res = await fetch(`${API_URL}?action=clearCache&tab=${currentTab}`, { redirect: 'follow' });
    if (!res.ok) {
      res = await fetch(`${API_URL}?action=getData&tab=${currentTab}`, { redirect: 'follow' });
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    tabDataCache[currentTab] = data;
    saveToLocalStorage();
    renderTabData(currentTab, data);
  } catch (err) {
    loader.innerText = 'Neizdevās atsvaidzināt datus: ' + err.message;
  } finally {
    if (btn) btn.classList.remove('spinning');
  }
}

async function switchTab(tabIndex, forceRefresh = false) {
  currentTab = tabIndex;
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.tab) === tabIndex);
  });

  if (!forceRefresh && tabDataCache[tabIndex]) {
    document.getElementById('loader').style.display = 'none';
    renderTabData(tabIndex, tabDataCache[tabIndex]);
    return;
  }

  document.getElementById('content').style.display = 'none';
  const loader = document.getElementById('loader');
  loader.style.display = 'block';
  loader.innerText = 'Nolasa datus...';

  try {
    const res = await fetch(`${API_URL}?action=getData&tab=${tabIndex}`, { redirect: 'follow' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    tabDataCache[tabIndex] = data;
    saveToLocalStorage();
    renderTabData(tabIndex, data);
  } catch (err) {
    loader.innerText = 'Neizdevās nolasīt datus: ' + err.message;
  }
}

function renderTabData(tabIndex, data) {
  document.getElementById('loader').style.display = 'none';
  document.getElementById('content').style.display = 'block';

  const mode = TAB_CONFIG[tabIndex]?.mode || data.mode || 'generic';
  const fallbackTitle =
    mode === 'vacation' ? 'Prombūtne' :
      mode === 'office' ? 'Biroja preces' :
        mode === 'budget' ? 'Naudas plūsma 2026' : 'Tabula';

  document.getElementById('sheetTitle').innerText = data.title || fallbackTitle;
  document.getElementById('sheetSub').innerText = data.sheetName ? 'Lapas: ' + data.sheetName : '';

  if (mode === 'vacation') {
    renderVacationMode(data);
  } else if (mode === 'office') {
    renderOfficeMode(data);
  } else if (mode === 'budget') {
    renderBudgetMode(data);
  } else {
    renderGenericMode(tabIndex, data);
  }
}

function setOfficeSubView(view) {
  officeSubView = view;
  const cached = tabDataCache[currentTab];
  if (cached) {
    renderTabData(currentTab, cached);
  } else {
    switchTab(currentTab, false);
  }
}

function toggleParishAccordion(parishName, headerEl, bodyEl, arrowEl) {
  const isNowOpen = !openParishesSet.has(parishName);
  if (isNowOpen) {
    openParishesSet.add(parishName);
  } else {
    openParishesSet.delete(parishName);
  }

  if (bodyEl && arrowEl) {
    bodyEl.style.display = isNowOpen ? 'block' : 'none';
    arrowEl.style.transform = isNowOpen ? 'rotate(180deg)' : 'rotate(0deg)';
    if (headerEl) headerEl.classList.toggle('is-open', isNowOpen);
    return;
  }

  const cached = tabDataCache[currentTab];
  if (cached) {
    renderTabData(currentTab, cached);
  }
}

function buildParishListFromProducts(products) {
  const map = new Map();

  (products || []).forEach((prod, pIdx) => {
    const breakdown = Array.isArray(prod.breakdown) ? prod.breakdown : [];
    breakdown.forEach((b, bIdx) => {
      const parishName = String(b.parish || '').trim();
      if (!parishName) return;

      if (!map.has(parishName)) {
        map.set(parishName, {
          parish: parishName,
          items: []
        });
      }

      const itemKey = `${parishName}__${prod.name}`;
      const isIssued = Object.prototype.hasOwnProperty.call(issuedStateCache, itemKey)
        ? issuedStateCache[itemKey]
        : Boolean(b.isIssued);

      map.get(parishName).items.push({
        key: itemKey,
        id: `${itemKey}__${pIdx}__${bIdx}`,
        parish: parishName,
        productName: prod.name,
        qty: b.qty,
        rowIndex: b.rowIndex || null,
        colIndex: b.colIndex || prod.colIndex || null,
        isIssued
      });
    });
  });

  return Array.from(map.values());
}

async function handleParishIssueCheck(checkbox, parishName, productName, rowIndex, colIndex) {
  const checked = checkbox.checked;
  const itemKey = `${parishName}__${productName}`;
  issuedStateCache[itemKey] = checked;

  const row = checkbox.closest('.parish-item-row');
  if (row) {
    row.classList.toggle('checked', checked);
  }

  const cached = tabDataCache[currentTab];
  if (cached && Array.isArray(cached.products)) {
    cached.products.forEach(prod => {
      if (prod.name === productName && Array.isArray(prod.breakdown)) {
        prod.breakdown.forEach(b => {
          if (String(b.parish || '').trim() === parishName) {
            b.isIssued = checked;
          }
        });
      }
    });
    saveToLocalStorage();
  }

  const params = new URLSearchParams({
    action: 'toggleIssued',
    tab: String(currentTab),
    parish: parishName,
    product: productName,
    checked: String(checked)
  });

  if (rowIndex) params.set('row', String(rowIndex));
  if (colIndex) params.set('col', String(colIndex));

  try {
    await fetch(`${API_URL}?${params.toString()}`, { redirect: 'follow' });
  } catch (e) {
    console.warn('Neizdevās saglabāt izsniegšanas atzīmi:', e);
  }
}

function renderOfficeMode(data) {
  productsCache = data.products || [];
  vacationItemsCache = [];

  const prodContainer = document.getElementById('list1');
  const parishContainer = document.getElementById('list2');
  prodContainer.innerHTML = '';
  parishContainer.innerHTML = '';

  const switchBar = document.createElement('div');
  switchBar.className = 'subview-switch';

  const btnProducts = document.createElement('button');
  btnProducts.type = 'button';
  btnProducts.className = 'subview-btn' + (officeSubView === 'products' ? ' active' : '');
  btnProducts.textContent = 'Pēc precēm';
  btnProducts.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOfficeSubView('products');
  });

  const btnParishes = document.createElement('button');
  btnParishes.type = 'button';
  btnParishes.className = 'subview-btn' + (officeSubView === 'parishes' ? ' active' : '');
  btnParishes.textContent = 'Pēc pagastiem';
  btnParishes.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOfficeSubView('parishes');
  });

  switchBar.appendChild(btnProducts);
  switchBar.appendChild(btnParishes);

  if (officeSubView === 'parishes') {
    document.getElementById('section1Label').style.display = 'block';
    document.getElementById('section1Label').innerText = 'Preču pieprasījums';
    document.getElementById('section2Label').style.display = 'none';

    prodContainer.appendChild(switchBar);

    const parishes = buildParishListFromProducts(productsCache);
    if (parishes.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Nav pieteiktu preču pa pagastiem.';
      prodContainer.appendChild(empty);
      return;
    }

    parishes.forEach(pGroup => {
      const isOpen = openParishesSet.has(pGroup.parish);

      const wrap = document.createElement('div');
      wrap.className = 'card parish-accordion-card';

      const header = document.createElement('div');
      header.className = 'parish-accordion-header' + (isOpen ? ' is-open' : '');

      const titleSpan = document.createElement('span');
      titleSpan.className = 'card-title';
      titleSpan.textContent = pGroup.parish;

      const arrowSpan = document.createElement('span');
      arrowSpan.className = 'material-icons parish-accordion-arrow';
      arrowSpan.textContent = 'expand_more';
      arrowSpan.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';

      header.appendChild(titleSpan);
      header.appendChild(arrowSpan);

      const listDiv = document.createElement('div');
      listDiv.className = 'parish-accordion-body';
      listDiv.style.display = isOpen ? 'block' : 'none';

      header.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleParishAccordion(pGroup.parish, header, listDiv, arrowSpan);
      });

      pGroup.items.forEach(item => {
        const itemRow = document.createElement('div');
        itemRow.className = 'parish-item-row' + (item.isIssued ? ' checked' : '');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = item.isIssued;
        cb.addEventListener('click', (e) => e.stopPropagation());
        cb.addEventListener('change', () => handleParishIssueCheck(
          cb,
          item.parish,
          item.productName,
          item.rowIndex,
          item.colIndex
        ));

        const labelSpan = document.createElement('span');
        labelSpan.className = 'parish-item-name';
        labelSpan.textContent = item.productName;

        const qtySpan = document.createElement('strong');
        qtySpan.className = 'parish-item-qty';
        qtySpan.textContent = String(item.qty);

        itemRow.appendChild(labelSpan);
        itemRow.appendChild(qtySpan);
        itemRow.appendChild(cb);
        listDiv.appendChild(itemRow);
      });

      wrap.appendChild(header);
      wrap.appendChild(listDiv);
      prodContainer.appendChild(wrap);
    });

    return;
  }

  // Noklusētais skats: Pēc precēm
  document.getElementById('section1Label').style.display = 'block';
  document.getElementById('section1Label').innerText = 'Kopējās preces (pasūtījumam)';
  document.getElementById('section2Label').style.display = 'block';
  document.getElementById('section2Label').innerText = 'Individuālie pieprasījumi (Piezīmes)';

  prodContainer.appendChild(switchBar);

  productsCache.forEach((p, idx) => {
    const card = document.createElement('div');
    card.className = 'card card-clickable' + (p.isChecked ? ' checked' : '');
    card.onclick = () => openBreakdown(idx);

    card.innerHTML = `
      <div class="qty-circle"><span class="qty-value">${p.total}</span></div>
      <div class="card-info">
        <span class="card-title">${escapeHtml(p.name)}</span>
      </div>
      <input type="checkbox" ${p.isChecked ? 'checked' : ''}
        onclick="event.stopPropagation()"
        onchange="handleCheck(this, ${p.checkedRow}, ${p.colIndex}, 'toggleProduct')">
    `;
    prodContainer.appendChild(card);
  });

  (data.specialRequests || []).forEach(req => {
    const card = document.createElement('div');
    card.className = 'card card-parish' + (req.isChecked ? ' checked' : '');
    card.innerHTML = `
      <div class="card-info">
        <span class="card-title">${escapeHtml(req.parish)}</span>
        <span class="card-sub">${escapeHtml(req.note)}</span>
      </div>
      <input type="checkbox" ${req.isChecked ? 'checked' : ''}
        onchange="handleCheck(this, ${req.rowIndex}, ${req.statusCol}, 'toggleNote')">
    `;
    parishContainer.appendChild(card);
  });
}

function renderVacationMode(data) {
  productsCache = [];

  const s1 = document.getElementById('section1Label');
  const s2 = document.getElementById('section2Label');
  if (s1) {
    s1.innerText = '';
    s1.style.display = 'none';
  }
  if (s2) {
    s2.innerText = '';
    s2.style.display = 'none';
  }

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const currentYear = today.getFullYear();

  const groupedMap = new Map();

  rawItems.forEach((entry, idx) => {
    if (!entry || entry.isComment === true || isRedColor(entry.color || entry.fontColor)) {
      return;
    }

    const rawName = String(entry.name || entry.employee || entry.person || '').trim();
    if (!rawName || isCommentText(rawName)) return;

    const rawPeriod = String(entry.period || entry.dates || entry.range || '').trim();
    if (isCommentText(rawPeriod)) return;

    const startDate =
      parseFlexibleDate(entry.startDate || entry.start || entry.from) ||
      parsePeriodStart(rawPeriod);
    const endDate =
      parseFlexibleDate(entry.endDate || entry.end || entry.to) ||
      parsePeriodEnd(rawPeriod) ||
      startDate;

    const formattedLabel =
      startDate && endDate
        ? formatPeriodRange(startDate, endDate, currentYear)
        : rawPeriod;

    const isExplicitActive =
      entry.isActiveToday === true ||
      entry.isToday === true ||
      entry.active === true ||
      Boolean(entry.currentPeriod);

    const matchesToday =
      startDate && endDate
        ? (startDate <= today && today <= endDate)
        : false;

    const isActive = isExplicitActive || matchesToday || (!startDate && Boolean(rawPeriod));

    if (!groupedMap.has(rawName)) {
      groupedMap.set(rawName, {
        name: rawName,
        currentPeriod: entry.currentPeriod || (isActive ? formattedLabel : ''),
        nextPeriod: entry.nextPeriod || '',
        isActiveToday: isActive,
        details: entry.details || entry.note || '',
        periods: [],
        sourceIndex: idx
      });
    }

    const person = groupedMap.get(rawName);
    if (isActive) person.isActiveToday = true;
    if (entry.currentPeriod && !person.currentPeriod) person.currentPeriod = entry.currentPeriod;
    if (entry.nextPeriod && !person.nextPeriod) person.nextPeriod = entry.nextPeriod;
    if (entry.details && !person.details) person.details = entry.details;

    if (startDate || formattedLabel) {
      person.periods.push({
        label: formattedLabel,
        startDate,
        endDate,
        isExplicitActive: isActive
      });
    }
  });

  const activePeople = [];

  groupedMap.forEach(person => {
    const datedPeriods = person.periods
      .filter(p => p.startDate)
      .sort((a, b) => a.startDate - b.startDate);

    let activeText = person.currentPeriod;
    let nextText = person.nextPeriod;

    if (datedPeriods.length > 0) {
      const activeIdx = datedPeriods.findIndex(p => {
        const end = p.endDate || p.startDate;
        return p.startDate <= today && today <= end;
      });

      if (activeIdx !== -1) {
        if (!activeText) activeText = datedPeriods[activeIdx].label;
        if (!nextText) {
          const upcoming = datedPeriods.slice(activeIdx + 1).find(p => p.startDate > today);
          if (upcoming) nextText = upcoming.label;
        }
      } else if (person.isActiveToday) {
        const fallbackPeriod = datedPeriods[datedPeriods.length - 1];
        if (!activeText) activeText = fallbackPeriod.label;
      }
    } else if (person.isActiveToday && !activeText) {
      const undatable = person.periods.find(p => p.label);
      if (undatable) activeText = undatable.label;
    }

    if (person.isActiveToday || activeText) {
      activePeople.push({
        name: person.name,
        currentPeriod: activeText,
        nextPeriod: nextText,
        details: person.details
      });
    }
  });

  vacationItemsCache = activePeople;

  const count = typeof data.totalOnLeave === 'number'
    ? data.totalOnLeave
    : activePeople.length;
  const dateLabel = data.dateLabel || formatLvDate(today);

  // 1. sekcija: Šodien atvaļinājumā
  const container1 = document.getElementById('list1');
  container1.innerHTML = `
    <div class="vacation-section-header">
      <div class="vacation-section-title">ŠODIEN ATVAĻINĀJUMĀ (${escapeHtml(dateLabel)})</div>
      <div class="vacation-count-badge">${count}</div>
    </div>
  `;

  if (activePeople.length === 0) {
    container1.innerHTML += '<div class="empty-state">Šodien neviens darbinieks nav atvaļinājumā.</div>';
  } else {
    const card = document.createElement('div');
    card.className = 'vacation-group-card';

    activePeople.forEach((person, idx) => {
      const row = document.createElement('div');
      row.className = 'vacation-row';
      row.onclick = () => openVacationSheet(idx);

      const nextHtml = person.nextPeriod
        ? `<span class="vacation-period-next">${escapeHtml(person.nextPeriod)}</span>`
        : '';

      row.innerHTML = `
        <span class="vacation-person-name">${escapeHtml(person.name)}</span>
        <div class="vacation-periods">
          <span class="vacation-period-current">${escapeHtml(person.currentPeriod)}</span>
          ${nextHtml}
        </div>
      `;

      card.appendChild(row);
    });

    container1.appendChild(card);
  }

  // 2. sekcija: Slimības lapa
  const sickItems = Array.isArray(data.sickLeaveItems) ? data.sickLeaveItems : [];
  const sickCount = typeof data.totalSickLeave === 'number'
    ? data.totalSickLeave
    : sickItems.length;

  const container2 = document.getElementById('list2');
  container2.innerHTML = `
    <div class="vacation-section-header">
      <div class="vacation-section-title">SLIMĪBAS LAPA</div>
      <div class="vacation-count-badge">${sickCount}</div>
    </div>
  `;

  if (sickItems.length === 0) {
    container2.innerHTML += '<div class="empty-state">Šobrīd nav nevienas aktīvas slimības lapas.</div>';
  } else {
    const sickCard = document.createElement('div');
    sickCard.className = 'vacation-group-card';

    sickItems.forEach(person => {
      const row = document.createElement('div');
      row.className = 'vacation-row';
      row.innerHTML = `
        <span class="vacation-person-name">${escapeHtml(person.name)}</span>
        <div class="vacation-periods">
          <span class="vacation-period-current">${escapeHtml(person.period || '')}</span>
        </div>
      `;
      sickCard.appendChild(row);
    });

    container2.appendChild(sickCard);
  }
}

function formatPeriodRange(startDate, endDate, currentYear) {
  const sDay = String(startDate.getDate()).padStart(2, '0');
  const sMonth = String(startDate.getMonth() + 1).padStart(2, '0');
  const sYear = startDate.getFullYear();

  const eDay = String(endDate.getDate()).padStart(2, '0');
  const eMonth = String(endDate.getMonth() + 1).padStart(2, '0');
  const eYear = endDate.getFullYear();

  if (sYear === currentYear && eYear === currentYear) {
    return `${sDay}.${sMonth} - ${eDay}.${eMonth}`;
  }

  return `${sDay}.${sMonth}.${sYear} - ${eDay}.${eMonth}.${eYear}`;
}

function isCommentText(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return false;
  return (
    t.startsWith('kļūda') ||
    t.startsWith('kluda') ||
    t.startsWith('jo ') ||
    t.includes('svētku d') ||
    t.includes('pietrūkst')
  );
}

function isRedColor(color) {
  if (!color) return false;
  const c = String(color).trim().toLowerCase();
  return (
    c === '#ff0000' ||
    c === '#f00' ||
    c === '#d32f2f' ||
    c === '#df1212' ||
    c === 'red' ||
    c.startsWith('rgb(255, 0') ||
    c.startsWith('rgb(211, 47') ||
    c.startsWith('rgb(223, 18')
  );
}

function parseFlexibleDate(input) {
  if (!input) return null;
  if (input instanceof Date && !isNaN(input)) {
    return new Date(input.getFullYear(), input.getMonth(), input.getDate());
  }
  const str = String(input).trim();

  const lvMatch = str.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (lvMatch) {
    const d = new Date(Number(lvMatch[3]), Number(lvMatch[2]) - 1, Number(lvMatch[1]));
    return isNaN(d) ? null : d;
  }

  const isoMatch = str.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const d = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return isNaN(d) ? null : d;
  }

  return null;
}

function parsePeriodStart(periodStr) {
  if (!periodStr) return null;
  const parts = String(periodStr).split(/\s*[-–—]\s*/);
  return parseFlexibleDate(parts[0]);
}

function parsePeriodEnd(periodStr) {
  if (!periodStr) return null;
  const parts = String(periodStr).split(/\s*[-–—]\s*/);
  if (parts.length < 2) return null;
  return parseFlexibleDate(parts[parts.length - 1]);
}

function formatLvDate(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderBudgetMode(data) {
  productsCache = [];
  vacationItemsCache = [];

  const totalBudget = Number(data.summary?.budget ?? data.totalBudget) || 0;
  const totalSpent = Number(data.summary?.spent ?? data.totalSpent) || 0;
  const isOverspent = Boolean(data.isOverspent || (totalBudget > 0 && totalSpent > totalBudget));
  const displayAmount = isOverspent ? Math.max(0, totalSpent - totalBudget) : totalSpent;
  const monthlyTotals = Array.isArray(data.monthlyTotals) ? data.monthlyTotals : new Array(12).fill(0);
  const categories = Array.isArray(data.categories) ? data.categories : [];

  document.getElementById('section1Label').style.display = 'block';
  document.getElementById('section1Label').innerText = 'Budžeta izpilde pa mēnešiem';
  document.getElementById('section2Label').style.display = 'block';
  document.getElementById('section2Label').innerText = 'Tēriņu sadaļas';

  const container1 = document.getElementById('list1');
  container1.innerHTML = `
    <div class="budget-gauge-card">
      <div class="gauge-wrap">
        ${buildMonthlyGaugeSvg(totalBudget, totalSpent, monthlyTotals, isOverspent)}
        <div class="gauge-center-text">
          <div class="gauge-label">budžets</div>
          <div class="gauge-annual">${formatEur(totalBudget)}<span class="gauge-currency-sm">EUR</span></div>
          <div class="gauge-status ${isOverspent ? 'overspent' : ''}">${isOverspent ? 'PĀRTĒRĒTS' : 'Iztērēts'}</div>
          <div class="gauge-amount ${isOverspent ? 'overspent' : ''}">${formatEur(displayAmount)}</div>
        </div>
      </div>
    </div>
  `;

  const container2 = document.getElementById('list2');
  container2.innerHTML = '';

  categories.forEach(cat => {
    const budget = Number(cat.budget) || 0;
    const spent = Number(cat.spent) || 0;
    const pct = budget > 0 ? Math.min(100, Math.max(0, (spent / budget) * 100)) : 0;
    const isDepleted = budget > 0 && spent >= budget;

    const card = document.createElement('div');
    card.className = 'budget-cat-card' + (isDepleted ? ' is-depleted' : '');
    card.innerHTML = `
      <div class="budget-cat-header">
        <span class="budget-cat-name">${escapeHtml(cat.name)}</span>
        <span class="budget-cat-values">${formatEur(spent)} / ${formatEur(budget)} EUR</span>
      </div>
      <div class="budget-line-track">
        <div class="budget-line-fill" style="width: ${pct.toFixed(1)}%;"></div>
      </div>
    `;
    container2.appendChild(card);
  });
}

function buildMonthlyGaugeSvg(totalBudget, totalSpent, monthlyTotals, isOverspent) {
  const cx = 170;
  const cy = 155;
  const r = 122;
  const strokeW = 34;

  function polarToCart(angleDeg, radius) {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy - radius * Math.sin(rad)
    };
  }

  function arcPath(startDeg, endDeg, radius) {
    const start = polarToCart(startDeg, radius);
    const end = polarToCart(endDeg, radius);
    const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
    const sweep = endDeg < startDeg ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  const ratio = isOverspent ? 1 : (totalBudget > 0 ? Math.min(1, Math.max(0, totalSpent / totalBudget)) : 0);
  const spentEndDeg = 180 - ratio * 180;

  const baseColor = isOverspent ? '#D32F2F' : '#E0E4E8';
  const spentColor = '#D32F2F';

  const monthSum = monthlyTotals.reduce((acc, v) => acc + (Number(v) || 0), 0);
  const ticks = [];
  let accDeg = 180;

  for (let m = 0; m < 12; m++) {
    const share = monthSum > 0 ? ((Number(monthlyTotals[m]) || 0) / monthSum) : (1 / 12);
    const nextDeg = accDeg - share * 180;

    if (m > 0) {
      const inner = polarToCart(accDeg, r - strokeW / 2);
      const outer = polarToCart(accDeg, r + strokeW / 2);
      ticks.push(`<line x1="${inner.x.toFixed(2)}" y1="${inner.y.toFixed(2)}" x2="${outer.x.toFixed(2)}" y2="${outer.y.toFixed(2)}" stroke="#FFFFFF" stroke-width="2" />`);
    }
    accDeg = nextDeg;
  }

  const baseArc = `<path d="${arcPath(180, 0, r)}" fill="none" stroke="${baseColor}" stroke-width="${strokeW}" stroke-linecap="butt" />`;
  const spentArc = ratio > 0
    ? `<path d="${arcPath(180, spentEndDeg, r)}" fill="none" stroke="${spentColor}" stroke-width="${strokeW}" stroke-linecap="butt" />`
    : '';

  return `
    <svg class="gauge-svg" viewBox="0 0 340 175" xmlns="http://www.w3.org/2000/svg">
      ${baseArc}
      ${spentArc}
      ${ticks.join('')}
    </svg>
  `;
}

function formatEur(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('lv-LV', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  });
}

function renderGenericMode(tabIndex, data) {
  productsCache = [];
  vacationItemsCache = [];

  document.getElementById('section1Label').style.display = 'block';
  document.getElementById('section1Label').innerText = 'Ieraksti no tabulas';
  document.getElementById('section2Label').style.display = 'none';
  document.getElementById('list2').innerHTML = '';

  const container = document.getElementById('list1');
  container.innerHTML = '';

  (data.items || []).forEach(item => {
    const card = document.createElement('div');
    card.className = 'card' + (item.isChecked ? ' checked' : '');
    const circleHtml = item.qty !== '' ? `<div class="qty-circle">${escapeHtml(item.qty)}</div>` : '';
    const noteHtml = item.note ? `<span class="card-sub">${escapeHtml(item.note)}</span>` : '';

    card.innerHTML = `
      ${circleHtml}
      <div class="card-info">
        <span class="card-title">${escapeHtml(item.name)}</span>
        ${noteHtml}
      </div>
      <input type="checkbox" ${item.isChecked ? 'checked' : ''}
        onchange="handleCheck(this, ${item.rowIndex}, ${item.checkCol}, 'toggleNote')">
    `;
    container.appendChild(card);
  });
}

function openBreakdown(productIdx) {
  const p = productsCache[productIdx];
  if (!p) return;

  document.getElementById('modalProductTitle').innerText = p.name;
  document.getElementById('modalTotalLabel').innerText = 'Kopā: ' + p.total;

  const listEl = document.getElementById('breakdownList');
  listEl.innerHTML = '';

  if (!p.breakdown || p.breakdown.length === 0) {
    listEl.innerHTML = '<div class="card-sub" style="padding: 12px 0;">Nevienam pagastam šī prece nav norādīta.</div>';
  } else {
    p.breakdown.forEach(item => {
      const row = document.createElement('div');
      row.className = 'breakdown-row';
      row.innerHTML = `
        <span>${escapeHtml(item.parish)}</span>
        <span class="breakdown-qty">${escapeHtml(item.qty)}</span>
      `;
      listEl.appendChild(row);
    });
  }

  document.getElementById('breakdownModal').classList.add('open');
}

function openVacationSheet(idx) {
  const person = vacationItemsCache[idx];
  if (!person) return;

  document.getElementById('modalProductTitle').innerText = person.name;
  document.getElementById('modalTotalLabel').innerText = person.period;

  const listEl = document.getElementById('breakdownList');
  listEl.innerHTML = `
    <div class="breakdown-row" style="border-bottom: none; padding-top: 12px;">
      <span>${escapeHtml(person.details || 'darbinieka atvalinājumu apraksts un izmantotās dienas')}</span>
    </div>
  `;

  document.getElementById('breakdownModal').classList.add('open');
}

function closeModal(event) {
  if (!event || event.target.id === 'breakdownModal') {
    document.getElementById('breakdownModal').classList.remove('open');
  }
}

async function handleCheck(checkbox, rowIndex, colIndex, action) {
  const card = checkbox.closest('.card');
  card.classList.toggle('checked', checkbox.checked);
  delete tabDataCache[currentTab];
  saveToLocalStorage();
  const url = `${API_URL}?action=${action}&tab=${currentTab}&row=${rowIndex}&col=${colIndex}&checked=${checkbox.checked}`;
  await fetch(url, { redirect: 'follow' });
}