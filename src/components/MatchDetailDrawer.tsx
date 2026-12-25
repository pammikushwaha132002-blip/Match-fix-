import { useEffect, useState } from 'react';
import { X, RefreshCw, Check, AlertTriangle, MinusCircle, Trash2 } from 'lucide-react';
import type { ConditionCheck, EvaluatedMatch, StrategyRules, StrategyType, TeamVenueStats } from '../types/trading';
import { formatInr, formatIstTime, formatOdds, formatPct } from '../lib/format';
import { ConfidenceText, PressureText, SignalLabel } from './SignalLabel';

interface MatchDetailDrawerProps {
  evaluated: EvaluatedMatch | null;
  rules: StrategyRules;
  loadingDetails: boolean;
  onClose: () => void;
  onFetchAnalysis?: (fixtureId: string) => void;
  onDeleteManual?: (fixtureId: string) => void;
}

function CheckIcon({ status }: { status: ConditionCheck['status'] }) {
  if (status === 'PASS') return <Check className="w-4 h-4 text-[#4ADE80] shrink-0" aria-label="Pass" />;
  if (status === 'FAIL') return <X className="w-4 h-4 text-[#F87171] shrink-0" aria-label="Fail" />;
  if (status === 'WARN') return <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" aria-label="Warning" />;
  return <MinusCircle className="w-4 h-4 text-[#708299] shrink-0" aria-label="Missing" />;
}

