import { useMemo, useState } from 'react';
import { Search, Plus, ChevronRight, Database, RefreshCw } from 'lucide-react';
import type { DataErrorInfo, EvaluatedMatch, SignalStatus, StrategyRules, StrategyType } from '../types/trading';
import { formatInr, formatIstShortDate, formatIstTime, formatOdds, getTodayIstYmd, getTomorrowIstYmd } from '../lib/format';
import { SignalLabel, signalRowAccent } from '../components/SignalLabel';

type DateBucket = 'today' | 'tomorrow' | 'live';

interface MatchesViewProps {
  dateBucket: DateBucket;
  onDateBucketChange: (bucket: DateBucket) => void;
  evaluatedMatches: EvaluatedMatch[];
  loading: boolean;
  connected: boolean;
  oddsConnected: boolean;
  oddsStatusLabel: string;
  errorInfo: DataErrorInfo | null;
  lastUpdatedIst: string | null;
  autoRefreshActive: boolean;
  sourceLabel: string;
  rules: StrategyRules;
  onSelectMatch: (m: EvaluatedMatch) => void;
  onRefresh: () => void;
  onOpenManualEvaluator: (mode?: StrategyType) => void;
  onGoToRules: () => void;
}

export function MatchesView({
  dateBucket,
  onDateBucketChange,
  evaluatedMatches,
  loading,
  connected,
  oddsConnected,
  oddsStatusLabel,
  errorInfo,
  lastUpdatedIst,
  autoRefreshActive,
  sourceLabel,
  rules,
  onSelectMatch,
  onRefresh,
  onOpenManualEvaluator,
  onGoToRules,
}: MatchesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [leagueFilter, setLeagueFilter] = useState<string>('ALL');
  const [strategyFilter, setStrategyFilter] = useState<'ALL' | StrategyType>('ALL');
  const [signalFilter, setSignalFilter] = useState<'ALL' | SignalStatus>('ALL');
  const [sortBy, setSortBy] = useState<'strength' | 'kickoff' | 'odds'>('strength');

  const todayLabel = formatIstShortDate(getTodayIstYmd());
  const tomorrowLabel = formatIstShortDate(getTomorrowIstYmd());

  const leagueOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of evaluatedMatches) {
      if (item.match.league) set.add(item.match.league);
    }
    return Array.from(set).sort((a, b) => {
      const aIsl = /indian super league|isl/i.test(a) ? 0 : 1;
      const bIsl = /indian super league|isl/i.test(b) ? 0 : 1;
      if (aIsl !== bIsl) return aIsl - bIsl;
      return a.localeCompare(b);
    });
  }, [evaluatedMatches]);

  const counts = useMemo(() => {
    let enter = 0;
    let wait = 0;
    let avoid = 0;
    for (const item of evaluatedMatches) {
      const sig =
        strategyFilter === 'OVER_2_5_PREMATCH'
          ? item.over25.signal
          : strategyFilter === 'UNDER_2_5_LIVE_10'
            ? item.under25.signal
            : item.bestSignal;
      if (sig === 'ENTER') enter += 1;
      else if (sig === 'WAIT') wait += 1;
      else if (sig === 'AVOID') avoid += 1;
    }
    return { total: evaluatedMatches.length, enter, wait, avoid };
  }, [evaluatedMatches, strategyFilter]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = evaluatedMatches.filter((item) => {
      if (leagueFilter !== 'ALL' && item.match.league !== leagueFilter) return false;
      if (q) {
        const hay = `${item.match.league} ${item.match.country} ${item.match.homeTeam} ${item.match.awayTeam}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const relevantSignal =
        strategyFilter === 'OVER_2_5_PREMATCH'
          ? item.over25.signal
          : strategyFilter === 'UNDER_2_5_LIVE_10'
            ? item.under25.signal
            : item.bestSignal;
      if (signalFilter !== 'ALL' && relevantSignal !== signalFilter) return false;
      return true;
    });

    const rank: Record<SignalStatus, number> = {
      ENTER: 4,
      WAIT: 3,
      AVOID: 2,
      'DATA UNAVAILABLE': 1,
    };

    return [...list].sort((a, b) => {
      if (sortBy === 'kickoff') {
        const ta = a.match.kickoffIso ? new Date(a.match.kickoffIso).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.match.kickoffIso ? new Date(b.match.kickoffIso).getTime() : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      }
      if (sortBy === 'odds') {
        const oa =
          (strategyFilter === 'OVER_2_5_PREMATCH'
            ? a.over25.odds
            : strategyFilter === 'UNDER_2_5_LIVE_10'
              ? a.under25.odds
              : a.bestStrategy === 'OVER_2_5_PREMATCH'
                ? a.over25.odds
                : a.under25.odds) ?? Number.MAX_SAFE_INTEGER;
        const ob =
          (strategyFilter === 'OVER_2_5_PREMATCH'
            ? b.over25.odds
            : strategyFilter === 'UNDER_2_5_LIVE_10'
              ? b.under25.odds
              : b.bestStrategy === 'OVER_2_5_PREMATCH'
                ? b.over25.odds
                : b.under25.odds) ?? Number.MAX_SAFE_INTEGER;
        return oa - ob;
      }
      const sa = strategyFilter === 'OVER_2_5_PREMATCH' ? a.over25.signal : strategyFilter === 'UNDER_2_5_LIVE_10' ? a.under25.signal : a.bestSignal;
      const sb = strategyFilter === 'OVER_2_5_PREMATCH' ? b.over25.signal : strategyFilter === 'UNDER_2_5_LIVE_10' ? b.under25.signal : b.bestSignal;
      if (rank[sb] !== rank[sa]) return rank[sb] - rank[sa];
      const sta = (strategyFilter === 'OVER_2_5_PREMATCH' ? a.over25.strength : strategyFilter === 'UNDER_2_5_LIVE_10' ? a.under25.strength : a.bestStrength) ?? -1;
      const stb = (strategyFilter === 'OVER_2_5_PREMATCH' ? b.over25.strength : strategyFilter === 'UNDER_2_5_LIVE_10' ? b.under25.strength : b.bestStrength) ?? -1;
      return stb - sta;
    });
  }, [evaluatedMatches, searchQuery, leagueFilter, strategyFilter, signalFilter, sortBy]);

  const fixturesStatusText = connected
    ? 'Connected'
    : errorInfo?.errorType === 'RATE_LIMIT_429'
      ? 'HTTP 429 Limit'
      : errorInfo?.httpStatus
        ? `Error ${errorInfo.httpStatus}`
        : 'Unavailable';

  return (
    <div className="space-y-6">
      {/* Page Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EDF5] text-balance">Football Match Finder</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8A9BB0]">
            <span>Over 2.5 Odds: {rules.overMinOdds.toFixed(2)}–{rules.overMaxOdds.toFixed(2)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Flat Stake: {formatInr(rules.stakeInr)}</span>
            <span aria-hidden="true">·</span>
            <span>One trade/match · No martingale</span>
            <span aria-hidden="true">·</span>
            <span>IST (Asia/Kolkata)</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenManualEvaluator(dateBucket === 'live' ? 'UNDER_2_5_LIVE_10' : 'OVER_2_5_PREMATCH')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" />
          Evaluate Match
        </button>
      </div>

      {/* 7 Requested Dashboard Cards */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#222D3C] bg-[#111720] rounded-xl divide-x divide-y lg:divide-y-0 divide-[#222D3C]">
          {[
            { label: 'Matches Loaded', value: String(counts.total), color: 'text-[#E6EDF5]' },
            { label: 'ENTER Signals', value: String(counts.enter), color: 'text-[#4ADE80]' },
            { label: 'WAIT Watchlist', value: String(counts.wait), color: 'text-[#FBBF24]' },
            { label: 'AVOID Filtered', value: String(counts.avoid), color: 'text-[#F87171]' },
          ].map((kpi) => (
            <div key={kpi.label} className="px-4 py-3.5 sm:px-5 sm:py-4">
              <p className="text-xs text-[#708299]">{kpi.label}</p>
              <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${kpi.color}`}>{kpi.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 border border-[#222D3C] bg-[#111720] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#222D3C]">
          <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#708299]">Fixtures Connection</span>
            <span className={`font-mono font-semibold ${connected ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
              {fixturesStatusText}
            </span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#708299]">Odds Connection</span>
            <span className={`font-mono font-semibold ${oddsConnected ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
              {oddsConnected ? 'Connected' : oddsStatusLabel || 'ODDS UNAVAILABLE'}
            </span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#708299]">Last Updated</span>
            <span className="font-mono text-[#E6EDF5] tabular-nums truncate">
              {lastUpdatedIst ?? 'Pending'}{autoRefreshActive ? ' · 60s auto' : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Odds Unavailable Strategy Note */}
      {!oddsConnected && (
        <div className="px-4 py-3 bg-[#111720] border border-[#222D3C] rounded-xl text-xs text-[#A2B1C4] flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="font-mono text-[#FBBF24]">ODDS UNAVAILABLE:</strong> Strategies requiring verified decimal odds before issuing <span className="font-mono text-[#4ADE80]">ENTER</span>: Over 2.5 Pre-match ({rules.overMinOdds.toFixed(2)}–{rules.overMaxOdds.toFixed(2)}) and Under 2.5 Live 10'. Statistical analysis continues without inventing odds.
          </span>
        </div>
      )}

      {/* Date Tabs & Filters Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-[#111720] border border-[#222D3C] rounded-lg w-fit max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={() => onDateBucketChange('today')}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dateBucket === 'today' ? 'bg-[#1D2735] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Today · {todayLabel}
            </button>
            <button
              type="button"
              onClick={() => onDateBucketChange('tomorrow')}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dateBucket === 'tomorrow' ? 'bg-[#1D2735] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Tomorrow · {tomorrowLabel}
            </button>
            <button
              type="button"
              onClick={() => onDateBucketChange('live')}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dateBucket === 'live' ? 'bg-[#1D2735] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Live Now
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px] md:w-56">
              <Search className="w-4 h-4 text-[#708299] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search league or team..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#111720] border border-[#222D3C] rounded-lg text-[#E6EDF5] placeholder:text-[#55657A] focus:outline-none focus:border-[#4ADE80] min-h-[38px]"
              />
            </div>
            {leagueOptions.length > 0 && (
              <select
                value={leagueFilter}
                onChange={(e) => setLeagueFilter(e.target.value)}
                aria-label="Filter by league"
                className="px-3 py-2 text-xs bg-[#111720] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80] min-h-[38px] max-w-[180px] cursor-pointer"
              >
                <option value="ALL">All Leagues ({leagueOptions.length})</option>
                {leagueOptions.map((lg) => (
                  <option key={lg} value={lg}>
                    {lg}
                  </option>
                ))}
              </select>
            )}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'strength' | 'kickoff' | 'odds')}
              aria-label="Sort matches"
              className="px-3 py-2 text-xs bg-[#111720] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80] min-h-[38px] cursor-pointer"
            >
              <option value="strength">Sort: Strength</option>
              <option value="kickoff">Sort: Kickoff IST</option>
              <option value="odds">Sort: Odds</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'ALL', label: 'All Strategies' },
              { id: 'OVER_2_5_PREMATCH', label: 'Over 2.5 Pre-match' },
              { id: 'UNDER_2_5_LIVE_10', label: "Under 2.5 Live 10'" },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStrategyFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  strategyFilter === tab.id
                    ? 'bg-[#1D2735] border-[#2E3C4F] text-[#E6EDF5]'
                    : 'bg-transparent border-transparent text-[#8A9BB0] hover:text-[#E6EDF5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'ENTER', 'WAIT', 'AVOID', 'DATA UNAVAILABLE'] as const).map((sig) => (
              <button
                key={sig}
                type="button"
                onClick={() => setSignalFilter(sig)}
                className={`px-2.5 py-1.5 text-[11px] font-mono font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  signalFilter === sig
                    ? sig === 'ENTER'
                      ? 'border-[#16A34A]/60 bg-[#16A34A]/15 text-[#4ADE80]'
                      : sig === 'WAIT'
                        ? 'border-[#D97706]/60 bg-[#D97706]/15 text-[#FBBF24]'
                        : sig === 'AVOID'
                          ? 'border-[#DC2626]/60 bg-[#DC2626]/15 text-[#F87171]'
                          : 'border-[#2E3C4F] bg-[#1D2735] text-[#E6EDF5]'
                    : 'border-transparent text-[#708299] hover:text-[#E6EDF5]'
                }`}
              >
                {sig}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Explicit Diagnostic Error Card */}
      {!connected && !loading && (
        <div className="p-4 sm:p-5 bg-[#111720] border border-[#222D3C] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-semibold text-[#F87171]">
              <Database className="w-4 h-4 shrink-0" />
              <span>
                FIXTURES UNAVAILABLE
                {errorInfo?.errorType ? ` · ${errorInfo.errorType}` : ''}
                {errorInfo?.httpStatus && errorInfo.errorType !== 'CONFIG_MISSING' ? ` (HTTP ${errorInfo.httpStatus})` : ''}
              </span>
            </div>
            <p className="text-sm text-[#E6EDF5] max-w-2xl leading-relaxed">
              {errorInfo?.message || 'API-Football fixtures connection unavailable.'}
            </p>
            {errorInfo?.hint && (
              <p className="text-xs text-[#8A9BB0] max-w-2xl leading-relaxed">
                {errorInfo.hint}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoToRules}
              className="px-3.5 py-2 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Diagnose API
            </button>
            <button
              type="button"
              onClick={() => onOpenManualEvaluator(dateBucket === 'live' ? 'UNDER_2_5_LIVE_10' : 'OVER_2_5_PREMATCH')}
              className="px-3.5 py-2 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Evaluate Real Match
            </button>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {loading ? (
        <div className="border border-[#222D3C] bg-[#111720] rounded-xl divide-y divide-[#222D3C]">
          {[1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2 flex-1">
                <div className="h-3 w-40 bg-[#1D2735] rounded" />
                <div className="h-4 w-64 bg-[#1D2735] rounded" />
              </div>
              <div className="h-4 w-20 bg-[#1D2735] rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-14 px-6 border border-[#222D3C] bg-[#111720] rounded-xl text-center">
          <p className="text-sm font-medium text-[#E6EDF5]">
            {evaluatedMatches.length === 0
              ? 'No verified matches loaded right now'
              : 'No matches match your current filters'}
          </p>
          <p className="mt-1.5 text-xs text-[#708299] max-w-md mx-auto">
            {evaluatedMatches.length === 0
              ? 'Wait for daily API-Football quota reset (or upgrade plan), refresh, or evaluate a real match manually.'
              : 'Clear your search query or adjust league/signal filters.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => onOpenManualEvaluator(dateBucket === 'live' ? 'UNDER_2_5_LIVE_10' : 'OVER_2_5_PREMATCH')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Evaluate Match Manually
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table showing ALL required AI Signal System fields */}
          <div className="hidden md:block border border-[#222D3C] bg-[#111720] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222D3C] bg-[#0E141C] text-[11px] font-medium text-[#708299]">
                    <th className="py-3 pl-5 pr-3">IST / Min / Score</th>
                    <th className="py-3 px-3">Match, League & Reason</th>
                    <th className="py-3 px-3">Strategy</th>
                    <th className="py-3 px-3 text-right">Odds</th>
                    <th className="py-3 px-3 text-right">Conf.</th>
                    <th className="py-3 px-3">Signal</th>
                    <th className="py-3 pl-3 pr-5 text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222D3C]">
                  {filtered.map((item) => {
                    const { match } = item;
                    const isLive = match.elapsed !== null && !['NS', 'TBD', 'FT', 'AET', 'PEN'].includes(match.statusShort);
                    const focusEval =
                      strategyFilter === 'OVER_2_5_PREMATCH'
                        ? item.over25
                        : strategyFilter === 'UNDER_2_5_LIVE_10'
                          ? item.under25
                          : item.bestStrategy === 'OVER_2_5_PREMATCH'
                            ? item.over25
                            : item.under25;
                    const dataStatus = focusEval.oddsAvailable
                      ? focusEval.signal === 'DATA UNAVAILABLE'
                        ? 'Stats missing'
                        : 'Verified'
                      : focusEval.signal === 'DATA UNAVAILABLE'
                        ? 'Data unavailable'
                        : 'Odds unavailable';

                    return (
                      <tr
                        key={match.id}
                        onClick={() => onSelectMatch(item)}
                        className={`transition-colors cursor-pointer ${signalRowAccent(focusEval.signal)}`}
                      >
                        <td className="py-3.5 pl-5 pr-3 whitespace-nowrap align-top">
                          <div className="font-mono text-xs text-[#E6EDF5] tabular-nums">
                            {formatIstTime(match.kickoffIso)}
                          </div>
                          <div className="text-[11px] text-[#8A9BB0] mt-0.5 font-mono tabular-nums">
                            {isLive ? `${match.elapsed}'` : match.statusShort}
                            {match.homeGoals !== null && match.awayGoals !== null ? ` · ${match.homeGoals}-${match.awayGoals}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 align-top max-w-[380px]">
                          <div className="text-sm font-medium text-[#E6EDF5]">
                            {match.homeTeam} <span className="text-[#708299] font-normal">vs</span> {match.awayTeam}
                          </div>
                          <div className="text-[11px] text-[#708299] mt-0.5 truncate">
                            {match.league}{match.country ? ` · ${match.country}` : ''}
                          </div>
                          {focusEval.reasons[0] && (
                            <div className="text-[11px] text-[#A2B1C4] mt-1 line-clamp-1">
                              {focusEval.reasons[0]}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs text-[#A2B1C4] whitespace-nowrap align-top">
                          {focusEval.strategy === 'OVER_2_5_PREMATCH' ? 'Over 2.5 Pre' : "Under 2.5 Live 10'"}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap align-top">
                          {focusEval.oddsAvailable ? (
                            <span className="text-[#E6EDF5]">{formatOdds(focusEval.odds)}</span>
                          ) : (
                            <span className="text-[#FBBF24] text-[10px]">ODDS UNAVAILABLE</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono text-xs text-[#A2B1C4] tabular-nums whitespace-nowrap align-top">
                          {focusEval.confidencePct !== null ? `${focusEval.confidencePct}%` : 'N/A'}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap align-top">
                          <SignalLabel signal={focusEval.signal} compact />
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center gap-1.5 text-[11px] text-[#708299]">
                            <span>{dataStatus}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((item) => {
              const { match } = item;
              const isLive = match.elapsed !== null && !['NS', 'TBD', 'FT', 'AET', 'PEN'].includes(match.statusShort);
              const focusEval =
                strategyFilter === 'OVER_2_5_PREMATCH'
                  ? item.over25
                  : strategyFilter === 'UNDER_2_5_LIVE_10'
                    ? item.under25
                    : item.bestStrategy === 'OVER_2_5_PREMATCH'
                      ? item.over25
                      : item.under25;
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => onSelectMatch(item)}
                  className="w-full text-left p-4 bg-[#111720] border border-[#222D3C] rounded-xl active:bg-[#1D2735] transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#708299]">
                    <span className="truncate">{match.league}</span>
                    <span className="font-mono tabular-nums whitespace-nowrap">
                      {isLive ? `${match.elapsed}' · ${match.homeGoals ?? '-'}-${match.awayGoals ?? '-'}` : formatIstTime(match.kickoffIso)}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#E6EDF5]">
                    {match.homeTeam} vs {match.awayTeam}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#222D3C] text-xs">
                    <SignalLabel signal={focusEval.signal} compact />
                    <span className="font-mono text-[11px] text-[#A2B1C4] tabular-nums">
                      {focusEval.oddsAvailable ? `Odds ${formatOdds(focusEval.odds)}` : 'ODDS UNAVAILABLE'}
                      {focusEval.confidencePct !== null ? ` · ${focusEval.confidencePct}%` : ''}
                    </span>
                  </div>
                  {focusEval.reasons[0] && (
                    <p className="text-[11px] text-[#8A9BB0] line-clamp-2 leading-relaxed">{focusEval.reasons[0]}</p>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      <p className="text-xs text-[#708299] leading-relaxed">
        Source: {sourceLabel}. Analysis and signals only — never places automatic bets, never uses mock data as live data, and never invents missing odds or confidence scores.
      </p>
    </div>
  );
}
