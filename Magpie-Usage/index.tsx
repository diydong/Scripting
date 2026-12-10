import {
  Button,
  Circle,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  Widget,
  useEffect,
  useState,
} from "scripting"
import {
  MagpieDashboardData,
  MagpiePeriod,
  clearMagpieConfig,
  formatCost,
  formatTokens,
  getCachedData,
  getMagpieConfig,
  hasMagpieConfig,
  parseMagpieLink,
  periodLabel,
  refreshMagpieUsage,
  saveMagpieConfig,
} from "./data"

const PERIOD_OPTIONS: { id: MagpiePeriod; label: string }[] = [
  { id: "today", label: "今日" },
  { id: "7d", label: "近7天" },
  { id: "30d", label: "近30天" },
  { id: "all", label: "全部" },
]

const DOT_COLORS = ["#7C3AED", "#2563EB", "#059669", "#D97706", "#DB2777", "#0891B2"]

/** 调用系统小组件预览（支持小/中/大号） */
async function openWidgetPreview(family: "systemSmall" | "systemMedium" | "systemLarge") {
  try {
    await Widget.preview({ family })
  } catch (e: any) {
    await Dialog.alert({
      title: "无法预览",
      message:
        (e?.message || String(e)) +
        "\n\n提示：小组件预览仅在 Scripting App 主运行环境中可用；若已添加桌面小组件，直接在桌面查看即可。",
    })
  }
}

