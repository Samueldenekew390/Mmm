import {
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

const CITIES_DATA = {
  toronto: {
    name: 'Toronto',
    province: 'Ontario',
    image: '/src/assets/images/city_toronto_skyline_1795679947252.jpg',
    summary: 'Business, finance, and employment opportunities.',
    description:
      'As Canada’s largest city and primary financial capital, Toronto anchors major sectors in banking, technology, healthcare, and international trade while welcoming one of the most diverse newcomer communities in North America.',
    highlights: [
      'Home to the Toronto Stock Exchange, major corporate headquarters, and an expanding technology corridor.',
      'Leading universities including the University of Toronto, Toronto Metropolitan University, and York University.',
      'Extensive regional transit linking downtown employment hubs with suburban residential communities.',
    ],
  },
  vancouver: {
    name: 'Vancouver',
    province: 'British Columbia',
    image: '/src/assets/images/city_vancouver_coast_1795679849924.jpg',
    summary: 'Nature, technology, and coastal lifestyle.',
    description:
      'Set between the Pacific Ocean and the Coast Mountains, Vancouver pairs a Pacific Rim trade gateway with clean-tech innovation, film production, and year-round outdoor access.',
    highlights: [
      'Fast-growing software, digital media, life sciences, and maritime trade employment sectors.',
      'Mild coastal climate with immediate access to Stanley Park, mountain trails, and waterfront cycling routes.',
      'Major research institutions including the University of British Columbia (UBC) and Simon Fraser University.',
    ],
  },
  montreal: {
    name: 'Montreal',
    province: 'Quebec',
    image: '/src/assets/images/city_montreal_historic_1795679974761.jpg',
    summary: 'Culture, education, and French-speaking communities.',
    description:
      'Renowned for its bilingual heritage, architectural character, and vibrant arts calendar, Montreal is a global center for aerospace, artificial intelligence research, and higher education.',
    highlights: [
      'Thriving French-speaking and bilingual communities with dedicated provincial integration programs.',
      'World-class academic institutions including McGill University, Université de Montréal, and Concordia.',
      'Distinctive neighborhoods blending historic stone streetscapes with modern rapid transit.',
    ],
  },
  ottawa: {
    name: 'Ottawa',
    province: 'Ontario',
    image: '/src/assets/images/city_ottawa_parliament_1795679849198.jpg',
    summary: "Canada's capital and government institutions.",
    description:
      'Situated along the Ottawa River and Rideau Canal, Ottawa serves as the seat of Canada’s federal Parliament while supporting a strong bilingual public-service and telecommunications economy.',
    highlights: [
      'Federal public administration, diplomatic missions, national museums, and policy institutions.',
      'High household stability, clean urban waterways, and a strong concentration of STEM employers in Kanata.',
      'Bilingual English and French services anchored by the University of Ottawa and Carleton University.',
    ],
  },
  calgary: {
    name: 'Calgary',
    province: 'Alberta',
    image: '/src/assets/images/city_calgary_bow_1795679975335.jpg',
    summary: 'Energy, business, and outdoor lifestyle.',
    description:
      'Located in the foothills near the Canadian Rockies, Calgary offers a dynamic corporate environment, competitive cost of living, and quick access to Banff National Park.',
    highlights: [
      'Headquarters for energy, clean-transition engineering, logistics, and emerging fintech startups.',
      'Expansive Bow River pathway network and sunshine-rich climate minutes from alpine recreation.',
      'Accessible housing market compared with larger coastal metropolitan centers.',
    ],
  },
  edmonton: {
    name: 'Edmonton',
    province: 'Alberta',
    image: '/src/assets/images/city_edmonton_valley_1795679975886.jpg',
    summary: 'Education, employment, and cultural attractions.',
    description:
      'Alberta’s provincial capital stretches across North America’s largest continuous urban river valley parkland, combining skilled trades and research careers with vibrant year-round festivals.',
    highlights: [
      'Major research powerhouse anchored by the University of Alberta and AI/medical innovation hubs.',
      'Diverse employment across healthcare, advanced manufacturing, logistics, and public administration.',
      'Over 160 kilometers of connected river valley trails, arts venues, and community cultural festivals.',
    ],
  },
};

const state = {
  applicants: [],
  filterStatus: 'all',
  searchQuery: '',
  loading: false,
  error: null,
  realtimeChannel: null,
  broadcastChannel: null,
};

/* ==========================================================================
   DOM References
   ========================================================================== */

const els = {
  mobileToggle: document.getElementById('mobile-menu-toggle'),
  mobileDrawer: document.getElementById('mobile-drawer'),
  recordsList: document.getElementById('records-list'),
  recordsCount: document.getElementById('records-count'),
  searchInput: document.getElementById('records-search'),
  filterButtons: document.querySelectorAll('[data-status-filter]'),
  refreshBtn: document.getElementById('refresh-records-btn'),
  configToggleBtn: document.getElementById('toggle-config-btn'),
  configPanel: document.getElementById('supabase-config-panel'),
  configForm: document.getElementById('supabase-config-form'),
  configUrlInput: document.getElementById('supabase-url-input'),
  configKeyInput: document.getElementById('supabase-key-input'),
  configFeedback: document.getElementById('supabase-config-feedback'),
  configClearBtn: document.getElementById('supabase-config-clear'),

  applicantModal: document.getElementById('applicant-modal'),
  applicantModalBody: document.getElementById('applicant-modal-body'),
  applicantModalClose: document.getElementById('applicant-modal-close'),

  cityModal: document.getElementById('city-modal'),
  cityModalTitle: document.getElementById('city-modal-title'),
  cityModalBody: document.getElementById('city-modal-body'),
  cityModalClose: document.getElementById('city-modal-close'),

  contactForm: document.getElementById('contact-form'),
  contactFeedback: document.getElementById('contact-feedback'),
};

/* ==========================================================================
   Initialization
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initCityInteractions();
  initConfigPanel();
  initRecordsControls();
  initModals();
  initContactForm();
  hydrateAndSubscribe();
});

function initNavigation() {
  if (els.mobileToggle && els.mobileDrawer) {
    els.mobileToggle.addEventListener('click', () => {
      const open = els.mobileDrawer.classList.toggle('is-open');
      els.mobileToggle.setAttribute('aria-expanded', String(open));
    });

    els.mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        els.mobileDrawer.classList.remove('is-open');
        els.mobileToggle.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Fallback handler for all city card images
  document.querySelectorAll('.city-img').forEach((img) => {
    img.addEventListener('error', () => {
      img.style.display = 'none';
      img.parentElement?.classList.add('has-fallback');
    });
  });
}

/* ==========================================================================
   Cities Modal
   ========================================================================== */

function initCityInteractions() {
  document.querySelectorAll('[data-city-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cityId = btn.getAttribute('data-city-id');
      const city = cityId ? CITIES_DATA[cityId] : null;
      if (!city) return;
      openCityModal(city);
    });
  });
}

