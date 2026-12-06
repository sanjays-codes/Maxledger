import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Repeat,
  Rocket,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
  X,
  type LucideIcon
} from "lucide-react";
import { useBackClose } from "../hooks/useBackClose";
import { useHelpProgress } from "../hooks/useHelpProgress";
import { confirmAction } from "../services/confirm";
import { HELP_CATEGORIES, HELP_TUTORIALS } from "../services/helpContent";
import { findCategory, findTutorial, tutorialPosition, tutorialsInCategory } from "../services/helpNav";
import { INTRO_TUTORIAL_ID } from "../services/helpLaunch";
import { completionPercent, countDone } from "../services/helpProgressMath";
import { searchCategories, searchTutorials } from "../services/helpSearch";
import type { HelpIconName } from "../services/helpTypes";

const ICONS: Record<HelpIconName, LucideIcon> = {
  rocket: Rocket,
  transactions: ArrowLeftRight,
  pending: Clock,
  distribution: Users,
  budgets: Wallet,
  recurring: Repeat,
  categories: Tags,
  analytics: BarChart3,
  security: ShieldCheck,
  settings: Settings
};

type View =
  | { kind: "home" }
  | { kind: "category"; categoryId: string }
  | { kind: "tutorial"; tutorialId: string; fromSearch: boolean };

