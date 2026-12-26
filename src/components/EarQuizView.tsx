import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Volume2, Star, RotateCcw, CheckCircle2, XCircle, Music } from 'lucide-react';
import type { Lesson } from '../data/lessons';
import { playGuitarNote } from '../lib/audio';

const ALL_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

interface EarQuizViewProps {
  lesson: Lesson;
  onBack: () => void;
  onComplete: (xp: number, minutes: number, accuracy: number) => void;
  nextLessonTitle?: string;
  onNextLesson?: () => void;
}

function normalizeNoteName(note: string): string {
  const trimmed = note.trim();
  if (!trimmed) return 'C';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).replace(/\d+$/, '');
}

function buildOptions(correctNote: string): string[] {
  const target = normalizeNoteName(correctNote);
  const pool = ALL_NOTE_NAMES.filter((n) => n !== target);
  const distractors: string[] = [];

  while (distractors.length < 3 && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    distractors.push(pool.splice(idx, 1)[0]);
  }

  const combined = [target, ...distractors];
  for (let i = combined.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined;
}

export function EarQuizView({
  lesson,
  onBack,
  onComplete,
  nextLessonTitle,
  onNextLesson,
}: EarQuizViewProps) {
  const questions = lesson.notes;
  const total = questions.length;

  const [index, setIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [completedOnce, setCompletedOnce] = useState(false);
  const [attemptKey, setAttemptKey] = useState(0);

  const currentNote = questions[index];
  const targetName = currentNote ? normalizeNoteName(currentNote.note) : '';

  const options = useMemo(() => {
    if (!currentNote) return [];
    return buildOptions(currentNote.note);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentNote, index, attemptKey]);

  const playCurrent = useCallback(() => {
    if (!currentNote) return;
    playGuitarNote(currentNote.stringIndex, currentNote.fret, 1.1);
  }, [currentNote]);

  useEffect(() => {
    if (!finished && currentNote) {
      const timer = window.setTimeout(() => {
        playCurrent();
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [finished, currentNote, index, playCurrent]);

  const handleSelect = (option: string) => {
    if (selected !== null || !currentNote) return;
    setSelected(option);

    const isCorrect = option === targetName;
    const nextCorrect = isCorrect ? correctCount + 1 : correctCount;
    if (isCorrect) {
      setCorrectCount(nextCorrect);
    }

    window.setTimeout(() => {
      if (index + 1 >= total) {
        const accuracy = total > 0 ? Math.round((nextCorrect / total) * 100) : 0;
        setFinished(true);
        if (!completedOnce) {
          setCompletedOnce(true);
          onComplete(lesson.xp, Math.max(1, lesson.durationMin), accuracy);
        }
      } else {
        setIndex((i) => i + 1);
        setSelected(null);
      }
    }, 850);
  };

  const handleRestart = () => {
    setIndex(0);
    setCorrectCount(0);
    setSelected(null);
    setFinished(false);
    setAttemptKey((k) => k + 1);
  };

  if (total === 0) {
    return (
      <div className="space-y-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm opacity-75 hover:opacity-100 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад
        </button>
        <div className="card p-6 text-center space-y-3">
          <Music className="w-8 h-8 mx-auto opacity-60" />
          <div className="text-lg font-bold">В этом уроке пока нет нот для квиза</div>
        </div>
      </div>
    );
  }

  if (finished) {
    const accuracy = Math.round((correctCount / total) * 100);
    const stars = accuracy >= 85 ? 3 : accuracy >= 60 ? 2 : 1;

    return (
      <div className="space-y-6 max-w-xl mx-auto">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm opacity-75 hover:opacity-100 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          К урокам
        </button>

        <div className="card p-8 text-center space-y-6">
          <div className="flex items-center justify-center gap-2">
            {[1, 2, 3].map((s) => (
              <Star
                key={s}
                className="w-10 h-10 transition-transform"
                style={{
                  color: s <= stars ? '#F59E0B' : 'rgba(148,163,184,0.35)',
                  fill: s <= stars ? '#F59E0B' : 'none',
                }}
              />
            ))}
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Квиз завершён!</h2>
            <p className="text-sm opacity-75">{lesson.title}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="card-muted p-4 rounded-xl">
              <div className="text-3xl font-bold" style={{ color: 'var(--accent)' }}>
                {accuracy}%
              </div>
              <div className="text-xs opacity-70 mt-1">Точность</div>
            </div>
            <div className="card-muted p-4 rounded-xl">
              <div className="text-3xl font-bold" style={{ color: 'var(--accent-2)' }}>
                {correctCount}/{total}
              </div>
              <div className="text-xs opacity-70 mt-1">Верных ответов</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              onClick={handleRestart}
              className="card-muted px-5 py-3 rounded-xl font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Пройти снова
            </button>
            {onNextLesson && correctCount > 0 ? (
              <button
                onClick={onNextLesson}
                className="px-6 py-3 rounded-xl font-semibold text-white transition cursor-pointer hover:opacity-90"
                style={{ background: 'var(--accent-2)' }}
              >
                Следующий урок{nextLessonTitle ? `: ${nextLessonTitle}` : ''} →
              </button>
            ) : (
              <button
                onClick={onBack}
                className="px-6 py-3 rounded-xl font-semibold text-white transition cursor-pointer hover:opacity-90"
                style={{ background: 'var(--accent)' }}
              >
                {correctCount === 0 ? 'К списку уроков' : 'Готово'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const progressPct = Math.round(((index + (selected ? 1 : 0)) / total) * 100);

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm opacity-75 hover:opacity-100 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад
        </button>

        <div className="text-sm font-semibold opacity-80">
          Вопрос {index + 1} из {total}
        </div>
      </div>

      <div className="card p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs opacity-70">
            <span>{lesson.title}</span>
            <span>Верно: {correctCount}</span>
          </div>
          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'rgba(148,163,184,0.2)' }}>
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%`, background: 'var(--accent)' }}
            />
          </div>
        </div>

        <div className="card-muted p-6 rounded-2xl text-center space-y-4">
          <div className="text-sm opacity-75">
            Какая нота прозвучала?
          </div>

          <button
            onClick={playCurrent}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl font-semibold text-white transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
            style={{ background: 'var(--accent-2)' }}
          >
            <Volume2 className="w-5 h-5" />
            Послушать снова
          </button>

          <div className="text-xs opacity-60">
            Струна {currentNote.stringIndex} · Лад {currentNote.fret}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {options.map((option) => {
            const isSelected = selected === option;
            const isCorrectOption = option === targetName;
            const showCorrect = selected !== null && isCorrectOption;
            const showWrong = selected !== null && isSelected && !isCorrectOption;

            let borderColor = 'transparent';
            let background: string | undefined;
            let textColor: string | undefined;

            if (showCorrect) {
              borderColor = '#22C55E';
              background = 'rgba(34, 197, 94, 0.16)';
              textColor = '#22C55E';
            } else if (showWrong) {
              borderColor = '#EF4444';
              background = 'rgba(239, 68, 68, 0.16)';
              textColor = '#EF4444';
            }

            return (
              <button
                key={option}
                onClick={() => handleSelect(option)}
                disabled={selected !== null}
                className="card-muted py-6 px-4 rounded-2xl text-2xl sm:text-3xl font-bold transition hover:scale-[1.02] active:scale-[0.98] disabled:cursor-default disabled:hover:scale-100 cursor-pointer flex items-center justify-center gap-2 border-2"
                style={{
                  borderColor,
                  background,
                  color: textColor,
                }}
              >
                <span>{option}</span>
                {showCorrect && <CheckCircle2 className="w-6 h-6 shrink-0" />}
                {showWrong && <XCircle className="w-6 h-6 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
