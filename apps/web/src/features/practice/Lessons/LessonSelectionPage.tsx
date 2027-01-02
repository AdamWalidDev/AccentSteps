import { useRef, type ReactNode } from "react";
import "./LessonSelectionPage.css";
import "./DesktopLessons.css";
import type { PracticeNavigation } from "../usePracticeNavigation";
import MobileMenu, { type AccountAction } from "../MobileMenu";
import CoachFox from "../CoachFox";
import SessionRecap from "./SessionRecap";
import type { PracticeSession, SoundFocus } from "./practiceSession";
import { passages, type Passage } from "../passage";
import { useDesktopLayout } from "../useDesktopLayout";
import { useLanguage } from "../../../language";
import { LanguagePicker } from "../../../LanguagePicker";
import { lessonTitle, levelName } from "../../../locale";

type LessonSelectionPageProps = {
  menu: PracticeNavigation["menu"];
  account?: AccountAction;
  children?: ReactNode;
  daily?: ReactNode;
  onRetryDaily?: () => void;
  selectedDifficulty: Passage["difficulty"] | null;
  onDifficultyChange: (difficulty: Passage["difficulty"] | null) => void;
  session?: PracticeSession;
  recapHidden: boolean;
  onRecapHidden: (hidden: boolean) => void;
  onStartPractice: (passageId: number, target?: SoundFocus) => void;
};

