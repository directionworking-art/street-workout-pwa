function detectInitialLang() {
  const saved = localStorage.getItem('workout_lang');
  if (saved && I18N[saved]) return saved;
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('pl')) return 'pl';
  if (nav.startsWith('uk')) return 'uk';
  if (nav.startsWith('ru')) return 'ru';
  return 'en';
}

let currentLang = detectInitialLang();
let authToken = localStorage.getItem('workout_token') || '';
let currentUser = null;
let authMode = 'login';

const EQUIPMENT_KEYS = [
  'pullup_bar',
  'dip_bars',
  'monkey_bars',
  'wall_bars',
  'abs_bench',
  'outdoor_gym'
];

const MUSCLE_KEYS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'lower_back',
  'legs'
];

let bodyView = 'front';
let selectedMuscles = new Set(['chest', 'core']);

let templatesCache = [];
let spotsCache = [];
let selectedSpotEquip = new Set(['pullup_bar', 'dip_bars']);
let filterSpotEquip = '';
let leafletMap = null;
let spotsMarkersLayer = null;
let draftMarker = null;

// Guided hierarchy execution state: 'idle' | 'active_set' | 'resting_after_set'
let guidedPhase = 'idle';
let guidedSetStartMs = 0;
let guidedSetElapsedSec = 0;
let guidedRestEndMs = 0;
let guidedRestTotalSec = 90;
let guidedRestFinished = false;
let guidedInterval = null;
let playerTechOpen = false;
let manualTechOpen = false;

function t(key, vars = {}) {
  const dict = I18N[currentLang] || I18N.en;
  let str = dict[key] ?? I18N.en[key] ?? key;
  Object.keys(vars).forEach(k => {
    str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
  });
  return str;
}

function translateApiError(detail) {
  if (detail === 'EMAIL_EXISTS') return t('err_email_exists');
  if (detail === 'INVALID_CREDENTIALS') return t('err_invalid_creds');
  if (detail === 'PRO_REQUIRED') return t('err_pro_required');
  if (detail === 'PRO_MUSCLE_LIMIT') return t('err_pro_muscles');
  if (detail === 'LIMIT_PLANS_REACHED') return t('err_limit_plans');
  if (detail === 'LIMIT_EXERCISES_REACHED') return t('err_limit_exercises');
  return detail || 'Error';
}

/* ==================== ANIMATED TECHNIQUE SVG & CARD ==================== */

