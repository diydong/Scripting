import {
  HStack,
  Image,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
  gradient,
  type Color,
  type WidgetFamily
} from "scripting"
import { getDisplayStatusLabel } from "./scoring"
import type { RankedItem, Top7Config, Top7Payload } from "./types"

/* ------------------------------------------------------------------ */
/* 视觉常量：对齐 widget3 3.4.3 原始 800×400（裁切后 800×382）坐标系   */
/* ------------------------------------------------------------------ */

const VIRTUAL_W = 800
const CARD_W = 180
const CARD_H = 270
const CARD_RADIUS = 20
const GRID_W = 580
const GRID_H = 1120

/**
 * 与 widget3._build_poster_grid 完全一致的 7 卡位置（相对网格中心 (290, 560) 的偏移）
 * 绘制顺序决定遮挡层次，Index 0（最高分）位于视觉焦点中心。
 */
const POSTER_SLOTS: { dx: number; dy: number }[] = [
  { dx: 0, dy: -135 },     // #1 col 1, row 1（中心主位）
  { dx: -200, dy: 20 },    // #2 col 0, row 2
  { dx: -200, dy: -270 },  // #3 col 0, row 1
  { dx: 0, dy: -425 },     // #4 col 1, row 0
  { dx: 200, dy: -290 },   // #5 col 2, row 0
  { dx: 200, dy: 0 },      // #6 col 2, row 1
  { dx: 0, dy: 155 }       // #7 col 1, row 2
]

const BG_LINEAR = gradient("linear", {
  colors: ["#1C1C20", "#000000"],
  startPoint: "top",
  endPoint: "bottom"
})

/** 透明/模糊壁纸模式下，正文使用的增强描边阴影，保证字不被浅色壁纸吃掉 */
const TEXT_SHADOW_TRANSPARENT = {
  color: "rgba(0,0,0,0.85)" as Color,
  radius: 3,
  x: 0,
  y: 1
}

const TEXT_SHADOW_NORMAL = {
  color: "rgba(0,0,0,0.65)" as Color,
  radius: 2,
  x: 0,
  y: 1
}

/**
 * 判断当前是否处于真正「透明」渲染环境：
 * - Widget.isTransparentMode：系统「透明背景」小组件，背景由系统绘制
 * - Widget.isBlurMode：系统「模糊背景」小组件，背景由系统绘制
 * - Widget.isTransparentBackground：普通小组件里用户开启的「模拟透明背景」
 * - force：配置页手动开关 / 预览覆盖
 * 以上任一情况都必须保持内容层完全透明，否则会把系统/壁纸层盖死。
 */
export function isTransparentContext(force?: boolean): boolean {
  return Boolean(
    force ||
      Widget.isTransparentMode ||
      Widget.isBlurMode ||
      Widget.isTransparentBackground
  )
}

export function posterKey(item: Pick<RankedItem, "mediaType" | "tmdbid">): string {
  return `${item.mediaType}_${item.tmdbid}`
}

function getRowColors(
  item: RankedItem,
  index: number,
  maxLines: number,
  seasonFinaleBoostEnabled: boolean
): { labelColor: Color; titleColor: Color } {
  const maxAlpha = 255
  const minAlpha = 76
  const step = (maxAlpha - minAlpha) / Math.max(1, maxLines - 1)
  const alpha = Math.max(minAlpha, Math.min(maxAlpha, maxAlpha - index * step)) / 255

  const isFinale = Boolean(seasonFinaleBoostEnabled && item.isSeasonFinale)
  const isMovie = item.mediaType === "movie"

  if (isFinale) {
    const c = `rgba(255, 96, 48, ${alpha.toFixed(3)})` as Color
    return { labelColor: c, titleColor: c }
  }
  if (isMovie) {
    return {
      labelColor: `rgba(96, 196, 255, ${(alpha * 0.9).toFixed(3)})` as Color,
      titleColor: `rgba(96, 196, 255, ${alpha.toFixed(3)})` as Color
    }
  }
  return {
    labelColor: `rgba(255, 255, 255, ${(alpha * 0.8).toFixed(3)})` as Color,
    titleColor: `rgba(255, 255, 255, ${alpha.toFixed(3)})` as Color
  }
}

/* ------------------------------------------------------------------ */
/* 单张海报卡片（支持本地缓存 UIImage 与占位渐进卡）                    */
/* ------------------------------------------------------------------ */

