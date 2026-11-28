import {
  APPLICANT_BUCKET,
  clearSupabaseConfig,
  escapeHtml,
  formatDate,
  getInitials,
  getStatusMeta,
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
  sanitizeImageUrl,
  saveSupabaseConfig,
} from './supabase.js';
import {
  getVerifiedAdminSession,
  signInAdmin,
  signOutAdmin,
  subscribeAuthChanges,
} from './auth.js';

const adminState = {
  session: null,
  profile: null,
  applicants: [],
  storageFiles: [],
  inquiries: [],
  activeView: 'dashboard',
  searchQuery: '',
  filterStatus: 'all',
  realtimeChannel: null,
  pendingDeleteId: null,
  pendingDeleteImageUrl: null,
  editingApplicantId: null,
  editingExistingImageUrl: null,
};

const els = {
  authScreen: document.getElementById('auth-screen'),
  adminShell: document.getElementById('admin-shell'),
  loginForm: document.getElementById('admin-login-form'),
  loginEmail: document.getElementById('login-email'),
  loginPassword: document.getElementById('login-password'),
  loginBtn: document.getElementById('login-submit-btn'),
  loginAlert: document.getElementById('login-alert'),

  authConfigToggle: document.getElementById('auth-config-toggle'),
  authConfigBox: document.getElementById('auth-config-box'),
  authConfigForm: document.getElementById('auth-config-form'),
  authSupabaseUrl: document.getElementById('auth-supabase-url'),
  authSupabaseKey: document.getElementById('auth-supabase-key'),

  sidebar: document.getElementById('admin-sidebar'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  mobileSidebarBtn: document.getElementById('mobile-sidebar-btn'),
  sidebarNavBtns: document.querySelectorAll('[data-view-target]'),
  sidebarUserEmail: document.getElementById('sidebar-user-email'),
  topbarTitle: document.getElementById('topbar-title'),
  logoutBtns: document.querySelectorAll('[data-action="logout"]'),

  viewSections: document.querySelectorAll('[data-admin-view]'),

  statTotal: document.getElementById('stat-total'),
  statConfirmed: document.getElementById('stat-confirmed'),
  statPending: document.getElementById('stat-pending'),
  statRejected: document.getElementById('stat-rejected'),
  dashboardRecentBody: document.getElementById('dashboard-recent-body'),

  manageSearch: document.getElementById('manage-search'),
  manageFilterBtns: document.querySelectorAll('[data-manage-filter]'),
  manageTableBody: document.getElementById('manage-table-body'),

  statusFilterBtns: document.querySelectorAll('[data-status-view-filter]'),
  statusTableBody: document.getElementById('status-table-body'),

  addForm: document.getElementById('add-applicant-form'),
  addPhotoInput: document.getElementById('add-photo-input'),
  addPhotoPreview: document.getElementById('add-photo-preview'),
  addSubmitBtn: document.getElementById('add-submit-btn'),

  storageGrid: document.getElementById('storage-grid'),
  storageRefreshBtn: document.getElementById('storage-refresh-btn'),
  storageUploadForm: document.getElementById('storage-upload-form'),
  storageApplicantSelect: document.getElementById('storage-applicant-select'),
  storageFileInput: document.getElementById('storage-file-input'),

  settingsConfigForm: document.getElementById('settings-config-form'),
  settingsUrlInput: document.getElementById('settings-supabase-url'),
  settingsKeyInput: document.getElementById('settings-supabase-key'),
  settingsClearBtn: document.getElementById('settings-clear-config'),
  settingsAdminInfo: document.getElementById('settings-admin-info'),
  inquiriesBody: document.getElementById('inquiries-table-body'),

  editModal: document.getElementById('edit-modal'),
  editModalClose: document.getElementById('edit-modal-close'),
  editForm: document.getElementById('edit-applicant-form'),
  editPhotoInput: document.getElementById('edit-photo-input'),
  editPhotoPreview: document.getElementById('edit-photo-preview'),
  editRemovePhotoBtn: document.getElementById('edit-remove-photo-btn'),
  editSaveBtn: document.getElementById('edit-save-btn'),

  deleteModal: document.getElementById('delete-modal'),
  deleteModalClose: document.getElementById('delete-modal-close'),
  deleteCancelBtn: document.getElementById('delete-cancel-btn'),
  deleteConfirmBtn: document.getElementById('delete-confirm-btn'),
  deleteApplicantName: document.getElementById('delete-applicant-name'),

  toastStack: document.getElementById('toast-stack'),
};

/* ==========================================================================
   Bootstrapping & Auth Gate
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  bindAuthScreen();
  bindNavigation();
  bindManageControls();
  bindAddForm();
  bindEditModal();
  bindDeleteModal();
  bindStorageTools();
  bindSettingsTools();

  await bootstrapSession();
});

async function bootstrapSession() {
  const cfg = getSupabaseConfig();
  if (els.authSupabaseUrl) els.authSupabaseUrl.value = cfg.url;
  if (els.authSupabaseKey) els.authSupabaseKey.value = cfg.anonKey;
  if (els.settingsUrlInput) els.settingsUrlInput.value = cfg.url;
  if (els.settingsKeyInput) els.settingsKeyInput.value = cfg.anonKey;

  if (!isSupabaseConfigured()) {
    els.authConfigBox?.classList.remove('is-hidden');
    showAuthScreen();
    showLoginAlert(
      'Enter your Supabase Project URL and Anon / Publishable Key below to enable administrator sign-in.',
      'info'
    );
    return;
  }

  try {
    const verified = await getVerifiedAdminSession();
    if (verified) {
      enterDashboard(verified);
    } else {
      showAuthScreen();
    }
  } catch {
    showAuthScreen();
  }

  subscribeAuthChanges(async (event) => {
    if (event === 'SIGNED_OUT') {
      leaveDashboard();
    }
  });
}

function bindAuthScreen() {
  els.authConfigToggle?.addEventListener('click', () => {
    els.authConfigBox?.classList.toggle('is-hidden');
  });

  els.authConfigForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      saveSupabaseConfig(els.authSupabaseUrl?.value || '', els.authSupabaseKey?.value || '');
      showLoginAlert('Supabase connection saved. You can now sign in.', 'success');
      els.authConfigBox?.classList.add('is-hidden');
      await bootstrapSession();
    } catch (err) {
      showLoginAlert(err.message || 'Invalid Supabase configuration.', 'error');
    }
  });

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = els.loginEmail?.value || '';
    const password = els.loginPassword?.value || '';

    if (!isSupabaseConfigured()) {
      els.authConfigBox?.classList.remove('is-hidden');
      showLoginAlert('Please save your Supabase Project URL and Anon Key first.', 'error');
      return;
    }

    if (els.loginBtn) {
      els.loginBtn.disabled = true;
      els.loginBtn.textContent = 'Verifying...';
    }

    try {
      const verified = await signInAdmin(email, password);
      hideLoginAlert();
      els.loginForm.reset();
      enterDashboard(verified);
    } catch (err) {
      showLoginAlert(err.message || 'Sign-in failed.', 'error');
    } finally {
      if (els.loginBtn) {
        els.loginBtn.disabled = false;
        els.loginBtn.textContent = 'Sign In to Admin Portal';
      }
    }
  });
}

function showAuthScreen() {
  els.authScreen?.classList.remove('is-hidden');
  els.adminShell?.classList.add('is-hidden');
}

function enterDashboard(verified) {
  adminState.session = verified.session;
  adminState.profile = verified.profile;

  els.authScreen?.classList.add('is-hidden');
  els.adminShell?.classList.remove('is-hidden');

  if (els.sidebarUserEmail) {
    els.sidebarUserEmail.textContent = `${verified.profile.email} (${verified.profile.role})`;
  }
  if (els.settingsAdminInfo) {
    els.settingsAdminInfo.textContent = `Signed in as ${verified.profile.email} · Role: ${verified.profile.role}`;
  }

  switchView('dashboard');
  loadAllAdminData();
  setupAdminRealtime();
}

function leaveDashboard() {
  teardownAdminRealtime();
  adminState.session = null;
  adminState.profile = null;
  adminState.applicants = [];
  adminState.storageFiles = [];
  adminState.inquiries = [];
  showAuthScreen();
}

function showLoginAlert(message, type) {
  if (!els.loginAlert) return;
  els.loginAlert.textContent = message;
  els.loginAlert.className = `alert-banner is-visible alert-banner--${type}`;
}

function hideLoginAlert() {
  if (!els.loginAlert) return;
  els.loginAlert.className = 'alert-banner';
  els.loginAlert.textContent = '';
}

/* ==========================================================================
   Sidebar Navigation & Logout
   ========================================================================== */

const VIEW_LABELS = {
  dashboard: 'Dashboard Overview',
  manage: 'Manage Applicants',
  add: 'Add New Applicant',
  status: 'Application Status Management',
  storage: 'Image Storage (applicant-images)',
  settings: 'Portal Settings & Inquiries',
};

function bindNavigation() {
  const closeMobileSidebar = () => {
    els.sidebar?.classList.remove('is-open');
    els.sidebarBackdrop?.classList.remove('is-open');
  };

  els.mobileSidebarBtn?.addEventListener('click', () => {
    els.sidebar?.classList.toggle('is-open');
    els.sidebarBackdrop?.classList.toggle('is-open');
  });

  els.sidebarBackdrop?.addEventListener('click', closeMobileSidebar);

  els.sidebarNavBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-view-target');
      if (target) {
        switchView(target);
        closeMobileSidebar();
      }
    });
  });

  els.logoutBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await signOutAdmin();
        leaveDashboard();
        showToast('Signed out securely.', 'success');
      } catch (err) {
        showToast(err.message || 'Sign out error.', 'error');
      }
    });
  });
}

