import './style.css';
import cardsJson from './cards.json';
import { dialSVG, valueFromPointer, setNeedle } from './dial.ts';
import { chime, reveal, click } from './sound.ts';
import {
  TEAM_COLORS, WIN_SCORE, newGame, startGame, lockGuess, placeBet, nextTurn, drawCard, isCatchUpTurn,
  type GameState, type Team,
} from './game.ts';

const cards = cardsJson as [string, string][];
const KEY = 'wavelengths-with-matt:v1';
const rng = Math.random;
const app = document.getElementById('app')!;

function load(): GameState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as GameState;
    if (!s || !s.phase || !s.colors) throw new Error('bad state');
    // Never restore into a screen that would expose the target to the whole room.
    if (s.phase === 'psychic') s.phase = 'ready';
    return s;
  } catch {
    return newGame();
  }
}
let state = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(state));

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const color = (t: Team) => TEAM_COLORS.find((c) => c.id === state.colors[t]) ?? TEAM_COLORS[t];
const ICON = {
  on: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  off: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
};
const other = (t: Team): Team => (t === 0 ? 1 : 0);

function lastChance(): string {
  return isCatchUpTurn(state) ? '<div class="note">Last chance</div>' : '';
}

/** The team the screen is waiting on: the guessing team, or the other team while it bets. */
function actingTeam(): Team {
  return state.phase === 'bet' ? other(state.turn) : state.turn;
}

function meter(t: Team): string {
  const score = Math.min(state.scores[t], WIN_SCORE);
  const cells = Array.from({ length: WIN_SCORE }, (_, i) => `<i class="${i < score ? 'on' : ''}"></i>`).join('');
  const active = actingTeam() === t ? ' active' : '';
  return `<div class="meter${active}" style="--team:${color(t).hex}" role="img" aria-label="${color(t).name} ${score} of ${WIN_SCORE}">
    <div class="cells">${cells}</div><span class="tname">${color(t).name}</span></div>`;
}

function labels(): string {
  return `<div class="labels"><span>${esc(state.card[0])}</span><span>${esc(state.card[1])}</span></div>`;
}

function topbar(): string {
  return `<header>
    <div class="tools"><button id="mute" class="icon" aria-label="${state.muted ? 'Sound off' : 'Sound on'}" title="${state.muted ? 'Sound off' : 'Sound on'}">${state.muted ? ICON.off : ICON.on}</button>
    <button id="newgame">New game</button></div></header>`;
}

function setupView(): string {
  const picker = (t: Team) => `<div class="picker"><h2>Team ${t + 1}</h2><div class="swatches">${TEAM_COLORS.map((c) => {
    const taken = state.colors[other(t)] === c.id;
    const sel = state.colors[t] === c.id;
    return `<button class="swatch${sel ? ' sel' : ''}" data-team="${t}" data-color="${c.id}" ${taken ? 'disabled' : ''}
      style="background:${c.hex}" aria-label="${c.name}" aria-pressed="${sel}"><span>${c.name}</span></button>`;
  }).join('')}</div></div>`;
  return `<main class="setup">${picker(0)}${picker(1)}
    <button id="start" class="primary">Start game</button></main>`;
}

function cluePanel(): string {
  return state.clue ? `<div class="clue"><small>Clue</small><q>${esc(state.clue)}</q></div>` : '';
}

function gameView(): string {
  const p = state.phase;
  const showTarget = p === 'psychic' || p === 'reveal';
  const guess = p === 'guess' || p === 'bet' || p === 'reveal' ? state.guess : null;
  const dial = dialSVG({ showTarget, target: state.target, covered: p !== 'psychic', guess });
  let panel = '';
  if (p === 'ready') {
    panel = `<div class="panel">
      <button id="reveal" class="primary" style="--team:${color(state.turn).hex}">I'm the Psychic</button>
      <button id="reroll" class="icon" aria-label="New card" title="New card">${ICON.shuffle}</button></div>`;
  } else if (p === 'psychic') {
    panel = `<div class="panel">
      <input id="clue" aria-label="Clue" maxlength="80" autocomplete="off" value="${esc(state.clue)}" placeholder="Clue">
      <button id="hide" class="primary" ${state.clue.trim() ? '' : 'disabled'}>Hide</button></div>`;
  } else if (p === 'guess') {
    panel = `${cluePanel()}<div class="panel nudge">
      <button data-step="-5" aria-label="Move left a lot">◀◀</button><button data-step="-1" aria-label="Move left">◀</button>
      <button id="lock" class="primary">Lock in</button>
      <button data-step="1" aria-label="Move right">▶</button><button data-step="5" aria-label="Move right a lot">▶▶</button></div>`;
  } else if (p === 'bet') {
    panel = `${cluePanel()}<div class="panel bet">
      <button data-bet="left" class="primary">◀ Left</button>
      <button data-bet="right" class="primary">Right ▶</button></div>`;
  } else if (p === 'reveal' && state.result) {
    const r = state.result;
    const t = state.turn;
    panel = `${cluePanel()}<div class="panel results">
      <p><b>${color(t).name} +${r.guessPoints}${r.guessPoints === 4 ? ' 🎯' : ''}</b></p>
      <p>${color(other(t)).name} +${r.betCorrect ? 1 : 0}</p>
      <button id="next" class="primary">Next</button></div>`;
  }
  const mainHtml = `<main>${lastChance()}${labels()}<div class="dialwrap">${dial}</div>${panel}</main>`;
  return `<div class="board">${meter(0)}${mainHtml}${meter(1)}</div>`;
}

