export const STORAGE_KEY = "cc27_state_v1";
export const SCHEMA_VERSION = 1;
export const LEVEL_UP_BAR = 85;
export const TIMEZONE = "America/Los_Angeles";
export const ROLE_IDS = ["role1", "role2", "role3"];

export const ROLE_SLOT_LABELS = {
  role1: "Role 1",
  role2: "Role 2",
  role3: "Role 3"
};

// Maps v1/v2 localStorage and backup slot keys onto neutral role slots so existing devices keep saved data.
const LEGACY_ROLE_ID_MAP = {
  athlete: "role1",
  model: "role2",
  boss: "role3"
};

const LEGACY_STARTER_VISION_MAP = {
  "starter-athlete": "starter-role1",
  "starter-model": "starter-role2",
  "starter-boss": "starter-role3",
  "starter-editorial": "starter-all"
};

export const DEFAULT_BLOCK_TITLES = [
  "Foundation & cadence",
  "Consistency lock",
  "Volume & focus",
  "Execution depth",
  "Pressure proof",
  "Mid-year standard",
  "Output expansion",
  "Precision & pace",
  "Peak momentum",
  "Q4 surge",
  "Mastery reps",
  "Finishing discipline",
  "2027 standard lock"
];

export function normalizeRoleId(roleId) {
  if (ROLE_IDS.includes(roleId)) {
    return roleId;
  }
  return LEGACY_ROLE_ID_MAP[roleId] || null;
}

export function getRoleDisplayName(state, roleId) {
  const canonical = normalizeRoleId(roleId) || roleId;
  const rawName = state?.roles?.[canonical]?.name;
  const trimmed = typeof rawName === "string" ? rawName.trim() : "";
  return trimmed || ROLE_SLOT_LABELS[canonical] || String(canonical);
}

export function createDefaultState(referenceDateKey = null) {
  const todayKey = referenceDateKey || getTodayKey();
  const blockStart = getWeekDates(todayKey)[0];
  const roles = {};
  for (const roleId of ROLE_IDS) {
    roles[roleId] = {
      id: roleId,
      name: "",
      target2027: "",
      quarters: {
        Q1: "",
        Q2: "",
        Q3: "",
        Q4: ""
      },
      dailyTemplate: "",
      blockLevel: 1,
      blockStartDate: blockStart,
      blockHistory: [],
      coverVisionId: `starter-${roleId}`
    };
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    year: 2027,
    createdAt: todayKey,
    setupCompleted: false,
    settings: {
      accessMode: "phone-pwa",
      dailyMovesMode: "one-per-role",
      missGateMode: "callout-sunday",
      pinnedVisionId: "starter-role1"
    },
    roles,
    days: {},
    reviews: {},
    missAudits: {}
  };
}

export function isRoleConfigured(role) {
  if (!role || typeof role !== "object") {
    return false;
  }
  if (!String(role.name || "").trim()) {
    return false;
  }
  if (!String(role.target2027 || "").trim()) {
    return false;
  }
  if (!String(role.dailyTemplate || "").trim()) {
    return false;
  }
  if (!role.quarters || typeof role.quarters !== "object") {
    return false;
  }
  for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
    if (!String(role.quarters[q] || "").trim()) {
      return false;
    }
  }
  return true;
}

export function isSetupComplete(state) {
  if (!state || typeof state !== "object" || !state.roles) {
    return false;
  }
  if (state.setupCompleted === false) {
    return false;
  }
  return ROLE_IDS.every((roleId) => isRoleConfigured(state.roles[roleId]));
}

