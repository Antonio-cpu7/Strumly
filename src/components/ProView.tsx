import { useState } from 'react';
import { Check, Crown, ShieldCheck, Sparkles, X } from 'lucide-react';

export function ProView() {
  const [billing, setBilling] = useState<'yearly' | 'monthly'>('yearly');
  const [requested, setRequested] = useState(false);

  const features = [
    { label: 'Точный тюнер и метроном', free: true, pro: true },
    { label: 'Базовые уроки (2 трека)', free: true, pro: true },
    { label: 'Дневной лимит практики', free: '15 мин/день', pro: 'Безлимит' },
    { label: 'Все аккорды, риффы и гаммы', free: false, pro: true },
    { label: 'Тренажёр скорости (до 180 BPM)', free: false, pro: true },
    { label: 'Подробная статистика и прогресс', free: false, pro: true },
  ];

  return (
    <div className="space-y-5">
      <div
        className="rounded-3xl p-6 text-white relative overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #FF5A36 0%, #E11D48 100%)',
        }}
      >
        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-1.5 bg-white/20 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5" /> Strumly Pro
          </div>
          <h2 className="text-2xl font-black leading-tight">
            Учись в 3 раза быстрее без дневных ограничений
          </h2>
          <p className="text-sm text-white/90">
            Все курсы для новичков, интерактивный тренажёр техники и безлимитная практика с микрофоном.
          </p>
        </div>
        <Sparkles className="absolute -right-4 -bottom-4 w-32 h-32 text-white/15" />
      </div>

      {/* Billing toggle */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => setBilling('yearly')}
          className="card p-4 text-left transition cursor-pointer relative"
          style={{
            borderColor: billing === 'yearly' ? 'var(--accent)' : 'var(--border)',
            boxShadow: billing === 'yearly' ? '0 0 0 1px var(--accent)' : 'none',
          }}
        >
          <span className="absolute -top-2.5 right-3 bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
            −40% выгода
          </span>
          <div className="text-xs text-[var(--text-muted)] font-semibold">Годовой</div>
          <div className="text-2xl font-black mt-1">349 ₽<span className="text-xs font-medium text-[var(--text-muted)]">/мес</span></div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">4 188 ₽ раз в год</div>
        </button>

        <button
          onClick={() => setBilling('monthly')}
          className="card p-4 text-left transition cursor-pointer"
          style={{
            borderColor: billing === 'monthly' ? 'var(--accent)' : 'var(--border)',
            boxShadow: billing === 'monthly' ? '0 0 0 1px var(--accent)' : 'none',
          }}
        >
          <div className="text-xs text-[var(--text-muted)] font-semibold">Месячный</div>
          <div className="text-2xl font-black mt-1">590 ₽<span className="text-xs font-medium text-[var(--text-muted)]">/мес</span></div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">Отмена в любой момент</div>
        </button>
      </div>

      {/* Comparison */}
      <div className="card p-5 space-y-3">
        <div className="grid grid-cols-12 text-xs font-bold text-[var(--text-muted)] uppercase pb-2 border-b border-[var(--border)]">
          <div className="col-span-6">Возможность</div>
          <div className="col-span-3 text-center">Free</div>
          <div className="col-span-3 text-center text-[var(--accent)]">Pro</div>
        </div>
        {features.map((f) => (
          <div key={f.label} className="grid grid-cols-12 items-center text-sm py-1">
            <div className="col-span-6 pr-2">{f.label}</div>
            <div className="col-span-3 flex justify-center">
              {typeof f.free === 'string' ? (
                <span className="text-xs text-[var(--text-muted)]">{f.free}</span>
              ) : f.free ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <X className="w-4 h-4 text-[var(--text-muted)]/50" />
              )}
            </div>
            <div className="col-span-3 flex justify-center">
              {typeof f.pro === 'string' ? (
                <span className="text-xs font-bold text-emerald-500">{f.pro}</span>
              ) : (
                <Check className="w-4 h-4 text-emerald-500" />
              )}
            </div>
          </div>
        ))}
      </div>

      {!requested ? (
        <button
          onClick={() => setRequested(true)}
          className="w-full py-4 rounded-2xl font-bold text-white text-base transition active:scale-[0.99] cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          Попробовать 7 дней бесплатно
        </button>
      ) : (
        <div className="card p-4 border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-400 text-center space-y-1">
          <div className="font-bold">Заявка зафиксирована (режим проверки спроса)</div>
          <div className="text-xs text-[var(--text-muted)]">
            На этапе запуска сюда подключается ЮKassa / СБП (или RuStore Pay в мобильном приложении).
          </div>
        </div>
      )}

      <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
        <ShieldCheck className="w-4 h-4" />
        Безопасная оплата картой РФ или СБП · Без скрытых списаний
      </div>
    </div>
  );
}
