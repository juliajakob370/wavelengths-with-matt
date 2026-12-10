// Pure game rules and state transitions. No DOM in here so it can be tested.

export type Phase = 'setup' | 'ready' | 'psychic' | 'guess' | 'bet' | 'reveal' | 'gameover';
export type Team = 0 | 1;
export type Bet = 'left' | 'right';

export const TEAM_COLORS = [
  { id: 'red', name: 'Red', hex: '#d6453d' },
  { id: 'purple', name: 'Purple', hex: '#7b4fb3' },
  { id: 'blue', name: 'Blue', hex: '#2f6fb5' },
  { id: 'green', name: 'Green', hex: '#3d9a5b' },
  { id: 'orange', name: 'Orange', hex: '#e07b22' },
  { id: 'teal', name: 'Teal', hex: '#1f9aa0' },
  { id: 'pink', name: 'Pink', hex: '#d9578f' },
  { id: 'yellow', name: 'Yellow', hex: '#c9a21c' },
] as const;

export const WIN_SCORE = 10;
/** Half-widths (on the 0-100 dial scale) of the scoring bands, innermost first. */
export const BANDS = [
  { points: 4, half: 3 },
  { points: 3, half: 8 },
  { points: 2, half: 13 },
] as const;
const TARGET_MIN = 14;
const TARGET_MAX = 86;

export interface Result {
  distance: number;
  guessPoints: number;
  betCorrect: boolean;
}

export interface GameState {
  phase: Phase;
  colors: [string, string]; // TEAM_COLORS ids
  scores: [number, number];
  turnsTaken: [number, number];
  turn: Team;
  card: [string, string];
  deck: number[]; // remaining card indexes
  target: number;
  clue: string;
  guess: number;
  bet: Bet | null;
  result: Result | null;
  winner: Team | null;
  muted: boolean;
}

export type Rng = () => number;

export function points(distance: number): number {
  for (const b of BANDS) if (distance <= b.half) return b.points;
  return 0;
}

export function shuffle(n: number, rng: Rng): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomTarget(rng: Rng): number {
  return TARGET_MIN + Math.floor(rng() * (TARGET_MAX - TARGET_MIN + 1));
}

export function newGame(muted = false): GameState {
  return {
    phase: 'setup',
    colors: ['red', 'purple'],
    scores: [0, 0],
    turnsTaken: [0, 0],
    turn: 0,
    card: ['', ''],
    deck: [],
    target: 50,
    clue: '',
    guess: 50,
    bet: null,
    result: null,
    winner: null,
    muted,
  };
}

/** Draws the next spectrum card (reshuffling when the deck runs out) and picks a new hidden target. */
export function drawCard(s: GameState, cards: readonly (readonly [string, string])[], rng: Rng): void {
  if (s.deck.length === 0) s.deck = shuffle(cards.length, rng);
  const pair = cards[s.deck.pop()!];
  s.card = [pair[0], pair[1]];
  s.target = randomTarget(rng);
}

export function startGame(s: GameState, cards: readonly (readonly [string, string])[], rng: Rng): void {
  s.scores = [0, 0];
  s.turnsTaken = [0, 0];
  s.turn = 0;
  s.winner = null;
  beginTurn(s, cards, rng);
}

function beginTurn(s: GameState, cards: readonly (readonly [string, string])[], rng: Rng): void {
  s.phase = 'ready';
  s.clue = '';
  s.guess = 50;
  s.bet = null;
  s.result = null;
  drawCard(s, cards, rng);
}

export function lockGuess(s: GameState): void {
  s.phase = 'bet';
}

/** The opposing team's bet is placed, then the target is revealed and points are awarded. */
export function placeBet(s: GameState, bet: Bet): void {
  const distance = Math.abs(s.target - s.guess);
  const betCorrect = bet === 'left' ? s.target < s.guess : s.target > s.guess;
  const guessPoints = points(distance);
  const other: Team = s.turn === 0 ? 1 : 0;
  s.bet = bet;
  s.scores[s.turn] += guessPoints;
  if (betCorrect) s.scores[other] += 1;
  s.turnsTaken[s.turn] += 1;
  s.result = { distance, guessPoints, betCorrect };
  s.phase = 'reveal';
}

/**
 * Team 0 always goes first, so turns are level after team 1 plays. The game only
 * ends on level turns (team 1 gets its catch-up turn), and a tie keeps going.
 */
export function nextTurn(s: GameState, cards: readonly (readonly [string, string])[], rng: Rng): void {
  const level = s.turnsTaken[0] === s.turnsTaken[1];
  if (level && Math.max(...s.scores) >= WIN_SCORE && s.scores[0] !== s.scores[1]) {
    s.winner = s.scores[0] > s.scores[1] ? 0 : 1;
    s.phase = 'gameover';
    return;
  }
  s.turn = s.turn === 0 ? 1 : 0;
  beginTurn(s, cards, rng);
}

/** True when team 1 is playing its last chance to catch up. */
export function isCatchUpTurn(s: GameState): boolean {
  return s.turn === 1 && s.scores[0] >= WIN_SCORE && s.turnsTaken[0] > s.turnsTaken[1];
}
