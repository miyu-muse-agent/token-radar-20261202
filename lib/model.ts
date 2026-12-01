// Pulse Radar model ("pulse-1") — scores pre-token protocols from a DefiLlama snapshot.
//
// The idea is simple: a protocol without a token yet is worth roughly what its
// category's live-token peers are worth per dollar of TVL, adjusted for how fast
// it is growing, how long it has been around, and how many chains it spans.
// Every number below is computed from the snapshot itself; nothing about any
// single protocol is hardcoded.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface ModelBreakdown {
  cat_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  base_usd: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number;
  implied_value_usd: number;
  watchlist: boolean;
  model: ModelBreakdown;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: 'pulse-1';
  model: {
    formula: string;
    cat_floor: number;
    cat_cap: number;
    growth_weight: number;
    maturity_floor: number;
    maturity_range: number;
    maturity_days: number;
    chain_step: number;
    chain_max: number;
  };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: Array<{
    rank: number;
    slug: string;
    name: string;
    category: string | null;
    chains: string[];
    tvl_usd: number;
    change_7d: number | null;
    listed_at: string | null;
    age_days: number;
    implied_value_usd: number;
    watchlist: boolean;
    cat_multiple: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    base_usd: number;
    farm_steps: string[];
  }>;
  live: LiveRow[];
}

export const MODEL_VERSION = 'pulse-1' as const;
export const BOARD_SIZE = 200;
export const EXTRA_SIZE = 160;
export const LIVE_SIZE = 24;

/** Clamp a number into [lo, hi]. */
function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/** Round to 4 decimal places, for the multipliers we publish. */
function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Median of a non-empty number array (sorted copy, middle or mean of two middles). */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Whole days between two YYYY-MM-DD dates, counted in UTC. */
function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 365;
  return Math.max(0, Math.round((end - start) / 86400000));
}

/** Parse and lightly validate the snapshot JSON text. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!raw || typeof raw !== 'object') throw new Error('snapshot is not an object');
  if (!Array.isArray(raw.protocols)) throw new Error('snapshot has no protocols array');
  if (!Array.isArray(raw.watchlist)) throw new Error('snapshot has no watchlist array');
  if (typeof raw.as_of !== 'string' || typeof raw.floor_usd !== 'number') {
    throw new Error('snapshot is missing as_of or floor_usd');
  }
  return raw;
}

/** A protocol is pre-token when it has no market cap, no CoinGecko id and no symbol. */
export function isPreToken(p: Protocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A protocol is live-token when it is not pre-token. */
function isLiveToken(p: Protocol): boolean {
  return !isPreToken(p);
}

/** Market-cap-per-TVL ratios of every live-token protocol that reports both figures. */
function liveRatios(snapshot: Snapshot): number[] {
  return snapshot.protocols
    .filter(isLiveToken)
    .filter((p) => p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0)
    .map((p) => p.mcap_usd! / p.tvl_usd);
}

/**
 * Peer multiple per category: median market-cap-per-TVL among the category's
 * live-token protocols that have both figures. Clamped to [0.05, 1.5] so one
 * outlier category cannot dominate the board. Categories with no live peers
 * fall back to the global median across all live-token protocols.
 */
export function categoryMultiples(snapshot: Snapshot): Map<string, number> {
  const ratios = liveRatios(snapshot);
  const global = ratios.length > 0 ? clamp(median(ratios), 0.05, 1.5) : 0.2;

  const live = snapshot.protocols.filter(isLiveToken);
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    if (p.category === null || p.tvl_usd <= 0 || p.mcap_usd === null || p.mcap_usd <= 0) continue;
    const list = byCategory.get(p.category) ?? [];
    list.push(p.mcap_usd / p.tvl_usd);
    byCategory.set(p.category, list);
  }

  const out = new Map<string, number>();
  for (const category of new Set(snapshot.protocols.map((p) => p.category).filter((c): c is string => c !== null))) {
    const ratios = byCategory.get(category);
    out.set(category, ratios !== undefined && ratios.length > 0 ? clamp(median(ratios), 0.05, 1.5) : global);
  }
  return out;
}

/** Age in days from listing to the snapshot date; unlisted protocols count as a year old. */
export function ageDays(p: Protocol, asOf: string): number {
  return p.listed_at === null ? 365 : daysBetween(p.listed_at, asOf);
}

