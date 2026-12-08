// ============================================================
// 中国联通（CUCC）独立数据层
// - 兼容 10010v4 实时接口、BoxJS (@ChinaUnicom.10010v4.cookie / ZayiaComponentService) 与手动 Cookie
// - 默认采用与 Scriptable (ChinaUnicom_2024.js) 一致的 queryUserInfoSeven 口径
// - 可选切换为仅统计通用流量（queryOcsPackageFlowLeftContentRevisedInJune）
// ============================================================
import { Script, fetch } from "scripting"

export const UNICOM_COOKIE_KEY = "china_unicom_widget_cookie_v1"
export const UNICOM_SETTINGS_KEY = "china_unicom_widget_settings_v1"
export const UNICOM_CACHE_KEY = "china_unicom_widget_cache_v1"

const UNICOM_FILE_CACHE_PATH =
  FileManager.appGroupDocumentsDirectory + "/china_unicom_widget_cache.json"

const UNICOM_SETTINGS_FILE_PATH =
  FileManager.appGroupDocumentsDirectory + "/china_unicom_widget_settings.json"

// 上次同步结果（成功/失败）单独落盘，避免污染数据缓存
const UNICOM_META_KEY = "china_unicom_widget_sync_meta_v1"
const UNICOM_META_FILE_PATH =
  FileManager.appGroupDocumentsDirectory + "/china_unicom_widget_sync_meta.json"

export const UNICOM_LOGO_PATH = `${Script.directory}/assets/unicom.png`

export type UnicomDataMode = "scriptable" | "generalOnly"

export interface UnicomSettings {
  cookie?: string
  enableAutoCookie?: boolean
  boxJsUrl?: string
  boxJsKey?: string
  dataMode?: UnicomDataMode
  customFlowTotal?: number
  customVoiceTotal?: number
}

export const DEFAULT_BOXJS_URL = "https://boxjs.com"
export const DEFAULT_BOXJS_KEY = "@YaYa_10010.cookie"

export interface UnicomData {
  synced: boolean
  feeTitle: string
  feeBalance: string
  feeUnit: string
  flowTitle: string
  flowNumber: string
  flowUnit: string
  flowRemainPct: number
  flowUnlimited: boolean
  flowUsedDisplay: string
  voiceTitle: string
  voiceNumber: string
  voiceUnit: string
  voiceRemainPct: number
  voiceUnlimited: boolean
  pointTitle: string
  pointBalance: string
  cookieSource?: string
  dataMode?: UnicomDataMode
  updatedAt: string
}

export interface RefreshResult {
  ok: boolean
  data: UnicomData
  error?: string
}

export interface UnicomSyncMeta {
  ok: boolean
  error?: string
  attemptedAt: string
}

export function saveUnicomSyncMeta(meta: UnicomSyncMeta) {
  try {
    Storage.set(UNICOM_META_KEY, meta, { shared: true })
    Storage.set(UNICOM_META_KEY, meta)
    FileManager.writeAsStringSync(UNICOM_META_FILE_PATH, JSON.stringify(meta))
  } catch {}
}

export function getUnicomSyncMeta(): UnicomSyncMeta | null {
  try {
    const fromStorage =
      Storage.get<UnicomSyncMeta>(UNICOM_META_KEY, { shared: true }) ||
      Storage.get<UnicomSyncMeta>(UNICOM_META_KEY)
    let fromFile: UnicomSyncMeta | null = null
    if (FileManager.existsSync(UNICOM_META_FILE_PATH)) {
      try {
        const raw = FileManager.readAsStringSync(UNICOM_META_FILE_PATH)
        if (raw) fromFile = JSON.parse(raw)
      } catch {}
    }
    let local = fromStorage
    if (fromFile && typeof fromFile === "object") {
      const tFile = Date.parse(fromFile.attemptedAt || "") || 0
      const tStor = Date.parse(fromStorage?.attemptedAt || "") || 0
      if (!local || tFile >= tStor) local = fromFile
    }
    if (local && typeof local.ok === "boolean") return local
  } catch {}
  return null
}

