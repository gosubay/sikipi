import { arrange, bankerSplit, deal, exact, ranks, rating, result, score, setKey, splits } from "./solver.mjs?v=visual-rules";

const $ = id => document.getElementById(id);
const inputs = [...$("inputs").querySelectorAll("input")];
// Mode: "casino" forces the RWS rules (RWS rankings, Gong on, banker takes
// ties, House Way banker, 5% commission on wins). "home" unlocks every control.
const readSettings = () => {
  const mode = $("mode").value;
  if (mode === "casino") return {mode, gong:true, ties:"banker", style:"houseway", ranking:"rws", commission:0.05};
  return {mode, gong:$("gong").checked, ties:$("ties").value, style:$("banker").value, ranking:$("ranking").value, commission:0};
};
const styleNames = {weak:"Banker maximizes weak", strong:"Banker maximizes strong", mixed:"Banker uses a 50/50 mix", houseway:"Banker follows RWS House Way"};
const rankingNames = {rws:"RWS rankings", points:"Points only"};
const signed = (value, digits=3) => (value>0 ? "+" : "") + value.toFixed(digits);
const percent = value => (value*100).toFixed(1) + "%";
const cardsText = cards => cards.map(rank => ranks[rank]).join(" · ");
const splitText = (split, ranking) => `Weak ${cardsText(split.top)} (${rating(split.low, ranking)}) · Strong ${cardsText(split.bottom)} (${rating(split.high, ranking)})`;
const labels = {"-1":"Loss", 0:"Push", 1:"Win"};
let activeTab = "play";
let round;
let tally = newScore();
let selectedInput = 0;
let findings;

function newScore() {
  return {points:0, wins:0, pushes:0, losses:0};
}

function nextRound() {
  const cards = deal();
  round = {
    hand:cards.slice(0,4), banker:cards.slice(4), mixedStyle:Math.random()<.5?"weak":"strong",
    slots:Array(4).fill(null), selected:null, locked:false,
  };
  $("reveal").replaceChildren();
  renderMatchup();
  $("lock").hidden = false;
  $("next").hidden = true;
  $("play-message").textContent = "";
  renderPlay();
}

function renderScore() {
  const digits = $("mode").value === "casino" ? 2 : 0;
  $("tally").innerHTML = `<strong>${signed(tally.points,digits)} pts</strong><span>${tally.wins} wins · ${tally.pushes} pushes · ${tally.losses} losses</span>`;
}

function place(slot, card) {
  if (round.locked || !Number.isInteger(card) || card < 0 || card >= 4) return;
  const oldSlot = round.slots.indexOf(card);
  if (oldSlot >= 0) round.slots[oldSlot] = round.slots[slot];
  round.slots[slot] = card;
  round.selected = null;
  renderPlay();
  $(slot < 2 ? "play-weak" : "play-strong").children[slot % 2].focus({preventScroll:true});
}

function onDrop(element, type, handler) {
  element.addEventListener("dragover", event => {
    if ([...event.dataTransfer.types].includes(type)) event.preventDefault();
  });
  element.addEventListener("drop", event => {
    if (![...event.dataTransfer.types].includes(type)) return;
    event.preventDefault();
    handler(Number(event.dataTransfer.getData(type)));
  });
}

function draggable(button, type, id) {
  button.draggable = true;
  button.addEventListener("dragstart", event => event.dataTransfer.setData(type,String(id)));
}

