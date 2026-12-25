import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_API_FOOTBALL_HOSTS = new Set([
  'v3.football.api-sports.io',
  'api-football-v1.p.rapidapi.com',
]);

const ALLOWED_ODDS_API_HOSTS = new Set([
  'api.the-odds-api.com',
  'odds.p.rapidapi.com',
]);

const PORT = Number(process.env.PORT || 3000);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NUMERIC_ID_RE = /^\d{1,12}$/;

// Highlighted league IDs sorted to top (all leagues still included)
const PRIORITY_LEAGUE_IDS = new Set([
  323, // Indian Super League (ISL)
  39,  // Premier League
  140, // La Liga
  78,  // Bundesliga
  135, // Serie A
  61,  // Ligue 1
  2,   // UEFA Champions League
  3,   // UEFA Europa League
  848, // UEFA Conference League
  40,  // EFL Championship
  88,  // Eredivisie
  94,  // Primeira Liga
]);

type DiagnosticErrorType =
  | 'CONFIG_MISSING'
  | 'HOST_INVALID'
  | 'AUTH_401'
  | 'FORBIDDEN_403'
  | 'RATE_LIMIT_429'
  | 'NOT_FOUND_404'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'API_ERROR';

interface DiagnosticError {
  ok: false;
  status: 'DATA_UNAVAILABLE';
  errorType: DiagnosticErrorType;
  httpStatus: number;
  message: string;
  hint: string;
  fetchedAtIst: string;
}

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  fetchedAtIst: string;
}

const apiCache = new Map<string, CacheEntry<unknown>>();
let lastFootballQuotaRemaining: number | null = null;
let lastFootballQuotaLimit: number | null = null;
let lastOddsQuotaRemaining: number | null = null;
let lastOddsQuotaUsed: number | null = null;
let lastFootballStatus: { ok: boolean; errorType?: DiagnosticErrorType; httpStatus?: number; message?: string; checkedAtIst: string } | null = null;
let lastOddsStatus: { ok: boolean; errorType?: DiagnosticErrorType; httpStatus?: number; message?: string; checkedAtIst: string } | null = null;

function formatIstNow(date: Date = new Date()): string {
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
      .format(date)
      .toUpperCase() + ' IST'
  );
}

function normalizeHost(rawHost: string): string {
  let cleaned = rawHost.trim().toLowerCase();
  cleaned = cleaned.replace(/^https?:\/\//, '');
  cleaned = cleaned.replace(/\/+$/, '');
  cleaned = cleaned.replace(/\/v3$/i, '');
  cleaned = cleaned.replace(/\/v4$/i, '');
  cleaned = cleaned.split('/')[0] || '';
  return cleaned;
}

function getApiFootballConfig() {
  const apiKey = (process.env.API_FOOTBALL_KEY || '').trim();
  const rawHost = (process.env.API_FOOTBALL_HOST || '').trim();
  const defaultHost = 'v3.football.api-sports.io';
  const normalizedHost = rawHost ? normalizeHost(rawHost) : defaultHost;
  const hostValid = ALLOWED_API_FOOTBALL_HOSTS.has(normalizedHost);
  const host = hostValid ? normalizedHost : normalizedHost || defaultHost;
  const isRapidApi = host === 'api-football-v1.p.rapidapi.com';

  return {
    configured: apiKey.length > 0,
    apiKey,
    rawHost: rawHost || defaultHost,
    host,
    hostValid,
    isRapidApi,
    baseUrl: isRapidApi ? `https://${host}/v3` : `https://${host}`,
  };
}

function getOddsApiConfig() {
  const apiKey = (process.env.ODDS_API_KEY || '').trim();
  const rawHost = (process.env.ODDS_API_HOST || '').trim();
  const defaultHost = 'api.the-odds-api.com';
  const normalizedHost = rawHost ? normalizeHost(rawHost) : defaultHost;
  const hostValid = ALLOWED_ODDS_API_HOSTS.has(normalizedHost);
  const host = hostValid ? normalizedHost : normalizedHost || defaultHost;
  const isRapidApi = host === 'odds.p.rapidapi.com';

  return {
    configured: apiKey.length > 0,
    apiKey,
    rawHost: rawHost || defaultHost,
    host,
    hostValid,
    isRapidApi,
    baseUrl: `https://${host}`,
  };
}

function getCached<T>(key: string): CacheEntry<T> | null {
  const entry = apiCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiCache.delete(key);
    return null;
  }
  return entry;
}

function setCached<T>(key: string, data: T, ttlMs: number): CacheEntry<T> {
  const entry: CacheEntry<T> = {
    data,
    expiresAt: Date.now() + ttlMs,
    fetchedAtIst: formatIstNow(),
  };
  apiCache.set(key, entry);
  return entry;
}

function diagnoseHttpError(provider: string, status: number, detail?: string): DiagnosticError {
  const fetchedAtIst = formatIstNow();
  const suffix = detail ? ` (${detail})` : '';

  if (status === 401) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'AUTH_401',
      httpStatus: 401,
      message: `${provider} HTTP 401 Unauthorized${suffix}.`,
      hint: `Your API key was rejected by ${provider}. Verify there are no extra spaces, quotes, or expired credentials in Settings -> Secrets.`,
      fetchedAtIst,
    };
  }
  if (status === 403) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'FORBIDDEN_403',
      httpStatus: 403,
      message: `${provider} HTTP 403 Forbidden${suffix}.`,
      hint:
        provider === 'API-Football'
          ? 'Verify API_FOOTBALL_HOST matches your key provider: use v3.football.api-sports.io for direct API-Sports keys, or api-football-v1.p.rapidapi.com for RapidAPI keys. Also confirm your subscription is active.'
          : 'Verify your ODDS_API_HOST matches your provider (api.the-odds-api.com or odds.p.rapidapi.com) and that your plan includes soccer totals.',
      fetchedAtIst,
    };
  }
  if (status === 429) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'RATE_LIMIT_429',
      httpStatus: 429,
      message: `${provider} HTTP 429 Rate Limit Reached${suffix}.`,
      hint: 'Your daily or per-minute request quota is exhausted. Wait before refreshing or upgrade your provider plan.',
      fetchedAtIst,
    };
  }
  if (status === 404) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'NOT_FOUND_404',
      httpStatus: 404,
      message: `${provider} HTTP 404 Endpoint Not Found${suffix}.`,
      hint: 'Check the configured API host and endpoint version.',
      fetchedAtIst,
    };
  }
  return {
    ok: false,
    status: 'DATA_UNAVAILABLE',
    errorType: 'API_ERROR',
    httpStatus: status,
    message: `${provider} returned HTTP ${status}${suffix}.`,
    hint: `Upstream ${provider} service returned an error. Try refreshing again shortly.`,
    fetchedAtIst,
  };
}

