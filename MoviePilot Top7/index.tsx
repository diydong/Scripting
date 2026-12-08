import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  Picker,
  ProgressView,
  Script,
  Section,
  SecureField,
  Spacer,
  Stepper,
  Text,
  TextField,
  Toggle,
  VStack,
  Widget,
  useEffect,
  useState,
  type WidgetFamily
} from "scripting"
import { formatScoreBreakdown, getDisplayStatusLabel } from "./scoring"
import {
  clearLocalCache,
  deleteConfig,
  isConfigReady,
  isValidBaseUrl,
  loadPosterImageMap,
  loadTop7WithCache,
  normalizeConfig,
  readConfig,
  writeConfig
} from "./service"
import {
  AIRED_WEIGHT_OPTIONS,
  BASIC_WEIGHT_OPTIONS,
  DEFAULT_CONFIG,
  RATING_WEIGHT_OPTIONS,
  REGION_WEIGHT_OPTIONS,
  type BasicWeight,
  type RatingWeight,
  type RegionWeight,
  type Top7Config,
  type Top7Payload
} from "./types"
import { Top7WidgetView } from "./widget_view"

const PREVIEW_FAMILIES: { label: string; value: WidgetFamily }[] = [
  { label: "小号 (2×2)", value: "systemSmall" },
  { label: "中号 (4×2)", value: "systemMedium" },
  { label: "大号 (4×4)", value: "systemLarge" }
]

function formatTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function inlinePreviewSize(family: WidgetFamily): { width: number; height: number } {
  if (family === "systemSmall") return { width: 162, height: 162 }
  if (family === "systemLarge") return { width: 320, height: 336 }
  return { width: 320, height: 152 }
}