function gameoverView(): string {
  const w = state.winner as Team;
  return `<main class="over" style="--team:${color(w).hex}"><h2>${color(w).name} wins</h2>
    <p>${state.scores[0]} – ${state.scores[1]}</p><button id="again" class="primary">Play again</button></main>`;
}

function render(): void {
  save();
  const playing = state.phase !== 'setup';
  const who = state.phase === 'gameover' ? (state.winner as Team) : actingTeam();
  document.body.style.setProperty('--actor', playing ? color(who).hex : '');
  document.body.classList.toggle('has-strip', playing);
  document.body.classList.toggle('phase-psychic', state.phase === 'psychic');
  const body = state.phase === 'setup' ? setupView() : state.phase === 'gameover' ? gameoverView() : gameView();
  const strip = playing
    ? `<div class="strip">${color(who).name}${state.phase === 'gameover' ? ' wins' : "'s turn"}</div>`
    : '';
  app.innerHTML = strip + topbar() + body;
  wire();
  if (state.phase === 'reveal') {
    // Open the cover on the next frame so the CSS transition plays.
    requestAnimationFrame(() => requestAnimationFrame(() => app.querySelector('.cover')?.classList.add('open')));
  }
}

function setGuess(v: number): void {
  const next = Math.max(0, Math.min(100, v));
  if (next !== state.guess) click(state.muted);
  state.guess = next;
  setNeedle(state.guess);
  save();
}

function wire(): void {
  const $ = (id: string) => document.getElementById(id);
  $('mute')?.addEventListener('click', () => { state.muted = !state.muted; render(); });
  $('newgame')?.addEventListener('click', () => {
    if (confirm('Start a new game? The current scores will be lost.')) { state = newGame(state.muted); render(); }
  });
  $('again')?.addEventListener('click', () => { state = newGame(state.muted); render(); });

  app.querySelectorAll<HTMLButtonElement>('.swatch').forEach((b) => b.addEventListener('click', () => {
    state.colors[Number(b.dataset.team) as Team] = b.dataset.color!;
    render();
  }));
  $('start')?.addEventListener('click', () => { startGame(state, cards, rng); render(); });

  $('reroll')?.addEventListener('click', () => { drawCard(state, cards, rng); render(); });
  $('reveal')?.addEventListener('click', () => { state.phase = 'psychic'; render(); $('clue')?.focus(); });
  const clue = $('clue') as HTMLInputElement | null;
  const hide = $('hide') as HTMLButtonElement | null;
  const doHide = () => {
    if (!state.clue.trim()) return;
    state.clue = state.clue.trim();
    state.phase = 'guess';
    chime(state.muted);
    render();
  };
  clue?.addEventListener('input', () => { state.clue = clue.value; if (hide) hide.disabled = !clue.value.trim(); });
  clue?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doHide(); });
  hide?.addEventListener('click', doHide);

  $('lock')?.addEventListener('click', () => { lockGuess(state); render(); });
  app.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) =>
    b.addEventListener('click', () => setGuess(state.guess + Number(b.dataset.step))));
  app.querySelectorAll<HTMLButtonElement>('[data-bet]').forEach((b) => b.addEventListener('click', () => {
    placeBet(state, b.dataset.bet as 'left' | 'right');
    reveal(state.muted);
    render();
  }));
  $('next')?.addEventListener('click', () => { nextTurn(state, cards, rng); render(); });

  const svg = document.getElementById('dial') as SVGSVGElement | null;
  if (svg && state.phase === 'guess') {
    svg.classList.add('draggable');
    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId);
      setGuess(valueFromPointer(svg, e.clientX, e.clientY));
      const move = (m: PointerEvent) => setGuess(valueFromPointer(svg, m.clientX, m.clientY));
      const up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); };
      svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerup', up);
    });
  }
}

document.addEventListener('keydown', (e) => {
  if (state.phase !== 'guess' || (e.target as HTMLElement).tagName === 'INPUT') return;
  const step = e.shiftKey ? 5 : 1;
  if (e.key === 'ArrowLeft') { setGuess(state.guess - step); e.preventDefault(); }
  if (e.key === 'ArrowRight') { setGuess(state.guess + step); e.preventDefault(); }
});

render();
