export const STORAGE_KEY = "cc27_state_v1";
export const SCHEMA_VERSION = 1;
export const LEVEL_UP_BAR = 85;
export const TIMEZONE = "America/Los_Angeles";
export const ROLE_IDS = ["athlete", "model", "boss"];

// Exact v1 Athlete defaults from PR #1; matched on load/import so devices that opened v1 upgrade untouched running defaults without overwriting user edits.
const LEGACY_ATHLETE_DEFAULTS = {
  target2027: "Podium race standard and sculpted conditioning.",
  dailyTemplate: "45-min threshold intervals and mobility",
  quarters: {
    Q1: "Build threshold base and unbroken training rhythm.",
    Q2: "Hit spring race qualifying pace and peak power.",
    Q3: "Hold podium conditioning through summer races.",
    Q4: "Finish 2027 faster and stronger than every prior block."
  }
};

export const DEFAULT_BLOCK_TITLES = {
  athlete: [
    "Mat base & drilling",
    "Guard retention",
    "Passing & top pressure",
    "Takedowns & grips",
    "Submission chains",
    "Positional escapes",
    "Competition rounds",
    "Mat conditioning",
    "Scramble & transitions",
    "Tournament camp",
    "Match pacing",
    "Competition peak",
    "2027 standard lock"
  ],
  model: [
    "Agency book",
    "Casting cadence",
    "Editorial range",
    "Runway & movement",
    "Test shoot upgrade",
    "Direct bookings",
    "Summer campaign push",
    "Lookbook authority",
    "Fashion week prep",
    "Commercial scale",
    "Brand retainers",
    "Portfolio polish",
    "2027 roster lock"
  ],
  boss: [
    "Offer engine",
    "Authority content",
    "Audience conversion",
    "Inbound pipeline",
    "Signature product",
    "Brand partnerships",
    "Revenue sprint",
    "Systems & leverage",
    "High-ticket launch",
    "Q4 demand engine",
    "Recurring income",
    "Year-end scale",
    "2027 independence lock"
  ]
};