function PosterCard({
  item,
  image,
  width,
  height,
  cornerRadius
}: {
  item: RankedItem
  image?: UIImage
  width: number
  height: number
  cornerRadius: number
}) {
  if (image) {
    return (
      <ZStack
        frame={{ width, height }}
        shadow={{ color: "rgba(0,0,0,0.42)", radius: 3, x: 1.5, y: 2.5 }}
      >
        <Image
          image={image}
          resizable
          scaleToFill
          interpolation="high"
          antialiased
          frame={{ width, height }}
          clipped
          clipShape={{ type: "rect", cornerRadius }}
        />
      </ZStack>
    )
  }

  return (
    <ZStack
      frame={{ width, height }}
      shadow={{ color: "rgba(0,0,0,0.42)", radius: 3, x: 1.5, y: 2.5 }}
    >
      <RoundedRectangle
        cornerRadius={cornerRadius}
        fill={gradient("linear", {
          colors: ["#2A3648", "#0A0C12"],
          startPoint: "top",
          endPoint: "bottom"
        })}
        frame={{ width, height }}
      />
      <Text
        font={Math.max(9, Math.round(width * 0.14))}
        fontWeight="semibold"
        foregroundStyle="rgba(240,240,240,0.86)"
        multilineTextAlignment="center"
        lineLimit={3}
        padding={Math.max(4, Math.round(width * 0.08))}
        shadow={{ color: "rgba(0,0,0,0.6)", radius: 2, x: 0, y: 1 }}
      >
        {item.name}
      </Text>
    </ZStack>
  )
}

/* ------------------------------------------------------------------ */
/* 倾斜 15° Top7 海报堆叠层                                            */
/* ------------------------------------------------------------------ */

function TiltedPosterWall({
  items,
  posters,
  scale,
  offsetX,
  offsetY
}: {
  items: RankedItem[]
  posters: Record<string, UIImage>
  scale: number
  offsetX: number
  offsetY: number
}) {
  const cardW = CARD_W * scale
  const cardH = CARD_H * scale
  const radius = Math.max(5, CARD_RADIUS * scale)

  return (
    <ZStack offset={{ x: offsetX, y: offsetY }}>
      <ZStack
        frame={{ width: GRID_W * scale, height: GRID_H * scale }}
        rotationEffect={15}
      >
        {items.slice(0, POSTER_SLOTS.length).map((item, idx) => {
          const slot = POSTER_SLOTS[idx]
          const img = posters[posterKey(item)]
          return (
            <ZStack
              key={`${item.mediaType}_${item.tmdbid}_${idx}`}
              offset={{ x: slot.dx * scale, y: slot.dy * scale }}
            >
              <PosterCard
                item={item}
                image={img}
                width={cardW}
                height={cardH}
                cornerRadius={radius}
              />
            </ZStack>
          )
        })}
      </ZStack>
    </ZStack>
  )
}

/* ------------------------------------------------------------------ */
/* 背景暗角与左侧文字护读遮罩                                          */
/* ------------------------------------------------------------------ */

function DarkBackdropLayers({
  width,
  height,
  leftFadeRatio = 0.56,
  transparent = false
}: {
  width: number
  height: number
  leftFadeRatio?: number
  transparent?: boolean
}) {
  return (
    <ZStack frame={{ width, height }}>
      {/* 基础深色垂直渐变：透明模式下完全跳过，让系统/壁纸层透出来 */}
      {transparent ? null : <Rectangle fill={BG_LINEAR} frame={{ width, height }} />}

      {/* 围绕右侧海报中心的暗角渐晕（透明模式大幅弱化） */}
      <Rectangle
        fill={gradient("radial", {
          stops: transparent
            ? [
                { color: "rgba(0,0,0,0.0)", location: 0.0 },
                { color: "rgba(0,0,0,0.08)", location: 0.45 },
                { color: "rgba(0,0,0,0.52)", location: 1.0 }
              ]
            : [
                { color: "rgba(0,0,0,0.0)", location: 0.0 },
                { color: "rgba(0,0,0,0.22)", location: 0.45 },
                { color: "rgba(0,0,0,0.74)", location: 1.0 }
              ],
          center: { x: 0.7, y: 0.48 },
          startRadius: width * 0.05,
          endRadius: width * 0.85
        })}
        frame={{ width, height }}
      />

      {/* 左侧渐变暗幕：保证左侧文字清晰易读（透明模式减弱，保留壁纸质感） */}
      <Rectangle
        fill={gradient("linear", {
          stops: transparent
            ? [
                { color: "rgba(0,0,0,0.42)", location: 0 },
                { color: "rgba(0,0,0,0.22)", location: leftFadeRatio * 0.65 },
                { color: "rgba(0,0,0,0.0)", location: leftFadeRatio }
              ]
            : [
                { color: "rgba(0,0,0,0.72)", location: 0 },
                { color: "rgba(0,0,0,0.45)", location: leftFadeRatio * 0.65 },
                { color: "rgba(0,0,0,0.0)", location: leftFadeRatio }
              ],
          startPoint: "leading",
          endPoint: "trailing"
        })}
        frame={{ width, height }}
      />
    </ZStack>
  )
}

