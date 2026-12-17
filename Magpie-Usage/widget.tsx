import {
  Button,
  Circle,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  Script,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import { RefreshMagpieUsageIntent } from "./app_intents"
import {
  DailyUsageItem,
  MagpieDashboardData,
  ProviderUsageItem,
  formatCost,
  formatTokens,
  getCachedData,
  normalizePeriod,
  periodLabel,
  refreshMagpieUsage,
} from "./data"

const REFRESH_INTERVAL_MINUTES = 30
const FRESH_TTL_MS = 10 * 60 * 1000

const THEME = {
  bg: { light: "#FFFFFF", dark: "#232227" } as any,
  cardBg: { light: "#F5F5F7", dark: "#2C2C2E" } as any,
  track: { light: "#E5E7EB", dark: "#3A3A3C" } as any,
  text: { light: "#111827", dark: "#F9FAFB" } as any,
  dim: { light: "#6B7280", dark: "#9CA3AF" } as any,
  purple: { light: "#7C3AED", dark: "#A78BFA" } as any,
  green: { light: "#059669", dark: "#34D399" } as any,
  orange: { light: "#D97706", dark: "#FBBF24" } as any,
  red: { light: "#DC2626", dark: "#F87171" } as any,
}

// Magpie 官方热力图配色（从管理台图例采样：dark 精确匹配，light 为同色系反相推导）
const HEATMAP_COLORS: any[] = [
  { light: "#ECECF1", dark: "#2E2D33" }, // 0: 无用量
  { light: "#D5D8E8", dark: "#484B5E" }, // 1: 低
  { light: "#B2B9DC", dark: "#646A8A" }, // 2: 中低
  { light: "#8B94CB", dark: "#838BBA" }, // 3: 中高
  { light: "#6B77BD", dark: "#A8B2F7" }, // 4: 高
]

const PROVIDER_COLORS = [
  { light: "#7C3AED", dark: "#A78BFA" },
  { light: "#2563EB", dark: "#60A5FA" },
  { light: "#059669", dark: "#34D399" },
  { light: "#D97706", dark: "#FBBF24" },
  { light: "#DB2777", dark: "#F472B6" },
  { light: "#0891B2", dark: "#22D3EE" },
  { light: "#4F46E5", dark: "#818CF8" },
  { light: "#65A30D", dark: "#A3E635" },
]

function formatUpdatedTime(iso?: string): string {
  if (!iso) return "--:--"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "--:--"
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

function providerSecondaryValue(p: ProviderUsageItem): string {
  if (p.cost > 0) return formatCost(p.cost)
  if (p.credits > 0) return `${p.credits.toFixed(1)} cr`
  return `${p.calls}次`
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color: any
}) {
  return (
    <VStack
      alignment="leading"
      spacing={1}
      padding={{ top: 4, bottom: 4, leading: 9, trailing: 9 }}
      background={THEME.cardBg}
      clipShape={{ type: "rect", cornerRadius: 9 }}
      frame={{ maxWidth: "infinity" }}
    >
      <Text font={9} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.75}>
        {label}
      </Text>
      <Text
        font={14}
        fontWeight="bold"
        foregroundStyle={color}
        monospacedDigit
        lineLimit={1}
        minScaleFactor={0.55}
      >
        {value}
      </Text>
    </VStack>
  )
}

function ProgressBar({
  pct,
  color,
  height = 4,
  width,
}: {
  pct: number
  color: any
  height?: number
  width?: number
}) {
  const ratio = Math.max(0, Math.min(1, pct / 100))
  if (width !== undefined) {
    return (
      <ZStack alignment="leading" frame={{ width, height }}>
        <RoundedRectangle
          cornerRadius={height / 2}
          fill={THEME.track}
          frame={{ width, height }}
        />
        {ratio > 0 ? (
          <RoundedRectangle
            cornerRadius={height / 2}
            fill={color}
            frame={{ width: Math.max(height, width * ratio), height }}
          />
        ) : null}
      </ZStack>
    )
  }
  return (
    <GeometryReader frame={{ height, maxWidth: "infinity" }}>
      {({ size }) => (
        <ZStack alignment="leading" frame={{ width: size.width, height }}>
          <RoundedRectangle
            cornerRadius={height / 2}
            fill={THEME.track}
            frame={{ width: size.width, height }}
          />
          {ratio > 0 ? (
            <RoundedRectangle
              cornerRadius={height / 2}
              fill={color}
              frame={{ width: Math.max(height, size.width * ratio), height }}
            />
          ) : null}
        </ZStack>
      )}
    </GeometryReader>
  )
}