function buildTechniqueSvg(animType) {
  if (animType === 'pullup') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="15" y1="16" x2="85" y2="16" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0,16; 0,0; 0,16" dur="2.2s" repeatCount="indefinite"/>
          <circle cx="50" cy="28" r="7" fill="#34d399"/>
          <line x1="50" y1="35" x2="50" y2="60" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
          <line x1="50" y1="60" x2="43" y2="82" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="50" y1="60" x2="57" y2="82" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
          <polyline points="34,16 37,32 50,38" fill="none" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
          <polyline points="66,16 63,32 50,38" fill="none" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
        </g>
      </svg>`;
  }
  if (animType === 'dip') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="18" y1="54" x2="82" y2="54" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
        <line x1="25" y1="54" x2="25" y2="90" stroke="#475569" stroke-width="3"/>
        <line x1="75" y1="54" x2="75" y2="90" stroke="#475569" stroke-width="3"/>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0,0; 0,14; 0,0" dur="2.2s" repeatCount="indefinite"/>
          <circle cx="50" cy="22" r="7" fill="#34d399"/>
          <line x1="50" y1="29" x2="50" y2="56" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
          <line x1="50" y1="56" x2="46" y2="78" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="50" y1="56" x2="54" y2="78" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
          <polyline points="36,54 38,38 50,33" fill="none" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
          <polyline points="64,54 62,38 50,33" fill="none" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
        </g>
      </svg>`;
  }
  if (animType === 'row') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="20" y1="34" x2="60" y2="34" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
        <line x1="26" y1="34" x2="26" y2="86" stroke="#475569" stroke-width="3"/>
        <line x1="12" y1="86" x2="90" y2="86" stroke="#334155" stroke-width="3"/>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0,12; 0,0; 0,12" dur="2.2s" repeatCount="indefinite"/>
          <circle cx="34" cy="48" r="6.5" fill="#34d399"/>
          <line x1="40" y1="52" x2="84" y2="84" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
          <line x1="42" y1="34" x2="46" y2="54" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
        </g>
      </svg>`;
  }
  if (animType === 'plank') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="10" y1="76" x2="90" y2="76" stroke="#334155" stroke-width="3"/>
        <circle cx="24" cy="54" r="6.5" fill="#34d399">
          <animate attributeName="cy" values="54;52;54" dur="2.4s" repeatCount="indefinite"/>
        </circle>
        <line x1="30" y1="56" x2="82" y2="73" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
        <polyline points="32,57 32,74 20,74" fill="none" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
      </svg>`;
  }
  if (animType === 'leg_raise') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="22" y1="14" x2="78" y2="14" stroke="#64748b" stroke-width="4" stroke-linecap="round"/>
        <line x1="42" y1="14" x2="42" y2="32" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
        <circle cx="42" cy="26" r="6.5" fill="#34d399"/>
        <line x1="42" y1="32" x2="42" y2="58" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
        <line x1="42" y1="58" x2="42" y2="86" stroke="#94a3b8" stroke-width="4" stroke-linecap="round">
          <animate attributeName="x2" values="42;74;42" dur="2.2s" repeatCount="indefinite"/>
          <animate attributeName="y2" values="86;56;86" dur="2.2s" repeatCount="indefinite"/>
        </line>
      </svg>`;
  }
  if (animType === 'squat') {
    return `
      <svg viewBox="0 0 100 100" width="96" height="96">
        <line x1="15" y1="88" x2="85" y2="88" stroke="#334155" stroke-width="3"/>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0,0; 0,18; 0,0" dur="2.2s" repeatCount="indefinite"/>
          <circle cx="48" cy="22" r="7" fill="#34d399"/>
          <line x1="48" y1="29" x2="44" y2="54" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
          <line x1="46" y1="36" x2="68" y2="36" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
          <polyline points="44,54 58,68 48,86" fill="none" stroke="#94a3b8" stroke-width="3.5" stroke-linecap="round"/>
        </g>
      </svg>`;
  }
  // default: pushup
  return `
    <svg viewBox="0 0 100 100" width="96" height="96">
      <line x1="10" y1="80" x2="90" y2="80" stroke="#334155" stroke-width="3"/>
      <g>
        <animateTransform attributeName="transform" type="translate" values="0,0; 0,11; 0,0" dur="2.2s" repeatCount="indefinite"/>
        <circle cx="24" cy="48" r="6.5" fill="#34d399"/>
        <line x1="30" y1="51" x2="82" y2="77" stroke="#f1f5f9" stroke-width="4" stroke-linecap="round"/>
        <line x1="32" y1="52" x2="32" y2="78" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round"/>
      </g>
    </svg>`;
}

function openYoutubeTechnique(rawName) {
  const disp = exDisplayName(rawName);
  const q = encodeURIComponent(`${disp} street workout technique`);
  window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank', 'noopener');
}

function buildTechniqueCardHtml(rawName) {
  const info = getTechniqueInfo(rawName);
  const svg = buildTechniqueSvg(info.animType);
  const safeRaw = escapeHtml(rawName);
  return `
    <div class="tech-card">
      <div class="tech-layout">
        <div class="tech-svg-box">${svg}</div>
        <div>
          <ol class="tech-steps">
            ${info.steps.map(st => `<li>${escapeHtml(st)}</li>`).join('')}
          </ol>
        </div>
      </div>
      <div class="tech-mistake"><b>${escapeHtml(t('tech_mistake_prefix'))}</b> ${escapeHtml(info.mistake)}</div>
      <button type="button" class="tech-yt-btn" onclick="openYoutubeTechnique('${safeRaw}')">${escapeHtml(t('btn_watch_video'))}</button>
    </div>
  `;
}

function togglePlayerTech() {
  playerTechOpen = !playerTechOpen;
  renderGuidedPlayer();
}

function toggleManualTech() {
  manualTechOpen = !manualTechOpen;
  renderManualTechBox();
}

function renderManualTechBox() {
  const box = document.getElementById('manualTechBox');
  if (!box) return;
  if (!manualTechOpen) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  const exVal = document.getElementById('exerciseSelect').value;
  const exObj = exercisesCache.find(e => String(e.id) === String(exVal));
  if (!exObj) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'block';
  box.innerHTML = buildTechniqueCardHtml(exObj.name);
}

function applyStaticTranslations() {
  document.documentElement.lang = currentLang;
  ['en', 'pl', 'uk', 'ru'].forEach(code => {
    document.querySelectorAll(`.lang-btn-${code}`).forEach(btn => {
      btn.classList.toggle('active', code === currentLang);
    });
  });
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    el.placeholder = t(el.getAttribute('data-i18n-ph'));
  });
  if (timerMode === 'idle') {
    const lbl = document.getElementById('timerModeLabel');
    const sw = document.getElementById('swBtn');
    if (lbl) lbl.textContent = t('timer_ready');
    if (sw) sw.textContent = t('stopwatch');
  }
  updateAuthFormLabels();
  updateTierUI();
  renderEquipmentChips();
  renderSpotsFilterSelect();
  renderPlanSpotOptions();
  renderBodyBuilder();
}

async function setLang(lang) {
  if (!I18N[lang]) return;
  currentLang = lang;
  localStorage.setItem('workout_lang', lang);
  applyStaticTranslations();
  if (currentUser) {
    await refreshAll();
  }
}

function isPro() {
  return currentUser && currentUser.tier === 'pro';
}

function updateTierUI() {
  if (!currentUser) return;
  const pill = document.getElementById('tierPillBtn');
  if (pill) {
    pill.textContent = currentUser.tier.toUpperCase();
    pill.className = `tier-pill ${currentUser.tier}`;
  }
  const emailEl = document.getElementById('accountEmail');
  if (emailEl) emailEl.textContent = currentUser.email;

  const modalBadge = document.getElementById('modalTierBadge');
  if (modalBadge) {
    modalBadge.textContent = currentUser.tier.toUpperCase();
    modalBadge.className = `tier-pill ${currentUser.tier}`;
  }

  const toggleBtn = document.getElementById('tierToggleBtn');
  if (toggleBtn) {
    if (isPro()) {
      toggleBtn.textContent = t('btn_switch_free');
      toggleBtn.className = 'btn-sec';
    } else {
      toggleBtn.textContent = t('btn_activate_pro');
      toggleBtn.className = 'btn-pro';
    }
  }

  const csvBtn = document.getElementById('exportCsvBtn');
  if (csvBtn) {
    csvBtn.textContent = isPro() ? t('export_csv') : t('export_csv_pro');
  }

  const plansLimEl = document.getElementById('plansLimitHint');
  if (plansLimEl) {
    plansLimEl.textContent = isPro()
      ? ''
      : t('limit_counter_fmt', { used: plansCache.length, max: 3 });
  }

  const customExCount = exercisesCache.filter(e => !e.is_system).length;
  const exLimEl = document.getElementById('exercisesLimitHint');
  if (exLimEl) {
    exLimEl.textContent = isPro()
      ? ''
      : t('limit_counter_fmt', { used: customExCount, max: 10 });
  }

  renderSpotsFilterSelect();
}

function openAccountModal() {
  updateTierUI();
  document.getElementById('accountModal').classList.add('open');
}

function closeAccountModal() {
  document.getElementById('accountModal').classList.remove('open');
}

async function toggleUserTier() {
  if (!currentUser) return;
  const nextTier = isPro() ? 'free' : 'pro';
  const res = await apiFetch('/auth/tier', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tier: nextTier })
  });
  if (res.ok) {
    currentUser = await res.json();
    if (!isPro()) {
      filterSpotEquip = '';
      const lvlSel = document.getElementById('muscleLevelSelect');
      if (lvlSel) lvlSel.value = 'beginner';
    }
    updateTierUI();
    await loadTemplates();
    renderExerciseStats();
    renderPlans();
    renderSpots();
    setMsg(nextTier === 'pro' ? t('msg_tier_pro') : t('msg_tier_free'));
    closeAccountModal();
  }
}

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('authTabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('authTabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('authErrMsg').textContent = '';
  updateAuthFormLabels();
}

function updateAuthFormLabels() {
  const btn = document.getElementById('authSubmitBtn');
  if (btn) {
    btn.textContent = authMode === 'login' ? t('auth_submit_login') : t('auth_submit_register');
  }
}

async function submitAuth(e) {
  e.preventDefault();
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const errEl = document.getElementById('authErrMsg');
  errEl.textContent = '';

  const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    errEl.textContent = translateApiError(data.detail);
    return;
  }

  authToken = data.access_token;
  localStorage.setItem('workout_token', authToken);
  currentUser = data.user;
  document.getElementById('authPassword').value = '';
  showAppScreen();
  await refreshAll();
}

function logout() {
  authToken = '';
  currentUser = null;
  localStorage.removeItem('workout_token');
  closeAccountModal();
  showAuthScreen();
}

function showAuthScreen() {
  document.getElementById('authScreen').style.display = 'block';
  document.getElementById('appScreen').style.display = 'none';
}

function showAppScreen() {
  document.getElementById('authScreen').style.display = 'none';
  document.getElementById('appScreen').style.display = 'block';
  updateTierUI();
}

async function apiFetch(url, options = {}) {
  const headers = Object.assign({}, options.headers || {});
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(url, Object.assign({}, options, { headers }));
  if (res.status === 401) {
    logout();
  }
  return res;
}

let plansCache = [];
let exercisesCache = [];
let planItemsCache = [];
let allLogsCache = [];
let editingLogId = null;
let editingPlanId = null;
let editingExerciseId = null;
let openPlanItemsId = null;
let activeTab = 'workout';

let timerInterval = null;
let timerMode = 'idle';
let restEndMs = 0;
let swStartMs = 0;
let swElapsedSec = 0;
let lastRestDuration = 90;

function switchTab(tabName) {
  activeTab = tabName;
  ['workout', 'plans', 'history', 'spots'].forEach(tName => {
    document.getElementById(`tab_${tName}`).classList.toggle('active', tName === tabName);
    document.getElementById(`tabBtn_${tName}`).classList.toggle('active', tName === tabName);
  });
  if (tabName === 'spots') {
    setTimeout(() => {
      initSpotsMap();
      if (leafletMap) leafletMap.invalidateSize();
      renderSpots();
    }, 60);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== ANATOMY MUSCLE BUILDER ==================== */

function setBodyView(view) {
  bodyView = view;
  const fBtn = document.getElementById('bodyViewFrontBtn');
  const bBtn = document.getElementById('bodyViewBackBtn');
  if (fBtn) fBtn.classList.toggle('active', view === 'front');
  if (bBtn) bBtn.classList.toggle('active', view === 'back');
  renderBodySvg();
}

function toggleMuscle(mKey) {
  if (selectedMuscles.has(mKey)) {
    selectedMuscles.delete(mKey);
  } else {
    if (!isPro() && selectedMuscles.size >= 2) {
      setMsg(t('err_pro_muscles'));
      openAccountModal();
      return;
    }
    selectedMuscles.add(mKey);
  }
  renderBodyBuilder();
}

function renderBodySvg() {
  const stage = document.getElementById('bodySvgStage');
  if (!stage) return;

  const sel = k => (selectedMuscles.has(k) ? 'muscle-zone selected' : 'muscle-zone');

  if (bodyView === 'front') {
    stage.innerHTML = `
      <svg class="body-svg" viewBox="0 0 200 280">
        <circle class="body-silhouette" cx="100" cy="26" r="16" />
        <rect class="body-silhouette" x="92" y="42" width="16" height="10" rx="4" />
        <path class="body-silhouette" d="M68,54 L132,54 L124,148 L76,148 Z" />
        <ellipse class="${sel('shoulders')}" cx="60" cy="64" rx="13" ry="15" onclick="toggleMuscle('shoulders')" />
        <ellipse class="${sel('shoulders')}" cx="140" cy="64" rx="13" ry="15" onclick="toggleMuscle('shoulders')" />
        <path class="${sel('chest')}" d="M72,58 L98,58 L98,86 L74,84 Z" onclick="toggleMuscle('chest')" />
        <path class="${sel('chest')}" d="M102,58 L128,58 L126,84 L102,86 Z" onclick="toggleMuscle('chest')" />
        <rect class="${sel('biceps')}" x="44" y="80" width="14" height="34" rx="7" onclick="toggleMuscle('biceps')" />
        <rect class="${sel('biceps')}" x="142" y="80" width="14" height="34" rx="7" onclick="toggleMuscle('biceps')" />
        <rect class="body-silhouette" x="42" y="116" width="12" height="34" rx="6" />
        <rect class="body-silhouette" x="146" y="116" width="12" height="34" rx="6" />
        <rect class="${sel('core')}" x="82" y="90" width="36" height="52" rx="8" onclick="toggleMuscle('core')" />
        <rect class="${sel('legs')}" x="74" y="152" width="22" height="58" rx="9" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="104" y="152" width="22" height="58" rx="9" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="77" y="214" width="17" height="50" rx="7" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="106" y="214" width="17" height="50" rx="7" onclick="toggleMuscle('legs')" />
      </svg>
    `;
  } else {
    stage.innerHTML = `
      <svg class="body-svg" viewBox="0 0 200 280">
        <circle class="body-silhouette" cx="100" cy="26" r="16" />
        <rect class="body-silhouette" x="92" y="42" width="16" height="10" rx="4" />
        <path class="body-silhouette" d="M68,54 L132,54 L124,148 L76,148 Z" />
        <ellipse class="${sel('shoulders')}" cx="60" cy="64" rx="13" ry="15" onclick="toggleMuscle('shoulders')" />
        <ellipse class="${sel('shoulders')}" cx="140" cy="64" rx="13" ry="15" onclick="toggleMuscle('shoulders')" />
        <path class="${sel('back')}" d="M72,56 L128,56 L120,108 L80,108 Z" onclick="toggleMuscle('back')" />
        <rect class="${sel('triceps')}" x="44" y="80" width="14" height="34" rx="7" onclick="toggleMuscle('triceps')" />
        <rect class="${sel('triceps')}" x="142" y="80" width="14" height="34" rx="7" onclick="toggleMuscle('triceps')" />
        <rect class="body-silhouette" x="42" y="116" width="12" height="34" rx="6" />
        <rect class="body-silhouette" x="146" y="116" width="12" height="34" rx="6" />
        <rect class="${sel('lower_back')}" x="82" y="112" width="36" height="32" rx="7" onclick="toggleMuscle('lower_back')" />
        <rect class="${sel('legs')}" x="74" y="148" width="23" height="62" rx="9" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="103" y="148" width="23" height="62" rx="9" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="77" y="214" width="17" height="50" rx="7" onclick="toggleMuscle('legs')" />
        <rect class="${sel('legs')}" x="106" y="214" width="17" height="50" rx="7" onclick="toggleMuscle('legs')" />
      </svg>
    `;
  }
}

function renderBodyBuilder() {
  renderBodySvg();
  const chipsEl = document.getElementById('muscleChipsGrid');
  if (!chipsEl) return;
  chipsEl.innerHTML = MUSCLE_KEYS.map(m => {
    const active = selectedMuscles.has(m) ? 'active' : '';
    return `<button type="button" class="eq-chip ${active}" onclick="toggleMuscle('${m}')">${escapeHtml(t('m_' + m))}</button>`;
  }).join('');
}

function onMuscleLevelChanged() {
  const sel = document.getElementById('muscleLevelSelect');
  if (!sel) return;
  if (!isPro() && sel.value !== 'beginner') {
    sel.value = 'beginner';
    setMsg(t('err_pro_required'));
    openAccountModal();
  }
}

async function generateMuscleWorkout() {
  if (selectedMuscles.size === 0) {
    setMsg(t('msg_select_muscle'));
    return;
  }
  const lvlSel = document.getElementById('muscleLevelSelect');
  const level = lvlSel ? lvlSel.value : 'beginner';
  const spotSel = document.getElementById('planSpotSelect');
  const spotVal = spotSel ? spotSel.value : '';

  const res = await apiFetch('/workouts/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      muscles: Array.from(selectedMuscles),
      level,
      lang: currentLang,
      spot_id: spotVal ? parseInt(spotVal, 10) : null
    })
  });

  if (res.ok) {
    const created = await res.json();
    resetGuidedState();
    await refreshAll();
    document.getElementById('planSelect').value = String(created.id);
    onSelectionChanged();
    setMsg(t('msg_tpl_started', { title: created.title }));
    switchTab('workout');
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
    if (res.status === 403) openAccountModal();
  }
}

/* ==================== READY TEMPLATES ==================== */

async function loadTemplates() {
  const res = await apiFetch(`/templates?lang=${encodeURIComponent(currentLang)}`);
  if (!res.ok) return;
  templatesCache = await res.json();
  renderTemplates();
}

function renderTemplates() {
  const html = templatesCache.map(tpl => {
    const itemsLine = tpl.items.map(it => {
      const target = it.reps != null ? `${it.sets}×${it.reps}` : `${it.sets}×${it.sec}s`;
      const localName = exDisplayName(it.name);
      return `${localName} (${target})`;
    }).join(' • ');

    const btnHtml = tpl.locked
      ? `<button type="button" class="btn-pro" onclick="openAccountModal()">${escapeHtml(t('tpl_unlock_btn'))}</button>`
      : `<button type="button" class="btn-ok" onclick="startTemplate('${escapeHtml(tpl.code)}')">${escapeHtml(t('tpl_start_btn'))}</button>`;

    return `
      <div class="tpl-card">
        <div class="card-top">
          <b>${escapeHtml(tpl.title)}</b>
          <span class="badge ${tpl.pro_only ? 'badge-in_progress' : 'badge-completed'}">${escapeHtml(tpl.level)}</span>
        </div>
        <div class="tpl-items-preview">${escapeHtml(itemsLine)}</div>
        ${btnHtml}
      </div>
    `;
  }).join('');

  const box1 = document.getElementById('templatesListPlans');
  const box2 = document.getElementById('templatesListQuick');
  if (box1) box1.innerHTML = html;
  if (box2) box2.innerHTML = html;
}

async function startTemplate(code) {
  const spotSel = document.getElementById('planSpotSelect');
  const spotVal = spotSel ? spotSel.value : '';
  const res = await apiFetch(`/templates/${encodeURIComponent(code)}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lang: currentLang,
      spot_id: spotVal ? parseInt(spotVal, 10) : null
    })
  });
  if (res.ok) {
    const created = await res.json();
    resetGuidedState();
    await refreshAll();
    document.getElementById('planSelect').value = String(created.id);
    onSelectionChanged();
    setMsg(t('msg_tpl_started', { title: created.title }));
    switchTab('workout');
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
    if (res.status === 403) openAccountModal();
  }
}

