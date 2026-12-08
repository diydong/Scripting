import { Path, fetch } from "scripting"
import {
  FINAL_LIMIT,
  calculateScore,
  compareItemsForText,
  formatMovieTimeLabel,
  getTodayDayMs,
  isDisplayableItem,
  isOldEndedFinale,
  isSeasonFinaleWithinWindow,
  parseDayMs,
  selectDisplayEpisode,
  selectUpcomingEpisode,
  type TmdbEpisodeLike,
  type TmdbSeasonLike
} from "./scoring"
import {
  DEFAULT_CONFIG,
  type BasicWeight,
  type LoadTop7Result,
  type RankedItem,
  type RatingWeight,
  type RegionWeight,
  type SubscribeRecord,
  type Top7Config,
  type Top7Payload
} from "./types"

const DATA_DIR = Path.join(
  FileManager.appGroupDocumentsDirectory,
  "moviepilot_top7"
)
const CONFIG_PATH = Path.join(DATA_DIR, "config.json")
const PAYLOAD_CACHE_PATH = Path.join(DATA_DIR, "payload_cache.json")
const POSTERS_DIR = Path.join(DATA_DIR, "posters")
const TMDB_META_CACHE_PATH = Path.join(DATA_DIR, "tmdb_meta.json")
const MEDIA_META_CACHE_PATH = Path.join(DATA_DIR, "media_meta_cache.json")

const TMDB_CONCURRENCY = 6
const MP_MEDIA_CONCURRENCY = 4
const TV_META_TTL_MS = 4 * 60 * 60 * 1000
const MOVIE_META_TTL_MS = 12 * 60 * 60 * 1000
const BASIC_WEIGHT_SET = new Set<BasicWeight>(["off", "low", "standard", "priority"])
const REGION_WEIGHT_SET = new Set<RegionWeight>([
  "balanced",
  "off",
  "chinese_first",
  "western_first",
  "asia_first"
])
const RATING_WEIGHT_SET = new Set<RatingWeight>([
  "low",
  "standard",
  "priority",
  "strong"
])

async function ensureDirs(): Promise<void> {
  if (!(await FileManager.exists(DATA_DIR))) {
    await FileManager.createDirectory(DATA_DIR, true)
  }
  if (!(await FileManager.exists(POSTERS_DIR))) {
    await FileManager.createDirectory(POSTERS_DIR, true)
  }
}

export function normalizeBaseUrl(value: string | null | undefined): string {
  return String(value ?? "").trim().replace(/\/+$/, "")
}

export function isValidBaseUrl(value: string): boolean {
  return /^https?:\/\/.+/i.test(value)
}

function parseBasicWeight(value: unknown, fallback: BasicWeight): BasicWeight {
  const s = String(value ?? "").trim() as BasicWeight
  return BASIC_WEIGHT_SET.has(s) ? s : fallback
}

function parseRegionWeight(value: unknown, fallback: RegionWeight): RegionWeight {
  const s = String(value ?? "").trim() as RegionWeight
  return REGION_WEIGHT_SET.has(s) ? s : fallback
}

function parseRatingWeight(value: unknown, fallback: RatingWeight): RatingWeight {
  const s = String(value ?? "").trim() as RatingWeight
  return RATING_WEIGHT_SET.has(s) ? s : fallback
}

function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  const parsed = Math.trunc(Number(value))
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

export function normalizeConfig(raw: Partial<Top7Config> | null | undefined): Top7Config {
  const src = raw ?? {}
  return {
    baseUrl: normalizeBaseUrl(src.baseUrl),
    token: String(src.token ?? "").trim(),
    tmdbKey: String(src.tmdbKey ?? "").trim(),
    tmdbApiDomain: String(src.tmdbApiDomain ?? "")
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, ""),
    cacheTtl: clampInt(src.cacheTtl, DEFAULT_CONFIG.cacheTtl, 1, 1440),
    followingWeight: parseBasicWeight(
      src.followingWeight,
      DEFAULT_CONFIG.followingWeight
    ),
    airedWeight: parseBasicWeight(src.airedWeight, DEFAULT_CONFIG.airedWeight),
    regionWeight: parseRegionWeight(src.regionWeight, DEFAULT_CONFIG.regionWeight),
    ratingWeight: parseRatingWeight(src.ratingWeight, DEFAULT_CONFIG.ratingWeight),
    seasonFinaleBoostEnabled:
      src.seasonFinaleBoostEnabled === undefined
        ? DEFAULT_CONFIG.seasonFinaleBoostEnabled
        : Boolean(src.seasonFinaleBoostEnabled),
    seasonFinaleWeight: parseBasicWeight(
      src.seasonFinaleWeight,
      DEFAULT_CONFIG.seasonFinaleWeight
    ),
    includeMovies:
      src.includeMovies === undefined
        ? DEFAULT_CONFIG.includeMovies
        : Boolean(src.includeMovies),
    movieRecentDays: clampInt(
      src.movieRecentDays,
      DEFAULT_CONFIG.movieRecentDays,
      1,
      90
    ),
    movieWeight: parseBasicWeight(src.movieWeight, DEFAULT_CONFIG.movieWeight),
    transparentBackground:
      src.transparentBackground === undefined
        ? DEFAULT_CONFIG.transparentBackground
        : Boolean(src.transparentBackground)
  }
}

