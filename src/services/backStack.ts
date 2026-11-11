/**
 * Makes the phone's Back button close things, one layer at a time.
 *
 * Each open popup, form or sub-screen registers a handler while it is open.
 * For every handler we add one entry to the browser history. When the Back
 * button is pressed the WebView steps back one history entry, we get a
 * `popstate` event, and the most recently opened layer closes. With nothing
 * open there is no entry to step back to, so Back leaves the app as usual.
 *
 * The logic takes its browser pieces as `env` so it can be tested without a
 * browser.
 */

export interface BackEnv {
  history: { pushState(state: unknown, title: string): void; go(delta: number): void };
  /** Calls `listener` whenever the history position changes. */
  onPop(listener: () => void): void;
  /** Runs `fn` right after the current code finishes. */
  defer(fn: () => void): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
}

export interface BackStack {
  /** Adds a layer. Returns a function that removes it again. */
  register(close: () => void): () => void;
  /** Number of layers currently open. */
  size(): number;
}

/** How long to wait for the browser to finish stepping back. */
const STEP_TIMEOUT_MS = 600;

export function createBackStack(env: BackEnv): BackStack {
  const layers: { close: () => void }[] = [];

  // History entries we added. Kept equal to layers.length once things settle.
  let depth = 0;
  // True while we wait for a history step that we started ourselves.
  let stepping = false;
  let timer: unknown;
  let queued = false;
  let counter = 0;

  function settle() {
    if (stepping) return;

    if (depth > layers.length) {
      // Layers were closed from the screen: remove their history entries.
      const extra = depth - layers.length;

      depth = layers.length;
      stepping = true;
      timer = env.setTimer(() => {
        stepping = false;
        settle();
      }, STEP_TIMEOUT_MS);
      env.history.go(-extra);

      return;
    }

    while (depth < layers.length) {
      counter += 1;
      env.history.pushState({ maxledgerBack: counter }, "");
      depth += 1;
    }
  }

  // Waits a moment so a layer that opens and closes in the same instant
  // (React does this in development) leaves the history alone.
  function queueSettle() {
    if (queued) return;

    queued = true;
    env.defer(() => {
      queued = false;
      settle();
    });
  }

  env.onPop(() => {
    if (stepping) {
      // The step we started has finished.
      stepping = false;
      env.clearTimer(timer);
      settle();

      return;
    }

    // Not ours: nothing of ours is open, so leave it to the browser.
    if (depth === 0) return;

    // The Back button was pressed: close the layer opened last.
    depth -= 1;

    const top = layers.pop();

    top?.close();
    settle();
  });

  return {
    register(close) {
      const layer = { close };

      layers.push(layer);
      queueSettle();

      return () => {
        const index = layers.indexOf(layer);

        // Already closed by the Back button.
        if (index === -1) return;

        layers.splice(index, 1);
        queueSettle();
      };
    },
    size: () => layers.length
  };
}

function browserEnv(): BackEnv {
  return {
    history: window.history,
    onPop: listener => window.addEventListener("popstate", listener),
    defer: fn => queueMicrotask(fn),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: id => window.clearTimeout(id as number)
  };
}

const noLayers: BackStack = {
  register: () => () => undefined,
  size: () => 0
};

const shared: BackStack =
  typeof window === "undefined" ? noLayers : createBackStack(browserEnv());

/** Registers a layer on the app-wide back stack. */
export function registerBackHandler(close: () => void): () => void {
  return shared.register(close);
}
