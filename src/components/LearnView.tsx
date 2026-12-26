import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Ear,
  Flame,
  Guitar,
  Hand,
  Lock,
  Music,
  Play,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react';
import { LESSONS, LEVELS, type Lesson, type LevelId } from '../data/lessons';
import { playGuitarNote, playUiClick } from '../lib/audio';

interface LearnViewProps {
  onStartLesson: (lesson: Lesson) => void;
  onOpenPro: () => void;
  xp: number;
  minutesUsed: number;
  dailyLimit: number;
  progress: Record<string, number>;
}

type BlockId = 'base' | 'rhythm' | 'ear' | 'finale';

const PASS_ACCURACY = 70;

export function LearnView({
  onStartLesson,
  onOpenPro,
  xp,
  minutesUsed,
  dailyLimit,
  progress,
}: LearnViewProps) {
  const [selectedLevel, setSelectedLevel] = useState<LevelId>(1);
  const [openBlockId, setOpenBlockId] = useState<BlockId | null>(null);
  const [filter, setFilter] = useState<'all' | 'free' | 'pro'>('all');
  const [previewAll, setPreviewAll] = useState(true);

  const levelMeta = LEVELS.find((l) => l.id === selectedLevel) ?? LEVELS[0];
  const levelLessons = LESSONS.filter((l) => l.level === selectedLevel);
  const filtered = levelLessons.filter((l) => {
    if (filter === 'free') return !l.proOnly;
    if (filter === 'pro') return Boolean(l.proOnly);
    return true;
  });

  const blocks = [
    {
      id: 'base' as BlockId,
      title: 'Основа и техника',
      subtitle: 'Пошаговые упражнения на бегущей дорожке',
      gradient: `linear-gradient(135deg, ${levelMeta.color} 0%, #6366F1 100%)`,
      color: levelMeta.color,
      icon: Guitar,
      items: filtered.filter((l) => !l.isFinale && l.kind !== 'ear' && !l.strumPattern),
    },
    {
      id: 'rhythm' as BlockId,
      title: 'Ритм и бой',
      subtitle: 'Отработка схем боя ↓ ↑ × и ровного темпа',
      gradient: 'linear-gradient(135deg, #EC4899 0%, #FF5A36 100%)',
      color: '#EC4899',
      icon: Hand,
      items: filtered.filter((l) => !l.isFinale && l.kind !== 'ear' && Boolean(l.strumPattern)),
    },
    {
      id: 'ear' as BlockId,
      title: 'Слух и ноты',
      subtitle: 'Интерактивные тесты на распознавание нот',
      gradient: 'linear-gradient(135deg, #6366F1 0%, #06B6D4 100%)',
      color: '#6366F1',
      icon: Ear,
      items: filtered.filter((l) => !l.isFinale && l.kind === 'ear'),
    },
    {
      id: 'finale' as BlockId,
      title: 'Финал уровня',
      subtitle: levelMeta.finaleSong,
      gradient: 'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
      color: '#F59E0B',
      icon: Music,
      items: filtered.filter((l) => Boolean(l.isFinale)),
    },
  ].filter((b) => b.items.length > 0);

  const activeBlock = openBlockId ? blocks.find((b) => b.id === openBlockId) ?? null : null;

  const isLessonUnlocked = (idxInLevel: number): boolean => {
    if (previewAll) return true;
    if (idxInLevel === 0) return true;
    const prev = levelLessons[idxInLevel - 1];
    return prev ? (progress[prev.id] ?? 0) >= PASS_ACCURACY : true;
  };

  // Dedicated window when a block card is clicked
  if (activeBlock) {
    const BlockIcon = activeBlock.icon;
    return (
      <div className="space-y-4">
        <div
          className="rounded-3xl p-4 sm:p-5 text-white flex items-center justify-between gap-4 shadow-lg"
          style={{ background: activeBlock.gradient }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => {
                playUiClick(480);
                setOpenBlockId(null);
              }}
              className="px-3 py-2 rounded-xl bg-black/25 hover:bg-black/35 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition"
            >
              <ArrowLeft className="w-4 h-4" /> Блоки
            </button>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                {levelMeta.name}
              </div>
              <div className="text-lg sm:text-xl font-black truncate flex items-center gap-2">
                <BlockIcon className="w-5 h-5 shrink-0" />
                {activeBlock.title}
              </div>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-black/25 text-xs font-black shrink-0">
            {activeBlock.items.length} ур.
          </span>
        </div>

        {/* Horizontal 2-column grid of lessons inside the block */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activeBlock.items.map((lesson) => {
            const idxInLevel = levelLessons.findIndex((l) => l.id === lesson.id);
            const unlocked = isLessonUnlocked(idxInLevel);
            const bestAcc = progress[lesson.id] ?? 0;
            const passed = bestAcc >= PASS_ACCURACY;
            const stars =
              bestAcc >= 90 ? 3 : bestAcc >= 75 ? 2 : bestAcc >= PASS_ACCURACY ? 1 : 0;
            const isFinale = Boolean(lesson.isFinale);
            const isEar = lesson.kind === 'ear';
            const numberLabel = lesson.id.split('-')[1] ?? String(idxInLevel + 1);

            return (
              <div
                key={lesson.id}
                className="card p-3.5 flex items-center justify-between gap-3 transition hover:border-[var(--accent)]/60"
                style={{
                  borderColor: isFinale
                    ? '#F59E0B'
                    : passed
                      ? 'rgba(16, 185, 129, 0.5)'
                      : 'var(--border)',
                  opacity: unlocked ? 1 : 0.6,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-black shrink-0 text-sm"
                    style={{
                      backgroundColor: !unlocked
                        ? 'var(--surface-2)'
                        : passed
                          ? 'rgba(16, 185, 129, 0.2)'
                          : `${activeBlock.color}22`,
                      color: !unlocked
                        ? 'var(--text-muted)'
                        : passed
                          ? '#10B981'
                          : activeBlock.color,
                    }}
                  >
                    {!unlocked ? (
                      <Lock className="w-4 h-4" />
                    ) : passed ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : isFinale ? (
                      <Music className="w-4 h-4" />
                    ) : isEar ? (
                      <Ear className="w-4 h-4" />
                    ) : (
                      numberLabel
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate flex items-center gap-1.5">
                      <span className="truncate">{lesson.title}</span>
                      {lesson.proOnly && !isFinale && !previewAll && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] uppercase shrink-0">
                          Pro
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] mt-0.5">
                      <span>{lesson.bpm} BPM</span>
                      {lesson.strumPattern && (
                        <span className="font-mono text-[var(--text)]/80">
                          {lesson.strumPattern}
                        </span>
                      )}
                      <span className="text-amber-400 font-semibold flex items-center gap-0.5">
                        <Sparkles className="w-3 h-3" /> +{lesson.xp}
                      </span>
                      {stars > 0 && (
                        <span className="flex items-center text-amber-400">
                          {Array.from({ length: stars }).map((_, i) => (
                            <Star key={i} className="w-3 h-3 fill-current" />
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  disabled={!unlocked}
                  onClick={() => {
                    playUiClick(lesson.proOnly && !previewAll ? 360 : 660);
                    if (lesson.proOnly && !previewAll) {
                      onOpenPro();
                    } else {
                      onStartLesson(lesson);
                    }
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-white shrink-0 flex items-center gap-1 transition active:scale-95 disabled:opacity-40 cursor-pointer"
                  style={{
                    backgroundColor: !unlocked
                      ? '#475569'
                      : isFinale
                        ? '#F59E0B'
                        : lesson.proOnly && !previewAll
                          ? '#334155'
                          : 'var(--accent)',
                  }}
                >
                  {!unlocked ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : lesson.proOnly && !previewAll ? (
                    'Pro'
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" /> Играть
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact horizontal stats bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="card px-3.5 py-2.5 flex items-center gap-2.5">
          <Flame className="w-5 h-5 text-orange-500 shrink-0" />
          <div>
            <div className="text-[10px] text-[var(--text-muted)] font-semibold">Серия</div>
            <div className="text-base font-black leading-tight">5 дн.</div>
          </div>
        </div>
        <div className="card px-3.5 py-2.5 flex items-center gap-2.5">
          <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-[10px] text-[var(--text-muted)] font-semibold">Опыт</div>
            <div className="text-base font-black leading-tight">{xp} XP</div>
          </div>
        </div>
        <div className="card px-3.5 py-2.5 flex items-center gap-2.5">
          <Clock className="w-5 h-5 text-emerald-500 shrink-0" />
          <div>
            <div className="text-[10px] text-[var(--text-muted)] font-semibold">Сегодня</div>
            <div className="text-base font-black leading-tight">
              {minutesUsed}/{dailyLimit}м
            </div>
          </div>
        </div>
        <button
          onClick={() => setPreviewAll((p) => !p)}
          className="card px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition"
          style={{
            borderColor: previewAll ? '#10B981' : 'var(--border)',
            backgroundColor: previewAll ? 'rgba(16, 185, 129, 0.12)' : 'var(--surface)',
          }}
        >
          <div className="text-left">
            <div className="text-[10px] text-[var(--text-muted)] font-semibold">Режим</div>
            <div
              className="text-xs font-black leading-tight"
              style={{ color: previewAll ? '#10B981' : 'var(--text)' }}
            >
              {previewAll ? 'Все открыты' : 'Строго 70%+'}
            </div>
          </div>
          <Crown className="w-4 h-4 text-[var(--accent)] shrink-0" />
        </button>
      </div>

      {/* Horizontal scrollable 8-level strip */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {LEVELS.map((lvl) => {
          const active = selectedLevel === lvl.id;
          return (
            <button
              key={lvl.id}
              onClick={() => {
                setSelectedLevel(lvl.id);
                setOpenBlockId(null);
                playGuitarNote(Math.max(1, Math.min(6, 7 - (lvl.id % 6))), 0, 0.35);
              }}
              className="px-3.5 py-2 rounded-2xl border shrink-0 flex items-center gap-2 transition cursor-pointer"
              style={{
                borderColor: active ? lvl.color : 'var(--border)',
                backgroundColor: active ? `${lvl.color}20` : 'var(--surface)',
              }}
            >
              <span
                className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded"
                style={{ backgroundColor: `${lvl.color}30`, color: lvl.color }}
              >
                {lvl.shortName}
              </span>
              <span className="text-xs font-bold whitespace-nowrap">
                {lvl.name.replace(/^Уровень \d+ · /, '')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter pills + active level title */}
      <div className="flex items-center justify-between gap-2 flex-wrap px-1">
        <div>
          <h2 className="font-black text-base" style={{ color: levelMeta.color }}>
            {levelMeta.name}
          </h2>
          <p className="text-xs text-[var(--text-muted)]">{levelMeta.description}</p>
        </div>
        <div className="flex gap-1">
          {[
            { id: 'all' as const, label: 'Все' },
            { id: 'free' as const, label: 'Free' },
            { id: 'pro' as const, label: 'Pro' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className="px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer"
              style={{
                backgroundColor: filter === f.id ? levelMeta.color : 'var(--surface)',
                color: filter === f.id ? '#fff' : 'var(--text-muted)',
                border: '1px solid var(--border)',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Grid of Glossy Block Cards (click to open block window) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {blocks.map((block) => {
          const Icon = block.icon;
          const passed = block.items.filter(
            (l) => (progress[l.id] ?? 0) >= PASS_ACCURACY
          ).length;
          const pct = Math.round((passed / Math.max(1, block.items.length)) * 100);
          return (
            <button
              key={block.id}
              onClick={() => {
                playUiClick(640);
                setOpenBlockId(block.id);
              }}
              className="group relative rounded-3xl p-4 text-left text-white overflow-hidden shadow-lg transition hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer flex flex-col justify-between min-h-[155px]"
              style={{ background: block.gradient }}
            >
              <div className="flex items-start justify-between">
                <div className="w-11 h-11 rounded-2xl bg-black/20 backdrop-blur-sm flex items-center justify-center">
                  <Icon className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-black/25">
                  {block.items.length} ур.
                </span>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <div className="font-black text-base leading-tight">{block.title}</div>
                  <ChevronRight className="w-5 h-5 opacity-80 group-hover:translate-x-0.5 transition shrink-0" />
                </div>
                <div className="text-[11px] text-white/80 line-clamp-1">{block.subtitle}</div>
                <div className="space-y-1">
                  <div className="h-1.5 rounded-full bg-black/25 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-white transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[10px] font-bold text-white/85">
                    {passed} из {block.items.length} пройдено
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
