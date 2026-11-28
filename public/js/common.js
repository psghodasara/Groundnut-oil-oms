// API Fetch Wrapper
async function apiRequest(url, method = 'GET', body = null) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) options.body = JSON.stringify(body);

  const response = await fetch(url, options);
  const data = await response.json();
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

// Render Bottom Navigation Bar across all pages
function renderBottomNav(activePage) {
  const navHtml = `
    <nav class="bottom-nav">
      <a href="/index.html" class="nav-item ${activePage === 'dashboard' ? 'active' : ''}">
        <span class="nav-icon">🏠</span>
        <span>Orders</span>
      </a>
      <a href="/add-order.html" class="nav-item ${activePage === 'add-order' ? 'active' : ''}">
        <span class="nav-icon">➕</span>
        <span>New Order</span>
      </a>
      <a href="/delivery-planner.html" class="nav-item ${activePage === 'planner' ? 'active' : ''}">
        <span class="nav-icon">🚚</span>
        <span>Planner</span>
      </a>
      <a href="/manage-lots.html" class="nav-item ${activePage === 'lots' ? 'active' : ''}">
        <span class="nav-icon">🛢️</span>
        <span>Lots</span>
      </a>
      <a href="/manage-masters.html" class="nav-item ${activePage === 'masters' ? 'active' : ''}">
        <span class="nav-icon">👥</span>
        <span>Masters</span>
      </a>
    </nav>
  `;
  document.body.insertAdjacentHTML('beforeend', navHtml);
}