function RefreshPill({ period }: { period: string }) {
  return (
    <Button intent={RefreshMagpieUsageIntent(period)} buttonStyle="plain">
      <HStack
        spacing={3}
        padding={{ top: 3, bottom: 3, leading: 7, trailing: 7 }}
        background={THEME.cardBg}
        clipShape={{ type: "rect", cornerRadius: 8 }}
      >
        <Image
          systemName="arrow.clockwise"
          font={{ name: "system", size: 9.5, weight: "semibold" }}
          foregroundStyle={THEME.dim}
        />
        <Text font={9.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.8} allowsTightening={true}>
          刷新
        </Text>
      </HStack>
    </Button>
  )
}

function ProviderRow({
  item,
  index,
  compact = false,
}: {
  item: ProviderUsageItem
  index: number
  compact?: boolean
}) {
  const barColor = PROVIDER_COLORS[index % PROVIDER_COLORS.length] as any
  return (
    <VStack alignment="leading" spacing={compact ? 2.5 : 3.5}>
      <HStack spacing={4} alignment="center">
        <Circle fill={barColor} frame={{ width: 6, height: 6 }} />
        <Text
          font={compact ? 11 : 12}
          fontWeight="semibold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.8}
          allowsTightening={true}
        >
          {item.name}
        </Text>
        {item.errors > 0 ? (
          <Circle fill={THEME.red} frame={{ width: 5, height: 5 }} />
        ) : null}
        <Spacer minLength={4} />
        <Text
          font={compact ? 10.5 : 11.5}
          fontWeight="bold"
          foregroundStyle={THEME.text}
          monospacedDigit
          lineLimit={1}
        >
          {formatTokens(item.totalTokens)}
        </Text>
        <Text
          font={compact ? 9.5 : 10.5}
          fontWeight="medium"
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
        >
          {providerSecondaryValue(item)}
        </Text>
      </HStack>
      <VStack
        spacing={0}
        frame={{ height: compact ? 9 : 11, maxWidth: "infinity" }}
      >
        <GeometryReader frame={{ maxWidth: "infinity" }}>
          {({ size }) => (
            <HStack spacing={6} alignment="center" frame={{ width: size.width }}>
              <ProgressBar
                pct={item.sharePct}
                color={barColor}
                height={compact ? 3.5 : 4.5}
                width={Math.max(10, size.width - 38)}
              />
              <Text
                font={9}
                fontWeight="semibold"
                foregroundStyle={THEME.dim}
                monospacedDigit
                frame={{ width: 32, alignment: "trailing" }}
              >
                {`${item.sharePct.toFixed(0)}%`}
              </Text>
            </HStack>
          )}
        </GeometryReader>
      </VStack>
    </VStack>
  )
}

function getConfigureURL(): string {
  try {
    return Script.createRunSingleURLScheme("Magpie-Usage", { action: "configure", from: "widget" })
  } catch {
    return "scripting://run_single/Magpie-Usage?action=configure&from=widget"
  }
}

/** 已配置时点击小组件：只打开看板，不弹配置框 */
function getOpenURL(): string {
  try {
    return Script.createRunSingleURLScheme("Magpie-Usage", { from: "widget" })
  } catch {
    return "scripting://run_single/Magpie-Usage?from=widget"
  }
}