function AppView({
  initialConfig
}: {
  initialConfig: Top7Config | null
}) {
  const dismiss = Navigation.useDismiss()

  const [savedConfig, setSavedConfig] = useState<Top7Config | null>(initialConfig)
  const [form, setForm] = useState<Top7Config>(initialConfig ?? { ...DEFAULT_CONFIG })
  const [previewFamily, setPreviewFamily] = useState<WidgetFamily>("systemMedium")

  const [payload, setPayload] = useState<Top7Payload | null>(null)
  const [posters, setPosters] = useState<Record<string, UIImage>>({})
  const [statusText, setStatusText] = useState<string>(
    initialConfig ? "正在加载数据与海报…" : "尚未配置 MoviePilot 连接"
  )
  const [busy, setBusy] = useState<boolean>(false)

  function patchForm(patch: Partial<Top7Config>) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  async function refreshData(
    conf: Top7Config | null,
    forceRefresh: boolean = false
  ) {
    if (!conf || !isConfigReady(conf)) {
      setPayload(null)
      setPosters({})
      setStatusText("尚未配置 MoviePilot 连接")
      return
    }

    setBusy(true)
    setStatusText(forceRefresh ? "正在从 MoviePilot 与 TMDB 拉取最新数据…" : "正在加载订阅排行…")
    try {
      const result = await loadTop7WithCache(conf, { forceRefresh })
      if (result.payload) {
        const posterMap = await loadPosterImageMap(result.payload.top7ByScore)
        setPayload(result.payload)
        setPosters(posterMap)

        const summary = `共 ${result.payload.totalSubscribes} 项订阅（剧 ${result.payload.tvCount} / 影 ${result.payload.movieCount}），入选 ${result.payload.top7ByScore.length} 项 · 更新于 ${formatTime(result.payload.updatedAt)}`
        if (result.stale) {
          setStatusText(
            `刷新失败，当前展示本地缓存（${(result.error ?? "").slice(0, 60)}）`
          )
        } else if (result.fromCache) {
          setStatusText(`缓存命中 · ${summary}`)
        } else {
          setStatusText(`已更新 · ${summary}`)
        }
      } else {
        setPayload(null)
        setPosters({})
        setStatusText(`加载失败：${(result.error ?? "未知错误").slice(0, 120)}`)
      }
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (initialConfig) {
      refreshData(initialConfig, false)
    }
  }, [])

  async function handleSaveAndRefresh() {
    const normalized = normalizeConfig(form)
    if (!isValidBaseUrl(normalized.baseUrl) || !normalized.token) {
      await Dialog.alert({
        title: "配置不完整",
        message: "服务器地址需要以 http:// 或 https:// 开头，API Token 不能为空。"
      })
      return
    }

    const saved = await writeConfig(normalized)
    setForm(saved)
    setSavedConfig(saved)

    await refreshData(saved, true)
    Widget.reloadAll()

    await Dialog.alert({
      title: "配置已保存",
      message: "已重新计算 Top7 并通知桌面小组件刷新。"
    })
  }

  async function handlePreviewWidget() {
    if (!savedConfig) {
      await Dialog.alert({
        title: "请先保存配置",
        message: "填写并保存 MoviePilot 连接配置后即可打开系统小组件预览。"
      })
      return
    }
    await Widget.preview({ family: previewFamily })
  }

  async function handleClearCache() {
    setBusy(true)
    try {
      await clearLocalCache()
      setPayload(null)
      setPosters({})
      setStatusText("已清除本地缓存")
      Widget.reloadAll()
    } finally {
      setBusy(false)
    }
  }

  async function handleResetConfig() {
    const ok = await Dialog.confirm({
      title: "重置全部配置",
      message: "将删除本脚本保存的连接信息、权重配置与本地缓存（不会影响其他小组件），确定继续吗？",
      confirmLabel: "重置",
      cancelLabel: "取消"
    })
    if (!ok) return

    await deleteConfig()
    setSavedConfig(null)
    setForm({ ...DEFAULT_CONFIG })
    setPayload(null)
    setPosters({})
    setStatusText("已重置配置")
    Widget.reloadAll()
  }

  const previewDims = inlinePreviewSize(previewFamily)

  return (
    <NavigationStack>
      <List
        navigationTitle="MoviePilot Top7"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="完成" action={dismiss} />
        }}
      >
        <Section
          header={<Text>原生小组件预览</Text>}
          footer={<Text>{statusText}</Text>}
        >
          {payload ? (
            <VStack
              alignment="center"
              frame={{ maxWidth: "infinity" }}
              padding={{ vertical: 6 }}
            >
              <ZStackCard width={previewDims.width} height={previewDims.height}>
                <Top7WidgetView
                  payload={payload}
                  posters={posters}
                  config={savedConfig ?? form}
                  family={previewFamily}
                  width={previewDims.width}
                  height={previewDims.height}
                />
              </ZStackCard>
            </VStack>
          ) : (
            <HStack spacing={10} padding={{ vertical: 8 }}>
              {busy ? (
                <ProgressView />
              ) : (
                <Image
                  systemName="square.stack.3d.up"
                  foregroundStyle="secondaryLabel"
                />
              )}
              <Text foregroundStyle="secondaryLabel" font="subheadline">
                {savedConfig
                  ? busy
                    ? "正在拉取订阅与 TMDB 信息…"
                    : "暂无可展示的数据"
                  : "请先在下方填写并保存 MoviePilot 连接"}
              </Text>
              <Spacer />
            </HStack>
          )}

          <Picker
            title="预览尺寸"
            value={previewFamily}
            onChanged={(v: string | number) =>
              setPreviewFamily(String(v) as WidgetFamily)
            }
          >
            {PREVIEW_FAMILIES.map((item) => (
              <Text key={item.value} tag={item.value}>
                {item.label}
              </Text>
            ))}
          </Picker>

          <Button
            title="打开系统小组件预览"
            systemImage="rectangle.3.group"
            disabled={busy || !savedConfig}
            action={handlePreviewWidget}
          />
          <Button
            title="立即强制刷新数据"
            systemImage="arrow.clockwise"
            disabled={busy || !savedConfig}
            action={() => refreshData(savedConfig, true)}
          />
        </Section>

        <Section
          header={<Text>MoviePilot 连接</Text>}
          footer={
            <Text>
              电影发行日期直接复用 MoviePilot 内部缓存（不直连 TMDB），剧集按需查 TMDB 并做本地分项缓存。TMDB API Key 与域名留空时会自动从 MoviePilot 系统设置读取。
            </Text>
          }
        >
          <TextField
            title="服务器地址"
            prompt="http://192.168.1.100:3000"
            value={form.baseUrl}
            onChanged={(v) => patchForm({ baseUrl: v })}
            textInputAutocapitalization="never"
            autocorrectionDisabled
          />
          <SecureField
            title="API Token"
            prompt="MoviePilot API Token"
            value={form.token}
            onChanged={(v) => patchForm({ token: v })}
            textInputAutocapitalization="never"
            autocorrectionDisabled
          />
          <SecureField
            title="TMDB Key（可选）"
            prompt="留空自动从 MP 读取"
            value={form.tmdbKey}
            onChanged={(v) => patchForm({ tmdbKey: v })}
            textInputAutocapitalization="never"
            autocorrectionDisabled
          />
          <TextField
            title="TMDB 域名（可选）"
            prompt="留空默认 api.tmdb.org"
            value={form.tmdbApiDomain}
            onChanged={(v) => patchForm({ tmdbApiDomain: v })}
            textInputAutocapitalization="never"
            autocorrectionDisabled
          />
          <Toggle
            title="透明背景"
            value={form.transparentBackground}
            onChanged={(v) => patchForm({ transparentBackground: v })}
          />
          <Stepper
            title={`缓存刷新间隔：${form.cacheTtl} 分钟`}
            onIncrement={() =>
              patchForm({ cacheTtl: Math.min(1440, form.cacheTtl + 15) })
            }
            onDecrement={() =>
              patchForm({ cacheTtl: Math.max(5, form.cacheTtl - 15) })
            }
          />
        </Section>

        <Section
          header={<Text>排序与筛选权重</Text>}
          footer={
            <Text>
              综合分 = 地区分 + 追更分 + 季终加分 + TMDB评分×倍率 + 待播分（+ 电影分），取前 7 部堆叠海报，左侧按播出时间由近到远展示。
            </Text>
          }
        >
          <Picker
            title="追更中加权"
            value={form.followingWeight}
            onChanged={(v: string | number) =>
              patchForm({ followingWeight: String(v) as BasicWeight })
            }
          >
            {BASIC_WEIGHT_OPTIONS.map((opt) => (
              <Text key={opt.value} tag={opt.value}>
                {opt.label}
              </Text>
            ))}
          </Picker>

          <Picker
            title="近期开播加权"
            value={form.airedWeight}
            onChanged={(v: string | number) =>
              patchForm({ airedWeight: String(v) as BasicWeight })
            }
          >
            {AIRED_WEIGHT_OPTIONS.map((opt) => (
              <Text key={opt.value} tag={opt.value}>
                {opt.label}
              </Text>
            ))}
          </Picker>

          <Picker
            title="地区偏好"
            value={form.regionWeight}
            onChanged={(v: string | number) =>
              patchForm({ regionWeight: String(v) as RegionWeight })
            }
          >
            {REGION_WEIGHT_OPTIONS.map((opt) => (
              <Text key={opt.value} tag={opt.value}>
                {opt.label}
              </Text>
            ))}
          </Picker>

          <Picker
            title="评分权重"
            value={form.ratingWeight}
            onChanged={(v: string | number) =>
              patchForm({ ratingWeight: String(v) as RatingWeight })
            }
          >
            {RATING_WEIGHT_OPTIONS.map((opt) => (
              <Text key={opt.value} tag={opt.value}>
                {opt.label}
              </Text>
            ))}
          </Picker>

          <Toggle
            title="季终集高亮与加权"
            value={form.seasonFinaleBoostEnabled}
            onChanged={(v) => patchForm({ seasonFinaleBoostEnabled: v })}
          />
          {form.seasonFinaleBoostEnabled ? (
            <Picker
              title="季终集加权"
              value={form.seasonFinaleWeight}
              onChanged={(v: string | number) =>
                patchForm({ seasonFinaleWeight: String(v) as BasicWeight })
              }
            >
              {BASIC_WEIGHT_OPTIONS.map((opt) => (
                <Text key={opt.value} tag={opt.value}>
                  {opt.label}
                </Text>
              ))}
            </Picker>
          ) : null}

          <Toggle
            title="纳入近期上线电影"
            value={form.includeMovies}
            onChanged={(v) => patchForm({ includeMovies: v })}
          />
          {form.includeMovies ? (
            <Stepper
              title={`电影近期窗口：${form.movieRecentDays} 天`}
              onIncrement={() =>
                patchForm({
                  movieRecentDays: Math.min(90, form.movieRecentDays + 1)
                })
              }
              onDecrement={() =>
                patchForm({
                  movieRecentDays: Math.max(1, form.movieRecentDays - 1)
                })
              }
            />
          ) : null}
          {form.includeMovies ? (
            <Picker
              title="电影权重"
              value={form.movieWeight}
              onChanged={(v: string | number) =>
                patchForm({ movieWeight: String(v) as BasicWeight })
              }
            >
              {BASIC_WEIGHT_OPTIONS.map((opt) => (
                <Text key={opt.value} tag={opt.value}>
                  {opt.label}
                </Text>
              ))}
            </Picker>
          ) : null}

          <Button
            title="保存并刷新"
            systemImage="checkmark.circle.fill"
            disabled={busy}
            action={handleSaveAndRefresh}
          />
        </Section>

        {payload && payload.top7ByScore.length > 0 ? (
          <Section
            header={<Text>当前 Top7 评分明细</Text>}
            footer={<Text>按综合得分降序，第 1 名位于海报堆叠中心。</Text>}
          >
            {payload.top7ByScore.map((item, idx) => (
              <VStack
                key={`${item.mediaType}_${item.tmdbid}_detail_${idx}`}
                alignment="leading"
                spacing={3}
                padding={{ vertical: 2 }}
              >
                <HStack spacing={6} alignment="center">
                  <Text
                    font="caption"
                    fontWeight="bold"
                    foregroundStyle={
                      item.isSeasonFinale && form.seasonFinaleBoostEnabled
                        ? "#FF6030"
                        : item.mediaType === "movie"
                          ? "#60C4FF"
                          : "secondaryLabel"
                    }
                  >
                    #{idx + 1}
                  </Text>
                  <Text font="subheadline" fontWeight="medium" lineLimit={1}>
                    {item.name}
                  </Text>
                  <Spacer minLength={0} />
                  <Text
                    font="caption"
                    fontWeight="semibold"
                    foregroundStyle="secondaryLabel"
                  >
                    {getDisplayStatusLabel(item)} · {item.score.toFixed(1)}分
                  </Text>
                </HStack>
                <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1}>
                  {formatScoreBreakdown(item.scoreDetail)}
                </Text>
              </VStack>
            ))}
          </Section>
        ) : null}

        <Section header={<Text>维护</Text>}>
          <Button
            title="清除本地数据与海报缓存"
            systemImage="eraser"
            disabled={busy}
            action={handleClearCache}
          />
          {savedConfig ? (
            <Button
              title="打开 MoviePilot"
              systemImage="safari"
              action={() => {
                if (savedConfig) Safari.openURL(savedConfig.baseUrl)
              }}
            />
          ) : null}
          <Button
            title="重置全部配置"
            systemImage="trash"
            role="destructive"
            disabled={busy || !savedConfig}
            action={handleResetConfig}
          />
        </Section>
      </List>
    </NavigationStack>
  )
}

function ZStackCard({
  width,
  height,
  children
}: {
  width: number
  height: number
  children: any
}) {
  return (
    <VStack
      frame={{ width, height }}
      clipShape={{ type: "rect", cornerRadius: 20 }}
      shadow={{ color: "rgba(0,0,0,0.22)", radius: 8, x: 0, y: 3 }}
    >
      {children}
    </VStack>
  )
}

async function run() {
  const initialConfig = await readConfig()
  await Navigation.present(<AppView initialConfig={initialConfig} />)
  Script.exit()
}

run()