/* ==================== GUIDED HIERARCHICAL PLAYER ==================== */

function resetGuidedState() {
  if (guidedInterval) {
    clearInterval(guidedInterval);
    guidedInterval = null;
  }
  guidedPhase = 'idle';
  guidedSetElapsedSec = 0;
  guidedRestFinished = false;
  playerTechOpen = false;
}

function getNextGuidedStep() {
  const planVal = document.getElementById('planSelect').value;
  if (!planVal) return null;
  const planId = parseInt(planVal, 10);
  const items = planItemsCache.filter(it => Number(it.plan_id) === planId);
  if (!items.length) return null;

  const exMap = {};
  const rawMap = {};
  exercisesCache.forEach(e => {
    exMap[e.id] = exDisplayName(e.name);
    rawMap[e.id] = e.name;
  });

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const targetSets = it.target_sets != null ? Number(it.target_sets) : 1;
    const doneSets = allLogsCache.filter(
      l => Number(l.plan_id) === planId && Number(l.exercise_id) === Number(it.exercise_id)
    ).length;
    if (doneSets < targetSets) {
      return {
        planId,
        item: it,
        exIndex: i + 1,
        exTotal: items.length,
        exerciseName: exMap[it.exercise_id] || `#${it.exercise_id}`,
        rawExerciseName: rawMap[it.exercise_id] || '',
        currentSet: doneSets + 1,
        totalSets: targetSets,
        restSeconds: it.rest_seconds != null ? Number(it.rest_seconds) : 90
      };
    }
  }
  return { planId, completedAll: true };
}

function guidedStartSet() {
  const step = getNextGuidedStep();
  if (!step || step.completedAll) return;

  stopAllTimers();
  if (guidedInterval) {
    clearInterval(guidedInterval);
    guidedInterval = null;
  }

  document.getElementById('exerciseSelect').value = String(step.item.exercise_id);
  document.getElementById('setNumber').value = step.currentSet;
  renderExerciseStats();
  renderManualTechBox();

  guidedPhase = 'active_set';
  guidedSetElapsedSec = 0;
  guidedSetStartMs = Date.now();
  renderGuidedPlayer();

  guidedInterval = setInterval(() => {
    guidedSetElapsedSec = Math.floor((Date.now() - guidedSetStartMs) / 1000);
    const clk = document.getElementById('guidedClock');
    if (clk) clk.textContent = formatMMSS(guidedSetElapsedSec);
  }, 250);
}

function guidedFinishSet() {
  const step = getNextGuidedStep();
  if (guidedInterval) {
    clearInterval(guidedInterval);
    guidedInterval = null;
  }

  const actualSec = Math.max(1, guidedSetElapsedSec);
  guidedSetElapsedSec = actualSec;
  document.getElementById('durationSec').value = actualSec;

  guidedPhase = 'resting_after_set';
  guidedRestFinished = false;
  guidedRestTotalSec = step && !step.completedAll ? step.restSeconds : 90;
  guidedRestEndMs = Date.now() + guidedRestTotalSec * 1000;

  renderGuidedPlayer();

  if (guidedRestTotalSec > 0) {
    guidedInterval = setInterval(() => {
      const left = Math.ceil((guidedRestEndMs - Date.now()) / 1000);
      const clk = document.getElementById('guidedClock');
      const subEl = document.getElementById('guidedRestSub');
      if (left <= 0) {
        clearInterval(guidedInterval);
        guidedInterval = null;
        if (!guidedRestFinished) {
          guidedRestFinished = true;
          beepDone();
        }
        if (clk) {
          clk.textContent = '00:00';
          clk.classList.remove('resting');
          clk.classList.add('running');
        }
        if (subEl) subEl.textContent = t('player_rest_done_lbl');
      } else {
        if (clk) clk.textContent = formatMMSS(left);
      }
    }, 250);
  }
}