function renderPlay() {
  const {gong,ranking} = readSettings();
  $("tray").replaceChildren();
  $("play-weak").replaceChildren();
  $("play-strong").replaceChildren();
  for (let id=0;id<4;id++) {
    const card = document.createElement("button");
    card.className = "card";
    card.textContent = ranks[round.hand[id]];
    card.setAttribute("aria-label", `Select ${ranks[round.hand[id]]}, dealt card ${id+1}`);
    card.setAttribute("aria-pressed",round.selected===id);
    card.disabled = round.locked;
    if (round.slots.includes(id)) card.style.visibility = "hidden";
    card.onclick = () => {
      round.selected = round.selected === id ? null : id;
      renderPlay();
      $("tray").children[id].focus();
    };
    if (!round.locked) draggable(card,"application/x-sikipi-play",id);
    $("tray").append(card);
  }
  for (let slot=0;slot<4;slot++) {
    const id = round.slots[slot];
    const button = document.createElement("button");
    button.className = id === null ? "slot" : "card";
    button.textContent = id === null ? "＋" : ranks[round.hand[id]];
    button.setAttribute("aria-label", `${slot<2?"Weak":"Strong"} slot ${slot%2+1}${id===null?", empty":", "+ranks[round.hand[id]]}`);
    button.disabled = round.locked;
    button.onclick = () => {
      if (round.selected !== null) place(slot,round.selected);
      else if (id !== null) {
        round.slots[slot] = null;
        round.selected = id;
        renderPlay();
        $("tray").children[id].focus();
      }
    };
    if (!round.locked) {
      if (id !== null) draggable(button,"application/x-sikipi-play",id);
      onDrop(button,"application/x-sikipi-play",card => place(slot,card));
    }
    $(slot<2?"play-weak":"play-strong").append(button);
  }
  const needsCards = round.slots.includes(null);
  const cards = round.slots.map(id => round.hand[id]);
  const invalid = !needsCards && score(cards[0],cards[1],gong,ranking) > score(cards[2],cards[3],gong,ranking);
  $("lock").disabled = round.locked || needsCards || invalid;
  if (!round.locked) $("play-message").textContent = invalid ? "The weak row must rank at or below the strong row." : "";
}

function renderMatchup(player = null, banker = null, ranking) {
  const bankerHand = $("banker-hand");
  bankerHand.classList.toggle("is-revealed", Boolean(banker));
  bankerHand.setAttribute("aria-label", banker ? "Computer’s revealed hand" : "Computer’s face-down cards");
  const backs = '<span class="card banker-card banker-back" aria-hidden="true">♠</span>'.repeat(2);
  $("banker-weak").innerHTML = banker ? cardFaces(banker.top, "banker-card") : backs;
  $("banker-strong").innerHTML = banker ? cardFaces(banker.bottom, "banker-card") : backs;
  $("banker-low").textContent = banker ? rating(banker.low, ranking) : "";
  $("banker-high").textContent = banker ? rating(banker.high, ranking) : "";
  $("player-low").textContent = player ? rating(player.low, ranking) : "";
  $("player-high").textContent = player ? rating(player.high, ranking) : "";
}

function odds(row) {
  return `Win ${percent(row.win)} · Push ${percent(row.push)} · Loss ${percent(row.loss)} · EV ${signed(row.ev)} pts/deal`;
}

$("lock").onclick = () => {
  if ($("lock").disabled || round.locked) return;
  const {gong,ties,style,ranking,commission,mode} = readSettings();
  const cards = round.slots.map(id => round.hand[id]);
  const player = arrange(cards.slice(2),cards.slice(0,2),gong,ranking);
  const usedStyle = style==="mixed"?round.mixedStyle:style;
  const banker = bankerSplit(splits(round.banker,gong,ranking),usedStyle,gong,ranking);
  const rows = exact(round.hand,gong,ties,style,ranking,commission);
  const pick = rows.find(row => setKey(row) === setKey(player));
  const best = rows[0];
  const pay = result(player.high,player.low,banker.high,banker.low,ties);
  const payPoints = pay === 1 ? 1 - commission : pay; // casino win pays 1 to 1 less 5% commission
  tally.points += payPoints;
  tally[pay===1?"wins":pay===0?"pushes":"losses"]++;
  round.locked = true;
  const isBest = pick.net === best.net;
  renderMatchup(player, banker, ranking);
  $("reveal").innerHTML = `<div class="notice">
    <h3 class="result-title">${labels[pay]} · ${signed(payPoints,payPoints===0.95?2:0)} pts</h3>
    <p class="move-feedback${isBest ? " best-move" : ""}"><strong>${isBest ? "You picked a highest-EV move." : "You picked a lower-EV move."}</strong> Your split: ${signed(pick.ev)} pts/deal.</p>
    ${isBest ? "" : `<p>Best split: ${splitText(best, ranking)} · ${signed(best.ev)} pts/deal (${signed(best.ev-pick.ev)} higher).</p>`}
    ${mode === "casino" && pay === 1 ? `<p class="meta">Win pays 1 to 1 less 5% commission, so this win is worth +0.95 pts.</p>` : ""}
    <details><summary>Show your pre-reveal odds</summary><p>${odds(pick)}</p><p class="meta">${styleNames[style]}${mode === "casino" ? " · EV after 5% commission" : ""}</p></details>
    </div>`;
  $("lock").hidden = true;
  $("next").hidden = false;
  renderPlay();
  renderScore();
  $("next").focus();
};