function markSyncFailed(error: string) {
  saveUnicomSyncMeta({ ok: false, error, attemptedAt: new Date().toISOString() })
}

// 未同步时的空状态（updatedAt 为空字符串，保证小组件首次唤醒一定会触发刷新）
export const EMPTY_UNICOM: UnicomData = {
  synced: false,
  feeTitle: "话费余额",
  feeBalance: "--",
  feeUnit: "元",
  flowTitle: "剩余流量",
  flowNumber: "--",
  flowUnit: "GB",
  flowRemainPct: 0,
  flowUnlimited: false,
  flowUsedDisplay: "",
  voiceTitle: "剩余语音",
  voiceNumber: "--",
  voiceUnit: "分钟",
  voiceRemainPct: 0,
  voiceUnlimited: false,
  pointTitle: "可用积分",
  pointBalance: "--",
  cookieSource: "",
  dataMode: "scriptable",
  updatedAt: "",
}

const MB_PER_GB = 1024

// 与 ChinaUnicom_2024.js 完全一致的主查询接口
const SEVEN_URL_SCRIPTABLE =
  "https://m.client.10010.com/mobileserviceimportant/home/queryUserInfoSeven?version=iphone_c@8.0200&desmobiel=&showType=0"
const SEVEN_BASE =
  "https://m.client.10010.com/mobileserviceimportant/home/queryUserInfoSeven"
const DETAIL_ENDPOINT =
  "https://m.client.10010.com/servicequerybusiness/operationservice/queryOcsPackageFlowLeftContentRevisedInJune"
const UNICOM_UA =
  "ChinaUnicom.x CFNetwork iOS/16.3 unicom{version:iphone_c@10.0100}"

export function getUnicomSettings(): UnicomSettings {
  const out: UnicomSettings = {}
  try {
    if (FileManager.existsSync(UNICOM_SETTINGS_FILE_PATH)) {
      const raw = FileManager.readAsStringSync(UNICOM_SETTINGS_FILE_PATH)
      if (raw) Object.assign(out, JSON.parse(raw))
    }
  } catch {}
  try {
    const stor =
      Storage.get<UnicomSettings>(UNICOM_SETTINGS_KEY, { shared: true }) ||
      Storage.get<UnicomSettings>(UNICOM_SETTINGS_KEY)
    if (stor && typeof stor === "object") {
      if (out.cookie === undefined) out.cookie = stor.cookie
      if (out.enableAutoCookie === undefined) out.enableAutoCookie = stor.enableAutoCookie
      if (out.boxJsUrl === undefined) out.boxJsUrl = stor.boxJsUrl
      if (out.boxJsKey === undefined) out.boxJsKey = stor.boxJsKey
      if (out.dataMode === undefined) out.dataMode = stor.dataMode
      if (out.customFlowTotal === undefined) out.customFlowTotal = stor.customFlowTotal
      if (out.customVoiceTotal === undefined) out.customVoiceTotal = stor.customVoiceTotal
    }
  } catch {}
  try {
    if (!out.cookie && Keychain.contains(UNICOM_COOKIE_KEY)) {
      out.cookie = Keychain.get(UNICOM_COOKIE_KEY) || ""
    }
  } catch {}
  return out
}

export function saveUnicomSettings(patch: Partial<UnicomSettings>) {
  const next: UnicomSettings = { ...getUnicomSettings(), ...patch }
  try {
    FileManager.writeAsStringSync(UNICOM_SETTINGS_FILE_PATH, JSON.stringify(next))
  } catch {}
  try {
    Storage.set(UNICOM_SETTINGS_KEY, next, { shared: true })
    Storage.set(UNICOM_SETTINGS_KEY, next)
  } catch {}
  try {
    if (patch.cookie !== undefined) {
      if (patch.cookie.trim()) {
        Keychain.set(UNICOM_COOKIE_KEY, patch.cookie.trim(), {
          accessibility: "first_unlock_this_device",
        })
      } else {
        Keychain.remove(UNICOM_COOKIE_KEY)
      }
    }
  } catch {}
}

