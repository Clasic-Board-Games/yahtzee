/** The 13 boxes on a scorecard, top section first. */
export const CATS = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes', 'tk', 'fk', 'fh', 'ss', 'ls', 'storm', 'chance'] as const;
export type Cat = (typeof CATS)[number];
export const UPPER: Cat[] = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
export const CAT_LABEL: Record<Cat, string> = {
  ones: 'Ones', twos: 'Twos', threes: 'Threes', fours: 'Fours', fives: 'Fives', sixes: 'Sixes',
  tk: '3 of a Kind', fk: '4 of a Kind', fh: 'Full House', ss: 'Sm Straight', ls: 'Lg Straight', storm: 'Pipstorm', chance: 'Chance',
};
export const CAT_HINT: Record<Cat, string> = {
  ones: 'Add the 1s', twos: 'Add the 2s', threes: 'Add the 3s', fours: 'Add the 4s', fives: 'Add the 5s', sixes: 'Add the 6s',
  tk: 'Total of all dice', fk: 'Total of all dice', fh: '3 + 2 · 25', ss: '4 in a row · 30', ls: '5 in a row · 40', storm: '5 of a kind · 50', chance: 'Total of all dice',
};
export type ModeId = 'classic' | 'triple' | 'blitz' | 'pals';
export type BotLevel = 0 | 1 | 2 | 3;
/** One scorecard column: a score per box, or null while the box is empty. */
export type Column = Record<Cat, number | null>;
