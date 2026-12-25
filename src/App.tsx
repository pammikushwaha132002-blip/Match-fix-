import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, Activity, BarChart3, SlidersHorizontal, RefreshCw } from 'lucide-react';
import type {
  ActiveTab,
  ApiHealthStatus,
  DataErrorInfo,
  EvaluatedMatch,
  MatchRecord,
  StrategyRules,
  StrategyType,
} from './types/trading';
import {
  formatIstDateTime,
  getTodayIstYmd,
  getTomorrowIstYmd,
  playSignalChime,
  sendBrowserSignalNotification,
} from './lib/format';
import { evaluateMatch } from './lib/strategyEngines';
import {
  loadLastBacktestMeta,
  loadManualMatches,
  loadRules,
  saveManualMatches,
  saveRules,
  type SavedBacktestMeta,
} from './lib/storage';
import { MatchesView } from './views/MatchesView';
import { LiveMonitorView } from './views/LiveMonitorView';
import { BacktestView } from './views/BacktestView';
import { RulesView } from './views/RulesView';
import { MatchDetailDrawer } from './components/MatchDetailDrawer';
import { ManualEvaluatorModal } from './components/ManualEvaluatorModal';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof LayoutGrid }> = [
  { id: 'matches', label: 'Matches', shortLabel: 'Matches', icon: LayoutGrid },
  { id: 'live', label: "Live 10' Monitor", shortLabel: "Live 10'", icon: Activity },
  { id: 'backtest', label: 'CSV Backtest', shortLabel: 'Backtest', icon: BarChart3 },
  { id: 'rules', label: 'Rules & Setup', shortLabel: 'Rules', icon: SlidersHorizontal },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('matches');
  const [dateBucket, setDateBucket] = useState<'today' | 'tomorrow' | 'live'>('today');

  const [rules, setRules] = useState<StrategyRules>(() => loadRules());
  const [manualMatches, setManualMatches] = useState<MatchRecord[]>(() => loadManualMatches());
  const [lastBacktestMeta, setLastBacktestMeta] = useState<SavedBacktestMeta | null>(() => loadLastBacktestMeta());

  const [health, setHealth] = useState<ApiHealthStatus | null>(null);
  const [todayFixtures, setTodayFixtures] = useState<MatchRecord[]>([]);
  const [tomorrowFixtures, setTomorrowFixtures] = useState<MatchRecord[]>([]);
  const [liveFixtures, setLiveFixtures] = useState<MatchRecord[]>([]);

  const [connected, setConnected] = useState(false);
  const [oddsConnected, setOddsConnected] = useState(false);
  const [oddsStatusLabel, setOddsStatusLabel] = useState('ODDS UNAVAILABLE');
  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<DataErrorInfo | null>(null);
  const [lastUpdatedIst, setLastUpdatedIst] = useState<string | null>(null);

  // Automatic 60-second refresh (pauses safely on HTTP 429 rate limits)
  const [refreshIntervalSec, setRefreshIntervalSec] = useState<number>(60);
  const [rateLimitedPaused, setRateLimitedPaused] = useState<boolean>(false);

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualModalMode, setManualModalMode] = useState<StrategyType>('OVER_2_5_PREMATCH');

  const [istClock, setIstClock] = useState<string>(() => formatIstDateTime());
  const alertedEnterIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const id = window.setInterval(() => setIstClock(formatIstDateTime()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      const data = (await res.json()) as ApiHealthStatus;
      setHealth(data);
      const isFbOk = Boolean(data.apiFootballConfigured && data.apiFootballHostValid !== false);
      setConnected(isFbOk && data.lastFootballStatus?.errorType !== 'RATE_LIMIT_429');
      const isOddsOk = Boolean(data.oddsApiConfigured && data.oddsApiHostValid !== false);
      setOddsConnected(isOddsOk);
      setOddsStatusLabel(isOddsOk ? 'Connected' : 'ODDS UNAVAILABLE');
    } catch {
      setConnected(false);
      setOddsConnected(false);
      setOddsStatusLabel('ODDS UNAVAILABLE');
    }
  }, []);

  const fetchFixtures = useCallback(async (bucket: 'today' | 'tomorrow' | 'live', forceRefresh = false) => {
    setLoading(true);
    try {
      const qs = forceRefresh ? '&refresh=1' : '';
      const endpoint =
        bucket === 'live'
          ? `/api/fixtures/live${forceRefresh ? '?refresh=1' : ''}`
          : `/api/fixtures?date=${bucket === 'today' ? getTodayIstYmd() : getTomorrowIstYmd()}${qs}`;

      const res = await fetch(endpoint);
      const data = await res.json();

      setLastUpdatedIst(data.fetchedAtIst || formatIstDateTime());
      setConnected(Boolean(data.connected));

      if (data.oddsStatus === 'CONNECTED' || data.oddsStatus === 'API_FOOTBALL_ODDS' || data.oddsStatus === 'API_FOOTBALL_LIVE_ODDS') {
        setOddsConnected(true);
        setOddsStatusLabel('Connected');
      } else {
        setOddsConnected(false);
        setOddsStatusLabel('ODDS UNAVAILABLE');
      }

      if (!data.ok || !data.connected) {
        const errType = data.errorType || 'DATA_UNAVAILABLE';
        setRateLimitedPaused(errType === 'RATE_LIMIT_429');
        setErrorInfo({
          errorType: errType,
          httpStatus: data.httpStatus ?? null,
          message: data.message || 'API-Football data unavailable.',
          hint: data.hint || null,
        });
        if (bucket === 'live') setLiveFixtures([]);
        else if (bucket === 'today') setTodayFixtures([]);
        else setTomorrowFixtures([]);
      } else {
        setRateLimitedPaused(false);
        setErrorInfo(null);
        const list = Array.isArray(data.fixtures) ? (data.fixtures as MatchRecord[]) : [];
        const seen = new Set<string>();
        const unique = list.filter((m) => {
          if (seen.has(m.id)) return false;
          seen.add(m.id);
          return true;
        });
        if (bucket === 'live') setLiveFixtures(unique);
        else if (bucket === 'today') setTodayFixtures(unique);
        else setTomorrowFixtures(unique);
      }
    } catch {
      setConnected(false);
      setErrorInfo({
        errorType: 'NETWORK_ERROR',
        httpStatus: null,
        message: 'Unable to reach MatchEdge AI backend proxy.',
        hint: 'Check that the server is running on port 3000 and refresh.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    fetchFixtures('today');
  }, [checkHealth, fetchFixtures]);

  const handleDateBucketChange = useCallback(
    (bucket: 'today' | 'tomorrow' | 'live') => {
      setDateBucket(bucket);
      fetchFixtures(bucket);
    },
    [fetchFixtures]
  );

  // Automatic 60-second refresh (automatically paused on HTTP 429 so we don't spam exhausted quota)
  useEffect(() => {
    if (refreshIntervalSec <= 0 || rateLimitedPaused || !connected) return;
    const targetBucket = activeTab === 'live' ? 'live' : dateBucket;
    const timer = window.setInterval(() => {
      fetchFixtures(targetBucket, false);
    }, refreshIntervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [refreshIntervalSec, rateLimitedPaused, connected, activeTab, dateBucket, fetchFixtures]);

  const handleFetchFixtureAnalysis = useCallback(async (fixtureId: string) => {
    setLoadingDetails(true);
    try {
      const res = await fetch(`/api/fixture/${encodeURIComponent(fixtureId)}/analysis`);
      const data = await res.json();
      if (!data.ok) return;

      const patcher = (list: MatchRecord[]) =>
        list.map((m) =>
          m.id === fixtureId
            ? {
                ...m,
                homeStats: data.homeStats ?? m.homeStats,
                homeLast10: data.homeLast10 ?? m.homeLast10,
                awayStats: data.awayStats ?? m.awayStats,
                awayLast10: data.awayLast10 ?? m.awayLast10,
                oddsOver25: data.oddsOver25 ?? m.oddsOver25,
                oddsUnder25: data.oddsUnder25 ?? m.oddsUnder25,
                bookmaker: data.bookmaker ?? m.bookmaker,
                oddsSource: data.oddsSource ?? m.oddsSource,
                liveStats: data.liveStats ?? m.liveStats,
                lastUpdatedIst: data.fetchedAtIst || formatIstDateTime(),
                statsLoaded: true,
              }
            : m
        );

      setTodayFixtures(patcher);
      setTomorrowFixtures(patcher);
      setLiveFixtures(patcher);
    } finally {
      setLoadingDetails(false);
    }
  }, []);

  const handleSaveRules = useCallback((next: StrategyRules) => {
    setRules(next);
    saveRules(next);
  }, []);

  const handleAddManualMatch = useCallback(
    (match: MatchRecord) => {
      setManualMatches((prev) => {
        const updated = [match, ...prev];
        saveManualMatches(updated);
        return updated;
      });
      const ev = evaluateMatch(match, rules);
      if (ev.bestSignal === 'ENTER') {
        if (rules.soundAlertsEnabled) playSignalChime();
        if (rules.browserNotificationsEnabled) {
          sendBrowserSignalNotification(
            'MatchEdge AI — ENTER Signal',
            `${match.homeTeam} vs ${match.awayTeam} (${ev.bestStrategy === 'OVER_2_5_PREMATCH' ? 'Over 2.5 Pre' : "Under 2.5 Live 10'"})`
          );
        }
      }
      setSelectedMatchId(match.id);
    },
    [rules]
  );

  const handleDeleteManualMatch = useCallback((fixtureId: string) => {
    setManualMatches((prev) => {
      const updated = prev.filter((m) => m.id !== fixtureId);
      saveManualMatches(updated);
      return updated;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    setRules((prev) => {
      const next = { ...prev, soundAlertsEnabled: !prev.soundAlertsEnabled };
      saveRules(next);
      if (next.soundAlertsEnabled) playSignalChime();
      return next;
    });
  }, []);

  const handleToggleBrowserNotifications = useCallback(async () => {
    if (!rules.browserNotificationsEnabled && typeof Notification !== 'undefined') {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') return;
      } catch {
        return;
      }
    }
    setRules((prev) => {
      const next = { ...prev, browserNotificationsEnabled: !prev.browserNotificationsEnabled };
      saveRules(next);
      return next;
    });
  }, [rules.browserNotificationsEnabled]);

  const activeRecords = useMemo(() => {
    const manualLive = manualMatches.filter((m) => m.elapsed !== null);
    const manualPrematch = manualMatches.filter((m) => m.elapsed === null);

    if (dateBucket === 'live') return [...manualLive, ...liveFixtures];
    if (dateBucket === 'tomorrow') return tomorrowFixtures;
    return [...manualPrematch, ...todayFixtures];
  }, [dateBucket, liveFixtures, todayFixtures, tomorrowFixtures, manualMatches]);

  const evaluatedMatches = useMemo(() => activeRecords.map((m) => evaluateMatch(m, rules)), [activeRecords, rules]);

  const evaluatedLiveMatches = useMemo(() => {
    const manualLive = manualMatches.filter((m) => m.elapsed !== null);
    return [...manualLive, ...liveFixtures].map((m) => evaluateMatch(m, rules));
  }, [liveFixtures, manualMatches, rules]);

  useEffect(() => {
    for (const ev of evaluatedLiveMatches) {
      if (ev.under25.signal === 'ENTER' && !alertedEnterIdsRef.current.has(ev.match.id)) {
        alertedEnterIdsRef.current.add(ev.match.id);
        if (rules.soundAlertsEnabled) playSignalChime();
        if (rules.browserNotificationsEnabled) {
          sendBrowserSignalNotification(
            'MatchEdge AI — Under 2.5 Live ENTER',
            `${ev.match.homeTeam} vs ${ev.match.awayTeam} (${ev.match.elapsed}') · U2.5 @ ${ev.under25.odds?.toFixed(2) ?? 'N/A'}`
          );
        }
      }
    }
  }, [evaluatedLiveMatches, rules.soundAlertsEnabled, rules.browserNotificationsEnabled]);

  const selectedEvaluated: EvaluatedMatch | null = useMemo(() => {
    if (!selectedMatchId) return null;
    const all = [...evaluatedMatches, ...evaluatedLiveMatches];
    return all.find((e) => e.match.id === selectedMatchId) ?? null;
  }, [selectedMatchId, evaluatedMatches, evaluatedLiveMatches]);

  const sourceLabel = connected
    ? activeRecords.some((m) => m.isManual)
      ? 'API-Football + Manual Entry'
      : 'API-Football'
    : activeRecords.some((m) => m.isManual)
      ? 'Manual Entry Only (API Unavailable)'
      : 'API-Football (Unavailable)';

  const openManualEvaluator = (mode: StrategyType = 'OVER_2_5_PREMATCH') => {
    setManualModalMode(mode);
    setManualModalOpen(true);
  };

  const activeNavTitle = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Matches';

  return (
    <div className="min-h-screen bg-[#0A0E14] text-[#E6EDF5] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 bg-[#0E131B] border-r border-[#222D3C] z-30">
        <div className="h-14 px-5 flex items-center border-b border-[#222D3C]">
          <span className="font-display text-base font-bold tracking-tight text-[#E6EDF5] whitespace-nowrap">
            MatchEdge AI
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'live') fetchFixtures('live');
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'bg-[#17202C] text-[#E6EDF5]' : 'text-[#8A9BB0] hover:text-[#E6EDF5] hover:bg-[#141C27]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#4ADE80]' : ''}`} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-[#222D3C] space-y-1 text-[11px] text-[#708299]">
          <p className="font-mono tabular-nums text-[#A2B1C4]">{istClock}</p>
          <p>
            Fixtures:{' '}
            <span className={connected ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
              {connected ? 'Connected' : errorInfo?.errorType === 'RATE_LIMIT_429' ? '429 Limit' : 'Unavailable'}
            </span>
          </p>
          <p>
            Odds:{' '}
            <span className={oddsConnected ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>
              {oddsConnected ? 'Connected' : 'Unavailable'}
            </span>
          </p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-30 h-[52px] lg:h-14 px-4 lg:px-8 bg-[#0A0E14]/95 backdrop-blur-sm border-b border-[#222D3C] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden font-display text-base font-bold tracking-tight text-[#E6EDF5] whitespace-nowrap shrink-0">
              MatchEdge AI
            </span>
            <span className="hidden lg:inline text-sm font-medium text-[#A2B1C4] whitespace-nowrap shrink-0">
              {activeNavTitle}
            </span>
          </div>

          <button
            type="button"
            onClick={() => fetchFixtures(activeTab === 'live' ? 'live' : dateBucket, true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#E6EDF5] bg-[#17202C] hover:bg-[#1D2735] border border-[#2E3C4F] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[36px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </header>

        <main className="flex-1 px-4 py-5 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-[1400px] w-full mx-auto">
          {activeTab === 'matches' && (
            <MatchesView
              dateBucket={dateBucket}
              onDateBucketChange={handleDateBucketChange}
              evaluatedMatches={evaluatedMatches}
              loading={loading}
              connected={connected}
              oddsConnected={oddsConnected}
              oddsStatusLabel={oddsStatusLabel}
              errorInfo={errorInfo}
              lastUpdatedIst={lastUpdatedIst}
              autoRefreshActive={refreshIntervalSec > 0 && connected && !rateLimitedPaused}
              sourceLabel={sourceLabel}
              rules={rules}
              onSelectMatch={(m) => setSelectedMatchId(m.match.id)}
              onRefresh={() => fetchFixtures(dateBucket, true)}
              onOpenManualEvaluator={openManualEvaluator}
              onGoToRules={() => setActiveTab('rules')}
            />
          )}

          {activeTab === 'live' && (
            <LiveMonitorView
              liveMatches={evaluatedLiveMatches}
              loading={loading}
              connected={connected}
              errorInfo={errorInfo}
              lastUpdatedIst={lastUpdatedIst}
              refreshIntervalSec={refreshIntervalSec}
              rules={rules}
              onRefreshIntervalChange={setRefreshIntervalSec}
              onRefreshNow={() => fetchFixtures('live', true)}
              onToggleSound={handleToggleSound}
              onToggleBrowserNotifications={handleToggleBrowserNotifications}
              onSelectMatch={(m) => setSelectedMatchId(m.match.id)}
              onOpenManualLive={() => openManualEvaluator('UNDER_2_5_LIVE_10')}
            />
          )}

          {activeTab === 'backtest' && (
            <BacktestView
              rules={rules}
              lastSavedMeta={lastBacktestMeta}
              onUpdateLastMeta={setLastBacktestMeta}
            />
          )}

          {activeTab === 'rules' && (
            <RulesView
              rules={rules}
              health={health}
              onSaveRules={handleSaveRules}
              onRecheckConnection={() => {
                checkHealth();
                fetchFixtures(dateBucket, true);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#0E131B]/95 backdrop-blur-md border-t border-[#222D3C] grid grid-cols-4 items-center"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (item.id === 'live') fetchFixtures('live');
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[#4ADE80]' : 'text-[#8A9BB0]'
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span className="text-[10px] font-medium whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <MatchDetailDrawer
        evaluated={selectedEvaluated}
        rules={rules}
        loadingDetails={loadingDetails}
        onClose={() => setSelectedMatchId(null)}
        onFetchAnalysis={handleFetchFixtureAnalysis}
        onDeleteManual={handleDeleteManualMatch}
      />

      <ManualEvaluatorModal
        open={manualModalOpen}
        defaultMode={manualModalMode}
        onClose={() => setManualModalOpen(false)}
        onSaveMatch={handleAddManualMatch}
      />
    </div>
  );
}