export function saveUnicomData(data: UnicomData) {
  try {
    Storage.set(UNICOM_CACHE_KEY, data, { shared: true })
    Storage.set(UNICOM_CACHE_KEY, data)
    FileManager.writeAsStringSync(UNICOM_FILE_CACHE_PATH, JSON.stringify(data))
  } catch {}
}

export function clearUnicomCache() {
  try {
    Storage.remove(UNICOM_CACHE_KEY, { shared: true })
    Storage.remove(UNICOM_CACHE_KEY)
  } catch {}
  try {
    if (FileManager.existsSync(UNICOM_FILE_CACHE_PATH)) {
      FileManager.removeSync(UNICOM_FILE_CACHE_PATH)
    }
  } catch {}
  try {
    Storage.remove(UNICOM_META_KEY, { shared: true })
    Storage.remove(UNICOM_META_KEY)
  } catch {}
  try {
    if (FileManager.existsSync(UNICOM_META_FILE_PATH)) {
      FileManager.removeSync(UNICOM_META_FILE_PATH)
    }
  } catch {}
}

export function getUnicomData(): UnicomData {
  try {
    const fromStorage =
      Storage.get<UnicomData>(UNICOM_CACHE_KEY, { shared: true }) ||
      Storage.get<UnicomData>(UNICOM_CACHE_KEY)
    let fromFile: UnicomData | null = null
    if (FileManager.existsSync(UNICOM_FILE_CACHE_PATH)) {
      try {
        const raw = FileManager.readAsStringSync(UNICOM_FILE_CACHE_PATH)
        if (raw) fromFile = JSON.parse(raw)
      } catch {}
    }
    let local = fromStorage
    if (fromFile && typeof fromFile === "object") {
      const tFile = Date.parse(fromFile.updatedAt || "") || 0
      const tStor = Date.parse(fromStorage?.updatedAt || "") || 0
      if (!local || tFile >= tStor) local = fromFile
    }
    if (local && local.synced && local.updatedAt) {
      return { ...EMPTY_UNICOM, ...local }
    }
  } catch {}
  return { ...EMPTY_UNICOM }
}

// ── Cookie 清洗与多源获取 ──────────────────────────────────────

export function cleanCookieStr(str: string): string {
  return String(str)
    .split(";")
    .map((i) =>
      i
        .trim()
        .replace(/(^Domain\s*?=\s*?.+?$|^Path\s*?=\s*?.+?\s*?(,\s*|$))/gi, "")
    )
    .filter((i) => i)
    .join("; ")
}

function parseCookie(raw: string): Record<string, string> {
  const values: Record<string, string> = Object.create(null)
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=")
    if (eq < 1) continue
    values[part.slice(0, eq).trim()] = part.slice(eq + 1).trim()
  }
  return values
}

function buildFallbackSevenUrl(cookie: string): string {
  const v = parseCookie(cookie)
  const version = v.c_version || "iphone_c@10.0100"
  const mobile = [v.c_mobile, v.u_account].find((m) => /^1\d{10}$/.test(m || ""))
  const params = [`version=${encodeURIComponent(version)}`, "showType=0"]
  if (mobile) params.push(`desmobiel=${encodeURIComponent(mobile)}`)
  return `${SEVEN_BASE}?${params.join("&")}`
}

function deepFindCookie(node: any, depth = 0): string | null {
  if (node == null || depth > 6) return null
  if (typeof node === "string") {
    const s = node.trim()
    return s.includes("=") && s.length > 16 ? s : null
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = deepFindCookie(item, depth + 1)
      if (found) return found
    }
    return null
  }
  if (typeof node === "object") {
    for (const key of ["Cookie", "cookie", "COOKIE"]) {
      const v = (node as any)[key]
      if (typeof v === "string" && v.trim()) return v.trim()
    }
    for (const k of Object.keys(node)) {
      const found = deepFindCookie((node as any)[k], depth + 1)
      if (found) return found
    }
  }
  return null
}

