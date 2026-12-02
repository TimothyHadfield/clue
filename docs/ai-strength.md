# Clue computer strength (ai-strength pass, 2026-12-01)

## 1. What "perfect" means here
Clue is a hidden-information race. Deduction can already be made exact: `js/solver.js` counts every deal consistent with what a seat has seen (Hard uses it). What is left is decision quality: which question to ask (information gain), where to move (rooms reachable soon that allow the best question), what card to show (leak the least), and when to accuse (a gamble against how close the rivals are). A true optimum is an equilibrium over a huge game tree and is not reachable on a phone; "near perfect" = exact beliefs + good look-ahead on the race.

## 2. Method
- Arena: `node tests/arena.mjs <games> [players] [new|old]` plays one seat of current `js/ai.js` Hard against frozen `tests/baseline-ai.js` Hard in every other seat, seeded, seat rotated. `old` mode = baseline vs baseline (fairness check).
- About 1.8 s per 4-player game on the saturated laptop, so 100 games per run (interval about +-8 points around 25%).

## 3. Sources
Not researched this pass (15-minute window before a usage reset). Known prior art to read next: information-gain question choice for Clue (expected entropy reduction over consistent deals), and constraint/SAT Clue solvers.

## 4. Measured results
2026-12-01, 4 players, 100 games each, Hard vs 3 baseline Hard (fair share 25%):
- baseline vs baseline (fairness check): 26.0% (95% CI 17.4-34.6), 30.4 turns to the winning accusation. The arena is fair.
- accuse at 55% instead of 70% (`CLUE_SURE=0.55`): 28.0% (19.2-36.8), 29.1 turns. Not a clear gain; nothing shipped.

## 5. Next step toward perfect
1. Accuse timing that depends on the race: accuse lower than 70% when a rival's beliefs (estimable from public info) look close to solved.
2. Move choice by expected bits of the best question in each reachable room, discounted by turns to get there (tried once with a crude value and dropped; retry with the arena vs Hard opponents).
3. Show choice that minimises the asker's information gain using the solver's view of the asker.
4. Run arena batches of 1000+ games in idle time.
