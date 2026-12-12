import {
  LEVEL_UP_BAR,
  ROLE_IDS,
  ROLE_SLOT_LABELS,
  completeGoalSetup,
  computeBlockStats,
  computeTodayStats,
  computeWeekStats,
  computeWeeklyReview,
  computeYearGrid,
  ensureDayRecord,
  evaluateBlockAdvancement,
  exportBackup,
  getBlockTitle,
  getCycleInfo,
  getRoleDisplayName,
  getTodayKey,
  getYesterdayMissStatus,
  importBackup,
  isRoleConfigured,
  isSetupComplete,
  loadState,
  saveMissAudit,
  saveState,
  saveWeeklyReview,
  setDailyMoveRole,
  toggleDailyMove,
  updateRole
} from "./state.js";
import { getCoachVerdict } from "./coach.js";
import {
  deleteVisionPhoto,
  getAllVisions,
  listVisionPhotos,
  resizeImageFileToDataUrl,
  saveVisionPhoto
} from "./vision-db.js";

// Published by src/theme.js, which index.html runs before this module.
const Look = globalThis.CommandCenterLook;

let state = loadState();
let look = Look.loadLook();
let todayKey = getTodayKey();
let activeTab = "today";
let setupStep = "role1";
let visionFilter = "all";
let uploadedVisions = [];
let openRoleEditor = null;
let toastTimer = null;

function $(selector) {
  return document.querySelector(selector);
}

function showToast(message) {
  const el = $("[data-toast]");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2600);
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function persist() {
  saveState(state);
}

function getVisionLabel(roleId) {
  if (roleId === "all") {
    return "2027 Standard";
  }
  return getRoleDisplayName(state, roleId);
}

function getPinnedVision() {
  const all = getAllVisions(uploadedVisions, state.roles);
  return (
    all.find((item) => item.id === state.settings.pinnedVisionId) ||
    all[0]
  );
}

function findVisionById(id) {
  const all = getAllVisions(uploadedVisions, state.roles);
  return all.find((item) => item.id === id) || null;
}

function readSetupDraft() {
  const draft = {};
  for (const roleId of ROLE_IDS) {
    const getVal = (field) => {
      const input = $(`[data-setup-input="${roleId}:${field}"]`);
      return input ? input.value : "";
    };
    draft[roleId] = {
      name: getVal("name"),
      target2027: getVal("target2027"),
      dailyTemplate: getVal("dailyTemplate"),
      quarters: {
        Q1: getVal("Q1"),
        Q2: getVal("Q2"),
        Q3: getVal("Q3"),
        Q4: getVal("Q4")
      }
    };
  }
  return draft;
}

function validateSetupRoleDraft(roleId, roleDraft) {
  const slotLabel = ROLE_SLOT_LABELS[roleId];
  const name = String(roleDraft?.name || "").trim();
  if (!name) {
    return {
      ok: false,
      roleId,
      field: "name",
      error: `Enter a role name for ${slotLabel}.`
    };
  }
  if (!String(roleDraft?.target2027 || "").trim()) {
    return {
      ok: false,
      roleId,
      field: "target2027",
      error: `Enter a 2027 target for ${name}.`
    };
  }
  if (!String(roleDraft?.dailyTemplate || "").trim()) {
    return {
      ok: false,
      roleId,
      field: "dailyTemplate",
      error: `Enter a daily non-negotiable move for ${name}.`
    };
  }
  for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
    if (!String(roleDraft?.quarters?.[q] || "").trim()) {
      return {
        ok: false,
        roleId,
        field: q,
        error: `Enter ${name}'s ${q} milestone.`
      };
    }
  }
  return { ok: true };
}

function showSetupError(message, roleId = null, field = null) {
  if (roleId && ROLE_IDS.includes(roleId)) {
    setupStep = roleId;
    renderSetup();
  }
  const errEl = $("[data-setup-error]");
  if (errEl) {
    errEl.textContent = message;
    errEl.hidden = false;
  }
  if (roleId && field) {
    const input = $(`[data-setup-input="${roleId}:${field}"]`);
    if (input && typeof input.focus === "function") {
      input.focus();
    }
  }
}

function clearSetupError() {
  const errEl = $("[data-setup-error]");
  if (errEl) {
    errEl.textContent = "";
    errEl.hidden = true;
  }
}