async function fetchRealtime10010v4Cookie(): Promise<string | null> {
  try {
    const res = await fetch("http://10010v4.com/data", {
      headers: { Accept: "application/json" },
      timeout: 5,
    })
    if (!res.ok) return null
    const json: any = await res.json().catch(() => null)
    if (json && typeof json.cookie === "string" && json.cookie.trim()) {
      return cleanCookieStr(json.cookie)
    }
  } catch {}
  return null
}

async function fetchBoxJsByKey(
  rawKey: string,
  subPath: string,
  boxJsUrl: string
): Promise<string | null> {
  try {
    const base = String(boxJsUrl || "https://boxjs.com").replace(/\/+$/, "")
    // 保留 @ 前缀，兼容 @ChinaUnicom.10010v4.cookie 等带 @ 的 BoxJS 键
    const encodedKey = rawKey
      .split("/")
      .map((seg) => encodeURIComponent(seg).replace(/%40/g, "@"))
      .join("/")
    const res = await fetch(`${base}/query/data/${encodedKey}`, {
      headers: { Accept: "application/json" },
      timeout: 5,
    })
    if (!res.ok) return null
    const data: any = await res.json().catch(() => null)
    const rawVal = data?.val
    if (!rawVal) return null

    let root: any = rawVal
    if (typeof root === "string") {
      try {
        root = JSON.parse(root)
      } catch {
        return root.includes("=") ? cleanCookieStr(root) : null
      }
    }

    if (subPath) {
      let cur: any = root
      let ok = true
      for (const p of subPath.split(".")) {
        if (cur == null || typeof cur !== "object") {
          ok = false
          break
        }
        cur = cur[p]
      }
      if (ok && cur != null) {
        if (typeof cur === "string" && cur.includes("=")) return cleanCookieStr(cur)
        const found = deepFindCookie(cur)
        if (found) return cleanCookieStr(found)
      }
    }

    const found = deepFindCookie(root)
    return found ? cleanCookieStr(found) : null
  } catch {
    return null
  }
}

async function resolveManualCredential(
  raw: string,
  boxJsUrl: string
): Promise<string | null> {
  const input = String(raw || "").trim()
  if (!input) return null

  // 1) JSON 原文：{"Cookie":"..."}
  if (input.startsWith("{")) {
    try {
      const obj = JSON.parse(input)
      const c = deepFindCookie(obj)
      if (c) return cleanCookieStr(c)
    } catch {}
  }

  // 2) 原始 Cookie 字符串
  if (input.includes("=") && !input.startsWith("@")) {
    return cleanCookieStr(input)
  }

  // 3) BoxJS 键：先按完整键名尝试（兼容 @ChinaUnicom.10010v4.cookie）
  const exact = await fetchBoxJsByKey(input, "", boxJsUrl)
  if (exact) return exact

  // 4) 再按去 @ 后拆分子路径尝试（兼容 @ZayiaComponentService.ChinaUnicom.Settings）
  const stripped = input.replace(/^@+/, "")
  const parts = stripped.split(".").filter(Boolean)
  if (parts.length > 0) {
    const key = parts[0]
    const subPath = parts.slice(1).join(".")
    const nested = await fetchBoxJsByKey(key, subPath, boxJsUrl)
    if (nested) return nested
  }

  return null
}

