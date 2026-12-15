/** A canned patch reply, used to prove the sandbox rejects a bad rule without a model call. */
export interface Fixture {
  /** Shown on the card and in the session table. */
  label: string;
  /** Reply in the same format the model returns: SUMMARY plus @@ hook sections. */
  reply: string;
}

export const FIXTURE_ID = "fixture";
export const FIXTURE_MODEL = "fixture";

/** An onTick that never returns. The sim gate must kill it and the live game must stay untouched. */
export const SAFETY_NET_FIXTURE: Fixture = {
  label:
    "FIXED TEST PATCH: a deliberately broken rule (an infinite loop) sent through the real sandbox. No model call.",
  reply: [
    "SUMMARY: a deliberately broken rule that never returns",
    "@@ onTick",
    "function (w, dt) { while (true) {} }",
  ].join("\n"),
};