/* ------------------------------------------------------------------ */
/* 中号 (4×2) — 1:1 复刻 widget3 经典左侧倒计时 + 右侧倾斜海报墙        */
/* ------------------------------------------------------------------ */

function MediumTop7View({
  payload,
  posters,
  config,
  width,
  height,
  transparent = false
}: {
  payload: Top7Payload
  posters: Record<string, UIImage>
  config: Top7Config
  width: number
  height: number
  transparent?: boolean
}) {
  const s = width / VIRTUAL_W
  const textItems = payload.top7ForText.slice(0, 6)
  const fontSize = Math.max(10, Math.round(24 * s * 10) / 10)
  const statusWidth = Math.round(78 * s)
  const leftPad = Math.round(30 * s)
  const rowGap = Math.max(4, Math.round(22 * s))
  const textAreaWidth = Math.round(width * 0.52)
  const textShadow = transparent ? TEXT_SHADOW_TRANSPARENT : TEXT_SHADOW_NORMAL

  return (
    <ZStack
      frame={{ width, height }}
      clipped
      widgetBackground={transparent ? undefined : BG_LINEAR}
    >
      {/* 背景层 */}
      <DarkBackdropLayers
        width={width}
        height={height}
        leftFadeRatio={0.54}
        transparent={transparent}
      />

      {/* 右侧倾斜海报墙 */}
      <TiltedPosterWall
        items={payload.top7ByScore}
        posters={posters}
        scale={s}
        offsetX={160 * s}
        offsetY={140 * s}
      />

      {/* 左侧轻薄护读渐层，防止长标题与左边缘海报直接打架 */}
      <Rectangle
        fill={gradient("linear", {
          stops: transparent
            ? [
                { color: "rgba(0,0,0,0.46)", location: 0.0 },
                { color: "rgba(0,0,0,0.26)", location: 0.34 },
                { color: "rgba(0,0,0,0.0)", location: 0.56 }
              ]
            : [
                { color: "rgba(0,0,0,0.78)", location: 0.0 },
                { color: "rgba(0,0,0,0.52)", location: 0.34 },
                { color: "rgba(0,0,0,0.0)", location: 0.56 }
              ],
          startPoint: "leading",
          endPoint: "trailing"
        })}
        frame={{ width, height }}
      />

      {/* 左侧 6 行节目倒计时列表 */}
      <HStack
        alignment="center"
        frame={{ width, height, alignment: "leading" }}
      >
        <VStack
          alignment="leading"
          spacing={rowGap}
          padding={{ leading: leftPad, top: Math.round(10 * s), bottom: Math.round(10 * s) }}
          frame={{ width: textAreaWidth, alignment: "leading" }}
        >
          {textItems.length > 0 ? (
            textItems.map((item, idx) => {
              const { labelColor, titleColor } = getRowColors(
                item,
                idx,
                6,
                config.seasonFinaleBoostEnabled
              )
              const label = getDisplayStatusLabel(item)
              return (
                <HStack
                  key={`${item.mediaType}_${item.tmdbid}_row_${idx}`}
                  spacing={Math.max(4, Math.round(6 * s))}
                  alignment="firstTextBaseline"
                >
                  <Text
                    font={fontSize}
                    fontWeight="medium"
                    foregroundStyle={labelColor}
                    lineLimit={1}
                    frame={{ width: statusWidth, alignment: "leading" }}
                    shadow={textShadow}
                  >
                    {label}
                  </Text>
                  <Text
                    font={fontSize}
                    fontWeight="regular"
                    foregroundStyle={titleColor}
                    lineLimit={1}
                    shadow={textShadow}
                  >
                    {item.name}
                  </Text>
                </HStack>
              )
            })
          ) : (
            <VStack alignment="leading" spacing={4}>
              <Text
                font={13}
                fontWeight="semibold"
                foregroundStyle="white"
                shadow={textShadow}
              >
                暂无近期更新
              </Text>
              <Text
                font={11}
                foregroundStyle="rgba(255,255,255,0.65)"
                shadow={textShadow}
              >
                当前没有待播剧集或近期上映电影
              </Text>
            </VStack>
          )}
        </VStack>
        <Spacer minLength={0} />
      </HStack>
    </ZStack>
  )
}