function switchView(viewName) {
  adminState.activeView = viewName;

  els.sidebarNavBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-view-target') === viewName);
  });

  els.viewSections.forEach((sec) => {
    sec.classList.toggle('is-hidden', sec.getAttribute('data-admin-view') !== viewName);
  });

  if (els.topbarTitle) {
    els.topbarTitle.textContent = VIEW_LABELS[viewName] || 'Admin Dashboard';
  }

  if (viewName === 'storage') {
    loadStorageFiles();
  }
  if (viewName === 'settings') {
    loadContactInquiries();
  }
}

/* ==========================================================================
   Data Fetching & Realtime Sync
   ========================================================================== */

async function loadAllAdminData() {
  await Promise.all([loadApplicants(), loadStorageFiles(), loadContactInquiries()]);
}

async function loadApplicants() {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase
      .from('applicants')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);

    adminState.applicants = Array.isArray(data) ? data : [];
    renderAllApplicantViews();
  } catch (err) {
    showToast(err.message || 'Failed to load applicants.', 'error');
  }
}

function setupAdminRealtime() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  teardownAdminRealtime();

  adminState.realtimeChannel = supabase
    .channel('admin-applicants-watch')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'applicants' },
      () => {
        loadApplicants();
      }
    )
    .subscribe();
}

