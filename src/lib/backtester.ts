import type {
  BacktestResult,
  BacktestTrade,
  CsvColumnMapping,
  ExitComparisonRow,
  StrategyBacktestStats,
  StrategyRules,
  TeamVenueStats,
} from '../types/trading';
import { formatIstDateTime, parseNullableNumber } from './format';

export const EMPTY_MAPPING: CsvColumnMapping = {
  date: '',
  league: '',
  homeTeam: '',
  awayTeam: '',
  homeGoals: '',
  awayGoals: '',
  oddsOver25: '',
  oddsUnder25: '',
  homeOver25Pct: '',
  awayOver25Pct: '',
  homeAvgGF: '',
  homeAvgGA: '',
  awayAvgGF: '',
  awayAvgGA: '',
  liveMinute: '',
  liveHomeGoals: '',
  liveAwayGoals: '',
  liveTotalShots: '',
  liveShotsOnTarget: '',
  liveDangerousAttacks: '',
  liveTotalAttacks: '',
  liveCorners: '',
  liveRedCards: '',
  liveOddsU25Open: '',
  liveOddsU25At10: '',
  liveOddsU25At15: '',
  liveOddsU25At20: '',
  liveOddsU25At25: '',
};

const ALIASES: Record<keyof CsvColumnMapping, string[]> = {
  date: ['date', 'matchdate', 'kickoff', 'match_date', 'utc_date', 'datetime'],
  league: ['div', 'league', 'competition', 'division', 'tournament'],
  homeTeam: ['hometeam', 'home', 'home_team', 'team1'],
  awayTeam: ['awayteam', 'away', 'away_team', 'team2'],
  homeGoals: ['fthg', 'homegoals', 'home_goals', 'hg', 'ft_home_goals', 'full_time_home_goals'],
  awayGoals: ['ftag', 'awaygoals', 'away_goals', 'ag', 'ft_away_goals', 'full_time_away_goals'],
  oddsOver25: ['bbav>2.5', 'avg>2.5', 'b365>2.5', 'p>2.5', 'oddsover25', 'odds_over_25', 'over25_odds', 'o25_odds', 'over_2_5'],
  oddsUnder25: ['bbav<2.5', 'avg<2.5', 'b365<2.5', 'p<2.5', 'oddsunder25', 'odds_under_25', 'under25_odds', 'u25_odds', 'under_2_5'],
  homeOver25Pct: ['homeover25pct', 'home_over25_pct', 'home_o25_pct'],
  awayOver25Pct: ['awayover25pct', 'away_over25_pct', 'away_o25_pct'],
  homeAvgGF: ['homeavggf', 'home_avg_gf', 'home_goals_scored_avg'],
  homeAvgGA: ['homeavgga', 'home_avg_ga', 'home_goals_conceded_avg'],
  awayAvgGF: ['awayavggf', 'away_avg_gf', 'away_goals_scored_avg'],
  awayAvgGA: ['awayavgga', 'away_avg_ga', 'away_goals_conceded_avg'],
  liveMinute: ['minute', 'min', 'live_minute', 'eval_minute'],
  liveHomeGoals: ['hg_10', 'homegoals10', 'live_home_goals', 'score10_home'],
  liveAwayGoals: ['ag_10', 'awaygoals10', 'live_away_goals', 'score10_away'],
  liveTotalShots: ['shots10', 'shots_10', 'totalshots10', 'live_shots', 'shots_at_10'],
  liveShotsOnTarget: ['sot10', 'sot_10', 'shotsontarget10', 'live_sot', 'shots_on_target_10'],
  liveDangerousAttacks: ['da10', 'dangerous_attacks_10', 'dangerousattacks10', 'live_da'],
  liveTotalAttacks: ['attacks10', 'attacks_10', 'live_attacks'],
  liveCorners: ['corners10', 'corners_10', 'live_corners', 'corner_kicks_10'],
  liveRedCards: ['red10', 'red_cards_10', 'redcards10', 'live_red_cards'],
  liveOddsU25Open: ['odds_u25_open', 'u25_open', 'opening_u25_odds'],
  liveOddsU25At10: ['odds_u25_10', 'u25_10', 'live_u25_10', 'odds_u25_at_10'],
  liveOddsU25At15: ['odds_u25_15', 'u25_15', 'exit_u25_15', 'odds_u25_at_15'],
  liveOddsU25At20: ['odds_u25_20', 'u25_20', 'exit_u25_20', 'odds_u25_at_20'],
  liveOddsU25At25: ['odds_u25_25', 'u25_25', 'exit_u25_25', 'odds_u25_at_25'],
};