$("next").onclick = () => { nextRound(); $("tray").firstChild.focus(); };
$("reset").onclick = () => { tally = newScore(); renderScore(); };
onDrop($("tray"),"application/x-sikipi-play",id => {
  if (round.locked) return;
  const slot = round.slots.indexOf(id);
  if (slot >= 0) round.slots[slot] = null;
  round.selected = null;
  renderPlay();
});

function normalized(input) {
  const value = input.value.trim().toUpperCase();
  return value==="T"?"10":value;
}

function selectInput(index) {
  selectedInput = index;
  inputs.forEach((input,i) => input.classList.toggle("selected",i===index));
}

function assignRank(index, rank) {
  if (!ranks[rank]) return;
  inputs[index].value = ranks[rank];
  const nextEmpty = inputs.findIndex((input,i) => i > index && !input.value);
  const firstEmpty = inputs.findIndex(input => !input.value);
  selectInput(nextEmpty >= 0 ? nextEmpty : firstEmpty >= 0 ? firstEmpty : (index+1)%4);
  calculate();
}

inputs.forEach((input,i) => {
  input.onfocus = () => selectInput(i);
  input.oninput = calculate;
  onDrop(input,"application/x-sikipi-rank",rank => assignRank(i,rank));
});
ranks.forEach((rank,index) => {
  const button = document.createElement("button");
  button.textContent = rank;
  button.onclick = () => assignRank(selectedInput,index);
  draggable(button,"application/x-sikipi-rank",index);
  $("picker").append(button);
});
$("clear").onclick = () => {
  inputs.forEach(input => { input.value = ""; });
  inputs[0].focus();
  calculate();
};

function cardFaces(cards, className) {
  return cards.map(rank => `<span class="card ${className}">${ranks[rank]}</span>`).join("");
}

function splitRow(label, cards, value, ranking) {
  return `<div class="split-row">
    <div><strong>${label}</strong><span class="split-rating">${rating(value, ranking)}</span></div>
    <div class="split-cards">${cardFaces(cards, "split-card")}</div>
  </div>`;
}


/* ---- Visual rules diagrams (Rules tab) ----
   Cards are {r: rank index, s: suit}. Suits are visual only — Si Ki Pi
   ranking ignores them — but each 4-card hand uses four different suits
   so it looks like a real deal. Hand labels come from solver score/rating,
   so they can't drift from the app's own rules. */
const C = (r, s) => ({r, s});
const SUIT_NAMES = {"♠":"spades", "♥":"hearts", "♦":"diamonds", "♣":"clubs"};
const cardName = card => `${ranks[card.r]} of ${SUIT_NAMES[card.s]}`;
const visualCard = card => `<span class="vcard${card.s === "♥" || card.s === "♦" ? " red" : ""}"><span class="vcard-rank">${ranks[card.r]}</span><span class="vcard-pip" aria-hidden="true">${card.s}</span><span class="vcard-rank vcard-rank-bottom" aria-hidden="true">${ranks[card.r]}</span></span>`;
const visualHand = cards => `<span class="vhand" role="img" aria-label="${cards.map(cardName).join(", ")}">${cards.map(visualCard).join("")}</span>`;
const handLabel = cards => rating(score(cards[0].r, cards[1].r, true, "rws"), "rws");
const vset = (chip, cards, extra = "") => `<div class="vset"><span class="vchip vchip-${chip.toLowerCase()}">${chip}</span>${visualHand(cards)}<span class="vlabel">${handLabel(cards)}</span>${extra}</div>`;
const fullDiagram = d => {
  const low = d.low.map(i => d.dealt[i]);
  const high = d.high.map(i => d.dealt[i]);
  return `<div class="vdiagram"><div class="vdealt">${visualHand(d.dealt)}</div><div class="varrow" aria-hidden="true">↓</div>${vset("LOW", low)}${vset("HIGH", high)}</div>`;
};

