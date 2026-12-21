
import { createClient } from '@supabase/supabase-js';
import './style.scss';

// SUPABASE
const SUPABASE_URL = 'https://jlfriyqdzlohspohntdm.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2USgvMvoQqGxB9U-e9lGGA_0LhZgHsA';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const app = document.querySelector('#app');

let currentUser = null;
let currentRole = null;
let orders = [];
let activeFilter = 'all';
let searchValue = '';

const rejectionReasons = [
  'Ненормативна лексика',
  'Пісня російською мовою',
  'Недоречний зміст',
  'Інша причина'
];

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[char]);
}

// LOGIN
function renderLogin(error = '') {
  app.innerHTML = `
    <main class="login-page">
      <form class="login-card" id="loginForm">
        <div class="logo">✦</div>
        <p class="eyebrow">CHRISTMAS MUSIC</p>
        <h1>Адмін-панель</h1>
        <p class="muted">Увійдіть у свій адміністративний акаунт.</p>

        <label>Email</label>
        <input id="email" type="email" placeholder="admin@example.com" required>

        <label>Пароль</label>
        <input id="password" type="password" placeholder="Ваш пароль" required>

        ${error ? `<p class="error">${escapeHTML(error)}</p>` : ''}

        <button class="button button-primary" type="submit">Увійти</button>
      </form>
    </main>
  `;

  document.querySelector('#loginForm').addEventListener('submit', login);
}

async function login(event) {
  event.preventDefault();

  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  button.textContent = 'Входимо...';

  const { error } = await supabase.auth.signInWithPassword({
    email: document.querySelector('#email').value.trim(),
    password: document.querySelector('#password').value
  });

  if (error) {
    renderLogin('Неправильний email або пароль.');
    return;
  }

  await checkSession();
}

async function logout() {
  await supabase.auth.signOut();
  currentUser = null;
  currentRole = null;
  renderLogin();
}

// AUTHORIZATION
async function checkSession() {
  const { data: { session } } = await supabase.auth.getSession();

  if (!session) {
    renderLogin();
    return;
  }

  currentUser = session.user;

  const { data: role, error } = await supabase.rpc('admin_get_my_role');

  if (error || !role) {
    await supabase.auth.signOut();
    currentUser = null;
    renderLogin('У вас немає прав адміністратора.');
    return;
  }

  currentRole = role;
  renderDashboard();
}

// DASHBOARD
function renderDashboard() {
  app.innerHTML = `
    <div class="dashboard">
      <aside class="sidebar">
        <div class="brand">
          <span>✦</span>
          <div>
            <strong>Christmas Music</strong>
            <small>ADMIN PANEL</small>
          </div>
        </div>

        <nav class="navigation">
          <button class="nav-item active" data-page="orders">♫ Замовлення</button>
          <button class="nav-item" data-page="shift">✦ Закриття зміни</button>

          ${currentRole === 'owner'
            ? '<button class="nav-item" data-page="admins">♙ Адміністратори</button>'
            : ''}
        </nav>

        <div class="sidebar-bottom">
          <div class="user-info">
            <span class="user-avatar">✦</span>
            <div>
              <strong>${escapeHTML(currentUser.email)}</strong>
              <small>${currentRole === 'owner' ? 'Власник' : 'Адміністратор'}</small>
            </div>
          </div>
          <button class="logout-button" id="logoutButton">↪ Вийти</button>
        </div>
      </aside>

      <main class="main-content">
        <header class="topbar">
          <div>
            <p class="eyebrow">ПАНЕЛЬ КЕРУВАННЯ</p>
            <h1 id="pageTitle">Замовлення</h1>
          </div>
          <span class="online-status">● Система активна</span>
        </header>

        <section id="pageContent"></section>
      </main>
    </div>

    <div id="toastContainer"></div>
  `;

  document.querySelector('#logoutButton').addEventListener('click', logout);

  document.querySelectorAll('[data-page]').forEach(button => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-page]').forEach(item =>
        item.classList.remove('active')
      );

      button.classList.add('active');

      if (button.dataset.page === 'orders') {
        document.querySelector('#pageTitle').textContent = 'Замовлення';
        renderOrdersPage();
      } else if (button.dataset.page === 'admins') {
        document.querySelector('#pageTitle').textContent = 'Адміністратори';
        renderAdminsPage();
      } else if (button.dataset.page === 'shift') {
        document.querySelector('#pageTitle').textContent = 'Закриття зміни';
        renderShiftPage();
      }
    });
  });

  renderOrdersPage();
}