export function completeGoalSetup(state, rolesInput, referenceDateKey = null) {
  if (!rolesInput || typeof rolesInput !== "object") {
    return {
      ok: false,
      roleId: "role1",
      field: "name",
      error: "Enter goals for all three 2027 roles."
    };
  }

  const cleaned = {};
  for (const roleId of ROLE_IDS) {
    const label = ROLE_SLOT_LABELS[roleId];
    const input = rolesInput[roleId];
    if (!input || typeof input !== "object") {
      return {
        ok: false,
        roleId,
        field: "name",
        error: `Complete ${label} before launching.`
      };
    }
    const name = String(input.name || "").trim();
    if (!name) {
      return {
        ok: false,
        roleId,
        field: "name",
        error: `Enter a role name for ${label}.`
      };
    }
    const target2027 = String(input.target2027 || "").trim();
    if (!target2027) {
      return {
        ok: false,
        roleId,
        field: "target2027",
        error: `Enter a 2027 target for ${name}.`
      };
    }
    const dailyTemplate = String(input.dailyTemplate || "").trim();
    if (!dailyTemplate) {
      return {
        ok: false,
        roleId,
        field: "dailyTemplate",
        error: `Enter a daily non-negotiable move for ${name}.`
      };
    }
    const quartersInput = input.quarters && typeof input.quarters === "object" ? input.quarters : {};
    const quarters = {};
    for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
      const val = String(quartersInput[q] || "").trim();
      if (!val) {
        return {
          ok: false,
          roleId,
          field: q,
          error: `Enter ${name}'s ${q} milestone.`
        };
      }
      quarters[q] = val;
    }
    cleaned[roleId] = { name, target2027, dailyTemplate, quarters };
  }

  for (const roleId of ROLE_IDS) {
    const role = state.roles[roleId];
    role.name = cleaned[roleId].name;
    role.target2027 = cleaned[roleId].target2027;
    role.dailyTemplate = cleaned[roleId].dailyTemplate;
    role.quarters = { ...cleaned[roleId].quarters };
  }
  state.setupCompleted = true;

  const dateKey = referenceDateKey || getTodayKey();
  const day = ensureDayRecord(state, dateKey);
  for (const move of day.moves) {
    if (!move.done) {
      move.title = state.roles[move.roleId].dailyTemplate;
    }
  }

  return { ok: true, state };
}

export function getTodayKey(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);
    const map = {};
    for (const part of parts) {
      map[part.type] = part.value;
    }
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch (_) {
    // Fallback for environments without full ICU timezone data
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

export function formatDateKey(utcDate) {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(dateKey, delta) {
  const dt = parseDateKey(dateKey);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatDateKey(dt);
}

// Date.getUTCDay() returns 0 for Sunday; normalize to ISO-8601 weekday (Monday = 1 .. Sunday = 7).
export function getIsoDayOfWeek(dateKey) {
  const day = parseDateKey(dateKey).getUTCDay();
  return day === 0 ? 7 : day;
}

export function getWeekDates(dateKey) {
  const dow = getIsoDayOfWeek(dateKey);
  const monday = addDays(dateKey, -(dow - 1));
  const dates = [];
  for (let i = 0; i < 7; i += 1) {
    dates.push(addDays(monday, i));
  }
  return dates;
}

export function getWeekKey(dateKey) {
  return getWeekDates(dateKey)[0];
}

export function getCycleInfo(dateKey) {
  const dt = parseDateKey(dateKey);
  const year = dt.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1, 12, 0, 0));
  const dayOfYear = Math.floor((dt - jan1) / 86400000) + 1;
  const weekOfYear = Math.min(52, Math.max(1, Math.ceil(dayOfYear / 7)));
  const quarter = Math.min(4, Math.ceil(weekOfYear / 13));
  const blockNumber = Math.min(13, Math.ceil(weekOfYear / 4));
  const weekInBlock = ((weekOfYear - 1) % 4) + 1;
  const dayOfWeek = getIsoDayOfWeek(dateKey);
  return {
    year,
    quarter,
    blockNumber,
    weekInBlock,
    weekOfYear,
    dayOfWeek,
    isSunday: dayOfWeek === 7
  };
}

export function getBlockTitle(_roleId, level) {
  const idx = Math.max(
    0,
    Math.min(DEFAULT_BLOCK_TITLES.length - 1, (Number(level) || 1) - 1)
  );
  return DEFAULT_BLOCK_TITLES[idx];
}

export function ensureDayRecord(state, dateKey) {
  if (!state.days[dateKey]) {
    state.days[dateKey] = {
      dateKey,
      moves: ROLE_IDS.map((roleId) => ({
        roleId,
        title: state.roles[roleId].dailyTemplate,
        done: false,
        completedAt: null
      }))
    };
  }
  return state.days[dateKey];
}