const INTRO = {dealt:[C(1,"♠"),C(7,"♥"),C(12,"♦"),C(8,"♣")], low:[2,3], high:[0,1]};

const RULE_DIAGRAMS = [
  {dealt:[C(8,"♠"),C(8,"♥"),C(2,"♦"),C(5,"♣")], low:[2,3], high:[0,1], why:"Pair stays together — splitting wouldn't make both hands 9."},
  {dealt:[C(8,"♠"),C(8,"♥"),C(12,"♦"),C(11,"♣")], low:[3,1], high:[2,0], why:"Pair of 9s splits — both hands make 9."},
  {dealt:[C(1,"♠"),C(1,"♥"),C(7,"♦"),C(4,"♣")], low:[1,3], high:[0,2], why:"Pair of 2s splits — 7 and Gong."},
  {dealt:[C(1,"♠"),C(7,"♥"),C(12,"♦"),C(8,"♣")], low:[2,3], high:[0,1], why:"No pair — the Gong goes in the High Hand."},
  {dealt:[C(0,"♠"),C(1,"♥"),C(2,"♦"),C(3,"♣")], low:[0,2], high:[1,3], why:"Fixed split: Low 4, High 6."},
  {dealt:[C(0,"♠"),C(1,"♥"),C(2,"♦"),C(4,"♣")], low:[0,2], high:[1,3], why:"Fixed split: Low 4, High 7."},
  {dealt:[C(0,"♠"),C(0,"♥"),C(12,"♦"),C(12,"♣")], low:[2,3], high:[0,1], why:"Both pairs stay together, one in each hand."},
  {dealt:[C(12,"♠"),C(11,"♥"),C(8,"♦"),C(1,"♣")], low:[1,3], high:[0,2], why:"Two picture cards and a 9 in the rest — the higher picture (K) goes High."},
  {dealt:[C(0,"♠"),C(1,"♥"),C(3,"♦"),C(6,"♣")], low:[1,2], high:[0,3], why:"Otherwise — maximise the Low Hand total (6)."},
];
const hwRow = d => {
  const low = d.low.map(i => d.dealt[i]);
  const high = d.high.map(i => d.dealt[i]);
  return `<tr><td>${visualHand(d.dealt)}</td><td class="vmini">${vset("LOW", low)}${vset("HIGH", high)}</td><td>${d.why}</td></tr>`;
};

const LADDER = [
  {cards:[C(0,"♠"),C(0,"♥")], name:"Pairs", note:"A–A is highest, down to 2–2."},
  {cards:[C(1,"♠"),C(7,"♥")], name:"2–8 Gong", note:"Beats 9 points. Scores 0 with Gong off."},
  {cards:[C(0,"♠"),C(7,"♥")], name:"9 points", note:"A–8 is the strongest 9."},
  {cards:[C(12,"♠"),C(11,"♥")], name:"0 points", note:"K–Q — the weakest hand."},
];
const ladderHTML = LADDER.map((rung, i) => `<div class="vrung"><span class="vrung-rank" aria-hidden="true">${i + 1}</span>${visualHand(rung.cards)}<div><strong>${rung.name}</strong><span>${rung.note}</span></div></div>`).join("");

