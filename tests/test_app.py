"""Deterministic unit and asset tests for 2027 Command Center.

Executes the real JavaScript modules (src/state.js, src/coach.js, src/vision-db.js)
in macOS JavaScriptCore (jsc) and validates PWA manifest, Service Worker precache
behavior, and HTTP static serving.
"""

import http.server
import json
import pathlib
import re
import subprocess
import sys
import threading
import unittest
import urllib.request

APP_DIR = pathlib.Path(__file__).resolve().parent.parent
JSC_BIN = pathlib.Path(
    "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"
)

SAMPLE_USER_ROLES_JS = """
const SAMPLE_ROLES = {
    role1: {
        name: "Distance Runner",
        target2027: "Run a sub-3:05 marathon and hold 45 injury-free miles weekly.",
        dailyTemplate: "60-min structured run and post-run strength work",
        quarters: {
            Q1: "Build aerobic base to 40 miles per week.",
            Q2: "Complete 10-week half-marathon speed block.",
            Q3: "Peak 18-mile marathon pace long runs.",
            Q4: "Deliver sub-3:05 fall marathon finish."
        }
    },
    role2: {
        name: "Systems Architect",
        target2027: "Lead core platform redesign and ship four reliability milestones.",
        dailyTemplate: "90-min deep architecture design or production review before noon",
        quarters: {
            Q1: "Publish target architecture RFC and benchmark baseline.",
            Q2: "Ship storage migration with zero downtime.",
            Q3: "Cut tail latency by 40% across primary endpoints.",
            Q4: "Complete multi-region failover verification."
        }
    },
    role3: {
        name: "Independent Writer",
        target2027: "Publish technical handbook and grow 5,000 paid readers.",
        dailyTemplate: "Write and edit 750 finished manuscript words",
        quarters: {
            Q1: "Draft chapters 1 through 4 and weekly essays.",
            Q2: "Draft chapters 5 through 8 and technical diagrams.",
            Q3: "Complete full technical review and revisions.",
            Q4: "Release print and digital edition to 5,000 readers."
        }
    }
};

function createConfiguredState(dateKey) {
    const s = createDefaultState(dateKey);
    const res = completeGoalSetup(s, SAMPLE_ROLES, dateKey);
    if (!res.ok) {
        throw new Error("Sample setup failed: " + res.error);
    }
    return s;
}
"""


def _strip_es_module_syntax(source: str) -> str:
    # jsc -e evaluates a single script scope without an ES module loader.
    cleaned = re.sub(r"import\s+\{[\s\S]*?\}\s+from\s+[\"'][^\"']+[\"'];?", "", source)
    cleaned = re.sub(
        r"\bexport\s+(?=(?:const|let|var|function|async\s+function)\b)", "", cleaned
    )
    return cleaned


