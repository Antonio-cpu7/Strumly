import { useEffect, useState } from 'react';
import {
  BookOpen,
  Crown,
  Download,
  Guitar,
  Hand,
  LayoutGrid,
  Moon,
  Sun,
  Timer,
  User,
  Waves,
} from 'lucide-react';
import { LearnView } from './components/LearnView';
import { ChordsView } from './components/ChordsView';
import { StrumView } from './components/StrumView';
import { MetronomeView } from './components/MetronomeView';
import { TunerView } from './components/TunerView';
import { TrainerView } from './components/TrainerView';
import { EarQuizView } from './components/EarQuizView';
import { ProfileView } from './components/ProfileView';
import { ProView } from './components/ProView';
import { LESSONS, type Lesson } from './data/lessons';

type Tab = 'learn' | 'chords' | 'strum' | 'tuner' | 'metronome' | 'profile' | 'pro';

function loadNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    const num = raw !== null ? Number(raw) : NaN;
    return Number.isFinite(num) ? num : fallback;
  } catch {
    return fallback;
  }
}

function loadProgress(): Record<string, number> {
  try {
    const raw = localStorage.getItem('strumly_progress');
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function App() {
  const [tab, setTab] = useState<Tab>('learn');
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('strumly_dark');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [xp, setXp] = useState<number>(() => loadNumber('strumly_xp', 125));
  const [minutesUsed, setMinutesUsed] = useState<number>(() => loadNumber('strumly_minutes', 6));
  const [progress, setProgress] = useState<Record<string, number>>(() => loadProgress());
  const [installPrompt, setInstallPrompt] = useState<Event & { prompt: () => Promise<void> } | null>(null);
  const [showInstallTip, setShowInstallTip] = useState(false);
  const dailyLimit = 15;

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as Event & { prompt: () => Promise<void> });
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallClick = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      setInstallPrompt(null);
    } else {
      setShowInstallTip((s) => !s);
    }
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0A0B0F' : '#F3F5F9');
    try {
      localStorage.setItem('strumly_dark', String(dark));
    } catch {
      // ignore
    }
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.setItem('strumly_xp', String(xp));
      localStorage.setItem('strumly_minutes', String(minutesUsed));
      localStorage.setItem('strumly_progress', JSON.stringify(progress));
    } catch {
      // ignore
    }
  }, [xp, minutesUsed, progress]);

  const handleComplete = (earnedXp: number, minutes: number, accuracy = 100) => {
    setXp((x) => x + earnedXp);
    setMinutesUsed((m) => Math.min(dailyLimit, m + minutes));
    if (activeLesson) {
      setProgress((prev) => ({
        ...prev,
        [activeLesson.id]: Math.max(prev[activeLesson.id] ?? 0, accuracy),
      }));
    }
  };

  const activeIdx = activeLesson
    ? LESSONS.findIndex((l) => l.id === activeLesson.id)
    : -1;
  const nextLesson =
    activeIdx >= 0 && activeIdx + 1 < LESSONS.length ? LESSONS[activeIdx + 1] : null;

  return (
    <div className="min-h-dvh flex flex-col max-w-5xl mx-auto px-3 sm:px-6 pb-20 pt-3">
      {/* Compact Horizontal Top Bar */}
      <header className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-lg"
            style={{
              background: 'linear-gradient(135deg, #FF5A36 0%, #6366F1 100%)',
            }}
          >
            <Guitar className="w-5 h-5" />
          </div>
          <div>
            <div className="font-black text-base leading-none tracking-tight">Strumly</div>
            <div className="text-[10px] text-[var(--text-muted)] mt-0.5">
              Горизонтальная гитарная студия
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleInstallClick}
            className="h-9 px-3 rounded-xl card flex items-center gap-1.5 text-xs font-bold cursor-pointer transition active:scale-95"
            style={{
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Установить</span>
          </button>
          <button
            onClick={() => setDark((d) => !d)}
            aria-label="Переключить тему"
            className="w-9 h-9 rounded-xl card flex items-center justify-center cursor-pointer transition active:scale-95"
          >
            {dark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>
        </div>
      </header>

      {showInstallTip && (
        <div className="card p-3 mb-4 text-xs text-[var(--text-muted)] flex items-center justify-between gap-3">
          <span>
            Чтобы установить <b>Strumly</b> на телефон: на <b>Android (Chrome)</b> — меню <b>⋮ → Установить приложение</b>; на <b>iPhone (Safari)</b> — <b>Поделиться → На экран «Домой»</b>. Для работы микрофона откройте по <b>https://</b> (Vercel / Netlify Drop).
          </span>
          <button
            onClick={() => setShowInstallTip(false)}
            className="text-xs font-bold text-[var(--accent)] shrink-0 cursor-pointer"
          >
            ОК
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {activeLesson ? (
          activeLesson.kind === 'ear' ? (
            <EarQuizView
              key={activeLesson.id}
              lesson={activeLesson}
              onBack={() => setActiveLesson(null)}
              onComplete={handleComplete}
              nextLessonTitle={nextLesson?.title}
              onNextLesson={nextLesson ? () => setActiveLesson(nextLesson) : undefined}
            />
          ) : (
            <TrainerView
              key={activeLesson.id}
              lesson={activeLesson}
              onBack={() => setActiveLesson(null)}
              onComplete={handleComplete}
              nextLessonTitle={nextLesson?.title}
              onNextLesson={nextLesson ? () => setActiveLesson(nextLesson) : undefined}
            />
          )
        ) : tab === 'learn' ? (
          <LearnView
            onStartLesson={(lesson) => setActiveLesson(lesson)}
            onOpenPro={() => setTab('pro')}
            xp={xp}
            minutesUsed={minutesUsed}
            dailyLimit={dailyLimit}
            progress={progress}
          />
        ) : tab === 'chords' ? (
          <ChordsView />
        ) : tab === 'strum' ? (
          <StrumView />
        ) : tab === 'tuner' ? (
          <TunerView />
        ) : tab === 'metronome' ? (
          <MetronomeView />
        ) : tab === 'profile' ? (
          <ProfileView xp={xp} minutesUsed={minutesUsed} progress={progress} />
        ) : (
          <ProView />
        )}
      </main>

      {/* Horizontal Floating Bottom Dock */}
      {!activeLesson && (
        <nav className="fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-2xl card px-1.5 py-1.5 flex items-center justify-around shadow-2xl z-40 backdrop-blur-md">
          {[
            { id: 'learn' as Tab, label: 'Уроки', icon: BookOpen },
            { id: 'chords' as Tab, label: 'Аккорды', icon: LayoutGrid },
            { id: 'strum' as Tab, label: 'Бой', icon: Hand },
            { id: 'tuner' as Tab, label: 'Тюнер', icon: Waves },
            { id: 'metronome' as Tab, label: 'Ритм', icon: Timer },
            { id: 'profile' as Tab, label: 'Профиль', icon: User },
            { id: 'pro' as Tab, label: 'Pro', icon: Crown },
          ].map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className="flex-1 flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition cursor-pointer"
                style={{
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                  backgroundColor: active ? 'rgba(255, 107, 74, 0.14)' : 'transparent',
                }}
              >
                <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-[10px] font-bold">{label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}

export default App;