const SETTLE = [
  {result:"Win both", points:"+1", cls:"win", noteCasino:"Casino: +0.95 after the 5% commission.", noteHome:"Home: +1 — no commission at home.", you:{low:[C(12,"♠"),C(8,"♥")], high:[C(0,"♦"),C(0,"♣")]}, banker:{low:[C(2,"♠"),C(3,"♥")], high:[C(3,"♦"),C(3,"♣")]}},
  {result:"Stand Off", points:"0", cls:"push", noteCasino:"Win one, lose one — no payment either way.", noteHome:"Win one, lose one — no payment either way.", you:{low:[C(12,"♠"),C(8,"♥")], high:[C(1,"♦"),C(7,"♣")]}, banker:{low:[C(2,"♠"),C(3,"♥")], high:[C(3,"♦"),C(3,"♣")]}},
  {result:"Lose both", points:"−1", cls:"loss", noteCasino:"", noteHome:"", you:{low:[C(2,"♠"),C(3,"♥")], high:[C(1,"♦"),C(7,"♣")]}, banker:{low:[C(12,"♠"),C(8,"♥")], high:[C(3,"♦"),C(3,"♣")]}},
];
const outcomeChip = (you, banker, ties) => {
  const y = score(you[0].r, you[1].r, true, "rws");
  const b = score(banker[0].r, banker[1].r, true, "rws");
  if (y > b) return `<span class="voutcome voutcome-win">Win</span>`;
  if (y < b) return `<span class="voutcome voutcome-loss">Loss</span>`;
  return `<span class="voutcome">${ties === "push" ? "Tie → Push" : "Tie → Banker"}</span>`;
};
const seatHTML = (title, seat, other, ties) => `<div class="vseat"><h4>${title}</h4>${vset("LOW", seat.low, other ? outcomeChip(seat.low, other.low, ties) : "")}${vset("HIGH", seat.high, other ? outcomeChip(seat.high, other.high, ties) : "")}</div>`;
const versusHTML = (s, mode, ties) => {
  const note = mode === "casino" ? s.noteCasino : s.noteHome;
  return `<figure class="vversus"><figcaption><strong class="vresult vresult-${s.cls}">${s.result} · ${s.points}</strong>${note ? `<span>${note}</span>` : ""}</figcaption><div class="vversus-seats">${seatHTML("You", s.you, s.banker, ties)}${seatHTML("Banker", s.banker, null, ties)}</div></figure>`;
};

/* Home-game specials (single source: Nicodemus, "Most Dangerous + Rewarding
   Games to Play During CNY", Medium, 2016 — house variations, not universal).
   Bobo: the banker's two pairs (a pair in each hand) — players lose 3×.
   Jin Gang: 10-J-Q-K — pays 4×. In the casino this is the worst hand
   (two 0-point hands); at home some groups make it a jackpot. Neither is in
   the Play tally or the Calculator EV. */
const HOME_SPECIALS = [
  {dealt:[C(0,"♠"),C(0,"♥"),C(12,"♦"),C(12,"♣")], low:[2,3], high:[0,1], name:"Bobo — banker's two pairs", note:"A pair in each hand. Players lose 3× their bet."},
  {dealt:[C(9,"♠"),C(10,"♥"),C(11,"♦"),C(12,"♣")], low:[0,1], high:[2,3], name:"Jin Gang — 10, J, Q, K", note:"Pays 4×. In the casino this is the worst hand — two 0s."},
];
const homeSpecialsHTML = HOME_SPECIALS.map(d => `<figure class="vversus"><figcaption><strong class="vresult">${d.name}</strong><span>${d.note}</span></figcaption>${fullDiagram(d)}</figure>`).join("");

const BONUS = [
  {cards:[C(0,"♠"),C(0,"♥"),C(0,"♦"),C(0,"♣")], name:"Four of a Kind", pays:"100 to 1"},
  {cards:[C(12,"♠"),C(12,"♥"),C(12,"♦"),C(1,"♣")], name:"Three of a Kind", pays:"20 to 1"},
  {cards:[C(11,"♠"),C(11,"♥"),C(8,"♦"),C(8,"♣")], name:"Two Pairs", pays:"12 to 1"},
  {cards:[C(10,"♠"),C(10,"♥"),C(2,"♦"),C(4,"♣")], name:"Pair", pays:"1 to 1"},
];
const bonusHTML = `<div class="table-wrap"><table class="houseway-table visual"><thead><tr><th scope="col">Bonus Bet — your or the dealer’s 4 cards</th><th scope="col">Pays</th></tr></thead><tbody>${BONUS.map(b => `<tr><th scope="row"><span class="vbonus-name">${b.name}</span>${visualHand(b.cards)}</th><td>${b.pays}</td></tr>`).join("")}</tbody></table></div>`;

