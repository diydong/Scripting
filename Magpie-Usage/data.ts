import { fetch } from "scripting"

// ============================================================
// Magpie 网关用量数据层（独立小组件 Magpie-Usage）
// 凭据仅存本机 Keychain，不硬编码任何服务器地址或密钥。
// ============================================================

export const KEY_ENDPOINT = "magpie_usage_widget_endpoint"
export const KEY_ADMIN_KEY = "magpie_usage_widget_admin_key"
export const STORAGE_CACHE_KEY = "magpie_usage_widget_cache_v1"
const FILE_CACHE_PATH =
  FileManager.appGroupDocumentsDirectory + "/magpie_usage_widget_cache.json"

export type MagpiePeriod = "today" | "7d" | "30d" | "all"
export type SortMetric = "tokens" | "cost" | "calls"

export interface DailyUsageItem {
  date: string // YYYY-MM-DD
  tokens: number
  cost: number
  calls: number
}

export interface ProviderUsageItem {
  id: string
  name: string
  calls: number
  errors: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  totalTokens: number
  cost: number
  credits: number
  unpriced: number
  sharePct: number
  /** 重试次数（provider_speeds.tries），远大于 calls 说明频繁 fallback */
  tries: number
  /** 被路由替换的次数（provider_speeds.swapped） */
  swapped: number
  /** 失败次数（provider_speeds.failed） */
  failed: number
  /** 平均首字延迟（秒），无样本时为 0 */
  ttftSec: number
  /** 解码速度 tps，无样本时为 0 */
  tps: number
}

export type ModelUsageItem = ProviderUsageItem

export interface MagpieDashboardData {
  status: "unconfigured" | "syncing" | "online" | "error"
  statusText: string
  errorMessage?: string
  period: MagpiePeriod
  totalTokens: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheHitPct: number
  calls: number
  errors: number
  successRatePct: number
  cost: number
  credits: number
  /** 未定价请求数（cost 因此偏低） */
  unpriced: number
  /** 未定价请求占比 % */
  unpricedPct: number
  /** 探测/测试流量次数（kind:provider_test 等，已从 calls 中剔除） */
  probeCalls: number
  /** 平均首字延迟 秒 */
  avgTtftSec: number
  /** 平均解码 tps */
  avgTps: number
  /** 慢请求占比 %（耗时 ≥ 5 分钟） */
  slowPct: number
  providers: ProviderUsageItem[]
  /** 按模型聚合（来自 by.model），同样按 tokens 降序 */
  models: ModelUsageItem[]
  dailyUsage: DailyUsageItem[]
  updatedAt: string
}

export const DEFAULT_MAGPIE_DATA: MagpieDashboardData = {
  status: "unconfigured",
  statusText: "未配置",
  period: "today",
  totalTokens: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheHitPct: 0,
  calls: 0,
  errors: 0,
  successRatePct: 100,
  cost: 0,
  credits: 0,
  unpriced: 0,
  unpricedPct: 0,
  probeCalls: 0,
  avgTtftSec: 0,
  avgTps: 0,
  slowPct: 0,
  providers: [],
  models: [],
  dailyUsage: [],
  updatedAt: "",
}

export function getMagpieConfig(): { endpoint: string; adminKey: string } {
  let endpoint = ""
  let adminKey = ""
  try {
    if (Keychain.contains(KEY_ENDPOINT)) endpoint = (Keychain.get(KEY_ENDPOINT) || "").trim()
    if (Keychain.contains(KEY_ADMIN_KEY)) adminKey = (Keychain.get(KEY_ADMIN_KEY) || "").trim()
  } catch {}
  return { endpoint, adminKey }
}

export function hasMagpieConfig(): boolean {
  const { endpoint, adminKey } = getMagpieConfig()
  return !!endpoint && !!adminKey
}