export function toggleDailyMove(state, dateKey, slotIndex, timestamp = null) {
  if (slotIndex < 0 || slotIndex > 2) {
    return state;
  }
  const day = ensureDayRecord(state, dateKey);
  const move = day.moves[slotIndex];
  const nextDone = !move.done;
  move.done = nextDone;
  move.completedAt = nextDone ? (timestamp || new Date().toISOString()) : null;
  return state;
}

export function setDailyMoveRole(state, dateKey, slotIndex, roleId) {
  const canonical = normalizeRoleId(roleId);
  if (slotIndex < 0 || slotIndex > 2 || !canonical) {
    return state;
  }
  const day = ensureDayRecord(state, dateKey);
  day.moves[slotIndex].roleId = canonical;
  day.moves[slotIndex].title = state.roles[canonical].dailyTemplate;
  return state;
}

export function updateDailyMoveTitle(state, dateKey, slotIndex, title) {
  if (slotIndex < 0 || slotIndex > 2) {
    return state;
  }
  const clean = String(title || "").trim();
  if (!clean) {
    return state;
  }
  const day = ensureDayRecord(state, dateKey);
  day.moves[slotIndex].title = clean;
  return state;
}

export function updateRole(state, roleId, patch) {
  const canonical = normalizeRoleId(roleId);
  const role = canonical ? state.roles[canonical] : null;
  if (!role || !patch) {
    return state;
  }
  if (typeof patch.name === "string" && patch.name.trim()) {
    role.name = patch.name.trim();
  }
  if (typeof patch.target2027 === "string" && patch.target2027.trim()) {
    role.target2027 = patch.target2027.trim();
  }
  if (typeof patch.dailyTemplate === "string" && patch.dailyTemplate.trim()) {
    const oldTemplate = role.dailyTemplate;
    role.dailyTemplate = patch.dailyTemplate.trim();
    const todayKey = patch.dateKey || getTodayKey();
    if (state.days[todayKey]) {
      for (const move of state.days[todayKey].moves) {
        if (move.roleId === canonical && (move.title === oldTemplate || !move.title)) {
          move.title = role.dailyTemplate;
        }
      }
    }
  }
  if (patch.quarters && typeof patch.quarters === "object") {
    for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
      if (typeof patch.quarters[q] === "string" && patch.quarters[q].trim()) {
        role.quarters[q] = patch.quarters[q].trim();
      }
    }
  }
  if (typeof patch.coverVisionId === "string") {
    role.coverVisionId = patch.coverVisionId;
  }
  if (ROLE_IDS.every((id) => isRoleConfigured(state.roles[id]))) {
    state.setupCompleted = true;
  }
  return state;
}

export function computeTodayStats(state, dateKey) {
  const day = state.days[dateKey];
  const moves = day
    ? day.moves
    : ROLE_IDS.map((roleId) => ({
        roleId,
        title: state.roles[roleId].dailyTemplate,
        done: false
      }));
  let done = 0;
  const remainingRoles = [];
  for (const move of moves) {
    if (move.done) {
      done += 1;
    } else {
      remainingRoles.push(getRoleDisplayName(state, move.roleId));
    }
  }
  const pct = Math.round((done / 3) * 100);
  return {
    done,
    total: 3,
    pct,
    passed: done === 3,
    remainingRoles
  };
}

export function computeWeekStats(state, dateKey) {
  const weekDates = getWeekDates(dateKey);
  const dow = getIsoDayOfWeek(dateKey);
  const elapsedDates = weekDates.slice(0, dow);

  const byRole = {};
  for (const roleId of ROLE_IDS) {
    byRole[roleId] = {
      roleId,
      name: getRoleDisplayName(state, roleId),
      done: 0,
      total: 0,
      pct: 0,
      metBar: false,
      missedDays: []
    };
  }

  let totalDone = 0;
  let totalSlots = 0;
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  elapsedDates.forEach((dKey, idx) => {
    const day = state.days[dKey];
    const moves = day
      ? day.moves
      : ROLE_IDS.map((roleId) => ({ roleId, done: false }));
    for (const move of moves) {
      const canonical = normalizeRoleId(move.roleId) || move.roleId;
      const bucket = byRole[canonical];
      if (!bucket) continue;
      bucket.total += 1;
      totalSlots += 1;
      if (move.done) {
        bucket.done += 1;
        totalDone += 1;
      } else {
        bucket.missedDays.push(dayNames[idx]);
      }
    }
  });

  for (const roleId of ROLE_IDS) {
    const b = byRole[roleId];
    b.pct = b.total > 0 ? Math.round((b.done / b.total) * 100) : 0;
    b.metBar = b.pct >= LEVEL_UP_BAR;
  }

  const pct = totalSlots > 0 ? Math.round((totalDone / totalSlots) * 100) : 0;
  return {
    weekKey: weekDates[0],
    dates: weekDates,
    elapsedCount: elapsedDates.length,
    done: totalDone,
    total: totalSlots,
    fullWeekTarget: 18,
    fullWeekTotal: 21,
    pct,
    metBar: pct >= LEVEL_UP_BAR,
    byRole
  };
}

