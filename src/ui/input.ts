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
    // One entry per finger currently pressing this button, so two fingers never release each other.
    const held = new Set<number>();
    const apply = () => {
      const down = held.size > 0;
      if (kind === "left") manual.left = down;
      else if (kind === "right") manual.right = down;
      else if (kind === "jump") {
        if (down && !manual.jumpHeld) manual.jumpQueued = true;
        manual.jumpHeld = down;
      }
    };
    const press = (e: PointerEvent) => {
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      held.add(e.pointerId);
      apply();
      realInput();
    };
    // Any lift — release, cancel, capture loss, or drifting off the button — drops that finger.
    const lift = (e: Event) => {
      const id = (e as PointerEvent).pointerId;
      if (!held.delete(id)) return;
      apply();
    };
    const drift = (e: PointerEvent) => {
      if (!held.has(e.pointerId)) return;
      const b = button.getBoundingClientRect();
      const inside = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
      if (!inside) {
        held.delete(e.pointerId);
        apply();
      }
    };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointermove", drift);
    button.addEventListener("pointerup", lift);
    button.addEventListener("pointercancel", lift);
    button.addEventListener("pointerleave", lift);
    button.addEventListener("lostpointercapture", lift);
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