export async function syncCookieFromBoxJs(
  overrideKey?: string,
  overrideUrl?: string
): Promise<{ ok: boolean; cookie?: string; source?: string; error?: string }> {
  const settings = getUnicomSettings()
  const boxJsUrl = (overrideUrl || settings.boxJsUrl || DEFAULT_BOXJS_URL).trim()
  const primaryKey = (overrideKey || settings.boxJsKey || DEFAULT_BOXJS_KEY).trim()

  // 1) 优先按主 BoxJS 键读取（默认 @YaYa_10010.cookie，与原 Scriptable「代理缓存」完全一致）
  const primary = await fetchBoxJsByKey(primaryKey, "", boxJsUrl)
  if (primary) {
    saveUnicomSettings({ cookie: primary })
    return { ok: true, cookie: primary, source: `BoxJS (${primaryKey})` }
  }

  // 2) 回退尝试 10010v4 与 ZayiaComponentService
  const [realtime, boxjs10010v4, boxjsZayia] = await Promise.all([
    fetchRealtime10010v4Cookie(),
    primaryKey === "@ChinaUnicom.10010v4.cookie"
      ? Promise.resolve(null)
      : fetchBoxJsByKey("@ChinaUnicom.10010v4.cookie", "", boxJsUrl),
    primaryKey === "ZayiaComponentService"
      ? Promise.resolve(null)
      : fetchBoxJsByKey("ZayiaComponentService", "", boxJsUrl),
  ])

  if (realtime) {
    saveUnicomSettings({ cookie: realtime })
    return { ok: true, cookie: realtime, source: "10010v4 实时" }
  }
  if (boxjs10010v4) {
    saveUnicomSettings({ cookie: boxjs10010v4 })
    return { ok: true, cookie: boxjs10010v4, source: "BoxJS (@ChinaUnicom.10010v4.cookie)" }
  }
  if (boxjsZayia) {
    saveUnicomSettings({ cookie: boxjsZayia })
    return { ok: true, cookie: boxjsZayia, source: "BoxJS (ZayiaComponentService)" }
  }

  return {
    ok: false,
    error: `未从 ${boxJsUrl} 读取到有效 Cookie（已尝试 ${primaryKey}、10010v4 及 ZayiaComponentService）`,
  }
}

async function resolveAutoCookieWithSource(
  settings: UnicomSettings
): Promise<{ cookie: string; source: string } | null> {
  const boxJsUrl = (settings.boxJsUrl || DEFAULT_BOXJS_URL).trim()
  const primaryKey = (settings.boxJsKey || DEFAULT_BOXJS_KEY).trim()

  const [primaryBoxJs, realtime, boxjs10010v4, boxjsZayia] = await Promise.all([
    fetchBoxJsByKey(primaryKey, "", boxJsUrl),
    fetchRealtime10010v4Cookie(),
    primaryKey === "@ChinaUnicom.10010v4.cookie"
      ? Promise.resolve(null)
      : fetchBoxJsByKey("@ChinaUnicom.10010v4.cookie", "", boxJsUrl),
    primaryKey === "ZayiaComponentService"
      ? Promise.resolve(null)
      : fetchBoxJsByKey("ZayiaComponentService", "", boxJsUrl),
  ])

  if (primaryBoxJs) return { cookie: primaryBoxJs, source: `BoxJS (${primaryKey})` }
  if (realtime) return { cookie: realtime, source: "10010v4 实时" }
  if (boxjs10010v4) return { cookie: boxjs10010v4, source: "BoxJS (10010v4)" }
  if (boxjsZayia) return { cookie: boxjsZayia, source: "BoxJS (Zayia)" }
  return null
}

async function resolveCookieWithSource(
  settings: UnicomSettings
): Promise<{ cookie: string; source: string; fromAccountSettings: boolean } | null> {
  const boxJsUrl = (settings.boxJsUrl || DEFAULT_BOXJS_URL).trim()

  // 1) 与原 Scriptable 一致：优先使用「账户设置」里保存的 Cookie
  if (settings.cookie && settings.cookie.trim()) {
    const manual = await resolveManualCredential(settings.cookie, boxJsUrl)
    if (manual) {
      return { cookie: manual, source: "账户设置", fromAccountSettings: true }
    }
  }

  // 2) 若账户设置为空，自动从代理缓存 / BoxJS 兜底读取
  if (settings.enableAutoCookie !== false) {
    const auto = await resolveAutoCookieWithSource(settings)
    if (auto) {
      return { ...auto, fromAccountSettings: false }
    }
  }

  return null
}

// ── 数值解析辅助 ───────────────────────────────────────────────

function num(v: unknown): number | undefined {
  if (typeof v !== "number" && typeof v !== "string") return undefined
  if (typeof v === "string" && !v.trim()) return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n * 10) / 10))
}

function sumField(items: any[], field: string): number | undefined {
  if (!items.length) return undefined
  const vals = items.map((i) => num(i?.[field]))
  if (vals.some((v) => v === undefined)) return undefined
  return (vals as number[]).reduce((a, b) => a + b, 0)
}

