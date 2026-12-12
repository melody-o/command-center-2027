"""Deterministic unit and asset tests for 2027 Command Center.

Tests execute the real JavaScript logic in src/state.js and src/coach.js
using macOS JavaScriptCore (jsc) and validate PWA manifest, Service Worker
asset completeness, and SCR-27 exclusion guardrails.
"""

import json
import pathlib
import re
import subprocess
import unittest

APP_DIR = pathlib.Path(__file__).resolve().parent.parent
JSC_BIN = pathlib.Path(
    "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"
)


def _strip_es_module_syntax(source: str) -> str:
    # Remove import blocks and export keywords so jsc can evaluate modules in one scope
    cleaned = re.sub(r"import\s+\{[\s\S]*?\}\s+from\s+[\"'][^\"']+[\"'];?", "", source)
    cleaned = re.sub(r"\bexport\s+(?=(?:const|let|var|function|async\s+function)\b)", "", cleaned)
    return cleaned


def run_js(snippet: str):
    """Evaluate snippet with state, coach, and vision modules loaded in JavaScriptCore."""
    state_src = _strip_es_module_syntax((APP_DIR / "src" / "state.js").read_text("utf-8"))
    coach_src = _strip_es_module_syntax((APP_DIR / "src" / "coach.js").read_text("utf-8"))
    vision_src = _strip_es_module_syntax((APP_DIR / "src" / "vision-db.js").read_text("utf-8"))
    script = f"""
{state_src}
{coach_src}
{vision_src}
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
    """Tests for SCR-27 state schema, binary scoring, 85% block gate, and modes."""

    def test_default_state_matches_captain_answers_and_three_roles(self):
        # Intent: SCR-27 submitted answers (phone-pwa, one-per-role, callout-sunday) and 3 roles
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            return {
                schemaVersion: s.schemaVersion,
                settings: s.settings,
                roleIds: Object.keys(s.roles),
                levels: ROLE_IDS.map((id) => s.roles[id].blockLevel)
            };
        """)
        self.assertEqual(res["schemaVersion"], 1)
        self.assertEqual(res["settings"]["accessMode"], "phone-pwa")
        self.assertEqual(res["settings"]["dailyMovesMode"], "one-per-role")
        self.assertEqual(res["settings"]["missGateMode"], "callout-sunday")
        self.assertEqual(res["roleIds"], ["athlete", "model", "boss"])
        self.assertEqual(res["levels"], [1, 1, 1])

    def test_binary_daily_scoring_and_undo(self):
        # Intent: SCR-27 binary 0/1 scoring with zero partial credit and live recalculation
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            ensureDayRecord(s, "2027-01-18");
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
        self.assertEqual(res["s2"]["remainingRoles"], ["Model"])

    def test_weekly_85_percent_threshold(self):
        # Intent: SCR-27 85% weekly bar (18/21 = 86% meets bar; 17/21 = 81% misses bar)
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            const weekDates = getWeekDates("2027-01-24"); // Mon Jan 18 .. Sun Jan 24
            // Complete 18 of 21 moves (6 days full, Sunday 0/3)
            for (let i = 0; i < 6; i += 1) {
                toggleDailyMove(s, weekDates[i], 0);
                toggleDailyMove(s, weekDates[i], 1);
                toggleDailyMove(s, weekDates[i], 2);
            }
            ensureDayRecord(s, weekDates[6]);
            const at18 = computeWeekStats(s, weekDates[6]);
            // Undo one move -> 17 of 21 = 81%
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
        # Intent: SCR-27 4-week progressive challenge block gated at 85% (24/28 unlocks; 23/28 repeats)
        res = run_js("""
            const s = createDefaultState("2027-01-04");
            s.roles.athlete.blockStartDate = "2027-01-04";
            s.roles.model.blockStartDate = "2027-01-04";
            // Athlete completes 24 of 28 days (86%) -> unlocks Block 2
            // Model completes 23 of 28 days (82%) -> repeats Block 1
            for (let i = 0; i < 28; i += 1) {
                const dKey = addDays("2027-01-04", i);
                ensureDayRecord(s, dKey);
                if (i < 24) toggleDailyMove(s, dKey, 0);
                if (i < 23) toggleDailyMove(s, dKey, 1);
            }
            const endDay = addDays("2027-01-04", 27);
            const athleteEval = evaluateBlockAdvancement(s, "athlete", endDay);
            const modelEval = evaluateBlockAdvancement(s, "model", endDay);
            return {
                athleteEval,
                modelEval,
                athleteLevel: s.roles.athlete.blockLevel,
                modelLevel: s.roles.model.blockLevel
            };
        """)
        self.assertEqual(res["athleteEval"]["outcome"], "unlocked")
        self.assertEqual(res["athleteLevel"], 2)
        self.assertEqual(res["modelEval"]["outcome"], "repeat")
        self.assertEqual(res["modelLevel"], 1)

    def test_blunt_coach_verdict_reacts_to_scores_and_misses(self):
        # Intent: SCR-27 deterministic blunt coach voice driven by live percentages and miss streaks
        res = run_js("""
            const s = createDefaultState("2027-01-20");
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
        # Intent: SCR-27 Question 2 flexible-three role stacking and Question 3 morning-audit gate
        res = run_js("""
            const s = createDefaultState("2027-01-19");
            s.settings.dailyMovesMode = "flexible-three";
            s.settings.missGateMode = "morning-audit";
            // Yesterday missed Model (slot 1)
            toggleDailyMove(s, "2027-01-18", 0);
            toggleDailyMove(s, "2027-01-18", 2);
            const beforeAudit = getYesterdayMissStatus(s, "2027-01-19");
            saveMissAudit(s, "2027-01-18", "Delayed agency emails past 8pm");
            const afterAudit = getYesterdayMissStatus(s, "2027-01-19");
            setDailyMoveRole(s, "2027-01-19", 1, "athlete");
            const stackedRole = s.days["2027-01-19"].moves[1].roleId;
            return { beforeAudit, afterAudit, stackedRole };
        """)
        self.assertTrue(res["beforeAudit"]["needsAudit"])
        self.assertEqual(res["beforeAudit"]["missedRoles"], ["Model"])
        self.assertFalse(res["afterAudit"]["needsAudit"])
        self.assertEqual(res["stackedRole"], "athlete")

    def test_weekly_review_and_52_week_grid(self):
        # Intent: SCR-27 Weekly review What moved / What slipped and 52-week 2027 grid
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            const weekDates = getWeekDates("2027-01-24");
            // Athlete 7/7 (100%), Own boss 6/7 (86%), Model 3/7 (43%)
            for (let i = 0; i < 7; i += 1) {
                toggleDailyMove(s, weekDates[i], 0);
                if (i < 6) toggleDailyMove(s, weekDates[i], 2);
                if (i < 3) toggleDailyMove(s, weekDates[i], 1);
            }
            saveWeeklyReview(s, weekDates[0], "Send Model pitches before 10am daily.");
            const review = computeWeeklyReview(s, weekDates[6]);
            const grid = computeYearGrid(s, weekDates[6]);
            return { review, gridLength: grid.length };
        """)
        self.assertEqual([r["roleId"] for r in res["review"]["whatMoved"]], ["athlete", "boss"])
        self.assertEqual([r["roleId"] for r in res["review"]["whatSlipped"]], ["model"])
        self.assertEqual(res["review"]["nextWeekFocus"], "Send Model pitches before 10am daily.")
        self.assertEqual(res["gridLength"], 52)

    def test_json_backup_round_trip_and_validation(self):
        # Intent: SCR-27 JSON export/import round-trip and malformed input rejection
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            toggleDailyMove(s, "2027-01-18", 0);
            updateRole(s, "model", { target2027: "Signed in NY and LA + 15 bookings." });
            const exported = JSON.stringify(exportBackup(s));
            const restored = importBackup(exported);
            const invalid = importBackup("{not valid json");
            const missingRoles = importBackup(JSON.stringify({ app: "command-center-2027", data: {} }));
            return {
                ok: restored.ok,
                done0: restored.state.days["2027-01-18"].moves[0].done,
                modelTarget: restored.state.roles.model.target2027,
                invalidOk: invalid.ok,
                missingRolesOk: missingRoles.ok
            };
        """)
        self.assertTrue(res["ok"])
        self.assertTrue(res["done0"])
        self.assertEqual(res["modelTarget"], "Signed in NY and LA + 15 bookings.")
        self.assertFalse(res["invalidOk"])
        self.assertFalse(res["missingRolesOk"])

    def test_athlete_defaults_and_cached_v1_migration_use_jiu_jitsu_training(self):
        # Intent: User request replacing track-running and threshold-interval Athlete defaults
        # with jiu-jitsu training, and migrating untouched v1 running defaults in localStorage.
        res = run_js("""
            const fresh = createDefaultState("2027-01-18");
            ensureDayRecord(fresh, "2027-01-18");
            const freshBlocks = Array.from({ length: 13 }, (_, idx) => getBlockTitle("athlete", idx + 1));
            const athleteVision = getAllVisions([]).find((item) => item.id === "starter-athlete");

            const cachedV1 = createDefaultState("2026-12-11");
            cachedV1.roles.athlete.target2027 = "Podium race standard and sculpted conditioning.";
            cachedV1.roles.athlete.dailyTemplate = "45-min threshold intervals and mobility";
            cachedV1.roles.athlete.quarters = {
                Q1: "Build threshold base and unbroken training rhythm.",
                Q2: "Hit spring race qualifying pace and peak power.",
                Q3: "Hold podium conditioning through summer races.",
                Q4: "Finish 2027 faster and stronger than every prior block."
            };
            cachedV1.days["2026-12-11"] = {
                dateKey: "2026-12-11",
                moves: [
                    {
                        roleId: "athlete",
                        title: "45-min threshold intervals and mobility",
                        done: true,
                        completedAt: "2026-12-11T18:00:00.000Z"
                    },
                    {
                        roleId: "model",
                        title: cachedV1.roles.model.dailyTemplate,
                        done: false,
                        completedAt: null
                    },
                    {
                        roleId: "boss",
                        title: cachedV1.roles.boss.dailyTemplate,
                        done: false,
                        completedAt: null
                    }
                ]
            };
            const store = {
                data: { [STORAGE_KEY]: JSON.stringify(cachedV1) },
                getItem(k) { return this.data[k] || null; },
                setItem(k, v) { this.data[k] = v; }
            };
            const migrated = loadState(store);

            const customized = createDefaultState("2026-12-11");
            customized.roles.athlete.target2027 = "IBJJF Pans gold medal.";
            customized.roles.athlete.dailyTemplate = "60-min no-gi positional sparring";
            customized.days["2026-12-11"] = {
                dateKey: "2026-12-11",
                moves: [
                    { roleId: "athlete", title: "60-min no-gi positional sparring", done: false, completedAt: null },
                    { roleId: "model", title: customized.roles.model.dailyTemplate, done: false, completedAt: null },
                    { roleId: "boss", title: customized.roles.boss.dailyTemplate, done: false, completedAt: null }
                ]
            };
            const preserved = importBackup(JSON.stringify(customized)).state;

            return {
                freshAthlete: fresh.roles.athlete,
                freshMoveTitle: fresh.days["2027-01-18"].moves[0].title,
                freshBlocks,
                athleteVisionCaption: athleteVision ? athleteVision.caption : null,
                migratedAthlete: migrated.roles.athlete,
                migratedMove: migrated.days["2026-12-11"].moves[0],
                preservedTarget: preserved.roles.athlete.target2027,
                preservedTemplate: preserved.roles.athlete.dailyTemplate,
                preservedMoveTitle: preserved.days["2026-12-11"].moves[0].title
            };
        """)
        expected_template = "45-min jiu-jitsu drilling, live rounds, and mobility"
        expected_target = "Tournament podium standard and sharp mat conditioning."
        self.assertEqual(res["freshAthlete"]["dailyTemplate"], expected_template)
        self.assertEqual(res["freshAthlete"]["target2027"], expected_target)
        self.assertEqual(res["freshMoveTitle"], expected_template)
        self.assertEqual(res["freshBlocks"][0], "Mat base & drilling")
        self.assertEqual(res["freshBlocks"][1], "Guard retention")
        self.assertEqual(res["freshBlocks"][11], "Competition peak")
        self.assertEqual(res["athleteVisionCaption"], "Championship jiu-jitsu built in daily mat reps.")
        for text in [
            res["freshAthlete"]["dailyTemplate"],
            res["freshAthlete"]["target2027"],
            *res["freshAthlete"]["quarters"].values(),
            *res["freshBlocks"],
            res["athleteVisionCaption"],
        ]:
            self.assertNotIn("threshold", text.lower())

        self.assertEqual(res["migratedAthlete"]["dailyTemplate"], expected_template)
        self.assertEqual(res["migratedAthlete"]["target2027"], expected_target)
        self.assertEqual(
            res["migratedAthlete"]["quarters"]["Q1"],
            "Build jiu-jitsu mat base, drilling volume, and unbroken training rhythm.",
        )
        self.assertEqual(
            res["migratedAthlete"]["quarters"]["Q4"],
            "Finish 2027 sharper and stronger on the mat than every prior block.",
        )
        self.assertEqual(res["migratedMove"]["title"], expected_template)
        self.assertTrue(res["migratedMove"]["done"])
        self.assertEqual(res["migratedMove"]["completedAt"], "2026-12-11T18:00:00.000Z")

        self.assertEqual(res["preservedTarget"], "IBJJF Pans gold medal.")
        self.assertEqual(res["preservedTemplate"], "60-min no-gi positional sparring")
        self.assertEqual(res["preservedMoveTitle"], "60-min no-gi positional sparring")


class CommandCenterPwaAndGuardrailTests(unittest.TestCase):
    """Tests for PWA manifest, Service Worker precache completeness, and scope guardrails."""

    def test_manifest_and_service_worker_assets_exist(self):
        # Intent: SCR-27 offline PWA manifest and Service Worker asset completeness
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
        # Intent: SCR-27 local server and PWA asset serving with proper manifest and JS MIME types
        import http.server
        import socketserver
        import threading
        import urllib.request
        import sys

        sys.path.insert(0, str(APP_DIR))
        import serve

        handler = lambda *a, **kw: serve.QuietHandler(*a, directory=str(APP_DIR), **kw)
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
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
        # Intent: Verbatim user words excluding gentle self-care prompts in default templates and coach output
        res = run_js("""
            const s = createDefaultState("2027-01-18");
            const templates = ROLE_IDS.map((id) => s.roles[id].dailyTemplate.toLowerCase());
            const coachMessages = [];
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 0);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 1);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            toggleDailyMove(s, "2027-01-18", 2);
            coachMessages.push(getCoachVerdict(s, "2027-01-18").message.toLowerCase());
            return { templates, coachMessages };
        """)
        for text in res["templates"] + res["coachMessages"]:
            for forbidden in ("drink water", "brush your teeth", "depression", "mood check-in"):
                self.assertNotIn(forbidden, text)

    def test_service_worker_install_bypasses_http_cache_and_prunes_old_shell(self):
        # Intent: Bug fix ensuring cc27-shell-v2 precache bypasses stale HTTP disk cache
        # (GitHub Pages max-age=600) and deletes cc27-shell-v1 before claiming clients.
        sw_src = (APP_DIR / "sw.js").read_text("utf-8")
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
                        fn(["cc27-shell-v1", "cc27-shell-v2"]);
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
        self.assertEqual(res["openedCache"], "cc27-shell-v2")
        self.assertEqual(res["requestCount"], 11)
        self.assertEqual(res["cacheModes"], ["reload"])
        self.assertTrue(res["skipWaitingCalled"])
        self.assertTrue(res["skipWaitingAfterAddAll"])
        self.assertEqual(res["deletedCaches"], ["cc27-shell-v1"])
        self.assertTrue(res["claimCalled"])


if __name__ == "__main__":
    unittest.main()
