import { test } from "node:test";
import assert from "node:assert/strict";
import { compareSurvival, type RuleMeasurement } from "../src/ui/survival.ts";
import type { Kind } from "../src/engine/types.ts";

const rule = (request: string, kinds: Kind[] = [], player = false): RuleMeasurement => ({ request, kinds, player });
const probe = (kinds: Kind[] = [], player = false) => ({ kinds, player, notes: [] });

test("a rule whose kinds are all still changed is still showing", () => {
  const report = compareSurvival([rule("coins run away from me", ["coin"])], probe(["coin", "walker"]));
  assert.equal(report.rules[0].outcome, "still-showing");
  assert.equal(report.rules[0].line, "coins run away from me — still showing");
  assert.equal(report.warning, undefined);
});

test("a rule missing any of its kinds is no longer measurable and raises the warning", () => {
  const report = compareSurvival([rule("spikes turn into springs", ["spike", "spring"])], probe(["spike"]));
  assert.equal(report.rules[0].outcome, "no-longer-measurable");
  assert.match(report.rules[0].line, /no longer measurable \(a later patch may have overwritten it\)$/);
  assert.match(String(report.warning), /no longer measurable/);
});

test("a rule whose own probe measured no change says so and never warns", () => {
  const report = compareSurvival([rule("make the tick do nothing extra")], probe());
  assert.equal(report.rules[0].outcome, "no-visible-change");
  assert.equal(report.rules[0].line, "make the tick do nothing extra — no visible change was measured for this rule");
  assert.equal(report.warning, undefined);
});

test("the player flag must still be set for a rule that changed the player", () => {
  const survived = compareSurvival([rule("gravity is half as strong", [], true)], probe([], true));
  assert.equal(survived.rules[0].outcome, "still-showing");
  const lost = compareSurvival([rule("gravity is half as strong", [], true)], probe([], false));
  assert.equal(lost.rules[0].outcome, "no-longer-measurable");
  assert.match(String(lost.warning), /no longer measurable/);
});

test("a timed-out probe never claims survival and says it could not check", () => {
  const report = compareSurvival([rule("coins run away from me", ["coin"])], null);
  assert.equal(report.rules[0].outcome, "unchecked");
  assert.match(report.rules[0].line, /could not check earlier rules/);
  assert.equal(report.warning, "could not check earlier rules");
});
