export interface Starter {
  text: string;
  tag?: string;
  /** Runs the fixed test patch through the sandbox instead of sending the text to the model. */
  fixture?: boolean;
}

export const STARTERS: Starter[] = [
  { text: "coins run away from me" },
  { text: "gravity is half as strong" },
  { text: "walkers move twice as fast" },
  { text: "spikes turn into springs" },
  { text: "double jump goes higher" },
  { text: "Test the safety net", tag: "FIXED TEST PATCH", fixture: true },
];