export function isConfigReady(config: Top7Config | null): config is Top7Config {
  return Boolean(config && isValidBaseUrl(config.baseUrl) && config.token)
}

export async function readConfig(): Promise<Top7Config | null> {
  if (!(await FileManager.exists(CONFIG_PATH))) {
    return null
  }
  try {
    const raw = await FileManager.readAsString(CONFIG_PATH)
    const parsed = JSON.parse(raw) as Partial<Top7Config>
    const normalized = normalizeConfig(parsed)
    return isConfigReady(normalized) ? normalized : null
  } catch {
    return null
  }
}

export async function writeConfig(config: Partial<Top7Config>): Promise<Top7Config> {
  await ensureDirs()
  const normalized = normalizeConfig(config)
  await FileManager.writeAsString(
    CONFIG_PATH,
    JSON.stringify(normalized, null, 2)
  )
  return normalized
}

export async function deleteConfig(): Promise<void> {
  if (await FileManager.exists(CONFIG_PATH)) {
    await FileManager.remove(CONFIG_PATH)
  }
  await clearLocalCache()
}

export async function clearLocalCache(): Promise<void> {
  for (const path of [
    PAYLOAD_CACHE_PATH,
    TMDB_META_CACHE_PATH,
    MEDIA_META_CACHE_PATH
  ]) {
    if (await FileManager.exists(path)) {
      await FileManager.remove(path)
    }
  }
  if (await FileManager.exists(POSTERS_DIR)) {
    await FileManager.remove(POSTERS_DIR)
  }
}

function formatLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function nextRefreshDate(config: Top7Config | null): Date {
  const minutes = config?.cacheTtl ?? DEFAULT_CONFIG.cacheTtl
  const byTtl = Date.now() + Math.max(5, minutes) * 60 * 1000
  // 对齐次日 00:01，避免跨零点后小组件长时间停留在昨天的「今日/明天」榜单
  const now = new Date()
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    1,
    0,
    0
  ).getTime()
  return new Date(Math.min(byTtl, nextMidnight))
}

/* ------------------------------------------------------------------ */
/* 网络层：MoviePilot + TMDB                                           */
/* ------------------------------------------------------------------ */

async function fetchMpSetting(
  config: Top7Config,
  key: string
): Promise<string | null> {
  try {
    const res = await fetch(
      `${config.baseUrl}/api/v1/system/setting/${encodeURIComponent(key)}`,
      {
        method: "GET",
        timeout: 8,
        allowInsecureRequest: true,
        headers: { "X-API-KEY": config.token }
      }
    )
    if (!res.ok) return null
    const json = (await res.json()) as {
      success?: boolean
      data?: { value?: unknown }
    }
    const val = json?.data?.value
    return typeof val === "string" && val.trim() ? val.trim() : null
  } catch {
    return null
  }
}

