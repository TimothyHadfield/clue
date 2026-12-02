// Arena: the current Hard (js/ai.js) against the frozen baseline Hard (tests/baseline-ai.js).
//   node tests/arena.mjs <games> [players=4] [mode=new|old]
// One seat plays "new" (mode old = baseline vs baseline, the fairness check); every other seat is baseline Hard.
// The tested seat rotates through every seat. Seeded, so runs repeat. Prints win rate with a 95% interval
// and average turns to the winning (correct) accusation.
import { game, publicView, privateView } from "../js/game.js";
import { RULESETS } from "../js/cards.js";
import { mulberry32 } from "../js/solver.js";
import { botAction as newBot } from "../js/ai.js";
import { botAction as oldBot } from "./baseline-ai.js";

const N = +(process.argv[2] || 200);
const players = +(process.argv[3] || 4);
const mode = process.argv[4] || "new";
const R = RULESETS.classic;
const rng = mulberry32(777 + players);
let wins = 0, turns = 0, decided = 0;
const t0 = Date.now();
for (let g = 0; g < N; g++) {
  const seat = g % players;
  const levels = new Array(players).fill(2);
  let s = game.setup(players, { levels, dice: R.dice, stay: R.stay, upTo: R.upTo }, rng, levels.map(() => ({ kind: "computer" })));
  let steps = 0;
  while (!s.over && steps++ < 20000) {
    const who = game.toAct(s)[0];
    const ctx = { pub: publicView(s), mine: privateView(s, who), state: s };
    const a = (who === seat && mode === "new" ? newBot : oldBot)(ctx, who, rng);
    s = game.apply(s, who, a, rng);
  }
  if (s.winner >= 0) { decided++; turns += s.turnNo; }
  if (s.winner === seat) wins++;
}
const p = wins / N, half = 1.96 * Math.sqrt(p * (1 - p) / N);
console.log(JSON.stringify({ mode, players, games: N, winRate: +p.toFixed(4), ci95: [+(p - half).toFixed(4), +(p + half).toFixed(4)], fairShare: +(1 / players).toFixed(4), avgTurnsToWin: +(turns / Math.max(1, decided)).toFixed(1), seconds: Math.round((Date.now() - t0) / 1000) }));