def run_js(snippet: str):
    """Evaluate snippet against real state, coach, and vision modules in JavaScriptCore."""
    state_src = _strip_es_module_syntax((APP_DIR / "src" / "state.js").read_text("utf-8"))
    coach_src = _strip_es_module_syntax((APP_DIR / "src" / "coach.js").read_text("utf-8"))
    vision_src = _strip_es_module_syntax((APP_DIR / "src" / "vision-db.js").read_text("utf-8"))
    script = f"""
{state_src}
{coach_src}
{vision_src}
{SAMPLE_USER_ROLES_JS}
const __result = (() => {{
{snippet}
}})();
print(JSON.stringify(__result));
"""
    proc = subprocess.run(
        [str(JSC_BIN), "-e", script],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise AssertionError(f"jsc failed ({proc.returncode}): {proc.stderr or proc.stdout}")
    lines = [line for line in proc.stdout.splitlines() if line.strip()]
    return json.loads(lines[-1])


# A stand-in for the browser pieces src/theme.js touches: localStorage, <html>, the
# theme-color <meta>, and getComputedStyle, which in a real page returns the active
# palette's --chrome-color from styles.css. The colors below are typed from styles.css.
LOOK_PAGE_STANDIN_JS = """
function makeStorage(initial) {
    const data = Object.assign({}, initial || {});
    return {
        data,
        getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
        setItem(key, value) { data[key] = String(value); }
    };
}
const CHROME_COLOR_BY_PALETTE = {
    blush: "#c92a68", stone: "#45413b", ocean: "#1f63c4",
    sage: "#3a7449", lavender: "#6942c0", midnight: "#10121a"
};
function makePage() {
    const attrs = {};
    const meta = { content: "#c92a68", setAttribute(name, value) { this[name] = value; } };
    const html = {
        attrs,
        setAttribute(name, value) { attrs[name] = String(value); },
        getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; }
    };
    const page = {
        documentElement: html,
        meta,
        querySelector(selector) { return selector === 'meta[name="theme-color"]' ? meta : null; },
        defaultView: {
            getComputedStyle(el) {
                return {
                    getPropertyValue(name) {
                        return name === "--chrome-color" ? " " + CHROME_COLOR_BY_PALETTE[el.getAttribute("data-palette")] : "";
                    }
                };
            }
        }
    };
    return page;
}
"""


def run_theme_js(prelude: str, snippet: str):
    """Run src/theme.js as index.html does (a classic script) after prelude sets up globals."""
    theme_src = (APP_DIR / "src" / "theme.js").read_text("utf-8")
    script = f"""
{LOOK_PAGE_STANDIN_JS}
{prelude}
{theme_src}
const __result = (() => {{
{snippet}
}})();
print(JSON.stringify(__result));
"""
    proc = subprocess.run(
        [str(JSC_BIN), "-e", script],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise AssertionError(f"jsc failed ({proc.returncode}): {proc.stderr or proc.stdout}")
    lines = [line for line in proc.stdout.splitlines() if line.strip()]
    return json.loads(lines[-1])


class CommandCenterStateTests(unittest.TestCase):
    """Tests for first-launch goal setup, binary scoring, 85% block gate, and backup migration."""

    def test_default_state_matches_captain_answers_and_three_roles(self):
        # Product spec: fresh state starts unconfigured with three blank role slots and default PWA/move/review settings.
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            return {
                schemaVersion: s.schemaVersion,
                setupCompleted: s.setupCompleted,
                isReady: isSetupComplete(s),
                settings: s.settings,
                roleIds: Object.keys(s.roles),
                levels: ROLE_IDS.map((id) => s.roles[id].blockLevel),
                names: ROLE_IDS.map((id) => s.roles[id].name),
                targets: ROLE_IDS.map((id) => s.roles[id].target2027),
                templates: ROLE_IDS.map((id) => s.roles[id].dailyTemplate),
                quarters: ROLE_IDS.map((id) => Object.values(s.roles[id].quarters))
            };
        """)
        self.assertEqual(res["schemaVersion"], 1)
        self.assertFalse(res["setupCompleted"])
        self.assertFalse(res["isReady"])
        self.assertEqual(res["settings"]["accessMode"], "phone-pwa")
        self.assertEqual(res["settings"]["dailyMovesMode"], "one-per-role")
        self.assertEqual(res["settings"]["missGateMode"], "callout-sunday")
        self.assertEqual(res["roleIds"], ["role1", "role2", "role3"])
        self.assertEqual(res["levels"], [1, 1, 1])
        self.assertEqual(res["names"], ["", "", ""])
        self.assertEqual(res["targets"], ["", "", ""])
        self.assertEqual(res["templates"], ["", "", ""])
        self.assertEqual(res["quarters"], [["", "", "", ""], ["", "", "", ""], ["", "", "", ""]])

    def test_first_launch_goal_setup_rejects_blank_fields_and_activates_custom_roles(self):
        # Product spec: first-launch setup requires user-defined role names, 2027 targets, daily moves,
        # and Q1-Q4 milestones before unlocking Today's moves and dynamic starter visions.
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            const missingName = completeGoalSetup(s, {
                ...SAMPLE_ROLES,
                role2: { ...SAMPLE_ROLES.role2, name: "   " }
            }, "2027-01-18");
            const missingQuarter = completeGoalSetup(s, {
                ...SAMPLE_ROLES,
                role3: {
                    ...SAMPLE_ROLES.role3,
                    quarters: { ...SAMPLE_ROLES.role3.quarters, Q3: "" }
                }
            }, "2027-01-18");
            const readyBeforeValid = isSetupComplete(s);

            const accepted = completeGoalSetup(s, SAMPLE_ROLES, "2027-01-18");
            const readyAfterValid = isSetupComplete(s);
            const dayMoves = s.days["2027-01-18"].moves.map((m) => ({
                roleId: m.roleId,
                title: m.title,
                done: m.done
            }));
            const visions = getAllVisions([], s.roles);
            updateRole(s, "role1", {
                name: "Trail Ultrarunner",
                dailyTemplate: "75-min trail climb and mobility",
                dateKey: "2027-01-18"
            });
            const renamedVision = getAllVisions([], s.roles)[0];

            return {
                missingName,
                missingQuarter,
                readyBeforeValid,
                acceptedOk: accepted.ok,
                readyAfterValid,
                dayMoves,
                visionLabels: visions.map((v) => v.roleLabel),
                visionCaptions: visions.map((v) => v.caption),
                renamedRoleName: s.roles.role1.name,
                renamedMoveTitle: s.days["2027-01-18"].moves[0].title,
                renamedVisionLabel: renamedVision.roleLabel
            };
        """)
        self.assertFalse(res["missingName"]["ok"])
        self.assertEqual(res["missingName"]["roleId"], "role2")
        self.assertEqual(res["missingName"]["field"], "name")
        self.assertFalse(res["missingQuarter"]["ok"])
        self.assertEqual(res["missingQuarter"]["roleId"], "role3")
        self.assertEqual(res["missingQuarter"]["field"], "Q3")
        self.assertFalse(res["readyBeforeValid"])

        self.assertTrue(res["acceptedOk"])
        self.assertTrue(res["readyAfterValid"])
        self.assertEqual(
            res["dayMoves"],
            [
                {
                    "roleId": "role1",
                    "title": "60-min structured run and post-run strength work",
                    "done": False,
                },
                {
                    "roleId": "role2",
                    "title": "90-min deep architecture design or production review before noon",
                    "done": False,
                },
                {
                    "roleId": "role3",
                    "title": "Write and edit 750 finished manuscript words",
                    "done": False,
                },
            ],
        )
        self.assertEqual(
            res["visionLabels"],
            ["Distance Runner", "Systems Architect", "Independent Writer", "2027 Standard"],
        )
        self.assertEqual(
            res["visionCaptions"][0],
            "Run a sub-3:05 marathon and hold 45 injury-free miles weekly.",
        )
        self.assertEqual(res["renamedRoleName"], "Trail Ultrarunner")
        self.assertEqual(res["renamedMoveTitle"], "75-min trail climb and mobility")
        self.assertEqual(res["renamedVisionLabel"], "Trail Ultrarunner")

    def test_binary_daily_scoring_and_undo(self):
        # Product spec: binary 0/1 move completion with zero partial credit and live undo recalculation.
        res = run_js("""
            const s = createConfiguredState("2027-01-18");
            const s0 = computeTodayStats(s, "2027-01-18");
            toggleDailyMove(s, "2027-01-18", 0);
            const s1 = computeTodayStats(s, "2027-01-18");
            toggleDailyMove(s, "2027-01-18", 1);
            toggleDailyMove(s, "2027-01-18", 2);
            const s3 = computeTodayStats(s, "2027-01-18");
            toggleDailyMove(s, "2027-01-18", 1);
            const s2 = computeTodayStats(s, "2027-01-18");
            return { s0, s1, s3, s2 };
        """)
        self.assertEqual(res["s0"]["done"], 0)
        self.assertEqual(res["s1"]["done"], 1)
        self.assertEqual(res["s3"]["done"], 3)
        self.assertTrue(res["s3"]["passed"])
        self.assertEqual(res["s2"]["done"], 2)
        self.assertEqual(res["s2"]["remainingRoles"], ["Systems Architect"])

    def test_weekly_85_percent_threshold(self):
        # Product spec: 85% weekly execution bar (18/21 = 86% meets bar; 17/21 = 81% misses bar).
        res = run_js("""
            const s = createConfiguredState("2027-01-18");
            const weekDates = getWeekDates("2027-01-24");
            for (let i = 0; i < 6; i += 1) {
                toggleDailyMove(s, weekDates[i], 0);
                toggleDailyMove(s, weekDates[i], 1);
                toggleDailyMove(s, weekDates[i], 2);
            }
            ensureDayRecord(s, weekDates[6]);
            const at18 = computeWeekStats(s, weekDates[6]);
            toggleDailyMove(s, weekDates[5], 2);
            const at17 = computeWeekStats(s, weekDates[6]);
            return { at18, at17 };
        """)
        self.assertEqual(res["at18"]["done"], 18)
        self.assertEqual(res["at18"]["total"], 21)
        self.assertEqual(res["at18"]["pct"], 86)
        self.assertTrue(res["at18"]["metBar"])
        self.assertEqual(res["at17"]["done"], 17)
        self.assertEqual(res["at17"]["pct"], 81)
        self.assertFalse(res["at17"]["metBar"])

    def test_four_week_block_advances_at_85_and_repeats_below_85(self):
        # Product spec: 4-week progressive challenge block gated at 85% (24/28 unlocks; 23/28 repeats).
        res = run_js("""
            const s = createConfiguredState("2027-01-04");
            s.roles.role1.blockStartDate = "2027-01-04";
            s.roles.role2.blockStartDate = "2027-01-04";
            for (let i = 0; i < 28; i += 1) {
                const dKey = addDays("2027-01-04", i);
                ensureDayRecord(s, dKey);
                if (i < 24) toggleDailyMove(s, dKey, 0);
                if (i < 23) toggleDailyMove(s, dKey, 1);
            }
            const endDay = addDays("2027-01-04", 27);
            const role1Eval = evaluateBlockAdvancement(s, "role1", endDay);
            const role2Eval = evaluateBlockAdvancement(s, "role2", endDay);
            return {
                role1Eval,
                role2Eval,
                role1Level: s.roles.role1.blockLevel,
                role2Level: s.roles.role2.blockLevel
            };
        """)
        self.assertEqual(res["role1Eval"]["outcome"], "unlocked")
        self.assertEqual(res["role1Level"], 2)
        self.assertEqual(res["role2Eval"]["outcome"], "repeat")
        self.assertEqual(res["role2Level"], 1)

    def test_blunt_coach_verdict_reacts_to_scores_and_misses(self):
        # Product spec: deterministic direct coach feedback driven by live percentages and miss streaks.
        res = run_js("""
            const s = createConfiguredState("2027-01-20");
            const v0 = getCoachVerdict(s, "2027-01-20");
            toggleDailyMove(s, "2027-01-18", 0);
            toggleDailyMove(s, "2027-01-18", 1);
            toggleDailyMove(s, "2027-01-18", 2);
            toggleDailyMove(s, "2027-01-19", 0);
            toggleDailyMove(s, "2027-01-19", 1);
            toggleDailyMove(s, "2027-01-19", 2);
            toggleDailyMove(s, "2027-01-20", 0);
            toggleDailyMove(s, "2027-01-20", 1);
            toggleDailyMove(s, "2027-01-20", 2);
            const v3 = getCoachVerdict(s, "2027-01-20");
            return { v0, v3 };
        """)
        self.assertEqual(res["v0"]["bar"], "short")
        self.assertIn("Zero of three", res["v0"]["message"])
        self.assertEqual(res["v3"]["bar"], "met")
        self.assertIn("100%", res["v3"]["message"])

    def test_q2_flexible_three_and_q3_morning_audit_modes(self):
        # Product spec: flexible-three role stacking mode and morning-audit miss-cause gate.
        res = run_js("""
            const s = createConfiguredState("2027-01-19");
            s.settings.dailyMovesMode = "flexible-three";
            s.settings.missGateMode = "morning-audit";
            toggleDailyMove(s, "2027-01-18", 0);
            toggleDailyMove(s, "2027-01-18", 2);
            const beforeAudit = getYesterdayMissStatus(s, "2027-01-19");
            saveMissAudit(s, "2027-01-18", "Allowed late meetings to overrun deep work block");
            const afterAudit = getYesterdayMissStatus(s, "2027-01-19");
            setDailyMoveRole(s, "2027-01-19", 1, "role1");
            const stackedRole = s.days["2027-01-19"].moves[1].roleId;
            return { beforeAudit, afterAudit, stackedRole };
        """)
        self.assertTrue(res["beforeAudit"]["needsAudit"])
        self.assertEqual(res["beforeAudit"]["missedRoles"], ["Systems Architect"])
        self.assertFalse(res["afterAudit"]["needsAudit"])
        self.assertEqual(res["stackedRole"], "role1")

    def test_weekly_review_and_52_week_grid(self):
        # Product spec: weekly review What moved / What slipped buckets and 52-week 2027 scoreboard grid.
        res = run_js("""
            const s = createConfiguredState("2027-01-18");
            const weekDates = getWeekDates("2027-01-24");
            for (let i = 0; i < 7; i += 1) {
                toggleDailyMove(s, weekDates[i], 0);
                if (i < 6) toggleDailyMove(s, weekDates[i], 2);
                if (i < 3) toggleDailyMove(s, weekDates[i], 1);
            }
            saveWeeklyReview(s, weekDates[0], "Lock architecture review block at 8:30am daily.");
            const review = computeWeeklyReview(s, weekDates[6]);
            const grid = computeYearGrid(s, weekDates[6]);
            return { review, gridLength: grid.length };
        """)
        self.assertEqual([r["roleId"] for r in res["review"]["whatMoved"]], ["role1", "role3"])
        self.assertEqual([r["roleId"] for r in res["review"]["whatSlipped"]], ["role2"])
        self.assertEqual(
            res["review"]["nextWeekFocus"],
            "Lock architecture review block at 8:30am daily.",
        )
        self.assertEqual(res["gridLength"], 52)

    def test_json_backup_round_trip_and_validation(self):
        # Product spec: JSON backup export/import round-trip and rejection of malformed or unconfigured payloads.
        res = run_js("""
            const s = createConfiguredState("2027-01-18");
            toggleDailyMove(s, "2027-01-18", 0);
            updateRole(s, "role2", { target2027: "Ship multi-region platform with 99.99% uptime." });
            const exported = JSON.stringify(exportBackup(s));
            const restored = importBackup(exported);
            const invalid = importBackup("{not valid json");
            const missingRoles = importBackup(JSON.stringify({ app: "command-center-2027", data: {} }));
            const unconfigured = importBackup(JSON.stringify(exportBackup(createDefaultState("2027-01-18"))));
            return {
                ok: restored.ok,
                ready: isSetupComplete(restored.state),
                done0: restored.state.days["2027-01-18"].moves[0].done,
                role2Target: restored.state.roles.role2.target2027,
                invalidOk: invalid.ok,
                missingRolesOk: missingRoles.ok,
                unconfiguredOk: unconfigured.ok
            };
        """)
        self.assertTrue(res["ok"])
        self.assertTrue(res["ready"])
        self.assertTrue(res["done0"])
        self.assertEqual(res["role2Target"], "Ship multi-region platform with 99.99% uptime.")
        self.assertFalse(res["invalidOk"])
        self.assertFalse(res["missingRolesOk"])
        self.assertFalse(res["unconfiguredOk"])

    def test_athlete_defaults_and_cached_v1_migration_use_jiu_jitsu_training(self):
        # Product spec: fresh launch carries zero personal or track-running defaults while existing saved
        # localStorage profiles with legacy athlete/model/boss keys migrate cleanly to role1/role2/role3.
        res = run_js("""
            const fresh = createDefaultState("2027-01-18");
            const freshBlocks = Array.from({ length: 13 }, (_, idx) => getBlockTitle("role1", idx + 1));
            const freshVisions = getAllVisions([], fresh.roles);

            const legacySaved = {
                schemaVersion: 1,
                year: 2027,
                createdAt: "2026-12-11",
                settings: {
                    accessMode: "phone-pwa",
                    dailyMovesMode: "one-per-role",
                    missGateMode: "callout-sunday",
                    pinnedVisionId: "starter-model"
                },
                roles: {
                    athlete: {
                        id: "athlete",
                        name: "Jiu-Jitsu Competitor",
                        target2027: "IBJJF Pans podium and sharp mat conditioning.",
                        quarters: {
                            Q1: "Build mat base and drilling volume.",
                            Q2: "Sharpen guard retention and passing.",
                            Q3: "Peak through summer open tournaments.",
                            Q4: "Close 2027 at competition standard."
                        },
                        dailyTemplate: "60-min no-gi positional sparring and mobility",
                        blockLevel: 2,
                        blockStartDate: "2026-12-07",
                        blockHistory: [],
                        coverVisionId: "starter-athlete"
                    },
                    model: {
                        id: "model",
                        name: "Commercial Talent",
                        target2027: "12 booked campaigns.",
                        quarters: { Q1: "Q1 book", Q2: "Q2 tests", Q3: "Q3 bookings", Q4: "Q4 roster" },
                        dailyTemplate: "Send 2 casting submissions",
                        blockLevel: 1,
                        blockStartDate: "2026-12-07",
                        blockHistory: [],
                        coverVisionId: "starter-model"
                    },
                    boss: {
                        id: "boss",
                        name: "Studio Founder",
                        target2027: "Self-funded studio revenue.",
                        quarters: { Q1: "Q1 offer", Q2: "Q2 clients", Q3: "Q3 scale", Q4: "Q4 retainers" },
                        dailyTemplate: "Publish 1 client case study",
                        blockLevel: 1,
                        blockStartDate: "2026-12-07",
                        blockHistory: [],
                        coverVisionId: "starter-boss"
                    }
                },
                days: {
                    "2026-12-11": {
                        dateKey: "2026-12-11",
                        moves: [
                            {
                                roleId: "athlete",
                                title: "60-min no-gi positional sparring and mobility",
                                done: true,
                                completedAt: "2026-12-11T18:00:00.000Z"
                            },
                            { roleId: "model", title: "Send 2 casting submissions", done: false, completedAt: null },
                            { roleId: "boss", title: "Publish 1 client case study", done: false, completedAt: null }
                        ]
                    }
                },
                reviews: {},
                missAudits: {}
            };

            const store = {
                data: { [STORAGE_KEY]: JSON.stringify(legacySaved) },
                getItem(k) { return this.data[k] || null; },
                setItem(k) { return k; }
            };
            const migrated = loadState(store);
            const migratedPhotos = getAllVisions(
                [{ id: "photo-1", roleId: "athlete", theme: "athlete", caption: "Mat work", isStarter: false }],
                migrated.roles
            );

            return {
                freshReady: isSetupComplete(fresh),
                freshBlocks,
                freshVisions,
                migratedReady: isSetupComplete(migrated),
                migratedPinned: migrated.settings.pinnedVisionId,
                migratedRole1: migrated.roles.role1,
                migratedMove0: migrated.days["2026-12-11"].moves[0],
                migratedPhoto0: migratedPhotos[0]
            };
        """)
        self.assertFalse(res["freshReady"])
        self.assertEqual(res["freshBlocks"][0], "Foundation & cadence")
        self.assertEqual(res["freshBlocks"][12], "2027 standard lock")
        for item in res["freshVisions"]:
            for personal_term in ("athlete", "model", "own boss", "jiu-jitsu", "threshold", "agency", "reel"):
                self.assertNotIn(personal_term, item["roleLabel"].lower())
                self.assertNotIn(personal_term, item["caption"].lower())
        for block_title in res["freshBlocks"]:
            for domain_term in ("threshold", "jiu-jitsu", "agency", "runway", "offer engine"):
                self.assertNotIn(domain_term, block_title.lower())

        self.assertTrue(res["migratedReady"])
        self.assertEqual(res["migratedPinned"], "starter-role2")
        self.assertEqual(res["migratedRole1"]["name"], "Jiu-Jitsu Competitor")
        self.assertEqual(res["migratedRole1"]["blockLevel"], 2)
        self.assertEqual(res["migratedRole1"]["coverVisionId"], "starter-role1")
        self.assertEqual(res["migratedMove0"]["roleId"], "role1")
        self.assertTrue(res["migratedMove0"]["done"])
        self.assertEqual(res["migratedMove0"]["completedAt"], "2026-12-11T18:00:00.000Z")
        self.assertEqual(res["migratedPhoto0"]["roleId"], "role1")
        self.assertEqual(res["migratedPhoto0"]["theme"], "role1")
        self.assertEqual(res["migratedPhoto0"]["roleLabel"], "Jiu-Jitsu Competitor")


class CommandCenterLookTests(unittest.TestCase):
    """Intent: feature request to let each person choose the app's style instead of a fixed
    pink look - a Blush default plus dark, neutral and other accent color themes and a heading
    font - saved on the device."""

    def test_saved_look_is_on_the_page_when_the_script_loads(self):
        # A saved dark theme must be applied by the blocking <head> script itself, before the
        # app module renders, so the app never opens in pink first.
        res = run_theme_js(
            """
            globalThis.localStorage = makeStorage({
                cc27_look_v1: JSON.stringify({ palette: "midnight", headingFont: "sans" })
            });
            globalThis.document = makePage();
            """,
            """
            return {
                palette: document.documentElement.getAttribute("data-palette"),
                headingFont: document.documentElement.getAttribute("data-heading-font"),
                themeColor: document.meta.content
            };
            """,
        )
        self.assertEqual(res, {"palette": "midnight", "headingFont": "sans", "themeColor": "#10121a"})

    def test_first_launch_without_a_saved_look_opens_in_blush(self):
        res = run_theme_js(
            """
            globalThis.localStorage = makeStorage({});
            globalThis.document = makePage();
            """,
            """
            return {
                palette: document.documentElement.getAttribute("data-palette"),
                headingFont: document.documentElement.getAttribute("data-heading-font"),
                themeColor: document.meta.content
            };
            """,
        )
        self.assertEqual(res, {"palette": "blush", "headingFont": "serif", "themeColor": "#c92a68"})

    def test_chosen_look_survives_a_relaunch_and_bad_values_fall_back_to_blush(self):
        res = run_theme_js(
            "",
            """
            const L = globalThis.CommandCenterLook;
            const storage = makeStorage({});
            const saved = L.saveLook({ palette: "ocean", headingFont: "sans" }, storage);
            const relaunched = L.loadLook(storage);

            const unknown = L.loadLook(makeStorage({
                cc27_look_v1: JSON.stringify({ palette: "neon", headingFont: "comic" })
            }));
            const corrupt = L.loadLook(makeStorage({ cc27_look_v1: "{not json" }));
            const refusing = {
                getItem() { return null; },
                setItem() { throw new Error("QuotaExceededError"); }
            };
            return {
                saved,
                relaunched,
                storedKeys: Object.keys(storage.data),
                unknown,
                corrupt,
                refusedSave: L.saveLook({ palette: "sage", headingFont: "serif" }, refusing)
            };
            """,
        )
        self.assertEqual(res["saved"], {"palette": "ocean", "headingFont": "sans"})
        self.assertEqual(res["relaunched"], {"palette": "ocean", "headingFont": "sans"})
        # Kept apart from the goals state (cc27_state_v1), which is discarded until setup is finished.
        self.assertEqual(res["storedKeys"], ["cc27_look_v1"])
        self.assertEqual(res["unknown"], {"palette": "blush", "headingFont": "serif"})
        self.assertEqual(res["corrupt"], {"palette": "blush", "headingFont": "serif"})
        self.assertIsNone(res["refusedSave"])

    def test_switching_theme_repaints_the_page_and_status_bar(self):
        res = run_theme_js(
            "",
            """
            const L = globalThis.CommandCenterLook;
            const page = makePage();
            const steps = [];
            for (const look of [
                { palette: "stone", headingFont: "serif" },
                { palette: "lavender", headingFont: "sans" },
                { palette: "blush", headingFont: "serif" }
            ]) {
                L.applyLook(look, page);
                steps.push([
                    page.documentElement.getAttribute("data-palette"),
                    page.documentElement.getAttribute("data-heading-font"),
                    page.meta.content
                ]);
            }
            return { steps, offered: L.PALETTES.map((p) => p.id), fonts: L.HEADING_FONTS.map((f) => f.id) };
            """,
        )
        self.assertEqual(
            res["steps"],
            [
                ["stone", "serif", "#45413b"],
                ["lavender", "sans", "#6942c0"],
                ["blush", "serif", "#c92a68"],
            ],
        )
        self.assertEqual(res["offered"], ["blush", "stone", "ocean", "sage", "lavender", "midnight"])
        self.assertEqual(res["fonts"], ["serif", "sans"])


class CommandCenterPwaAndGuardrailTests(unittest.TestCase):
    """Tests for PWA manifest, Service Worker precache completeness, and scope guardrails."""

    def test_manifest_and_service_worker_assets_exist(self):
        # Product spec: standalone offline PWA manifest icons and Service Worker precache asset list.
        manifest_path = APP_DIR / "manifest.webmanifest"
        manifest = json.loads(manifest_path.read_text("utf-8"))
        self.assertEqual(manifest["display"], "standalone")
        self.assertGreaterEqual(len(manifest["icons"]), 2)
        for icon in manifest["icons"]:
            icon_file = (APP_DIR / icon["src"].lstrip("./")).resolve()
            self.assertTrue(icon_file.exists(), f"Missing manifest icon: {icon['src']}")

        sw_text = (APP_DIR / "sw.js").read_text("utf-8")
        match = re.search(r"PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];", sw_text)
        self.assertIsNotNone(match, "PRECACHE_ASSETS array missing in sw.js")
        assets = re.findall(r'"([^"]+)"', match.group(1))
        self.assertGreaterEqual(len(assets), 8)
        for asset in assets:
            if asset == "./":
                continue
            target = (APP_DIR / asset.lstrip("./")).resolve()
            self.assertTrue(target.exists(), f"Missing sw.js precache asset: {asset}")

    def test_static_server_serves_app_shell_with_pwa_mime_types(self):
        # Product spec: HTTP static server serves first-launch setup shell and PWA manifest/JS MIME types.
        if str(APP_DIR) not in sys.path:
            sys.path.insert(0, str(APP_DIR))
        import serve

        handler = lambda *a, **kw: serve.QuietHandler(*a, directory=str(APP_DIR), **kw)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/") as resp:
                self.assertEqual(resp.status, 200)
                html = resp.read().decode("utf-8")
                self.assertIn("data-setup-panel", html)
                self.assertIn("data-setup-form", html)

            with urllib.request.urlopen(f"http://127.0.0.1:{port}/manifest.webmanifest") as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("application/manifest+json", resp.headers.get("Content-Type", ""))
                manifest = json.loads(resp.read().decode("utf-8"))
                self.assertEqual(manifest["display"], "standalone")

            with urllib.request.urlopen(f"http://127.0.0.1:{port}/src/state.js") as resp:
                self.assertEqual(resp.status, 200)
                self.assertIn("application/javascript", resp.headers.get("Content-Type", ""))
        finally:
            server.shutdown()
            server.server_close()

    def test_coach_and_default_templates_enforce_high_standard_behavior(self):
        # Product spec: coach output maintains direct execution framing without gentle self-care prompts.
        res = run_js("""
            const s = createConfiguredState("2027-01-18");
            const coachMessages = [];
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 0);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 1);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 2);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            return { coachMessages };
        """)
        for text in res["coachMessages"]:
            for forbidden in ("drink water", "brush your teeth", "depression", "mood check-in"):
                self.assertNotIn(forbidden, text)

    def test_service_worker_install_bypasses_http_cache_and_prunes_old_shell(self):
        # Intent: Bug fix ensuring Service Worker precache bypasses stale HTTP disk cache
        # (GitHub Pages max-age=600) and prunes prior cc27-shell-* caches before claiming clients.
        sw_src = (APP_DIR / "sw.js").read_text("utf-8")
        cache_match = re.search(r'CACHE_NAME\s*=\s*"([^"]+)"', sw_src)
        self.assertIsNotNone(cache_match)
        expected_cache = cache_match.group(1)
        assets_match = re.search(r"PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\];", sw_src)
        self.assertIsNotNone(assets_match)
        precache_assets = re.findall(r'"([^"]+)"', assets_match.group(1))

        script = f"""
        const listeners = {{}};
        let skipWaitingCalled = false;
        let claimCalled = false;
        let skipWaitingAfterAddAll = false;
        let addAllCompleted = false;
        let addedRequests = [];
        let openedCache = null;
        let deletedCaches = [];

        function Request(url, init) {{
            this.url = url;
            this.cache = (init && init.cache) || "default";
        }}
        const caches = {{
            open(name) {{
                openedCache = name;
                return {{
                    then(fn) {{
                        const res = fn({{
                            addAll(items) {{
                                addedRequests = items.map((item) =>
                                    typeof item === "string"
                                        ? {{ url: item, cache: "default" }}
                                        : {{ url: item.url, cache: item.cache }}
                                );
                                addAllCompleted = true;
                                return {{ then(next) {{ return next(); }} }};
                            }}
                        }});
                        return res && typeof res.then === "function" ? res : {{ then(next) {{ return next(); }} }};
                    }}
                }};
            }},
            keys() {{
                return {{
                    then(fn) {{
                        fn(["cc27-shell-v1", "cc27-shell-v2", "{expected_cache}"]);
                        return {{ then(next) {{ return next(); }} }};
                    }}
                }};
            }},
            delete(name) {{
                deletedCaches.push(name);
                return true;
            }}
        }};
        const self = {{
            addEventListener(type, handler) {{ listeners[type] = handler; }},
            skipWaiting() {{
                skipWaitingCalled = true;
                skipWaitingAfterAddAll = addAllCompleted;
            }},
            clients: {{
                claim() {{ claimCalled = true; }}
            }}
        }};
        {sw_src}
        listeners.install({{ waitUntil(_) {{}} }});
        listeners.activate({{ waitUntil(_) {{}} }});
        print(JSON.stringify({{
            openedCache,
            requestCount: addedRequests.length,
            cacheModes: Array.from(new Set(addedRequests.map((r) => r.cache))),
            skipWaitingCalled,
            skipWaitingAfterAddAll,
            deletedCaches,
            claimCalled
        }}));
        """
        proc = subprocess.run(
            [str(JSC_BIN), "-e", script],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            self.fail(f"jsc sw.js evaluation failed: {proc.stderr or proc.stdout}")
        res = json.loads([line for line in proc.stdout.splitlines() if line.strip()][-1])
        self.assertEqual(res["openedCache"], expected_cache)
        self.assertEqual(res["requestCount"], len(precache_assets))
        self.assertEqual(res["cacheModes"], ["reload"])
        self.assertTrue(res["skipWaitingCalled"])
        self.assertTrue(res["skipWaitingAfterAddAll"])
        self.assertEqual(res["deletedCaches"], ["cc27-shell-v1", "cc27-shell-v2"])
        self.assertTrue(res["claimCalled"])


if __name__ == "__main__":
    unittest.main()