function formatFlowFromMb(mb: number): { number: string; unit: string; display: string } {
  const safe = Math.max(0, mb)
  if (safe < MB_PER_GB) {
    const n = safe >= 100 ? safe.toFixed(0) : safe.toFixed(1)
    return { number: n, unit: "MB", display: `${n} MB` }
  }
  const gb = safe / MB_PER_GB
  const n = gb >= 100 ? gb.toFixed(1) : gb.toFixed(2)
  return { number: n, unit: "GB", display: `${n} GB` }
}

interface FlowUsage {
  totalMB: number
  usedMB: number
  remainMB: number
  hasFiniteTotal: boolean
}

function extractGeneralFlow(detail: any): FlowUsage {
  const summary = detail?.flowSumList?.find((i: any) => String(i.flowtype) === "1")
  const fres = detail?.fresSumList?.find((i: any) => String(i.flowtype) === "1")
  const resource = detail?.resources?.find(
    (i: any) => String(i.type).toLowerCase() === "flow"
  )
  const details =
    resource?.details?.filter((i: any) => String(i.flowType) === "1") ?? []
  const factor = String(detail?.canuseFlowAllUnit || "GB").toUpperCase() === "MB" ? 1 : MB_PER_GB
  const resUsed = num(resource?.userResource)
  const resRemain = num(resource?.remainResource)
  const used = Math.max(
    0,
    num(summary?.xusedvalue) ??
      num(fres?.xusedvalue) ??
      sumField(details, "use") ??
      (resUsed === undefined ? 0 : resUsed * factor)
  )
  const reportedRemain =
    num(summary?.xcanusevalue) ??
    num(fres?.xcanusevalue) ??
    sumField(details, "remain") ??
    (resRemain === undefined ? undefined : resRemain * factor)
  const detailTotal = sumField(details, "total")
  const hasNegative = details.some((i: any) => (num(i.total) ?? 0) < 0)
  const inferred = reportedRemain === undefined ? 0 : used + reportedRemain
  const rawTotal = hasNegative ? 0 : detailTotal ?? inferred
  const total = Number.isFinite(rawTotal) ? Math.max(0, rawTotal) : 0
  const remain = Math.max(
    0,
    reportedRemain !== undefined ? reportedRemain : Math.max(0, total - used)
  )
  return {
    totalMB: total,
    usedMB: used,
    remainMB: remain,
    hasFiniteTotal: total > 0,
  }
}

function extractTotalUsedMbFromDetail(detail: any): number | undefined {
  if (!detail || typeof detail !== "object") return undefined
  const directSum = num(detail.sum)
  if (directSum !== undefined && directSum >= 0) return directSum
  if (Array.isArray(detail.flowSumList) && detail.flowSumList.length > 0) {
    let total = 0
    let found = false
    for (const item of detail.flowSumList) {
      const v = num(item?.xusedvalue)
      if (v !== undefined) {
        total += v
        found = true
      }
    }
    if (found) return total
  }
  const gen = extractGeneralFlow(detail)
  return gen.usedMB > 0 ? gen.usedMB : undefined
}

function extractVoice(detail: any): { usedMin: number; totalMin: number; remainMin: number } {
  const resource = detail?.resources?.find(
    (i: any) => String(i.type).toLowerCase() === "voice"
  )
  const remain = Math.max(0, num(resource?.remainResource) ?? 0)
  const used = Math.max(0, num(resource?.userResource) ?? 0)
  return { usedMin: used, totalMin: remain + used, remainMin: remain }
}

// ── 刷新主流程 ─────────────────────────────────────────────────

