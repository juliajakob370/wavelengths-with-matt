import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, startGame, lockGuess, placeBet, nextTurn, points, isCatchUpTurn, type GameState } from './game.ts';

const cards: [string, string][] = [['A', 'B'], ['C', 'D'], ['E', 'F']];
const rng = () => 0.5;

function play(s: GameState, guess: number, target: number, bet: 'left' | 'right') {
  s.target = target;
  s.guess = guess;
  s.phase = 'guess';
  lockGuess(s);
  placeBet(s, bet);
}

test('bands award 4/3/2/0', () => {
  assert.equal(points(0), 4);
  assert.equal(points(3), 4);
  assert.equal(points(8), 3);
  assert.equal(points(13), 2);
  assert.equal(points(14), 0);
});

test('guessing team scores by band, opponents score 1 for a correct bet', () => {
  const s = newGame();
  startGame(s, cards, rng);
  play(s, 50, 52, 'right');
  assert.deepEqual(s.scores, [4, 1]);
  assert.equal(s.phase, 'reveal');
});

test('wrong bet gives opponents nothing', () => {
  const s = newGame();
  startGame(s, cards, rng);
  play(s, 50, 52, 'left');
  assert.deepEqual(s.scores, [4, 0]);
});

test('first team reaching 10 triggers a catch-up turn for the second team', () => {
  const s = newGame();
  startGame(s, cards, rng);
  s.scores = [8, 5];
  play(s, 50, 50, 'left'); // 4 pts -> 12
  nextTurn(s, cards, rng);
  assert.equal(s.phase, 'ready');
  assert.equal(s.turn, 1);
  assert.ok(isCatchUpTurn(s));
  play(s, 50, 90, 'right'); // miss; team 0 bet wrong -> no points
  nextTurn(s, cards, rng);
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winner, 0);
});

test('catch-up that ties keeps the game going', () => {
  const s = newGame();
  startGame(s, cards, rng);
  s.scores = [10, 6];
  s.turnsTaken = [1, 0];
  s.turn = 1;
  play(s, 50, 50, 'left'); // team 1 +4 = 10, team 0 bet wrong
  nextTurn(s, cards, rng);
  assert.deepEqual(s.scores, [10, 10]);
  assert.equal(s.phase, 'ready');
  assert.equal(s.turn, 0);
});

test('second team overtaking wins', () => {
  const s = newGame();
  startGame(s, cards, rng);
  s.scores = [10, 8];
  s.turnsTaken = [1, 0];
  s.turn = 1;
  play(s, 50, 50, 'left');
  nextTurn(s, cards, rng);
  assert.equal(s.winner, 1);
});