async function resolveTmdbCredentials(config: Top7Config): Promise<{
  apiKey: string
  apiDomain: string
}> {
  let apiKey = config.tmdbKey.trim()
  let apiDomain = config.tmdbApiDomain.trim()

  if (apiKey && apiDomain) {
    return { apiKey, apiDomain }
  }

  // 尝试读取缓存的 MP TMDB 配置（24 小时有效，减少每次刷新额外请求）
  try {
    if (await FileManager.exists(TMDB_META_CACHE_PATH)) {
      const cached = JSON.parse(
        await FileManager.readAsString(TMDB_META_CACHE_PATH)
      ) as {
        baseUrl?: string
        apiKey?: string
        apiDomain?: string
        savedAt?: number
      }
      if (
        cached.baseUrl === config.baseUrl &&
        cached.savedAt &&
        Date.now() - cached.savedAt < 24 * 60 * 60 * 1000
      ) {
        if (!apiKey && cached.apiKey) apiKey = cached.apiKey
        if (!apiDomain && cached.apiDomain) apiDomain = cached.apiDomain
      }
    }
  } catch {
    // ignore cache parse error
  }

  if (!apiKey || !apiDomain) {
    const [remoteKey, remoteDomain] = await Promise.all([
      apiKey ? Promise.resolve(apiKey) : fetchMpSetting(config, "TMDB_API_KEY"),
      apiDomain
        ? Promise.resolve(apiDomain)
        : fetchMpSetting(config, "TMDB_API_DOMAIN")
    ])
    if (!apiKey && remoteKey) apiKey = remoteKey
    if (!apiDomain && remoteDomain) apiDomain = remoteDomain

    if (apiKey) {
      await ensureDirs()
      await FileManager.writeAsString(
        TMDB_META_CACHE_PATH,
        JSON.stringify({
          baseUrl: config.baseUrl,
          apiKey,
          apiDomain: apiDomain || "api.tmdb.org",
          savedAt: Date.now()
        })
      )
    }
  }

  if (!apiKey) {
    throw new Error(
      "未获取到 TMDB API Key（MoviePilot 未返回，请在配置页手动填写）"
    )
  }

  return {
    apiKey,
    apiDomain: apiDomain || "api.tmdb.org"
  }
}

async function fetchSubscribes(config: Top7Config): Promise<SubscribeRecord[]> {
  const res = await fetch(`${config.baseUrl}/api/v1/subscribe/`, {
    method: "GET",
    timeout: 12,
    allowInsecureRequest: true,
    headers: {
      "X-API-KEY": config.token,
      Accept: "application/json"
    }
  })

  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 120)
    throw new Error(
      detail
        ? `MoviePilot 订阅接口异常 (${res.status}): ${detail}`
        : `MoviePilot 订阅接口异常 (HTTP ${res.status})`
    )
  }

  const data = await res.json()
  if (!Array.isArray(data)) {
    throw new Error("MoviePilot 返回的订阅列表格式异常")
  }
  return data as SubscribeRecord[]
}

