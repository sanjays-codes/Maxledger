import { useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Repeat,
  Rocket,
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
import { HELP_CATEGORIES } from "../services/helpContent";
import { findCategory, findTutorial, tutorialPosition, tutorialsInCategory } from "../services/helpNav";
import { INTRO_TUTORIAL_ID } from "../services/helpLaunch";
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
      <section className="pending-page help-center">
        <button type="button" className="help-back" onClick={goBackFromTutorial}>
          <ArrowLeft size={18} />
          <span>{fromSearch ? "Search results" : category.title}</span>
        </button>

        <article className="help-reader">
          <h2>{tutorial.title}</h2>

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

        {position && (
          <div className="help-pager">
            <button
              type="button"
              disabled={!position.prev}
              onClick={() => position.prev && openTutorial(position.prev.id, { fromSearch })}
            >
              <ChevronLeft size={18} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={!position.next}
              onClick={() => position.next && openTutorial(position.next.id, { fromSearch })}
            >
              <span>Next</span>
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </section>
    );
  }

  if (category) {
    const items = tutorialsInCategory(category.id);

    return (
      <section className="pending-page help-center">
        <button type="button" className="help-back" onClick={goHome}>
          <ArrowLeft size={18} />
          <span>Help Center</span>
        </button>

        <section className="welcome">
          <p>HELP CENTER</p>
          <h2>{category.title}</h2>
        </section>

        {items.length === 0 ? (
          <p className="help-empty">Tutorials for this section are coming soon.</p>
        ) : (
          <ul className="help-list">
            {items.map(item => (
              <li key={item.id}>
                <button type="button" onClick={() => openTutorial(item.id, { fromSearch: false })}>
                  <BookOpen size={18} />
                  <span>
                    <strong>{item.title}</strong>
                    <small>{item.summary}</small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const searching = query.trim() !== "";
  const tutorialHits = searching ? searchTutorials(query) : [];
  const categoryHits = searching ? searchCategories(query) : [];
  const noHits = searching && tutorialHits.length === 0 && categoryHits.length === 0;

  return (
    <section className="pending-page help-center">
      <section className="welcome">
        <p>HELP CENTER</p>
        <h2>How can we help?</h2>
      </section>

      <p className="help-intro">
        Short, step-by-step guides for every part of MaxLedger. Open one whenever you need it.
      </p>

      <div className="help-search" role="search">
        <Search size={18} aria-hidden="true" />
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
            <X size={18} />
          </button>
        )}
      </div>

      {searching ? (
        <div className="help-results" aria-live="polite">
          {noHits && <p className="help-empty">No tutorials match &ldquo;{query.trim()}&rdquo;. Try a shorter word.</p>}

          {tutorialHits.length > 0 && (
            <>
              <h3 className="help-group">Tutorials</h3>
              <ul className="help-list">
                {tutorialHits.map(item => (
                  <li key={item.id}>
                    <button type="button" onClick={() => openTutorial(item.id, { fromSearch: true })}>
                      <BookOpen size={18} />
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.summary}</small>
                        <em>{findCategory(item.categoryId)?.title}</em>
                      </span>
                      <ChevronRight size={18} />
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
                        <Icon size={18} />
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.summary}</small>
                        </span>
                        <ChevronRight size={18} />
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
          <button
            type="button"
            className="help-tour"
            onClick={() => openTutorial(INTRO_TUTORIAL_ID, { fromSearch: false })}
          >
            <Rocket size={20} />
            <span>
              <strong>New here? Take the intro tour</strong>
              <small>Start with the basics, then use Next to move through.</small>
            </span>
            <ChevronRight size={18} />
          </button>
          <div className="help-cards">
            {HELP_CATEGORIES.map(item => {
              const Icon = ICONS[item.icon];
              const count = tutorialsInCategory(item.id).length;

              return (
                <button
                  type="button"
                  key={item.id}
                  className="help-card"
                  onClick={() => setView({ kind: "category", categoryId: item.id })}
                >
                  <span className="help-card-icon">
                    <Icon size={20} />
                  </span>
                  <strong>{item.title}</strong>
                  <small>{item.summary}</small>
                  <em>{count === 0 ? "Coming soon" : `${count} ${count === 1 ? "guide" : "guides"}`}</em>
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