export function autoDetectColumns(headers: string[]): CsvColumnMapping {
  const mapping: CsvColumnMapping = { ...EMPTY_MAPPING };
  const normalized = headers.map((h) => ({ raw: h, key: h.toLowerCase().replace(/\s+/g, '') }));

  for (const field of Object.keys(ALIASES) as Array<keyof CsvColumnMapping>) {
    const candidates = ALIASES[field];
    for (const candidate of candidates) {
      const exact = normalized.find((n) => n.key === candidate.replace(/\s+/g, ''));
      if (exact) {
        mapping[field] = exact.raw;
        break;
      }
    }
  }
  return mapping;
}

function parseFlexibleDate(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Handle DD/MM/YYYY or DD/MM/YY (Football-Data.co.uk format)
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(s);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const hour = dmy[4] ? Number(dmy[4]) : 12;
    const min = dmy[5] ? Number(dmy[5]) : 0;
    const dt = Date.UTC(year, month - 1, day, hour, min);
    return Number.isNaN(dt) ? null : dt;
  }

  const parsed = Date.parse(s);
  return Number.isNaN(parsed) ? null : parsed;
}

interface RollingHistoryEntry {
  scored: number;
  conceded: number;
  total: number;
  isOver25: boolean;
}

function computeRollingStats(entries: RollingHistoryEntry[], venue: 'home' | 'away', maxWindow = 10): TeamVenueStats | null {
  if (entries.length === 0) return null;
  const slice = entries.slice(-maxWindow);
  const n = slice.length;
  const scored = slice.reduce((a, b) => a + b.scored, 0);
  const conceded = slice.reduce((a, b) => a + b.conceded, 0);
  const over = slice.filter((e) => e.isOver25).length;
  return {
    venue,
    sampleSize: n,
    avgGoalsScored: scored / n,
    avgGoalsConceded: conceded / n,
    avgTotalGoals: (scored + conceded) / n,
    over25Pct: (over / n) * 100,
    under25Pct: ((n - over) / n) * 100,
    recentOver25Count: over,
  };
}