async function tmdbGetJson(
  apiDomain: string,
  path: string,
  params: Record<string, string>
): Promise<Record<string, unknown> | null> {
  const query = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&")
  const url = `https://${apiDomain}${path}?${query}`
  try {
    const res = await fetch(url, {
      method: "GET",
      timeout: 7,
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache"
      }
    })
    if (!res.ok) return null
    const data = await res.json()
    return data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

interface TvMetaResult {
  ok: boolean
  airDate: string | null
  originCountry: string[]
  firstAirDate: string | null
  isSeasonFinale: boolean
  oldEndedFinale: boolean
  statusLabel: string | null
}

interface MovieMetaResult {
  ok: boolean
  releaseDate: string | null
  releaseKind: "digital" | "physical" | null
  originCountry: string[]
}

interface TvMetaCacheEntry {
  fetchedAt: number
  dayKey: string
  airDate: string | null
  originCountry: string[]
  firstAirDate: string | null
  isSeasonFinale: boolean
  oldEndedFinale: boolean
  statusLabel: string | null
}

interface MovieMetaCacheEntry {
  fetchedAt: number
  dayKey: string
  releaseDate: string | null
  releaseKind: "digital" | "physical" | null
  originCountry: string[]
}

interface MediaMetaCache {
  tv: Record<string, TvMetaCacheEntry>
  movie: Record<string, MovieMetaCacheEntry>
}

async function readMediaMetaCache(): Promise<MediaMetaCache> {
  if (!(await FileManager.exists(MEDIA_META_CACHE_PATH))) {
    return { tv: {}, movie: {} }
  }
  try {
    const raw = await FileManager.readAsString(MEDIA_META_CACHE_PATH)
    const parsed = JSON.parse(raw) as Partial<MediaMetaCache>
    return {
      tv: parsed?.tv && typeof parsed.tv === "object" ? parsed.tv : {},
      movie: parsed?.movie && typeof parsed.movie === "object" ? parsed.movie : {}
    }
  } catch {
    return { tv: {}, movie: {} }
  }
}

async function writeMediaMetaCache(cache: MediaMetaCache): Promise<void> {
  await ensureDirs()
  await FileManager.writeAsString(MEDIA_META_CACHE_PATH, JSON.stringify(cache))
}

function tvCacheKey(tmdbid: number, season: number | null | undefined): string {
  const s = season === null || season === undefined ? "any" : String(Math.trunc(Number(season)))
  return `${tmdbid}_s${s}`
}

function isMetaEntryFresh(
  entry: { fetchedAt?: number; dayKey?: string } | undefined,
  ttlMs: number,
  todayKey: string,
  nowMs: number
): boolean {
  if (!entry || !entry.fetchedAt || entry.dayKey !== todayKey) return false
  return nowMs - entry.fetchedAt < ttlMs
}

function shouldSkipSeasonQuery(
  seasonNumber: number | null | undefined,
  nextEpisode: TmdbEpisodeLike | null,
  lastEpisode: TmdbEpisodeLike | null,
  seasons: TmdbSeasonLike[],
  todayMs: number
): boolean {
  if (seasonNumber === null || seasonNumber === undefined) return true
  const sNum = Math.trunc(Number(seasonNumber))
  if (!Number.isFinite(sNum)) return true

  // 1. next_episode_to_air 已指向目标季且在今天及以后播出，无需再查 /season/{n}
  if (nextEpisode && Number(nextEpisode.season_number) === sNum) {
    const nextDay = parseDayMs(nextEpisode.air_date)
    if (nextDay !== null && nextDay >= todayMs) {
      return true
    }
  }

  // 2. 没有待播集且 last_episode 已达到目标季总集数（该季已播完），无需再查 /season/{n}
  if (!nextEpisode && lastEpisode && Number(lastEpisode.season_number) === sNum) {
    const epNum = Number(lastEpisode.episode_number)
    const targetSeason = seasons.find((s) => Number(s?.season_number) === sNum)
    const epCount = Number(targetSeason?.episode_count ?? 0)
    if (
      Number.isFinite(epNum) &&
      Number.isFinite(epCount) &&
      epCount > 0 &&
      epNum >= epCount
    ) {
      return true
    }
  }

  return false
}

async function fetchUpcomingEpisodeFromSeason(
  apiDomain: string,
  apiKey: string,
  tmdbid: number,
  seasonNumber: number | null | undefined,
  todayMs: number
): Promise<TmdbEpisodeLike | null> {
  if (seasonNumber === null || seasonNumber === undefined) return null
  const sNum = Math.trunc(Number(seasonNumber))
  if (!Number.isFinite(sNum)) return null

  for (const language of ["zh-CN", "en-US"]) {
    const seasonData = await tmdbGetJson(
      apiDomain,
      `/3/tv/${tmdbid}/season/${sNum}`,
      {
        api_key: apiKey,
        language
      }
    )
    const episodes = Array.isArray(seasonData?.episodes)
      ? (seasonData.episodes as TmdbEpisodeLike[])
      : []
    const ep = selectUpcomingEpisode(episodes, todayMs)
    // TMDB 不同 language 的 CDN 缓存刷新节奏不同，en-US 常比 zh-CN 更早更新，
    // 因此 zh-CN 未找到未来集时必须继续回退查 en-US
    if (ep) return ep
  }
  return null
}

async function fetchTvDetails(
  apiDomain: string,
  apiKey: string,
  tmdbid: number,
  seasonNumber: number | null | undefined,
  todayMs: number
): Promise<TvMetaResult> {
  const data = await tmdbGetJson(apiDomain, `/3/tv/${tmdbid}`, {
    api_key: apiKey,
    language: "zh-CN"
  })

  if (!data) {
    return {
      ok: false,
      airDate: null,
      originCountry: [],
      firstAirDate: null,
      isSeasonFinale: false,
      oldEndedFinale: false,
      statusLabel: null
    }
  }

  let nextEpisode = (data.next_episode_to_air as TmdbEpisodeLike | null) ?? null
  const lastEpisode =
    (data.last_episode_to_air as TmdbEpisodeLike | null) ?? null
  const seasons = Array.isArray(data.seasons)
    ? (data.seasons as TmdbSeasonLike[])
    : []

  if (
    !shouldSkipSeasonQuery(seasonNumber, nextEpisode, lastEpisode, seasons, todayMs)
  ) {
    const seasonEpisode = await fetchUpcomingEpisodeFromSeason(
      apiDomain,
      apiKey,
      tmdbid,
      seasonNumber,
      todayMs
    )
    if (seasonEpisode) {
      nextEpisode = seasonEpisode
    }
  }

  const displayEpisode = selectDisplayEpisode(nextEpisode, lastEpisode, todayMs)
  const airDate = displayEpisode?.air_date ?? null
  const oldEnded = isOldEndedFinale(nextEpisode, lastEpisode, seasons, todayMs)
  const statusLabel = oldEnded ? "已播" : null
  const isFinale =
    oldEnded ||
    isSeasonFinaleWithinWindow(airDate, displayEpisode, seasons, todayMs)

  const originCountry = Array.isArray(data.origin_country)
    ? (data.origin_country.filter((c) => typeof c === "string") as string[])
    : []

  return {
    ok: true,
    airDate,
    originCountry,
    firstAirDate: typeof data.first_air_date === "string" ? data.first_air_date : null,
    isSeasonFinale: isFinale,
    oldEndedFinale: oldEnded,
    statusLabel
  }
}

interface MpReleaseDateItem {
  type?: number
  date?: string
  release_date?: string
  iso_code?: string
}

interface MpMediaDetail {
  title?: string | null
  original_title?: string | null
  tmdb_id?: number | null
  release_dates?: MpReleaseDateItem[] | null
  origin_country?: string[] | null
  production_countries?: { iso_3166_1?: string }[] | null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 电影发行日期走 MoviePilot 内部识别缓存接口（/api/v1/media/tmdb:{id}?type_name=电影），
 * 与原插件 MediaChain().async_recognize_media 口径完全一致，且 0 次直连 TMDB。
 */
async function fetchMovieReleaseFromMp(
  config: Top7Config,
  tmdbid: number,
  todayMs: number
): Promise<MovieMetaResult> {
  const url = `${config.baseUrl}/api/v1/media/tmdb:${tmdbid}?type_name=${encodeURIComponent("电影")}`
  let data: MpMediaDetail | null = null

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        timeout: 8,
        allowInsecureRequest: true,
        headers: {
          "X-API-KEY": config.token,
          Accept: "application/json"
        }
      })
      if (res.ok) {
        const parsed = (await res.json()) as MpMediaDetail | null
        if (
          parsed &&
          typeof parsed === "object" &&
          (parsed.title || parsed.tmdb_id || parsed.original_title)
        ) {
          data = parsed
          break
        }
      }
    } catch {
      // retry once on transient LAN socket reset
    }
    if (attempt === 0) {
      await sleep(150)
    }
  }

  if (!data) {
    return { ok: false, releaseDate: null, releaseKind: null, originCountry: [] }
  }

  type Candidate = {
    releaseType: 4 | 5
    dateStr: string
    dayMs: number
  }

  const byType: Record<4 | 5, Candidate[]> = { 4: [], 5: [] }

  for (const entry of Array.isArray(data.release_dates) ? data.release_dates : []) {
    if (!entry || typeof entry !== "object") continue
    const rType = entry.type
    if (rType !== 4 && rType !== 5) continue
    const dateStr = String(entry.date ?? entry.release_date ?? "").slice(0, 10)
    const dayMs = parseDayMs(dateStr)
    if (dayMs !== null) {
      byType[rType].push({ releaseType: rType, dateStr, dayMs })
    }
  }

  // 对齐 MoviePilot 详情页口径：每种发行类型先取全局最早一条，再筛选未过期的最近一次
  const upcoming: Candidate[] = []
  for (const rType of [4, 5] as const) {
    const pool = byType[rType]
    if (pool.length === 0) continue
    let earliest = pool[0]
    for (let i = 1; i < pool.length; i++) {
      if (pool[i].dayMs < earliest.dayMs) {
        earliest = pool[i]
      }
    }
    if (earliest.dayMs >= todayMs) {
      upcoming.push(earliest)
    }
  }

  let originCountry: string[] = []
  if (Array.isArray(data.origin_country) && data.origin_country.length > 0) {
    originCountry = data.origin_country.filter(
      (c): c is string => typeof c === "string" && c.length > 0
    )
  } else if (Array.isArray(data.production_countries)) {
    originCountry = data.production_countries
      .map((c) => c?.iso_3166_1)
      .filter((c): c is string => typeof c === "string" && c.length > 0)
  }

  if (upcoming.length === 0) {
    return { ok: true, releaseDate: null, releaseKind: null, originCountry }
  }

  upcoming.sort((a, b) => {
    if (a.dayMs !== b.dayMs) return a.dayMs - b.dayMs
    return (a.releaseType === 4 ? 0 : 1) - (b.releaseType === 4 ? 0 : 1)
  })

  const chosen = upcoming[0]
  return {
    ok: true,
    releaseDate: chosen.dateStr,
    releaseKind: chosen.releaseType === 4 ? "digital" : "physical",
    originCountry
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return []
  const results = new Array<R>(items.length)
  let cursor = 0

  async function runWorker() {
    while (cursor < items.length) {
      const idx = cursor++
      results[idx] = await worker(items[idx])
    }
  }

  const count = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: count }, () => runWorker()))
  return results
}

