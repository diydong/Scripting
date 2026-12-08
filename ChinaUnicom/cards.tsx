import {
  Button,
  Circle,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from "scripting"
import { RefreshUnicomWidgetIntent } from "./app_intents"
import { THEME, formatTime, remainColor } from "./theme"
import { UNICOM_LOGO_PATH, type UnicomData } from "./unicom"

const UNICOM_LOGO_IMAGE = (() => {
  try {
    return (globalThis as any).UIImage?.fromFile(UNICOM_LOGO_PATH) || null
  } catch {
    return null
  }
})()

function UnicomLogo({ size }: { size: number }) {
  if (UNICOM_LOGO_IMAGE) {
    return (
      <Image
        image={UNICOM_LOGO_IMAGE}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  return (
    <Image
      systemName="antenna.radiowaves.left.and.right"
      font={{ name: "system", size }}
      foregroundStyle="#E60012"
    />
  )
}

function RefreshButton() {
  return (
    <Button intent={RefreshUnicomWidgetIntent()} buttonStyle="plain">
      <ZStack frame={{ width: 22, height: 22 }}>
        <Circle
          fill={{ light: "rgba(0,0,0,0.04)", dark: "rgba(255,255,255,0.08)" } as any}
        />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(0,0,0,0.06)", dark: "rgba(255,255,255,0.12)" } as any,
            strokeStyle: { lineWidth: 0.8 },
          }}
        />
        <Image
          systemName="arrow.triangle.2.circlepath"
          font={{ name: "system", size: 10.5 }}
          foregroundStyle={{ light: "#64748B", dark: "#94A3B8" } as any}
        />
      </ZStack>
    </Button>
  )
}

function ProgressBar({
  value,
  color,
  height = 4.5,
}: {
  value: number
  color?: any
  height?: number
}) {
  const v = Math.max(0, Math.min(100, value)) / 100
  const barColor = color || remainColor(value)
  const r = height / 2

  return (
    <ZStack alignment="leading" frame={{ maxWidth: "infinity", height }}>
      <RoundedRectangle
        fill={{ light: "#E2E8F0", dark: "#1E293B" } as any}
        cornerRadius={r}
        frame={{ maxWidth: "infinity", height }}
      />
      <GeometryReader>
        {(p: any) =>
          v > 0 ? (
            <RoundedRectangle
              fill={barColor}
              cornerRadius={r}
              frame={{ width: Math.max(height, Math.round(p.size.width * v)), height }}
            />
          ) : (
            <VStack />
          )
        }
      </GeometryReader>
    </ZStack>
  )
}

function formatValueWithUnit(val: string, unit: string): string {
  if (!val || val === "--" || val === "不限量") return val || "--"
  return unit ? `${val} ${unit}` : val
}

// ── 小号卡片（与 DashBoard-Kit 视觉一致，修复底部文字截断 & 未同步状态指示）──
// syncFailed: 上次自动刷新失败（如 Cookie 过期）时，用红点 + 「同步失败」提示，避免旧数据被当成新数据
export function UnicomSmallCard({
  data,
  syncFailed,
}: {
  data: UnicomData
  syncFailed?: boolean
}) {
  const flowPct = data.synced ? (data.flowUnlimited ? 100 : data.flowRemainPct) : 0
  const voicePct = data.synced ? (data.voiceUnlimited ? 100 : data.voiceRemainPct) : 0

  const flowColor = data.synced ? remainColor(flowPct) : THEME.dim
  const voiceColor = data.synced ? remainColor(voicePct) : THEME.dim
  const statusDotColor = syncFailed ? "#EF4444" : data.synced ? "#10B981" : "#F59E0B"

  const flowDisplay = data.synced
    ? formatValueWithUnit(data.flowNumber, data.flowUnit)
    : "--"
  const voiceDisplay = data.synced
    ? formatValueWithUnit(data.voiceNumber, data.voiceUnit)
    : "--"

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 12, bottom: 10, leading: 13, trailing: 13 }}
      widgetBackground={THEME.bg}
    >
      <HStack spacing={3} alignment="center" frame={{ height: 18 }}>
        <UnicomLogo size={15} />
        <Text
          font={11}
          fontWeight="bold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.7}
          allowsTightening={true}
        >
          中国联通
        </Text>
        <Circle fill={statusDotColor} frame={{ width: 5, height: 5 }} />
        <Spacer minLength={1} />
        <Text
          font={8.5}
          fontWeight="medium"
          foregroundStyle={syncFailed ? ("#F87171" as any) : THEME.dim}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
          allowsTightening={true}
        >
          {syncFailed
            ? "同步失败"
            : data.synced
              ? formatTime(data.updatedAt)
              : "--:--"}
        </Text>
        <Spacer minLength={1} />
        <RefreshButton />
      </HStack>

      <Spacer minLength={3} />

      <Text font={9.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
        {data.feeTitle || "话费余额"}
      </Text>
      <HStack alignment="lastTextBaseline" spacing={2}>
        <Text
          font={22}
          fontWeight="bold"
          foregroundStyle={THEME.red}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {data.feeBalance}
        </Text>
        <Text font={10} fontWeight="bold" foregroundStyle={THEME.dim}>
          {data.feeUnit}
        </Text>
      </HStack>

      <Spacer minLength={5} />

      {/* 流量 */}
      <VStack alignment="leading" spacing={3}>
        <HStack spacing={4} alignment="center">
          <Text font={10} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
            {data.flowTitle || "剩余流量"}
          </Text>
          <Spacer minLength={2} />
          <Text
            font={9.5}
            foregroundStyle={THEME.dim}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.75}
            allowsTightening={true}
          >
            {flowDisplay}
          </Text>
        </HStack>
        <HStack spacing={6} alignment="center">
          <ProgressBar value={flowPct} color={flowColor} height={4.5} />
          <Text
            font={10}
            fontWeight="bold"
            foregroundStyle={flowColor}
            monospacedDigit
            lineLimit={1}
          >
            {data.synced ? `${Math.round(flowPct)}%` : "--"}
          </Text>
        </HStack>
      </VStack>

      <Spacer minLength={5} />

      {/* 语音 */}
      <VStack alignment="leading" spacing={3}>
        <HStack spacing={4} alignment="center">
          <Text font={10} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
            {data.voiceTitle || "剩余语音"}
          </Text>
          <Spacer minLength={2} />
          <Text
            font={9.5}
            foregroundStyle={THEME.dim}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.75}
            allowsTightening={true}
          >
            {voiceDisplay}
          </Text>
        </HStack>
        <HStack spacing={6} alignment="center">
          <ProgressBar value={voicePct} color={voiceColor} height={4.5} />
          <Text
            font={10}
            fontWeight="bold"
            foregroundStyle={voiceColor}
            monospacedDigit
            lineLimit={1}
          >
            {data.synced ? `${Math.round(voicePct)}%` : "--"}
          </Text>
        </HStack>
      </VStack>

      <Spacer minLength={5} />

      {/* 底部指标：可用积分 + 已用流量（无已用流量时展示更新时间），允许紧凑缩放防截断 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <HStack spacing={2.5} alignment="center">
          <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.75}>
            积分
          </Text>
          <Text
            font={9.5}
            fontWeight="bold"
            foregroundStyle={THEME.gold}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.75}
            allowsTightening={true}
          >
            {data.pointBalance}
          </Text>
        </HStack>
        <Spacer minLength={2} />
        {data.flowUsedDisplay ? (
          <HStack spacing={2.5} alignment="center">
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.75}>
              已用
            </Text>
            <Text
              font={9.5}
              fontWeight="bold"
              foregroundStyle={THEME.text}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.7}
              allowsTightening={true}
            >
              {data.flowUsedDisplay}
            </Text>
          </HStack>
        ) : (
          <Text
            font={8.5}
            foregroundStyle={THEME.dim}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.75}
          >
            {data.synced ? formatTime(data.updatedAt) : "点击右上角刷新"}
          </Text>
        )}
      </HStack>
    </VStack>
  )
}

// ── 中号卡片（左侧监控 + 右侧 2x2 矩阵）──
export function UnicomMediumCard({
  data,
  syncFailed,
}: {
  data: UnicomData
  syncFailed?: boolean
}) {
  const cTitle = { light: "#1E293B", dark: "#F8FAFC" } as any
  const cLabel = { light: "#64748B", dark: "#94A3B8" } as any
  const cDivider = { light: "rgba(0,0,0,0.08)", dark: "rgba(255,255,255,0.12)" } as any
  const cCellBg = { light: "#F8FAFC", dark: "#1E293B" } as any
  const cCellBorder = { light: "rgba(15,23,42,0.06)", dark: "rgba(255,255,255,0.08)" } as any

  const flowPct = data.synced ? (data.flowUnlimited ? 100 : data.flowRemainPct) : 0
  const voicePct = data.synced ? (data.voiceUnlimited ? 100 : data.voiceRemainPct) : 0
  const flowColor = data.synced ? remainColor(flowPct) : THEME.dim
  const voiceColor = data.synced ? remainColor(voicePct) : THEME.dim
  const statusDotColor = syncFailed ? "#EF4444" : data.synced ? "#10B981" : "#F59E0B"

  const flowDisplay = data.synced
    ? formatValueWithUnit(data.flowNumber, data.flowUnit)
    : "--"
  const voiceDisplay = data.synced
    ? formatValueWithUnit(data.voiceNumber, data.voiceUnit)
    : "--"

  const renderCell = (icon: string, label: string, value: string, valueColor: any) => (
    <ZStack frame={{ maxWidth: "infinity" }}>
      <RoundedRectangle
        fill={cCellBg}
        cornerRadius={7}
        stroke={{ shapeStyle: cCellBorder, strokeStyle: { lineWidth: 0.8 } }}
      />
      <VStack
        alignment="leading"
        spacing={2.5}
        padding={{ top: 7, bottom: 7, leading: 8, trailing: 8 }}
      >
        <HStack spacing={3} alignment="center">
          <Image systemName={icon} font={{ name: "system", size: 9.5 }} foregroundStyle={valueColor} />
          <Text font={9.5} fontWeight="medium" foregroundStyle={cLabel} lineLimit={1} minScaleFactor={0.8}>
            {label}
          </Text>
        </HStack>
        <Text
          font={12.5}
          fontWeight="bold"
          foregroundStyle={valueColor}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {value}
        </Text>
      </VStack>
    </ZStack>
  )

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 14, bottom: 12, leading: 16, trailing: 16 }}
      widgetBackground={{ light: "#FFFFFF", dark: "#0F172A" } as any}
    >
      <HStack spacing={6} alignment="center">
        <UnicomLogo size={18} />
        <Text font={15.5} fontWeight="bold" foregroundStyle={cTitle}>
          中国联通
        </Text>
        <Circle fill={statusDotColor} frame={{ width: 6, height: 6 }} />
        <Spacer />
        <Text
          font={10.5}
          fontWeight="medium"
          foregroundStyle={syncFailed ? ("#F87171" as any) : cLabel}
          monospacedDigit
        >
          {syncFailed
            ? `同步失败 ${formatTime(data.updatedAt)}`
            : data.synced
              ? formatTime(data.updatedAt)
              : "--:--"}
        </Text>
        <RefreshButton />
      </HStack>

      <Spacer minLength={8} />

      <HStack alignment="center" spacing={0}>
        <VStack alignment="leading" spacing={5} frame={{ width: 118 }}>
          <VStack alignment="leading" spacing={2}>
            <HStack spacing={4} alignment="center">
              <Image
                systemName="bolt.horizontal.circle.fill"
                font={{ name: "system", size: 10 }}
                foregroundStyle={THEME.red}
              />
              <Text font={10} fontWeight="medium" foregroundStyle={cLabel} lineLimit={1}>
                {data.feeTitle || "话费余额"}
              </Text>
            </HStack>
            <HStack alignment="lastTextBaseline" spacing={2}>
              <Text font={19} fontWeight="bold" foregroundStyle={THEME.red} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                {data.feeBalance}
              </Text>
              <Text font={10} fontWeight="bold" foregroundStyle={cLabel}>
                {data.feeUnit}
              </Text>
            </HStack>
          </VStack>

          <VStack alignment="leading" spacing={2.5}>
            <HStack spacing={4} alignment="center">
              <Image
                systemName="antenna.radiowaves.left.and.right"
                font={{ name: "system", size: 10 }}
                foregroundStyle={flowColor}
              />
              <Text font={10} fontWeight="medium" foregroundStyle={cLabel} lineLimit={1}>
                {data.flowTitle || "剩余流量"}
              </Text>
              <Spacer minLength={2} />
              <Text font={9} fontWeight="bold" foregroundStyle={flowColor} monospacedDigit lineLimit={1}>
                {data.synced ? `${Math.round(flowPct)}%` : "--"}
              </Text>
            </HStack>
            <ProgressBar value={flowPct} color={flowColor} height={4.5} />
            <Text font={9.5} fontWeight="bold" foregroundStyle={cTitle} monospacedDigit lineLimit={1} minScaleFactor={0.8}>
              {flowDisplay}
            </Text>
          </VStack>

          <VStack alignment="leading" spacing={2.5}>
            <HStack spacing={4} alignment="center">
              <Image
                systemName="phone.badge.waveform.fill"
                font={{ name: "system", size: 10 }}
                foregroundStyle={voiceColor}
              />
              <Text font={10} fontWeight="medium" foregroundStyle={cLabel} lineLimit={1}>
                {data.voiceTitle || "剩余语音"}
              </Text>
              <Spacer minLength={2} />
              <Text font={9} fontWeight="bold" foregroundStyle={voiceColor} monospacedDigit lineLimit={1}>
                {data.synced ? `${Math.round(voicePct)}%` : "--"}
              </Text>
            </HStack>
            <ProgressBar value={voicePct} color={voiceColor} height={4.5} />
            <Text font={9.5} fontWeight="bold" foregroundStyle={cTitle} monospacedDigit lineLimit={1} minScaleFactor={0.8}>
              {voiceDisplay}
            </Text>
          </VStack>
        </VStack>

        <Spacer minLength={9} />

        <RoundedRectangle fill={cDivider} cornerRadius={0.5} frame={{ width: 1, height: 72 }} />

        <Spacer minLength={9} />

        <VStack alignment="leading" spacing={5} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
            {renderCell("bolt.horizontal.circle.fill", data.feeTitle || "话费余额", `${data.feeBalance} ${data.feeUnit}`, THEME.red)}
            {renderCell("antenna.radiowaves.left.and.right", data.flowTitle || "剩余流量", flowDisplay, flowColor)}
          </HStack>
          <HStack spacing={5} frame={{ maxWidth: "infinity" }}>
            {renderCell("phone.badge.waveform.fill", data.voiceTitle || "剩余语音", voiceDisplay, voiceColor)}
            {data.flowUsedDisplay
              ? renderCell("chart.bar.fill", "已用流量", data.flowUsedDisplay, THEME.blue)
              : renderCell("gift.fill", data.pointTitle || "可用积分", `${data.pointBalance}`, THEME.gold)}
          </HStack>
        </VStack>
      </HStack>

      <Spacer minLength={7} />

      <HStack spacing={6} alignment="center">
        <Text font={9.5} foregroundStyle={cLabel} lineLimit={1} minScaleFactor={0.8}>
          {data.cookieSource
            ? `来源：${data.cookieSource}${data.pointBalance && data.pointBalance !== "--" ? ` · 积分 ${data.pointBalance}` : ""}`
            : "联通营业厅 · 10010v4 / BoxJS"}
        </Text>
        <Spacer />
        <Text font={9.5} foregroundStyle={cLabel} monospacedDigit>
          {data.dataMode === "generalOnly" ? "通用口径" : "官方口径"}
        </Text>
      </HStack>
    </VStack>
  )
}

// 统一根据尺寸自适应的 UnicomCard
export function UnicomCard({
  data,
  family,
  syncFailed,
}: {
  data: UnicomData
  family?: string
  syncFailed?: boolean
}) {
  if (family === "systemMedium" || family === "systemLarge") {
    return <UnicomMediumCard data={data} syncFailed={syncFailed} />
  }
  return <UnicomSmallCard data={data} syncFailed={syncFailed} />
}