export function computeBlockStats(state, roleId, dateKey) {
  const canonical = normalizeRoleId(roleId) || roleId;
  const role = state.roles[canonical];
  const start = role.blockStartDate || getWeekDates(dateKey)[0];
  let done = 0;
  let elapsed = 0;

  for (let i = 0; i < 28; i += 1) {
    const dKey = addDays(start, i);
    if (dKey > dateKey) {
      break;
    }
    elapsed += 1;
    const day = state.days[dKey];
    if (day) {
      const roleMoves = day.moves.filter(
        (m) => (normalizeRoleId(m.roleId) || m.roleId) === canonical
      );
      if (roleMoves.some((m) => m.done)) {
        done += 1;
      }
    }
  }

  const denominator = Math.max(1, elapsed);
  const pct = Math.round((done / denominator) * 100);
  const fullBlockPct = Math.round((done / 28) * 100);
  const blockComplete = elapsed >= 28;
  return {
    roleId: canonical,
    level: role.blockLevel,
    title: getBlockTitle(canonical, role.blockLevel),
    startDate: start,
    endDate: addDays(start, 27),
    elapsedDays: elapsed,
    done,
    total: 28,
    requiredToUnlock: 24,
    pct,
    fullBlockPct,
    blockComplete,
    meetsBar: pct >= LEVEL_UP_BAR,
    canUnlockNow: blockComplete && fullBlockPct >= LEVEL_UP_BAR
  };
}

export function evaluateBlockAdvancement(state, roleId, dateKey) {
  const canonical = normalizeRoleId(roleId) || roleId;
  const role = state.roles[canonical];
  const stats = computeBlockStats(state, canonical, dateKey);
  const passed = stats.pct >= LEVEL_UP_BAR;
  const fromLevel = role.blockLevel;
  const nextStart = addDays(dateKey, 1);

  if (passed) {
    const toLevel = Math.min(13, fromLevel + 1);
    role.blockLevel = toLevel;
    role.blockStartDate = nextStart;
    const record = {
      outcome: "unlocked",
      fromLevel,
      toLevel,
      pct: stats.pct,
      done: stats.done,
      elapsedDays: stats.elapsedDays,
      evaluatedOn: dateKey
    };
    role.blockHistory.push(record);
    return record;
  }

  role.blockStartDate = nextStart;
  const record = {
    outcome: "repeat",
    fromLevel,
    toLevel: fromLevel,
    pct: stats.pct,
    done: stats.done,
    elapsedDays: stats.elapsedDays,
    evaluatedOn: dateKey
  };
  role.blockHistory.push(record);
  return record;
}

