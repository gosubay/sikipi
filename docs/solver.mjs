export const ranks = "A 2 3 4 5 6 7 8 9 10 J Q K".split(" ");
const pairings = [[0,1,2,3], [0,2,1,3], [0,3,1,2]];
const choose = [[1,0,0,0,0], [1,1,0,0,0], [1,2,1,0,0], [1,3,3,1,0], [1,4,6,4,1]];
const styles = ["weak", "strong"];
export const bankerHands = 194580;
const scoreSlots = 240;

// RWS Appendix G lists ordinary nonzero hands from strongest to weakest within each total.
const rwsPointOrder = [
  "", "AK AQ AJ AT 92 83 74 65", "K2 Q2 J2 T2 93 84 75", "A2 K3 Q3 J3 T3 94 85 76",
  "A3 K4 Q4 J4 T4 95 86", "A4 K5 Q5 J5 T5 96 87 32", "A5 K6 Q6 J6 T6 97 42",
  "A6 K7 Q7 J7 T7 98 52 43", "A7 K8 Q8 J8 T8 62 53", "A8 K9 Q9 J9 T9 72 63 54",
];
const rwsRanks = new Map();
for (const [points, row] of rwsPointOrder.entries()) {
  if (!row) continue;
  const hands = row.split(" ");
  hands.forEach((hand, i) => {
    const indices = [...hand].map(rank => ranks.indexOf(rank === "T" ? "10" : rank));
    rwsRanks.set(indices.sort((a,b) => a-b).join(","), points * 10 + hands.length - i);
  });
}
export const baseScore = (value, ranking) => ranking === "rws" ? Math.floor(value / 10) : value;

export function score(a, b, gong, ranking = "points") {
  let points = ((a < 9 ? a + 1 : 0) + (b < 9 ? b + 1 : 0)) % 10;
  if (a === b) points = a === 0 ? 23 : 10 + a;
  else if (gong && Math.min(a,b) === 1 && Math.max(a,b) === 7) points = 10;
  if (ranking === "points") return points;
  if (points === 0 || points >= 10) return points * 10;
  return rwsRanks.get(`${Math.min(a,b)},${Math.max(a,b)}`);
}

export function arrange(a, b, gong, ranking) {
  const first = score(...a, gong, ranking);
  const second = score(...b, gong, ranking);
  return first >= second
    ? { high: first, low: second, top: b, bottom: a }
    : { high: second, low: first, top: a, bottom: b };
}

export const key = hand => [...hand].sort((a,b) => a-b).join(",");
export const setKey = split => split.high * scoreSlots + split.low;

export function splits(hand, gong, ranking) {
  const seen = new Set();
  return pairings.map(([a,b,c,d]) => arrange([hand[a],hand[b]], [hand[c],hand[d]], gong, ranking))
    .filter(split => {
      const id = [key(split.top), key(split.bottom)].sort().join("/");
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
}

export function bankerSplit(options, style) {
  const priority = style === "weak"
    ? split => split.low * scoreSlots + split.high
    : setKey;
  return options.reduce((best, split) => priority(split) > priority(best) ? split : best);
}

export function result(high, low, bankHigh, bankLow, ties) {
  if (ties === "push" && (high === bankHigh || low === bankLow)) return 0;
  return Number(high > bankHigh) + Number(low > bankLow) - 1;
}

export const patterns = [];
for (let a=0;a<13;a++) for (let b=a;b<13;b++) for (let c=b;c<13;c++) for (let d=c;d<13;d++) {
  const hand = [a,b,c,d];
  const weights = [];
  for (const rank of hand) {
    if (weights.at(-1)?.[0] === rank) weights.at(-1)[1]++;
    else weights.push([rank,1]);
  }
  patterns.push({hand, weights, multiplicity: weights.reduce((n,[rank,count]) => n * choose[4][count],1)});
}

const tableCache = new Map();

function bankerTable(gong, ranking) {
  const cacheKey = `${ranking}:${gong}`;
  if (!tableCache.has(cacheKey)) {
    tableCache.set(cacheKey, patterns.map(({hand, weights}) => {
      const options = splits(hand,gong,ranking);
      return { weights, scores: styles.map(style => setKey(bankerSplit(options,style))) };
    }));
  }
  return tableCache.get(cacheKey);
}

export function exact(hand, gong, ties, banker, ranking) {
  return exactForStyles(hand, gong, ties, ranking)[banker];
}

export function exactForStyles(hand, gong, ties, ranking = "points") {
  const available = Array(13).fill(4);
  for (const rank of hand) available[rank]--;
  const distributions = styles.map(() => new Map());
  for (const { weights, scores } of bankerTable(gong, ranking)) {
    let weight = 1;
    for (const [rank,count] of weights) weight *= choose[available[rank]][count];
    if (weight) {
      distributions.forEach((dist, i) => dist.set(scores[i], (dist.get(scores[i]) || 0) + weight));
    }
  }
  const options = splits(hand,gong,ranking);
  const rows = distributions.map(dist => options.map(split => {
    const counts = [0,0,0];
    for (const [id, weight] of dist) {
      counts[1 + result(split.high,split.low,Math.floor(id/scoreSlots),id%scoreSlots,ties)] += weight;
    }
    return counts;
  }));
  const summarize = (counts, divisor) => options.map((split,i) => {
    const [loss,push,win] = counts[i].map(n => n/divisor);
    return {...split, win, push, loss, ev: win-loss, net: counts[i][2]-counts[i][0]};
  }).sort((a,b) => b.net-a.net);
  return {
    weak: summarize(rows[0],bankerHands),
    strong: summarize(rows[1],bankerHands),
    mixed: summarize(rows[0].map((counts,i) => counts.map((n,j) => n+rows[1][i][j])),2*bankerHands),
  };
}

export function deal(random = Math.random) {
  const deck = Array.from({length:52}, (_,i) => i);
  for (let i=0;i<8;i++) {
    const j = i + Math.floor(random() * (52-i));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck.slice(0,8).map(card => Math.floor(card/4));
}

export function rating(value, ranking) {
  value = baseScore(value, ranking);
  if (value === 10) return "Gong";
  if (value > 10) return "Pair of " + ranks[value === 23 ? 0 : value-10];
  return value + (value === 1 ? " point" : " points");
}