/* ------------------------------------------------------------------ */
/* 海报缓存（使用 w342，3x 屏下既清晰又严控 WidgetKit 内存）           */
/* ------------------------------------------------------------------ */

function optimizePosterUrl(url: string): string {
  // TMDB 常见返回 w500 或 original；小组件每张海报宽约 80pt (240px@3x)，w342 最均衡
  return url.replace(
    /(https?:\/\/[^/]+\/t\/p\/)(original|w500|w780)(\/)/i,
    "$1w342$3"
  )
}

function posterFilename(item: RankedItem): string {
  const raw = `${item.mediaType}_${item.tmdbid}_${item.poster ?? ""}`
  let hash = 2166136261
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const hex = (hash >>> 0).toString(16).padStart(8, "0")
  return `${item.mediaType}_${item.tmdbid}_${hex}.jpg`
}

async function ensurePosterCached(item: RankedItem): Promise<string | null> {
  if (!item.poster) return null
  await ensureDirs()
  const filename = posterFilename(item)
  const filePath = Path.join(POSTERS_DIR, filename)

  if (await FileManager.exists(filePath)) {
    return filePath
  }

  const urls = Array.from(
    new Set([optimizePosterUrl(item.poster), item.poster])
  )

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: "GET",
        timeout: 10,
        allowInsecureRequest: true
      })
      if (!res.ok) continue
      const data = await res.data()
      if (!UIImage.fromData(data)) continue
      await FileManager.writeAsData(filePath, data)
      return filePath
    } catch {
      // try fallback URL
    }
  }

  return null
}