// ORDERS
async function loadOrders() {
  const { data, error } = await supabase.rpc('admin_get_orders');

  if (error) {
    console.error(error);
    showToast('Не вдалося завантажити замовлення', 'error');
    return;
  }

  orders = data || [];
  renderStats();
  renderOrders();
}

function renderOrdersPage() {
  document.querySelector('#pageContent').innerHTML = `
    <div class="stats-grid" id="stats"></div>

    <section class="orders-section">
      <div class="section-heading">
        <div>
          <h2>Список замовлень</h2>
          <p>Переглядай та обробляй заявки від відвідувачів.</p>
        </div>
        <button class="button button-secondary" id="refreshButton">↻ Оновити</button>
      </div>

      <div class="toolbar">
        <input type="search" id="searchInput"
          placeholder="Пошук за піснею, виконавцем або ім'ям...">

        <select id="statusFilter">
          <option value="all">Усі замовлення</option>
          <option value="pending">Очікують</option>
          <option value="approved">Схвалені</option>
          <option value="rejected">Відхилені</option>
        </select>
      </div>

      <div id="ordersList" class="orders-list">
        <div class="loading">Завантаження...</div>
      </div>
    </section>
  `;

  document.querySelector('#searchInput').value = searchValue;
  document.querySelector('#statusFilter').value = activeFilter;

  document.querySelector('#searchInput').addEventListener('input', event => {
    searchValue = event.target.value;
    renderOrders();
  });

  document.querySelector('#statusFilter').addEventListener('change', event => {
    activeFilter = event.target.value;
    renderOrders();
  });

  document.querySelector('#refreshButton').addEventListener('click', loadOrders);

  loadOrders();
}

function renderStats() {
  const pending = orders.filter(o => o.status === 'pending').length;
  const approved = orders.filter(o => o.status === 'approved').length;
  const rejected = orders.filter(o => o.status === 'rejected').length;

  const stats = document.querySelector('#stats');
  if (!stats) return;

  stats.innerHTML = `
    <article class="stat-card">
      <span>Усього замовлень</span>
      <strong>${orders.length}</strong>
      <small>Усі заявки</small>
    </article>
    <article class="stat-card pending-stat">
      <span>Очікують перевірки</span>
      <strong>${pending}</strong>
      <small>Потрібна дія</small>
    </article>
    <article class="stat-card approved-stat">
      <span>Схвалено</span>
      <strong>${approved}</strong>
      <small>Додано до черги</small>
    </article>
    <article class="stat-card rejected-stat">
      <span>Відхилено</span>
      <strong>${rejected}</strong>
      <small>Не пройшли перевірку</small>
    </article>
  `;
}