function renderSetup() {
  const draft = readSetupDraft();
  const stepIdx = ROLE_IDS.indexOf(setupStep);

  ROLE_IDS.forEach((roleId, idx) => {
    const roleDraft = draft[roleId];
    const complete = isRoleConfigured(roleDraft);
    const displayLabel = roleDraft.name.trim() || ROLE_SLOT_LABELS[roleId];

    const stepBtn = $(`[data-setup-step="${roleId}"]`);
    if (stepBtn) {
      stepBtn.setAttribute("aria-pressed", roleId === setupStep ? "true" : "false");
      stepBtn.setAttribute("data-complete", complete ? "true" : "false");
      stepBtn.textContent = `${idx + 1} · ${displayLabel}`;
    }

    const statusEl = $(`[data-setup-status="${roleId}"]`);
    if (statusEl) {
      statusEl.textContent = complete ? "Ready" : "Required";
      statusEl.setAttribute("data-tone", complete ? "ok" : "pending");
    }

    const fieldset = $(`[data-setup-fieldset="${roleId}"]`);
    if (fieldset) {
      fieldset.hidden = roleId !== setupStep;
    }
  });

  const prevBtn = $("[data-setup-prev]");
  const nextBtn = $("[data-setup-next]");
  const submitBtn = $("[data-setup-submit]");

  if (prevBtn) {
    prevBtn.hidden = stepIdx <= 0;
  }
  if (nextBtn) {
    if (stepIdx < ROLE_IDS.length - 1) {
      const nextRoleId = ROLE_IDS[stepIdx + 1];
      const nextLabel = draft[nextRoleId].name.trim() || ROLE_SLOT_LABELS[nextRoleId];
      nextBtn.textContent = `Next: ${nextLabel}`;
      nextBtn.hidden = false;
    } else {
      nextBtn.hidden = true;
    }
  }
  if (submitBtn) {
    submitBtn.hidden = stepIdx !== ROLE_IDS.length - 1;
  }
}

function renderHeader() {
  const pill = $("[data-cycle-pill]");
  if (!pill) return;
  if (!isSetupComplete(state)) {
    pill.textContent = "First-launch setup";
    return;
  }
  const cycle = getCycleInfo(todayKey);
  pill.textContent = `Quarter ${cycle.quarter} · Week ${cycle.weekInBlock}`;
}

function renderHero() {
  const pinned = getPinnedVision();
  const hero = $("[data-hero]");
  const img = $("[data-hero-img]");
  const tag = $("[data-hero-tag]");
  const quote = $("[data-hero-quote]");
  if (!hero || !pinned) return;

  hero.setAttribute("data-theme", pinned.theme || pinned.roleId || "role1");
  if (img) {
    if (pinned.dataUrl) {
      img.src = pinned.dataUrl;
      img.alt = pinned.caption || `${pinned.roleLabel} inspiration photo`;
      img.hidden = false;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
    }
  }
  if (tag) {
    const label = (pinned.roleLabel || getVisionLabel(pinned.roleId)).toUpperCase();
    tag.textContent = `${label} VISION · PINNED`;
  }
  if (quote) {
    quote.textContent = pinned.caption || "Hold your 2027 standard today.";
  }
}

function renderToday() {
  renderHero();
  ensureDayRecord(state, todayKey);
  const todayStats = computeTodayStats(state, todayKey);
  const weekStats = computeWeekStats(state, todayKey);
  const coach = getCoachVerdict(state, todayKey);
  const cycle = getCycleInfo(todayKey);
  const yesterday = getYesterdayMissStatus(state, todayKey);

  const todayEl = $("[data-score-today]");
  const weekEl = $("[data-score-week]");
  const coachCard = $("[data-coach-card]");
  const coachText = $("[data-coach-text]");

  if (todayEl) {
    todayEl.textContent = `${todayStats.done} of 3`;
  }
  if (weekEl) {
    weekEl.textContent = `${weekStats.pct}%`;
    weekEl.setAttribute("data-tone", weekStats.metBar ? "ok" : "warn");
  }
  if (coachCard) {
    coachCard.setAttribute("data-bar", coach.bar);
  }
  if (coachText) {
    coachText.textContent = coach.message;
  }

  const auditCard = $("[data-audit-card]");
  const auditCopy = $("[data-audit-copy]");
  const movesSection = $("[data-moves-section]");
  if (auditCard && movesSection) {
    if (yesterday.needsAudit) {
      auditCard.hidden = false;
      movesSection.hidden = true;
      if (auditCopy) {
        auditCopy.textContent = `Yesterday (${yesterday.yesterdayKey}) missed: ${yesterday.missedRoles.join(", ")}. Log why before today unlocks.`;
      }
    } else {
      auditCard.hidden = true;
      movesSection.hidden = false;
    }
  }

  const sundayBanner = $("[data-sunday-banner]");
  if (sundayBanner) {
    const reviewSaved = Boolean(state.reviews[weekStats.weekKey]);
    sundayBanner.hidden = !(cycle.isSunday && !reviewSaved);
  }

  const list = $("[data-moves-list]");
  if (!list) return;
  const day = state.days[todayKey];
  const isFlexible = state.settings.dailyMovesMode === "flexible-three";

  list.innerHTML = day.moves
    .map((move, idx) => {
      const role = state.roles[move.roleId];
      const roleName = getRoleDisplayName(state, move.roleId);
      const blockTitle = getBlockTitle(move.roleId, role.blockLevel);
      const roleSelector = isFlexible
        ? `<select class="flex-role-select" data-flex-role="${idx}" aria-label="Choose role for move ${idx + 1}">
            ${ROLE_IDS.map(
              (rId) =>
                `<option value="${rId}" ${rId === move.roleId ? "selected" : ""}>${escapeHtml(
                  getRoleDisplayName(state, rId)
                )}</option>`
            ).join("")}
          </select>`
        : "";
      return `
        <article class="move-card" data-done="${move.done ? "true" : "false"}">
          <div class="move-info">
            <div class="move-meta">
              <span class="role-pill">${escapeHtml(roleName)}</span>
              <span class="block-tag">Block ${role.blockLevel} · ${escapeHtml(blockTitle)}</span>
            </div>
            <div class="move-title">${escapeHtml(move.title)}</div>
            ${roleSelector}
          </div>
          <button type="button" class="move-toggle-btn" data-toggle-move="${idx}" aria-pressed="${
            move.done ? "true" : "false"
          }">
            ${move.done ? "Completed" : "Mark done"}
          </button>
        </article>
      `;
    })
    .join("");
}

