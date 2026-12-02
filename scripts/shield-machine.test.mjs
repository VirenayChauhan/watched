/**
 * The shield's engage/release logic is a pure function, so it gets real tests.
 * Run with: npm run test:shield
 */
import { initialMachine, stepShield } from "../src/lib/shieldMachine.ts";
import { SENSITIVITY_POLICY } from "../src/lib/types.ts";

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  \x1b[31m✗\x1b[0m ${name} — ${error.message}`);
  }
}

function eq(actual, expected, label = "") {
  if (actual !== expected) throw new Error(`${label} expected ${expected}, got ${actual}`);
}

const balanced = SENSITIVITY_POLICY.balanced; // trigger 2, release 1, hold 2200
const strict = SENSITIVITY_POLICY.strict; // trigger 1, release 0, hold 1800
const relaxed = SENSITIVITY_POLICY.relaxed; // trigger 3, release 1, hold 2400

console.log("\nwatched · shield machine\n");

test("balanced: one face (you) does not blur the screen", () => {
  const result = stepShield(initialMachine, 1, 0, balanced);
  eq(result.state.shield, "clear");
  eq(result.transition, null);
});

test("balanced: a second face engages immediately", () => {
  const result = stepShield(initialMachine, 2, 1000, balanced);
  eq(result.state.shield, "shielded");
  eq(result.transition, "engage");
});

test("shielded: releases only after the hold window elapses", () => {
  let state = stepShield(initialMachine, 2, 0, balanced).state;
  const firstCalmFrame = stepShield(state, 1, 500, balanced);
  eq(firstCalmFrame.state.shield, "shielded", "still shielded at 500ms");
  eq(firstCalmFrame.transition, null);
  state = firstCalmFrame.state; // calmSince = 500

  const tooEarly = stepShield(state, 1, 2600, balanced); // 2100ms of calm < 2200
  eq(tooEarly.state.shield, "shielded");
  eq(tooEarly.transition, null);

  const late = stepShield(tooEarly.state, 1, 2701, balanced); // 2201ms of calm
  eq(late.state.shield, "clear");
  eq(late.transition, "release");
});

test("shielded: a returning face restarts the calm timer (no flicker)", () => {
  let state = stepShield(initialMachine, 2, 0, balanced).state;
  state = stepShield(state, 1, 100, balanced).state; // calm starts at 100
  const intruderBack = stepShield(state, 2, 1500, balanced);
  eq(intruderBack.state.calmSince, null, "calm timer reset");
  eq(intruderBack.state.shield, "shielded");

  const stillShielded = stepShield(intruderBack.state, 1, 1600, balanced);
  eq(stillShielded.transition, null, "hold restarts from 1600");
  eq(stillShielded.state.calmSince, 1600);
});

test("strict: any face blurs, empty room releases", () => {
  const engage = stepShield(initialMachine, 1, 0, strict);
  eq(engage.transition, "engage");
  const calm = stepShield(engage.state, 0, 100, strict);
  eq(calm.state.shield, "shielded");
  const released = stepShield(calm.state, 0, 100 + strict.holdMs + 1, strict);
  eq(released.transition, "release");
});

test("relaxed: two faces are tolerated, a crowd is not", () => {
  eq(stepShield(initialMachine, 2, 0, relaxed).state.shield, "clear");
  const crowd = stepShield(initialMachine, 3, 0, relaxed);
  eq(crowd.transition, "engage");
});

test("an empty room is not a threat under the default policy", () => {
  const result = stepShield(initialMachine, 0, 0, balanced);
  eq(result.state.shield, "clear");
});

test("the machine never re-engages while already engaged", () => {
  const engaged = stepShield(initialMachine, 2, 0, balanced).state;
  const again = stepShield(engaged, 3, 200, balanced);
  eq(again.transition, null);
  eq(again.state.shield, "shielded");
});

console.log(`\n${passed} tests passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