async function pruneUnusedPosters(activePaths: Set<string>): Promise<void> {
  try {
    if (!(await FileManager.exists(POSTERS_DIR))) return
    const entries = await FileManager.readDirectory(POSTERS_DIR)
    for (const name of entries) {
      const fullPath = Path.join(POSTERS_DIR, name)
      if (!activePaths.has(fullPath)) {
        await FileManager.remove(fullPath).catch(() => {})
      }
    }
  } catch {
    // non-fatal
  }
}

/* ------------------------------------------------------------------ */
/* 主流程：拉取、评分、排序、缓存                                      */
/* ------------------------------------------------------------------ */

export async function readCachedPayload(): Promise<Top7Payload | null> {
  if (!(await FileManager.exists(PAYLOAD_CACHE_PATH))) {
    return null
  }
  try {
    const raw = await FileManager.readAsString(PAYLOAD_CACHE_PATH)
    const parsed = JSON.parse(raw) as Top7Payload
    if (!parsed || !Array.isArray(parsed.top7ByScore)) return null
    return parsed
  } catch {
    return null
  }
}

function isPayloadFresh(payload: Top7Payload, config: Top7Config): boolean {
  const ttlMs = Math.max(1, config.cacheTtl) * 60 * 1000
  const now = new Date()
  // 跨自然日即刻失效，避免次日仍沿用昨日的筛选和得分
  if (formatLocalDayKey(new Date(payload.updatedAt)) !== formatLocalDayKey(now)) {
    return false
  }
  return now.getTime() - payload.updatedAt < ttlMs
}