function StatsBlock({ title, stats }: { title: string; stats?: TeamVenueStats | null }) {
  return (
    <div className="p-3.5 bg-[#0E141C] border border-[#222D3C] rounded-xl">
      <p className="text-xs font-medium text-[#E6EDF5] truncate">{title}</p>
      {stats ? (
        <dl className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex justify-between">
            <dt className="text-[#708299]">Sample</dt>
            <dd className="font-mono text-[#E6EDF5] tabular-nums">{stats.sampleSize} matches</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#708299]">Avg GF / GA</dt>
            <dd className="font-mono text-[#E6EDF5] tabular-nums">
              {stats.avgGoalsScored.toFixed(2)} / {stats.avgGoalsConceded.toFixed(2)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#708299]">Over 2.5 %</dt>
            <dd className="font-mono font-semibold text-[#E6EDF5] tabular-nums">{formatPct(stats.over25Pct, 0)}</dd>
          </div>
          {(stats.attackStrength !== undefined || stats.defenseStrength !== undefined) && (
            <div className="flex justify-between">
              <dt className="text-[#708299]">Att / Def Idx</dt>
              <dd className="font-mono text-[#A2B1C4] tabular-nums">
                {stats.attackStrength?.toFixed(2) ?? '—'} / {stats.defenseStrength?.toFixed(2) ?? '—'}
              </dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="mt-2.5 font-mono text-xs text-[#708299]">DATA UNAVAILABLE</p>
      )}
    </div>
  );
}

export function MatchDetailDrawer({
  evaluated,
  rules,
  loadingDetails,
  onClose,
  onFetchAnalysis,
  onDeleteManual,
}: MatchDetailDrawerProps) {
  const [strategyTab, setStrategyTab] = useState<StrategyType>('OVER_2_5_PREMATCH');

  useEffect(() => {
    if (evaluated) {
      setStrategyTab(evaluated.bestStrategy);
    }
  }, [evaluated?.match.id, evaluated?.bestStrategy]);

  if (!evaluated) return null;

  const { match, over25, under25 } = evaluated;
  const currentEval = strategyTab === 'OVER_2_5_PREMATCH' ? over25 : under25;

  const isLive = match.elapsed !== null && !['NS', 'TBD', 'FT', 'AET', 'PEN'].includes(match.statusShort);
  const potentialProfit =
    currentEval.odds !== null && currentEval.odds > 1
      ? rules.stakeInr * (currentEval.odds - 1) * (1 - rules.commissionPct / 100)
      : null;
  const breakEvenPct = currentEval.odds !== null && currentEval.odds > 1 ? (1 / currentEval.odds) * 100 : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-stretch lg:justify-end bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${match.homeTeam} vs ${match.awayTeam} analysis`}
    >
      <div
        className="w-full lg:max-w-[560px] max-h-[90vh] lg:max-h-full bg-[#111720] border-t lg:border-t-0 lg:border-l border-[#222D3C] rounded-t-2xl lg:rounded-none flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#2E3C4F] rounded-full mx-auto mt-3 mb-1 lg:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#222D3C] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#8A9BB0]">
              <span className="truncate">{match.league}</span>
              {match.country && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{match.country}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {isLive ? `${match.elapsed}' Live` : formatIstTime(match.kickoffIso)}
              </span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold text-[#E6EDF5] leading-snug">
              {match.homeTeam} <span className="text-[#708299] font-normal">vs</span> {match.awayTeam}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#708299]">
              <span>Source: {match.source}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{match.lastUpdatedIst}</span>
              {match.homeGoals !== null && match.awayGoals !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[#E6EDF5] tabular-nums">
                    Score {match.homeGoals}-{match.awayGoals}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#8A9BB0] hover:text-[#E6EDF5] hover:bg-[#1D2735] transition-colors cursor-pointer shrink-0"
            aria-label="Close analysis panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Actions & Strategy switcher */}
        <div className="px-5 py-3 border-b border-[#222D3C] flex flex-wrap items-center justify-between gap-3 bg-[#0E141C]">
          <div className="inline-flex items-center gap-1 p-1 bg-[#17202C] rounded-lg">
            <button
              type="button"
              onClick={() => setStrategyTab('OVER_2_5_PREMATCH')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                strategyTab === 'OVER_2_5_PREMATCH' ? 'bg-[#222D3C] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Over 2.5 Pre-match
            </button>
            <button
              type="button"
              onClick={() => setStrategyTab('UNDER_2_5_LIVE_10')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                strategyTab === 'UNDER_2_5_LIVE_10' ? 'bg-[#222D3C] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Under 2.5 Live 10'
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!match.isManual && onFetchAnalysis && (
              <button
                type="button"
                onClick={() => onFetchAnalysis(match.id)}
                disabled={loadingDetails}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDetails ? 'animate-spin' : ''}`} />
                {loadingDetails ? 'Loading...' : match.statsLoaded ? 'Refresh Stats' : 'Load Team Stats'}
              </button>
            )}
            {match.isManual && onDeleteManual && (
              <button
                type="button"
                onClick={() => {
                  onDeleteManual(match.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F87171] hover:bg-[#DC2626]/10 border border-[#DC2626]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Signal headline summary */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#222D3C]">
            <div>
              <p className="text-xs text-[#708299]">Engine Decision</p>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <SignalLabel signal={currentEval.signal} />
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-xs text-[#708299]">
                <span>Confidence:</span>
                <ConfidenceText level={currentEval.confidenceLevel} pct={currentEval.confidencePct} />
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-xs text-[#708299]">Decimal Odds</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#E6EDF5] tabular-nums">
                {formatOdds(currentEval.odds)}
              </p>
              <p className="text-[11px] text-[#708299]">
                {currentEval.oddsAvailable ? match.oddsSource || match.bookmaker || 'Verified' : 'Unavailable (stats only)'}
              </p>
            </div>
          </div>

          {/* Explanation */}
          <section>
            <h3 className="text-xs font-semibold text-[#A2B1C4] mb-2.5">Signal Explanation</h3>
            <ul className="space-y-2">
              {currentEval.reasons.map((reason, idx) => (
                <li key={idx} className="text-sm text-[#D1DCE8] leading-relaxed flex gap-2.5">
                  <span className="text-[#708299] font-mono text-xs mt-1">{idx + 1}.</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Engine 1: Expected Goals + Venue Splits + Last 10 Overall */}
          {strategyTab === 'OVER_2_5_PREMATCH' && (
            <section className="pt-4 border-t border-[#222D3C] space-y-4">
              {over25.expectedGoals !== undefined && over25.expectedGoals !== null && (
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                    <p className="text-[#708299]">Expected Goals</p>
                    <p className="mt-1 font-mono text-base font-semibold text-[#E6EDF5] tabular-nums">
                      {over25.expectedGoals.toFixed(2)}
                    </p>
                  </div>
                  <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                    <p className="text-[#708299]">Home Att / Def</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
                      {over25.homeAttackStrength?.toFixed(2) ?? '—'} / {over25.homeDefenseStrength?.toFixed(2) ?? '—'}
                    </p>
                  </div>
                  <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                    <p className="text-[#708299]">Away Att / Def</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
                      {over25.awayAttackStrength?.toFixed(2) ?? '—'} / {over25.awayDefenseStrength?.toFixed(2) ?? '—'}
                    </p>
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-[#A2B1C4] mb-2.5">Home & Away Venue Splits</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <StatsBlock title={`${match.homeTeam} (Home)`} stats={match.homeStats} />
                  <StatsBlock title={`${match.awayTeam} (Away)`} stats={match.awayStats} />
                </div>
              </div>

              {(match.homeLast10 || match.awayLast10) && (
                <div>
                  <h3 className="text-xs font-semibold text-[#A2B1C4] mb-2.5">Last 10 Matches (Overall)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <StatsBlock title={`${match.homeTeam} (Last 10)`} stats={match.homeLast10} />
                    <StatsBlock title={`${match.awayTeam} (Last 10)`} stats={match.awayLast10} />
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Engine 2: Live pressure & verified completeness */}
          {strategyTab === 'UNDER_2_5_LIVE_10' && (
            <section className="pt-4 border-t border-[#222D3C] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-[#A2B1C4]">Live Match Pressure</h3>
                  <p className="text-[11px] text-[#708299] mt-0.5 font-mono tabular-nums">
                    Data completeness: {under25.metricsVerifiedCount ?? 0}/{under25.metricsTotalCount ?? 6} metrics verified
                  </p>
                </div>
                <PressureText level={currentEval.pressureLevel} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {[
                  { label: 'Shots', value: match.liveStats?.totalShots },
                  { label: 'On Target', value: match.liveStats?.shotsOnTarget },
                  { label: 'Dang. Atk', value: match.liveStats?.dangerousAttacks ?? match.liveStats?.attacks },
                  { label: 'Corners', value: match.liveStats?.corners },
                  { label: 'Red Cards', value: match.liveStats?.redCards },
                ].map((metric) => (
                  <div key={metric.label} className="p-2.5 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                    <p className="text-[11px] text-[#708299]">{metric.label}</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
                      {metric.value !== null && metric.value !== undefined ? metric.value : 'N/A'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="p-3.5 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                <p className="text-xs font-medium text-[#E6EDF5]">Recommended Exit Evaluation Checkpoints</p>
                <div className="mt-2 flex items-center gap-6 font-mono text-sm tabular-nums text-[#A2B1C4]">
                  {(currentEval.exitWindows ?? rules.underExitMinutes).map((min) => (
                    <span key={min} className="flex items-baseline gap-1">
                      <span className="text-[#E6EDF5] font-semibold">{min}'</span>
                      <span className="text-[11px] text-[#708299]">min</span>
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-[#708299] leading-relaxed">
                  Missing statistics are never assumed to be zero. Confirm live pressure and Under 2.5 odds before entering.
                </p>
              </div>
            </section>
          )}

          {/* Condition checklist */}
          <section className="pt-4 border-t border-[#222D3C]">
            <h3 className="text-xs font-semibold text-[#A2B1C4] mb-3">Strategy Rule Checks</h3>
            <div className="divide-y divide-[#222D3C] border-t border-b border-[#222D3C]">
              {currentEval.checks.map((c, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CheckIcon status={c.status} />
                    <span className="text-[#D1DCE8] truncate">{c.label}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <span className="text-[#E6EDF5]">{c.actual}</span>
                    <span className="text-[#708299] text-[11px]">({c.threshold})</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Stake & Risk Calculator (INR) */}
          <section className="pt-4 border-t border-[#222D3C]">
            <h3 className="text-xs font-semibold text-[#A2B1C4] mb-3">Stake Sizing & Risk ({formatInr(rules.stakeInr)})</h3>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                <p className="text-[#708299]">Max Risk</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                  {formatInr(-rules.stakeInr)}
                </p>
              </div>
              <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                <p className="text-[#708299]">Potential Profit</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#4ADE80] tabular-nums">
                  {potentialProfit !== null ? formatInr(potentialProfit, { showSign: true, decimals: 0 }) : 'N/A'}
                </p>
              </div>
              <div className="p-3 bg-[#0E141C] border border-[#222D3C] rounded-xl">
                <p className="text-[#708299]">Implied Prob.</p>
                <p className="mt-1 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
                  {breakEvenPct !== null ? formatPct(breakEvenPct, 1) : 'N/A'}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#708299]">
              Analysis and signals only. MatchEdge AI never places automatic bets. Commission: {rules.commissionPct}%.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