async function guidedSaveAndNext() {
  const step = getNextGuidedStep();
  if (!step || step.completedAll) return;

  const repsInput = document.getElementById('guidedRepsInput');
  const weightInput = document.getElementById('guidedWeightInput');
  const repsVal = repsInput ? repsInput.value.trim() : '';
  const weightVal = weightInput ? weightInput.value.trim() : '';

  const payload = {
    plan_id: step.planId,
    exercise_id: step.item.exercise_id,
    set_number: step.currentSet,
    reps: repsVal !== '' ? parseInt(repsVal, 10) : null,
    weight_kg: weightVal !== '' ? parseFloat(weightVal) : null,
    duration_seconds: Math.max(1, guidedSetElapsedSec),
    notes: null
  };

  const res = await apiFetch('/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (res.ok) {
    resetGuidedState();
    document.getElementById('reps').value = '';
    document.getElementById('weightKg').value = '';
    document.getElementById('durationSec').value = '';
    setMsg(t('msg_set_saved'));
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function markActiveWorkoutCompleted() {
  const planVal = document.getElementById('planSelect').value;
  if (!planVal) return;
  const planId = parseInt(planVal, 10);
  const res = await apiFetch(`/plans/${planId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'completed' })
  });
  if (res.ok) {
    setMsg(t('msg_workout_completed'));
    await refreshAll();
  }
}

function renderGuidedPlayer() {
  const box = document.getElementById('guidedPlayerBox');
  const quickStartBox = document.getElementById('quickStartTemplatesBox');
  if (!box) return;

  const step = getNextGuidedStep();
  if (!step) {
    box.style.display = 'none';
    if (quickStartBox) quickStartBox.style.display = 'block';
    return;
  }

  if (quickStartBox) quickStartBox.style.display = 'none';
  box.style.display = 'block';

  if (step.completedAll) {
    box.innerHTML = `
      <div class="player-kicker">✓</div>
      <div class="player-ex-title">🎉 ${escapeHtml(t('player_done_title'))}</div>
      <div class="player-sub">${escapeHtml(t('player_done_sub'))}</div>
      <button type="button" class="btn-ok" onclick="markActiveWorkoutCompleted()">${escapeHtml(t('player_btn_complete'))}</button>
    `;
    return;
  }

  const kickerText = t('player_kicker', {
    exCur: step.exIndex,
    exTotal: step.exTotal,
    cur: step.currentSet,
    total: step.totalSets
  });

  const targetHints = [
    step.item.target_reps != null ? t('player_target_reps', { n: step.item.target_reps }) : null,
    step.item.target_seconds != null ? t('player_target_sec', { s: step.item.target_seconds }) : null,
    t('player_rest_plan', { s: step.restSeconds })
  ].filter(Boolean).join(' • ');

  const headerRow = `
    <div class="card-top">
      <div>
        <div class="player-kicker">${escapeHtml(kickerText)}</div>
        <div class="player-ex-title">${escapeHtml(step.exerciseName)}</div>
      </div>
      <button type="button" class="btn-tech" onclick="togglePlayerTech()">${escapeHtml(t('btn_technique'))}</button>
    </div>
    ${playerTechOpen ? buildTechniqueCardHtml(step.rawExerciseName) : ''}
  `;

  if (guidedPhase === 'active_set') {
    box.innerHTML = `
      ${headerRow}
      <div class="player-sub">${escapeHtml(targetHints)}</div>
      <div id="guidedClock" class="player-clock running">${formatMMSS(guidedSetElapsedSec)}</div>
      <button type="button" class="btn-big-stop" onclick="guidedFinishSet()">${escapeHtml(t('player_btn_finish_set'))}</button>
    `;
    return;
  }

  if (guidedPhase === 'resting_after_set') {
    const left = Math.max(0, Math.ceil((guidedRestEndMs - Date.now()) / 1000));
    const defaultReps = step.item.target_reps != null ? step.item.target_reps : '';
    const lastLog = findLastLogForExercise();
    const defaultWeight = lastLog && lastLog.weight_kg != null ? lastLog.weight_kg : '';

    box.innerHTML = `
      ${headerRow}
      <div id="guidedRestSub" class="player-sub">${escapeHtml(t('player_rest_running', { s: guidedSetElapsedSec }))}</div>
      <div id="guidedClock" class="player-clock resting">${formatMMSS(left)}</div>
      <div class="player-rest-form">
        <div class="row2">
          <input id="guidedRepsInput" type="number" value="${escapeHtml(defaultReps)}" placeholder="${escapeHtml(t('ph_reps'))}" />
          <input id="guidedWeightInput" type="number" step="0.5" value="${escapeHtml(defaultWeight)}" placeholder="${escapeHtml(t('ph_weight'))}" />
        </div>
        <button type="button" class="btn-big-start" onclick="guidedSaveAndNext()">${escapeHtml(t('player_btn_record_set'))}</button>
      </div>
    `;
    return;
  }

  box.innerHTML = `
    ${headerRow}
    <div class="player-sub">${escapeHtml(targetHints)}</div>
    <div id="guidedClock" class="player-clock">00:00</div>
    <button type="button" class="btn-big-start" onclick="guidedStartSet()">${escapeHtml(t('player_btn_start_set'))}</button>
  `;
}

function renderWorkoutTree() {
  const treeBox = document.getElementById('workoutTreeBox');
  if (!treeBox) return;

  const planVal = document.getElementById('planSelect').value;
  if (!planVal) {
    treeBox.innerHTML = '';
    return;
  }
  const planId = parseInt(planVal, 10);
  const items = planItemsCache.filter(it => Number(it.plan_id) === planId);
  if (!items.length) {
    treeBox.innerHTML = '';
    return;
  }

  const exMap = {};
  exercisesCache.forEach(e => { exMap[e.id] = exDisplayName(e.name); });

  const nextStep = getNextGuidedStep();
  const activeItemId = nextStep && !nextStep.completedAll ? nextStep.item.id : null;

  treeBox.innerHTML = `<h3>${escapeHtml(t('workout_tree_title'))}</h3>` + items.map((it, idx) => {
    const eName = exMap[it.exercise_id] || `#${it.exercise_id}`;
    const itemLogs = allLogsCache
      .filter(l => Number(l.plan_id) === planId && Number(l.exercise_id) === Number(it.exercise_id))
      .sort((a, b) => Number(a.set_number) - Number(b.set_number));

    const targetSets = it.target_sets != null ? Number(it.target_sets) : 0;
    const isDone = targetSets > 0 && itemLogs.length >= targetSets;
    const isActive = activeItemId === it.id;
    const cls = `tree-card ${isActive ? 'active-item' : ''} ${isDone ? 'done-item' : ''}`;

    const planMeta = [
      targetSets > 0 ? `${itemLogs.length}/${targetSets}` : `${itemLogs.length}`,
      it.target_reps != null ? t('reps_short', { n: it.target_reps }) : null,
      it.target_seconds != null ? t('sec_short', { s: it.target_seconds }) : null,
      t('rest_short', { s: it.rest_seconds ?? 90 })
    ].filter(Boolean).join(' • ');

    const logsHtml = itemLogs.length ? `
      <div class="tree-sets-list">
        ${itemLogs.map(l => {
          const line = [
            t('set_word', { n: l.set_number }),
            l.duration_seconds != null ? t('sec_short', { s: l.duration_seconds }) : null,
            l.reps != null ? t('reps_short', { n: l.reps }) : null,
            l.weight_kg != null ? t('kg_short', { w: l.weight_kg }) : null
          ].filter(Boolean).join(' • ');
          return `
            <div class="tree-set-chip">
              <span>✓ ${escapeHtml(line)}</span>
              <button type="button" class="btn-del" style="padding:2px 7px; font-size:11px;" onclick="deleteLog(${l.id})">✕</button>
            </div>
          `;
        }).join('')}
      </div>
    ` : '';

    return `
      <div class="${cls}">
        <div class="card-top">
          <div>
            <b>${idx + 1}. ${escapeHtml(eName)}</b><br>
            <small style="color:#94a3b8">${escapeHtml(planMeta)}</small>
          </div>
          <span class="badge ${isDone ? 'badge-completed' : (isActive ? 'badge-in_progress' : 'badge-planned')}">
            ${isDone ? 'DONE' : `${itemLogs.length}/${targetSets || '?'}`}
          </span>
        </div>
        ${logsHtml}
      </div>
    `;
  }).join('');
}

/* ==================== SPOTS & LEAFLET MAP ==================== */

function initSpotsMap() {
  if (leafletMap || typeof L === 'undefined') return;
  const mapEl = document.getElementById('spotsMap');
  if (!mapEl) return;

  leafletMap = L.map('spotsMap').setView([50.0647, 19.9450], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(leafletMap);

  spotsMarkersLayer = L.layerGroup().addTo(leafletMap);

  leafletMap.on('click', e => {
    setDraftCoords(e.latlng.lat, e.latlng.lng, false);
  });
}

function setDraftCoords(lat, lng, centerMap = true) {
  const latFixed = Number(lat).toFixed(6);
  const lngFixed = Number(lng).toFixed(6);
  document.getElementById('spotLat').value = latFixed;
  document.getElementById('spotLng').value = lngFixed;

  initSpotsMap();
  if (!leafletMap) return;

  if (draftMarker) {
    draftMarker.setLatLng([lat, lng]);
  } else {
    draftMarker = L.circleMarker([lat, lng], {
      radius: 9,
      color: '#f59e0b',
      fillColor: '#fbbf24',
      fillOpacity: 0.9
    }).addTo(leafletMap);
  }
  if (centerMap) {
    leafletMap.setView([lat, lng], 16);
  }
}

function fillMyGps() {
  if (!navigator.geolocation) {
    setMsg(t('msg_gps_err'));
    return;
  }
  setMsg(t('msg_gps_loading'));
  navigator.geolocation.getCurrentPosition(
    pos => {
      setDraftCoords(pos.coords.latitude, pos.coords.longitude, true);
      setMsg(t('msg_gps_ok'));
    },
    () => {
      setMsg(t('msg_gps_err'));
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

function toggleSpotEquipment(eqKey) {
  if (selectedSpotEquip.has(eqKey)) {
    selectedSpotEquip.delete(eqKey);
  } else {
    selectedSpotEquip.add(eqKey);
  }
  renderEquipmentChips();
}

function renderEquipmentChips() {
  const box = document.getElementById('spotEqChips');
  if (!box) return;
  box.innerHTML = EQUIPMENT_KEYS.map(key => {
    const active = selectedSpotEquip.has(key) ? 'active' : '';
    return `<button type="button" class="eq-chip ${active}" onclick="toggleSpotEquipment('${key}')">${escapeHtml(t('eq_' + key))}</button>`;
  }).join('');
}

function renderSpotsFilterSelect() {
  const sel = document.getElementById('spotFilterEq');
  if (!sel) return;
  const firstLabel = isPro() ? t('spots_filter_all') : t('spots_filter_pro');
  sel.innerHTML =
    `<option value="">${escapeHtml(firstLabel)}</option>` +
    EQUIPMENT_KEYS.map(key =>
      `<option value="${key}" ${filterSpotEquip === key ? 'selected' : ''}>${escapeHtml(t('eq_' + key))}</option>`
    ).join('');
}

function renderPlanSpotOptions() {
  const sel = document.getElementById('planSpotSelect');
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML =
    `<option value="">${escapeHtml(t('spot_none'))}</option>` +
    spotsCache.map(s => `<option value="${s.id}">📍 #${s.id} ${escapeHtml(s.title)}</option>`).join('');
  if (prev && spotsCache.some(s => String(s.id) === String(prev))) {
    sel.value = prev;
  }
}

function onSpotFilterChanged() {
  const sel = document.getElementById('spotFilterEq');
  if (!isPro()) {
    sel.value = '';
    filterSpotEquip = '';
    setMsg(t('err_pro_required'));
    openAccountModal();
    return;
  }
  filterSpotEquip = sel.value;
  renderSpots();
}

function jumpToSpotOnMap(lat, lng) {
  switchTab('spots');
  setTimeout(() => {
    focusSpotOnMap(lat, lng);
  }, 120);
}

function focusSpotOnMap(lat, lng) {
  initSpotsMap();
  if (!leafletMap) return;
  leafletMap.setView([lat, lng], 16);
  const el = document.getElementById('spotsMap');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function openSpotRoute(lat, lng) {
  if (!isPro()) {
    setMsg(t('err_pro_required'));
    openAccountModal();
    return;
  }
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  window.open(url, '_blank', 'noopener');
}

function renderSpots() {
  renderPlanSpotOptions();
  const filtered = filterSpotEquip
    ? spotsCache.filter(s => Array.isArray(s.equipment) && s.equipment.includes(filterSpotEquip))
    : spotsCache;

  if (spotsMarkersLayer && typeof L !== 'undefined') {
    spotsMarkersLayer.clearLayers();
    filtered.forEach(s => {
      const tagsText = (s.equipment || []).map(k => t('eq_' + k)).join(', ');
      const marker = L.marker([s.lat, s.lng]);
      marker.bindPopup(`<b>${escapeHtml(s.title)}</b>${tagsText ? '<br>' + escapeHtml(tagsText) : ''}`);
      marker.addTo(spotsMarkersLayer);
    });
  }

  const listEl = document.getElementById('spotsList');
  if (!listEl) return;

  listEl.innerHTML = filtered.length ? filtered.map(s => {
    const tagsHtml = (s.equipment || []).map(k =>
      `<span class="spot-tag">${escapeHtml(t('eq_' + k))}</span>`
    ).join('');

    return `
      <div class="card">
        <div class="card-top">
          <div>
            <b>#${s.id} ${escapeHtml(s.title)}</b><br>
            <small style="color:#94a3b8">${Number(s.lat).toFixed(5)}, ${Number(s.lng).toFixed(5)}${s.notes ? ' • ' + escapeHtml(s.notes) : ''}</small>
            ${tagsHtml ? `<div class="spot-tags">${tagsHtml}</div>` : ''}
          </div>
          <div class="actions">
            <button type="button" class="btn-plan" onclick="focusSpotOnMap(${s.lat}, ${s.lng})">${escapeHtml(t('btn_focus_map'))}</button>
            <button type="button" class="btn-route" onclick="openSpotRoute(${s.lat}, ${s.lng})">${escapeHtml(t('btn_route'))}${isPro() ? '' : ' PRO'}</button>
            ${s.is_mine ? `<button type="button" class="btn-del" onclick="deleteSpot(${s.id})">${escapeHtml(t('delete_btn'))}</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('') : `<div class="card"><small style="color:#94a3b8">${escapeHtml(t('spots_empty'))}</small></div>`;
}

async function loadSpots() {
  const res = await apiFetch('/spots');
  if (!res.ok) return;
  spotsCache = await res.json();
  renderSpots();
}

async function addSpot() {
  const title = document.getElementById('spotTitle').value.trim();
  const latVal = document.getElementById('spotLat').value.trim();
  const lngVal = document.getElementById('spotLng').value.trim();
  const notes = document.getElementById('spotNotes').value.trim();

  if (!title) return;
  if (!latVal || !lngVal) {
    setMsg(t('msg_spot_coords_req'));
    return;
  }

  const res = await apiFetch('/spots', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      lat: parseFloat(latVal),
      lng: parseFloat(lngVal),
      equipment: Array.from(selectedSpotEquip),
      notes: notes || null
    })
  });

  if (res.ok) {
    const created = await res.json();
    document.getElementById('spotTitle').value = '';
    document.getElementById('spotNotes').value = '';
    if (draftMarker && leafletMap) {
      leafletMap.removeLayer(draftMarker);
      draftMarker = null;
    }
    setMsg(t('msg_spot_added'));
    await loadSpots();
    focusSpotOnMap(created.lat, created.lng);
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function deleteSpot(id) {
  const res = await apiFetch(`/spots/${id}`, { method: 'DELETE' });
  if (res.ok) {
    setMsg(t('msg_spot_deleted', { id }));
    await loadSpots();
    await loadPlansAndExercises();
  }
}

/* ==================== WORKOUT, PLANS, LOGS ==================== */

function exportCsv() {
  if (!isPro()) {
    setMsg(t('err_pro_required'));
    openAccountModal();
    return;
  }
  const filterPlanId = document.getElementById('filterPlanSelect').value;
  const params = new URLSearchParams({
    lang: currentLang,
    token: authToken
  });
  if (filterPlanId) params.set('plan_id', filterPlanId);
  window.location.href = `/export/csv?${params.toString()}`;
  setMsg(t('csv_started'));
}

function formatMMSS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function beepDone() {
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [0, 0.22].forEach(offset => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.14);
    });
  } catch (_) {}
}

function stopAllTimers() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerMode = 'idle';
  document.getElementById('timerModeLabel').textContent = t('timer_stopped');
  document.getElementById('swBtn').textContent = t('stopwatch');
  document.getElementById('timerDisplay').classList.remove('timer-done');
}

function startRest(seconds) {
  stopAllTimers();
  lastRestDuration = seconds;
  timerMode = 'rest';
  restEndMs = Date.now() + seconds * 1000;
  document.getElementById('timerModeLabel').textContent = t('timer_rest_fmt', { s: seconds });
  document.getElementById('timerDisplay').textContent = formatMMSS(seconds);

  timerInterval = setInterval(() => {
    const left = Math.ceil((restEndMs - Date.now()) / 1000);
    if (left <= 0) {
      stopAllTimers();
      document.getElementById('timerDisplay').textContent = '00:00';
      document.getElementById('timerDisplay').classList.add('timer-done');
      document.getElementById('timerModeLabel').textContent = t('timer_done');
      beepDone();
    } else {
      document.getElementById('timerDisplay').textContent = formatMMSS(left);
    }
  }, 250);
}

function toggleStopwatch() {
  if (timerMode === 'sw') {
    clearInterval(timerInterval);
    timerInterval = null;
    timerMode = 'idle';
    document.getElementById('swBtn').textContent = t('resume');
    document.getElementById('timerModeLabel').textContent = t('timer_pause_fmt', { s: swElapsedSec });
    return;
  }
  if (timerMode === 'rest') {
    stopAllTimers();
    swElapsedSec = 0;
  }
  timerMode = 'sw';
  swStartMs = Date.now() - swElapsedSec * 1000;
  document.getElementById('swBtn').textContent = t('pause');
  document.getElementById('timerModeLabel').textContent = t('timer_running');
  document.getElementById('timerDisplay').classList.remove('timer-done');

  timerInterval = setInterval(() => {
    swElapsedSec = Math.floor((Date.now() - swStartMs) / 1000);
    document.getElementById('timerDisplay').textContent = formatMMSS(swElapsedSec);
  }, 250);
}

function useStopwatchAsDuration() {
  if (swElapsedSec <= 0) {
    setMsg(t('msg_start_sw'));
    return;
  }
  document.getElementById('durationSec').value = swElapsedSec;
  setMsg(t('msg_sw_applied', { s: swElapsedSec }));
  swElapsedSec = 0;
  stopAllTimers();
  document.getElementById('timerDisplay').textContent = '00:00';
  document.getElementById('swBtn').textContent = t('stopwatch');
}

function setMsg(text) {
  document.getElementById('msg').textContent = text || '';
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function computeNextSetNumber() {
  const planVal = document.getElementById('planSelect').value;
  const exVal = document.getElementById('exerciseSelect').value;
  if (!exVal) return 1;

  const exId = parseInt(exVal, 10);
  const planId = planVal ? parseInt(planVal, 10) : null;

  let matching = allLogsCache.filter(l => l.exercise_id === exId);
  if (planId !== null) {
    const inPlan = matching.filter(l => l.plan_id === planId);
    if (inPlan.length) matching = inPlan;
  }
  if (!matching.length) return 1;

  const maxSet = Math.max(...matching.map(l => Number(l.set_number) || 0));
  return maxSet + 1;
}

function findLastLogForExercise() {
  const planVal = document.getElementById('planSelect').value;
  const exVal = document.getElementById('exerciseSelect').value;
  if (!exVal) return null;

  const exId = parseInt(exVal, 10);
  const planId = planVal ? parseInt(planVal, 10) : null;

  let matching = allLogsCache.filter(l => l.exercise_id === exId);
  if (planId !== null) {
    const inPlan = matching.filter(l => l.plan_id === planId);
    if (inPlan.length) matching = inPlan;
  }
  if (!matching.length) return null;

  return [...matching].sort((a, b) => Number(b.id) - Number(a.id))[0];
}

function renderExerciseProgressChart(logs) {
  const chartBox = document.getElementById('exerciseChartBox');
  if (!chartBox) return;
  if (!logs || logs.length < 2) {
    chartBox.style.display = 'none';
    return;
  }

  if (!isPro()) {
    chartBox.style.display = 'block';
    chartBox.className = 'pro-lock-card';
    chartBox.innerHTML = `
      <span>🔒 ${escapeHtml(t('pro_chart_locked'))}</span>
      <button type="button" class="btn-pro" onclick="openAccountModal()">${escapeHtml(t('pro_unlock_btn'))}</button>
    `;
    return;
  }

  chartBox.className = 'chart-card';
  const ordered = [...logs].sort((a, b) => Number(a.id) - Number(b.id)).slice(-10);
  const hasWeight = ordered.some(l => l.weight_kg != null && Number(l.weight_kg) > 0);
  const hasReps = ordered.some(l => l.reps != null && Number(l.reps) > 0);

  let metricLabel = t('chart_metric_sec');
  let values = ordered.map(l => Number(l.duration_seconds) || 0);
  if (hasWeight) {
    metricLabel = t('chart_metric_weight');
    values = ordered.map(l => Number(l.weight_kg) || 0);
  } else if (hasReps) {
    metricLabel = t('chart_metric_reps');
    values = ordered.map(l => Number(l.reps) || 0);
  }

  const maxVal = Math.max(...values, 1);
  chartBox.style.display = 'block';
  chartBox.innerHTML = `
    <div class="chart-header">
      <b>${escapeHtml(t('chart_title'))}</b>
      <span>${escapeHtml(metricLabel)}</span>
    </div>
    <div class="chart-bars">
      ${ordered.map((l, idx) => {
        const v = values[idx];
        const pct = Math.max(8, Math.round((v / maxVal) * 100));
        return `
          <div class="chart-col">
            <div class="chart-val">${v}</div>
            <div class="chart-bar" style="height:${pct}%"></div>
            <div class="chart-lbl">#${l.set_number}</div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderExerciseStats() {
  const box = document.getElementById('exerciseStatsBox');
  const exVal = document.getElementById('exerciseSelect').value;
  if (!exVal) {
    box.innerHTML = escapeHtml(t('pr_choose'));
    renderExerciseProgressChart([]);
    return;
  }
  const exId = parseInt(exVal, 10);
  const logs = allLogsCache.filter(l => Number(l.exercise_id) === exId);
  renderExerciseProgressChart(logs);

  if (!logs.length) {
    box.innerHTML = escapeHtml(t('pr_empty'));
    return;
  }

  const totalSets = logs.length;
  const totalReps = logs.reduce((s, l) => s + (l.reps != null ? Number(l.reps) : 0), 0);

  let maxWeight = null;
  let maxWeightReps = null;
  let maxReps = null;
  let maxSec = null;
  let bestSetTon = null;

  logs.forEach(l => {
    const w = l.weight_kg != null ? Number(l.weight_kg) : null;
    const r = l.reps != null ? Number(l.reps) : null;
    const d = l.duration_seconds != null ? Number(l.duration_seconds) : null;

    if (w !== null && (maxWeight === null || w > maxWeight || (w === maxWeight && (r || 0) > (maxWeightReps || 0)))) {
      maxWeight = w;
      maxWeightReps = r;
    }
    if (r !== null && (maxReps === null || r > maxReps)) {
      maxReps = r;
    }
    if (d !== null && (maxSec === null || d > maxSec)) {
      maxSec = d;
    }
    if (w !== null && r !== null) {
      const ton = w * r;
      if (bestSetTon === null || ton > bestSetTon) bestSetTon = ton;
    }
  });

  const lines = [`<b>${escapeHtml(t('pr_prefix'))}</b> ${t('pr_sets', { n: totalSets })}`];
  if (totalReps > 0) lines.push(t('pr_reps', { n: totalReps }));
  if (maxWeight !== null) {
    lines.push(`${t('pr_max_w', { w: maxWeight })}${maxWeightReps != null ? ` (${t('reps_short', { n: maxWeightReps })})` : ''}`);
  }
  if (maxReps !== null) {
    lines.push(t('pr_max_r', { n: maxReps }));
  }
  if (maxSec !== null) {
    lines.push(t('pr_max_s', { s: maxSec }));
  }
  if (bestSetTon !== null) {
    lines.push(t('pr_best_ton', { t: Math.round(bestSetTon * 10) / 10 }));
  }

  box.innerHTML = lines.join(' • ');
}

function buildSummaryHtml(logs) {
  const setsCount = logs.length;
  const totalReps = logs.reduce((acc, l) => acc + (l.reps != null ? Number(l.reps) : 0), 0);
  const totalVolume = logs.reduce((acc, l) => {
    if (l.reps != null && l.weight_kg != null) {
      return acc + Number(l.reps) * Number(l.weight_kg);
    }
    return acc;
  }, 0);
  const totalDuration = logs.reduce((acc, l) => acc + (l.duration_seconds != null ? Number(l.duration_seconds) : 0), 0);

  const parts = [
    t('sum_sets', { n: setsCount }),
    t('sum_reps', { n: totalReps }),
    t('sum_vol', { v: Math.round(totalVolume * 10) / 10 })
  ];
  if (totalDuration > 0) {
    parts.push(t('sum_time', { s: totalDuration }));
  }
  return parts.join(' • ');
}

function renderActivePlanLogs() {
  const planVal = document.getElementById('planSelect').value;
  const planId = planVal ? parseInt(planVal, 10) : null;
  const filtered = planId !== null
    ? allLogsCache.filter(l => Number(l.plan_id) === planId)
    : allLogsCache.slice(0, 10);

  document.getElementById('activePlanSummary').innerHTML = buildSummaryHtml(filtered);

  const exMap = {};
  exercisesCache.forEach(e => { exMap[e.id] = exDisplayName(e.name); });

  document.getElementById('activePlanLogs').innerHTML = filtered.length ? filtered.map(l => {
    const eName = exMap[l.exercise_id] || `#${l.exercise_id}`;
    const details = [
      t('set_word', { n: l.set_number }),
      l.reps != null ? t('reps_short', { n: l.reps }) : null,
      l.weight_kg != null ? t('kg_short', { w: l.weight_kg }) : null,
      l.duration_seconds != null ? t('sec_short', { s: l.duration_seconds }) : null
    ].filter(Boolean).join(' • ');

    return `
      <div class="card">
        <div class="card-top">
          <div>
            <b>${escapeHtml(eName)}</b> — ${escapeHtml(details)}
            ${l.notes ? `<br><small style="color:#94a3b8">${escapeHtml(l.notes)}</small>` : ''}
          </div>
          <button class="btn-del" onclick="deleteLog(${l.id})">${escapeHtml(t('delete_btn'))}</button>
        </div>
      </div>
    `;
  }).join('') : `<div class="card"><small style="color:#94a3b8">${escapeHtml(t('no_sets_active'))}</small></div>`;
}

function onSelectionChanged() {
  const step = getNextGuidedStep();
  if (step && !step.completedAll) {
    document.getElementById('exerciseSelect').value = String(step.item.exercise_id);
  }
  document.getElementById('setNumber').value = computeNextSetNumber();
  renderGuidedPlayer();
  renderWorkoutTree();
  renderManualTechBox();
  renderExerciseStats();
  renderActivePlanLogs();
}

function usePlanItemInLog(planId, exerciseId, targetReps, targetSeconds) {
  resetGuidedState();
  document.getElementById('planSelect').value = String(planId);
  document.getElementById('exerciseSelect').value = String(exerciseId);
  document.getElementById('setNumber').value = computeNextSetNumber();
  document.getElementById('reps').value = targetReps != null ? targetReps : '';
  document.getElementById('durationSec').value = targetSeconds != null ? targetSeconds : '';
  document.getElementById('weightKg').value = '';
  document.getElementById('logNotes').value = '';
  renderGuidedPlayer();
  renderWorkoutTree();
  renderManualTechBox();
  renderExerciseStats();
  renderActivePlanLogs();
  setMsg(t('msg_item_loaded'));
  switchTab('workout');
}

function repeatLastLog() {
  const last = findLastLogForExercise();
  if (!last) {
    setMsg(t('msg_no_prev'));
    return;
  }
  document.getElementById('setNumber').value = computeNextSetNumber();
  document.getElementById('reps').value = last.reps ?? '';
  document.getElementById('weightKg').value = last.weight_kg ?? '';
  document.getElementById('durationSec').value = last.duration_seconds ?? '';
  document.getElementById('logNotes').value = last.notes ?? '';
  setMsg(t('msg_prev_applied', { n: last.set_number }));
}

function renderSummary(logs) {
  document.getElementById('logsSummary').innerHTML = buildSummaryHtml(logs);
}

function togglePlanItems(id) {
  openPlanItemsId = openPlanItemsId === id ? null : id;
  renderPlans();
}

async function clonePlan(id) {
  if (!isPro()) {
    setMsg(t('err_pro_required'));
    openAccountModal();
    return;
  }
  const res = await apiFetch(`/plans/${id}/clone`, { method: 'POST' });
  if (res.ok) {
    const cloned = await res.json();
    openPlanItemsId = cloned.id;
    resetGuidedState();
    await refreshAll();
    document.getElementById('planSelect').value = String(cloned.id);
    document.getElementById('filterPlanSelect').value = String(cloned.id);
    onSelectionChanged();
    await loadLogs();
    setMsg(t('msg_cloned', { id: cloned.id, title: cloned.title }));
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function addPlanItem(planId) {
  const exVal = document.getElementById(`piEx_${planId}`).value;
  if (!exVal) {
    setMsg(t('msg_add_ex_first'));
    return;
  }
  const setsVal = document.getElementById(`piSets_${planId}`).value;
  const repsVal = document.getElementById(`piReps_${planId}`).value;
  const secVal = document.getElementById(`piSec_${planId}`).value;
  const restVal = document.getElementById(`piRest_${planId}`).value;
  const notesVal = document.getElementById(`piNotes_${planId}`).value.trim();

  const existingCount = planItemsCache.filter(x => Number(x.plan_id) === Number(planId)).length;

  const res = await apiFetch('/plan-items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      plan_id: planId,
      exercise_id: parseInt(exVal, 10),
      sort_order: existingCount + 1,
      target_sets: setsVal ? parseInt(setsVal, 10) : 3,
      target_reps: repsVal ? parseInt(repsVal, 10) : null,
      target_seconds: secVal ? parseInt(secVal, 10) : null,
      rest_seconds: restVal !== '' ? parseInt(restVal, 10) : 90,
      notes: notesVal || null
    })
  });
  if (res.ok) {
    setMsg(t('msg_item_added'));
    await loadPlansAndExercises();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function deletePlanItem(itemId) {
  const res = await apiFetch(`/plan-items/${itemId}`, { method: 'DELETE' });
  if (res.ok) {
    setMsg(t('msg_item_deleted'));
    await loadPlansAndExercises();
  }
}

function startEditPlan(id) {
  editingPlanId = id;
  renderPlans();
}

function cancelEditPlan() {
  editingPlanId = null;
  renderPlans();
}

async function saveEditPlan(id) {
  const title = document.getElementById(`editPlanTitle_${id}`).value.trim();
  const status = document.getElementById(`editPlanStatus_${id}`).value;
  const spotVal = document.getElementById(`editPlanSpot_${id}`).value;
  const notes = document.getElementById(`editPlanNotes_${id}`).value.trim();

  const res = await apiFetch(`/plans/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: title || null,
      status: status || null,
      spot_id: spotVal ? parseInt(spotVal, 10) : null,
      clear_spot: spotVal === '',
      notes: notes || null
    })
  });
  if (res.ok) {
    editingPlanId = null;
    setMsg(t('msg_plan_updated', { id }));
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

function renderPlans() {
  const exMap = {};
  exercisesCache.forEach(e => { exMap[e.id] = exDisplayName(e.name); });

  document.getElementById('plans').innerHTML = plansCache.map(p => {
    const items = planItemsCache.filter(it => Number(it.plan_id) === Number(p.id));
    const badgeCls = `badge badge-${escapeHtml(p.status)}`;

    const spotLinkHtml = p.spot_title
      ? `<br><small style="color:#34d399; cursor:pointer;" onclick="jumpToSpotOnMap(${p.spot_lat}, ${p.spot_lng})">📍 ${escapeHtml(t('spot_pin_prefix'))} ${escapeHtml(p.spot_title)}</small>`
      : '';

    const itemsBox = openPlanItemsId === p.id ? `
      <div class="edit-box">
        <b>${escapeHtml(t('program_header'))}</b>
        ${items.length ? items.map((it, idx) => {
          const eName = exMap[it.exercise_id] || `#${it.exercise_id}`;
          const doneCount = allLogsCache.filter(
            l => Number(l.plan_id) === Number(p.id) && Number(l.exercise_id) === Number(it.exercise_id)
          ).length;
          const targetSets = it.target_sets != null ? Number(it.target_sets) : 0;
          const pct = targetSets > 0 ? Math.min(100, Math.round((doneCount / targetSets) * 100)) : 0;

          const targetParts = [
            it.target_sets != null ? `${doneCount}/${it.target_sets}` : (doneCount ? t('sets_short', { n: doneCount }) : null),
            it.target_reps != null ? t('reps_short', { n: it.target_reps }) : null,
            it.target_seconds != null ? t('sec_short', { s: it.target_seconds }) : null,
            t('rest_short', { s: it.rest_seconds ?? 90 }),
            it.notes || null
          ].filter(Boolean).join(' • ');

          return `
            <div class="plan-item-row">
              <div class="plan-item-top">
                <div>
                  <b>${idx + 1}. ${escapeHtml(eName)}</b>
                  ${targetParts ? `<br><small style="color:#94a3b8">${escapeHtml(targetParts)}</small>` : ''}
                </div>
                <div class="actions">
                  <button type="button" class="btn-ok" style="width:auto; padding:6px 10px; font-size:12px; margin:0;"
                    onclick="usePlanItemInLog(${p.id}, ${it.exercise_id}, ${it.target_reps ?? 'null'}, ${it.target_seconds ?? 'null'})">${escapeHtml(t('to_set_btn'))}</button>
                  <button type="button" class="btn-del" onclick="deletePlanItem(${it.id})">✕</button>
                </div>
              </div>
              ${targetSets > 0 ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
            </div>
          `;
        }).join('') : `<div style="margin-top:6px;"><small style="color:#94a3b8">${escapeHtml(t('program_empty'))}</small></div>`}

        <div style="margin-top:10px;">
          <select id="piEx_${p.id}">
            ${exercisesCache.length
              ? exercisesCache.map(e => `<option value="${e.id}">#${e.id} ${escapeHtml(exDisplayName(e.name))}</option>`).join('')
              : `<option value="">${escapeHtml(t('no_exercises'))}</option>`}
          </select>
          <div class="row4">
            <input id="piSets_${p.id}" type="number" value="3" placeholder="${escapeHtml(t('ph_sets_short'))}" />
            <input id="piReps_${p.id}" type="number" placeholder="${escapeHtml(t('ph_reps_short'))}" />
            <input id="piSec_${p.id}" type="number" placeholder="${escapeHtml(t('ph_sec_short'))}" />
            <input id="piRest_${p.id}" type="number" value="90" placeholder="${escapeHtml(t('ph_rest_short'))}" />
          </div>
          <input id="piNotes_${p.id}" placeholder="${escapeHtml(t('ph_item_note'))}" />
          <button type="button" class="btn-sec" onclick="addPlanItem(${p.id})">${escapeHtml(t('add_to_workout'))}</button>
        </div>
      </div>
    ` : '';

    const spotSelectOptions =
      `<option value="" ${p.spot_id == null ? 'selected' : ''}>${escapeHtml(t('spot_none'))}</option>` +
      spotsCache.map(s =>
        `<option value="${s.id}" ${Number(p.spot_id) === Number(s.id) ? 'selected' : ''}>📍 #${s.id} ${escapeHtml(s.title)}</option>`
      ).join('');

    const editBox = editingPlanId === p.id ? `
      <div class="edit-box">
        <input id="editPlanTitle_${p.id}" value="${escapeHtml(p.title)}" placeholder="${escapeHtml(t('ph_workout_title'))}" />
        <select id="editPlanStatus_${p.id}">
          <option value="planned" ${p.status === 'planned' ? 'selected' : ''}>planned</option>
          <option value="in_progress" ${p.status === 'in_progress' ? 'selected' : ''}>in_progress</option>
          <option value="completed" ${p.status === 'completed' ? 'selected' : ''}>completed</option>
        </select>
        <select id="editPlanSpot_${p.id}">${spotSelectOptions}</select>
        <input id="editPlanNotes_${p.id}" value="${escapeHtml(p.notes ?? '')}" placeholder="${escapeHtml(t('ph_note'))}" />
        <div class="row2">
          <button type="button" class="btn-sec" onclick="cancelEditPlan()">${escapeHtml(t('cancel_btn'))}</button>
          <button type="button" onclick="saveEditPlan(${p.id})">${escapeHtml(t('save_btn'))}</button>
        </div>
      </div>
    ` : '';

    return `
      <div class="card">
        <div class="card-top">
          <div>
            <b>#${p.id} ${escapeHtml(p.title)}</b> <span class="${badgeCls}">${escapeHtml(p.status)}</span><br>
            <small style="color:#94a3b8">${escapeHtml(p.scheduled_date)}${p.notes ? ' • ' + escapeHtml(p.notes) : ''}</small>
            ${spotLinkHtml}
          </div>
          <div class="actions">
            <button class="btn-plan" onclick="togglePlanItems(${p.id})">${escapeHtml(t('plan_btn', { n: items.length }))}</button>
            <button class="btn-copy" onclick="clonePlan(${p.id})">${escapeHtml(isPro() ? t('copy_btn') : t('copy_btn_pro'))}</button>
            <button class="btn-edit" onclick="startEditPlan(${p.id})">${escapeHtml(t('edit_btn'))}</button>
            <button class="btn-del" onclick="deletePlan(${p.id})">${escapeHtml(t('delete_btn'))}</button>
          </div>
        </div>
        ${itemsBox}
        ${editBox}
      </div>
    `;
  }).join('');
}

function startEditExercise(id) {
  editingExerciseId = id;
  renderExercises();
}

function cancelEditExercise() {
  editingExerciseId = null;
  renderExercises();
}

async function saveEditExercise(id) {
  const name = document.getElementById(`editExName_${id}`).value.trim();
  const category = document.getElementById(`editExCategory_${id}`).value.trim();
  const notes = document.getElementById(`editExNotes_${id}`).value.trim();

  const res = await apiFetch(`/exercises/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: name || null,
      category: category || null,
      notes: notes || null
    })
  });
  if (res.ok) {
    editingExerciseId = null;
    setMsg(t('msg_ex_updated', { id }));
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

function renderExercises() {
  document.getElementById('exercisesList').innerHTML = exercisesCache.map(e => {
    const dispName = exDisplayName(e.name);
    const editBox = editingExerciseId === e.id ? `
      <div class="edit-box">
        <input id="editExName_${e.id}" value="${escapeHtml(dispName)}" placeholder="${escapeHtml(t('ph_ex_name'))}" />
        <div class="row2">
          <input id="editExCategory_${e.id}" value="${escapeHtml(e.category ?? '')}" placeholder="${escapeHtml(t('ph_ex_cat'))}" />
          <input id="editExNotes_${e.id}" value="${escapeHtml(e.notes ?? '')}" placeholder="${escapeHtml(t('ph_ex_note'))}" />
        </div>
        <div class="row2">
          <button type="button" class="btn-sec" onclick="cancelEditExercise()">${escapeHtml(t('cancel_btn'))}</button>
          <button type="button" onclick="saveEditExercise(${e.id})">${escapeHtml(t('save_btn'))}</button>
        </div>
      </div>
    ` : '';

    return `
      <div class="card">
        <div class="card-top">
          <div>
            <b>#${e.id} ${escapeHtml(dispName)}</b>
            ${e.category ? `<small style="color:#94a3b8"> • ${escapeHtml(e.category)}</small>` : ''}
            ${e.notes ? `<br><small style="color:#94a3b8">${escapeHtml(e.notes)}</small>` : ''}
          </div>
          <div class="actions">
            <button class="btn-edit" onclick="startEditExercise(${e.id})">${escapeHtml(t('edit_btn'))}</button>
            <button class="btn-del" onclick="deleteExercise(${e.id})">${escapeHtml(t('delete_btn'))}</button>
          </div>
        </div>
        ${editBox}
      </div>
    `;
  }).join('');
}

async function loadPlansAndExercises() {
  const prevPlan = document.getElementById('planSelect').value;
  const prevEx = document.getElementById('exerciseSelect').value;
  const prevFilter = document.getElementById('filterPlanSelect').value;

  const [plansRes, exRes, itemsRes, allLogsRes] = await Promise.all([
    apiFetch('/plans'),
    apiFetch('/exercises'),
    apiFetch('/plan-items'),
    apiFetch('/logs?sort=newest')
  ]);
  if (!plansRes.ok) return;

  plansCache = await plansRes.json();
  exercisesCache = await exRes.json();
  planItemsCache = await itemsRes.json();
  allLogsCache = await allLogsRes.json();

  updateTierUI();
  renderPlans();
  renderExercises();

  document.getElementById('planSelect').innerHTML =
    `<option value="">${escapeHtml(t('no_workout'))}</option>` +
    plansCache.map(p => {
      const sp = p.spot_title ? ` (📍 ${p.spot_title})` : '';
      return `<option value="${p.id}">#${p.id} ${escapeHtml(p.title + sp)}</option>`;
    }).join('');
  if (prevPlan && plansCache.some(p => String(p.id) === String(prevPlan))) {
    document.getElementById('planSelect').value = prevPlan;
  } else {
    const activePlan = plansCache.find(p => p.status === 'in_progress') || plansCache[0];
    if (activePlan) {
      document.getElementById('planSelect').value = String(activePlan.id);
    }
  }

  document.getElementById('filterPlanSelect').innerHTML =
    `<option value="">${escapeHtml(t('all_workouts'))}</option>` +
    plansCache.map(p => `<option value="${p.id}">#${p.id} ${escapeHtml(p.title)}</option>`).join('');
  if (prevFilter) document.getElementById('filterPlanSelect').value = prevFilter;

  document.getElementById('exerciseSelect').innerHTML = exercisesCache.length
    ? exercisesCache.map(e =>
        `<option value="${e.id}">#${e.id} ${escapeHtml(exDisplayName(e.name))}${e.category ? ' (' + escapeHtml(e.category) + ')' : ''}</option>`
      ).join('')
    : `<option value="">${escapeHtml(t('add_ex_first_opt'))}</option>`;
  if (prevEx && exercisesCache.some(e => String(e.id) === String(prevEx))) {
    document.getElementById('exerciseSelect').value = prevEx;
  }

  onSelectionChanged();
}

function startEditLog(id) {
  editingLogId = id;
  loadLogs();
}

function cancelEditLog() {
  editingLogId = null;
  loadLogs();
}

async function saveEditLog(id) {
  const planVal = document.getElementById(`editPlan_${id}`).value;
  const setNum = parseInt(document.getElementById(`editSet_${id}`).value || '1', 10);
  const repsVal = document.getElementById(`editReps_${id}`).value;
  const weightVal = document.getElementById(`editWeight_${id}`).value;
  const durVal = document.getElementById(`editDur_${id}`).value;
  const notesVal = document.getElementById(`editNotes_${id}`).value.trim();

  const payload = {
    plan_id: planVal ? parseInt(planVal, 10) : null,
    clear_plan: planVal === '',
    set_number: setNum,
    reps: repsVal ? parseInt(repsVal, 10) : null,
    weight_kg: weightVal ? parseFloat(weightVal) : null,
    duration_seconds: durVal ? parseInt(durVal, 10) : null,
    notes: notesVal || null
  };

  const res = await apiFetch(`/logs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    editingLogId = null;
    setMsg(t('msg_set_updated', { id }));
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function loadLogs() {
  const filterPlanId = document.getElementById('filterPlanSelect').value;
  const sortVal = document.getElementById('sortLogsSelect').value || 'newest';
  const params = new URLSearchParams({ sort: sortVal });
  if (filterPlanId) params.set('plan_id', filterPlanId);

  const res = await apiFetch(`/logs?${params.toString()}`);
  if (!res.ok) return;
  const logs = await res.json();
  renderSummary(logs);

  const planMap = {};
  plansCache.forEach(p => {
    planMap[p.id] = p.spot_title ? `${p.title} (📍 ${p.spot_title})` : p.title;
  });
  const exMap = {};
  exercisesCache.forEach(e => { exMap[e.id] = exDisplayName(e.name); });

  document.getElementById('logs').innerHTML = logs.length ? logs.map(l => {
    const pName = l.plan_id ? (planMap[l.plan_id] || `#${l.plan_id}`) : t('no_workout');
    const eName = exMap[l.exercise_id] || `#${l.exercise_id}`;
    const details = [
      t('set_word', { n: l.set_number }),
      l.reps != null ? t('reps_short', { n: l.reps }) : null,
      l.weight_kg != null ? t('kg_short', { w: l.weight_kg }) : null,
      l.duration_seconds != null ? t('sec_short', { s: l.duration_seconds }) : null
    ].filter(Boolean).join(' • ');

    const planOptions =
      `<option value="" ${l.plan_id == null ? 'selected' : ''}>${escapeHtml(t('no_workout'))}</option>` +
      plansCache.map(p =>
        `<option value="${p.id}" ${Number(l.plan_id) === Number(p.id) ? 'selected' : ''}>#${p.id} ${escapeHtml(p.title)}</option>`
      ).join('');

    const editForm = editingLogId === l.id ? `
      <div class="edit-box">
        <select id="editPlan_${l.id}">${planOptions}</select>
        <div class="row2">
          <input id="editSet_${l.id}" type="number" value="${escapeHtml(l.set_number)}" placeholder="${escapeHtml(t('ph_set'))}" />
          <input id="editReps_${l.id}" type="number" value="${l.reps ?? ''}" placeholder="${escapeHtml(t('ph_reps'))}" />
        </div>
        <div class="row2">
          <input id="editWeight_${l.id}" type="number" step="0.5" value="${l.weight_kg ?? ''}" placeholder="${escapeHtml(t('ph_weight'))}" />
          <input id="editDur_${l.id}" type="number" value="${l.duration_seconds ?? ''}" placeholder="${escapeHtml(t('ph_duration'))}" />
        </div>
        <input id="editNotes_${l.id}" value="${escapeHtml(l.notes ?? '')}" placeholder="${escapeHtml(t('ph_note'))}" />
        <div class="row2">
          <button type="button" class="btn-sec" onclick="cancelEditLog()">${escapeHtml(t('cancel_btn'))}</button>
          <button type="button" onclick="saveEditLog(${l.id})">${escapeHtml(t('save_btn'))}</button>
        </div>
      </div>
    ` : '';

    return `
      <div class="card">
        <div class="card-top">
          <div>
            <b>${escapeHtml(eName)}</b> — ${escapeHtml(details)}<br>
            <small style="color:#94a3b8">${escapeHtml(pName)}${l.notes ? ' • ' + escapeHtml(l.notes) : ''}</small>
          </div>
          <div class="actions">
            <button class="btn-edit" onclick="startEditLog(${l.id})">${escapeHtml(t('edit_btn'))}</button>
            <button class="btn-del" onclick="deleteLog(${l.id})">${escapeHtml(t('delete_btn'))}</button>
          </div>
        </div>
        ${editForm}
      </div>
    `;
  }).join('') : `<div class="card"><small style="color:#94a3b8">${escapeHtml(t('no_records'))}</small></div>`;
}

async function refreshAll() {
  await loadTemplates();
  await loadSpots();
  await loadPlansAndExercises();
  await loadLogs();
}

async function addPlan() {
  const title = document.getElementById('title').value.trim();
  if (!title) return;
  const spotVal = document.getElementById('planSpotSelect').value;
  const res = await apiFetch('/plans', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      status: 'in_progress',
      spot_id: spotVal ? parseInt(spotVal, 10) : null
    })
  });
  if (res.ok) {
    const created = await res.json();
    openPlanItemsId = created.id;
    document.getElementById('title').value = '';
    setMsg(t('msg_plan_added'));
    await refreshAll();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
    if (res.status === 403) openAccountModal();
  }
}