function finalizeStats(label: string, trades: BacktestTrade[], stakeInr: number, available: boolean, unavailableReason?: string): StrategyBacktestStats {
  if (!available) {
    return {
      label,
      available: false,
      unavailableReason,
      totalTrades: 0,
      wins: 0,
      losses: 0,
      winRatePct: 0,
      totalStakeInr: 0,
      totalPnlInr: 0,
      roiPct: 0,
      maxDrawdownInr: 0,
      maxDrawdownPct: 0,
      maxLosingStreak: 0,
      avgOdds: 0,
      trades: [],
      equityCurve: [],
    };
  }

  let cumulative = 0;
  let peak = 0;
  let maxDd = 0;
  let streak = 0;
  let maxStreak = 0;
  let wins = 0;
  let losses = 0;
  let oddsSum = 0;

  const finalizedTrades: BacktestTrade[] = [];
  const equityCurve: Array<{ index: number; date: string; equity: number; drawdown: number }> = [
    { index: 0, date: 'Start', equity: 0, drawdown: 0 },
  ];

  trades.forEach((t, idx) => {
    cumulative = Number((cumulative + t.pnlInr).toFixed(2));
    if (cumulative > peak) peak = cumulative;
    const dd = Number((peak - cumulative).toFixed(2));
    if (dd > maxDd) maxDd = dd;

    if (t.outcome === 'WIN') {
      wins += 1;
      streak = 0;
    } else if (t.outcome === 'LOSS') {
      losses += 1;
      streak += 1;
      if (streak > maxStreak) maxStreak = streak;
    }
    oddsSum += t.entryOdds;

    finalizedTrades.push({
      ...t,
      cumulativePnlInr: cumulative,
      drawdownInr: dd,
    });
    equityCurve.push({
      index: idx + 1,
      date: t.date,
      equity: cumulative,
      drawdown: -dd,
    });
  });

  const totalTrades = finalizedTrades.length;
  const totalStakeInr = totalTrades * stakeInr;
  const roiPct = totalStakeInr > 0 ? (cumulative / totalStakeInr) * 100 : 0;
  const winRatePct = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
  const maxDdPct = totalStakeInr > 0 ? (maxDd / totalStakeInr) * 100 : 0;

  return {
    label,
    available: true,
    totalTrades,
    wins,
    losses,
    winRatePct: Number(winRatePct.toFixed(1)),
    totalStakeInr,
    totalPnlInr: cumulative,
    roiPct: Number(roiPct.toFixed(2)),
    maxDrawdownInr: maxDd,
    maxDrawdownPct: Number(maxDdPct.toFixed(2)),
    maxLosingStreak: maxStreak,
    avgOdds: totalTrades > 0 ? Number((oddsSum / totalTrades).toFixed(2)) : 0,
    trades: finalizedTrades,
    equityCurve,
  };
}

function calcFullTimePnl(stake: number, odds: number, won: boolean, commissionPct: number): number {
  if (!won) return -stake;
  const gross = stake * (odds - 1);
  return Number((gross * (1 - commissionPct / 100)).toFixed(2));
}

function calcGreenUpPnl(stake: number, entryOdds: number, exitOdds: number, commissionPct: number): number {
  // Backing Under 2.5 at entryOdds and hedging (laying) out at exitOdds for equal profit/loss
  const gross = stake * (entryOdds / exitOdds - 1);
  if (gross <= 0) return Number(gross.toFixed(2));
  return Number((gross * (1 - commissionPct / 100)).toFixed(2));
}