function renderVision() {
  const roleSelect = $("[data-upload-role]");
  if (roleSelect) {
    const previous = roleSelect.value;
    const options = [
      ...ROLE_IDS.map((roleId) => ({
        value: roleId,
        label: getRoleDisplayName(state, roleId)
      })),
      { value: "all", label: "2027 Standard" }
    ];
    roleSelect.innerHTML = options
      .map(
        (opt) =>
          `<option value="${opt.value}">${escapeHtml(opt.label)}</option>`
      )
      .join("");
    if (options.some((opt) => opt.value === previous)) {
      roleSelect.value = previous;
    }
  }

  if (visionFilter !== "all" && !ROLE_IDS.includes(visionFilter)) {
    visionFilter = "all";
  }

  const filterRow = $("[data-vision-filters]");
  if (filterRow) {
    const filters = [
      { id: "all", label: "All" },
      ...ROLE_IDS.map((roleId) => ({
        id: roleId,
        label: getRoleDisplayName(state, roleId)
      }))
    ];
    filterRow.innerHTML = filters
      .map(
        (f) =>
          `<button type="button" class="filter-pill" data-vision-filter="${f.id}" aria-pressed="${
            f.id === visionFilter ? "true" : "false"
          }">${escapeHtml(f.label)}</button>`
      )
      .join("");
  }

  const grid = $("[data-vision-grid]");
  if (!grid) return;

  const all = getAllVisions(uploadedVisions, state.roles);
  const filtered =
    visionFilter === "all"
      ? all
      : all.filter((item) => item.roleId === visionFilter || item.roleId === "all");

  grid.innerHTML = filtered
    .map((item) => {
      const pinned = item.id === state.settings.pinnedVisionId;
      const roleLabel = item.roleLabel || getVisionLabel(item.roleId);
      const imgHtml = item.dataUrl
        ? `<img class="vision-art-img" src="${item.dataUrl}" alt="${escapeHtml(item.caption || roleLabel)}">`
        : "";
      const removeBtn = item.isStarter
        ? ""
        : `<button type="button" class="vision-delete-btn" data-delete-vision="${escapeHtml(item.id)}">Remove photo</button>`;
      return `
        <article class="vision-card" data-pinned="${pinned ? "true" : "false"}">
          <div class="vision-art" data-theme="${escapeHtml(item.theme || item.roleId || "role1")}">
            ${imgHtml}
            <div class="vision-art-scrim"></div>
            <span class="vision-badge">${escapeHtml(roleLabel)}</span>
            <div class="vision-caption">${escapeHtml(item.caption)}</div>
          </div>
          <div class="vision-actions">
            <button type="button" class="vision-pin-btn" data-pin-vision="${escapeHtml(item.id)}">
              ${pinned ? "Pinned to Today" : "Pin to Today"}
            </button>
            ${removeBtn}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderRoles() {
  const stack = $("[data-roles-stack]");
  if (!stack) return;
  const weekStats = computeWeekStats(state, todayKey);
  const cycle = getCycleInfo(todayKey);
  const activeQuarterKey = `Q${cycle.quarter}`;

  stack.innerHTML = ROLE_IDS.map((roleId) => {
    const role = state.roles[roleId];
    const roleName = getRoleDisplayName(state, roleId);
    const roleWeek = weekStats.byRole[roleId];
    const block = computeBlockStats(state, roleId, todayKey);
    const coverVision = findVisionById(role.coverVisionId);
    const coverImg =
      coverVision && coverVision.dataUrl
        ? `<img class="role-cover-img" src="${coverVision.dataUrl}" alt="${escapeHtml(roleName)} cover">`
        : "";
    const tone = roleWeek.metBar ? "ok" : "warn";
    const statusLabel = roleWeek.metBar ? "On pace" : "Needs reps";
    const isEditing = openRoleEditor === roleId;
    const currentMilestone = role.quarters[activeQuarterKey] || "";

    return `
      <article class="role-card">
        <div class="role-cover" data-role="${roleId}">
          ${coverImg}
          <div class="role-cover-scrim"></div>
          <span class="role-cover-title">${escapeHtml(roleName)}</span>
          <span class="role-pct-pill" data-tone="${tone}">${roleWeek.pct}% · ${statusLabel}</span>
        </div>
        <div class="role-body">
          <div class="role-target">2027: ${escapeHtml(role.target2027)}</div>
          ${
            currentMilestone
              ? `<div class="role-quarter-line">${activeQuarterKey} milestone: ${escapeHtml(currentMilestone)}</div>`
              : ""
          }
          <div class="role-block-line">
            Block ${block.level} of 13 · ${escapeHtml(block.title)} · ${block.done} of ${block.elapsedDays} days (${block.pct}% vs ${LEVEL_UP_BAR}% bar)
          </div>
          <div class="progress-track" aria-label="${escapeHtml(roleName)} block score ${block.pct}%">
            <div class="progress-fill" data-tone="${block.meetsBar ? "ok" : "warn"}" style="width: ${Math.min(100, block.pct)}%"></div>
          </div>
          <div class="role-btn-row">
            <button type="button" class="secondary-pill-btn" data-edit-role="${roleId}">
              ${isEditing ? "Close editor" : "Edit targets"}
            </button>
            <button type="button" class="secondary-pill-btn" data-eval-block="${roleId}">
              Evaluate block
            </button>
            <label class="secondary-pill-btn file-btn-label" for="cover-upload-${roleId}">
              Cover photo
            </label>
            <input id="cover-upload-${roleId}" type="file" accept="image/*" class="sr-only" data-role-cover-upload="${roleId}">
          </div>

          <form class="role-editor" data-role-form="${roleId}" ${isEditing ? "" : "hidden"}>
            <label class="field-label">Role name</label>
            <input type="text" name="name" class="text-input" value="${escapeHtml(role.name)}" maxlength="40" required>
            <label class="field-label">2027 target</label>
            <input type="text" name="target2027" class="text-input" value="${escapeHtml(role.target2027)}" maxlength="140" required>
            <label class="field-label">Daily non-negotiable move</label>
            <input type="text" name="dailyTemplate" class="text-input" value="${escapeHtml(role.dailyTemplate)}" maxlength="120" required>
            <label class="field-label">Quarter 1 milestone</label>
            <input type="text" name="Q1" class="text-input" value="${escapeHtml(role.quarters.Q1)}" maxlength="120" required>
            <label class="field-label">Quarter 2 milestone</label>
            <input type="text" name="Q2" class="text-input" value="${escapeHtml(role.quarters.Q2)}" maxlength="120" required>
            <label class="field-label">Quarter 3 milestone</label>
            <input type="text" name="Q3" class="text-input" value="${escapeHtml(role.quarters.Q3)}" maxlength="120" required>
            <label class="field-label">Quarter 4 milestone</label>
            <input type="text" name="Q4" class="text-input" value="${escapeHtml(role.quarters.Q4)}" maxlength="120" required>
            <button type="submit" class="primary-pill-btn">Save ${escapeHtml(roleName)} plan</button>
          </form>
        </div>
      </article>
    `;
  }).join("");
}

function renderReview() {
  const review = computeWeeklyReview(state, todayKey);
  const weekStats = computeWeekStats(state, todayKey);
  const movedEl = $("[data-review-moved]");
  const slippedEl = $("[data-review-slipped]");
  const focusInput = $("[data-review-focus]");
  const savedNote = $("[data-review-saved]");

  if (movedEl) {
    movedEl.innerHTML =
      review.whatMoved.length > 0
        ? `<ul>${review.whatMoved.map((item) => `<li>${escapeHtml(item.summary)}</li>`).join("")}</ul>`
        : "No role has cleared 85% this week yet. Stack clean days to put roles here.";
  }

  if (slippedEl) {
    slippedEl.innerHTML =
      review.whatSlipped.length > 0
        ? `<ul>${review.whatSlipped.map((item) => `<li>${escapeHtml(item.summary)}</li>`).join("")}</ul>`
        : "Zero roles under 85%. Every role is holding standard.";
  }

  if (focusInput && document.activeElement !== focusInput) {
    focusInput.value = review.nextWeekFocus;
  }
  if (savedNote) {
    savedNote.textContent = review.lockedAt ? "Weekly review locked" : "";
  }

  const barsEl = $("[data-role-bars]");
  if (barsEl) {
    barsEl.innerHTML = ROLE_IDS.map((roleId) => {
      const r = weekStats.byRole[roleId];
      return `
        <div class="role-bar-row">
          <div class="role-bar-head">
            <span>${escapeHtml(r.name)}</span>
            <span>${r.done} of ${r.total} (${r.pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" data-tone="${r.metBar ? "ok" : "warn"}" style="width: ${Math.min(100, r.pct)}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  const gridEl = $("[data-year-grid]");
  if (gridEl) {
    const weeks = computeYearGrid(state, todayKey);
    gridEl.innerHTML = weeks
      .map(
        (w) => `
        <div class="week-cell"
          data-status="${w.status}"
          data-current="${w.isCurrent ? "true" : "false"}"
          title="Week ${w.weekOfYear} (Q${w.quarter} · Block ${w.blockNumber}): ${w.total > 0 ? w.pct + "%" : "Open"}">
          ${w.weekOfYear}
        </div>
      `
      )
      .join("");
  }
}

function renderTabs() {
  const ready = isSetupComplete(state);
  const setupPanel = $("[data-setup-panel]");
  const nav = $("[data-main-nav]");
  if (setupPanel) {
    setupPanel.hidden = ready;
  }
  if (nav) {
    nav.hidden = !ready;
  }
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    const tabName = btn.getAttribute("data-tab");
    btn.setAttribute("aria-selected", ready && tabName === activeTab ? "true" : "false");
  });
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    const panelName = panel.getAttribute("data-panel");
    panel.hidden = !ready || panelName !== activeTab;
  });
}

