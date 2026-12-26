import type { Lesson, LessonNote, LevelId, TrackId } from './lessons';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Open string MIDI semitone offsets (index 1..6)
const OPEN_SEMITONE: Record<number, number> = {
  6: 4,  // E
  5: 9,  // A
  4: 2,  // D
  3: 7,  // G
  2: 11, // B
  1: 4,  // e
};

function makeNote(stringIndex: number, fret: number, beat: number): LessonNote {
  const semi = (OPEN_SEMITONE[stringIndex] + fret) % 12;
  return { stringIndex, fret, note: NOTE_NAMES[semi], beat };
}

const STRUM_PATTERNS = [
  '↓ ↓ ↑ ↑',
  '↓ ↓ ↑ ↑ ↓ ↑',
  '↓ ↓ ↑ ↓ ↑ ↓ ↓ ↑',
  '↓ ↑ ↑',
  '× ↑ × ↑',
  '↓ ↑ ↓ ↑',
];

const LEVEL_THEMES: Record<LevelId, { track: TrackId; baseBpm: number; baseXp: number; frets: number[]; titles: string[] }> = {
  1: {
    track: 'beginner',
    baseBpm: 62,
    baseXp: 45,
    frets: [0, 1, 2, 3],
    titles: [
      'Открытая струна: ровный пульс',
      'Соседние струны: контроль медиатора',
      'Первые лады: указательный палец',
      'Простой мотив на двух струнах',
      'Слуховая проверка открытых струн',
      'Басовый отсчёт на 6-й и 5-й',
      'Лёгкий перебор вниз-вверх',
      'Мелодия-лесенка вверх и вниз',
      'Ритмический рисунок «Два удара»',
      'Плавный переход без остановки',
    ],
  },
  2: {
    track: 'beginner',
    baseBpm: 74,
    baseXp: 75,
    frets: [0, 2, 3],
    titles: [
      'Басовая линия Em → Am',
      'Перебор «Четвёрка» на открытых',
      'Связка корней C → G',
      'Бой «Шестёрка» (отработка)',
      'Слух: определи басовую ноту',
      'Переход D → Em в темпе',
      'Арпеджио на трёх нижних струнах',
      'Аккордный квадрат: ровный счёт',
      'Бой «Восьмёрка» (медленный темп)',
      'Мелодический ход по струнам',
    ],
  },
  3: {
    track: 'technique',
    baseBpm: 88,
    baseXp: 95,
    frets: [1, 2, 3, 4, 5],
    titles: [
      '«Паук» 1–2–3–4 (позиция)',
      'Пентатоника Am: подъём',
      'Пентатоника Am: спуск',
      'Переменный штрих на одной струне',
      'Слух: интервал на грифе',
      'Скачок через одну струну',
      'Рок-рифф с открытым басом',
      'Триольная разминка пальцев',
      'Зигзаг по 3-й и 2-й струнам',
      'Секвенция в 3-й позиции',
    ],
  },
  4: {
    track: 'technique',
    baseBpm: 105,
    baseXp: 120,
    frets: [5, 6, 7, 8],
    titles: [
      'Скоростной штрих в 5-й позиции',
      'Бокс 2 пентатоники Am',
      'Арпеджио через три струны',
      'Слух: узнай высокую ноту',
      'Поочерёдные скачки 6→4→5→3',
      'Скоростная лесенка вверх',
      'Хроматический забег 5–6–7–8',
      'Фингерстайл: независимый бас',
      'Секвенция по 4 ноты',
      'Динамика: тихо и громко',
    ],
  },
  5: {
    track: 'songs',
    baseBpm: 84,
    baseXp: 110,
    frets: [0, 1, 2, 3],
    titles: [
      'Бой «Шестёрка»: акцент на 2 и 4',
      'Смена Am → F (корни)',
      'Ритм «Вальс 3/4» на C → G',
      'Слух: мажорный или минорный оттенок',
      'Бой «Регги» с глушением',
      'Комбо: бас + бой на Em',
      'Связка песенного припева',
      'Переход G → D → Em → C',
      'Песенный ритм: ускорение +5 BPM',
      'Слуховой диктант из 6 нот',
    ],
  },
  6: {
    track: 'technique',
    baseBpm: 96,
    baseXp: 125,
    frets: [3, 5, 7, 8],
    titles: [
      'Гамма C мажор: фрагмент',
      'Гамма A минор: 2 октавы',
      'Пауэр-аккорды: смена позиций',
      'Слух: кварта и квинта',
      'Рифф на 5-й и 4-й струнах',
      'Чтение позиций 5–8 лад',
      'Рок-секвенция с паузой',
      'Быстрый переход по грифу',
      'Драйвовый бас-ход',
      'Мелодия в стиле инди-рок',
    ],
  },
  7: {
    track: 'technique',
    baseBpm: 92,
    baseXp: 145,
    frets: [1, 2, 3, 4, 5],
    titles: [
      'Подготовка к баррэ F',
      'Аккорд Bm: опора басом',
      'Септаккорды E7 → A7',
      'Фингерстайл: 3 голоса',
      'Слух: угадай ступень лада',
      'Плавное арпеджио на 6 струнах',
      'Перебор с чередующимся басом',
      'Балладная связка Am → G → F',
      'Контроль чистоты зажатых струн',
      'Экзамен по баррэ и перебору',
    ],
  },
  8: {
    track: 'technique',
    baseBpm: 118,
    baseXp: 165,
    frets: [5, 7, 8, 9, 10, 12],
    titles: [
      'Мастер-штрих 120–140 BPM',
      'Соединение 1 и 2 боксов',
      'Широкие скачки 6→2→5→1',
      'Слух: быстрая идентификация нот',
      'Импровизация в A миноре',
      'Скоростное арпеджио вниз',
      'Экзаменационная фраза №1',
      'Экзаменационная фраза №2',
      'Секвенция «Вертушка» на 1-й струне',
      'Соло-мотив на высоких ладах',
    ],
  },
};