function teardownAdminRealtime() {
  const supabase = getSupabaseClient();
  if (!supabase || !adminState.realtimeChannel) return;
  supabase.removeChannel(adminState.realtimeChannel);
  adminState.realtimeChannel = null;
}

async function broadcastPublicSync() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    await supabase.channel('portal-realtime').send({
      type: 'broadcast',
      event: 'applicant_changed',
      payload: { at: Date.now() },
    });
  } catch {
    // Database trigger already handles persistent sync signals
  }
}

/* ==========================================================================
   Render Stats, Manage Table, Status Table & Selectors
   ========================================================================== */

function renderAllApplicantViews() {
  renderStats();
  renderRecentDashboardTable();
  renderManageTable();
  renderStatusTable();
  populateStorageApplicantSelect();
}

function renderStats() {
  const total = adminState.applicants.length;
  const confirmed = adminState.applicants.filter((a) => a.status === 'confirmed').length;
  const pending = adminState.applicants.filter((a) => a.status === 'pending').length;
  const rejected = adminState.applicants.filter((a) => a.status === 'rejected').length;

  if (els.statTotal) els.statTotal.textContent = String(total);
  if (els.statConfirmed) els.statConfirmed.textContent = String(confirmed);
  if (els.statPending) els.statPending.textContent = String(pending);
  if (els.statRejected) els.statRejected.textContent = String(rejected);
}