/* ------------------------------------------------------------------ */
/* 小号 (2×2) — 海报背景堆叠 + 底部 4 行精选列表                       */
/* ------------------------------------------------------------------ */

function SmallTop7View({
  payload,
  posters,
  config,
  width,
  height,
  transparent = false
}: {
  payload: Top7Payload
  posters: Record<string, UIImage>
  config: Top7Config
  width: number
  height: number
  transparent?: boolean
}) {
  const s = width / 420
  const textItems = payload.top7ForText.slice(0, 4)
  const textShadow = transparent ? TEXT_SHADOW_TRANSPARENT : TEXT_SHADOW_NORMAL

  return (
    <ZStack
      frame={{ width, height }}
      clipped
      widgetBackground={transparent ? undefined : BG_LINEAR}
    >
      {transparent ? null : <Rectangle fill={BG_LINEAR} frame={{ width, height }} />}

      <TiltedPosterWall
        items={payload.top7ByScore}
        posters={posters}
        scale={s * 0.72}
        offsetX={width * 0.24}
        offsetY={height * 0.16}
      />

      <Rectangle
        fill={gradient("linear", {
          stops: transparent
            ? [
                { color: "rgba(0,0,0,0.10)", location: 0.0 },
                { color: "rgba(0,0,0,0.48)", location: 0.48 },
                { color: "rgba(0,0,0,0.82)", location: 1.0 }
              ]
            : [
                { color: "rgba(0,0,0,0.35)", location: 0.0 },
                { color: "rgba(0,0,0,0.68)", location: 0.48 },
                { color: "rgba(0,0,0,0.92)", location: 1.0 }
              ],
          startPoint: "top",
          endPoint: "bottom"
        })}
        frame={{ width, height }}
      />

      <VStack
        alignment="leading"
        spacing={6}
        padding={12}
        frame={{ width, height, alignment: "bottomLeading" }}
      >
        <HStack spacing={4} alignment="center">
          <Image
            systemName="sparkles.tv"
            font={10}
            foregroundStyle="rgba(255,255,255,0.75)"
            shadow={textShadow}
          />
          <Text
            font={10}
            fontWeight="semibold"
            foregroundStyle="rgba(255,255,255,0.75)"
            shadow={textShadow}
          >
            追更 Top7
          </Text>
        </HStack>
        <Spacer minLength={0} />
        {textItems.length > 0 ? (
          textItems.map((item, idx) => {
            const { labelColor, titleColor } = getRowColors(
              item,
              idx,
              4,
              config.seasonFinaleBoostEnabled
            )
            return (
              <HStack
                key={`${item.mediaType}_${item.tmdbid}_sm_${idx}`}
                spacing={4}
                alignment="firstTextBaseline"
              >
                <Text
                  font={11}
                  fontWeight="medium"
                  foregroundStyle={labelColor}
                  lineLimit={1}
                  frame={{ width: 34, alignment: "leading" }}
                  shadow={textShadow}
                >
                  {getDisplayStatusLabel(item)}
                </Text>
                <Text
                  font={11}
                  foregroundStyle={titleColor}
                  lineLimit={1}
                  shadow={textShadow}
                >
                  {item.name}
                </Text>
              </HStack>
            )
          })
        ) : (
          <Text
            font={11}
            foregroundStyle="rgba(255,255,255,0.7)"
            shadow={textShadow}
          >
            暂无近期更新
          </Text>
        )}
      </VStack>
    </ZStack>
  )
}

/* ------------------------------------------------------------------ */
/* 大号 (4×4) — 上半区经典海报堆叠 + 下半区完整 Top7 详情清单           */
/* ------------------------------------------------------------------ */

