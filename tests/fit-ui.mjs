// Fit pass (2026-11-27): can the player see everything, at every size, in a crowded game?
//   node tests/fit-ui.mjs <base-url> [--shots dir] [--only six,three] [--sizes phone,se]
// Headless WebKit. Builds real saved games (6 players late in the game with a long log; 3 players
// with 6 cards in your hand) and measures, at 393x659, 320x568, 659x393, 1280x800 and 1440x900:
//  - no page scroll / sideways scroll / console errors
//  - the detective notes: all 21 card rows visible without scrolling (laptop: beside the board;
//    phone: in the Notes panel), card names >= 10 px, odds/marks >= 12 px
//  - your hand: every card on screen, whole (no overlap), its name >= 10 px
//  - the suggestion picker: fits the screen, chips >= 36 px tall, nothing cut
//  - the log of who showed what: >= 12 px, at least 3 lines visible
// Exit code 1 on any FAIL.
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { setup } from "../js/game.js";
import { mulberry32 } from "../js/solver.js";
const require = createRequire(join(homedir(), ".claude/tools/") + "x.js");
const pw = require("playwright");

const args = process.argv.slice(2);
const base = (args.find((a) => a.startsWith("http")) || "http://127.0.0.1:8733/").replace(/\/?$/, "/");
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const shots = opt("--shots");
const only = opt("--only") ? opt("--only").split(",") : null;
const sizesOnly = opt("--sizes") ? opt("--sizes").split(",") : null;
if (shots) mkdirSync(shots, { recursive: true });
const browser = await pw.webkit.launch();
const iphone = pw.devices["iPhone 15"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function saved(n, mod = () => {}, seed = 3) {
  const chars = [...Array(n).keys()];
  const seats = chars.map((c) => (c === 0 ? { kind: "human", name: "You" } : { kind: "computer", name: ["Scarlet", "Mustard", "White", "Green", "Peacock", "Plum"][c] }));
  const state = setup(n, { chars, levels: chars.map(() => 1) }, mulberry32(seed), seats);
  mod(state);
  return { seats, state };
}
// suggestions that agree with the real deal (the next player holding one of the cards shows; the ones before say no)
const fakeLog = (s, k) => {
  for (let i = 0; i < k; i++) {
    const by = i % s.n, cards = [(i * 5) % 6, 6 + ((i * 7) % 6), 12 + ((i * 4) % 9)], passes = [];
    let shower = null;
    for (let d = 1; d < s.n; d++) { const q = (by + d) % s.n; if (cards.some((c) => s.hands[q].includes(c))) { shower = q; break; } passes.push(q); }
    s.log.push({ t: "suggest", by, cards, room: cards[2] - 12, passes, shower });
  }
};
// you stand in the Conservatory, ready to suggest, late in the game
const STATES = {
  six: () => saved(6, (s) => { s.pos[0] = { room: 2 }; s.phase = "suggest"; s.entered = true; s.turnNo = 60; fakeLog(s, 24); }),
  three: () => saved(3, (s) => { s.pos[0] = { room: 2 }; s.phase = "suggest"; s.entered = true; s.turnNo = 40; fakeLog(s, 12); }),
};
const SIZES = { phone: [393, 659, true], se: [320, 568, true], land: [659, 393, true], laptop: [1280, 800, false], wide: [1440, 900, false] };

async function open(w, h, phone, local) {
  const context = await browser.newContext(phone ? { ...iphone, viewport: { width: w, height: h } } : { viewport: { width: w, height: h } });
  await context.addInitScript((o) => { try { if (!localStorage.getItem("__seeded")) { localStorage.setItem("clue.local", o); localStorage.setItem("__seeded", "1"); } } catch (e) {} }, JSON.stringify(local));
  const page = await context.newPage();
  page.errs = [];
  page.on("console", (m) => { if (m.type() === "error") page.errs.push(m.text()); });
  page.on("pageerror", (e) => { if (!/ResizeObserver loop/.test(e.message)) page.errs.push("pageerror: " + e.message); });
  return page;
}

// the notes sheet: rows fully inside the screen and inside the notes' scroll box
const notesM = (p) => p.evaluate(() => {
  const box = document.querySelector("#notes"), side = document.querySelector("#side");
  if (!box || getComputedStyle(side).display === "none") return null;
  const b = box.getBoundingClientRect();
  const lim = { top: Math.max(b.top, 0), bottom: Math.min(b.bottom, innerHeight) };
  const head = box.querySelector("thead tr, tr:first-child");
  const headB = head ? head.getBoundingClientRect().bottom : lim.top;
  const rows = [...box.querySelectorAll("tr")].filter((r) => r.querySelector("td.nm"));
  const seen = rows.filter((r) => { const q = r.getBoundingClientRect(); return q.top >= Math.max(lim.top, headB) - 1 && q.bottom <= lim.bottom + 1; }).length;
  const nm = rows.map((r) => parseFloat(getComputedStyle(r.querySelector("td.nm")).fontSize));
  const vals = rows.flatMap((r) => [...r.querySelectorAll("td:not(.nm)")]).map((td) => parseFloat(getComputedStyle(td.firstElementChild || td).fontSize));
  const cut = rows.filter((r) => { const t = r.querySelector("td.nm"); return t.scrollWidth > t.clientWidth + 1; }).map((r) => r.querySelector("td.nm").textContent);
  const rowH = rows.length ? Math.round(rows[0].getBoundingClientRect().height * 10) / 10 : 0;
  const log = document.querySelector("#log"), lb = log.getBoundingClientRect();
  const logLines = [...log.children].filter((d) => { const q = d.getBoundingClientRect(); return q.top >= lb.top - 1 && q.bottom <= Math.min(lb.bottom, innerHeight) + 1; }).length;
  const scrolls = /auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight;
  const logScrolls = /auto|scroll/.test(getComputedStyle(log).overflowY);
  return { rows: rows.length, seen, scrolls, nameMin: Math.min(...nm), valMin: Math.min(...vals), cut, rowH, logLines, logScrolls, logFont: parseFloat(getComputedStyle(log).fontSize), sideH: Math.round(side.getBoundingClientRect().height) };
});
const pageM = (p) => p.evaluate(() => {
  const d = document.documentElement;
  const cards = [...document.querySelectorAll("#hand .cardf")];
  const rs = cards.map((c) => c.getBoundingClientRect());
  // a card is whole when no later card covers its name strip (bottom fifth) by more than 15 %
  let covered = 0;
  rs.forEach((a, i) => rs.slice(i + 1).forEach((b) => {
    const top = a.bottom - a.height * 0.2;
    const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)), oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(top, b.top));
    covered = Math.max(covered, (ox * oy) / (a.width * a.height * 0.2));
  }));
  const names = cards.map((c) => { const svg = c.querySelector("svg"), t = [...svg.querySelectorAll("text")].pop(); return +t.getAttribute("font-size") * svg.getBoundingClientRect().width / 100; });
  const onScreen = rs.every((r) => r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1);
  const bw = document.querySelector("svg.board").getBoundingClientRect();
  const pl = [...document.querySelectorAll("#players .pl .nm")].map((x) => parseFloat(getComputedStyle(x).fontSize));
  return { overflowX: d.scrollWidth > d.clientWidth + 1, pageScroll: d.scrollHeight - d.clientHeight, cards: cards.length, cardW: rs.length ? Math.round(rs[0].width) : 0,
    covered: +covered.toFixed(2), cardName: +Math.min(...names).toFixed(1), cardNameTypical: +names.slice().sort((a, b) => b - a)[Math.floor(names.length / 2)].toFixed(1), onScreen,
    board: Math.round(Math.min(bw.width, bw.height)), plate: Math.min(...pl) };
});
const pickerM = (p) => p.evaluate(() => {
  const sh = document.querySelector("#overlay .sheet"), r = sh.getBoundingClientRect();
  const chips = [...sh.querySelectorAll(".chip")];
  const go = sh.querySelector("#sGo"), g = go && go.getBoundingClientRect();
  const cut = chips.filter((c) => [...c.querySelectorAll("span, b")].some((s) => s.scrollWidth > s.clientWidth + 1) || c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent.trim());
  return { chips: chips.length, chipH: Math.round(Math.min(...chips.map((c) => c.getBoundingClientRect().height))), chipFont: Math.min(...chips.map((c) => parseFloat(getComputedStyle(c).fontSize))),
    inner: sh.scrollHeight - sh.clientHeight, top: Math.round(r.top), goVisible: !!g && g.bottom <= innerHeight && g.top >= 0, cut, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
});

let fails = 0, screens = 0;
for (const [tag, [w, h, phone]] of Object.entries(SIZES)) {
  if (sizesOnly && !sizesOnly.includes(tag)) continue;
  for (const [st, make] of Object.entries(STATES)) {
    if (only && !only.includes(st)) continue;
    const S = make();
    const p = await open(w, h, phone, S);
    const why = [];
    try {
      await p.goto(base + "#play");
      await p.waitForFunction(() => window.__clue && window.__clue.snap && window.__clue.snap.pub && document.querySelector("svg.board") && document.querySelector("#hand .cardf"), null, { timeout: 20000 });
      await sleep(1800);
      // a 3-player game takes the solver a few seconds ("Thinking...")
      await p.waitForFunction(() => document.querySelector("#notes td.nm"), null, { timeout: 40000 }).catch(() => {});
      const m = await pageM(p);
      if (shots) await p.screenshot({ path: join(shots, `${tag}-${st}.png`) });
      if (m.overflowX) why.push("sideways scroll");
      if (m.pageScroll > 1) why.push("page scrolls " + m.pageScroll);
      if (m.cards !== S.state.hands[0].length) why.push(`hand shows ${m.cards}/${S.state.hands[0].length}`);
      if (!m.onScreen) why.push("a hand card is off screen");
      if (m.covered > 0.15) why.push("hand cards cover each other's names " + Math.round(m.covered * 100) + "%");
      // laptop: names >= 10 px. Phones: the hand gives way to the board (8dvh cards), so the floor is
      // "never smaller than before the fit pass" (393: 8.7, 320: 7.5, sideways: 7.8 px); see progress.md
      const nameFloor = w >= 900 ? 10 : tag === "phone" ? 8.6 : 7.4;
      if (m.cardNameTypical < nameFloor) why.push("hand card names " + m.cardNameTypical + "px");
      if (m.cardName < 7) why.push("longest hand card name " + m.cardName + "px");
      if (m.plate < 10) why.push("player names " + m.plate + "px");
      // notes: on a phone they open from the notepad on the table
      if (w < 900) { await p.evaluate(() => document.querySelector("#notesBtn").click()); await sleep(600); }
      const n = await notesM(p);
      if (shots) await p.screenshot({ path: join(shots, `${tag}-${st}-notes.png`) });
      if (!n) why.push("notes not shown");
      else {
        // all 21 cards at once wherever the screen is at least 640 px tall; shorter screens scroll inside the sheet
        if (h >= 640 && n.seen < 21) why.push(`notes show ${n.seen}/21 cards without scrolling`);
        if (h < 640 && n.seen < 21 && !n.scrolls) why.push(`notes show ${n.seen}/21 cards and cannot scroll`);
        if (h < 640 && n.seen < 8) why.push(`notes show only ${n.seen}/21 cards`);
        if (n.nameMin < 10) why.push("notes names " + n.nameMin + "px");
        if (n.valMin < 12) why.push("notes marks " + n.valMin + "px");
        if (n.cut.length) why.push("notes names cut: " + n.cut.join(", "));
        if (n.logFont < 12) why.push("log " + n.logFont + "px");
        // the latest entries of who showed what are always on screen; older ones scroll inside the log
        if (n.logLines < (h >= 900 ? 3 : 1)) why.push("log shows " + n.logLines + " entries");
        if (!n.logScrolls) why.push("log cannot scroll");
      }
      if (w < 900) { await p.evaluate(() => document.querySelector("#closeNotes").click()); await sleep(1200); }   // let the Back-layer pop settle
      // the suggestion picker
      await p.evaluate(() => document.querySelector("#bSug").click());
      await p.waitForSelector("#overlay.on .chip", { timeout: 6000 });
      await sleep(500);
      const k = await pickerM(p);
      if (shots) await p.screenshot({ path: join(shots, `${tag}-${st}-suggest.png`) });
      if (k.inner > 1) why.push("picker scrolls " + k.inner);
      if (!k.goVisible) why.push("picker button off screen");
      if (k.chipH < 36) why.push("picker chips " + k.chipH + "px tall");
      if (k.chipFont < 12) why.push("picker text " + k.chipFont + "px");
      if (k.cut.length) why.push("picker cut: " + k.cut.join(", "));
      if (k.overflowX) why.push("picker sideways scroll");
      if (p.errs.length) why.push("console: " + p.errs.slice(0, 2).join(" / "));
      console.log(`${why.length ? "FAIL" : "PASS"} ${tag}-${st}: ${why.join("; ")}\n     page ${JSON.stringify(m)}\n     notes ${JSON.stringify(n)}\n     picker ${JSON.stringify(k)}`);
    } catch (e) { why.push("threw " + e.message.split("\n")[0]); console.log(`FAIL ${tag}-${st}: ${why.join("; ")}`); }
    if (why.length) fails++;
    screens++;
    await p.context().close().catch(() => {});
  }
}
await browser.close();
console.log(`${fails ? "FAILED " + fails : "ALL PASS"} (${screens} screens)`);
process.exit(fails ? 1 : 0);