function renderRules() {
  const {mode, ties} = readSettings();
  const set = (key, html) => { const el = document.querySelector(`[data-diagram="${key}"]`); if (el) el.innerHTML = html; };
  set("split-intro", fullDiagram(INTRO));
  set("ladder", ladderHTML);
  set("settle", SETTLE.map(s => versusHTML(s, mode, ties)).join(""));
  set("home-specials", homeSpecialsHTML);
  set("houseway", `<div class="table-wrap"><table class="houseway-table visual"><thead><tr><th scope="col">Dealt</th><th scope="col">House Way set</th><th scope="col">Why</th></tr></thead><tbody>${RULE_DIAGRAMS.map(hwRow).join("")}</tbody></table></div>`);
  set("bonus", bonusHTML);
}

function calculate() {
  const values = inputs.map(normalized);
  const hand = values.map(value => ranks.indexOf(value));
  if (values.some((value,i) => value && hand[i]<0)) {
    $("calculation").textContent = "Use A, 2–10, J, Q or K.";
    return;
  }
  if (hand.includes(-1)) {
    $("calculation").textContent = "Enter four ranks to compare the splits.";
    return;
  }
  const {gong,ties,style,ranking,commission,mode} = readSettings();
  const rows = exact(hand,gong,ties,style,ranking,commission);
  $("calculation").innerHTML = `<p class="meta">${rankingNames[ranking]} · ${styleNames[style]} · Exact odds across 194,580 possible banker hands</p>
    ${mode === "casino" ? `<p class="meta">Win pays 1 to 1 less 5% commission — EV after commission, splits ranked by casino EV.</p>` : `<p class="meta">Even-money scoring.</p>`}
    <div class="split-options">${rows.map(row => {
      const best = row.net === rows[0].net;
      return `<article class="arrangement${best ? " best" : ""}">
        ${splitRow("Front (weak)", row.top, row.low, ranking)}
        ${splitRow("Back (strong)", row.bottom, row.high, ranking)}
        <dl class="split-stats">
          <div><dt>Win</dt><dd>${percent(row.win)}</dd></div>
          <div><dt>Push</dt><dd>${percent(row.push)}</dd></div>
          <div><dt>Loss</dt><dd>${percent(row.loss)}</dd></div>
          <div class="split-ev"><dt>EV</dt><dd>${signed(row.ev)} pts/deal${best ? '<span class="best-label">Best EV</span>' : ""}</dd></div>
        </dl>
      </article>`;
    }).join("")}</div>`;
}

function tipExample(title, top, bottom, ranking, ev) {
  const front = top.map(rank => ranks.indexOf(rank));
  const back = bottom.map(rank => ranks.indexOf(rank));
  return `<figure class="tip-example">
    <figcaption>${title}${ev === undefined ? "" : `<span>${signed(ev)} EV</span>`}</figcaption>
    ${splitRow("Front", front, score(...front, true, ranking), ranking)}
    ${splitRow("Back", back, score(...back, true, ranking), ranking)}
  </figure>`;
}

function tipFromSplit(title, split, ranking) {
  const names = cards => cards.map(rank => ranks[rank]);
  return tipExample(title, names(split.top), names(split.bottom), ranking, split.ev);
}

