import { LESSONS_LEVEL_1 } from './lessonsLevel1';
import { LESSONS_LEVEL_2 } from './lessonsLevel2';
import { LESSONS_LEVEL_3 } from './lessonsLevel3';
import { LESSONS_LEVEL_4 } from './lessonsLevel4';
import { LESSONS_LEVEL_5 } from './lessonsLevel5';
import { LESSONS_LEVEL_6 } from './lessonsLevel6';
import { LESSONS_LEVEL_7 } from './lessonsLevel7';
import { LESSONS_LEVEL_8 } from './lessonsLevel8';

export type TrackId = 'beginner' | 'technique' | 'songs';
export type LevelId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type LessonKind = 'play' | 'ear';

export interface LessonNote {
  stringIndex: number; // 1..6 (1 = high e, 6 = low E)
  fret: number;
  note: string;
  beat: number;
}

export interface Lesson {
  id: string;
  level: LevelId;
  track: TrackId;
  kind?: LessonKind;
  strumPattern?: string;
  title: string;
  subtitle: string;
  durationMin: number;
  xp: number;
  bpm: number;
  isFinale?: boolean;
  locked?: boolean;
  proOnly?: boolean;
  completed?: boolean;
  notes: LessonNote[];
}

export interface LevelMeta {
  id: LevelId;
  name: string;
  shortName: string;
  description: string;
  color: string;
  finaleSong: string;
}

export const LEVELS: LevelMeta[] = [
  {
    id: 1,
    name: 'Уровень 1 · Первые звуки',
    shortName: 'Ур. 1',
    description: 'Открытые струны, первые лады и простые мелодии',
    color: '#22C55E',
    finaleSong: 'Кузнечик (мелодия)',
  },
  {
    id: 2,
    name: 'Уровень 2 · Базовый ритм',
    shortName: 'Ур. 2',
    description: 'Переборы, басовые ходы и переходы между аккордами',
    color: '#3B82F6',
    finaleSong: 'Звезда по имени Солнце',
  },
  {
    id: 3,
    name: 'Уровень 3 · Техника',
    shortName: 'Ур. 3',
    description: '«Паук», пентатоника, гаммы и рок-риффы',
    color: '#F59E0B',
    finaleSong: 'Smoke on the Water',
  },
  {
    id: 4,
    name: 'Уровень 4 · Скорость',
    shortName: 'Ур. 4',
    description: 'Переменный штрих, скачки через струну и фингерстайл',
    color: '#EF4444',
    finaleSong: 'Nothing Else Matters',
  },
  {
    id: 5,
    name: 'Уровень 5 · Бой и смена аккордов',
    shortName: 'Ур. 5',
    description: 'Схемы боя ↓ ↑ ×, смена аккордов и тренировка слуха',
    color: '#EC4899',
    finaleSong: 'Батарейка (мотив)',
  },
  {
    id: 6,
    name: 'Уровень 6 · Гаммы и риффы',
    shortName: 'Ур. 6',
    description: 'C мажор, A минор, пауэр-аккорды и интервалы на слух',
    color: '#8B5CF6',
    finaleSong: 'Seven Nation Army',
  },
  {
    id: 7,
    name: 'Уровень 7 · Баррэ и фингерстайл',
    shortName: 'Ур. 7',
    description: 'Аккорды F, Bm, септаккорды и независимость баса',
    color: '#06B6D4',
    finaleSong: 'Дом восходящего солнца',
  },
  {
    id: 8,
    name: 'Уровень 8 · Мастер',
    shortName: 'Ур. 8',
    description: 'Скорость до 145 BPM, 2 бокса пентатоники и соло',
    color: '#F97316',
    finaleSong: 'Мастер-соло (Джем)',
  },
];

import { expandLevelLessons } from './lessonExpander';

export const LESSONS: Lesson[] = [
  ...expandLevelLessons(LESSONS_LEVEL_1, 1),
  ...expandLevelLessons(LESSONS_LEVEL_2, 2),
  ...expandLevelLessons(LESSONS_LEVEL_3, 3),
  ...expandLevelLessons(LESSONS_LEVEL_4, 4),
  ...expandLevelLessons(LESSONS_LEVEL_5, 5),
  ...expandLevelLessons(LESSONS_LEVEL_6, 6),
  ...expandLevelLessons(LESSONS_LEVEL_7, 7),
  ...expandLevelLessons(LESSONS_LEVEL_8, 8),
];