function openCityModal(city) {
  if (!els.cityModal || !els.cityModalTitle || !els.cityModalBody) return;
  els.cityModalTitle.textContent = `${city.name}, ${city.province}`;

  const safeImg = sanitizeImageUrl(city.image);
  const highlightsMarkup = city.highlights
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');

  els.cityModalBody.innerHTML = `
    ${safeImg ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(city.name)} skyline" class="modal-city-img" referrerpolicy="no-referrer" />` : ''}
    <p style="margin: 0 0 0.75rem; font-weight: 600; color: var(--text-primary);">${escapeHtml(city.summary)}</p>
    <p style="margin: 0; color: var(--text-secondary);">${escapeHtml(city.description)}</p>
    <ul class="modal-city-highlights">${highlightsMarkup}</ul>
  `;

  els.cityModal.classList.add('is-open');
  els.cityModal.setAttribute('aria-hidden', 'false');
  els.cityModalClose?.focus();
}

/* ==========================================================================
   Supabase Configuration UI
   ========================================================================== */

function initConfigPanel() {
  const cfg = getSupabaseConfig();
  if (els.configUrlInput) els.configUrlInput.value = cfg.url;
  if (els.configKeyInput) els.configKeyInput.value = cfg.anonKey;

  if (!isSupabaseConfigured()) {
    els.configPanel?.classList.remove('is-hidden');
  }

  els.configToggleBtn?.addEventListener('click', () => {
    els.configPanel?.classList.toggle('is-hidden');
  });

  els.configForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = els.configUrlInput?.value || '';
    const key = els.configKeyInput?.value || '';

    try {
      saveSupabaseConfig(url, key);
      showInlineFeedback(els.configFeedback, 'Supabase credentials saved. Connecting...', 'success');
      await hydrateAndSubscribe();
      els.configPanel?.classList.add('is-hidden');
    } catch (err) {
      showInlineFeedback(els.configFeedback, err.message || 'Invalid Supabase credentials.', 'error');
    }
  });

  els.configClearBtn?.addEventListener('click', () => {
    clearSupabaseConfig();
    if (els.configUrlInput) els.configUrlInput.value = '';
    if (els.configKeyInput) els.configKeyInput.value = '';
    teardownRealtime();
    state.applicants = [];
    renderRecords();
    showInlineFeedback(els.configFeedback, 'Saved browser credentials cleared.', 'success');
  });
}

/* ==========================================================================
   Application Records Controls & Data Loading
   ========================================================================== */

function initRecordsControls() {
  els.searchInput?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim().toLowerCase();
    renderRecords();
  });

  els.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      els.filterButtons.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.filterStatus = btn.getAttribute('data-status-filter') || 'all';
      renderRecords();
    });
  });

  els.refreshBtn?.addEventListener('click', () => {
    loadPublicApplicants();
  });
}

async function hydrateAndSubscribe() {
  teardownRealtime();
  await loadPublicApplicants();
  setupRealtime();
}

async function loadPublicApplicants() {
  const supabase = getSupabaseClient();
  if (!supabase) {
    state.loading = false;
    state.error = null;
    state.applicants = [];
    renderRecords();
    return;
  }

  state.loading = true;
  state.error = null;
  renderRecords();

  try {
    // Query ONLY the secure public_applicants view (never direct applicants table)
    let { data, error } = await supabase
      .from('public_applicants')
      .select('id, full_name, age, passport_number, phone_number, location, profile_image, status, show_age, show_passport, is_demo, created_at, updated_at')
      .order('created_at', { ascending: false });

    // Fallback to secure RPC function if view permissions differ
    if (error) {
      const rpcRes = await supabase.rpc('get_public_applicants', { status_filter: null });
      if (rpcRes.error) {
        throw new Error(error.message || rpcRes.error.message);
      }
      data = rpcRes.data;
    }

    state.applicants = Array.isArray(data) ? data : [];
    state.error = null;
  } catch (err) {
    state.error = err.message || 'Unable to load application records from Supabase.';
    state.applicants = [];
  } finally {
    state.loading = false;
    renderRecords();
  }
}

function setupRealtime() {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  // Listen to non-PII sync signal table changes triggered by database mutations
  state.realtimeChannel = supabase
    .channel('public-applicants-sync')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'applicant_sync_signals',
      },
      () => {
        loadPublicApplicants();
      }
    )
    .subscribe();

  // Also subscribe to direct broadcast channel emitted by admin dashboard
  state.broadcastChannel = supabase
    .channel('portal-realtime')
    .on('broadcast', { event: 'applicant_changed' }, () => {
      loadPublicApplicants();
    })
    .subscribe();
}

function teardownRealtime() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  if (state.realtimeChannel) {
    supabase.removeChannel(state.realtimeChannel);
    state.realtimeChannel = null;
  }
  if (state.broadcastChannel) {
    supabase.removeChannel(state.broadcastChannel);
    state.broadcastChannel = null;
  }
}

/* ==========================================================================
   Render Applicant List & Details Modal
   ========================================================================== */

function getFilteredApplicants() {
  return state.applicants.filter((item) => {
    const statusOk =
      state.filterStatus === 'all' ||
      (item.status || '').toLowerCase() === state.filterStatus;

    const queryOk =
      !state.searchQuery ||
      (item.full_name || '').toLowerCase().includes(state.searchQuery) ||
      (item.location || '').toLowerCase().includes(state.searchQuery);

    return statusOk && queryOk;
  });
}

function renderRecords() {
  if (!els.recordsList) return;

  if (!isSupabaseConfigured()) {
    if (els.recordsCount) {
      els.recordsCount.textContent = 'Database not connected';
    }
    els.recordsList.innerHTML = `
      <div class="state-box">
        <h3 class="state-box-title">Connect Supabase to Display Application Records</h3>
        <p class="state-box-text">
          Enter your Supabase Project URL and public Anon / Publishable Key in the configuration panel above,
          and ensure <code>database/schema.sql</code> has been executed in your Supabase SQL Editor.
        </p>
      </div>
    `;
    return;
  }

  if (state.loading) {
    if (els.recordsCount) els.recordsCount.textContent = 'Loading records...';
    els.recordsList.innerHTML = `
      <div class="skeleton-row" aria-hidden="true"></div>
      <div class="skeleton-row" aria-hidden="true"></div>
      <div class="skeleton-row" aria-hidden="true"></div>
    `;
    return;
  }

  if (state.error) {
    if (els.recordsCount) els.recordsCount.textContent = 'Connection error';
    els.recordsList.innerHTML = `
      <div class="state-box">
        <h3 class="state-box-title">Unable to Load Application Records</h3>
        <p class="state-box-text">${escapeHtml(state.error)}</p>
        <button type="button" class="btn btn-outline" id="retry-load-btn">Retry Connection</button>
      </div>
    `;
    document.getElementById('retry-load-btn')?.addEventListener('click', loadPublicApplicants);
    return;
  }

  const filtered = getFilteredApplicants();
  if (els.recordsCount) {
    els.recordsCount.textContent = `Showing ${filtered.length} of ${state.applicants.length} record${state.applicants.length === 1 ? '' : 's'}`;
  }

  if (state.applicants.length === 0) {
    els.recordsList.innerHTML = `
      <div class="state-box">
        <h3 class="state-box-title">No Application Records Found</h3>
        <p class="state-box-text">
          There are currently no applicant records published in the database. Administrators can add records through the Admin Portal.
        </p>
      </div>
    `;
    return;
  }

  if (filtered.length === 0) {
    els.recordsList.innerHTML = `
      <div class="state-box">
        <h3 class="state-box-title">No Matching Records</h3>
        <p class="state-box-text">
          Try clearing your search filter or selecting a different application status tab.
        </p>
      </div>
    `;
    return;
  }

  els.recordsList.innerHTML = filtered
    .map((applicant) => {
      const statusMeta = getStatusMeta(applicant.status);
      const safeImg = sanitizeImageUrl(applicant.profile_image);
      const initials = getInitials(applicant.full_name);
      const locationText = applicant.location || 'Canada';
      const updatedText = formatDate(applicant.updated_at || applicant.created_at);
      const demoNote = applicant.is_demo ? ' · Demonstration Record' : '';

      return `
        <button type="button" class="record-row" data-applicant-id="${escapeHtml(applicant.id)}" aria-label="View application details for ${escapeHtml(applicant.full_name)}">
          <div class="record-row-left">
            <div class="applicant-avatar">
              ${
                safeImg
                  ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(applicant.full_name)}" referrerpolicy="no-referrer" onerror="this.remove();" />`
                  : `<span>${escapeHtml(initials)}</span>`
              }
            </div>
            <div class="record-identity">
              <h3 class="record-name">${escapeHtml(applicant.full_name)}</h3>
              <div class="record-meta">
                <span>${escapeHtml(locationText)}</span>
                <span aria-hidden="true">·</span>
                <span>Updated ${escapeHtml(updatedText)}${escapeHtml(demoNote)}</span>
              </div>
            </div>
          </div>
          <div class="record-row-right">
            <span class="status-tag status-tag--${statusMeta.key}">
              <span aria-hidden="true">${statusMeta.symbol}</span>
              <span>${statusMeta.label}</span>
            </span>
            <svg class="record-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14"></path>
              <path d="m12 5 7 7-7 7"></path>
            </svg>
          </div>
        </button>
      `;
    })
    .join('');

  els.recordsList.querySelectorAll('[data-applicant-id]').forEach((row) => {
    row.addEventListener('click', () => {
      const id = row.getAttribute('data-applicant-id');
      const record = state.applicants.find((a) => String(a.id) === String(id));
      if (record) openApplicantModal(record);
    });
  });
}

function openApplicantModal(applicant) {
  if (!els.applicantModal || !els.applicantModalBody) return;

  const statusMeta = getStatusMeta(applicant.status);
  const safeImg = sanitizeImageUrl(applicant.profile_image);
  const initials = getInitials(applicant.full_name);

  const ageDisplay =
    applicant.show_age && applicant.age !== null && applicant.age !== undefined
      ? `${applicant.age} years`
      : 'Hidden by administrator';

  const passportDisplay =
    applicant.show_passport && applicant.passport_number
      ? applicant.passport_number
      : 'Private (restricted by administrator)';

  // Phone number is ALWAYS Private publicly
  const phoneDisplay = 'Private';

  els.applicantModalBody.innerHTML = `
    <div class="modal-applicant-hero">
      <div class="modal-avatar">
        ${
          safeImg
            ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(applicant.full_name)}" referrerpolicy="no-referrer" onerror="this.remove();" />`
            : `<span>${escapeHtml(initials)}</span>`
        }
      </div>
      <div>
        <h4 style="margin: 0 0 0.375rem; font-family: var(--font-display); font-size: 1.25rem;">
          ${escapeHtml(applicant.full_name)}
        </h4>
        <span class="status-tag status-tag--${statusMeta.key}">
          <span aria-hidden="true">${statusMeta.symbol}</span>
          <span>${statusMeta.label}</span>
        </span>
      </div>
    </div>

    <div class="detail-list">
      <div class="detail-item">
        <span class="detail-label">Location</span>
        <span class="detail-value">${escapeHtml(applicant.location || 'Canada')}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Application Status</span>
        <span class="detail-value">${escapeHtml(statusMeta.label)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Age</span>
        <span class="detail-value ${applicant.show_age && applicant.age ? '' : 'detail-value--muted'}">
          ${escapeHtml(ageDisplay)}
        </span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Passport Number</span>
        <span class="detail-value ${applicant.show_passport && applicant.passport_number ? '' : 'detail-value--muted'}">
          ${escapeHtml(passportDisplay)}
        </span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Phone Number</span>
        <span class="detail-value detail-value--muted">${escapeHtml(phoneDisplay)}</span>
      </div>
      <div class="detail-item">
        <span class="detail-label">Last Updated</span>
        <span class="detail-value">${escapeHtml(formatDate(applicant.updated_at || applicant.created_at))}</span>
      </div>
    </div>

    <div class="modal-notice">
      ${
        applicant.is_demo
          ? '<strong>Demonstration Record:</strong> This entry is a sample demonstration placeholder. '
          : ''
      }
      Phone numbers are never publicly disclosed. Passport information is shown only when authorized by an administrator.
    </div>
  `;

  els.applicantModal.classList.add('is-open');
  els.applicantModal.setAttribute('aria-hidden', 'false');
  els.applicantModalClose?.focus();
}

/* ==========================================================================
   Modal Closing Behavior
   ========================================================================== */

function initModals() {
  const closeModal = (modalEl) => {
    if (!modalEl) return;
    modalEl.classList.remove('is-open');
    modalEl.setAttribute('aria-hidden', 'true');
  };

  els.applicantModalClose?.addEventListener('click', () => closeModal(els.applicantModal));
  els.cityModalClose?.addEventListener('click', () => closeModal(els.cityModal));

  [els.applicantModal, els.cityModal].forEach((modal) => {
    modal?.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(modal);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(els.applicantModal);
      closeModal(els.cityModal);
    }
  });
}

/* ==========================================================================
   Contact Inquiry Form (Connected to Supabase)
   ========================================================================== */

function initContactForm() {
  if (!els.contactForm) return;

  els.contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const fullName = document.getElementById('contact-name')?.value.trim() || '';
    const email = document.getElementById('contact-email')?.value.trim() || '';
    const subject = document.getElementById('contact-subject')?.value.trim() || '';
    const message = document.getElementById('contact-message')?.value.trim() || '';

    if (fullName.length < 2) {
      showInlineFeedback(els.contactFeedback, 'Please enter your full name.', 'error');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showInlineFeedback(els.contactFeedback, 'Please enter a valid email address.', 'error');
      return;
    }
    if (subject.length < 2 || message.length < 10) {
      showInlineFeedback(
        els.contactFeedback,
        'Please include a subject and a message of at least 10 characters.',
        'error'
      );
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      showInlineFeedback(
        els.contactFeedback,
        'Please configure your Supabase connection in the Application Records section first.',
        'error'
      );
      return;
    }

    const submitBtn = els.contactForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      const { error } = await supabase.from('contact_inquiries').insert([
        {
          full_name: fullName,
          email,
          subject,
          message,
        },
      ]);

      if (error) {
        throw new Error(error.message);
      }

      els.contactForm.reset();
      showInlineFeedback(
        els.contactFeedback,
        'Your inquiry has been submitted and recorded in the portal database.',
        'success'
      );
    } catch (err) {
      showInlineFeedback(
        els.contactFeedback,
        err.message || 'Unable to submit inquiry. Please verify database permissions.',
        'error'
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function showInlineFeedback(el, message, type) {
  if (!el) return;
  el.textContent = message;
  el.className = `form-feedback is-visible ${type === 'success' ? 'is-success' : 'is-error'}`;
}
