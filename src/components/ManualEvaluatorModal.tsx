import { useState } from 'react';
import { X } from 'lucide-react';
import type { MatchRecord, StrategyType } from '../types/trading';
import { formatIstDateTime, getTodayIstYmd, parseNullableNumber } from '../lib/format';

interface ManualEvaluatorModalProps {
  open: boolean;
  defaultMode?: StrategyType;
  onClose: () => void;
  onSaveMatch: (match: MatchRecord) => void;
}

export function ManualEvaluatorModal({
  open,
  defaultMode = 'OVER_2_5_PREMATCH',
  onClose,
  onSaveMatch,
}: ManualEvaluatorModalProps) {
  const [mode, setMode] = useState<StrategyType>(defaultMode);
  const [league, setLeague] = useState('');
  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [kickoffTime, setKickoffTime] = useState('20:30');
  const [error, setError] = useState<string | null>(null);

  // Over 2.5 pre-match fields
  const [oddsOver25, setOddsOver25] = useState('');
  const [homeSample, setHomeSample] = useState('');
  const [homeOverPct, setHomeOverPct] = useState('');
  const [homeAvgGF, setHomeAvgGF] = useState('');
  const [homeAvgGA, setHomeAvgGA] = useState('');
  const [awaySample, setAwaySample] = useState('');
  const [awayOverPct, setAwayOverPct] = useState('');
  const [awayAvgGF, setAwayAvgGF] = useState('');
  const [awayAvgGA, setAwayAvgGA] = useState('');

  // Under 2.5 live fields
  const [minute, setMinute] = useState('10');
  const [homeGoals, setHomeGoals] = useState('0');
  const [awayGoals, setAwayGoals] = useState('0');
  const [shots, setShots] = useState('');
  const [sot, setSot] = useState('');
  const [dangerousAttacks, setDangerousAttacks] = useState('');
  const [corners, setCorners] = useState('');
  const [redCards, setRedCards] = useState('0');
  const [oddsUnder25Open, setOddsUnder25Open] = useState('');
  const [oddsUnder25, setOddsUnder25] = useState('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!homeTeam.trim() || !awayTeam.trim()) {
      setError('Enter both Home and Away team names.');
      return;
    }

    const todayYmd = getTodayIstYmd();
    const safeTime = /^\d{2}:\d{2}$/.test(kickoffTime) ? kickoffTime : '20:30';
    const kickoffIso = `${todayYmd}T${safeTime}:00+05:30`;

    const hSampleNum = parseNullableNumber(homeSample);
    const hPctNum = parseNullableNumber(homeOverPct);
    const hGFNum = parseNullableNumber(homeAvgGF);
    const hGANum = parseNullableNumber(homeAvgGA);
    const hasHomeStats = hSampleNum !== null && hPctNum !== null && hGFNum !== null && hGANum !== null;

    const aSampleNum = parseNullableNumber(awaySample);
    const aPctNum = parseNullableNumber(awayOverPct);
    const aGFNum = parseNullableNumber(awayAvgGF);
    const aGANum = parseNullableNumber(awayAvgGA);
    const hasAwayStats = aSampleNum !== null && aPctNum !== null && aGFNum !== null && aGANum !== null;

    const record: MatchRecord = {
      id: `manual-${Date.now()}`,
      kickoffIso,
      statusShort: mode === 'UNDER_2_5_LIVE_10' ? '1H' : 'NS',
      statusLong: mode === 'UNDER_2_5_LIVE_10' ? 'First Half (Manual)' : 'Pre-match (Manual)',
      elapsed: mode === 'UNDER_2_5_LIVE_10' ? parseNullableNumber(minute) : null,
      league: league.trim() || 'Manual Entry',
      country: '',
      homeTeam: homeTeam.trim(),
      awayTeam: awayTeam.trim(),
      homeGoals: mode === 'UNDER_2_5_LIVE_10' ? parseNullableNumber(homeGoals) : null,
      awayGoals: mode === 'UNDER_2_5_LIVE_10' ? parseNullableNumber(awayGoals) : null,
      oddsOver25: mode === 'OVER_2_5_PREMATCH' ? parseNullableNumber(oddsOver25) : null,
      oddsUnder25: mode === 'UNDER_2_5_LIVE_10' ? parseNullableNumber(oddsUnder25) : null,
      oddsUnder25Open: mode === 'UNDER_2_5_LIVE_10' ? parseNullableNumber(oddsUnder25Open) : null,
      bookmaker: 'Manual Input',
      homeStats:
        mode === 'OVER_2_5_PREMATCH' && hasHomeStats
          ? {
              venue: 'home',
              sampleSize: hSampleNum!,
              avgGoalsScored: hGFNum!,
              avgGoalsConceded: hGANum!,
              avgTotalGoals: hGFNum! + hGANum!,
              over25Pct: hPctNum!,
              under25Pct: 100 - hPctNum!,
            }
          : null,
      awayStats:
        mode === 'OVER_2_5_PREMATCH' && hasAwayStats
          ? {
              venue: 'away',
              sampleSize: aSampleNum!,
              avgGoalsScored: aGFNum!,
              avgGoalsConceded: aGANum!,
              avgTotalGoals: aGFNum! + aGANum!,
              over25Pct: aPctNum!,
              under25Pct: 100 - aPctNum!,
            }
          : null,
      liveStats:
        mode === 'UNDER_2_5_LIVE_10'
          ? {
              totalShots: parseNullableNumber(shots),
              shotsOnTarget: parseNullableNumber(sot),
              attacks: null,
              dangerousAttacks: parseNullableNumber(dangerousAttacks),
              corners: parseNullableNumber(corners),
              redCards: parseNullableNumber(redCards),
              yellowCards: null,
            }
          : null,
      source: 'Manual Entry',
      lastUpdatedIst: formatIstDateTime(),
      isManual: true,
      statsLoaded: true,
    };

    onSaveMatch(record);
    setHomeTeam('');
    setAwayTeam('');
    setLeague('');
    onClose();
  };

  const inputClass =
    'w-full px-3 py-2 text-sm bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] placeholder:text-[#55657A] focus:outline-none focus:border-[#4ADE80] font-mono tabular-nums';
  const textInputClass =
    'w-full px-3 py-2 text-sm bg-[#0A0E14] border border-[#222D3C] rounded-lg text-[#E6EDF5] placeholder:text-[#55657A] focus:outline-none focus:border-[#4ADE80]';
  const labelClass = 'block text-xs text-[#8A9BB0] mb-1';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manual Match Evaluator"
    >
      <div
        className="w-full sm:max-w-xl max-h-[92vh] bg-[#111720] border border-[#222D3C] rounded-t-2xl sm:rounded-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#222D3C] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#E6EDF5]">Evaluate Real Match Data</h2>
            <p className="text-xs text-[#708299] mt-0.5">
              Enter observed bookmaker odds and stats. Blank fields stay DATA UNAVAILABLE.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[#8A9BB0] hover:text-[#E6EDF5] hover:bg-[#1D2735] cursor-pointer"
            aria-label="Close evaluator"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Mode selector */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0A0E14] border border-[#222D3C] rounded-lg">
            <button
              type="button"
              onClick={() => setMode('OVER_2_5_PREMATCH')}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'OVER_2_5_PREMATCH'
                  ? 'bg-[#17202C] text-[#E6EDF5]'
                  : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Over 2.5 Pre-match
            </button>
            <button
              type="button"
              onClick={() => setMode('UNDER_2_5_LIVE_10')}
              className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'UNDER_2_5_LIVE_10'
                  ? 'bg-[#17202C] text-[#E6EDF5]'
                  : 'text-[#8A9BB0] hover:text-[#E6EDF5]'
              }`}
            >
              Under 2.5 Live 10'
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Home Team *</label>
              <input value={homeTeam} onChange={(e) => setHomeTeam(e.target.value)} placeholder="e.g. Arsenal" className={textInputClass} />
            </div>
            <div>
              <label className={labelClass}>Away Team *</label>
              <input value={awayTeam} onChange={(e) => setAwayTeam(e.target.value)} placeholder="e.g. Aston Villa" className={textInputClass} />
            </div>
            <div>
              <label className={labelClass}>League</label>
              <input value={league} onChange={(e) => setLeague(e.target.value)} placeholder="e.g. Premier League" className={textInputClass} />
            </div>
            {mode === 'OVER_2_5_PREMATCH' ? (
              <div>
                <label className={labelClass}>Kickoff Time (IST 24h)</label>
                <input type="time" value={kickoffTime} onChange={(e) => setKickoffTime(e.target.value)} className={inputClass} />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={labelClass}>Min</label>
                  <input type="number" min="0" max="90" value={minute} onChange={(e) => setMinute(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Home G</label>
                  <input type="number" min="0" value={homeGoals} onChange={(e) => setHomeGoals(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Away G</label>
                  <input type="number" min="0" value={awayGoals} onChange={(e) => setAwayGoals(e.target.value)} className={inputClass} />
                </div>
              </div>
            )}
          </div>

          {mode === 'OVER_2_5_PREMATCH' ? (
            <div className="space-y-4 pt-2 border-t border-[#222D3C]">
              <div>
                <label className={labelClass}>Available Over 2.5 Decimal Odds</label>
                <input type="number" step="0.01" value={oddsOver25} onChange={(e) => setOddsOver25(e.target.value)} placeholder="Leave blank if unavailable" className={inputClass} />
              </div>
              <div>
                <p className="text-xs font-medium text-[#E6EDF5] mb-2">Home Team Venue Split (Home matches only)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelClass}>Matches</label>
                    <input type="number" value={homeSample} onChange={(e) => setHomeSample(e.target.value)} placeholder="10" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>O2.5 %</label>
                    <input type="number" step="0.1" value={homeOverPct} onChange={(e) => setHomeOverPct(e.target.value)} placeholder="70" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Avg GF</label>
                    <input type="number" step="0.01" value={homeAvgGF} onChange={(e) => setHomeAvgGF(e.target.value)} placeholder="2.10" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Avg GA</label>
                    <input type="number" step="0.01" value={homeAvgGA} onChange={(e) => setHomeAvgGA(e.target.value)} placeholder="1.20" className={inputClass} />
                  </div>
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-[#E6EDF5] mb-2">Away Team Venue Split (Away matches only)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className={labelClass}>Matches</label>
                    <input type="number" value={awaySample} onChange={(e) => setAwaySample(e.target.value)} placeholder="10" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>O2.5 %</label>
                    <input type="number" step="0.1" value={awayOverPct} onChange={(e) => setAwayOverPct(e.target.value)} placeholder="60" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Avg GF</label>
                    <input type="number" step="0.01" value={awayAvgGF} onChange={(e) => setAwayAvgGF(e.target.value)} placeholder="1.60" className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Avg GA</label>
                    <input type="number" step="0.01" value={awayAvgGA} onChange={(e) => setAwayAvgGA(e.target.value)} placeholder="1.50" className={inputClass} />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-2 border-t border-[#222D3C]">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className={labelClass}>Total Shots</label>
                  <input type="number" min="0" value={shots} onChange={(e) => setShots(e.target.value)} placeholder="Required" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Shots on Target</label>
                  <input type="number" min="0" value={sot} onChange={(e) => setSot(e.target.value)} placeholder="Required" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Corners</label>
                  <input type="number" min="0" value={corners} onChange={(e) => setCorners(e.target.value)} placeholder="Required" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Dang. Attacks</label>
                  <input type="number" min="0" value={dangerousAttacks} onChange={(e) => setDangerousAttacks(e.target.value)} placeholder="Required" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Red Cards</label>
                  <input type="number" min="0" value={redCards} onChange={(e) => setRedCards(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Live U2.5 Odds</label>
                  <input type="number" step="0.01" value={oddsUnder25} onChange={(e) => setOddsUnder25(e.target.value)} placeholder="e.g. 1.78" className={inputClass} />
                </div>
              </div>
              <div>
                <label className={labelClass}>Opening Under 2.5 Odds (optional, for drift detection)</label>
                <input type="number" step="0.01" value={oddsUnder25Open} onChange={(e) => setOddsUnder25Open(e.target.value)} placeholder="Leave blank if unavailable" className={inputClass} />
              </div>
            </div>
          )}

          {error && <p className="text-xs text-[#F87171]">{error}</p>}

          <div className="pt-3 border-t border-[#222D3C] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#A2B1C4] hover:text-[#E6EDF5] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 text-xs font-semibold bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg transition-colors cursor-pointer"
            >
              Run Strategy Engine
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