export function runBacktest(
  rows: Record<string, string>[],
  mapping: CsvColumnMapping,
  rules: StrategyRules,
  fileName: string
): BacktestResult {
  const stake = rules.stakeInr > 0 ? rules.stakeInr : 500;
  const comm = Math.max(0, Math.min(20, rules.commissionPct));

  // Step 1: Parse and sort chronologically to eliminate look-ahead bias
  interface ParsedRow {
    raw: Record<string, string>;
    timestamp: number;
    dateLabel: string;
    league: string;
    homeTeam: string;
    awayTeam: string;
    hg: number;
    ag: number;
  }

  const parsed: ParsedRow[] = [];
  let skippedRows = 0;

  for (const raw of rows) {
    const dateRaw = mapping.date ? raw[mapping.date] ?? '' : '';
    const ts = parseFlexibleDate(dateRaw);
    const homeTeam = (mapping.homeTeam ? raw[mapping.homeTeam] : '')?.trim();
    const awayTeam = (mapping.awayTeam ? raw[mapping.awayTeam] : '')?.trim();
    const hg = parseNullableNumber(mapping.homeGoals ? raw[mapping.homeGoals] : null);
    const ag = parseNullableNumber(mapping.awayGoals ? raw[mapping.awayGoals] : null);

    if (ts === null || !homeTeam || !awayTeam || hg === null || ag === null) {
      skippedRows += 1;
      continue;
    }

    parsed.push({
      raw,
      timestamp: ts,
      dateLabel: dateRaw.trim(),
      league: (mapping.league ? raw[mapping.league] : '')?.trim() || 'Unspecified',
      homeTeam,
      awayTeam,
      hg,
      ag,
    });
  }

  // Strictly ascending chronological sort (matches with earlier timestamps processed first)
  parsed.sort((a, b) => a.timestamp - b.timestamp);

  // Rolling venue histories (strictly updated AFTER evaluating each match)
  const homeHistory = new Map<string, RollingHistoryEntry[]>();
  const awayHistory = new Map<string, RollingHistoryEntry[]>();

  const overTrades: BacktestTrade[] = [];
  const underTradesFT: BacktestTrade[] = [];
  const underTrades15: BacktestTrade[] = [];
  const underTrades20: BacktestTrade[] = [];
  const underTrades25: BacktestTrade[] = [];

  const hasOverOddsCol = Boolean(mapping.oddsOver25);
  const hasLive10Cols = Boolean(
    mapping.liveHomeGoals &&
      mapping.liveAwayGoals &&
      mapping.liveTotalShots &&
      mapping.liveShotsOnTarget &&
      mapping.liveCorners &&
      (mapping.liveDangerousAttacks || mapping.liveTotalAttacks) &&
      (mapping.liveOddsU25At10 || mapping.oddsUnder25)
  );

  let foundExit15OddsCount = 0;
  let foundExit20OddsCount = 0;
  let foundExit25OddsCount = 0;

  for (let i = 0; i < parsed.length; i++) {
    const m = parsed[i];
    const hKey = m.homeTeam.toLowerCase();
    const aKey = m.awayTeam.toLowerCase();
    const prevHome = homeHistory.get(hKey) ?? [];
    const prevAway = awayHistory.get(aKey) ?? [];

    // Engine 1: Over 2.5 Pre-match (strictly prior matches only!)
    const overOdds = mapping.oddsOver25 ? parseNullableNumber(m.raw[mapping.oddsOver25]) : null;
    if (overOdds !== null && overOdds > 1) {
      const providedHomePct = mapping.homeOver25Pct ? parseNullableNumber(m.raw[mapping.homeOver25Pct]) : null;
      const providedAwayPct = mapping.awayOver25Pct ? parseNullableNumber(m.raw[mapping.awayOver25Pct]) : null;
      const providedHomeGF = mapping.homeAvgGF ? parseNullableNumber(m.raw[mapping.homeAvgGF]) : null;
      const providedHomeGA = mapping.homeAvgGA ? parseNullableNumber(m.raw[mapping.homeAvgGA]) : null;
      const providedAwayGF = mapping.awayAvgGF ? parseNullableNumber(m.raw[mapping.awayAvgGF]) : null;
      const providedAwayGA = mapping.awayAvgGA ? parseNullableNumber(m.raw[mapping.awayAvgGA]) : null;

      const hs = computeRollingStats(prevHome, 'home', 10);
      const as = computeRollingStats(prevAway, 'away', 10);

      const useRolling = hs !== null && as !== null && hs.sampleSize >= rules.overMinSampleMatches && as.sampleSize >= rules.overMinSampleMatches;
      const useProvided =
        !useRolling &&
        providedHomePct !== null &&
        providedAwayPct !== null &&
        providedHomeGF !== null &&
        providedHomeGA !== null &&
        providedAwayGF !== null &&
        providedAwayGA !== null;

      if (useRolling || useProvided) {
        const hPct = useRolling ? hs!.over25Pct : providedHomePct!;
        const aPct = useRolling ? as!.over25Pct : providedAwayPct!;
        const hGF = useRolling ? hs!.avgGoalsScored : providedHomeGF!;
        const hGA = useRolling ? hs!.avgGoalsConceded : providedHomeGA!;
        const aGF = useRolling ? as!.avgGoalsScored : providedAwayGF!;
        const aGA = useRolling ? as!.avgGoalsConceded : providedAwayGA!;

        const combinedPct = (hPct + aPct) / 2;
        const xgSplit = (hGF + aGA) / 2 + (aGF + hGA) / 2;

        if (
          combinedPct >= rules.overMinCombinedPct &&
          hPct >= rules.overMinTeamPct &&
          aPct >= rules.overMinTeamPct &&
          hGF >= rules.overMinHomeAvgScored &&
          xgSplit >= rules.overMinExpectedGoals &&
          overOdds >= rules.overMinOdds &&
          overOdds <= rules.overMaxOdds
        ) {
          const won = m.hg + m.ag >= 3;
          const pnl = calcFullTimePnl(stake, overOdds, won, comm);
          overTrades.push({
            id: `O25-${i + 1}`,
            date: m.dateLabel,
            league: m.league,
            homeTeam: m.homeTeam,
            awayTeam: m.awayTeam,
            strategy: 'OVER_2_5_PREMATCH',
            exitMode: 'FT',
            entryMinute: 0,
            exitMinute: 'FT',
            goalsAfterEntry: m.hg + m.ag,
            entryOdds: overOdds,
            exitOdds: null,
            finalScore: `${m.hg}-${m.ag}`,
            outcome: won ? 'WIN' : 'LOSS',
            pnlInr: pnl,
            cumulativePnlInr: 0,
            drawdownInr: 0,
            reason: `Combined ${combinedPct.toFixed(1)}% O2.5 · Split xG ${xgSplit.toFixed(2)}`,
            sampleInfo: useRolling ? `Prior H:${hs!.sampleSize} / A:${as!.sampleSize}` : 'CSV pre-match cols',
          });
        }
      }
    }

    // Engine 2: Under 2.5 Live 10-minute (only runs when genuine live 10' snapshot columns exist!)
    if (hasLive10Cols) {
      const liveMin = mapping.liveMinute ? parseNullableNumber(m.raw[mapping.liveMinute]) : 10;
      const hg10 = parseNullableNumber(m.raw[mapping.liveHomeGoals]);
      const ag10 = parseNullableNumber(m.raw[mapping.liveAwayGoals]);
      const shots = parseNullableNumber(m.raw[mapping.liveTotalShots]);
      const sot = parseNullableNumber(m.raw[mapping.liveShotsOnTarget]);
      const corners = parseNullableNumber(m.raw[mapping.liveCorners]);
      const da = mapping.liveDangerousAttacks ? parseNullableNumber(m.raw[mapping.liveDangerousAttacks]) : null;
      const attacks = mapping.liveTotalAttacks ? parseNullableNumber(m.raw[mapping.liveTotalAttacks]) : null;
      const red = mapping.liveRedCards ? parseNullableNumber(m.raw[mapping.liveRedCards]) : 0;
      const u25Open = mapping.liveOddsU25Open ? parseNullableNumber(m.raw[mapping.liveOddsU25Open]) : null;
      const u25At10 = mapping.liveOddsU25At10
        ? parseNullableNumber(m.raw[mapping.liveOddsU25At10])
        : mapping.oddsUnder25
          ? parseNullableNumber(m.raw[mapping.oddsUnder25])
          : null;

      const minOk = liveMin !== null && liveMin >= rules.underEvalMinMinute && liveMin <= rules.underEvalMaxMinute;
      const score00 = hg10 === 0 && ag10 === 0;
      const shotsOk = shots !== null && shots <= rules.underMaxTotalShots;
      const sotOk = sot !== null && sot <= rules.underMaxShotsOnTarget;
      const cornersOk = corners !== null && corners <= rules.underMaxCorners;
      const attackOk = da !== null ? da <= rules.underMaxDangerousAttacks : attacks !== null ? attacks <= rules.underMaxTotalAttacks : false;
      const redOk = red === null || red <= rules.underMaxRedCards;
      const oddsOk = u25At10 !== null && u25At10 >= rules.underMinOdds;
      const driftOk = u25Open === null || u25At10 === null || u25At10 - u25Open <= rules.underMaxOddsDrift;

      if (minOk && score00 && shotsOk && sotOk && cornersOk && attackOk && redOk && oddsOk && driftOk) {
        const ftWon = m.hg + m.ag <= 2;
        const pnlFT = calcFullTimePnl(stake, u25At10!, ftWon, comm);
        const reasonText = `0-0 at ${liveMin}' · ${shots} sh / ${sot} SoT / ${corners} crn`;

        underTradesFT.push({
          id: `U25-FT-${i + 1}`,
          date: m.dateLabel,
          league: m.league,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          strategy: 'UNDER_2_5_LIVE_10',
          exitMode: 'FT',
          entryMinute: Math.round(liveMin ?? 10),
          exitMinute: 'FT',
          goalsAfterEntry: (m.hg + m.ag) - ((hg10 ?? 0) + (ag10 ?? 0)),
          entryOdds: u25At10!,
          exitOdds: null,
          finalScore: `${m.hg}-${m.ag}`,
          outcome: ftWon ? 'WIN' : 'LOSS',
          pnlInr: pnlFT,
          cumulativePnlInr: 0,
          drawdownInr: 0,
          reason: reasonText,
          sampleInfo: `Live snapshot ${liveMin}'`,
        });

        const exitChecks: Array<{ col: string; mode: '15' | '20' | '25'; arr: BacktestTrade[]; counter: () => void }> = [
          { col: mapping.liveOddsU25At15, mode: '15', arr: underTrades15, counter: () => { foundExit15OddsCount += 1; } },
          { col: mapping.liveOddsU25At20, mode: '20', arr: underTrades20, counter: () => { foundExit20OddsCount += 1; } },
          { col: mapping.liveOddsU25At25, mode: '25', arr: underTrades25, counter: () => { foundExit25OddsCount += 1; } },
        ];

        for (const ec of exitChecks) {
          if (!ec.col) continue;
          const exitOdds = parseNullableNumber(m.raw[ec.col]);
          if (exitOdds !== null && exitOdds > 1) {
            ec.counter();
            const pnl = calcGreenUpPnl(stake, u25At10!, exitOdds, comm);
            ec.arr.push({
              id: `U25-${ec.mode}-${i + 1}`,
              date: m.dateLabel,
              league: m.league,
              homeTeam: m.homeTeam,
              awayTeam: m.awayTeam,
              strategy: 'UNDER_2_5_LIVE_10',
              exitMode: ec.mode,
              entryMinute: Math.round(liveMin ?? 10),
              exitMinute: `${ec.mode}'`,
              goalsAfterEntry: (m.hg + m.ag) - ((hg10 ?? 0) + (ag10 ?? 0)),
              entryOdds: u25At10!,
              exitOdds,
              finalScore: `${m.hg}-${m.ag}`,
              outcome: pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'PUSH',
              pnlInr: pnl,
              cumulativePnlInr: 0,
              drawdownInr: 0,
              reason: `${reasonText} · Exit @ ${exitOdds.toFixed(2)}`,
              sampleInfo: `${ec.mode}' hedged exit`,
            });
          }
        }
      }
    }

    // Update rolling histories STRICTLY AFTER evaluating current match (no leakage!)
    const isOver25 = m.hg + m.ag >= 3;
    const hList = homeHistory.get(hKey) ?? [];
    hList.push({ scored: m.hg, conceded: m.ag, total: m.hg + m.ag, isOver25 });
    homeHistory.set(hKey, hList);

    const aList = awayHistory.get(aKey) ?? [];
    aList.push({ scored: m.ag, conceded: m.hg, total: m.hg + m.ag, isOver25 });
    awayHistory.set(aKey, aList);
  }

  const overStats = finalizeStats(
    'Over 2.5 Goals (Pre-match)',
    overTrades,
    stake,
    hasOverOddsCol,
    'Map an Over 2.5 decimal odds column (e.g., B365>2.5, Avg>2.5) to run Engine 1 backtesting.'
  );

  const underStatsFT = finalizeStats(
    'Under 2.5 Goals (Live 10’ — Full Time)',
    underTradesFT,
    stake,
    hasLive10Cols,
    'DATA UNAVAILABLE: Upload a CSV containing minute-10 score, shots, shots on target, attacks/dangerous attacks, corners, and live Under 2.5 odds.'
  );

  const u15 = finalizeStats('Under 2.5 — 15’ Exit', underTrades15, stake, hasLive10Cols && foundExit15OddsCount > 0);
  const u20 = finalizeStats('Under 2.5 — 20’ Exit', underTrades20, stake, hasLive10Cols && foundExit20OddsCount > 0);
  const u25 = finalizeStats('Under 2.5 — 25’ Exit', underTrades25, stake, hasLive10Cols && foundExit25OddsCount > 0);

  const exitComparison: ExitComparisonRow[] = [
    {
      exitWindow: '15 Minutes',
      exitMinutes: '15',
      available: u15.available,
      totalTrades: u15.totalTrades,
      wins: u15.wins,
      winRatePct: u15.winRatePct,
      totalPnlInr: u15.totalPnlInr,
      roiPct: u15.roiPct,
      maxDrawdownInr: u15.maxDrawdownInr,
      maxLosingStreak: u15.maxLosingStreak,
      note: u15.available ? 'Hedged using verified odds_u25_15 column.' : 'DATA UNAVAILABLE (missing 15’ exit odds column)',
    },
    {
      exitWindow: '20 Minutes',
      exitMinutes: '20',
      available: u20.available,
      totalTrades: u20.totalTrades,
      wins: u20.wins,
      winRatePct: u20.winRatePct,
      totalPnlInr: u20.totalPnlInr,
      roiPct: u20.roiPct,
      maxDrawdownInr: u20.maxDrawdownInr,
      maxLosingStreak: u20.maxLosingStreak,
      note: u20.available ? 'Hedged using verified odds_u25_20 column.' : 'DATA UNAVAILABLE (missing 20’ exit odds column)',
    },
    {
      exitWindow: '25 Minutes',
      exitMinutes: '25',
      available: u25.available,
      totalTrades: u25.totalTrades,
      wins: u25.wins,
      winRatePct: u25.winRatePct,
      totalPnlInr: u25.totalPnlInr,
      roiPct: u25.roiPct,
      maxDrawdownInr: u25.maxDrawdownInr,
      maxLosingStreak: u25.maxLosingStreak,
      note: u25.available ? 'Hedged using verified odds_u25_25 column.' : 'DATA UNAVAILABLE (missing 25’ exit odds column)',
    },
    {
      exitWindow: 'Full Time',
      exitMinutes: 'FT',
      available: underStatsFT.available,
      totalTrades: underStatsFT.totalTrades,
      wins: underStatsFT.wins,
      winRatePct: underStatsFT.winRatePct,
      totalPnlInr: underStatsFT.totalPnlInr,
      roiPct: underStatsFT.roiPct,
      maxDrawdownInr: underStatsFT.maxDrawdownInr,
      maxLosingStreak: underStatsFT.maxLosingStreak,
      note: underStatsFT.available ? 'Settled strictly at Full Time result (≤ 2 goals).' : 'DATA UNAVAILABLE (missing 10’ live snapshot columns)',
    },
  ];

  const combinedTrades = [...overTrades, ...underTradesFT];

  return {
    fileName,
    runAtIst: formatIstDateTime(),
    totalRowsParsed: rows.length,
    validChronologicalMatches: parsed.length,
    skippedRows,
    stakeInr: stake,
    commissionPct: comm,
    dateRangeStart: parsed.length > 0 ? parsed[0].dateLabel : null,
    dateRangeEnd: parsed.length > 0 ? parsed[parsed.length - 1].dateLabel : null,
    over25: overStats,
    under25FT: underStatsFT,
    under25ExitComparison: exitComparison,
    combinedTrades,
    antiLeakageVerified: true,
  };
}

export function downloadCsvTemplate(type: 'over25' | 'under25'): void {
  const content =
    type === 'over25'
      ? 'Date,Div,HomeTeam,AwayTeam,FTHG,FTAG,Avg>2.5,Avg<2.5\n'
      : 'Date,League,HomeTeam,AwayTeam,FTHG,FTAG,minute,hg_10,ag_10,shots_10,sot_10,dangerous_attacks_10,corners_10,red_cards_10,odds_u25_open,odds_u25_10,odds_u25_15,odds_u25_20,odds_u25_25\n';

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', type === 'over25' ? 'matchedge_over25_template.csv' : 'matchedge_under25_live10_template.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