function renderLookOptions(container, options, inputAttr, renderSample) {
  if (!container || container.childElementCount) return;
  container.innerHTML = options
    .map(
      (option) => `
        <label class="look-option">
          <input type="radio" class="sr-only" name="${inputAttr.replace("data-", "")}" value="${escapeHtml(option.id)}" ${inputAttr}>
          ${renderSample(option)}
          <span class="look-name">${escapeHtml(option.label)}</span>
          <span class="look-sub">${escapeHtml(option.hint)}</span>
        </label>
      `
    )
    .join("");
}

function renderLookPicker() {
  renderLookOptions(
    $("[data-look-palettes]"),
    Look.PALETTES,
    "data-look-palette",
    (palette) => `
      <span class="look-sample" data-palette="${escapeHtml(palette.id)}" aria-hidden="true">
        <span class="look-sample-hero"></span>
        <span class="look-sample-row">
          <span class="look-sample-pill"></span>
          <span class="look-sample-pill" data-variant="soft"></span>
        </span>
      </span>
    `
  );
  renderLookOptions(
    $("[data-look-fonts]"),
    Look.HEADING_FONTS,
    "data-look-font",
    (font) =>
      `<span class="look-sample" data-heading-font="${escapeHtml(font.id)}" aria-hidden="true">Aa</span>`
  );
  document.querySelectorAll("[data-look-palette]").forEach((input) => {
    input.checked = input.value === look.palette;
  });
  document.querySelectorAll("[data-look-font]").forEach((input) => {
    input.checked = input.value === look.headingFont;
  });
}

