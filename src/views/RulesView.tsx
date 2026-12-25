import { useState } from 'react';
import { Check, RotateCcw, Wifi, RefreshCw, TrendingUp } from 'lucide-react';
import type { ApiHealthStatus, StrategyRules } from '../types/trading';
import { DEFAULT_RULES } from '../lib/strategyEngines';

interface RulesViewProps {
  rules: StrategyRules;
  health: ApiHealthStatus | null;
  onSaveRules: (next: StrategyRules) => void;
  onRecheckConnection: () => void;
}

interface TestState {
  loading: boolean;
  ok?: boolean;
  errorType?: string;
  httpStatus?: number;
  message?: string;
  hint?: string;
}

export function RulesView({ rules, health, onSaveRules, onRecheckConnection }: RulesViewProps) {
  const [draft, setDraft] = useState<StrategyRules>(rules);
  const [savedNotice, setSavedNotice] = useState(false);
  const [fbTest, setFbTest] = useState<TestState>({ loading: false });
  const [oddsTest, setOddsTest] = useState<TestState>({ loading: false });

  const updateNum = (key: keyof StrategyRules, value: string) => {
    const num = Number(value);
    if (!Number.isNaN(num)) {
      setDraft((prev) => ({ ...prev, [key]: num }));
    }
  };

  const handleSave = () => {
    onSaveRules(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleReset = () => {
    setDraft(DEFAULT_RULES);
    onSaveRules(DEFAULT_RULES);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleTestFootball = async () => {
    setFbTest({ loading: true });
    try {
      const res = await fetch('/api/test-connection');
      const data = await res.json();
      if (data.ok) {
        setFbTest({
          loading: false,
          ok: true,
          message: `Connected to ${data.host} (${data.plan}). Requests today: ${data.requestsToday ?? 'N/A'} / ${data.dailyLimit ?? 'N/A'}.`,
        });
      } else {
        setFbTest({
          loading: false,
          ok: false,
          errorType: data.errorType,
          httpStatus: data.httpStatus,
          message: data.message || 'API-Football test failed.',
          hint: data.hint,
        });
      }
      onRecheckConnection();
    } catch {
      setFbTest({
        loading: false,
        ok: false,
        errorType: 'NETWORK_ERROR',
        message: 'Network error reaching backend proxy /api/test-connection.',
      });
    }
  };

  const handleTestOdds = async () => {
    setOddsTest({ loading: true });
    try {
      const res = await fetch('/api/test-odds');
      const data = await res.json();
      if (data.ok) {
        setOddsTest({
          loading: false,
          ok: true,
          message: `Connected to ${data.host}. Active soccer leagues: ${data.soccerLeaguesActive ?? 'N/A'}. Quota left: ${data.quotaRemaining ?? 'N/A'}.`,
        });
      } else {
        setOddsTest({
          loading: false,
          ok: false,
          errorType: data.errorType,
          httpStatus: data.httpStatus,
          message: data.message || 'Odds API test failed.',
          hint: data.hint,
        });
      }
      onRecheckConnection();
    } catch {
      setOddsTest({
        loading: false,
        ok: false,
        errorType: 'NETWORK_ERROR',
        message: 'Network error reaching backend proxy /api/test-odds.',
      });
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80]';
  const labelClass = 'block text-xs text-[#8A9BB0] mb-1';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EDF5]">Strategy Rules & Data Setup</h1>
          <p className="mt-1 text-xs text-[#8A9BB0]">
            Verify server-side API connections and customize thresholds for both strategy engines.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#A2B1C4] hover:text-[#E6EDF5] bg-[#17202C] border border-[#222D3C] rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            {savedNotice ? 'Saved' : 'Save Rules'}
          </button>
        </div>
      </div>

      {/* API-Football Diagnostics Card */}
      <section className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF5] flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#8A9BB0]" />
              API-Football Fixtures & Stats
            </h2>
            <p className="mt-1 text-xs text-[#8A9BB0] max-w-2xl leading-relaxed">
              Server secrets: <code className="font-mono text-[#E6EDF5]">API_FOOTBALL_KEY</code> and optional <code className="font-mono text-[#E6EDF5]">API_FOOTBALL_HOST</code> (<code className="font-mono text-[#A2B1C4]">v3.football.api-sports.io</code> or <code className="font-mono text-[#A2B1C4]">api-football-v1.p.rapidapi.com</code>).
            </p>
          </div>
          <span
            className={`font-mono text-xs font-semibold whitespace-nowrap ${
              health?.apiFootballConfigured
                ? health.apiFootballHostValid === false
                  ? 'text-[#F87171]'
                  : 'text-[#4ADE80]'
                : 'text-[#FBBF24]'
            }`}
          >
            {!health?.apiFootballConfigured
              ? 'KEY MISSING'
              : health.apiFootballHostValid === false
                ? 'HOST INVALID'
                : 'KEY CONFIGURED'}
          </span>
        </div>

        <div className="pt-3 border-t border-[#222D3C] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#708299] font-mono tabular-nums">
            <span>Host: {health?.host ?? 'Checking...'}</span>
            {health?.quotaRemaining !== null && health?.quotaRemaining !== undefined && (
              <>
                <span>·</span>
                <span>Quota left: {health.quotaRemaining}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleTestFootball}
            disabled={fbTest.loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fbTest.loading ? 'animate-spin' : ''}`} />
            Test API-Football
          </button>
        </div>

        {fbTest.message && (
          <div className="space-y-1 text-xs">
            <p className={`font-mono ${fbTest.ok ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
              {fbTest.errorType ? `[${fbTest.errorType}] ` : ''}
              {fbTest.message}
            </p>
            {fbTest.hint && <p className="text-[#8A9BB0]">{fbTest.hint}</p>}
          </div>
        )}
      </section>

      {/* Separate Odds API Diagnostics Card */}
      <section className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF5] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#8A9BB0]" />
              Separate Odds Provider (Optional)
            </h2>
            <p className="mt-1 text-xs text-[#8A9BB0] max-w-2xl leading-relaxed">
              Server secrets: <code className="font-mono text-[#E6EDF5]">ODDS_API_KEY</code> and optional <code className="font-mono text-[#E6EDF5]">ODDS_API_HOST</code> (<code className="font-mono text-[#A2B1C4]">api.the-odds-api.com</code> or <code className="font-mono text-[#A2B1C4]">odds.p.rapidapi.com</code>). If omitted or unavailable, statistical analysis still runs without inventing odds.
            </p>
          </div>
          <span
            className={`font-mono text-xs font-semibold whitespace-nowrap ${
              health?.oddsApiConfigured
                ? health.oddsApiHostValid === false
                  ? 'text-[#F87171]'
                  : 'text-[#4ADE80]'
                : 'text-[#8A9BB0]'
            }`}
          >
            {!health?.oddsApiConfigured
              ? 'OPTIONAL · UNSET'
              : health.oddsApiHostValid === false
                ? 'HOST INVALID'
                : 'KEY CONFIGURED'}
          </span>
        </div>

        <div className="pt-3 border-t border-[#222D3C] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#708299] font-mono tabular-nums">
            <span>Host: {health?.oddsHost ?? 'api.the-odds-api.com'}</span>
            {health?.oddsQuotaRemaining !== null && health?.oddsQuotaRemaining !== undefined && (
              <>
                <span>·</span>
                <span>Quota left: {health.oddsQuotaRemaining}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleTestOdds}
            disabled={oddsTest.loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${oddsTest.loading ? 'animate-spin' : ''}`} />
            Test Odds API
          </button>
        </div>

        {oddsTest.message && (
          <div className="space-y-1 text-xs">
            <p className={`font-mono ${oddsTest.ok ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
              {oddsTest.errorType ? `[${oddsTest.errorType}] ` : ''}
              {oddsTest.message}
            </p>
            {oddsTest.hint && <p className="text-[#8A9BB0]">{oddsTest.hint}</p>}
          </div>
        )}
      </section>

      {/* Bankroll & Stake */}
      <section className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
        <h2 className="text-sm font-semibold text-[#E6EDF5]">Stake Sizing (Indian Rupees)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Default Stake per Trade (₹)</label>
            <input type="number" min="50" step="50" value={draft.stakeInr} onChange={(e) => updateNum('stakeInr', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Commission on Winnings (%)</label>
            <input type="number" min="0" max="20" step="0.5" value={draft.commissionPct} onChange={(e) => updateNum('commissionPct', e.target.value)} className={inputClass} />
          </div>
        </div>
      </section>

      {/* Engine 1 */}
      <section className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF5]">Engine 1: Over 2.5 Goals — Pre-match</h2>
          <p className="text-xs text-[#708299] mt-0.5">
            Default: 1.30–1.50 odds · ₹500 flat stake · one trade per match · no martingale. Never issues ENTER when odds are unavailable.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className={labelClass}>Min Combined Over 2.5 %</label>
            <input type="number" step="1" value={draft.overMinCombinedPct} onChange={(e) => updateNum('overMinCombinedPct', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Individual Team Over 2.5 %</label>
            <input type="number" step="1" value={draft.overMinTeamPct} onChange={(e) => updateNum('overMinTeamPct', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Home Avg Goals Scored</label>
            <input type="number" step="0.1" value={draft.overMinHomeAvgScored} onChange={(e) => updateNum('overMinHomeAvgScored', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Expected Total Goals (xG)</label>
            <input type="number" step="0.1" value={draft.overMinExpectedGoals} onChange={(e) => updateNum('overMinExpectedGoals', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Decimal Odds</label>
            <input type="number" step="0.05" value={draft.overMinOdds} onChange={(e) => updateNum('overMinOdds', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Decimal Odds</label>
            <input type="number" step="0.05" value={draft.overMaxOdds} onChange={(e) => updateNum('overMaxOdds', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Prior Matches (Each Venue)</label>
            <input type="number" min="1" max="20" value={draft.overMinSampleMatches} onChange={(e) => updateNum('overMinSampleMatches', e.target.value)} className={inputClass} />
          </div>
        </div>
      </section>

      {/* Engine 2 */}
      <section className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#E6EDF5]">Engine 2: Under 2.5 Goals — Live 10-Minute</h2>
          <p className="text-xs text-[#708299] mt-0.5">Missing live statistics are never treated as zero.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className={labelClass}>Eval Window Start (Min)</label>
            <input type="number" min="1" max="30" value={draft.underEvalMinMinute} onChange={(e) => updateNum('underEvalMinMinute', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Eval Window End (Min)</label>
            <input type="number" min="1" max="35" value={draft.underEvalMaxMinute} onChange={(e) => updateNum('underEvalMaxMinute', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Total Shots</label>
            <input type="number" min="0" value={draft.underMaxTotalShots} onChange={(e) => updateNum('underMaxTotalShots', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Shots on Target</label>
            <input type="number" min="0" value={draft.underMaxShotsOnTarget} onChange={(e) => updateNum('underMaxShotsOnTarget', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Dangerous Attacks</label>
            <input type="number" min="0" value={draft.underMaxDangerousAttacks} onChange={(e) => updateNum('underMaxDangerousAttacks', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Corners</label>
            <input type="number" min="0" value={draft.underMaxCorners} onChange={(e) => updateNum('underMaxCorners', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Min Live Under 2.5 Odds</label>
            <input type="number" step="0.05" value={draft.underMinOdds} onChange={(e) => updateNum('underMinOdds', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Allowed Odds Drift (+)</label>
            <input type="number" step="0.02" value={draft.underMaxOddsDrift} onChange={(e) => updateNum('underMaxOddsDrift', e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Max Red Cards</label>
            <input type="number" min="0" max="2" value={draft.underMaxRedCards} onChange={(e) => updateNum('underMaxRedCards', e.target.value)} className={inputClass} />
          </div>
        </div>
      </section>
    </div>
  );
}