async function showFindings() {
  try {
    if (!findings) {
      const response = await fetch("./findings.json?v=rws-rankings");
      if (!response.ok) throw new Error("Data unavailable");
      findings = await response.json();
    }
    const {gong,ties,ranking,mode} = readSettings();
    const comparison = findings.filter(row => row.gong === gong && row.ties === ties);
    const row = comparison.find(row => row.ranking === ranking);
    const baseline = findings.find(row => row.ranking === ranking && row.session);
    const session = baseline.session;
    const weakPoints = baseline.breakdown.weak.points;
    const strongPoints = baseline.breakdown.strong.points;
    const ordinaryHand = ["A","3","6","K"].map(rank => ranks.indexOf(rank));
    const tieRanks = ranking === "rws" ? ["A","6","10","K"] : ["6","7","9","10"];
    const tieHand = tieRanks.map(rank => ranks.indexOf(rank));
    const bankerTies = exact(tieHand,true,"banker","mixed",ranking)[0];
    const pushTies = exact(tieHand,true,"push","mixed",ranking)[0];
    $("research").innerHTML = `
      <section class="research-block"><h3 class="tips-heading"><svg class="tips-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="8" y="4" width="11" height="15" rx="2"/><path d="M5 8v11a3 3 0 0 0 3 3h7m-3-10 1.5-2 1.5 2-1.5 2z"/></svg>How to set your hand</h3>
      <p class="meta">${rankingNames[ranking]} · Gong on · Even-money scoring (precomputed${mode === "casino" ? " — casino wins pay 1 to 1 less 5% commission, so subtract 5% of the win rate from these EVs" : ""})</p>
      <ol class="strategy-tips" role="list">
      <li><h4>Break a pair for Gong when it upgrades the front enough</h4>
      <p>With banker taking ties, break 2–2 if Gong leaves at least 5 points in front. Break 8–8 if it leaves at least 7. Both cutoffs held against both banker styles. Here’s A–2–8–8 against the weak-hand banker.</p>
      <div class="tip-examples">${baseline.example.map((option, i) => tipExample(i === 0 ? "Break the pair" : "Keep the pair", option.top, option.bottom, ranking, option.ev)).join("")}</div></li>
      <li><h4>Adjust ordinary point hands to the banker</h4>
      <p>With banker taking ties, maximize your back against a weak-hand banker (${percent(weakPoints[1]/weakPoints[0])} best) and your front against a strong-hand banker (${percent(strongPoints[1]/strongPoints[0])} best).</p>
      <div class="tip-examples">${tipFromSplit("Vs. weak-hand banker", exact(ordinaryHand,true,"banker","weak",ranking)[0], ranking)}${tipFromSplit("Vs. strong-hand banker", exact(ordinaryHand,true,"banker","strong",ranking)[0], ranking)}</div></li>
      <li><h4>Check what a tied row is worth</h4>
      <p>When the banker takes ties, a tied row goes to the banker. When any tied row pushes the round, it can save you even if you lose the other row. Switching rules forces a different best split on ${percent(baseline.tieRulesChangeBest)} of deals against the 50/50 banker.</p>
      <p>With ${tieRanks.join("–")}, the best split depends on how a tied row is settled. The examples use a 50/50 banker.</p>
      <div class="tip-examples">${tipFromSplit("Banker takes ties", bankerTies, ranking)}${tipFromSplit("Any tie pushes", pushTies, ranking)}</div></li>
      </ol></section>
      <section class="research-block"><h3>Banker edge by ranking</h3>
      <p>Expected points won by the banker per 100 deals, with the player choosing the best split for each matchup. Negative values favor the player.</p>
      <p class="meta">${gong ? "Gong on" : "Gong off"} · ${ties === "banker" ? "Banker takes tied rows" : "Any tie pushes"} · Even-money scoring</p>
      <div class="table-wrap"><table><thead><tr><th scope="col">Ranking</th><th scope="col">Max front</th><th scope="col">Max back</th><th scope="col">50/50 mix</th></tr></thead>
      <tbody>${comparison.map(item => `<tr><th scope="row">${rankingNames[item.ranking]}</th>${["weak","strong","mixed"].map(style => `<td>${(-100*item.study[style].optimal).toFixed(2)}%</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>
      <section class="research-block"><h3>Strategy matchups</h3>
      <p>Under the selected rules, both banker styles share an optimal split on ${percent(row.shared)} of deals. EV is points per deal.</p>
      <div class="table-wrap"><table><thead><tr><th scope="col">Banker</th><th scope="col">Best response</th><th scope="col">Max strong</th><th scope="col">Max weak</th><th scope="col">Keep pair¹</th><th scope="col">50/50 response</th></tr></thead>
      <tbody>${Object.entries(row.study).map(([style,s]) => `<tr><th scope="row">${style==="mixed"?"50/50 mix":style==="weak"?"Max weak":"Max strong"}</th>${[s.optimal,s.strong,s.weak,s.pair,s.close].map(n=>`<td>${signed(n)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="meta">¹ Keep a pair if available, then maximize the weak side. The 50/50 response assumes the banker picks between styles independently each round.</p></section>
      <section class="research-block"><h3>How often does the better strategy finish ahead?</h3>
      <p>Compared the exact best response with always maximizing the weak side, on the same deals against a banker who maximizes weak. Gong on and banker takes ties.</p>
      <div class="table-wrap"><table><thead><tr><th scope="col">Rounds</th><th scope="col">Ahead</th><th scope="col">Tied</th><th scope="col">Behind</th></tr></thead><tbody>
      ${Object.entries(session.outcomes).map(([rounds,[behind,tied,ahead]])=>`<tr><th scope="row">${rounds}</th><td>${percent(ahead/session.sessions)}</td><td>${percent(tied/session.sessions)}</td><td>${percent(behind/session.sessions)}</td></tr>`).join("")}
      </tbody></table></div><p class="meta">${session.sessions.toLocaleString()} seeded sessions. The 20-round result uses the first 20 deals of each 50-round session.</p></section>
      <details class="research-block"><summary>How we calculated this</summary><p>Each of 270,725 physical starting hands is weighted equally. For each hand, we enumerate the equivalent rank patterns for all 194,580 possible banker hands from the remaining deck. We compare both pure banker rules and their 50/50 mixture. The CNY preset uses even-money points and split comparisons by rank or point total. Bobo, Jin Gang and the banker's-top-8 double are home-game extras and are outside this preset.</p></details>`;
  } catch {
    $("research").textContent = "Findings could not load. Open this page through a local web server or a deployed URL.";
  }
}

document.querySelectorAll("[data-tab]").forEach(button => {
  button.onclick = () => {
    activeTab = button.dataset.tab;
    for (const tab of document.querySelectorAll("[data-tab]")) {
      $(tab.dataset.tab).hidden = tab !== button;
      if (tab === button) tab.setAttribute("aria-current","page");
      else tab.removeAttribute("aria-current");
    }
    if (activeTab==="calculate") calculate();
    if (activeTab==="findings") showFindings();
  };
});
for (const id of ["gong","ties","banker","ranking"]) $(id).onchange = () => {
  if (!round.locked) renderPlay();
  renderRules();
  if (activeTab==="calculate") calculate();
  if (activeTab==="findings") showFindings();
};

function applyMode() {
  const mode = $("mode").value;
  $("rules-mode").value = mode;
  const locked = mode === "casino";
  $("gong").disabled = locked;
  $("ties").disabled = locked;
  $("banker").disabled = locked;
  $("ranking").disabled = locked;
  $("mode-note").textContent = locked
    ? "Casino mode locks these to RWS: RWS rankings, Gong on, banker takes ties, House Way banker, 5% commission on wins."
    : "Home Game: no commission, banker wins ties by default. Every rule is yours to change — try House Way (RWS chart) as a banker style to compare it with Max weak / Max strong.";
  for (const el of document.querySelectorAll(".casino-only")) el.hidden = !locked;
  for (const el of document.querySelectorAll(".home-only")) el.hidden = locked;
  renderRules();
  if (round && !round.locked) renderPlay();
  renderScore();
  if (activeTab==="calculate") calculate();
  if (activeTab==="findings") showFindings();
}
$("mode").onchange = applyMode;
$("rules-mode").onchange = () => { $("mode").value = $("rules-mode").value; applyMode(); };
selectInput(0);
renderRules();
applyMode();
renderScore();
nextRound();