function changeLook(patch, confirmation) {
  const next = Look.normalizeLook({ ...look, ...patch });
  const saved = Look.saveLook(next);
  look = Look.applyLook(next);
  renderLookPicker();
  showToast(saved ? confirmation : "Look changed, but this browser would not save it for next time");
}

function renderSettingsValues() {
  renderLookPicker();
  const dailySelect = $("[data-setting-daily-moves]");
  const gateSelect = $("[data-setting-miss-gate]");
  const exportControls = $("[data-backup-export-controls]");
  if (dailySelect) dailySelect.value = state.settings.dailyMovesMode;
  if (gateSelect) gateSelect.value = state.settings.missGateMode;
  if (exportControls) exportControls.hidden = !isSetupComplete(state);
}

function renderAll() {
  renderHeader();
  renderTabs();
  renderSettingsValues();
  if (!isSetupComplete(state)) {
    renderSetup();
    return;
  }
  renderToday();
  renderVision();
  renderRoles();
  renderReview();
}

async function handleVisionUpload(file, roleId, captionText) {
  const statusEl = $("[data-upload-status]");
  if (!file) return;
  if (statusEl) statusEl.textContent = "Resizing and saving photo offline...";
  try {
    const resized = await resizeImageFileToDataUrl(file, 1280);
    const id = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const label = getVisionLabel(roleId);
    const record = {
      id,
      roleId,
      roleLabel: label,
      theme: roleId,
      caption: (captionText || "").trim() || `${label} standard.`,
      dataUrl: resized.dataUrl,
      width: resized.width,
      height: resized.height,
      isStarter: false,
      createdAt: new Date().toISOString()
    };
    await saveVisionPhoto(record);
    uploadedVisions = await listVisionPhotos();
    state.settings.pinnedVisionId = id;
    persist();
    if (statusEl) statusEl.textContent = "Photo saved offline and pinned to Today.";
    const captionInput = $("[data-upload-caption]");
    if (captionInput) captionInput.value = "";
    renderAll();
    showToast("Photo saved offline");
  } catch (err) {
    if (statusEl) statusEl.textContent = err.message || "Could not save photo.";
  }
}

