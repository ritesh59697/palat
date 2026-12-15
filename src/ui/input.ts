import type { Input } from "../engine/types.ts";

export interface InputFlags {
  left: boolean;
  right: boolean;
  jumpQueued: boolean;
  jumpHeld: boolean;
}

const JUMP_CODES = new Set(["Space", "ArrowUp", "KeyW"]);
const LEFT_CODES = new Set(["ArrowLeft", "KeyA"]);
const RIGHT_CODES = new Set(["ArrowRight", "KeyD"]);

/**
 * Keyboard, touch controls and the scripted demo all meet in one input path.
 * `manual` holds real input; `scripted` is owned by the auto-demo; `read`
 * merges both into the frame's Input and consumes queued jump presses.
 */
export function createInput(scripted: InputFlags) {
  const manual: InputFlags = { left: false, right: false, jumpQueued: false, jumpHeld: false };
  const realListeners: (() => void)[] = [];
  const realInput = () => {
    for (const fn of realListeners) fn();
  };

  addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (LEFT_CODES.has(e.code)) manual.left = true;
    else if (RIGHT_CODES.has(e.code)) manual.right = true;
    else if (JUMP_CODES.has(e.code)) {
      if (!manual.jumpHeld) manual.jumpQueued = true;
      manual.jumpHeld = true;
      e.preventDefault();
    } else return;
    realInput();
  });
  addEventListener("keyup", (e) => {
    if (LEFT_CODES.has(e.code)) manual.left = false;
    else if (RIGHT_CODES.has(e.code)) manual.right = false;
    else if (JUMP_CODES.has(e.code)) manual.jumpHeld = false;
  });
  addEventListener("blur", () => {
    manual.left = false;
    manual.right = false;
    manual.jumpHeld = false;
  });

  for (const button of document.querySelectorAll<HTMLElement>("[data-touch]")) {
    const kind = button.dataset.touch;
    const set = (held: boolean) => {
      if (kind === "left") manual.left = held;
      else if (kind === "right") manual.right = held;
      else if (kind === "jump") {
        if (held && !manual.jumpHeld) manual.jumpQueued = true;
        manual.jumpHeld = held;
      }
    };
    button.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      set(true);
      realInput();
    });
    const release = (e: Event) => {
      e.preventDefault();
      set(false);
    };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", () => set(false));
    button.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  return {
    manual,
    /** The merged frame input. Queued jumps are consumed once ticks have run. */
    read(ticks: number): Input {
      const input: Input = {
        left: manual.left || scripted.left,
        right: manual.right || scripted.right,
        jumpPressed: manual.jumpQueued || scripted.jumpQueued,
        jumpHeld: manual.jumpHeld || scripted.jumpHeld,
      };
      if (ticks > 0) {
        manual.jumpQueued = false;
        scripted.jumpQueued = false;
      }
      return input;
    },
    /** Called on any real key or touch, so the scripted demo can stand down. */
    onRealInput(fn: () => void): void {
      realListeners.push(fn);
    },
  };
}