function SmallMagpieWidget({ data }: { data: MagpieDashboardData }) {
  const top = data.providers[0]
  const unconfigured = data.status === "unconfigured"
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 13, bottom: 12, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
      widgetURL={unconfigured ? getConfigureURL() : getOpenURL()}
    >
      <HStack spacing={5} alignment="center">
        <Image
          systemName="chart.bar.xaxis"
          font={{ name: "system", size: 13, weight: "bold" }}
          foregroundStyle={THEME.purple}
        />
        <Text font={12.5} fontWeight="bold" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7} allowsTightening={true}>
          Magpie
        </Text>
        <Spacer />
        <RefreshPill period={data.period} />
      </HStack>

      <Spacer minLength={6} />

      <Text font={10} foregroundStyle={THEME.dim}>
        {periodLabel(data.period)}
      </Text>
      <Text
        font={25}
        fontWeight="bold"
        foregroundStyle={THEME.purple}
        monospacedDigit
        lineLimit={1}
        minScaleFactor={0.75}
      >
        {data.status === "unconfigured" ? "未配置" : formatTokens(data.totalTokens)}
      </Text>

      <Spacer minLength={6} />

      {top ? (
        <VStack alignment="leading" spacing={3}>
          <HStack spacing={4}>
            <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
              {`主力: ${top.name}`}
            </Text>
            <Spacer />
            <Text font={9.5} fontWeight="bold" foregroundStyle={THEME.purple} monospacedDigit>
              {`${top.sharePct.toFixed(0)}%`}
            </Text>
          </HStack>
          <ProgressBar pct={top.sharePct} color={THEME.purple} height={4} />
        </VStack>
      ) : (
        <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>
          {data.status === "error" ? data.statusText : "暂无供应商记录"}
        </Text>
      )}

      <Spacer minLength={6} />

      <HStack spacing={4}>
        <Text
          font={10.5}
          fontWeight="semibold"
          foregroundStyle={THEME.text}
          monospacedDigit
          lineLimit={1}
          fixedSize={true}
        >
          {formatCost(data.cost)}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={9.5}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
          fixedSize={true}
        >
          {data.avgTtftSec > 0
            ? `${data.avgTtftSec.toFixed(1)}s·${data.avgTps}tps`
            : `${data.calls}次·${formatUpdatedTime(data.updatedAt)}`}
        </Text>
      </HStack>
    </VStack>
  )
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function DailyHeatmapGrid({
  dailyUsage,
  rows = 5,
  showFooter = true,
  maxCols = 30,
}: {
  dailyUsage: DailyUsageItem[]
  rows?: number
  showFooter?: boolean
  maxCols?: number
}) {
  const gap = 3

  // ── 日期 → 用量 字典 ──
  const byDate = new Map<string, number>()
  for (const item of dailyUsage || []) {
    if (!item?.date) continue
    const t = Math.max(0, item.tokens || 0)
    byDate.set(item.date, t)
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const buildCells = (total: number) => {
    // 先取出窗口内每一天的用量
    const raw: { date: string; tokens: number }[] = []
    for (let i = total - 1; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const key = toLocalDateKey(d)
      raw.push({ date: key, tokens: byDate.get(key) || 0 })
    }

    // ── 分档：按分位数而不是“占最大值比例” ──
    // 线性比例会被单个尖峰（如某天 148M）压扁：绝大多数日子都落到 level 1，
    // 整张图看起来就“发灰”。改用四分位后，活跃日能均匀铺开到 4 档。
    const nz = raw
      .map((r) => r.tokens)
      .filter((t) => t > 0)
      .sort((a, b) => a - b)

    let t1 = Infinity
    let t2 = Infinity
    let t3 = Infinity
    if (nz.length > 0) {
      const at = (p: number) => nz[Math.min(nz.length - 1, Math.max(0, Math.floor(p * nz.length)))]
      // 阈值偏向上半分位：大多数日子落在最淡的一档，高亮只做少量点缀，
      // 视觉上更接近 Magpie 官方热力图（大量深色 + 少量亮块）
      t1 = at(0.6)
      t2 = at(0.8)
      t3 = at(0.93)
      // 全部相等时避免三档阈值重叠
      if (t1 === t3) {
        t1 = nz[0]
        t2 = nz[0]
        t3 = nz[0]
      }
    }

    const cells: { date: string; level: number }[] = []
    let activeDays = 0
    for (const r of raw) {
      let level = 0
      if (r.tokens > 0) {
        activeDays += 1
        if (r.tokens <= t1) level = 1
        else if (r.tokens <= t2) level = 2
        else if (r.tokens <= t3) level = 3
        else level = 4
      }
      cells.push({ date: r.date, level })
    }
    return { cells, activeDays }
  }

  return (
    <GeometryReader frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      {({ size }) => {
        const footerH = showFooter ? 13 : 0
        // 1) 先由高度定出格子边长上限（行数固定）
        const cellCap = (size.height - footerH - gap * (rows - 1)) / rows
        if (cellCap <= 0) return <VStack />

        // 2) 用宽度反推能放几列，向上取整保证横向基本填满
        let cols = Math.max(2, Math.ceil((size.width + gap) / (cellCap + gap)))
        if (cols > maxCols) cols = maxCols

        // 3) 用实际列数反推边长（可能因向上取整而略小于上限）
        const cellW = (size.width - gap * (cols - 1)) / cols
        const cell = Math.max(3, Math.min(cellW, cellCap))

        const { cells, activeDays } = buildCells(cols * rows)
        const matrix: typeof cells[] = []
        for (let r = 0; r < rows; r++) {
          matrix.push(cells.slice(r * cols, (r + 1) * cols))
        }

        const gridW = cell * cols + gap * (cols - 1)
        const gridH = cell * rows + gap * (rows - 1)
        const radius = Math.max(1.2, Math.min(cell * 0.28, cell / 2))

        return (
          <VStack
            alignment="leading"
            spacing={showFooter ? 4 : 0}
            frame={{ width: size.width, height: size.height }}
          >
            <VStack alignment="leading" spacing={gap} frame={{ width: gridW, height: gridH }}>
              {matrix.map((row, rIdx) => (
                <HStack key={`row-${rIdx}`} spacing={gap} frame={{ width: gridW }}>
                  {row.map((cellData) => (
                    <RoundedRectangle
                      key={cellData.date}
                      cornerRadius={radius}
                      fill={HEATMAP_COLORS[cellData.level]}
                      frame={{ width: cell, height: cell }}
                    />
                  ))}
                </HStack>
              ))}
            </VStack>

            <Spacer minLength={0} />

            {showFooter ? (
              <HStack spacing={3} alignment="center" frame={{ width: size.width }}>
                <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
                  {`近 ${cols * rows} 天 · 活跃${activeDays}天`}
                </Text>
                <Spacer />
                <Text font={8} foregroundStyle={THEME.dim}>
                  少
                </Text>
                <HStack spacing={2}>
                  {HEATMAP_COLORS.map((color, idx) => (
                    <RoundedRectangle
                      key={`leg-${idx}`}
                      cornerRadius={1.5}
                      fill={color}
                      frame={{ width: 6.5, height: 6.5 }}
                    />
                  ))}
                </HStack>
                <Text font={8} foregroundStyle={THEME.dim}>
                  多
                </Text>
              </HStack>
            ) : null}
          </VStack>
        )
      }}
    </GeometryReader>
  )
}

function shortProviderName(name: string): string {
  const n = (name || "").trim()
  if (!n) return "--"
  const cleaned = n.split(/[（(]/)[0].trim()
  // 缩写：去掉空格，超过 8 字符则截断
  const compact = cleaned.replace(/\s+/g, "")
  return compact.length > 8 ? compact.slice(0, 7) + "…" : compact
}

/** 模型名紧凑化：去掉厂商后缀，缩写常见前缀，适配窄栏 */
function shortModelName(name: string): string {
  let n = (name || "").trim()
  if (!n) return "--"
  // 去掉 " · WorkBuddy" / " (SG)" 这类后缀
  n = n.split(" · ")[0]
  n = n.replace(/\s*[(（][^)）]*[)）]\s*$/, "")
  n = n.trim()

  // 已知名称映射（优先精确匹配，避免 "DeepSeek-V4.1-Flash" 被误处理）
  const known: [RegExp, string][] = [
    [/deepseek[-_.\s]*v?4\.1[-_.\s]*flash[-_.\s]*sg/i, "DS4.1-SG"],
    [/deepseek[-_.\s]*v?4\.1[-_.\s]*flash/i, "DS4.1"],
    [/gemini[-_.\s]*4[-_.\s]*hydrogen/i, "GM4-H"],
    [/gemini[-_.\s]*4[-_.\s]*neon/i, "GM4-N"],
    [/gemini[-_.\s]*3\.1[-_.\s]*flash/i, "GM3.1"],
    [/hy[-_.\s]*image/i, "HY-Img"],
  ]
  for (const [re, rep] of known) {
    if (re.test(n)) return rep
  }

  // 通用缩写：去掉连字符与空格，超过 10 字符截断
  n = n.replace(/[-_]/g, ".").replace(/\s+/g, "")
  const lower = n.toLowerCase()
  const prefixRules: [string, string][] = [
    ["deepseek", "DS"],
    ["gemini", "GM"],
    ["claude", "CL"],
    ["gpt", "GPT"],
    ["qwen", "QW"],
    ["llama", "LL"],
  ]
  for (const [pre, abbr] of prefixRules) {
    if (lower.startsWith(pre)) {
      n = abbr + n.slice(pre.length).replace(/^[.\-\s]+/, "")
      break
    }
  }

  return n.length > 10 ? n.slice(0, 9) + "…" : n
}

function MiniStat({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color: any
}) {
  return (
    <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.8}>
        {label}
      </Text>
      <Text
        font={12.5}
        fontWeight="bold"
        foregroundStyle={color}
        monospacedDigit
        lineLimit={1}
        minScaleFactor={0.6}
      >
        {value}
      </Text>
    </VStack>
  )
}