export function saveMagpieConfig(endpoint: string, adminKey: string) {
  Keychain.set(KEY_ENDPOINT, endpoint.trim(), { accessibility: "first_unlock_this_device" })
  if (adminKey.trim()) {
    Keychain.set(KEY_ADMIN_KEY, adminKey.trim(), { accessibility: "first_unlock_this_device" })
  } else {
    Keychain.remove(KEY_ADMIN_KEY)
  }
}

export function clearMagpieConfig() {
  try {
    Keychain.remove(KEY_ENDPOINT)
    Keychain.remove(KEY_ADMIN_KEY)
    Storage.remove(STORAGE_CACHE_KEY, { shared: true })
    Storage.remove(STORAGE_CACHE_KEY)
    if (FileManager.existsSync(FILE_CACHE_PATH)) {
      FileManager.removeSync(FILE_CACHE_PATH)
    }
  } catch {}
}

/** 解析管理台链接，例如 http://192.168.1.100:3430/?k=xxx */
export function parseMagpieLink(input: string): { endpoint: string; adminKey: string } {
  let raw = (input || "").trim()
  if (!raw) return { endpoint: "", adminKey: "" }
  if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`

  const m = raw.match(/^(https?:\/\/[^/?#]+)/i)
  let endpoint = m ? m[1] : raw
  endpoint = endpoint.replace(/\/v1\/?$/i, "").replace(/\/+$/i, "")

  let adminKey = ""
  const q = raw.match(/[?&](?:k|key|token|api_key|auth)=([^&#]+)/i)
  if (q) {
    try {
      adminKey = decodeURIComponent(q[1])
    } catch {
      adminKey = q[1]
    }
  }
  return { endpoint, adminKey }
}

export function normalizePeriod(raw?: string): MagpiePeriod {
  const p = (raw || "").trim().toLowerCase()
  if (p === "7d" || p === "week") return "7d"
  if (p === "30d" || p === "month") return "30d"
  if (p === "all") return "all"
  return "today"
}

export function periodLabel(period: MagpiePeriod): string {
  if (period === "7d") return "近 7 天"
  if (period === "30d") return "近 30 天"
  if (period === "all") return "全部累计"
  return "今日用量"
}

export function saveCachedData(data: MagpieDashboardData) {
  try {
    Storage.set(STORAGE_CACHE_KEY, data, { shared: true })
    Storage.set(STORAGE_CACHE_KEY, data)
    FileManager.writeAsStringSync(FILE_CACHE_PATH, JSON.stringify(data))
  } catch {}
}

export function getCachedData(): MagpieDashboardData {
  try {
    const fromStorage =
      Storage.get<MagpieDashboardData>(STORAGE_CACHE_KEY, { shared: true }) ||
      Storage.get<MagpieDashboardData>(STORAGE_CACHE_KEY)
    let fromFile: MagpieDashboardData | null = null
    if (FileManager.existsSync(FILE_CACHE_PATH)) {
      try {
        const txt = FileManager.readAsStringSync(FILE_CACHE_PATH)
        if (txt) fromFile = JSON.parse(txt)
      } catch {}
    }
    if (fromFile && Array.isArray(fromFile.providers)) {
      const tf = Date.parse(fromFile.updatedAt || "") || 0
      const ts = Date.parse(fromStorage?.updatedAt || "") || 0
      if (!fromStorage || tf >= ts) return { ...DEFAULT_MAGPIE_DATA, ...fromFile }
    }
    if (fromStorage && Array.isArray(fromStorage.providers)) {
      return { ...DEFAULT_MAGPIE_DATA, ...fromStorage }
    }
  } catch {}
  return DEFAULT_MAGPIE_DATA
}

function num(v: any): number {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

export function formatTokens(v: number): string {
  const x = Math.max(0, v)
  const trim = (s: string) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s)
  if (x >= 1_000_000_000) return `${trim((x / 1_000_000_000).toFixed(2))}B`
  if (x >= 1_000_000) return `${trim((x / 1_000_000).toFixed(2))}M`
  if (x >= 1_000) return `${trim((x / 1_000).toFixed(1))}K`
  return Math.round(x).toLocaleString()
}

export function formatCost(cost: number): string {
  const c = Math.max(0, cost)
  if (c === 0) return "$0.00"
  if (c < 0.01) return `$${c.toFixed(4)}`
  if (c < 1) return `$${c.toFixed(3)}`
  return `$${c.toFixed(2)}`
}

/** 兼容 Scripting 原生 res.cookies 与 Headers.get('set-cookie') 提取会话 Cookie */
function extractSessionCookie(res: any): string {
  try {
    if (Array.isArray(res?.cookies) && res.cookies.length > 0) {
      const pairs = res.cookies
        .filter((c: any) => c && c.name && c.value !== undefined)
        .map((c: any) => `${c.name}=${c.value}`)
      if (pairs.length > 0) return pairs.join("; ")
    }
  } catch {}
  try {
    const raw = res?.headers?.get?.("set-cookie") || res?.headers?.get?.("Set-Cookie") || ""
    if (raw) {
      return String(raw)
        .split(/,(?=[^ ;]+=)/)
        .map((part) => part.split(";")[0].trim())
        .filter(Boolean)
        .join("; ")
    }
  } catch {}
  return ""
}

async function loginAdminSession(
  base: string,
  adminKey: string
): Promise<{ cookie: string; error?: string }> {
  try {
    const loginUrl = `${base}/?k=${encodeURIComponent(adminKey)}`
    const res = await fetch(loginUrl, {
      method: "GET",
      timeout: 8,
      allowInsecureRequest: base.startsWith("http://"),
      handleRedirect: async () => null,
    })

    if (res.status === 401) {
      return { cookie: "", error: "401 鉴权失败（请确认填的是 3430 管理台密钥而非 3425 推理端口）" }
    }
    const cookie = extractSessionCookie(res)
    if (!cookie) {
      return { cookie: "", error: `未获取到登录 Cookie (HTTP ${res.status})` }
    }
    return { cookie }
  } catch (e: any) {
    return { cookie: "", error: `连接失败: ${e?.message || String(e)}` }
  }
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function parseDateKey(raw: any): string {
  if (raw === null || raw === undefined || raw === "") return ""
  if (typeof raw === "string") {
    const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/)
    if (m && raw.trim().length === 10) return m[1]
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) return toLocalDateKey(d)
    return m ? m[1] : ""
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw
    const d = new Date(ms)
    if (!Number.isNaN(d.getTime())) return toLocalDateKey(d)
  }
  return ""
}

function parseDailyUsage(json: any): DailyUsageItem[] {
  if (!json || typeof json !== "object") return []
  const map = new Map<string, DailyUsageItem>()

  const rawDaily: any[] | null =
    (Array.isArray(json?.by?.day) && json.by.day) ||
    (Array.isArray(json?.by?.date) && json.by.date) ||
    (Array.isArray(json?.daily) && json.daily) ||
    (Array.isArray(json?.days) && json.days) ||
    (Array.isArray(json?.series) && json.series) ||
    (Array.isArray(json?.timeline) && json.timeline) ||
    null

  if (rawDaily && rawDaily.length > 0) {
    for (const item of rawDaily) {
      const date = parseDateKey(item?.date ?? item?.day ?? item?.ts ?? item?.timestamp ?? item?.time)
      if (!date) continue
      const tokens =
        num(item?.input) + num(item?.output) + num(item?.cache_read) + num(item?.cache_write) ||
        num(item?.total_tokens) ||
        num(item?.tokens)
      const prev = map.get(date) || { date, tokens: 0, cost: 0, calls: 0 }
      prev.tokens += tokens
      prev.cost += num(item?.cost)
      prev.calls += num(item?.calls) || (tokens > 0 ? 1 : 0)
      map.set(date, prev)
    }
  } else {
    const rawRequests: any[] = Array.isArray(json?.requests)
      ? json.requests
      : Array.isArray(json?.items)
        ? json.items
        : Array.isArray(json?.records)
          ? json.records
          : []
    for (const r of rawRequests) {
      const date = parseDateKey(
        r?.ts ?? r?.timestamp ?? r?.created_at ?? r?.createdAt ?? r?.time ?? r?.date
      )
      if (!date) continue
      const tokens =
        num(r?.input) + num(r?.output) + num(r?.cache_read) + num(r?.cache_write) ||
        num(r?.total_tokens) ||
        num(r?.tokens)
      const prev = map.get(date) || { date, tokens: 0, cost: 0, calls: 0 }
      prev.tokens += tokens
      prev.cost += num(r?.cost)
      prev.calls += 1
      map.set(date, prev)
    }
  }

  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
}

function mergeDailyUsage(
  prevList: DailyUsageItem[],
  nextList: DailyUsageItem[],
  todayOverride?: { tokens: number; cost: number; calls: number }
): DailyUsageItem[] {
  const map = new Map<string, DailyUsageItem>()
  for (const item of prevList || []) {
    if (item?.date) map.set(item.date, { ...item })
  }
  for (const item of nextList || []) {
    if (item?.date) map.set(item.date, { ...item })
  }
  if (todayOverride) {
    const todayKey = toLocalDateKey(new Date())
    const existing = map.get(todayKey)
    if (!existing || todayOverride.tokens >= existing.tokens) {
      map.set(todayKey, {
        date: todayKey,
        tokens: todayOverride.tokens,
        cost: todayOverride.cost,
        calls: todayOverride.calls,
      })
    }
  }
  const sorted = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date))
  return sorted.slice(-120)
}

/**
 * 合并同一模型的地区/渠道变体，例如 deepseek-v4.1-flash 与 deepseek-v4.1-flash-sg
 * （悬浮着 "(SG)"、"-sg"、" · 后缀" 这类相同底层模型的多个条目）。
 */
function normalizeModelKey(id: string, name: string): string {
  let k = (id || name || "").toLowerCase().trim()
  // 去掉出处后缀
  k = k.split(" · ")[0]
  // 去掉括号内容，如 "(sg)"
  k = k.replace(/[(（][^)）]*[)）]/g, "")
  // 去掉地区/渠道尾缀
  k = k.replace(/[-_.\s]+(sg|us|eu|jp|hk|cn|global|intl|int)$/g, "")
  k = k.replace(/[-_.\s]+/g, "-").replace(/^-+|-+$/g, "")
  return k
}

function mergeModelRows(rows: any[]): any[] {
  const map = new Map<string, any>()
  for (const p of rows || []) {
    if (!p) continue
    const id = String(p.id || p.model || "")
    const name = String(p.name || p.model_name || id)
    const key = normalizeModelKey(id, name)
    if (!key) continue

    const tokens =
      num(p.input) + num(p.output) + num(p.cache_read) + num(p.cache_write) ||
      num(p.tokens)
    const timed = num(p.timed)
    const ttftMs = num(p.ttft_ms)
    const decodeMs = num(p.decode_ms)
    const decodeOut = num(p.decode_out)

    const prev = map.get(key)
    if (!prev) {
      map.set(key, {
        ...p,
        id: key,
        name: name.split(" · ")[0].replace(/\s*[(（][^)）]*[)）]\s*$/, ""),
        tokens,
        calls: num(p.calls),
        errors: num(p.errors),
        cost: num(p.cost),
        credits: num(p.credits),
        unpriced: num(p.unpriced),
        inp: num(p.input),
        out: num(p.output),
        cr: num(p.cache_read),
        cw: num(p.cache_write),
        timedAcc: timed,
        ttftAcc: ttftMs,
        decodeMsAcc: decodeMs,
        decodeOutAcc: decodeOut,
      })
    } else {
      prev.tokens += tokens
      prev.calls += num(p.calls)
      prev.errors += num(p.errors)
      prev.cost += num(p.cost)
      prev.credits += num(p.credits)
      prev.unpriced += num(p.unpriced)
      prev.inp += num(p.input)
      prev.out += num(p.output)
      prev.cr += num(p.cache_read)
      prev.cw += num(p.cache_write)
      prev.timedAcc += timed
      prev.ttftAcc += ttftMs
      prev.decodeMsAcc += decodeMs
      prev.decodeOutAcc += decodeOut
    }
  }

  // 回写为标准字段名，供 buildItems 读取
  return Array.from(map.values()).map((p: any) => {
    const timed = p.timedAcc || 0
    const decodeMs = p.decodeMsAcc || 0
    const decodeOut = p.decodeOutAcc || 0
    return {
      id: p.id,
      name: p.name,
      calls: p.calls,
      errors: p.errors,
      input: p.inp || 0,
      output: p.out || 0,
      cache_read: p.cr || 0,
      cache_write: p.cw || 0,
      tokens: p.tokens,
      cost: p.cost,
      credits: p.credits,
      unpriced: p.unpriced,
      timed,
      ttft_ms: p.ttftAcc || 0,
      decode_ms: decodeMs,
      decode_out: decodeOut,
      tps: decodeMs > 0 && decodeOut > 0 ? decodeOut / (decodeMs / 1000) : 0,
    }
  })
}

export function parseUsagePayload(json: any, period: MagpiePeriod): MagpieDashboardData | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null

  const rawCalls = num(json.calls)
  const errors = num(json.errors)
  const input = num(json.input)
  const output = num(json.output)
  const cacheRead = num(json.cache_read)
  const cacheWrite = num(json.cache_write)
  const cacheUnknown = num(json.cache_unknown)
  const cost = num(json.cost)
  const credits = num(json.credits)
  const unpriced = num(json.unpriced)
  const totalTokens = input + output + cacheRead + cacheWrite

  // ── 探活/内部测试流量（网关自己打的 provider_test、健康检查）──
  const agentRows: any[] = Array.isArray(json?.by?.agent) ? json.by.agent : []
  let probeCalls = 0
  for (const a of agentRows) {
    const id = String(a?.id || "").toLowerCase()
    if (id === "magpie" || id === "node") probeCalls += num(a?.calls)
  }
  if (probeCalls > rawCalls) probeCalls = rawCalls
  const calls = Math.max(0, rawCalls - probeCalls)

  const prompt = Math.max(0, input + cacheRead + cacheWrite - cacheUnknown)
  const cacheHitPct = prompt > 0 ? Math.max(0, Math.min(100, (cacheRead / prompt) * 100)) : 0
  const successRatePct =
    rawCalls > 0 ? Math.max(0, Math.min(100, ((rawCalls - errors) / rawCalls) * 100)) : 100
  const unpricedPct = rawCalls > 0 ? Math.min(100, (unpriced / rawCalls) * 100) : 0

  // ── 性能：首字延迟与解码速度 ──
  const timed = num(json.timed)
  const ttftMs = num(json.ttft_ms)
  const avgTtftSec = timed > 0 && ttftMs > 0 ? ttftMs / timed / 1000 : 0
  const decodeMs = num(json.decode_ms)
  const decodeOut = num(json.decode_out)
  const avgTps = decodeMs > 0 && decodeOut > 0 ? decodeOut / (decodeMs / 1000) : 0

  // ── 慢请求占比：rates.s 是「秒 → 次数」直方图 ──
  let slowPct = 0
  try {
    const hist = json?.rates?.s
    if (hist && typeof hist === "object") {
      let total = 0
      let slow = 0
      for (const k of Object.keys(hist)) {
        const sec = Number(k)
        const cnt = num((hist as any)[k])
        if (!Number.isFinite(sec)) continue
        total += cnt
        if (sec >= 300) slow += cnt
      }
      if (total > 0) slowPct = (slow / total) * 100
    }
  } catch {}

  // ── 重试/故障切换（provider_speeds 里才有 tries / swapped / failed）──
  const speedRows: any[] = Array.isArray(json?.provider_speeds) ? json.provider_speeds : []
  const speedMap = new Map<string, any>()
  for (const s of speedRows) {
    const pid = String(s?.provider || "")
    if (pid) speedMap.set(pid, s)
  }

  const rawProviders: any[] = Array.isArray(json?.by?.provider)
    ? json.by.provider
    : Array.isArray(json?.providers)
      ? json.providers
      : []

  const buildItems = (
    rows: any[],
    fallbackName: string,
    usePoviderSpeeds: boolean
  ): ProviderUsageItem[] => {
    const list: ProviderUsageItem[] = (rows || []).map((p: any) => {
      const pIn = num(p.input)
      const pOut = num(p.output)
      const pCacheRead = num(p.cache_read)
      const pCacheWrite = num(p.cache_write)
      const pTokens = pIn + pOut + pCacheRead + pCacheWrite || num(p.tokens)
      const pid = String(p.id || p.provider || p.model || "unknown")
      const pidName = String(p.name || p.provider_name || "")
      const speed = usePoviderSpeeds
        ? speedMap.get(pid) || speedMap.get(pidName) || null
        : null
      const pTimed = num(p.timed)
      const pTtftMs = num(p.ttft_ms)

      return {
        id: pid,
        name: pidName || pid || fallbackName,
        calls: num(p.calls),
        errors: num(p.errors),
        input: pIn,
        output: pOut,
        cacheRead: pCacheRead,
        cacheWrite: pCacheWrite,
        totalTokens: pTokens,
        cost: num(p.cost),
        credits: num(p.credits),
        unpriced: num(p.unpriced),
        tries: num(speed?.tries) || num(p.calls),
        swapped: num(speed?.swapped),
        failed: num(speed?.failed),
        ttftSec: pTimed > 0 && pTtftMs > 0 ? pTtftMs / pTimed / 1000 : 0,
        tps: num(p.tps),
        sharePct: 0,
      }
    })

    // 按总 Tokens 降序，其次按费用与请求数排序
    list.sort(
      (a, b) =>
        b.totalTokens - a.totalTokens || b.cost - a.cost || b.calls - a.calls
    )

    const sumTokens = list.reduce((acc, it) => acc + it.totalTokens, 0) || totalTokens
    const sumCalls = list.reduce((acc, it) => acc + it.calls, 0) || calls
    for (const it of list) {
      if (sumTokens > 0) {
        it.sharePct = Math.round((it.totalTokens / sumTokens) * 1000) / 10
      } else if (sumCalls > 0) {
        it.sharePct = Math.round((it.calls / sumCalls) * 1000) / 10
      }
    }
    return list
  }

  const items = buildItems(rawProviders, "未知供应商", true)
  const modelItems = buildItems(
    mergeModelRows(Array.isArray(json?.by?.model) ? json.by.model : []),
    "未知模型",
    false
  )

  return {
    status: "online",
    statusText: "在线",
    period,
    totalTokens,
    inputTokens: input,
    outputTokens: output,
    cacheReadTokens: cacheRead,
    cacheHitPct: Math.round(cacheHitPct * 10) / 10,
    calls,
    errors,
    successRatePct: Math.round(successRatePct * 10) / 10,
    cost,
    credits,
    unpriced,
    unpricedPct: Math.round(unpricedPct * 10) / 10,
    probeCalls,
    avgTtftSec: Math.round(avgTtftSec * 10) / 10,
    avgTps: Math.round(avgTps),
    slowPct: Math.round(slowPct * 10) / 10,
    providers: items,
    models: modelItems,
    dailyUsage: parseDailyUsage(json),
    updatedAt: new Date().toISOString(),
  }
}

export async function refreshMagpieUsage(
  periodInput?: string
): Promise<MagpieDashboardData> {
  const period = normalizePeriod(periodInput)
  const { endpoint, adminKey } = getMagpieConfig()
  const base = endpoint.replace(/\/+$/, "")

  if (!base || !adminKey) {
    const uncfg: MagpieDashboardData = {
      ...DEFAULT_MAGPIE_DATA,
      period,
      updatedAt: new Date().toISOString(),
    }
    saveCachedData(uncfg)
    return uncfg
  }

  const prev = getCachedData()
  const auth = await loginAdminSession(base, adminKey)
  if (!auth.cookie) {
    const failed: MagpieDashboardData = {
      ...prev,
      status: "error",
      statusText: "连接异常",
      errorMessage: auth.error || "登录会话失败",
      period,
      updatedAt: new Date().toISOString(),
    }
    saveCachedData(failed)
    return failed
  }

  try {
    const usageUrl = `${base}/api/usage/requests?period=${encodeURIComponent(period)}&limit=1`
    const historyUrl = `${base}/api/usage/requests?period=all&limit=1000`
    const [res, historyRes] = await Promise.all([
      fetch(usageUrl, {
        method: "GET",
        headers: { Accept: "application/json", Cookie: auth.cookie },
        timeout: 12,
        allowInsecureRequest: base.startsWith("http://"),
      }),
      period === "all"
        ? Promise.resolve(null)
        : fetch(historyUrl, {
            method: "GET",
            headers: { Accept: "application/json", Cookie: auth.cookie },
            timeout: 12,
            allowInsecureRequest: base.startsWith("http://"),
          }).catch(() => null),
    ])

    if (!res.ok) {
      const failed: MagpieDashboardData = {
        ...prev,
        status: "error",
        statusText: `HTTP ${res.status}`,
        errorMessage: `用量接口返回状态码 ${res.status}`,
        period,
        updatedAt: new Date().toISOString(),
      }
      saveCachedData(failed)
      return failed
    }

    const json = await res.json().catch(() => null)
    const parsed = parseUsagePayload(json, period)
    if (!parsed) {
      const failed: MagpieDashboardData = {
        ...prev,
        status: "error",
        statusText: "数据异常",
        errorMessage: "返回内容不是有效的 JSON 统计结构",
        period,
        updatedAt: new Date().toISOString(),
      }
      saveCachedData(failed)
      return failed
    }

    let historyDaily: DailyUsageItem[] = []
    if (period === "all") {
      const allRes = await fetch(historyUrl, {
        method: "GET",
        headers: { Accept: "application/json", Cookie: auth.cookie },
        timeout: 12,
        allowInsecureRequest: base.startsWith("http://"),
      }).catch(() => null)
      if (allRes?.ok) {
        const allJson = await allRes.json().catch(() => null)
        historyDaily = parseDailyUsage(allJson)
      }
    } else if (historyRes?.ok) {
      const historyJson = await historyRes.json().catch(() => null)
      historyDaily = parseDailyUsage(historyJson)
    }

    const mergedDaily = mergeDailyUsage(
      prev.dailyUsage || [],
      historyDaily.length > 0 ? historyDaily : parsed.dailyUsage,
      period === "today"
        ? { tokens: parsed.totalTokens, cost: parsed.cost, calls: parsed.calls }
        : undefined
    )
    parsed.dailyUsage = mergedDaily

    saveCachedData(parsed)
    return parsed
  } catch (e: any) {
    const failed: MagpieDashboardData = {
      ...prev,
      status: "error",
      statusText: "请求失败",
      errorMessage: e?.message || String(e),
      period,
      updatedAt: new Date().toISOString(),
    }
    saveCachedData(failed)
    return failed
  }
}