function LargeTop7View({
  payload,
  posters,
  config,
  width,
  height,
  transparent = false
}: {
  payload: Top7Payload
  posters: Record<string, UIImage>
  config: Top7Config
  width: number
  height: number
  transparent?: boolean
}) {
  const heroHeight = Math.round(height * 0.45)
  const s = width / VIRTUAL_W
  const listItems = payload.top7ForText.slice(0, 7)
  const textShadow = transparent ? TEXT_SHADOW_TRANSPARENT : TEXT_SHADOW_NORMAL

  return (
    <VStack
      spacing={0}
      frame={{ width, height, alignment: "topLeading" }}
      clipped
      widgetBackground={transparent ? undefined : BG_LINEAR}
    >
      {/* 上半区：海报堆叠 Banner */}
      <ZStack frame={{ width, height: heroHeight }} clipped>
        <DarkBackdropLayers
          width={width}
          height={heroHeight}
          leftFadeRatio={0.55}
          transparent={transparent}
        />
        <TiltedPosterWall
          items={payload.top7ByScore}
          posters={posters}
          scale={s * 0.96}
          offsetX={140 * s}
          offsetY={125 * s}
        />
        <Rectangle
          fill={gradient("linear", {
            stops: transparent
              ? [
                  { color: "rgba(0,0,0,0.44)", location: 0.0 },
                  { color: "rgba(0,0,0,0.24)", location: 0.36 },
                  { color: "rgba(0,0,0,0.0)", location: 0.62 }
                ]
              : [
                  { color: "rgba(0,0,0,0.76)", location: 0.0 },
                  { color: "rgba(0,0,0,0.45)", location: 0.36 },
                  { color: "rgba(0,0,0,0.0)", location: 0.62 }
                ],
            startPoint: "leading",
            endPoint: "trailing"
          })}
          frame={{ width, height: heroHeight }}
        />
        <VStack
          alignment="leading"
          spacing={5}
          padding={16}
          frame={{ width, height: heroHeight, alignment: "bottomLeading" }}
        >
          <HStack spacing={5} alignment="center">
            <Image
              systemName="square.stack.3d.up.fill"
              font={12}
              foregroundStyle="rgba(255,255,255,0.8)"
              shadow={textShadow}
            />
            <Text
              font={11}
              fontWeight="semibold"
              foregroundStyle="rgba(255,255,255,0.75)"
              shadow={textShadow}
            >
              MoviePilot 订阅日程
            </Text>
          </HStack>
          <Text
            font={20}
            fontWeight="bold"
            foregroundStyle="white"
            lineLimit={1}
            shadow={textShadow}
          >
            近期精选 Top {payload.top7ByScore.length}
          </Text>
          <Text
            font={11}
            foregroundStyle="rgba(255,255,255,0.62)"
            shadow={textShadow}
          >
            剧集 {payload.tvCount} · 电影 {payload.movieCount} · 待播 {payload.displayableCount}
          </Text>
        </VStack>
      </ZStack>

      {/* 下半区：7 行明细（透明模式下不再铺底色） */}
      <VStack
        alignment="leading"
        spacing={7}
        padding={{ horizontal: 16, vertical: 12 }}
        frame={{ width, height: height - heroHeight, alignment: "topLeading" }}
        background={transparent ? undefined : "#08080A"}
      >
        {listItems.length > 0 ? (
          listItems.map((item, idx) => {
            const { labelColor, titleColor } = getRowColors(
              item,
              idx,
              7,
              config.seasonFinaleBoostEnabled
            )
            const isFinale = Boolean(
              config.seasonFinaleBoostEnabled && item.isSeasonFinale
            )
            const badge = isFinale
              ? "季终"
              : item.mediaType === "movie"
                ? "电影"
                : item.isFollowing
                  ? "追更"
                  : null
            return (
              <HStack
                key={`${item.mediaType}_${item.tmdbid}_lg_${idx}`}
                spacing={8}
                alignment="center"
              >
                <Text
                  font={12}
                  fontWeight="semibold"
                  foregroundStyle={labelColor}
                  lineLimit={1}
                  frame={{ width: 42, alignment: "leading" }}
                  shadow={textShadow}
                >
                  {getDisplayStatusLabel(item)}
                </Text>
                <Text
                  font={12}
                  fontWeight="medium"
                  foregroundStyle={titleColor}
                  lineLimit={1}
                  shadow={textShadow}
                >
                  {item.name}
                </Text>
                <Spacer minLength={4} />
                {badge ? (
                  <Text
                    font={9}
                    fontWeight="semibold"
                    foregroundStyle={
                      isFinale
                        ? "#FF6030"
                        : item.mediaType === "movie"
                          ? "#60C4FF"
                          : "rgba(255,255,255,0.72)"
                    }
                    padding={{ horizontal: 5, vertical: 2 }}
                    background={
                      isFinale
                        ? "rgba(255,96,48,0.18)"
                        : item.mediaType === "movie"
                          ? "rgba(96,196,255,0.16)"
                          : "rgba(255,255,255,0.12)"
                    }
                    clipShape={{ type: "rect", cornerRadius: 4 }}
                  >
                    {badge}
                  </Text>
                ) : null}
                {item.vote > 0 ? (
                  <Text
                    font={10}
                    foregroundStyle="rgba(255,255,255,0.5)"
                    frame={{ width: 24, alignment: "trailing" }}
                    shadow={textShadow}
                  >
                    {item.vote.toFixed(1)}
                  </Text>
                ) : null}
              </HStack>
            )
          })
        ) : (
          <Text
            font={12}
            foregroundStyle="rgba(255,255,255,0.65)"
            shadow={textShadow}
          >
            当前暂无待播剧集或近期上映电影
          </Text>
        )}
      </VStack>
    </VStack>
  )
}

