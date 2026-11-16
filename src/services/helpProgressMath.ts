/**
 * Pure rules for Help Center progress. No storage and no React here, so the
 * rules can be tested on their own. Progress only ever holds tutorial ids.
 */
export interface HelpProgress {
  /** Ids of tutorials the person has finished. */
  completed: string[];
  /** The tutorial last opened and not yet finished, or null. */
  current: string | null;
  /** Most recently opened tutorials, newest first. */
  recent: string[];
}

export const MAX_RECENT = 3;

export const EMPTY_PROGRESS: HelpProgress = { completed: [], current: null, recent: [] };

const unique = (ids: string[]) => [...new Set(ids)];

/**
 * Turns whatever was stored into safe progress. Unknown ids (for example a
 * tutorial removed in a later version) and malformed values are dropped.
 */
export function sanitizeProgress(
  raw: unknown,
  validIds: readonly string[]
): HelpProgress {
  if (typeof raw !== "object" || raw === null) return { ...EMPTY_PROGRESS };

  const valid = new Set(validIds);
  const source = raw as Record<string, unknown>;
  const list = (value: unknown): string[] =>
    Array.isArray(value)
      ? unique(
          value.filter((id): id is string => typeof id === "string" && valid.has(id))
        )
      : [];

  const completed = list(source.completed);
  const current =
    typeof source.current === "string" &&
    valid.has(source.current) &&
    !completed.includes(source.current)
      ? source.current
      : null;

  return { completed, current, recent: list(source.recent).slice(0, MAX_RECENT) };
}

/** The person opened a tutorial. It becomes the current one unless already finished. */
export function markViewed(progress: HelpProgress, id: string): HelpProgress {
  return {
    completed: progress.completed,
    current: progress.completed.includes(id) ? progress.current : id,
    recent: [id, ...progress.recent.filter(item => item !== id)].slice(0, MAX_RECENT)
  };
}

/** Marks a tutorial finished, or not finished again. */
export function setCompleted(
  progress: HelpProgress,
  id: string,
  done: boolean
): HelpProgress {
  if (done) {
    return {
      ...progress,
      completed: unique([...progress.completed, id]),
      current: progress.current === id ? null : progress.current
    };
  }

  return { ...progress, completed: progress.completed.filter(item => item !== id) };
}

/** Whole-number percentage of tutorials finished, 0 to 100. */
export function completionPercent(progress: HelpProgress, total: number): number {
  if (total <= 0) return 0;

  return Math.min(100, Math.round((progress.completed.length / total) * 100));
}

/** How many of the given tutorial ids are finished. */
export function countDone(progress: HelpProgress, ids: readonly string[]): number {
  return ids.filter(id => progress.completed.includes(id)).length;
}

/** Keeps anything done before saved progress finished loading. */
export function mergeProgress(loaded: HelpProgress, live: HelpProgress): HelpProgress {
  return {
    completed: unique([...loaded.completed, ...live.completed]),
    current: live.current ?? loaded.current,
    recent: unique([...live.recent, ...loaded.recent]).slice(0, MAX_RECENT)
  };
}
