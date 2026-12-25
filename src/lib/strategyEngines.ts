import type {
  ConditionCheck,
  ConfidenceLevel,
  EvaluatedMatch,
  MatchRecord,
  PressureLevel,
  SignalStatus,
  StrategyEvaluation,
  StrategyRules,
  TeamVenueStats,
} from '../types/trading';

export const DEFAULT_RULES: StrategyRules = {
  stakeInr: 500,
  commissionPct: 0,

  // Engine 1: Over 2.5 Goals — Pre-match (1.30–1.50, ₹500 stake, one trade/match, no martingale)
  overMinCombinedPct: 60,
  overMinTeamPct: 50,
  overMinHomeAvgScored: 1.5,
  overMinExpectedGoals: 2.8,
  overMinOdds: 1.3,
  overMaxOdds: 1.5,
  overMinSampleMatches: 5,

  // Engine 2: Under 2.5 Goals — Live 10-minute (evaluate at 10'+, exit checks at 15, 20, 25 min)
  underEvalMinMinute: 10,
  underEvalMaxMinute: 13,
  underMaxTotalShots: 2,
  underMaxShotsOnTarget: 1,
  underMaxDangerousAttacks: 12,
  underMaxTotalAttacks: 22,
  underMaxCorners: 1,
  underMaxRedCards: 0,
  underMinOdds: 1.65,
  underMaxOddsDrift: 0.1,
  underExitMinutes: [15, 20, 25],

  soundAlertsEnabled: false,
  browserNotificationsEnabled: false,
};

const LEAGUE_BASELINE_GOALS_PER_TEAM = 1.35;

function calcProfit(stake: number, odds: number | null, commissionPct: number): number | null {
  if (odds === null || !Number.isFinite(odds) || odds <= 1) return null;
  const gross = stake * (odds - 1);
  return Number((gross * (1 - commissionPct / 100)).toFixed(2));
}

function toConfidenceLevel(pct: number | null): ConfidenceLevel {
  if (pct === null) return 'UNAVAILABLE';
  if (pct >= 75) return 'HIGH';
  if (pct >= 52) return 'MEDIUM';
  return 'LOW';
}

function deriveStrengths(stats: TeamVenueStats | null) {
  if (!stats) return { attack: null, defense: null };
  const attack = stats.attackStrength ?? Number((stats.avgGoalsScored / LEAGUE_BASELINE_GOALS_PER_TEAM).toFixed(2));
  const defense = stats.defenseStrength ?? Number((stats.avgGoalsConceded / LEAGUE_BASELINE_GOALS_PER_TEAM).toFixed(2));
  return { attack, defense };
}