export function computeMissStreak(state, roleId, dateKey) {
  const canonical = normalizeRoleId(roleId) || roleId;
  let streak = 0;
  for (let offset = 1; offset <= 14; offset += 1) {
    const dKey = addDays(dateKey, -offset);
    const day = state.days[dKey];
    if (!day) {
      break;
    }
    const roleMoves = day.moves.filter(
      (m) => (normalizeRoleId(m.roleId) || m.roleId) === canonical
    );
    if (roleMoves.length === 0) {
      break;
    }
    if (roleMoves.every((m) => !m.done)) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export function getYesterdayMissStatus(state, dateKey) {
  const yesterdayKey = addDays(dateKey, -1);
  const day = state.days[yesterdayKey];
  if (!day) {
    return { yesterdayKey, missedCount: 0, missedRoles: [], needsAudit: false };
  }
  const missedRoles = [];
  for (const move of day.moves) {
    if (!move.done) {
      missedRoles.push(getRoleDisplayName(state, move.roleId));
    }
  }
  const audited = Boolean(state.missAudits[yesterdayKey]);
  const needsAudit =
    state.settings.missGateMode === "morning-audit" &&
    missedRoles.length > 0 &&
    !audited;
  return {
    yesterdayKey,
    missedCount: missedRoles.length,
    missedRoles,
    audited,
    needsAudit
  };
}

export function saveMissAudit(state, dateKey, causeText) {
  const clean = String(causeText || "").trim();
  if (!clean) {
    return false;
  }
  state.missAudits[dateKey] = {
    cause: clean,
    loggedAt: new Date().toISOString()
  };
  return true;
}

export function computeWeeklyReview(state, dateKey) {
  const week = computeWeekStats(state, dateKey);
  const whatMoved = [];
  const whatSlipped = [];

  for (const roleId of ROLE_IDS) {
    const r = week.byRole[roleId];
    if (r.metBar) {
      whatMoved.push({
        roleId,
        name: r.name,
        done: r.done,
        total: r.total,
        pct: r.pct,
        summary: `${r.name} (${r.done} of ${r.total}, ${r.pct}%) cleared the 85% bar.`
      });
    } else {
      const missedNote =
        r.missedDays.length > 0
          ? ` Missed: ${r.missedDays.join(", ")}.`
          : "";
      whatSlipped.push({
        roleId,
        name: r.name,
        done: r.done,
        total: r.total,
        pct: r.pct,
        missedDays: r.missedDays,
        summary: `${r.name} hit ${r.done} of ${r.total} (${r.pct}%).${missedNote}`
      });
    }
  }

  const saved = state.reviews[week.weekKey] || null;
  return {
    weekKey: week.weekKey,
    overallPct: week.pct,
    done: week.done,
    total: week.total,
    metBar: week.metBar,
    whatMoved,
    whatSlipped,
    nextWeekFocus: saved ? saved.nextWeekFocus : "",
    lockedAt: saved ? saved.lockedAt : null
  };
}

export function saveWeeklyReview(state, weekKey, nextWeekFocus, timestamp = null) {
  const clean = String(nextWeekFocus || "").trim();
  if (!clean) {
    return false;
  }
  state.reviews[weekKey] = {
    weekKey,
    nextWeekFocus: clean,
    lockedAt: timestamp || new Date().toISOString()
  };
  return true;
}

export function computeYearGrid(state, dateKey) {
  const cycle = getCycleInfo(dateKey);
  const targetYear = cycle.year;
  const jan1 = `${targetYear}-01-01`;
  const firstMonday = getWeekDates(jan1)[0];
  const weeks = [];

  for (let w = 1; w <= 52; w += 1) {
    const start = addDays(firstMonday, (w - 1) * 7);
    let done = 0;
    let recordedSlots = 0;
    let hasFuture = true;

    for (let d = 0; d < 7; d += 1) {
      const dKey = addDays(start, d);
      if (dKey <= dateKey) {
        hasFuture = false;
      }
      const day = state.days[dKey];
      if (day) {
        for (const move of day.moves) {
          recordedSlots += 1;
          if (move.done) {
            done += 1;
          }
        }
      }
    }

    let status = "empty";
    let pct = 0;
    if (recordedSlots > 0) {
      pct = Math.round((done / recordedSlots) * 100);
      status = pct >= LEVEL_UP_BAR ? "met" : "short";
    } else if (hasFuture) {
      status = "future";
    }

    weeks.push({
      weekOfYear: w,
      quarter: Math.min(4, Math.ceil(w / 13)),
      blockNumber: Math.min(13, Math.ceil(w / 4)),
      startDate: start,
      done,
      total: recordedSlots,
      pct,
      status,
      isCurrent: w === cycle.weekOfYear
    });
  }

  return weeks;
}

export function exportBackup(state) {
  return {
    app: "command-center-2027",
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: state
  };
}

function resolveCandidateRoles(rawRoles) {
  const mapped = {};
  const legacyEntries = Object.entries(LEGACY_ROLE_ID_MAP);
  for (let i = 0; i < ROLE_IDS.length; i += 1) {
    const roleId = ROLE_IDS[i];
    const [legacyId] = legacyEntries[i];
    const source = rawRoles[roleId] || rawRoles[legacyId];
    if (!source || typeof source !== "object") {
      return null;
    }
    mapped[roleId] = source;
  }
  return mapped;
}

export function importBackup(rawInput) {
  let parsed;
  try {
    parsed = typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;
  } catch (_) {
    return { ok: false, error: "File is not valid JSON." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "Backup file is empty or unreadable." };
  }

  const candidate =
    parsed.app === "command-center-2027" && parsed.data ? parsed.data : parsed;

  if (
    !candidate ||
    typeof candidate !== "object" ||
    !candidate.roles ||
    typeof candidate.roles !== "object" ||
    !candidate.settings ||
    typeof candidate.settings !== "object"
  ) {
    return {
      ok: false,
      error: "Backup is missing required roles or settings."
    };
  }

  const mappedRoles = resolveCandidateRoles(candidate.roles);
  if (!mappedRoles) {
    return {
      ok: false,
      error: "Backup is missing one or more of the three role configurations."
    };
  }

  for (const roleId of ROLE_IDS) {
    const r = mappedRoles[roleId];
    if (
      !String(r.name || "").trim() ||
      !String(r.target2027 || "").trim() ||
      !String(r.dailyTemplate || "").trim()
    ) {
      return {
        ok: false,
        error: `Backup is missing role configuration for ${ROLE_SLOT_LABELS[roleId]}.`
      };
    }
    for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
      if (!String(r.quarters?.[q] || "").trim()) {
        return {
          ok: false,
          error: `Backup is missing ${q} milestone for ${String(r.name).trim()}.`
        };
      }
    }
  }

  const normalized = createDefaultState(candidate.createdAt || getTodayKey());
  normalized.settings = { ...normalized.settings, ...candidate.settings };
  if (LEGACY_STARTER_VISION_MAP[normalized.settings.pinnedVisionId]) {
    normalized.settings.pinnedVisionId =
      LEGACY_STARTER_VISION_MAP[normalized.settings.pinnedVisionId];
  }

  for (const roleId of ROLE_IDS) {
    const src = mappedRoles[roleId];
    const rawCover = src.coverVisionId || normalized.roles[roleId].coverVisionId;
    normalized.roles[roleId] = {
      ...normalized.roles[roleId],
      ...src,
      id: roleId,
      name: String(src.name).trim(),
      target2027: String(src.target2027).trim(),
      dailyTemplate: String(src.dailyTemplate).trim(),
      coverVisionId: LEGACY_STARTER_VISION_MAP[rawCover] || rawCover,
      quarters: {
        Q1: String(src.quarters?.Q1 || "").trim(),
        Q2: String(src.quarters?.Q2 || "").trim(),
        Q3: String(src.quarters?.Q3 || "").trim(),
        Q4: String(src.quarters?.Q4 || "").trim()
      },
      blockHistory: Array.isArray(src.blockHistory) ? src.blockHistory : []
    };
  }

  normalized.days = {};
  if (candidate.days && typeof candidate.days === "object") {
    for (const [dateKey, day] of Object.entries(candidate.days)) {
      if (!day || typeof day !== "object" || !Array.isArray(day.moves)) {
        continue;
      }
      normalized.days[dateKey] = {
        ...day,
        dateKey: day.dateKey || dateKey,
        moves: day.moves.map((move, idx) => {
          const fallbackId = ROLE_IDS[idx] || "role1";
          const canonical = normalizeRoleId(move?.roleId) || fallbackId;
          return {
            ...move,
            roleId: canonical,
            title: String(move?.title || normalized.roles[canonical].dailyTemplate)
          };
        })
      };
    }
  }

  normalized.reviews =
    candidate.reviews && typeof candidate.reviews === "object"
      ? candidate.reviews
      : {};
  normalized.missAudits =
    candidate.missAudits && typeof candidate.missAudits === "object"
      ? candidate.missAudits
      : {};
  normalized.setupCompleted =
    candidate.setupCompleted !== false &&
    ROLE_IDS.every((roleId) => isRoleConfigured(normalized.roles[roleId]));

  return { ok: true, state: normalized };
}

export function loadState(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) {
    return createDefaultState();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultState();
    }
    const res = importBackup(raw);
    return res.ok ? res.state : createDefaultState();
  } catch (_) {
    return createDefaultState();
  }
}

export function saveState(state, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (_) {
    return false;
  }
}