function diagnoseNetworkError(provider: string, err: unknown): DiagnosticError {
  const fetchedAtIst = formatIstNow();
  const isAbort = err instanceof Error && err.name === 'AbortError';
  if (isAbort) {
    return {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'TIMEOUT',
      httpStatus: 504,
      message: `${provider} request timed out after 14 seconds.`,
      hint: 'The upstream API did not respond in time. Try refreshing manually.',
      fetchedAtIst,
    };
  }
  const errMsg = err instanceof Error ? err.message : 'Unknown network error';
  return {
    ok: false,
    status: 'DATA_UNAVAILABLE',
    errorType: 'NETWORK_ERROR',
    httpStatus: 503,
    message: `Network error reaching ${provider}: ${errMsg}.`,
    hint: 'Check outbound network connectivity and confirm the configured API host resolves cleanly.',
    fetchedAtIst,
  };
}

async function fetchApiFootball(
  endpointPath: string,
  queryParams: Record<string, string>,
  ttlMs: number,
  bypassCache = false
): Promise<{ ok: true; cached: boolean; payload: Record<string, unknown>; fetchedAtIst: string } | DiagnosticError> {
  const cfg = getApiFootballConfig();
  if (!cfg.configured) {
    const diag: DiagnosticError = {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'CONFIG_MISSING',
      httpStatus: 503,
      message: 'API_FOOTBALL_KEY is not configured on the server.',
      hint: 'Open Settings -> Secrets and add API_FOOTBALL_KEY (and optional API_FOOTBALL_HOST). Never place API keys in frontend code.',
      fetchedAtIst: formatIstNow(),
    };
    lastFootballStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }

  if (!cfg.hostValid) {
    const diag: DiagnosticError = {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'HOST_INVALID',
      httpStatus: 400,
      message: `Unsupported API_FOOTBALL_HOST: "${cfg.rawHost}".`,
      hint: 'Set API_FOOTBALL_HOST to either v3.football.api-sports.io (direct API-Sports) or api-football-v1.p.rapidapi.com (RapidAPI).',
      fetchedAtIst: formatIstNow(),
    };
    lastFootballStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }

  const url = new URL(`${cfg.baseUrl}${endpointPath}`);
  for (const [k, v] of Object.entries(queryParams)) {
    url.searchParams.set(k, v);
  }

  const cacheKey = `fb:${url.toString()}`;
  const staleEntry = apiCache.get(cacheKey) as CacheEntry<Record<string, unknown>> | undefined;
  if (!bypassCache && staleEntry && Date.now() <= staleEntry.expiresAt) {
    return { ok: true, cached: true, payload: staleEntry.data, fetchedAtIst: staleEntry.fetchedAtIst };
  }

  // Respect known daily exhaustion for 60s before re-probing upstream
  if (
    !bypassCache &&
    lastFootballStatus?.errorType === 'RATE_LIMIT_429' &&
    lastFootballQuotaRemaining !== null &&
    lastFootballQuotaRemaining <= 0
  ) {
    if (staleEntry) {
      return { ok: true, cached: true, payload: staleEntry.data, fetchedAtIst: staleEntry.fetchedAtIst };
    }
  }

  const headers: Record<string, string> = cfg.isRapidApi
    ? {
        'x-rapidapi-key': cfg.apiKey,
        'x-rapidapi-host': cfg.host,
        Accept: 'application/json',
      }
    : {
        'x-apisports-key': cfg.apiKey,
        Accept: 'application/json',
      };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const response = await fetch(url.toString(), { method: 'GET', headers, signal: controller.signal });
    clearTimeout(timeout);

    const remaining = response.headers.get('x-ratelimit-requests-remaining');
    const limit = response.headers.get('x-ratelimit-requests-limit');
    if (remaining !== null && !Number.isNaN(Number(remaining))) {
      lastFootballQuotaRemaining = Number(remaining);
    }
    if (limit !== null && !Number.isNaN(Number(limit))) {
      lastFootballQuotaLimit = Number(limit);
    }

    if (!response.ok) {
      let bodyDetail = '';
      try {
        const text = await response.text();
        if (text) {
          const parsed = JSON.parse(text) as { message?: string; errors?: Record<string, string> };
          bodyDetail = parsed.message || (parsed.errors ? Object.values(parsed.errors)[0] || '' : '');
        }
      } catch {
        // Ignore unparseable error body
      }
      const diag = diagnoseHttpError('API-Football', response.status, bodyDetail);
      lastFootballStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
      return diag;
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const errors = payload.errors as Record<string, string> | unknown[] | undefined;
    if (errors && !Array.isArray(errors) && Object.keys(errors).length > 0) {
      const joined = Object.entries(errors)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join('; ');
      const lower = joined.toLowerCase();
      const guessedStatus = lower.includes('token') || lower.includes('key') || lower.includes('auth')
        ? 401
        : lower.includes('limit') || lower.includes('quota')
          ? 429
          : lower.includes('plan') || lower.includes('access')
            ? 403
            : 502;
      const diag = diagnoseHttpError('API-Football', guessedStatus, joined);
      lastFootballStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
      return diag;
    }

    const saved = setCached(cacheKey, payload, ttlMs);
    lastFootballStatus = { ok: true, httpStatus: 200, message: 'Verified API-Football response', checkedAtIst: saved.fetchedAtIst };
    return { ok: true, cached: false, payload: saved.data, fetchedAtIst: saved.fetchedAtIst };
  } catch (err) {
    clearTimeout(timeout);
    const diag = diagnoseNetworkError('API-Football', err);
    lastFootballStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }
}