export async function refreshUnicomData(): Promise<RefreshResult> {
  const current = getUnicomData()
  try {
    const settings = getUnicomSettings()
    const dataMode: UnicomDataMode = settings.dataMode || "scriptable"
    const resolved = await resolveCookieWithSource(settings)
    if (!resolved || !resolved.cookie) {
      const msg = "未获取到联通 Cookie，请检查 10010v4 / BoxJS 或手动配置 Cookie"
      markSyncFailed(msg)
      return {
        ok: false,
        data: current,
        error: msg,
      }
    }

    let { cookie, source } = resolved

    const fetchWithCookie = async (ck: string) => {
      const [sevenResPrimary, detailRes] = await Promise.all([
        fetch(SEVEN_URL_SCRIPTABLE, {
          headers: { cookie: ck },
          timeout: 8,
        }).catch(() => null),
        fetch(DETAIL_ENDPOINT, {
          headers: { Host: "m.client.10010.com", "User-Agent": UNICOM_UA, cookie: ck },
          timeout: 8,
        }).catch(() => null),
      ])

      let info: any =
        sevenResPrimary && sevenResPrimary.ok
          ? await sevenResPrimary.json().catch(() => null)
          : null

      if (!info || info.code !== "Y") {
        const fallbackRes = await fetch(buildFallbackSevenUrl(ck), {
          headers: { Host: "m.client.10010.com", "User-Agent": UNICOM_UA, cookie: ck },
          timeout: 8,
        }).catch(() => null)
        if (fallbackRes && fallbackRes.ok) {
          info = await fallbackRes.json().catch(() => null)
        }
      }

      const detail: any =
        detailRes && detailRes.ok ? await detailRes.json().catch(() => null) : null
      return { info, detail }
    }

    let { info: userInfo, detail: detailJson } = await fetchWithCookie(cookie)

    // 如果账户设置里的旧 Cookie 失效，自动尝试从 BoxJS 拉取最新 Cookie 重试并更新账户设置
    if ((!userInfo || userInfo.code !== "Y") && resolved.fromAccountSettings && settings.enableAutoCookie !== false) {
      const fresh = await resolveAutoCookieWithSource(settings)
      if (fresh && fresh.cookie && fresh.cookie !== cookie) {
        const retry = await fetchWithCookie(fresh.cookie)
        if (retry.info && retry.info.code === "Y") {
          cookie = fresh.cookie
          source = fresh.source
          userInfo = retry.info
          detailJson = retry.detail
          saveUnicomSettings({ cookie: fresh.cookie })
        }
      }
    }

    const detailOk = !!(detailJson && (detailJson.code === "Y" || detailJson.code === "0000"))

    if (!userInfo || userInfo.code !== "Y") {
      const codeInfo = userInfo?.code ? `（code=${userInfo.code}）` : ""
      const msg = `联通接口请求失败${codeInfo}，Cookie 可能已过期或网络异常`
      markSyncFailed(msg)
      return {
        ok: false,
        data: current,
        error: msg,
      }
    }

    const dataList: any[] = Array.isArray(userInfo?.data?.dataList)
      ? userInfo.data.dataList
      : []

    // 1) 解析话费 & 积分（按 ChinaUnicom_2024.js 逻辑，并兼容 feeResource 回退）
    let feeTitle = "话费余额"
    let feeBalance = ""
    let feeUnit = "元"
    let pointTitle = "可用积分"
    let pointBalance = "0"

    for (const item of dataList) {
      if (item?.type === "fee") {
        if (item.unit === "万元") {
          const n = num(item.number)
          feeBalance = n !== undefined ? String(n * 10000) : String(item.number ?? "")
          feeUnit = "元"
        } else {
          feeBalance = String(item.number ?? "")
          feeUnit = String(item.unit || "元")
        }
        if (item.remainTitle) feeTitle = String(item.remainTitle)
      } else if (item?.type === "point") {
        if (item.number !== undefined && item.number !== null) {
          pointBalance = String(item.number).trim()
        }
        if (item.remainTitle) pointTitle = String(item.remainTitle)
      }
    }

    if (!feeBalance && userInfo.feeResource && typeof userInfo.feeResource === "object") {
      feeBalance = String(userInfo.feeResource.feePersent ?? "0")
      feeUnit = String(userInfo.feeResource.newUnit || "元")
    }

    // 2) 解析流量与语音
    let flowTitle = "剩余流量"
    let flowNumber = "0"
    let flowUnit = "GB"
    let flowRemainPct = 100
    let flowUnlimited = false
    let flowUsedDisplay = ""

    let voiceTitle = "剩余语音"
    let voiceNumber = "0"
    let voiceUnit = "分钟"
    let voiceRemainPct = 100
    let voiceUnlimited = false

    if (dataMode === "generalOnly" && detailOk) {
      const flow = extractGeneralFlow(detailJson)
      const voice = extractVoice(detailJson)
      flowUnlimited = !flow.hasFiniteTotal
      const fmtRemain = formatFlowFromMb(flow.remainMB)
      const fmtUsed = formatFlowFromMb(flow.usedMB)
      flowTitle = "通用流量"
      flowNumber = flowUnlimited ? "不限量" : fmtRemain.number
      flowUnit = flowUnlimited ? "" : fmtRemain.unit
      flowRemainPct = flowUnlimited
        ? 100
        : clampPct((flow.remainMB / Math.max(1, flow.totalMB)) * 100)
      flowUsedDisplay = fmtUsed.display

      voiceTitle = "剩余通话"
      voiceUnlimited = voice.totalMin <= 0
      voiceNumber = voiceUnlimited ? "不限量" : String(Math.round(voice.remainMin))
      voiceUnit = voiceUnlimited ? "" : "分钟"
      voiceRemainPct = voiceUnlimited
        ? 100
        : clampPct((voice.remainMin / Math.max(1, voice.totalMin)) * 100)
    } else {
      // 默认：完全对齐 Scriptable ChinaUnicom_2024.js（直接读取 queryUserInfoSeven data.dataList）
      for (const item of dataList) {
        if (item?.type === "flow") {
          flowNumber = String(item.number ?? "0")
          flowUnit = String(item.unit || "GB")
          flowTitle = String(item.remainTitle || "剩余流量").replace(/通用/g, "")
          const persentVal = num(item.persent)
          if (item.persent && persentVal !== undefined) {
            flowRemainPct = clampPct(100 - persentVal)
          } else if (settings.customFlowTotal && settings.customFlowTotal > 0) {
            const n = num(item.number) ?? 0
            flowRemainPct = clampPct((n / settings.customFlowTotal) * 100)
          } else {
            flowRemainPct = 100
          }
        } else if (item?.type === "voice") {
          voiceNumber = String(item.number ?? "0")
          voiceUnit = String(item.unit || "分钟")
          voiceTitle = String(item.remainTitle || "剩余语音")
          const persentVal = num(item.persent)
          if (item.persent && persentVal !== undefined) {
            voiceRemainPct = clampPct(100 - persentVal)
          } else if (settings.customVoiceTotal && settings.customVoiceTotal > 0) {
            const n = num(item.number) ?? 0
            voiceRemainPct = clampPct((n / settings.customVoiceTotal) * 100)
          } else {
            voiceRemainPct = 100
          }
        }
      }

      // 额外从详情接口读取本月总已用流量（仅作底部辅助展示，不影响主数据口径）
      if (detailOk) {
        const usedMb = extractTotalUsedMbFromDetail(detailJson)
        if (usedMb !== undefined) {
          flowUsedDisplay = formatFlowFromMb(usedMb).display
        }
      }
    }

    const nextData: UnicomData = {
      synced: true,
      feeTitle,
      feeBalance: feeBalance || "--",
      feeUnit: feeUnit || "元",
      flowTitle,
      flowNumber,
      flowUnit,
      flowRemainPct,
      flowUnlimited,
      flowUsedDisplay,
      voiceTitle,
      voiceNumber,
      voiceUnit,
      voiceRemainPct,
      voiceUnlimited,
      pointTitle,
      pointBalance,
      cookieSource: source,
      dataMode,
      updatedAt: new Date().toISOString(),
    }

    saveUnicomData(nextData)
    saveUnicomSyncMeta({ ok: true, attemptedAt: new Date().toISOString() })
    return { ok: true, data: nextData }
  } catch (e: any) {
    const msg = `同步异常：${String(e?.message || e || "未知错误")}`
    markSyncFailed(msg)
    return {
      ok: false,
      data: current,
      error: msg,
    }
  }
}