export function createDefaultState(referenceDateKey = null) {
  const todayKey = referenceDateKey || getTodayKey();
  return {
    schemaVersion: SCHEMA_VERSION,
    year: 2027,
    createdAt: todayKey,
    settings: {
      accessMode: "phone-pwa",
      dailyMovesMode: "one-per-role",
      missGateMode: "callout-sunday",
      pinnedVisionId: "starter-model"
    },
    roles: {
      athlete: {
        id: "athlete",
        name: "Athlete",
        target2027: "Tournament podium standard and sharp mat conditioning.",
        quarters: {
          Q1: "Build jiu-jitsu mat base, drilling volume, and unbroken training rhythm.",
          Q2: "Sharpen competition rounds, guard retention, and top pressure.",
          Q3: "Hold tournament conditioning and peak through summer opens.",
          Q4: "Finish 2027 sharper and stronger on the mat than every prior block."
        },
        dailyTemplate: "45-min jiu-jitsu drilling, live rounds, and mobility",
        blockLevel: 1,
        blockStartDate: getWeekDates(todayKey)[0],
        blockHistory: [],
        coverVisionId: "starter-athlete"
      },
      model: {
        id: "model",
        name: "Model",
        target2027: "Signed agency roster and 12 paid bookings.",
        quarters: {
          Q1: "Shoot clean digitals and send 30 targeted agency pitches.",
          Q2: "Lock agency representation and 3 paid test or lookbook shoots.",
          Q3: "Book 4 commercial or editorial campaigns.",
          Q4: "Close 12 total paid bookings and refresh 2027 book."
        },
        dailyTemplate: "Send digitals and stats to 2 target agencies",
        blockLevel: 1,
        blockStartDate: getWeekDates(todayKey)[0],
        blockHistory: [],
        coverVisionId: "starter-model"
      },
      boss: {
        id: "boss",
        name: "Own boss",
        target2027: "Full-time self-made income from social media.",
        quarters: {
          Q1: "Launch flagship offer and publish 60 authority posts.",
          Q2: "Convert consistent weekly sales and brand retainers.",
          Q3: "Scale audience pipeline and double monthly revenue.",
          Q4: "Run self-funded full-time creator business."
        },
        dailyTemplate: "Post 1 authority reel with direct offer link",
        blockLevel: 1,
        blockStartDate: getWeekDates(todayKey)[0],
        blockHistory: [],
        coverVisionId: "starter-boss"
      }
    },
    days: {},
    reviews: {},
    missAudits: {}
  };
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

// Monday = 1 ... Sunday = 7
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

export function getBlockTitle(roleId, level) {
  const list = DEFAULT_BLOCK_TITLES[roleId] || DEFAULT_BLOCK_TITLES.athlete;
  const idx = Math.max(0, Math.min(list.length - 1, (Number(level) || 1) - 1));
  return list[idx];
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
  if (slotIndex < 0 || slotIndex > 2 || !ROLE_IDS.includes(roleId)) {
    return state;
  }
  const day = ensureDayRecord(state, dateKey);
  day.moves[slotIndex].roleId = roleId;
  day.moves[slotIndex].title = state.roles[roleId].dailyTemplate;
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
  const role = state.roles[roleId];
  if (!role || !patch) {
    return state;
  }
  if (typeof patch.target2027 === "string" && patch.target2027.trim()) {
    role.target2027 = patch.target2027.trim();
  }
  if (typeof patch.dailyTemplate === "string" && patch.dailyTemplate.trim()) {
    const oldTemplate = role.dailyTemplate;
    role.dailyTemplate = patch.dailyTemplate.trim();
    const todayKey = getTodayKey();
    if (state.days[todayKey]) {
      for (const move of state.days[todayKey].moves) {
        if (move.roleId === roleId && move.title === oldTemplate) {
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
      remainingRoles.push(state.roles[move.roleId]?.name || move.roleId);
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
      name: state.roles[roleId].name,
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
      const bucket = byRole[move.roleId];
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
  const role = state.roles[roleId];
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
      const roleMoves = day.moves.filter((m) => m.roleId === roleId);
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
    roleId,
    level: role.blockLevel,
    title: getBlockTitle(roleId, role.blockLevel),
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
  const role = state.roles[roleId];
  const stats = computeBlockStats(state, roleId, dateKey);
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
  let streak = 0;
  for (let offset = 1; offset <= 14; offset += 1) {
    const dKey = addDays(dateKey, -offset);
    const day = state.days[dKey];
    if (!day) {
      break;
    }
    const roleMoves = day.moves.filter((m) => m.roleId === roleId);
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
      missedRoles.push(state.roles[move.roleId]?.name || move.roleId);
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
    !candidate.settings
  ) {
    return {
      ok: false,
      error: "Backup is missing required roles or settings."
    };
  }

  for (const roleId of ROLE_IDS) {
    if (!candidate.roles[roleId] || !candidate.roles[roleId].dailyTemplate) {
      return {
        ok: false,
        error: `Backup is missing role configuration for ${roleId}.`
      };
    }
  }

  const normalized = createDefaultState(candidate.createdAt || getTodayKey());
  const defaultAthlete = {
    target2027: normalized.roles.athlete.target2027,
    dailyTemplate: normalized.roles.athlete.dailyTemplate,
    quarters: { ...normalized.roles.athlete.quarters }
  };
  normalized.settings = { ...normalized.settings, ...candidate.settings };
  for (const roleId of ROLE_IDS) {
    normalized.roles[roleId] = {
      ...normalized.roles[roleId],
      ...candidate.roles[roleId],
      quarters: {
        ...normalized.roles[roleId].quarters,
        ...(candidate.roles[roleId].quarters || {})
      },
      blockHistory: Array.isArray(candidate.roles[roleId].blockHistory)
        ? candidate.roles[roleId].blockHistory
        : []
    };
  }
  const athlete = normalized.roles.athlete;
  if (athlete.target2027 === LEGACY_ATHLETE_DEFAULTS.target2027) {
    athlete.target2027 = defaultAthlete.target2027;
  }
  if (athlete.dailyTemplate === LEGACY_ATHLETE_DEFAULTS.dailyTemplate) {
    athlete.dailyTemplate = defaultAthlete.dailyTemplate;
  }
  for (const q of ["Q1", "Q2", "Q3", "Q4"]) {
    if (athlete.quarters[q] === LEGACY_ATHLETE_DEFAULTS.quarters[q]) {
      athlete.quarters[q] = defaultAthlete.quarters[q];
    }
  }
  normalized.days =
    candidate.days && typeof candidate.days === "object" ? candidate.days : {};
  for (const day of Object.values(normalized.days)) {
    if (day && Array.isArray(day.moves)) {
      for (const move of day.moves) {
        if (
          move &&
          move.roleId === "athlete" &&
          move.title === LEGACY_ATHLETE_DEFAULTS.dailyTemplate
        ) {
          move.title = athlete.dailyTemplate;
        }
      }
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
