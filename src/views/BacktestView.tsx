import { useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  Upload,
  Download,
  ShieldCheck,
  AlertCircle,
  Play,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import type { BacktestResult, CsvColumnMapping, StrategyRules } from '../types/trading';
import { autoDetectColumns, downloadCsvTemplate, EMPTY_MAPPING, runBacktest } from '../lib/backtester';
import { formatInr, formatPct } from '../lib/format';
import { saveLastBacktestMeta, type SavedBacktestMeta } from '../lib/storage';

interface BacktestViewProps {
  rules: StrategyRules;
  lastSavedMeta: SavedBacktestMeta | null;
  onUpdateLastMeta: (meta: SavedBacktestMeta) => void;
}

type ResultTab = 'overview' | 'over25' | 'under25' | 'exits' | 'trades';

const MAPPING_FIELDS: Array<{ key: keyof CsvColumnMapping; label: string; group: 'core' | 'over' | 'live' }> = [
  { key: 'date', label: 'Match Date *', group: 'core' },
  { key: 'homeTeam', label: 'Home Team *', group: 'core' },
  { key: 'awayTeam', label: 'Away Team *', group: 'core' },
  { key: 'homeGoals', label: 'FT Home Goals *', group: 'core' },
  { key: 'awayGoals', label: 'FT Away Goals *', group: 'core' },
  { key: 'league', label: 'League / Div', group: 'core' },
  { key: 'oddsOver25', label: 'Over 2.5 Odds (Decimal)', group: 'over' },
  { key: 'oddsUnder25', label: 'Under 2.5 Odds (Decimal)', group: 'over' },
  { key: 'liveMinute', label: 'Live Minute', group: 'live' },
  { key: 'liveHomeGoals', label: 'Home Goals @10’', group: 'live' },
  { key: 'liveAwayGoals', label: 'Away Goals @10’', group: 'live' },
  { key: 'liveTotalShots', label: 'Total Shots @10’', group: 'live' },
  { key: 'liveShotsOnTarget', label: 'Shots on Target @10’', group: 'live' },
  { key: 'liveDangerousAttacks', label: 'Dangerous Attacks @10’', group: 'live' },
  { key: 'liveCorners', label: 'Corners @10’', group: 'live' },
  { key: 'liveOddsU25Open', label: 'Opening U2.5 Odds', group: 'live' },
  { key: 'liveOddsU25At10', label: 'U2.5 Odds @10’', group: 'live' },
  { key: 'liveOddsU25At15', label: 'U2.5 Odds @15’ (Exit)', group: 'live' },
  { key: 'liveOddsU25At20', label: 'U2.5 Odds @20’ (Exit)', group: 'live' },
  { key: 'liveOddsU25At25', label: 'U2.5 Odds @25’ (Exit)', group: 'live' },
];

export function BacktestView({ rules, lastSavedMeta, onUpdateLastMeta }: BacktestViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<CsvColumnMapping>(EMPTY_MAPPING);
  const [stakeOverride, setStakeOverride] = useState<number>(rules.stakeInr || 500);
  const [commOverride, setCommOverride] = useState<number>(rules.commissionPct || 0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [activeTab, setActiveTab] = useState<ResultTab>('overview');
  const [showMapper, setShowMapper] = useState<boolean>(false);
  const [dragging, setDragging] = useState<boolean>(false);

  const handleFile = (file: File) => {
    setParseError(null);
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setParseError('Please upload a .csv file.');
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      complete: (parsed) => {
        if (!parsed.meta.fields || parsed.meta.fields.length === 0) {
          setParseError('CSV header row is missing or unreadable.');
          return;
        }
        const cleanedHeaders = parsed.meta.fields.map((h) => h.trim());
        const detected = autoDetectColumns(cleanedHeaders);
        setFileName(file.name);
        setHeaders(cleanedHeaders);
        setRows(parsed.data);
        setMapping(detected);
        setResult(null);
        setShowMapper(true);
      },
      error: (err) => {
        setParseError(`Failed to parse CSV: ${err.message}`);
      },
    });
  };

  const handleRunBacktest = () => {
    setParseError(null);
    if (rows.length === 0) {
      setParseError('Upload a historical CSV file first.');
      return;
    }
    if (!mapping.date || !mapping.homeTeam || !mapping.awayTeam || !mapping.homeGoals || !mapping.awayGoals) {
      setParseError('Map all required columns: Date, Home Team, Away Team, FT Home Goals, and FT Away Goals.');
      return;
    }

    const effectiveRules: StrategyRules = {
      ...rules,
      stakeInr: stakeOverride > 0 ? stakeOverride : 500,
      commissionPct: Math.max(0, Math.min(20, commOverride)),
    };

    const output = runBacktest(rows, mapping, effectiveRules, fileName);
    setResult(output);
    setShowMapper(false);
    setActiveTab('overview');

    const meta: SavedBacktestMeta = {
      fileName: output.fileName,
      runAtIst: output.runAtIst,
      validMatches: output.validChronologicalMatches,
      overTrades: output.over25.totalTrades,
      overRoiPct: output.over25.roiPct,
      underTrades: output.under25FT.totalTrades,
      underRoiPct: output.under25FT.roiPct,
    };
    saveLastBacktestMeta(meta);
    onUpdateLastMeta(meta);
  };

  const activeStats = activeTab === 'under25' ? result?.under25FT : result?.over25;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#E6EDF5]">Historical CSV Backtester</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#8A9BB0]">
            <span className="inline-flex items-center gap-1 text-[#4ADE80]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Chronological Anti-Leakage ON
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Default stake: {formatInr(stakeOverride)}</span>
            <span aria-hidden="true">·</span>
            <span>Decimal odds settlement</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => downloadCsvTemplate('over25')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            O2.5 CSV Template
          </button>
          <button
            type="button"
            onClick={() => downloadCsvTemplate('under25')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            U2.5 Live CSV Template
          </button>
        </div>
      </div>

      {/* Upload Dropzone & Stake Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files[0];
            if (dropped) handleFile(dropped);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`lg:col-span-2 p-6 border border-dashed rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-[#4ADE80] bg-[#16A34A]/10'
              : 'border-[#2E3C4F] bg-[#111720] hover:border-[#4ADE80]/70'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
          <Upload className="w-6 h-6 text-[#8A9BB0] mb-2" />
          <p className="text-sm font-medium text-[#E6EDF5]">
            {fileName ? `Loaded: ${fileName} (${rows.length.toLocaleString('en-IN')} rows)` : 'Drop historical match CSV or click to browse'}
          </p>
          <p className="mt-1 text-xs text-[#708299] max-w-md">
            Supports Football-Data.co.uk exports (Date, HomeTeam, AwayTeam, FTHG, FTAG, B365&gt;2.5 / Avg&gt;2.5) and custom 10-minute live snapshot CSVs. Zero fabricated data.
          </p>
        </div>

        <div className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl flex flex-col justify-between gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#8A9BB0] mb-1">Stake per Trade (₹)</label>
              <input
                type="number"
                min="50"
                step="50"
                value={stakeOverride}
                onChange={(e) => setStakeOverride(Number(e.target.value) || 500)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#8A9BB0] mb-1">Commission (%)</label>
              <input
                type="number"
                min="0"
                max="20"
                step="0.5"
                value={commOverride}
                onChange={(e) => setCommOverride(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80]"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {rows.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMapper((s) => !s)}
                className="px-3 py-2.5 text-xs font-medium text-[#A2B1C4] bg-[#17202C] hover:text-[#E6EDF5] border border-[#222D3C] rounded-lg transition-colors cursor-pointer"
              >
                {showMapper ? 'Hide Mapper' : 'Map Columns'}
              </button>
            )}
            <button
              type="button"
              onClick={handleRunBacktest}
              disabled={rows.length === 0}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] disabled:bg-[#1D2735] disabled:text-[#55657A] text-white rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Play className="w-3.5 h-3.5" />
              Run Backtest
            </button>
          </div>
        </div>
      </div>

      {parseError && (
        <div className="p-3.5 bg-[#DC2626]/10 border border-[#DC2626]/30 rounded-xl flex items-center gap-2.5 text-xs text-[#F87171]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {parseError}
        </div>
      )}

      {/* Column Mapper */}
      {showMapper && headers.length > 0 && (
        <div className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#E6EDF5]">Column Mapping</h2>
              <p className="text-xs text-[#708299] mt-0.5">
                Auto-detected from CSV headers. Leave optional live 10' columns blank if your file only contains pre-match odds.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {MAPPING_FIELDS.map((field) => (
              <div key={field.key}>
                <label className="block text-[11px] text-[#8A9BB0] mb-1">{field.label}</label>
                <select
                  value={mapping[field.key]}
                  onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] focus:outline-none focus:border-[#4ADE80]"
                >
                  <option value="">— Not mapped —</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State or Last Saved Summary */}
      {!result ? (
        <div className="p-6 bg-[#111720] border border-[#222D3C] rounded-xl space-y-3">
          <p className="text-sm font-medium text-[#E6EDF5]">No Backtest Run Loaded Yet</p>
          <p className="text-xs text-[#8A9BB0] max-w-2xl leading-relaxed">
            MatchEdge AI never invents historical profitability numbers. Upload your own verified CSV dataset above to evaluate win rate, ROI, maximum drawdown, losing streak, and 15' / 20' / 25' exit comparisons using strictly prior-date chronological statistics.
          </p>
          {lastSavedMeta && (
            <div className="pt-3 border-t border-[#222D3C] text-xs text-[#708299] flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
              <span>Last run: {lastSavedMeta.fileName}</span>
              <span>·</span>
              <span>{lastSavedMeta.runAtIst}</span>
              <span>·</span>
              <span>{lastSavedMeta.validMatches} matches</span>
              <span>·</span>
              <span>O2.5 trades: {lastSavedMeta.overTrades} ({lastSavedMeta.overRoiPct.toFixed(1)}% ROI)</span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Verified Run Summary Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8A9BB0] pb-3 border-b border-[#222D3C]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums">
              <span className="text-[#E6EDF5] font-medium">{result.fileName}</span>
              <span>·</span>
              <span>{result.validChronologicalMatches} valid matches ({result.skippedRows} skipped)</span>
              {result.dateRangeStart && result.dateRangeEnd && (
                <>
                  <span>·</span>
                  <span>{result.dateRangeStart} to {result.dateRangeEnd}</span>
                </>
              )}
            </div>
            <span className="font-mono text-[#4ADE80]">No look-ahead bias verified</span>
          </div>

          {/* Result Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#111720] border border-[#222D3C] rounded-lg w-fit max-w-full overflow-x-auto">
            {([
              { id: 'overview', label: 'Overview' },
              { id: 'over25', label: 'Over 2.5 Pre-match' },
              { id: 'under25', label: "Under 2.5 Live 10'" },
              { id: 'exits', label: 'Exit Comparison' },
              { id: 'trades', label: 'Trade Log' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id ? 'bg-[#1D2735] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Overview Tab: Side-by-side Over vs Under */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[result.over25, result.under25FT].map((stat) => (
                <div key={stat.label} className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#E6EDF5]">{stat.label}</h3>
                    {!stat.available && (
                      <span className="font-mono text-[11px] text-[#FBBF24]">DATA UNAVAILABLE</span>
                    )}
                  </div>

                  {!stat.available ? (
                    <p className="text-xs text-[#8A9BB0] leading-relaxed">{stat.unavailableReason}</p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-2 border-t border-[#222D3C]">
                        <div>
                          <p className="text-[11px] text-[#708299]">Wins / Losses</p>
                          <p className="mt-0.5 font-mono text-lg font-semibold text-[#E6EDF5] tabular-nums">
                            {stat.wins} / {stat.losses}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#708299]">Win Rate</p>
                          <p className="mt-0.5 font-mono text-lg font-semibold text-[#E6EDF5] tabular-nums">
                            {formatPct(stat.winRatePct, 1)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#708299]">ROI</p>
                          <p
                            className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                              stat.roiPct > 0 ? 'text-[#4ADE80]' : stat.roiPct < 0 ? 'text-[#F87171]' : 'text-[#E6EDF5]'
                            }`}
                          >
                            {stat.roiPct > 0 ? `+${stat.roiPct.toFixed(2)}%` : `${stat.roiPct.toFixed(2)}%`}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#708299]">Total P/L</p>
                          <p
                            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                              stat.totalPnlInr > 0 ? 'text-[#4ADE80]' : stat.totalPnlInr < 0 ? 'text-[#F87171]' : 'text-[#E6EDF5]'
                            }`}
                          >
                            {formatInr(stat.totalPnlInr, { showSign: true, decimals: 0 })}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#708299]">Max Drawdown</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-[#F87171] tabular-nums">
                            {formatInr(-stat.maxDrawdownInr, { decimals: 0 })}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-[#708299]">Max Losing Streak</p>
                          <p className="mt-0.5 font-mono text-sm font-semibold text-[#FBBF24] tabular-nums">
                            {stat.maxLosingStreak} losses
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Individual Strategy Tabs: Equity Curve & Drawdown */}
          {(activeTab === 'over25' || activeTab === 'under25') && activeStats && (
            <div className="space-y-4">
              {!activeStats.available ? (
                <div className="p-6 bg-[#111720] border border-[#222D3C] rounded-xl text-sm text-[#8A9BB0]">
                  {activeStats.unavailableReason}
                </div>
              ) : activeStats.totalTrades === 0 ? (
                <div className="p-6 bg-[#111720] border border-[#222D3C] rounded-xl text-sm text-[#8A9BB0]">
                  Zero matches in the uploaded CSV satisfied every rule condition for {activeStats.label}. Try adjusting your thresholds in Rules or uploading a larger historical file.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-6 border border-[#222D3C] bg-[#111720] rounded-xl divide-x divide-y lg:divide-y-0 divide-[#222D3C]">
                    {[
                      { label: 'Trades', val: String(activeStats.totalTrades), cls: 'text-[#E6EDF5]' },
                      { label: 'Win Rate', val: formatPct(activeStats.winRatePct, 1), cls: 'text-[#E6EDF5]' },
                      { label: 'Avg Odds', val: activeStats.avgOdds.toFixed(2), cls: 'text-[#E6EDF5]' },
                      {
                        label: 'Total P/L',
                        val: formatInr(activeStats.totalPnlInr, { showSign: true, decimals: 0 }),
                        cls: activeStats.totalPnlInr >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]',
                      },
                      {
                        label: 'ROI',
                        val: `${activeStats.roiPct > 0 ? '+' : ''}${activeStats.roiPct.toFixed(2)}%`,
                        cls: activeStats.roiPct >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]',
                      },
                      {
                        label: 'Max Drawdown',
                        val: formatInr(-activeStats.maxDrawdownInr, { decimals: 0 }),
                        cls: 'text-[#F87171]',
                      },
                    ].map((m) => (
                      <div key={m.label} className="p-4">
                        <p className="text-[11px] text-[#708299]">{m.label}</p>
                        <p className={`mt-1 font-mono text-base font-semibold tabular-nums ${m.cls}`}>{m.val}</p>
                      </div>
                    ))}
                  </div>

                  <div className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl">
                    <h3 className="text-sm font-semibold text-[#E6EDF5] mb-4">Cumulative Equity Curve (₹)</h3>
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={activeStats.equityCurve}>
                          <defs>
                            <linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#16A34A" stopOpacity={0.28} />
                              <stop offset="95%" stopColor="#16A34A" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid stroke="#222D3C" strokeDasharray="3 3" vertical={false} />
                          <XAxis dataKey="index" stroke="#708299" fontSize={11} tickLine={false} />
                          <YAxis stroke="#708299" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#111720', borderColor: '#2E3C4F', fontSize: 12 }}
                            formatter={(val: unknown) => [formatInr(Number(val), { showSign: true, decimals: 0 }), 'Equity']}
                          />
                          <ReferenceLine y={0} stroke="#2E3C4F" />
                          <Area type="monotone" dataKey="equity" stroke="#4ADE80" strokeWidth={2} fill="url(#eqGrad)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Exit Comparison Tab */}
          {activeTab === 'exits' && (
            <div className="space-y-4">
              <div className="border border-[#222D3C] bg-[#111720] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#222D3C] bg-[#0E141C] text-[#708299]">
                        <th className="py-3 pl-5 pr-3">Exit Time</th>
                        <th className="py-3 px-3 text-right">Trades</th>
                        <th className="py-3 px-3 text-right">Win Rate</th>
                        <th className="py-3 px-3 text-right">Total P/L (₹)</th>
                        <th className="py-3 px-3 text-right">ROI</th>
                        <th className="py-3 px-3 text-right">Max DD</th>
                        <th className="py-3 pl-3 pr-5">Source / Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#222D3C]">
                      {result.under25ExitComparison.map((row) => (
                        <tr key={row.exitMinutes}>
                          <td className="py-3.5 pl-5 pr-3 font-medium text-[#E6EDF5]">{row.exitWindow}</td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#E6EDF5]">
                            {row.available ? row.totalTrades : '—'}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#E6EDF5]">
                            {row.available ? formatPct(row.winRatePct, 1) : '—'}
                          </td>
                          <td
                            className={`py-3.5 px-3 text-right font-mono tabular-nums font-semibold ${
                              !row.available
                                ? 'text-[#708299]'
                                : row.totalPnlInr > 0
                                  ? 'text-[#4ADE80]'
                                  : row.totalPnlInr < 0
                                    ? 'text-[#F87171]'
                                    : 'text-[#E6EDF5]'
                            }`}
                          >
                            {row.available ? formatInr(row.totalPnlInr, { showSign: true, decimals: 0 }) : 'N/A'}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#E6EDF5]">
                            {row.available ? `${row.roiPct.toFixed(2)}%` : '—'}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-[#F87171]">
                            {row.available ? formatInr(-row.maxDrawdownInr, { decimals: 0 }) : '—'}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-[#8A9BB0]">{row.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {result.under25ExitComparison.some((r) => r.available && r.totalTrades > 0) && (
                <div className="p-5 bg-[#111720] border border-[#222D3C] rounded-xl">
                  <h3 className="text-sm font-semibold text-[#E6EDF5] mb-4">ROI Comparison by Exit Time (%)</h3>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={result.under25ExitComparison.filter((r) => r.available)}>
                        <CartesianGrid stroke="#222D3C" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="exitWindow" stroke="#708299" fontSize={11} />
                        <YAxis stroke="#708299" fontSize={11} tickFormatter={(v) => `${v}%`} />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#111720', borderColor: '#2E3C4F', fontSize: 12 }}
                          formatter={(v: unknown) => [`${Number(v).toFixed(2)}%`, 'ROI']}
                        />
                        <ReferenceLine y={0} stroke="#2E3C4F" />
                        <Bar dataKey="roiPct" fill="#4ADE80" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Trade Log Tab */}
          {activeTab === 'trades' && (
            <div className="border border-[#222D3C] bg-[#111720] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#222D3C] bg-[#0E141C] text-[#708299]">
                      <th className="py-3 pl-5 pr-3">Date</th>
                      <th className="py-3 px-3">Match</th>
                      <th className="py-3 px-3">Strategy</th>
                      <th className="py-3 px-3 text-center">Entry → Exit</th>
                      <th className="py-3 px-3 text-center">Goals After</th>
                      <th className="py-3 px-3 text-right">Odds</th>
                      <th className="py-3 px-3 text-center">FT</th>
                      <th className="py-3 px-3">Result</th>
                      <th className="py-3 pl-3 pr-5 text-right">P/L (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222D3C]">
                    {result.combinedTrades.slice(0, 200).map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pl-5 pr-3 font-mono tabular-nums text-[#8A9BB0] whitespace-nowrap">{t.date}</td>
                        <td className="py-2.5 px-3 text-[#E6EDF5]">
                          {t.homeTeam} vs {t.awayTeam}
                          <div className="text-[11px] text-[#708299]">{t.sampleInfo}</div>
                        </td>
                        <td className="py-2.5 px-3 text-[#A2B1C4] whitespace-nowrap">
                          {t.strategy === 'OVER_2_5_PREMATCH' ? 'Over 2.5 Pre' : `Under 2.5 (${t.exitMode})`}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#A2B1C4] whitespace-nowrap">
                          {t.entryMinute}' → {t.exitMinute}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#E6EDF5]">
                          {t.goalsAfterEntry}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#E6EDF5]">
                          {t.entryOdds.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[#E6EDF5]">
                          {t.finalScore}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-mono font-semibold ${
                            t.outcome === 'WIN' ? 'text-[#4ADE80]' : t.outcome === 'LOSS' ? 'text-[#F87171]' : 'text-[#A2B1C4]'
                          }`}
                        >
                          {t.outcome}
                        </td>
                        <td
                          className={`py-2.5 pl-3 pr-5 text-right font-mono tabular-nums font-semibold ${
                            t.pnlInr > 0 ? 'text-[#4ADE80]' : t.pnlInr < 0 ? 'text-[#F87171]' : 'text-[#E6EDF5]'
                          }`}
                        >
                          {formatInr(t.pnlInr, { showSign: true, decimals: 0 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.combinedTrades.length > 200 && (
                <p className="px-5 py-2.5 text-[11px] text-[#708299] border-t border-[#222D3C]">
                  Showing first 200 of {result.combinedTrades.length} trades.
                </p>
              )}
            </div>
          )}

          <p className="text-xs text-[#708299] leading-relaxed">
            Past backtest performance computed from your uploaded CSV does not guarantee future results. Do not assume profitability without out-of-sample verification across multiple leagues and seasons.
          </p>
        </div>
      )}
    </div>
  );
}