function renderOrders() {
  const list = document.querySelector('#ordersList');
  if (!list) return;

  const filtered = orders.filter(order => {
    const matchesStatus = activeFilter === 'all' || order.status === activeFilter;

    const searchable = [
      order.name,
      order.song,
      order.artist,
      order.dedication,
      order.message
    ].join(' ').toLowerCase();

    return matchesStatus && searchable.includes(searchValue.toLowerCase());
  });

  if (!filtered.length) {
    list.innerHTML = `
      <div class="empty-state">
        <span>♫</span>
        <h3>Замовлень не знайдено</h3>
        <p>Спробуй змінити фільтр або пошук.</p>
      </div>
    `;
    return;
  }

  list.innerHTML = filtered.map(order => {
    const labels = {
      pending: 'Очікує перевірки',
      approved: 'Схвалено',
      rejected: 'Відхилено'
    };

    return `
      <article class="order-card">
        <div class="order-top">
          <div>
            <span class="order-number">ЗАМОВЛЕННЯ №${escapeHTML(order.id)}</span>
            <span class="status status-${escapeHTML(order.status)}">
              ${labels[order.status] || 'Невідомо'}
            </span>
          </div>
          <time>${new Date(order.created_at).toLocaleString('uk-UA')}</time>
        </div>

        <div class="song-info">
          <span class="song-icon">♫</span>
          <div>
            <h3>${escapeHTML(order.song)}</h3>
            <p>${escapeHTML(order.artist || 'Виконавець не вказаний')}</p>
          </div>
        </div>

        <div class="order-details">
          <p><span>Ім'я:</span> ${escapeHTML(order.name)}</p>
          ${order.dedication ? `<p><span>Кому:</span> ${escapeHTML(order.dedication)}</p>` : ''}
          ${order.message ? `<p><span>Побажання:</span> ${escapeHTML(order.message)}</p>` : ''}
          ${order.rejection_reason ? `<p class="reason"><span>Причина:</span> ${escapeHTML(order.rejection_reason)}</p>` : ''}
        </div>

        ${order.status === 'pending' ? `
          <div class="order-actions">
            <button class="button button-approve" data-approve="${escapeHTML(order.id)}">✓ Схвалити</button>
            <button class="button button-reject" data-reject="${escapeHTML(order.id)}">✕ Відхилити</button>
          </div>
        ` : ''}
      </article>
    `;
  }).join('');

  list.querySelectorAll('[data-approve]').forEach(button => {
    button.addEventListener('click', () =>
      updateOrder(Number(button.dataset.approve), 'approved')
    );
  });

  list.querySelectorAll('[data-reject]').forEach(button => {
    button.addEventListener('click', () =>
      openRejectModal(Number(button.dataset.reject))
    );
  });
}

// UPDATE ORDER
async function updateOrder(id, status, reason = null) {
  if (!confirm(status === 'approved'
    ? 'Схвалити це замовлення?'
    : 'Відхилити це замовлення?')) return;

  const { error } = await supabase.rpc('admin_update_order', {
    p_order_id: id,
    p_status: status,
    p_reason: reason
  });

  if (error) {
    console.error(error);
    showToast(error.message, 'error');
    return;
  }

  showToast(status === 'approved' ? 'Пісню схвалено!' : 'Замовлення відхилено!');
  await loadOrders();
}

// REJECTION MODAL
function openRejectModal(id) {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';

  modal.innerHTML = `
    <form class="modal-card" id="rejectForm">
      <button type="button" class="modal-close" id="closeModal">×</button>
      <p class="eyebrow">ОБРОБКА ЗАМОВЛЕННЯ</p>
      <h2>Відхилити пісню</h2>
      <p class="muted">Вкажи причину, яку побачить автор замовлення.</p>

      <label>Причина відхилення</label>
      <select id="rejectReason">
        ${rejectionReasons.map(reason =>
          `<option value="${escapeHTML(reason)}">${escapeHTML(reason)}</option>`
        ).join('')}
      </select>

      <textarea id="customReason"
        placeholder="Напиши причину..."></textarea>

      <button class="button button-reject button-full" type="submit">
        Відхилити замовлення
      </button>
    </form>
  `;

  document.body.appendChild(modal);

  const select = modal.querySelector('#rejectReason');
  const textarea = modal.querySelector('#customReason');

  select.addEventListener('change', () => {
    textarea.style.display = select.value === 'Інша причина' ? 'block' : 'none';
  });

  modal.querySelector('#closeModal').addEventListener('click', () => modal.remove());

  modal.addEventListener('click', event => {
    if (event.target === modal) modal.remove();
  });

  modal.querySelector('#rejectForm').addEventListener('submit', async event => {
    event.preventDefault();

    let reason = select.value;

    if (reason === 'Інша причина') {
      reason = textarea.value.trim();

      if (!reason) {
        showToast('Вкажи причину відхилення', 'error');
        return;
      }
    }

    modal.remove();
    await updateOrder(id, 'rejected', reason);
  });
}

