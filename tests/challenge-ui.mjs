// Challenge games + game log, headless: node tests/challenge-ui.mjs <url> [shotDir]
import { check } from '../../_profile/tools/challenge-check.mjs';
// one decision of mine, played by the game's own computer (true when the game is over)
const step = (p) => p.evaluate(async () => {
  const m = await import(new URL('js/game.js', location.href).href), room = window.__clue.room;
  if (!room || room.state.over) return true;
  const st = room.state, me = window.__clue.snap.mySeat;
  if (!m.toAct(st).includes(me)) return false;
  const a = m.game.bot({ pub: m.publicView(st), mine: m.privateView(st, me), state: st }, me, Math.random);
  await window.__clue.act(a); return room.state.over;
});
const toPlay = async (p) => { await p.evaluate(() => { const c = document.querySelector('#overlay.on [data-close]'); if (c) c.click(); }); await p.click('nav [data-tab="play"]'); await p.waitForTimeout(250); };
const oddsShown = (p) => p.evaluate(() => !!document.querySelector('.roomodds, #reachOdds, #bUndo') || /%/.test(document.querySelector('#notes').textContent) || /Best guess/.test(document.querySelector('#envline').textContent));
await check({
  game: 'clue', url: process.argv[2], out: process.argv[3],
  init: () => { try { if (!localStorage.getItem('clue.settings')) localStorage.setItem('clue.settings', JSON.stringify({ edition: 'classic', rules: 'classic', level: 0, odds: true, speed: 4, players: 3, me: 0, faceUp: false, quick: false })); } catch (e) {} },
  ready: async (p) => { const no = p.getByText('No thanks', { exact: true }); if (await no.isVisible().catch(() => false)) await no.click(); },
  start: async (p) => { await p.click('#go'); await p.waitForTimeout(1500); },
  off: async (p) => !(await oddsShown(p)),
  move: async (p) => { for (let i = 0; i < 3; i++) { await step(p); await p.waitForTimeout(700); } if (await oddsShown(p)) throw new Error('odds or Undo show after a move'); },
  resume: async (p) => { await p.waitForTimeout(400); },
  leave: async (p) => { await p.evaluate(() => { const c = document.querySelector('#overlay.on [data-close]'); if (c) c.click(); document.querySelector('#overlay').classList.remove('on'); }); await p.click('nav [data-tab="settings"]'); await p.click('#sQuit'); },
  home: toPlay,
  lost: () => { localStorage.removeItem('clue.local'); },
  finish: async (p) => { for (let i = 0; i < 3000; i++) { if (await step(p)) return; await p.waitForTimeout(60); } },
  finishMs: 20000, need: ['n', 'f', 'k', 'l', 'v', 'o'], x: ['asked', 'left', 'missed', 'shown'],
});