export async function fetchAndBuildTop7(
  config: Top7Config,
  options?: { bypassMetaCache?: boolean }
): Promise<Top7Payload> {
  const now = new Date()
  const nowMs = now.getTime()
  const todayMs = getTodayDayMs(now)
  const todayKey = formatLocalDayKey(now)
  const bypassMetaCache = Boolean(options?.bypassMetaCache)

  const [subscribes, metaCache] = await Promise.all([
    fetchSubscribes(config),
    readMediaMetaCache()
  ])

  const tvSubs = subscribes.filter(
    (s) => s.type === "电视剧" && typeof s.tmdbid === "number" && s.tmdbid > 0
  )

  const movieSubs: SubscribeRecord[] = []
  if (config.includeMovies) {
    const seen = new Set<number>()
    for (const sub of subscribes) {
      if (
        sub.type !== "电影" ||
        typeof sub.tmdbid !== "number" ||
        sub.tmdbid <= 0
      ) {
        continue
      }
      if (seen.has(sub.tmdbid)) continue
      seen.add(sub.tmdbid)
      movieSubs.push(sub)
    }
  }

  // 仅当存在未命中本地元数据缓存的剧集时才获取 TMDB 凭据（电影完全走 MP 内部缓存，不耗 TMDB）
  const needsTmdbFetch = tvSubs.some((sub) => {
    if (bypassMetaCache) return true
    const key = tvCacheKey(Number(sub.tmdbid), sub.season)
    return !isMetaEntryFresh(metaCache.tv[key], TV_META_TTL_MS, todayKey, nowMs)
  })
  const tmdbCreds = needsTmdbFetch ? await resolveTmdbCredentials(config) : null

  const nextTvCache: Record<string, TvMetaCacheEntry> = {}
  const nextMovieCache: Record<string, MovieMetaCacheEntry> = {}

  const [tvItems, movieItems] = await Promise.all([
    mapWithConcurrency(tvSubs, TMDB_CONCURRENCY, async (sub): Promise<RankedItem> => {
      const tmdbid = Number(sub.tmdbid)
      const cacheKey = tvCacheKey(tmdbid, sub.season)
      const prevEntry = metaCache.tv[cacheKey]
      let entry: TvMetaCacheEntry

      if (
        !bypassMetaCache &&
        prevEntry &&
        isMetaEntryFresh(prevEntry, TV_META_TTL_MS, todayKey, nowMs)
      ) {
        entry = prevEntry
      } else {
        const fetched = tmdbCreds
          ? await fetchTvDetails(
              tmdbCreds.apiDomain,
              tmdbCreds.apiKey,
              tmdbid,
              sub.season,
              todayMs
            )
          : {
              ok: false,
              airDate: null,
              originCountry: [],
              firstAirDate: null,
              isSeasonFinale: false,
              oldEndedFinale: false,
              statusLabel: null
            }

        if (fetched.ok) {
          entry = {
            fetchedAt: nowMs,
            dayKey: todayKey,
            airDate: fetched.airDate,
            originCountry: fetched.originCountry,
            firstAirDate: fetched.firstAirDate,
            isSeasonFinale: fetched.isSeasonFinale,
            oldEndedFinale: fetched.oldEndedFinale,
            statusLabel: fetched.statusLabel
          }
        } else if (prevEntry) {
          // 网络偶发失败时回退旧缓存，不覆盖为失败空数据
          entry = prevEntry
        } else {
          entry = {
            fetchedAt: 0,
            dayKey: "",
            airDate: null,
            originCountry: [],
            firstAirDate: null,
            isSeasonFinale: false,
            oldEndedFinale: false,
            statusLabel: null
          }
        }
      }

      if (entry.fetchedAt > 0) {
        nextTvCache[cacheKey] = entry
      }

      const totalEp = Number(sub.total_episode ?? 0)
      const lackEp = Number(sub.lack_episode ?? 0)
      const isFollowing =
        Number.isFinite(totalEp) &&
        Number.isFinite(lackEp) &&
        totalEp - lackEp > 0

      const baseItem: Omit<RankedItem, "score" | "scoreDetail"> = {
        tmdbid,
        name: String(sub.name ?? "未知剧集"),
        poster: sub.poster ? String(sub.poster) : null,
        posterFilePath: null,
        vote: Number(sub.vote ?? 0) || 0,
        mediaType: "tv",
        isFollowing,
        airDate: entry.airDate,
        releaseDate: null,
        releaseKind: null,
        originCountry: entry.originCountry,
        firstAirDate: entry.firstAirDate,
        isSeasonFinale: entry.isSeasonFinale,
        oldEndedFinale: entry.oldEndedFinale,
        statusLabel: entry.statusLabel
      }
      const { score, detail } = calculateScore(baseItem, config, todayMs)
      return { ...baseItem, score, scoreDetail: detail }
    }),
    mapWithConcurrency(
      movieSubs,
      MP_MEDIA_CONCURRENCY,
      async (sub): Promise<RankedItem> => {
        const tmdbid = Number(sub.tmdbid)
        const cacheKey = String(tmdbid)
        const prevEntry = metaCache.movie[cacheKey]
        let entry: MovieMetaCacheEntry

        if (
          !bypassMetaCache &&
          prevEntry &&
          isMetaEntryFresh(prevEntry, MOVIE_META_TTL_MS, todayKey, nowMs)
        ) {
          entry = prevEntry
        } else {
          const fetched = await fetchMovieReleaseFromMp(config, tmdbid, todayMs)
          if (fetched.ok) {
            entry = {
              fetchedAt: nowMs,
              dayKey: todayKey,
              releaseDate: fetched.releaseDate,
              releaseKind: fetched.releaseKind,
              originCountry: fetched.originCountry
            }
          } else if (prevEntry) {
            entry = prevEntry
          } else {
            entry = {
              fetchedAt: 0,
              dayKey: "",
              releaseDate: null,
              releaseKind: null,
              originCountry: []
            }
          }
        }

        if (entry.fetchedAt > 0) {
          nextMovieCache[cacheKey] = entry
        }

        const baseItem: Omit<RankedItem, "score" | "scoreDetail"> = {
          tmdbid,
          name: String(sub.name ?? "未知电影"),
          poster: sub.poster ? String(sub.poster) : null,
          posterFilePath: null,
          vote: Number(sub.vote ?? 0) || 0,
          mediaType: "movie",
          isFollowing: false,
          airDate: null,
          releaseDate: entry.releaseDate,
          releaseKind: entry.releaseKind,
          originCountry: entry.originCountry,
          firstAirDate: null,
          isSeasonFinale: false,
          oldEndedFinale: false,
          statusLabel: formatMovieTimeLabel(entry.releaseDate, todayMs)
        }
        const { score, detail } = calculateScore(baseItem, config, todayMs)
        return { ...baseItem, score, scoreDetail: detail }
      }
    )
  ])

  const enriched = [...tvItems, ...movieItems]
  const displayable = enriched.filter((item) =>
    isDisplayableItem(item, config, todayMs)
  )
  displayable.sort((a, b) => b.score - a.score)

  const top7ByScore = displayable.slice(0, FINAL_LIMIT)

  // 并发拉取并缓存 Top7 海报
  const posterPaths = await Promise.all(
    top7ByScore.map((item) => ensurePosterCached(item))
  )
  const activePosterSet = new Set<string>()
  top7ByScore.forEach((item, idx) => {
    item.posterFilePath = posterPaths[idx]
    if (posterPaths[idx]) activePosterSet.add(posterPaths[idx]!)
  })

  const top7ForText = [...top7ByScore].sort(compareItemsForText)

  const payload: Top7Payload = {
    updatedAt: Date.now(),
    totalSubscribes: subscribes.length,
    tvCount: tvSubs.length,
    movieCount: movieSubs.length,
    displayableCount: displayable.length,
    top7ByScore,
    top7ForText
  }

  await ensureDirs()
  await Promise.all([
    FileManager.writeAsString(PAYLOAD_CACHE_PATH, JSON.stringify(payload)),
    writeMediaMetaCache({ tv: nextTvCache, movie: nextMovieCache })
  ])
  await pruneUnusedPosters(activePosterSet)

  return payload
}

