export type SignalStatus = 'ENTER' | 'WAIT' | 'AVOID' | 'DATA UNAVAILABLE';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW' | 'UNAVAILABLE';

export type StrategyType = 'OVER_2_5_PREMATCH' | 'UNDER_2_5_LIVE_10';

export type PressureLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'UNAVAILABLE';

export interface TeamVenueStats {
  venue: 'overall' | 'home' | 'away';
  sampleSize: number;
  avgGoalsScored: number;
  avgGoalsConceded: number;
  avgTotalGoals: number;
  over25Pct: number;
  under25Pct: number;
  recentOver25Count?: number;
  attackStrength?: number;
  defenseStrength?: number;
  recentScores?: string[];
}

export interface LiveMatchStats {
  totalShots: number | null;
  shotsOnTarget: number | null;
  attacks: number | null;
  dangerousAttacks: number | null;
  corners: number | null;
  redCards: number | null;
  yellowCards: number | null;
}

export interface MatchRecord {
  id: string;
  kickoffIso: string | null;
  kickoffTimestamp?: number | null;
  statusShort: string;
  statusLong: string;
  elapsed: number | null;
  leagueId?: number | null;
  league: string;
  country: string;
  homeTeamId?: number | null;
  homeTeam: string;
  awayTeamId?: number | null;
  awayTeam: string;
  homeGoals: number | null;
  awayGoals: number | null;
  oddsOver25: number | null;
  oddsUnder25: number | null;
  oddsUnder25Open?: number | null;
  bookmaker: string | null;
  oddsSource?: string | null;
  homeStats?: TeamVenueStats | null;
  homeLast10?: TeamVenueStats | null;
  awayStats?: TeamVenueStats | null;
  awayLast10?: TeamVenueStats | null;
  liveStats?: LiveMatchStats | null;
  source: string;
  lastUpdatedIst: string;
  isManual?: boolean;
  statsLoaded?: boolean;
}

export interface ConditionCheck {
  label: string;
  actual: string;
  threshold: string;
  status: 'PASS' | 'FAIL' | 'MISSING' | 'WARN';
}

export interface StrategyEvaluation {
  strategy: StrategyType;
  signal: SignalStatus;
  strength: number | null;
  confidencePct: number | null;
  confidenceLevel: ConfidenceLevel;
  odds: number | null;
  oddsAvailable: boolean;
  expectedGoals?: number | null;
  homeAttackStrength?: number | null;
  homeDefenseStrength?: number | null;
  awayAttackStrength?: number | null;
  awayDefenseStrength?: number | null;
  metricsVerifiedCount?: number;
  metricsTotalCount?: number;
  reasons: string[];
  checks: ConditionCheck[];
  pressureLevel?: PressureLevel;
  exitWindows?: number[];
  oddsMovement?: number | null;
  potentialProfitInr?: number | null;
}

export interface EvaluatedMatch {
  match: MatchRecord;
  over25: StrategyEvaluation;
  under25: StrategyEvaluation;
  bestStrategy: StrategyType;
  bestSignal: SignalStatus;
  bestStrength: number;
}

export interface StrategyRules {
  stakeInr: number;
  commissionPct: number;

  // Engine 1: Over 2.5 Pre-match
  overMinCombinedPct: number;
  overMinTeamPct: number;
  overMinHomeAvgScored: number;
  overMinExpectedGoals: number;
  overMinOdds: number;
  overMaxOdds: number;
  overMinSampleMatches: number;

  // Engine 2: Under 2.5 Live 10-minute
  underEvalMinMinute: number;
  underEvalMaxMinute: number;
  underMaxTotalShots: number;
  underMaxShotsOnTarget: number;
  underMaxDangerousAttacks: number;
  underMaxTotalAttacks: number;
  underMaxCorners: number;
  underMaxRedCards: number;
  underMinOdds: number;
  underMaxOddsDrift: number;
  underExitMinutes: number[];

  // Alerts
  soundAlertsEnabled: boolean;
  browserNotificationsEnabled: boolean;
}

export interface CsvColumnMapping {
  date: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  homeGoals: string;
  awayGoals: string;
  oddsOver25: string;
  oddsUnder25: string;
  homeOver25Pct: string;
  awayOver25Pct: string;
  homeAvgGF: string;
  homeAvgGA: string;
  awayAvgGF: string;
  awayAvgGA: string;
  liveMinute: string;
  liveHomeGoals: string;
  liveAwayGoals: string;
  liveTotalShots: string;
  liveShotsOnTarget: string;
  liveDangerousAttacks: string;
  liveTotalAttacks: string;
  liveCorners: string;
  liveRedCards: string;
  liveOddsU25Open: string;
  liveOddsU25At10: string;
  liveOddsU25At15: string;
  liveOddsU25At20: string;
  liveOddsU25At25: string;
}

export interface BacktestTrade {
  id: string;
  date: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
  strategy: StrategyType;
  exitMode: 'FT' | '15' | '20' | '25';
  entryMinute: number;
  exitMinute: string;
  goalsAfterEntry: number;
  entryOdds: number;
  exitOdds: number | null;
  finalScore: string;
  outcome: 'WIN' | 'LOSS' | 'PUSH';
  pnlInr: number;
  cumulativePnlInr: number;
  drawdownInr: number;
  reason: string;
  sampleInfo: string;
}

export interface StrategyBacktestStats {
  label: string;
  available: boolean;
  unavailableReason?: string;
  totalTrades: number;
  wins: number;
  losses: number;
  winRatePct: number;
  totalStakeInr: number;
  totalPnlInr: number;
  roiPct: number;
  maxDrawdownInr: number;
  maxDrawdownPct: number;
  maxLosingStreak: number;
  avgOdds: number;
  trades: BacktestTrade[];
  equityCurve: Array<{ index: number; date: string; equity: number; drawdown: number }>;
}

export interface ExitComparisonRow {
  exitWindow: string;
  exitMinutes: '15' | '20' | '25' | 'FT';
  available: boolean;
  totalTrades: number;
  wins: number;
  winRatePct: number;
  totalPnlInr: number;
  roiPct: number;
  maxDrawdownInr: number;
  maxLosingStreak: number;
  note: string;
}

export interface BacktestResult {
  fileName: string;
  runAtIst: string;
  totalRowsParsed: number;
  validChronologicalMatches: number;
  skippedRows: number;
  stakeInr: number;
  commissionPct: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  over25: StrategyBacktestStats;
  under25FT: StrategyBacktestStats;
  under25ExitComparison: ExitComparisonRow[];
  combinedTrades: BacktestTrade[];
  antiLeakageVerified: boolean;
}

export interface ProviderStatusSummary {
  ok: boolean;
  errorType?: string;
  httpStatus?: number;
  message?: string;
  checkedAtIst: string;
}

export interface ApiHealthStatus {
  ok: boolean;
  apiFootballConfigured: boolean;
  apiFootballHostValid?: boolean;
  host: string;
  provider: string;
  quotaRemaining: number | null;
  quotaLimit: number | null;
  lastFootballStatus?: ProviderStatusSummary | null;
  oddsApiConfigured?: boolean;
  oddsApiHostValid?: boolean;
  oddsHost?: string;
  oddsQuotaRemaining?: number | null;
  oddsQuotaUsed?: number | null;
  lastOddsStatus?: ProviderStatusSummary | null;
  serverTimeIst: string;
}

export interface DataErrorInfo {
  errorType: string | null;
  httpStatus: number | null;
  message: string | null;
  hint: string | null;
}

export type ActiveTab = 'matches' | 'live' | 'backtest' | 'rules';