async function fetchOddsApi(
  endpointPath: string,
  queryParams: Record<string, string>,
  ttlMs: number,
  bypassCache = false
): Promise<{ ok: true; cached: boolean; payload: unknown; fetchedAtIst: string } | DiagnosticError> {
  const cfg = getOddsApiConfig();
  if (!cfg.configured) {
    const diag: DiagnosticError = {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'CONFIG_MISSING',
      httpStatus: 503,
      message: 'ODDS_API_KEY is not configured on the server.',
      hint: 'Add ODDS_API_KEY (and optional ODDS_API_HOST) in Settings -> Secrets to enrich matches with Over/Under 2.5 odds from a dedicated odds provider. Statistical analysis continues without odds.',
      fetchedAtIst: formatIstNow(),
    };
    lastOddsStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }

  if (!cfg.hostValid) {
    const diag: DiagnosticError = {
      ok: false,
      status: 'DATA_UNAVAILABLE',
      errorType: 'HOST_INVALID',
      httpStatus: 400,
      message: `Unsupported ODDS_API_HOST: "${cfg.rawHost}".`,
      hint: 'Set ODDS_API_HOST to api.the-odds-api.com (direct) or odds.p.rapidapi.com (RapidAPI).',
      fetchedAtIst: formatIstNow(),
    };
    lastOddsStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }

  const url = new URL(`${cfg.baseUrl}${endpointPath}`);
  if (!cfg.isRapidApi) {
    url.searchParams.set('apiKey', cfg.apiKey);
  }
  for (const [k, v] of Object.entries(queryParams)) {
    url.searchParams.set(k, v);
  }

  const cacheKey = `odds:${cfg.host}:${endpointPath}:${JSON.stringify(queryParams)}`;
  if (!bypassCache) {
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      return { ok: true, cached: true, payload: cached.data, fetchedAtIst: cached.fetchedAtIst };
    }
  }

  const headers: Record<string, string> = cfg.isRapidApi
    ? {
        'x-rapidapi-key': cfg.apiKey,
        'x-rapidapi-host': cfg.host,
        Accept: 'application/json',
      }
    : {
        Accept: 'application/json',
      };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(url.toString(), { method: 'GET', headers, signal: controller.signal });
    clearTimeout(timeout);

    const remaining = response.headers.get('x-requests-remaining');
    const used = response.headers.get('x-requests-used');
    if (remaining !== null && !Number.isNaN(Number(remaining))) {
      lastOddsQuotaRemaining = Number(remaining);
    }
    if (used !== null && !Number.isNaN(Number(used))) {
      lastOddsQuotaUsed = Number(used);
    }

    if (!response.ok) {
      let bodyDetail = '';
      try {
        const text = await response.text();
        if (text) {
          const parsed = JSON.parse(text) as { message?: string };
          bodyDetail = parsed.message || '';
        }
      } catch {
        // Ignore parse failures
      }
      const diag = diagnoseHttpError('Odds API', response.status, bodyDetail);
      lastOddsStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
      return diag;
    }

    const payload = (await response.json()) as unknown;
    const saved = setCached(cacheKey, payload, ttlMs);
    lastOddsStatus = { ok: true, httpStatus: 200, message: 'Verified Odds API response', checkedAtIst: saved.fetchedAtIst };
    return { ok: true, cached: false, payload: saved.data, fetchedAtIst: saved.fetchedAtIst };
  } catch (err) {
    clearTimeout(timeout);
    const diag = diagnoseNetworkError('Odds API', err);
    lastOddsStatus = { ok: false, errorType: diag.errorType, httpStatus: diag.httpStatus, message: diag.message, checkedAtIst: diag.fetchedAtIst };
    return diag;
  }
}

interface NormalizedOddsEvent {
  homeTeamNorm: string;
  awayTeamNorm: string;
  commenceMs: number;
  over25: number | null;
  under25: number | null;
  bookmaker: string;
}

function normalizeTeamName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|afc|bfc|cd|ud|fk|sk|sv|vfb|tsg|as|ss|rc|club|football)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function teamsMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return true;
  const aTokens = a.split(' ').filter((t) => t.length >= 3);
  const bTokens = b.split(' ').filter((t) => t.length >= 3);
  if (aTokens.length === 0 || bTokens.length === 0) return false;
  const overlap = aTokens.filter((t) => bTokens.includes(t)).length;
  return overlap >= 1 && overlap >= Math.min(aTokens.length, bTokens.length);
}