async function handleRoleCoverUpload(file, roleId) {
  if (!file) return;
  try {
    const resized = await resizeImageFileToDataUrl(file, 1280);
    const id = `cover-${roleId}-${Date.now()}`;
    const roleName = getRoleDisplayName(state, roleId);
    const record = {
      id,
      roleId,
      roleLabel: roleName,
      theme: roleId,
      caption: state.roles[roleId].target2027,
      dataUrl: resized.dataUrl,
      width: resized.width,
      height: resized.height,
      isStarter: false,
      createdAt: new Date().toISOString()
    };
    await saveVisionPhoto(record);
    uploadedVisions = await listVisionPhotos();
    updateRole(state, roleId, { coverVisionId: id });
    persist();
    renderAll();
    showToast(`${roleName} cover updated`);
  } catch (_) {
    showToast("Could not read that photo");
  }
}

function downloadJsonFile(filename, jsonString) {
  const blob = new Blob([jsonString], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function shareBackupJson() {
  if (!isSetupComplete(state)) return;
  const statusEl = $("[data-backup-status]");
  const payload = JSON.stringify(exportBackup(state), null, 2);
  const filename = `command-center-2027-backup-${todayKey}.json`;

  try {
    if (navigator.share) {
      const file = new File([payload], filename, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "2027 Command Center backup",
          files: [file]
        });
        if (statusEl) statusEl.textContent = "Backup shared via phone Share sheet.";
        return;
      }
      await navigator.share({
        title: "2027 Command Center backup",
        text: payload
      });
      if (statusEl) statusEl.textContent = "Backup shared via phone Share sheet.";
      return;
    }
  } catch (err) {
    if (err && err.name === "AbortError") {
      return;
    }
  }

  downloadJsonFile(filename, payload);
  if (statusEl) statusEl.textContent = `Downloaded ${filename}.`;
}