function renderRecentDashboardTable() {
  if (!els.dashboardRecentBody) return;
  const recent = adminState.applicants.slice(0, 6);

  if (recent.length === 0) {
    els.dashboardRecentBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 2rem; color: var(--text-muted);">
          No applicant records yet. Use "Add Applicant" to create your first record.
        </td>
      </tr>
    `;
    return;
  }

  els.dashboardRecentBody.innerHTML = recent
    .map((a) => {
      const statusMeta = getStatusMeta(a.status);
      return `
        <tr>
          <td>${renderPersonCell(a)}</td>
          <td>${escapeHtml(a.location || 'Canada')}</td>
          <td class="mono-cell">${a.show_age ? escapeHtml(a.age ?? '—') : 'Hidden'}</td>
          <td>
            <span class="status-tag status-tag--${statusMeta.key}">
              <span aria-hidden="true">${statusMeta.symbol}</span>
              <span>${statusMeta.label}</span>
            </span>
          </td>
          <td class="mono-cell">${escapeHtml(formatDate(a.updated_at || a.created_at))}</td>
        </tr>
      `;
    })
    .join('');
}

function bindManageControls() {
  els.manageSearch?.addEventListener('input', (e) => {
    adminState.searchQuery = e.target.value.trim().toLowerCase();
    renderManageTable();
  });

  els.manageFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.manageFilterBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      adminState.filterStatus = btn.getAttribute('data-manage-filter') || 'all';
      renderManageTable();
    });
  });

  els.statusFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.statusFilterBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      adminState.filterStatus = btn.getAttribute('data-status-view-filter') || 'all';
      renderStatusTable();
    });
  });
}

function getFilteredApplicants() {
  return adminState.applicants.filter((a) => {
    const statusOk =
      adminState.filterStatus === 'all' || a.status === adminState.filterStatus;
    const queryOk =
      !adminState.searchQuery ||
      (a.full_name || '').toLowerCase().includes(adminState.searchQuery) ||
      (a.location || '').toLowerCase().includes(adminState.searchQuery) ||
      (a.passport_number || '').toLowerCase().includes(adminState.searchQuery);
    return statusOk && queryOk;
  });
}

function renderManageTable() {
  if (!els.manageTableBody) return;
  const rows = getFilteredApplicants();

  if (rows.length === 0) {
    els.manageTableBody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center; padding: 2rem; color: var(--text-muted);">
          No matching applicant records found.
        </td>
      </tr>
    `;
    return;
  }

  els.manageTableBody.innerHTML = rows
    .map((a) => {
      const visibilitySummary = [
        a.show_age ? 'Age: Public' : 'Age: Hidden',
        a.show_passport ? 'Passport: Public' : 'Passport: Private',
        'Phone: Private',
      ].join(' · ');

      return `
        <tr>
          <td>${renderPersonCell(a)}</td>
          <td class="mono-cell">${escapeHtml(a.age ?? '—')}</td>
          <td class="mono-cell">${escapeHtml(a.passport_number || '—')}</td>
          <td class="mono-cell">${escapeHtml(a.phone_number || '—')}</td>
          <td>${escapeHtml(a.location || 'Canada')}</td>
          <td>
            <select class="inline-status-select" data-quick-status-id="${escapeHtml(a.id)}" aria-label="Change status for ${escapeHtml(a.full_name)}">
              <option value="confirmed" ${a.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="pending" ${a.status === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="rejected" ${a.status === 'rejected' ? 'selected' : ''}>Rejected</option>
            </select>
            <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 0.25rem;">
              ${escapeHtml(visibilitySummary)}
            </div>
          </td>
          <td>
            <div class="row-actions">
              <button type="button" class="btn btn-outline btn-sm" data-edit-id="${escapeHtml(a.id)}">Edit</button>
              <button type="button" class="btn btn-danger-outline btn-sm" data-delete-id="${escapeHtml(a.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  attachRowHandlers(els.manageTableBody);
}

function renderStatusTable() {
  if (!els.statusTableBody) return;
  const rows = getFilteredApplicants();

  if (rows.length === 0) {
    els.statusTableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding: 2rem; color: var(--text-muted);">
          No applicants match this status filter.
        </td>
      </tr>
    `;
    return;
  }

  els.statusTableBody.innerHTML = rows
    .map((a) => {
      const statusMeta = getStatusMeta(a.status);
      return `
        <tr>
          <td>${renderPersonCell(a)}</td>
          <td>${escapeHtml(a.location || 'Canada')}</td>
          <td>
            <span class="status-tag status-tag--${statusMeta.key}">
              <span aria-hidden="true">${statusMeta.symbol}</span>
              <span>${statusMeta.label}</span>
            </span>
          </td>
          <td class="mono-cell">${escapeHtml(formatDate(a.updated_at || a.created_at))}</td>
          <td>
            <div class="row-actions">
              <button type="button" class="btn btn-outline btn-sm" data-set-status="confirmed" data-target-id="${escapeHtml(a.id)}">Confirm</button>
              <button type="button" class="btn btn-outline btn-sm" data-set-status="pending" data-target-id="${escapeHtml(a.id)}">Pending</button>
              <button type="button" class="btn btn-danger-outline btn-sm" data-set-status="rejected" data-target-id="${escapeHtml(a.id)}">Reject</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  els.statusTableBody.querySelectorAll('[data-set-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-target-id');
      const nextStatus = btn.getAttribute('data-set-status');
      if (id && nextStatus) updateApplicantStatus(id, nextStatus);
    });
  });
}

function attachRowHandlers(container) {
  container.querySelectorAll('[data-quick-status-id]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const id = sel.getAttribute('data-quick-status-id');
      if (id) updateApplicantStatus(id, sel.value);
    });
  });

  container.querySelectorAll('[data-edit-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-edit-id');
      const applicant = adminState.applicants.find((a) => String(a.id) === String(id));
      if (applicant) openEditModal(applicant);
    });
  });

  container.querySelectorAll('[data-delete-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-delete-id');
      const applicant = adminState.applicants.find((a) => String(a.id) === String(id));
      if (applicant) openDeleteModal(applicant);
    });
  });
}

function renderPersonCell(applicant) {
  const safeImg = sanitizeImageUrl(applicant.profile_image);
  const initials = getInitials(applicant.full_name);
  const demoTag = applicant.is_demo ? ' · Demo' : '';

  return `
    <div class="table-person">
      <div class="table-avatar">
        ${
          safeImg
            ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(applicant.full_name)}" referrerpolicy="no-referrer" onerror="this.remove();" />`
            : `<span>${escapeHtml(initials)}</span>`
        }
      </div>
      <div>
        <div style="font-weight: 600; color: var(--text-primary);">${escapeHtml(applicant.full_name)}</div>
        <div style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(applicant.location || 'Canada')}${escapeHtml(demoTag)}</div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   Create, Update Status, Edit & Delete Applicants
   ========================================================================== */

function bindAddForm() {
  if (!els.addForm) return;

  els.addPhotoInput?.addEventListener('change', () => {
    previewLocalImage(els.addPhotoInput.files?.[0], els.addPhotoPreview, 'NEW');
  });

  els.addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const fullName = document.getElementById('add-full-name')?.value.trim() || '';
    const ageRaw = document.getElementById('add-age')?.value.trim() || '';
    const passportNumber = document.getElementById('add-passport')?.value.trim() || '';
    const phoneNumber = document.getElementById('add-phone')?.value.trim() || '';
    const location = document.getElementById('add-location')?.value.trim() || 'Canada';
    const status = document.getElementById('add-status')?.value || 'pending';
    const showAge = Boolean(document.getElementById('add-show-age')?.checked);
    const showPassport = Boolean(document.getElementById('add-show-passport')?.checked);
    const isDemo = Boolean(document.getElementById('add-is-demo')?.checked);
    const file = els.addPhotoInput?.files?.[0] || null;

    if (fullName.length < 2) {
      showToast('Full name must be at least 2 characters.', 'error');
      return;
    }

    const age = ageRaw ? Number.parseInt(ageRaw, 10) : null;
    if (age !== null && (Number.isNaN(age) || age < 0 || age > 130)) {
      showToast('Please enter a valid age between 0 and 130.', 'error');
      return;
    }

    if (els.addSubmitBtn) {
      els.addSubmitBtn.disabled = true;
      els.addSubmitBtn.textContent = 'Saving Applicant...';
    }

    try {
      let profileImageUrl = null;
      if (file) {
        profileImageUrl = await uploadApplicantPhoto(file);
      }

      const { error } = await supabase.from('applicants').insert([
        {
          full_name: fullName,
          age,
          passport_number: passportNumber || null,
          phone_number: phoneNumber || null,
          location: location || 'Canada',
          profile_image: profileImageUrl,
          status,
          show_age: showAge,
          show_passport: showPassport,
          is_demo: isDemo,
        },
      ]);

      if (error) throw new Error(error.message);

      els.addForm.reset();
      document.getElementById('add-location').value = 'Canada';
      document.getElementById('add-show-age').checked = true;
      if (els.addPhotoPreview) els.addPhotoPreview.innerHTML = '<span>CA</span>';

      await loadApplicants();
      await loadStorageFiles();
      await broadcastPublicSync();
      showToast(`Added "${fullName}" and synced with public portal.`, 'success');
      switchView('manage');
    } catch (err) {
      showToast(err.message || 'Unable to add applicant.', 'error');
    } finally {
      if (els.addSubmitBtn) {
        els.addSubmitBtn.disabled = false;
        els.addSubmitBtn.textContent = 'Save Applicant Record';
      }
    }
  });
}