export async function loadTop7WithCache(
  config: Top7Config,
  options?: { forceRefresh?: boolean }
): Promise<LoadTop7Result> {
  const forceRefresh = Boolean(options?.forceRefresh)
  const cached = await readCachedPayload()

  if (!forceRefresh && cached && isPayloadFresh(cached, config)) {
    return { payload: cached, fromCache: true, stale: false }
  }

  try {
    const fresh = await fetchAndBuildTop7(config, {
      bypassMetaCache: forceRefresh
    })
    return { payload: fresh, fromCache: false, stale: false }
  } catch (e) {
    if (cached) {
      return {
        payload: cached,
        fromCache: true,
        stale: true,
        error: String(e)
      }
    }
    return {
      payload: null,
      fromCache: false,
      stale: false,
      error: String(e)
    }
  }
}

export async function loadPosterImageMap(
  items: RankedItem[]
): Promise<Record<string, UIImage>> {
  const map: Record<string, UIImage> = {}
  for (const item of items) {
    const key = `${item.mediaType}_${item.tmdbid}`
    if (!item.posterFilePath || map[key]) continue
    try {
      if (await FileManager.exists(item.posterFilePath)) {
        const img = UIImage.fromFile(item.posterFilePath)
        if (img) {
          map[key] = img
        }
      }
    } catch {
      // ignore broken file
    }
  }
  return map
}