async function fetchExternalOddsEvents(bypassCache = false): Promise<{
  available: boolean;
  events: NormalizedOddsEvent[];
  statusMessage?: string;
  errorType?: DiagnosticErrorType;
}> {
  const cfg = getOddsApiConfig();
  if (!cfg.configured || !cfg.hostValid) {
    return { available: false, events: [] };
  }

  // Query active soccer sports keys first (cached for 30 min) so we also pick up ISL or any active leagues
  const sportsRes = await fetchOddsApi('/v4/sports', { all: 'false' }, 1_800_000, false);
  if (!sportsRes.ok) {
    return { available: false, events: [], statusMessage: sportsRes.message, errorType: sportsRes.errorType };
  }

  const allSports = Array.isArray(sportsRes.payload) ? sportsRes.payload : [];
  const soccerKeys = allSports
    .filter((s) => {
      const sp = s as { key?: string; group?: string; active?: boolean };
      return sp.active !== false && (sp.key?.startsWith('soccer_') || sp.group?.toLowerCase() === 'soccer');
    })
    .map((s) => String((s as { key?: string }).key));

  // Prioritize key leagues + ISL to preserve quota
  const preferredKeys = [
    'soccer_india_super_league',
    'soccer_epl',
    'soccer_spain_la_liga',
    'soccer_germany_bundesliga',
    'soccer_italy_serie_a',
    'soccer_france_ligue_one',
    'soccer_uefa_champs_league',
    'soccer_uefa_europa_league',
  ];
  const orderedKeys = [
    ...preferredKeys.filter((k) => soccerKeys.includes(k)),
    ...soccerKeys.filter((k) => !preferredKeys.includes(k)),
  ].slice(0, 10);

  const targetKeys = orderedKeys.length > 0 ? orderedKeys : ['soccer_epl', 'soccer_spain_la_liga'];

  const results = await Promise.all(
    targetKeys.map((sportKey) =>
      fetchOddsApi(
        `/v4/sports/${sportKey}/odds`,
        {
          regions: 'eu,uk',
          markets: 'totals',
          oddsFormat: 'decimal',
        },
        300_000,
        bypassCache
      )
    )
  );

  const events: NormalizedOddsEvent[] = [];
  for (const res of results) {
    if (!res.ok || !Array.isArray(res.payload)) continue;
    for (const ev of res.payload) {
      const evObj = ev as {
        home_team?: string;
        away_team?: string;
        commence_time?: string;
        bookmakers?: Array<{
          title?: string;
          key?: string;
          markets?: Array<{
            key?: string;
            outcomes?: Array<{ name?: string; price?: number; point?: number }>;
          }>;
        }>;
      };
      if (!evObj.home_team || !evObj.away_team || !Array.isArray(evObj.bookmakers)) continue;
      let over25: number | null = null;
      let under25: number | null = null;
      let bmName = '';

      for (const bm of evObj.bookmakers) {
        const totals = bm.markets?.find((m) => m.key === 'totals');
        if (!totals || !Array.isArray(totals.outcomes)) continue;
        const o25 = totals.outcomes.find((o) => String(o.name).toLowerCase() === 'over' && Number(o.point) === 2.5);
        const u25 = totals.outcomes.find((o) => String(o.name).toLowerCase() === 'under' && Number(o.point) === 2.5);
        if (typeof o25?.price === 'number' || typeof u25?.price === 'number') {
          over25 = typeof o25?.price === 'number' ? o25.price : null;
          under25 = typeof u25?.price === 'number' ? u25.price : null;
          bmName = bm.title || bm.key || 'Odds API';
          break;
        }
      }

      if (over25 !== null || under25 !== null) {
        events.push({
          homeTeamNorm: normalizeTeamName(evObj.home_team),
          awayTeamNorm: normalizeTeamName(evObj.away_team),
          commenceMs: evObj.commence_time ? Date.parse(evObj.commence_time) : 0,
          over25,
          under25,
          bookmaker: bmName,
        });
      }
    }
  }

  return { available: true, events };
}

function matchExternalOdds(
  events: NormalizedOddsEvent[],
  homeTeam: string,
  awayTeam: string,
  kickoffIso: string | null
): { over25: number | null; under25: number | null; bookmaker: string | null } {
  if (events.length === 0) return { over25: null, under25: null, bookmaker: null };
  const hNorm = normalizeTeamName(homeTeam);
  const aNorm = normalizeTeamName(awayTeam);
  const kickoffMs = kickoffIso ? Date.parse(kickoffIso) : 0;

  for (const ev of events) {
    if (kickoffMs && ev.commenceMs && Math.abs(kickoffMs - ev.commenceMs) > 6 * 3600 * 1000) {
      continue;
    }
    if (teamsMatch(hNorm, ev.homeTeamNorm) && teamsMatch(aNorm, ev.awayTeamNorm)) {
      return { over25: ev.over25, under25: ev.under25, bookmaker: ev.bookmaker };
    }
  }
  return { over25: null, under25: null, bookmaker: null };
}

interface RawStatisticItem {
  type?: string;
  value?: number | string | null;
}

interface RawTeamStatistics {
  team?: { id?: number; name?: string };
  statistics?: RawStatisticItem[];
}