function MediumMagpieWidget({ data }: { data: MagpieDashboardData }) {
  const top3 = data.providers.slice(0, 3)
  const totalGroups = data.providers.length
  const unconfigured = data.status === "unconfigured"
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 11, bottom: 11, leading: 13, trailing: 13 }}
      widgetBackground={THEME.bg}
      widgetURL={unconfigured ? getConfigureURL() : getOpenURL()}
    >
      {/* 整卡顶栏 */}
      <HStack spacing={5} alignment="center">
        <Image
          systemName="chart.bar.xaxis"
          font={{ name: "system", size: 12.5, weight: "bold" }}
          foregroundStyle={THEME.purple}
        />
        <Text font={12.5} fontWeight="bold" foregroundStyle={THEME.text} lineLimit={1}>
          Magpie
        </Text>
        <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
          {periodLabel(data.period)}
        </Text>
        <Spacer minLength={4} />
        <HStack spacing={1.5} alignment="center">
          <Text font={7.5} foregroundStyle={THEME.dim} lineLimit={1}>
            少
          </Text>
          {HEATMAP_COLORS.map((color, idx) => (
            <RoundedRectangle
              key={`hdr-leg-${idx}`}
              cornerRadius={1}
              fill={color}
              frame={{ width: 4.5, height: 4.5 }}
            />
          ))}
          <Text font={7.5} foregroundStyle={THEME.dim} lineLimit={1}>
            多
          </Text>
        </HStack>
        <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
          {formatUpdatedTime(data.updatedAt)}
        </Text>
        <RefreshPill period={data.period} />
      </HStack>

      <Spacer minLength={7} />

      <HStack alignment="top" spacing={11} frame={{ maxWidth: "infinity" }}>
        {/* 左：总量与缓存 */}
        <VStack alignment="leading" spacing={0} frame={{ width: 104 }}>
          <Text
            font={24}
            fontWeight="bold"
            foregroundStyle={THEME.purple}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.65}
          >
            {data.status === "unconfigured" ? "未配置" : formatTokens(data.totalTokens)}
          </Text>

          <Spacer minLength={2} />

          <HStack spacing={3} alignment="center">
            <Text font={11} fontWeight="semibold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>
              {formatCost(data.cost)}
            </Text>
            {data.credits > 0 ? (
              <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
                {`+${data.credits.toFixed(0)}cr`}
              </Text>
            ) : null}
          </HStack>

          <Spacer minLength={5} />

          <HStack spacing={3} alignment="center">
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>
              缓存
            </Text>
            <Spacer minLength={2} />
            <Text font={9} fontWeight="bold" foregroundStyle={THEME.green} monospacedDigit lineLimit={1}>
              {`${data.cacheHitPct.toFixed(1)}%`}
            </Text>
          </HStack>

          <Spacer minLength={2} />

          <ProgressBar pct={data.cacheHitPct} color={THEME.green} height={3.5} />

          <Spacer minLength={7} />

          {/* 左下：Top 3 供应商占比 */}
          {top3.length > 0 ? (
            <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity" }}>
              {top3.map((p, idx) => (
                <VStack key={p.id} alignment="leading" spacing={2}>
                  <HStack spacing={3} alignment="center">
                    <Circle
                      fill={PROVIDER_COLORS[idx % PROVIDER_COLORS.length] as any}
                      frame={{ width: 5, height: 5 }}
                    />
                    <Text
                      font={8.5}
                      fontWeight="medium"
                      foregroundStyle={THEME.text}
                      lineLimit={1}
                      minScaleFactor={0.7}
                      allowsTightening={true}
                    >
                      {shortProviderName(p.name)}
                    </Text>
                    <Spacer minLength={2} />
                    <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
                      {`${p.sharePct.toFixed(0)}%`}
                    </Text>
                  </HStack>
                  <ProgressBar
                    pct={p.sharePct}
                    color={PROVIDER_COLORS[idx % PROVIDER_COLORS.length] as any}
                    height={2.5}
                    width={96}
                  />
                </VStack>
              ))}
              {totalGroups > top3.length ? (
                <Text font={8} foregroundStyle={THEME.dim} lineLimit={1}>
                  {`另 ${totalGroups - top3.length} 家供应商`}
                </Text>
              ) : null}
            </VStack>
          ) : (
            <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
              {`${totalGroups} 家供应商`}
            </Text>
          )}
        </VStack>

        {/* 右：4 指标 + 每日热力图 */}
        <VStack alignment="leading" spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          {/* 右上：4 指标一行 */}
          <HStack spacing={6} alignment="top" frame={{ maxWidth: "infinity" }}>
            <MiniStat
              label={`请求 ${data.successRatePct.toFixed(0)}%`}
              value={formatTokens(data.calls)}
              color={data.successRatePct >= 98 ? THEME.text : THEME.orange}
            />
            <MiniStat
              label="首字延迟"
              value={data.avgTtftSec > 0 ? `${data.avgTtftSec.toFixed(1)}s` : "--"}
              color={data.avgTtftSec > 5 ? THEME.orange : THEME.text}
            />
            <MiniStat
              label="解码"
              value={data.avgTps > 0 ? `${data.avgTps}tps` : "--"}
              color={THEME.text}
            />
            <MiniStat
              label="未计价"
              value={`${data.unpricedPct.toFixed(0)}%`}
              color={data.unpricedPct >= 20 ? THEME.orange : THEME.dim}
            />
          </HStack>

          <Spacer minLength={6} />

          {/* 右下：每日用量热力图（图例在上方顶栏） */}
          {data.status === "unconfigured" ? (
            <VStack alignment="center" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
              <Text font={10.5} foregroundStyle={THEME.dim} lineLimit={2}>
                打开 App 粘贴管理台链接
              </Text>
            </VStack>
          ) : (
            <DailyHeatmapGrid dailyUsage={data.dailyUsage || []} rows={5} showFooter={false} />
          )}
        </VStack>
      </HStack>
    </VStack>
  )
}