async function deletePlan(id) {
  const res = await apiFetch(`/plans/${id}`, { method: 'DELETE' });
  if (res.ok) {
    if (editingPlanId === id) editingPlanId = null;
    if (openPlanItemsId === id) openPlanItemsId = null;
    if (document.getElementById('filterPlanSelect').value === String(id)) {
      document.getElementById('filterPlanSelect').value = '';
    }
    setMsg(t('msg_plan_deleted', { id }));
    await refreshAll();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function addExercise() {
  const name = document.getElementById('exName').value.trim();
  if (!name) return;
  const category = document.getElementById('exCategory').value.trim() || null;
  const notes = document.getElementById('exNotes').value.trim() || null;
  const res = await apiFetch('/exercises', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, category, notes })
  });
  if (res.ok) {
    document.getElementById('exName').value = '';
    document.getElementById('exCategory').value = '';
    document.getElementById('exNotes').value = '';
    setMsg(t('msg_ex_added'));
    await refreshAll();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
    if (res.status === 403) openAccountModal();
  }
}

async function deleteExercise(id) {
  const res = await apiFetch(`/exercises/${id}`, { method: 'DELETE' });
  if (res.ok) {
    if (editingExerciseId === id) editingExerciseId = null;
    setMsg(t('msg_ex_deleted', { id }));
    await refreshAll();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function addLog(forceRest = false) {
  const planVal = document.getElementById('planSelect').value;
  const exVal = document.getElementById('exerciseSelect').value;
  if (!exVal) {
    setMsg(t('msg_add_ex_first'));
    return;
  }
  const setNum = parseInt(document.getElementById('setNumber').value || '1', 10);
  const repsVal = document.getElementById('reps').value;
  const weightVal = document.getElementById('weightKg').value;
  const durVal = document.getElementById('durationSec').value;
  const notesVal = document.getElementById('logNotes').value.trim();

  const payload = {
    plan_id: planVal ? parseInt(planVal, 10) : null,
    exercise_id: parseInt(exVal, 10),
    set_number: setNum,
    reps: repsVal ? parseInt(repsVal, 10) : null,
    weight_kg: weightVal ? parseFloat(weightVal) : null,
    duration_seconds: durVal ? parseInt(durVal, 10) : null,
    notes: notesVal || null
  };

  const res = await apiFetch('/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    resetGuidedState();
    document.getElementById('reps').value = '';
    document.getElementById('weightKg').value = '';
    document.getElementById('durationSec').value = '';
    document.getElementById('logNotes').value = '';
    setMsg(t('msg_set_saved'));
    if (forceRest || document.getElementById('autoRestChk').checked) {
      startRest(lastRestDuration);
    }
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function deleteLog(id) {
  const res = await apiFetch(`/logs/${id}`, { method: 'DELETE' });
  if (res.ok) {
    if (editingLogId === id) editingLogId = null;
    setMsg(t('msg_set_deleted', { id }));
    await loadPlansAndExercises();
    await loadLogs();
  } else {
    const err = await res.json().catch(() => ({}));
    setMsg(t('err_prefix') + translateApiError(err.detail || res.status));
  }
}

async function bootstrap() {
  applyStaticTranslations();
  if (!authToken) {
    showAuthScreen();
    return;
  }
  const res = await apiFetch('/auth/me');
  if (res.ok) {
    currentUser = await res.json();
    showAppScreen();
    await refreshAll();
  } else {
    logout();
  }
}

bootstrap();