function MainView() {
  const [data, setData] = useState<MagpieDashboardData>(() => getCachedData())
  const [period, setPeriod] = useState<MagpiePeriod>(() => getCachedData().period || "today")
  const [loading, setLoading] = useState(false)
  const [configured, setConfigured] = useState(() => hasMagpieConfig())
  const [linkInput, setLinkInput] = useState(() => {
    const cur = getMagpieConfig()
    return cur.endpoint ? `${cur.endpoint}${cur.adminKey ? `/?k=${cur.adminKey}` : ""}` : ""
  })

  const doRefresh = async (targetPeriod: MagpiePeriod = period) => {
    setLoading(true)
    try {
      const next = await refreshMagpieUsage(targetPeriod)
      setData(next)
      Widget.reloadAll()
    } finally {
      setLoading(false)
    }
  }

  const applyLinkInput = async (rawInput: string) => {
    const parsed = parseMagpieLink(rawInput)
    if (!parsed.endpoint) {
      await Dialog.alert({ title: "格式错误", message: "未能识别有效地址，请检查链接格式。" })
      return
    }
    const cur = getMagpieConfig()
    const finalKey = parsed.adminKey || cur.adminKey
    if (!finalKey) {
      await Dialog.alert({
        title: "缺少管理台密钥",
        message: "链接中未检测到 ?k=密钥 参数，请粘贴完整管理台链接。",
      })
      return
    }

    saveMagpieConfig(parsed.endpoint, finalKey)
    setConfigured(true)
    setLinkInput(`${parsed.endpoint}/?k=${finalKey}`)
    await doRefresh(period)
  }

  const handleConfigure = async () => {
    const cur = getMagpieConfig()
    const defaultVal =
      linkInput.trim() ||
      (cur.endpoint ? `${cur.endpoint}${cur.adminKey ? `/?k=${cur.adminKey}` : ""}` : "")

    try {
      const raw = await Dialog.prompt({
        title: "配置 Magpie 管理台",
        message:
          "请粘贴 Magpie 管理台链接（注意端口通常是 3430，不是 3425 推理端口）：\n例如 http://192.168.1.100:3430/?k=你的密钥",
        defaultValue: defaultVal,
        placeholder: "http://192.168.1.100:3430/?k=xxx",
        confirmLabel: "保存并测试",
        cancelLabel: "取消",
      })
      if (raw === null) return
      await applyLinkInput(raw)
    } catch (e: any) {
      await Dialog.alert({
        title: "弹窗调用失败",
        message: `请直接在下方输入框粘贴链接后点击“保存并测试”：\n${e?.message || String(e)}`,
      })
    }
  }

  const handleClear = async () => {
    const ok = await Dialog.confirm({
      title: "清除配置",
      message: "确定要删除本机保存的 Magpie 地址与密钥吗？",
      confirmLabel: "清除",
      cancelLabel: "取消",
    })
    if (!ok) return
    clearMagpieConfig()
    setConfigured(false)
    setLinkInput("")
    setData(getCachedData())
    Widget.reloadAll()
  }

  const cfg = getMagpieConfig()

  useEffect(() => {
    const qp = (Script.queryParameters || {}) as Record<string, string>
    if (qp.action === "configure" || (!hasMagpieConfig() && qp.from === "widget")) {
      handleConfigure()
    }
  }, [])

  return (
    <NavigationStack>
      <List
        navigationTitle="Magpie 供应商用量"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          topBarTrailing: [
            <Button
              title={loading ? "刷新中" : "刷新"}
              systemImage="arrow.clockwise"
              disabled={loading || !configured}
              action={() => doRefresh(period)}
            />,
          ],
        }}
      >
        <Section header={<Text>连接配置</Text>}>
          <HStack>
            <Text foregroundStyle="secondaryLabel">管理台地址</Text>
            <Spacer />
            <Text lineLimit={1} foregroundStyle={configured ? "label" : "tertiaryLabel"}>
              {cfg.endpoint || "未设置"}
            </Text>
          </HStack>
          <HStack>
            <Text foregroundStyle="secondaryLabel">连接状态</Text>
            <Spacer />
            <Text
              foregroundStyle={
                data.status === "online"
                  ? "systemGreen"
                  : data.status === "error"
                    ? "systemRed"
                    : "secondaryLabel"
              }
            >
              {loading ? "正在同步..." : data.statusText}
            </Text>
          </HStack>
          {data.errorMessage ? (
            <Text font={12} foregroundStyle="systemRed">
              {data.errorMessage}
            </Text>
          ) : null}
          <TextField
            title="管理台链接"
            prompt="http://192.168.1.100:3430/?k=xxx"
            value={linkInput}
            onChanged={setLinkInput}
            autocorrectionDisabled={true}
            textInputAutocapitalization="never"
          />
          <Button
            title={loading ? "正在保存并连接..." : "保存并测试连接"}
            systemImage="checkmark.circle.fill"
            disabled={loading || !linkInput.trim()}
            action={() => applyLinkInput(linkInput)}
          />
          <Button
            title={configured ? "弹窗编辑管理台链接" : "弹窗粘贴管理台链接"}
            systemImage="link"
            action={handleConfigure}
          />
          {configured ? (
            <Button
              title="清除本机配置"
              role="destructive"
              systemImage="trash"
              action={handleClear}
            />
          ) : null}
        </Section>

        <Section header={<Text>统计周期（桌面小组件可在参数中填 today / 7d / 30d / all）</Text>}>
          <HStack spacing={8}>
            {PERIOD_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                title={opt.label}
                buttonStyle={period === opt.id ? "borderedProminent" : "bordered"}
                action={() => {
                  setPeriod(opt.id)
                  if (configured) doRefresh(opt.id)
                }}
              />
            ))}
          </HStack>
        </Section>

        <Section
          header={<Text>组件预览</Text>}
          footer={
            <Text font={12} foregroundStyle="secondaryLabel">
              预览使用当前缓存数据，不会发起网络请求；退出预览即可返回。
            </Text>
          }
        >
          <Button
            title="预览小号组件"
            systemImage="square"
            action={() => openWidgetPreview("systemSmall")}
          />
          <Button
            title="预览中号组件"
            systemImage="rectangle.split.2x1"
            action={() => openWidgetPreview("systemMedium")}
          />
          <Button
            title="预览大号组件"
            systemImage="square.grid.3x3"
            action={() => openWidgetPreview("systemLarge")}
          />
        </Section>

        <Section header={<Text>{`${periodLabel(period)}总览`}</Text>}>
          <HStack>
            <Text foregroundStyle="secondaryLabel">总 Tokens</Text>
            <Spacer />
            <Text fontWeight="bold" monospacedDigit>
              {formatTokens(data.totalTokens)}
            </Text>
          </HStack>
          <HStack>
            <Text foregroundStyle="secondaryLabel">现金费用</Text>
            <Spacer />
            <Text fontWeight="semibold" monospacedDigit>
              {formatCost(data.cost)}
            </Text>
          </HStack>
          <HStack>
            <Text foregroundStyle="secondaryLabel">订阅额度（credits）</Text>
            <Spacer />
            <Text monospacedDigit>{data.credits > 0 ? data.credits.toFixed(2) : "--"}</Text>
          </HStack>
          {data.unpriced > 0 ? (
            <HStack>
              <Text foregroundStyle="secondaryLabel">未计价请求</Text>
              <Spacer />
              <Text foregroundStyle="systemOrange" monospacedDigit>
                {`${data.unpriced} 次 · ${data.unpricedPct.toFixed(1)}%（费用偏低）`}
              </Text>
            </HStack>
          ) : null}
          <HStack>
            <Text foregroundStyle="secondaryLabel">缓存命中率</Text>
            <Spacer />
            <Text monospacedDigit>{`${data.cacheHitPct.toFixed(1)}%`}</Text>
          </HStack>
          <HStack>
            <Text foregroundStyle="secondaryLabel">真实请求 / 成功率</Text>
            <Spacer />
            <Text monospacedDigit>
              {`${data.calls} 次 · ${data.successRatePct.toFixed(1)}%`}
            </Text>
          </HStack>
          {data.probeCalls > 0 ? (
            <HStack>
              <Text foregroundStyle="secondaryLabel">探活/内部测试</Text>
              <Spacer />
              <Text font={12} foregroundStyle="secondaryLabel" monospacedDigit>
                {`${data.probeCalls} 次（已不计入统计）`}
              </Text>
            </HStack>
          ) : null}
          <HStack>
            <Text foregroundStyle="secondaryLabel">平均首字延迟</Text>
            <Spacer />
            <Text monospacedDigit foregroundStyle={data.avgTtftSec > 5 ? "systemOrange" : "label"}>
              {data.avgTtftSec > 0 ? `${data.avgTtftSec.toFixed(1)} 秒` : "--"}
            </Text>
          </HStack>
          <HStack>
            <Text foregroundStyle="secondaryLabel">平均解码速度</Text>
            <Spacer />
            <Text monospacedDigit>{data.avgTps > 0 ? `${data.avgTps} tps` : "--"}</Text>
          </HStack>
          {data.slowPct > 0 ? (
            <HStack>
              <Text foregroundStyle="secondaryLabel">慢请求（≥5 分钟）</Text>
              <Spacer />
              <Text monospacedDigit>{`${data.slowPct.toFixed(1)}%`}</Text>
            </HStack>
          ) : null}
        </Section>

        <Section header={<Text>{`各供应商用量明细 (${data.providers.length})`}</Text>}>
          {data.providers.length === 0 ? (
            <Text foregroundStyle="secondaryLabel">
              {configured ? "当前周期暂无供应商调用记录" : "配置管理台链接后即可查看各供应商分布"}
            </Text>
          ) : (
            data.providers.map((p, idx) => (
              <VStack key={p.id} alignment="leading" spacing={4} padding={{ top: 4, bottom: 4 }}>
                <HStack spacing={6}>
                  <Circle
                    fill={DOT_COLORS[idx % DOT_COLORS.length] as any}
                    frame={{ width: 8, height: 8 }}
                  />
                  <Text fontWeight="semibold">{p.name}</Text>
                  <Spacer />
                  <Text fontWeight="bold" monospacedDigit>
                    {`${formatTokens(p.totalTokens)} (${p.sharePct}%)`}
                  </Text>
                </HStack>
                <HStack spacing={8}>
                  <Text font={12} foregroundStyle="secondaryLabel" monospacedDigit lineLimit={1}>
                    {`输 ${formatTokens(p.input)} · 出 ${formatTokens(p.output)} · 缓 ${formatTokens(p.cacheRead)}`}
                  </Text>
                  <Spacer />
                  <Text font={12} fontWeight="medium" monospacedDigit>
                    {`${formatCost(p.cost)}${p.credits > 0 ? ` +${p.credits.toFixed(0)}cr` : ""}`}
                  </Text>
                </HStack>
                <HStack spacing={8}>
                  <Text font={11.5} foregroundStyle="secondaryLabel" monospacedDigit>
                    {`${p.calls} 次${p.unpriced > 0 ? ` · ${p.unpriced} 未计价` : ""}`}
                  </Text>
                  <Spacer />
                  <Text
                    font={11.5}
                    monospacedDigit
                    foregroundStyle={p.ttftSec > 5 ? "systemOrange" : "secondaryLabel"}
                  >
                    {p.ttftSec > 0
                      ? `首字 ${p.ttftSec.toFixed(1)}s · ${Math.round(p.tps)}tps`
                      : ""}
                  </Text>
                </HStack>
                {p.tries > p.calls * 1.5 || p.swapped > 0 || p.failed > 0 ? (
                  <HStack spacing={6}>
                    <Text font={11.5} foregroundStyle="systemRed" monospacedDigit>
                      {`重试 ${p.tries} 次 / 请求 ${p.calls}${p.swapped > 0 ? ` · 路由替换 ${p.swapped}` : ""}${p.failed > 0 ? ` · 失败 ${p.failed}` : ""}`}
                    </Text>
                    <Spacer />
                  </HStack>
                ) : null}
              </VStack>
            ))
          )}
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<MainView />)
  Script.exit()
}

export default MainView

run()