function LargeMagpieWidget({ data }: { data: MagpieDashboardData }) {
  const list = data.providers.slice(0, 4)
  const unconfigured = data.status === "unconfigured"
  return (
    <VStack
      alignment="leading"
      spacing={4}
      padding={{ top: 12, bottom: 12, leading: 16, trailing: 16 }}
      widgetBackground={THEME.bg}
      widgetURL={unconfigured ? getConfigureURL() : getOpenURL()}
    >
      {/* 顶栏 */}
      <HStack spacing={6} alignment="center">
        <Image
          systemName="chart.bar.xaxis"
          font={{ name: "system", size: 15, weight: "bold" }}
          foregroundStyle={THEME.purple}
        />
        <Text font={15} fontWeight="bold" foregroundStyle={THEME.text}>
          {`Magpie · ${periodLabel(data.period)}`}
        </Text>
        <Spacer />
        <Text font={10} foregroundStyle={THEME.dim} monospacedDigit>
          {`更新于 ${formatUpdatedTime(data.updatedAt)}`}
        </Text>
        <RefreshPill period={data.period} />
      </HStack>

      {/* 2×3 宫格总览 */}
      <HStack spacing={8}>
        <StatCard label="总 Tokens" value={formatTokens(data.totalTokens)} color={THEME.purple} />
        <StatCard label="现金费用" value={formatCost(data.cost)} color={THEME.text} />
        <StatCard label="缓存命中" value={`${data.cacheHitPct.toFixed(1)}%`} color={THEME.green} />
      </HStack>

      <HStack spacing={8}>
        <StatCard
          label="请求/成功率"
          value={`${data.calls}·${data.successRatePct.toFixed(0)}%`}
          color={data.successRatePct >= 98 ? THEME.text : THEME.orange}
        />
        <StatCard
          label="首字延迟"
          value={data.avgTtftSec > 0 ? `${data.avgTtftSec.toFixed(1)}s` : "--"}
          color={data.avgTtftSec > 5 ? THEME.orange : THEME.text}
        />
        <StatCard
          label="解码速度"
          value={data.avgTps > 0 ? `${data.avgTps}tps` : "--"}
          color={THEME.text}
        />
      </HStack>

      {/* 警示与供应商计数合并为一行，节省高度 */}
      <HStack spacing={8}>
        {data.unpricedPct >= 20 ? (
          <Text font={10} fontWeight="semibold" foregroundStyle={THEME.orange} monospacedDigit lineLimit={1}>
            {`未计价 ${data.unpricedPct.toFixed(0)}%`}
          </Text>
        ) : null}
        {data.slowPct >= 20 ? (
          <Text font={10} fontWeight="semibold" foregroundStyle={THEME.orange} monospacedDigit lineLimit={1}>
            {`慢请求 ${data.slowPct.toFixed(0)}%`}
          </Text>
        ) : null}
        {data.probeCalls > 0 ? (
          <Text font={10} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
            {`探活 ${data.probeCalls} 次已剔除`}
          </Text>
        ) : null}
        <Spacer minLength={4} />
        <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>
          {`${data.providers.length} 家供应商`}
        </Text>
      </HStack>

      {list.length === 0 ? (
        <VStack alignment="center" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <Text font={12} foregroundStyle={THEME.dim}>
            {data.status === "unconfigured"
              ? "请先打开 App 配置 Magpie 管理台链接"
              : data.errorMessage || "当前周期暂无供应商调用数据"}
          </Text>
        </VStack>
      ) : (
        <VStack alignment="leading" spacing={3}>
          {list.map((item, idx) => (
            <ProviderRow key={item.id} item={item} index={idx} compact={false} />
          ))}
        </VStack>
      )}

      <Spacer minLength={2} />

      {/* 底部：每日用量热力图，占满剩余高度（随供应商数量自适应） */}
      <HStack spacing={4} alignment="center">
        <Text font={10} fontWeight="semibold" foregroundStyle={THEME.dim}>
          每日用量
        </Text>
        <Spacer />
        <Text font={8} foregroundStyle={THEME.dim}>
          少
        </Text>
        <HStack spacing={2}>
          {HEATMAP_COLORS.map((color, idx) => (
            <RoundedRectangle
              key={`hl-${idx}`}
              cornerRadius={1.5}
              fill={color}
              frame={{ width: 6, height: 6 }}
            />
          ))}
        </HStack>
        <Text font={8} foregroundStyle={THEME.dim}>
          多
        </Text>
      </HStack>

      <VStack
        alignment="leading"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        {data.status === "unconfigured" ? (
          <Text font={11} foregroundStyle={THEME.dim}>
            打开 App 粘贴管理台链接
          </Text>
        ) : (
          <DailyHeatmapGrid
            dailyUsage={data.dailyUsage || []}
            rows={list.length >= 3 ? 3 : 4}
            showFooter={false}
            maxCols={24}
          />
        )}
      </VStack>
    </VStack>
  )
}
export default function MagpieWidgetView() {
  const data = getCachedData()
  const family = Widget.family
  if (family === "systemSmall") return <SmallMagpieWidget data={data} />
  if (family === "systemLarge" || family === "systemExtraLarge") {
    return <LargeMagpieWidget data={data} />
  }
  return <MediumMagpieWidget data={data} />
}

async function main() {
  const period = normalizePeriod(Widget.parameter)
  const cached = getCachedData()
  const age = Date.now() - (Date.parse(cached.updatedAt || "") || 0)
  const needRefresh =
    cached.status !== "online" ||
    cached.period !== period ||
    age >= FRESH_TTL_MS

  if (needRefresh) {
    await refreshMagpieUsage(period).catch(() => null)
  }

  const nextRefresh = new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000)
  Widget.present(<MagpieWidgetView />, {
    policy: "after",
    date: nextRefresh,
  })
}

main()