/** Help Center foundation: categories, a tutorial list and a tutorial reader. */
export default function HelpCenter({ startTutorialId }: { startTutorialId?: string }) {
  const [view, setView] = useState<View>(() =>
    startTutorialId && findTutorial(startTutorialId)
      ? { kind: "tutorial", tutorialId: startTutorialId, fromSearch: false }
      : { kind: "home" }
  );
  const [query, setQuery] = useState("");
  const { progress, viewed, complete, reset } = useHelpProgress();
  const rootRef = useRef<HTMLElement>(null);
  const firstView = useRef(true);

  // Moving between Help views puts focus on the new title, so a screen reader announces
  // where it landed. The first view shown on open does not steal focus.
  const viewKey =
    view.kind === "home"
      ? "home"
      : view.kind === "category"
        ? `category:${view.categoryId}`
        : `tutorial:${view.tutorialId}`;

  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }

    rootRef.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [viewKey]);

  // Opening a tutorial, by any route, makes it the current one.
  const openTutorialId = view.kind === "tutorial" ? view.tutorialId : null;

  useEffect(() => {
    if (openTutorialId && findTutorial(openTutorialId)) viewed(openTutorialId);
  }, [openTutorialId, viewed]);

  async function restartProgress() {
    const confirmed = await confirmAction(
      "This clears which tutorials you have finished and where you left off. Your financial data is not affected.",
      { title: "Restart tutorial progress?", confirmLabel: "Restart", danger: true }
    );

    if (confirmed) reset();
  }

  const tutorial = view.kind === "tutorial" ? findTutorial(view.tutorialId) : undefined;
  const categoryId =
    view.kind === "category" ? view.categoryId : tutorial ? tutorial.categoryId : "";
  const category = categoryId ? findCategory(categoryId) : undefined;

  function goHome() {
    setView({ kind: "home" });
  }

  const fromSearch = view.kind === "tutorial" && view.fromSearch;

  // Leaving a tutorial returns to the search results if that is where it was opened.
  function goBackFromTutorial() {
    if (fromSearch || !category) goHome();
    else setView({ kind: "category", categoryId: category.id });
  }

  function openTutorial(tutorialId: string, opened: { fromSearch: boolean }) {
    setView({ kind: "tutorial", tutorialId, fromSearch: opened.fromSearch });
    window.scrollTo({ top: 0 });
  }

  // The phone's Back button steps out one level at a time.
  useBackClose(view.kind !== "home", goHome);
  useBackClose(view.kind === "tutorial", goBackFromTutorial);

  if (tutorial && category) {
    const position = tutorialPosition(tutorial.id);

    return (
      <section ref={rootRef} className="pending-page help-center hc9">
        <button type="button" className="help-back" onClick={goBackFromTutorial}>
          <ArrowLeft size={18} strokeWidth={1.5} />
          <span>{fromSearch ? "Search results" : category.title}</span>
        </button>

        <article className="help-reader">
          <h2 tabIndex={-1}>{tutorial.title}</h2>

          {position && (
            <p className="help-progress">
              Lesson {position.index} of {position.total}
            </p>
          )}

          <p className="help-lead">{tutorial.whatItDoes}</p>

          <h3>Why you need it</h3>
          <p>{tutorial.whyYouNeedIt}</p>

          <h3>Where to find it</h3>
          <p>{tutorial.whereToFind}</p>

          <h3>Steps</h3>
          <ol className="help-steps">
            {tutorial.steps.map(step => (
              <li key={step}>{step}</li>
            ))}
          </ol>

          {tutorial.example && (
            <div className="help-example">
              <strong>Example</strong>
              <p>{tutorial.example}</p>
            </div>
          )}

          {tutorial.notes && tutorial.notes.length > 0 && (
            <div className="help-note">
              <strong>Good to know</strong>
              <ul>
                {tutorial.notes.map(note => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          )}
        </article>

        <button
          type="button"
          className={`help-done${progress.completed.includes(tutorial.id) ? " is-done" : ""}`}
          onClick={() => complete(tutorial.id, !progress.completed.includes(tutorial.id))}
        >
          <CheckCircle2 size={18} strokeWidth={1.5} />
          <span>
            {progress.completed.includes(tutorial.id) ? "Completed" : "Mark as done"}
          </span>
        </button>

        {position && (
          <div className="help-pager">
            <button
              type="button"
              disabled={!position.prev}
              onClick={() => position.prev && openTutorial(position.prev.id, { fromSearch })}
            >
              <ChevronLeft size={18} strokeWidth={1.5} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!position.next}
              onClick={() => {
                if (!position.next) return;
                complete(tutorial.id, true);
                openTutorial(position.next.id, { fromSearch });
              }}
            >
              <span>Next</span>
              <ChevronRight size={18} strokeWidth={1.5} />
            </button>
          </div>
        )}
      </section>
    );
  }

  if (category) {
    const items = tutorialsInCategory(category.id);

    return (
      <section ref={rootRef} className="pending-page help-center hc9">
        <button type="button" className="help-back" onClick={goHome}>
          <ArrowLeft size={18} strokeWidth={1.5} />
          <span>Help Center</span>
        </button>

        <section className="welcome">
          <p>Help center</p>
          <h2 tabIndex={-1}>{category.title}</h2>
        </section>

        {items.length === 0 ? (
          <p className="help-empty">Tutorials for this section are coming soon.</p>
        ) : (
          <ul className="help-list">
            {items.map(item => (
              <li key={item.id}>
                <button type="button" onClick={() => openTutorial(item.id, { fromSearch: false })}>
                  {progress.completed.includes(item.id) ? (
                    <CheckCircle2 size={18} strokeWidth={1.5} className="help-check" role="img" aria-label="Completed" />
                  ) : (
                    <BookOpen size={18} strokeWidth={1.5} />
                  )}
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.summary}</small>
                  </span>
                  <ChevronRight size={18} strokeWidth={1.5} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const percent = completionPercent(progress, HELP_TUTORIALS.length);
  const continueTutorial = progress.current ? findTutorial(progress.current) : undefined;
  const recentTutorials = progress.recent.flatMap(id => {
    const item = findTutorial(id);

    return item && item.id !== progress.current ? [item] : [];
  });
  const searching = query.trim() !== "";
  const tutorialHits = searching ? searchTutorials(query) : [];
  const categoryHits = searching ? searchCategories(query) : [];
  const noHits = searching && tutorialHits.length === 0 && categoryHits.length === 0;

  return (
    <section ref={rootRef} className="pending-page help-center hc9">
      <section className="welcome">
        <p>Help center</p>
        <h2 tabIndex={-1}>How can we help?</h2>
      </section>

      <p className="help-intro">
        Short, step-by-step guides for every part of MaxLedger. Open one whenever you need it.
      </p>

      <div className="help-search" role="search">
        <Search size={18} strokeWidth={1.5} aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search tutorials"
          aria-label="Search tutorials"
          enterKeyHint="search"
          autoComplete="off"
        />
        {query !== "" && (
          <button type="button" className="help-clear" onClick={() => setQuery("")} aria-label="Clear search">
            <X size={18} strokeWidth={1.5} />
          </button>
        )}
      </div>

      <p className="hc9-sr" role="status" aria-live="polite">
        {searching
          ? noHits
            ? "No tutorials found."
            : `${tutorialHits.length + categoryHits.length} ${tutorialHits.length + categoryHits.length === 1 ? "result" : "results"}.`
          : ""}
      </p>

      {searching ? (
        <div className="help-results">
          {noHits && <p className="help-empty">No tutorials match &ldquo;{query.trim()}&rdquo;. Try a shorter word.</p>}

          {tutorialHits.length > 0 && (
            <>
              <h3 className="help-group">Tutorials</h3>
              <ul className="help-list">
                {tutorialHits.map(item => (
                  <li key={item.id}>
                    <button type="button" onClick={() => openTutorial(item.id, { fromSearch: true })}>
                      <BookOpen size={18} strokeWidth={1.5} />
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.summary}</small>
                        <em>{findCategory(item.categoryId)?.title}</em>
                      </span>
                      <ChevronRight size={18} strokeWidth={1.5} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {categoryHits.length > 0 && (
            <>
              <h3 className="help-group">Sections</h3>
              <ul className="help-list">
                {categoryHits.map(item => {
                  const Icon = ICONS[item.icon];

                  return (
                    <li key={item.id}>
                      <button type="button" onClick={() => setView({ kind: "category", categoryId: item.id })}>
                        <Icon size={18} strokeWidth={1.5} />
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.summary}</small>
                        </span>
                        <ChevronRight size={18} strokeWidth={1.5} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      ) : (
        <>
          <section className="help-progress-card" aria-label="Your progress">
            <div className="help-progress-top">
              <strong>Your progress</strong>
              <span>{percent}%</span>
            </div>
            <div
              className="help-progress-bar"
              role="progressbar"
              aria-label="Tutorials completed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`${progress.completed.length} of ${HELP_TUTORIALS.length} tutorials completed`}
            >
              <span className="mx-grow-x" style={{ width: `${percent}%` }} />
            </div>
            <p>
              {progress.completed.length} of {HELP_TUTORIALS.length} tutorials completed
            </p>
            {(progress.completed.length > 0 || progress.current) && (
              <button type="button" className="help-restart" onClick={() => void restartProgress()}>
                <RotateCcw size={18} strokeWidth={1.5} />
                Restart tutorial
              </button>
            )}
          </section>

          {continueTutorial && (
            <button
              type="button"
              className="help-tour"
              onClick={() => openTutorial(continueTutorial.id, { fromSearch: false })}
            >
              <BookOpen size={18} strokeWidth={1.5} />
              <span>
                <strong>Continue where you left off</strong>
                <small>{continueTutorial.title}</small>
              </span>
              <ChevronRight size={18} strokeWidth={1.5} />
            </button>
          )}

          <button
            type="button"
            className="help-tour"
            onClick={() => openTutorial(INTRO_TUTORIAL_ID, { fromSearch: false })}
          >
            <Rocket size={18} strokeWidth={1.5} />
            <span>
              <strong>New here? Take the intro tour</strong>
              <small>Start with the basics, then use Next to move through.</small>
            </span>
            <ChevronRight size={18} strokeWidth={1.5} />
          </button>
          <div className="help-cards">
            {HELP_CATEGORIES.map(item => {
              const Icon = ICONS[item.icon];
              const ids = tutorialsInCategory(item.id).map(tutorial => tutorial.id);
            const count = ids.length;
            const done = countDone(progress, ids);

              return (
                <button
                  type="button"
                  key={item.id}
                  className="help-card"
                  onClick={() => setView({ kind: "category", categoryId: item.id })}
                >
                  <span className="help-card-icon">
                    <Icon size={18} strokeWidth={1.5} />
                  </span>
                  <strong>{item.title}</strong>
                  <small>{item.summary}</small>
                  <em>
                    {count === 0
                      ? "Coming soon"
                      : done > 0
                        ? `${done} of ${count} done`
                        : `${count} ${count === 1 ? "guide" : "guides"}`}
                  </em>
                </button>
              );
            })}
          </div>

          {recentTutorials.length > 0 && (
            <>
              <h3 className="help-group">Recently viewed</h3>
              <ul className="help-list">
                {recentTutorials.map(item => (
                  <li key={item.id}>
                    <button type="button" onClick={() => openTutorial(item.id, { fromSearch: false })}>
                      <BookOpen size={18} strokeWidth={1.5} />
                      <span>
                        <strong>{item.title}</strong>
                        <small>{findCategory(item.categoryId)?.title}</small>
                      </span>
                      <ChevronRight size={18} strokeWidth={1.5} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