/* ------------------------------------------------------------------ */
/* 提示状态卡片（未配置 / 错误回退）                                    */
/* ------------------------------------------------------------------ */

export function MessageWidgetView({
  title,
  subtitle,
  transparent = false
}: {
  title: string
  subtitle?: string
  transparent?: boolean
}) {
  return (
    <VStack
      alignment="leading"
      spacing={6}
      padding={16}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}
      widgetBackground={transparent ? undefined : BG_LINEAR}
    >
      <Text
        font={14}
        fontWeight="semibold"
        foregroundStyle="white"
        shadow={transparent ? TEXT_SHADOW_TRANSPARENT : undefined}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text
          font={11}
          foregroundStyle="#BDBDBD"
          lineLimit={4}
          shadow={transparent ? TEXT_SHADOW_TRANSPARENT : undefined}
        >
          {subtitle}
        </Text>
      ) : null}
    </VStack>
  )
}

/* ------------------------------------------------------------------ */
/* 统一小组件视图入口（同时支持 widget.tsx 与 index.tsx 内联预览）       */
/* ------------------------------------------------------------------ */

function resolveSize(
  family: WidgetFamily,
  explicitWidth?: number,
  explicitHeight?: number
): { width: number; height: number } {
  if (explicitWidth && explicitHeight) {
    return { width: explicitWidth, height: explicitHeight }
  }
  const sys = Widget.displaySize
  if (sys && sys.width > 0 && sys.height > 0) {
    return { width: sys.width, height: sys.height }
  }
  if (family === "systemSmall") return { width: 169, height: 169 }
  if (family === "systemLarge") return { width: 360, height: 376 }
  return { width: 360, height: 169 }
}

export function Top7WidgetView({
  payload,
  posters,
  config,
  family = Widget.family,
  width,
  height,
  transparent
}: {
  payload: Top7Payload
  posters: Record<string, UIImage>
  config: Top7Config
  family?: WidgetFamily
  width?: number
  height?: number
  /** 不传时自动根据 Widget 环境（系统透明 / 模糊 / 模拟透明）判定 */
  transparent?: boolean
}) {
  const size = resolveSize(family, width, height)
  const isTransparent = isTransparentContext(transparent)

  if (family === "systemSmall") {
    return (
      <SmallTop7View
        payload={payload}
        posters={posters}
        config={config}
        width={size.width}
        height={size.height}
        transparent={isTransparent}
      />
    )
  }

  if (family === "systemLarge") {
    return (
      <LargeTop7View
        payload={payload}
        posters={posters}
        config={config}
        width={size.width}
        height={size.height}
        transparent={isTransparent}
      />
    )
  }

  return (
    <MediumTop7View
      payload={payload}
      posters={posters}
      config={config}
      width={size.width}
      height={size.height}
      transparent={isTransparent}
    />
  )
}
