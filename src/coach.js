import {
  LEVEL_UP_BAR,
  ROLE_IDS,
  computeMissStreak,
  computeTodayStats,
  computeWeekStats,
  getCycleInfo,
  getRoleDisplayName,
  getYesterdayMissStatus
} from "./state.js";

export function getCoachVerdict(state, dateKey) {
  const today = computeTodayStats(state, dateKey);
  const week = computeWeekStats(state, dateKey);
  const cycle = getCycleInfo(dateKey);
  const yesterday = getYesterdayMissStatus(state, dateKey);

  const laggingRoles = ROLE_IDS.map((id) => ({
    id,
    name: getRoleDisplayName(state, id),
    pct: week.byRole[id].pct,
    streak: computeMissStreak(state, id, dateKey)
  })).sort((a, b) => a.pct - b.pct);

  const worstRole = laggingRoles[0];
  const barMet = week.pct >= LEVEL_UP_BAR;

  if (today.done === 3 && barMet) {
    return {
      bar: "met",
      headline: "Standard held",
      message: `Three of three complete and Week ${cycle.weekInBlock} hits ${week.pct}%. Standard held across all three roles. Rest and recover.`
    };
  }

  if (today.done === 3 && !barMet) {
    return {
      bar: "short",
      headline: "Clean day, week still short",
      message: `Three of three cleared today, lifting Week ${cycle.weekInBlock} to ${week.pct}%. Still under ${LEVEL_UP_BAR}% because ${worstRole.name} sits at ${worstRole.pct}%. Stack another full sweep tomorrow.`
    };
  }

  if (yesterday.missedCount > 0 && today.done === 0) {
    return {
      bar: "short",
      headline: "Answer yesterday",
      message: `Yesterday dropped ${yesterday.missedCount} move${yesterday.missedCount === 1 ? "" : "s"} (${yesterday.missedRoles.join(", ")}) and today sits at 0 of 3. Zero excuses — clear your first move now.`
    };
  }

  if (worstRole.streak >= 2) {
    return {
      bar: "short",
      headline: `${worstRole.name} is stalling`,
      message: `${worstRole.name} has missed ${worstRole.streak} straight days and sits at ${worstRole.pct}%. Greatness does not happen by skipping your hardest role. Clear ${worstRole.name} next.`
    };
  }

  if (today.done === 0) {
    return {
      bar: barMet ? "met" : "short",
      headline: "Zero on the board",
      message: `Zero of three done today and Week ${cycle.weekInBlock} sits at ${week.pct}%. Ambition without daily reps changes nothing. Start your hardest move first.`
    };
  }

  if (today.done === 1) {
    const remainingText = today.remainingRoles.join(" and ");
    return {
      bar: barMet ? "met" : "short",
      headline: barMet ? "Finish the sweep" : "Below the 85% bar",
      message: `Week ${cycle.weekInBlock} is at ${week.pct}%, ${barMet ? "holding above" : "shy of"} your ${LEVEL_UP_BAR}% standard. ${remainingText} still need today's move before midnight.`
    };
  }

  const lastRole = today.remainingRoles[0] || "your final role";
  return {
    bar: barMet ? "met" : "short",
    headline: "One move left",
    message: `Two of three complete and Week ${cycle.weekInBlock} hits ${week.pct}%. Finish ${lastRole} so no role falls behind the ${LEVEL_UP_BAR}% bar.`
  };
}