async function updateApplicantStatus(applicantId, newStatus) {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { error } = await supabase
      .from('applicants')
      .update({ status: newStatus })
      .eq('id', applicantId);

    if (error) throw new Error(error.message);

    await loadApplicants();
    await broadcastPublicSync();
    showToast(`Status updated to ${newStatus}.`, 'success');
  } catch (err) {
    showToast(err.message || 'Failed to update status.', 'error');
  }
}

/* ==========================================================================
   Edit Applicant Modal
   ========================================================================== */

function bindEditModal() {
  const closeEdit = () => {
    els.editModal?.classList.remove('is-open');
    els.editModal?.setAttribute('aria-hidden', 'true');
    adminState.editingApplicantId = null;
    adminState.editingExistingImageUrl = null;
  };

  els.editModalClose?.addEventListener('click', closeEdit);
  els.editModal?.addEventListener('click', (e) => {
    if (e.target === els.editModal) closeEdit();
  });

  els.editPhotoInput?.addEventListener('change', () => {
    previewLocalImage(els.editPhotoInput.files?.[0], els.editPhotoPreview, 'IMG');
  });

  els.editRemovePhotoBtn?.addEventListener('click', () => {
    if (els.editPhotoInput) els.editPhotoInput.value = '';
    adminState.editingExistingImageUrl = null;
    if (els.editPhotoPreview) {
      els.editPhotoPreview.innerHTML = '<span>NO</span>';
    }
    showToast('Photo marked for removal on save.', 'success');
  });

  els.editForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !adminState.editingApplicantId) return;

    const fullName = document.getElementById('edit-full-name')?.value.trim() || '';
    const ageRaw = document.getElementById('edit-age')?.value.trim() || '';
    const passportNumber = document.getElementById('edit-passport')?.value.trim() || '';
    const phoneNumber = document.getElementById('edit-phone')?.value.trim() || '';
    const location = document.getElementById('edit-location')?.value.trim() || 'Canada';
    const status = document.getElementById('edit-status')?.value || 'pending';
    const showAge = Boolean(document.getElementById('edit-show-age')?.checked);
    const showPassport = Boolean(document.getElementById('edit-show-passport')?.checked);
    const isDemo = Boolean(document.getElementById('edit-is-demo')?.checked);
    const newFile = els.editPhotoInput?.files?.[0] || null;

    if (fullName.length < 2) {
      showToast('Full name must be at least 2 characters.', 'error');
      return;
    }

    const age = ageRaw ? Number.parseInt(ageRaw, 10) : null;
    if (age !== null && (Number.isNaN(age) || age < 0 || age > 130)) {
      showToast('Please enter a valid age between 0 and 130.', 'error');
      return;
    }

    if (els.editSaveBtn) {
      els.editSaveBtn.disabled = true;
      els.editSaveBtn.textContent = 'Updating...';
    }

    try {
      const original = adminState.applicants.find(
        (a) => String(a.id) === String(adminState.editingApplicantId)
      );

      let finalImageUrl = adminState.editingExistingImageUrl;
      if (newFile) {
        finalImageUrl = await uploadApplicantPhoto(newFile);
        if (original?.profile_image && original.profile_image !== finalImageUrl) {
          await deleteStorageObjectByUrl(original.profile_image);
        }
      } else if (!finalImageUrl && original?.profile_image) {
        await deleteStorageObjectByUrl(original.profile_image);
      }

      const { error } = await supabase
        .from('applicants')
        .update({
          full_name: fullName,
          age,
          passport_number: passportNumber || null,
          phone_number: phoneNumber || null,
          location: location || 'Canada',
          profile_image: finalImageUrl,
          status,
          show_age: showAge,
          show_passport: showPassport,
          is_demo: isDemo,
        })
        .eq('id', adminState.editingApplicantId);

      if (error) throw new Error(error.message);

      closeEdit();
      await loadApplicants();
      await loadStorageFiles();
      await broadcastPublicSync();
      showToast(`Updated "${fullName}".`, 'success');
    } catch (err) {
      showToast(err.message || 'Unable to update applicant.', 'error');
    } finally {
      if (els.editSaveBtn) {
        els.editSaveBtn.disabled = false;
        els.editSaveBtn.textContent = 'Save Changes';
      }
    }
  });
}

