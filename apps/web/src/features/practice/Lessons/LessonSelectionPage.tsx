import type { ReactNode } from "react";
import "./LessonSelectionPage.css";
import "./DesktopLessons.css";
import MobileMenu, { type AccountAction } from "../MobileMenu";
import CoachFox from "../CoachFox";
import { passages, type Passage } from "../passage";
import { useDesktopLayout } from "../useDesktopLayout";

type LessonSelectionPageProps = {
  account?: AccountAction;
  children?: ReactNode;
  selectedDifficulty: Passage["difficulty"] | null;
  onDifficultyChange: (difficulty: Passage["difficulty"] | null) => void;
  onStartPractice: (passageId: number) => void;
};

export default function LessonSelectionPage({
  account,
  children,
  selectedDifficulty,
  onDifficultyChange,
  onStartPractice,
}: LessonSelectionPageProps) {
  const wide = useDesktopLayout();
  const filteredPassages = passages.filter(
    (passage) => selectedDifficulty === null || passage.difficulty === selectedDifficulty
  );
  const cards = wide ? filteredPassages : filteredPassages.slice(0, 1);
  const remainingPassages = filteredPassages.slice(cards.length);

  return (
    <div className="lesson-selection-page">
      <header className="lesson-selection-header">
        <img
          className="lesson-brand"
          src="/images/accentsteps-wordmark.svg"
          alt="AccentSteps"
          width="184"
          height="32"
        />
        <img
          className="lesson-accent-indicator"
          src="/images/us-flag.svg"
          alt={wide ? "" : "American English"}
          width="30"
          height="20"
        />
        {wide ? <span>American English</span> : (
          <MobileMenu account={account} onPassage={onStartPractice} />
        )}
      </header>
      <main className="lesson-selection">
        <header className="lesson-intro">
          <p className="lesson-eyebrow">YOUR DAILY PRACTICE</p>
          <h1>Choose your lesson</h1>
          <p className="lesson-greeting">A little practice, every day.</p>
          {wide && <CoachFox pose="ready" />}
        </header>
        {children}
        <div className="difficulty-filters" role="group" aria-label="Filter by difficulty">
          <button
            type="button"
            aria-pressed={selectedDifficulty === null}
            onClick={() => onDifficultyChange(null)}
          >
            All levels
          </button>
          <button
            type="button"
            aria-pressed={selectedDifficulty === "Beginner"}
            onClick={() => onDifficultyChange("Beginner")}
          >
            Beginner
          </button>
          <button
            type="button"
            aria-pressed={selectedDifficulty === "Intermediate"}
            onClick={() => onDifficultyChange("Intermediate")}
          >
            Intermediate
          </button>
          <button
            type="button"
            aria-pressed={selectedDifficulty === "Advanced"}
            onClick={() => onDifficultyChange("Advanced")}
          >
            Advanced
          </button>
        </div>
        <section className="passages">
          {!wide && cards.length > 0 && <h2>Featured lesson</h2>}
          {cards.map((passage, index) => (
            <LessonCard
              key={passage.id}
              passage={passage}
              wide={wide}
              showExcerpt={wide && cards.length > 1}
              featured={index === 0}
              onStartPractice={onStartPractice}
            />
          ))}
          {remainingPassages.length > 0 && (
            <section className="more-lessons" aria-labelledby="more-lessons-title">
              <h2 id="more-lessons-title">More lessons</h2>
              <ul className="more-lessons-list">
                {remainingPassages.map((passage) => {
                  return (
                    <li key={passage.id}>
                      <button
                        type="button"
                        className="lesson-row"
                        aria-label={`Practise passage: ${passage.title}`}
                        onClick={() => onStartPractice(passage.id)}
                      >
                        <img
                          className="lesson-row-thumbnail"
                          src={`/images/${passage.image}`}
                          alt=""
                          width="80"
                          height="64"
                        />
                        <span className="lesson-row-copy">
                          <span className="lesson-row-title">{passage.title}</span>
                          <span className="lesson-row-meta">
                            <LessonMeta passage={passage} />
                          </span>
                        </span>
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <path d="m9 5 7 7-7 7" />
                        </svg>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </section>
      </main>
    </div>
  );
}

function LessonMeta({ passage, wide = false }: { passage: Passage; wide?: boolean }) {
  const count = passage.text.match(/\S+/g)?.length ?? 0;
  return (
    <>
      {wide && <LevelIcon difficulty={passage.difficulty} />}
      {wide ? <span className="lesson-level">{passage.difficulty}</span> : passage.difficulty}
      {" "}<span aria-hidden="true">·</span> {count} {count === 1 ? "word" : "words"}
    </>
  );
}

function excerpt(text: string) {
  const start = text.split(/\s+/).slice(0, 14).join(" ");
  // Prefer a complete sentence over a preview ending in a few words of the next one.
  const complete = start.match(/^.*[.!?](?=\s|$)/)?.[0];
  return complete ?? (start === text ? start : `${start}…`);
}

type LessonCardProps = {
  passage: Passage;
  wide: boolean;
  showExcerpt: boolean;
  featured: boolean;
  onStartPractice: (passageId: number) => void;
};

function LessonCard({ passage, wide, showExcerpt, featured, onStartPractice }: LessonCardProps) {
  const Heading = wide ? "h2" : "h3";
  return (
    <article className="lesson-card">
      <img className="lesson-card-image" src={`/images/${passage.image}`} alt="" />
      {wide && featured && (
        <span className="lesson-featured">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="m12 1 3.25 7.3 7.75.9-5.8 5.5 1.55 7.85L12 18.5l-6.75 4.05L6.8 14.7 1 9.2l7.75-.9z" />
          </svg>
          Featured
        </span>
      )}
      <Heading>{passage.title}</Heading>
      <p className="lesson-card-meta">
        <LessonMeta passage={passage} wide={wide} />
      </p>
      <p className="lesson-preview">{showExcerpt ? excerpt(passage.text) : passage.text}</p>
      <button
        type="button"
        className="practise-passage"
        aria-label={`Practise passage: ${passage.title}`}
        onClick={() => onStartPractice(passage.id)}
      >
        Practise passage
        {wide && (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h16m-7-7 7 7-7 7" />
          </svg>
        )}
      </button>
    </article>
  );
}

function LevelIcon({ difficulty }: { difficulty: Passage["difficulty"] }) {
  const color = { Beginner: "#02736a", Intermediate: "#d45607", Advanced: "#325b92" };
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill={color[difficulty]} aria-hidden="true">
      <rect x="0" y="9" width="4" height="6" rx="2" />
      <rect x="6" y="5" width="4" height="10" rx="2" opacity={difficulty === "Beginner" ? 0.24 : 1} />
      <rect x="12" y="1" width="4" height="14" rx="2" opacity={difficulty === "Advanced" ? 1 : 0.24} />
    </svg>
  );
}