/** Score one protocol: the four multipliers and the implied value in whole dollars. */
export function scoreProtocol(
  p: Protocol,
  multiples: Map<string, number>,
  globalMultiple: number,
  asOf: string,
): { age: number; breakdown: ModelBreakdown; implied: number } {
  const catMultiple = p.category !== null ? multiples.get(p.category) ?? globalMultiple : globalMultiple;
  const weekly = clamp(p.change_7d ?? 0, -50, 100);
  const growth = 1 + (weekly / 100) * 0.6;
  const age = ageDays(p, asOf);
  const maturity = 0.7 + (Math.min(age, 1460) / 1460) * 0.5;
  const chainCount = Math.min(Math.max(p.chains.length - 1, 0), 6);
  const chains = 1 + 0.05 * chainCount;
  const base = Math.round(p.tvl_usd * catMultiple);
  const implied = Math.max(1, Math.round(p.tvl_usd * catMultiple * growth * maturity * chains));
  return {
    age,
    breakdown: {
      cat_multiple: round4(catMultiple),
      growth_multiplier: round4(growth),
      maturity_multiplier: round4(maturity),
      chain_multiplier: round4(chains),
      base_usd: base,
    },
    implied,
  };
}

/** Capital tier for the farm plan, from TVL: $250 / $150 / $100 / $50. */
function capitalTier(tvl: number): number {
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

/** Short TVL tier label, for the farm steps. */
function tvlTierLabel(tvl: number): string {
  if (tvl >= 5_000_000_000) return 'over $5B TVL';
  if (tvl >= 1_000_000_000) return '$1B-$5B TVL';
  if (tvl >= 100_000_000) return '$100M-$1B TVL';
  return 'under $100M TVL';
}

/**
 * The category's main qualifying action, as a plain sentence fragment.
 * Matching is by keyword on the category name, so new categories fall through
 * to the generic deposit action instead of breaking.
 */
export function categoryAction(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lending') || c.includes('cdp') || c.includes('collateral')) {
    return 'supply assets as collateral and borrow a small amount against them';
  }
  if (c.includes('dex')) {
    return 'provide liquidity to a trading pool on the protocol';
  }
  if (c.includes('yield') || c.includes('leveraged farming') || c.includes('farm') || c.includes('aggregator')) {
    return 'deposit into a yield vault or farming pool';
  }
  if (c.includes('bridge')) {
    return 'bridge assets through the protocol to another chain';
  }
  if (c.includes('liquid staking') || c.includes('restaking') || c.includes('staking')) {
    return 'stake assets through the protocol to receive its liquid token';
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options') || c.includes('synthetic')) {
    return 'open a small perpetual or derivatives position';
  }
  if (c.includes('prediction')) {
    return 'place a small prediction-market position';
  }
  if (c.includes('rwa')) {
    return 'deposit into a tokenised real-world-asset vault';
  }
  if (c.includes('stablecoin') || c.includes('algo-stable') || c.includes('basis trading')) {
    return 'mint or hold the protocol stablecoin in its main pool';
  }
  if (c.includes('insurance')) {
    return 'buy a small cover policy on the protocol';
  }
  if (c.includes('risk curator') || c.includes('allocator') || c.includes('capital allocator')) {
    return 'allocate funds to a curated vault managed by the protocol';
  }
  return 'deposit into the protocol main vault or pool';
}

/** Append the required Cost/Time tail and keep the step inside 20-600 chars. */
function finishStep(body: string, cost: string, time: string): string {
  const tail = ` Cost: ${cost}. Time: ${time}.`;
  let text = `${body.trim()}${tail}`;
  if (text.length > 600) {
    // Shorten the body, never the tail, so Cost/Time always survive.
    text = `${body.trim().slice(0, 600 - tail.length - 3).trimEnd()}...${tail}`;
  }
  return text;
}

/** Seven concrete farm steps for one protocol, built only from its own snapshot data. */
export function farmSteps(p: Protocol, age: number): string[] {
  const firstChain = p.chains[0] ?? 'its main chain';
  const secondChain = p.chains[1] ?? null;
  const chainCount = p.chains.length;
  const capital = capitalTier(p.tvl_usd);
  const tier = tvlTierLabel(p.tvl_usd);
  const label = p.category ?? 'uncategorised';
  const holdDays = age < 180 ? 60 : age < 365 ? 45 : 30;
  const action = categoryAction(p.category);

  const step1 = finishStep(
    `Set up a fresh wallet just for ${p.name} (${p.slug}) and write the seed phrase on paper, stored offline; never paste it anywhere. Fund the wallet on ${firstChain} with enough for gas plus the farm capital.`,
    'gas only, about $1-$5',
    'about 15 minutes',
  );
  const step2 = finishStep(
    `On ${p.name}, ${action} with $${capital} on ${firstChain}. This is the ${label} protocol's main qualifying action at ${tier}, so it is the one most likely to count toward any future token allocation.`,
    `$${capital} deposit plus gas`,
    'about 20 minutes',
  );
  const step3 = finishStep(
    `Repeat the qualifying action once a week on ${p.name}: ${action} again with a smaller amount, so the wallet shows steady weekly activity rather than a single deposit.`,
    'about $10-$25 per week plus gas',
    'about 10 minutes a week',
  );
  const step4 = finishStep(
    `Hold the position in ${p.name} for at least ${holdDays} days without withdrawing it all, checking the position across snapshots; the protocol is ${age} days old, so a ${holdDays}-day hold shows real use.`,
    'no extra cost',
    `${holdDays} days, about 5 minutes per check`,
  );
  const step5 =
    secondChain !== null
      ? finishStep(
          `${p.name} also runs on ${secondChain} (it spans ${chainCount} chains), so repeat the qualifying action there with a small amount to show genuine cross-chain use of the protocol.`,
          'about $10-$25 plus gas',
          'about 15 minutes',
        )
      : finishStep(
          `${p.name} runs on a single chain (${firstChain}), so make a second, separate deposit a few days later instead of one lump sum, to show repeated use of the protocol.`,
          'about $10-$25 plus gas',
          'about 10 minutes',
        );
  const step6 = finishStep(
    `Look for ${p.name}'s own points or rewards page on its official site and follow only the link it publishes there; claim only from that published link and never pay anyone to claim on your behalf.`,
    'free to check',
    'about 10 minutes',
  );
  const step7 = finishStep(
    `Keep a farm log for ${p.name}: wallet address, dates, amounts, chains used (${p.chains.join(', ') || firstChain}) and transaction hashes, so you can prove the activity later if a claim asks for it.`,
    'free',
    'about 5 minutes per entry',
  );
  return [step1, step2, step3, step4, step5, step6, step7];
}

