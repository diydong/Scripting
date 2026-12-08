import type {
  BasicWeight,
  RankedItem,
  RatingWeight,
  RegionWeight,
  ScoreDetail,
  Top7Config
} from "./types"

export const FINAL_LIMIT = 7
export const SEASON_FINALE_LOOKBACK_DAYS = 1
export const SEASON_FINALE_LOOKAHEAD_DAYS = 2

const FOLLOWING_SCORES: Record<BasicWeight, number> = {
  off: 0,
  low: 6,
  standard: 10,
  priority: 16
}

const AIRED_SCORES: Record<BasicWeight, number> = {
  off: 0,
  low: 3,
  standard: 5,
  priority: 7
}

const SEASON_FINALE_SCORES: Record<BasicWeight, number> = {
  off: 0,
  low: 6,
  standard: 10,
  priority: 16
}

const RATING_MULTIPLIERS: Record<RatingWeight, number> = {
  low: 0.6,
  standard: 1,
  priority: 1.5,
  strong: 2
}

const REGION_SCORES: Record<
  RegionWeight,
  { chinese: number; western: number; asia: number }
> = {
  balanced: { chinese: 8, western: 10, asia: 9 },
  off: { chinese: 0, western: 0, asia: 0 },
  chinese_first: { chinese: 14, western: 7, asia: 8 },
  western_first: { chinese: 7, western: 14, asia: 8 },
  asia_first: { chinese: 7, western: 8, asia: 14 }
}

const CHINESE_COUNTRIES = new Set(["CN", "TW", "HK"])
const WESTERN_COUNTRIES = new Set([
  "US",
  "FR",
  "GB",
  "DE",
  "ES",
  "IT",
  "NL",
  "PT",
  "RU",
  "UK"
])
const ASIA_COUNTRIES = new Set(["JP", "KP", "KR", "TH", "IN", "SG"])

const MS_PER_DAY = 86_400_000

/** 获取本地时区当天 00:00 的日序号（以 UTC 午夜毫秒表示，避免夏令时偏差） */
export function getTodayDayMs(now: Date = new Date()): number {
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
}

