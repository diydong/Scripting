export type BasicWeight = "off" | "low" | "standard" | "priority"
export type RegionWeight =
  | "balanced"
  | "off"
  | "chinese_first"
  | "western_first"
  | "asia_first"
export type RatingWeight = "low" | "standard" | "priority" | "strong"

export interface Top7Config {
  baseUrl: string
  token: string
  /** 留空时自动从 MoviePilot 的 /api/v1/system/setting/TMDB_API_KEY 读取 */
  tmdbKey: string
  /** 留空时自动从 MoviePilot 读取，默认 api.tmdb.org */
  tmdbApiDomain: string
  /** 本地数据缓存有效期（分钟） */
  cacheTtl: number
  followingWeight: BasicWeight
  airedWeight: BasicWeight
  regionWeight: RegionWeight
  ratingWeight: RatingWeight
  seasonFinaleBoostEnabled: boolean
  seasonFinaleWeight: BasicWeight
  includeMovies: boolean
  movieRecentDays: number
  movieWeight: BasicWeight
  /** 手动开启「透明背景」：不绘制任何底色，让壁纸透出来 */
  transparentBackground: boolean
}

export const DEFAULT_CONFIG: Top7Config = {
  baseUrl: "",
  token: "",
  tmdbKey: "",
  tmdbApiDomain: "",
  cacheTtl: 60,
  followingWeight: "standard",
  airedWeight: "standard",
  regionWeight: "balanced",
  ratingWeight: "standard",
  seasonFinaleBoostEnabled: true,
  seasonFinaleWeight: "standard",
  includeMovies: true,
  movieRecentDays: 7,
  movieWeight: "standard",
  transparentBackground: false
}

export const BASIC_WEIGHT_OPTIONS: { value: BasicWeight; label: string }[] = [
  { value: "off", label: "关闭 (+0)" },
  { value: "low", label: "较低 (+6)" },
  { value: "standard", label: "标准 (+10)" },
  { value: "priority", label: "优先 (+16)" }
]

export const AIRED_WEIGHT_OPTIONS: { value: BasicWeight; label: string }[] = [
  { value: "off", label: "关闭 (+0)" },
  { value: "low", label: "较低 (+3)" },
  { value: "standard", label: "标准 (+5)" },
  { value: "priority", label: "优先 (+7)" }
]

export const REGION_WEIGHT_OPTIONS: { value: RegionWeight; label: string }[] = [
  { value: "balanced", label: "默认均衡" },
  { value: "off", label: "不参与排序" },
  { value: "chinese_first", label: "华语优先" },
  { value: "western_first", label: "欧美优先" },
  { value: "asia_first", label: "日韩亚洲优先" }
]

export const RATING_WEIGHT_OPTIONS: { value: RatingWeight; label: string }[] = [
  { value: "low", label: "较低 (×0.6)" },
  { value: "standard", label: "标准 (×1.0)" },
  { value: "priority", label: "优先 (×1.5)" },
  { value: "strong", label: "强优先 (×2.0)" }
]

export interface SubscribeRecord {
  id?: number
  name?: string | null
  poster?: string | null
  vote?: number | null
  tmdbid?: number | null
  type?: string | null
  season?: number | null
  total_episode?: number | null
  lack_episode?: number | null
}

export interface ScoreDetail {
  region: number
  following: number
  finale: number
  rating: number
  aired: number
  movie?: number
}

export interface RankedItem {
  tmdbid: number
  name: string
  poster: string | null
  posterFilePath: string | null
  vote: number
  mediaType: "tv" | "movie"
  isFollowing: boolean
  airDate: string | null
  releaseDate: string | null
  releaseKind: "digital" | "physical" | null
  originCountry: string[]
  firstAirDate: string | null
  isSeasonFinale: boolean
  oldEndedFinale: boolean
  statusLabel: string | null
  score: number
  scoreDetail: ScoreDetail
}

export interface Top7Payload {
  updatedAt: number
  totalSubscribes: number
  tvCount: number
  movieCount: number
  displayableCount: number
  top7ByScore: RankedItem[]
  top7ForText: RankedItem[]
}

export interface LoadTop7Result {
  payload: Top7Payload | null
  fromCache: boolean
  stale: boolean
  error?: string
}