/** Names that end in a version marker, like " V2" or " 2.0", are skipped for the extra rows. */
function hasVersionSuffix(name: string): boolean {
  return /\s(?:V\d+(?:\.\d+)?|\d+\.\d+)$/.test(name);
}

/** Build the ranked board and the dashboard payload from a snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const multiples = categoryMultiples(snapshot);
  const ratios = liveRatios(snapshot);
  const globalMultiple = ratios.length > 0 ? clamp(median(ratios), 0.05, 1.5) : 0.2;

  const watched = new Set(snapshot.watchlist);
  const watchRows = snapshot.protocols.filter((p) => watched.has(p.slug));
  const extraPool = snapshot.protocols
    .filter((p) => isPreToken(p))
    .filter((p) => !watched.has(p.slug))
    .filter((p) => p.tvl_usd < snapshot.floor_usd)
    .filter((p) => p.category !== 'CEX')
    .filter((p) => !hasVersionSuffix(p.name))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EXTRA_SIZE);

  const picked = [...watchRows, ...extraPool];
  const scored = picked.map((p) => {
    const { age, breakdown, implied } = scoreProtocol(p, multiples, globalMultiple, snapshot.as_of);
    return { p, age, breakdown, implied };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: [...s.p.chains],
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    watchlist: watched.has(s.p.slug),
    model: s.breakdown,
    farm_steps: farmSteps(s.p, s.age),
  }));

  const live: LiveRow[] = snapshot.protocols
    .filter(isLiveToken)
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, LIVE_SIZE)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: [...p.chains],
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
    }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: {
      formula: 'implied = TVL x category peer multiple x growth x maturity x chains',
      cat_floor: 0.05,
      cat_cap: 1.5,
      growth_weight: 0.6,
      maturity_floor: 0.7,
      maturity_range: 0.5,
      maturity_days: 1460,
      chain_step: 0.05,
      chain_max: 6,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: extraPool.length,
    live_size: live.length,
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: [...r.chains],
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      watchlist: r.watchlist,
      cat_multiple: r.model.cat_multiple,
      growth_multiplier: r.model.growth_multiplier,
      maturity_multiplier: r.model.maturity_multiplier,
      chain_multiplier: r.model.chain_multiplier,
      base_usd: r.model.base_usd,
      farm_steps: [...r.farm_steps],
    })),
    live,
  };
  return { board, radar };
}

/** The dashboard script the static page reads: window.RADAR = {...}; */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

/**
 * Gate check for a finished board. Returns a human-readable reason, or null
 * when the board is fit to ship. The CLI refuses to write output on any reason.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length !== BOARD_SIZE) return `board has ${board.length} rows, expected ${BOARD_SIZE}`;
  const watched = new Set(snapshot.watchlist);
  const onBoard = new Set(board.map((r) => r.slug));
  for (const slug of watched) {
    if (!onBoard.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  const values: number[] = [];
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (row.rank !== i + 1) return `row ${i} has rank ${row.rank}, expected ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1) {
      return `${row.slug} has implied value ${row.implied_value_usd}, expected a positive integer`;
    }
    if (i > 0 && row.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return `implied values rise at rank ${row.rank} (${row.slug})`;
    }
    if (row.token_status !== 'pre-token') return `${row.slug} is not marked pre-token`;
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `${row.slug} has ${row.farm_steps?.length ?? 0} farm steps, expected 3-12`;
    }
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `${row.slug} has a farm step of ${len} chars, expected 20-600`;
    }
    values.push(row.implied_value_usd);
  }
  if (new Set(values).size === 1) return 'all implied values are equal';
  return null;
}
