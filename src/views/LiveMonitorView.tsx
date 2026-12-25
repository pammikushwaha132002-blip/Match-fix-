import { Volume2, VolumeX, Bell, BellOff, Plus, RefreshCw, AlertTriangle } from 'lucide-react';
import type { DataErrorInfo, EvaluatedMatch, StrategyRules } from '../types/trading';
import { formatInr, formatOdds } from '../lib/format';
import { PressureText, SignalLabel } from '../components/SignalLabel';

interface LiveMonitorViewProps {
  liveMatches: EvaluatedMatch[];
  loading: boolean;
  connected: boolean;
  errorInfo: DataErrorInfo | null;
  lastUpdatedIst: string | null;
  refreshIntervalSec: number;
  rules: StrategyRules;
  onRefreshIntervalChange: (sec: number) => void;
  onRefreshNow: () => void;
  onToggleSound: () => void;
  onToggleBrowserNotifications: () => void;
  onSelectMatch: (m: EvaluatedMatch) => void;
  onOpenManualLive: () => void;
}

export function LiveMonitorView({
  liveMatches,
  loading,
  connected,
  errorInfo,
  lastUpdatedIst,
  refreshIntervalSec,
  rules,
  onRefreshIntervalChange,
  onRefreshNow,
  onToggleSound,
  onToggleBrowserNotifications,
  onSelectMatch,
  onOpenManualLive,
}: LiveMonitorViewProps) {
  const windowMatches = liveMatches.filter((m) => {
    const min = m.match.elapsed;
    return min !== null && min >= 0 && min <= 28;
  });
  const otherLive = liveMatches.filter((m) => !windowMatches.includes(m));

  const renderCard = (item: EvaluatedMatch) => {
    const { match, under25 } = item;
    const ls = match.liveStats;
    const inEntryWindow =
      match.elapsed !== null &&
      match.elapsed >= rules.underEvalMinMinute &&
      match.elapsed <= rules.underEvalMaxMinute;

    return (
      <div
        key={match.id}
        onClick={() => onSelectMatch(item)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelectMatch(item);
        }}
        className="p-4 sm:p-5 bg-[#111720] border border-[#222D3C] hover:border-[#2E3C4F] rounded-xl transition-colors cursor-pointer space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#708299]">
              <span className="truncate">{match.league}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#E6EDF5] font-semibold tabular-nums">
                {match.elapsed !== null ? `${match.elapsed}'` : 'LIVE'}
              </span>
              {inEntryWindow && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FBBF24] font-medium">10' Evaluation Window</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {under25.metricsVerifiedCount ?? 0}/{under25.metricsTotalCount ?? 6} verified
              </span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-[#E6EDF5]">
              {match.homeTeam} <span className="text-[#708299] font-normal">vs</span> {match.awayTeam}
            </h3>
          </div>
          <div className="text-right shrink-0">
            <p className="font-mono text-xl font-bold text-[#E6EDF5] tabular-nums">
              {match.homeGoals ?? '-'}-{match.awayGoals ?? '-'}
            </p>
            <p className="font-mono text-xs text-[#8A9BB0] tabular-nums">
              U2.5: {formatOdds(under25.odds)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-3 border-t border-b border-[#222D3C] text-xs">
          <div>
            <p className="text-[#708299]">Shots</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
              {ls?.totalShots ?? 'N/A'} <span className="text-[11px] text-[#708299] font-normal">/ ≤{rules.underMaxTotalShots}</span>
            </p>
          </div>
          <div>
            <p className="text-[#708299]">On Target</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
              {ls?.shotsOnTarget ?? 'N/A'} <span className="text-[11px] text-[#708299] font-normal">/ ≤{rules.underMaxShotsOnTarget}</span>
            </p>
          </div>
          <div>
            <p className="text-[#708299]">Dang. Atk</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
              {ls?.dangerousAttacks ?? ls?.attacks ?? 'N/A'}
            </p>
          </div>
          <div>
            <p className="text-[#708299]">Corners</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-[#E6EDF5] tabular-nums">
              {ls?.corners ?? 'N/A'} <span className="text-[11px] text-[#708299] font-normal">/ ≤{rules.underMaxCorners}</span>
            </p>
          </div>
          <div>
            <p className="text-[#708299]">Pressure</p>
            <div className="mt-0.5">
              <PressureText level={under25.pressureLevel} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <SignalLabel signal={under25.signal} confidencePct={under25.confidencePct} />
            <span className="text-xs text-[#708299] font-mono tabular-nums">
              Exits: {rules.underExitMinutes.join("', ")}' min
            </span>
          </div>
          <span className="text-xs text-[#A2B1C4] font-mono tabular-nums">
            Stake {formatInr(rules.stakeInr)}
          </span>
        </div>

        {under25.reasons[0] && (
          <p className="text-xs text-[#A2B1C4] leading-relaxed">{under25.reasons[0]}</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EDF5]">Under 2.5 Live 10' Monitor</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8A9BB0]">
            <span>Entry window: {rules.underEvalMinMinute}'–{rules.underEvalMaxMinute}'</span>
            <span aria-hidden="true">·</span>
            <span>Exits: {rules.underExitMinutes.join("', ")}'</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Updated: {lastUpdatedIst ?? 'Not yet fetched'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenManualLive}
          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" />
          Check Live 10' Match
        </button>
      </div>

      {/* Discipline Banner */}
      <div className="p-4 bg-[#111720] border border-[#222D3C] rounded-xl flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-[#D1DCE8] leading-relaxed">
          <strong className="font-semibold text-[#E6EDF5]">Strict Rule:</strong> Missing live statistics are never assumed to be zero, and 0-0 at 10 minutes is never an automatic entry. Verified shots, shots on target, dangerous attacks, corners, red cards, and live odds are evaluated before issuing <span className="font-mono text-[#4ADE80]">ENTER</span>.
        </p>
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#222D3C]">
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#708299]">Auto-refresh:</span>
          <div className="inline-flex items-center gap-1 p-1 bg-[#111720] border border-[#222D3C] rounded-lg">
            {[
              { sec: 0, label: 'Manual' },
              { sec: 30, label: '30s' },
              { sec: 60, label: '60s' },
            ].map((opt) => (
              <button
                key={opt.sec}
                type="button"
                onClick={() => onRefreshIntervalChange(opt.sec)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md transition-colors cursor-pointer ${
                  refreshIntervalSec === opt.sec ? 'bg-[#1D2735] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefreshNow}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              rules.soundAlertsEnabled
                ? 'bg-[#16A34A]/15 border-[#16A34A]/50 text-[#4ADE80]'
                : 'bg-[#111720] border-[#222D3C] text-[#8A9BB0] hover:text-[#E6EDF5]'
            }`}
          >
            {rules.soundAlertsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            Sound {rules.soundAlertsEnabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={onToggleBrowserNotifications}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              rules.browserNotificationsEnabled
                ? 'bg-[#16A34A]/15 border-[#16A34A]/50 text-[#4ADE80]'
                : 'bg-[#111720] border-[#222D3C] text-[#8A9BB0] hover:text-[#E6EDF5]'
            }`}
          >
            {rules.browserNotificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            Alerts {rules.browserNotificationsEnabled ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Live Lists */}
      {liveMatches.length === 0 ? (
        <div className="py-14 px-6 bg-[#111720] border border-[#222D3C] rounded-xl text-center space-y-2">
          <p className="font-mono text-xs font-semibold text-[#FBBF24]">
            {connected
              ? 'NO LIVE MATCHES IN PLAY'
              : `DATA UNAVAILABLE${errorInfo?.errorType ? ` · ${errorInfo.errorType}` : ''}`}
          </p>
          <p className="text-sm text-[#E6EDF5] max-w-lg mx-auto leading-relaxed">
            {connected
              ? 'No active football matches are currently returned by API-Football.'
              : errorInfo?.message || 'API-Football live feed is not connected.'}
          </p>
          {!connected && errorInfo?.hint && (
            <p className="text-xs text-[#8A9BB0] max-w-lg mx-auto leading-relaxed">{errorInfo.hint}</p>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-[#E6EDF5]">
              Active Window (0'–28') <span className="font-mono text-xs text-[#708299] ml-1.5">{windowMatches.length}</span>
            </h2>
            {windowMatches.length === 0 ? (
              <p className="text-xs text-[#708299] py-4 border-t border-[#222D3C]">
                No live matches currently inside the 0'–28' monitoring window.
              </p>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">{windowMatches.map(renderCard)}</div>
            )}
          </section>

          {otherLive.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[#E6EDF5]">
                Past Entry Window <span className="font-mono text-xs text-[#708299] ml-1.5">{otherLive.length}</span>
              </h2>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">{otherLive.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