function openEditModal(applicant) {
  adminState.editingApplicantId = applicant.id;
  adminState.editingExistingImageUrl = applicant.profile_image || null;

  document.getElementById('edit-full-name').value = applicant.full_name || '';
  document.getElementById('edit-age').value = applicant.age ?? '';
  document.getElementById('edit-passport').value = applicant.passport_number || '';
  document.getElementById('edit-phone').value = applicant.phone_number || '';
  document.getElementById('edit-location').value = applicant.location || 'Canada';
  document.getElementById('edit-status').value = applicant.status || 'pending';
  document.getElementById('edit-show-age').checked = Boolean(applicant.show_age);
  document.getElementById('edit-show-passport').checked = Boolean(applicant.show_passport);
  document.getElementById('edit-is-demo').checked = Boolean(applicant.is_demo);

  if (els.editPhotoInput) els.editPhotoInput.value = '';
  const safeImg = sanitizeImageUrl(applicant.profile_image);
  if (els.editPhotoPreview) {
    els.editPhotoPreview.innerHTML = safeImg
      ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(applicant.full_name)}" referrerpolicy="no-referrer" />`
      : `<span>${escapeHtml(getInitials(applicant.full_name))}</span>`;
  }

  els.editModal?.classList.add('is-open');
  els.editModal?.setAttribute('aria-hidden', 'false');
}

/* ==========================================================================
   Delete Confirmation Modal
   ========================================================================== */

function bindDeleteModal() {
  const closeDelete = () => {
    els.deleteModal?.classList.remove('is-open');
    els.deleteModal?.setAttribute('aria-hidden', 'true');
    adminState.pendingDeleteId = null;
    adminState.pendingDeleteImageUrl = null;
  };

  els.deleteModalClose?.addEventListener('click', closeDelete);
  els.deleteCancelBtn?.addEventListener('click', closeDelete);
  els.deleteModal?.addEventListener('click', (e) => {
    if (e.target === els.deleteModal) closeDelete();
  });

  els.deleteConfirmBtn?.addEventListener('click', async () => {
    const supabase = getSupabaseClient();
    if (!supabase || !adminState.pendingDeleteId) return;

    els.deleteConfirmBtn.disabled = true;
    els.deleteConfirmBtn.textContent = 'Deleting...';

    try {
      const { error } = await supabase
        .from('applicants')
        .delete()
        .eq('id', adminState.pendingDeleteId);

      if (error) throw new Error(error.message);

      if (adminState.pendingDeleteImageUrl) {
        await deleteStorageObjectByUrl(adminState.pendingDeleteImageUrl);
      }

      closeDelete();
      await loadApplicants();
      await loadStorageFiles();
      await broadcastPublicSync();
      showToast('Applicant record deleted.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to delete record.', 'error');
    } finally {
      els.deleteConfirmBtn.disabled = false;
      els.deleteConfirmBtn.textContent = 'Delete Record';
    }
  });
}

