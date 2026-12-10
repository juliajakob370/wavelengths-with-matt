import './style.css';
import cardsJson from './cards.json';
import { dialSVG, valueFromPointer, polar } from './dial.ts';
import { chime, reveal } from './sound.ts';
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
const other = (t: Team): Team => (t === 0 ? 1 : 0);

function banner(): string {
  const t = state.turn;
  const c = color(t);
  const who = `${c.name} team`;
  const msg: Record<string, string> = {
    ready: `${who}: pick a Psychic. Everyone else, close your eyes, then the Psychic taps Reveal.`,
    psychic: `Psychic: look at the target, then write a clue. Everyone else, keep your eyes closed.`,
    guess: `${who}: discuss the clue, then slide the needle to where you think the target is.`,
    bet: `${color(other(t)).name} team: is the target to the left or right of the needle?`,
    reveal: `Here's where the target was.`,
  };
  const note = isCatchUpTurn(state) ? `<div class="note">Last chance! ${who} must catch up this turn.</div>` : '';
  return `<div class="banner" style="--team:${c.hex}"><strong>${who}'s turn</strong><span>${msg[state.phase] ?? ''}</span>${note}</div>`;
}

function scoreboard(): string {
  return ([0, 1] as Team[]).map((t) =>
    `<div class="score${state.turn === t && state.phase !== 'gameover' ? ' active' : ''}" style="--team:${color(t).hex}">
      <span>${color(t).name}</span><b>${state.scores[t]}</b></div>`).join('');
}

function labels(): string {
  return `<div class="labels"><span>${esc(state.card[0])}</span><span>${esc(state.card[1])}</span></div>`;
}

function topbar(): string {
  return `<header><h1>wavelengths-with-matt</h1>
    <div class="scores">${scoreboard()}<span class="goal">first to ${WIN_SCORE}</span></div>
    <div class="tools"><button id="mute" class="ghost" aria-pressed="${state.muted}">${state.muted ? '🔇 Sound off' : '🔊 Sound on'}</button>
    <button id="newgame" class="ghost">New game</button></div></header>`;
}

function setupView(): string {
  const picker = (t: Team) => `<div class="picker"><h2>Team ${t + 1}</h2><div class="swatches">${TEAM_COLORS.map((c) => {
    const taken = state.colors[other(t)] === c.id;
    const sel = state.colors[t] === c.id;
    return `<button class="swatch${sel ? ' sel' : ''}" data-team="${t}" data-color="${c.id}" ${taken ? 'disabled' : ''}
      style="background:${c.hex}" aria-label="${c.name}" aria-pressed="${sel}"><span>${c.name}</span></button>`;
  }).join('')}</div></div>`;
  return `<main class="setup"><h2>Pick your team colours</h2>${picker(0)}${picker(1)}
    <p class="hint">${color(0).name} goes first. Play on one screen while on a call.</p>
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
    panel = `<div class="panel"><p><b>Everyone except the Psychic: close your eyes.</b></p>
      <button id="reveal" class="primary">I'm the Psychic: show me the target</button>
      <button id="reroll" class="ghost">Different card</button></div>`;
  } else if (p === 'psychic') {
    panel = `<div class="panel"><label for="clue">Your clue (say it out loud to your team after hiding)</label>
      <input id="clue" maxlength="80" autocomplete="off" value="${esc(state.clue)}" placeholder="One clue, no numbers or spectrum words">
      <button id="hide" class="primary" ${state.clue.trim() ? '' : 'disabled'}>Hide target &amp; chime</button></div>`;
  } else if (p === 'guess') {
    panel = `${cluePanel()}<div class="panel nudge">
      <button data-step="-5" aria-label="Move left a lot">◀◀</button><button data-step="-1" aria-label="Move left">◀</button>
      <button id="lock" class="primary">Lock in</button>
      <button data-step="1" aria-label="Move right">▶</button><button data-step="5" aria-label="Move right a lot">▶▶</button></div>
      <p class="hint">Drag the needle, or use the arrow buttons or keys.</p>`;
  } else if (p === 'bet') {
    panel = `${cluePanel()}<div class="panel bet">
      <button data-bet="left" class="primary">◀ Left of the needle</button>
      <button data-bet="right" class="primary">Right of the needle ▶</button></div>`;
  } else if (p === 'reveal' && state.result) {
    const r = state.result;
    const t = state.turn;
    panel = `${cluePanel()}<div class="panel results">
      <p><b>${r.guessPoints > 0 ? `+${r.guessPoints} for ${color(t).name}` : `No points for ${color(t).name}`}</b>
        ${r.guessPoints === 4 ? ' — bullseye!' : ''}</p>
      <p>${color(other(t)).name} bet ${state.bet}: ${r.betCorrect ? `correct, +1 for ${color(other(t)).name}` : 'wrong, no point'}.</p>
      <button id="next" class="primary">Next turn</button></div>`;
  }
  return `<main>${banner()}${labels()}<div class="dialwrap">${dial}</div>${panel}</main>`;
}

function gameoverView(): string {
  const w = state.winner as Team;
  return `<main class="over" style="--team:${color(w).hex}"><h2>${color(w).name} team wins!</h2>
    <p>${state.scores[0]} – ${state.scores[1]}</p><button id="again" class="primary">Play again</button></main>`;
}

function render(): void {
  save();
  document.body.classList.toggle('phase-psychic', state.phase === 'psychic');
  const body = state.phase === 'setup' ? setupView() : state.phase === 'gameover' ? gameoverView() : gameView();
  app.innerHTML = topbar() + body;
  wire();
  if (state.phase === 'reveal') {
    // Open the cover on the next frame so the CSS transition plays.
    requestAnimationFrame(() => requestAnimationFrame(() => app.querySelector('.cover')?.classList.add('open')));
  }
}

function setGuess(v: number): void {
  state.guess = Math.max(0, Math.min(100, v));
  const p = polar(state.guess, 172);
  const n = document.getElementById('needle');
  n?.setAttribute('x2', String(p.x));
  n?.setAttribute('y2', String(p.y));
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
