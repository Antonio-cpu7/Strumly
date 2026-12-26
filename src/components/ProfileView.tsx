import { Award, Ear, Flame, Guitar, Music, Sparkles, Star, Trophy } from 'lucide-react';
import { LESSONS } from '../data/lessons';

interface ProfileViewProps {
  xp: number;
  minutesUsed: number;
  progress: Record<string, number>;
}

const RANKS = [
  { minXp: 0, title: 'Новичок', color: '#94A3B8', nextXp: 250 },
  { minXp: 250, title: 'Практик', color: '#10B981', nextXp: 700 },
  { minXp: 700, title: 'Рифф-мастер', color: '#6366F1', nextXp: 1500 },
  { minXp: 1500, title: 'Виртуоз', color: '#F59E0B', nextXp: 3000 },
  { minXp: 3000, title: 'Легенда', color: '#FF5A36', nextXp: 5000 },
];

const WEEK_DAYS = [
  { day: 'Пн', min: 10 },
  { day: 'Вт', min: 14 },
  { day: 'Ср', min: 6 },
  { day: 'Чт', min: 15 },
  { day: 'Пт', min: 12 },
  { day: 'Сб', min: 18 },
  { day: 'Вс', min: 0 },
];

export function ProfileView({ xp, minutesUsed, progress }: ProfileViewProps) {
  const rank =
    [...RANKS].reverse().find((r) => xp >= r.minXp) ?? RANKS[0];
  const rankPct = Math.min(
    100,
    Math.round(((xp - rank.minXp) / Math.max(1, rank.nextXp - rank.minXp)) * 100)
  );
  const playerLevel = Math.floor(xp / 150) + 1;

  const passedIds = Object.entries(progress)
    .filter(([, acc]) => acc >= 70)
    .map(([id]) => id);
  const passedCount = passedIds.length;
  const finaleCount = LESSONS.filter(
    (l) => l.isFinale && passedIds.includes(l.id)
  ).length;
  const earCount = LESSONS.filter(
    (l) => l.kind === 'ear' && passedIds.includes(l.id)
  ).length;
  const perfectCount = Object.values(progress).filter((acc) => acc >= 90).length;

  const weekData = WEEK_DAYS.map((d, i) =>
    i === WEEK_DAYS.length - 1 ? { ...d, min: minutesUsed } : d
  );
  const maxMin = Math.max(15, ...weekData.map((d) => d.min));

  const badges = [
    {
      id: 'first',
      title: 'Первый шаг',
      desc: 'Пройти 1 урок',
      unlocked: passedCount >= 1,
      icon: Guitar,
      color: '#10B981',
    },
    {
      id: 'streak',
      title: 'В огне',
      desc: 'Серия 5 дней',
      unlocked: true,
      icon: Flame,
      color: '#FF5A36',
    },
    {
      id: 'ten',
      title: 'Десятка',
      desc: '10 уроков на 70%+',
      unlocked: passedCount >= 10,
      icon: Trophy,
      color: '#F59E0B',
    },
    {
      id: 'ear',
      title: 'Тонкий слух',
      desc: 'Пройти квиз на слух',
      unlocked: earCount >= 1,
      icon: Ear,
      color: '#6366F1',
    },
    {
      id: 'finale',
      title: 'Первая песня',
      desc: 'Сдать финал уровня',
      unlocked: finaleCount >= 1,
      icon: Music,
      color: '#EC4899',
    },
    {
      id: 'star',
      title: 'Идеально',
      desc: 'Урок на 90%+ точности',
      unlocked: perfectCount >= 1,
      icon: Star,
      color: '#06B6D4',
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
      {/* Left column: Rank & Weekly Activity */}
      <div className="md:col-span-5 space-y-4">
        <div
          className="card p-5 relative overflow-hidden"
          style={{
            borderColor: `${rank.color}55`,
            background: `linear-gradient(135deg, ${rank.color}20 0%, var(--surface) 70%)`,
          }}
        >
          <div className="flex items-center gap-3.5">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-black text-xl shadow-lg shrink-0"
              style={{
                background: `linear-gradient(135deg, ${rank.color}, var(--accent-3))`,
              }}
            >
              {playerLevel}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-bold text-[var(--text-muted)]">
                Ранг гитариста
              </div>
              <div className="text-xl font-black truncate" style={{ color: rank.color }}>
                {rank.title}
              </div>
              <div className="text-xs text-[var(--text-muted)] flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" /> {xp} XP · Ур. {playerLevel}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-[11px] text-[var(--text-muted)] font-semibold">
              <span>До следующего ранга</span>
              <span>
                {xp} / {rank.nextXp} XP
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${rankPct}%`,
                  background: `linear-gradient(90deg, ${rank.color}, var(--accent))`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Weekly Activity */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-black text-sm">Активность за неделю</h3>
            <span className="text-xs text-[var(--text-muted)]">Сегодня: {minutesUsed} мин</span>
          </div>
          <div className="grid grid-cols-7 gap-2 items-end h-28 pt-2">
            {weekData.map((d, i) => {
              const heightPct = Math.max(8, Math.round((d.min / maxMin) * 100));
              const isToday = i === weekData.length - 1;
              return (
                <div key={d.day} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div
                    className="w-full rounded-lg transition-all duration-300"
                    title={`${d.day}: ${d.min} мин`}
                    style={{
                      height: `${heightPct}%`,
                      background: isToday
                        ? 'linear-gradient(180deg, #FF6B4A, #6366F1)'
                        : d.min > 0
                          ? 'rgba(16, 185, 129, 0.55)'
                          : 'var(--surface-2)',
                    }}
                  />
                  <span
                    className="text-[10px] font-bold"
                    style={{ color: isToday ? 'var(--accent)' : 'var(--text-muted)' }}
                  >
                    {d.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right column: Achievements Grid */}
      <div className="md:col-span-7 card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <h3 className="font-black text-base">Достижения</h3>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)]">
            {badges.filter((b) => b.unlocked).length}/{badges.length}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {badges.map((b) => {
            const Icon = b.icon;
            return (
              <div
                key={b.id}
                className="card-muted p-3.5 text-center space-y-2 transition"
                style={{
                  borderColor: b.unlocked ? `${b.color}66` : 'var(--border)',
                  opacity: b.unlocked ? 1 : 0.45,
                }}
              >
                <div
                  className="w-10 h-10 rounded-xl mx-auto flex items-center justify-center"
                  style={{
                    backgroundColor: b.unlocked ? `${b.color}25` : 'var(--surface)',
                    color: b.unlocked ? b.color : 'var(--text-muted)',
                  }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-xs">{b.title}</div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{b.desc}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-3 pt-1">
          <div className="card-muted p-3 text-center">
            <div className="text-lg font-black text-emerald-500">{passedCount}</div>
            <div className="text-[10px] text-[var(--text-muted)]">Пройдено</div>
          </div>
          <div className="card-muted p-3 text-center">
            <div className="text-lg font-black text-amber-400">{finaleCount}</div>
            <div className="text-[10px] text-[var(--text-muted)]">Песен сдано</div>
          </div>
          <div className="card-muted p-3 text-center">
            <div className="text-lg font-black text-indigo-400">{perfectCount}</div>
            <div className="text-[10px] text-[var(--text-muted)]">На 90%+</div>
          </div>
        </div>
      </div>
    </div>
  );
}