function bindEvents() {
  document.addEventListener("input", (event) => {
    const target = event.target;
    if (target instanceof Element && target.matches("[data-setup-input]")) {
      clearSetupError();
      renderSetup();
    }
  });

  document.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const setupStepBtn = target.closest("[data-setup-step]");
    if (setupStepBtn) {
      const roleId = setupStepBtn.getAttribute("data-setup-step");
      if (roleId && ROLE_IDS.includes(roleId)) {
        setupStep = roleId;
        clearSetupError();
        renderSetup();
      }
      return;
    }

    if (target.closest("[data-setup-prev]")) {
      const idx = ROLE_IDS.indexOf(setupStep);
      if (idx > 0) {
        setupStep = ROLE_IDS[idx - 1];
        clearSetupError();
        renderSetup();
      }
      return;
    }

    if (target.closest("[data-setup-next]")) {
      const draft = readSetupDraft();
      const check = validateSetupRoleDraft(setupStep, draft[setupStep]);
      if (!check.ok) {
        showSetupError(check.error, check.roleId, check.field);
        return;
      }
      const idx = ROLE_IDS.indexOf(setupStep);
      if (idx < ROLE_IDS.length - 1) {
        setupStep = ROLE_IDS[idx + 1];
        clearSetupError();
        renderSetup();
        const nextNameInput = $(`[data-setup-input="${setupStep}:name"]`);
        if (nextNameInput && !nextNameInput.value) {
          nextNameInput.focus();
        }
      }
      return;
    }

    const tabBtn = target.closest("[data-tab]");
    if (tabBtn && isSetupComplete(state)) {
      activeTab = tabBtn.getAttribute("data-tab") || "today";
      renderTabs();
      return;
    }

    const toggleBtn = target.closest("[data-toggle-move]");
    if (toggleBtn && isSetupComplete(state)) {
      const idx = Number(toggleBtn.getAttribute("data-toggle-move"));
      toggleDailyMove(state, todayKey, idx);
      persist();
      renderAll();
      return;
    }

    if (target.closest("[data-swap-pin]") && isSetupComplete(state)) {
      const all = getAllVisions(uploadedVisions, state.roles);
      const currentIdx = all.findIndex((item) => item.id === state.settings.pinnedVisionId);
      const next = all[(currentIdx + 1) % all.length];
      if (next) {
        state.settings.pinnedVisionId = next.id;
        persist();
        renderHero();
        renderVision();
      }
      return;
    }

    if (target.closest("[data-jump-review]") && isSetupComplete(state)) {
      activeTab = "review";
      renderTabs();
      return;
    }

    const filterBtn = target.closest("[data-vision-filter]");
    if (filterBtn) {
      visionFilter = filterBtn.getAttribute("data-vision-filter") || "all";
      renderVision();
      return;
    }

    const pinBtn = target.closest("[data-pin-vision]");
    if (pinBtn) {
      const id = pinBtn.getAttribute("data-pin-vision");
      if (id) {
        state.settings.pinnedVisionId = id;
        persist();
        renderHero();
        renderVision();
        showToast("Pinned to Today");
      }
      return;
    }

    const delBtn = target.closest("[data-delete-vision]");
    if (delBtn) {
      const id = delBtn.getAttribute("data-delete-vision");
      if (id) {
        await deleteVisionPhoto(id);
        uploadedVisions = await listVisionPhotos();
        if (state.settings.pinnedVisionId === id) {
          state.settings.pinnedVisionId = getAllVisions(uploadedVisions, state.roles)[0].id;
          persist();
        }
        renderAll();
        showToast("Photo removed");
      }
      return;
    }

    const editRoleBtn = target.closest("[data-edit-role]");
    if (editRoleBtn) {
      const roleId = editRoleBtn.getAttribute("data-edit-role");
      openRoleEditor = openRoleEditor === roleId ? null : roleId;
      renderRoles();
      return;
    }

    const evalBlockBtn = target.closest("[data-eval-block]");
    if (evalBlockBtn) {
      const roleId = evalBlockBtn.getAttribute("data-eval-block");
      if (roleId) {
        const result = evaluateBlockAdvancement(state, roleId, todayKey);
        persist();
        renderAll();
        const roleName = getRoleDisplayName(state, roleId);
        if (result.outcome === "unlocked") {
          showToast(`${roleName} unlocked Block ${result.toLevel} (${result.pct}%)`);
        } else {
          showToast(`${roleName} scored ${result.pct}% — repeating Block ${result.fromLevel}`);
        }
      }
      return;
    }

    if (target.closest("[data-open-settings]")) {
      const sheet = $("[data-settings-sheet]");
      if (sheet) sheet.hidden = false;
      return;
    }

    if (target.closest("[data-close-settings]") || target.matches("[data-settings-sheet]")) {
      const sheet = $("[data-settings-sheet]");
      if (sheet) sheet.hidden = true;
      return;
    }

    if (target.closest("[data-share-backup]")) {
      await shareBackupJson();
      return;
    }

    if (target.closest("[data-download-backup]") && isSetupComplete(state)) {
      const payload = JSON.stringify(exportBackup(state), null, 2);
      const filename = `command-center-2027-backup-${todayKey}.json`;
      downloadJsonFile(filename, payload);
      const statusEl = $("[data-backup-status]");
      if (statusEl) statusEl.textContent = `Downloaded ${filename}.`;
      return;
    }
  });

  document.addEventListener("change", async (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.matches("[data-upload-file]")) {
      const input = target;
      const file = input.files && input.files[0];
      const roleSelect = $("[data-upload-role]");
      const captionInput = $("[data-upload-caption]");
      await handleVisionUpload(
        file,
        roleSelect ? roleSelect.value : "role1",
        captionInput ? captionInput.value : ""
      );
      input.value = "";
      return;
    }

    if (target.matches("[data-role-cover-upload]")) {
      const roleId = target.getAttribute("data-role-cover-upload");
      const file = target.files && target.files[0];
      if (roleId && file) {
        await handleRoleCoverUpload(file, roleId);
      }
      target.value = "";
      return;
    }

    if (target.matches("[data-flex-role]")) {
      const idx = Number(target.getAttribute("data-flex-role"));
      setDailyMoveRole(state, todayKey, idx, target.value);
      persist();
      renderAll();
      return;
    }

    if (target.matches("[data-look-palette]")) {
      const palette = Look.PALETTES.find((item) => item.id === target.value);
      if (palette) changeLook({ palette: palette.id }, `${palette.label} theme on`);
      return;
    }

    if (target.matches("[data-look-font]")) {
      const font = Look.HEADING_FONTS.find((item) => item.id === target.value);
      if (font) changeLook({ headingFont: font.id }, `${font.label} headings on`);
      return;
    }

    if (target.matches("[data-setting-daily-moves]")) {
      state.settings.dailyMovesMode = target.value;
      if (isSetupComplete(state)) {
        persist();
        renderToday();
      }
      showToast("Daily move rule updated");
      return;
    }

    if (target.matches("[data-setting-miss-gate]")) {
      state.settings.missGateMode = target.value;
      if (isSetupComplete(state)) {
        persist();
        renderToday();
      }
      showToast("Morning miss rule updated");
      return;
    }

    if (target.matches("[data-import-backup]")) {
      const file = target.files && target.files[0];
      const statusEl = $("[data-backup-status]");
      if (!file) return;
      try {
        const text = await file.text();
        const result = importBackup(text);
        if (!result.ok) {
          if (statusEl) statusEl.textContent = result.error;
          if (!isSetupComplete(state)) {
            showSetupError(result.error);
          }
          showToast(result.error);
        } else {
          state = result.state;
          activeTab = "today";
          clearSetupError();
          persist();
          const sheet = $("[data-settings-sheet]");
          if (sheet) sheet.hidden = true;
          renderAll();
          if (statusEl) statusEl.textContent = "Backup restored cleanly.";
          showToast("Backup restored");
        }
      } catch (_) {
        const msg = "Could not read backup file.";
        if (statusEl) statusEl.textContent = msg;
        if (!isSetupComplete(state)) {
          showSetupError(msg);
        }
      }
      target.value = "";
    }
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;

    if (form.matches("[data-setup-form]")) {
      event.preventDefault();
      const draft = readSetupDraft();
      const stepIdx = ROLE_IDS.indexOf(setupStep);
      const allReady = ROLE_IDS.every((roleId) => isRoleConfigured(draft[roleId]));

      if (stepIdx < ROLE_IDS.length - 1 && !allReady) {
        const check = validateSetupRoleDraft(setupStep, draft[setupStep]);
        if (!check.ok) {
          showSetupError(check.error, check.roleId, check.field);
          return;
        }
        setupStep = ROLE_IDS[stepIdx + 1];
        clearSetupError();
        renderSetup();
        const nextNameInput = $(`[data-setup-input="${setupStep}:name"]`);
        if (nextNameInput && !nextNameInput.value) {
          nextNameInput.focus();
        }
        return;
      }

      const result = completeGoalSetup(state, draft, todayKey);
      if (!result.ok) {
        showSetupError(result.error, result.roleId, result.field);
        return;
      }
      clearSetupError();
      activeTab = "today";
      persist();
      renderAll();
      window.scrollTo(0, 0);
      showToast("2027 Command Center ready");
      return;
    }

    if (form.matches("[data-role-form]")) {
      event.preventDefault();
      const roleId = form.getAttribute("data-role-form");
      const data = new FormData(form);
      updateRole(state, roleId, {
        name: data.get("name"),
        target2027: data.get("target2027"),
        dailyTemplate: data.get("dailyTemplate"),
        dateKey: todayKey,
        quarters: {
          Q1: data.get("Q1"),
          Q2: data.get("Q2"),
          Q3: data.get("Q3"),
          Q4: data.get("Q4")
        }
      });
      openRoleEditor = null;
      persist();
      renderAll();
      showToast(`${getRoleDisplayName(state, roleId)} updated`);
      return;
    }

    if (form.matches("[data-review-form]")) {
      event.preventDefault();
      const focusInput = $("[data-review-focus]");
      const weekStats = computeWeekStats(state, todayKey);
      const ok = saveWeeklyReview(state, weekStats.weekKey, focusInput ? focusInput.value : "");
      if (ok) {
        persist();
        renderAll();
        showToast("Weekly review locked");
      } else {
        showToast("Write next week's focus before locking");
      }
      return;
    }

    if (form.matches("[data-audit-form]")) {
      event.preventDefault();
      const input = $("[data-audit-input]");
      const yesterday = getYesterdayMissStatus(state, todayKey);
      if (saveMissAudit(state, yesterday.yesterdayKey, input ? input.value : "")) {
        persist();
        renderToday();
        showToast("Cause logged — today unlocked");
      }
    }
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
}

async function init() {
  if (isSetupComplete(state)) {
    ensureDayRecord(state, todayKey);
    persist();
  }
  bindEvents();
  renderAll();
  registerServiceWorker();
  uploadedVisions = await listVisionPhotos();
  if (isSetupComplete(state)) {
    renderHero();
    renderVision();
    renderRoles();
  }
}

init();
