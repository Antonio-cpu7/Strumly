export interface ChordShape {
  name: string;
  fullName: string;
  level: 'Новичок' | 'Базовый';
  // 6 strings from low E (index 0) to high e (index 5)
  // -1 = muted (X), 0 = open (O), 1..4 = fret number
  frets: [number, number, number, number, number, number];
  fingers: [number, number, number, number, number, number];
  tip: string;
}

export const CHORDS: ChordShape[] = [
  {
    name: 'Em',
    fullName: 'Ми минор',
    level: 'Новичок',
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [0, 2, 3, 0, 0, 0],
    tip: 'Самый простой аккорд: всего два пальца на 2-м ладу.',
  },
  {
    name: 'Am',
    fullName: 'Ля минор',
    level: 'Новичок',
    frets: [-1, 0, 2, 2, 1, 0],
    fingers: [0, 0, 2, 3, 1, 0],
    tip: 'Держи 6-ю струну заглушённой, начинай бой с 5-й струны.',
  },
  {
    name: 'C',
    fullName: 'До мажор',
    level: 'Новичок',
    frets: [-1, 3, 2, 0, 1, 0],
    fingers: [0, 3, 2, 0, 1, 0],
    tip: 'Свободно переходит из Am: просто перенеси безымянный на 5-ю струну.',
  },
  {
    name: 'G',
    fullName: 'Соль мажор',
    level: 'Новичок',
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, 0, 0, 0, 3],
    tip: 'Округляй пальцы, чтобы не заглушать открытые средние струны.',
  },
  {
    name: 'D',
    fullName: 'Ре мажор',
    level: 'Новичок',
    frets: [-1, -1, 0, 2, 3, 2],
    fingers: [0, 0, 0, 1, 3, 2],
    tip: 'Играй только нижние 4 струны — треугольник на 2–3 ладах.',
  },
  {
    name: 'Dm',
    fullName: 'Ре минор',
    level: 'Базовый',
    frets: [-1, -1, 0, 2, 3, 1],
    fingers: [0, 0, 0, 2, 3, 1],
    tip: 'Указательный прижимает 1-ю струну ближе к порожку лада.',
  },
  {
    name: 'E',
    fullName: 'Ми мажор',
    level: 'Базовый',
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [0, 2, 3, 1, 0, 0],
    tip: 'Форма Am, сдвинутая на одну струну вверх к басам.',
  },
  {
    name: 'A',
    fullName: 'Ля мажор',
    level: 'Базовый',
    frets: [-1, 0, 2, 2, 2, 0],
    fingers: [0, 0, 1, 2, 3, 0],
    tip: 'Попробуй плотно сгруппировать три пальца на 2-м ладу.',
  },
];