export default function LessonSelectionPage({
  account,
  menu,
  children,
  daily,
  onRetryDaily,
  session,
  recapHidden,
  onRecapHidden,
  selectedDifficulty,
  onDifficultyChange,
  onStartPractice,
}: LessonSelectionPageProps) {
  const { language, t } = useLanguage();
  const wide = useDesktopLayout();
  const compact = !wide || !!session;
  const showFeaturedHeading = !wide && !session;
  const main = useRef<HTMLElement>(null);

  function browseLessons() {
    const title = main.current?.querySelector<HTMLElement>(".lesson-intro h1");
    title?.focus({ preventScroll: true });
    title?.scrollIntoView({ block: "start" });
  }

  function toggleRecap(hidden: boolean) {
    onRecapHidden(hidden);
    requestAnimationFrame(() => {
      main.current?.querySelector<HTMLButtonElement>(hidden ? ".recap-restore" : ".recap-next button")?.focus({ preventScroll: true });
    });
  }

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
          alt={wide ? "" : t("American English", "الإنجليزية الأمريكية")}
          width="30"
          height="20"
        />
        {wide && <span>{t("American English", "الإنجليزية الأمريكية")}</span>}
        {wide && daily && <button type="button" className="pip-browse" onClick={browseLessons}>{t("All lessons", "كل الدروس")}</button>}
        <LanguagePicker />
        {!wide && (
          <MobileMenu menu={menu} account={account} onPassage={onStartPractice}
            onLessons={daily ? () => menu.leave(() => requestAnimationFrame(browseLessons)) : undefined} />
        )}
      </header>
      <main
        ref={main}
        className="lesson-selection"
        data-session={session ? "" : undefined}
        data-compact={compact ? "" : undefined}
      >
        {session && !recapHidden && (
          <SessionRecap session={session} wide={wide} onDismiss={() => toggleRecap(true)} onStartPractice={onStartPractice} />
        )}
        {daily}
        <header className="lesson-intro">
          {!session && !daily && <p className="lesson-eyebrow">{t("YOUR DAILY PRACTICE", "تدريبك اليومي")}</p>}
          <h1 tabIndex={daily ? -1 : undefined}>{t("Choose your lesson", "اختر درسك")}</h1>
          {session && recapHidden && (
            <button type="button" className="recap-restore" onClick={() => toggleRecap(false)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 8a7.4 7.4 0 1 1 .8 6M2.5 3.5V8h4.8M10 6v4l2.8 2" />
              </svg>
              {t("Show recap", "عرض الملخص")}
            </button>
          )}
          {!session && !daily && <p className="lesson-greeting">{t("A little practice, every day.", "تدرّب قليلًا كل يوم.")}</p>}
          {!session && !daily && wide && <CoachFox pose="ready" />}
        </header>
        {children}
        <div className="difficulty-filters" role="group" aria-label={t("Filter by difficulty", "اختر مستوى الصعوبة")}>
          <button
            type="button"
            aria-label={t("All levels", "كل المستويات")}
            aria-pressed={selectedDifficulty === null}
            onClick={() => onDifficultyChange(null)}
          >
            {compact ? t("All", "الكل") : t("All levels", "كل المستويات")}
          </button>
          {(["Beginner", "Intermediate", "Advanced"] as const).map(level => (
            <button key={level} type="button" aria-pressed={selectedDifficulty === level}
              onClick={() => onDifficultyChange(level)}>
              {levelName(level, language)}
            </button>
          ))}
        </div>
        <section className="passages">
          {showFeaturedHeading && cards.length > 0 && <h2>{t("Featured lesson", "درس مميّز")}</h2>}
          {cards.map((passage, index) => (
            <LessonCard
              key={passage.id}
              passage={passage}
              wide={wide}
              heading={showFeaturedHeading ? "h3" : "h2"}
              showExcerpt={!wide || cards.length > 1}
              featured={index === 0}
              onStartPractice={onStartPractice}
            />
          ))}
          {remainingPassages.length > 0 && (
            <section className="more-lessons" aria-labelledby="more-lessons-title">
              <h2 id="more-lessons-title">{t("More lessons", "المزيد من الدروس")}</h2>
              <ul className="more-lessons-list">
                {remainingPassages.map((passage) => {
                  const title = lessonTitle(passage.title, language);
                  return (
                    <li key={passage.id}>
                      <button
                        type="button"
                        className="lesson-row"
                        aria-label={t(`Practise passage: ${title}`, `تدرّب على نص «${title}»`)}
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
                          <span className="lesson-row-title">{title}</span>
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
        {onRetryDaily && (
          <div className="pip-error" aria-live="polite">
            {t("Today’s practice is unavailable.", "تعذّر تحميل تدريب اليوم.")}{" "}
            <button type="button" onClick={onRetryDaily}>{t("Try again", "حاول مرة أخرى")}</button>
          </div>
        )}
      </main>
    </div>
  );
}

function LessonMeta({ passage, wide = false }: { passage: Passage; wide?: boolean }) {
  const { language, t } = useLanguage();
  const level = levelName(passage.difficulty, language);
  const count = passage.text.match(/\S+/g)?.length ?? 0;
  return (
    <>
      {wide && <LevelIcon difficulty={passage.difficulty} />}
      {wide ? <span className="lesson-level">{level}</span> : level}
      {" "}<span aria-hidden="true">·</span> {count} {t(count === 1 ? "word" : "words", "كلمة")}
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
  heading: "h2" | "h3";
  showExcerpt: boolean;
  featured: boolean;
  onStartPractice: (passageId: number) => void;
};

function LessonCard({ passage, wide, heading: Heading, showExcerpt, featured, onStartPractice }: LessonCardProps) {
  const { language, t } = useLanguage();
  const title = lessonTitle(passage.title, language);
  return (
    <article className="lesson-card">
      <img className="lesson-card-image" src={`/images/${passage.image}`} alt="" />
      {wide && featured && (
        <span className="lesson-featured">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="m12 1 3.25 7.3 7.75.9-5.8 5.5 1.55 7.85L12 18.5l-6.75 4.05L6.8 14.7 1 9.2l7.75-.9z" />
          </svg>
          {t("Featured", "مميّز")}
        </span>
      )}
      <Heading>{title}</Heading>
      <p className="lesson-card-meta">
        <LessonMeta passage={passage} wide={wide} />
      </p>
      <p className="lesson-preview" lang="en" dir="ltr">{showExcerpt ? excerpt(passage.text) : passage.text}</p>
      <button
        type="button"
        className="practise-passage"
        aria-label={t(`Practise passage: ${title}`, `تدرّب على نص «${title}»`)}
        onClick={() => onStartPractice(passage.id)}
      >
        {t("Practise passage", "تدرّب على النص")}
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