// ADMIN MANAGEMENT
async function renderAdminsPage() {
  if (currentRole !== 'owner') return;

  document.querySelector('#pageContent').innerHTML = `
    <section class="orders-section">
      <div class="section-heading">
        <div>
          <h2>Керування адміністраторами</h2>
          <p>Додавати та видаляти адміністраторів може тільки власник.</p>
        </div>
      </div>

      <form id="addAdminForm" class="admin-form">
        <div>
          <label>Email нового адміністратора</label>
          <input id="adminEmail" type="email"
            placeholder="admin@example.com" required>
        </div>
        <button class="button button-primary" type="submit">
          + Додати адміністратора
        </button>
      </form>

      <p class="form-note">
        Спочатку створи користувачу акаунт у Supabase Authentication → Users.
      </p>

      <div class="admin-list" id="adminList">
        <div class="loading">Завантаження...</div>
      </div>
    </section>
  `;

  document.querySelector('#addAdminForm').addEventListener('submit', addAdmin);
  await loadAdmins();
}

async function loadAdmins() {
  const list = document.querySelector('#adminList');
  if (!list) return;

  const { data, error } = await supabase.rpc('admin_list_users');

  if (error) {
    list.innerHTML = '<p class="error">Не вдалося завантажити адміністраторів.</p>';
    return;
  }

  list.innerHTML = (data || []).map(admin => `
    <article class="admin-item">
      <div>
        <strong>${admin.role === 'owner' ? 'Власник' : 'Адміністратор'}</strong>
        <small>${escapeHTML(admin.user_id)}</small>
      </div>

      ${admin.role === 'admin'
        ? `<button class="button button-reject"
            data-remove-admin="${escapeHTML(admin.user_id)}">Видалити</button>`
        : '<span class="owner-label">Головний власник</span>'}
    </article>
  `).join('');

  list.querySelectorAll('[data-remove-admin]').forEach(button => {
    button.addEventListener('click', () => removeAdmin(button.dataset.removeAdmin));
  });
}

async function addAdmin(event) {
  event.preventDefault();

  const email = document.querySelector('#adminEmail').value.trim();
  const button = event.currentTarget.querySelector('button');

  button.disabled = true;

  const { error } = await supabase.rpc('admin_add_user', {
    p_email: email
  });

  button.disabled = false;

  if (error) {
    showToast(error.message, 'error');
    return;
  }

  document.querySelector('#adminEmail').value = '';
  showToast('Адміністратора додано!');
  await loadAdmins();
}

async function removeAdmin(userId) {
  if (!confirm('Видалити цього адміністратора?')) return;

  const { error } = await supabase.rpc('admin_remove_user_by_id', {
    p_user_id: userId
  });

  if (error) {
    showToast(error.message, 'error');
    return;
  }

  showToast('Адміністратора видалено!');
  await loadAdmins();
}

// SHIFT CLOSING
function renderShiftPage() {
  document.querySelector('#pageContent').innerHTML = `
    <section class="shift-card">
      <div class="shift-icon">✦</div>

      <p class="eyebrow">ЗАВЕРШЕННЯ РОБОТИ</p>
      <h2>Закриття зміни</h2>

      <p class="shift-description">
        Завершуй роботу після закінчення заходу.
        Усі пісенні заявки, повідомлення та записи черги
        будуть очищені. Наступна зміна почнеться з першого номера.
      </p>

      <div class="shift-warning">
        <strong>Увага!</strong>
        <span>
          Цю дію неможливо скасувати. Облікові записи адміністраторів
          та історія закриття змін залишаться.
        </span>
      </div>

      <button class="button button-reject shift-close-button"
        id="openShiftModal">
        <span>🔒</span> Закрити зміну
      </button>
    </section>
  `;

  document.querySelector('#openShiftModal')
    .addEventListener('click', openShiftModal);
}