function parseStatNumber(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const cleaned = String(raw).replace('%', '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function sumTeamStat(stats: RawTeamStatistics[] | undefined, typeName: string): number | null {
  if (!Array.isArray(stats) || stats.length === 0) return null;
  let total = 0;
  let foundCount = 0;
  for (const teamBlock of stats) {
    const items = Array.isArray(teamBlock.statistics) ? teamBlock.statistics : [];
    const match = items.find((i) => i.type?.toLowerCase() === typeName.toLowerCase());
    const val = parseStatNumber(match?.value);
    if (val !== null) {
      total += val;
      foundCount += 1;
    }
  }
  // Only return sum if data was actually reported (never assume missing side is 0 if neither reported)
  return foundCount > 0 ? total : null;
}

function extractOverUnderOdds(bookmakers: unknown, line = '2.5'): { over25: number | null; under25: number | null; bookmaker: string | null } {
  if (!Array.isArray(bookmakers) || bookmakers.length === 0) {
    return { over25: null, under25: null, bookmaker: null };
  }
  const preferredNames = ['bet365', 'pinnacle', 'betfair', '1xbet', 'unibet', 'marathonbet'];
  const sorted = [...bookmakers].sort((a, b) => {
    const aName = String((a as { name?: string }).name || '').toLowerCase();
    const bName = String((b as { name?: string }).name || '').toLowerCase();
    const aIdx = preferredNames.findIndex((p) => aName.includes(p));
    const bIdx = preferredNames.findIndex((p) => bName.includes(p));
    return (aIdx === -1 ? 99 : aIdx) - (bIdx === -1 ? 99 : bIdx);
  });

  for (const bm of sorted) {
    const bmObj = bm as {
      name?: string;
      bets?: Array<{ id?: number; name?: string; values?: Array<{ value?: string; odd?: string | number }> }>;
    };
    const bets = Array.isArray(bmObj.bets) ? bmObj.bets : [];
    const ouBet = bets.find((b) => b.id === 5 || /goals over\/under/i.test(b.name || ''));
    if (!ouBet || !Array.isArray(ouBet.values)) continue;
    const overEntry = ouBet.values.find((v) => String(v.value || '').trim().toLowerCase() === `over ${line}`);
    const underEntry = ouBet.values.find((v) => String(v.value || '').trim().toLowerCase() === `under ${line}`);
    const over25 = overEntry ? parseStatNumber(overEntry.odd) : null;
    const under25 = underEntry ? parseStatNumber(underEntry.odd) : null;
    if (over25 !== null || under25 !== null) {
      return { over25, under25, bookmaker: bmObj.name || 'API-Football' };
    }
  }
  return { over25: null, under25: null, bookmaker: null };
}

function extractLiveOverUnderOdds(oddsArray: unknown): { over25: number | null; under25: number | null; bookmaker: string | null } {
  if (!Array.isArray(oddsArray) || oddsArray.length === 0) {
    return { over25: null, under25: null, bookmaker: null };
  }
  for (const bm of oddsArray) {
    const bmObj = bm as {
      name?: string;
      id?: number;
      values?: Array<{ value?: string; odd?: string | number; handicap?: string }>;
    };
    if (/over\/under/i.test(bmObj.name || '') || bmObj.id === 25 || bmObj.id === 36) {
      const vals = Array.isArray(bmObj.values) ? bmObj.values : [];
      const overEntry = vals.find((v) => String(v.value || '').toLowerCase() === 'over' && String(v.handicap || '').trim() === '2.5');
      const underEntry = vals.find((v) => String(v.value || '').toLowerCase() === 'under' && String(v.handicap || '').trim() === '2.5');
      const over25 = overEntry ? parseStatNumber(overEntry.odd) : null;
      const under25 = underEntry ? parseStatNumber(underEntry.odd) : null;
      if (over25 !== null || under25 !== null) {
        return { over25, under25, bookmaker: bmObj.name || 'API-Football Live' };
      }
    }
  }
  return { over25: null, under25: null, bookmaker: null };
}

function summarizeMatches(
  items: Array<{ goals?: { home?: number | null; away?: number | null }; teams?: { home?: { id?: number }; away?: { id?: number } } }>,
  teamId: number,
  venue: 'overall' | 'home' | 'away'
) {
  let played = 0;
  let scored = 0;
  let conceded = 0;
  let over25Count = 0;
  let under25Count = 0;
  const recentScores: string[] = [];

  for (const f of items) {
    const hg = f.goals?.home;
    const ag = f.goals?.away;
    if (typeof hg !== 'number' || typeof ag !== 'number') continue;
    const isHome = f.teams?.home?.id === teamId;
    const teamGoals = isHome ? hg : ag;
    const oppGoals = isHome ? ag : hg;
    played += 1;
    scored += teamGoals;
    conceded += oppGoals;
    if (hg + ag >= 3) over25Count += 1;
    else under25Count += 1;
    if (recentScores.length < 10) recentScores.push(`${teamGoals}-${oppGoals}`);
  }

  if (played === 0) return null;

  const avgScored = scored / played;
  const avgConceded = conceded / played;
  // Relative attacking & defensive index vs typical 1.35 goals/team baseline
  const baseline = 1.35;

  return {
    venue,
    sampleSize: played,
    avgGoalsScored: Number(avgScored.toFixed(2)),
    avgGoalsConceded: Number(avgConceded.toFixed(2)),
    avgTotalGoals: Number((avgScored + avgConceded).toFixed(2)),
    over25Pct: Number(((over25Count / played) * 100).toFixed(1)),
    under25Pct: Number(((under25Count / played) * 100).toFixed(1)),
    recentOver25Count: over25Count,
    attackStrength: Number((avgScored / baseline).toFixed(2)),
    defenseStrength: Number((avgConceded / baseline).toFixed(2)),
    recentScores,
  };
}

async function computeTeamHistory(teamId: number, preferredVenue: 'home' | 'away') {
  const result = await fetchApiFootball('/fixtures', { team: String(teamId), last: '20', status: 'FT' }, 1_800_000);
  if (!result.ok) {
    return { venueStats: null, last10Overall: null, error: result };
  }
  const response = (Array.isArray(result.payload.response) ? result.payload.response : []) as Array<{
    goals?: { home?: number | null; away?: number | null };
    teams?: { home?: { id?: number }; away?: { id?: number } };
  }>;

  const last10Overall = summarizeMatches(response.slice(0, 10), teamId, 'overall');
  const venueOnly = response
    .filter((f) => (preferredVenue === 'home' ? f.teams?.home?.id === teamId : f.teams?.away?.id === teamId))
    .slice(0, 10);
  const venueStats = summarizeMatches(venueOnly, teamId, preferredVenue);

  return { venueStats, last10Overall, error: null };
}

function deduplicateAndSortFixtures<T extends { id: string; leagueId?: number | null; kickoffIso?: string | null }>(list: T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of list) {
    if (!item.id || item.id === '0' || seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  return unique.sort((a, b) => {
    const aPri = a.leagueId && PRIORITY_LEAGUE_IDS.has(a.leagueId) ? 0 : 1;
    const bPri = b.leagueId && PRIORITY_LEAGUE_IDS.has(b.leagueId) ? 0 : 1;
    if (aPri !== bPri) return aPri - bPri;
    const ta = a.kickoffIso ? Date.parse(a.kickoffIso) : Number.MAX_SAFE_INTEGER;
    const tb = b.kickoffIso ? Date.parse(b.kickoffIso) : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req, res) => {
    const fbCfg = getApiFootballConfig();
    const oddsCfg = getOddsApiConfig();
    res.json({
      ok: true,
      apiFootballConfigured: fbCfg.configured,
      apiFootballHostValid: fbCfg.hostValid,
      host: fbCfg.host,
      provider: 'API-Football',
      quotaRemaining: lastFootballQuotaRemaining,
      quotaLimit: lastFootballQuotaLimit,
      lastFootballStatus,
      oddsApiConfigured: oddsCfg.configured,
      oddsApiHostValid: oddsCfg.hostValid,
      oddsHost: oddsCfg.host,
      oddsQuotaRemaining: lastOddsQuotaRemaining,
      oddsQuotaUsed: lastOddsQuotaUsed,
      lastOddsStatus,
      serverTimeIst: formatIstNow(),
    });
  });

  app.get('/api/test-connection', async (_req, res) => {
    const result = await fetchApiFootball('/status', {}, 30_000, true);
    if (!result.ok) {
      res.status(result.httpStatus >= 400 ? result.httpStatus : 503).json(result);
      return;
    }

    const respObj = result.payload.response as
      | {
          subscription?: { plan?: string; active?: boolean; end?: string };
          requests?: { current?: number; limit_day?: number };
        }
      | undefined;

    res.json({
      ok: true,
      status: 'CONNECTED',
      host: getApiFootballConfig().host,
      plan: respObj?.subscription?.plan || 'Unknown',
      active: respObj?.subscription?.active ?? true,
      requestsToday: respObj?.requests?.current ?? null,
      dailyLimit: respObj?.requests?.limit_day ?? null,
      fetchedAtIst: result.fetchedAtIst,
    });
  });

  app.get('/api/test-odds', async (_req, res) => {
    const cfg = getOddsApiConfig();
    const result = await fetchOddsApi('/v4/sports', { all: 'false' }, 60_000, true);
    if (!result.ok) {
      res.status(result.httpStatus >= 400 ? result.httpStatus : 503).json(result);
      return;
    }
    const sports = Array.isArray(result.payload) ? result.payload : [];
    const soccerCount = sports.filter((s) => String((s as { key?: string }).key || '').startsWith('soccer_')).length;
    res.json({
      ok: true,
      status: 'CONNECTED',
      host: cfg.host,
      soccerLeaguesActive: soccerCount,
      quotaRemaining: lastOddsQuotaRemaining,
      quotaUsed: lastOddsQuotaUsed,
      fetchedAtIst: result.fetchedAtIst,
    });
  });

  app.get('/api/fixtures', async (req, res) => {
    const rawDate = String(req.query.date || '').trim();
    const refresh = req.query.refresh === '1';
    if (!DATE_RE.test(rawDate)) {
      res.status(400).json({
        ok: false,
        status: 'INVALID_REQUEST',
        message: 'Date must be YYYY-MM-DD (IST date).',
      });
      return;
    }

    // Fetch fixtures FIRST so HTTP 429/401/403 short-circuits immediately without wasting extra calls
    const fxResult = await fetchApiFootball('/fixtures', { date: rawDate, timezone: 'Asia/Kolkata' }, 900_000, refresh);
    const extOdds = await fetchExternalOddsEvents(false);

    if (!fxResult.ok) {
      res.json({
        ok: false,
        connected: false,
        status: 'DATA_UNAVAILABLE',
        errorType: fxResult.errorType,
        httpStatus: fxResult.httpStatus,
        source: 'API-Football',
        message: fxResult.message,
        hint: fxResult.hint,
        oddsStatus: extOdds.available ? 'CONNECTED' : 'ODDS UNAVAILABLE',
        oddsMessage: extOdds.statusMessage || (!getOddsApiConfig().configured ? 'ODDS_API_KEY not configured on server.' : null),
        strategiesRequiringOdds: ['Over 2.5 Pre-match (1.30–1.50)', "Under 2.5 Live 10'"],
        fetchedAtIst: fxResult.fetchedAtIst,
        quotaRemaining: lastFootballQuotaRemaining,
        quotaLimit: lastFootballQuotaLimit,
        fixtures: [],
      });
      return;
    }

    const fbOddsResult = await fetchApiFootball('/odds', { date: rawDate, timezone: 'Asia/Kolkata', bet: '5' }, 1_800_000, refresh);

    const oddsByFixture = new Map<number, { over25: number | null; under25: number | null; bookmaker: string | null; oddsSource: string | null }>();
    if (fbOddsResult.ok && Array.isArray(fbOddsResult.payload.response)) {
      for (const entry of fbOddsResult.payload.response) {
        const e = entry as { fixture?: { id?: number }; bookmakers?: unknown };
        if (typeof e.fixture?.id === 'number') {
          const parsed = extractOverUnderOdds(e.bookmakers, '2.5');
          if (parsed.over25 !== null || parsed.under25 !== null) {
            oddsByFixture.set(e.fixture.id, { ...parsed, oddsSource: 'API-Football' });
          }
        }
      }
    }

    const rawFixtures = Array.isArray(fxResult.payload.response) ? fxResult.payload.response : [];
    const mapped = rawFixtures.map((item) => {
      const f = item as {
        fixture?: {
          id?: number;
          date?: string;
          timestamp?: number;
          status?: { short?: string; long?: string; elapsed?: number | null };
        };
        league?: { id?: number; name?: string; country?: string; round?: string };
        teams?: { home?: { id?: number; name?: string }; away?: { id?: number; name?: string } };
        goals?: { home?: number | null; away?: number | null };
      };
      const id = f.fixture?.id ?? 0;
      const homeTeam = f.teams?.home?.name || 'Home Team';
      const awayTeam = f.teams?.away?.name || 'Away Team';
      const kickoffIso = f.fixture?.date || null;

      let odds = oddsByFixture.get(id) ?? { over25: null, under25: null, bookmaker: null, oddsSource: null };
      if (odds.over25 === null && odds.under25 === null && extOdds.available) {
        const matched = matchExternalOdds(extOdds.events, homeTeam, awayTeam, kickoffIso);
        if (matched.over25 !== null || matched.under25 !== null) {
          odds = { ...matched, oddsSource: getOddsApiConfig().host };
        }
      }

      return {
        id: String(id),
        kickoffIso,
        kickoffTimestamp: f.fixture?.timestamp || null,
        statusShort: f.fixture?.status?.short || 'NS',
        statusLong: f.fixture?.status?.long || 'Not Started',
        elapsed: typeof f.fixture?.status?.elapsed === 'number' ? f.fixture.status.elapsed : null,
        leagueId: f.league?.id ?? null,
        league: f.league?.name || 'Unknown League',
        country: f.league?.country || '',
        homeTeamId: f.teams?.home?.id ?? null,
        homeTeam,
        awayTeamId: f.teams?.away?.id ?? null,
        awayTeam,
        homeGoals: typeof f.goals?.home === 'number' ? f.goals.home : null,
        awayGoals: typeof f.goals?.away === 'number' ? f.goals.away : null,
        oddsOver25: odds.over25,
        oddsUnder25: odds.under25,
        bookmaker: odds.bookmaker,
        oddsSource: odds.oddsSource,
        homeStats: null,
        awayStats: null,
        source: odds.oddsSource && odds.oddsSource !== 'API-Football' ? `API-Football + ${odds.oddsSource}` : 'API-Football',
        lastUpdatedIst: fxResult.fetchedAtIst,
      };
    });

    // Deduplicate & prioritize top leagues including ISL (keep up to 500 fixtures — never cut off ISL)
    const fixtures = deduplicateAndSortFixtures(mapped).slice(0, 500);

    res.json({
      ok: true,
      connected: true,
      status: fixtures.length > 0 ? 'OK' : 'NO_FIXTURES',
      source: 'API-Football',
      cached: fxResult.cached,
      totalAvailable: mapped.length,
      oddsStatus: extOdds.available || oddsByFixture.size > 0 ? 'CONNECTED' : 'ODDS UNAVAILABLE',
      oddsMessage: extOdds.statusMessage || (!fbOddsResult.ok ? fbOddsResult.message : oddsByFixture.size === 0 ? 'ODDS UNAVAILABLE for this date.' : null),
      strategiesRequiringOdds: ['Over 2.5 Pre-match (1.30–1.50)', "Under 2.5 Live 10'"],
      fetchedAtIst: fxResult.fetchedAtIst,
      quotaRemaining: lastFootballQuotaRemaining,
      quotaLimit: lastFootballQuotaLimit,
      fixtures,
    });
  });

  app.get('/api/fixtures/live', async (req, res) => {
    const refresh = req.query.refresh === '1';
    // Fetch live fixtures FIRST so HTTP 429/401/403 short-circuits without burning odds calls
    const liveResult = await fetchApiFootball('/fixtures', { live: 'all', timezone: 'Asia/Kolkata' }, 60_000, refresh);
    if (!liveResult.ok) {
      res.json({
        ok: false,
        connected: false,
        status: 'DATA_UNAVAILABLE',
        errorType: liveResult.errorType,
        httpStatus: liveResult.httpStatus,
        source: 'API-Football',
        message: liveResult.message,
        hint: liveResult.hint,
        oddsStatus: getOddsApiConfig().configured ? 'CHECK_PENDING' : 'ODDS UNAVAILABLE',
        fetchedAtIst: liveResult.fetchedAtIst,
        quotaRemaining: lastFootballQuotaRemaining,
        quotaLimit: lastFootballQuotaLimit,
        fixtures: [],
      });
      return;
    }

    const [liveOddsRes, extOdds] = await Promise.all([
      fetchApiFootball('/odds/live', {}, 60_000, refresh),
      fetchExternalOddsEvents(false),
    ]);

    const liveOddsMap = new Map<number, { over25: number | null; under25: number | null; bookmaker: string | null }>();
    if (liveOddsRes.ok && Array.isArray(liveOddsRes.payload.response)) {
      for (const entry of liveOddsRes.payload.response) {
        const e = entry as { fixture?: { id?: number }; odds?: unknown };
        if (typeof e.fixture?.id === 'number') {
          liveOddsMap.set(e.fixture.id, extractLiveOverUnderOdds(e.odds));
        }
      }
    }

    const rawLive = Array.isArray(liveResult.payload.response) ? liveResult.payload.response : [];

    // Conserve free-plan quota: auto-fetch statistics only for up to 2 matches right inside the 9'-13' window
    const earlyIdsMissingStats = rawLive
      .filter((item) => {
        const f = item as { fixture?: { id?: number; status?: { elapsed?: number | null } }; statistics?: RawTeamStatistics[] };
        const el = f.fixture?.status?.elapsed;
        const hasStats = Array.isArray(f.statistics) && f.statistics.length > 0;
        return typeof el === 'number' && el >= 9 && el <= 13 && !hasStats && typeof f.fixture?.id === 'number';
      })
      .slice(0, 2)
      .map((item) => String((item as { fixture: { id: number } }).fixture.id));

    const extraStatsMap = new Map<string, RawTeamStatistics[]>();
    if (earlyIdsMissingStats.length > 0) {
      const statResults = await Promise.all(
        earlyIdsMissingStats.map(async (fid) => {
          const r = await fetchApiFootball('/fixtures/statistics', { fixture: fid }, 45_000, false);
          return { fid, r };
        })
      );
      for (const { fid, r } of statResults) {
        if (r.ok && Array.isArray(r.payload.response)) {
          extraStatsMap.set(fid, r.payload.response as RawTeamStatistics[]);
        }
      }
    }

    const mapped = rawLive.map((item) => {
      const f = item as {
        fixture?: {
          id?: number;
          date?: string;
          timestamp?: number;
          status?: { short?: string; long?: string; elapsed?: number | null };
        };
        league?: { id?: number; name?: string; country?: string };
        teams?: { home?: { id?: number; name?: string }; away?: { id?: number; name?: string } };
        goals?: { home?: number | null; away?: number | null };
        statistics?: RawTeamStatistics[];
      };
      const idNum = f.fixture?.id ?? 0;
      const idStr = String(idNum);
      const stats = (Array.isArray(f.statistics) && f.statistics.length > 0 ? f.statistics : extraStatsMap.get(idStr)) || undefined;
      const homeTeam = f.teams?.home?.name || 'Home Team';
      const awayTeam = f.teams?.away?.name || 'Away Team';
      const kickoffIso = f.fixture?.date || null;

      let odds = liveOddsMap.get(idNum) ?? { over25: null, under25: null, bookmaker: null };
      let oddsSource: string | null = odds.over25 !== null || odds.under25 !== null ? 'API-Football Live' : null;
      if (odds.under25 === null && extOdds.available) {
        const matched = matchExternalOdds(extOdds.events, homeTeam, awayTeam, kickoffIso);
        if (matched.under25 !== null || matched.over25 !== null) {
          odds = matched;
          oddsSource = getOddsApiConfig().host;
        }
      }

      return {
        id: idStr,
        kickoffIso,
        kickoffTimestamp: f.fixture?.timestamp || null,
        statusShort: f.fixture?.status?.short || 'LIVE',
        statusLong: f.fixture?.status?.long || 'In Play',
        elapsed: typeof f.fixture?.status?.elapsed === 'number' ? f.fixture.status.elapsed : null,
        leagueId: f.league?.id ?? null,
        league: f.league?.name || 'Unknown League',
        country: f.league?.country || '',
        homeTeamId: f.teams?.home?.id ?? null,
        homeTeam,
        awayTeamId: f.teams?.away?.id ?? null,
        awayTeam,
        homeGoals: typeof f.goals?.home === 'number' ? f.goals.home : null,
        awayGoals: typeof f.goals?.away === 'number' ? f.goals.away : null,
        oddsOver25: odds.over25,
        oddsUnder25: odds.under25,
        oddsUnder25Open: null,
        bookmaker: odds.bookmaker,
        oddsSource,
        liveStats: {
          totalShots: sumTeamStat(stats, 'Total Shots'),
          shotsOnTarget: sumTeamStat(stats, 'Shots on Goal'),
          attacks: sumTeamStat(stats, 'Attacks'),
          dangerousAttacks: sumTeamStat(stats, 'Dangerous Attacks'),
          corners: sumTeamStat(stats, 'Corner Kicks'),
          redCards: sumTeamStat(stats, 'Red Cards'),
          yellowCards: sumTeamStat(stats, 'Yellow Cards'),
        },
        source: 'API-Football Live',
        lastUpdatedIst: liveResult.fetchedAtIst,
      };
    });

    const fixtures = deduplicateAndSortFixtures(mapped);

    res.json({
      ok: true,
      connected: true,
      status: fixtures.length > 0 ? 'OK' : 'NO_LIVE_MATCHES',
      source: 'API-Football Live',
      cached: liveResult.cached,
      oddsStatus: extOdds.available ? 'CONNECTED' : liveOddsRes.ok ? 'API_FOOTBALL_LIVE_ODDS' : 'UNAVAILABLE',
      fetchedAtIst: liveResult.fetchedAtIst,
      quotaRemaining: lastFootballQuotaRemaining,
      fixtures,
    });
  });

  app.get('/api/fixture/:id/analysis', async (req, res) => {
    const fixtureId = String(req.params.id || '').trim();
    if (!NUMERIC_ID_RE.test(fixtureId)) {
      res.status(400).json({ ok: false, message: 'Invalid fixture ID.' });
      return;
    }

    const fxRes = await fetchApiFootball('/fixtures', { id: fixtureId, timezone: 'Asia/Kolkata' }, 120_000);
    if (!fxRes.ok) {
      res.status(fxRes.httpStatus >= 400 ? fxRes.httpStatus : 503).json(fxRes);
      return;
    }

    const first = Array.isArray(fxRes.payload.response) ? fxRes.payload.response[0] : null;
    if (!first) {
      res.status(404).json({ ok: false, status: 'DATA_UNAVAILABLE', message: 'Fixture not found.' });
      return;
    }

    const f = first as {
      fixture?: { id?: number; date?: string; status?: { elapsed?: number | null; short?: string } };
      teams?: { home?: { id?: number; name?: string }; away?: { id?: number; name?: string } };
      statistics?: RawTeamStatistics[];
    };

    const homeId = f.teams?.home?.id;
    const awayId = f.teams?.away?.id;

    const [homeHistory, awayHistory, oddsRes, liveStatsRes, extOdds] = await Promise.all([
      typeof homeId === 'number' ? computeTeamHistory(homeId, 'home') : Promise.resolve({ venueStats: null, last10Overall: null, error: null }),
      typeof awayId === 'number' ? computeTeamHistory(awayId, 'away') : Promise.resolve({ venueStats: null, last10Overall: null, error: null }),
      fetchApiFootball('/odds', { fixture: fixtureId, bet: '5' }, 1_800_000),
      fetchApiFootball('/fixtures/statistics', { fixture: fixtureId }, 60_000),
      fetchExternalOddsEvents(false),
    ]);

    const statsErrorObj = homeHistory.error || awayHistory.error;

    let odds = { over25: null as number | null, under25: null as number | null, bookmaker: null as string | null, oddsSource: null as string | null };
    if (oddsRes.ok && Array.isArray(oddsRes.payload.response) && oddsRes.payload.response[0]) {
      const o = oddsRes.payload.response[0] as { bookmakers?: unknown };
      const parsed = extractOverUnderOdds(o.bookmakers, '2.5');
      if (parsed.over25 !== null || parsed.under25 !== null) {
        odds = { ...parsed, oddsSource: 'API-Football' };
      }
    }

    if (odds.over25 === null && odds.under25 === null && extOdds.available && f.teams?.home?.name && f.teams?.away?.name) {
      const matched = matchExternalOdds(extOdds.events, f.teams.home.name, f.teams.away.name, f.fixture?.date || null);
      if (matched.over25 !== null || matched.under25 !== null) {
        odds = { ...matched, oddsSource: getOddsApiConfig().host };
      }
    }

    const rawStats =
      liveStatsRes.ok && Array.isArray(liveStatsRes.payload.response) && liveStatsRes.payload.response.length > 0
        ? (liveStatsRes.payload.response as RawTeamStatistics[])
        : f.statistics;

    res.json({
      ok: true,
      fixtureId,
      homeStats: homeHistory.venueStats,
      homeLast10: homeHistory.last10Overall,
      awayStats: awayHistory.venueStats,
      awayLast10: awayHistory.last10Overall,
      statsError: statsErrorObj ? statsErrorObj.message : null,
      statsErrorHint: statsErrorObj ? statsErrorObj.hint : null,
      oddsOver25: odds.over25,
      oddsUnder25: odds.under25,
      bookmaker: odds.bookmaker,
      oddsSource: odds.oddsSource,
      liveStats: {
        totalShots: sumTeamStat(rawStats, 'Total Shots'),
        shotsOnTarget: sumTeamStat(rawStats, 'Shots on Goal'),
        attacks: sumTeamStat(rawStats, 'Attacks'),
        dangerousAttacks: sumTeamStat(rawStats, 'Dangerous Attacks'),
        corners: sumTeamStat(rawStats, 'Corner Kicks'),
        redCards: sumTeamStat(rawStats, 'Red Cards'),
        yellowCards: sumTeamStat(rawStats, 'Yellow Cards'),
      },
      fetchedAtIst: fxRes.fetchedAtIst,
    });
  });

  // Frontend serving
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MatchEdge AI server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