function openDeleteModal(applicant) {
  adminState.pendingDeleteId = applicant.id;
  adminState.pendingDeleteImageUrl = applicant.profile_image || null;
  if (els.deleteApplicantName) {
    els.deleteApplicantName.textContent = applicant.full_name;
  }
  els.deleteModal?.classList.add('is-open');
  els.deleteModal?.setAttribute('aria-hidden', 'false');
}

/* ==========================================================================
   Supabase Storage Management (applicant-images)
   ========================================================================== */

async function uploadApplicantPhoto(file) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase not configured.');

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Only JPG, PNG, and WEBP image files are permitted.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image file size must be 5 MB or less.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const filePath = `profiles/${Date.now()}-${crypto.randomUUID()}.${safeExt}`;

  const { error: uploadError } = await supabase.storage
    .from(APPLICANT_BUCKET)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    });

  if (uploadError) {
    throw new Error(uploadError.message || 'Image upload failed.');
  }

  const { data } = supabase.storage.from(APPLICANT_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

function extractStoragePathFromUrl(publicUrl) {
  if (!publicUrl || typeof publicUrl !== 'string') return null;
  const marker = `/storage/v1/object/public/${APPLICANT_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(publicUrl.slice(idx + marker.length));
}

async function deleteStorageObjectByUrl(publicUrl) {
  const supabase = getSupabaseClient();
  const path = extractStoragePathFromUrl(publicUrl);
  if (!supabase || !path) return;
  await supabase.storage.from(APPLICANT_BUCKET).remove([path]);
}

function bindStorageTools() {
  els.storageRefreshBtn?.addEventListener('click', loadStorageFiles);

  els.storageUploadForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const applicantId = els.storageApplicantSelect?.value;
    const file = els.storageFileInput?.files?.[0];

    if (!supabase || !applicantId || !file) {
      showToast('Please select both an applicant and an image file.', 'error');
      return;
    }

    try {
      const existing = adminState.applicants.find((a) => String(a.id) === String(applicantId));
      const newUrl = await uploadApplicantPhoto(file);

      const { error } = await supabase
        .from('applicants')
        .update({ profile_image: newUrl })
        .eq('id', applicantId);

      if (error) throw new Error(error.message);

      if (existing?.profile_image) {
        await deleteStorageObjectByUrl(existing.profile_image);
      }

      els.storageUploadForm.reset();
      await loadApplicants();
      await loadStorageFiles();
      await broadcastPublicSync();
      showToast('Applicant photograph replaced successfully.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to upload image.', 'error');
    }
  });
}

function populateStorageApplicantSelect() {
  if (!els.storageApplicantSelect) return;
  const options = adminState.applicants
    .map(
      (a) => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.full_name)} (${escapeHtml(a.status)})</option>`
    )
    .join('');

  els.storageApplicantSelect.innerHTML = options
    ? `<option value="">Select an applicant...</option>${options}`
    : `<option value="">No applicants available</option>`;
}