export function evaluateOver25Prematch(match: MatchRecord, rules: StrategyRules): StrategyEvaluation {
  const checks: ConditionCheck[] = [];
  const reasons: string[] = [];

  const hs = match.homeStats ?? match.homeLast10 ?? null;
  const as = match.awayStats ?? match.awayLast10 ?? null;
  const hLast10 = match.homeLast10 ?? null;
  const aLast10 = match.awayLast10 ?? null;
  const odds = match.oddsOver25 !== null && Number.isFinite(match.oddsOver25) && match.oddsOver25 > 1 ? match.oddsOver25 : null;
  const oddsAvailable = odds !== null;

  const missingStats: string[] = [];
  if (!hs) missingStats.push('Home team historical stats');
  if (!as) missingStats.push('Away team historical stats');

  if (missingStats.length > 0) {
    checks.push({
      label: 'Home Team Stats (Last 10 / Home)',
      actual: hs ? `${hs.sampleSize} matches (${hs.over25Pct.toFixed(0)}% O2.5)` : 'DATA UNAVAILABLE',
      threshold: `≥ ${rules.overMinSampleMatches} matches`,
      status: hs ? (hs.sampleSize >= rules.overMinSampleMatches ? 'PASS' : 'FAIL') : 'MISSING',
    });
    checks.push({
      label: 'Away Team Stats (Last 10 / Away)',
      actual: as ? `${as.sampleSize} matches (${as.over25Pct.toFixed(0)}% O2.5)` : 'DATA UNAVAILABLE',
      threshold: `≥ ${rules.overMinSampleMatches} matches`,
      status: as ? (as.sampleSize >= rules.overMinSampleMatches ? 'PASS' : 'FAIL') : 'MISSING',
    });
    checks.push({
      label: 'Over 2.5 Decimal Odds',
      actual: oddsAvailable ? odds!.toFixed(2) : 'ODDS UNAVAILABLE',
      threshold: `${rules.overMinOdds.toFixed(2)} – ${rules.overMaxOdds.toFixed(2)}`,
      status: oddsAvailable ? (odds! >= rules.overMinOdds && odds! <= rules.overMaxOdds ? 'PASS' : 'FAIL') : 'MISSING',
    });

    return {
      strategy: 'OVER_2_5_PREMATCH',
      signal: 'DATA UNAVAILABLE',
      strength: null,
      confidencePct: null,
      confidenceLevel: 'UNAVAILABLE',
      odds,
      oddsAvailable,
      reasons: [
        `Missing essential data: ${missingStats.join(', ')}.`,
        oddsAvailable
          ? `Over 2.5 odds (${odds!.toFixed(2)}) are loaded, but historical team data is required before issuing ENTER.`
          : `ODDS UNAVAILABLE — Over 2.5 Pre-match requires verified odds (${rules.overMinOdds.toFixed(2)}–${rules.overMaxOdds.toFixed(2)}) and team stats.`,
      ],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const hRef = hs!;
  const aRef = as!;
  const homeGF = match.homeStats && hLast10 ? match.homeStats.avgGoalsScored * 0.65 + hLast10.avgGoalsScored * 0.35 : hRef.avgGoalsScored;
  const homeGA = match.homeStats && hLast10 ? match.homeStats.avgGoalsConceded * 0.65 + hLast10.avgGoalsConceded * 0.35 : hRef.avgGoalsConceded;
  const awayGF = match.awayStats && aLast10 ? match.awayStats.avgGoalsScored * 0.65 + aLast10.avgGoalsScored * 0.35 : aRef.avgGoalsScored;
  const awayGA = match.awayStats && aLast10 ? match.awayStats.avgGoalsConceded * 0.65 + aLast10.avgGoalsConceded * 0.35 : aRef.avgGoalsConceded;

  const hStr = deriveStrengths(hRef);
  const aStr = deriveStrengths(aRef);

  const expectedGoals = Number(((homeGF + awayGA) / 2 + (awayGF + homeGA) / 2).toFixed(2));
  const combinedOverPct = (hRef.over25Pct + aRef.over25Pct) / 2;

  const sampleOk = hRef.sampleSize >= rules.overMinSampleMatches && aRef.sampleSize >= rules.overMinSampleMatches;
  const combinedPctOk = combinedOverPct >= rules.overMinCombinedPct;
  const teamPctOk = hRef.over25Pct >= rules.overMinTeamPct && aRef.over25Pct >= rules.overMinTeamPct;
  const homeScoredOk = homeGF >= rules.overMinHomeAvgScored;
  const xgOk = expectedGoals >= rules.overMinExpectedGoals;
  const oddsOk = oddsAvailable ? odds! >= rules.overMinOdds && odds! <= rules.overMaxOdds : null;

  checks.push({
    label: 'Sample Size (Venue / Last 10)',
    actual: `H: ${hRef.sampleSize} · A: ${aRef.sampleSize}`,
    threshold: `≥ ${rules.overMinSampleMatches} each`,
    status: sampleOk ? 'PASS' : 'FAIL',
  });
  checks.push({
    label: 'Combined Over 2.5 Frequency',
    actual: `${combinedOverPct.toFixed(1)}%`,
    threshold: `≥ ${rules.overMinCombinedPct}%`,
    status: combinedPctOk ? 'PASS' : 'FAIL',
  });
  checks.push({
    label: 'Team Over 2.5 % (Each)',
    actual: `H: ${hRef.over25Pct.toFixed(0)}% · A: ${aRef.over25Pct.toFixed(0)}%`,
    threshold: `≥ ${rules.overMinTeamPct}% each`,
    status: teamPctOk ? 'PASS' : 'FAIL',
  });
  checks.push({
    label: 'Home Attack (Avg GF)',
    actual: homeGF.toFixed(2),
    threshold: `≥ ${rules.overMinHomeAvgScored.toFixed(2)}`,
    status: homeScoredOk ? 'PASS' : 'FAIL',
  });
  checks.push({
    label: 'Expected Total Goals (xG)',
    actual: expectedGoals.toFixed(2),
    threshold: `≥ ${rules.overMinExpectedGoals.toFixed(2)}`,
    status: xgOk ? 'PASS' : 'FAIL',
  });
  checks.push({
    label: 'Attack / Defense Strength',
    actual: `H ${hStr.attack ?? '—'}/${hStr.defense ?? '—'} · A ${aStr.attack ?? '—'}/${aStr.defense ?? '—'}`,
    threshold: 'Baseline 1.00',
    status: (hStr.attack ?? 0) + (aStr.attack ?? 0) >= 2.0 ? 'PASS' : 'WARN',
  });
  checks.push({
    label: 'Over 2.5 Decimal Odds',
    actual: oddsAvailable ? odds!.toFixed(2) : 'ODDS UNAVAILABLE',
    threshold: `${rules.overMinOdds.toFixed(2)} – ${rules.overMaxOdds.toFixed(2)}`,
    status: oddsAvailable ? (oddsOk ? 'PASS' : 'FAIL') : 'MISSING',
  });

  // Compute transparent strength & confidence score solely from verified evidence
  let statScore = 0;
  if (sampleOk) statScore += 12;
  statScore += combinedPctOk ? 28 : Math.max(0, Math.round((combinedOverPct / rules.overMinCombinedPct) * 20));
  if (teamPctOk) statScore += 16;
  if (homeScoredOk) statScore += 14;
  statScore += xgOk ? 30 : Math.max(0, Math.round((expectedGoals / rules.overMinExpectedGoals) * 18));
  statScore = Math.min(100, Math.max(0, statScore));

  let confidencePct = oddsAvailable
    ? Math.min(95, Math.round(statScore * 0.85 + (oddsOk ? 15 : 0)))
    : Math.min(72, Math.round(statScore * 0.72));

  const failedStatChecks = checks.filter((c) => c.status === 'FAIL' && c.label !== 'Over 2.5 Decimal Odds');
  let signal: SignalStatus = 'AVOID';

  if (failedStatChecks.length === 0) {
    if (!oddsAvailable) {
      // NEVER create an ENTER signal when required odds are missing
      signal = 'WAIT';
      reasons.push(`Strong statistical profile (Combined O2.5 ${combinedOverPct.toFixed(1)}%, xG ${expectedGoals.toFixed(2)}), but ODDS UNAVAILABLE.`);
      reasons.push(`Over 2.5 Pre-match requires verified odds in ${rules.overMinOdds.toFixed(2)}–${rules.overMaxOdds.toFixed(2)} before ENTER (one ₹${rules.stakeInr} trade per match, no martingale).`);
    } else if (oddsOk) {
      signal = 'ENTER';
      reasons.push(`All statistical rules and odds filter passed: ${combinedOverPct.toFixed(1)}% combined O2.5, xG ${expectedGoals.toFixed(2)}, odds ${odds!.toFixed(2)} (${rules.overMinOdds.toFixed(2)}–${rules.overMaxOdds.toFixed(2)}).`);
      reasons.push(`Stake rule: single ₹${rules.stakeInr} flat trade per match. No martingale.`);
    } else {
      signal = 'WAIT';
      confidencePct = Math.min(confidencePct, 60);
      reasons.push(`Stats pass (O2.5 ${combinedOverPct.toFixed(1)}%, xG ${expectedGoals.toFixed(2)}), but odds ${odds!.toFixed(2)} are outside target ${rules.overMinOdds.toFixed(2)}–${rules.overMaxOdds.toFixed(2)}.`);
      reasons.push('Wait for price to enter your configured odds band before entering.');
    }
  } else if (failedStatChecks.length === 1 && sampleOk) {
    signal = 'WAIT';
    const fc = failedStatChecks[0];
    reasons.push(`Borderline setup: ${fc.label} is ${fc.actual} vs threshold ${fc.threshold}.`);
    if (!oddsAvailable) {
      reasons.push('ODDS UNAVAILABLE — strategy requires verified decimal odds before ENTER.');
    }
  } else if (!sampleOk && failedStatChecks.length === 1) {
    signal = 'WAIT';
    confidencePct = Math.min(confidencePct, 48);
    reasons.push(`Insufficient sample size (Home ${hRef.sampleSize}, Away ${aRef.sampleSize}; requires ${rules.overMinSampleMatches} each).`);
  } else {
    signal = 'AVOID';
    for (const fc of failedStatChecks) {
      reasons.push(`Failed ${fc.label}: actual ${fc.actual} (required ${fc.threshold}).`);
    }
    if (!oddsAvailable) {
      reasons.push('ODDS UNAVAILABLE — rejected on verified statistical goal patterns.');
    }
  }

  return {
    strategy: 'OVER_2_5_PREMATCH',
    signal,
    strength: statScore,
    confidencePct,
    confidenceLevel: toConfidenceLevel(confidencePct),
    odds,
    oddsAvailable,
    expectedGoals,
    homeAttackStrength: hStr.attack,
    homeDefenseStrength: hStr.defense,
    awayAttackStrength: aStr.attack,
    awayDefenseStrength: aStr.defense,
    reasons,
    checks,
    potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
  };
}

export function evaluateUnder25Live10(match: MatchRecord, rules: StrategyRules): StrategyEvaluation {
  const checks: ConditionCheck[] = [];
  const reasons: string[] = [];
  const ls = match.liveStats ?? null;
  const minute = match.elapsed;
  const hg = match.homeGoals;
  const ag = match.awayGoals;
  const odds = match.oddsUnder25 !== null && Number.isFinite(match.oddsUnder25) && match.oddsUnder25 > 1 ? match.oddsUnder25 : null;
  const oddsAvailable = odds !== null;
  const openOdds = match.oddsUnder25Open ?? null;
  const oddsDrift = oddsAvailable && openOdds !== null ? Number((odds! - openOdds).toFixed(2)) : null;

  const isFinished = ['FT', 'AET', 'PEN', 'CANC', 'PST', 'ABD'].includes(match.statusShort);
  const isNotStarted = ['NS', 'TBD'].includes(match.statusShort) || minute === null;

  if (isNotStarted || isFinished) {
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: isFinished ? 'AVOID' : 'WAIT',
      strength: null,
      confidencePct: null,
      confidenceLevel: 'UNAVAILABLE',
      odds,
      oddsAvailable,
      pressureLevel: 'UNAVAILABLE',
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount: 0,
      metricsTotalCount: 6,
      reasons: [
        isFinished
          ? 'Match has already ended or been suspended.'
          : `Awaiting kickoff and ${rules.underEvalMinMinute}' post-kickoff evaluation (exits at ${rules.underExitMinutes.join("', ")}').`,
      ],
      checks: [
        {
          label: 'Live Evaluation Window',
          actual: minute !== null ? `${minute}'` : 'Pre-match',
          threshold: `${rules.underEvalMinMinute}' – ${rules.underEvalMaxMinute}'`,
          status: 'MISSING',
        },
      ],
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const scoreKnown = typeof hg === 'number' && typeof ag === 'number';
  const totalGoals = scoreKnown ? hg! + ag! : null;

  if (scoreKnown && totalGoals! > 0) {
    checks.push({
      label: 'Current Score',
      actual: `${hg}-${ag}`,
      threshold: 'Must be 0-0',
      status: 'FAIL',
    });
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'AVOID',
      strength: 5,
      confidencePct: 95,
      confidenceLevel: 'HIGH',
      odds,
      oddsAvailable,
      pressureLevel: 'HIGH',
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount: 1,
      metricsTotalCount: 6,
      reasons: [
        `Score is ${hg}-${ag} at ${minute}'. Strategy strictly requires 0-0 at 10' evaluation.`,
        'Goal scored early — Under 2.5 entry disqualified.',
      ],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const redKnown = ls !== null && ls.redCards !== null && ls.redCards !== undefined;
  if (redKnown && ls!.redCards! > rules.underMaxRedCards) {
    checks.push({
      label: 'Red Cards',
      actual: String(ls!.redCards),
      threshold: `≤ ${rules.underMaxRedCards}`,
      status: 'FAIL',
    });
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'AVOID',
      strength: 10,
      confidencePct: 90,
      confidenceLevel: 'HIGH',
      odds,
      oddsAvailable,
      pressureLevel: 'HIGH',
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount: 2,
      metricsTotalCount: 6,
      reasons: [`${ls!.redCards} red card(s) reported at ${minute}'. Open game risk — avoid Under 2.5.`],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const hasShots = ls !== null && ls.totalShots !== null && ls.totalShots !== undefined;
  const hasSot = ls !== null && ls.shotsOnTarget !== null && ls.shotsOnTarget !== undefined;
  const hasDangAttacks = ls !== null && ls.dangerousAttacks !== null && ls.dangerousAttacks !== undefined;
  const hasTotalAttacks = ls !== null && ls.attacks !== null && ls.attacks !== undefined;
  const hasAttack = hasDangAttacks || hasTotalAttacks;
  const hasCorners = ls !== null && ls.corners !== null && ls.corners !== undefined;

  const coreFlags = [scoreKnown, hasShots, hasSot, hasAttack, hasCorners, oddsAvailable];
  const metricsVerifiedCount = coreFlags.filter(Boolean).length;
  const metricsTotalCount = coreFlags.length;

  const missingStats: string[] = [];
  if (!scoreKnown) missingStats.push('score');
  if (!hasShots) missingStats.push('total shots');
  if (!hasSot) missingStats.push('shots on target');
  if (!hasAttack) missingStats.push('attacks / dangerous attacks');
  if (!hasCorners) missingStats.push('corners');

  const inWindow = minute! >= rules.underEvalMinMinute && minute! <= rules.underEvalMaxMinute;
  const beforeWindow = minute! < rules.underEvalMinMinute;
  const afterWindow = minute! > rules.underEvalMaxMinute;

  checks.push({
    label: 'Evaluation Minute',
    actual: `${minute}'`,
    threshold: `${rules.underEvalMinMinute}' – ${rules.underEvalMaxMinute}'`,
    status: inWindow ? 'PASS' : beforeWindow ? 'WARN' : 'FAIL',
  });
  checks.push({
    label: 'Current Score',
    actual: scoreKnown ? `${hg}-${ag}` : 'DATA UNAVAILABLE',
    threshold: '0-0',
    status: scoreKnown ? 'PASS' : 'MISSING',
  });
  checks.push({
    label: 'Total Shots',
    actual: hasShots ? String(ls!.totalShots) : 'DATA UNAVAILABLE',
    threshold: `≤ ${rules.underMaxTotalShots}`,
    status: hasShots ? (ls!.totalShots! <= rules.underMaxTotalShots ? 'PASS' : 'FAIL') : 'MISSING',
  });
  checks.push({
    label: 'Shots on Target',
    actual: hasSot ? String(ls!.shotsOnTarget) : 'DATA UNAVAILABLE',
    threshold: `≤ ${rules.underMaxShotsOnTarget}`,
    status: hasSot ? (ls!.shotsOnTarget! <= rules.underMaxShotsOnTarget ? 'PASS' : 'FAIL') : 'MISSING',
  });
  checks.push({
    label: hasDangAttacks ? 'Dangerous Attacks' : 'Total Attacks',
    actual: hasDangAttacks
      ? String(ls!.dangerousAttacks)
      : hasTotalAttacks
        ? String(ls!.attacks)
        : 'DATA UNAVAILABLE',
    threshold: hasDangAttacks ? `≤ ${rules.underMaxDangerousAttacks}` : `≤ ${rules.underMaxTotalAttacks}`,
    status: hasDangAttacks
      ? ls!.dangerousAttacks! <= rules.underMaxDangerousAttacks
        ? 'PASS'
        : 'FAIL'
      : hasTotalAttacks
        ? ls!.attacks! <= rules.underMaxTotalAttacks
          ? 'PASS'
          : 'FAIL'
        : 'MISSING',
  });
  checks.push({
    label: 'Corners',
    actual: hasCorners ? String(ls!.corners) : 'DATA UNAVAILABLE',
    threshold: `≤ ${rules.underMaxCorners}`,
    status: hasCorners ? (ls!.corners! <= rules.underMaxCorners ? 'PASS' : 'FAIL') : 'MISSING',
  });
  checks.push({
    label: 'Red Cards',
    actual: redKnown ? String(ls!.redCards) : 'Not reported',
    threshold: `≤ ${rules.underMaxRedCards}`,
    status: redKnown ? 'PASS' : 'MISSING',
  });
  checks.push({
    label: 'Live Under 2.5 Odds',
    actual: oddsAvailable ? odds!.toFixed(2) : 'ODDS UNAVAILABLE',
    threshold: `≥ ${rules.underMinOdds.toFixed(2)}`,
    status: oddsAvailable ? (odds! >= rules.underMinOdds ? 'PASS' : 'FAIL') : 'MISSING',
  });

  if (oddsDrift !== null) {
    checks.push({
      label: 'Odds Movement (vs Open)',
      actual: oddsDrift > 0 ? `+${oddsDrift.toFixed(2)} drift` : oddsDrift.toFixed(2),
      threshold: `≤ +${rules.underMaxOddsDrift.toFixed(2)}`,
      status: oddsDrift <= rules.underMaxOddsDrift ? 'PASS' : 'FAIL',
    });
  }

  let dangerPoints = 0;
  let observed = 0;
  if (hasShots) {
    observed += 1;
    if (ls!.totalShots! > rules.underMaxTotalShots + 2) dangerPoints += 2;
    else if (ls!.totalShots! > rules.underMaxTotalShots) dangerPoints += 1;
  }
  if (hasSot) {
    observed += 1;
    if (ls!.shotsOnTarget! > rules.underMaxShotsOnTarget + 1) dangerPoints += 2;
    else if (ls!.shotsOnTarget! > rules.underMaxShotsOnTarget) dangerPoints += 1;
  }
  if (hasCorners) {
    observed += 1;
    if (ls!.corners! > rules.underMaxCorners + 2) dangerPoints += 2;
    else if (ls!.corners! > rules.underMaxCorners) dangerPoints += 1;
  }
  if (hasDangAttacks) {
    observed += 1;
    if (ls!.dangerousAttacks! > rules.underMaxDangerousAttacks + 6) dangerPoints += 2;
    else if (ls!.dangerousAttacks! > rules.underMaxDangerousAttacks) dangerPoints += 1;
  } else if (hasTotalAttacks) {
    observed += 1;
    if (ls!.attacks! > rules.underMaxTotalAttacks + 10) dangerPoints += 2;
    else if (ls!.attacks! > rules.underMaxTotalAttacks) dangerPoints += 1;
  }
  if (oddsDrift !== null && oddsDrift > rules.underMaxOddsDrift) {
    dangerPoints += 1;
  }

  let pressureLevel: PressureLevel = 'UNAVAILABLE';
  if (observed >= 2) {
    pressureLevel = dangerPoints >= 3 ? 'HIGH' : dangerPoints >= 1 ? 'MODERATE' : 'LOW';
  }

  if (afterWindow) {
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'AVOID',
      strength: 10,
      confidencePct: 80,
      confidenceLevel: 'HIGH',
      odds,
      oddsAvailable,
      pressureLevel,
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount,
      metricsTotalCount,
      reasons: [`Match is past the 10-minute entry window (${minute}' > ${rules.underEvalMaxMinute}'). Do not chase late entries.`],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const failedChecks = checks.filter((c) => c.status === 'FAIL');

  if (pressureLevel === 'HIGH' || failedChecks.length >= 2) {
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'AVOID',
      strength: Math.max(5, 45 - failedChecks.length * 15),
      confidencePct: Math.min(90, 60 + observed * 6),
      confidenceLevel: observed >= 3 ? 'HIGH' : 'MEDIUM',
      odds,
      oddsAvailable,
      pressureLevel: pressureLevel === 'UNAVAILABLE' ? 'HIGH' : pressureLevel,
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount,
      metricsTotalCount,
      reasons: [
        ...failedChecks.map((f) => `Excessive early pressure — ${f.label}: ${f.actual} (limit ${f.threshold}).`),
        'Rejected based on verified live data. Missing fields were never treated as zero.',
      ],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  if (missingStats.length > 0) {
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'DATA UNAVAILABLE',
      strength: null,
      confidencePct: null,
      confidenceLevel: 'UNAVAILABLE',
      odds,
      oddsAvailable,
      pressureLevel,
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount,
      metricsTotalCount,
      reasons: [
        `Missing verified live stats: ${missingStats.join(', ')}. Missing statistics are never assumed to be zero.`,
        !oddsAvailable
          ? "ODDS UNAVAILABLE — Under 2.5 Live 10' requires verified live odds and pressure stats before ENTER."
          : "0-0 at 10' is never an automatic entry without confirmed low attacking pressure.",
      ],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  if (beforeWindow) {
    reasons.push(`Match is at ${minute}' — waiting until ${rules.underEvalMinMinute}' after kickoff for evaluation.`);
    if (failedChecks.length > 0) {
      reasons.push(`Early warning: ${failedChecks.map((f) => `${f.label} already ${f.actual}`).join(', ')}.`);
    }
    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'WAIT',
      strength: 55,
      confidencePct: null,
      confidenceLevel: 'UNAVAILABLE',
      odds,
      oddsAvailable,
      pressureLevel,
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount,
      metricsTotalCount,
      reasons,
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  if (failedChecks.length === 0 && pressureLevel === 'LOW') {
    if (!oddsAvailable) {
      return {
        strategy: 'UNDER_2_5_LIVE_10',
        signal: 'WAIT',
        strength: 76,
        confidencePct: 68,
        confidenceLevel: 'MEDIUM',
        odds: null,
        oddsAvailable: false,
        pressureLevel,
        exitWindows: rules.underExitMinutes,
        oddsMovement: null,
        metricsVerifiedCount,
        metricsTotalCount,
        reasons: [
          `0-0 at ${minute}' with verified low pressure (${ls!.totalShots} shots, ${ls!.shotsOnTarget} SoT, ${ls!.corners} corners).`,
          `ODDS UNAVAILABLE — Under 2.5 Live 10' requires verified live odds ≥ ${rules.underMinOdds.toFixed(2)} before ENTER.`,
          `Exit scenarios to evaluate: ${rules.underExitMinutes.join("', ")}' min.`,
        ],
        checks,
        potentialProfitInr: null,
      };
    }

    return {
      strategy: 'UNDER_2_5_LIVE_10',
      signal: 'ENTER',
      strength: 92,
      confidencePct: redKnown ? 88 : 80,
      confidenceLevel: 'HIGH',
      odds,
      oddsAvailable: true,
      pressureLevel,
      exitWindows: rules.underExitMinutes,
      oddsMovement: oddsDrift,
      metricsVerifiedCount,
      metricsTotalCount,
      reasons: [
        `0-0 at ${minute}' with verified low attacking pressure (${ls!.totalShots} shots, ${ls!.shotsOnTarget} SoT, ${ls!.corners} corners).`,
        `Live Under 2.5 odds ${odds!.toFixed(2)} meet minimum ${rules.underMinOdds.toFixed(2)}.`,
        `Exit evaluation checkpoints: ${rules.underExitMinutes.join("', ")}' min.`,
      ],
      checks,
      potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
    };
  }

  const singleFail = failedChecks[0];
  return {
    strategy: 'UNDER_2_5_LIVE_10',
    signal: 'WAIT',
    strength: 58,
    confidencePct: 54,
    confidenceLevel: 'MEDIUM',
    odds,
    oddsAvailable,
    pressureLevel,
    exitWindows: rules.underExitMinutes,
    oddsMovement: oddsDrift,
    metricsVerifiedCount,
    metricsTotalCount,
    reasons: [
      singleFail
        ? `Borderline pressure at ${minute}': ${singleFail.label} is ${singleFail.actual} (limit ${singleFail.threshold}).`
        : `Moderate attacking pressure detected at ${minute}'.`,
      `Re-evaluate before ${rules.underEvalMaxMinute}' before entering.`,
    ],
    checks,
    potentialProfitInr: calcProfit(rules.stakeInr, odds, rules.commissionPct),
  };
}

const SIGNAL_RANK: Record<SignalStatus, number> = {
  ENTER: 4,
  WAIT: 3,
  AVOID: 2,
  'DATA UNAVAILABLE': 1,
};

export function evaluateMatch(match: MatchRecord, rules: StrategyRules): EvaluatedMatch {
  const over25 = evaluateOver25Prematch(match, rules);
  const under25 = evaluateUnder25Live10(match, rules);

  const isLive = match.elapsed !== null && !['NS', 'TBD', 'FT', 'AET', 'PEN'].includes(match.statusShort);

  let bestStrategy: EvaluatedMatch['bestStrategy'] = isLive ? 'UNDER_2_5_LIVE_10' : 'OVER_2_5_PREMATCH';
  let bestEval = isLive ? under25 : over25;

  const altEval = isLive ? over25 : under25;
  if (SIGNAL_RANK[altEval.signal] > SIGNAL_RANK[bestEval.signal]) {
    bestEval = altEval;
    bestStrategy = altEval.strategy;
  }

  return {
    match,
    over25,
    under25,
    bestStrategy,
    bestSignal: bestEval.signal,
    bestStrength: bestEval.strength ?? -1,
  };
}