function openShiftModal() {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay shift-modal-overlay';

  modal.innerHTML = `
    <form class="modal-card shift-modal" id="shiftForm">
      <button type="button" class="modal-close" id="closeShiftModal">×</button>

      <div class="shift-modal-icon">🔐</div>

      <p class="eyebrow">ПІДТВЕРДЖЕННЯ ДІЇ</p>
      <h2>Точно закриваємо зміну?</h2>

      <p class="muted">
        Для продовження введи пароль закриття зміни
        та фразу підтвердження.
      </p>

      <label>Пароль закриття</label>
      <input
        id="shiftPassword"
        type="password"
        placeholder="Введи спеціальний пароль"
        autocomplete="off"
        required
      >

      <label>Підтвердження</label>
      <input
        id="shiftConfirmation"
        type="text"
        placeholder="Напиши ЗАКРИТИ ЗМІНУ"
        autocomplete="off"
        required
      >

      <p class="error" id="shiftError" hidden></p>

      <button class="button button-reject button-full"
        id="confirmShiftButton" type="submit">
        Закрити зміну остаточно
      </button>

      <button class="button button-secondary button-full"
        id="cancelShiftButton" type="button">
        Скасувати
      </button>
    </form>
  `;

  document.body.appendChild(modal);

  const close = () => modal.remove();

  modal.querySelector('#closeShiftModal').addEventListener('click', close);
  modal.querySelector('#cancelShiftButton').addEventListener('click', close);

  modal.addEventListener('click', event => {
    if (event.target === modal) close();
  });

  modal.querySelector('#shiftForm').addEventListener('submit', async event => {
    event.preventDefault();

    const password = modal.querySelector('#shiftPassword').value;
    const confirmation = modal.querySelector('#shiftConfirmation').value.trim();
    const errorElement = modal.querySelector('#shiftError');
    const button = modal.querySelector('#confirmShiftButton');

    if (confirmation !== 'ЗАКРИТИ ЗМІНУ') {
      errorElement.textContent = 'Введи точно: ЗАКРИТИ ЗМІНУ';
      errorElement.hidden = false;
      return;
    }

    if (!password) {
      errorElement.textContent = 'Введи пароль закриття зміни.';
      errorElement.hidden = false;
      return;
    }

    button.disabled = true;
    button.textContent = 'Закриваємо зміну...';
    errorElement.hidden = true;

    const { data, error } = await supabase.rpc('admin_close_shift', {
      p_password: password
    });

    if (error) {
      console.error(error);

      errorElement.textContent =
        error.message.includes('Неправильний пароль')
          ? 'Неправильний пароль. Спробуй ще раз.'
          : 'Не вдалося закрити зміну. Перевір налаштування або права доступу.';

      errorElement.hidden = false;
      button.disabled = false;
      button.textContent = 'Закрити зміну остаточно';
      return;
    }

    if (!data?.success) {
      errorElement.textContent = 'Не вдалося підтвердити закриття зміни.';
      errorElement.hidden = false;
      button.disabled = false;
      button.textContent = 'Закрити зміну остаточно';
      return;
    }

    close();

    orders = [];
    activeFilter = 'all';
    searchValue = '';

    document.querySelector('#pageContent').innerHTML = `
      <section class="shift-finished">
        <div class="finished-icon">✓</div>

        <p class="eyebrow">CHRISTMAS MUSIC</p>
        <h2>Зміну успішно закрито!</h2>

        <p class="finished-description">
          Усі пісенні дані очищені. Можна готуватися до наступної зміни.
        </p>

        <div class="finished-stats">
          <div>
            <strong>${Number(data.deleted_orders) || 0}</strong>
            <span>Видалено заявок</span>
          </div>
          <div>
            <strong>${Number(data.deleted_queue) || 0}</strong>
            <span>Видалено пісень із черги</span>
          </div>
        </div>

        <div class="finished-note">
          <span>✦</span>
          Нумерацію скинуто. Наступна зміна почнеться з №1.
        </div>

        <button class="button button-primary" id="backToOrders">
          Повернутися до замовлень
        </button>
      </section>
    `;

    document.querySelector('#backToOrders').addEventListener('click', () => {
      document.querySelectorAll('[data-page]').forEach(item =>
        item.classList.remove('active')
      );

      document.querySelector('[data-page="orders"]').classList.add('active');
      document.querySelector('#pageTitle').textContent = 'Замовлення';
      renderOrdersPage();
    });
  });
}

// NOTIFICATIONS
function showToast(message, type = 'success') {
  const container = document.querySelector('#toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;

  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// AUTH LISTENER
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' && !session) {
    currentUser = null;
    currentRole = null;
    renderLogin();
  }
});

// START
await checkSession();

// AUTO REFRESH
setInterval(() => {
  if (
    currentUser &&
    document.querySelector('#pageTitle')?.textContent === 'Замовлення'
  ) {
    loadOrders();
  }
}, 10000);
