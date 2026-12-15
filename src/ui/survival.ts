import type { Kind } from "../engine/types.ts";
import type { ProbeResult } from "../sandbox/probe.ts";

/** What one applied patch's own probe measured, kept so later patches can be checked against it. */
export interface RuleMeasurement {
  request: string;
  kinds: readonly Kind[];
  player: boolean;
}

export type SurvivalOutcome = "still-showing" | "no-longer-measurable" | "no-visible-change" | "unchecked";

export interface RuleStatus {
  request: string;
  outcome: SurvivalOutcome;
  /** One mono line, true to the measurement. */
  line: string;
}

export interface SurvivalReport {
  rules: RuleStatus[];
  /** Banner text; undefined when every earlier rule is still showing or nothing could be lost. */
  warning?: string;
}

/**
 * Compares each earlier rule's own probe with a cumulative probe (default rules vs. what is live now).
 * A rule is still showing only when every kind it changed is still changed, and the player flag it set
 * is still set. `null` means the cumulative probe timed out, so nothing may be claimed as surviving.
 */
export function compareSurvival(rules: readonly RuleMeasurement[], cumulative: ProbeResult | null): SurvivalReport {
  const statuses: RuleStatus[] = rules.map((rule) => {
    if (rule.kinds.length === 0 && !rule.player) {
      return {
        request: rule.request,
        outcome: "no-visible-change",
        line: `${rule.request} — no visible change was measured for this rule`,
      };
    }
    if (!cumulative) {
      return {
        request: rule.request,
        outcome: "unchecked",
        line: `${rule.request} — could not check earlier rules`,
      };
    }
    const survives =
      rule.kinds.every((kind) => cumulative.kinds.includes(kind)) && (!rule.player || cumulative.player);
    return survives
      ? { request: rule.request, outcome: "still-showing", line: `${rule.request} — still showing` }
      : {
          request: rule.request,
          outcome: "no-longer-measurable",
          line: `${rule.request} — no longer measurable (a later patch may have overwritten it)`,
        };
  });

  const lost = statuses.filter((status) => status.outcome === "no-longer-measurable").length;
  const unchecked = statuses.some((status) => status.outcome === "unchecked");
  const warning = lost
    ? lost === 1
      ? "an earlier rule is no longer measurable; a later patch may have overwritten it"
      : `${lost} earlier rules are no longer measurable; a later patch may have overwritten them`
    : unchecked
      ? "could not check earlier rules"
      : undefined;
  return { rules: statuses, warning };
}
