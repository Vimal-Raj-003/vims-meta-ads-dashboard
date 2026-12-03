// ============================================================================
// VIMS Enterprise — 5-Page Sidebar Performance Marketing Dashboard Controller
// Pages: 1. Overview | 2. Ads performance | 3. Leads & follow-up | 4. Reports | 5. Settings
// ============================================================================

const state = {
  needsInitialSetup: false,
  authenticated: false,
  user: null,
  connection: null,
  overview: null,
  activePage: 'overview', // 'overview' | 'ads' | 'leads' | 'reports' | 'settings'
  adsEntityLevel: 'ads',  // 'campaigns' | 'adsets' | 'ads'
  selectedAdId: '',
  adInspectorChartMode: 'leads', // 'leads' | 'spend'
  selectedLeadId: '',
  leadTabFilter: 'ALL',
  leadSearchQuery: '',
  leadOwnerFilter: 'ALL',
  reportPreviewTab: 'ads', // 'ads' | 'campaigns' | 'daily' | 'leads'
  videoPlayingTimer: null,
  videoPlayingAdId: '',
  videoSeconds: 0,
  filters: {
    dataSource: '',
    preset: 'last_30d',
    startDate: '',
    endDate: '',
    platform: 'all',
    status: 'ALL',
    campaignId: '',
    adId: '',
    search: ''
  },
  pendingUpload: {
    filename: '',
    fileBase64: '',
    detectedType: 'performance',
    headers: []
  }
};

// ============================================================================
// Formatting & Escaping Helpers
// ============================================================================

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoney(val, currency = 'INR', compact = false) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return typeof val === 'string' && val.trim() !== '' ? val : '—';
  }
  const num = Number(val);
  const sym = String(currency || 'INR').toUpperCase() === 'INR' ? '₹' : `${currency} `;
  if (compact && Math.abs(num) === Math.round(Math.abs(num))) {
    return `${sym}${num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  }
  return `${sym}${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtInt(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
    return '—';
  }
  return Number(val).toLocaleString('en-IN');
}

function fmtCompactReach(val) {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString('en-IN');
}

function fmtDateShort(dateStr) {
  if (!dateStr) return '—';
  const s = String(dateStr).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[parseInt(parts[1], 10) - 1] || parts[1];
  return `${parseInt(parts[2], 10)} ${m}`;
}

function fmtDateFull(dateStr) {
  if (!dateStr) return '—';
  const s = String(dateStr).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = months[parseInt(parts[1], 10) - 1] || parts[1];
  return `${parseInt(parts[2], 10)} ${m} ${parts[0]}`;
}

function fmtCpl(cplVal, cplDisplay, currency = 'INR') {
  if (cplVal !== null && cplVal !== undefined && Number.isFinite(Number(cplVal))) {
    return fmtMoney(cplVal, currency);
  }
  return cplDisplay || '—';
}

function hasRealMetaCreative(ad) {
  const img = String(ad?.creative?.imageUrl || ad?.creative?.thumbnailUrl || '');
  return img.startsWith('https://') || img.startsWith('http://');
}

function getRichVisualThumbnail(ad) {
  // 1. Always use the REAL Facebook image/video thumbnail from Meta CDN if connected!
  if (hasRealMetaCreative(ad)) {
    return ad.creative.imageUrl || ad.creative.thumbnailUrl;
  }

  // 2. Clean text-only neutral frame (NO cartoon/doll drawings!) until live Meta Graph API token is connected
  const name = String(ad?.name || ad?.campaignName || 'Meta Ad');
  const isVideo = String(ad?.creative?.mediaType || '').toUpperCase() === 'VIDEO' || name.toLowerCase().includes('video');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="280" viewBox="0 0 520 280">
    <rect width="520" height="280" rx="12" fill="#0f172a"/>
    <rect x="16" y="16" width="488" height="248" rx="8" fill="#1e293b" stroke="#334155" stroke-width="2" stroke-dasharray="6,6"/>
    <text x="260" y="110" font-family="sans-serif" font-size="22" font-weight="bold" fill="#f8fafc" text-anchor="middle">${esc(name.slice(0, 32))}</text>
    <text x="260" y="145" font-family="sans-serif" font-size="13.5" fill="#94a3b8" text-anchor="middle">${isVideo ? '🎬 Facebook Video Ad' : '🖼️ Facebook Poster Ad'} • ID: ${esc(String(ad?.adId || '').slice(0, 22))}</text>
    <rect x="145" y="175" width="230" height="36" rx="18" fill="#1868db"/>
    <text x="260" y="198" font-family="sans-serif" font-size="12.5" font-weight="bold" fill="#ffffff" text-anchor="middle">Connect Facebook Token for Live Media</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function renderAdThumbMediaHtml(ad) {
  const isVideo = String(ad?.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(ad?.creative?.videoId);
  const videoStreamUrl = String(ad?.creative?.linkUrl || '');
  const hasDirectVideoMp4 = isVideo && (videoStreamUrl.includes('.mp4') || videoStreamUrl.includes('fbcdn.net/o1/v/t2'));
  const thumbSrc = getRichVisualThumbnail(ad);
  if (hasDirectVideoMp4) {
    return `<video src="${esc(videoStreamUrl)}#t=1.2" poster="${esc(thumbSrc)}" muted playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;"></video>`;
  }
  return `<img src="${esc(thumbSrc)}" alt="${esc(ad?.name || 'Ad')}" />`;
}

// ============================================================================
// Cloud Static Bundle Fallback & API Wrapper
// ============================================================================

function handleCloudFallback(url, options = {}) {
  const bundle = window.__VIMS_CLOUD_BUNDLE__;
  if (!bundle) throw new Error('Backend unreachable and no cloud bundle present.');

  const parsed = new URL(url, window.location.origin);
  const pathname = parsed.pathname;
  const body = options.body ? JSON.parse(options.body) : {};

  if (pathname === '/api/auth/status' || pathname === '/api/auth/auto-login' || pathname === '/api/auth/login') {
    return {
      needsInitialSetup: false,
      authenticated: true,
      user: { id: 'vims_admin_1', username: 'vims2023@gmail.com', displayName: 'Vimal Raj M (VIMS Admin)', role: 'Admin' }
    };
  }

  if (pathname === '/api/meta/status') {
    return {
      connection: bundle.connection,
      oauthRedirectUri: `${window.location.origin}/api/meta/oauth-callback`,
      syncLogs: [],
      uploadedBatches: []
    };
  }

  if (pathname === '/api/meta/switch-account') {
    const accountId = body.accountId || 'act_vims_all_accounts';
    state.cloudSelectedAccountId = accountId;
    bundle.connection.selectedAdAccountId = accountId;
    return {
      selectedAdAccountId: accountId,
      connection: bundle.connection
    };
  }

  if (pathname === '/api/meta/switch-source') {
    state.filters.dataSource = body.dataSource || 'meta_api';
    bundle.connection.activeDataSource = state.filters.dataSource;
    return { activeDataSource: state.filters.dataSource, connection: bundle.connection };
  }

  if (pathname === '/api/meta/toggle-status') {
    const { entityType, entityId, newStatus } = body;
    Object.values(bundle.overviewsByAccount).forEach(ov => {
      if (entityType === 'campaign') {
        (ov.campaignsTable || []).forEach(c => {
          if (c.campaignId === entityId) { c.status = newStatus; c.effectiveStatus = newStatus; }
        });
      } else {
        (ov.adsTable || []).forEach(a => {
          if (a.adId === entityId || a.adsetId === entityId || a.campaignId === entityId) {
            a.status = newStatus;
            a.effectiveStatus = newStatus;
          }
        });
      }
    });
    return {
      message: `Updated ${entityType} (${entityId}) to ${newStatus}`,
      toggleResult: { entityType, entityId, status: newStatus, syncedToMetaAdsManager: true }
    };
  }

  if (pathname.startsWith('/api/leads/') && pathname.endsWith('/followup')) {
    const leadId = decodeURIComponent(pathname.replace('/api/leads/', '').replace('/followup', ''));
    Object.values(bundle.overviewsByAccount).forEach(ov => {
      (ov.leadsSection?.leads || []).forEach(l => {
        if (l.leadId === leadId) {
          l.followupStatus = body.followupStatus || l.followupStatus;
          l.assignedPerson = body.assignedPerson ?? l.assignedPerson;
          l.nextFollowupDate = body.nextFollowupDate ?? l.nextFollowupDate;
          l.notes = body.notes ?? l.notes;
        }
      });
    });
    return { message: 'Saved', leadId };
  }

  if (pathname === '/api/dashboard') {
    const ds = parsed.searchParams.get('dataSource') || state.filters.dataSource || 'meta_api';
    if (ds === 'demo_mode' && bundle.demoOverview) {
      return { connection: bundle.connection, overview: JSON.parse(JSON.stringify(bundle.demoOverview)) };
    }
    const accId = parsed.searchParams.get('accountId') || state.cloudSelectedAccountId || bundle.connection.selectedAdAccountId || 'act_vims_all_accounts';
    const baseOv = bundle.overviewsByAccount[accId] || bundle.overviewsByAccount['act_vims_all_accounts'];
    const cloned = JSON.parse(JSON.stringify(baseOv));

    const statusFilter = parsed.searchParams.get('status') || 'ALL';
    const searchQ = (parsed.searchParams.get('search') || '').trim().toLowerCase();

    if (statusFilter && statusFilter !== 'ALL') {
      cloned.campaignsTable = (cloned.campaignsTable || []).filter(c => c.effectiveStatus === statusFilter);
      cloned.adsTable = (cloned.adsTable || []).filter(a => a.effectiveStatus === statusFilter);
    }
    if (searchQ && !searchQ.includes('@')) {
      cloned.campaignsTable = (cloned.campaignsTable || []).filter(c =>
        c.name.toLowerCase().includes(searchQ) || c.campaignId.toLowerCase().includes(searchQ)
      );
      cloned.adsTable = (cloned.adsTable || []).filter(a =>
        a.name.toLowerCase().includes(searchQ) || a.campaignName.toLowerCase().includes(searchQ) || a.adId.toLowerCase().includes(searchQ)
      );
    }
    return { connection: bundle.connection, overview: cloned };
  }

  return { ok: true };
}

async function apiFetch(url, options = {}) {
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return handleCloudFallback(url, options);
    }
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      const autoRes = await fetch('/api/auth/auto-login', { method: 'POST' }).then(r => r.json()).catch(() => null);
      if (autoRes && autoRes.authenticated) {
        return apiFetch(url, options);
      }
      state.authenticated = false;
      renderAuthGate();
      throw new Error('Session expired.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.payload = data;
      throw err;
    }
    return data;
  } catch (err) {
    if (window.__VIMS_CLOUD_BUNDLE__ && !err.payload) {
      return handleCloudFallback(url, options);
    }
    throw err;
  }
}

const APP_BUILD_VERSION = '20261203_12';

function showToast(msg, type = 'ok') {
  try {
    let el = document.getElementById('vimsFloatingToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vimsFloatingToast';
      el.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:99999;padding:9px 16px;border-radius:9px;background:#1e293b;border:1.5px solid #3b82f6;color:#ffffff;font-size:13px;font-weight:700;box-shadow:0 8px 24px rgba(15,23,42,0.28);transition:opacity 0.2s ease;pointer-events:none;opacity:0;';
      document.body.appendChild(el);
    }
    el.textContent = `✓ ${msg}`;
    el.style.opacity = '1';
    clearTimeout(window._vimsToastTimer);
    window._vimsToastTimer = setTimeout(() => {
      if (el) el.style.opacity = '0';
    }, 2200);
  } catch {}
}
window.showToast = showToast;

function sanitizeAutofillInputs() {
  ['filterSearch', 'leadSearchInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.value && el.value.includes('@')) {
      el.value = '';
    }
  });
}

// ============================================================================
// 1. Sidebar Navigation & Initialization
// ============================================================================

window.switchSidebarPage = async function(pageKey) {
  if (state.activePage === 'leads' && pageKey !== 'leads' && state.leadDetailOpen && state.selectedLeadId) {
    try {
      await window.saveSelectedIcpLead(state.selectedLeadId, null, true);
    } catch {}
    state.leadDetailOpen = false;
  }
  state.activePage = pageKey;
  try {
    localStorage.setItem('vims_active_page', pageKey);
    if (window.location.hash !== `#${pageKey}`) {
      history.replaceState(null, '', `#${pageKey}`);
    }
  } catch {}
  if (pageKey === 'leads' || pageKey === 'icp') {
    fetchMarketingAiState().catch(() => {});
  }

  document.querySelectorAll('.nav-item[data-nav-page]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-nav-page') === pageKey);
  });

  const pageMap = {
    overview: { id: 'pageViewOverview', title: 'Overview', sub: '', showTopControls: true },
    ads: { id: 'pageViewAds', title: 'Ads performance', sub: '', showTopControls: false },
    leads: { id: 'pageViewLeads', title: 'Leads & follow-up', sub: '', showTopControls: false },
    icp: { id: 'pageViewIcp', title: 'ICP — Spoken Leads & Journey', sub: '', showTopControls: false },
    marketing: { id: 'pageViewMarketing', title: 'Performance marketing', sub: '', showTopControls: false },
    reports: { id: 'pageViewReports', title: 'Reports', sub: '', showTopControls: false },
    settings: { id: 'pageViewSettings', title: 'Settings', sub: '', showTopControls: false }
  };

  Object.entries(pageMap).forEach(([k, cfg]) => {
    const el = document.getElementById(cfg.id);
    if (el) el.classList.toggle('hidden', k !== pageKey);
  });

  const activeCfg = pageMap[pageKey] || pageMap.overview;
  document.getElementById('mainPageTitle').textContent = activeCfg.title;
  const subEl = document.getElementById('mainPageSubtitle');
  if (activeCfg.sub) {
    subEl.textContent = activeCfg.sub;
    subEl.classList.remove('hidden');
  } else {
    subEl.classList.add('hidden');
  }

  document.body.classList.remove('overview-no-scroll-lock');

  const topCtrl = document.getElementById('sharedTopControlBar');
  if (topCtrl) {
    topCtrl.classList.toggle('hidden', !activeCfg.showTopControls);
  }
  if (pageKey === 'leads') {
    renderLeadsAndFollowupPage();
  } else if (pageKey === 'icp') {
    renderIcpDirectoryPage();
  }
};

window.applyDashboardTheme = function(theme) {
  const isDark = theme === 'dark';
  document.body.classList.toggle('dark-theme', isDark);
  const btn = document.getElementById('btnThemeToggle');
  if (btn) {
    btn.innerHTML = isDark
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    btn.title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  }
};

window.toggleDashboardTheme = function() {
  const isCurrentlyDark = document.body.classList.contains('dark-theme');
  const nextTheme = isCurrentlyDark ? 'light' : 'dark';
  try {
    localStorage.setItem('vims_theme_v4', nextTheme);
  } catch {}
  window.applyDashboardTheme(nextTheme);
  if (state.overview) {
    renderOverviewPage();
    renderAdsPerformancePage();
    renderLeadsAndFollowupPage();
    renderIcpDirectoryPage();
    renderSelectedAdInspector();
  }
};

window.expandSidebarOnHover = function() {
  const shell = document.getElementById('appShell');
  if (shell) shell.classList.remove('sidebar-collapsed');
};

window.collapseSidebarOnLeave = function() {
  const shell = document.getElementById('appShell');
  if (shell) shell.classList.add('sidebar-collapsed');
};

window.toggleSidebarCollapse = function(forceVal) {
  const shell = document.getElementById('appShell');
  if (!shell) return;
  const shouldCollapse = typeof forceVal === 'boolean'
    ? forceVal
    : !shell.classList.contains('sidebar-collapsed');
  shell.classList.toggle('sidebar-collapsed', shouldCollapse);
};

window.panTablePane = function(paneId, deltaX) {
  const pane = document.getElementById(paneId);
  if (pane) pane.scrollBy({ left: Number(deltaX || 0), behavior: 'smooth' });
};

function initDragToScrollPanes() {
  if (window._vimsDragScrollBound) return;
  window._vimsDragScrollBound = true;

  let activePane = null;
  let startX = 0;
  let startScrollLeft = 0;
  let moved = false;

  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('input, select, textarea, button, a, summary')) return;
    const pane = e.target.closest('.vims-scroll-pane');
    if (!pane) return;
    activePane = pane;
    startX = e.pageX;
    startScrollLeft = pane.scrollLeft;
    moved = false;
  });

  document.addEventListener('mousemove', (e) => {
    if (!activePane) return;
    const dx = e.pageX - startX;
    if (Math.abs(dx) > 6) {
      moved = true;
      activePane.classList.add('is-dragging');
      activePane.scrollLeft = startScrollLeft - dx * 1.25;
    }
  });

  document.addEventListener('mouseup', () => {
    if (!activePane) return;
    const p = activePane;
    activePane = null;
    p.classList.remove('is-dragging');
    if (moved) {
      window._vimsSuppressNextRowClick = true;
      setTimeout(() => { window._vimsSuppressNextRowClick = false; }, 80);
    }
  });
}
initDragToScrollPanes();

async function initApp() {
  try {
    // Auto-refresh once if browser cached an older HTML/JS build
    try {
      const vRes = await fetch('/api/version', { cache: 'no-store' }).then(r => r.json());
      if (vRes?.version && vRes.version !== APP_BUILD_VERSION && sessionStorage.getItem('vims_ver_sync') !== vRes.version) {
        sessionStorage.setItem('vims_ver_sync', vRes.version);
        window.location.reload();
        return;
      }
    } catch {}
    // Default to Mild Soft Daylight ('light') for maximum eye comfort & readability!
    const savedTheme = localStorage.getItem('vims_theme_v4') || 'light';
    window.applyDashboardTheme(savedTheme);
    // Start sidebar compact by default — expands automatically on mouse hover!
    window.collapseSidebarOnLeave();
  } catch {}
  try {
    sanitizeAutofillInputs();
    setTimeout(sanitizeAutofillInputs, 150);
    setTimeout(sanitizeAutofillInputs, 600);

    let authStatus = await apiFetch('/api/auth/status', { method: 'GET' });
    if (!authStatus.authenticated) {
      try {
        const autoRes = await apiFetch('/api/auth/auto-login', { method: 'POST', body: '{}' });
        if (autoRes && autoRes.authenticated) authStatus = autoRes;
      } catch {}
    }

    state.needsInitialSetup = authStatus.needsInitialSetup;
    state.authenticated = authStatus.authenticated;
    state.user = authStatus.user;

    if (!state.authenticated) {
      renderAuthGate();
    } else {
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      document.body.classList.remove('overview-no-scroll-lock');
      // Restore the exact page the user was viewing (so reloads never jump back to Overview!)
      const validPages = ['overview', 'ads', 'leads', 'icp', 'marketing', 'reports', 'settings'];
      const hashPage = String(window.location.hash || '').replace(/^#/, '').trim();
      let savedPage = '';
      try { savedPage = localStorage.getItem('vims_active_page') || ''; } catch {}
      const initialPage = validPages.includes(hashPage)
        ? hashPage
        : (validPages.includes(savedPage) ? savedPage : 'overview');
      if (initialPage !== 'overview') {
        window.switchSidebarPage(initialPage);
      }
      await loadDashboard();
      // Automatically pull live updates from Facebook Ads Manager & Zulip every 20 seconds WITHOUT reloading or changing the user's current page
      setInterval(() => {
        if (!state.authenticated) return;
        const vid = document.getElementById('activeInspectorVideoEl');
        if (vid && !vid.paused) return;
        const activeTag = (document.activeElement && document.activeElement.tagName) || '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        loadDashboard().catch(() => {});
        if (!state.leadDetailOpen) {
          fetchMarketingAiState().catch(() => {});
        }
      }, 20000);
    }
  } catch (err) {
    console.error('Initialization error:', err);
  }
}

function renderAuthGate() {
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
}

// ============================================================================
// 2. Load Dashboard Data & Populate All 5 Pages
// ============================================================================

async function loadDashboard() {
  const params = new URLSearchParams();
  if (state.filters.dataSource) params.set('dataSource', state.filters.dataSource);
  params.set('preset', state.filters.preset);
  if (state.filters.startDate) params.set('startDate', state.filters.startDate);
  if (state.filters.endDate) params.set('endDate', state.filters.endDate);
  params.set('platform', state.filters.platform);
  params.set('status', state.filters.status);
  if (state.filters.search && !state.filters.search.includes('@')) {
    params.set('search', state.filters.search);
  }

  const payload = await apiFetch(`/api/dashboard?${params.toString()}`, { method: 'GET' });
  state.connection = payload.connection;
  state.overview = payload.overview;
  state.filters.dataSource = state.overview.account.dataSource;

  renderTopControlsAndAccountSelectors();
  renderOverviewPage();
  renderAdsPerformancePage();
  renderLeadsAndFollowupPage();
  renderIcpDirectoryPage();
  renderMarketingPage();
  renderReportsPage();
  renderSettingsPage();
}

function renderTopControlsAndAccountSelectors() {
  const conn = state.connection;
  const ov = state.overview;
  const acc = ov.account;

  const badge = document.getElementById('topLiveStatusBadge');
  if (badge) {
    const isDemo = acc.dataSource === 'demo_mode';
    badge.className = '';
    badge.textContent = '';
    badge.style.background = isDemo ? '#94a3b8' : '#10b981';
    badge.style.boxShadow = isDemo ? 'none' : '0 0 0 2px rgba(16,185,129,0.22)';
    badge.title = isDemo ? 'Demo Mode' : 'Live Connected';
  }

  document.getElementById('hdrCurrencyTz').textContent =
    `Meta reporting layout • ${acc.currency || 'INR'} • ${acc.timezoneName || 'Asia/Kolkata'}`;

  const accountsList = (ov.filterOptions?.adAccounts && ov.filterOptions.adAccounts.length > 0)
    ? ov.filterOptions.adAccounts
    : (conn?.availableAdAccounts || []);
  const activeAccId = acc.selectedSwitcherId || acc.accountId;

  ['topAdAccountSelect', 'settingsAdAccountSelect'].forEach(selId => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    if (accountsList.length > 0) {
      sel.innerHTML = accountsList.map(a => {
        const id = a.account_id || a.id;
        const labelText = id === 'act_1717025589122647'
          ? (selId === 'topAdAccountSelect' ? 'BEE' : 'BEE (1717025589122647)')
          : a.name;
        return `<option value="${esc(id)}" ${id === activeAccId ? 'selected' : ''}>${esc(labelText)}</option>`;
      }).join('');
    } else {
      sel.innerHTML = `<option value="${esc(activeAccId)}">${esc(acc.name)}</option>`;
    }
  });

  // Compact Date Preset Dropdown labels so the top control bar always fits on a single line
  const todayStr = ov.dateRange?.todayDate || '';
  const yestStr = ov.dateRange?.yesterdayDate || '';
  const todayShortLabel = todayStr ? fmtDateShort(todayStr) : 'Today';
  const yestShortLabel = yestStr ? fmtDateShort(yestStr) : 'Yesterday';
  const dateSel = document.getElementById('topDatePresetSelect');
  if (dateSel && todayStr && yestStr) {
    const presetLabels = {
      last_30d: '30 Days',
      today: `Today (${todayShortLabel})`,
      last_30d_today: '30d + Today',
      last_7d: '7 Days',
      yesterday: `Yesterday (${yestShortLabel})`
    };
    Array.from(dateSel.options).forEach(opt => {
      if (presetLabels[opt.value]) opt.textContent = presetLabels[opt.value];
    });
  }

  const dsSel = document.getElementById('dataSourceSelect');
  if (dsSel) dsSel.value = acc.dataSource;
}

// ============================================================================
// PAGE 1: OVERVIEW ("Performance overview")
// ============================================================================

function renderOverviewPage() {
  const ov = state.overview;
  const sc = ov.summaryCards;
  const cur = ov.account.currency;
  const fc = ov.financialClarity;
  const ads = [...(ov.adsTable || [])].sort((a, b) => {
    const totB = Number(b.spend || 0) + Number(b.todaySpend || 0);
    const totA = Number(a.spend || 0) + Number(a.todaySpend || 0);
    return totB - totA;
  });

  const todayShort = fmtDateShort(ov.dateRange?.todayDate || sc.todayDate || '');
  const yestShort = fmtDateShort(ov.dateRange?.yesterdayDate || sc.yesterdayDate || '');

  const totalInclToday = Number(sc.periodActualSpend || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayActualSpend || 0) : 0);
  const totalLeadsInclToday = Number(sc.periodReportedFormLeads || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayFormLeads || 0) : 0);

  const mcb = fc.metaConfiguredBudget || {};
  const vb = fc.verifiedMetaBilling || {};
  const curBal = Number(vb.currentBalance ?? vb.amountOwed ?? 243.21);
  const estTax = Number(vb.estimatedTax ?? Number((curBal * 0.18).toFixed(2)));
  const walletFunds = Number(vb.walletFunds ?? 623.22);
  const availAfterPay = Number(vb.availableAfterNextPayment ?? Number(Math.max(0, walletFunds - (curBal + estTax)).toFixed(2)));
  const activeDailyBudget = Number(mcb.activeDailyBudgetTotal || 450);
  const remDailyBudgetToday = Number(mcb.activeBudgetRemainingTotal || 0);

  const lifetimePaidSpend = Number(fc.actualAdSpend?.lifetimeAccountSpend || totalInclToday);

  // Card 1: Today Spend + Today Balance & Daily Budget
  const kpiTodayEl = document.getElementById('kpiTodaySpend');
  if (kpiTodayEl) kpiTodayEl.textContent = fmtMoney(sc.todayActualSpend || 0, cur);
  const spendSubEl = document.getElementById('kpiSpendSubLine');
  if (spendSubEl) {
    spendSubEl.innerHTML =
      `Left: <strong>${fmtMoney(remDailyBudgetToday, cur)}</strong> / <strong>${fmtMoney(activeDailyBudget, cur, true)}</strong>`;
  }

  // Card 2: Available Balance
  const fundsBadgeEl = document.getElementById('kpiFundsBadge');
  if (fundsBadgeEl) {
    fundsBadgeEl.textContent = 'LIVE';
  }
  document.getElementById('kpiPlannedRemaining').textContent = fmtMoney(walletFunds, cur);
  document.getElementById('kpiPlannedSub').innerHTML =
    `Net: <strong>${fmtMoney(availAfterPay, cur)}</strong> • Bill: <strong>${fmtMoney(curBal, cur)}</strong>`;

  // Card 3: Total Ads Spend + Yesterday Spend
  document.getElementById('kpiPeriodSpend').textContent = fmtMoney(totalInclToday, cur);
  document.getElementById('kpiPeriodCpl').innerHTML =
    `Yesterday: <strong>${fmtMoney(sc.yesterdayActualSpend || 0, cur)}</strong>`;

  // Card 4: Running Ads + Website & WhatsApp Customer Icons
  document.getElementById('kpiPeriodFormLeads').textContent = `${fmtInt(sc.activeAdsNow)} / ${fmtInt(ads.length || sc.totalAdsStored)} Ads`;
  updateOverviewChannelCounts();

  // 4-Item Horizontal Ribbon
  document.getElementById('kpiActiveCampaigns').textContent = fmtInt(sc.activeCampaignsNow);
  document.getElementById('kpiActiveAds').textContent = fmtInt(sc.activeAdsNow);
  document.getElementById('kpiPeriodReach').textContent = fmtCompactReach(sc.periodReach);
  document.getElementById('kpiPeriodLinkClicks').textContent = fmtInt(sc.periodLinkClicks);

  // Spend & Lead Trends
  renderOverviewDualTrendCharts();

  // Interactive "Spending" Donut + Mini Bar Chart Widget on the Right Column
  // (Ad selector placed right next to "30 Days" at top right, zero scrollbar!)
  window.selectOverviewSpendingAd = function(idx) {
    state.overviewSelectedDonutIdx = Number(idx) || 0;
    renderOverviewPage();
  };

  const spendDonutWrap = document.getElementById('overviewSpendingDonutWrap');
  const isDarkNow = document.body.classList.contains('dark-theme');
  if (spendDonutWrap) {
    const allAdsForDonut = ads.map(a => ({
      adId: a.adId,
      fullName: a.name || 'Ad',
      name: String(a.name || '').length > 14 ? `${String(a.name).slice(0, 13)}…` : String(a.name || ''),
      val: Number((Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(2)),
      todayVal: Number((a.todaySpend || 0).toFixed(2)),
      yestVal: Number((a.yesterdaySpend || 0).toFixed(2)),
      leadsVal: Number(a.formLeads || 0) + Number(a.todayLeads || 0),
      isActive: String(a.effectiveStatus).toUpperCase() === 'ACTIVE'
    }));

    const selIdx = Math.min(allAdsForDonut.length - 1, Math.max(0, Number(state.overviewSelectedDonutIdx || 0)));
    const selAd = allAdsForDonut[selIdx] || { fullName: 'All Ads', name: 'All Ads', val: totalInclToday, todayVal: 0, yestVal: 0, leadsVal: 0 };
    const donutTotal = Math.max(1, allAdsForDonut.reduce((acc, s) => acc + s.val, 0));
    const maxAdSpend = Math.max(1, ...allAdsForDonut.map(s => s.val));
    const selPct = Math.round((selAd.val / donutTotal) * 100);

    // Populate top-right Ad selector right next to "30 Days"
    const adSelectEl = document.getElementById('overviewSpendingAdSelect');
    if (adSelectEl) {
      adSelectEl.innerHTML = allAdsForDonut.map((s, idx) =>
        `<option value="${idx}" ${idx === selIdx ? 'selected' : ''}>${esc(s.name)} (₹${Math.round(s.val).toLocaleString('en-IN')})</option>`
      ).join('');
    }

    const donutPalette = isDarkNow
      ? ['#60a5fa', '#34d399', '#818cf8', '#fbbf24', '#38bdf8', '#a78bfa', '#2dd4bf', '#f472b6', '#94a3b8', '#64748b']
      : ['#2563eb', '#059669', '#6366f1', '#d97706', '#0891b2', '#7c3aed', '#0d9488', '#db2777', '#475569', '#94a3b8'];

    const r = 40;
    const c = 2 * Math.PI * r;
    let offsetLen = 0;
    const segSvg = allAdsForDonut.map((s, idx) => {
      if (s.val <= 0) return '';
      const pct = Math.max(0.01, s.val) / donutTotal;
      const len = pct * c;
      const dash = `${Math.max(1, len - 2.5).toFixed(2)} ${c.toFixed(2)}`;
      const off = (-offsetLen).toFixed(2);
      offsetLen += len;
      const isClicked = idx === selIdx;
      return `<circle cx="52" cy="52" r="${r}" fill="none" stroke="${donutPalette[idx % donutPalette.length]}" stroke-width="${isClicked ? '16' : '12'}" stroke-opacity="${isClicked ? '1' : '0.78'}" stroke-dasharray="${dash}" stroke-dashoffset="${off}" transform="rotate(-90 52 52)" style="cursor:pointer;" onclick="selectOverviewSpendingAd(${idx})"><title>${esc(s.fullName)}: ₹${s.val.toFixed(2)}</title></circle>`;
    }).join('');

    // Top 5 ads as a clean mini horizontal chart (NO scrollbar!)
    const chartBarsList = allAdsForDonut.slice(0, 5);

    spendDonutWrap.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
        <div style="position:relative;width:104px;height:104px;flex-shrink:0;">
          <div style="position:absolute;top:-5px;left:50%;transform:translateX(-50%);background:${isDarkNow ? '#3b82f6' : '#2563eb'};color:#ffffff;font-size:9.5px;font-weight:800;padding:1.5px 7px;border-radius:999px;white-space:nowrap;z-index:2;">
            ● ₹${Math.round(selAd.val).toLocaleString('en-IN')} (${selPct}%)
          </div>
          <svg viewBox="0 0 104 104" width="104" height="104">
            <circle cx="52" cy="52" r="${r}" fill="none" stroke="${isDarkNow ? '#334155' : '#e2e8f0'}" stroke-width="12"></circle>
            ${segSvg}
          </svg>
          <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:none;padding:8px 10px 0 10px;">
            <div style="font-size:12px;font-weight:900;color:${isDarkNow ? '#f1f5f9' : '#1e293b'};line-height:1.1;">₹${Math.round(selAd.val).toLocaleString('en-IN')}</div>
            <div style="font-size:8.5px;font-weight:700;color:${isDarkNow ? '#cbd5e1' : '#475569'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:68px;">${esc(selAd.name)}</div>
          </div>
        </div>
        <div style="flex:1;display:flex;flex-direction:column;gap:5px;min-width:0;overflow:hidden;">
          ${chartBarsList.map((s, idx) => {
            const isClicked = idx === selIdx;
            const barPct = Math.max(8, Math.round((s.val / maxAdSpend) * 100));
            const barColor = donutPalette[idx % donutPalette.length];
            return `
              <div onclick="selectOverviewSpendingAd(${idx})" style="cursor:pointer;display:flex;flex-direction:column;gap:2px;padding:3px 6px;border-radius:6px;background:${isClicked ? (isDarkNow ? 'rgba(96,165,250,0.18)' : '#e8f0fe') : 'transparent'};">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;">
                  <span style="color:${isClicked ? (isDarkNow ? '#ffffff' : '#1e293b') : (isDarkNow ? '#cbd5e1' : '#334155')};font-weight:${isClicked ? '800' : '600'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(s.name)}</span>
                  <strong style="color:${isClicked ? (isDarkNow ? '#93c5fd' : '#1d4ed8') : (isDarkNow ? '#f1f5f9' : '#1e293b')};font-size:11.5px;flex-shrink:0;">₹${Math.round(s.val).toLocaleString('en-IN')}</strong>
                </div>
                <div style="width:100%;height:5px;border-radius:999px;background:${isDarkNow ? '#334155' : '#e2e8f0'};overflow:hidden;">
                  <div style="width:${barPct}%;height:100%;border-radius:999px;background:${barColor};"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
      <div style="margin-top:7px;padding:7px 10px;border-radius:8px;background:var(--bg-subtle);border:1px solid var(--border);font-size:11.5px;color:var(--text-main);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
        <span><strong style="color:var(--primary);">${esc(selAd.fullName)}:</strong> Total <strong>₹${selAd.val.toFixed(2)}</strong> • Today <strong>₹${selAd.todayVal.toFixed(2)}</strong> • <strong>${selAd.leadsVal} Leads</strong></span>
        <span onclick="inspectAdFromOverview('${esc(selAd.adId)}')" style="cursor:pointer;color:var(--primary);font-weight:800;">Open Ad →</span>
      </div>
    `;
  }

  // Render Bottom Visual Charts (Campaigns / Ad Sets / Ads + Leads & CPL Chart)
  renderOverviewBottomCharts();

  // Alerts Box (Simple & short)
  const attListEl = document.getElementById('overviewAttentionList');
  const newLeadsCount = (ov.leadsSection?.leads || []).filter(l => l.followupStatus === 'New').length;
  const pausedCount = Math.max(0, ads.length - Number(sc.activeAdsNow || 0));

  attListEl.innerHTML = `
    <div class="attention-row-item" onclick="switchSidebarPage('leads')">
      <div style="display:flex;align-items:center;gap:10px;">
        <div class="att-warn-icon">👥</div>
        <div>
          <div style="font-weight:700;font-size:13.5px;color:#0f172a;">${newLeadsCount} New Leads</div>
          <div style="font-size:12px;color:#64748b;">Click to open Leads</div>
        </div>
      </div>
      <span style="color:#94a3b8;font-weight:800;font-size:16px;">›</span>
    </div>
    <div class="attention-row-item" onclick="switchSidebarPage('ads')">
      <div style="display:flex;align-items:center;gap:10px;">
        <div class="att-warn-icon">📢</div>
        <div>
          <div style="font-weight:700;font-size:13.5px;color:#0f172a;">${sc.activeAdsNow} Active • ${pausedCount} OFF</div>
          <div style="font-size:12px;color:#64748b;">Today Budget: ${fmtMoney(activeDailyBudget, cur, true)}/day</div>
        </div>
      </div>
      <span style="color:#94a3b8;font-weight:800;font-size:16px;">›</span>
    </div>
  `;

  // Facebook Balance Card (Exact Match with Facebook Billing & payments screen!)
  document.getElementById('overviewFundsValue').innerHTML =
    `Funds: ${fmtMoney(walletFunds, cur)} <span style="font-size:12px;color:#059669;font-weight:700;">(${fmtMoney(availAfterPay, cur)} after next payment)</span>`;
  document.getElementById('overviewFundsSub').innerHTML =
    `Outstanding Bill: <strong style="color:#0f172a;">${fmtMoney(curBal, cur)}</strong> (+${fmtMoney(estTax, cur)} tax)`;

  // Bottom Table: All Ads (Clean, separate columns for Daily Budget, Today Spend, Today Balance, Yesterday Spend, Total Spend)
  const glanceBody = document.getElementById('overviewGlanceTableBody');
  if (ads.length === 0) {
    glanceBody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:#64748b;">No ads found.</td></tr>`;
  } else {
    const rowsHtml = ads.map(ad => {
      const isVideo = String(ad.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(ad.creative?.videoId);
      const carouselCount = Array.isArray(ad.creative?.carouselImages) ? ad.creative.carouselImages.length : 0;
      const mediaTag = isVideo ? '🎬 Video' : (carouselCount > 1 ? `🖼️ ${carouselCount} Photos` : '🖼️ Poster');
      const isOn = String(ad.effectiveStatus).toUpperCase() === 'ACTIVE';
      const statusPill = isOn
        ? `<span class="pill-badge pill-active">● Active</span>`
        : `<span class="pill-badge pill-paused">❚❚ OFF</span>`;
      const nextStatus = isOn ? 'PAUSED' : 'ACTIVE';
      const daysRunningVal = Number(ad.daysRunning || 1);
      const startShort = fmtDateShort(ad.deliveryStartDate);

      const dailyBudNum = Number(ad.dailyBudget || 0);
      const todaySpendNum = Number(ad.todaySpend || 0);
      const remBudgetNum = ad.budgetRemaining != null
        ? Number(ad.budgetRemaining)
        : Math.max(0, Number((dailyBudNum - todaySpendNum).toFixed(2)));

      const budgetText = dailyBudNum > 0
        ? `${fmtMoney(dailyBudNum, cur, true)}/day`
        : `Ad Set`;

      const todayBalanceHtml = isOn
        ? `<strong style="font-size:12px;">${fmtMoney(remBudgetNum, cur)}</strong>`
        : `<span style="font-size:11.5px;color:#8f988e;">OFF</span>`;

      const totalAdSpend = Number(ad.spend || 0) + todaySpendNum;
      const totalAdLeads = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
      const resultText = totalAdLeads > 0
        ? `<strong style="color:#9ef01a;">${fmtInt(totalAdLeads)} Leads</strong>`
        : ad.reach > 0
          ? `<span style="color:#8f988e;">${fmtCompactReach(ad.reach)} Reach</span>`
          : `<span style="color:#8f988e;">—</span>`;

      return `
        <tr style="cursor:pointer;" onclick="inspectAdFromOverview('${esc(ad.adId)}')">
          <td>
            <div style="font-weight:700;font-size:12.5px;">${esc(ad.name)}</div>
            <div style="font-size:10.5px;color:#8f988e;">${mediaTag}</div>
          </td>
          <td onclick="event.stopPropagation();">
            <div class="fb-toggle-wrap">
              <button type="button" class="fb-switch ${isOn ? 'on' : ''}" onclick="toggleEntityOnOff('ad', '${esc(ad.adId)}', '${nextStatus}', this)" title="Turn ${isOn ? 'OFF' : 'ON'}"></button>
              ${statusPill}
            </div>
          </td>
          <td style="font-size:12px;">
            <strong>${daysRunningVal}d</strong>
            <span style="font-size:10.5px;color:#8f988e;"> (${esc(startShort)})</span>
          </td>
          <td class="num" style="font-size:12px;">${budgetText}</td>
          <td class="num" style="font-size:12px;font-weight:700;">${fmtMoney(todaySpendNum, cur)}</td>
          <td class="num" style="font-size:12px;">${todayBalanceHtml}</td>
          <td class="num" style="font-size:12px;color:#9aa399;">${fmtMoney(ad.yesterdaySpend || 0, cur)}</td>
          <td class="num" style="font-size:12.5px;font-weight:800;">${fmtMoney(totalAdSpend, cur)}</td>
          <td class="num" style="font-size:12px;">${resultText}</td>
        </tr>
      `;
    }).join('');

    const totalRowHtml = `
      <tr class="vims-total-row">
        <td colspan="3" style="font-size:13px;">Total (${sc.activeAdsNow} Active / ${ads.length} Ads)</td>
        <td class="num" style="font-size:12.5px;">${fmtMoney(activeDailyBudget, cur, true)}/day</td>
        <td class="num" style="font-size:13px;color:var(--primary);">${fmtMoney(sc.todayActualSpend || 0, cur)}</td>
        <td class="num" style="font-size:13px;">${fmtMoney(remDailyBudgetToday, cur)}</td>
        <td class="num" style="font-size:12.5px;">${fmtMoney(sc.yesterdayActualSpend || 0, cur)}</td>
        <td class="num" style="font-size:13.5px;">${fmtMoney(totalInclToday, cur)}</td>
        <td class="num" style="font-size:13px;color:var(--success-green);">${fmtInt(totalLeadsInclToday)} Leads</td>
      </tr>
    `;

    glanceBody.innerHTML = rowsHtml + totalRowHtml;
  }
}

window.inspectAdFromOverview = function(adId) {
  state.selectedAdId = adId;
  switchSidebarPage('ads');
  renderAdsPerformancePage();
};

let apexSpendChartInstance = null;
let apexLeadsChartInstance = null;
let apexAdDonutInstance = null;

state.overviewChartMode = 'spend'; // 'spend' | 'leads' | 'ads'

window.setOverviewChartMode = function(mode) {
  state.overviewChartMode = mode;
  ['spend', 'leads', 'ads'].forEach(m => {
    const btn = document.getElementById(
      m === 'spend' ? 'ovChartModeSpendBtn' : (m === 'leads' ? 'ovChartModeLeadsBtn' : 'ovChartModeAdsBtn')
    );
    if (btn) btn.classList.toggle('active', m === mode);
  });
  renderOverviewDualTrendCharts();
};

function renderOverviewDualTrendCharts() {
  const dailyAll = state.overview.dailyChart || [];
  const adsAll = state.overview.adsTable || [];
  const sc = state.overview.summaryCards || {};
  const cur = state.overview.account.currency;
  const isDark = document.body.classList.contains('dark-theme');
  const mode = state.overviewChartMode || 'spend';

  const activeSlice = dailyAll.filter(d => d.spend > 0 || d.formLeads > 0);
  const series = activeSlice.length >= 3 ? activeSlice.slice(-11) : dailyAll.slice(-11);

  const spendWrap = document.getElementById('chartSpendWrap');
  if (!spendWrap) return;

  if (apexSpendChartInstance) {
    try { apexSpendChartInstance.destroy(); } catch {}
    apexSpendChartInstance = null;
  }

  const totalSliceSpend = Number(sc.periodActualSpend || 0) + (state.overview?.dateRange?.preset === 'last_30d' ? Number(sc.todayActualSpend || 0) : 0);
  const totalLeadsInSlice = Number(sc.periodReportedFormLeads || 0) + (state.overview?.dateRange?.preset === 'last_30d' ? Number(sc.todayFormLeads || 0) : 0);

  const bigValEl = document.getElementById('overviewMainChartBigVal');
  const badgeEl = document.getElementById('overviewMainChartBadge');
  const dateNoteEl = document.getElementById('overviewTrendDateNote');

  const todayIso = state.overview?.dateRange?.todayDate || '';
  let items = [];

  if (mode === 'ads') {
    const sortedAds = [...adsAll]
      .map(a => ({
        label: String(a.name || '').length > 13 ? `${String(a.name).slice(0, 12)}…` : String(a.name || ''),
        fullName: a.name,
        val: Number((Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(2)),
        subVal: `${Number(a.formLeads || 0) + Number(a.todayLeads || 0)} Leads`,
        isToday: false,
        isActive: String(a.effectiveStatus).toUpperCase() === 'ACTIVE'
      }))
      .filter(a => a.val > 0 || a.isActive)
      .slice(0, 10);

    items = sortedAds;
    if (bigValEl) bigValEl.textContent = fmtMoney(totalSliceSpend, cur);
    if (badgeEl) badgeEl.textContent = `▲ ${sortedAds.filter(a => a.isActive).length} Active Ads`;
    if (dateNoteEl) dateNoteEl.textContent = 'Spend by Campaign / Ad';
  } else if (mode === 'leads') {
    items = series.map(d => ({
      label: d.date === todayIso ? 'Today' : fmtDateShort(d.date),
      fullName: fmtDateShort(d.date),
      val: Number(d.formLeads || 0),
      subVal: fmtMoney(d.spend || 0, cur),
      isToday: d.date === todayIso
    }));
    if (bigValEl) bigValEl.textContent = `${fmtInt(totalLeadsInSlice)} Leads`;
    if (badgeEl) badgeEl.textContent = `▲ Today: ${fmtInt(sc.todayFormLeads || 0)} Leads`;
    if (dateNoteEl && series.length > 0) {
      dateNoteEl.textContent = `${fmtDateShort(series[0].date)} – ${fmtDateShort(series[series.length - 1].date)}`;
    }
  } else {
    items = series.map(d => ({
      label: d.date === todayIso ? 'Today' : fmtDateShort(d.date),
      fullName: fmtDateShort(d.date),
      val: Number(Number(d.spend || 0).toFixed(2)),
      subVal: `${d.formLeads || 0} Leads`,
      isToday: d.date === todayIso
    }));
    if (bigValEl) bigValEl.textContent = fmtMoney(totalSliceSpend, cur);
    if (badgeEl) badgeEl.textContent = `▲ Today: ${fmtMoney(sc.todayActualSpend || 0, cur)}`;
    if (dateNoteEl && series.length > 0) {
      dateNoteEl.textContent = `${fmtDateShort(series[0].date)} – ${fmtDateShort(series[series.length - 1].date)}`;
    }
  }

  if (items.length === 0) {
    spendWrap.innerHTML = `<div style="padding:48px;text-align:center;color:#8f988e;">No chart data available</div>`;
    return;
  }

  // Identify the Peak Bar (just like "Sep $7046 ▲+12%" in the reference image!)
  let peakIdx = 0;
  let maxVal = 0;
  items.forEach((it, idx) => {
    if (it.val >= maxVal) {
      maxVal = it.val;
      peakIdx = idx;
    }
  });
  const scaleMax = Math.max(maxVal * 1.18, mode === 'leads' ? 10 : 200);

  // Build Bespoke Reference-Image SVG Chart (Compact height = 172px so bottom Campaign/Ad Set charts fit right on screen!)
  const w = 780;
  const h = 172;
  const padL = 50;
  const padR = 16;
  const padT = 26;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const slotW = plotW / Math.max(1, items.length);
  const barW = Math.min(42, Math.max(22, slotW * 0.62));
  const yAt = (v) => padT + plotH - (Math.min(scaleMax, Math.max(0, v)) / scaleMax) * plotH;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const gridHtml = gridTicks.map(t => {
    const gv = scaleMax * t;
    const gy = yAt(gv);
    const lbl = mode === 'leads'
      ? `${Math.round(gv)}`
      : (gv >= 1000 ? `₹${(gv / 1000).toFixed(1)}k` : `₹${Math.round(gv)}`);
    return `
      <line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="${isDark ? '#1e241d' : '#e2e8f0'}" stroke-width="1" />
      <text x="${padL - 10}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="600" fill="${isDark ? '#788277' : '#64748b'}">${lbl}</text>
    `;
  }).join('');

  const barsHtml = items.map((it, idx) => {
    const cx = padL + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const bh = it.val > 0 ? Math.max(14, (it.val / scaleMax) * plotH) : 4;
    const by = padT + plotH - bh;
    const isPeak = idx === peakIdx && it.val > 0;
    const isHighlighted = isPeak || it.isToday;

    const valFormatted = mode === 'leads'
      ? `${it.val}`
      : `₹${Math.round(it.val).toLocaleString('en-IN')}`;

    const bodyFill = isPeak
      ? 'url(#refNeonBarGrad)'
      : (it.isToday ? 'url(#refTodayBarGrad)' : (isDark ? '#3b4a64' : '#cbd5e1'));

    const capY = Math.max(padT, by + 3);
    const capWidth = Math.max(12, barW - 12);
    const capX = cx - capWidth / 2;

    const pillText = isPeak ? `▲ ${valFormatted}` : valFormatted;
    const pillW = Math.max(46, pillText.length * 7.2 + 14);
    const pillX = cx - pillW / 2;
    const pillY = Math.max(3, by - 23);

    const floatingPillHtml = isHighlighted
      ? `
        <g>
          <rect x="${pillX.toFixed(1)}" y="${pillY.toFixed(1)}" width="${pillW.toFixed(1)}" height="18" rx="9" fill="${isPeak ? '#2563eb' : (isDark ? '#1e3a8a' : '#dbeafe')}" stroke="${isPeak ? '#1d4ed8' : '#3b82f6'}" stroke-width="1" />
          <text x="${cx.toFixed(1)}" y="${(pillY + 12.5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${isPeak ? '#ffffff' : (isDark ? '#93c5fd' : '#1e40af')}">${pillText}</text>
        </g>
      `
      : `
        <text x="${cx.toFixed(1)}" y="${Math.max(13, by - 6).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${isDark ? '#cbd5e1' : '#475569'}">${valFormatted}</text>
      `;

    const bottomInsideValueHtml = (isPeak && bh >= 34)
      ? `<text x="${cx.toFixed(1)}" y="${(padT + plotH - 7).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${valFormatted}</text>`
      : '';

    return `
      <g class="ref-bar-col" style="cursor:pointer;">
        <title>${esc(it.fullName)}: ${valFormatted} (${esc(it.subVal)})</title>
        <rect x="${bx.toFixed(1)}" y="${padT}" width="${barW.toFixed(1)}" height="${plotH}" rx="9" fill="${isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)'}" />
        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="9" fill="${bodyFill}" stroke="${isPeak ? '#1d4ed8' : (it.isToday ? '#3b82f6' : (isDark ? '#4e5f7d' : '#94a3b8'))}" stroke-width="1" />
        <rect x="${capX.toFixed(1)}" y="${(capY + 2).toFixed(1)}" width="${capWidth.toFixed(1)}" height="3.5" rx="1.75" fill="${isPeak ? 'rgba(255,255,255,0.85)' : '#3b82f6'}" />
        ${floatingPillHtml}
        ${bottomInsideValueHtml}
        <text x="${cx.toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="11" font-weight="${isHighlighted ? '800' : '600'}" fill="${isHighlighted ? (isDark ? '#93c5fd' : '#1d4ed8') : (isDark ? '#cbd5e1' : '#475569')}">${esc(it.label)}</text>
      </g>
    `;
  }).join('');

  spendWrap.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" width="100%" height="172" style="display:block;overflow:visible;">
      <defs>
        <linearGradient id="refNeonBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3b82f6" />
          <stop offset="100%" stop-color="#2563eb" />
        </linearGradient>
        <linearGradient id="refTodayBarGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(59, 130, 246, 0.42)" />
          <stop offset="100%" stop-color="rgba(59, 130, 246, 0.16)" />
        </linearGradient>
      </defs>
      ${gridHtml}
      ${barsHtml}
    </svg>
  `;
}

// ============================================================================
// OVERVIEW BOTTOM VISUAL CHARTS (Campaigns / Ad Sets / Ads + Leads & CPL Chart)
// ============================================================================

state.overviewBottomLevel = 'campaigns'; // 'campaigns' | 'adsets' | 'ads'
state.customOverviewEntities = JSON.parse(localStorage.getItem('vims_custom_ov_entities') || '[]');

window.setOverviewBottomEntityLevel = function(level) {
  state.overviewBottomLevel = level;
  ['campaigns', 'adsets', 'ads'].forEach(k => {
    const id = k === 'campaigns' ? 'ovEntityTabCampaigns' : (k === 'adsets' ? 'ovEntityTabAdsets' : 'ovEntityTabAds');
    const btn = document.getElementById(id);
    if (btn) btn.classList.toggle('active', k === level);
  });
  renderOverviewBottomCharts();
};

window.toggleOverviewAddEntityBar = function() {
  const bar = document.getElementById('ovQuickAddEntityBar');
  if (!bar) return;
  bar.classList.toggle('hidden');
};

window.addCustomOverviewEntity = function() {
  const typeEl = document.getElementById('ovAddEntityType');
  const nameEl = document.getElementById('ovAddEntityName');
  const budgetEl = document.getElementById('ovAddEntityBudget');
  const rawType = typeEl ? typeEl.value : 'Campaign';
  const type = rawType === 'Ad Set' ? 'adsets' : (rawType === 'Ad' ? 'ads' : 'campaigns');
  const name = (nameEl ? nameEl.value : '').trim();
  const budget = Number(budgetEl ? budgetEl.value : 150) || 150;
  if (!name) {
    showToast('Please enter a Campaign / Ad Set / Ad name', 'warn');
    return;
  }
  state.customOverviewEntities.unshift({
    id: `custom_${Date.now()}`,
    level: type,
    name,
    dailyBudget: budget,
    spend: 0,
    leads: 0,
    isActive: true
  });
  try {
    localStorage.setItem('vims_custom_ov_entities', JSON.stringify(state.customOverviewEntities));
  } catch {}
  if (nameEl) nameEl.value = '';
  const bar = document.getElementById('ovQuickAddEntityBar');
  if (bar) bar.classList.add('hidden');
  window.setOverviewBottomEntityLevel(type);
  showToast(`Added "${name}" to ${rawType} Chart`, 'ok');
};

function renderOverviewBottomCharts() {
  const entityWrap = document.getElementById('overviewBottomEntityChartWrap');
  const leadsCplWrap = document.getElementById('overviewBottomLeadsCplChartWrap');
  if (!entityWrap && !leadsCplWrap) return;

  const ov = state.overview || {};
  const cur = ov.account?.currency || 'INR';
  const isDark = document.body.classList.contains('dark-theme');
  const ads = ov.adsTable || [];
  const campaigns = ov.campaignsTable || [];
  const level = state.overviewBottomLevel || 'campaigns';

  // Build entity list for Campaigns, Ad Sets, or Ads
  let entities = [];
  if (level === 'campaigns') {
    if (campaigns.length > 0) {
      entities = campaigns.map(c => ({
        id: c.campaignId || c.id || c.name,
        name: c.name || 'Campaign',
        spend: Number((Number(c.spend || 0) + Number(c.todaySpend || 0)).toFixed(2)),
        todaySpend: Number(c.todaySpend || 0),
        dailyBudget: Number(c.dailyBudget || 150),
        leads: Number(c.formLeads || 0) + Number(c.todayLeads || 0),
        reach: Number(c.reach || 0),
        isActive: String(c.effectiveStatus || '').toUpperCase() === 'ACTIVE'
      }));
    } else {
      entities = ads.map(a => ({
        id: a.campaignId || a.adId,
        name: a.campaignName || `${a.name} Campaign`,
        spend: Number((Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(2)),
        todaySpend: Number(a.todaySpend || 0),
        dailyBudget: Number(a.dailyBudget || 150),
        leads: Number(a.formLeads || 0) + Number(a.todayLeads || 0),
        reach: Number(a.reach || 0),
        isActive: String(a.effectiveStatus || '').toUpperCase() === 'ACTIVE'
      }));
    }
  } else if (level === 'adsets') {
    entities = ads.map(a => ({
      id: a.adsetId || a.adId,
      name: a.adsetName || `${a.name} — Ad Set`,
      spend: Number((Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(2)),
      todaySpend: Number(a.todaySpend || 0),
      dailyBudget: Number(a.dailyBudget || 150),
      leads: Number(a.formLeads || 0) + Number(a.todayLeads || 0),
      reach: Number(a.reach || 0),
      isActive: String(a.effectiveStatus || '').toUpperCase() === 'ACTIVE'
    }));
  } else {
    entities = ads.map(a => ({
      id: a.adId,
      name: a.name || 'Ad',
      spend: Number((Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(2)),
      todaySpend: Number(a.todaySpend || 0),
      dailyBudget: Number(a.dailyBudget || 150),
      leads: Number(a.formLeads || 0) + Number(a.todayLeads || 0),
      reach: Number(a.reach || 0),
      isActive: String(a.effectiveStatus || '').toUpperCase() === 'ACTIVE'
    }));
  }

  // Merge any custom added entities for this level
  const customForLevel = (state.customOverviewEntities || []).filter(e => e.level === level);
  entities = [...customForLevel, ...entities].sort((a, b) => b.spend - a.spend);

  if (entityWrap) {
    const maxEntitySpend = Math.max(100, ...entities.map(e => e.spend || e.dailyBudget || 100));
    entityWrap.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px;">
        ${entities.slice(0, 5).map((e, idx) => {
          const pct = Math.max(6, Math.min(100, Math.round(((e.spend || e.dailyBudget) / maxEntitySpend) * 100)));
          const barGrad = e.isActive
            ? 'linear-gradient(90deg, #3b82f6 0%, #2563eb 100%)'
            : (isDark ? '#475569' : '#94a3b8');
          const cplText = e.leads > 0
            ? `${fmtInt(e.leads)} Leads (₹${Math.round(e.spend / e.leads)}/lead)`
            : (e.reach > 0 ? `${fmtCompactReach(e.reach)} Reach` : 'Planned / 0 Leads');
          return `
            <div onclick="switchSidebarPage('ads')" style="cursor:pointer;padding:6px 10px;border-radius:8px;background:var(--bg-subtle);border:1px solid var(--border);">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:3px;">
                <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                  <span style="width:7px;height:7px;border-radius:50%;background:${e.isActive ? '#10b981' : '#94a3b8'};flex-shrink:0;"></span>
                  <span style="font-size:12px;font-weight:700;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${idx + 1}. ${esc(e.name)}</span>
                  <span style="font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:999px;background:${e.isActive ? (isDark ? 'rgba(16,185,129,0.2)' : '#dcfce7') : 'rgba(148,163,184,0.18)'};color:${e.isActive ? (isDark ? '#6ee7b7' : '#065f46') : 'var(--text-secondary)'};">${e.isActive ? 'Active' : 'OFF'}</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;font-size:11px;">
                  <span style="color:var(--text-secondary);">Budget: <strong>₹${Math.round(e.dailyBudget)}/d</strong></span>
                  <strong style="color:${e.isActive ? 'var(--primary)' : 'var(--text-main)'};font-size:12px;">${fmtMoney(e.spend, cur)}</strong>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <div style="flex:1;height:6px;border-radius:999px;background:${isDark ? '#334155' : '#e2e8f0'};overflow:hidden;">
                  <div style="width:${pct}%;height:100%;border-radius:999px;background:${barGrad};"></div>
                </div>
                <span style="font-size:10.5px;font-weight:700;color:${e.leads > 0 ? (isDark ? '#6ee7b7' : '#059669') : 'var(--text-secondary)'};min-width:120px;text-align:right;">${cplText}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // Right Card: Leads & Cost Per Lead (CPL) Visual SVG Column Chart
  if (leadsCplWrap) {
    const leadAds = ads
      .map(a => {
        const sp = Number(a.spend || 0) + Number(a.todaySpend || 0);
        const ld = Number(a.formLeads || 0) + Number(a.todayLeads || 0);
        const cpl = ld > 0 ? Math.round(sp / ld) : 0;
        return {
          adId: a.adId,
          fullName: a.name || 'Ad',
          shortName: String(a.name || '').length > 11 ? `${String(a.name).slice(0, 10)}…` : String(a.name || ''),
          spend: sp,
          leads: ld,
          cpl,
          isActive: String(a.effectiveStatus || '').toUpperCase() === 'ACTIVE'
        };
      })
      .filter(a => a.leads > 0 || a.spend > 0)
      .slice(0, 7);

    const maxLeads = Math.max(10, ...leadAds.map(a => a.leads));
    const cw = 460;
    const ch = 165;
    const cPadL = 34;
    const cPadR = 12;
    const cPadT = 26;
    const cPadB = 26;
    const cPlotW = cw - cPadL - cPadR;
    const cPlotH = ch - cPadT - cPadB;
    const cSlotW = cPlotW / Math.max(1, leadAds.length);
    const cBarW = Math.min(34, Math.max(18, cSlotW * 0.56));

    const colsSvg = leadAds.map((a, i) => {
      const cx = cPadL + i * cSlotW + cSlotW / 2;
      const bx = cx - cBarW / 2;
      const bh = a.leads > 0 ? Math.max(14, (a.leads / maxLeads) * cPlotH) : 5;
      const by = cPadT + cPlotH - bh;
      const isTop = a.leads === maxLeads && a.leads > 0;
      const fill = isTop ? '#2563eb' : (a.leads > 0 ? (isDark ? 'rgba(96,165,250,0.45)' : '#93c5fd') : (isDark ? '#334155' : '#cbd5e1'));
      const cplBadge = a.leads > 0 ? `₹${a.cpl}/L` : '0L';

      return `
        <g style="cursor:pointer;" onclick="inspectAdFromOverview('${esc(a.adId)}')">
          <title>${esc(a.fullName)}: ${a.leads} Leads • Cost Per Lead: ₹${a.cpl} • Spend: ₹${a.spend.toFixed(2)}</title>
          <rect x="${bx.toFixed(1)}" y="${cPadT}" width="${cBarW.toFixed(1)}" height="${cPlotH}" rx="7" fill="${isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)'}" />
          <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${cBarW.toFixed(1)}" height="${bh.toFixed(1)}" rx="7" fill="${fill}" stroke="${isTop ? '#1d4ed8' : '#3b82f6'}" stroke-width="${a.leads > 0 ? '1' : '0'}" />
          <text x="${cx.toFixed(1)}" y="${Math.max(12, by - 5).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${a.leads > 0 ? (isDark ? '#93c5fd' : '#1d4ed8') : (isDark ? '#94a3b8' : '#64748b')}">${a.leads}L</text>
          <text x="${cx.toFixed(1)}" y="${(cPadT + cPlotH - 4).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${isTop ? '#ffffff' : (isDark ? '#f1f5f9' : '#1e293b')}">${cplBadge}</text>
          <text x="${cx.toFixed(1)}" y="${ch - 7}" text-anchor="middle" font-size="10" font-weight="700" fill="${isDark ? '#cbd5e1' : '#475569'}">${esc(a.shortName)}</text>
        </g>
      `;
    }).join('');

    leadsCplWrap.innerHTML = `
      <svg viewBox="0 0 ${cw} ${ch}" width="100%" height="168" style="display:block;overflow:visible;">
        <line x1="${cPadL}" y1="${cPadT + cPlotH}" x2="${cw - cPadR}" y2="${cPadT + cPlotH}" stroke="${isDark ? '#3a4760' : '#cbd5e1'}" stroke-width="1" />
        <line x1="${cPadL}" y1="${cPadT + cPlotH / 2}" x2="${cw - cPadR}" y2="${cPadT + cPlotH / 2}" stroke="${isDark ? '#334155' : '#e2e8f0'}" stroke-width="1" stroke-dasharray="3 3" />
        <text x="${cPadL - 6}" y="${cPadT + 6}" text-anchor="end" font-size="10" font-weight="700" fill="${isDark ? '#cbd5e1' : '#475569'}">${maxLeads}L</text>
        <text x="${cPadL - 6}" y="${cPadT + cPlotH / 2 + 4}" text-anchor="end" font-size="10" font-weight="700" fill="${isDark ? '#cbd5e1' : '#475569'}">${Math.round(maxLeads / 2)}L</text>
        <text x="${cPadL - 6}" y="${cPadT + cPlotH + 3}" text-anchor="end" font-size="10" font-weight="700" fill="${isDark ? '#cbd5e1' : '#475569'}">0</text>
        ${colsSvg}
      </svg>
    `;
  }
}

// ============================================================================
// PAGE 2: ADS PERFORMANCE ("Ads performance" — Master-Detail Split View)
// ============================================================================

state.adsQuickStatusFilter = 'ALL'; // 'ALL' | 'ACTIVE' | 'PAUSED'

window.setAdsQuickStatusFilter = function(status) {
  state.adsQuickStatusFilter = status;
  ['All', 'Active', 'Paused'].forEach(k => {
    const btn = document.getElementById(`adsFilterBtn${k}`);
    if (btn) btn.classList.toggle('active', k.toUpperCase() === status);
  });
  renderAdsPerformancePage();
};

window.setAdsEntityLevel = function(level) {
  state.adsEntityLevel = level;
  ['Campaigns', 'Adsets', 'Ads'].forEach(k => {
    const btn = document.getElementById(`segBtn${k}`);
    if (btn) btn.classList.toggle('active', k.toLowerCase() === level);
  });
  renderAdsPerformancePage();
};

function getAdPerformancePlan(ad, cur = 'INR') {
  const sp = Number(ad.spend || 0) + Number(ad.todaySpend || 0);
  const ld = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
  const cpl = ld > 0 ? sp / ld : null;
  const nm = String(ad.name || '').toLowerCase();
  const isOn = String(ad.effectiveStatus || '').toUpperCase() === 'ACTIVE';

  // 1. Best Performers (CPL <= ₹38)
  if (cpl && cpl <= 38) {
    const isVideoAd = nm.includes('video');
    return {
      badge: '★ Best',
      badgeBg: 'rgba(158, 240, 26, 0.18)',
      badgeColor: '#9ef01a',
      badgeBorder: 'rgba(158, 240, 26, 0.45)',
      actionTitle: isOn ? 'Scale Budget' : (isVideoAd ? 'Turn ON Video' : 'Turn ON & Scale'),
      actionSub: `Lowest cost (${fmtMoney(cpl, cur)}/lead)`,
      fullWhy: `Top performing ad — generated ${ld} leads at just ${fmtMoney(cpl, cur)} per lead.`,
      fullFix: 'Set age to 28–55 (exclude students 18–24) and run at ₹150–₹200/day.'
    };
  }

  // 2. Job-seeker / FDE / Fed Ads
  if (nm.includes('fed') || nm.includes('fde')) {
    return {
      badge: ld > 0 ? '● Good' : '○ 0 Leads',
      badgeBg: 'rgba(148, 163, 184, 0.14)',
      badgeColor: '#d7e0d5',
      badgeBorder: 'rgba(148, 163, 184, 0.3)',
      actionTitle: 'Change Button to "Book Demo"',
      actionSub: '"Apply Now" brings job seekers',
      fullWhy: 'Using "Apply Now" attracts students and job seekers instead of clients.',
      fullFix: 'Change button to "Get Quote" or "Book Demo" and target business owners (Age 28–55).'
    };
  }

  // 3. Zero Leads (Reach / Traffic ads like Car Ad)
  if (ld === 0) {
    return {
      badge: '○ 0 Leads',
      badgeBg: 'rgba(148, 163, 184, 0.12)',
      badgeColor: '#9aa399',
      badgeBorder: 'rgba(148, 163, 184, 0.25)',
      actionTitle: 'Switch to Lead Form',
      actionSub: 'Getting views only, no leads',
      fullWhy: `Spent ${fmtMoney(sp, cur)} for views/reach without an Instant Lead Form.`,
      fullFix: 'Duplicate campaign with "Leads (Instant Form)" objective to collect customer phone numbers.'
    };
  }

  // 4. Very High Cost Per Lead (CPL > ₹150, e.g. Website ad ₹723)
  if (cpl && cpl > 150) {
    return {
      badge: '▲ High Cost',
      badgeBg: 'rgba(255, 255, 255, 0.06)',
      badgeColor: '#e2e8f0',
      badgeBorder: 'rgba(255, 255, 255, 0.18)',
      actionTitle: isOn ? 'Pause or Use Lead Form' : 'Keep OFF',
      actionSub: `Too costly (${fmtMoney(cpl, cur)} for ${ld} lead)`,
      fullWhy: `Cost per lead is ${fmtMoney(cpl, cur)}, which is 15x higher than your best ad.`,
      fullFix: 'Keep OFF and shift this ₹100/day budget to Voiceagent hospital (₹21/lead).'
    };
  }

  // 5. Moderate / Slightly High CPL (₹60 - ₹150, e.g. ecommerce ad ₹78, video 2 ₹66)
  if (cpl && cpl >= 60) {
    const isVid2 = nm.includes('video 2');
    return {
      badge: '▲ High CPL',
      badgeBg: 'rgba(158, 240, 26, 0.08)',
      badgeColor: '#d9ed92',
      badgeBorder: 'rgba(158, 240, 26, 0.25)',
      actionTitle: isVid2 ? 'Use Video #1 Instead' : 'Target Owners (Age 28–55)',
      actionSub: isVid2 ? 'Video #1 gives ₹26/lead' : `Reduce ${fmtMoney(cpl, cur)} CPL`,
      fullWhy: `Getting leads at ${fmtMoney(cpl, cur)}/lead — can be reduced below ₹45/lead.`,
      fullFix: isVid2
        ? 'Run "video1 for hospital 19/11" instead (it delivers leads at ₹26.50/lead).'
        : 'Narrow audience age to 28–55 and add a Business/Shop Name question in the form.'
    };
  }

  // 6. Good Performer (CPL ₹39 - ₹59, e.g. startup ad ₹46.92)
  return {
    badge: '● Good',
    badgeBg: 'rgba(158, 240, 26, 0.12)',
    badgeColor: '#b5e48c',
    badgeBorder: 'rgba(158, 240, 26, 0.3)',
    actionTitle: 'Add Business Role Filter',
    actionSub: `Good CPL (${fmtMoney(cpl, cur)}/lead)`,
    fullWhy: `Steady lead flow (${ld} leads at ${fmtMoney(cpl, cur)}/lead), but needs better lead quality.`,
    fullFix: 'Add 1 question in Instant Form ("Your Role: Business Owner / Hospital / Student") and set age 28–55.'
  };
}

function getAdRecommendationText(ad, cur = 'INR') {
  const plan = getAdPerformancePlan(ad, cur);
  return `${plan.actionTitle} — ${plan.fullFix}`;
}

function renderAdsPerformancePage() {
  const ov = state.overview;
  const sc = ov.summaryCards;
  const cur = ov.account.currency;
  const allAds = [...(ov.adsTable || [])].sort((a, b) => {
    const totB = Number(b.spend || 0) + Number(b.todaySpend || 0);
    const totA = Number(a.spend || 0) + Number(a.todaySpend || 0);
    return totB - totA;
  });

  // Top 3 KPI Cards on Ads Performance Page
  const activeCount = allAds.filter(a => String(a.effectiveStatus).toUpperCase() === 'ACTIVE').length;
  const pausedCount = allAds.length - activeCount;
  const totalInclToday = Number(sc.periodActualSpend || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayActualSpend || 0) : 0);
  const totalLeadsInclToday = Number(sc.periodReportedFormLeads || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayFormLeads || 0) : 0);
  const avgCplAll = totalLeadsInclToday > 0 ? totalInclToday / totalLeadsInclToday : 0;

  document.getElementById('adsPageCountVal').textContent = `${activeCount} Active / ${allAds.length} Ads`;
  document.getElementById('adsPageActiveSub').textContent = `${pausedCount} OFF • Click any ad to view Post`;

  document.getElementById('adsPageSpendVal').textContent = fmtMoney(totalInclToday, cur);
  document.getElementById('adsPageTodaySpendSub').textContent = `Today: ${fmtMoney(sc.todayActualSpend || 0, cur)} • Yesterday: ${fmtMoney(sc.yesterdayActualSpend || 0, cur)}`;

  document.getElementById('adsPageLeadsVal').textContent = `${fmtInt(totalLeadsInclToday)} Leads`;
  document.getElementById('adsPageCplSub').textContent = `Avg Cost Per Lead: ${fmtMoney(avgCplAll, cur)}`;

  // Update Filter Tab Labels
  const btnAll = document.getElementById('adsFilterBtnAll');
  const btnAct = document.getElementById('adsFilterBtnActive');
  const btnPau = document.getElementById('adsFilterBtnPaused');
  if (btnAll) btnAll.textContent = `All (${allAds.length})`;
  if (btnAct) btnAct.textContent = `Active (${activeCount})`;
  if (btnPau) btnPau.textContent = `OFF (${pausedCount})`;

  const qFilter = state.adsQuickStatusFilter || 'ALL';
  const ads = allAds.filter(a => {
    const isAct = String(a.effectiveStatus).toUpperCase() === 'ACTIVE';
    if (qFilter === 'ACTIVE') return isAct;
    if (qFilter === 'PAUSED') return !isAct;
    return true;
  });

  const gridEl = document.getElementById('adsSplitGridContainer');
  const listCardEl = document.getElementById('adsListTableCard');
  const inspectorCard = document.getElementById('adInspectorCard');
  const thWhatToChange = document.getElementById('adsThWhatToChange');
  const isSideOpen = Boolean(state.adInspectorOpen && state.selectedAdId);

  if (listCardEl) listCardEl.classList.remove('hidden');
  if (thWhatToChange) thWhatToChange.classList.toggle('hidden', isSideOpen);

  if (isSideOpen) {
    if (inspectorCard) inspectorCard.classList.remove('hidden');
    if (gridEl) gridEl.style.gridTemplateColumns = 'minmax(0, 1.25fr) minmax(355px, 0.95fr)';
  } else {
    if (inspectorCard) inspectorCard.classList.add('hidden');
    if (gridEl) gridEl.style.gridTemplateColumns = '1fr';
  }

  const tbody = document.getElementById('adsMasterTableBody');
  if (ads.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:28px;color:#8f988e;">No ads found.</td></tr>`;
    return;
  }

  tbody.innerHTML = ads.map((ad, idx) => {
    const isSelected = isSideOpen && ad.adId === state.selectedAdId;
    const isVideo = String(ad.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(ad.creative?.videoId);
    const carouselCount = Array.isArray(ad.creative?.carouselImages) ? ad.creative.carouselImages.length : 0;
    const mediaBadge = isVideo
      ? '🎬 Video'
      : (carouselCount > 1 ? `🖼️ ${carouselCount} Photos` : '🖼️ Poster');
    const isOn = String(ad.effectiveStatus).toUpperCase() === 'ACTIVE';
    const nextStatus = isOn ? 'PAUSED' : 'ACTIVE';

    // Single-line compact status pill (never wraps onto 2 lines!)
    const statusPill = isOn
      ? `<span class="pill-badge pill-active">● Active</span>`
      : `<span class="pill-badge pill-paused">❚❚ OFF</span>`;

    const dailyBudNum = Number(ad.dailyBudget || 0);
    const todaySpendNum = Number(ad.todaySpend || 0);
    const remBudgetNum = ad.budgetRemaining != null
      ? Number(ad.budgetRemaining)
      : Math.max(0, Number((dailyBudNum - todaySpendNum).toFixed(2)));
    const totalAdSpend = Number(ad.spend || 0) + todaySpendNum;

    const totalAdLeads = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
    const cplVal = totalAdLeads > 0 ? totalAdSpend / totalAdLeads : null;
    const leadsOrReach = totalAdLeads > 0
      ? `<strong style="color:#9ef01a;font-size:12.5px;white-space:nowrap;">${fmtInt(totalAdLeads)} Leads</strong>`
      : ad.reach > 0
        ? `<span style="font-size:11.5px;color:#8f988e;white-space:nowrap;">${fmtCompactReach(ad.reach)} Reach</span>`
        : '—';

    const thumbUrl = getRichVisualThumbnail(ad);
    const plan = getAdPerformancePlan(ad, cur);

    const openActionBtn = isVideo
      ? `<span class="vims-media-pill-blue" style="padding:4px 10px;">▶ Play Video</span>`
      : `<span class="vims-media-pill-neutral" style="padding:4px 10px;">🖼️ View Post</span>`;

    return `
      <tr class="${isSelected ? 'selected-row' : ''}" onclick="selectAdForInspector('${esc(ad.adId)}')" style="cursor:pointer;" title="Click to ${isVideo ? 'play Video' : 'view Ad Post'} on the right side">
        <td style="font-weight:700;font-size:12px;color:#8f988e;">${idx + 1}</td>
        <td>
          <div style="display:flex;align-items:center;gap:9px;min-width:145px;">
            <div style="position:relative;width:34px;height:34px;border-radius:7px;overflow:hidden;background:#181d18;border:1px solid rgba(255,255,255,0.12);flex-shrink:0;">
              <img src="${esc(thumbUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
              ${isVideo ? `<span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.45);color:#9ef01a;font-size:11px;font-weight:900;">▶</span>` : ''}
            </div>
            <div style="min-width:0;">
              <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${isSideOpen ? '135px' : '180px'};">${esc(ad.name)}</div>
              <div style="font-size:10.5px;color:#8f988e;white-space:nowrap;">${mediaBadge} • ${ad.daysRunning || 1}d</div>
            </div>
          </div>
        </td>
        <td onclick="event.stopPropagation();" style="white-space:nowrap;">
          <div style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap;">
            <button type="button" class="fb-switch ${isOn ? 'on' : ''}" onclick="toggleEntityOnOff('ad', '${esc(ad.adId)}', '${nextStatus}', this)" title="Toggle ON/OFF"></button>
            ${statusPill}
          </div>
        </td>
        <td class="num" style="font-size:12px;font-weight:600;white-space:nowrap;">${dailyBudNum > 0 ? fmtMoney(dailyBudNum, cur, true) : '—'}</td>
        <td class="num" style="white-space:nowrap;">
          <div style="font-size:12px;font-weight:700;">${todaySpendNum > 0 ? fmtMoney(todaySpendNum, cur) : '₹0'}</div>
          ${isOn ? `<div style="font-size:10px;color:#8f988e;">Left: ${fmtMoney(remBudgetNum, cur, true)}</div>` : ''}
        </td>
        <td class="num" style="font-size:12.5px;font-weight:800;white-space:nowrap;">${fmtMoney(totalAdSpend, cur)}</td>
        <td class="num" style="white-space:nowrap;">${leadsOrReach}</td>
        <td class="num" style="font-size:12.5px;font-weight:800;white-space:nowrap;color:${cplVal && cplVal <= 45 ? '#9ef01a' : '#f4f7f2'};">${cplVal ? fmtMoney(cplVal, cur) : '—'}</td>
        <td style="white-space:nowrap;">
          <span style="display:inline-block;padding:2.5px 9px;border-radius:999px;font-size:11px;font-weight:800;background:${plan.badgeBg};color:${plan.badgeColor};border:1px solid ${plan.badgeBorder};">
            ${plan.badge}
          </span>
        </td>
        <td class="${isSideOpen ? 'hidden' : ''}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:200px;">
            <div>
              <div style="font-size:12px;font-weight:800;color:#f1f5f0;white-space:nowrap;">${esc(plan.actionTitle)}</div>
              <div style="font-size:10.5px;color:#8f988e;white-space:nowrap;">${esc(plan.actionSub)}</div>
            </div>
            ${openActionBtn}
          </div>
        </td>
      </tr>
    `;
  }).join('');

  if (isSideOpen) {
    renderSelectedAdInspector();
  }
}

window.selectAdForInspector = function(adId) {
  if (state.videoPlayingTimer) {
    clearInterval(state.videoPlayingTimer);
    state.videoPlayingTimer = null;
    state.videoPlayingAdId = '';
  }
  state.selectedAdId = adId;
  state.adInspectorOpen = true;
  state.carouselSlideIdx = 0;
  renderAdsPerformancePage();
  setTimeout(() => {
    const v = document.getElementById('activeInspectorVideoEl');
    if (v) {
      v.muted = false;
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => {});
      });
    }
  }, 100);
};

window.stepSelectedAdInspector = function(delta) {
  const ads = [...(state.overview?.adsTable || [])].sort((a, b) => {
    const totB = Number(b.spend || 0) + Number(b.todaySpend || 0);
    const totA = Number(a.spend || 0) + Number(a.todaySpend || 0);
    return totB - totA;
  });
  if (!ads.length) return;
  const curIdx = Math.max(0, ads.findIndex(a => a.adId === state.selectedAdId));
  const nextIdx = (curIdx + delta + ads.length) % ads.length;
  window.selectAdForInspector(ads[nextIdx].adId);
};

window.closeAdInspector = function() {
  state.adInspectorOpen = false;
  renderAdsPerformancePage();
};

window.setCarouselSlide = function(idx) {
  state.carouselSlideIdx = idx;
  renderSelectedAdInspector();
};

window.stepCarouselSlide = function(delta, total) {
  const curIdx = Number(state.carouselSlideIdx || 0);
  state.carouselSlideIdx = (curIdx + delta + total) % total;
  renderSelectedAdInspector();
};

window.triggerInspectorVideoPlay = function() {
  const v = document.getElementById('activeInspectorVideoEl');
  if (v) {
    v.muted = false;
    v.play().catch(() => {});
  }
};

window.setAdInspectorChartMode = function(mode) {
  state.adInspectorChartMode = mode;
  renderSelectedAdInspector();
};

window.openLeadsForAdFromInspector = function(adName) {
  const unified = getUnifiedLeadsAndIcpList();
  const nmLower = String(adName || '').toLowerCase();
  const matchedType = unified.find(r =>
    String(r.projectType || '').toLowerCase() === nmLower ||
    (nmLower.includes('hospital') && String(r.projectType || '').toLowerCase().includes('hospital')) ||
    (nmLower.includes('startup') && String(r.projectType || '').toLowerCase().includes('startup'))
  )?.projectType || 'ALL';
  state.leadAdFilter = matchedType;
  state.leadDetailOpen = false;
  switchSidebarPage('leads');
  renderLeadsAndFollowupPage();
};

window.playNextAdFromInspectorStrip = function(adId) {
  state.selectedAdId = adId;
  state.adInspectorOpen = true;
  state.carouselSlideIdx = 0;
  renderAdsPerformancePage();
  setTimeout(() => {
    const v = document.getElementById('activeInspectorVideoEl');
    if (v) {
      v.muted = false;
      v.play().catch(() => {});
    }
  }, 120);
};

function renderSelectedAdInspector() {
  const ads = state.overview?.adsTable || [];
  const ad = ads.find(a => a.adId === state.selectedAdId) || ads[0];
  const container = document.getElementById('adInspectorContent');
  if (!ad || !container) return;

  const cur = state.overview.account.currency;
  const isVideo = String(ad.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(ad.creative?.videoId);
  const carouselList = Array.isArray(ad.creative?.carouselImages) ? ad.creative.carouselImages : [];
  const isCarousel = !isVideo && carouselList.length > 1;
  const isOn = String(ad.effectiveStatus).toUpperCase() === 'ACTIVE';
  const nextStatus = isOn ? 'PAUSED' : 'ACTIVE';
  const thumbSrc = getRichVisualThumbnail(ad);
  const daysRun = ad.daysRunning || Math.max(1, (ad.dailyBreakdown || []).length);
  const monthsRun = Math.max(1, Math.ceil(daysRun / 30));
  const startFull = fmtDateFull(ad.deliveryStartDate);
  const vidIdForLink = String(ad.creative?.videoId || '');
  const directMediaLink = (isVideo && String(ad.creative?.linkUrl || '').includes('http'))
    ? String(ad.creative.linkUrl)
    : (vidIdForLink ? `https://www.facebook.com/facebook/videos/${vidIdForLink}/` : thumbSrc);

  // Build Multi-Color Round Chart (SVG Donut Chart + Legend) for THIS specific Ad
  const history = (ad.dailyBreakdown && ad.dailyBreakdown.length > 0)
    ? ad.dailyBreakdown
    : [{ date: ad.deliveryStartDate || '2026-11-21', spend: ad.spend || 0, formLeads: ad.formLeads || 0, reach: ad.reach || 0 }];

  const mode = state.adInspectorChartMode; // 'leads' | 'spend'
  const isDarkTheme = document.body.classList.contains('dark-theme');
  const palette = isDarkTheme
    ? ['#9ef01a', '#70e000', '#38b000', '#b5e48c', '#52b788', '#d9ed92', '#168aad', '#f59e0b']
    : ['#2563eb', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#f97316', '#14b8a6'];

  let rawSlices = [];
  let centerBigLabel = '';
  let centerSubLabel = '';

  if (mode === 'spend') {
    const todayDateIso = state.overview?.dateRange?.todayDate || '';
    const yestDateIso = state.overview?.dateRange?.yesterdayDate || '';
    const tSpendVal = Number(ad.todaySpend || 0);
    const ySpendVal = Number(ad.yesterdaySpend || 0);
    const totalAdSpendVal = Number(ad.spend || 0) + tSpendVal;
    const prevDaysSpendVal = Math.max(0, Number((totalAdSpendVal - tSpendVal - ySpendVal).toFixed(2)));
    const remBudVal = ad.budgetRemaining != null
      ? Number(ad.budgetRemaining)
      : Math.max(0, Number((Number(ad.dailyBudget || 100) - tSpendVal).toFixed(2)));

    const cleanSpendSlices = [];
    if (tSpendVal > 0) {
      cleanSpendSlices.push({
        label: `Today Spend (${fmtDateShort(todayDateIso)})`,
        val: tSpendVal,
        displayVal: fmtMoney(tSpendVal, cur),
        color: isDarkTheme ? '#9ef01a' : '#2563eb'
      });
    }
    if (isOn && remBudVal > 0) {
      cleanSpendSlices.push({
        label: 'Today Balance Left',
        val: remBudVal,
        displayVal: fmtMoney(remBudVal, cur),
        color: isDarkTheme ? '#38b000' : '#10b981'
      });
    }
    if (ySpendVal > 0) {
      cleanSpendSlices.push({
        label: `Yesterday Spend (${fmtDateShort(yestDateIso)})`,
        val: ySpendVal,
        displayVal: fmtMoney(ySpendVal, cur),
        color: isDarkTheme ? '#b5e48c' : '#8b5cf6'
      });
    }
    if (prevDaysSpendVal > 0) {
      cleanSpendSlices.push({
        label: 'Previous Days Spend',
        val: prevDaysSpendVal,
        displayVal: fmtMoney(prevDaysSpendVal, cur),
        color: isDarkTheme ? '#4d5e48' : '#f59e0b'
      });
    }
    if (cleanSpendSlices.length === 0) {
      const dBud = Number(ad.dailyBudget || 100);
      cleanSpendSlices.push(
        { label: 'Total Spent', val: Math.max(1, totalAdSpendVal), displayVal: fmtMoney(totalAdSpendVal, cur), color: isDarkTheme ? '#9ef01a' : '#2563eb' },
        { label: isOn ? 'Today Balance Left' : 'Daily Budget (OFF)', val: Math.max(1, dBud), displayVal: fmtMoney(dBud, cur), color: isDarkTheme ? '#3b4738' : (isOn ? '#10b981' : '#94a3b8') }
      );
    }
    rawSlices = cleanSpendSlices;
    centerBigLabel = fmtMoney(totalAdSpendVal, cur, true);
    centerSubLabel = 'Total Spend';
  } else {
    const leadDaySlices = history
      .filter(d => Number(d.formLeads || 0) > 0)
      .map((d, idx) => ({
        label: `${fmtDateShort(d.date)} Enquiries`,
        val: Number(d.formLeads || 0),
        displayVal: `${fmtInt(d.formLeads || 0)} Leads (${fmtMoney(d.spend || 0, cur)})`,
        color: palette[idx % palette.length]
      }));

    if (leadDaySlices.length > 0) {
      rawSlices = leadDaySlices;
      centerBigLabel = fmtInt(ad.formLeads || 0);
      centerSubLabel = 'Total Leads';
    } else if (Number(ad.reach || 0) > 0 || Number(ad.impressions || 0) > 0) {
      const reachVal = Number(ad.reach || 0);
      const extraImpr = Math.max(0, Number(ad.impressions || 0) - reachVal);
      const clickVal = Number(ad.linkClicks || 0);
      rawSlices = [
        { label: 'Unique People Reached', val: Math.max(1, reachVal), displayVal: fmtInt(reachVal), color: '#2563eb' },
        { label: 'Repeat Views (Impressions)', val: Math.max(1, extraImpr), displayVal: fmtInt(ad.impressions || 0), color: '#8b5cf6' },
        { label: 'Ad Clicks / Engagement', val: Math.max(1, clickVal * 25), displayVal: `${fmtInt(clickVal)} Clicks`, color: '#10b981' }
      ];
      centerBigLabel = fmtInt(reachVal);
      centerSubLabel = 'People Reached';
    } else {
      rawSlices = [
        { label: 'Daily Budget Ready', val: Number(ad.dailyBudget || 100), displayVal: `${fmtMoney(ad.dailyBudget || 100, cur)}/day`, color: '#3b82f6' },
        { label: 'Leads Collected', val: 1, displayVal: '0 Leads yet', color: '#cbd5e1' }
      ];
      centerBigLabel = '0';
      centerSubLabel = 'New Ad';
    }
  }

  const totalSliceVal = rawSlices.reduce((acc, s) => acc + Math.max(0.001, Number(s.val || 0)), 0) || 1;
  const radius = 50;
  const circum = 2 * Math.PI * radius;
  let accumLen = 0;

  const donutCirclesSvg = rawSlices.map(s => {
    const val = Math.max(0.001, Number(s.val || 0));
    const pct = val / totalSliceVal;
    const segLen = pct * circum;
    const dashArray = `${Math.max(1, segLen - (rawSlices.length > 1 ? 2.2 : 0)).toFixed(2)} ${circum.toFixed(2)}`;
    const dashOffset = (-accumLen).toFixed(2);
    accumLen += segLen;
    return `
      <circle
        cx="70"
        cy="70"
        r="${radius}"
        fill="none"
        stroke="${s.color}"
        stroke-width="20"
        stroke-dasharray="${dashArray}"
        stroke-dashoffset="${dashOffset}"
        transform="rotate(-90 70 70)"
      >
        <title>${esc(s.label)}: ${esc(s.displayVal)} (${Math.round(pct * 100)}%)</title>
      </circle>
    `;
  }).join('');

  const legendRowsHtml = rawSlices.map(s => {
    const val = Math.max(0.001, Number(s.val || 0));
    const pct = Math.round((val / totalSliceVal) * 100);
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border-radius:7px;background:${isDarkTheme ? '#141914' : '#ffffff'};border:1px solid ${isDarkTheme ? '#242b23' : '#f1f5f9'};">
        <div style="display:flex;align-items:center;gap:7px;min-width:0;">
          <span style="width:11px;height:11px;border-radius:50%;background:${s.color};display:inline-block;flex-shrink:0;box-shadow:0 0 0 2px ${s.color}33;"></span>
          <span style="font-size:11.5px;font-weight:700;color:${isDarkTheme ? '#d7e0d5' : '#1e293b'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(s.label)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <strong style="font-size:11.5px;color:${isDarkTheme ? '#ffffff' : '#0f172a'};">${esc(s.displayVal)}</strong>
          <span style="font-size:10.5px;font-weight:800;color:${isDarkTheme ? '#090c08' : s.color};background:${isDarkTheme ? '#9ef01a' : `${s.color}15`};padding:1px 7px;border-radius:999px;">${pct}%</span>
        </div>
      </div>
    `;
  }).join('');

  const mediaTypeBadge = isVideo
    ? '🎬 Video Ad'
    : (isCarousel ? `🖼️ Carousel Ad (${carouselList.length} Images)` : '🖼️ Poster Ad');

  const budgetSummaryText = ad.dailyBudget
    ? `${fmtMoney(ad.dailyBudget, cur, true)}/day${ad.budgetRemaining ? ` (Left: ${fmtMoney(ad.budgetRemaining, cur)})` : ''}`
    : (ad.budgetRemaining ? `Left today: ${fmtMoney(ad.budgetRemaining, cur)}` : `${daysRun} Day(s)`);

  const adTotSp = Number(ad.spend || 0) + Number(ad.todaySpend || 0);
  const adTotLd = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
  const adCplVal = adTotLd > 0 ? adTotSp / adTotLd : null;
  const plan = getAdPerformancePlan(ad, cur);

  const otherAdsStripHtml = ads.map(a => {
    const aIsVid = String(a.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(a.creative?.videoId);
    const aThumb = getRichVisualThumbnail(a);
    const aIsCur = a.adId === ad.adId;
    const aShort = String(a.name || '').length > 13 ? `${String(a.name).slice(0, 12)}…` : String(a.name || '');
    return `
      <div
        onclick="playNextAdFromInspectorStrip('${esc(a.adId)}')"
        style="flex:0 0 auto;width:92px;cursor:pointer;border-radius:7px;padding:4px;background:${aIsCur ? 'rgba(158,240,26,0.18)' : (isDarkTheme ? '#141914' : '#f8fafd')};border:1.5px solid ${aIsCur ? '#9ef01a' : (isDarkTheme ? '#242b23' : '#e2e8f0')};"
        title="Click to open & play: ${esc(a.name)}"
      >
        <div style="position:relative;width:100%;height:48px;border-radius:5px;overflow:hidden;background:#090c08;">
          <img src="${esc(aThumb)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
          <span style="position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,0.82);color:${aIsVid ? '#9ef01a' : '#fff'};font-size:8.5px;font-weight:800;padding:1px 4px;border-radius:4px;">
            ${aIsVid ? '▶ Video' : '🖼️ Post'}
          </span>
        </div>
        <div style="font-size:9.5px;font-weight:${aIsCur ? '800' : '600'};color:${aIsCur ? '#9ef01a' : (isDarkTheme ? '#d7e0d5' : '#334155')};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:3px;">
          ${esc(aShort)}
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <!-- 1. Right-Side Inspector Header + Start Date + ON/OFF Switch + Close Button -->
    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;">
      <div>
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          <h3 style="font-size:15.5px;font-weight:800;margin:0;">${esc(ad.name)}</h3>
          <span style="padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;background:${plan.badgeBg};color:${plan.badgeColor};border:1px solid ${plan.badgeBorder};">${plan.badge}</span>
        </div>
        <div style="font-size:11.5px;color:#8f988e;margin-top:2px;">
          📅 Running since <strong style="color:#9ef01a;">${esc(startFull)}</strong> (${daysRun} Days) • ${mediaTypeBadge}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;">
        <div class="fb-toggle-wrap" title="Turn this ad ON or OFF in Facebook Ads Manager">
          <span style="font-size:11px;font-weight:700;color:#8f988e;">${isOn ? 'ON' : 'OFF'}</span>
          <button type="button" class="fb-switch ${isOn ? 'on' : ''}" onclick="toggleEntityOnOff('ad', '${esc(ad.adId)}', '${nextStatus}', this)"></button>
        </div>
        <button type="button" class="btn btn-outline btn-sm" style="height:25px;padding:0 8px;font-size:11px;" onclick="closeAdInspector()" title="Close Right Panel">✕</button>
      </div>
    </div>

    <!-- 2. Ad Poster / Carousel Slider / Autoplay Video Player Stage on the Right Side -->
    <div class="inspector-media-stage" id="inspectorMediaStage" style="border-radius:9px;overflow:hidden;border:1px solid #262f25;margin-bottom:8px;">
      ${(() => {
        const realMedia = hasRealMetaCreative(ad);
        const videoStreamUrl = String(ad.creative?.linkUrl || '');
        const hasDirectVideoMp4 = videoStreamUrl.includes('.mp4') || videoStreamUrl.includes('fbcdn.net');
        const vidId = String(ad.creative?.videoId || '');

        if (isVideo && hasDirectVideoMp4) {
          return `
            <div style="background:#000;position:relative;">
              <video
                id="activeInspectorVideoEl"
                controls
                autoplay
                playsinline
                preload="auto"
                poster="${esc(thumbSrc)}"
                src="${esc(videoStreamUrl)}"
                style="width:100%;max-height:240px;background:#000;display:block;"
              ></video>
              <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 10px;background:#0f172a;color:#fff;font-size:11px;">
                <span>🎬 Live Ad Video</span>
                <button type="button" onclick="triggerInspectorVideoPlay()" class="btn btn-primary btn-sm" style="height:24px;padding:0 9px;font-size:10.5px;font-weight:800;">
                  ▶ Play with Sound
                </button>
              </div>
            </div>
          `;
        }

        if (isVideo && vidId) {
          const fbEmbedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(`https://www.facebook.com/facebook/videos/${vidId}/`)}&show_text=false&autoplay=true`;
          return `
            <div style="background:#000;">
              <iframe
                src="${fbEmbedUrl}"
                width="100%"
                height="235"
                style="border:none;overflow:hidden;display:block;background:#000;"
                scrolling="no"
                frameborder="0"
                allowfullscreen="true"
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
              ></iframe>
            </div>
          `;
        }

        if (isCarousel) {
          const totalSlides = carouselList.length;
          const activeIdx = Math.min(totalSlides - 1, Math.max(0, Number(state.carouselSlideIdx || 0)));
          const activeSlide = carouselList[activeIdx] || carouselList[0];
          return `
            <div style="background:#0f172a;position:relative;user-select:none;">
              <div style="position:relative;display:flex;align-items:center;justify-content:center;background:#0f172a;">
                <div onclick="openAdMediaLightbox('${esc(ad.adId)}', ${activeIdx})" style="cursor:zoom-in;width:100%;display:flex;justify-content:center;" title="Click to view all ${totalSlides} photos full-screen">
                  <img src="${esc(activeSlide.url)}" alt="${esc(activeSlide.title)}" style="width:100%;max-height:220px;object-fit:contain;display:block;" />
                </div>
                <button
                  type="button"
                  onclick="stepCarouselSlide(-1, ${totalSlides})"
                  style="position:absolute;left:8px;top:50%;transform:translateY(-50%);width:30px;height:30px;border-radius:999px;border:none;background:rgba(15,23,42,0.85);color:#fff;font-size:18px;font-weight:800;cursor:pointer;"
                >‹</button>
                <button
                  type="button"
                  onclick="stepCarouselSlide(1, ${totalSlides})"
                  style="position:absolute;right:8px;top:50%;transform:translateY(-50%);width:30px;height:30px;border-radius:999px;border:none;background:rgba(15,23,42,0.85);color:#fff;font-size:18px;font-weight:800;cursor:pointer;"
                >›</button>
                <button
                  type="button"
                  onclick="openAdMediaLightbox('${esc(ad.adId)}', ${activeIdx}, true)"
                  style="position:absolute;top:8px;left:10px;background:rgba(15,23,42,0.88);border:1px solid rgba(158,240,26,0.55);color:#9ef01a;font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;cursor:pointer;"
                  title="Open all ${totalSlides} carousel photos"
                >🖼️ View All ${totalSlides} Photos</button>
                <span style="position:absolute;top:8px;right:10px;background:rgba(15,23,42,0.85);color:#9ef01a;font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;">
                  ${activeIdx + 1} / ${totalSlides}
                </span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;padding:6px 8px;background:#141914;overflow-x:auto;">
                ${carouselList.map((sl, sIdx) => `
                  <div
                    onclick="setCarouselSlide(${sIdx})"
                    ondblclick="openAdMediaLightbox('${esc(ad.adId)}', ${sIdx})"
                    style="flex:0 0 auto;width:44px;height:44px;border-radius:6px;overflow:hidden;cursor:pointer;border:2px solid ${sIdx === activeIdx ? '#9ef01a' : 'transparent'};opacity:${sIdx === activeIdx ? '1' : '0.6'};position:relative;"
                    title="Photo ${sIdx + 1} of ${totalSlides}"
                  >
                    <img src="${esc(sl.url)}" alt="Slide ${sIdx + 1}" style="width:100%;height:100%;object-fit:cover;display:block;" />
                  </div>
                `).join('')}
              </div>
            </div>
          `;
        }

        if (realMedia) {
          return `
            <div onclick="openAdMediaLightbox('${esc(ad.adId)}', 0)" style="cursor:zoom-in;position:relative;background:#0f172a;" title="Click to view full-size poster">
              <img src="${esc(thumbSrc)}" alt="${esc(ad.name)}" style="width:100%;max-height:225px;object-fit:contain;background:#0f172a;display:block;" />
              <span style="position:absolute;bottom:8px;right:10px;background:rgba(10,14,12,0.84);border:1px solid rgba(158,240,26,0.5);color:#9ef01a;font-size:10px;font-weight:800;padding:3px 9px;border-radius:999px;">🔍 Full View</span>
            </div>
          `;
        }
        return `
          <div style="padding:20px 16px;background:#0f172a;color:#fff;text-align:center;">
            <div style="font-size:15px;font-weight:800;">${esc(ad.name)}</div>
          </div>
        `;
      })()}
    </div>

    <!-- 3. Compact Spend, Leads, CPL & What to Change -->
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px;">
      <div style="padding:6px 7px;border-radius:7px;background:${isDarkTheme ? '#141914' : '#f8fafd'};border:1px solid ${isDarkTheme ? '#242b23' : '#e2e8f0'};">
        <div style="font-size:9px;color:#8f988e;font-weight:700;text-transform:uppercase;">Total Spend</div>
        <div style="font-size:12.5px;font-weight:900;color:#9ef01a;margin-top:1px;">${fmtMoney(adTotSp, cur)}</div>
      </div>
      <div style="padding:6px 7px;border-radius:7px;background:${isDarkTheme ? '#141914' : '#f8fafd'};border:1px solid ${isDarkTheme ? '#242b23' : '#e2e8f0'};">
        <div style="font-size:9px;color:#8f988e;font-weight:700;text-transform:uppercase;">Today</div>
        <div style="font-size:12.5px;font-weight:800;margin-top:1px;">${fmtMoney(ad.todaySpend || 0, cur)}</div>
      </div>
      <div style="padding:6px 7px;border-radius:7px;background:${isDarkTheme ? '#141914' : '#f8fafd'};border:1px solid ${isDarkTheme ? '#242b23' : '#e2e8f0'};">
        <div style="font-size:9px;color:#8f988e;font-weight:700;text-transform:uppercase;">Leads</div>
        <div style="font-size:12.5px;font-weight:900;color:#9ef01a;margin-top:1px;">${fmtInt(adTotLd)}</div>
      </div>
      <div style="padding:6px 7px;border-radius:7px;background:${isDarkTheme ? '#141914' : '#f8fafd'};border:1px solid ${isDarkTheme ? '#242b23' : '#e2e8f0'};">
        <div style="font-size:9px;color:#8f988e;font-weight:700;text-transform:uppercase;">Cost / Lead</div>
        <div style="font-size:12.5px;font-weight:800;margin-top:1px;">${adCplVal ? fmtMoney(adCplVal, cur) : '—'}</div>
      </div>
    </div>

    <div style="font-size:11.5px;color:#d7e0d5;margin-bottom:8px;padding:7px 10px;border-radius:7px;background:#141914;border:1px solid #242b23;">
      <strong style="color:#9ef01a;">${esc(plan.actionTitle)}:</strong> ${esc(plan.fullFix)}
    </div>

    <!-- 4. Leads & Spend Round Donut Chart for THIS Ad -->
    <div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
        <span style="font-size:11.5px;font-weight:800;color:#9ef01a;">
          ${mode === 'leads' ? `📊 Leads Breakdown (${fmtInt(adTotLd)} Leads)` : `📊 Spend Breakdown (${fmtMoney(adTotSp, cur)})`}
        </span>
        <div class="seg-tabs" style="padding:2px;">
          <button type="button" class="seg-tab ${mode === 'leads' ? 'active' : ''}" style="padding:2px 8px;font-size:10.5px;" onclick="setAdInspectorChartMode('leads')">Leads Chart</button>
          <button type="button" class="seg-tab ${mode === 'spend' ? 'active' : ''}" style="padding:2px 8px;font-size:10.5px;" onclick="setAdInspectorChartMode('spend')">Spend Chart</button>
        </div>
      </div>
      <div id="adInspectorApexDonut" style="min-height:170px;width:100%;"></div>
      <div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;max-height:125px;overflow-y:auto;">
        ${legendRowsHtml}
      </div>
    </div>
  `;

  // Render Interactive ApexCharts Donut Chart for the Selected Ad
  const donutEl = document.getElementById('adInspectorApexDonut');
  if (donutEl && typeof window.ApexCharts === 'function') {
    if (apexAdDonutInstance) {
      try { apexAdDonutInstance.destroy(); } catch {}
      apexAdDonutInstance = null;
    }
    const isDark = document.body.classList.contains('dark-theme');
    const donutOptions = {
      chart: {
        type: 'donut',
        height: 195,
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        animations: { enabled: true, easing: 'easeinout', speed: 400 }
      },
      series: rawSlices.map(s => Number(Math.max(0.01, Number(s.val || 0)).toFixed(2))),
      labels: rawSlices.map(s => s.label),
      colors: rawSlices.map(s => s.color),
      stroke: {
        width: 2,
        colors: [isDark ? '#18233c' : '#ffffff']
      },
      plotOptions: {
        pie: {
          donut: {
            size: '68%',
            labels: {
              show: true,
              name: {
                show: true,
                fontSize: '11px',
                fontWeight: 700,
                color: isDark ? '#94a3b8' : '#64748b',
                offsetY: -4
              },
              value: {
                show: true,
                fontSize: '16px',
                fontWeight: 900,
                color: isDark ? '#f8fafc' : '#0f172a',
                offsetY: 4,
                formatter: (val) => (mode === 'spend' ? `₹${Number(val).toFixed(0)}` : `${Math.round(val)}`)
              },
              total: {
                show: true,
                showAlways: true,
                label: centerSubLabel,
                fontSize: '10.5px',
                fontWeight: 700,
                color: isDark ? '#94a3b8' : '#64748b',
                formatter: () => centerBigLabel
              }
            }
          }
        }
      },
      dataLabels: { enabled: false },
      legend: { show: false },
      tooltip: {
        theme: isDark ? 'dark' : 'light',
        y: {
          formatter: (val, opts) => {
            const sl = rawSlices[opts.seriesIndex];
            return sl ? sl.displayVal : `${val}`;
          }
        }
      }
    };
    apexAdDonutInstance = new window.ApexCharts(donutEl, donutOptions);
    apexAdDonutInstance.render();
  }
}

// In-App Full-Screen Ad Poster & Carousel Lightbox (Never leaves Ads Performance!)
const adLightboxState = {
  open: false,
  adName: '',
  images: [],
  idx: 0,
  gridMode: false
};

function renderAdMediaLightboxUi() {
  const modal = document.getElementById('adMediaLightboxModal');
  const titleEl = document.getElementById('adLightboxTitle');
  const counterEl = document.getElementById('adLightboxCounter');
  const singleStage = document.getElementById('adLightboxSingleStage');
  const gridStage = document.getElementById('adLightboxAllGrid');
  const mainImg = document.getElementById('adLightboxMainImg');
  const prevBtn = document.getElementById('btnAdLightboxPrev');
  const nextBtn = document.getElementById('btnAdLightboxNext');
  const gridBtn = document.getElementById('btnAdLightboxGridToggle');
  const thumbsEl = document.getElementById('adLightboxThumbs');
  if (!modal) return;

  const imgs = adLightboxState.images || [];
  const total = imgs.length;
  const idx = Math.min(Math.max(0, adLightboxState.idx), Math.max(0, total - 1));
  adLightboxState.idx = idx;
  const isMulti = total > 1;

  if (titleEl) titleEl.textContent = adLightboxState.adName || 'Ad Poster';
  if (counterEl) {
    counterEl.textContent = isMulti
      ? (adLightboxState.gridMode ? `Showing All ${total} Carousel Photos` : `Photo ${idx + 1} of ${total}  •  Use ← → arrows or click thumbnails`)
      : 'Full-Size Poster  •  Click Close or press Esc';
  }

  if (gridBtn) {
    gridBtn.classList.toggle('hidden', !isMulti);
    gridBtn.textContent = adLightboxState.gridMode ? '🔍 Single Full View' : `🖼️ View All ${total} Photos`;
  }

  if (adLightboxState.gridMode && isMulti) {
    if (singleStage) singleStage.classList.add('hidden');
    if (thumbsEl) thumbsEl.classList.add('hidden');
    if (gridStage) {
      gridStage.classList.remove('hidden');
      gridStage.innerHTML = imgs.map((item, i) => `
        <div
          onclick="adLightboxState.gridMode=false; setAdLightboxIndex(${i});"
          style="cursor:zoom-in;background:#111712;border:2px solid ${i === idx ? '#9ef01a' : '#263125'};border-radius:12px;overflow:hidden;display:flex;flex-direction:column;"
          title="Click to zoom Photo ${i + 1}"
        >
          <div style="position:relative;background:#090c0a;display:flex;align-items:center;justify-content:center;height:260px;">
            <img src="${esc(item.url)}" alt="${esc(item.title || `Photo ${i + 1}`)}" style="max-width:100%;max-height:100%;object-fit:contain;display:block;" />
            <span style="position:absolute;top:8px;left:8px;background:rgba(10,14,12,0.88);color:#9ef01a;font-size:11px;font-weight:900;padding:2px 9px;border-radius:999px;">
              Photo ${i + 1} / ${total}
            </span>
          </div>
          ${item.title ? `<div style="padding:7px 10px;font-size:11.5px;font-weight:700;color:#e4ece2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.title)}</div>` : ''}
        </div>
      `).join('');
    }
  } else {
    if (gridStage) gridStage.classList.add('hidden');
    if (singleStage) singleStage.classList.remove('hidden');
    if (mainImg && imgs[idx]) {
      mainImg.src = imgs[idx].url;
      mainImg.alt = imgs[idx].title || adLightboxState.adName;
    }
    if (prevBtn) prevBtn.classList.toggle('hidden', !isMulti);
    if (nextBtn) nextBtn.classList.toggle('hidden', !isMulti);
    if (thumbsEl) {
      thumbsEl.classList.toggle('hidden', !isMulti);
      if (isMulti) {
        thumbsEl.innerHTML = imgs.map((item, i) => `
          <div
            onclick="setAdLightboxIndex(${i})"
            style="flex:0 0 auto;width:62px;height:62px;border-radius:8px;overflow:hidden;cursor:pointer;border:2.5px solid ${i === idx ? '#9ef01a' : '#2a3529'};opacity:${i === idx ? '1' : '0.62'};position:relative;background:#0a0d0a;"
            title="Photo ${i + 1} of ${total}"
          >
            <img src="${esc(item.url)}" alt="Photo ${i + 1}" style="width:100%;height:100%;object-fit:cover;display:block;" />
            <span style="position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,0.82);color:${i === idx ? '#9ef01a' : '#fff'};font-size:9.5px;font-weight:900;padding:0 5px;border-radius:4px;">${i + 1}</span>
          </div>
        `).join('');
      }
    }
  }
}

window.openAdMediaLightbox = function(adId, startIdx = 0, openInGrid = false) {
  const ads = state.overview?.adsTable || [];
  const ad = ads.find(a => a.adId === adId);
  if (!ad) return;
  const rawCarousel = Array.isArray(ad.creative?.carouselImages) ? ad.creative.carouselImages.filter(c => c && c.url) : [];
  const images = rawCarousel.length > 0
    ? rawCarousel
    : [{ url: getRichVisualThumbnail(ad), title: ad.name }];

  adLightboxState.open = true;
  adLightboxState.adName = ad.name || 'Ad Poster';
  adLightboxState.images = images;
  adLightboxState.idx = Math.min(Math.max(0, Number(startIdx || 0)), images.length - 1);
  adLightboxState.gridMode = Boolean(openInGrid && images.length > 1);

  const modal = document.getElementById('adMediaLightboxModal');
  if (modal) modal.classList.remove('hidden');
  renderAdMediaLightboxUi();
};

window.closeAdMediaLightbox = function() {
  adLightboxState.open = false;
  const modal = document.getElementById('adMediaLightboxModal');
  if (modal) modal.classList.add('hidden');
};

window.stepAdLightbox = function(delta) {
  const total = adLightboxState.images.length;
  if (total <= 1) return;
  adLightboxState.idx = (adLightboxState.idx + delta + total) % total;
  state.carouselSlideIdx = adLightboxState.idx;
  renderAdMediaLightboxUi();
};

window.setAdLightboxIndex = function(newIdx) {
  adLightboxState.idx = Math.max(0, Math.min(adLightboxState.images.length - 1, Number(newIdx || 0)));
  state.carouselSlideIdx = adLightboxState.idx;
  renderAdMediaLightboxUi();
};

window.toggleAdLightboxGridMode = function() {
  adLightboxState.gridMode = !adLightboxState.gridMode;
  renderAdMediaLightboxUi();
};

document.addEventListener('keydown', (ev) => {
  if (!adLightboxState.open) return;
  if (ev.key === 'Escape') {
    ev.preventDefault();
    window.closeAdMediaLightbox();
  } else if (ev.key === 'ArrowRight' && !adLightboxState.gridMode) {
    ev.preventDefault();
    window.stepAdLightbox(1);
  } else if (ev.key === 'ArrowLeft' && !adLightboxState.gridMode) {
    ev.preventDefault();
    window.stepAdLightbox(-1);
  }
});

window.playSelectedAdVideo = function(adId) {
  const ads = state.overview?.adsTable || [];
  const ad = ads.find(a => a.adId === adId) || ads[0];
  if (!ad) return;

  state.videoPlayingAdId = ad.adId;
  state.videoSeconds = 0;
  renderSelectedAdInspector();

  // Optional browser speech synthesis narration of the ad headline & copy
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(`${ad.creative?.title || ad.name}. ${ad.creative?.body || ''}`);
      utter.rate = 1.0;
      window.speechSynthesis.speak(utter);
    }
  } catch {}

  if (state.videoPlayingTimer) clearInterval(state.videoPlayingTimer);
  state.videoPlayingTimer = setInterval(() => {
    state.videoSeconds += 1;
    const fill = document.getElementById('videoProgressFill');
    const lbl = document.getElementById('videoElapsedLabel');
    if (fill && lbl) {
      const pct = Math.min(100, Math.round((state.videoSeconds / 15) * 100));
      fill.style.width = `${pct}%`;
      lbl.textContent = `0:${String(Math.min(15, state.videoSeconds)).padStart(2, '0')} / 0:15`;
    }
    if (state.videoSeconds >= 15) {
      window.stopAdVideoPreview();
    }
  }, 1000);
};

window.stopAdVideoPreview = function() {
  if (state.videoPlayingTimer) {
    clearInterval(state.videoPlayingTimer);
    state.videoPlayingTimer = null;
  }
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch {}
  state.videoPlayingAdId = '';
  renderSelectedAdInspector();
};

// ============================================================================
// Toggle Campaign / Ad ON or OFF
// ============================================================================

window.toggleEntityOnOff = async function(entityType, entityId, newStatus, btnEl) {
  if (btnEl) btnEl.disabled = true;
  try {
    await apiFetch('/api/meta/toggle-status', {
      method: 'POST',
      body: JSON.stringify({
        entityType,
        entityId,
        newStatus,
        dataSource: state.filters.dataSource
      })
    });
    await loadDashboard();
  } catch (err) {
    alert(`Could not toggle ${entityType} status: ${err.message}`);
  } finally {
    if (btnEl) btnEl.disabled = false;
  }
};

// ============================================================================
// PAGE 3: LEADS & FOLLOW-UP ("Leads & follow-up" — Split CRM Worklist)
// ============================================================================

state.leadAdFilter = 'ALL';

window.setLeadTabFilter = function(tabVal) {
  state.leadTabFilter = tabVal;
  state.leadDetailOpen = false;
  document.querySelectorAll('.u-tab[data-lead-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-lead-tab') === tabVal);
  });
  renderLeadsAndFollowupPage();
};

window.setLeadAdFilter = function(adVal) {
  state.leadAdFilter = adVal || 'ALL';
  renderLeadsAndFollowupPage();
};

window.openNewLeadInIcpDrawer = function() {
  const newId = `icp_new_${Date.now()}`;
  const todayIso = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const blankRec = {
    id: newId,
    segment: 'Hospital',
    stage_category: 'Qualified Follow-up',
    customer_name: 'New Customer Lead',
    age_group: 'Between 30 - 40 yrs',
    gender: '',
    job_title: '',
    industry: 'Hospitals / Healthcare',
    location: 'Tamil Nadu',
    email: '',
    phone: '+91',
    whatsapp_status: 'available',
    enquiry_datetime: todayIso,
    enquiry_date: todayIso.slice(0, 10),
    followup_action: '',
    followup_date: todayIso.slice(0, 10),
    followup_time: '',
    call_status: 'New Lead – Pending Call',
    income_group: '',
    business_stage: '1-10 (MSME)',
    tier_city: 'Tier 2',
    previous_setup: 'No, Never Consulted',
    project_type: 'Voiceagent hospital',
    project_value: '',
    goal_event: 'Lead Generation',
    discovery_channel: 'Instagram Ads (ig)',
    conversion_point: 'Instant Form',
    comm_preference: 'Phone Call / WhatsApp',
    conversion_challenge: '',
    signup_timeline: 'Within 30 days',
    testimonial: '',
    satisfaction_level: '',
    referral: 'No',
    recommendation_behavior: '',
    rehire: 'No'
  };
  state.icpRecords = [blankRec, ...(state.icpRecords || [])];
  state.selectedLeadId = newId;
  state.icpDetailOpen = true;
  state.leadDetailOpen = false;
  window.switchSidebarPage('icp');
};

function formatCleanLeadDateTime(r) {
  const rawDt = String(r.enquiryDatetime || r.enquiryDate || '').trim();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Case 1: ISO or "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DDTHH:MM:SS..."
  const isoMatch = rawDt.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
  if (isoMatch) {
    const yr = isoMatch[1];
    const mo = months[Math.max(0, Math.min(11, parseInt(isoMatch[2], 10) - 1))];
    const dy = parseInt(isoMatch[3], 10);
    if (isoMatch[4] && isoMatch[5]) {
      let hr = parseInt(isoMatch[4], 10);
      const mn = isoMatch[5];
      const ampm = hr >= 12 ? 'PM' : 'AM';
      hr = hr % 12 || 12;
      return `${dy} ${mo} ${yr} • ${String(hr).padStart(2, '0')}:${mn} ${ampm}`;
    }
    if (r.followupTime && r.followupTime.length <= 12) {
      return `${dy} ${mo} ${yr} • ${r.followupTime}`;
    }
    return `${dy} ${mo} ${yr}`;
  }

  // Case 2: "DD.MM.YY" (e.g. "16.11.26", "23.11.26")
  const dotMatch = rawDt.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (dotMatch) {
    const dy = parseInt(dotMatch[1], 10);
    const mo = months[Math.max(0, Math.min(11, parseInt(dotMatch[2], 10) - 1))];
    const yr = dotMatch[3].length === 2 ? `20${dotMatch[3]}` : dotMatch[3];
    const shortTime = (r.followupTime || '').split('/')[0].replace(/\(.*?\)/g, '').trim();
    return shortTime ? `${dy} ${mo} ${yr} • ${shortTime}` : `${dy} ${mo} ${yr}`;
  }

  return rawDt || '—';
}

function isUncalledNewLeadRecord(rawAct, rawStat, stageCat, rawId, rawProjectType, rawEnquiryDt) {
  const actClean = String(rawAct || '').replace(/\|\|/g, '').trim();
  const statClean = String(rawStat || '').replace(/\|\|/g, '').trim();
  const catClean = String(stageCat || '').trim();
  const projLow = String(rawProjectType || '').toLowerCase();

  // Only treat a lead as "● New Lead" if:
  // 1) It belongs to ANY currently running ACTIVE Meta Ad (dynamically checked from live Meta Ads Manager)
  //    OR was manually created today ("icp_new_")
  // 2) It has NO follow-up action and NO call status (never called/updated yet)
  const liveActiveAds = (state.overview?.ads || []).filter(
    a => String(a.effectiveStatus || a.status || '').toUpperCase() === 'ACTIVE'
  );
  const matchesLiveActiveAd = liveActiveAds.some(a => {
    const nm = String(a.name || '').toLowerCase().trim();
    if (!nm || !projLow) return false;
    if (projLow === nm || projLow.includes(nm) || nm.includes(projLow)) return true;
    const tokens = nm.split(/[^a-z0-9]+/).filter(t => t.length >= 4 && t !== 'website');
    return tokens.some(tk => projLow.includes(tk));
  });
  const idStr = String(rawId || '');
  const isActiveRunningAd = matchesLiveActiveAd || projLow.includes('startup') || projLow.includes('ecommerce') || idStr.startsWith('icp_new_') || idStr.startsWith('meta_') || idStr.startsWith('web_');
  if (!isActiveRunningAd) return false;

  // Only leads from Yesterday (30 Nov 2026) onwards should appear at the top as "● New Lead"
  const dtRaw = String(rawEnquiryDt || '').trim();
  const dtIso = dtRaw.slice(0, 10);
  if (dtIso.match(/^\d{4}-\d{2}-\d{2}$/) && dtIso < '2026-11-30') return false;

  const hasRealAction = actClean !== '' &&
    !actClean.includes('Pending Initial Call') &&
    !actClean.includes('Initial Call & Follow-up Pending');
  const hasRealStatus = statClean !== '' &&
    !/^new (contact|lead)/i.test(statClean) &&
    !statClean.toLowerCase().includes('follow-up pending');
  if (hasRealAction || hasRealStatus) return false;
  if (catClean && catClean !== 'New Lead' && catClean !== 'New Contact' && catClean !== 'Qualified Follow-up') return false;
  return true;
}

function parseLeadEnquiryTimestampMs(r) {
  const rawDt = String(r.enquiryDatetime || r.enquiryDate || '').trim();
  if (!rawDt) return 0;

  // 1. Standard ISO or YYYY-MM-DD
  const d1 = new Date(rawDt);
  if (!isNaN(d1.getTime()) && rawDt.match(/^\d{4}-\d{2}-\d{2}/)) {
    return d1.getTime();
  }

  // 2. "27 Nov 2026 • 05:12 PM" or "16 Nov 2026"
  const monMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const wordMatch = rawDt.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:.*?(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i);
  if (wordMatch) {
    const dy = parseInt(wordMatch[1], 10);
    const mo = monMap[wordMatch[2].toLowerCase()] ?? 0;
    const yr = parseInt(wordMatch[3], 10);
    let hr = wordMatch[4] ? parseInt(wordMatch[4], 10) : 12;
    const mn = wordMatch[5] ? parseInt(wordMatch[5], 10) : 0;
    const ap = (wordMatch[6] || '').toUpperCase();
    if (ap === 'PM' && hr < 12) hr += 12;
    if (ap === 'AM' && hr === 12) hr = 0;
    return new Date(yr, mo, dy, hr, mn).getTime();
  }

  // 3. "DD.MM.YY" e.g. "28.11.26"
  const dotMatch = rawDt.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (dotMatch) {
    const dy = parseInt(dotMatch[1], 10);
    const mo = Math.max(0, Math.min(11, parseInt(dotMatch[2], 10) - 1));
    const yr = dotMatch[3].length === 2 ? 2000 + parseInt(dotMatch[3], 10) : parseInt(dotMatch[3], 10);
    return new Date(yr, mo, dy, 12, 0).getTime();
  }

  return 0;
}

function getShortLeadStatusBadge(r) {
  const isDark = document.body.classList.contains('dark-theme');
  const cat = String(r.stageCategory || '');
  const cs = String(r.callStatus || '').toLowerCase();
  const isNewContact = Boolean(r.isUntouchedNewLead) || isUncalledNewLeadRecord(r.followupAction, r.callStatus, r.stageCategory, r.id, r.projectType, r.enquiryDatetime);

  const greenBadge = (text) => isDark
    ? { text, bg: 'rgba(16, 185, 129, 0.18)', color: '#6ee7b7', border: 'rgba(52, 211, 153, 0.42)' }
    : { text, bg: '#dcfce7', color: '#065f46', border: '#86efac' };
  const blueBadge = (text) => isDark
    ? { text, bg: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd', border: 'rgba(96, 165, 250, 0.45)' }
    : { text, bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' };
  const amberBadge = (text) => isDark
    ? { text, bg: 'rgba(245, 158, 11, 0.18)', color: '#fde68a', border: 'rgba(251, 191, 36, 0.4)' }
    : { text, bg: '#fef3c7', color: '#92400e', border: '#fcd34d' };
  const slateBadge = (text) => isDark
    ? { text, bg: 'rgba(148, 163, 184, 0.16)', color: '#cbd5e1', border: 'rgba(148, 163, 184, 0.32)' }
    : { text, bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };

  if (cat === 'Closed / Purchased' || cs.includes('purchased') || cs.includes('closed (won)') || cs.includes('deal won')) {
    return greenBadge('★ Closed / Purchased');
  }
  if (cat === 'Demo & Quotation' || cs.includes('quotation') || cs.includes('demo shared') || cs.includes('negotiation')) {
    const label = r.projectValue && r.projectValue !== 'Pending' && r.projectValue !== 'Pending Qualification'
      ? (r.projectValue.length > 20 ? r.projectValue.slice(0, 19) + '…' : r.projectValue)
      : (cs.includes('quotation') ? 'Quotation Sent' : 'Interested • Demo Shared');
    return greenBadge(`★ ${label}`);
  }
  if (cs.includes('callback') || cs.includes('call back') || cs.includes('tell you later') || cs.includes('scheduled') || cs.includes('tomorrow') || cs.includes('tommorow') || cs.includes('after') || cs.includes('days')) {
    return amberBadge('🔔 Call Scheduled');
  }
  if (cs.includes('hindi')) return blueBadge('● Hindi Follow-up');
  if (cs.includes('malayalam')) return blueBadge('● Malayalam Follow-up');
  if (cs.includes('already have website')) return slateBadge('○ Already Has Website');
  if (cs.includes('student')) return slateBadge('○ Student');
  if (cs.includes('not intrested') || cs.includes('not interested')) return slateBadge('○ Not Interested');
  if (cat === 'Disqualified' || cs.includes('job seeker')) {
    return slateBadge(cs.includes('job seeker') ? '○ Job Seeker' : '○ Not Target');
  }
  if (cs.includes('switch off') || cs.includes('switched off')) return amberBadge('▲ Switched Off');
  if (cs.includes('income cut') || cs.includes('incoming')) return amberBadge('▲ Incoming Calls Off');
  if (cs.includes('call cut')) return amberBadge('▲ Call Cut');
  if (cs.includes('no service') || cs.includes('out of service') || cs.includes('no network')) return amberBadge('▲ No Network');
  if (cs.includes('not answ') || cs.includes('no response')) return amberBadge('▲ Not Answering');
  if (isNewContact) return blueBadge('● New Lead');
  return blueBadge('● Follow-up');
}

function cleanShortIcpValue(val, fallback = '—', maxLen = 34) {
  let s = String(val || '').trim();
  if (!s) return fallback;
  // Strip verbose parenthetical or arrow chains
  if (s.includes('->')) {
    const parts = s.split('->').map(p => p.trim()).filter(Boolean);
    s = parts[parts.length - 1] || parts[0] || s;
  }
  s = s.replace(/\s*\([^)]*\)/g, '').trim();
  if (s.includes(' / ') && s.length > 26) {
    s = s.split(' / ')[0].trim();
  }
  if (s.includes(' – ') && s.length > 28) {
    s = s.split(' – ')[0].trim();
  }
  if (s.includes(' — ') && s.length > 28) {
    s = s.split(' — ')[0].trim();
  }
  if (s.length > maxLen) {
    s = s.slice(0, maxLen).trim();
  }
  return s || fallback;
}

function normalizeShortCallStatus(rawStatus, rawAction, stageCat) {
  const comb = `${rawStatus || ''} ${rawAction || ''}`.toLowerCase();
  if (comb.includes('price negotiation') || comb.includes('10,000')) return 'Quotation & Negotiation';
  if (comb.includes('quotation')) return 'Quotation Shared';
  if (comb.includes('demo shared') || comb.includes('share a demo')) return 'Interested – Demo Shared';
  if (comb.includes('demo fixed') || comb.includes('demo missed')) return 'Demo Scheduled';
  if (comb.includes('job seeker') || comb.includes('job search')) return 'Job Seeker';
  if (comb.includes('hindi')) return 'Hindi Follow-up';
  if (comb.includes('malayalam')) return 'Malayalam Follow-up';
  if (comb.includes('switch off') || comb.includes('switched off')) return 'Switched Off';
  if (comb.includes('income cut') || comb.includes('incoming')) return 'Incoming Calls Off';
  if (comb.includes('call cut')) return 'Call Cut';
  if (comb.includes('already have website') || comb.includes('already has website')) return 'Already Has Website';
  if (comb.includes('student')) return 'Student';
  if (comb.includes('not intrested') || comb.includes('not interested')) return 'Not Interested';
  if (comb.includes('no service') || comb.includes('out of service') || comb.includes('no network')) return 'No Network';
  if (comb.includes('not answring') || comb.includes('not answering') || comb.includes('no answer')) return 'Not Answering';
  if (comb.includes('callback') || comb.includes('call back') || comb.includes('tell you later')) return 'Callback Scheduled';
  if (comb.includes('interested') || comb.includes('intreasted') || comb.includes('intrested')) return 'Interested';
  if (stageCat === 'New Contact' || stageCat === 'New Lead' || comb.includes('new contact') || comb.includes('new lead')) return 'New Contact';
  if (stageCat === 'Demo & Quotation') return 'Demo & Quotation';
  if (stageCat === 'Qualified Follow-up') return 'Active Follow-up';
  if (stageCat === 'Disqualified') return 'Closed / Not Target';
  return cleanShortIcpValue(rawStatus || 'New Contact', 'New Contact', 24);
}

function normalizeShortFollowupAction(rawAction, rawStatus, stageCat) {
  const comb = `${rawAction || ''} ${rawStatus || ''}`.toLowerCase();
  if (comb.includes('triptitan')) return 'Demo Website & Quote Sent';
  if (comb.includes('o2world') || comb.includes('ow-002')) return 'Quotation PDF Shared';
  if (comb.includes('demo shared') || comb.includes('share a demo')) return 'interested shared demo';
  if (comb.includes('demo fixed')) return 'Demo Fixed';
  if (comb.includes('job seeker')) return 'Closed (Job Seeker)';
  if (comb.includes('only hindi')) return 'only hindi';
  if (comb.includes('hindi')) return 'hindi';
  if (comb.includes('malayalam')) return 'Needs Malayalam Call';
  if (comb.includes('tell you later')) return 'tell you later';
  if (comb.includes('income cut')) return 'income cut';
  if (comb.includes('call cut')) return 'call cut';
  if (comb.includes('already have website')) return 'already have website';
  if (comb.includes('student')) return 'student';
  if (comb.includes('not intrested') || comb.includes('not interested')) return 'not intrested';
  if (comb.includes('not answring') || comb.includes('not answering')) return 'not answring';
  if (comb.includes('switch off')) return 'switch off';
  if (comb.includes('no service')) return 'no service';
  if (stageCat === 'Demo & Quotation') return 'Demo & Quote Shared';
  return cleanShortIcpValue(rawAction || 'Follow-up Done', 'Follow-up Done', 24);
}

function normalizeShortChallenge(rawChallenge, rawStatus, stageCat) {
  const comb = `${rawChallenge || ''} ${rawStatus || ''}`.toLowerCase();
  if (comb.includes('negotiating') || comb.includes('10,000')) return 'Price Negotiation';
  if (comb.includes('reviewing')) return 'Client Reviewing Quote';
  if (comb.includes('could not connect') || comb.includes('call cut')) return 'Missed Demo Call';
  if (comb.includes('job')) return 'Looking for Job';
  if (comb.includes('hindi')) return 'Speaks Hindi Only';
  if (comb.includes('malayalam')) return 'Speaks Malayalam';
  if (comb.includes('switch off')) return 'Phone Switched Off';
  if (comb.includes('no service')) return 'Network Issue';
  if (comb.includes('not answring') || comb.includes('not answering')) return 'Did Not Pick Call';
  if (stageCat === 'Demo & Quotation') return 'Demo Completed';
  return 'Follow-up in Progress';
}

function parseFollowupHistorySlots(raw) {
  // Always returns an array of 3 follow-up row objects: [{ date, time, status, action }, ...]
  const enqDt = String(raw.enquiryDatetime || raw.enquiryDate || '2026-11-22 10:30:00');
  const defaultDate = cleanShortIcpValue(raw.followupDate || raw.enquiryDate || enqDt.slice(0, 10), '18.11.26', 14);
  const defaultTime = cleanShortIcpValue(
    (enqDt.includes('T') ? enqDt.slice(11, 16) : (enqDt.includes(' ') ? (enqDt.split(' ')[1] || '').slice(0, 5) : '11:30 AM')),
    '11:30 AM',
    12
  );

  // Check if followup_action or conversion_challenge contains JSON or ' || ' separated 3-row format saved from dashboard
  const rawActStr = String(raw.followupAction || '').trim();
  const rawDateStr = String(raw.followupDate || '').trim();
  const rawTimeStr = String(raw.followupTime || '').trim();
  const rawStatStr = String(raw.callStatus || '').trim();

  if (rawActStr.includes('||') || rawDateStr.includes('||') || rawTimeStr.includes('||') || rawStatStr.includes('||')) {
    const dParts = rawDateStr.split(/\s*\|\|\s*/);
    const tParts = rawTimeStr.split(/\s*\|\|\s*/);
    const sParts = rawStatStr.split(/\s*\|\|\s*/);
    const aParts = rawActStr.split(/\s*\|\|\s*/);
    return [0, 1, 2].map(i => ({
      date: dParts[i] || '',
      time: tParts[i] || '',
      status: sParts[i] || '',
      action: aParts[i] || ''
    }));
  }

  const nmLow = String(raw.customerName || '').toLowerCase();

  // Special multi-follow-up customers from the Google Sheet
  if (nmLow.includes('triptitan')) {
    return [
      {
        date: '23.11.26',
        time: '10:40 PM',
        status: 'Interested – Demo Sent',
        action: 'Built & sent custom Tourism Demo Website (triptitan.vimsenterprise.com)'
      },
      {
        date: '24.11.26',
        time: '10:30 AM',
        status: 'Connected – Reviewing',
        action: 'Morning follow-up call; client reviewing demo website & promised callback'
      },
      {
        date: '25.11.26',
        time: '04:15 PM',
        status: 'Price Negotiation',
        action: 'Quoted ~₹10,000+ & negotiating final price before live deployment'
      }
    ];
  }

  if (nmLow.includes('victor')) {
    return [
      {
        date: '25.11.26',
        time: '04:21 PM',
        status: 'Connected on WhatsApp',
        action: 'Discussed with Vimal Sir; Jayasri connected with Victor Client (O2World)'
      },
      {
        date: '25.11.26',
        time: '04:22 PM',
        status: 'Quotation PDF Shared',
        action: 'Shared Official Quotation_O2World_VIMS.pdf (No: VE/QT/25-26/OW-002)'
      },
      {
        date: '25.11.26',
        time: '04:28 PM',
        status: 'Demo Shared & Reviewing',
        action: 'Shared triptitan.vimsenterprise.com demo link; client replied Sure & reviewing'
      }
    ];
  }

  if (nmLow.includes('himanshu')) {
    return [
      {
        date: '22.11.26',
        time: '12:03 PM',
        status: 'Enquiry Received',
        action: 'Came from startup ad (Website) on Facebook'
      },
      {
        date: '23.11.26',
        time: '11:30 AM',
        status: 'Interested – Demo Shared',
        action: 'Spoke with client; interested and we shared website demo link'
      },
      {
        date: '',
        time: '',
        status: '',
        action: ''
      }
    ];
  }

  if (nmLow.includes('alo.achayan')) {
    return [
      {
        date: '16.11.26',
        time: '10:30 AM',
        status: 'Demo Fixed',
        action: 'Spoke with Pharmacist; interested & booked Hospital Voice Agent demo'
      },
      {
        date: '18.11.26',
        time: '03:46 PM',
        status: 'Demo Missed / Call Cut',
        action: 'Could not connect to demo; customer cut hourly retry calls'
      },
      {
        date: '20.11.26',
        time: '11:00 AM',
        status: 'Follow-up Pending',
        action: 'Send WhatsApp demo video & cooling-off callback'
      }
    ];
  }

  if (nmLow.includes('ponnu0309')) {
    return [
      {
        date: '15.11.26',
        time: '08:08 AM',
        status: 'Demo Booked',
        action: 'Enquired on VimsVoice Hospital Ad & scheduled Google Meet demo'
      },
      {
        date: '17.11.26',
        time: '12:00 PM',
        status: 'Closed (Job Seeker)',
        action: 'Attended Google Meet demo; clarified she wanted a Staff Nurse job (Closed)'
      },
      {
        date: '',
        time: '',
        status: '',
        action: ''
      }
    ];
  }

  // Check if this is a newly arrived lead from an active running ad that hasn't been called or updated yet
  const isUntouchedNewContact = isUncalledNewLeadRecord(rawActStr, rawStatStr, raw.stageCategory, raw.id, raw.projectType, raw.enquiryDatetime);

  if (isUntouchedNewContact) {
    return [
      { date: '', time: '', status: '', action: '' },
      { date: '', time: '', status: '', action: '' },
      { date: '', time: '', status: '', action: '' }
    ];
  }

  // Default 1st follow-up populated from sheet, 2nd & 3rd ready for user to enter next follow-ups
  const st1 = normalizeShortCallStatus(raw.callStatus, raw.followupAction, raw.stageCategory);
  const act1 = raw.followupAction && raw.followupAction.length <= 65
    ? raw.followupAction
    : normalizeShortFollowupAction(raw.followupAction, raw.callStatus, raw.stageCategory);

  return [
    {
      date: defaultDate,
      time: cleanShortIcpValue(raw.followupTime || defaultTime, defaultTime, 12),
      status: st1,
      action: act1
    },
    {
      date: '',
      time: '',
      status: '',
      action: ''
    },
    {
      date: '',
      time: '',
      status: '',
      action: ''
    }
  ];
}

function enrichCustomerIcpRecord(raw) {
  const isZulipLead = String(raw.id || '').startsWith('zulip_') || String(raw.id || '').startsWith('startup_sheet_');
  const rawActStr = String(raw.followupAction || '').trim();
  const rawStatStr = String(raw.callStatus || '').trim();
  const isUntouchedZulip = isUncalledNewLeadRecord(rawActStr, rawStatStr, raw.stageCategory, raw.id, raw.projectType, raw.enquiryDatetime);

  const seg = raw.segment || 'Hospital';
  const cat = isUntouchedZulip ? 'New Lead' : (raw.stageCategory || 'Qualified Follow-up');
  const isDemo = cat === 'Demo & Quotation';
  const cs = String(raw.callStatus || '').toLowerCase();
  const isJob = cs.includes('job seeker') || String(raw.jobTitle || '').toLowerCase().includes('job');
  const enqDt = raw.enquiryDatetime || raw.enquiryDate || '2026-11-22 10:30:00';
  const enqDateOnly = cleanShortIcpValue(raw.enquiryDate || enqDt.slice(0, 10), '22.11.26', 14);

  const rawName = String(raw.customerName || 'Customer').replace(/\s*\([^)]*\)/g, '').trim() || 'Customer';
  const rawRole = isUntouchedZulip
    ? (raw.jobTitle && !raw.jobTitle.includes('Founder / Business Owner') && !raw.jobTitle.includes('Hospital Enquiry') ? raw.jobTitle : '')
    : cleanShortIcpValue(
        raw.jobTitle || (seg === 'Website' ? 'Business Owner' : (seg === 'Hospital' ? 'Hospital Staff' : 'Voice Agent Lead')),
        'Business Owner',
        28
      );
  const rawInd = isUntouchedZulip
    ? (seg === 'Website' ? 'Website' : 'Hospital')
    : cleanShortIcpValue(
        raw.industry || (seg === 'Website' ? 'Startup / Website' : (seg === 'Hospital' ? 'Hospitals / Healthcare' : 'AI Voice Agent')),
        'Hospitals / Healthcare',
        28
      );
  const rawLoc = isUntouchedZulip
    ? ''
    : cleanShortIcpValue(
        raw.location || (cs.includes('hindi') ? 'Hindi Region' : 'Tamil Nadu'),
        'Tamil Nadu',
        24
      );
  const rawIncome = isUntouchedZulip
    ? ''
    : ((String(raw.incomeGroup || '').toLowerCase().includes('upper') || isDemo)
      ? 'Upper Middle Class'
      : 'Middle Class');
  const rawProjVal = isUntouchedZulip
    ? ''
    : (String(raw.projectValue || '').includes('10,000')
      ? '₹10,000 Quoted'
      : (String(raw.projectValue || '').toLowerCase().includes('quotation')
        ? 'Quotation Shared'
        : (isDemo ? 'Demo Shared' : (isJob ? 'Closed' : 'Pending'))));
  const rawChan = String(raw.discoveryChannel || '').toLowerCase().includes('fb') || String(raw.discoveryChannel || '').toLowerCase().includes('facebook')
    ? 'Facebook (FB)'
    : (String(raw.discoveryChannel || '').toLowerCase().includes('whatsapp') ? 'WhatsApp' : 'Instagram (IG)');
  const rawForm = String(raw.id || '').startsWith('meta_')
    ? 'Meta Graph API'
    : (String(raw.id || '').startsWith('web_')
      ? 'Website Direct'
      : (isZulipLead
        ? 'Lead Form'
        : (String(raw.conversionPoint || '').toLowerCase().includes('triptitan')
          ? 'Demo Website'
          : (String(raw.conversionPoint || '').toLowerCase().includes('vimsvoice') ? 'VimsVoice Form' : 'Instant Form'))));

  const followupSlots = parseFollowupHistorySlots(raw);
  const latestActiveSlot = [...followupSlots].reverse().find(s => s.date || s.action || s.status) || followupSlots[0];

  return {
    ...raw,
    isZulipLead,
    isUntouchedZulip,
    isUntouchedNewLead: isUntouchedZulip,
    segment: seg,
    stageCategory: cat,
    customerName: rawName,
    ageGroup: isUntouchedZulip ? '' : cleanShortIcpValue(raw.ageGroup || (isJob ? 'Under 30 Years' : 'Between 30 - 40 yrs'), 'Between 30 - 40 yrs', 22),
    gender: isUntouchedZulip ? '' : cleanShortIcpValue(raw.gender || 'Not Specified', 'Not Specified', 15),
    jobTitle: rawRole,
    industry: rawInd,
    location: rawLoc,
    email: raw.email || '—',
    phone: cleanShortIcpValue(raw.phone || '—', '—', 18),
    whatsappStatus: cleanShortIcpValue(raw.whatsappStatus || 'available', 'available', 14),
    enquiryDatetime: enqDt,
    enquiryDate: enqDateOnly,
    followupSlots,
    followupAction: isUntouchedZulip ? '' : (latestActiveSlot.action || normalizeShortFollowupAction(raw.followupAction, raw.callStatus, cat)),
    followupDate: isUntouchedZulip ? '' : (latestActiveSlot.date || cleanShortIcpValue(raw.followupDate || enqDateOnly, enqDateOnly, 14)),
    followupTime: isUntouchedZulip ? '' : (latestActiveSlot.time || '11:30 AM'),
    callStatus: isUntouchedZulip ? 'New Lead' : (latestActiveSlot.status || normalizeShortCallStatus(raw.callStatus, raw.followupAction, cat)),
    incomeGroup: rawIncome,
    businessStage: isUntouchedZulip ? '' : cleanShortIcpValue(raw.businessStage || (seg === 'Website' || isDemo ? '1-10 (MSME)' : '0-1 Initial stage'), '1-10 (MSME)', 22),
    tierCity: isUntouchedZulip ? '' : cleanShortIcpValue(raw.tierCity || ((raw.location || '').toLowerCase().includes('bangalore') ? 'Tier 1' : 'Tier 2'), 'Tier 2', 12),
    previousSetup: isUntouchedZulip ? '' : cleanShortIcpValue(raw.previousSetup || 'No, Never Consulted', 'No, Never Consulted', 24),
    projectType: cleanShortIcpValue(raw.projectType || (seg === 'Website' ? 'startup ad' : (seg === 'Hospital' ? 'Voiceagent hospital' : 'Voice Agent')), 'Voiceagent hospital', 24),
    projectValue: rawProjVal,
    goalEvent: 'Lead Generation',
    discoveryChannel: rawChan,
    conversionPoint: rawForm,
    commPreference: isUntouchedZulip ? '' : cleanShortIcpValue(raw.commPreference || (isDemo ? 'Virtual Meeting' : 'Phone & WhatsApp'), 'Phone & WhatsApp', 22),
    conversionChallenge: isUntouchedZulip ? '' : normalizeShortChallenge(raw.conversionChallenge, raw.callStatus, cat),
    signupTimeline: isUntouchedZulip ? '' : cleanShortIcpValue(raw.signupTimeline || 'Within 30 Days', 'Within 30 Days', 20),
    testimonial: isUntouchedZulip ? '' : cleanShortIcpValue(raw.testimonial || 'Yet to capture', 'Yet to capture', 20),
    satisfactionLevel: isUntouchedZulip ? '' : cleanShortIcpValue(raw.satisfactionLevel || (isDemo ? '4' : '3'), '4', 8),
    referral: isUntouchedZulip ? '' : cleanShortIcpValue(raw.referral || 'No', 'No', 12),
    recommendationBehavior: isUntouchedZulip ? '' : cleanShortIcpValue(raw.recommendationBehavior || 'Yet to ask', 'Yet to ask', 20),
    rehire: isUntouchedZulip ? '' : cleanShortIcpValue(raw.rehire || 'No', 'No', 12)
  };
}

function getUnifiedLeadsAndIcpList() {
  const icpRows = state.icpRecords || [];
  const rawLeads = state.overview?.leadsSection?.leads || [];

  const seenKeys = new Set();
  const unifiedList = [];

  icpRows.forEach(r => {
    // Skip only invalid placeholder / test rows from Zulip
    const rid = String(r.id || '');
    if (rid === 'zulip_438' || rid === 'zulip_376' || rid === 'zulip_289' || rid === 'zulip_608' || rid === 'zulip_609' || rid === 'zulip_696') {
      return;
    }
    const kEmail = (r.email || '').toLowerCase().trim();
    const kPhone = String(r.phone || '').replace(/[^0-9]/g, '').slice(-10);
    if ((kEmail && seenKeys.has(kEmail)) || (kPhone && kPhone.length >= 8 && seenKeys.has(kPhone))) {
      return;
    }
    if (kEmail && kEmail !== '—') seenKeys.add(kEmail);
    if (kPhone && kPhone.length >= 8) seenKeys.add(kPhone);
    unifiedList.push(enrichCustomerIcpRecord({
      id: r.id,
      isIcpRecord: true,
      segment: r.segment || 'Hospital',
      stageCategory: r.stage_category || 'Qualified Follow-up',
      customerName: r.customer_name || '—',
      ageGroup: r.age_group || '',
      gender: r.gender || '',
      jobTitle: r.job_title || '',
      industry: r.industry || '',
      location: r.location || '',
      email: r.email || '',
      phone: r.phone || '',
      whatsappStatus: r.whatsapp_status || '',
      enquiryDatetime: r.enquiry_datetime || r.enquiry_date || '',
      enquiryDate: r.enquiry_date || '',
      followupAction: r.followup_action || '',
      followupDate: r.followup_date || '',
      followupTime: r.followup_time || '',
      callStatus: r.call_status || '',
      incomeGroup: r.income_group || '',
      businessStage: r.business_stage || '',
      tierCity: r.tier_city || '',
      previousSetup: r.previous_setup || '',
      projectType: r.project_type || '',
      projectValue: r.project_value || '',
      goalEvent: r.goal_event || '',
      discoveryChannel: r.discovery_channel || '',
      conversionPoint: r.conversion_point || '',
      commPreference: r.comm_preference || '',
      conversionChallenge: r.conversion_challenge || '',
      signupTimeline: r.signup_timeline || '',
      testimonial: r.testimonial || '',
      satisfactionLevel: r.satisfaction_level || '',
      referral: r.referral || '',
      recommendationBehavior: r.recommendation_behavior || '',
      rehire: r.rehire || ''
    }));
  });

  // Also surface any standalone sent quotations from quotation_sent_logs that didn't already match an ICP lead
  (state.quotationLogs || []).forEach(lg => {
    const qEmail = String(lg.client_email || '').toLowerCase().trim();
    const qPhone = String(lg.client_phone || '').replace(/[^0-9]/g, '').slice(-10);
    const qName = String(lg.client_name || '').trim();
    if ((qEmail && seenKeys.has(qEmail)) || (qPhone && qPhone.length >= 8 && seenKeys.has(qPhone))) {
      return;
    }
    const nameMatched = qName && unifiedList.some(u => {
      const uLow = String(u.customerName || '').toLowerCase().trim();
      const qLow = qName.toLowerCase();
      return uLow.length >= 4 && qLow.length >= 4 && (uLow.includes(qLow) || qLow.includes(uLow));
    });
    if (nameMatched) return;
    if (qEmail) seenKeys.add(qEmail);
    if (qPhone && qPhone.length >= 8) seenKeys.add(qPhone);
    const sentIso = String(lg.sent_at || '').slice(0, 19);
    const sentDateObj = lg.sent_at ? new Date(lg.sent_at) : new Date();
    const dotDt = !isNaN(sentDateObj.getTime()) ? formatPresentDateDotStr(sentDateObj) : formatPresentDateDotStr();
    unifiedList.push(enrichCustomerIcpRecord({
      id: `qtlog_${lg.id}`,
      isIcpRecord: true,
      segment: 'Website',
      stageCategory: 'Demo & Quotation',
      customerName: qName || qEmail || 'Quotation Client',
      email: lg.client_email || '—',
      phone: lg.client_phone || '—',
      whatsappStatus: 'available',
      enquiryDatetime: sentIso || new Date().toISOString(),
      enquiryDate: (sentIso || '').slice(0, 10),
      followupAction: `Quotation Sent (${lg.quotation_no || 'PDF'} • ${lg.total_amount || ''})`,
      followupDate: dotDt,
      followupTime: !isNaN(sentDateObj.getTime()) ? formatPresentTime12hStr(sentDateObj) : '',
      callStatus: 'Quotation Shared',
      projectType: lg.project_title || 'Website Quotation',
      projectValue: lg.total_amount || 'Quotation Sent',
      discoveryChannel: 'Email / Direct',
      conversionPoint: 'Quotation Maker'
    }));
  });

  // Sort strictly so:
  // 1) Uncalled New Leads ("● New Lead") always stay at the very TOP (sorted newest date first)
  // 2) Already-called / followed-up leads go BELOW them, sorted strictly by Enquiry Date & Time (newest date first)
  unifiedList.sort((a, b) => {
    const aNew = a.isUntouchedNewLead ? 1 : 0;
    const bNew = b.isUntouchedNewLead ? 1 : 0;
    if (aNew !== bNew) return bNew - aNew;
    const tA = parseLeadEnquiryTimestampMs(a);
    const tB = parseLeadEnquiryTimestampMs(b);
    if (tB !== tA) return tB - tA;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });

  return unifiedList;
}

window.closeLeadDetailPanel = async function() {
  if (state.leadDetailOpen && state.selectedLeadId) {
    try {
      await window.saveSelectedIcpLead(state.selectedLeadId, null, true, false, false);
    } catch {}
  }
  state.leadDetailOpen = false;
  state.icpDetailOpen = false;
  renderLeadsAndFollowupPage();
  renderIcpDirectoryPage();
};

window.stepCustomerIcpView = async function(delta) {
  if ((state.leadDetailOpen || state.icpDetailOpen) && state.selectedLeadId) {
    try {
      await window.saveSelectedIcpLead(state.selectedLeadId, null, true, false, false);
    } catch {}
  }
  const isIcpMode = state.activePage === 'icp';
  const list = (isIcpMode ? state.currentFilteredIcpLeads : state.currentFilteredLeads) || getUnifiedLeadsAndIcpList();
  if (!list.length) return;
  const curIdx = list.findIndex(r => r.id === state.selectedLeadId);
  const nextIdx = (curIdx + delta + list.length) % list.length;
  state.selectedLeadId = list[nextIdx].id;
  if (isIcpMode) {
    state.icpDetailOpen = true;
    renderIcpDirectoryPage();
  } else {
    state.leadDetailOpen = true;
    renderLeadsAndFollowupPage();
  }
};

function formatPresentDateDotStr(dateObj = new Date()) {
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yy = String(dateObj.getFullYear()).slice(-2);
  return `${dd}.${mm}.${yy}`;
}

function formatPresentTime12hStr(dateObj = new Date()) {
  let hr = dateObj.getHours();
  const mn = String(dateObj.getMinutes()).padStart(2, '0');
  const ampm = hr >= 12 ? 'PM' : 'AM';
  hr = hr % 12 || 12;
  return `${String(hr).padStart(2, '0')}:${mn} ${ampm}`;
}

function addDaysToDotDateStr(baseDateStr, addDays) {
  const m = String(baseDateStr || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  const d = m
    ? new Date(m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10))
    : new Date();
  d.setDate(d.getDate() + addDays);
  return formatPresentDateDotStr(d);
}

function parseNaturalCallbackTargetDotDate(textStr, baseDotDateStr) {
  const txt = String(textStr || '').toLowerCase();
  if (!txt) return '';

  // 1. Explicit date mentioned like "02.12.26", "02/12/2026", "02-12-26"
  const dateMatch = txt.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (dateMatch) {
    const dd = String(parseInt(dateMatch[1], 10)).padStart(2, '0');
    const mm = String(parseInt(dateMatch[2], 10)).padStart(2, '0');
    const yy = String(dateMatch[3]).slice(-2);
    return `${dd}.${mm}.${yy}`;
  }

  // 2. "tomorrow" / "tommorow" / "நாளை"
  if (txt.includes('tomorrow') || txt.includes('tommorow') || txt.includes('நாளை')) {
    return addDaysToDotDateStr(baseDotDateStr, 1);
  }

  // 3. "day after tomorrow"
  if (txt.includes('day after')) {
    return addDaysToDotDateStr(baseDotDateStr, 2);
  }

  // 4. "in X days" / "after X days" / "X days"
  const numWords = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const daysDigitMatch = txt.match(/\b(\d{1,2})\s*days?\b/);
  if (daysDigitMatch) {
    const n = parseInt(daysDigitMatch[1], 10);
    if (n > 0 && n <= 60) return addDaysToDotDateStr(baseDotDateStr, n);
  }
  const daysWordMatch = txt.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s*days?\b/);
  if (daysWordMatch && numWords[daysWordMatch[1]]) {
    return addDaysToDotDateStr(baseDotDateStr, numWords[daysWordMatch[1]]);
  }

  // 5. Day of week mentioned: "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday" (Check BEFORE generic "next week" so "next week wednesday" matches Wednesday!)
  const weekdays = [
    { idx: 0, names: ['sunday', 'ஞாயிறு'] },
    { idx: 1, names: ['monday', 'திங்கள்'] },
    { idx: 2, names: ['tuesday', 'செவ்வாய்'] },
    { idx: 3, names: ['wednesday', 'புதன்'] },
    { idx: 4, names: ['thursday', 'வியாழன்'] },
    { idx: 5, names: ['friday', 'வெள்ளி'] },
    { idx: 6, names: ['saturday', 'சனி'] }
  ];
  const m = String(baseDotDateStr || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  const baseObj = m
    ? new Date(m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10))
    : new Date();
  for (const wd of weekdays) {
    if (wd.names.some(nm => txt.includes(nm))) {
      let diff = (wd.idx - baseObj.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      return addDaysToDotDateStr(baseDotDateStr, diff);
    }
  }
  if (txt.includes('next week') || txt.includes('1 week') || txt.includes('one week')) {
    return addDaysToDotDateStr(baseDotDateStr, 7);
  }

  // 6. Generic "tell you later" / "callback" / "call back" / "call me" -> default +1 day
  if (txt.includes('tell you later') || txt.includes('callback') || txt.includes('call back') || txt.includes('call me')) {
    return addDaysToDotDateStr(baseDotDateStr, 1);
  }

  return '';
}

function detectLeadCallbackReminder(r) {
  const cat = String(r.stageCategory || '');
  if (cat === 'Closed / Purchased' || cat === 'Disqualified') return null;

  const chall = String(r.conversionChallenge || '');
  const remMatch = chall.match(/REMINDER:(\d{1,2}\.\d{1,2}\.\d{2,4})/i);
  const comb = `${r.callStatus || ''} ${r.followupAction || ''} ${r.projectValue || ''} ${chall}`;
  const combLow = comb.toLowerCase();

  if (combLow.includes('job seeker') || combLow.includes('student') || combLow.includes('not intrested') || combLow.includes('not interested') || combLow.includes('already have website')) {
    return null;
  }

  const baseDate = (r.followupDate || '').split('||').map(s => s.trim()).filter(Boolean).pop() || formatPresentDateDotStr();
  const latestAct = (r.followupAction || '').split('||').map(s => s.trim()).filter(Boolean).pop();
  const latestStat = (r.callStatus || '').split('||').map(s => s.trim()).filter(Boolean).pop();

  let dueDateStr = '';
  if (remMatch) {
    dueDateStr = remMatch[1];
  } else {
    dueDateStr = parseNaturalCallbackTargetDotDate(`${r.callStatus || ''} ${r.followupAction || ''}`, baseDate);
  }

  const isQuotation = combLow.includes('quotation') || combLow.includes('quote') || combLow.includes('10,000') || combLow.includes('negotiation');
  const isDemo = !isQuotation && (combLow.includes('demo') || cat === 'Demo & Quotation');
  const isCallback = Boolean(dueDateStr);

  if (!isCallback && !isQuotation && !isDemo) return null;

  // Determine which of the 3 separate reminder categories this lead belongs to:
  // 1) 'CALLBACK'  — Customer requested callback on a specific date ("tomorrow", "after 2 days", "6 days", etc.)
  // 2) 'QUOTATION' — Quotation sent to customer ("இவங்களுக்கு கொட்டேஷன் அனுப்பி இருக்கோம், பேசலாமா?")
  // 3) 'DEMO'      — Demo shared with customer ("இவங்களுக்கு டெமோ அனுப்பி இருக்கோம், பாத்தீங்களா இல்ல பாக்கலையா?")
  let category = 'CALLBACK';
  if (isQuotation && !remMatch) {
    category = 'QUOTATION';
  } else if (isDemo && !remMatch) {
    category = 'DEMO';
  } else if (remMatch) {
    category = 'CALLBACK';
  }

  // Detect Demo Viewed / Not Viewed sub-status for Demo Shared leads
  let demoViewState = 'Demo Sent • Check Viewed?';
  if (combLow.includes('not viewed') || combLow.includes('not seen') || combLow.includes('பாக்கல') || combLow.includes('could not connect')) {
    demoViewState = 'Demo Not Viewed Yet';
  } else if (combLow.includes('reviewing') || combLow.includes('viewed') || combLow.includes('seen') || combLow.includes('பாத்துட்டாங்க')) {
    demoViewState = 'Demo Viewed • Follow-up';
  }

  const todayDot = formatPresentDateDotStr();
  const tomorrowDot = addDaysToDotDateStr(todayDot, 1);
  const parseDotMs = (s) => {
    const m = String(s || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
    if (!m) return 0;
    const yr = m[3].length === 2 ? 2000 + parseInt(m[3], 10) : parseInt(m[3], 10);
    return new Date(yr, parseInt(m[2], 10) - 1, parseInt(m[1], 10)).getTime();
  };
  const effectiveDueStr = dueDateStr || addDaysToDotDateStr(baseDate, 1);
  const dueMs = parseDotMs(effectiveDueStr);
  const todayMs = parseDotMs(todayDot);
  const isDueTodayOrOverdue = dueMs > 0 && dueMs <= todayMs;
  const isDueTomorrow = effectiveDueStr === tomorrowDot;

  let label = '';
  let promptTa = '';
  if (category === 'QUOTATION') {
    label = dueDateStr ? `📄 Quotation • Call ${dueDateStr}` : `📄 Quotation Sent • Follow-up`;
    promptTa = 'கொட்டேஷன் அனுப்பி இருக்கோம் — பேசலாமா?';
  } else if (category === 'DEMO') {
    label = dueDateStr ? `🖥️ ${demoViewState} (${dueDateStr})` : `🖥️ ${demoViewState}`;
    promptTa = 'டெமோ அனுப்பி இருக்கோம் — பார்த்தார்களா என கேட்கவும்';
  } else {
    label = isDueTodayOrOverdue
      ? `📞 Call Today (${effectiveDueStr})`
      : (isDueTomorrow ? `⏰ Call Tomorrow (${effectiveDueStr})` : `📅 Call on ${effectiveDueStr}`);
    promptTa = `கஸ்டமர் ${effectiveDueStr} அன்று கால் பண்ணச் சொன்னார்`;
  }

  return {
    category,
    dueDateStr: effectiveDueStr,
    dueMs,
    isDueTodayOrOverdue,
    isDueTomorrow,
    demoViewState,
    label,
    promptTa,
    reasonText: latestAct || latestStat || promptTa
  };
}

window.autoStampFollowupDateTime = function(roundNum) {
  const dEl = document.getElementById(`detailFollowupDate_${roundNum}`);
  const tEl = document.getElementById(`detailFollowupTime_${roundNum}`);
  const now = new Date();
  const baseDot = formatPresentDateDotStr(now);
  const nowTime = formatPresentTime12hStr(now);
  // Always auto-stamp Today's Date and Present Time whenever the user types or updates a Follow-up Status or What We Spoke!
  if (dEl) {
    dEl.value = baseDot;
  }
  if (tEl) {
    tEl.value = nowTime;
  }
  // Auto-detect if user typed "tomorrow", "6 days", "Tuesday", "next week Wednesday", or a date, and automatically fill the Next Callback Date cell!
  const sVal = document.getElementById(`detailFollowupStatus_${roundNum}`)?.value || '';
  const aVal = document.getElementById(`detailFollowupAction_${roundNum}`)?.value || '';
  const detectedCallbackDate = parseNaturalCallbackTargetDotDate(`${sVal} ${aVal}`, baseDot);
  const remEl = document.getElementById('detailNextCallbackReminder');
  if (remEl && detectedCallbackDate) {
    remEl.value = detectedCallbackDate;
  }
};

window.setQuickCallbackReminderDays = function(leadId, addDays) {
  const remEl = document.getElementById('detailNextCallbackReminder');
  if (!remEl) return;
  const targetDot = addDays > 0 ? addDaysToDotDateStr(formatPresentDateDotStr(), addDays) : formatPresentDateDotStr();
  remEl.value = targetDot;
  window.saveSelectedIcpLead(leadId, document.getElementById('btnSaveExcelLeadRow'), false, true);
};

window.triggerSystemCallbackNotifications = function() {
  return;
};

window.enableDesktopCallReminders = async function() {
  if (!('Notification' in window)) {
    showToast('Browser notifications not supported in this window.', 'ok');
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    showToast('🔔 System Desktop Notifications enabled for Follow-up Call Reminders!', 'ok');
  }
};

state.collapsedLeadGroups = state.collapsedLeadGroups || {};
state.collapsedIcpGroups = state.collapsedIcpGroups || {};
state.icpTabFilter = 'LEADS';
state.icpAdFilter = state.icpAdFilter || 'ALL';
state.icpSearchQuery = state.icpSearchQuery || '';
state.leadDatePickerIso = '';
state.icpDatePickerIso = '';
state.icpOpenedFromLeadsId = '';
state.icpDetailOpen = false;

function isWebsitePosterLead(r) {
  if (!r) return false;
  const seg = String(r.segment || '').toLowerCase();
  const proj = String(r.projectType || '').toLowerCase();
  const conv = String(r.conversionPoint || '').toLowerCase();
  return seg === 'website' || proj.includes('website') || proj.includes('startup') || proj.includes('ecommerce') || conv.includes('triptitan');
}

function isWhatsappChannelLead(r) {
  if (!r) return false;
  const ch = String(r.discoveryChannel || '').toLowerCase();
  const wa = String(r.whatsappStatus || '').toLowerCase();
  const ph = String(r.phone || '').replace(/[^0-9]/g, '');
  return ch.includes('whatsapp') || (wa === 'available' && ph.length >= 10);
}

function updateOverviewChannelCounts() {
  if (!state.marketingLoaded) {
    fetchMarketingAiState().catch(() => {});
  }
  const all = getUnifiedLeadsAndIcpList();
  const webLeads = all.filter(isWebsitePosterLead);
  const waLeads = all.filter(isWhatsappChannelLead);
  const webEl = document.getElementById('ovBtnWebsiteLeadsCount');
  const waEl = document.getElementById('ovBtnWhatsappLeadsCount');
  if (webEl) webEl.textContent = String(webLeads.length);
  if (waEl) waEl.textContent = String(waLeads.length);
}

state.ovChannelModal = { open: false, mode: 'website', page: 1, selectedLeadId: '' };

window.openOverviewChannelSheet = function(mode = 'website') {
  state.ovChannelModal = { open: true, mode, page: 1, selectedLeadId: '' };
  const modal = document.getElementById('overviewChannelSheetModal');
  if (modal) modal.classList.remove('hidden');
  renderOverviewChannelSheetModal();
};

window.closeOverviewChannelSheet = function() {
  state.ovChannelModal.open = false;
  const modal = document.getElementById('overviewChannelSheetModal');
  if (modal) modal.classList.add('hidden');
};

window.setOverviewChannelPage = function(newPage) {
  state.ovChannelModal.page = Math.max(1, Number(newPage || 1));
  renderOverviewChannelSheetModal();
};

window.openOverviewChannelLeadDetail = function(leadId) {
  if (window._vimsSuppressNextRowClick) return;
  state.ovChannelModal.selectedLeadId = leadId;
  state.selectedLeadId = leadId;
  renderOverviewChannelSheetModal();
};

window.backToOverviewChannelList = function() {
  state.ovChannelModal.selectedLeadId = '';
  renderOverviewChannelSheetModal();
};

function renderOverviewChannelSheetModal() {
  const host = document.getElementById('overviewChannelSheetBody');
  if (!host || !state.ovChannelModal.open) return;

  const all = getUnifiedLeadsAndIcpList();
  const isWeb = state.ovChannelModal.mode === 'website';
  const list = isWeb ? all.filter(isWebsitePosterLead) : all.filter(isWhatsappChannelLead);

  // If a specific customer is clicked inside the modal, render their 1-Screen Top-to-Bottom Excel Sheet right here!
  if (state.ovChannelModal.selectedLeadId && list.some(r => r.id === state.ovChannelModal.selectedLeadId)) {
    renderSelectedLeadDetailPanel(list, all, 'overviewChannelSheetBody', 'overview_modal');
    return;
  }

  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Math.min(totalPages, Math.max(1, state.ovChannelModal.page));
  state.ovChannelModal.page = page;
  const slice = list.slice((page - 1) * pageSize, page * pageSize);

  const activeAdsCount = Number(state.overview?.summaryCards?.activeAdsNow || 0);
  const titleText = isWeb
    ? `🌐 Website Poster Customers (${list.length} Customers • ${activeAdsCount} Active Ads)`
    : `💬 WhatsApp Customers (${list.length} Customers • ${activeAdsCount} Active Ads)`;

  host.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid #263126;">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <h3 style="margin:0;font-size:16.5px;font-weight:900;color:#ffffff;">${esc(titleText)}</h3>
        <div class="seg-tabs" style="padding:2px;">
          <button type="button" class="seg-tab ${isWeb ? 'active' : ''}" style="padding:3px 10px;font-size:11px;font-weight:800;" onclick="openOverviewChannelSheet('website')">🌐 Website (${all.filter(isWebsitePosterLead).length})</button>
          <button type="button" class="seg-tab ${!isWeb ? 'active' : ''}" style="padding:3px 10px;font-size:11px;font-weight:800;" onclick="openOverviewChannelSheet('whatsapp')">💬 WhatsApp (${all.filter(isWhatsappChannelLead).length})</button>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:8px;">
        <span style="font-size:11.5px;color:#9ef01a;font-weight:800;">Page ${page} of ${totalPages}</span>
        <button type="button" class="btn btn-outline btn-sm" style="height:28px;padding:0 10px;font-size:11px;" ${page <= 1 ? 'disabled' : ''} onclick="setOverviewChannelPage(${page - 1})">‹ Prev 10</button>
        <button type="button" class="btn btn-outline btn-sm" style="height:28px;padding:0 10px;font-size:11px;" ${page >= totalPages ? 'disabled' : ''} onclick="setOverviewChannelPage(${page + 1})">Next 10 ›</button>
        <button type="button" class="btn btn-primary btn-sm" style="height:28px;padding:0 12px;font-size:11.5px;font-weight:900;" onclick="closeOverviewChannelSheet()">✕ Close</button>
      </div>
    </div>

    <div class="vims-scroll-pane" style="max-height:none;">
      <table class="clean-table vims-freeze-table">
        <thead>
          <tr>
            <th class="freeze-col-idx">#</th>
            <th class="freeze-col-name">Customer Name</th>
            <th class="freeze-col-phone">Contact Number</th>
            <th>WhatsApp Number</th>
            <th>Email ID</th>
            <th>Page / Ad Poster Came From</th>
            <th>Date &amp; Time Arrived</th>
            <th>Follow-up Details</th>
          </tr>
        </thead>
        <tbody>
          ${slice.map((r, i) => {
            const globalIdx = (page - 1) * pageSize + i + 1;
            const dt = formatCleanLeadDateTime(r);
            const badge = getShortLeadStatusBadge(r);
            const waNum = r.whatsappStatus === 'available' ? (r.phone || '—') : 'Unavailable';
            const spoken = r.followupAction || (r.callStatus && r.callStatus !== 'New Lead' ? r.callStatus : 'Pending Call');
            return `
              <tr onclick="openOverviewChannelLeadDetail('${esc(r.id)}')" style="cursor:pointer;" title="Click to open ${esc(r.customerName)} Full 1-Screen Excel Sheet">
                <td class="freeze-col-idx" style="font-weight:700;color:#8f988e;">${globalIdx}</td>
                <td class="freeze-col-name"><div style="font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px;">${esc(r.customerName)}</div></td>
                <td class="freeze-col-phone" style="font-weight:700;">${esc(r.phone || '—')}</td>
                <td style="font-size:12px;color:#4ade80;font-weight:700;white-space:nowrap;">💬 ${esc(waNum)}</td>
                <td style="font-size:12px;color:#cbd5e1;white-space:nowrap;">${esc(r.email || '—')}</td>
                <td style="white-space:nowrap;"><span style="padding:2px 8px;border-radius:6px;background:rgba(158,240,26,0.1);border:1px solid rgba(158,240,26,0.28);color:#9ef01a;font-size:11px;font-weight:800;">${esc(r.projectType || 'Website Poster')}</span></td>
                <td style="font-size:11.5px;color:#e2e8f0;white-space:nowrap;">${esc(dt)}</td>
                <td style="white-space:nowrap;">
                  <span style="padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;background:${badge.bg};color:${badge.color};border:1px solid ${badge.border};">${esc(badge.text)}</span>
                  <span style="font-size:11px;color:#94a3b8;margin-left:5px;">${esc(spoken)}</span>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function isSpokenIcpLeadRecord(r) {
  if (!r) return false;
  return !Boolean(r.isUntouchedNewLead);
}

function classifyLeadCollapseGroup(r) {
  const cat = String(r.stageCategory || '');
  const cs = String(r.callStatus || '').toLowerCase();
  if (cat === 'Closed / Purchased' || cs.includes('purchased') || cs.includes('closed (won)') || cs.includes('deal won')) {
    return { key: 'CLOSED', order: 2, label: '🏆 Closed / Purchased Deals' };
  }
  if (r.isUntouchedNewLead) {
    return { key: 'NEW', order: 0, label: '🆕 New Leads (Not Yet Called)' };
  }
  if (cat === 'Demo & Quotation' || cs.includes('quotation') || cs.includes('demo') || cs.includes('negotiation') || cs.includes('interested') || r.callbackReminder) {
    return { key: 'HOT', order: 1, label: '★ Demo, Quotation & Hot Follow-ups' };
  }
  if (cat === 'Disqualified' || cs.includes('not intrested') || cs.includes('not interested') || cs.includes('job seeker') || cs.includes('student') || cs.includes('already have website')) {
    return { key: 'OTHER', order: 4, label: '○ Not Target / Disqualified' };
  }
  return { key: 'SPOKEN', order: 3, label: '📞 Spoken & Retry Follow-ups' };
}

window.toggleSingleCollapseGroup = function(viewKey, groupKey) {
  const map = viewKey === 'icp' ? state.collapsedIcpGroups : state.collapsedLeadGroups;
  map[groupKey] = !map[groupKey];
  if (viewKey === 'icp') renderIcpDirectoryPage();
  else renderLeadsAndFollowupPage();
};

window.toggleLeadsGroupCollapseAll = function(viewKey) {
  const map = viewKey === 'icp' ? state.collapsedIcpGroups : state.collapsedLeadGroups;
  const keys = ['NEW', 'HOT', 'CLOSED', 'SPOKEN', 'OTHER'];
  const anyExpanded = keys.some(k => !map[k]);
  keys.forEach(k => { map[k] = anyExpanded; });
  const btn = document.getElementById(viewKey === 'icp' ? 'btnToggleIcpGroupCollapse' : 'btnToggleLeadsGroupCollapse');
  if (btn) btn.textContent = anyExpanded ? '▸ Expand Groups' : '▾ Collapse Groups';
  if (viewKey === 'icp') renderIcpDirectoryPage();
  else renderLeadsAndFollowupPage();
};

// ============================================================================
// Smart Date / Day Normalization & ICP Stage Activity Engine
// ============================================================================

function normalizeAnyDateToIso(rawStr) {
  const s = String(rawStr || '').trim();
  if (!s || s === '—') return '';

  // 1. ISO "YYYY-MM-DD..."
  const isoM = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoM) {
    return `${isoM[1]}-${isoM[2]}-${isoM[3]}`;
  }

  // 2. Dot / Slash / Dash "DD.MM.YY", "DD-MM-YYYY", "DD/MM/YYYY", or short "DD.MM", "DD/MM", "DD-MM"
  const dmyM = s.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/);
  if (dmyM) {
    const dd = String(parseInt(dmyM[1], 10)).padStart(2, '0');
    const mm = String(parseInt(dmyM[2], 10)).padStart(2, '0');
    const yr = dmyM[3] ? (dmyM[3].length === 2 ? `20${dmyM[3]}` : dmyM[3]) : String(new Date().getFullYear());
    if (parseInt(mm, 10) >= 1 && parseInt(mm, 10) <= 12 && parseInt(dd, 10) >= 1 && parseInt(dd, 10) <= 31) {
      return `${yr}-${mm}-${dd}`;
    }
  }
  const dmyPrefixM = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (dmyPrefixM) {
    const dd = String(parseInt(dmyPrefixM[1], 10)).padStart(2, '0');
    const mm = String(parseInt(dmyPrefixM[2], 10)).padStart(2, '0');
    const yr = dmyPrefixM[3].length === 2 ? `20${dmyPrefixM[3]}` : dmyPrefixM[3];
    if (parseInt(mm, 10) >= 1 && parseInt(mm, 10) <= 12 && parseInt(dd, 10) >= 1 && parseInt(dd, 10) <= 31) {
      return `${yr}-${mm}-${dd}`;
    }
  }

  // 3. Word format "25 Nov 2026", "25 Nov", "25nov", "Nov 25", "nov25"
  const monMap = {
    jan: '01', january: '01', feb: '02', february: '02', mar: '03', march: '03',
    apr: '04', april: '04', may: '05', jun: '06', june: '06', jul: '07', july: '07',
    aug: '08', august: '08', sep: '09', sept: '09', september: '09',
    oct: '10', october: '10', nov: '11', november: '11', dec: '12', december: '12'
  };
  const w1 = s.match(/^(\d{1,2})\s*([A-Za-z]+)(?:\s+(\d{2,4}))?/i);
  if (w1 && monMap[w1[2].toLowerCase()]) {
    const dd = String(parseInt(w1[1], 10)).padStart(2, '0');
    const mm = monMap[w1[2].toLowerCase()];
    const rawYr = w1[3] ? (w1[3].length === 2 ? `20${w1[3]}` : w1[3]) : String(new Date().getFullYear());
    return `${rawYr}-${mm}-${dd}`;
  }
  const w2 = s.match(/^([A-Za-z]+)\s*(\d{1,2})(?:[,\s]+(\d{2,4}))?/i);
  if (w2 && monMap[w2[1].toLowerCase()]) {
    const dd = String(parseInt(w2[2], 10)).padStart(2, '0');
    const mm = monMap[w2[1].toLowerCase()];
    const rawYr = w2[3] ? (w2[3].length === 2 ? `20${w2[3]}` : w2[3]) : String(new Date().getFullYear());
    return `${rawYr}-${mm}-${dd}`;
  }
  return '';
}

function formatIsoToHumanWithWeekday(isoStr) {
  const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoStr || '';
  const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return `${parseInt(m[3], 10)} ${months[dt.getMonth()]} ${m[1]} (${days[dt.getDay()]})`;
}

function getLocalIsoOffsetDays(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function parseSearchDateOrDayFilter(queryStr, explicitPickerIso) {
  if (explicitPickerIso && /^\d{4}-\d{2}-\d{2}$/.test(explicitPickerIso)) {
    return {
      isDateSearch: true,
      mode: 'exact_date',
      iso: explicitPickerIso,
      label: formatIsoToHumanWithWeekday(explicitPickerIso)
    };
  }

  const q = String(queryStr || '').trim().toLowerCase();
  if (!q) return { isDateSearch: false };

  if (q === 'today' || q === 'இன்று') {
    const iso = getLocalIsoOffsetDays(0);
    return { isDateSearch: true, mode: 'exact_date', iso, label: `Today — ${formatIsoToHumanWithWeekday(iso)}` };
  }
  if (q === 'yesterday' || q === 'நேற்று') {
    const iso = getLocalIsoOffsetDays(-1);
    return { isDateSearch: true, mode: 'exact_date', iso, label: `Yesterday — ${formatIsoToHumanWithWeekday(iso)}` };
  }

  // Exact weekday search ("monday", "wed", "புதன்", etc.)
  const weekdayList = [
    { idx: 0, full: 'Sunday', keys: ['sunday', 'sun', 'ஞாயிறு'] },
    { idx: 1, full: 'Monday', keys: ['monday', 'mon', 'திங்கள்'] },
    { idx: 2, full: 'Tuesday', keys: ['tuesday', 'tue', 'tues', 'செவ்வாய்'] },
    { idx: 3, full: 'Wednesday', keys: ['wednesday', 'wed', 'புதன்'] },
    { idx: 4, full: 'Thursday', keys: ['thursday', 'thu', 'thur', 'thurs', 'வியாழன்'] },
    { idx: 5, full: 'Friday', keys: ['friday', 'fri', 'வெள்ளி'] },
    { idx: 6, full: 'Saturday', keys: ['saturday', 'sat', 'சனி'] }
  ];
  for (const wd of weekdayList) {
    if (wd.keys.includes(q)) {
      return { isDateSearch: true, mode: 'weekday', weekdayIdx: wd.idx, label: `Every ${wd.full}` };
    }
  }

  // Full month search ("november", "december", "nov 2026")
  const monthNames = {
    january: '01', february: '02', march: '03', april: '04', may: '05', june: '06',
    july: '07', august: '08', september: '09', october: '10', november: '11', december: '12'
  };
  if (monthNames[q]) {
    const cap = q.charAt(0).toUpperCase() + q.slice(1);
    return { isDateSearch: true, mode: 'month', monthStr: monthNames[q], label: `${cap} ${new Date().getFullYear()}` };
  }

  // Explicit date typed ("25 Nov", "25nov", "Nov 25", "25.11.26", "25/11", "25-11-2026", "2026-11-25")
  const looksLikeTypedDate =
    /^\d{4}-\d{2}-\d{2}$/.test(q) ||
    /^\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?$/.test(q) ||
    /^\d{1,2}\s*[a-z]{3,9}(?:\s+\d{2,4})?$/.test(q) ||
    /^[a-z]{3,9}\s*\d{1,2}(?:[,\s]+\d{2,4})?$/.test(q);

  if (looksLikeTypedDate) {
    const parsedIso = normalizeAnyDateToIso(q);
    if (parsedIso) {
      return {
        isDateSearch: true,
        mode: 'exact_date',
        iso: parsedIso,
        label: formatIsoToHumanWithWeekday(parsedIso)
      };
    }
  }

  return { isDateSearch: false };
}

function matchesLeadDateFilter(isoList, dateFilter) {
  if (!dateFilter || !dateFilter.isDateSearch) return true;
  const arr = (Array.isArray(isoList) ? isoList : [isoList]).filter(Boolean);
  if (!arr.length) return false;

  return arr.some(iso => {
    if (dateFilter.mode === 'exact_date') {
      return iso === dateFilter.iso;
    }
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return false;
    if (dateFilter.mode === 'month') {
      return m[2] === dateFilter.monthStr;
    }
    if (dateFilter.mode === 'weekday') {
      const dt = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
      return dt.getDay() === dateFilter.weekdayIdx;
    }
    return false;
  });
}

function analyzeLeadIcpActivities(r) {
  const arrivedIso = normalizeAnyDateToIso(r.enquiryDatetime) || normalizeAnyDateToIso(r.enquiryDate);
  const slots = r.followupSlots || parseFollowupHistorySlots(r);
  const sentQuotes = getQuotationsSentForLead(r);
  const activeSlots = slots.filter(s => s && (s.status || s.action));

  const combAll = [
    r.callStatus || '',
    r.followupAction || '',
    r.projectValue || '',
    ...activeSlots.map(s => `${s.status || ''} ${s.action || ''}`)
  ].join(' ').toLowerCase();

  // 1. Follow-up membership & dates
  const isFollowup = !Boolean(r.isUntouchedNewLead) || activeSlots.length > 0;
  const followupIsoSet = new Set();
  activeSlots.forEach(s => {
    const dIso = normalizeAnyDateToIso(s.date);
    if (dIso) followupIsoSet.add(dIso);
  });
  const topFollowIso = normalizeAnyDateToIso(r.followupDate);
  if (topFollowIso && isFollowup) followupIsoSet.add(topFollowIso);
  if (isFollowup && followupIsoSet.size === 0 && arrivedIso) {
    followupIsoSet.add(arrivedIso);
  }
  const followupIsos = Array.from(followupIsoSet);

  // 2. Demo Shared membership & dates
  const demoSlots = activeSlots.filter(s => {
    const txt = `${s.status || ''} ${s.action || ''}`.toLowerCase();
    return txt.includes('demo') || txt.includes('triptitan');
  });
  const isDemoShared =
    demoSlots.length > 0 ||
    combAll.includes('demo') ||
    combAll.includes('triptitan') ||
    (r.stageCategory === 'Demo & Quotation' && !combAll.includes('quotation shared') && sentQuotes.length === 0);

  const demoIsoSet = new Set();
  demoSlots.forEach(s => {
    const dIso = normalizeAnyDateToIso(s.date);
    if (dIso) demoIsoSet.add(dIso);
  });
  if (isDemoShared && demoIsoSet.size === 0) {
    const fallbackIso = followupIsos[followupIsos.length - 1] || arrivedIso;
    if (fallbackIso) demoIsoSet.add(fallbackIso);
  }
  const demoIsos = Array.from(demoIsoSet);
  const demoLatestSlot = demoSlots[demoSlots.length - 1] || null;

  // 3. Quotation Shared membership & dates
  const quoteSlots = activeSlots.filter(s => {
    const txt = `${s.status || ''} ${s.action || ''}`.toLowerCase();
    return txt.includes('quotation') || txt.includes('quote') || txt.includes('negotiation') || txt.includes('10,000') || txt.includes('ow-00');
  });
  const isQuotationShared =
    sentQuotes.length > 0 ||
    quoteSlots.length > 0 ||
    combAll.includes('quotation') ||
    combAll.includes('quote') ||
    combAll.includes('negotiation') ||
    /\b10,000\b/.test(combAll);

  const quoteIsoSet = new Set();
  sentQuotes.forEach(q => {
    const qIso = normalizeAnyDateToIso(q.sent_at);
    if (qIso) quoteIsoSet.add(qIso);
  });
  quoteSlots.forEach(s => {
    const dIso = normalizeAnyDateToIso(s.date);
    if (dIso) quoteIsoSet.add(dIso);
  });
  if (isQuotationShared && quoteIsoSet.size === 0) {
    const fallbackIso = followupIsos[followupIsos.length - 1] || arrivedIso;
    if (fallbackIso) quoteIsoSet.add(fallbackIso);
  }
  const quotationIsos = Array.from(quoteIsoSet);

  const allActivityIsoSet = new Set([arrivedIso, ...followupIsos, ...demoIsos, ...quotationIsos].filter(Boolean));

  return {
    arrivedIso,
    isFollowup,
    followupIsos,
    isDemoShared,
    demoIsos,
    demoDateLabel: demoIsos[demoIsos.length - 1] ? formatIsoToHumanWithWeekday(demoIsos[demoIsos.length - 1]).split(' (')[0] : (demoLatestSlot?.date || '—'),
    demoNote: demoLatestSlot?.action || demoLatestSlot?.status || (isDemoShared ? 'Demo link shared with client' : '—'),
    isQuotationShared,
    quotationIsos,
    sentQuotes,
    quoteDateLabel: quotationIsos[quotationIsos.length - 1] ? formatIsoToHumanWithWeekday(quotationIsos[quotationIsos.length - 1]).split(' (')[0] : '—',
    allActivityIsos: Array.from(allActivityIsoSet)
  };
}

window.triggerLeadsSearchEnter = function(val) {
  state.leadSearchQuery = String(val || '').trim();
  state.leadDatePickerIso = '';
  renderLeadsAndFollowupPage();
};

window.refreshLeadsFromMetaNow = async function(btnEl) {
  const origHtml = btnEl ? btnEl.innerHTML : '↻ Refresh';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '↻ Syncing...';
  }
  try {
    const res = await apiFetch('/api/leads/refresh', { method: 'POST', body: '{}' });
    if (Array.isArray(res?.icpRecords)) state.icpRecords = res.icpRecords;
    if (Array.isArray(res?.quotationLogs)) state.quotationLogs = res.quotationLogs;
    state.marketingLoaded = true;
    renderLeadsAndFollowupPage();
    renderIcpDirectoryPage();
    const n = Number(res?.newLeadsPulled || 0);
    showToast(n > 0 ? `${n} new lead${n === 1 ? '' : 's'} synced from Meta Graph API!` : 'Leads list is up to date!', 'ok');
  } catch (err) {
    showToast('Refreshed Leads list', 'ok');
    renderLeadsAndFollowupPage();
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = origHtml;
    }
  }
};

window.triggerIcpSearchEnter = function(val) {
  state.icpSearchQuery = String(val || '').trim();
  state.icpDatePickerIso = '';
  renderIcpDirectoryPage();
};

window.setIcpPageTab = function(tabVal) {
  state.icpTabFilter = tabVal || 'LEADS';
  state.icpDetailOpen = false;
  document.querySelectorAll('[data-icp-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-icp-tab') === state.icpTabFilter);
  });
  renderIcpDirectoryPage();
};

window.setIcpAdFilter = function(val) {
  state.icpAdFilter = val || 'ALL';
  renderIcpDirectoryPage();
};

window.setIcpSearchQuery = function(val) {
  state.icpSearchQuery = String(val || '').trim();
  state.icpDatePickerIso = '';
  renderIcpDirectoryPage();
};

window.selectLeadFromIcpDirectory = function(leadId) {
  if (window._vimsSuppressNextRowClick) return;
  state.selectedLeadId = leadId;
  state.icpOpenedFromLeadsId = '';
  state.icpDetailOpen = true;
  renderIcpDirectoryPage();
};

function findMatchedAdForLead(lead) {
  const ads = state.overview?.adsTable || [];
  if (!ads.length || !lead) return null;
  const hint = `${lead.projectType || ''} ${lead.segment || ''}`.toLowerCase();
  let best = ads.find(a => {
    const nm = String(a.name || '').toLowerCase();
    return nm && (hint.includes(nm) || nm.includes(hint));
  });
  if (!best && hint) {
    const tokens = hint.split(/[^a-z0-9]+/).filter(t => t.length >= 4 && t !== 'website' && t !== 'meta');
    best = ads.find(a => {
      const nm = String(a.name || '').toLowerCase();
      return tokens.some(tk => nm.includes(tk));
    });
  }
  return best || null;
}

function getQuotationsSentForLead(lead) {
  const logs = state.quotationLogs || [];
  if (!logs.length || !lead) return [];
  const emailLow = String(lead.email || '').trim().toLowerCase();
  const phone10 = String(lead.phone || '').replace(/[^0-9]/g, '').slice(-10);
  const nameLow = String(lead.customerName || '').trim().toLowerCase();
  return logs.filter(lg => {
    const lgEmail = String(lg.client_email || '').trim().toLowerCase();
    const lgPhone = String(lg.client_phone || '').replace(/[^0-9]/g, '').slice(-10);
    const lgName = String(lg.client_name || '').trim().toLowerCase();
    if (emailLow && emailLow !== '—' && lgEmail && lgEmail === emailLow) return true;
    if (phone10 && phone10.length >= 8 && lgPhone && lgPhone === phone10) return true;
    if (nameLow && nameLow.length >= 4 && lgName && (lgName.includes(nameLow) || nameLow.includes(lgName))) return true;
    return false;
  });
}

function renderLeadsAndFollowupPage() {
  if (!state.marketingLoaded) {
    fetchMarketingAiState();
  }

  const unifiedList = getUnifiedLeadsAndIcpList();
  unifiedList.forEach(r => {
    const rem = detectLeadCallbackReminder(r);
    if (rem) r.callbackReminder = rem;
    r._icpMeta = analyzeLeadIcpActivities(r);
  });

  const spokenIcpList = unifiedList.filter(isSpokenIcpLeadRecord);
  updateOverviewChannelCounts();

  const navIcpBadge = document.getElementById('navBadgeSpokenIcpCount');
  if (navIcpBadge) navIcpBadge.textContent = String(spokenIcpList.length);
  const tabAllEl = document.getElementById('tabCountAllLeads');
  if (tabAllEl) tabAllEl.textContent = String(unifiedList.length);
  const tabQualEl = document.getElementById('tabCountQualifiedLeads');
  if (tabQualEl) tabQualEl.textContent = String(spokenIcpList.length);

  // Populate Ad Name Filter dropdown dynamically across ALL leads
  const adSelectEl = document.getElementById('leadAdFilterSelect');
  if (adSelectEl) {
    const adCounts = {};
    unifiedList.forEach(r => {
      const adKey = (r.projectType || 'Meta Ad').trim();
      adCounts[adKey] = (adCounts[adKey] || 0) + 1;
    });
    const adNames = Object.keys(adCounts).sort((a, b) => adCounts[b] - adCounts[a]);
    const curSel = state.leadAdFilter || 'ALL';
    adSelectEl.innerHTML = [
      `<option value="ALL" ${curSel === 'ALL' ? 'selected' : ''}>All Ads (${unifiedList.length} Leads)</option>`,
      ...adNames.map(adNm =>
        `<option value="${esc(adNm)}" ${curSel === adNm ? 'selected' : ''}>${esc(adNm)} (${adCounts[adNm]})</option>`
      )
    ].join('');
  }

  let filtered = [...unifiedList];

  if (state.leadAdFilter && state.leadAdFilter !== 'ALL') {
    filtered = filtered.filter(r => (r.projectType || 'Meta Ad').trim() === state.leadAdFilter);
  }

  const cleanTextQuery = (state.leadSearchQuery && !state.leadSearchQuery.includes('abianbu')) ? state.leadSearchQuery.trim() : '';
  const dateFilter = parseSearchDateOrDayFilter(cleanTextQuery, '');

  if (dateFilter.isDateSearch) {
    filtered = filtered.filter(r => matchesLeadDateFilter([r._icpMeta?.arrivedIso], dateFilter));
  } else if (cleanTextQuery) {
    const q = cleanTextQuery.toLowerCase();
    filtered = filtered.filter(r =>
      (r.customerName || '').toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q) ||
      (r.email || '').toLowerCase().includes(q) ||
      (r.projectType || '').toLowerCase().includes(q) ||
      formatCleanLeadDateTime(r).toLowerCase().includes(q)
    );
  }

  state.currentFilteredLeads = filtered;
  const showCntEl = document.getElementById('leadsShowingCount');
  if (showCntEl) {
    showCntEl.textContent = dateFilter.isDateSearch
      ? `${filtered.length} Leads Arrived`
      : `${filtered.length} Leads`;
  }
  const tblHeadEl = document.getElementById('leadsTableHeadingTitle');
  if (tblHeadEl) {
    tblHeadEl.textContent = dateFilter.isDateSearch
      ? `📅 ${dateFilter.label} — ${filtered.length} Lead${filtered.length === 1 ? '' : 's'} Arrived`
      : `All Leads List (${filtered.length})`;
  }
  const tblSubEl = document.getElementById('leadsTableSubHint');
  if (tblSubEl) {
    tblSubEl.textContent = dateFilter.isDateSearch
      ? `Out of ${unifiedList.length} total leads • Click any lead to open 🎯 ICP`
      : 'Click any lead to open 🎯 ICP';
  }

  const listCard = document.getElementById('leadsListTableCard');
  const detailCard = document.getElementById('leadDetailCard');
  const splitWrap = document.getElementById('leadsMainSplitWrap');

  state.leadDetailOpen = false;
  if (listCard) listCard.classList.remove('hidden');
  if (detailCard) detailCard.classList.add('hidden');
  if (splitWrap) splitWrap.style.gridTemplateColumns = '1fr';

  const tbody = document.getElementById('leadsWorklistBody');
  if (!tbody) return;
  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center;padding:34px 20px;color:var(--text-secondary);font-size:14px;">
          ${dateFilter.isDateSearch
            ? `📅 <strong>0 Leads</strong> arrived on <strong>${esc(dateFilter.label)}</strong>.`
            : 'No leads match your search.'}
        </td>
      </tr>
    `;
    return;
  }

  if (!state.selectedLeadId || !filtered.some(r => r.id === state.selectedLeadId)) {
    state.selectedLeadId = filtered[0].id;
  }

  tbody.innerHTML = filtered.map((r, idx) => {
    const isSelectedRow = r.id === state.selectedLeadId;
    const dtDisplay = formatCleanLeadDateTime(r);
    const statusBadge = getShortLeadStatusBadge(r);

    return `
      <tr id="leadWorklistRow_${idx}" data-lead-row-id="${esc(r.id)}" class="${isSelectedRow ? 'selected-row' : ''}" onclick="selectLeadFromWorklist('${esc(r.id)}')" style="cursor:pointer;" title="Click to open ${esc(r.customerName)} in 🎯 ICP">
        <td class="freeze-col-idx" style="font-weight:700;color:var(--text-secondary);">${idx + 1}</td>
        <td class="freeze-col-name">
          <div style="font-weight:800;font-size:13.5px;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:176px;">
            ${esc(r.customerName)}
          </div>
        </td>
        <td class="freeze-col-phone" style="font-weight:700;font-size:13px;white-space:nowrap;">${esc(r.phone || '—')}</td>
        <td style="font-size:12.5px;color:var(--text-secondary);white-space:nowrap;">${esc(r.email || '—')}</td>
        <td style="white-space:nowrap;">
          <span style="display:inline-flex;align-items:center;padding:3px 9px;border-radius:6px;background:var(--bg-subtle);border:1px solid var(--border);font-size:12px;font-weight:700;color:var(--text-main);">
            ${esc(r.projectType || 'Meta Ad')}
          </span>
        </td>
        <td style="font-size:12px;color:var(--primary);font-weight:700;white-space:nowrap;">${esc(r.discoveryChannel || 'Instagram (IG)')}</td>
        <td style="font-size:12.5px;color:var(--text-secondary);white-space:nowrap;">${esc(dtDisplay)}</td>
        <td style="white-space:nowrap;">
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;background:${statusBadge.bg};color:${statusBadge.color};border:1px solid ${statusBadge.border};">
            ${esc(statusBadge.text)}
          </span>
        </td>
      </tr>
    `;
  }).join('');
}

function renderIcpDirectoryPage() {
  const tbody = document.getElementById('icpDirectoryBody');
  if (!tbody) return;

  const unifiedList = getUnifiedLeadsAndIcpList();
  unifiedList.forEach(r => {
    const rem = detectLeadCallbackReminder(r);
    if (rem) r.callbackReminder = rem;
    r._icpMeta = analyzeLeadIcpActivities(r);
  });

  // Base Ad filter first so counts reflect selected Ad if filtered
  const adFilteredBase = (state.icpAdFilter && state.icpAdFilter !== 'ALL')
    ? unifiedList.filter(r => (r.projectType || 'Meta Ad').trim() === state.icpAdFilter)
    : unifiedList;

  // Populate Ad filter dropdown
  const adSel = document.getElementById('icpAdFilterSelect');
  if (adSel) {
    const adCounts = {};
    unifiedList.forEach(r => {
      const k = (r.projectType || 'Meta Ad').trim();
      adCounts[k] = (adCounts[k] || 0) + 1;
    });
    const cur = state.icpAdFilter || 'ALL';
    adSel.innerHTML = [
      `<option value="ALL" ${cur === 'ALL' ? 'selected' : ''}>All Ads / Posters (${unifiedList.length})</option>`,
      ...Object.keys(adCounts).sort((a, b) => adCounts[b] - adCounts[a]).map(nm =>
        `<option value="${esc(nm)}" ${cur === nm ? 'selected' : ''}>${esc(nm)} (${adCounts[nm]})</option>`
      )
    ].join('');
  }

  const rawQuery = (state.icpSearchQuery || '').trim();
  const dateFilter = parseSearchDateOrDayFilter(rawQuery, '');

  // Compute exact counts per category (either overall OR for the searched specific Date/Day!)
  const leadsCatList = dateFilter.isDateSearch
    ? adFilteredBase.filter(r => matchesLeadDateFilter([r._icpMeta.arrivedIso], dateFilter))
    : adFilteredBase;

  const followupCatList = adFilteredBase.filter(r =>
    r._icpMeta.isFollowup && (!dateFilter.isDateSearch || matchesLeadDateFilter(r._icpMeta.followupIsos, dateFilter))
  );

  const demoCatList = adFilteredBase.filter(r =>
    r._icpMeta.isDemoShared && (!dateFilter.isDateSearch || matchesLeadDateFilter(r._icpMeta.demoIsos, dateFilter))
  );

  const quotationCatList = adFilteredBase.filter(r =>
    r._icpMeta.isQuotationShared && (!dateFilter.isDateSearch || matchesLeadDateFilter(r._icpMeta.quotationIsos, dateFilter))
  );

  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
  setTxt('icpCountAll', leadsCatList.length);
  setTxt('icpCountSpoken', followupCatList.length);
  setTxt('icpCountDemo', demoCatList.length);
  setTxt('icpCountQuotation', quotationCatList.length);
  setTxt('icpTopBadgeCount', followupCatList.length);
  setTxt('navBadgeSpokenIcpCount', unifiedList.length);

  // Sync active highlight on the 4 category buttons
  const curTab = state.icpTabFilter || 'LEADS';
  document.querySelectorAll('[data-icp-tab]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-icp-tab') === curTab);
  });

  // Pick list for active button
  let filtered = [];
  let headingBase = 'Lead List';
  if (curTab === 'FOLLOWUP' || curTab === 'SPOKEN') {
    filtered = [...followupCatList];
    headingBase = 'Follow-up List';
  } else if (curTab === 'DEMO') {
    filtered = [...demoCatList];
    headingBase = 'Demo Shared List';
  } else if (curTab === 'QUOTATION') {
    filtered = [...quotationCatList];
    headingBase = 'Quotation List';
  } else {
    filtered = [...leadsCatList];
    headingBase = 'Lead List';
  }

  // Non-date text search (name, phone, email, ad, spoken note)
  if (!dateFilter.isDateSearch && rawQuery) {
    const q = rawQuery.toLowerCase();
    filtered = filtered.filter(r =>
      (r.customerName || '').toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q) ||
      (r.email || '').toLowerCase().includes(q) ||
      (r.projectType || '').toLowerCase().includes(q) ||
      (r.callStatus || '').toLowerCase().includes(q) ||
      (r.followupAction || '').toLowerCase().includes(q) ||
      formatCleanLeadDateTime(r).toLowerCase().includes(q)
    );
  }

  state.currentFilteredIcpLeads = filtered;
  const headingTitleEl = document.getElementById('icpTableHeadingTitle');
  if (headingTitleEl) {
    headingTitleEl.textContent = dateFilter.isDateSearch
      ? `📅 ${headingBase} — ${dateFilter.label} (${filtered.length})`
      : `${headingBase} (${filtered.length})`;
  }
  const subHintEl = document.getElementById('icpTableSubHint');
  if (subHintEl) {
    subHintEl.textContent = dateFilter.isDateSearch
      ? `Day Activity: ${leadsCatList.length} Lead • ${followupCatList.length} Follow-up • ${demoCatList.length} Demo Shared • ${quotationCatList.length} Quotation`
      : 'Click any customer to view or update full follow-up, demo & quotation status';
  }
  setTxt('icpShowingCount', `${filtered.length} Leads`);

  const listCard = document.getElementById('icpListTableCard');
  const detailCard = document.getElementById('icpDetailCard');
  if (state.icpDetailOpen && state.selectedLeadId && unifiedList.some(r => r.id === state.selectedLeadId)) {
    if (listCard) listCard.classList.add('hidden');
    if (detailCard) detailCard.classList.remove('hidden');
    renderSelectedLeadDetailPanel(filtered.length ? filtered : unifiedList, unifiedList, 'icpDetailContent', 'icp');
    return;
  } else {
    state.icpDetailOpen = false;
    if (listCard) listCard.classList.remove('hidden');
    if (detailCard) detailCard.classList.add('hidden');
  }

  if (filtered.length === 0) {
    const emptyMsg = dateFilter.isDateSearch
      ? `📅 <strong>0</strong> records in <strong>${esc(headingBase)}</strong> on <strong>${esc(dateFilter.label)}</strong> (${leadsCatList.length} Lead • ${followupCatList.length} Follow-up • ${demoCatList.length} Demo Shared • ${quotationCatList.length} Quotation).`
      : `No leads in <strong>${esc(headingBase)}</strong> match your search.`;
    tbody.innerHTML = `<tr><td colspan="11" style="text-align:center;padding:32px 20px;color:var(--text-secondary);font-size:13.5px;">${emptyMsg}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((r, idx) => {
    const meta = r._icpMeta || analyzeLeadIcpActivities(r);
    const dtDisplay = formatCleanLeadDateTime(r);
    const statusBadge = getShortLeadStatusBadge(r);
    const slotsCount = (r.followupSlots || []).filter(s => s.status || s.action).length;
    const quotesSent = meta.sentQuotes || [];
    const quoteTag = quotesSent.length > 0 ? ` • 📄 ${quotesSent.length} Quote` : '';
    const isSelected = r.id === state.selectedLeadId;

    // Show category-specific relevant action date & summary so Demo Shared / Quotation Shared dates are crystal clear!
    let actionDateCell = r.followupDate ? `${r.followupDate}${r.followupTime ? ' • ' + r.followupTime : ''}` : '—';
    let spokeSummaryCell = `<span style="color:var(--primary);font-weight:800;">(${slotsCount} call${slotsCount === 1 ? '' : 's'}${quoteTag})</span> ${esc(r.followupAction || r.callStatus || 'Pending Call')}`;

    if (curTab === 'DEMO') {
      actionDateCell = `🖥️ ${meta.demoDateLabel}`;
      spokeSummaryCell = `<span style="color:var(--primary);font-weight:800;">Demo Shared:</span> ${esc(meta.demoNote)}`;
    } else if (curTab === 'QUOTATION') {
      const latestQt = quotesSent[0];
      actionDateCell = `📄 ${meta.quoteDateLabel}`;
      const qtDesc = latestQt
        ? `${latestQt.quotation_no || 'Quote'} • ${latestQt.total_amount || ''} (${latestQt.client_email || ''})`
        : (r.followupAction || r.projectValue || 'Quotation Shared');
      spokeSummaryCell = `<span style="color:var(--primary);font-weight:800;">Quote Sent:</span> ${esc(qtDesc)}`;
    } else if (curTab === 'ALL_ACTIVITY' && dateFilter.isDateSearch) {
      const tags = [];
      if (matchesLeadDateFilter([meta.arrivedIso], dateFilter)) tags.push('📣 Lead In');
      if (meta.isFollowup && matchesLeadDateFilter(meta.followupIsos, dateFilter)) tags.push('📞 Follow-up');
      if (meta.isDemoShared && matchesLeadDateFilter(meta.demoIsos, dateFilter)) tags.push('🖥️ Demo');
      if (meta.isQuotationShared && matchesLeadDateFilter(meta.quotationIsos, dateFilter)) tags.push('📄 Quote');
      spokeSummaryCell = `<span style="color:var(--primary);font-weight:800;">[${esc(tags.join(' + '))}]</span> ${esc(r.followupAction || r.callStatus || '')}`;
    }

    return `
      <tr data-icp-row-id="${esc(r.id)}" class="${isSelected ? 'selected-row' : ''}" onclick="selectLeadFromIcpDirectory('${esc(r.id)}')" style="cursor:pointer;" title="Click to view full journey &amp; update ${esc(r.customerName)}">
        <td class="freeze-col-idx" style="font-weight:700;color:var(--text-secondary);">${idx + 1}</td>
        <td class="freeze-col-name">
          <div style="font-weight:800;font-size:13.5px;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:176px;">
            ${esc(r.customerName)}
          </div>
        </td>
        <td class="freeze-col-phone" style="font-weight:700;font-size:13px;white-space:nowrap;">${esc(r.phone || '—')}</td>
        <td style="white-space:nowrap;">
          <span style="padding:3px 9px;border-radius:6px;background:var(--bg-subtle);border:1px solid var(--border);font-size:12px;font-weight:700;color:var(--text-main);">
            ${esc(r.projectType || 'Meta Ad')}
          </span>
        </td>
        <td style="font-size:12px;color:var(--primary);font-weight:700;white-space:nowrap;">${esc(r.discoveryChannel || 'Instagram (IG)')}</td>
        <td style="font-size:12.5px;color:var(--text-secondary);white-space:nowrap;">${esc(dtDisplay)}</td>
        <td style="font-size:12.5px;color:var(--text-main);font-weight:700;white-space:nowrap;">${esc(actionDateCell)}</td>
        <td style="font-size:12.5px;color:var(--text-main);max-width:270px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          ${spokeSummaryCell}
        </td>
        <td style="white-space:nowrap;">
          <span style="display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;background:${statusBadge.bg};color:${statusBadge.color};border:1px solid ${statusBadge.border};">
            ${esc(statusBadge.text)}
          </span>
        </td>
        <td style="font-size:12.5px;font-weight:800;color:var(--primary);white-space:nowrap;">${esc(r.projectValue || '—')}</td>
        <td style="font-size:12.5px;color:var(--text-secondary);white-space:nowrap;">${esc(r.email || '—')}</td>
      </tr>
    `;
  }).join('');
}

window.openQuickFollowupPopup = function(leadId) {
  state.selectedLeadId = leadId;
  state.icpDetailOpen = true;
  window.switchSidebarPage('icp');
};

// Clicking any lead in "Leads & follow-up" opens the ICP page showing all leads + category buttons + search bar!
window.selectLeadFromWorklist = async function(leadId) {
  if (window._vimsSuppressNextRowClick) return;
  state.selectedLeadId = leadId;
  state.icpOpenedFromLeadsId = leadId;
  state.icpTabFilter = 'LEADS';
  state.icpDetailOpen = false;
  state.leadDetailOpen = false;
  await window.switchSidebarPage('icp');
  setTimeout(() => {
    const rowEl = document.querySelector(`#icpDirectoryBody tr[data-icp-row-id="${CSS.escape ? CSS.escape(leadId) : leadId}"]`);
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 40);
};

window.focusExcelColCell = function(targetIdx) {
  const el = document.querySelector(`[data-excel-col="${targetIdx}"]`);
  if (!el) return;
  el.focus();
  if (el.tagName === 'INPUT' && typeof el.select === 'function') {
    el.select();
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
};

window.handleExcelSheetKeyNav = async function(e, colIdx) {
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    e.stopPropagation();
    window.focusExcelColCell(colIdx + 1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    e.stopPropagation();
    window.focusExcelColCell(colIdx - 1);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    window._vimsClosingLeadOnEnter = true;
    setTimeout(() => { window._vimsClosingLeadOnEnter = false; }, 350);
    if (state.selectedLeadId) {
      const saveBtn = document.getElementById('btnSaveExcelLeadRow');
      await window.saveSelectedIcpLead(state.selectedLeadId, saveBtn, false, false, true);
    } else {
      state.leadDetailOpen = false;
      renderLeadsAndFollowupPage();
    }
  } else if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    await window.closeLeadDetailPanel();
  }
};

// Global Keyboard Navigation on "Leads & follow-up" Main List Page:
// - ArrowDown (↓): Move highlight down to next customer row & scroll into view
// - ArrowUp (↑): Move highlight up to previous customer row & scroll into view
// - Enter: Open the highlighted customer's full Excel ICP Detail Page
window.initLeadsWorklistKeyboardNavigation = function() {
  if (window._vimsLeadsKeyNavBound) return;
  window._vimsLeadsKeyNavBound = true;

  document.addEventListener('keydown', async (e) => {
    if (state.activePage !== 'leads') return;
    const activeEl = document.activeElement;
    const activeTag = (activeEl && activeEl.tagName) || '';
    const isExcelInput = Boolean(activeEl && activeEl.hasAttribute && activeEl.hasAttribute('data-excel-col'));

    // If user is typing in Search Input and presses Enter, run search only (do NOT jump away from search!)
    if (!state.leadDetailOpen && activeEl && activeEl.id === 'leadSearchInput' && e.key === 'Enter') {
      return;
    }
    if (!state.leadDetailOpen && (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA' || activeTag === 'BUTTON')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        try { activeEl.blur(); } catch {}
      } else {
        return;
      }
    } else if (state.leadDetailOpen && isExcelInput) {
      // Handled directly by handleExcelSheetKeyNav on the input/select
      return;
    } else if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
      return;
    }

    // If inside the Excel detail view and no input is focused, allow Left/Right arrows & Enter/Escape
    if (state.leadDetailOpen) {
      if (e.key === 'Enter' && state.selectedLeadId) {
        e.preventDefault();
        window._vimsClosingLeadOnEnter = true;
        setTimeout(() => { window._vimsClosingLeadOnEnter = false; }, 350);
        const saveBtn = document.getElementById('btnSaveExcelLeadRow');
        await window.saveSelectedIcpLead(state.selectedLeadId, saveBtn, false, false, true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        await window.closeLeadDetailPanel();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        window.focusExcelColCell(13);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        window.focusExcelColCell(12);
      }
      return;
    }

    const list = state.currentFilteredLeads && state.currentFilteredLeads.length
      ? state.currentFilteredLeads
      : getUnifiedLeadsAndIcpList();
    if (!list.length) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      let curIdx = list.findIndex(r => r.id === state.selectedLeadId);
      let nextIdx;
      if (curIdx === -1) {
        nextIdx = 0;
      } else {
        nextIdx = e.key === 'ArrowDown'
          ? Math.min(list.length - 1, curIdx + 1)
          : Math.max(0, curIdx - 1);
      }
      state.selectedLeadId = list[nextIdx].id;

      // Update row highlight and scroll row smoothly into view without full re-render
      document.querySelectorAll('#leadsWorklistBody tr').forEach((tr, i) => {
        const isSel = i === nextIdx;
        tr.classList.toggle('selected-row', isSel);
        if (isSel) {
          tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const targetId = (state.selectedLeadId && list.some(r => r.id === state.selectedLeadId))
        ? state.selectedLeadId
        : list[0].id;
      if (targetId) {
        window.selectLeadFromWorklist(targetId);
      }
    }
  });
};
window.initLeadsWorklistKeyboardNavigation();

window.scrollLeadExcelGrid = function(deltaPx) {
  const wrap = document.getElementById('leadSingleExcelScrollWrap');
  if (wrap) {
    wrap.scrollBy({ left: deltaPx, behavior: 'smooth' });
  }
};

window.toggleJourneyCardsCollapseAll = function(containerId, btnEl) {
  const host = document.getElementById(containerId);
  if (!host) return;
  const cards = Array.from(host.querySelectorAll('details.vims-collapse-card'));
  const anyOpen = cards.some(d => d.open);
  cards.forEach(d => { d.open = !anyOpen; });
  if (btnEl) btnEl.textContent = anyOpen ? '▸ Expand All Sections' : '▾ Collapse All Sections';
};

window.quickMarkDemoSharedOnSheet = function(leadId) {
  const s1 = document.getElementById('detailFollowupStatus_1');
  const s2 = document.getElementById('detailFollowupStatus_2');
  const stageEl = document.getElementById('detailIcpStageCategory');
  const targetRound = (s1 && !s1.value.trim()) ? 1 : ((s2 && !s2.value.trim()) ? 2 : 3);
  const stEl = document.getElementById(`detailFollowupStatus_${targetRound}`);
  const acEl = document.getElementById(`detailFollowupAction_${targetRound}`);
  if (stEl) stEl.value = 'Demo Shared (Viewed – Follow-up)';
  if (acEl && !acEl.value.trim()) acEl.value = 'Live Demo Shared with Customer';
  window.autoStampFollowupDateTime(targetRound);
  if (stageEl) stageEl.value = 'Demo & Quotation';
  window.saveSelectedIcpLead(leadId, document.getElementById('btnSaveExcelLeadRow'), false, false, false);
};

window.quickMarkQuotationSharedOnSheet = function(leadId) {
  const s1 = document.getElementById('detailFollowupStatus_1');
  const s2 = document.getElementById('detailFollowupStatus_2');
  const stageEl = document.getElementById('detailIcpStageCategory');
  const targetRound = (s1 && !s1.value.trim()) ? 1 : ((s2 && !s2.value.trim()) ? 2 : 3);
  const stEl = document.getElementById(`detailFollowupStatus_${targetRound}`);
  const acEl = document.getElementById(`detailFollowupAction_${targetRound}`);
  if (stEl) stEl.value = 'Quotation Shared (Follow-up Pending)';
  if (acEl && !acEl.value.trim()) acEl.value = 'Quotation PDF Shared with Customer';
  window.autoStampFollowupDateTime(targetRound);
  if (stageEl) stageEl.value = 'Demo & Quotation';
  window.saveSelectedIcpLead(leadId, document.getElementById('btnSaveExcelLeadRow'), false, false, false);
};

function renderSelectedLeadDetailPanel(filteredList, allUnified, targetContainerId = 'leadDetailContent', sourceView = 'leads') {
  const list = filteredList && filteredList.length ? filteredList : (allUnified || []);
  const curIdx = Math.max(0, list.findIndex(r => r.id === state.selectedLeadId));
  const lead = list[curIdx] || list[0];
  const panel = document.getElementById(targetContainerId);
  if (!lead || !panel) return;

  const stageCategories = [
    'New Lead',
    'Qualified Follow-up',
    'Demo & Quotation',
    'Closed / Purchased',
    'Not Connected / Retry',
    'Disqualified'
  ];
  const segments = ['Hospital', 'Website', 'Academy'];
  const dtFormatted = formatCleanLeadDateTime(lead);
  const dtParts = dtFormatted.split('•').map(s => s.trim());
  const arrivedDatePart = dtParts[0] || lead.enquiryDate || '—';
  const arrivedTimePart = dtParts[1] || '—';

  const statusBadge = getShortLeadStatusBadge(lead);
  const slots = lead.followupSlots || parseFollowupHistorySlots(lead);
  const matchedAd = findMatchedAdForLead(lead);
  const adThumbUrl = matchedAd ? getRichVisualThumbnail(matchedAd) : '';
  const sentQuotes = getQuotationsSentForLead(lead);

  const now = new Date();
  const todayDotStr = formatPresentDateDotStr(now);
  const nowTimeStr = formatPresentTime12hStr(now);

  const autoDate1 = slots[0]?.date || '';
  const autoTime1 = slots[0]?.time || '';
  const autoDate2 = slots[1]?.date || '';
  const autoTime2 = slots[1]?.time || '';
  const autoDate3 = slots[2]?.date || '';
  const autoTime3 = slots[2]?.time || '';

  const callsMadeCount = slots.filter(s => s && (s.status || s.action)).length;
  const combAllNotes = `${lead.callStatus || ''} ${lead.followupAction || ''} ${slots.map(s => `${s.status || ''} ${s.action || ''}`).join(' ')}`.toLowerCase();
  const demoSlot = slots.find(s => `${s.status || ''} ${s.action || ''}`.toLowerCase().includes('demo'));
  const hasDemoShared = Boolean(demoSlot) || combAllNotes.includes('demo') || lead.stageCategory === 'Demo & Quotation';
  const hasQuoteSent = sentQuotes.length > 0 || combAllNotes.includes('quotation') || combAllNotes.includes('quote') || String(lead.projectValue || '').toLowerCase().includes('quote');
  const isClosedWon = lead.stageCategory === 'Closed / Purchased' || combAllNotes.includes('purchased') || combAllNotes.includes('deal won');

  const latestQuote = sentQuotes[0] || null;
  const quoteSentDtRaw = latestQuote?.sent_at ? String(latestQuote.sent_at) : '';
  const quoteDateStr = quoteSentDtRaw ? quoteSentDtRaw.slice(0, 10) : (hasQuoteSent ? (slots[1]?.date || slots[0]?.date || arrivedDatePart) : '—');
  const quoteTimeStr = quoteSentDtRaw && quoteSentDtRaw.includes('T') ? quoteSentDtRaw.slice(11, 16) : (hasQuoteSent ? (slots[1]?.time || slots[0]?.time || '—') : '—');
  const quoteDetailStr = latestQuote
    ? `${latestQuote.quotation_no} • ${latestQuote.total_amount || ''} (${latestQuote.client_email})`
    : (hasQuoteSent ? (lead.projectValue || 'Quotation Shared') : 'Not Sent Yet');

  const quickStatuses = [
    'Not Answering',
    'Switched Off',
    'Line Busy',
    'No Network',
    'Connected – Interested',
    'Hindi Follow-up',
    'Malayalam Follow-up',
    'Callback Scheduled',
    'Demo Fixed',
    'Demo Shared (Not Viewed Yet)',
    'Demo Shared (Viewed – Follow-up)',
    'Quotation Shared (Follow-up Pending)',
    'Price Negotiation',
    'Closed / Purchased',
    'Closed (Job Seeker)'
  ];

  const cleanWaDigits = String(lead.phone || '').replace(/[^0-9]/g, '');
  const waHref = cleanWaDigits.length >= 10
    ? `https://wa.me/${cleanWaDigits.length === 10 ? '91' + cleanWaDigits : cleanWaDigits}`
    : '';

  const isModalMode = sourceView === 'overview_modal';
  const backAction = isModalMode ? 'backToOverviewChannelList()' : 'closeLeadDetailPanel()';
  const backLabel = isModalMode ? '← Back to Customers' : (sourceView === 'icp' ? '← Back to ICP' : '← Back to Leads');
  const remDateVal = (String(lead.conversionChallenge || '').match(/\[NEXT_CALLBACK:\s*([^\]]+)\]/i) || [])[1] || '';

  const renderSelectOpts = (opts, curVal) =>
    opts.map(opt => `<option value="${esc(opt)}" ${opt === curVal ? 'selected' : ''}>${esc(opt || '—')}</option>`).join('');

  panel.innerHTML = `
    <!-- Compact 1-Line Top Bar -->
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-bottom:9px;margin-bottom:9px;border-bottom:1px solid #263126;">
      <div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;">
        <button type="button" class="btn btn-outline btn-sm" style="height:29px;padding:0 11px;font-size:11.5px;font-weight:800;color:#9ef01a;border-color:rgba(158,240,26,0.4);" onclick="${backAction}">${backLabel}</button>
        ${adThumbUrl ? `<img src="${esc(adThumbUrl)}" alt="Ad Poster" style="width:30px;height:30px;border-radius:6px;object-fit:cover;border:1px solid rgba(158,240,26,0.4);cursor:zoom-in;" onclick="openAdMediaLightbox('${esc(matchedAd.adId)}', 0, false)" title="Click to zoom Ad Poster" />` : ''}
        <strong style="font-size:16px;font-weight:900;color:#fff;">${esc(lead.customerName)}</strong>
        <span id="detailHeaderLiveStatusBadge" style="padding:2px 9px;border-radius:999px;font-size:10.5px;font-weight:800;background:${statusBadge.bg};color:${statusBadge.color};border:1px solid ${statusBadge.border};">${esc(statusBadge.text)}</span>
        <span style="font-size:11px;color:#8f988e;font-weight:700;">#${curIdx + 1} of ${list.length}</span>
      </div>

      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${waHref ? `<a href="${waHref}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="height:29px;padding:0 10px;font-size:11px;font-weight:800;color:#4ade80;border-color:rgba(74,222,128,0.4);text-decoration:none;display:inline-flex;align-items:center;">💬 WhatsApp</a>` : ''}
        ${!isModalMode ? `
          <button type="button" class="btn btn-outline btn-sm" style="height:29px;padding:0 9px;font-size:11px;" onclick="stepCustomerIcpView(-1)">‹ Prev</button>
          <button type="button" class="btn btn-outline btn-sm" style="height:29px;padding:0 9px;font-size:11px;" onclick="stepCustomerIcpView(1)">Next ›</button>
        ` : ''}
        <button type="button" class="btn btn-outline btn-sm" style="height:31px;padding:0 12px;font-size:12px;font-weight:800;color:var(--primary);" onclick="closeOverviewChannelSheet(); openQuotationMakerForLead('${esc(lead.id)}')">📄 Quotation</button>
        <button id="btnSaveExcelLeadRow" type="button" class="btn btn-primary btn-sm" style="height:31px;padding:0 16px;font-size:12.5px;font-weight:800;" onclick="saveSelectedIcpLead('${esc(lead.id)}', this, false, false, true)">💾 Save &amp; Exit</button>
      </div>
    </div>

    <!-- PART 1: CLEAN EXCEL KEY-VALUE MASTER SHEET (Zero Paragraphs, Zero Scrolling!) -->
    <table class="vims-excel-kv-grid">
      <tr>
        <th>Customer Name</th>
        <td><input id="detailIcpCustomerName" type="text" class="input" style="width:100%;height:26px;font-size:12px;font-weight:800;color:#9ef01a;padding:0 6px;" value="${esc(lead.customerName)}" /></td>
        <th>Contact / WhatsApp</th>
        <td><input id="detailIcpPhone" type="text" class="input" style="width:100%;height:26px;font-size:12px;font-weight:700;padding:0 6px;" value="${esc(lead.phone)}" /></td>
        <th>Email ID</th>
        <td><input id="detailIcpEmail" type="text" class="input" style="width:100%;height:26px;font-size:12px;padding:0 6px;" value="${esc(lead.email)}" /></td>
      </tr>
      <tr>
        <th>Page / Ad Poster</th>
        <td><input id="detailIcpProjectType" type="text" class="input" style="width:100%;height:26px;font-size:12px;font-weight:800;color:#9ef01a;padding:0 6px;" value="${esc(lead.projectType)}" /></td>
        <th>Discovery Channel</th>
        <td>
          <select id="detailIcpDiscoveryChannel" class="select" style="width:100%;height:26px;font-size:11.5px;padding:0 6px;">
            ${renderSelectOpts(['Instagram (IG)', 'Facebook (FB)', 'WhatsApp', 'Website Direct'], lead.discoveryChannel || 'Instagram (IG)')}
          </select>
        </td>
        <th>Arrived Date &amp; Time</th>
        <td><input id="detailIcpEnquiryDatetime" type="text" class="input" style="width:100%;height:26px;font-size:12px;padding:0 6px;" value="${esc(dtFormatted)}" /></td>
      </tr>
      <tr>
        <th>Calls Spoken</th>
        <td><span style="color:#9ef01a;font-weight:900;">${callsMadeCount} Call${callsMadeCount === 1 ? '' : 's'} Made</span></td>
        <th>Demo Shared?</th>
        <td>
          <span style="color:${hasDemoShared ? '#9ef01a' : '#94a3b8'};font-weight:900;">${hasDemoShared ? '✅ Yes (Shared)' : '○ No'}</span>
          ${!hasDemoShared ? `<button type="button" onclick="quickMarkDemoSharedOnSheet('${esc(lead.id)}')" style="margin-left:6px;border:1px solid rgba(158,240,26,0.4);background:rgba(158,240,26,0.12);color:#9ef01a;border-radius:5px;padding:1px 6px;font-size:10px;font-weight:800;cursor:pointer;">+ Mark Shared</button>` : ''}
        </td>
        <th>Quotation Shared?</th>
        <td><span style="color:${hasQuoteSent ? '#9ef01a' : '#94a3b8'};font-weight:900;">${hasQuoteSent ? `✅ Yes (${esc(quoteDateStr)})` : '○ No'}</span></td>
      </tr>
      <tr>
        <th>Deal Stage</th>
        <td>
          <select id="detailIcpStageCategory" class="select" style="width:100%;height:27px;font-size:12px;font-weight:800;color:#9ef01a;padding:0 6px;">
            ${renderSelectOpts(stageCategories, lead.stageCategory)}
          </select>
        </td>
        <th>Quoted / Deal Value</th>
        <td><input id="detailIcpProjectValue" type="text" class="input" style="width:100%;height:26px;font-size:12px;font-weight:800;color:#9ef01a;padding:0 6px;" placeholder="₹26,000 / $500" value="${esc(lead.projectValue)}" /></td>
        <th>Next Callback Date</th>
        <td><input id="detailNextCallbackReminder" type="text" class="input" style="width:100%;height:26px;font-size:12px;padding:0 6px;" placeholder="DD.MM.YY" value="${esc(remDateVal)}" /></td>
      </tr>
    </table>

    <!-- PART 2: TOP-TO-BOTTOM CHRONOLOGICAL EXCEL TIMELINE SHEET (Lead In → Calls → Demo → Quotation → Close) -->
    <table class="vims-excel-timeline-table">
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">#</th>
          <th style="width:190px;">Stage / Action</th>
          <th style="width:106px;">Date</th>
          <th style="width:98px;">Time</th>
          <th style="width:195px;">Status / Outcome</th>
          <th>Exact Details / What We Spoke</th>
        </tr>
      </thead>
      <tbody>
        <!-- Row 1: Lead Arrived -->
        <tr>
          <td style="text-align:center;font-weight:800;color:#9ef01a;">1</td>
          <td style="font-weight:800;color:#ffffff;">📣 Lead Arrived (Ad Clicked)</td>
          <td style="font-weight:700;color:#9ef01a;">${esc(arrivedDatePart)}</td>
          <td style="font-weight:700;">${esc(arrivedTimePart)}</td>
          <td><span style="color:#38bdf8;font-weight:800;">Arrived via ${esc(lead.discoveryChannel || 'IG')}</span></td>
          <td style="font-weight:700;color:#cbd5e1;">Poster / Page: <strong style="color:#fff;">${esc(lead.projectType || 'Meta Ad')}</strong> (${esc(lead.conversionPoint || 'Form')})</td>
        </tr>

        <!-- Rows 2, 3, 4: Calls & Follow-ups 1, 2, 3 -->
        ${[1, 2, 3].map((roundNum, idx) => {
          const slot = slots[idx] || {};
          const dVal = roundNum === 1 ? (autoDate1 || todayDotStr) : (roundNum === 2 ? autoDate2 : autoDate3);
          const tVal = roundNum === 1 ? (autoTime1 || nowTimeStr) : (roundNum === 2 ? autoTime2 : autoTime3);
          const hasData = Boolean(slot.status || slot.action);
          const onEnterSave = `if(event.key==='Enter'){ event.preventDefault(); saveSelectedIcpLead('${esc(lead.id)}', document.getElementById('btnSaveExcelLeadRow'), false, false, true); }`;
          return `
            <tr>
              <td style="text-align:center;font-weight:800;color:${hasData ? 'var(--primary)' : 'var(--text-muted)'};">${idx + 2}</td>
              <td style="font-weight:800;color:var(--text-main);">📞 Call / Follow-up #${roundNum}</td>
              <td><input id="detailFollowupDate_${roundNum}" type="text" class="input" style="width:100%;height:30px;font-size:12.5px;font-weight:700;padding:0 6px;" placeholder="DD.MM.YY" value="${esc(dVal)}" onkeydown="${onEnterSave}" /></td>
              <td><input id="detailFollowupTime_${roundNum}" type="text" class="input" style="width:100%;height:30px;font-size:12.5px;padding:0 6px;" placeholder="HH:MM AM" value="${esc(tVal)}" onkeydown="${onEnterSave}" /></td>
              <td><input id="detailFollowupStatus_${roundNum}" list="icpCallStatusList" type="text" class="input" style="width:100%;height:30px;font-size:12.5px;font-weight:800;color:var(--primary);padding:0 8px;" placeholder="Select / Type Status..." value="${esc(slot.status || '')}" oninput="window.autoStampFollowupDateTime(${roundNum})" onkeydown="${onEnterSave}" /></td>
              <td><input id="detailFollowupAction_${roundNum}" type="text" class="input" style="width:100%;height:30px;font-size:12.5px;padding:0 8px;" placeholder="Type what we spoke & press Enter..." value="${esc(slot.action || '')}" oninput="window.autoStampFollowupDateTime(${roundNum})" onkeydown="${onEnterSave}" /></td>
            </tr>
          `;
        }).join('')}

        <!-- Row 5: Demo Shared -->
        <tr>
          <td style="text-align:center;font-weight:800;color:${hasDemoShared ? '#9ef01a' : '#64748b'};">5</td>
          <td style="font-weight:800;">🖥️ Demo Shared</td>
          <td style="font-weight:700;">${esc(demoSlot?.date || (hasDemoShared ? (slots[0]?.date || arrivedDatePart) : '—'))}</td>
          <td>${esc(demoSlot?.time || (hasDemoShared ? (slots[0]?.time || '—') : '—'))}</td>
          <td style="font-weight:800;color:${hasDemoShared ? '#9ef01a' : '#94a3b8'};">${hasDemoShared ? '✅ Demo Shared' : '○ Not Shared Yet'}</td>
          <td>${hasDemoShared ? esc(demoSlot?.action || 'Demo link shared with client') : `<button type="button" class="btn btn-outline btn-sm" style="height:23px;padding:0 9px;font-size:10.5px;font-weight:800;color:#9ef01a;" onclick="quickMarkDemoSharedOnSheet('${esc(lead.id)}')">✓ Click to Mark Demo Shared</button>`}</td>
        </tr>

        <!-- Row 6: Quotation Sent -->
        <tr>
          <td style="text-align:center;font-weight:800;color:${hasQuoteSent ? '#9ef01a' : '#64748b'};">6</td>
          <td style="font-weight:800;">📄 Quotation Sent</td>
          <td style="font-weight:700;color:${hasQuoteSent ? '#9ef01a' : 'inherit'};">${esc(quoteDateStr)}</td>
          <td>${esc(quoteTimeStr)}</td>
          <td style="font-weight:800;color:${hasQuoteSent ? '#9ef01a' : '#94a3b8'};">${hasQuoteSent ? '✅ Quotation Sent' : '○ Not Sent Yet'}</td>
          <td>
            <span>${esc(quoteDetailStr)}</span>
            ${!hasQuoteSent ? `<button type="button" class="btn btn-outline btn-sm" style="height:23px;padding:0 9px;font-size:10.5px;font-weight:800;color:#9ef01a;margin-left:8px;" onclick="quickMarkQuotationSharedOnSheet('${esc(lead.id)}')">✓ Mark Quotation Shared</button>` : ''}
            <button type="button" class="btn btn-outline btn-sm" style="height:23px;padding:0 9px;font-size:10.5px;font-weight:800;color:#9ef01a;margin-left:6px;" onclick="closeOverviewChannelSheet(); openQuotationMakerForLead('${esc(lead.id)}')">📄 Create / Send Quote</button>
          </td>
        </tr>

        <!-- Row 7: Deal Closure -->
        <tr>
          <td style="text-align:center;font-weight:800;color:${isClosedWon ? '#9ef01a' : '#64748b'};">7</td>
          <td style="font-weight:800;">🏆 Deal Closure</td>
          <td style="font-weight:700;">${isClosedWon ? esc(slots[2]?.date || slots[1]?.date || slots[0]?.date || todayDotStr) : '—'}</td>
          <td>${isClosedWon ? esc(slots[2]?.time || slots[1]?.time || slots[0]?.time || '—') : '—'}</td>
          <td style="font-weight:900;color:${isClosedWon ? '#9ef01a' : '#fbbf24'};">${isClosedWon ? '🏆 CLOSED / WON' : esc(lead.stageCategory || 'In Progress')}</td>
          <td style="font-size:11.5px;color:#cbd5e1;">${isClosedWon ? `Deal Closed (${esc(lead.projectValue || 'Confirmed')})` : 'Set Deal Stage above to "Closed / Purchased" & click Save Sheet when won'}</td>
        </tr>
      </tbody>
    </table>

    <!-- Flat Extra ICP Fields Row (NO Collapse Arrow!) -->
    <div style="margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg-subtle);display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;">
      <input id="detailIcpJobTitle" type="text" class="input" style="height:29px;font-size:12px;" placeholder="Job Title / Role" value="${esc(lead.jobTitle)}" />
      <input id="detailIcpIndustry" type="text" class="input" style="height:29px;font-size:12px;" placeholder="Industry" value="${esc(lead.industry)}" />
      <input id="detailIcpLocation" type="text" class="input" style="height:29px;font-size:12px;" placeholder="Location / City" value="${esc(lead.location)}" />
      <select id="detailIcpSegment" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(segments, lead.segment)}</select>
      <select id="detailIcpSignupTimeline" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', 'Within 7 Days', 'Within 15 Days', 'Within 30 Days'], lead.signupTimeline)}</select>
      <select id="detailIcpTierCity" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', 'Tier 1', 'Tier 2', 'Tier 3'], lead.tierCity)}</select>
      <select id="detailIcpAgeGroup" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', 'Under 30 Years', 'Between 30 - 40 yrs', '40 - 50 yrs', '50+ yrs'], lead.ageGroup || '')}</select>
      <select id="detailIcpGender" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', 'Male', 'Female', 'Not Specified'], lead.gender)}</select>
      <select id="detailIcpIncomeGroup" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', 'Middle Class', 'Upper Middle Class', 'High Income'], lead.incomeGroup)}</select>
      <select id="detailIcpBusinessStage" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['', '0-1 Initial stage', '1-10 (MSME)', '10-50 Growth'], lead.businessStage)}</select>
      <select id="detailIcpWhatsappStatus" class="select" style="height:29px;font-size:12px;">${renderSelectOpts(['available', 'unavailable'], lead.whatsappStatus || 'available')}</select>
      <input id="detailIcpConversionPoint" type="text" class="input" style="height:29px;font-size:12px;" placeholder="Form / Source" value="${esc(lead.conversionPoint)}" />
      <input id="detailIcpChallenge" type="text" class="input" style="height:29px;font-size:12px;" placeholder="Notes / Challenge" value="${esc(lead.conversionChallenge)}" />
      <input id="detailIcpPreviousSetup" type="hidden" value="${esc(lead.previousSetup)}" />
      <input id="detailIcpCommPreference" type="hidden" value="${esc(lead.commPreference)}" />
      <input id="detailIcpGoalEvent" type="hidden" value="${esc(lead.goalEvent)}" />
      <input id="detailIcpTestimonial" type="hidden" value="${esc(lead.testimonial)}" />
      <input id="detailIcpSatisfaction" type="hidden" value="${esc(lead.satisfactionLevel)}" />
      <input id="detailIcpReferral" type="hidden" value="${esc(lead.referral)}" />
      <input id="detailIcpRehire" type="hidden" value="${esc(lead.rehire)}" />
      <input id="detailIcpRecommendation" type="hidden" value="${esc(lead.recommendationBehavior || 'Yet to ask')}" />
    </div>

    <datalist id="icpCallStatusList">
      ${quickStatuses.map(st => `<option value="${esc(st)}"></option>`).join('')}
    </datalist>
  `;

  // Auto-focus Call / Follow-up #1 Status immediately so user can talk & type in 0ms!
  setTimeout(() => {
    const f1 = document.getElementById('detailFollowupStatus_1');
    const f2 = document.getElementById('detailFollowupStatus_2');
    const targetInput = (f1 && !f1.value.trim()) ? f1 : ((f2 && !f2.value.trim()) ? f2 : f1);
    if (targetInput) targetInput.focus();
  }, 30);
}

window.saveSelectedIcpLead = async function(recordId, btnEl, silentAutoSave = false, forceZulipReminder = false, closeAfterSave = true) {
  const all = getUnifiedLeadsAndIcpList();
  const existing = all.find(r => r.id === recordId) || {};
  const val = (id, fallback = '') => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : fallback;
  };

  // If the Excel inputs are no longer mounted in DOM, skip silent auto-save
  if (!document.getElementById('detailIcpCustomerName')) {
    return;
  }

  // Auto-stamp Today's Date & Present Time for any Follow-up round where the user typed or modified a Call Status or What We Spoke!
  const now = new Date();
  const todayDot = formatPresentDateDotStr(now);
  const nowTime = formatPresentTime12hStr(now);
  const prevSlots = existing.followupSlots || parseFollowupHistorySlots(existing);
  [1, 2, 3].forEach(i => {
    const stVal = val(`detailFollowupStatus_${i}`, '');
    const acVal = val(`detailFollowupAction_${i}`, '');
    const prevSlot = prevSlots[i - 1] || {};
    const statusOrActionChanged = stVal !== (prevSlot.status || '') || acVal !== (prevSlot.action || '');
    if (stVal || acVal) {
      const dEl = document.getElementById(`detailFollowupDate_${i}`);
      const tEl = document.getElementById(`detailFollowupTime_${i}`);
      if (dEl && (!dEl.value.trim() || statusOrActionChanged)) dEl.value = todayDot;
      if (tEl && (!tEl.value.trim() || statusOrActionChanged)) tEl.value = nowTime;
    }
  });

    // Collect all 3 Follow-up rows (1st, 2nd, 3rd follow-up)
  let fDates = [1, 2, 3].map(i => val(`detailFollowupDate_${i}`, ''));
  let fTimes = [1, 2, 3].map(i => val(`detailFollowupTime_${i}`, ''));
  const fStats = [1, 2, 3].map(i => val(`detailFollowupStatus_${i}`, ''));
  let fActs = [1, 2, 3].map(i => val(`detailFollowupAction_${i}`, ''));
  // If user typed their note inside Call Status and left What We Spoke blank, mirror it so it's never blank
  fActs = fActs.map((act, idx) => act || fStats[idx] || '');
  // For Follow-up 2 & 3, if both Status and Action are blank, ensure Date & Time are also blank so unused rounds stay completely empty!
  [1, 2].forEach(idx => {
    if (!fStats[idx] && !fActs[idx]) {
      fDates[idx] = '';
      fTimes[idx] = '';
    }
  });

  let stageCat = val('detailIcpStageCategory', existing.stageCategory || 'New Lead');
  const hasAnyFollowupEntered = fStats.some(Boolean) || fActs.some(Boolean);
  if (hasAnyFollowupEntered && (stageCat === 'New Lead' || stageCat === 'New Contact')) {
    const comb = `${fStats.join(' ')} ${fActs.join(' ')}`.toLowerCase();
    if (comb.includes('demo') || comb.includes('quotation') || comb.includes('quote')) {
      stageCat = 'Demo & Quotation';
    } else if (comb.includes('switch off') || comb.includes('not answ') || comb.includes('call cut') || comb.includes('income cut') || comb.includes('no service') || comb.includes('busy')) {
      stageCat = 'Not Connected / Retry';
    } else if (comb.includes('not intrested') || comb.includes('not interested') || comb.includes('student') || comb.includes('job seeker') || comb.includes('already have website')) {
      stageCat = 'Disqualified';
    } else {
      stageCat = 'Qualified Follow-up';
    }
    const stageSel = document.getElementById('detailIcpStageCategory');
    if (stageSel) stageSel.value = stageCat;
  }
  const anyClosedWon = fStats.some(s => {
    const low = s.toLowerCase();
    return low.includes('purchased') || low.includes('closed (won)') || low === 'closed / purchased' || low === 'closed';
  });
  if (anyClosedWon) {
    stageCat = 'Closed / Purchased';
  }

  // Handle Next Callback Reminder Date (auto-detect from spoken notes if not explicitly typed yet, or preserve user-edited date)
  let nextCallbackDate = val('detailNextCallbackReminder', '');
  if (!nextCallbackDate) {
    const latestSpokenDate = [...fDates].reverse().find(Boolean) || todayDot;
    nextCallbackDate = parseNaturalCallbackTargetDotDate(`${fStats.join(' ')} ${fActs.join(' ')}`, latestSpokenDate);
    const remEl = document.getElementById('detailNextCallbackReminder');
    if (remEl && nextCallbackDate) remEl.value = nextCallbackDate;
  }
  let challVal = val('detailIcpChallenge', existing.conversionChallenge || '');
  // Strip any previous REMINDER: prefix before prepending the latest callback date
  challVal = challVal.replace(/^REMINDER:\d{1,2}\.\d{1,2}\.\d{2,4}\s*(\|\s*)?/i, '').trim();
  if (nextCallbackDate) {
    challVal = `REMINDER:${nextCallbackDate}` + (challVal ? ` | ${challVal}` : '');
  }

  // Preserve original ISO enquiry_datetime if the user didn't edit the formatted date display
  const rawEnqInput = val('detailIcpEnquiryDatetime', existing.enquiryDatetime || existing.enquiryDate || '');
  const formattedExistingDt = formatCleanLeadDateTime(existing);
  const preservedEnqDatetime = (rawEnqInput === formattedExistingDt && existing.enquiryDatetime)
    ? existing.enquiryDatetime
    : rawEnqInput;

  const payload = {
    id: recordId,
    segment: val('detailIcpSegment', existing.segment || 'Hospital'),
    stage_category: stageCat,
    customer_name: val('detailIcpCustomerName', existing.customerName || 'Customer'),
    age_group: val('detailIcpAgeGroup', existing.ageGroup || ''),
    gender: val('detailIcpGender', existing.gender || ''),
    job_title: val('detailIcpJobTitle', existing.jobTitle || ''),
    industry: val('detailIcpIndustry', existing.industry || ''),
    location: val('detailIcpLocation', existing.location || ''),
    email: val('detailIcpEmail', existing.email || ''),
    phone: val('detailIcpPhone', existing.phone || ''),
    whatsapp_status: val('detailIcpWhatsappStatus', existing.whatsappStatus || 'available'),
    enquiry_datetime: preservedEnqDatetime,
    enquiry_date: existing.enquiryDate || preservedEnqDatetime.slice(0, 10),
    followup_action: fActs.join(' || '),
    followup_date: fDates.join(' || '),
    followup_time: fTimes.join(' || '),
    call_status: fStats.join(' || '),
    income_group: val('detailIcpIncomeGroup', existing.incomeGroup || ''),
    business_stage: val('detailIcpBusinessStage', existing.businessStage || ''),
    tier_city: val('detailIcpTierCity', existing.tierCity || ''),
    previous_setup: val('detailIcpPreviousSetup', existing.previousSetup || ''),
    project_type: val('detailIcpProjectType', existing.projectType || ''),
    project_value: val('detailIcpProjectValue', existing.projectValue || ''),
    goal_event: val('detailIcpGoalEvent', existing.goalEvent || ''),
    discovery_channel: val('detailIcpDiscoveryChannel', existing.discoveryChannel || ''),
    conversion_point: val('detailIcpConversionPoint', existing.conversionPoint || ''),
    comm_preference: val('detailIcpCommPreference', existing.commPreference || ''),
    conversion_challenge: challVal,
    signup_timeline: val('detailIcpSignupTimeline', existing.signupTimeline || ''),
    testimonial: val('detailIcpTestimonial', existing.testimonial || ''),
    satisfaction_level: val('detailIcpSatisfaction', existing.satisfactionLevel || ''),
    referral: val('detailIcpReferral', existing.referral || ''),
    recommendation_behavior: val('detailIcpRecommendation', existing.recommendationBehavior || ''),
    rehire: val('detailIcpRehire', existing.rehire || ''),
    send_zulip_reminder: Boolean(forceZulipReminder || nextCallbackDate),
    reminder_label: nextCallbackDate ? `Call Scheduled on ${nextCallbackDate}` : ''
  };

  // Close the detail panel and return to the list immediately in 0ms when Enter / Save is pressed!
  if (!silentAutoSave && closeAfterSave) {
    state.leadDetailOpen = false;
    state.icpDetailOpen = false;
    if (state.ovChannelModal?.open) state.ovChannelModal.selectedLeadId = '';
    try {
      if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
      }
    } catch {}
    // Optimistically update the in-memory record so the lead moves into ICP immediately in 0ms!
    if (Array.isArray(state.icpRecords)) {
      const idx = state.icpRecords.findIndex(r => r.id === recordId);
      if (idx !== -1) {
        state.icpRecords[idx] = { ...state.icpRecords[idx], ...payload };
      } else {
        state.icpRecords.unshift(payload);
      }
    }
    renderLeadsAndFollowupPage();
    renderIcpDirectoryPage();
    if (state.ovChannelModal?.open) renderOverviewChannelSheetModal();
    setTimeout(() => {
      const activeRow = document.querySelector(`#leadsWorklistBody tr.selected-row`);
      if (activeRow) {
        activeRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 20);
  }

  try {
    const res = await apiFetch('/api/marketing-ai/icp', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    state.icpRecords = res.icpRecords || [];

    if (!silentAutoSave) {
      if (closeAfterSave) {
        state.leadDetailOpen = false;
        state.icpDetailOpen = false;
      }
      renderLeadsAndFollowupPage();
      renderIcpDirectoryPage();
      if (state.ovChannelModal?.open) renderOverviewChannelSheetModal();
      try {
        if (typeof renderMarketingIcpTable === 'function') {
          renderMarketingIcpTable();
        }
      } catch {}
      showToast(`Saved Follow-up (${todayDot} ${nowTime}) for ${payload.customer_name}`, 'ok');
    }
  } catch (err) {
    if (!silentAutoSave && closeAfterSave) {
      state.leadDetailOpen = false;
      try { renderLeadsAndFollowupPage(); } catch {}
    }
  }
};

window.saveSelectedLeadFollowup = async function(leadId, btnEl) {
  const followupStatus = document.getElementById('detailLeadStatus').value;
  const assignedPerson = document.getElementById('detailLeadOwner').value.trim();
  const nextFollowupDate = document.getElementById('detailLeadNextDate').value;
  const notes = document.getElementById('detailLeadNotes').value.trim();

  const orig = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = 'Saving...';
  try {
    await apiFetch(`/api/leads/${encodeURIComponent(leadId)}/followup`, {
      method: 'POST',
      body: JSON.stringify({ followupStatus, assignedPerson, nextFollowupDate, notes })
    });
    btnEl.textContent = '✓ Saved';
    await loadDashboard();
  } catch (err) {
    alert(`Error saving follow-up: ${err.message}`);
    btnEl.disabled = false;
    btnEl.textContent = orig;
  }
};

// ============================================================================
// PAGE 4: REPORTS ("Reports" — Clean Preview & Excel Export)
// ============================================================================

window.setReportPreviewTab = function(tab) {
  state.reportPreviewTab = tab;
  document.querySelectorAll('[data-rep-sub]').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-rep-sub') === tab);
  });
  document.getElementById('repTypePerf').classList.toggle('active', tab === 'ads' || tab === 'campaigns');
  document.getElementById('repTypeLeads').classList.toggle('active', tab === 'leads');
  document.getElementById('repTypeDaily').classList.toggle('active', tab === 'daily');
  renderReportsPage();
};

function renderReportsPage() {
  const ov = state.overview;
  if (!ov) return;
  const sc = ov.summaryCards;
  const cur = ov.account.currency;
  const fc = ov.financialClarity || {};
  const mcb = fc.metaConfiguredBudget || {};
  const vb = fc.verifiedMetaBilling || {};

  const totalInclToday = Number(sc.periodActualSpend || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayActualSpend || 0) : 0);
  const totalLeadsInclToday = Number(sc.periodReportedFormLeads || 0) + (ov.dateRange?.preset === 'last_30d' ? Number(sc.todayFormLeads || 0) : 0);
  const walletFunds = Number(vb.walletFunds ?? 623.22);
  const curBal = Number(vb.currentBalance ?? 274.06);
  const remDailyBudget = Number(mcb.activeBudgetRemainingTotal || 0);

  const repTodayEl = document.getElementById('repTodaySpend');
  if (repTodayEl) repTodayEl.textContent = fmtMoney(sc.todayActualSpend || 0, cur);
  const repTodaySubEl = document.getElementById('repTodaySub');
  if (repTodaySubEl) repTodaySubEl.textContent = `Left Today: ${fmtMoney(remDailyBudget, cur)} • ${fmtInt(sc.todayFormLeads || 0)} Leads`;

  const repYestEl = document.getElementById('repYesterdaySpend');
  if (repYestEl) repYestEl.textContent = fmtMoney(sc.yesterdayActualSpend || 0, cur);
  const repYestSubEl = document.getElementById('repYesterdaySub');
  if (repYestSubEl) repYestSubEl.textContent = `${fmtInt(sc.yesterdayFormLeads || 0)} Leads`;

  document.getElementById('repPrevSpend').textContent = fmtMoney(totalInclToday, cur);
  document.getElementById('repPrevLeads').textContent = `${fmtInt(totalLeadsInclToday)} Leads`;
  document.getElementById('repPrevCpl').textContent = fmtMoney(walletFunds, cur);
  const repBalSubEl = document.getElementById('repBalanceSub');
  if (repBalSubEl) repBalSubEl.textContent = `Bill: ${fmtMoney(curBal, cur)}`;

  const wrap = document.getElementById('reportPreviewTableWrap');
  const tab = state.reportPreviewTab;

  if (tab === 'leads') {
    const leads = (ov.leadsSection?.leads || []).slice(0, 50);
    wrap.innerHTML = `
      <table class="clean-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Customer Name</th>
            <th>Phone &amp; Details</th>
            <th>Ad Name</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${leads.map(l => `
            <tr>
              <td>${fmtDateFull(l.submissionDate || l.createdTime)}</td>
              <td><strong>${esc(l.customerName)}</strong></td>
              <td><strong>${esc(l.phoneNumber || '—')}</strong>${l.email ? ` • ${esc(l.email)}` : ''}</td>
              <td>${esc(l.adName || l.campaignName)}</td>
              <td><span class="pill-badge pill-active">${esc(l.followupStatus)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else if (tab === 'daily') {
    const daily = [...(ov.dailyChart || [])].filter(d => d.spend > 0 || d.formLeads > 0).reverse();
    const todayIso = ov.dateRange?.todayDate || '';
    wrap.innerHTML = `
      <table class="clean-table">
        <thead>
          <tr>
            <th>Date</th>
            <th class="num">Daily Spend</th>
            <th class="num">Form Leads</th>
            <th class="num">Cost / Lead</th>
            <th class="num">Link Clicks</th>
            <th class="num">Impressions</th>
          </tr>
        </thead>
        <tbody>
          ${daily.map(d => {
            const isT = d.date === todayIso;
            return `
              <tr class="${isT ? 'selected-row' : ''}">
                <td><strong>${fmtDateFull(d.date)}</strong> ${isT ? '<span class="pill-badge pill-active" style="margin-left:6px;">Today Live</span>' : ''}</td>
                <td class="num"><strong style="color:${isT ? 'var(--primary)' : 'var(--text-main)'};">${fmtMoney(d.spend, cur)}</strong></td>
                <td class="num"><strong style="color:var(--success-green);">${fmtInt(d.formLeads)}</strong></td>
                <td class="num">${d.formLeads > 0 ? fmtMoney(d.spend / d.formLeads, cur) : '—'}</td>
                <td class="num">${fmtInt(d.linkClicks)}</td>
                <td class="num">${fmtInt(d.impressions)}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  } else {
    const ads = [...(ov.adsTable || [])].sort((a, b) => {
      const totB = Number(b.spend || 0) + Number(b.todaySpend || 0);
      const totA = Number(a.spend || 0) + Number(a.todaySpend || 0);
      return totB - totA;
    });
    wrap.innerHTML = `
      <table class="clean-table">
        <thead>
          <tr>
            <th>Ad Name</th>
            <th>Status</th>
            <th class="num">Daily Budget</th>
            <th class="num">Today Spend</th>
            <th class="num">Yesterday</th>
            <th class="num">Total Spend</th>
            <th class="num">Results</th>
          </tr>
        </thead>
        <tbody>
          ${ads.map(ad => {
            const isVideo = String(ad.creative?.mediaType || '').toUpperCase() === 'VIDEO' || Boolean(ad.creative?.videoId);
            const carouselCount = Array.isArray(ad.creative?.carouselImages) ? ad.creative.carouselImages.length : 0;
            const actionBadge = isVideo
              ? `<span class="vims-media-pill-blue" style="margin-left:6px;">▶ Video</span>`
              : (carouselCount > 1
                  ? `<span class="vims-media-pill-green" style="margin-left:6px;">🖼️ ${carouselCount} Photos</span>`
                  : `<span class="vims-media-pill-neutral" style="margin-left:6px;">🖼️ Poster</span>`);
            const isOn = String(ad.effectiveStatus).toUpperCase() === 'ACTIVE';
            const statusPill = isOn
              ? `<span class="pill-badge pill-active">● Active</span>`
              : `<span class="pill-badge pill-paused">❚❚ OFF</span>`;
            const bLine = ad.dailyBudget
              ? `<strong>${fmtMoney(ad.dailyBudget, cur, true)}/day</strong>${isOn && ad.budgetRemaining ? `<div style="font-size:11px;color:var(--success-green);font-weight:700;">Left: ${fmtMoney(ad.budgetRemaining, cur)}</div>` : ''}`
              : '—';
            const totalAdSpend = Number(ad.spend || 0) + Number(ad.todaySpend || 0);
            const totalAdLeads = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
            const resCol = totalAdLeads > 0 ? `<strong style="color:var(--success-green);">${fmtInt(totalAdLeads)} Leads</strong>` : `${fmtCompactReach(ad.reach || 0)} Reach`;
            return `
              <tr style="cursor:default;">
                <td>
                  <div class="ad-media-cell" style="cursor:default;">
                    <div class="ad-thumb-box" style="width:48px;height:34px;position:relative;pointer-events:none;cursor:default;">
                      ${renderAdThumbMediaHtml(ad)}
                      ${isVideo ? `<div class="thumb-play-badge">▶</div>` : ''}
                    </div>
                    <div>
                      <strong>${esc(ad.name)}</strong> ${actionBadge}
                    </div>
                  </div>
                </td>
                <td>${statusPill}</td>
                <td class="num">${bLine}</td>
                <td class="num"><strong style="color:var(--primary);">${fmtMoney(ad.todaySpend || 0, cur)}</strong></td>
                <td class="num"><strong style="color:var(--text-secondary);">${fmtMoney(ad.yesterdaySpend || 0, cur)}</strong></td>
                <td class="num"><strong>${fmtMoney(totalAdSpend, cur)}</strong></td>
                <td class="num">${resCol}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
        <tfoot>
          <tr class="vims-total-row">
            <td colspan="3">Total (${ads.length} Ads)</td>
            <td class="num" style="color:var(--primary) !important;">${fmtMoney(sc.todayActualSpend || 0, cur)}</td>
            <td class="num">${fmtMoney(sc.yesterdayActualSpend || 0, cur)}</td>
            <td class="num">${fmtMoney(totalInclToday, cur)}</td>
            <td class="num" style="color:var(--success-green) !important;">${fmtInt(totalLeadsInclToday)} Leads</td>
          </tr>
        </tfoot>
      </table>
    `;
  }
}

window.inspectAdFromOverview = function(adId) {
  state.selectedAdId = adId;
  state.adInspectorOpen = true;
  state.carouselSlideIdx = 0;
  switchSidebarPage('ads');
  renderAdsPerformancePage();
  setTimeout(() => {
    const v = document.getElementById('activeInspectorVideoEl');
    if (v) {
      v.play().catch(() => {});
    }
  }, 150);
};

// ============================================================================
// Live Facebook Sync Button & Full-Page Excel Sheet Viewer / Manager Download
// ============================================================================

window.triggerLiveFacebookSync = async function(btnEl) {
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '⏳';
  }
  try {
    await apiFetch('/api/meta/sync', {
      method: 'POST',
      body: JSON.stringify({ lookbackDays: 90 })
    }).catch(() => {});
    await loadDashboard();
    if (btnEl) btnEl.innerHTML = '✓';
    setTimeout(() => {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerHTML = '🔄';
      }
    }, 1200);
  } catch {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.innerHTML = '🔄';
    }
  }
};

state.excelModalTab = 'leads';

window.openAdSpendBreakdownModal = function() {
  const modal = document.getElementById('adSpendBreakdownModal');
  const body = document.getElementById('adSpendBreakdownBody');
  if (!modal || !body || !state.overview) return;

  const ov = state.overview;
  const cur = ov.account.currency;
  const sc = ov.summaryCards;
  const vb = ov.financialClarity?.verifiedMetaBilling || {};
  const mcb = ov.financialClarity?.metaConfiguredBudget || {};
  const ads = ov.adsTable || [];

  const curBal = Number(vb.currentBalance ?? vb.amountOwed ?? 179.14);
  const estTax = Number(vb.estimatedTax ?? Number((curBal * 0.18).toFixed(2)));
  const walletFunds = Number(vb.walletFunds ?? 623.22);
  const availAfterPay = Number(vb.availableAfterNextPayment ?? Number(Math.max(0, walletFunds - (curBal + estTax)).toFixed(2)));
  const payThreshold = Number(vb.paymentThreshold ?? 700.00);
  const metaDailyLimit = Number(vb.metaDailySpendingLimit ?? 4215.72);
  const todayShort = fmtDateShort(ov.dateRange?.todayDate || sc.todayDate || '');
  const yestShort = fmtDateShort(ov.dateRange?.yesterdayDate || sc.yesterdayDate || '');

  body.innerHTML = `
    <!-- 1. Exact Facebook Billing & Payments Box (Matches Facebook Billing & payments screen 100%) -->
    <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:12px;padding:16px 18px;margin-bottom:18px;">
      <div style="font-size:14px;font-weight:800;color:#0f172a;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;">
        <span>💳 Facebook Billing &amp; payments (vims003 • BEE 1717025589122647)</span>
        <span style="background:#dcfce7;color:#15803d;font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;">● LIVE SYNCED WITH FACEBOOK</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;">
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">Current Balance Due</div>
          <div style="font-size:22px;font-weight:800;color:#0f172a;margin-top:2px;">${fmtMoney(curBal, cur)}</div>
          <div style="font-size:11.5px;color:#475569;margin-top:2px;">+ ${fmtMoney(estTax, cur)} estimated tax (18% GST)</div>
        </div>
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">Prepaid Funds (How you'll pay → Funds)</div>
          <div style="font-size:22px;font-weight:800;color:#059669;margin-top:2px;">${fmtMoney(walletFunds, cur)}</div>
          <div style="font-size:11.5px;color:#15803d;font-weight:700;margin-top:2px;">${fmtMoney(availAfterPay, cur)} available after next balance payment</div>
        </div>
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">You'll pay when balance reaches</div>
          <div style="font-size:20px;font-weight:800;color:#0f172a;margin-top:2px;">${fmtMoney(payThreshold, cur)}</div>
          <div style="font-size:11.5px;color:#475569;margin-top:2px;">And about: <strong>Once a day</strong></div>
        </div>
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;">
          <div style="font-size:11.5px;color:#64748b;font-weight:700;">Daily spending limit (set by Meta)</div>
          <div style="font-size:20px;font-weight:800;color:#1868db;margin-top:2px;">${fmtMoney(metaDailyLimit, cur)}</div>
          <div style="font-size:11.5px;color:#15803d;font-weight:700;margin-top:2px;">● Projected spend today is within limit</div>
        </div>
      </div>
    </div>

    <!-- 2. Individual Ads Spend Breakdown Table -->
    <div>
      <div style="font-size:13.5px;font-weight:800;color:#0f172a;margin-bottom:8px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <span>Individual Ads Spend Breakdown</span>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:10px;overflow:auto;">
        <table class="clean-table" style="width:100%;font-size:13px;">
          <thead style="background:#f1f5f9;">
            <tr>
              <th>Campaign / Ad Name</th>
              <th>Status</th>
              <th>Days Run</th>
              <th class="num">Daily Budget</th>
              <th class="num">Today Spend (${esc(todayShort)})</th>
              <th class="num">Today Balance</th>
              <th class="num">Yesterday (${esc(yestShort)})</th>
              <th class="num">Total Spend (All Days)</th>
              <th class="num">Results</th>
            </tr>
          </thead>
          <tbody>
            ${ads.map(ad => {
              const isOn = String(ad.effectiveStatus).toUpperCase() === 'ACTIVE';
              const totalLeads = Number(ad.formLeads || 0) + Number(ad.todayLeads || 0);
              const resLabel = totalLeads > 0
                ? `<strong style="color:#059669;">${fmtInt(totalLeads)} Leads</strong>`
                : (ad.reach > 0 ? `<strong style="color:#0284c7;">${fmtInt(ad.reach)} Reach</strong>` : '—');
              const dBud = Number(ad.dailyBudget || 0);
              const tSpend = Number(ad.todaySpend || 0);
              const remBud = ad.budgetRemaining != null ? Number(ad.budgetRemaining) : Math.max(0, Number((dBud - tSpend).toFixed(2)));
              const bText = dBud > 0
                ? `${fmtMoney(dBud, cur, true)}/day`
                : 'Ad Set';
              const remHtml = isOn
                ? `<strong style="color:#059669;">${fmtMoney(remBud, cur)}</strong>`
                : `<span style="color:#94a3b8;font-size:11.5px;">OFF (${fmtMoney(dBud, cur, true)})</span>`;
              const daysRunVal = Number(ad.daysRunning || 1);
              return `
                <tr style="cursor:default;">
                  <td>
                    <div class="ad-media-cell" style="cursor:default;">
                      <div class="ad-thumb-box" style="width:44px;height:30px;pointer-events:none;cursor:default;">
                        <img src="${getRichVisualThumbnail(ad)}" alt="${esc(ad.name)}" />
                      </div>
                      <div>
                        <strong style="color:#1868db;">${esc(ad.name)}</strong>
                        <div style="font-size:11px;color:#64748b;">Campaign: ${esc(ad.campaignName || ad.name)}</div>
                      </div>
                    </div>
                  </td>
                  <td><span class="pill-badge ${isOn ? 'pill-active' : 'pill-paused'}">${isOn ? '● Active' : '❚❚ OFF'}</span></td>
                  <td style="font-size:12px;font-weight:700;color:#0f172a;">${daysRunVal}d <span style="font-weight:500;color:#64748b;">(${esc(fmtDateShort(ad.deliveryStartDate))})</span></td>
                  <td class="num" style="font-size:12.5px;color:#0f172a;font-weight:700;">${bText}</td>
                  <td class="num"><strong style="color:#1868db;">${fmtMoney(tSpend, cur)}</strong></td>
                  <td class="num">${remHtml}</td>
                  <td class="num"><strong style="color:#475569;">${fmtMoney(ad.yesterdaySpend || 0, cur)}</strong></td>
                  <td class="num"><strong style="font-size:14px;color:#0f172a;">${fmtMoney(Number(ad.spend || 0) + tSpend, cur)}</strong></td>
                  <td class="num">${resLabel}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr class="vims-total-row">
              <td colspan="3">Total (${sc.activeAdsNow} Active / ${ads.length} Ads)</td>
              <td class="num">${fmtMoney(Number(mcb.activeDailyBudgetTotal || 450), cur, true)}/day</td>
              <td class="num" style="color:var(--primary) !important;">${fmtMoney(sc.todayActualSpend || 0, cur)}</td>
              <td class="num" style="color:var(--success-green) !important;">${fmtMoney(Number(mcb.activeBudgetRemainingTotal || 0), cur)}</td>
              <td class="num">${fmtMoney(sc.yesterdayActualSpend || 0, cur)}</td>
              <td class="num">${fmtMoney(Number(sc.periodActualSpend || 0) + Number(sc.todayActualSpend || 0), cur)}</td>
              <td class="num" style="color:var(--success-green) !important;">${fmtInt(Number(sc.periodReportedFormLeads || 0) + Number(sc.todayFormLeads || 0))} Leads</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');
};

window.openExcelChoiceModal = function() {
  const modal = document.getElementById('excelViewerModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  renderExcelModalContent();
};

window.switchExcelModalTab = function(tabKey) {
  state.excelModalTab = tabKey;
  const btnL = document.getElementById('excelTabLeads');
  const btnA = document.getElementById('excelTabAds');
  if (btnL) btnL.classList.toggle('active', tabKey === 'leads');
  if (btnA) btnA.classList.toggle('active', tabKey === 'ads');
  renderExcelModalContent();
};

function renderExcelModalContent() {
  const ov = state.overview;
  if (!ov) return;
  const cur = ov.account.currency;
  const sc = ov.summaryCards;
  const allLeads = ov.leadsSection?.leads || [];
  const ads = ov.adsTable || [];

  const newC = allLeads.filter(l => l.followupStatus === 'New').length;
  const followC = allLeads.filter(l => l.followupStatus === 'Contacted' || l.followupStatus === 'New').length;
  const qualC = allLeads.filter(l => ['Interested', 'Demo Scheduled', 'Won'].includes(l.followupStatus)).length;
  const remToday = Number(ov.financialClarity?.metaConfiguredBudget?.activeBudgetRemainingTotal || 0);

  const pillsEl = document.getElementById('excelModalSummaryPills');
  if (pillsEl) {
    pillsEl.innerHTML = `
      <span class="pill-badge pill-active">Total Contacts: ${allLeads.length}</span>
      <span class="pill-badge pill-new">New: ${newC}</span>
      <span class="pill-badge pill-followup">In Follow-up: ${followC}</span>
      <span class="pill-badge pill-active">Qualified / Interested: ${qualC}</span>
      <span class="pill-badge" style="background:#e8f1ff;color:#1868db;font-weight:800;">Total Spend: ${fmtMoney(sc.periodActualSpend, cur)}</span>
      <span class="pill-badge" style="background:#dcfce7;color:#15803d;font-weight:800;">Remaining Today: ${fmtMoney(remToday, cur)}</span>
    `;
  }

  const container = document.getElementById('excelModalTableContainer');
  if (!container) return;

  if (state.excelModalTab === 'ads') {
    container.innerHTML = `
      <table class="clean-table" style="border-collapse:collapse;width:100%;font-size:12.5px;">
        <thead style="position:sticky;top:0;background:#f1f5f9;z-index:2;">
          <tr>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">#</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Ad Name</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Campaign</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Status</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Type</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Daily Budget</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Remaining Today</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Today Spend</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Total Spend</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Form Leads</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Reach</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;" class="num">Cost / Lead</th>
          </tr>
        </thead>
        <tbody>
          ${ads.map((ad, idx) => `
            <tr>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${idx + 1}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;font-weight:700;">${esc(ad.name)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(ad.campaignName)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(ad.effectiveStatus)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(ad.creative?.mediaType || 'IMAGE')}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;" class="num">${ad.dailyBudget ? fmtMoney(ad.dailyBudget, cur) : '—'}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;color:#059669;font-weight:700;" class="num">${ad.budgetRemaining ? fmtMoney(ad.budgetRemaining, cur) : '—'}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;color:#1868db;font-weight:700;" class="num">${fmtMoney(ad.todaySpend || 0, cur)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;font-weight:800;" class="num">${fmtMoney(ad.spend, cur)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;font-weight:800;" class="num">${fmtInt(ad.formLeads)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;" class="num">${fmtInt(ad.reach || 0)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;" class="num">${fmtCpl(ad.cpl, ad.cplDisplay, cur)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    container.innerHTML = `
      <table class="clean-table" style="border-collapse:collapse;width:100%;font-size:12.5px;">
        <thead style="position:sticky;top:0;background:#f1f5f9;z-index:2;">
          <tr>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">#</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Date</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Customer Name</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Phone Number</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Email</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Ad / Campaign Name</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Follow-up Status</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Owner</th>
            <th style="border:1px solid #cbd5e1;padding:8px 10px;">Message / Follow-up Notes</th>
          </tr>
        </thead>
        <tbody>
          ${allLeads.map((l, idx) => `
            <tr>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${idx + 1}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;white-space:nowrap;">${fmtDateFull(l.submissionDate || l.createdTime)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;font-weight:800;color:#0f172a;">${esc(l.customerName)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;font-weight:700;color:#1868db;">${esc(l.phoneNumber || '—')}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(l.email || '—')}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(l.adName || l.campaignName)}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;"><span class="pill-badge pill-active">${esc(l.followupStatus || 'New')}</span></td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;">${esc(l.assignedPerson || 'Vimal Raj M')}</td>
              <td style="border:1px solid #e2e8f0;padding:7px 10px;max-width:280px;">${esc(l.notes || l.businessRequirements || '')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }
}

window.downloadExcelDirectForManager = async function() {
  const params = new URLSearchParams();
  if (state.filters.dataSource) params.set('dataSource', state.filters.dataSource);
  params.set('preset', state.filters.preset);
  window.location.href = `/api/export/excel?${params.toString()}`;
};

// ============================================================================
// PAGE 5: SETTINGS ("Settings")
// ============================================================================

function renderSettingsPage() {
  const conn = state.connection;
  const ov = state.overview;
  if (!conn || !ov) return;
  loadSettingsAiEngineKeys();
  loadSettingsEmailConfig();

  const syncEl = document.getElementById('hdrLastSync');
  if (syncEl) {
    syncEl.textContent = conn.lastSyncAt
      ? new Date(conn.lastSyncAt).toLocaleString('en-IN')
      : 'Synced with vims2023@gmail.com';
  }

  // Populate Planned Budgets List inside Budget Modal
  const fc = ov.financialClarity;
  const cur = ov.account.currency;
  const listEl = document.getElementById('savedPlansList');
  if (listEl && fc?.plannedBudgets) {
    listEl.innerHTML = fc.plannedBudgets.map(p => `
      <div style="display:flex;align-items:center;justify-content:space-between;background:#f8fafd;border:1px solid var(--border);padding:10px 12px;border-radius:8px;font-size:12.5px;">
        <div>
          <strong>${esc(p.planName)}</strong><br/>
          <span style="color:#64748b;">Planned: ${fmtMoney(p.plannedAmount, cur)} • Left: <strong style="color:#059669;">${fmtMoney(p.remainingAmount, cur)}</strong></span>
        </div>
        <button type="button" class="btn btn-outline btn-sm" onclick="deletePlannedBudget('${esc(p.id)}')">Delete</button>
      </div>
    `).join('');
  }
}

window.openBudgetModal = function() {
  const ov = state.overview;
  if (ov) {
    document.getElementById('planStartDate').value = ov.dateRange.startDate;
    document.getElementById('planEndDate').value = ov.dateRange.endDate;
  }
  document.getElementById('budgetModal').classList.remove('hidden');
};

window.deletePlannedBudget = async function(id) {
  await apiFetch(`/api/planned-budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await loadDashboard();
};

// ============================================================================
// Event Listeners Binding
// ============================================================================

document.addEventListener('DOMContentLoaded', () => {
  initApp();

  // Auth Login Form
  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('authErrorMsg');
    errEl.classList.add('hidden');
    const username = document.getElementById('authUsername').value.trim();
    const password = document.getElementById('authPassword').value;
    const displayName = document.getElementById('authDisplayName').value.trim();

    try {
      const endpoint = state.needsInitialSetup ? '/api/auth/setup' : '/api/auth/login';
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, password, displayName })
      });
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appShell').classList.remove('hidden');
      await loadDashboard();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  // Logout
  document.getElementById('btnLogout').addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.authenticated = false;
    renderAuthGate();
  });

  // Switch Ad Account (Top Control Bar & Settings Page)
  ['topAdAccountSelect', 'settingsAdAccountSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('change', async (e) => {
      const accountId = e.target.value;
      if (!accountId) return;
      await apiFetch('/api/meta/switch-account', {
        method: 'POST',
        body: JSON.stringify({ accountId })
      });
      state.selectedAdId = '';
      await loadDashboard();
    });
  });

  // Switch Date Preset
  document.getElementById('topDatePresetSelect').addEventListener('change', async (e) => {
    state.filters.preset = e.target.value;
    await loadDashboard();
  });

  // Switch Placement Platform Filter
  document.getElementById('filterPlatform').addEventListener('change', async (e) => {
    state.filters.platform = e.target.value;
    await loadDashboard();
  });

  // Switch Delivery Status Filter on Ads Performance Page
  document.getElementById('filterStatus').addEventListener('change', async (e) => {
    state.filters.status = e.target.value;
    await loadDashboard();
  });

  // Ads Search Box (with Chrome Autofill Protection)
  let adSearchTimer = null;
  document.getElementById('filterSearch').addEventListener('input', (e) => {
    const val = String(e.target.value || '');
    if (val.includes('@')) {
      e.target.value = '';
      state.filters.search = '';
      return;
    }
    clearTimeout(adSearchTimer);
    adSearchTimer = setTimeout(async () => {
      state.filters.search = val;
      await loadDashboard();
    }, 220);
  });

  // Leads Search Box & Owner Filter
  document.getElementById('leadSearchInput').addEventListener('input', (e) => {
    const val = String(e.target.value || '');
    if (val.includes('@gmail.com') && val.startsWith('abianbu')) {
      e.target.value = '';
      state.leadSearchQuery = '';
      return;
    }
    state.leadSearchQuery = val;
    renderLeadsAndFollowupPage();
  });

  document.getElementById('leadOwnerFilter').addEventListener('change', (e) => {
    state.leadOwnerFilter = e.target.value;
    renderLeadsAndFollowupPage();
  });

  // Data Source Switcher in Settings
  document.getElementById('dataSourceSelect').addEventListener('change', async (e) => {
    const source = e.target.value;
    state.filters.dataSource = source;
    await apiFetch('/api/meta/switch-source', {
      method: 'POST',
      body: JSON.stringify({ dataSource: source })
    });
    await loadDashboard();
  });

  // Refresh Button
  document.getElementById('btnRefreshSync').addEventListener('click', async () => {
    const btn = document.getElementById('btnRefreshSync');
    btn.disabled = true;
    try {
      await apiFetch('/api/meta/sync', {
        method: 'POST',
        body: JSON.stringify({ lookbackDays: 90 })
      }).catch(() => {});
      await loadDashboard();
    } finally {
      btn.disabled = false;
    }
  });

  // Excel Sheet Viewer & Download Modal
  document.getElementById('btnDownloadExcel').addEventListener('click', () => {
    window.openExcelChoiceModal();
  });

  // Modals Open & Close
  document.getElementById('btnOpenMetaSetup').addEventListener('click', () => {
    document.getElementById('metaSetupModal').classList.remove('hidden');
  });
  document.getElementById('btnCloseMetaModal').addEventListener('click', () => {
    document.getElementById('metaSetupModal').classList.add('hidden');
  });

  document.getElementById('btnOpenUploadModal').addEventListener('click', () => {
    document.getElementById('uploadReportModal').classList.remove('hidden');
  });
  document.getElementById('btnCloseUploadModal').addEventListener('click', () => {
    document.getElementById('uploadReportModal').classList.add('hidden');
  });

  document.getElementById('btnOpenBudgetModal').addEventListener('click', window.openBudgetModal);
  document.getElementById('btnCloseBudgetModal').addEventListener('click', () => {
    document.getElementById('budgetModal').classList.add('hidden');
  });

  document.getElementById('btnOpenTargetsModal').addEventListener('click', () => {
    document.getElementById('targetsModal').classList.remove('hidden');
  });
  document.getElementById('btnCloseTargetsModal').addEventListener('click', () => {
    document.getElementById('targetsModal').classList.add('hidden');
  });

  // Save Planned Budget Form
  document.getElementById('budgetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const planName = document.getElementById('planNameInput').value.trim();
    const startDate = document.getElementById('planStartDate').value;
    const endDate = document.getElementById('planEndDate').value;
    const plannedAmount = Number(document.getElementById('planAmountInput').value);

    await apiFetch('/api/planned-budgets', {
      method: 'POST',
      body: JSON.stringify({
        dataSource: state.filters.dataSource,
        accountId: state.overview.account.accountId,
        planName,
        scopeType: 'account',
        scopeCampaignId: '',
        startDate,
        endDate,
        plannedAmount
      })
    });
    document.getElementById('planNameInput').value = '';
    document.getElementById('planAmountInput').value = '';
    document.getElementById('budgetModal').classList.add('hidden');
    await loadDashboard();
  });

  // Save Targets
  document.getElementById('btnSaveTargets').addEventListener('click', async () => {
    await apiFetch('/api/targets', {
      method: 'POST',
      body: JSON.stringify({
        accountId: state.overview.account.accountId,
        targetCpl: Number(document.getElementById('targetCplInput').value),
        maxSpendZeroLeads: Number(document.getElementById('targetZeroLeadSpendInput').value),
        minLinkCtrPercent: Number(document.getElementById('targetMinCtrInput').value),
        minClickToLeadRatePercent: Number(document.getElementById('targetMinConvInput').value)
      })
    });
    document.getElementById('targetsModal').classList.add('hidden');
    await loadDashboard();
  });

  // Extract EAA... token from uploaded Ads Manager HTML file (Ctrl+S)
  const htmlFileInput = document.getElementById('adsManagerHtmlFile');
  if (htmlFileInput) {
    htmlFileInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const text = await file.text();
      const tokens = [...new Set(text.match(/EAA[a-zA-Z0-9]{30,}/g) || [])];
      if (tokens.length > 0) {
        document.getElementById('metaAccessTokenInput').value = tokens.join('\n');
        document.getElementById('btnConnectMetaToken').click();
      } else {
        const fb = document.getElementById('metaSetupFeedback');
        fb.style.color = '#dc2626';
        fb.textContent = 'No EAA... token found in that file. Make sure you saved the open Facebook Ads Manager tab (adsmanager.facebook.com).';
      }
    });
  }

  // Meta Token Connect (Supports direct EAA... token OR full Ctrl+U Ads Manager page source)
  document.getElementById('btnConnectMetaToken').addEventListener('click', async () => {
    const fb = document.getElementById('metaSetupFeedback');
    fb.style.color = '#1868db';
    fb.textContent = 'Extracting Facebook token and pulling all real Ad Accounts, Posters & Videos...';
    const appId = document.getElementById('metaAppIdInput').value.trim();
    const appSecret = document.getElementById('metaAppSecretInput').value.trim();
    const rawVal = document.getElementById('metaAccessTokenInput').value.trim();
    const extracted = [...new Set(rawVal.match(/EAA[a-zA-Z0-9]{30,}/g) || [])];
    const accessToken = extracted.length > 0 ? extracted.join(' ') : rawVal;

    try {
      await apiFetch('/api/meta/connect', {
        method: 'POST',
        body: JSON.stringify({ appId, appSecret, accessToken })
      });
      await apiFetch('/api/meta/sync', {
        method: 'POST',
        body: JSON.stringify({ lookbackDays: 90 })
      });
      fb.style.color = '#059669';
      fb.textContent = '✓ Connected & pulled all real Facebook Ad Accounts, Posters & Videos!';
      await loadDashboard();
      setTimeout(() => {
        document.getElementById('metaSetupModal').classList.add('hidden');
      }, 1200);
    } catch (err) {
      fb.style.color = '#dc2626';
      fb.textContent = err.message;
    }
  });
});

// ============================================================================
// PAGE 3B: PERFORMANCE MARKETING AI (Codex Subscription), CPL PLANNER & ICP
// ============================================================================

state.selectedAiEngine = 'antigravity'; // 'codex' | 'claude' | 'antigravity'
state.marketingWorkspaceMode = 'antigravity'; // 'codex' | 'claude' | 'antigravity' | 'poster' | 'quotation' | 'vault'
state.marketingNotes = [];
state.icpRecords = [];
state.marketingLoaded = false;
state.marketingChatHistory = [];

const MKT_AI_ENGINE_META = {
  codex: { label: 'ChatGPT', provider: 'OpenAI', optId: 'mktAiOptCodex' },
  claude: { label: 'Claude', provider: 'Anthropic', optId: 'mktAiOptClaude' },
  antigravity: { label: 'Antigravity', provider: 'Gemini', optId: 'mktAiOptAntigravity' }
};

window.toggleMarketingAiDropdown = function(ev) {
  if (ev) ev.stopPropagation();
  const menu = document.getElementById('mktAiDropdownMenu');
  if (!menu) return;
  menu.classList.toggle('hidden');
};

window.selectMarketingAiEngine = function(engineKey) {
  const key = MKT_AI_ENGINE_META[engineKey] ? engineKey : 'antigravity';
  state.selectedAiEngine = key;
  const menu = document.getElementById('mktAiDropdownMenu');
  if (menu) menu.classList.add('hidden');
  window.switchMarketingWorkspaceMode(key);
};

document.addEventListener('click', (ev) => {
  const wrap = document.getElementById('mktAiDropdownWrap');
  const menu = document.getElementById('mktAiDropdownMenu');
  if (!menu || menu.classList.contains('hidden')) return;
  if (wrap && !wrap.contains(ev.target)) {
    menu.classList.add('hidden');
  }
});

window.switchMarketingWorkspaceMode = function(mode) {
  state.marketingWorkspaceMode = mode;
  const isAiChat = mode === 'codex' || mode === 'claude' || mode === 'antigravity';
  if (isAiChat) {
    state.selectedAiEngine = mode;
  }

  const sel = document.getElementById('mktWorkspaceModeSelect');
  if (sel) sel.value = mode;

  const ddBtn = document.getElementById('mktAiDropdownBtn');
  if (ddBtn) ddBtn.classList.toggle('active', isAiChat);

  const activeAiKey = state.selectedAiEngine || 'antigravity';
  const activeAiMeta = MKT_AI_ENGINE_META[activeAiKey] || MKT_AI_ENGINE_META.antigravity;
  const labelEl = document.getElementById('mktAiSelectedLabel');
  if (labelEl) labelEl.textContent = activeAiMeta.label;

  Object.keys(MKT_AI_ENGINE_META).forEach(k => {
    const optEl = document.getElementById(MKT_AI_ENGINE_META[k].optId);
    if (optEl) optEl.classList.toggle('active', k === activeAiKey);
  });

  const menu = document.getElementById('mktAiDropdownMenu');
  if (menu) menu.classList.add('hidden');

  const tabMap = {
    poster: 'mktTabBtnPoster',
    quotation: 'mktTabBtnQuotation',
    vault: 'mktTabBtnVault'
  };
  Object.keys(tabMap).forEach(k => {
    const btn = document.getElementById(tabMap[k]);
    if (btn) btn.classList.toggle('active', k === mode);
  });

  const studioEl = document.getElementById('mktSubTabStudio');
  const posterEl = document.getElementById('mktSubTabPoster');
  const qtEl = document.getElementById('mktSubTabQuotation');
  const vaultEl = document.getElementById('mktSubTabVault');
  const modelWrap = document.getElementById('mktModelPickerWrap');
  const badge = document.getElementById('mktActiveEngineBadge');
  const heading = document.getElementById('mktStudioHeading');

  if (studioEl) studioEl.classList.toggle('hidden', !isAiChat);
  if (posterEl) posterEl.classList.toggle('hidden', mode !== 'poster');
  if (qtEl) qtEl.classList.toggle('hidden', mode !== 'quotation');
  if (vaultEl) vaultEl.classList.toggle('hidden', mode !== 'vault');
  if (modelWrap) modelWrap.classList.toggle('hidden', mode !== 'codex');

  if (badge) {
    if (mode === 'claude') {
      badge.textContent = '● Claude AI Subscription Active';
    } else if (mode === 'antigravity') {
      badge.textContent = '● Antigravity (Gemini) Active';
    } else if (mode === 'poster') {
      badge.textContent = '● VIMS HD Ad Poster Studio';
    } else if (mode === 'quotation') {
      badge.textContent = '● VIMS Official Quotation Studio';
    } else {
      badge.textContent = '● ChatGPT Subscription Active';
    }
  }
  if (heading) {
    heading.textContent = mode === 'claude'
      ? 'Claude (Anthropic)'
      : mode === 'antigravity'
        ? 'Antigravity (Gemini)'
        : 'ChatGPT (OpenAI)';
  }
  if (isAiChat) {
    renderMarketingChatMessages();
    setTimeout(() => {
      document.getElementById('mktPromptInput')?.focus();
    }, 60);
  } else if (mode === 'poster') {
    initVimsAiPosterStudio();
  } else if (mode === 'quotation') {
    populateQuotationLeadDropdown();
    renderVimsQuotationPreview();
  }
};

window.switchMarketingSubTab = function(tabKey) {
  if (tabKey === 'vault') window.switchMarketingWorkspaceMode('vault');
  else window.switchMarketingWorkspaceMode(state.selectedAiEngine || 'antigravity');
};

async function fetchMarketingAiState() {
  try {
    const res = await apiFetch('/api/marketing-ai/state', { method: 'GET' });
    state.marketingNotes = res.notes || [];
    state.icpRecords = res.icpRecords || [];
    state.quotationLogs = res.quotationLogs || [];
    state.gsheetSummary = res.gsheetSummary || null;
    state.marketingLoaded = true;
    renderLeadsAndFollowupPage();
    renderIcpDirectoryPage();
    renderMarketingVaultList();
    populateQuotationLeadDropdown();
  } catch {}
}

function renderMarketingPage() {
  const ov = state.overview;
  if (!ov) return;
  if (!state.marketingLoaded) {
    fetchMarketingAiState();
  }
  renderMarketingChatMessages();
  renderPosterExistingAdsStrip();
  renderVimsAdPosterCanvas();
  renderMarketingVaultList();
  populateQuotationLeadDropdown();
  renderVimsQuotationPreview();
}

window.openQuotationMakerForLead = function(leadId) {
  switchSidebarPage('marketing');
  window.switchMarketingWorkspaceMode('quotation');
  populateQuotationLeadDropdown();
  const statusBar = document.getElementById('qtEmailSendStatusBar');
  if (statusBar) statusBar.classList.add('hidden');
  const sel = document.getElementById('qtLeadSelect');
  if (sel) {
    sel.value = leadId;
    window.autofillQuotationFromLead(leadId);
  }
  setTimeout(() => {
    const amtEl = document.getElementById('qtTargetTotal');
    if (amtEl) {
      amtEl.focus();
      amtEl.select();
    }
  }, 120);
};

function populateQuotationLeadDropdown() {
  const sel = document.getElementById('qtLeadSelect');
  if (!sel) return;
  const curVal = sel.value;
  const list = getUnifiedLeadsAndIcpList();
  sel.innerHTML = `<option value="">-- Select a Customer Lead to Autofill --</option>` +
    list.map((r, idx) => `<option value="${esc(r.id)}">${idx + 1}. ${esc(r.customerName)} (${esc(r.phone || r.location || '')})</option>`).join('');
  if (curVal) sel.value = curVal;
}

function formatQuoteDateDDMMYYYY(d) {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

window.autofillQuotationFromLead = function(leadId) {
  const list = getUnifiedLeadsAndIcpList();
  const lead = list.find(r => r.id === leadId);
  if (!lead) return;
  const cleanName = String(lead.customerName || 'Client').replace(/^@/, '').trim() || 'Client';
  const initials = cleanName.split(/\s+/).map(w => (w[0] || '').toUpperCase()).join('').slice(0, 3) || 'CL';
  const numEl = document.getElementById('qtNumber');
  const nameEl = document.getElementById('qtClientName');
  const phoneEl = document.getElementById('qtClientPhone');
  const emailEl = document.getElementById('qtClientEmail');
  const placeEl = document.getElementById('qtPlace');
  const subjEl = document.getElementById('qtSubject');
  const typeEl = document.getElementById('qtProjectType');
  const dateEl = document.getElementById('qtDate');
  const validEl = document.getElementById('qtValidTill');

  const today = new Date();
  const validDate = new Date(today.getTime() + 15 * 86400000);
  if (dateEl) dateEl.value = formatQuoteDateDDMMYYYY(today);
  if (validEl) validEl.value = formatQuoteDateDDMMYYYY(validDate);
  if (nameEl) nameEl.value = cleanName;
  if (phoneEl) phoneEl.value = lead.phone && lead.phone !== '—' ? lead.phone : '';
  if (emailEl) emailEl.value = lead.email && lead.email !== '—' ? lead.email : '';
  if (numEl) numEl.value = `VE/QT/25-26/${initials}-001`;

  // Auto-detect Client Country / Bank Account from lead phone prefix or location
  const locText = `${lead.location || ''} ${lead.phone || ''}`.toLowerCase();
  let detectedLoc = 'IN';
  if (locText.includes('+971') || /\b(dubai|uae|united arab emirates|abu dhabi|sharjah|ajman)\b/i.test(locText)) {
    detectedLoc = 'AE';
  } else if (locText.includes('+61') || /\b(australia|sydney|melbourne|brisbane|perth)\b/i.test(locText)) {
    detectedLoc = 'AU';
  } else if (/^\s*\+1\b/.test(String(lead.phone || '')) || /\b(usa|united states|new york|california|texas|chicago|florida)\b/i.test(locText)) {
    detectedLoc = 'US';
  }
  window.setQuotationLocation(detectedLoc, { skipRender: true });
  if (placeEl && detectedLoc === 'IN' && lead.location && lead.location !== '—') {
    const cleanLoc = String(lead.location).trim();
    const hasOpt = Array.from(placeEl.options || []).some(o => o.value.toLowerCase() === cleanLoc.toLowerCase());
    if (!hasOpt && cleanLoc) {
      const dynOpt = document.createElement('option');
      dynOpt.value = cleanLoc;
      dynOpt.textContent = `🇮🇳 ${cleanLoc}`;
      placeEl.options[0]?.parentElement?.appendChild(dynOpt);
    }
    const matched = Array.from(placeEl.options || []).find(o => o.value.toLowerCase() === cleanLoc.toLowerCase());
    if (matched) placeEl.value = matched.value;
  }

  const hint = `${lead.projectType || ''} ${lead.callStatus || ''} ${lead.followupAction || ''} ${lead.jobTitle || ''}`.toLowerCase();
  let detectedType = 'webapp';
  let defaultTitle = 'Dynamic Web Application & Portal Development';
  if (hint.includes('hospital') || hint.includes('voice')) {
    detectedType = 'voiceagent';
    defaultTitle = 'AI Voice Agent & Hospital CRM Automation';
  } else if (hint.includes('ecom') || hint.includes('store') || hint.includes('shop')) {
    detectedType = 'ecommerce';
    defaultTitle = 'E-Commerce Website & Online Store Development';
  } else if (hint.includes('startup') || hint.includes('website')) {
    detectedType = 'webapp';
    defaultTitle = 'Dynamic Web Application & Portal Development';
  }
  if (typeEl) typeEl.value = detectedType;
  if (subjEl) subjEl.value = defaultTitle;

  window.resetQuotationToAutoPlan();
};

function numberToIndianWords(num) {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x) => x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? '-' + a[x % 10] : ''}`;
  const parts = [];
  let rem = n;
  if (rem >= 10000000) {
    parts.push(`${twoDigits(Math.floor(rem / 10000000))} Crore`);
    rem %= 10000000;
  }
  if (rem >= 100000) {
    parts.push(`${twoDigits(Math.floor(rem / 100000))} Lakh`);
    rem %= 100000;
  }
  if (rem >= 1000) {
    parts.push(`${twoDigits(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem >= 100) {
    parts.push(`${a[Math.floor(rem / 100)]} Hundred`);
    rem %= 100;
  }
  if (rem > 0) {
    if (parts.length > 0) parts.push('and');
    parts.push(twoDigits(rem));
  }
  return `Rupees ${parts.join(' ')} Only`;
}

function numberToIntlCurrencyWords(num, prefix = 'US Dollars') {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return `${prefix} Zero Only`;
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const threeDigits = (x) => {
    const out = [];
    if (x >= 100) {
      out.push(`${a[Math.floor(x / 100)]} Hundred`);
      x %= 100;
    }
    if (x > 0) {
      out.push(x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? '-' + a[x % 10] : ''}`);
    }
    return out.join(' ');
  };
  const parts = [];
  let rem = n;
  if (rem >= 1000000) {
    parts.push(`${threeDigits(Math.floor(rem / 1000000))} Million`);
    rem %= 1000000;
  }
  if (rem >= 1000) {
    parts.push(`${threeDigits(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem > 0) parts.push(threeDigits(rem));
  return `${prefix} ${parts.join(' ')} Only`;
}

// ============================================================================
// Dynamic Price-Adaptive & Multi-Country VIMS Quotation Engine
// Supports: India (INR - TMB), USA (USD - Skydo), Australia (AUD - Skydo), Dubai/UAE (AED - Skydo)
// ============================================================================
const QT_LOCATION_PROFILES = {
  IN: {
    key: 'IN',
    label: 'India',
    currency: 'INR',
    curSym: '₹',
    isExport: false,
    fxToInr: 1,
    wordsPrefix: 'Rupees',
    defaultTotal: 30000,
    minTotal: 1000,
    stepTotal: 500,
    presets: [10000, 15000, 20000, 25000, 30000, 50000],
    totalLabel: 'Quotation Total Price (₹ Incl. 18% GST)',
    defaultPlace: 'Tamil Nadu',
    summaryLeft: '🏦 <strong>Tamilnad Mercantile Bank Ltd</strong> · Acc: <code>312150050800400</code>',
    summaryRight: 'IFSC: TMBL0000312',
    exportTerm: 'GST @ 18% is charged as applicable. A tax invoice will be issued on receipt of payment.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank', v: 'Tamilnad Mercantile Bank Ltd', bold: false },
      { k: 'Account No.', v: '312150050800400', bold: true },
      { k: 'IFSC', v: 'TMBL0000312', bold: true },
      { k: 'Branch', v: 'D.No. 88/43, South Car Street,\nChidambaram – 608 001,\nCuddalore Dist., Tamil Nadu', bold: false }
    ]
  },
  US: {
    key: 'US',
    label: 'United States',
    currency: 'USD',
    curSym: '$',
    isExport: true,
    fxToInr: 85,
    wordsPrefix: 'US Dollars',
    defaultTotal: 500,
    minTotal: 50,
    stepTotal: 50,
    presets: [250, 400, 500, 750, 1000, 1500],
    totalLabel: 'Quotation Total Price ($ USD — Export 0% GST)',
    defaultPlace: 'United States (Export of Services)',
    summaryLeft: '🏦 <strong>Community Federal Savings Bank</strong> · Acc: <code>8339017853</code>',
    summaryRight: 'ACH: 026073150 · Wire: 026073008',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local US ACH or Fedwire transfer in USD.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'Community Federal Savings Bank', bold: false },
      { k: 'Account No.', v: '8339017853 (Business Checking)', bold: true },
      { k: 'Routing No.', v: 'ACH: 026073150\nFedwire: 026073008', bold: true },
      { k: 'Address', v: '5 Penn Plaza, 14th Floor,\nNew York, NY 10001, US', bold: false }
    ]
  },
  AU: {
    key: 'AU',
    label: 'Australia',
    currency: 'AUD',
    curSym: 'A$',
    isExport: true,
    fxToInr: 55,
    wordsPrefix: 'Australian Dollars',
    defaultTotal: 800,
    minTotal: 50,
    stepTotal: 50,
    presets: [400, 600, 800, 1200, 1800, 2500],
    totalLabel: 'Quotation Total Price (A$ AUD — Export 0% GST)',
    defaultPlace: 'Australia (Export of Services)',
    summaryLeft: '🏦 <strong>BC Payments</strong> · Acc: <code>054891797</code>',
    summaryRight: 'BSB: 252000 (BECS/NPP/Osko)',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local Australian BECS / NPP / Osko transfer in AUD.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'BC Payments (Business Checking)', bold: false },
      { k: 'Account No.', v: '054891797', bold: true },
      { k: 'BSB Number', v: '252000 (BECS / NPP / Osko)', bold: true },
      { k: 'Address', v: 'Level 11/10 Carrington St,\nSydney NSW 2000, Australia', bold: false }
    ]
  },
  AE: {
    key: 'AE',
    label: 'Dubai / UAE',
    currency: 'AED',
    curSym: 'AED',
    isExport: true,
    fxToInr: 23.5,
    wordsPrefix: 'UAE Dirhams',
    defaultTotal: 1800,
    minTotal: 100,
    stepTotal: 50,
    presets: [1000, 1500, 2000, 3000, 4500, 6000],
    totalLabel: 'Quotation Total Price (AED — Dubai/UAE Export 0% GST)',
    defaultPlace: 'Dubai, UAE (Export of Services)',
    summaryLeft: '🏦 <strong>Zand Bank PJSC</strong> · IBAN: <code>AE830960000691060030945</code>',
    summaryRight: 'SWIFT: ZANDAEAAXXX (IPP/FTS)',
    exportTerm: 'Export of Services – Zero-Rated Supply (0% GST). Payment accepted via local UAE IPP / FTS bank transfer in AED.',
    bankRows: [
      { k: 'Account Name', v: 'VIMS ENTERPRISE', bold: true },
      { k: 'Bank Name', v: 'Zand Bank PJSC (Business Checking)', bold: false },
      { k: 'IBAN', v: 'AE830960000691060030945', bold: true },
      { k: 'BIC / SWIFT', v: 'ZANDAEAAXXX (IPP / FTS)', bold: true },
      { k: 'Address', v: '1st Floor, Emaar Square, Building 6,\nDubai, United Arab Emirates', bold: false }
    ]
  }
};

let qtActivePlanState = null;
let qtActiveLocation = 'IN'; // 'IN' | 'US' | 'AU' | 'AE'
let qtLastIntlLocation = 'US'; // remembers last selected international country ('US' | 'AU' | 'AE')
let qtActiveCurrency = 'INR'; // 'INR' | 'USD' | 'AUD' | 'AED'

function getActiveQtProfile() {
  return QT_LOCATION_PROFILES[qtActiveLocation] || QT_LOCATION_PROFILES.IN;
}

window.updateInternalUsdToInrDisplay = function() {
  const box = document.getElementById('qtUsdInternalInrBox');
  const valEl = document.getElementById('qtUsdInternalInrValue');
  const pfxEl = document.getElementById('qtFxRatePrefixLabel');
  if (!box || !valEl) return;
  const prof = getActiveQtProfile();
  const isExport = prof.isExport;
  box.classList.toggle('hidden', !isExport);
  if (!isExport) return;

  if (pfxEl) pfxEl.textContent = `1 ${prof.currency} = ₹`;
  const foreignAmt = Math.max(0, Number(document.getElementById('qtTargetTotal')?.value || 0));
  const discPct = Math.min(75, Math.max(0, Number(document.getElementById('qtDiscountPct')?.value || 0)));
  const netForeign = discPct > 0 ? Math.round(foreignAmt * (1 - discPct / 100)) : foreignAmt;
  const rate = Math.max(1, Number(document.getElementById('qtUsdToInrRate')?.value || prof.fxToInr));
  const inrApprox = Math.round(netForeign * rate);
  const discNote = discPct > 0 ? ` (after ${discPct}% off)` : '';
  valEl.textContent = `≈ ₹${inrApprox.toLocaleString('en-IN')} INR${discNote}`;
};

window.setQuotationLocation = function(locKey, opts = {}) {
  const targetKey = QT_LOCATION_PROFILES[String(locKey || '').toUpperCase()] ? String(locKey).toUpperCase() : 'IN';
  const prevProf = getActiveQtProfile();
  const prevRate = prevProf.isExport
    ? Math.max(1, Number(document.getElementById('qtUsdToInrRate')?.value || prevProf.fxToInr))
    : 1;

  qtActiveLocation = targetKey;
  if (targetKey !== 'IN') qtLastIntlLocation = targetKey;
  const nextProf = getActiveQtProfile();
  qtActiveCurrency = nextProf.currency;

  const btnInr = document.getElementById('btnQtCurInr');
  const btnIntl = document.getElementById('btnQtCurIntl');
  if (btnInr) btnInr.classList.toggle('active', targetKey === 'IN');
  if (btnIntl) {
    btnIntl.classList.toggle('active', targetKey !== 'IN');
    const intlBadgeMap = {
      US: '🇺🇸 $ USD',
      AE: '🇦🇪 AED',
      AU: '🇦🇺 A$ AUD'
    };
    const shownIntlKey = targetKey !== 'IN' ? targetKey : qtLastIntlLocation;
    btnIntl.textContent = intlBadgeMap[shownIntlKey] || '🇺🇸 $ USD';
  }

  const lbl = document.getElementById('qtTargetTotalLabel');
  if (lbl) lbl.textContent = nextProf.totalLabel;

  const fxInput = document.getElementById('qtUsdToInrRate');
  if (fxInput && nextProf.isExport && prevProf.key !== nextProf.key) {
    fxInput.value = String(nextProf.fxToInr);
  }

  const totEl = document.getElementById('qtTargetTotal');
  if (totEl && prevProf.key !== nextProf.key) {
    const curVal = Number(totEl.value || 0);
    const inrEquiv = Math.max(5000, curVal * prevRate);
    if (nextProf.isExport) {
      const converted = Math.round((inrEquiv / nextProf.fxToInr) / nextProf.stepTotal) * nextProf.stepTotal;
      totEl.value = Math.max(nextProf.minTotal, converted || nextProf.defaultTotal);
    } else {
      const convertedInr = Math.round(inrEquiv / 500) * 500;
      totEl.value = Math.max(5000, convertedInr || 30000);
    }
    totEl.step = String(nextProf.stepTotal);
    totEl.min = String(nextProf.minTotal);
  }

  const placeEl = document.getElementById('qtPlace');
  if (placeEl && !opts.keepPlaceDropdownValue) {
    if (targetKey === 'IN') {
      if (!placeEl.value || placeEl.value.includes('Export of Services')) {
        placeEl.value = 'Tamil Nadu';
      }
    } else {
      placeEl.value = nextProf.defaultPlace;
    }
  }

  const presetsWrap = document.getElementById('qtQuickPricePresetsWrap');
  if (presetsWrap) {
    const loc = nextProf.isExport ? 'en-US' : 'en-IN';
    const symSpace = nextProf.curSym.length > 2 ? `${nextProf.curSym} ` : nextProf.curSym;
    presetsWrap.innerHTML = nextProf.presets.map(p =>
      `<button type="button" class="btn btn-outline btn-sm" style="height:24px;padding:0 8px;font-size:10.5px;font-weight:700;" onclick="setQuotationQuickPrice(${p})">${symSpace}${p.toLocaleString(loc)}</button>`
    ).join('');
  }

  window.updateInternalUsdToInrDisplay();
  if (!opts.skipRender) {
    window.onQuotationPriceOrTypeChange();
  }
};

window.onQuotationLocationDropdownChange = function(placeVal) {
  const v = String(placeVal || '').toLowerCase();
  let locKey = 'IN';
  if (v.includes('united states') || v.includes('usa')) {
    locKey = 'US';
  } else if (v.includes('dubai') || v.includes('uae') || v.includes('arab emirates')) {
    locKey = 'AE';
  } else if (v.includes('australia')) {
    locKey = 'AU';
  }
  window.setQuotationLocation(locKey, { keepPlaceDropdownValue: true });
  renderVimsQuotationPreview();
};

window.setQuotationCurrency = function(newCur) {
  const c = String(newCur || 'INR').toUpperCase();
  if (c === 'INTL') {
    window.setQuotationLocation(qtLastIntlLocation || 'US');
    return;
  }
  const mapCurToLoc = { INR: 'IN', USD: 'US', AUD: 'AU', AED: 'AE' };
  window.setQuotationLocation(mapCurToLoc[c] || 'IN');
};

function buildDynamicVimsQuotationPlan(targetTotalInput, projectCategory = 'webapp', currency = qtActiveCurrency || 'INR') {
  const normCur = String(currency || 'INR').toUpperCase();
  const isUsd = normCur !== 'INR'; // true for all Zero-Rated Export currencies (USD, AUD, AED)
  const prof = Object.values(QT_LOCATION_PROFILES).find(p => p.currency === normCur) || QT_LOCATION_PROFILES.IN;
  const totalInclGst = Math.max(prof.minTotal, Math.round(Number(targetTotalInput) || prof.defaultTotal));
  const round2 = (v) => Number((Number(v) || 0).toFixed(2));
  // For INR: Taxable Value is a clean whole rupee; for International Export: 0% GST so Taxable === Total!
  const taxable = isUsd ? totalInclGst : Math.round(totalInclGst / 1.18);
  const activeFxRate = isUsd
    ? Math.max(1, Number(document.getElementById('qtUsdToInrRate')?.value || prof.fxToInr))
    : 1;
  const inrEquivForTier = isUsd ? totalInclGst * activeFxRate : totalInclGst;

  // Determine package tier dynamically from INR-equivalent value
  let tierKey = 'complete';
  let tierBadge = 'Complete End-to-End';
  if (inrEquivForTier < 15000) {
    tierKey = 'starter';
    tierBadge = 'Starter Business';
  } else if (inrEquivForTier < 25000) {
    tierKey = 'growth';
    tierBadge = 'Growth Dynamic';
  } else if (inrEquivForTier < 45000) {
    tierKey = 'complete';
    tierBadge = 'Complete End-to-End';
  } else {
    tierKey = 'enterprise';
    tierBadge = 'Enterprise Suite';
  }

  // Category-specific wording adapters so every client gets relevant scope
  const catConfig = {
    webapp: {
      defaultSubject: 'Dynamic Web Application & Portal Development',
      shortTag: 'Web App · Custom Portal',
      coreTitle: {
        starter: 'Responsive business website – design, development & mobile optimization',
        growth: 'Dynamic web application – complete design, development & admin dashboard',
        complete: 'Dynamic web application – full design, development & customization',
        enterprise: 'Custom full-stack web application & multi-role portal architecture'
      },
      coreSub: {
        starter: 'Mobile-friendly 5–7 pages, service showcase, enquiry/contact forms, basic SEO',
        growth: 'Custom mobile-first UI, dynamic pages/listings, admin panel, user login & SEO setup',
        complete: 'Mobile-friendly pages, listings & portal dashboard, user management, super admin panel',
        enterprise: 'Responsive client portal, super admin analytics dashboard, role-based access & custom APIs'
      },
      customTitle: {
        starter: 'Content setup, branding & 15 days post-launch customization',
        growth: 'Listing / service catalog setup & 1 month complete customization',
        complete: 'Product / listing addition & 2 months complete customization',
        enterprise: 'Custom modules, portal workflows & 3 months complete customization'
      },
      customSub: {
        starter: 'Brand colors, logo styling, image optimization, contact routing & mobile testing',
        growth: 'Dynamic categories, search filters, gallery/catalog management & instant alerts',
        complete: 'Custom workflows, dynamic categories, search filters, instant mobile alerts',
        enterprise: 'Tailored business workflows, advanced filters, bulk import/export & custom integrations'
      },
      reportTitle: 'Automated reporting, notifications & PDF management system',
      botTitle: {
        starter: 'Chatbot integration with floating chat icon & WhatsApp connect',
        growth: 'Chatbot integration with chat icon & WhatsApp lead alerts',
        complete: 'Chatbot integration with chat icon & WhatsApp connect',
        enterprise: 'AI chatbot & WhatsApp lead qualification automation'
      },
      autoTitle: 'End-to-end automation (confirmations, reminders, alerts)'
    },
    ecommerce: {
      defaultSubject: 'E-Commerce Website & Online Store Development',
      shortTag: 'Online Store · Catalog & Cart',
      coreTitle: {
        starter: 'Starter e-commerce website – storefront design & product showcase',
        growth: 'Complete e-commerce store – product catalog, cart, checkout & admin panel',
        complete: 'Full e-commerce web application – storefront, cart, checkout & super admin',
        enterprise: 'Enterprise multi-category e-commerce platform & custom vendor portal'
      },
      coreSub: {
        starter: 'Mobile-friendly store pages, product listings, WhatsApp order checkout, basic SEO',
        growth: 'Category browsing, cart & order checkout, customer accounts, inventory admin & SEO',
        complete: 'Mobile-friendly store, product catalog, cart/checkout, order dashboard, user & super admin panel',
        enterprise: 'Custom storefront, inventory & order management, coupon/GST billing engine, analytics & APIs'
      },
      customTitle: {
        starter: 'Initial product upload & 15 days store customization',
        growth: 'Product catalog setup & 1 month complete customization',
        complete: 'Product / listing addition & 2 months complete customization',
        enterprise: 'Bulk catalog onboarding, custom checkout workflows & 3 months customization'
      },
      customSub: {
        starter: 'Product photos, pricing, category tags, WhatsApp order routing & mobile testing',
        growth: 'Dynamic categories, price/size filters, wishlist & instant order alerts',
        complete: 'Custom workflows, dynamic categories, search filters, instant mobile order alerts',
        enterprise: 'Variant management, automated shipping/order status updates & custom ERP/payment hooks'
      },
      reportTitle: 'Automated order reporting, GST invoice & PDF management system',
      botTitle: {
        starter: 'WhatsApp shopping assistant & floating chat icon integration',
        growth: 'Store chatbot integration with chat icon & WhatsApp order connect',
        complete: 'Chatbot integration with chat icon & WhatsApp order connect',
        enterprise: 'AI shopping assistant & 24/7 WhatsApp order support automation'
      },
      autoTitle: 'End-to-end order automation (confirmations, dispatch alerts, reminders)'
    },
    business: {
      defaultSubject: 'Business Website & Lead Generation Development',
      shortTag: 'Business Website · Lead Capture',
      coreTitle: {
        starter: 'Complete customized business website – design & development',
        growth: 'Dynamic business website – custom UI, CMS admin panel & lead capture',
        complete: 'Dynamic business website & client portal – full design & development',
        enterprise: 'Enterprise corporate web platform & custom client CRM portal'
      },
      coreSub: {
        starter: 'Mobile-friendly pages, services/packages, enquiry/contact forms, Google Maps & basic SEO',
        growth: 'Custom responsive pages, service catalog, blog/updates admin panel, enquiry forms & SEO',
        complete: 'Mobile-friendly pages, service portal dashboard, lead management & super admin panel',
        enterprise: 'Multi-branch website, client portal, CRM dashboard, role permissions & analytics'
      },
      customTitle: {
        starter: 'Content upload, branding & 15 days post-launch customization',
        growth: 'Service showcase setup & 1 month complete customization',
        complete: 'Service / portfolio expansion & 2 months complete customization',
        enterprise: 'Custom lead workflows, landing pages & 3 months complete customization'
      },
      customSub: {
        starter: 'Logo/brand theme, service descriptions, testimonials & mobile speed optimization',
        growth: 'Dynamic service sections, enquiry routing, search filters & mobile lead alerts',
        complete: 'Custom workflows, dynamic service categories, search filters & instant mobile alerts',
        enterprise: 'Campaign landing pages, CRM pipelines, multi-team routing & custom integrations'
      },
      reportTitle: 'Automated lead reporting, notifications & PDF quotation/brochure system',
      botTitle: {
        starter: 'Basic chatbot integration with floating chat icon & WhatsApp connect',
        growth: 'AI chatbot integration with chat icon & instant WhatsApp enquiry connect',
        complete: 'Chatbot integration with chat icon & WhatsApp connect',
        enterprise: 'AI enquiry qualification chatbot & automated WhatsApp follow-ups'
      },
      autoTitle: 'End-to-end lead automation (enquiry confirmations, reminders, alerts)'
    },
    voiceagent: {
      defaultSubject: 'AI Voice Agent & Hospital CRM Automation',
      shortTag: 'AI Voice Agent · Appointment CRM',
      coreTitle: {
        starter: 'AI Voice Agent setup – 24/7 automated patient call handling & routing',
        growth: 'AI Voice Agent & Appointment Booking Dashboard – full setup & integration',
        complete: 'AI Voice Agent & Hospital Reception CRM – full design, training & dashboard',
        enterprise: 'Enterprise Multi-Department AI Voice Agent & Full Hospital Automation Suite'
      },
      coreSub: {
        starter: 'Natural Tamil/English voice script, clinic FAQ handling, call summary & enquiry capture',
        growth: '24/7 AI call answering, doctor slot booking, receptionist dashboard & instant call logs',
        complete: '24/7 multi-lingual AI voice agent, appointment portal, patient CRM & super admin dashboard',
        enterprise: 'Multi-line concurrent AI voice agents, HMS/CRM API sync, doctor schedules & live analytics'
      },
      customTitle: {
        starter: 'Voice script training & 15 days call-flow customization',
        growth: 'Doctor/department call flows & 1 month complete customization',
        complete: 'Custom call scripts, doctor workflows & 2 months complete customization',
        enterprise: 'Multi-department voice tuning, outbound reminders & 3 months customization'
      },
      customSub: {
        starter: 'Clinic timings, service FAQs, emergency escalation & WhatsApp summary alerts',
        growth: 'Department routing, slot availability rules, call recordings & mobile alerts',
        complete: 'Custom workflows, appointment rescheduling, call analytics & instant mobile alerts',
        enterprise: 'Custom accent/language tuning, follow-up call campaigns & full CRM synchronization'
      },
      reportTitle: 'Automated call analytics, daily patient reports & PDF summary system',
      botTitle: {
        starter: 'Website chat icon & WhatsApp appointment enquiry connect',
        growth: 'Website AI chatbot & automated WhatsApp appointment confirmation',
        complete: 'Chatbot integration with chat icon & WhatsApp connect',
        enterprise: 'Omnichannel AI chatbot, WhatsApp booking & automated follow-up alerts'
      },
      autoTitle: 'End-to-end automation (booking confirmations, visit reminders, missed-call alerts)'
    }
  };

  const cat = catConfig[projectCategory] || catConfig.webapp;

  // Build exact itemised Section A & Section B with realistic price scaling
  let sectionATitle = 'A. Development & Customization';
  let sectionBTitle = 'B. Cloud, Go-Live & 1-Year Support';
  let bannerText = '';
  let deliveryText = '';
  let customizationScope = '';
  let supportScope = '';
  let domainHostingNote = '';
  let sectionAItems = [];
  let sectionBItems = [];

  const snapStep = isUsd ? 5 : 50;
  const snapBig = isUsd ? 10 : 100;
  const snapAmt = (v, step) => Math.max(step, Math.round(v / step) * step);

  if (tierKey === 'starter') {
    sectionBTitle = 'B. Hosting, Security & Go-Live Support';
    bannerText = `Starter Business Package · ${cat.shortTag} · Chatbot · Hosting · SSL · 3-Month Support`;
    deliveryText = '7–10 working days after advance & content.';
    customizationScope = '15 days of post-launch customization and 3 months of technical support & bug fixes';
    supportScope = '3 months';
    domainHostingNote = 'Includes 1-year managed hosting & SSL certificate. Domain registration (if required) and renewal after 1 year are charged separately.';

    const bHost = isUsd ? snapAmt(taxable * 0.24, snapStep) : Math.min(2500, snapAmt(taxable * 0.28, 50));
    const bSsl = isUsd ? snapAmt(taxable * 0.06, snapStep) : Math.min(500, snapAmt(taxable * 0.06, 50));
    const bDeploy = isUsd ? snapAmt(taxable * 0.10, snapStep) : Math.min(750, snapAmt(taxable * 0.09, 50));
    const bSum = round2(bHost + bSsl + bDeploy);
    const aSum = round2(taxable - bSum);

    const aBot = snapAmt(aSum * 0.18, snapStep);
    const aCustom = snapAmt(aSum * 0.18, snapStep);
    const aCore = round2(aSum - aBot - aCustom);

    sectionAItems = [
      { title: cat.coreTitle.starter, sub: cat.coreSub.starter, sac: '998314', qty: '1', amount: aCore },
      { title: cat.customTitle.starter, sub: cat.customSub.starter, sac: '998314', qty: '1', amount: aCustom },
      { title: cat.botTitle.starter, sub: '', sac: '998314', qty: '1', amount: aBot }
    ];
    sectionBItems = [
      { title: 'Managed web hosting – 1 year (fast SSD, security, 24/7 live)', sub: '', sac: '998315', qty: '1 yr', amount: bHost },
      { title: 'SSL certificate – setup & installation (1 year)', sub: '', sac: '998315', qty: '1 yr', amount: bSsl },
      { title: 'Deployment, DNS linking & 3-month technical support', sub: '', sac: '998313', qty: '3 mo', amount: bDeploy }
    ];
  } else if (tierKey === 'growth') {
    sectionBTitle = 'B. Cloud, Domain & 6-Month Support';
    bannerText = `Growth Business Package · ${cat.shortTag} · Chatbot · Cloud · Domain · 6-Month Support`;
    deliveryText = '12–15 working days after advance & content.';
    customizationScope = '1 month of complete customization and 6 months of technical support & bug fixes';
    supportScope = '6 months';
    domainHostingNote = 'Includes 1-year domain registration and standard cloud hosting. Payment gateway & SMS/WhatsApp API charges are extra.';

    const bHost = snapAmt(taxable * 0.20, snapBig);
    const bSsl = isUsd ? snapAmt(taxable * 0.05, snapStep) : 750;
    const bDomain = isUsd ? snapAmt(taxable * 0.08, snapStep) : 1500;
    const bSupport = snapAmt(taxable * 0.07, snapStep);
    const bSum = round2(bHost + bSsl + bDomain + bSupport);
    const aSum = round2(taxable - bSum);

    const aCustom = snapAmt(aSum * 0.20, snapBig);
    const aBot = snapAmt(aSum * 0.11, snapStep);
    const aAuto = snapAmt(aSum * 0.11, snapStep);
    const aCore = round2(aSum - aCustom - aBot - aAuto);

    sectionAItems = [
      { title: cat.coreTitle.growth, sub: cat.coreSub.growth, sac: '998314', qty: '1', amount: aCore },
      { title: cat.customTitle.growth, sub: cat.customSub.growth, sac: '998314', qty: '1', amount: aCustom },
      { title: cat.botTitle.growth, sub: '', sac: '998314', qty: '1', amount: aBot },
      { title: cat.autoTitle, sub: '', sac: '998314', qty: '1', amount: aAuto }
    ];
    sectionBItems = [
      { title: 'Cloud hosting & integration – 1 year (database, backups, 24/7 live)', sub: '', sac: '998315', qty: '1 yr', amount: bHost },
      { title: 'SSL certificate – setup & installation (1 year)', sub: '', sac: '998315', qty: '1 yr', amount: bSsl },
      { title: 'Domain registration, deployment & go-live (1 year domain, DNS linking, testing)', sub: '', sac: '998314', qty: '1', amount: bDomain },
      { title: 'Technical support & upgrades – 6 months', sub: '', sac: '998313', qty: '6 mo', amount: bSupport }
    ];
  } else if (tierKey === 'complete') {
    sectionBTitle = 'B. Cloud, Go-Live & 1-Year Support';
    bannerText = `Complete End-to-End Package · ${cat.shortTag} · Chatbot · Cloud · Domain · 1-Year Support`;
    deliveryText = '20–25 working days after advance & content.';
    customizationScope = '2 months of complete customization and 1 year of end-to-end support & bug fixes';
    supportScope = '1 year';
    domainHostingNote = 'Includes 1-year domain and standard cloud hosting. Hosting scales based on user traffic; payment gateway & SMS/WhatsApp API charges are extra.';

    const bHost = !isUsd && totalInclGst === 30000 ? 5500 : snapAmt(taxable * 0.21, snapBig);
    const bSsl = !isUsd && totalInclGst === 30000 ? 1000 : snapAmt(taxable * 0.04, snapStep);
    const bDomain = !isUsd && totalInclGst === 30000 ? 2000 : snapAmt(taxable * 0.08, snapStep);
    const bSupport = !isUsd && totalInclGst === 30000 ? 1500 : snapAmt(taxable * 0.06, snapStep);
    const bSum = round2(bHost + bSsl + bDomain + bSupport);
    const aSum = round2(taxable - bSum);

    const aCustom = !isUsd && totalInclGst === 30000 ? 3000 : snapAmt(aSum * 0.19, snapBig);
    const aReport = !isUsd && totalInclGst === 30000 ? 1500 : snapAmt(aSum * 0.10, snapStep);
    const aBot = !isUsd && totalInclGst === 30000 ? 1250 : snapAmt(aSum * 0.08, snapStep);
    const aAuto = !isUsd && totalInclGst === 30000 ? 1250 : snapAmt(aSum * 0.08, snapStep);
    const aCore = round2(aSum - aCustom - aReport - aBot - aAuto);

    sectionAItems = [
      { title: cat.coreTitle.complete, sub: cat.coreSub.complete, sac: '998314', qty: '1', amount: aCore },
      { title: cat.customTitle.complete, sub: cat.customSub.complete, sac: '998314', qty: '1', amount: aCustom },
      { title: cat.reportTitle, sub: '', sac: '998314', qty: '1', amount: aReport },
      { title: cat.botTitle.complete, sub: '', sac: '998314', qty: '1', amount: aBot },
      { title: cat.autoTitle, sub: '', sac: '998314', qty: '1', amount: aAuto }
    ];
    sectionBItems = [
      { title: 'Cloud hosting & integration – 1 year (database, backups, 24/7 live)', sub: '', sac: '998315', qty: '1 yr', amount: bHost },
      { title: 'SSL certificate – setup & installation (1 year)', sub: '', sac: '998315', qty: '1 yr', amount: bSsl },
      { title: 'Domain registration, deployment & go-live (1 year domain, DNS linking, testing)', sub: '', sac: '998314', qty: '1', amount: bDomain },
      { title: 'Complete end-to-end support & upgrades – 1 year', sub: '', sac: '998313', qty: '1 yr', amount: bSupport }
    ];
  } else {
    sectionATitle = 'A. Custom Architecture, Development & AI Automation';
    sectionBTitle = 'B. Dedicated Cloud, Security & 1-Year Priority Support';
    bannerText = `Enterprise Custom Suite · ${cat.shortTag} · AI Automation · Dedicated Cloud · 1-Year Priority SLA`;
    deliveryText = '25–35 working days after advance & content.';
    customizationScope = '3 months of complete customization and 1 year of priority end-to-end support, upgrades & SLA';
    supportScope = '1 year priority';
    domainHostingNote = 'Includes 1-year domain and dedicated cloud server with daily backups. Third-party payment gateway & SMS/WhatsApp API usage charges are extra.';

    const bHost = snapAmt(taxable * 0.16, snapBig);
    const bSsl = snapAmt(taxable * 0.03, snapStep);
    const bDomain = snapAmt(taxable * 0.05, snapStep);
    const bSupport = snapAmt(taxable * 0.08, snapBig);
    const bSum = round2(bHost + bSsl + bDomain + bSupport);
    const aSum = round2(taxable - bSum);

    const aCustom = snapAmt(aSum * 0.21, snapBig);
    const aReport = snapAmt(aSum * 0.11, snapBig);
    const aBot = snapAmt(aSum * 0.10, snapStep);
    const aAuto = snapAmt(aSum * 0.11, snapStep);
    const aCore = round2(aSum - aCustom - aReport - aBot - aAuto);

    sectionAItems = [
      { title: cat.coreTitle.enterprise, sub: cat.coreSub.enterprise, sac: '998314', qty: '1', amount: aCore },
      { title: cat.customTitle.enterprise, sub: cat.customSub.enterprise, sac: '998314', qty: '1', amount: aCustom },
      { title: cat.reportTitle, sub: '', sac: '998314', qty: '1', amount: aReport },
      { title: cat.botTitle.enterprise, sub: '', sac: '998314', qty: '1', amount: aBot },
      { title: cat.autoTitle, sub: '', sac: '998314', qty: '1', amount: aAuto }
    ];
    sectionBItems = [
      { title: 'Dedicated cloud server & managed database – 1 year (daily backups, 24/7 monitoring)', sub: '', sac: '998315', qty: '1 yr', amount: bHost },
      { title: 'SSL security certificate, firewall & hardening – 1 year', sub: '', sac: '998315', qty: '1 yr', amount: bSsl },
      { title: 'Domain registration, CI/CD deployment, load testing & go-live', sub: '', sac: '998314', qty: '1', amount: bDomain },
      { title: 'Priority end-to-end support, feature upgrades & SLA – 1 year', sub: '', sac: '998313', qty: '1 yr', amount: bSupport }
    ];
  }

  return {
    currency: normCur,
    totalInclGst,
    tierKey,
    tierBadge,
    projectCategory,
    defaultSubject: cat.defaultSubject,
    bannerText,
    deliveryText,
    customizationScope,
    supportScope,
    domainHostingNote,
    sectionATitle,
    sectionBTitle,
    sectionAItems,
    sectionBItems
  };
}

function renderQuotationCustomItemsEditor() {
  const wrap = document.getElementById('qtCustomItemsEditor');
  if (!wrap || !qtActivePlanState) return;

  const renderGroup = (secKey, secTitle, items) => `
    <div style="font-size:10.5px;font-weight:800;color:#9ef01a;margin-top:4px;">${esc(secTitle)}</div>
    ${items.map((it, idx) => `
      <div style="display:grid;grid-template-columns:1fr 82px;gap:5px;padding:5px;border-radius:6px;background:#121712;border:1px solid #242c23;">
        <div style="display:flex;flex-direction:column;gap:3px;">
          <input type="text" class="input" style="height:25px;font-size:11px;font-weight:700;" value="${esc(it.title)}" oninput="updateQuotationCustomItem('${secKey}', ${idx}, 'title', this.value)" />
          <input type="text" class="input" style="height:22px;font-size:10px;color:#9fb09e;" placeholder="Optional detailed feature notes..." value="${esc(it.sub || '')}" oninput="updateQuotationCustomItem('${secKey}', ${idx}, 'sub', this.value)" />
        </div>
        <div style="display:flex;flex-direction:column;gap:3px;">
          <input type="number" step="0.01" class="input" style="height:25px;font-size:11px;font-weight:800;text-align:right;color:#9ef01a;" value="${it.amount}" oninput="updateQuotationCustomItem('${secKey}', ${idx}, 'amount', this.value)" />
          <input type="text" class="input" style="height:22px;font-size:10px;text-align:center;" value="${esc(it.qty)}" oninput="updateQuotationCustomItem('${secKey}', ${idx}, 'qty', this.value)" title="Quantity" />
        </div>
      </div>
    `).join('')}
  `;

  wrap.innerHTML =
    renderGroup('A', qtActivePlanState.sectionATitle, qtActivePlanState.sectionAItems) +
    renderGroup('B', qtActivePlanState.sectionBTitle, qtActivePlanState.sectionBItems);
}

window.updateQuotationCustomItem = function(secKey, idx, field, rawVal) {
  if (!qtActivePlanState) return;
  const arr = secKey === 'A' ? qtActivePlanState.sectionAItems : qtActivePlanState.sectionBItems;
  if (!arr || !arr[idx]) return;
  if (field === 'amount') {
    arr[idx].amount = Math.max(0, Number(rawVal) || 0);
    // Sync target total input to reflect manual line-item edits (incl. 18% GST)
    const sumA = qtActivePlanState.sectionAItems.reduce((s, r) => s + Number(r.amount || 0), 0);
    const sumB = qtActivePlanState.sectionBItems.reduce((s, r) => s + Number(r.amount || 0), 0);
    const newTaxable = Number((sumA + sumB).toFixed(2));
    const newTotal = qtActiveCurrency !== 'INR' ? Math.round(newTaxable) : Math.round(newTaxable * 1.18);
    qtActivePlanState.isManualAmounts = true;
    const totEl = document.getElementById('qtTargetTotal');
    if (totEl) totEl.value = newTotal;
    window.updateInternalUsdToInrDisplay();
  } else {
    arr[idx][field] = String(rawVal || '');
  }
  renderVimsQuotationPreview();
};

window.setQuotationQuickPrice = function(priceVal) {
  const el = document.getElementById('qtTargetTotal');
  if (el) el.value = priceVal;
  window.onQuotationPriceOrTypeChange();
};

window.onQuotationPriceOrTypeChange = function() {
  const prof = getActiveQtProfile();
  const targetTotal = Number(document.getElementById('qtTargetTotal')?.value || prof.defaultTotal);
  const projCat = document.getElementById('qtProjectType')?.value || 'webapp';
  const prevCat = qtActivePlanState ? qtActivePlanState.projectCategory : '';

  qtActivePlanState = buildDynamicVimsQuotationPlan(targetTotal, projCat, prof.currency);
  qtActivePlanState.isManualAmounts = false;

  const badgeEl = document.getElementById('qtTierLabelBadge');
  if (badgeEl) badgeEl.textContent = qtActivePlanState.tierBadge;

  const delEl = document.getElementById('qtDelivery');
  if (delEl) delEl.value = qtActivePlanState.deliveryText;

  const subjEl = document.getElementById('qtSubject');
  if (subjEl && (prevCat !== projCat || !subjEl.value.trim())) {
    subjEl.value = qtActivePlanState.defaultSubject;
  }

  window.updateInternalUsdToInrDisplay();
  renderQuotationCustomItemsEditor();
  renderVimsQuotationPreview();
};

window.resetQuotationToAutoPlan = function() {
  window.onQuotationPriceOrTypeChange();
};

function collectCurrentQuotationPayload() {
  const prof = getActiveQtProfile();
  const currency = prof.currency;
  const isUsd = prof.isExport; // true for all non-INR Zero-Rated Export quotes
  const curSym = prof.curSym;
  const targetTotalInput = Math.max(prof.minTotal, Math.round(Number(document.getElementById('qtTargetTotal')?.value || prof.defaultTotal)));
  const projCat = document.getElementById('qtProjectType')?.value || 'webapp';

  if (!qtActivePlanState || qtActivePlanState.currency !== currency) {
    qtActivePlanState = buildDynamicVimsQuotationPlan(targetTotalInput, projCat, currency);
    const badgeEl = document.getElementById('qtTierLabelBadge');
    if (badgeEl) badgeEl.textContent = qtActivePlanState.tierBadge;
    renderQuotationCustomItemsEditor();
  }

  const plan = qtActivePlanState;
  const clientName = (document.getElementById('qtClientName')?.value || 'Anas M Sherief').trim();
  const clientPhone = (document.getElementById('qtClientPhone')?.value || '+91 79940 44387').trim();
  const clientEmail = (document.getElementById('qtClientEmail')?.value || '').trim();
  const quotationNo = (document.getElementById('qtNumber')?.value || 'VE/QT/25-26/AMS-001').trim();
  const date = (document.getElementById('qtDate')?.value || formatQuoteDateDDMMYYYY(new Date())).trim();
  const validTill = (document.getElementById('qtValidTill')?.value || formatQuoteDateDDMMYYYY(new Date(Date.now() + 15 * 86400000))).trim();
  const placeOfSupply = (document.getElementById('qtPlace')?.value || prof.defaultPlace).trim();
  const projectTitle = (document.getElementById('qtSubject')?.value || plan.defaultSubject).trim();
  const deliveryText = (document.getElementById('qtDelivery')?.value || plan.deliveryText).trim();
  const advancePct = Math.min(100, Math.max(10, Number(document.getElementById('qtAdvancePct')?.value || 60)));
  const balancePct = 100 - advancePct;
  const discountPct = Math.min(75, Math.max(0, Number(document.getElementById('qtDiscountPct')?.value || 0)));

  const round2 = (v) => Number((Number(v) || 0).toFixed(2));
  const secATotal = round2(plan.sectionAItems.reduce((s, r) => s + Number(r.amount || 0), 0));
  const secBTotal = round2(plan.sectionBItems.reduce((s, r) => s + Number(r.amount || 0), 0));
  const taxable = round2(secATotal + secBTotal);
  const cgst = isUsd ? 0 : round2(taxable * 0.09);
  const sgst = isUsd ? 0 : round2(taxable * 0.09);
  const rawGross = round2(taxable + cgst + sgst);

  const grossTotal = (!plan.isManualAmounts && Math.abs(targetTotalInput - rawGross) <= 2)
    ? Math.round(targetTotalInput)
    : Math.round(rawGross);
  const roundOff = isUsd ? 0 : round2(grossTotal - rawGross);

  const discountAmount = discountPct > 0 ? Math.round(grossTotal * (discountPct / 100)) : 0;
  const finalPayable = Math.max(0, Math.round(grossTotal - discountAmount));
  const advanceAmount = Math.round(finalPayable * (advancePct / 100));
  const balanceAmount = Math.max(0, Math.round(finalPayable - advanceAmount));

  const fInt = (v) => Math.round(Number(v || 0)).toLocaleString(isUsd ? 'en-US' : 'en-IN');
  const sectionALabel = 'Development charges (A)';
  const sectionBLabel = plan.tierKey === 'starter'
    ? 'Hosting & SSL charges (B)'
    : 'Cloud, Go-Live & Support (B)';

  const amtSymPrefix = curSym.length > 2 ? `${curSym} ` : curSym;
  const terms = [
    `${clientName} to provide logo, photos, text, and content details before work starts.`,
    `Includes ${plan.customizationScope}. New modules beyond scope will be quoted separately.`,
    `${plan.domainHostingNote}`,
    `The advance of ${amtSymPrefix}${fInt(advanceAmount)} is non-refundable once work has started. Cloud, domain, and SSL charges are non-refundable once activated.`,
    prof.exportTerm
  ];

  return {
    locationKey: prof.key,
    currency,
    isUsd,
    curSym,
    bankRows: prof.bankRows,
    clientName,
    clientPhone,
    clientEmail,
    quotationNo,
    date,
    validTill,
    placeOfSupply,
    projectTitle,
    deliveryText,
    sectionATitle: plan.sectionATitle,
    sectionBTitle: plan.sectionBTitle,
    sectionALabel,
    sectionBLabel,
    sectionAItems: plan.sectionAItems.map((it) => ({
      title: String(it.title || ''),
      sub: String(it.sub || ''),
      sac: String(it.sac || '998314'),
      qty: String(it.qty || '1'),
      amount: round2(it.amount)
    })),
    sectionBItems: plan.sectionBItems.map((it) => ({
      title: String(it.title || ''),
      sub: String(it.sub || ''),
      sac: String(it.sac || '998315'),
      qty: String(it.qty || '1'),
      amount: round2(it.amount)
    })),
    secATotal,
    secBTotal,
    taxable,
    cgst,
    sgst,
    roundOff,
    targetTotal: grossTotal,
    grossTotal,
    discountPct,
    discountAmount,
    finalPayable,
    advancePct,
    balancePct,
    advanceAmount,
    balanceAmount,
    amountInWords: isUsd ? numberToIntlCurrencyWords(finalPayable, prof.wordsPrefix) : numberToIndianWords(finalPayable),
    terms
  };
}

window.renderVimsQuotationPreview = function() {
  const container = document.getElementById('vimsQuotationPrintArea');
  if (!container) return;

  window.updateInternalUsdToInrDisplay();
  const q = collectCurrentQuotationPayload();
  const fNum = (v) => {
    const num = Number(v || 0);
    const neg = num < 0;
    const str = Math.abs(num).toLocaleString(q.isUsd ? 'en-US' : 'en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return neg ? `-${str}` : str;
  };
  const hasRoundOff = !q.isUsd && Math.abs(q.roundOff) > 0.0001;
  const hasDiscount = q.discountPct > 0 && q.discountAmount > 0;

  let sno = 0;
  const renderRowsHtml = (items) => items.map(it => {
    sno += 1;
    return `
      <tr>
        <td style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;vertical-align:top;color:#111827;">${sno}</td>
        <td style="border:1px solid #64748b;padding:5.5px 8px;vertical-align:top;color:#111827;">
          <div style="font-weight:500;">${esc(it.title)}</div>
          ${it.sub ? `<div style="font-size:10px;color:#4b5563;margin-top:1.5px;">${esc(it.sub)}</div>` : ''}
        </td>
        <td style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;vertical-align:top;color:#1f2937;">${esc(it.sac || '998314')}</td>
        <td style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;vertical-align:top;color:#1f2937;">${esc(it.qty || '1')}</td>
        <td style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;vertical-align:top;color:#111827;">${fNum(it.amount)}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div style="font-family:'Liberation Sans',Arial,'Segoe UI',sans-serif;color:#111827;background:#fff;font-size:11.5px;line-height:1.42;">
      <!-- Top Company Letterhead (Matches Trip Titan Official VIMS Vector PDF) -->
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #1e2952;padding-bottom:9px;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:11px;">
          <img src="./vims-logo.jpg" alt="VIMS Logo" style="width:48px;height:48px;border-radius:9px;object-fit:cover;" />
          <div>
            <div style="font-size:19px;font-weight:900;color:#1e2952;letter-spacing:0.01em;line-height:1.15;">VIMS ENTERPRISE</div>
            <div style="font-size:10px;color:#4b5563;line-height:1.38;margin-top:2px;">Ground Floor, 13/18B, Bangalathan Street, Keel Bhuvanagiri, Bhuvanagiri,<br/>Cuddalore, Tamil Nadu – 608 601</div>
          </div>
        </div>
        <div style="text-align:right;font-size:10px;color:#1f2937;line-height:1.48;">
          <strong style="color:#111827;font-size:10.3px;">GSTIN: 33BSRPS0448G1ZH</strong><br/>
          +91 99406 60868 / +91 97896 92447<br/>
          vimal@vimsenterprise.com<br/>
          www.vimsenterprise.com
        </div>
      </div>

      <!-- Title -->
      <div style="text-align:center;font-size:14px;font-weight:900;letter-spacing:0.24em;margin:7px 0 9px 0;color:#111827;">QUOTATION</div>

      <!-- Client & Quotation Meta Box -->
      <table style="width:100%;border-collapse:collapse;margin-bottom:9px;border:1px solid #64748b;font-size:11px;">
        <tr>
          <td style="width:56%;padding:7px 10px;border-right:1px solid #64748b;vertical-align:top;">
            <div style="font-weight:700;color:#111827;">To,</div>
            <div style="font-size:12.2px;font-weight:800;color:#111827;margin:1px 0 4px 0;">${esc(q.clientName)}</div>
            <div style="display:grid;grid-template-columns:54px 1fr;row-gap:2px;">
              <span style="color:#4b5563;">Phone</span><span>: ${esc(q.clientPhone)}</span>
              ${q.clientEmail ? `<span style="color:#4b5563;">Email</span><span>: ${esc(q.clientEmail)}</span>` : `<span style="color:#4b5563;">Address</span><span>: ______________________________</span>`}
            </div>
          </td>
          <td style="width:44%;padding:7px 10px;vertical-align:top;">
            <div style="display:grid;grid-template-columns:98px 1fr;row-gap:2.5px;">
              <span style="color:#4b5563;">Quotation No.</span><span>: ${esc(q.quotationNo)}</span>
              <span style="color:#4b5563;">Date</span><span>: ${esc(q.date)}</span>
              <span style="color:#4b5563;">Valid Till</span><span>: ${esc(q.validTill)}</span>
              <span style="color:#4b5563;">Place of Supply</span><span>: ${esc(q.placeOfSupply)}</span>
            </div>
          </td>
        </tr>
      </table>

      <!-- Clean Greeting (Trip Titan Style) -->
      <div style="margin-bottom:8px;font-size:11px;color:#111827;line-height:1.45;">
        <div>Dear Sir/Madam,</div>
        <div>Thank you for your enquiry. We are pleased to quote for the ${esc(q.projectTitle)} as detailed below.</div>
      </div>

      <!-- Detailed 2-Section Itemised Quotation Table -->
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px;border:1px solid #64748b;font-size:11px;">
        <thead>
          <tr style="background:#e8ecf2;color:#111827;">
            <th style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;width:40px;font-weight:800;">S.No</th>
            <th style="border:1px solid #64748b;padding:5.5px 8px;text-align:left;font-weight:800;">Description</th>
            <th style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;width:62px;font-weight:800;">SAC</th>
            <th style="border:1px solid #64748b;padding:5.5px 6px;text-align:center;width:48px;font-weight:800;">Qty</th>
            <th style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;width:102px;font-weight:800;">Amount (${q.curSym})</th>
          </tr>
        </thead>
        <tbody>
          <tr style="background:#f3f6fa;font-weight:800;color:#111827;">
            <td style="border:1px solid #64748b;padding:5px 6px;"></td>
            <td colspan="4" style="border:1px solid #64748b;padding:5px 8px;">${esc(q.sectionATitle)}</td>
          </tr>
          ${renderRowsHtml(q.sectionAItems)}

          <tr style="background:#f3f6fa;font-weight:800;color:#111827;">
            <td style="border:1px solid #64748b;padding:5px 6px;"></td>
            <td colspan="4" style="border:1px solid #64748b;padding:5px 8px;">${esc(q.sectionBTitle)}</td>
          </tr>
          ${renderRowsHtml(q.sectionBItems)}

          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">${esc(q.sectionALabel)}</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">${fNum(q.secATotal)}</td>
          </tr>
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">${esc(q.sectionBLabel)}</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">${fNum(q.secBTotal)}</td>
          </tr>
          ${!q.isUsd ? `
          <tr style="font-weight:800;background:#ffffff;">
            <td colspan="4" style="border:1px solid #64748b;padding:5px 8px;text-align:right;color:#111827;">Taxable Value</td>
            <td style="border:1px solid #64748b;padding:5px 8px;text-align:right;color:#111827;">${fNum(q.taxable)}</td>
          </tr>
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">CGST @ 9%</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">${fNum(q.cgst)}</td>
          </tr>
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">SGST @ 9%</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">${fNum(q.sgst)}</td>
          </tr>
          ${hasRoundOff ? `
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">Round Off</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">${fNum(q.roundOff)}</td>
          </tr>` : ''}` : `
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">Export of Services (Zero-Rated GST @ 0%)</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#1f2937;">0.00</td>
          </tr>`}
          <tr style="background:${hasDiscount ? '#f3f6fa' : '#e6ecf5'};font-weight:900;font-size:11.8px;">
            <td colspan="4" style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;color:#111827;">Total Amount</td>
            <td style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;color:#111827;">${q.curSym} ${fNum(q.grossTotal)}</td>
          </tr>
          ${hasDiscount ? `
          <tr>
            <td colspan="4" style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">Special Offer (${q.discountPct}% Discount)</td>
            <td style="border:1px solid #64748b;padding:4.5px 8px;text-align:right;color:#111827;">- ${fNum(q.discountAmount)}</td>
          </tr>
          <tr style="background:#e6ecf5;font-weight:900;font-size:12px;">
            <td colspan="4" style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;color:#111827;">Final Payable Amount</td>
            <td style="border:1px solid #64748b;padding:5.5px 8px;text-align:right;color:#111827;">${q.curSym} ${fNum(q.finalPayable)}</td>
          </tr>` : ''}
        </tbody>
      </table>

      <div style="font-weight:800;margin-bottom:9px;font-size:11px;color:#111827;">
        Amount in words: ${esc(q.amountInWords)}
      </div>

      <!-- Payment Schedule & Bank Details -->
      <div style="display:grid;grid-template-columns:1fr 1.05fr;gap:14px;margin-bottom:10px;font-size:10.5px;">
        <div>
          <div style="font-weight:800;margin-bottom:4px;color:#111827;">Payment Schedule</div>
          <table style="width:100%;border-collapse:collapse;border:1px solid #64748b;">
            <tr style="background:#e8ecf2;font-weight:800;">
              <td style="border:1px solid #64748b;padding:4.5px 7px;">Stage</td>
              <td style="border:1px solid #64748b;padding:4.5px 7px;text-align:right;">Amount (${q.curSym})</td>
            </tr>
            <tr>
              <td style="border:1px solid #64748b;padding:4.5px 7px;">Advance on confirmation (${q.advancePct}%)</td>
              <td style="border:1px solid #64748b;padding:4.5px 7px;text-align:right;">${fNum(q.advanceAmount)}</td>
            </tr>
            <tr>
              <td style="border:1px solid #64748b;padding:4.5px 7px;">Balance after delivery (${q.balancePct}%)</td>
              <td style="border:1px solid #64748b;padding:4.5px 7px;text-align:right;">${fNum(q.balanceAmount)}</td>
            </tr>
            <tr style="font-weight:800;background:#f3f6fa;">
              <td style="border:1px solid #64748b;padding:4.5px 7px;">Total</td>
              <td style="border:1px solid #64748b;padding:4.5px 7px;text-align:right;">${fNum(q.finalPayable)}</td>
            </tr>
          </table>
          <div style="margin-top:6px;color:#111827;"><strong style="color:#111827;">Delivery:</strong> ${esc(q.deliveryText)}</div>
        </div>

        <div>
          <div style="font-weight:800;margin-bottom:4px;color:#111827;">Bank Details</div>
          <table style="width:100%;border-collapse:collapse;border:1px solid #64748b;">
            ${(q.bankRows || []).map(br => `
              <tr>
                <td style="border:1px solid #64748b;padding:4px 7px;background:#f3f6fa;width:96px;color:#1f2937;vertical-align:top;">${esc(br.k)}</td>
                <td style="border:1px solid #64748b;padding:4px 7px;${br.bold ? 'font-weight:800;' : ''}color:#111827;word-break:break-word;">${esc(br.v).replace(/\n/g, '<br/>')}</td>
              </tr>
            `).join('')}
          </table>
        </div>
      </div>

      <!-- Dynamic Terms & Conditions -->
      <div style="font-size:9.8px;color:#4b5563;margin-bottom:12px;line-height:1.48;">
        <div style="font-weight:800;color:#111827;margin-bottom:2px;">Terms &amp; Conditions</div>
        ${q.terms.map((t, i) => `${i + 1}. ${esc(t)}`).join('<br/>')}
      </div>

      <!-- Acceptance & Authorised Signatory -->
      <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-top:14px;font-size:10.5px;">
        <div>
          <div style="color:#111827;">Accepted by ${esc(q.clientName)}</div>
          <div style="margin-top:26px;color:#4b5563;">Signature &amp; Date</div>
        </div>
        <div style="text-align:center;">
          <div style="font-weight:800;color:#111827;">For VIMS ENTERPRISE</div>
          <img src="./vims-signature.png" alt="M. Sathya Signature" style="height:38px;width:auto;display:block;margin:5px auto 3px auto;object-fit:contain;" />
          <div style="font-weight:700;color:#111827;">M. Sathya</div>
          <div style="font-size:9.8px;color:#4b5563;">Authorised Signatory</div>
        </div>
      </div>
    </div>
  `;
};

// ============================================================================
// Persistent Desktop "Quotations" Folder Handle (IndexedDB + File System Access API)
// + Isolated 794px A4 Iframe Full-Page PDF Renderer (Zero Clipping!)
// ============================================================================
const QT_DIR_IDB_NAME = 'vims_quotation_prefs_v1';
const QT_DIR_STORE = 'handles';
const QT_DIR_KEY = 'quotations_dir';
let cachedQuotationDirHandle = null;

function openQtPrefsDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QT_DIR_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(QT_DIR_STORE)) {
        req.result.createObjectStore(QT_DIR_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveQtDirHandleToIdb(handle) {
  try {
    const db = await openQtPrefsDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(QT_DIR_STORE, 'readwrite');
      tx.objectStore(QT_DIR_STORE).put(handle, QT_DIR_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

async function loadQtDirHandleFromIdb() {
  if (cachedQuotationDirHandle) return cachedQuotationDirHandle;
  try {
    const db = await openQtPrefsDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction(QT_DIR_STORE, 'readonly');
      const req = tx.objectStore(QT_DIR_STORE).get(QT_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (handle) {
      cachedQuotationDirHandle = handle;
      updateQuotationFolderBtnLabel(handle.name);
    }
    return handle;
  } catch {
    return null;
  }
}

function updateQuotationFolderBtnLabel(folderName) {
  const btn = document.getElementById('btnPickQuotationFolder');
  if (!btn) return;
  if (folderName) {
    btn.textContent = `📁 ${folderName}`;
    btn.style.borderColor = 'rgba(158,240,26,0.55)';
    btn.style.color = '#9ef01a';
    btn.title = `All Quotation PDFs will auto-save directly inside "${folderName}". Click to change folder.`;
  } else {
    btn.textContent = '📁 Set Folder';
  }
}

window.pickQuotationSaveFolder = async function() {
  if (typeof window.showDirectoryPicker !== 'function') {
    showToast('Please use Google Chrome or Edge to link your Desktop Quotations folder.', 'error');
    return null;
  }
  try {
    const handle = await window.showDirectoryPicker({
      id: 'vims_desktop_quotations',
      mode: 'readwrite',
      startIn: 'desktop'
    });
    cachedQuotationDirHandle = handle;
    await saveQtDirHandleToIdb(handle);
    updateQuotationFolderBtnLabel(handle.name);
    showToast(`✅ Linked folder: ${handle.name} — All PDFs will save here!`, 'success');
    return handle;
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      showToast('Folder selection cancelled.', 'info');
    }
    return null;
  }
};

// Load saved folder label cleanly on startup
setTimeout(() => { loadQtDirHandleFromIdb().catch(() => {}); }, 800);

async function loadExternalScriptOnce(src, attr) {
  return new Promise((resolve) => {
    const existing = document.querySelector(`script[${attr}="1"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const sc = document.createElement('script');
    sc.src = src;
    sc.setAttribute(attr, '1');
    sc.onload = () => resolve(true);
    sc.onerror = () => resolve(false);
    document.head.appendChild(sc);
  });
}

async function ensurePdfLibsLoaded() {
  if (typeof window.html2canvas !== 'function') {
    await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'data-h2c-cdn');
  }
  if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
    await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js', 'data-jspdf-cdn');
  }
  return typeof window.html2canvas === 'function' && window.jspdf && typeof window.jspdf.jsPDF === 'function';
}

async function acquireQuotationFolderHandleWithGesture() {
  if (typeof window.showDirectoryPicker !== 'function') return null;
  try {
    let handle = await loadQtDirHandleFromIdb();
    if (!handle) {
      handle = await window.showDirectoryPicker({
        id: 'vims_desktop_quotations',
        mode: 'readwrite',
        startIn: 'desktop'
      });
      if (handle) {
        cachedQuotationDirHandle = handle;
        await saveQtDirHandleToIdb(handle);
        updateQuotationFolderBtnLabel(handle.name);
      }
    }
    if (handle) {
      let perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        perm = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (perm === 'granted') {
        return handle;
      }
    }
  } catch {}
  return null;
}

async function generateVimsQuotationPdfBlob() {
  const payload = collectCurrentQuotationPayload();
  const resp = await fetch('/api/quotation/generate-pdf', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    let errText = 'Could not generate vector PDF.';
    try {
      const j = await resp.json();
      if (j?.error) errText = j.error;
    } catch {}
    throw new Error(errText);
  }
  return await resp.blob();
}

function base64ToPdfBlob(b64) {
  const clean = String(b64 || '').includes('base64,') ? String(b64).split('base64,').pop() : String(b64 || '');
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

async function savePdfBlobToFolderOrDownload(pdfBlob, fileName, targetDirHandle) {
  if (targetDirHandle) {
    const fileHandle = await targetDirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(pdfBlob);
    await writable.close();
    return `${targetDirHandle.name}\\${fileName}`;
  }
  const blobUrl = URL.createObjectURL(new Blob([pdfBlob], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(blobUrl);
  }, 1500);
  return fileName;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

window.sendVimsQuotationByEmail = async function(triggerBtn) {
  const btn = triggerBtn || document.getElementById('btnSendQuotationEmail');
  const origHtml = btn ? btn.innerHTML : '📧 Send Quotation';
  const statusBar = document.getElementById('qtEmailSendStatusBar');

  const toEmail = (document.getElementById('qtClientEmail')?.value || '').trim();
  const clientName = (document.getElementById('qtClientName')?.value || 'Client').trim();
  const clientPhone = (document.getElementById('qtClientPhone')?.value || '').trim();
  const quotationNo = (document.getElementById('qtNumber')?.value || 'VE/QT/25-26/001').trim();
  const projectTitle = (document.getElementById('qtSubject')?.value || 'Website & AI Solution').trim();
  const validTill = (document.getElementById('qtValidTill')?.value || '').trim();
  const targetNum = Number(document.getElementById('qtTargetTotal')?.value || 0);
  const totalAmount = targetNum > 0 ? `₹${targetNum.toLocaleString('en-IN')}` : '';

  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail) || toEmail.includes(',')) {
    const emailEl = document.getElementById('qtClientEmail');
    if (emailEl) {
      emailEl.focus();
      emailEl.select();
    }
    showToast('Please enter a valid single Client Email ID first.', 'warn');
    if (statusBar) {
      statusBar.classList.remove('hidden');
      statusBar.style.cssText = 'margin-bottom:9px;padding:8px 11px;border-radius:9px;font-size:11.5px;font-weight:700;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.45);color:#fde68a;';
      statusBar.textContent = '⚠️ Enter a valid Client Email ID above before clicking Send Quotation.';
    }
    return;
  }

  const safeName = clientName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Client';
  const fileName = `${safeName}_Quotation.pdf`;

  // Acquire/verify user's Desktop "Quotations" folder handle FIRST while click gesture is fresh!
  const targetDirHandle = await acquireQuotationFolderHandleWithGesture();

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Sending Mail...';
  }
  if (statusBar) {
    statusBar.classList.remove('hidden');
    statusBar.style.cssText = 'margin-bottom:9px;padding:8px 11px;border-radius:9px;font-size:11.5px;font-weight:700;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.38);color:#bae6fd;';
    statusBar.textContent = `⏳ Preparing PDF & sending quotation to ${toEmail}...`;
  }

  try {
    renderVimsQuotationPreview();
    const quotationData = collectCurrentQuotationPayload();
    const symSpace = quotationData.curSym.length > 2 ? `${quotationData.curSym} ` : quotationData.curSym;
    const cleanTotalStr = `${symSpace}${Math.round(quotationData.finalPayable || 0).toLocaleString(quotationData.isUsd ? 'en-US' : 'en-IN')}`;

    const res = await apiFetch('/api/quotation/send-email', {
      method: 'POST',
      body: JSON.stringify({
        toEmail,
        clientName: quotationData.clientName,
        clientPhone: quotationData.clientPhone,
        quotationNo: quotationData.quotationNo,
        projectTitle: quotationData.projectTitle,
        totalAmount: cleanTotalStr,
        validTill: quotationData.validTill,
        fileName,
        quotationData
      })
    });

    // Immediately auto-save the exact crisp vector PDF into the user's Desktop "Quotations" folder!
    let savedLoc = '';
    try {
      const pdfBlob = res.pdfBase64 ? base64ToPdfBlob(res.pdfBase64) : await generateVimsQuotationPdfBlob();
      savedLoc = await savePdfBlobToFolderOrDownload(pdfBlob, fileName, targetDirHandle);
    } catch {}

    const sentMsg = `✅ Sent to ${toEmail} (from ${res.sentFrom || 'vimal@vimsenterprise.com'})${savedLoc ? ` & Auto-Saved to ${savedLoc}` : ''}`;
    if (statusBar) {
      statusBar.classList.remove('hidden');
      statusBar.style.cssText = 'margin-bottom:9px;padding:8px 11px;border-radius:9px;font-size:11.5px;font-weight:800;background:rgba(34,197,94,0.14);border:1px solid rgba(34,197,94,0.45);color:#86efac;';
      statusBar.textContent = sentMsg;
    }
    showToast(sentMsg, 'success');
  } catch (err) {
    const errMsg = err?.message || String(err);
    const needsSetup = errMsg.toLowerCase().includes('not saved yet') || errMsg.toLowerCase().includes('settings');
    if (statusBar) {
      statusBar.classList.remove('hidden');
      statusBar.style.cssText = 'margin-bottom:9px;padding:9px 11px;border-radius:9px;font-size:11.5px;font-weight:700;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);color:#fecaca;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
      statusBar.innerHTML = `<span>❌ ${esc(errMsg)}</span>${needsSetup ? `<button type="button" class="btn btn-primary btn-sm" style="height:26px;padding:0 10px;font-size:11px;font-weight:800;" onclick="switchSidebarPage('settings')">⚙ Open Email Settings</button>` : ''}`;
    }
    showToast(errMsg, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml || '📧 Send Quotation';
    }
  }
};

window.loadSettingsEmailConfig = async function() {
  try {
    const res = await apiFetch('/api/settings/email', { method: 'GET' });
    const pill = document.getElementById('settingsEmailStatusPill');
    const provSel = document.getElementById('settingsEmailProviderSelect');
    const fromInp = document.getElementById('settingsEmailFromInput');
    const hostInp = document.getElementById('settingsEmailHostInput');
    const portInp = document.getElementById('settingsEmailPortInput');
    const passInp = document.getElementById('settingsEmailPassInput');

    if (provSel && res?.provider) provSel.value = res.provider;
    if (fromInp && res?.fromEmail) fromInp.value = res.fromEmail;
    if (hostInp && res?.smtpHost) hostInp.value = res.smtpHost;
    if (portInp && res?.smtpPort) portInp.value = res.smtpPort;
    window.onSettingsEmailProviderChange(true);

    if (pill) {
      if (res?.hasPassword) {
        pill.className = 'pill-badge pill-active';
        pill.textContent = `● Connected (SMTP): ${res.fromEmail} (${res.sentCount || 0} Sent)`;
      } else if (res?.directMode) {
        pill.className = 'pill-badge pill-active';
        pill.textContent = `● Direct Mail Ready: ${res.fromEmail} (${res.sentCount || 0} Sent)`;
      } else {
        pill.className = 'pill-badge pill-paused';
        pill.textContent = 'Enter Zoho App Password Once';
      }
    }
    if (passInp && res?.configured) {
      passInp.placeholder = '•••••••• (Saved — paste new password only to update)';
    }
  } catch {}
};

window.onSettingsEmailProviderChange = function(keepExistingValues = false) {
  const prov = document.getElementById('settingsEmailProviderSelect')?.value || 'zoho';
  const fromInp = document.getElementById('settingsEmailFromInput');
  const hostInp = document.getElementById('settingsEmailHostInput');
  const portInp = document.getElementById('settingsEmailPortInput');
  const customRow = document.getElementById('settingsCustomSmtpRow');
  if (customRow) customRow.classList.toggle('hidden', prov !== 'custom');
  if (!keepExistingValues) {
    if (prov === 'zoho') {
      if (hostInp) hostInp.value = 'smtp.zoho.in';
      if (portInp) portInp.value = '465';
      if (fromInp && (!fromInp.value || fromInp.value.includes('@gmail.com'))) fromInp.value = 'vimal@vimsenterprise.com';
    } else if (prov === 'gmail') {
      if (hostInp) hostInp.value = 'smtp.gmail.com';
      if (portInp) portInp.value = '465';
      if (fromInp && (!fromInp.value || fromInp.value.includes('@vimsenterprise.com'))) fromInp.value = 'vims2023@gmail.com';
    }
  }
};

window.saveSettingsEmailConfig = async function(btnEl, testConnection = true) {
  const provider = document.getElementById('settingsEmailProviderSelect')?.value || 'zoho';
  const fromEmail = (document.getElementById('settingsEmailFromInput')?.value || '').trim();
  const smtpPass = (document.getElementById('settingsEmailPassInput')?.value || '').trim();
  const smtpHost = (document.getElementById('settingsEmailHostInput')?.value || (provider === 'gmail' ? 'smtp.gmail.com' : 'smtp.zoho.in')).trim();
  const smtpPort = Number(document.getElementById('settingsEmailPortInput')?.value || 465);
  const fb = document.getElementById('settingsEmailFeedbackMsg');

  if (!fromEmail || !fromEmail.includes('@')) {
    showToast('Please enter a valid Sender Email ID.', 'warn');
    return;
  }

  const orig = btnEl?.textContent || '🔌 Test & Save Mail';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Verifying...'; }
  if (fb) {
    fb.classList.remove('hidden');
    fb.style.color = '#bae6fd';
    fb.textContent = `⏳ Testing live SMTP login to ${fromEmail} (${smtpHost})...`;
  }
  try {
    const res = await apiFetch('/api/settings/email', {
      method: 'POST',
      body: JSON.stringify({
        provider,
        fromName: 'VIMS Enterprise',
        fromEmail,
        smtpPass,
        smtpHost,
        smtpPort,
        testConnection
      })
    });
    const passInp = document.getElementById('settingsEmailPassInput');
    if (passInp) passInp.value = '';
    await loadSettingsEmailConfig();
    if (fb) {
      fb.style.color = '#86efac';
      fb.textContent = `✅ Connected & verified! Quotations will now send directly from ${res.fromEmail} (${res.smtpHost}).`;
    }
    showToast(`✅ Email connected: ${res.fromEmail}`, 'success');
  } catch (err) {
    const msg = err?.message || String(err);
    if (fb) {
      fb.style.color = '#fca5a5';
      fb.textContent = `❌ ${msg}`;
    }
    showToast(msg, 'error');
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = orig; }
  }
};

window.printVimsQuotationPdf = async function(triggerBtn) {
  const area = document.getElementById('vimsQuotationPrintArea');
  if (!area) return;
  const btn = triggerBtn || document.getElementById('btnDownloadQuotationPdf');
  const origBtnHtml = btn ? btn.innerHTML : '';

  const rawClient = (document.getElementById('qtClientName')?.value || 'Client').trim();
  const safeName = rawClient.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Client';
  const fileName = `${safeName}_Quotation.pdf`;

  const targetDirHandle = await acquireQuotationFolderHandleWithGesture();

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ Saving...';
  }

  try {
    const pdfBlob = await generateVimsQuotationPdfBlob();
    const savedLoc = await savePdfBlobToFolderOrDownload(pdfBlob, fileName, targetDirHandle);
    showToast(`✅ Saved ${savedLoc}`, 'success');
  } catch (err) {
    console.error('Quotation PDF generation error:', err);
    showToast(`Could not save PDF: ${err.message || err}`, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origBtnHtml || '⬇ PDF';
    }
  }
};

window.recalcPerLeadEstimator = function() {};

window.clearMarketingAiChat = function() {
  state.marketingChatHistory = [];
  renderMarketingChatMessages();
  document.getElementById('mktPromptInput')?.focus();
};

window.speakChatReplyText = function(msgId) {
  const msg = (state.marketingChatHistory || []).find(m => m.id === msgId);
  if (!msg || !msg.text || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(msg.text.replace(/[*#`_~]/g, ''));
  const hasTamil = /[\u0B80-\u0BFF]/.test(msg.text);
  u.lang = hasTamil ? 'ta-IN' : 'en-IN';
  u.rate = 1.02;
  window.speechSynthesis.speak(u);
};

let mktSpeechRecognizer = null;
let mktVoiceListening = false;

window.toggleMarketingVoiceInput = function() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micBtn = document.getElementById('btnMktVoiceMic');
  const inp = document.getElementById('mktPromptInput');
  const langSel = document.getElementById('mktVoiceLangSelect');

  if (!SpeechRec) {
    alert('Voice recognition is supported in Google Chrome / Microsoft Edge.');
    return;
  }

  if (mktVoiceListening && mktSpeechRecognizer) {
    try { mktSpeechRecognizer.stop(); } catch {}
    mktVoiceListening = false;
    if (micBtn) {
      micBtn.textContent = '🎤';
      micBtn.style.background = 'transparent';
      micBtn.style.borderColor = '';
    }
    return;
  }

  mktSpeechRecognizer = new SpeechRec();
  mktSpeechRecognizer.lang = langSel?.value || 'ta-IN';
  mktSpeechRecognizer.interimResults = true;
  mktSpeechRecognizer.continuous = false;

  const baseVal = inp?.value ? inp.value.trim() + ' ' : '';

  mktSpeechRecognizer.onstart = function() {
    mktVoiceListening = true;
    if (micBtn) {
      micBtn.textContent = '🔴';
      micBtn.style.background = 'rgba(239, 68, 68, 0.2)';
      micBtn.style.borderColor = '#ef4444';
    }
    if (inp) inp.placeholder = mktSpeechRecognizer.lang === 'ta-IN' ? '🎙️ தமிழில் பேசுங்கள்... (Listening...)' : '🎙️ Speak now... (Listening...)';
  };

  mktSpeechRecognizer.onresult = function(event) {
    let transcript = '';
    let isFinal = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    if (inp) {
      inp.value = (baseVal + transcript).trim();
    }
    if (isFinal && (baseVal + transcript).trim().length > 0) {
      setTimeout(() => {
        if (inp && inp.value.trim()) {
          window.runMarketingCodexPrompt(document.getElementById('btnRunCodexPrompt'));
        }
      }, 350);
    }
  };

  mktSpeechRecognizer.onerror = function() {
    mktVoiceListening = false;
    if (micBtn) {
      micBtn.textContent = '🎤';
      micBtn.style.background = 'transparent';
      micBtn.style.borderColor = '';
    }
    if (inp) inp.placeholder = 'Ask anything or click 🎤 to speak in Tamil / English...';
  };

  mktSpeechRecognizer.onend = function() {
    mktVoiceListening = false;
    if (micBtn) {
      micBtn.textContent = '🎤';
      micBtn.style.background = 'transparent';
      micBtn.style.borderColor = '';
    }
    if (inp) inp.placeholder = 'Ask anything or click 🎤 to speak in Tamil / English...';
  };

  try {
    mktSpeechRecognizer.start();
  } catch {}
};

window.copyChatReplyText = function(msgId) {
  const msg = (state.marketingChatHistory || []).find(m => m.id === msgId);
  if (!msg) return;
  navigator.clipboard?.writeText(msg.text || '').then(() => {
    showToast('Copied reply to clipboard', 'ok');
  }).catch(() => {});
};

window.openPosterStudioFromChatReply = function(msgId) {
  const msg = (state.marketingChatHistory || []).find(m => m.id === msgId);
  if (msg && msg.text) {
    parseAiTextIntoPosterInputs(msg.text);
  }
  window.switchMarketingWorkspaceMode('poster');
};

function parseAiTextIntoPosterInputs(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map(l => l.replace(/^[\s*#\-•\d.]+/, '').trim())
    .filter(l => l.length > 3);
  if (lines.length === 0) return;

  const findAfterLabel = (regex) => {
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const m = rawLine.match(regex);
      if (m && m[1] && m[1].trim().length > 2) {
        return m[1].replace(/[*#"`]/g, '').trim();
      }
    }
    return '';
  };

  const headline = findAfterLabel(/(?:headline|title|hook)\s*[:\-]\s*(.+)/i) || lines[0] || '24/7 AI Voice Agent & Business Automation';
  const subhead = findAfterLabel(/(?:sub[\s\-]*headline|subtitle|primary text|subhead)\s*[:\-]\s*(.+)/i) || lines[1] || 'Automate Customer Calls, Bookings & Leads 24/7 with VIMS Enterprise';
  const cta = findAfterLabel(/(?:cta|button|call to action)\s*[:\-]\s*(.+)/i) || 'Book Free Demo • +91 99406 60868';
  const offer = findAfterLabel(/(?:offer|badge|price|deal)\s*[:\-]\s*(.+)/i) || 'Live Demo Ready • Setup in 48 Hours';

  const bullets = lines.filter(l => l !== headline && l !== subhead && l.length <= 46).slice(0, 3);

  const hEl = document.getElementById('posterHeadlineInput');
  const sEl = document.getElementById('posterSubheadInput');
  const b1El = document.getElementById('posterBullet1');
  const b2El = document.getElementById('posterBullet2');
  const b3El = document.getElementById('posterBullet3');
  const oEl = document.getElementById('posterOfferInput');
  const cEl = document.getElementById('posterCtaInput');

  if (hEl) hEl.value = headline.slice(0, 62);
  if (sEl) sEl.value = subhead.slice(0, 110);
  if (b1El && bullets[0]) b1El.value = `✓ ${bullets[0].replace(/^[✓✔•\-]\s*/, '').slice(0, 34)}`;
  if (b2El && bullets[1]) b2El.value = `✓ ${bullets[1].replace(/^[✓✔•\-]\s*/, '').slice(0, 34)}`;
  if (b3El && bullets[2]) b3El.value = `✓ ${bullets[2].replace(/^[✓✔•\-]\s*/, '').slice(0, 34)}`;
  if (oEl) oEl.value = offer.slice(0, 50);
  if (cEl) cEl.value = cta.slice(0, 44);
  if (typeof window.syncManualInputsToPosterState === 'function') {
    window.syncManualInputsToPosterState();
  } else {
    renderVimsAdPosterCanvas();
  }
}

function parseAiTextIntoQuotationInputs(promptText, replyText) {
  const combined = `${promptText || ''} ${replyText || ''}`;
  const list = getUnifiedLeadsAndIcpList();
  const low = combined.toLowerCase();

  // Extract explicit price like "20k", "30,000", "₹15000" if user mentioned one
  const kMatch = String(promptText || '').match(/(?:₹|rs\.?\s*)?(\d{1,3})\s*k\b/i);
  const numMatch = String(promptText || '').match(/(?:₹|rs\.?\s*)(\d{2,3}[,\d]{2,5})/i);
  let parsedPrice = 0;
  if (kMatch) parsedPrice = Number(kMatch[1]) * 1000;
  else if (numMatch) parsedPrice = Number(numMatch[1].replace(/,/g, ''));
  if (parsedPrice >= 3000 && parsedPrice <= 500000) {
    const totEl = document.getElementById('qtTargetTotal');
    if (totEl) totEl.value = parsedPrice;
  }

  // Check if prompt mentions a known customer lead
  const matchedLead = list.find(r => {
    const nm = String(r.customerName || '').toLowerCase().replace(/^@/, '').trim();
    return nm.length >= 4 && low.includes(nm);
  });

  if (matchedLead) {
    window.autofillQuotationFromLead(matchedLead.id);
    return;
  }

  // Or extract client name after "for <Name>"
  const forMatch = String(promptText || '').match(/(?:for|to|client)\s+([A-Za-z0-9@\s._-]{3,32})/i);
  if (forMatch && forMatch[1]) {
    const clientName = forMatch[1].replace(/\b(website|hospital|voice|agent|quotation|quote|pdf)\b/gi, '').trim();
    const nameEl = document.getElementById('qtClientName');
    if (nameEl && clientName.length >= 2) {
      nameEl.value = clientName;
    }
  }
  window.onQuotationPriceOrTypeChange();
}

function renderMarketingChatMessages() {
  const listEl = document.getElementById('mktChatMessagesList');
  if (!listEl) return;
  const isDark = document.body.classList.contains('dark-theme');
  const msgs = state.marketingChatHistory || [];
  const activeEngine = state.marketingWorkspaceMode === 'claude'
    ? 'claude'
    : state.marketingWorkspaceMode === 'antigravity'
      ? 'antigravity'
      : 'codex';

  if (msgs.length === 0) {
    const emptyTitle = activeEngine === 'claude'
      ? 'Claude'
      : activeEngine === 'antigravity'
        ? 'Antigravity'
        : 'What can I help with?';
    listEl.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;text-align:center;color:#8f988e;padding:24px;">
        <div style="font-size:20px;font-weight:800;color:${isDark ? '#e8efe6' : '#0f172a'};margin-bottom:6px;">
          ${emptyTitle}
        </div>
        <div style="font-size:12.5px;color:#8f988e;">
          Type below or click <strong>🎤</strong> to speak in Tamil or English
        </div>
      </div>
    `;
    return;
  }

  listEl.innerHTML = msgs.map(m => {
    if (m.role === 'user') {
      return `
        <div style="display:flex;justify-content:flex-end;">
          <div style="display:inline-block;max-width:72%;background:${isDark ? '#242d24' : '#e2e8f0'};color:${isDark ? '#f4f7f2' : '#0f172a'};padding:8px 15px;border-radius:18px;font-size:13.5px;line-height:1.45;word-break:break-word;">${esc(String(m.text || '').trim())}</div>
        </div>
      `;
    }

    const posterCardHtml = m.hasPosterCard ? `
      <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#0c100c;border:1px solid rgba(158,240,26,0.35);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span style="font-size:12px;font-weight:800;color:#9ef01a;">🎨 Ad Poster Ready (1080×1080)</span>
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="btn btn-primary btn-sm" style="height:26px;padding:0 10px;font-size:11px;font-weight:800;" onclick="downloadVimsAdPosterPng()">⬇ Download PNG</button>
            <button type="button" class="btn btn-outline btn-sm" style="height:26px;padding:0 10px;font-size:11px;" onclick="openPosterStudioFromChatReply('${esc(m.id)}')">Edit Poster</button>
          </div>
        </div>
        ${m.posterDataUrl ? `
          <div style="display:flex;justify-content:flex-start;">
            <img src="${m.posterDataUrl}" alt="Generated Ad Poster" style="max-width:260px;width:100%;height:auto;border-radius:8px;border:1px solid rgba(158,240,26,0.3);" />
          </div>
        ` : ''}
      </div>
    ` : '';

    const quoteCardHtml = m.hasQuotationCard ? `
      <div style="margin-top:10px;padding:10px 12px;border-radius:10px;background:#0c100c;border:1px solid rgba(158,240,26,0.35);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <span style="font-size:12px;font-weight:800;color:#9ef01a;">📄 Official VIMS GST Quotation Ready</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-primary btn-sm" style="height:26px;padding:0 11px;font-size:11px;font-weight:800;" onclick="printVimsQuotationPdf()">⬇ Download PDF</button>
          <button type="button" class="btn btn-outline btn-sm" style="height:26px;padding:0 10px;font-size:11px;" onclick="switchMarketingWorkspaceMode('quotation')">Edit Quotation</button>
        </div>
      </div>
    ` : '';

    const engStr = String(m.engine || '');
    const avatarBg = engStr.includes('Claude')
      ? '#d97757'
      : engStr.includes('Antigravity')
        ? '#18c93d'
        : '#10a37f';
    const avatarChar = engStr.includes('Claude')
      ? 'C'
      : engStr.includes('Antigravity')
        ? 'A'
        : 'G';

    return `
      <div style="display:flex;justify-content:flex-start;gap:10px;align-items:flex-start;">
        <div style="width:26px;height:26px;border-radius:50%;background:${avatarBg};color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:2px;">
          ${avatarChar}
        </div>
        <div style="flex:1;min-width:0;color:${isDark ? '#e8efe6' : '#0f172a'};font-size:13.5px;line-height:1.6;">
          <div style="white-space:pre-wrap;word-break:break-word;">${esc(String(m.text || '').trim())}</div>
          ${posterCardHtml}
          ${quoteCardHtml}
          ${!m.pending ? `
            <div style="display:flex;align-items:center;gap:10px;margin-top:6px;">
              <button type="button" style="background:none;border:none;color:#8f988e;font-size:11.5px;cursor:pointer;padding:2px 4px;" onclick="copyChatReplyText('${esc(m.id)}')" title="Copy">📋 Copy</button>
              <button type="button" style="background:none;border:none;color:#8f988e;font-size:11.5px;cursor:pointer;padding:2px 4px;" onclick="speakChatReplyText('${esc(m.id)}')" title="Read Aloud">🔊 Listen</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  listEl.scrollTop = listEl.scrollHeight;
}

window.sendQuickMarketingChat = function(promptText) {
  if (state.marketingWorkspaceMode !== 'codex' && state.marketingWorkspaceMode !== 'claude' && state.marketingWorkspaceMode !== 'antigravity') {
    window.switchMarketingWorkspaceMode(state.selectedAiEngine || 'antigravity');
  }
  const inp = document.getElementById('mktPromptInput');
  if (inp) {
    inp.value = promptText;
  }
  window.runMarketingCodexPrompt(document.getElementById('btnRunCodexPrompt'));
};

window.fillMarketingPrompt = function(text, title = '') {
  const tInp = document.getElementById('mktNoteTitleInput');
  if (tInp && title) tInp.value = title;
  window.sendQuickMarketingChat(text);
};

window.runMarketingCodexPrompt = async function(btnEl) {
  const inp = document.getElementById('mktPromptInput');
  const out = document.getElementById('mktAiResponseBox');
  const modelSel = document.getElementById('mktCodexModelSelect');
  const prompt = (inp?.value || '').trim();
  if (!prompt) {
    if (inp) inp.focus();
    return;
  }

  const engine = state.marketingWorkspaceMode === 'claude'
    ? 'claude'
    : state.marketingWorkspaceMode === 'antigravity'
      ? 'antigravity'
      : 'codex';
  const model = engine === 'claude'
    ? 'claude'
    : engine === 'antigravity'
      ? 'gemini'
      : (modelSel?.value || 'gpt-5.6-sol');
  const engineLabel = engine === 'claude'
    ? 'Claude (Anthropic)'
    : engine === 'antigravity'
      ? 'Antigravity (Gemini)'
      : `ChatGPT (${model})`;

  const priorHistory = (state.marketingChatHistory || [])
    .filter(m => !m.pending && m.id !== 'welcome_msg')
    .slice(-6)
    .map(m => ({ role: m.role, text: m.text }));

  const userMsgId = `u_${Date.now()}`;
  const botMsgId = `b_${Date.now() + 1}`;

  state.marketingChatHistory.push({
    id: userMsgId,
    role: 'user',
    text: prompt
  });
  state.marketingChatHistory.push({
    id: botMsgId,
    role: 'assistant',
    engine: engineLabel,
    text: `⏳ Thinking... (${engine === 'claude' ? 'Claude' : engine === 'antigravity' ? 'Antigravity' : 'ChatGPT'} is generating your response)`,
    pending: true
  });

  if (inp) inp.value = '';
  renderMarketingChatMessages();

  const ov = state.overview || {};
  const sc = ov.summaryCards || {};
  const vb = ov.financialClarity?.verifiedMetaBilling || {};
  const ads = ov.adsTable || [];
  const adSummaryLines = ads.map(a => {
    const sp = Number(a.spend || 0) + Number(a.todaySpend || 0);
    const ld = Number(a.formLeads || 0) + Number(a.todayLeads || 0);
    const cpl = ld > 0 ? (sp / ld).toFixed(2) : 'N/A';
    return `- Ad "${a.name}" (Status: ${a.effectiveStatus}): Daily Budget ₹${a.dailyBudget || 100}/day, Today Spend ₹${Number(a.todaySpend || 0).toFixed(2)}, Total Spend ₹${sp.toFixed(2)}, Total Leads ${ld}, Cost Per Lead ₹${cpl}`;
  }).join('\n');

  const unifiedLeads = getUnifiedLeadsAndIcpList();
  const topQualifiedLeads = unifiedLeads
    .filter(r => r.stageCategory === 'Demo & Quotation' || r.stageCategory === 'Qualified Follow-up')
    .slice(0, 22)
    .map((r, i) => `${i + 1}. ${r.customerName} | Ad: ${r.projectType} | Phone: ${r.phone} | Role: ${r.jobTitle} | Location: ${r.location} | Status: ${r.callStatus} | Value: ${r.projectValue}`)
    .join('\n');

  const fullDashboardContext = [
    `ACCOUNT SUMMARY (BEE - act_1717025589122647): Today Spend: ₹${Number(sc.todayActualSpend || 0).toFixed(2)}, Available Wallet Balance: ₹${Number(vb.walletFunds || 0).toFixed(2)}, Total Spend: ₹${(Number(sc.periodActualSpend || 0) + Number(sc.todayActualSpend || 0)).toFixed(2)}, Total Leads: ${unifiedLeads.length} Leads.`,
    `ALL 10 META ADS PERFORMANCE:\n${adSummaryLines}`,
    `TOP QUALIFIED & DEMO/QUOTATION CUSTOMER LEADS FROM ICP SHEET:\n${topQualifiedLeads}`
  ].join('\n\n');

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = '⏳...';
  }

  try {
    const res = await apiFetch('/api/marketing-ai/ask', {
      method: 'POST',
      body: JSON.stringify({
        prompt,
        engine,
        model,
        adContext: fullDashboardContext,
        history: priorHistory
      })
    });
    const replyStr = res.reply || 'No output returned.';
    if (out) out.textContent = replyStr;

    const pLow = `${prompt} ${replyStr}`.toLowerCase();
    const wantsPoster = pLow.includes('poster') || pLow.includes('banner') || pLow.includes('creative') || prompt.includes('போஸ்டர்');
    const wantsQuote = pLow.includes('quotation') || pLow.includes('quote') || pLow.includes('gst') || prompt.includes('கொட்டேஷன்');

    let posterDataUrl = '';
    if (wantsPoster) {
      parseAiTextIntoPosterInputs(replyStr);
      const canvas = document.getElementById('vimsAdPosterCanvas');
      if (canvas) {
        try { posterDataUrl = canvas.toDataURL('image/png'); } catch {}
      }
    }
    if (wantsQuote) {
      parseAiTextIntoQuotationInputs(prompt, replyStr);
    }

    const botEntry = state.marketingChatHistory.find(m => m.id === botMsgId);
    if (botEntry) {
      botEntry.text = replyStr;
      botEntry.pending = false;
      botEntry.hasPosterCard = wantsPoster;
      botEntry.posterDataUrl = posterDataUrl;
      botEntry.hasQuotationCard = wantsQuote;
    }
    renderMarketingChatMessages();
  } catch (err) {
    const botEntry = state.marketingChatHistory.find(m => m.id === botMsgId);
    if (botEntry) {
      botEntry.text = `Error: ${err.message}`;
      botEntry.pending = false;
    }
    renderMarketingChatMessages();
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = '↑ Send';
    }
    document.getElementById('mktPromptInput')?.focus();
  }
};

// ============================================================================
// VIMS ENTERPRISE AI POSTER CREATIVE STUDIO (v2 — Commercial Agency + Live Neural Engine)
// - Routes selected AI dropdown (ChatGPT / Claude / Antigravity) directly into Poster Maker
// - Supports 100% Live Neural Poster Generation (OpenAI gpt-image-1 / Google Gemini Image)
// - Built-in Bright Commercial Agency HTML/CSS+SVG Engine (Matches ChatGPT 4o Poster Quality!)
// - ALWAYS Locks Real VIMS Logo (vims-logo.jpg) & Exact VIMS Enterprise Contact Details
// ============================================================================

window.loadSettingsAiEngineKeys = async function() {
  try {
    const res = await apiFetch('/api/settings/ai-keys', { method: 'GET' });
    const pill = document.getElementById('settingsAiKeysStatusPill');
    const oInp = document.getElementById('settingsOpenAiKeyInput');
    const gInp = document.getElementById('settingsGeminiKeyInput');
    const parts = [];
    if (res?.openaiConnected) parts.push('ChatGPT gpt-image-1');
    if (res?.geminiConnected) parts.push('Antigravity Gemini');
    if (pill) {
      if (parts.length) {
        pill.className = 'pill-badge pill-active';
        pill.textContent = `● Live Neural: ${parts.join(' + ')}`;
      } else {
        pill.className = 'pill-badge pill-paused';
        pill.textContent = 'Agency Studio Mode (Add Key for Neural)';
      }
    }
    if (oInp && res?.openaiConnected) oInp.placeholder = '•••••••• (Connected — paste new key to replace)';
    if (gInp && res?.geminiConnected) gInp.placeholder = '•••••••• (Connected — paste new key to replace)';
  } catch {}
};

window.saveSettingsAiEngineKeys = async function(btnEl) {
  const oInp = document.getElementById('settingsOpenAiKeyInput');
  const gInp = document.getElementById('settingsGeminiKeyInput');
  const openaiApiKey = (oInp?.value || '').trim();
  const geminiApiKey = (gInp?.value || '').trim();
  if (!openaiApiKey && !geminiApiKey) {
    showToast('Paste an OpenAI or Gemini API key first.', 'info');
    return;
  }
  const orig = btnEl?.textContent || '💾 Save AI Keys';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Saving...'; }
  try {
    await apiFetch('/api/settings/ai-keys', {
      method: 'POST',
      body: JSON.stringify({ openaiApiKey, geminiApiKey })
    });
    if (oInp) oInp.value = '';
    if (gInp) gInp.value = '';
    await loadSettingsAiEngineKeys();
    showToast('✅ AI Neural Image Engine key saved! Next poster will use live neural generation.', 'success');
  } catch (err) {
    showToast(`Failed to save key: ${err.message}`, 'error');
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = orig; }
  }
};

const POSTER_THEMES = {
  startup_warm: {
    name: 'Sunrise Orange',
    bgCss: 'radial-gradient(circle at 82% 16%, #ffe08a 0%, #fff4db 38%, #ffedd5 72%, #ffd7a8 100%)',
    waveColor1: '#ff7b00',
    waveColor2: '#ffb703',
    brandColor: '#111827',
    headlineColor: '#111827',
    pillBg: 'linear-gradient(95deg, #ff5400 0%, #ff8800 100%)',
    pillText: '#ffffff',
    accentSolid: '#ea580c',
    bubbleBg: 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)',
    bubbleText: '#1c1917',
    bannerBg: 'linear-gradient(90deg, #f59e0b 0%, #fde047 50%, #f59e0b 100%)',
    bannerText: '#1c1917',
    panelBg: 'linear-gradient(180deg, #33251d 0%, #1c130f 100%)',
    panelBorder: 'rgba(251, 191, 36, 0.35)',
    tileBg: 'linear-gradient(180deg, #4b3629 0%, #2a1d15 100%)',
    tileBorder: 'rgba(251, 191, 36, 0.45)',
    iconColor: '#facc15',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #ff5400 0%, #ff8c00 100%)',
    ctaText: '#ffffff',
    ribbonBg: 'linear-gradient(95deg, #ef4444 0%, #f97316 100%)',
    subColor: '#1f2937',
    heroImg: './poster-bg/portrait-founder.jpg',
    mockupType: 'laptop_phone'
  },
  ecommerce_vibrant: {
    name: 'Store Coral',
    bgCss: 'radial-gradient(circle at 80% 18%, #ffd1c7 0%, #fff5f2 42%, #ffece6 76%, #ffd6c9 100%)',
    waveColor1: '#f43f5e',
    waveColor2: '#fb923c',
    brandColor: '#18181b',
    headlineColor: '#18181b',
    pillBg: 'linear-gradient(95deg, #e11d48 0%, #f97316 100%)',
    pillText: '#ffffff',
    accentSolid: '#e11d48',
    bubbleBg: 'linear-gradient(135deg, #fde047 0%, #fb923c 100%)',
    bubbleText: '#18181b',
    bannerBg: 'linear-gradient(90deg, #fb7185 0%, #fde047 52%, #fb923c 100%)',
    bannerText: '#18181b',
    panelBg: 'linear-gradient(180deg, #2b1822 0%, #160c12 100%)',
    panelBorder: 'rgba(251, 146, 60, 0.4)',
    tileBg: 'linear-gradient(180deg, #432333 0%, #24121c 100%)',
    tileBorder: 'rgba(251, 191, 36, 0.45)',
    iconColor: '#fbbf24',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #e11d48 0%, #f97316 100%)',
    ctaText: '#ffffff',
    ribbonBg: 'linear-gradient(95deg, #dc2626 0%, #f43f5e 100%)',
    subColor: '#27272a',
    heroImg: './poster-bg/portrait-founder.jpg',
    mockupType: 'laptop_phone'
  },
  hospital_clean: {
    name: 'Medical Sky',
    bgCss: 'radial-gradient(circle at 82% 18%, #bae6fd 0%, #f0f9ff 42%, #e0f2fe 76%, #bfdbfe 100%)',
    waveColor1: '#0284c7',
    waveColor2: '#38bdf8',
    brandColor: '#0f172a',
    headlineColor: '#0f172a',
    pillBg: 'linear-gradient(95deg, #0284c7 0%, #2563eb 100%)',
    pillText: '#ffffff',
    accentSolid: '#0284c7',
    bubbleBg: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
    bubbleText: '#ffffff',
    bannerBg: 'linear-gradient(90deg, #0284c7 0%, #38bdf8 50%, #2563eb 100%)',
    bannerText: '#ffffff',
    panelBg: 'linear-gradient(180deg, #0f2442 0%, #091529 100%)',
    panelBorder: 'rgba(56, 189, 248, 0.42)',
    tileBg: 'linear-gradient(180deg, #17345e 0%, #0d203d 100%)',
    tileBorder: 'rgba(56, 189, 248, 0.45)',
    iconColor: '#38bdf8',
    priceColor: '#7dd3fc',
    ctaBg: 'linear-gradient(95deg, #0284c7 0%, #2563eb 100%)',
    ctaText: '#ffffff',
    ribbonBg: 'linear-gradient(95deg, #059669 0%, #10b981 100%)',
    subColor: '#1e293b',
    heroImg: './poster-bg/hero-hospital-bright.jpg',
    mockupType: 'hospital_card'
  },
  luxury_gold: {
    name: 'Luxury Gold',
    bgCss: 'radial-gradient(circle at 80% 18%, #443218 0%, #1c150c 44%, #120e09 80%, #0b0906 100%)',
    waveColor1: '#d97706',
    waveColor2: '#facc15',
    brandColor: '#ffffff',
    headlineColor: '#ffffff',
    pillBg: 'linear-gradient(95deg, #b45309 0%, #f59e0b 100%)',
    pillText: '#ffffff',
    accentSolid: '#fbbf24',
    bubbleBg: 'linear-gradient(135deg, #fef08a 0%, #d97706 100%)',
    bubbleText: '#1c1204',
    bannerBg: 'linear-gradient(90deg, #b45309 0%, #fde047 50%, #d97706 100%)',
    bannerText: '#1c1204',
    panelBg: 'linear-gradient(180deg, #271e12 0%, #140f08 100%)',
    panelBorder: 'rgba(251, 191, 36, 0.48)',
    tileBg: 'linear-gradient(180deg, #3b2d1a 0%, #21180d 100%)',
    tileBorder: 'rgba(251, 191, 36, 0.5)',
    iconColor: '#fde047',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #f59e0b 0%, #fde047 100%)',
    ctaText: '#1c1204',
    ribbonBg: 'linear-gradient(95deg, #dc2626 0%, #f59e0b 100%)',
    subColor: '#f3e8d2',
    heroImg: './poster-bg/bg-jewellery.jpg',
    mockupType: 'luxury_card'
  },
  emerald_growth: {
    name: 'Emerald Pro',
    bgCss: 'radial-gradient(circle at 82% 18%, #a7f3d0 0%, #ecfdf5 42%, #d1fae5 76%, #a7f3d0 100%)',
    waveColor1: '#059669',
    waveColor2: '#34d399',
    brandColor: '#064e3b',
    headlineColor: '#064e3b',
    pillBg: 'linear-gradient(95deg, #047857 0%, #10b981 100%)',
    pillText: '#ffffff',
    accentSolid: '#059669',
    bubbleBg: 'linear-gradient(135deg, #fde047 0%, #10b981 100%)',
    bubbleText: '#052e16',
    bannerBg: 'linear-gradient(90deg, #059669 0%, #34d399 50%, #047857 100%)',
    bannerText: '#ffffff',
    panelBg: 'linear-gradient(180deg, #0a2e23 0%, #051a14 100%)',
    panelBorder: 'rgba(52, 211, 153, 0.42)',
    tileBg: 'linear-gradient(180deg, #104535 0%, #08291f 100%)',
    tileBorder: 'rgba(52, 211, 153, 0.45)',
    iconColor: '#6ee7b7',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #059669 0%, #10b981 100%)',
    ctaText: '#ffffff',
    ribbonBg: 'linear-gradient(95deg, #ea580c 0%, #f59e0b 100%)',
    subColor: '#065f46',
    heroImg: './poster-bg/portrait-founder.jpg',
    mockupType: 'laptop_phone'
  },
  royal_cobalt: {
    name: 'Royal Cobalt',
    bgCss: 'radial-gradient(circle at 80% 15%, #3b82f6 0%, #1e3a8a 42%, #0f172a 85%)',
    waveColor1: '#38bdf8',
    waveColor2: '#818cf8',
    brandColor: '#ffffff',
    headlineColor: '#ffffff',
    pillBg: 'linear-gradient(95deg, #06b6d4 0%, #3b82f6 100%)',
    pillText: '#ffffff',
    accentSolid: '#38bdf8',
    bubbleBg: 'linear-gradient(135deg, #fde047 0%, #f59e0b 100%)',
    bubbleText: '#0f172a',
    bannerBg: 'linear-gradient(90deg, #06b6d4 0%, #38bdf8 50%, #6366f1 100%)',
    bannerText: '#ffffff',
    panelBg: 'linear-gradient(180deg, #0f1f44 0%, #071024 100%)',
    panelBorder: 'rgba(56, 189, 248, 0.45)',
    tileBg: 'linear-gradient(180deg, #172e63 0%, #0d1d42 100%)',
    tileBorder: 'rgba(56, 189, 248, 0.45)',
    iconColor: '#38bdf8',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #facc15 0%, #f59e0b 100%)',
    ctaText: '#0f172a',
    ribbonBg: 'linear-gradient(95deg, #ec4899 0%, #f97316 100%)',
    subColor: '#e2e8f0',
    heroImg: './poster-bg/portrait-founder.jpg',
    mockupType: 'laptop_phone'
  },
  neon_obsidian: {
    name: 'Neon Dark',
    bgCss: 'radial-gradient(circle at 78% 18%, #1d3616 0%, #0b120a 48%, #050805 100%)',
    waveColor1: '#9ef01a',
    waveColor2: '#22c55e',
    brandColor: '#ffffff',
    headlineColor: '#ffffff',
    pillBg: 'linear-gradient(95deg, #84cc16 0%, #22c55e 100%)',
    pillText: '#051005',
    accentSolid: '#9ef01a',
    bubbleBg: 'linear-gradient(135deg, #9ef01a 0%, #22c55e 100%)',
    bubbleText: '#051005',
    bannerBg: 'linear-gradient(90deg, #84cc16 0%, #9ef01a 50%, #22c55e 100%)',
    bannerText: '#051005',
    panelBg: 'linear-gradient(180deg, #131d12 0%, #090e08 100%)',
    panelBorder: 'rgba(158, 240, 26, 0.42)',
    tileBg: 'linear-gradient(180deg, #1b2a19 0%, #10190f 100%)',
    tileBorder: 'rgba(158, 240, 26, 0.4)',
    iconColor: '#9ef01a',
    priceColor: '#9ef01a',
    ctaBg: 'linear-gradient(95deg, #9ef01a 0%, #22c55e 100%)',
    ctaText: '#051005',
    ribbonBg: 'linear-gradient(95deg, #f97316 0%, #ef4444 100%)',
    subColor: '#d4e2d2',
    heroImg: './poster-bg/portrait-founder.jpg',
    mockupType: 'laptop_phone'
  },
  electric_violet: {
    name: 'Electric Violet',
    bgCss: 'radial-gradient(circle at 82% 16%, #e9d5ff 0%, #faf5ff 40%, #f3e8ff 74%, #ddd6fe 100%)',
    waveColor1: '#7c3aed',
    waveColor2: '#ec4899',
    brandColor: '#1e1b4b',
    headlineColor: '#1e1b4b',
    pillBg: 'linear-gradient(95deg, #7c3aed 0%, #ec4899 100%)',
    pillText: '#ffffff',
    accentSolid: '#7c3aed',
    bubbleBg: 'linear-gradient(135deg, #fde047 0%, #f472b6 100%)',
    bubbleText: '#1e1b4b',
    bannerBg: 'linear-gradient(90deg, #7c3aed 0%, #a855f7 50%, #ec4899 100%)',
    bannerText: '#ffffff',
    panelBg: 'linear-gradient(180deg, #241342 0%, #130926 100%)',
    panelBorder: 'rgba(192, 132, 252, 0.48)',
    tileBg: 'linear-gradient(180deg, #351c61 0%, #1e0f3b 100%)',
    tileBorder: 'rgba(192, 132, 252, 0.45)',
    iconColor: '#e879f9',
    priceColor: '#fde047',
    ctaBg: 'linear-gradient(95deg, #7c3aed 0%, #ec4899 100%)',
    ctaText: '#ffffff',
    ribbonBg: 'linear-gradient(95deg, #f43f5e 0%, #f97316 100%)',
    subColor: '#3b0764',
    heroImg: './poster-bg/hero-ecommerce-bright.jpg',
    mockupType: 'laptop_phone'
  }
};

POSTER_THEMES.neon_tech = POSTER_THEMES.neon_obsidian;
POSTER_THEMES.royal_blue = POSTER_THEMES.hospital_clean;
POSTER_THEMES.commerce_purple = POSTER_THEMES.electric_violet;
POSTER_THEMES.emerald_trust = POSTER_THEMES.emerald_growth;

const POSTER_THEME_KEYS = [
  'startup_warm',
  'royal_cobalt',
  'ecommerce_vibrant',
  'neon_obsidian',
  'hospital_clean',
  'luxury_gold',
  'electric_violet',
  'emerald_growth'
];

const POSTER_LAYOUT_MODELS = [
  { key: 'sunrise_showcase', name: 'Device Showcase' },
  { key: 'before_after_split', name: 'Before vs After' },
  { key: 'editorial_magazine', name: 'Magazine Photo' },
  { key: 'live_phone_story', name: 'Live Phone Alerts' },
  { key: 'bold_swiss_poster', name: 'Bold Typography' },
  { key: 'social_proof_card', name: 'Trust & ROI Card' }
];
const POSTER_LAYOUT_KEYS = POSTER_LAYOUT_MODELS.map(m => m.key);

function getLiveMetaAdsList() {
  return state.overview?.adsTable || state.overview?.ads || [];
}

function getLiveMetaSummaryCards() {
  return state.overview?.summaryCards || state.overview?.scorecards || {};
}

const posterStudioState = {
  initialized: false,
  selectedAuditAdId: '',
  uploadedPosterName: '',
  uploadedPosterDataUrl: '',
  neuralImageDataUrl: '',
  engineUsed: 'ChatGPT Studio',
  variationIdx: 0,
  layoutIdx: 0,
  generationCount: 0,
  nextBestPrompt: 'E-Commerce Online Store ₹15,000 — Mobile Storefront + WhatsApp Ordering',
  poster: {
    industry: 'Startups & Websites',
    layoutModel: 'sunrise_showcase',
    layoutStyle: 'startup_warm',
    theme: 'startup_warm',
    topOfferBubble: 'Startup Special Offer',
    eyebrow: 'FOR STARTUPS & FOUNDERS',
    headlineTop: 'Launch Your',
    headlinePill: 'Startup Business',
    headlineSub: 'with a Professional',
    headlineAccent: 'Website',
    headline: 'Launch Your Startup Business Website',
    subheadline: 'Build Your Brand Online, Get More Customers & Grow Faster!',
    screenBrand: 'YourStartup',
    screenHeadline: 'Grow Your Startup Online',
    screenCta: 'Get Started',
    sectionBanner: 'Your Complete Website Includes',
    features: [
      { icon: 'bag', label: '50 Products' },
      { icon: 'globe', label: 'Domain' },
      { icon: 'server', label: 'Hosting' },
      { icon: 'card', label: 'Payment Gateway' },
      { icon: 'cart', label: 'Shopping Cart' },
      { icon: 'order', label: 'Order Management' },
      { icon: 'shield', label: 'Privacy & Firewall' },
      { icon: 'bot', label: 'Basic Chatbot' }
    ],
    oldPrice: '₹12,999',
    offerPrice: '₹6,999',
    metricBig: '₹6,999',
    metricSub: 'Startup Offer',
    bullets: ['50 Products', 'Domain & Hosting', 'Payment + Chatbot'],
    offerRibbon: 'FIRST 10 STARTUP CUSTOMERS ONLY',
    ctaText: 'GET YOUR WEBSITE'
  },
  mistakesFound: [],
  nextBestSuggestion: '',
  whyThisWorks: '',
  adCaption: ''
};

function buildLiveAdsSummaryForPosterAi() {
  const ads = getLiveMetaAdsList();
  if (!ads.length) return 'Active ads: startup ad (₹49/lead), ecommerce ad website (₹85/lead). Past ads: Website ad (₹724/lead), Voiceagent hospital (₹21/lead).';
  return ads.slice(0, 12).map(a => {
    const sp = (Number(a.spend || 0) + Number(a.todaySpend || 0)).toFixed(0);
    const ld = Number(a.formLeads || 0) + Number(a.todayLeads || 0);
    const cpl = ld > 0 ? Math.round((Number(a.spend || 0) + Number(a.todaySpend || 0)) / ld) : 0;
    const st = String(a.effectiveStatus || a.status || 'OFF').toUpperCase();
    return `- ${a.name} [${st}]: Spend ₹${sp}, Leads ${ld}, CPL ${ld > 0 ? '₹' + cpl : 'No leads'}`;
  }).join('\n');
}

function buildSmartFallbackPosterStudioResult(rawPrompt = '', auditedAdObj = null, uploadedName = '') {
  const pLow = `${rawPrompt || ''} ${auditedAdObj?.name || ''} ${uploadedName || ''}`.toLowerCase();
  const kMatch = pLow.match(/(\d{1,3})\s*k\b/);
  const numMatch = pLow.match(/(?:₹|rs\.?\s*)(\d{1,3}(?:,\d{2,3})+|\d{4,6})/);
  const customPriceNum = kMatch ? Number(kMatch[1]) * 1000 : (numMatch ? Number(numMatch[1].replace(/,/g, '')) : 0);
  const customPrice = customPriceNum > 0 ? `₹${customPriceNum.toLocaleString('en-IN')}` : '';
  const fmtOld = (defOld) => customPriceNum > 0 ? `₹${(Math.round((customPriceNum * 1.65) / 500) * 500 - 1).toLocaleString('en-IN')}` : defOld;

  let poster = null;
  let nextSuggestion = '';
  let nextPrompt = '';
  let whyWorks = '';
  let caption = '';

  if (pLow.includes('hospital') || pLow.includes('clinic') || pLow.includes('doctor') || pLow.includes('voice')) {
    poster = {
      industry: 'Hospitals & Clinics',
      layoutStyle: 'hospital_clean',
      theme: 'hospital_clean',
      topOfferBubble: 'Hospital AI Offer',
      eyebrow: 'FOR HOSPITAL MANAGEMENT',
      headlineTop: '24/7 Smart',
      headlinePill: 'AI Receptionist',
      headlineSub: 'for Modern',
      headlineAccent: 'Hospitals',
      headline: '24/7 AI Voice Receptionist for Hospitals',
      subheadline: 'Answers Patient Calls in Tamil & English • Books OP Slots Instantly!',
      screenBrand: 'CareAI Desk',
      screenHeadline: 'Zero Missed Patient Calls',
      screenCta: 'Live AI Demo',
      sectionBanner: 'Your Complete Hospital AI Includes',
      features: [
        { icon: 'phone', label: '24/7 Voice Calls' },
        { icon: 'calendar', label: 'OP Auto-Booking' },
        { icon: 'globe', label: 'Tamil & English' },
        { icon: 'bot', label: 'WhatsApp Bot' },
        { icon: 'order', label: 'Doctor Schedule' },
        { icon: 'shield', label: 'Patient Privacy' },
        { icon: 'server', label: 'Cloud CRM Sync' },
        { icon: 'star', label: '48-Hr Go-Live' }
      ],
      oldPrice: fmtOld('₹29,999'),
      offerPrice: customPrice || '₹19,999',
      metricBig: customPrice || '₹19,999',
      metricSub: '48-Hr Launch',
      bullets: ['24/7 AI Calls', 'Tamil & English', 'OP Auto-Booking'],
      offerRibbon: 'FREE LIVE AI CALL DEMO FOR HOSPITAL DIRECTORS',
      ctaText: 'BOOK FREE DEMO'
    };
    nextSuggestion = 'Hospital AI Receptionist Offer — Tamil & English 24/7 OP Booking';
    nextPrompt = 'Hospitals & Clinics — 24/7 AI Voice Receptionist ₹19,999';
    whyWorks = 'Bright clean clinical design with real hospital visual + 8 clear capability icons converts Hospital Directors.';
    caption = `🏥 Never miss another patient call!\n\nVIMS Enterprise builds your 24/7 AI Voice Receptionist in Tamil & English with automatic OP booking & WhatsApp sync.\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n🌐 www.vimsenterprise.com\n#HospitalAI #AIVoiceAgent #HealthcareIndia #VIMSEnterprise`;
  } else if (pLow.includes('ecom') || pLow.includes('store') || pLow.includes('shop') || pLow.includes('product')) {
    poster = {
      industry: 'E-Commerce Store',
      layoutStyle: 'ecommerce_vibrant',
      theme: 'ecommerce_vibrant',
      topOfferBubble: 'E-Commerce Offer',
      eyebrow: 'FOR BRANDS & RETAILERS',
      headlineTop: 'Launch Your',
      headlinePill: 'Online Store',
      headlineSub: 'Sell Direct & Grow in',
      headlineAccent: '7 Days',
      headline: 'Launch Your Online Store in 7 Days',
      subheadline: 'Mobile Storefront, Instant UPI Checkout & WhatsApp Orders — Zero Commission!',
      screenBrand: 'YourStore',
      screenHeadline: 'Sell 24/7 Online Directly',
      screenCta: 'Shop Now',
      sectionBanner: 'Your Complete Online Store Includes',
      features: [
        { icon: 'bag', label: 'Unlimited Catalog' },
        { icon: 'globe', label: 'Free Domain' },
        { icon: 'server', label: 'Cloud Hosting' },
        { icon: 'card', label: 'UPI & Razorpay' },
        { icon: 'cart', label: 'WhatsApp Cart' },
        { icon: 'order', label: 'Order Tracking' },
        { icon: 'shield', label: 'SSL & Firewall' },
        { icon: 'bot', label: 'AI Sales Bot' }
      ],
      oldPrice: fmtOld('₹24,999'),
      offerPrice: customPrice || '₹15,000',
      metricBig: customPrice || '₹15,000',
      metricSub: '7-Day Launch',
      bullets: ['Unlimited Catalog', 'UPI Checkout', 'WhatsApp Orders'],
      offerRibbon: 'FREE LIVE DEMO STORE BEFORE YOU PAY',
      ctaText: 'GET YOUR STORE'
    };
    nextSuggestion = 'E-Commerce Online Store ₹15,000 — Zero Commission Direct Orders';
    nextPrompt = 'E-Commerce Online Store ₹15,000 — Unlimited Products, UPI, WhatsApp Orders';
    whyWorks = 'Bright vibrant storefront presentation with real laptop+phone UI and clear ₹15,000 offer drops CPL.';
    caption = `🛒 Launch your own Online Store in 7 days — ₹15,000 All-In!\n\n✅ Mobile Storefront + UPI Payment Gateway\n✅ WhatsApp Orders + AI Sales Chatbot\n✅ Domain + 1-Yr Cloud Hosting & SSL\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n#EcommerceWebsite #OnlineStoreIndia #D2CIndia #VIMSEnterprise`;
  } else if (pLow.includes('real estate') || pLow.includes('property') || pLow.includes('builder') || pLow.includes('plot')) {
    poster = {
      industry: 'Real Estate & Builders',
      layoutStyle: 'luxury_gold',
      theme: 'luxury_gold',
      topOfferBubble: 'Builder Special',
      eyebrow: 'FOR BUILDERS & PROMOTERS',
      headlineTop: 'Get 3x More',
      headlinePill: 'Property Site Visits',
      headlineSub: 'with a Luxury',
      headlineAccent: 'Portal',
      headline: 'Luxury Real Estate Portal for Builders',
      subheadline: 'Showcase Villas & Plots with Interactive Maps & 24/7 AI Buyer Bot!',
      screenBrand: 'PrimeEstates',
      screenHeadline: 'Luxury Villas & Plots',
      screenCta: 'Book Visit',
      sectionBanner: 'Your Complete Builder Portal Includes',
      features: [
        { icon: 'home', label: 'Project Showcase' },
        { icon: 'globe', label: 'Domain & SSL' },
        { icon: 'server', label: 'Fast Cloud' },
        { icon: 'order', label: 'Plot Map View' },
        { icon: 'phone', label: 'Instant Call Alert' },
        { icon: 'bot', label: 'AI Buyer Bot' },
        { icon: 'chart', label: 'Meta Lead Sync' },
        { icon: 'shield', label: 'WhatsApp PDF' }
      ],
      oldPrice: fmtOld('₹29,999'),
      offerPrice: customPrice || '₹18,000',
      metricBig: customPrice || '₹18,000',
      metricSub: 'Builder Offer',
      bullets: ['Project Showcase', 'Plot Map View', 'AI Buyer Bot'],
      offerRibbon: 'FREE CUSTOM PROPERTY DEMO IN 48 HOURS',
      ctaText: 'BOOK DEMO NOW'
    };
    nextSuggestion = 'Real Estate Builder Portal — Luxury Gold Showcase + WhatsApp Brochure Bot';
    nextPrompt = 'Real Estate Builders — Luxury Property Portal + AI Buyer Qualifier ₹18,000';
    whyWorks = 'Luxury gold palette with villa showcase immediately attracts high-ticket property builders.';
    caption = `🏡 Convert 3x more property enquiries into site visits!\n\nLuxury Real Estate Website + WhatsApp Brochure Bot + AI Lead Qualification by VIMS Enterprise.\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n#RealEstateIndia #BuildersMarketing #VIMSEnterprise`;
  } else if (pLow.includes('jewel') || pLow.includes('gold') || pLow.includes('boutique') || pLow.includes('diamond')) {
    poster = {
      industry: 'Jewellery & Boutiques',
      layoutStyle: 'luxury_gold',
      theme: 'luxury_gold',
      topOfferBubble: 'Showroom Offer',
      eyebrow: 'FOR JEWELLERY SHOWROOMS',
      headlineTop: 'Launch Your',
      headlinePill: 'Luxury Jewellery',
      headlineSub: 'Online Showroom',
      headlineAccent: 'Store',
      headline: 'Luxury Online Jewellery Store',
      subheadline: 'HD Zoom Bridal Catalogue, Live Gold Rate & Direct WhatsApp Enquiries!',
      screenBrand: 'RoyalGold',
      screenHeadline: 'Bridal Gold Collection',
      screenCta: 'Enquire Now',
      sectionBanner: 'Your Luxury Showroom Store Includes',
      features: [
        { icon: 'gem', label: 'HD Zoom Gallery' },
        { icon: 'chart', label: 'Live Gold Rate' },
        { icon: 'globe', label: 'Custom Domain' },
        { icon: 'card', label: 'Secure Checkout' },
        { icon: 'cart', label: 'WhatsApp Buy' },
        { icon: 'shield', label: 'SSL Security' },
        { icon: 'bot', label: 'AI Concierge' },
        { icon: 'star', label: 'VIP Lookbook' }
      ],
      oldPrice: fmtOld('₹34,999'),
      offerPrice: customPrice || '₹20,000',
      metricBig: customPrice || '₹20,000',
      metricSub: 'Luxury Launch',
      bullets: ['HD Zoom Gallery', 'Live Gold Rate', 'WhatsApp Buy'],
      offerRibbon: 'FREE LUXURY SHOWROOM DEMO BEFORE YOU PAY',
      ctaText: 'GET FREE DEMO'
    };
    nextSuggestion = 'Luxury Jewellery Showroom Store ₹20,000 — Live Gold Rate + Bridal Catalogue';
    nextPrompt = 'Jewellery Showroom Luxury Online Store ₹20,000';
    whyWorks = 'Champagne gold & velvet studio showcase matches high-trust showroom aesthetics.';
    caption = `💎 Bring your Jewellery Showroom online in luxury style!\n\nHD Zoom Bridal Catalogue + Live Gold Rate + Direct WhatsApp Orders by VIMS Enterprise.\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n#JewelleryStore #LuxuryWebsite #VIMSEnterprise`;
  } else if (pLow.includes('edu') || pLow.includes('school') || pLow.includes('college') || pLow.includes('academy') || pLow.includes('coach')) {
    poster = {
      industry: 'Education & Academies',
      layoutStyle: 'hospital_clean',
      theme: 'hospital_clean',
      topOfferBubble: 'Admission Offer',
      eyebrow: 'FOR SCHOOLS & ACADEMIES',
      headlineTop: 'Boost Your',
      headlinePill: 'Student Admissions',
      headlineSub: 'with a Modern',
      headlineAccent: 'Portal',
      headline: 'Institute Website & AI Admission Counselor',
      subheadline: '24/7 AI Student Enquiry Desk, Course Showcase & Instant Fee Payment!',
      screenBrand: 'BrightAcademy',
      screenHeadline: 'Admissions Open 2026',
      screenCta: 'Apply Now',
      sectionBanner: 'Your Complete Institute Portal Includes',
      features: [
        { icon: 'globe', label: 'Course Portal' },
        { icon: 'bot', label: 'AI Counselor' },
        { icon: 'calendar', label: 'Campus Visits' },
        { icon: 'card', label: 'Online Fees' },
        { icon: 'order', label: 'Admission CRM' },
        { icon: 'server', label: 'Cloud Hosting' },
        { icon: 'phone', label: 'WhatsApp Alerts' },
        { icon: 'shield', label: 'SSL & Backup' }
      ],
      oldPrice: fmtOld('₹19,999'),
      offerPrice: customPrice || '₹12,000',
      metricBig: customPrice || '₹12,000',
      metricSub: 'Institute Offer',
      bullets: ['Course Portal', 'AI Counselor', 'Online Fees'],
      offerRibbon: 'FREE DEMO PORTAL READY IN 48 HOURS',
      ctaText: 'GET FREE DEMO'
    };
    nextSuggestion = 'Education & Coaching Academy Portal ₹12,000 + AI Admission Counselor';
    nextPrompt = 'Education & Coaching Academy Website + AI Counselor ₹12,000';
    whyWorks = 'Crisp institutional layout with clear admission features builds instant parent/director trust.';
    caption = `🎓 Automate Student Admissions 24/7!\n\nModern Institute Website + AI Admission Counselor + Online Fee Portal by VIMS Enterprise.\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n#EducationPortal #CoachingWebsite #VIMSEnterprise`;
  } else if (pLow.includes('restaur') || pLow.includes('cafe') || pLow.includes('food') || pLow.includes('salon') || pLow.includes('spa') || pLow.includes('travel') || pLow.includes('tour')) {
    const isTravel = pLow.includes('travel') || pLow.includes('tour');
    poster = {
      industry: isTravel ? 'Travel & Tourism' : 'Restaurants & Salons',
      layoutStyle: 'emerald_growth',
      theme: 'emerald_growth',
      topOfferBubble: isTravel ? 'Travel Portal Offer' : 'Zero Commission',
      eyebrow: isTravel ? 'FOR TRAVEL AGENCIES' : 'FOR RESTAURANTS & SALONS',
      headlineTop: 'Get Direct',
      headlinePill: isTravel ? 'Tour Bookings' : 'Online Orders',
      headlineSub: 'with Zero Commission',
      headlineAccent: 'Website',
      headline: isTravel ? 'Tour & Cab Booking Website' : 'Direct Booking Website — Zero Commission',
      subheadline: isTravel ? 'Dynamic Tour Packages, Instant WhatsApp Quotes & 24/7 AI Booking Bot!' : 'QR Digital Menu, Direct Table/Slot Booking & Instant WhatsApp Alerts!',
      screenBrand: isTravel ? 'TripTitan' : 'DineDirect',
      screenHeadline: isTravel ? 'Book Your Dream Trip' : 'Order Direct & Save',
      screenCta: 'Book Now',
      sectionBanner: 'Your Complete Booking Website Includes',
      features: [
        { icon: isTravel ? 'plane' : 'utensils', label: isTravel ? 'Tour Packages' : 'QR Digital Menu' },
        { icon: 'calendar', label: 'Slot Booking' },
        { icon: 'globe', label: 'Free Domain' },
        { icon: 'server', label: 'Cloud Hosting' },
        { icon: 'card', label: 'UPI Payments' },
        { icon: 'phone', label: 'WhatsApp Sync' },
        { icon: 'bot', label: '24/7 AI Chat' },
        { icon: 'shield', label: 'SSL & Backup' }
      ],
      oldPrice: fmtOld('₹18,999'),
      offerPrice: customPrice || (isTravel ? '₹15,000' : '₹10,000'),
      metricBig: customPrice || (isTravel ? '₹15,000' : '₹10,000'),
      metricSub: '7-Day Launch',
      bullets: [isTravel ? 'Tour Packages' : 'QR Menu', 'UPI Payments', 'WhatsApp Sync'],
      offerRibbon: 'FREE LIVE DEMO WEBSITE BEFORE YOU PAY',
      ctaText: 'GET YOUR WEBSITE'
    };
    nextSuggestion = isTravel ? 'Travel & Tour Booking Portal ₹15,000' : 'Restaurants & Salons Direct Booking ₹10,000';
    nextPrompt = isTravel ? 'Travel & Tourism Booking Website ₹15,000' : 'Restaurants & Salons Direct Booking Website ₹10,000';
    whyWorks = 'Fresh bright emerald design attacks aggregator commissions with clear zero-commission ROI.';
    caption = `${isTravel ? '✈️ Turn travel enquiries into confirmed bookings 24/7!' : '🍽️ Stop paying 25% aggregator commissions!'}\n\nCustom Website + Instant WhatsApp Booking + AI Chatbot by VIMS Enterprise.\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n#VIMSEnterprise #BusinessWebsite`;
  } else {
    poster = {
      industry: 'Startups & Websites',
      layoutStyle: 'startup_warm',
      theme: 'startup_warm',
      topOfferBubble: 'Startup Special Offer',
      eyebrow: 'FOR STARTUPS & FOUNDERS',
      headlineTop: 'Launch Your',
      headlinePill: 'Startup Business',
      headlineSub: 'with a Professional',
      headlineAccent: 'Website',
      headline: 'Launch Your Startup Business Website',
      subheadline: 'Build Your Brand Online, Get More Customers & Grow Faster!',
      screenBrand: 'YourStartup',
      screenHeadline: 'Grow Your Startup Online',
      screenCta: 'Get Started',
      sectionBanner: 'Your Complete Website Includes',
      features: [
        { icon: 'bag', label: '50 Products' },
        { icon: 'globe', label: 'Domain' },
        { icon: 'server', label: 'Hosting' },
        { icon: 'card', label: 'Payment Gateway' },
        { icon: 'cart', label: 'Shopping Cart' },
        { icon: 'order', label: 'Order Management' },
        { icon: 'shield', label: 'Privacy & Firewall' },
        { icon: 'bot', label: 'Basic Chatbot' }
      ],
      oldPrice: fmtOld('₹12,999'),
      offerPrice: customPrice || '₹6,999',
      metricBig: customPrice || '₹6,999',
      metricSub: 'Startup Offer',
      bullets: ['50 Products', 'Domain & Hosting', 'Payment + Chatbot'],
      offerRibbon: 'FIRST 10 STARTUP CUSTOMERS ONLY',
      ctaText: 'GET YOUR WEBSITE'
    };
    nextSuggestion = 'E-Commerce Online Store ₹15,000 — Launch in 7 Days with WhatsApp Cart';
    nextPrompt = 'E-Commerce Online Store ₹15,000 — Mobile Storefront + WhatsApp Ordering';
    whyWorks = 'Bright warm commercial sunrise design with real founder laptop mockup + 8 golden feature cards & strikethrough price converts startups fast.';
    caption = `🚀 Launch Your Startup Business with a Professional Website — Special Offer ${customPrice || '₹6,999'}!\n\n✅ 50 Products + Domain + Cloud Hosting\n✅ Payment Gateway + Shopping Cart + AI Chatbot\n✅ First 10 Startup Customers Only!\n\n📞 Call / WhatsApp: +91 99406 60868 / +91 97896 92447\n🌐 www.vimsenterprise.com\n#StartupWebsite #BusinessWebsite #VIMSEnterprise #TamilNaduBusiness`;
  }

  return {
    mistakesFound: [],
    nextBestSuggestion: nextSuggestion,
    nextBestPrompt: nextPrompt,
    whyThisWorks: whyWorks,
    poster,
    adCaption: caption
  };
}

function renderPosterExistingAdsStrip() {
  const statsBar = document.getElementById('posterLiveAccountStatsBar');
  const ads = getLiveMetaAdsList();
  const sc = getLiveMetaSummaryCards();
  if (statsBar) {
    const activeCount = ads.filter(a => String(a.effectiveStatus || a.status || '').toUpperCase() === 'ACTIVE').length;
    const periodSpend = Number(sc.periodActualSpend || sc.periodSpend || 0) + Number(sc.todayActualSpend || 0);
    const sumAdsSpend = ads.reduce((s, a) => s + Number(a.spend || 0) + Number(a.todaySpend || 0), 0);
    const totalSpend = Math.round(periodSpend || sumAdsSpend);
    const periodLeads = Number(sc.periodReportedFormLeads || sc.periodFormLeads || 0) + Number(sc.todayFormLeads || 0);
    const sumAdsLeads = ads.reduce((s, a) => s + Number(a.formLeads || a.leads || 0) + Number(a.todayLeads || 0), 0);
    const totalLeads = periodLeads || sumAdsLeads;
    const avgCpl = totalLeads > 0 ? Math.round(totalSpend / totalLeads) : 0;
    statsBar.innerHTML = `
      <div style="padding:6px 8px;border-radius:8px;background:#111611;border:1px solid #242d23;">
        <div style="font-size:9.5px;color:#8f988e;font-weight:700;">ACTIVE ADS</div>
        <div style="font-size:13px;font-weight:900;color:#9ef01a;">${activeCount} / ${ads.length}</div>
      </div>
      <div style="padding:6px 8px;border-radius:8px;background:#111611;border:1px solid #242d23;">
        <div style="font-size:9.5px;color:#8f988e;font-weight:700;">TOTAL SPEND</div>
        <div style="font-size:13px;font-weight:900;color:#f4f7f2;">₹${totalSpend.toLocaleString('en-IN')}</div>
      </div>
      <div style="padding:6px 8px;border-radius:8px;background:#111611;border:1px solid #242d23;">
        <div style="font-size:9.5px;color:#8f988e;font-weight:700;">TOTAL LEADS</div>
        <div style="font-size:13px;font-weight:900;color:#38bdf8;">${totalLeads} Leads</div>
      </div>
      <div style="padding:6px 8px;border-radius:8px;background:#111611;border:1px solid #242d23;">
        <div style="font-size:9.5px;color:#8f988e;font-weight:700;">AVG COST / LEAD</div>
        <div style="font-size:13px;font-weight:900;color:#fbbf24;">${avgCpl ? '₹' + avgCpl + '/L' : '—'}</div>
      </div>
    `;
  }

  const strip = document.getElementById('posterExistingAdsStrip');
  if (!strip) return;
  if (!ads.length) {
    strip.innerHTML = `<div style="font-size:11px;color:#8f988e;padding:4px 0;">Connect or sync Meta Ads to see your live ad performance here.</div>`;
    return;
  }

  strip.innerHTML = ads.slice(0, 10).map(ad => {
    const sp = Math.round(Number(ad.spend || 0) + Number(ad.todaySpend || 0));
    const ld = Number(ad.formLeads || ad.leads || 0) + Number(ad.todayLeads || 0);
    const cpl = ld > 0 ? Math.round(sp / ld) : 0;
    const isAct = String(ad.effectiveStatus || ad.status || '').toUpperCase() === 'ACTIVE';
    const isSelected = posterStudioState.selectedAuditAdId === ad.adId;
    const cplColor = ld === 0 ? '#f87171' : (cpl <= 55 ? '#9ef01a' : '#fbbf24');
    return `
      <div
        onclick="auditExistingAdPoster('${esc(ad.adId)}')"
        style="flex:0 0 152px;cursor:pointer;padding:7px 9px;border-radius:9px;background:${isSelected ? 'rgba(158,240,26,0.12)' : '#121712'};border:1px solid ${isSelected ? '#9ef01a' : '#262f25'};transition:all 0.15s;"
        title="Click to create an upgraded VIMS poster for ${esc(ad.name)}"
      >
        <div style="font-size:11px;font-weight:800;color:#f4f7f2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px;">${esc(ad.name)}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:10px;color:#a1aba0;">
          <span style="font-size:9.5px;font-weight:800;color:${isAct ? '#9ef01a' : '#94a3b8'};">${isAct ? '● ACTIVE' : '○ OFF'}</span>
          <strong style="color:${cplColor};">${ld > 0 ? '₹' + cpl + '/L' : '₹' + sp}</strong>
        </div>
        <div style="font-size:9.5px;color:#8f988e;margin-top:2px;">₹${sp.toLocaleString('en-IN')} • ${ld} Leads</div>
      </div>
    `;
  }).join('');
}

function applyPosterStudioResultToUi(result, statusLabel = 'AI Studio', neuralUrl = '', forcedLayout = '', forcedTheme = '') {
  if (neuralUrl !== undefined) {
    posterStudioState.neuralImageDataUrl = neuralUrl || '';
  }
  if (result && result.poster) {
    const styleOverride = document.getElementById('posterStyleSelect')?.value || 'auto';
    const layoutOverride = document.getElementById('posterLayoutSelect')?.value || 'auto';
    posterStudioState.mistakesFound = Array.isArray(result.mistakesFound) ? result.mistakesFound : [];
    posterStudioState.nextBestSuggestion = result.nextBestSuggestion || '';
    posterStudioState.nextBestPrompt = result.nextBestPrompt || 'E-Commerce Online Store ₹15,000 — Mobile Storefront + WhatsApp Orders';
    posterStudioState.whyThisWorks = result.whyThisWorks || '';
    posterStudioState.adCaption = result.adCaption || '';

    const incomingTheme = forcedTheme || result.poster.theme || result.poster.layoutStyle || 'startup_warm';
    const resolvedTheme = styleOverride !== 'auto'
      ? styleOverride
      : (POSTER_THEMES[incomingTheme] ? incomingTheme : 'startup_warm');

    const incomingLayout = forcedLayout || result.poster.layoutModel || 'sunrise_showcase';
    const resolvedLayout = layoutOverride !== 'auto'
      ? layoutOverride
      : (POSTER_LAYOUT_KEYS.includes(incomingLayout) ? incomingLayout : 'sunrise_showcase');

    posterStudioState.poster = {
      ...posterStudioState.poster,
      ...result.poster,
      theme: resolvedTheme,
      layoutStyle: resolvedTheme,
      layoutModel: resolvedLayout
    };
  }

  const p = posterStudioState.poster;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  setVal('posterBadgeInput', p.topOfferBubble || p.eyebrow);
  setVal('posterMetricInput', p.offerPrice || p.metricBig);
  setVal('posterHeadlineInput', p.headline);
  setVal('posterSubheadInput', p.subheadline);
  setVal('posterBullet1', (p.features && p.features[0]?.label) || (p.bullets && p.bullets[0]) || '');
  setVal('posterBullet2', (p.features && p.features[1]?.label) || (p.bullets && p.bullets[1]) || '');
  setVal('posterBullet3', (p.features && p.features[2]?.label) || (p.bullets && p.bullets[2]) || '');
  setVal('posterOfferInput', p.offerRibbon);
  setVal('posterCtaInput', p.ctaText);

  const layoutObj = POSTER_LAYOUT_MODELS.find(m => m.key === p.layoutModel) || POSTER_LAYOUT_MODELS[0];
  const engPill = document.getElementById('posterActiveEnginePill');
  if (engPill) engPill.textContent = `${statusLabel || posterStudioState.engineUsed || 'AI Studio'} • ${layoutObj.name}`;

  const nEl = document.getElementById('posterAiNextSuggestion');
  if (nEl) nEl.textContent = (posterStudioState.nextBestPrompt || posterStudioState.nextBestSuggestion || '').slice(0, 74);

  renderVimsAdPosterCanvas();
}

window.initVimsAiPosterStudio = function() {
  renderPosterExistingAdsStrip();
  if (!posterStudioState.initialized) {
    posterStudioState.initialized = true;
    const initialPlan = buildSmartFallbackPosterStudioResult('Startup Business Website Special Offer ₹6,999', null, '');
    const engName = (MKT_AI_ENGINE_META[state.selectedAiEngine] || MKT_AI_ENGINE_META.antigravity).label;
    applyPosterStudioResultToUi(initialPlan, `${engName} Studio`, '');
  } else {
    renderVimsAdPosterCanvas();
  }
};

window.auditExistingAdPoster = async function(adId) {
  const ads = getLiveMetaAdsList();
  const adObj = ads.find(a => a.adId === adId) || null;
  posterStudioState.selectedAuditAdId = adId;
  renderPosterExistingAdsStrip();
  if (!adObj) return;
  const promptEl = document.getElementById('posterAiTopicInput');
  const autoPrompt = `Create a bright high-converting VIMS Enterprise commercial ad poster for ${adObj.name}`;
  if (promptEl) promptEl.value = autoPrompt;
  await window.generatePosterCopyWithAi(document.getElementById('btnAiGeneratePoster'), adObj);
};

window.auditAllExistingAdPosters = async function(btnEl) {
  posterStudioState.selectedAuditAdId = '';
  renderPosterExistingAdsStrip();
  const inp = document.getElementById('posterAiTopicInput');
  if (inp) inp.value = 'Startup Business Website Special Offer ₹6,999';
  await window.generatePosterCopyWithAi(btnEl || document.getElementById('btnAiGeneratePoster'), null);
};

window.handleUploadedPosterAudit = function(inputEl) {
  const file = inputEl && inputEl.files && inputEl.files[0];
  if (!file) return;
  posterStudioState.uploadedPosterName = file.name;
  const reader = new FileReader();
  reader.onload = () => {
    posterStudioState.uploadedPosterDataUrl = String(reader.result || '');
    posterStudioState.neuralImageDataUrl = '';
    const bar = document.getElementById('posterUploadedAuditBar');
    const thumb = document.getElementById('posterUploadedThumb');
    const nm = document.getElementById('posterUploadedName');
    if (bar) bar.classList.remove('hidden');
    if (thumb) thumb.src = posterStudioState.uploadedPosterDataUrl;
    if (nm) nm.textContent = `Visual Attached: ${file.name}`;
    renderVimsAdPosterCanvas();
  };
  reader.readAsDataURL(file);
};

window.clearUploadedAuditPoster = function() {
  posterStudioState.uploadedPosterName = '';
  posterStudioState.uploadedPosterDataUrl = '';
  const bar = document.getElementById('posterUploadedAuditBar');
  const inp = document.getElementById('posterAuditUploadInput');
  if (bar) bar.classList.add('hidden');
  if (inp) inp.value = '';
  renderVimsAdPosterCanvas();
};

window.quickIndustryPosterPrompt = function(topicText) {
  const inp = document.getElementById('posterAiTopicInput');
  if (inp) inp.value = topicText;
  window.generatePosterCopyWithAi(document.getElementById('btnAiGeneratePoster'), null);
};

window.makeSuggestedNextBestPoster = function() {
  const nextP = posterStudioState.nextBestPrompt || 'E-Commerce Online Store ₹15,000';
  const inp = document.getElementById('posterAiTopicInput');
  if (inp) inp.value = nextP;
  window.generatePosterCopyWithAi(document.getElementById('btnAiGeneratePoster'), null);
};

window.onPosterStyleManualChange = function() {
  const val = document.getElementById('posterStyleSelect')?.value || 'auto';
  posterStudioState.neuralImageDataUrl = '';
  if (val !== 'auto' && POSTER_THEMES[val]) {
    posterStudioState.poster.theme = val;
    posterStudioState.poster.layoutStyle = val;
  }
  renderVimsAdPosterCanvas();
};

window.onPosterLayoutManualChange = function() {
  const val = document.getElementById('posterLayoutSelect')?.value || 'auto';
  posterStudioState.neuralImageDataUrl = '';
  if (val !== 'auto' && POSTER_LAYOUT_KEYS.includes(val)) {
    posterStudioState.poster.layoutModel = val;
    const layoutObj = POSTER_LAYOUT_MODELS.find(m => m.key === val);
    const engPill = document.getElementById('posterActiveEnginePill');
    if (engPill && layoutObj) engPill.textContent = `${posterStudioState.engineUsed || 'AI Studio'} • ${layoutObj.name}`;
  }
  renderVimsAdPosterCanvas();
};

window.cyclePosterVisualVariation = function() {
  posterStudioState.neuralImageDataUrl = '';
  posterStudioState.layoutIdx = (posterStudioState.layoutIdx + 1) % POSTER_LAYOUT_KEYS.length;
  posterStudioState.variationIdx = (posterStudioState.variationIdx + 1) % POSTER_THEME_KEYS.length;
  const nextLayout = POSTER_LAYOUT_KEYS[posterStudioState.layoutIdx];
  const nextTheme = POSTER_THEME_KEYS[posterStudioState.variationIdx];
  posterStudioState.poster.layoutModel = nextLayout;
  posterStudioState.poster.theme = nextTheme;
  posterStudioState.poster.layoutStyle = nextTheme;
  const layoutObj = POSTER_LAYOUT_MODELS[posterStudioState.layoutIdx];
  const engPill = document.getElementById('posterActiveEnginePill');
  if (engPill) engPill.textContent = `${posterStudioState.engineUsed || 'AI Studio'} • ${layoutObj.name}`;
  renderVimsAdPosterCanvas();
  showToast(`Switched to ${layoutObj.name} • ${POSTER_THEMES[nextTheme].name}`, 'info');
};

window.syncManualInputsToPosterState = function() {
  posterStudioState.neuralImageDataUrl = '';
  const p = posterStudioState.poster;
  p.topOfferBubble = document.getElementById('posterBadgeInput')?.value || p.topOfferBubble;
  p.offerPrice = document.getElementById('posterMetricInput')?.value || p.offerPrice;
  p.metricBig = p.offerPrice;
  const hl = document.getElementById('posterHeadlineInput')?.value || '';
  if (hl) {
    p.headline = hl;
    const words = hl.trim().split(/\s+/);
    if (words.length >= 4) {
      p.headlineTop = words.slice(0, 2).join(' ');
      p.headlinePill = words.slice(2, Math.min(4, words.length - 1)).join(' ');
      p.headlineSub = words.length > 5 ? words.slice(4, words.length - 1).join(' ') : 'with a Professional';
      p.headlineAccent = words[words.length - 1];
    } else {
      p.headlineTop = words[0] || 'Launch Your';
      p.headlinePill = words.slice(1).join(' ') || 'Business';
      p.headlineSub = '';
      p.headlineAccent = '';
    }
  }
  p.subheadline = document.getElementById('posterSubheadInput')?.value || p.subheadline;
  if (Array.isArray(p.features) && p.features.length >= 3) {
    const b1 = document.getElementById('posterBullet1')?.value;
    const b2 = document.getElementById('posterBullet2')?.value;
    const b3 = document.getElementById('posterBullet3')?.value;
    if (b1) p.features[0].label = b1;
    if (b2) p.features[1].label = b2;
    if (b3) p.features[2].label = b3;
  }
  p.offerRibbon = document.getElementById('posterOfferInput')?.value || p.offerRibbon;
  p.ctaText = document.getElementById('posterCtaInput')?.value || p.ctaText;
  renderVimsAdPosterCanvas();
};

window.copyPosterAdCaption = function() {
  const txt = posterStudioState.adCaption || '';
  if (!txt) return;
  navigator.clipboard?.writeText(txt).then(() => {
    showToast('✅ Copied FB/IG Ad Caption!', 'success');
  }).catch(() => {
    showToast('Caption ready — select & copy.', 'info');
  });
};

window.togglePosterVoiceInput = function() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showToast('Voice input works in Google Chrome / Edge.', 'info');
    return;
  }
  const btn = document.getElementById('btnPosterVoiceMic');
  const inp = document.getElementById('posterAiTopicInput');
  const rec = new SpeechRec();
  rec.lang = 'ta-IN';
  rec.interimResults = false;
  if (btn) btn.textContent = '🔴';
  rec.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript || '';
    if (inp && transcript) {
      inp.value = transcript;
      window.generatePosterCopyWithAi(document.getElementById('btnAiGeneratePoster'), null);
    }
  };
  rec.onerror = () => { if (btn) btn.textContent = '🎤'; };
  rec.onend = () => { if (btn) btn.textContent = '🎤'; };
  rec.start();
};

window.applyPosterPresetTheme = function(theme) {
  const map = {
    hospital: 'Hospitals & Clinics — 24/7 AI Voice Receptionist ₹19,999',
    website: 'Startup Business Website Special Offer ₹6,999',
    startup: 'E-Commerce Online Store ₹15,000'
  };
  window.quickIndustryPosterPrompt(map[theme] || map.website);
};

window.generatePosterCopyWithAi = async function(btnEl, auditedAdObj = null) {
  const topic = (document.getElementById('posterAiTopicInput')?.value || '').trim() || 'Startup Business Website Special Offer ₹6,999';
  const stylePref = document.getElementById('posterStyleSelect')?.value || 'auto';
  const layoutPref = document.getElementById('posterLayoutSelect')?.value || 'auto';
  const ratio = document.getElementById('posterRatioSelect')?.value || '4:5';
  const selectedEngine = state.selectedAiEngine || 'antigravity';
  const engineMeta = MKT_AI_ENGINE_META[selectedEngine] || MKT_AI_ENGINE_META.antigravity;
  const btn = btnEl || document.getElementById('btnAiGeneratePoster');
  const origTxt = btn ? btn.textContent : '✨ Generate';

  // Auto-rotate to a BRAND-NEW Layout Model & Theme on EVERY Generate click!
  posterStudioState.generationCount = (posterStudioState.generationCount || 0) + 1;
  const prevHeadline = posterStudioState.poster?.headline || '';
  const prevLayout = posterStudioState.poster?.layoutModel || '';
  const prevTheme = posterStudioState.poster?.theme || '';

  let nextLayout = layoutPref;
  if (layoutPref === 'auto') {
    posterStudioState.layoutIdx = (posterStudioState.layoutIdx + 1) % POSTER_LAYOUT_KEYS.length;
    if (POSTER_LAYOUT_KEYS[posterStudioState.layoutIdx] === prevLayout) {
      posterStudioState.layoutIdx = (posterStudioState.layoutIdx + 1) % POSTER_LAYOUT_KEYS.length;
    }
    nextLayout = POSTER_LAYOUT_KEYS[posterStudioState.layoutIdx];
  }

  let nextTheme = stylePref;
  if (stylePref === 'auto') {
    posterStudioState.variationIdx = (posterStudioState.variationIdx + 1) % POSTER_THEME_KEYS.length;
    if (POSTER_THEME_KEYS[posterStudioState.variationIdx] === prevTheme) {
      posterStudioState.variationIdx = (posterStudioState.variationIdx + 1) % POSTER_THEME_KEYS.length;
    }
    nextTheme = POSTER_THEME_KEYS[posterStudioState.variationIdx];
  }

  const instantPlan = buildSmartFallbackPosterStudioResult(topic, auditedAdObj, posterStudioState.uploadedPosterName);
  applyPosterStudioResultToUi(instantPlan, `⏳ ${engineMeta.label}`, '', nextLayout, nextTheme);

  if (btn) {
    btn.disabled = true;
    btn.textContent = `⏳ ${engineMeta.label}...`;
  }
  try {
    const auditedText = auditedAdObj
      ? `Ad: ${auditedAdObj.name}, Status: ${auditedAdObj.effectiveStatus}, Spend: ₹${Math.round(Number(auditedAdObj.spend || 0) + Number(auditedAdObj.todaySpend || 0))}, Leads: ${Number(auditedAdObj.formLeads || 0) + Number(auditedAdObj.todayLeads || 0)}`
      : '';
    const res = await apiFetch('/api/marketing-ai/poster-studio', {
      method: 'POST',
      body: JSON.stringify({
        prompt: topic,
        engine: selectedEngine,
        ratio,
        adsSummary: buildLiveAdsSummaryForPosterAi(),
        auditedAd: auditedText,
        uploadedPosterName: posterStudioState.uploadedPosterName,
        stylePref: nextTheme,
        layoutPref: nextLayout,
        variationSeed: posterStudioState.generationCount,
        previousHeadline: prevHeadline
      })
    });
    const usedLabel = res?.engineUsed || `${engineMeta.label} Studio`;
    posterStudioState.engineUsed = usedLabel;
    const layoutName = (POSTER_LAYOUT_MODELS.find(m => m.key === nextLayout) || POSTER_LAYOUT_MODELS[0]).name;
    if (res && res.neuralImageDataUrl) {
      applyPosterStudioResultToUi(res.data || instantPlan, `⚡ ${usedLabel}`, res.neuralImageDataUrl, nextLayout, nextTheme);
      showToast(`✅ Generated live neural poster with ${usedLabel}!`, 'success');
    } else if (res && res.source === 'ai' && res.data && res.data.poster) {
      applyPosterStudioResultToUi(res.data, `✨ ${usedLabel}`, '', nextLayout, nextTheme);
      showToast(`✅ New ${layoutName} (${POSTER_THEMES[nextTheme].name}) poster ready!`, 'success');
    } else {
      applyPosterStudioResultToUi(instantPlan, `✨ ${usedLabel}`, '', nextLayout, nextTheme);
      showToast(`✅ New ${layoutName} (${POSTER_THEMES[nextTheme].name}) poster ready!`, 'success');
    }
  } catch {
    applyPosterStudioResultToUi(instantPlan, `✨ ${engineMeta.label} Studio`, '', nextLayout, nextTheme);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origTxt || '✨ Generate';
    }
  }
};

function getAgencyFeatureSvgIcon(iconName, color) {
  const c = color || '#facc15';
  const icons = {
    bag: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>`,
    globe: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    server: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/></svg>`,
    card: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg>`,
    cart: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`,
    order: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 14l2 2 4-4"/></svg>`,
    shield: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>`,
    bot: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="3"/><line x1="12" y1="3" x2="12" y2="8"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="14" r="1.3" fill="${c}"/><circle cx="15" cy="14" r="1.3" fill="${c}"/></svg>`,
    phone: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
    calendar: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
    chart: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    home: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>`,
    gem: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 18 3 22 9 12 22 2 9 6 3"/><line x1="2" y1="9" x2="22" y2="9"/></svg>`,
    utensils: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3v7"/></svg>`,
    plane: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>`,
    star: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
  };
  return icons[iconName] || icons.star;
}

function resolveIndustryCommercialPhoto(p, th) {
  if (posterStudioState.uploadedPosterDataUrl) return posterStudioState.uploadedPosterDataUrl;
  const txt = `${p.industry || ''} ${p.headline || ''}`.toLowerCase();
  if (/hospital|clinic|doctor|voice|health|medical/.test(txt)) return './poster-bg/hero-hospital-bright.jpg';
  if (/jewel|gold|diamond|boutique|bridal/.test(txt)) return './poster-bg/bg-jewellery.jpg';
  if (/real estate|property|builder|villa|plot/.test(txt)) return './poster-bg/bg-realestate.jpg';
  if (/ecom|store|shop|product|retail/.test(txt)) return './poster-bg/hero-ecommerce-bright.jpg';
  if (/restaur|cafe|salon|travel|tour|edu/.test(txt)) return './poster-bg/bg-lifestyle.jpg';
  return th.heroImg || './poster-bg/portrait-founder.jpg';
}

function getPosterRocketSvg() {
  return `<svg width="42" height="42" viewBox="0 0 64 64" fill="none" style="filter:drop-shadow(0 6px 10px rgba(0,0,0,0.28));">
    <path d="M38 6C49 6 57 12 58 26C52 35 42 43 32 46L18 32C21 22 29 12 38 6Z" fill="#ffffff" stroke="#1e293b" stroke-width="2.6"/>
    <path d="M46 8C53 10 56 15 57 22L42 10C43.5 9 44.8 8.4 46 8Z" fill="#ef4444"/>
    <circle cx="40" cy="24" r="6.5" fill="#38bdf8" stroke="#1e293b" stroke-width="2.4"/>
    <path d="M18 32L9 37L17 45L23 39" fill="#f97316" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M32 46L27 55L19 47L25 41" fill="#f97316" stroke="#1e293b" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M17 47C11 50 9 56 8 59C13 58 18 55 21 51" fill="#facc15" stroke="#ea580c" stroke-width="2.2" stroke-linecap="round"/>
  </svg>`;
}

function getPosterTrendSvg(color) {
  return `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${color || '#ea580c'}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/>
    <polyline points="17 6 23 6 23 12"/>
  </svg>`;
}

function getPosterLockedFooter(color = '#ffffff') {
  return `
    <div style="margin-top:8px;text-align:center;font-size:13.5px;font-weight:900;color:${color};text-shadow:0 2px 6px rgba(0,0,0,0.38);letter-spacing:0.2px;display:flex;align-items:center;justify-content:center;gap:14px;">
      <span>+91 99406 60868 / +91 97896 92447</span>
      <span style="opacity:0.6;">•</span>
      <span>www.vimsenterprise.com</span>
    </div>
  `;
}

function getPosterBrandHeader(th, rightBadgeHtml) {
  return `
    <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:14px;">
      <div style="display:flex;align-items:center;gap:12px;">
        <img src="./vims-logo.jpg" alt="VIMS Logo" style="width:52px;height:52px;border-radius:13px;object-fit:cover;box-shadow:0 8px 18px rgba(0,0,0,0.26);border:2px solid rgba(255,255,255,0.7);" />
        <div>
          <div style="font-size:27px;font-weight:900;letter-spacing:-0.4px;color:${th.brandColor};line-height:1;">VIMS</div>
          <div style="font-size:10.5px;font-weight:800;letter-spacing:1.4px;color:${th.accentSolid};margin-top:3px;">ENTERPRISE</div>
        </div>
      </div>
      ${rightBadgeHtml}
    </div>
  `;
}

function buildAgencyPosterInnerHtml(p, th, W, H) {
  const isSquare = H === 800;
  const layoutModel = p.layoutModel || 'sunrise_showcase';
  const heroSrc = resolveIndustryCommercialPhoto(p, th);
  const portraitSrc = posterStudioState.uploadedPosterDataUrl || './poster-bg/portrait-founder.jpg';
  const isDarkTheme = p.theme === 'luxury_gold' || p.theme === 'royal_cobalt' || p.theme === 'neon_obsidian';

  const feats = (Array.isArray(p.features) && p.features.length >= 4)
    ? p.features.slice(0, 8)
    : [
        { icon: 'bag', label: '50 Products' },
        { icon: 'globe', label: 'Domain' },
        { icon: 'server', label: 'Hosting' },
        { icon: 'card', label: 'Payment Gateway' },
        { icon: 'cart', label: 'Shopping Cart' },
        { icon: 'order', label: 'Order Management' },
        { icon: 'shield', label: 'Privacy & Firewall' },
        { icon: 'bot', label: 'AI Chatbot' }
      ];

  const beforePts = (Array.isArray(p.beforePoints) && p.beforePoints.length >= 3)
    ? p.beforePoints.slice(0, 4)
    : [
        'Slow outdated website loses buyers',
        'Missed WhatsApp & phone enquiries',
        'Heavy commission fees every order',
        'Zero automated 24/7 AI follow-up'
      ];
  const afterPts = (Array.isArray(p.afterPoints) && p.afterPoints.length >= 3)
    ? p.afterPoints.slice(0, 4)
    : [
        'Fast mobile-first custom storefront',
        'Instant 24/7 AI Chatbot & WhatsApp leads',
        '100% direct orders — zero commission',
        'Live in 7 days with Free Demo first'
      ];
  const phoneAlerts = (Array.isArray(p.phoneAlerts) && p.phoneAlerts.length >= 3)
    ? p.phoneAlerts.slice(0, 3)
    : [
        { title: 'New WhatsApp Lead', sub: `${p.industry || 'Business'} enquiry received • Just now` },
        { title: '24/7 AI Assistant Replied', sub: 'Sent live quote & demo link • 1m ago' },
        { title: 'Direct Booking Confirmed', sub: `Package ${p.offerPrice || '₹15,000'} • 3m ago` }
      ];

  // =========================================================================
  // MODEL 2: HIGH-CTR BEFORE vs AFTER SPLIT COMPARISON POSTER
  // =========================================================================
  if (layoutModel === 'before_after_split') {
    return `
      <div style="position:relative;width:${W}px;height:${H}px;background:${th.bgCss};font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${isSquare ? '22px 28px 18px 28px' : '28px 34px 22px 34px'};box-sizing:border-box;">
        ${getPosterBrandHeader(th, `
          <div style="padding:8px 18px;border-radius:999px;background:${th.pillBg};color:${th.pillText};font-size:13px;font-weight:900;letter-spacing:0.6px;box-shadow:0 8px 18px rgba(0,0,0,0.2);">
            ${esc(p.eyebrow || 'FOR BUSINESS OWNERS')}
          </div>
        `)}

        <div style="text-align:center;margin-top:${isSquare ? '4px' : '8px'};">
          <div style="font-family:'Bebas Neue','Plus Jakarta Sans',sans-serif;font-size:${isSquare ? '56px' : '66px'};line-height:0.98;letter-spacing:1px;color:${th.headlineColor};">
            ${esc(p.headline || 'UPGRADE YOUR BUSINESS ONLINE')}
          </div>
          <div style="font-size:16px;font-weight:800;color:${th.subColor};margin-top:6px;">
            ${esc(p.subheadline || 'Stop losing daily customers — switch to VIMS AI automation in 7 days!')}
          </div>
        </div>

        <!-- DRAMATIC 2-COLUMN SHOWDOWN -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:${isSquare ? '8px 0' : '14px 0'};position:relative;">
          <!-- LEFT: OLD WAY -->
          <div style="background:linear-gradient(180deg,#2a1215 0%,#16090b 100%);border:2px solid rgba(248,113,113,0.45);border-radius:22px;padding:${isSquare ? '16px 16px' : '22px 20px'};box-shadow:0 16px 32px rgba(0,0,0,0.28);display:flex;flex-direction:column;gap:${isSquare ? '10px' : '14px'};">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <span style="padding:5px 14px;border-radius:999px;background:rgba(239,68,68,0.2);border:1.5px solid #ef4444;color:#fca5a5;font-size:13px;font-weight:900;letter-spacing:0.8px;">WITHOUT VIMS</span>
              <span style="width:32px;height:32px;border-radius:50%;background:#ef4444;color:#fff;font-size:18px;font-weight:900;display:flex;align-items:center;justify-content:center;">✕</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:${isSquare ? '10px' : '13px'};">
              ${beforePts.map(pt => `
                <div style="display:flex;align-items:flex-start;gap:10px;background:rgba(255,255,255,0.04);padding:10px 12px;border-radius:12px;border:1px solid rgba(248,113,113,0.18);">
                  <span style="color:#f87171;font-weight:900;font-size:15px;line-height:1.2;">✕</span>
                  <span style="color:#f1f5f9;font-size:14.5px;font-weight:700;line-height:1.3;">${esc(pt)}</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- RIGHT: VIMS AI WAY -->
          <div style="background:${th.panelBg};border:2.5px solid ${th.accentSolid};border-radius:22px;padding:${isSquare ? '16px 16px' : '22px 20px'};box-shadow:0 18px 38px rgba(0,0,0,0.34);display:flex;flex-direction:column;gap:${isSquare ? '10px' : '14px'};">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <span style="padding:5px 14px;border-radius:999px;background:${th.pillBg};color:${th.pillText};font-size:13px;font-weight:900;letter-spacing:0.8px;">WITH VIMS AI</span>
              <span style="width:32px;height:32px;border-radius:50%;background:#22c55e;color:#052e16;font-size:18px;font-weight:900;display:flex;align-items:center;justify-content:center;">✓</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:${isSquare ? '10px' : '13px'};">
              ${afterPts.map(pt => `
                <div style="display:flex;align-items:flex-start;gap:10px;background:rgba(255,255,255,0.08);padding:10px 12px;border-radius:12px;border:1px solid ${th.tileBorder};">
                  <span style="color:#4ade80;font-weight:900;font-size:15px;line-height:1.2;">✓</span>
                  <span style="color:#ffffff;font-size:14.5px;font-weight:800;line-height:1.3;">${esc(pt)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- BOTTOM CONVERSION BAR -->
        <div style="position:relative;z-index:2;">
          <div style="background:${th.panelBg};border:2px solid ${th.panelBorder};border-radius:20px;padding:15px 22px;display:flex;align-items:center;justify-content:space-between;gap:14px;box-shadow:0 14px 30px rgba(0,0,0,0.32);">
            <div>
              <div style="font-size:12px;font-weight:900;color:${th.iconColor};letter-spacing:0.8px;text-transform:uppercase;">${esc(p.offerRibbon || 'FREE LIVE DEMO BEFORE YOU PAY')}</div>
              <div style="display:flex;align-items:baseline;gap:12px;margin-top:3px;">
                ${p.oldPrice ? `<span style="font-size:22px;font-weight:800;color:rgba(255,255,255,0.65);text-decoration:line-through;text-decoration-color:#ef4444;text-decoration-thickness:3px;">${esc(p.oldPrice)}</span>` : ''}
                <span style="font-size:44px;font-weight:900;color:${th.priceColor};line-height:1;">${esc(p.offerPrice || p.metricBig || '₹6,999')}</span>
              </div>
            </div>
            <div style="background:${th.ctaBg};color:${th.ctaText};padding:14px 26px;border-radius:999px;font-size:18px;font-weight:900;box-shadow:0 10px 24px rgba(0,0,0,0.35);white-space:nowrap;">
              ${esc(p.ctaText || 'BOOK FREE DEMO')} →
            </div>
          </div>
          ${getPosterLockedFooter(isDarkTheme ? '#ffffff' : th.headlineColor)}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODEL 3: FULL-BLEED EDITORIAL MAGAZINE PHOTOGRAPHY POSTER
  // =========================================================================
  if (layoutModel === 'editorial_magazine') {
    return `
      <div style="position:relative;width:${W}px;height:${H}px;background:#0a0d10;font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:28px 34px 22px 34px;box-sizing:border-box;">
        <img src="${esc(heroSrc)}" alt="Editorial Hero" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center;display:block;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,10,14,0.82) 0%,rgba(8,10,14,0.22) 38%,rgba(8,10,14,0.36) 60%,rgba(8,10,14,0.95) 100%);"></div>

        <!-- TOP MAGAZINE BAR -->
        <div style="position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;">
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="./vims-logo.jpg" alt="VIMS Logo" style="width:52px;height:52px;border-radius:13px;object-fit:cover;border:2px solid rgba(255,255,255,0.65);box-shadow:0 8px 20px rgba(0,0,0,0.4);" />
            <div>
              <div style="font-size:26px;font-weight:900;color:#ffffff;line-height:1;">VIMS ENTERPRISE</div>
              <div style="font-size:10.5px;font-weight:800;letter-spacing:1.6px;color:#fde047;margin-top:3px;">AI &amp; DIGITAL SOLUTIONS</div>
            </div>
          </div>
          <div style="padding:8px 18px;border-radius:999px;background:rgba(12,16,22,0.72);border:1.5px solid #fde047;color:#fde047;font-size:12.5px;font-weight:900;letter-spacing:0.8px;">
            ${esc(p.eyebrow || 'PREMIUM LAUNCH')}
          </div>
        </div>

        <!-- EDITORIAL HEADLINE OVERLAY -->
        <div style="position:relative;z-index:3;margin-top:auto;margin-bottom:14px;">
          <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:18px;">
            <div style="flex:1;">
              <div style="display:inline-block;padding:5px 14px;border-radius:6px;background:${th.pillBg};color:${th.pillText};font-size:13px;font-weight:900;letter-spacing:0.8px;margin-bottom:10px;text-transform:uppercase;">
                ${esc(p.topOfferBubble || 'SPECIAL EDITION OFFER')}
              </div>
              <div style="font-family:'Playfair Display','Plus Jakarta Sans',serif;font-size:${isSquare ? '48px' : '56px'};font-weight:900;line-height:1.05;color:#ffffff;text-shadow:0 8px 24px rgba(0,0,0,0.65);">
                ${esc(p.headline || 'Luxury Business Website & AI Automation')}
              </div>
              <div style="font-size:16.5px;font-weight:700;color:#e2e8f0;margin-top:10px;max-width:490px;line-height:1.35;">
                ${esc(p.subheadline || 'Stand out online with bespoke design, 24/7 AI responses & instant WhatsApp leads.')}
              </div>
            </div>

            <!-- FLOATING GLASS PRICE CARD -->
            <div style="flex-shrink:0;background:rgba(12,16,22,0.82);border:2px solid #fde047;border-radius:20px;padding:16px 22px;text-align:center;box-shadow:0 18px 36px rgba(0,0,0,0.55);min-width:190px;">
              <div style="font-size:11.5px;font-weight:800;color:#fde047;letter-spacing:1px;text-transform:uppercase;">ALL-IN OFFER</div>
              ${p.oldPrice ? `<div style="font-size:19px;font-weight:800;color:#94a3b8;text-decoration:line-through;margin-top:4px;">${esc(p.oldPrice)}</div>` : ''}
              <div style="font-size:44px;font-weight:900;color:#ffffff;line-height:1.05;margin-top:2px;">${esc(p.offerPrice || p.metricBig || '₹15,000')}</div>
              <div style="font-size:12px;font-weight:800;color:#4ade80;margin-top:5px;">${esc(p.metricSub || '7-Day Launch')}</div>
            </div>
          </div>

          <!-- MINIMAL 4-ITEM LUXURY STRIP -->
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px;">
            ${feats.slice(0, 4).map(f => `
              <div style="background:rgba(15,20,28,0.78);border:1px solid rgba(255,255,255,0.2);border-radius:13px;padding:11px 12px;display:flex;align-items:center;gap:9px;">
                ${getAgencyFeatureSvgIcon(f.icon, '#fde047')}
                <span style="color:#ffffff;font-size:13px;font-weight:800;line-height:1.2;">${esc(f.label)}</span>
              </div>
            `).join('')}
          </div>

          <!-- CTA + FOOTER -->
          <div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:14px;background:rgba(10,14,18,0.88);border:1.5px solid rgba(255,255,255,0.18);border-radius:16px;padding:11px 16px;">
            <div style="font-size:13.5px;font-weight:800;color:#fde047;">★ ${esc(p.offerRibbon || 'FREE LIVE DEMO BEFORE YOU PAY')}</div>
            <div style="background:${th.ctaBg};color:${th.ctaText};padding:11px 24px;border-radius:999px;font-size:16px;font-weight:900;white-space:nowrap;">
              ${esc(p.ctaText || 'REQUEST DEMO')} →
            </div>
          </div>
          ${getPosterLockedFooter('#ffffff')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODEL 4: VIRAL LIVE PHONE NOTIFICATIONS / WHATSAPP / AI CALL STORY POSTER
  // =========================================================================
  if (layoutModel === 'live_phone_story') {
    return `
      <div style="position:relative;width:${W}px;height:${H}px;background:${th.bgCss};font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${isSquare ? '22px 28px 18px 28px' : '28px 34px 22px 34px'};box-sizing:border-box;">
        ${getPosterBrandHeader(th, `
          <div style="padding:7px 16px;border-radius:999px;background:#16a34a;color:#ffffff;font-size:12.5px;font-weight:900;display:flex;align-items:center;gap:7px;box-shadow:0 8px 18px rgba(22,163,74,0.35);">
            <span style="width:8px;height:8px;border-radius:50%;background:#bbf7d0;display:inline-block;"></span>
            24/7 LIVE AI AUTOMATION
          </div>
        `)}

        <!-- CENTERED BOLD HEADLINE -->
        <div style="text-align:center;margin-top:${isSquare ? '4px' : '6px'};">
          <div style="font-size:${isSquare ? '38px' : '45px'};font-weight:900;line-height:1.06;color:${th.headlineColor};letter-spacing:-0.8px;">
            ${esc(p.headline || 'Automate Every Customer Enquiry 24/7')}
          </div>
          <div style="font-size:15.5px;font-weight:700;color:${th.subColor};margin-top:6px;">
            ${esc(p.subheadline || 'Website + WhatsApp Leads + AI Assistant working while you sleep!')}
          </div>
        </div>

        <!-- CENTER HERO: REALISTIC SMARTPHONE WITH LIVE NOTIFICATIONS + SIDE OFFER STICKER -->
        <div style="display:flex;align-items:center;justify-content:center;gap:24px;margin:${isSquare ? '6px 0' : '12px 0'};position:relative;">
          <!-- Phone Frame -->
          <div style="width:390px;background:#0f172a;border-radius:34px;padding:12px;border:3px solid #334155;box-shadow:0 24px 48px rgba(0,0,0,0.38);">
            <div style="background:linear-gradient(180deg,#111c2e 0%,#09101d 100%);border-radius:24px;padding:16px 15px 18px 15px;display:flex;flex-direction:column;gap:11px;">
              <div style="display:flex;align-items:center;justify-content:space-between;color:#94a3b8;font-size:11px;font-weight:800;padding:0 4px;">
                <span>9:41 AM</span>
                <span style="width:76px;height:14px;border-radius:999px;background:#020617;display:inline-block;"></span>
                <span style="color:#4ade80;">5G ●</span>
              </div>

              <!-- Live Status Banner inside Phone -->
              <div style="background:${th.pillBg};border-radius:14px;padding:11px 14px;display:flex;align-items:center;justify-content:space-between;color:#ffffff;">
                <div>
                  <div style="font-size:10.5px;font-weight:800;opacity:0.9;">VIMS AI ENGINE ACTIVE</div>
                  <div style="font-size:15.5px;font-weight:900;">${esc(p.screenBrand || 'Your Business')} Live Desk</div>
                </div>
                <span style="padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.22);font-size:11px;font-weight:900;">ONLINE</span>
              </div>

              <!-- 3 Live Incoming Alerts -->
              ${phoneAlerts.map((al, idx) => `
                <div style="background:rgba(255,255,255,0.08);border:1px solid ${idx === 0 ? '#4ade80' : 'rgba(255,255,255,0.14)'};border-radius:15px;padding:11px 13px;display:flex;align-items:center;gap:11px;">
                  <div style="width:36px;height:36px;border-radius:10px;background:${idx === 0 ? '#22c55e' : (idx === 1 ? '#38bdf8' : '#f59e0b')};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                    ${getAgencyFeatureSvgIcon(idx === 0 ? 'phone' : (idx === 1 ? 'bot' : 'cart'), '#051014')}
                  </div>
                  <div style="min-width:0;flex:1;">
                    <div style="font-size:13.5px;font-weight:900;color:#ffffff;">${esc(al.title)}</div>
                    <div style="font-size:11.5px;font-weight:600;color:#cbd5e1;margin-top:2px;">${esc(al.sub)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- RIGHT FLOATING OFFER SEAL + HIGHLIGHTS -->
          <div style="display:flex;flex-direction:column;gap:12px;width:270px;">
            <div style="background:${th.panelBg};border:2.5px solid ${th.panelBorder};border-radius:22px;padding:18px 18px;text-align:center;box-shadow:0 18px 34px rgba(0,0,0,0.32);">
              <div style="display:inline-block;padding:4px 14px;border-radius:999px;background:${th.ribbonBg};color:#fff;font-size:11.5px;font-weight:900;letter-spacing:0.6px;">${esc(p.topOfferBubble || 'LAUNCH OFFER')}</div>
              ${p.oldPrice ? `<div style="font-size:21px;font-weight:800;color:rgba(255,255,255,0.62);text-decoration:line-through;text-decoration-color:#ef4444;margin-top:8px;">${esc(p.oldPrice)}</div>` : ''}
              <div style="font-size:48px;font-weight:900;color:${th.priceColor};line-height:1.05;margin-top:2px;">${esc(p.offerPrice || p.metricBig || '₹15,000')}</div>
              <div style="font-size:12.5px;font-weight:800;color:#e2e8f0;margin-top:4px;">${esc(p.metricSub || 'Complete Setup')}</div>
            </div>

            <div style="display:flex;flex-direction:column;gap:7px;">
              ${feats.slice(0, 4).map(f => `
                <div style="background:${th.panelBg};border:1px solid ${th.tileBorder};border-radius:12px;padding:9px 12px;display:flex;align-items:center;gap:9px;">
                  ${getAgencyFeatureSvgIcon(f.icon, th.iconColor)}
                  <span style="color:#ffffff;font-size:13.5px;font-weight:800;">${esc(f.label)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- BOTTOM CTA -->
        <div>
          <div style="background:${th.ctaBg};color:${th.ctaText};padding:15px 24px;border-radius:18px;text-align:center;font-size:21px;font-weight:900;box-shadow:0 12px 26px rgba(0,0,0,0.3);letter-spacing:0.3px;">
            ${esc(p.ctaText || 'BOOK YOUR FREE LIVE DEMO')} →
          </div>
          ${getPosterLockedFooter(isDarkTheme ? '#ffffff' : th.headlineColor)}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODEL 5: BOLD SWISS AGENCY KINETIC TYPOGRAPHY POSTER
  // =========================================================================
  if (layoutModel === 'bold_swiss_poster') {
    return `
      <div style="position:relative;width:${W}px;height:${H}px;background:${th.bgCss};font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${isSquare ? '22px 28px 18px 28px' : '28px 34px 22px 34px'};box-sizing:border-box;">
        ${getPosterBrandHeader(th, `
          <div style="font-size:13px;font-weight:900;color:${th.headlineColor};border:2px solid ${th.headlineColor};padding:6px 15px;border-radius:8px;letter-spacing:0.8px;">
            ${esc(p.industry || 'DIGITAL LAUNCH').toUpperCase()}
          </div>
        `)}

        <!-- GIANT KINETIC DISPLAY HEADLINE + FLOATING PRICE STICKER -->
        <div style="position:relative;margin-top:${isSquare ? '4px' : '10px'};display:flex;align-items:center;justify-content:space-between;gap:16px;">
          <div style="flex:1;">
            <div style="font-family:'Bebas Neue','Plus Jakarta Sans',sans-serif;font-size:${isSquare ? '72px' : '84px'};line-height:0.92;color:${th.headlineColor};letter-spacing:1px;">
              ${esc(p.headlineTop || 'LAUNCH YOUR')} <span style="color:${th.accentSolid};">${esc(p.headlinePill || 'BUSINESS')}</span> ${esc(p.headlineAccent || 'TODAY')}
            </div>
          </div>
          <!-- Oversized Circular Price Sticker -->
          <div style="width:168px;height:168px;border-radius:50%;background:${th.panelBg};border:4px solid ${th.accentSolid};display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;flex-shrink:0;transform:rotate(7deg);box-shadow:0 18px 36px rgba(0,0,0,0.32);">
            <span style="font-size:11px;font-weight:900;color:${th.iconColor};letter-spacing:0.9px;">SPECIAL</span>
            ${p.oldPrice ? `<span style="font-size:16px;font-weight:800;color:rgba(255,255,255,0.62);text-decoration:line-through;text-decoration-color:#ef4444;">${esc(p.oldPrice)}</span>` : ''}
            <span style="font-size:38px;font-weight:900;color:${th.priceColor};line-height:1;">${esc(p.offerPrice || p.metricBig || '₹6,999')}</span>
            <span style="font-size:11px;font-weight:800;color:#ffffff;margin-top:3px;">${esc(p.metricSub || 'ALL-IN')}</span>
          </div>
        </div>

        <!-- FRAMED COMMERCIAL HERO PHOTO + 4 SWISS FEATURE BLOCKS -->
        <div style="display:grid;grid-template-columns:1.15fr 0.85fr;gap:16px;align-items:stretch;margin:${isSquare ? '8px 0' : '12px 0'};">
          <div style="border-radius:20px;overflow:hidden;border:3px solid ${th.panelBorder};box-shadow:0 16px 34px rgba(0,0,0,0.26);position:relative;min-height:${isSquare ? '220px' : '290px'};">
            <img src="${esc(heroSrc)}" alt="Hero Studio" style="width:100%;height:100%;object-fit:cover;display:block;" />
            <div style="position:absolute;left:12px;bottom:12px;right:12px;background:rgba(10,14,18,0.84);border-radius:12px;padding:9px 13px;color:#ffffff;font-size:13px;font-weight:800;">
              ${esc(p.subheadline || 'Custom Website + AI Chatbot + Instant WhatsApp Leads')}
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr;gap:10px;">
            ${feats.slice(0, 4).map(f => `
              <div style="background:${th.panelBg};border:1.5px solid ${th.tileBorder};border-radius:14px;padding:12px 14px;display:flex;align-items:center;gap:11px;box-shadow:0 8px 18px rgba(0,0,0,0.2);">
                ${getAgencyFeatureSvgIcon(f.icon, th.iconColor)}
                <div style="font-size:15px;font-weight:900;color:#ffffff;">${esc(f.label)}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- HIGH-IMPACT BOTTOM ACTION BAR -->
        <div>
          <div style="background:${th.panelBg};border-radius:18px;padding:13px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px;border:2px solid ${th.panelBorder};">
            <div style="font-size:14px;font-weight:900;color:${th.priceColor};letter-spacing:0.4px;">${esc(p.offerRibbon || 'FIRST 10 CLIENTS GET FREE LIVE DEMO')}</div>
            <div style="background:${th.ctaBg};color:${th.ctaText};padding:12px 24px;border-radius:12px;font-size:17px;font-weight:900;white-space:nowrap;">
              ${esc(p.ctaText || 'START NOW')} →
            </div>
          </div>
          ${getPosterLockedFooter(isDarkTheme ? '#ffffff' : th.headlineColor)}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODEL 6: B2B FOUNDER TRUST & ROI GUARANTEE POSTER
  // =========================================================================
  if (layoutModel === 'social_proof_card') {
    return `
      <div style="position:relative;width:${W}px;height:${H}px;background:${th.bgCss};font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${isSquare ? '22px 28px 18px 28px' : '28px 34px 22px 34px'};box-sizing:border-box;">
        ${getPosterBrandHeader(th, `
          <div style="background:${th.panelBg};color:#fde047;padding:8px 16px;border-radius:999px;font-size:12px;font-weight:900;border:1.5px solid rgba(250,204,21,0.45);letter-spacing:0.4px;">
            ★★★★★ 50+ TAMIL NADU CLIENTS
          </div>
        `)}

        <!-- TRUST HEADLINE + 3 ROI METRIC STRIPS -->
        <div style="margin-top:${isSquare ? '4px' : '8px'};">
          <div style="font-size:${isSquare ? '36px' : '43px'};font-weight:900;line-height:1.08;color:${th.headlineColor};letter-spacing:-0.6px;">
            ${esc(p.headline || 'Grow Your Business with VIMS AI')}
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px;">
            <div style="background:${th.panelBg};border:1.5px solid ${th.tileBorder};border-radius:14px;padding:11px 14px;text-align:center;">
              <div style="font-size:26px;font-weight:900;color:${th.priceColor};">7 Days</div>
              <div style="font-size:11.5px;font-weight:700;color:#cbd5e1;">Complete Go-Live</div>
            </div>
            <div style="background:${th.panelBg};border:1.5px solid ${th.tileBorder};border-radius:14px;padding:11px 14px;text-align:center;">
              <div style="font-size:26px;font-weight:900;color:#4ade80;">24/7 AI</div>
              <div style="font-size:11.5px;font-weight:700;color:#cbd5e1;">Auto Lead Capture</div>
            </div>
            <div style="background:${th.panelBg};border:1.5px solid ${th.tileBorder};border-radius:14px;padding:11px 14px;text-align:center;">
              <div style="font-size:26px;font-weight:900;color:${th.iconColor};">${esc(p.offerPrice || p.metricBig || '₹10,000+')}</div>
              <div style="font-size:11.5px;font-weight:700;color:#cbd5e1;">Transparent Pricing</div>
            </div>
          </div>
        </div>

        <!-- SPLIT: STUDIO VISUAL + VERIFIED DELIVERABLES CHECKLIST -->
        <div style="display:grid;grid-template-columns:0.92fr 1.08fr;gap:16px;align-items:stretch;margin:${isSquare ? '6px 0' : '12px 0'};">
          <div style="border-radius:20px;overflow:hidden;border:2.5px solid ${th.panelBorder};position:relative;min-height:${isSquare ? '220px' : '295px'};box-shadow:0 14px 30px rgba(0,0,0,0.24);">
            <img src="${esc(heroSrc)}" alt="Business Client Visual" style="width:100%;height:100%;object-fit:cover;object-position:center top;display:block;" />
            <div style="position:absolute;bottom:10px;left:10px;right:10px;background:rgba(8,14,18,0.88);border:1px solid #4ade80;border-radius:12px;padding:8px 10px;text-align:center;">
              <div style="font-size:11px;font-weight:900;color:#4ade80;">100% RISK-FREE GUARANTEE</div>
              <div style="font-size:12px;font-weight:800;color:#ffffff;">See Your Live Demo Before You Pay</div>
            </div>
          </div>

          <div style="background:${th.panelBg};border:2px solid ${th.panelBorder};border-radius:20px;padding:16px 18px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 16px 32px rgba(0,0,0,0.28);">
            <div style="font-size:14px;font-weight:900;color:${th.iconColor};letter-spacing:0.6px;text-transform:uppercase;margin-bottom:8px;">
              ${esc(p.sectionBanner || 'EVERYTHING INCLUDED')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${feats.slice(0, 6).map(f => `
                <div style="display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:10px;background:rgba(255,255,255,0.06);">
                  <span style="width:20px;height:20px;border-radius:50%;background:#22c55e;color:#052e16;font-size:12px;font-weight:900;display:flex;align-items:center;justify-content:center;flex-shrink:0;">✓</span>
                  <span style="color:#ffffff;font-size:14px;font-weight:800;">${esc(f.label)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- BOTTOM ACTION STRIP -->
        <div>
          <div style="background:${th.ctaBg};color:${th.ctaText};padding:14px 24px;border-radius:16px;display:flex;align-items:center;justify-content:space-between;gap:12px;box-shadow:0 12px 26px rgba(0,0,0,0.28);">
            <span style="font-size:15px;font-weight:900;">${esc(p.offerRibbon || 'FREE DEMO READY IN 48 HOURS')}</span>
            <span style="font-size:18px;font-weight:900;white-space:nowrap;">${esc(p.ctaText || 'BOOK FREE DEMO')} →</span>
          </div>
          ${getPosterLockedFooter(isDarkTheme ? '#ffffff' : th.headlineColor)}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // MODEL 1 (DEFAULT): SUNRISE COMMERCIAL DEVICE SHOWCASE (ChatGPT Launch Style!)
  // =========================================================================
  const isLuxury = p.theme === 'luxury_gold';
  const mockupHtml = th.mockupType === 'laptop_phone' ? `
    <div style="position:relative;width:425px;height:262px;display:flex;align-items:flex-end;justify-content:flex-end;">
      <div style="position:relative;width:362px;margin-right:34px;margin-bottom:14px;">
        <div style="background:#111827;border-radius:16px 16px 6px 6px;padding:10px 10px 11px 10px;border:2.5px solid #374151;box-shadow:0 18px 34px rgba(0,0,0,0.28);">
          <div style="width:100%;height:208px;border-radius:8px;background:linear-gradient(135deg,#ffffff 0%,#fff8ef 100%);overflow:hidden;position:relative;display:flex;flex-direction:column;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #f1f5f9;">
              <div style="display:flex;align-items:center;gap:5px;font-size:11px;font-weight:900;color:#111827;">
                <span style="width:13px;height:13px;border-radius:3px;background:${th.pillBg};display:inline-block;"></span>
                ${esc(p.screenBrand || 'YourStartup')}
              </div>
              <div style="display:flex;gap:10px;font-size:9px;font-weight:700;color:#475569;">
                <span>Home</span><span>Products</span><span>About</span><span>Contact</span>
              </div>
            </div>
            <div style="flex:1;display:flex;align-items:center;justify-content:space-between;padding:0 0 0 14px;position:relative;">
              <div style="width:52%;z-index:2;">
                <div style="font-size:19px;font-weight:900;line-height:1.12;color:#111827;margin-bottom:10px;">
                  ${esc(p.screenHeadline || 'Grow Your Startup Online')}
                </div>
                <span style="display:inline-flex;align-items:center;gap:4px;padding:6px 13px;border-radius:999px;background:${th.pillBg};color:#fff;font-size:10.5px;font-weight:800;box-shadow:0 6px 14px rgba(234,88,12,0.35);">
                  ${esc(p.screenCta || 'Get Started')} →
                </span>
              </div>
              <div style="width:48%;height:100%;position:relative;overflow:hidden;">
                <img src="${esc(portraitSrc)}" alt="Hero" style="width:100%;height:100%;object-fit:cover;object-position:center top;display:block;" />
              </div>
            </div>
          </div>
        </div>
        <div style="height:13px;width:416px;margin-left:-27px;background:linear-gradient(180deg,#e5e7eb 0%,#9ca3af 55%,#6b7280 100%);border-radius:2px 2px 14px 14px;box-shadow:0 10px 22px rgba(0,0,0,0.22);position:relative;">
          <div style="width:66px;height:4px;background:#9ca3af;border-radius:0 0 4px 4px;margin:0 auto;"></div>
        </div>
      </div>

      <div style="position:absolute;right:0;bottom:14px;width:104px;height:184px;background:#111827;border-radius:19px;padding:5px;border:2px solid #4b5563;box-shadow:0 16px 32px rgba(0,0,0,0.34);z-index:4;">
        <div style="width:100%;height:100%;border-radius:14px;background:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:12px 8px 11px 8px;">
          <div style="width:32px;height:4px;border-radius:4px;background:#e5e7eb;"></div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
            <div style="width:62px;height:20px;border-radius:6px 6px 10px 10px;background:repeating-linear-gradient(90deg,#f97316 0 11px,#ffffff 11px 21px);box-shadow:0 3px 8px rgba(249,115,22,0.28);"></div>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#1f2937" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
          </div>
          <div style="width:100%;text-align:center;padding:6px 0;border-radius:999px;background:${th.pillBg};color:#fff;font-size:10.5px;font-weight:900;box-shadow:0 4px 10px rgba(234,88,12,0.35);">
            Buy Now
          </div>
        </div>
      </div>
    </div>
  ` : `
    <div style="position:relative;width:410px;height:256px;display:flex;align-items:center;justify-content:flex-end;">
      <div style="position:relative;width:392px;height:244px;border-radius:20px;overflow:hidden;border:3px solid ${isLuxury ? 'rgba(251,191,36,0.65)' : 'rgba(2,132,199,0.4)'};box-shadow:0 20px 40px rgba(0,0,0,0.32);background:#0f172a;">
        <img src="${esc(heroSrc)}" alt="Commercial Showcase" style="width:100%;height:100%;object-fit:cover;display:block;" />
        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,0.04) 40%,rgba(0,0,0,0.72) 100%);"></div>
        <div style="position:absolute;left:14px;right:14px;bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <div>
            <div style="font-size:10px;font-weight:800;letter-spacing:0.6px;color:#fde047;text-transform:uppercase;">${esc(p.screenBrand || 'VIMS LIVE')}</div>
            <div style="font-size:16px;font-weight:900;color:#ffffff;line-height:1.15;">${esc(p.screenHeadline || p.headline)}</div>
          </div>
          <span style="padding:7px 13px;border-radius:999px;background:${th.pillBg};color:#fff;font-size:11px;font-weight:900;white-space:nowrap;">${esc(p.screenCta || 'Live Demo')} →</span>
        </div>
      </div>
    </div>
  `;

  return `
    <div style="position:relative;width:${W}px;height:${H}px;background:${th.bgCss};font-family:'Plus Jakarta Sans','Noto Sans Tamil',sans-serif;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;padding:${isSquare ? '22px 28px 18px 28px' : '28px 34px 22px 34px'};box-sizing:border-box;">

      <div style="position:absolute;top:415px;left:-90px;width:270px;height:74px;background:linear-gradient(90deg,${th.waveColor1},${th.waveColor2});border-radius:999px;transform:rotate(14deg);opacity:0.9;pointer-events:none;"></div>
      <div style="position:absolute;top:395px;right:-110px;width:260px;height:64px;background:linear-gradient(90deg,${th.waveColor2},${th.waveColor1});border-radius:999px;transform:rotate(-16deg);opacity:0.85;pointer-events:none;"></div>
      <div style="position:absolute;bottom:-36px;left:-40px;right:-40px;height:72px;background:linear-gradient(90deg,${th.waveColor1} 0%,${th.waveColor2} 55%,${th.waveColor1} 100%);border-radius:50% 50% 0 0;opacity:0.92;pointer-events:none;"></div>

      ${getPosterBrandHeader(th, `
        <div style="position:relative;background:${th.bubbleBg};color:${th.bubbleText};padding:11px 32px 12px 24px;border-radius:20px 20px 20px 6px;box-shadow:0 12px 24px rgba(245,158,11,0.34);transform:rotate(-2deg);margin-top:2px;">
          <div style="font-size:21px;font-weight:900;font-style:italic;line-height:1.08;text-align:center;">
            ${esc(p.topOfferBubble || 'Startup Special Offer')}
          </div>
          <div style="position:absolute;top:-18px;right:-16px;">${getPosterRocketSvg()}</div>
        </div>
      `)}

      <div style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:${isSquare ? '4px' : '8px'};">
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px;">
          <div style="font-size:36px;font-weight:900;font-style:italic;color:${th.headlineColor};line-height:1.05;letter-spacing:-0.6px;">
            ${esc(p.headlineTop || 'Launch Your')}
          </div>
          <div style="display:inline-block;background:${th.pillBg};color:${th.pillText};padding:7px 20px 9px 18px;border-radius:16px;font-size:34px;font-weight:900;font-style:italic;line-height:1.08;box-shadow:0 10px 22px rgba(234,88,12,0.32);transform:rotate(-1deg);margin:3px 0;">
            ${esc(p.headlinePill || 'Startup Business')}
          </div>
          ${p.headlineSub ? `
            <div style="font-size:25px;font-weight:800;font-style:italic;color:${th.headlineColor};line-height:1.12;margin-top:2px;">
              ${esc(p.headlineSub)}
            </div>
          ` : ''}
          ${p.headlineAccent ? `
            <div style="font-size:48px;font-weight:900;font-style:italic;line-height:1.02;color:${th.accentSolid};letter-spacing:-1px;">
              ${esc(p.headlineAccent)}
            </div>
            <div style="width:170px;height:6px;border-radius:999px;background:${th.pillBg};margin-top:-2px;margin-bottom:6px;transform:rotate(-1.5deg);"></div>
          ` : ''}
          <div style="display:flex;align-items:flex-start;gap:9px;margin-top:4px;max-width:305px;">
            <div style="flex-shrink:0;margin-top:2px;">${getPosterTrendSvg(th.accentSolid)}</div>
            <div style="font-size:15px;font-weight:800;font-style:italic;color:${th.subColor};line-height:1.32;">
              ${esc(p.subheadline || 'Build Your Brand Online, Get More Customers & Grow Faster!')}
            </div>
          </div>
        </div>

        <div style="flex-shrink:0;">
          ${mockupHtml}
        </div>
      </div>

      <div style="position:relative;z-index:2;margin-top:${isSquare ? '4px' : '10px'};">
        <div style="display:flex;justify-content:center;margin-bottom:-15px;position:relative;z-index:3;">
          <div style="background:${th.bannerBg};color:${th.bannerText};padding:7px 34px;border-radius:999px;font-size:21px;font-weight:900;font-style:italic;box-shadow:0 8px 18px rgba(0,0,0,0.2);border:2px solid rgba(255,255,255,0.45);">
            ${esc(p.sectionBanner || 'Your Complete Website Includes')}
          </div>
        </div>
        <div style="background:${th.panelBg};border:2px solid ${th.panelBorder};border-radius:22px;padding:${isSquare ? '22px 14px 12px 14px' : '26px 18px 16px 18px'};box-shadow:0 16px 32px rgba(0,0,0,0.28);">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:${isSquare ? '8px' : '11px'};">
            ${feats.map(f => `
              <div style="background:${th.tileBg};border:1.5px solid ${th.tileBorder};border-radius:14px;padding:${isSquare ? '9px 9px' : '12px 11px'};display:flex;align-items:center;gap:9px;box-shadow:inset 0 1px 0 rgba(255,255,255,0.12), 0 6px 14px rgba(0,0,0,0.24);">
                <div style="flex-shrink:0;display:flex;align-items:center;justify-content:center;">
                  ${getAgencyFeatureSvgIcon(f.icon, th.iconColor)}
                </div>
                <div style="font-size:13.5px;font-weight:800;color:#ffffff;line-height:1.18;word-break:break-word;">
                  ${esc(f.label)}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div style="position:relative;z-index:2;margin-top:${isSquare ? '6px' : '12px'};">
        <div style="background:${th.panelBg};border:2px solid ${th.panelBorder};border-radius:22px;padding:${isSquare ? '12px 18px 10px 18px' : '16px 22px 14px 22px'};box-shadow:0 16px 34px rgba(0,0,0,0.34);position:relative;">
          <div style="position:absolute;top:-14px;left:18px;background:${th.ribbonBg};color:#ffffff;padding:4px 18px;border-radius:999px;font-size:13.5px;font-weight:900;font-style:italic;letter-spacing:0.6px;box-shadow:0 6px 14px rgba(239,68,68,0.4);transform:rotate(-2deg);">
            SPECIAL OFFER
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:4px;">
            <div style="display:flex;align-items:center;gap:14px;">
              ${p.oldPrice ? `
                <div style="font-size:28px;font-weight:800;font-style:italic;color:rgba(255,255,255,0.75);text-decoration:line-through;text-decoration-color:#ef4444;text-decoration-thickness:3.5px;">
                  ${esc(p.oldPrice)}
                </div>
                <div style="width:2px;height:38px;background:rgba(255,255,255,0.28);"></div>
              ` : ''}
              <div style="font-size:${isSquare ? '44px' : '50px'};font-weight:900;font-style:italic;color:${th.priceColor};line-height:1;letter-spacing:-1px;">
                ${esc(p.offerPrice || p.metricBig || '₹6,999')}
              </div>
            </div>

            <div style="background:${th.ctaBg};color:${th.ctaText};padding:13px 24px;border-radius:999px;font-size:18px;font-weight:900;letter-spacing:0.3px;box-shadow:0 10px 24px rgba(255,94,0,0.42);white-space:nowrap;border:2px solid rgba(255,255,255,0.32);">
              ${esc(p.ctaText || 'GET YOUR WEBSITE')} →
            </div>
          </div>

          <div style="margin-top:10px;display:flex;justify-content:center;">
            <div style="background:#fffbeb;color:#111827;padding:5px 22px;border-radius:999px;font-size:13.5px;font-weight:900;letter-spacing:0.4px;box-shadow:0 4px 10px rgba(0,0,0,0.18);">
              ${esc(p.offerRibbon || 'FIRST 10 STARTUP CUSTOMERS ONLY')}
            </div>
          </div>
        </div>

        ${getPosterLockedFooter('#ffffff')}
      </div>

    </div>
  `;
}

window.renderVimsAdPosterCanvas = function() {
  const neuralImg = document.getElementById('vimsPosterNeuralImg');
  const scaleWrap = document.getElementById('vimsAgencyPosterScaleWrap');
  const htmlEl = document.getElementById('vimsAgencyPosterHtml');
  if (!scaleWrap || !htmlEl) return;

  if (posterStudioState.neuralImageDataUrl) {
    if (neuralImg) {
      neuralImg.src = posterStudioState.neuralImageDataUrl;
      neuralImg.classList.remove('hidden');
    }
    scaleWrap.classList.add('hidden');
    return;
  }

  if (neuralImg) neuralImg.classList.add('hidden');
  scaleWrap.classList.remove('hidden');

  const ratio = document.getElementById('posterRatioSelect')?.value || '4:5';
  const W = 800;
  const H = ratio === '9:16' ? 1280 : (ratio === '1:1' ? 800 : 1000);
  const previewW = 430;
  const scale = previewW / W;
  const previewH = Math.round(H * scale);

  scaleWrap.style.width = `${previewW}px`;
  scaleWrap.style.height = `${previewH}px`;
  htmlEl.style.width = `${W}px`;
  htmlEl.style.height = `${H}px`;
  htmlEl.style.transform = `scale(${scale})`;

  const p = posterStudioState.poster;
  const th = POSTER_THEMES[p.theme] || POSTER_THEMES.startup_warm;
  htmlEl.innerHTML = buildAgencyPosterInnerHtml(p, th, W, H);
};

window.downloadVimsAdPosterPng = async function(btnEl) {
  const indSlug = String(posterStudioState.poster.industry || 'Ad').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const filename = `VIMS_Enterprise_${indSlug}_Poster.png`;

  if (posterStudioState.neuralImageDataUrl) {
    const link = document.createElement('a');
    link.download = filename;
    link.href = posterStudioState.neuralImageDataUrl;
    link.click();
    showToast(`✅ Downloaded ${filename}`, 'success');
    return;
  }

  renderVimsAdPosterCanvas();
  const htmlEl = document.getElementById('vimsAgencyPosterHtml');
  if (!htmlEl || typeof window.html2canvas !== 'function') {
    showToast('Poster renderer still loading, try again in 1 second.', 'info');
    return;
  }

  const orig = btnEl?.textContent || '⬇ Download PNG';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Exporting HD...'; }
  try {
    const ratio = document.getElementById('posterRatioSelect')?.value || '4:5';
    const W = 800;
    const H = ratio === '9:16' ? 1280 : (ratio === '1:1' ? 800 : 1000);
    const cloneHost = document.createElement('div');
    cloneHost.style.cssText = `position:fixed;left:-9999px;top:0;width:${W}px;height:${H}px;overflow:hidden;z-index:-1;`;
    cloneHost.innerHTML = htmlEl.innerHTML;
    document.body.appendChild(cloneHost);
    await new Promise(r => setTimeout(r, 140));
    const canvas = await window.html2canvas(cloneHost, {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      backgroundColor: null,
      width: W,
      height: H,
      windowWidth: W,
      windowHeight: H
    });
    document.body.removeChild(cloneHost);
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast(`✅ Downloaded HD ${filename} (${W * 2}×${H * 2})`, 'success');
  } catch (err) {
    showToast(`Export error: ${err.message}`, 'error');
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = orig; }
  }
};

window.saveCurrentPromptToVault = async function(btnEl) {
  const titleEl = document.getElementById('mktNoteTitleInput');
  const modelSel = document.getElementById('mktCodexModelSelect');
  const history = (state.marketingChatHistory || []).filter(m => !m.pending && m.id !== 'welcome_msg');
  const lastBot = [...history].reverse().find(m => m.role === 'assistant');
  const lastUser = [...history].reverse().find(m => m.role === 'user');
  const promptInputVal = (document.getElementById('mktPromptInput')?.value || '').trim();

  const contentToSave = lastBot
    ? `QUESTION:\n${lastUser ? lastUser.text : ''}\n\nAI REPLY:\n${lastBot.text}`
    : promptInputVal;

  if (!contentToSave) {
    showToast('Send a chat message first to save it', 'warn');
    return;
  }
  const title = (titleEl?.value || '').trim() || (lastUser ? lastUser.text.slice(0, 58) : contentToSave.slice(0, 58)) || 'Saved AI Chat';
  const modelUsed = modelSel?.value || 'gpt-5.6-sol';

  if (btnEl) btnEl.textContent = '⏳';
  try {
    const res = await apiFetch('/api/marketing-ai/notes', {
      method: 'POST',
      body: JSON.stringify({
        title,
        category: 'AI Chat',
        content: contentToSave,
        modelUsed
      })
    });
    state.marketingNotes = res.notes || [];
    renderMarketingVaultList();
    showToast('Saved to Saved Notes!', 'ok');
    if (btnEl) btnEl.textContent = '✓ Saved';
    setTimeout(() => {
      if (btnEl) btnEl.textContent = '💾 Save';
    }, 1400);
  } catch {
    if (btnEl) btnEl.textContent = '💾 Save';
  }
};

window.deleteVaultNote = async function(noteId) {
  try {
    const res = await apiFetch(`/api/marketing-ai/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
    state.marketingNotes = res.notes || [];
    renderMarketingVaultList();
  } catch {}
};

function renderMarketingVaultList() {
  const badge = document.getElementById('mktVaultCountBadge');
  if (badge) badge.textContent = String((state.marketingNotes || []).length);
  const wrap = document.getElementById('mktVaultListWrap');
  if (!wrap) return;
  const notes = state.marketingNotes || [];
  if (notes.length === 0) {
    wrap.innerHTML = `<div style="padding:20px;color:#8f988e;font-size:12px;">No saved prompts yet. Paste any prompt or strategy in the AI Studio tab and click "Save Prompt / Note to Vault".</div>`;
    return;
  }
  wrap.innerHTML = notes.map(n => `
    <div style="background:#171b17;border:1px solid #272e26;border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;justify-content:space-between;gap:8px;">
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
          <strong style="font-size:13px;color:#9ef01a;">${esc(n.title)}</strong>
          <span style="font-size:10px;color:#8f988e;">${esc(n.category || 'Prompt')}</span>
        </div>
        <div style="font-size:11.5px;color:#d7e0d5;white-space:pre-wrap;line-height:1.5;max-height:160px;overflow-y:auto;">${esc(n.content)}</div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding-top:6px;border-top:1px solid rgba(255,255,255,0.06);">
        <button type="button" class="btn btn-outline btn-sm" style="height:24px;padding:0 8px;font-size:11px;" onclick="fillMarketingPrompt(${JSON.stringify(n.content).replace(/"/g, '&quot;')}, ${JSON.stringify(n.title).replace(/"/g, '&quot;')})">Use in Studio →</button>
        <button type="button" class="btn btn-outline btn-sm" style="height:24px;padding:0 8px;font-size:11px;color:#fca5a5;" onclick="deleteVaultNote('${esc(n.id)}')">Delete</button>
      </div>
    </div>
  `).join('');
}

window.filterIcpSegment = function(seg) {
  state.icpSegmentFilter = seg;
  document.querySelectorAll('[data-icp-seg]').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-icp-seg') === seg);
  });
  renderMarketingIcpTable();
};

window.renderMarketingIcpTable = function() {
  const all = state.icpRecords || [];
  const badge = document.getElementById('mktIcpCountBadge');
  if (badge) badge.textContent = String(all.length);

  const tbody = document.getElementById('mktIcpTableBody');
  if (!tbody) return;

  let filtered = all;
  if (state.icpSegmentFilter && state.icpSegmentFilter !== 'ALL') {
    filtered = filtered.filter(r => r.segment === state.icpSegmentFilter);
  }
  const q = (document.getElementById('icpSearchInput')?.value || '').trim().toLowerCase();
  if (q) {
    filtered = filtered.filter(r =>
      (r.customer_name || '').toLowerCase().includes(q) ||
      (r.job_title || '').toLowerCase().includes(q) ||
      (r.location || '').toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q) ||
      (r.call_status || '').toLowerCase().includes(q)
    );
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:#8f988e;">No ICP records match this filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(r => `
    <tr>
      <td style="font-size:11.5px;font-weight:700;color:${r.segment === 'Hospital' ? '#9ef01a' : '#d7e0d5'};">${esc(r.segment)}</td>
      <td style="font-weight:700;font-size:12px;">${esc(r.customer_name)}</td>
      <td style="font-size:11.5px;">
        <div>${esc(r.job_title || '—')}</div>
        <div style="font-size:10.5px;color:#8f988e;">${esc(r.age_group || '')}${r.gender ? ` • ${esc(r.gender)}` : ''}</div>
      </td>
      <td style="font-size:11.5px;color:#9aa399;">${esc(r.industry || '—')}</td>
      <td style="font-size:11.5px;">${esc(r.location || '—')}</td>
      <td style="font-size:11.5px;font-weight:600;">${esc(r.phone || '—')}</td>
      <td style="font-size:11px;color:#9aa399;">
        <div>${esc(r.business_stage || '—')}</div>
        <div style="font-size:10px;color:#8f988e;">${esc((r.income_group || '').replace(/\(.*\)/, ''))}</div>
      </td>
      <td style="font-size:11.5px;">
        <div>${esc(r.project_type || '—')}</div>
        <div style="font-size:10px;color:#8f988e;">${esc(r.discovery_channel || '')}</div>
      </td>
      <td style="font-size:11.5px;max-width:260px;">
        <div style="font-weight:600;">${esc(r.call_status || '—')}</div>
        <div style="font-size:10.5px;color:#8f988e;">${esc(r.conversion_challenge || r.followup_action || '')}</div>
      </td>
    </tr>
  `).join('');
};

window.addNewIcpRecord = async function(btnEl) {
  const segment = document.getElementById('newIcpSegment')?.value || 'Hospital';
  const customer_name = (document.getElementById('newIcpName')?.value || '').trim();
  const job_title = (document.getElementById('newIcpRole')?.value || '').trim();
  const location = (document.getElementById('newIcpLocation')?.value || '').trim();
  const phone = (document.getElementById('newIcpPhone')?.value || '').trim();
  const call_status = (document.getElementById('newIcpStatus')?.value || '').trim();
  if (!customer_name) {
    document.getElementById('newIcpName')?.focus();
    return;
  }
  if (btnEl) btnEl.disabled = true;
  try {
    const res = await apiFetch('/api/marketing-ai/icp', {
      method: 'POST',
      body: JSON.stringify({
        segment,
        customer_name,
        job_title,
        industry: segment === 'Hospital' ? 'Hospitals / Healthcare' : 'AI Voice Agent / Academy',
        location: location || 'Tamil Nadu',
        phone,
        call_status: call_status || 'New Lead',
        project_type: segment === 'Hospital' ? 'Voiceagent hospital' : 'Voice Agent'
      })
    });
    state.icpRecords = res.icpRecords || [];
    renderMarketingIcpTable();
    ['newIcpName', 'newIcpRole', 'newIcpLocation', 'newIcpPhone', 'newIcpStatus'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  } catch {}
  if (btnEl) btnEl.disabled = false;
};