/** 将 YYYY-MM-DD（或 ISO 字符串前缀）解析为日序号毫秒，非法返回 null */
export function parseDayMs(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null
  const text = String(dateStr).slice(0, 10)
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

export function daysFromToday(
  dateStr: string | null | undefined,
  todayMs: number = getTodayDayMs()
): number | null {
  const dayMs = parseDayMs(dateStr)
  if (dayMs === null) return null
  return Math.round((dayMs - todayMs) / MS_PER_DAY)
}

export function isSeasonFinaleWindowDate(
  airDate: string | null | undefined,
  todayMs: number = getTodayDayMs()
): boolean {
  const diff = daysFromToday(airDate, todayMs)
  return (
    diff !== null &&
    diff >= -SEASON_FINALE_LOOKBACK_DAYS &&
    diff <= SEASON_FINALE_LOOKAHEAD_DAYS
  )
}

export interface TmdbEpisodeLike {
  air_date?: string | null
  episode_number?: number | null
  season_number?: number | null
  episode_type?: string | null
}

export interface TmdbSeasonLike {
  season_number?: number | null
  episode_count?: number | null
}

export function isFinaleEpisodeType(
  episode: TmdbEpisodeLike | null | undefined
): boolean {
  return String(episode?.episode_type ?? "").toLowerCase() === "finale"
}

export function selectDisplayEpisode(
  nextEpisode: TmdbEpisodeLike | null | undefined,
  lastEpisode: TmdbEpisodeLike | null | undefined,
  todayMs: number = getTodayDayMs()
): TmdbEpisodeLike | null {
  if (nextEpisode) return nextEpisode
  if (lastEpisode && isSeasonFinaleWindowDate(lastEpisode.air_date, todayMs)) {
    return lastEpisode
  }
  return null
}

export function selectUpcomingEpisode(
  episodes: TmdbEpisodeLike[] | null | undefined,
  todayMs: number = getTodayDayMs()
): TmdbEpisodeLike | null {
  let best: { episode: TmdbEpisodeLike; dayMs: number } | null = null
  for (const episode of episodes ?? []) {
    const dayMs = parseDayMs(episode?.air_date)
    if (dayMs !== null && dayMs >= todayMs) {
      if (!best || dayMs < best.dayMs) {
        best = { episode, dayMs }
      }
    }
  }
  return best ? best.episode : null
}

export function isEpisodeSeasonFinale(
  episode: TmdbEpisodeLike | null | undefined,
  seasons: TmdbSeasonLike[] | null | undefined
): boolean {
  if (!episode) return false
  if (isFinaleEpisodeType(episode)) return true

  const seasonNumber = Number(episode.season_number)
  const episodeNumber = Number(episode.episode_number)
  if (!Number.isFinite(seasonNumber) || !Number.isFinite(episodeNumber)) {
    return false
  }

  for (const season of seasons ?? []) {
    const sNum = Number(season?.season_number)
    if (!Number.isFinite(sNum) || sNum !== seasonNumber) continue
    const episodeCount = Number(season?.episode_count ?? 0)
    return Number.isFinite(episodeCount) && episodeCount > 0 && episodeNumber >= episodeCount
  }

  return false
}

export function isSeasonFinaleWithinWindow(
  airDate: string | null | undefined,
  episode: TmdbEpisodeLike | null | undefined,
  seasons: TmdbSeasonLike[] | null | undefined,
  todayMs: number = getTodayDayMs()
): boolean {
  return (
    isSeasonFinaleWindowDate(airDate, todayMs) &&
    isEpisodeSeasonFinale(episode, seasons)
  )
}

export function isOldEndedFinale(
  nextEpisode: TmdbEpisodeLike | null | undefined,
  lastEpisode: TmdbEpisodeLike | null | undefined,
  seasons: TmdbSeasonLike[] | null | undefined,
  todayMs: number = getTodayDayMs()
): boolean {
  const lastAirDate = lastEpisode?.air_date
  return Boolean(
    !nextEpisode &&
      lastEpisode &&
      lastAirDate &&
      isEpisodeSeasonFinale(lastEpisode, seasons) &&
      !isSeasonFinaleWindowDate(lastAirDate, todayMs)
  )
}

export function getCountryScore(
  originCountry: string[] | null | undefined,
  regionWeight: RegionWeight
): number {
  if (!Array.isArray(originCountry) || originCountry.length === 0) {
    return 0
  }
  const region = REGION_SCORES[regionWeight] ?? REGION_SCORES.balanced
  for (const code of originCountry) {
    if (CHINESE_COUNTRIES.has(code)) return region.chinese
  }
  for (const code of originCountry) {
    if (WESTERN_COUNTRIES.has(code)) return region.western
  }
  for (const code of originCountry) {
    if (ASIA_COUNTRIES.has(code)) return region.asia
  }
  return 0
}

export function calculateScore(
  item: Omit<RankedItem, "score" | "scoreDetail">,
  config: Top7Config,
  todayMs: number = getTodayDayMs()
): { score: number; detail: ScoreDetail } {
  const followingWeight =
    FOLLOWING_SCORES[config.followingWeight] ?? FOLLOWING_SCORES.standard
  const airedWeight = AIRED_SCORES[config.airedWeight] ?? AIRED_SCORES.standard
  const ratingMultiplier =
    RATING_MULTIPLIERS[config.ratingWeight] ?? RATING_MULTIPLIERS.standard
  const finaleWeight =
    SEASON_FINALE_SCORES[config.seasonFinaleWeight] ??
    SEASON_FINALE_SCORES.standard
  const movieWeight =
    FOLLOWING_SCORES[config.movieWeight] ?? FOLLOWING_SCORES.standard

  const detail: ScoreDetail = {
    region: getCountryScore(item.originCountry, config.regionWeight),
    following: 0,
    finale: 0,
    rating: (item.vote || 0) * ratingMultiplier,
    aired: 0
  }

  if (item.isFollowing) {
    detail.following = followingWeight
  }

  if (config.seasonFinaleBoostEnabled && item.isSeasonFinale) {
    detail.finale = finaleWeight
  }

  if (item.mediaType === "movie") {
    const releaseDay = parseDayMs(item.releaseDate)
    if (releaseDay !== null) {
      const daysUntil = Math.round((releaseDay - todayMs) / MS_PER_DAY)
      if (daysUntil >= 0 && daysUntil <= config.movieRecentDays) {
        detail.movie = movieWeight
        if (daysUntil <= 1) {
          detail.aired = airedWeight
        } else if (daysUntil <= 4) {
          detail.aired = Math.min(airedWeight, AIRED_SCORES.standard)
        } else if (daysUntil <= 7) {
          detail.aired = Math.min(airedWeight, AIRED_SCORES.low)
        }
      }
    }
  } else {
    const airDay = parseDayMs(item.airDate)
    if (airDay !== null && airDay >= todayMs) {
      detail.aired = airedWeight
    }
  }

  const score =
    detail.region +
    detail.following +
    detail.finale +
    detail.rating +
    detail.aired +
    (detail.movie ?? 0)

  return { score, detail }
}

export function isDisplayableItem(
  item: Pick<
    RankedItem,
    "mediaType" | "releaseDate" | "airDate" | "isSeasonFinale"
  >,
  config: Top7Config,
  todayMs: number = getTodayDayMs()
): boolean {
  if (item.mediaType === "movie") {
    const releaseDay = parseDayMs(item.releaseDate)
    if (releaseDay === null) return false
    const daysUntil = Math.round((releaseDay - todayMs) / MS_PER_DAY)
    return daysUntil >= 0 && daysUntil <= config.movieRecentDays
  }

  const airDay = parseDayMs(item.airDate)
  if (airDay === null) return false
  if (airDay >= todayMs) return true
  return Boolean(
    item.isSeasonFinale && isSeasonFinaleWindowDate(item.airDate, todayMs)
  )
}

export function compareItemsForText(a: RankedItem, b: RankedItem): number {
  const keyOf = (item: RankedItem): [number, number] => {
    if (item.mediaType === "movie") {
      const releaseDay = parseDayMs(item.releaseDate)
      if (releaseDay !== null) return [1, releaseDay]
    }
    if (item.oldEndedFinale) {
      return [0, Number.NEGATIVE_INFINITY]
    }
    const airDay = parseDayMs(item.airDate)
    if (airDay !== null) {
      return [1, airDay]
    }
    return [3, Number.POSITIVE_INFINITY]
  }

  const [pa, da] = keyOf(a)
  const [pb, db] = keyOf(b)
  if (pa !== pb) return pa - pb
  if (da !== db) return da - db
  return b.score - a.score
}

export function formatTvTimeLabel(
  airDate: string | null | undefined,
  todayMs: number = getTodayDayMs()
): string {
  const diff = daysFromToday(airDate, todayMs)
  if (diff === null) return "待定"
  if (diff === 0) return "今日"
  if (diff === 1) return "明天"
  if (diff === 2) return "后天"
  if (diff > 2) return `${diff}天后`
  return "已播"
}

export function formatMovieTimeLabel(
  releaseDate: string | null | undefined,
  todayMs: number = getTodayDayMs()
): string {
  const diff = daysFromToday(releaseDate, todayMs)
  if (diff === null) return "待定"
  if (diff === 0) return "今日"
  if (diff === 1) return "明天"
  if (diff === 2) return "后天"
  if (diff > 2) return `${diff}天后`
  if (diff === -1) return "昨日"
  return `${-diff}天前`
}

export function getDisplayStatusLabel(
  item: RankedItem,
  todayMs: number = getTodayDayMs()
): string {
  if (item.mediaType === "movie") {
    return formatMovieTimeLabel(item.releaseDate, todayMs)
  }
  if (item.statusLabel) return item.statusLabel
  return formatTvTimeLabel(item.airDate, todayMs)
}

export function formatScoreBreakdown(detail: ScoreDetail): string {
  const parts = [
    `地区 ${detail.region.toFixed(0)}`,
    `追更 ${detail.following.toFixed(0)}`,
    `季终 ${detail.finale.toFixed(0)}`,
    `评分 ${detail.rating.toFixed(1)}`,
    `待播 ${detail.aired.toFixed(0)}`
  ]
  if (detail.movie) {
    parts.push(`电影 ${detail.movie.toFixed(0)}`)
  }
  return parts.join(" · ")
}