async function loadStorageFiles() {
  const supabase = getSupabaseClient();
  if (!supabase || !els.storageGrid) return;

  try {
    const { data, error } = await supabase.storage
      .from(APPLICANT_BUCKET)
      .list('profiles', { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });

    if (error) throw new Error(error.message);

    const files = (data || []).filter((f) => f.name && !f.name.startsWith('.'));
    adminState.storageFiles = files;

    if (files.length === 0) {
      els.storageGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 2rem; color: var(--text-muted);">
          No uploaded files in the <code>applicant-images/profiles</code> storage folder yet.
        </div>
      `;
      return;
    }

    els.storageGrid.innerHTML = files
      .map((file) => {
        const path = `profiles/${file.name}`;
        const { data: urlData } = supabase.storage.from(APPLICANT_BUCKET).getPublicUrl(path);
        const publicUrl = urlData.publicUrl;
        const sizeKb = file.metadata?.size ? `${Math.round(file.metadata.size / 1024)} KB` : '—';
        const linked = adminState.applicants.find((a) => a.profile_image === publicUrl);

        return `
          <div class="storage-card">
            <div class="storage-thumb">
              <img src="${escapeHtml(publicUrl)}" alt="${escapeHtml(file.name)}" referrerpolicy="no-referrer" />
            </div>
            <div class="storage-meta">
              <div class="storage-name">${escapeHtml(file.name)}</div>
              <div class="storage-info">
                ${escapeHtml(sizeKb)} · ${linked ? `Linked to ${escapeHtml(linked.full_name)}` : 'Unassigned file'}
              </div>
              <button type="button" class="btn btn-danger-outline btn-sm" data-delete-storage-path="${escapeHtml(path)}" data-delete-storage-url="${escapeHtml(publicUrl)}">
                Delete File
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    els.storageGrid.querySelectorAll('[data-delete-storage-path]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const path = btn.getAttribute('data-delete-storage-path');
        const publicUrl = btn.getAttribute('data-delete-storage-url');
        if (!path) return;

        btn.disabled = true;
        try {
          const { error: rmError } = await supabase.storage.from(APPLICANT_BUCKET).remove([path]);
          if (rmError) throw new Error(rmError.message);

          // Detach URL from any linked applicant row
          const linked = adminState.applicants.find((a) => a.profile_image === publicUrl);
          if (linked) {
            await supabase
              .from('applicants')
              .update({ profile_image: null })
              .eq('id', linked.id);
          }

          await loadApplicants();
          await loadStorageFiles();
          await broadcastPublicSync();
          showToast('Image deleted from Supabase Storage.', 'success');
        } catch (err) {
          showToast(err.message || 'Failed to delete file.', 'error');
          btn.disabled = false;
        }
      });
    });
  } catch (err) {
    els.storageGrid.innerHTML = `
      <div style="grid-column: 1 / -1; color: var(--status-rejected-fg); padding: 1rem;">
        Unable to load storage files: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

/* ==========================================================================
   Settings & Contact Inquiries
   ========================================================================== */

function bindSettingsTools() {
  els.settingsConfigForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      saveSupabaseConfig(els.settingsUrlInput?.value || '', els.settingsKeyInput?.value || '');
      showToast('Supabase settings updated.', 'success');
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message || 'Invalid Supabase configuration.', 'error');
    }
  });

  els.settingsClearBtn?.addEventListener('click', async () => {
    try {
      await signOutAdmin();
    } catch {
      // Ignore sign-out errors when clearing config
    }
    clearSupabaseConfig();
    if (els.settingsUrlInput) els.settingsUrlInput.value = '';
    if (els.settingsKeyInput) els.settingsKeyInput.value = '';
    leaveDashboard();
    showToast('Browser credentials cleared.', 'success');
  });
}

async function loadContactInquiries() {
  const supabase = getSupabaseClient();
  if (!supabase || !els.inquiriesBody) return;

  try {
    const { data, error } = await supabase
      .from('contact_inquiries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new Error(error.message);

    adminState.inquiries = data || [];
    if (adminState.inquiries.length === 0) {
      els.inquiriesBody.innerHTML = `
        <tr>
          <td colspan="5" style="text-align:center; padding: 1.5rem; color: var(--text-muted);">
            No contact inquiries received yet.
          </td>
        </tr>
      `;
      return;
    }

    els.inquiriesBody.innerHTML = adminState.inquiries
      .map(
        (inq) => `
        <tr>
          <td>
            <div style="font-weight: 600;">${escapeHtml(inq.full_name)}</div>
            <div style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(inq.email)}</div>
          </td>
          <td>${escapeHtml(inq.subject)}</td>
          <td style="max-width: 340px;">${escapeHtml(inq.message)}</td>
          <td class="mono-cell">${escapeHtml(formatDate(inq.created_at))}</td>
          <td>
            <button type="button" class="btn btn-danger-outline btn-sm" data-delete-inquiry="${escapeHtml(inq.id)}">Delete</button>
          </td>
        </tr>
      `
      )
      .join('');

    els.inquiriesBody.querySelectorAll('[data-delete-inquiry]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-inquiry');
        if (!id) return;
        const { error: delError } = await supabase
          .from('contact_inquiries')
          .delete()
          .eq('id', id);
        if (delError) {
          showToast(delError.message, 'error');
        } else {
          showToast('Inquiry deleted.', 'success');
          loadContactInquiries();
        }
      });
    });
  } catch (err) {
    els.inquiriesBody.innerHTML = `
      <tr>
        <td colspan="5" style="color: var(--status-rejected-fg); padding: 1rem;">
          ${escapeHtml(err.message)}
        </td>
      </tr>
    `;
  }
}

/* ==========================================================================
   Helpers: Image Preview & Toast Notifications
   ========================================================================== */

function previewLocalImage(file, targetEl, fallbackText) {
  if (!targetEl) return;
  if (!file) {
    targetEl.innerHTML = `<span>${escapeHtml(fallbackText)}</span>`;
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    targetEl.innerHTML = '';
    const img = document.createElement('img');
    img.src = String(reader.result || '');
    img.alt = 'Selected profile preview';
    targetEl.appendChild(img);
  };
  reader.readAsDataURL(file);
}

function showToast(message, type = 'info') {
  if (!els.toastStack) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'success' ? 'toast--success' : type === 'error' ? 'toast--error' : ''}`;
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  els.toastStack.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4000);
}
