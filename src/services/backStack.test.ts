import { describe, expect, it } from "vitest";
import { createBackStack, type BackEnv } from "./backStack";

/**
 * A pretend browser: a history list, a Back button, and manual control over
 * when deferred work, history steps and timers run.
 */
function world() {
  const entries: number[] = [0];
  let index = 0;
  let counter = 0;
  const listeners: Array<() => void> = [];
  const deferred: Array<() => void> = [];
  const steps: Array<() => void> = [];
  const timers = new Map<number, () => void>();
  let timerId = 0;

  const go = (delta: number) => {
    steps.push(() => {
      index = Math.max(0, Math.min(entries.length - 1, index + delta));
      listeners.forEach(listener => listener());
    });
  };

  const env: BackEnv = {
    history: {
      pushState: () => {
        entries.splice(index + 1);
        counter += 1;
        entries.push(counter);
        index += 1;
      },
      go
    },
    onPop: listener => listeners.push(listener),
    defer: fn => deferred.push(fn),
    setTimer: fn => {
      timerId += 1;
      timers.set(timerId, fn);
      return timerId;
    },
    clearTimer: id => timers.delete(id as number)
  };

  const runDeferred = () => {
    while (deferred.length) deferred.shift()?.();
  };
  const runSteps = () => {
    while (steps.length) steps.shift()?.();
  };

  return {
    env,
    stack: createBackStack(env),
    position: () => index,
    length: () => entries.length,
    runDeferred,
    runSteps,
    /** Lets everything that is waiting finish. */
    settle() {
      for (let i = 0; i < 5; i += 1) {
        runDeferred();
        runSteps();
      }
    },
    /** The user presses the phone's Back button. */
    pressBack() {
      if (index > 0) go(-1);
    },
    fireTimers() {
      const due = [...timers.values()];
      timers.clear();
      due.forEach(fn => fn());
    },
    dropSteps() {
      steps.length = 0;
    }
  };
}

describe("back stack", () => {
  it("adds one history entry for an open layer", () => {
    const w = world();

    w.stack.register(() => undefined);
    w.settle();

    expect(w.position()).toBe(1);
    expect(w.stack.size()).toBe(1);
  });

  it("closes the layer when Back is pressed, and leaves history clean", () => {
    const w = world();
    let closed = 0;

    w.stack.register(() => {
      closed += 1;
    });
    w.settle();
    w.pressBack();
    w.settle();

    expect(closed).toBe(1);
    expect(w.position()).toBe(0);
    expect(w.stack.size()).toBe(0);
  });

  it("removes the history entry when the layer is closed from the screen", () => {
    const w = world();
    let closed = 0;

    const remove = w.stack.register(() => {
      closed += 1;
    });
    w.settle();
    remove();
    w.settle();

    expect(closed).toBe(0);
    expect(w.position()).toBe(0);
  });

  it("closes the newest layer first, then the next one", () => {
    const w = world();
    const order: string[] = [];

    w.stack.register(() => order.push("tab"));
    w.settle();
    w.stack.register(() => order.push("form"));
    w.settle();

    expect(w.position()).toBe(2);

    w.pressBack();
    w.settle();
    expect(order).toEqual(["form"]);
    expect(w.position()).toBe(1);

    w.pressBack();
    w.settle();
    expect(order).toEqual(["form", "tab"]);
    expect(w.position()).toBe(0);
  });

  it("does nothing to history for a layer that opens and closes at once", () => {
    const w = world();

    const remove = w.stack.register(() => undefined);
    remove();
    w.settle();

    expect(w.position()).toBe(0);
    expect(w.length()).toBe(1);
  });

  it("keeps the other layer working when a lower one is closed from the screen", () => {
    const w = world();
    const order: string[] = [];

    const removeTab = w.stack.register(() => order.push("tab"));
    w.settle();
    w.stack.register(() => order.push("form"));
    w.settle();

    removeTab();
    w.settle();
    expect(w.position()).toBe(1);
    expect(w.stack.size()).toBe(1);

    w.pressBack();
    w.settle();
    expect(order).toEqual(["form"]);
    expect(w.position()).toBe(0);
  });

  it("copes with a new layer opening while a step back is still running", () => {
    const w = world();
    let secondClosed = 0;

    const removeFirst = w.stack.register(() => undefined);
    w.settle();

    removeFirst();
    w.runDeferred(); // starts stepping back, not finished yet
    w.stack.register(() => {
      secondClosed += 1;
    });
    w.settle();

    expect(w.stack.size()).toBe(1);
    expect(w.position()).toBe(1);

    w.pressBack();
    w.settle();

    expect(secondClosed).toBe(1);
    expect(w.position()).toBe(0);
  });

  it("ignores history changes when nothing of ours is open", () => {
    const w = world();

    w.stack.register(() => undefined)();
    w.settle();
    w.env.history.go(-1);
    w.settle();

    expect(w.stack.size()).toBe(0);
  });

  it("recovers when the browser never reports the step back", () => {
    const w = world();

    const remove = w.stack.register(() => undefined);
    w.settle();
    remove();
    w.runDeferred(); // go(-1) is now pending
    w.dropSteps(); // the browser never answers

    w.stack.register(() => undefined);
    w.runDeferred(); // blocked while waiting

    expect(w.position()).toBe(1);

    w.fireTimers(); // timeout releases the wait
    w.settle();

    expect(w.stack.size()).toBe(1);
  });
});
