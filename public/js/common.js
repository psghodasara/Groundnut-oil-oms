// API Fetch Wrapper
async function apiRequest(url, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Server returned invalid response (${response.status}). Check if node server.js is running.`);
  }
  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}

// Format ISO Date string to dd-mm-yyyy
function formatDateDDMMYYYY(dateInput) {
  if (!dateInput) return '-';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '-';
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

// Format ISO Date string to yyyy-mm-dd for HTML <input type="date">
function formatDateInput(dateInput) {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().split('T')[0];
}

// Format currency in Rs.
function formatINR(amount) {
  return '₹' + Number(amount || 0).toLocaleString('en-IN');
}

// Render dynamic non-blank address lines + Locality
function renderDynamicAddress(customer) {
  if (!customer) return '';
  const lines = [
    customer.addressLine1,
    customer.addressLine2,
    customer.addressLine3,
    customer.addressLine4,
  ].filter((line) => line && line.trim() !== '');

  const localityName = customer.locality ? customer.locality.name : '';
  if (localityName) lines.push(`<strong>${localityName}</strong>`);

  if (lines.length === 0) return '<p class="text-muted">No address recorded</p>';
  return `<div class="address-block">${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}

// ==========================================
// GLOBAL ACTIVE LOT WORKSPACE HELPERS
// ==========================================
function getStoredLotSelection() {
  return localStorage.getItem('oms_active_lot') || 'default';
}

function setStoredLotSelection(val) {
  localStorage.setItem('oms_active_lot', val);
}

// Resolves the active lot ID (number) or 'all' from fetched lots list
function resolveActiveLotId(lots) {
  if (!lots || lots.length === 0) return 'all';
  const stored = getStoredLotSelection();
  if (stored === 'all') return 'all';

  if (stored !== 'default') {
    const found = lots.find((l) => String(l.id) === String(stored));
    if (found) return found.id;
  }

  const defLot = lots.find((l) => l.isDefault) || lots[0];
  return defLot.id;
}

// Renders sticky Active Lot Bar right below .app-header and calls onLotChangeCallback(selectedLotIdOrAll)
function renderActiveLotBar(lots, onLotChangeCallback) {
  let bar = document.getElementById('globalLotBar');
  if (!bar) {
    const header = document.querySelector('.app-header');
    bar = document.createElement('div');
    bar.id = 'globalLotBar';
    bar.style.cssText =
      'background:#fffbeb; border-bottom:1px solid #fde68a; padding:8px 14px; display:flex; justify-content:space-between; align-items:center; gap:8px; position:sticky; top:52px; z-index:95;';
    header.insertAdjacentElement('afterend', bar);
  }

  const activeId = resolveActiveLotId(lots);
  const optionsHtml =
    lots
      .map(
        (l) =>
          `<option value="${l.id}" ${String(activeId) === String(l.id) ? 'selected' : ''}>
            ${l.isDefault ? '⭐ ' : ''}${l.lotCode} (Stock: ${l.remainingStock}/${l.totalQty})
          </option>`
      )
      .join('') +
    `<option value="all" ${activeId === 'all' ? 'selected' : ''}>📦 All Lots (Combined)</option>`;

  bar.innerHTML = `
    <span style="font-size:0.8rem; font-weight:700; color:#92400e; white-space:nowrap;">🛢️ Active Lot:</span>
    <select id="globalLotSelect" style="padding:5px 8px; font-size:0.84rem; font-weight:600; border-color:#f59e0b; background:#fff; max-width:240px;">
      ${optionsHtml}
    </select>
  `;

  document.getElementById('globalLotSelect').addEventListener('change', (e) => {
    const val = e.target.value;
    setStoredLotSelection(val);
    if (onLotChangeCallback) {
      onLotChangeCallback(val === 'all' ? 'all' : Number(val));
    }
  });

  return activeId;
}

// Render Bottom Navigation Bar across all pages
function renderBottomNav(activePage) {
  const navHtml = `
    <nav class="bottom-nav">
      <a href="index.html" class="nav-item ${activePage === 'dashboard' ? 'active' : ''}">
        <span class="nav-icon">🏠</span>
        <span>Orders</span>
      </a>
      <a href="add-order.html" class="nav-item ${activePage === 'add-order' ? 'active' : ''}">
        <span class="nav-icon">➕</span>
        <span>New Order</span>
      </a>
      <a href="delivery-planner.html" class="nav-item ${activePage === 'planner' ? 'active' : ''}">
        <span class="nav-icon">🚚</span>
        <span>Planner</span>
      </a>
      <a href="manage-lots.html" class="nav-item ${activePage === 'lots' ? 'active' : ''}">
        <span class="nav-icon">🛢️</span>
        <span>Lots</span>
      </a>
      <a href="manage-masters.html" class="nav-item ${activePage === 'masters' ? 'active' : ''}">
        <span class="nav-icon">👥</span>
        <span>Masters</span>
      </a>
    </nav>
  `;
  document.body.insertAdjacentHTML('beforeend', navHtml);
}