const TARGET_PER_LEVEL = 42;

export function expandLevelLessons(baseLessons: Lesson[], level: LevelId): Lesson[] {
  const finale = baseLessons.find((l) => l.isFinale);
  const regulars = baseLessons.filter((l) => !l.isFinale);
  const needed = Math.max(0, TARGET_PER_LEVEL - baseLessons.length);
  const theme = LEVEL_THEMES[level];

  const generated: Lesson[] = [];
  for (let i = 0; i < needed; i++) {
    const seqNum = regulars.length + i + 1;
    const isEar = i % 5 === 4;
    const hasStrum = !isEar && (level === 2 || level === 5 || i % 4 === 1);
    const titleBase = theme.titles[i % theme.titles.length];
    const variant = Math.floor(i / theme.titles.length) + 1;
    const progressRatio = i / Math.max(1, needed - 1);
    const bpm = Math.round(theme.baseBpm + progressRatio * 22);
    const xp = Math.round(theme.baseXp + progressRatio * 55);
    const noteCount = 6 + (i % 4); // 6..9 notes

    const notes: LessonNote[] = Array.from({ length: noteCount }).map((_, nIdx) => {
      const stringIndex = 6 - ((i + nIdx * (level >= 4 ? 2 : 1)) % 6);
      const fret = theme.frets[(i + nIdx * 2) % theme.frets.length];
      return makeNote(stringIndex, fret, nIdx);
    });

    generated.push({
      id: `l${level}-x${seqNum}`,
      level,
      track: theme.track,
      kind: isEar ? 'ear' : 'play',
      strumPattern: hasStrum ? STRUM_PATTERNS[(level + i) % STRUM_PATTERNS.length] : undefined,
      title: `${titleBase}${variant > 1 ? ` · Вариант ${variant}` : ''}`,
      subtitle: isEar
        ? 'Определи гитарные ноты на слух'
        : hasStrum
          ? 'Ритм и точность под метроном'
          : `Поэтапная практика · Уровень ${level}`,
      durationMin: 4 + (i % 4),
      xp,
      bpm,
      proOnly: i >= Math.floor(needed * 0.55),
      notes,
    });
  }

  // Keep finale song always as the LAST lesson (#42) of the level
  return finale ? [...regulars, ...generated, finale] : [...regulars, ...generated];
}
