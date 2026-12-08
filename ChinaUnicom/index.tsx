import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  RoundedRectangle,
  Script,
  Section,
  Spacer,
  Text,
  Widget,
  ZStack,
  useEffect,
  useState,
} from "scripting"
import { THEME, formatTime } from "./theme"
import {
  DEFAULT_BOXJS_KEY,
  DEFAULT_BOXJS_URL,
  type UnicomData,
  type UnicomDataMode,
  type UnicomSettings,
  clearUnicomCache,
  getUnicomData,
  getUnicomSettings,
  refreshUnicomData,
  saveUnicomSettings,
  syncCookieFromBoxJs,
} from "./unicom"

function RowIcon({ systemName, bg }: { systemName: string; bg: string }) {
  return (
    <ZStack frame={{ width: 28, height: 28 }}>
      <RoundedRectangle fill={bg as any} cornerRadius={7} />
      <Image
        systemName={systemName}
        font={{ name: "system", size: 14 }}
        foregroundStyle={"#FFFFFF" as any}
      />
    </ZStack>
  )
}

function previewCookie(cookie?: string): string {
  const s = String(cookie || "").trim()
  if (!s) return "未设置"
  return s.length > 20 ? `${s.slice(0, 20)}…` : s
}

function MainView() {
  const dismiss = Navigation.useDismiss()
  const [data, setData] = useState<UnicomData>(() => getUnicomData())
  const [settings, setSettings] = useState<UnicomSettings>(() => getUnicomSettings())
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState("")

  const syncNow = async (silent = false) => {
    if (loading) return
    setLoading(true)
    setStatusMsg("正在同步中国联通数据…")
    try {
      const res = await refreshUnicomData()
      setData(res.data)
      setSettings(getUnicomSettings())
      Widget.reloadAll()
      if (res.ok) {
        setStatusMsg(`同步成功（来源：${res.data.cookieSource || "账户设置"}）`)
      } else {
        setStatusMsg(res.error || "同步失败")
        if (!silent) {
          await Dialog.alert({
            title: "同步失败",
            message: res.error || "请先点击「代理缓存」获取 Cookie，或在「账户设置」中填写",
          })
        }
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!data.synced) {
      syncNow(true)
    }
  }, [])

  // 1) 账户设置（与原 Scriptable 一致：展示当前 Cookie，可手动查看/粘贴/修改）
  const editAccountCookie = async () => {
    const input = await Dialog.prompt({
      title: "账户设置",
      message:
        "输入或修改中国联通 Cookie（通常以 JSESSIONID= / ecs_token= 开头）。\n也可直接点击下方「代理缓存」从 BoxJS 自动获取并写入此处。",
      defaultValue: settings.cookie || "",
      placeholder: "JSESSIONID=... 或留空自动读取",
      confirmLabel: "保存并同步",
      cancelLabel: "取消",
    })
    if (input === null || input === undefined) return
    saveUnicomSettings({ cookie: input.trim() })
    setSettings(getUnicomSettings())
    await syncNow(false)
  }

  // 2) 代理缓存（与原 Scriptable DmYY.setCacheBoxJSData 一致：一键从 BoxJS @YaYa_10010.cookie 拉取并写入账户设置）
  const pullProxyCache = async () => {
    if (loading) return
    const curKey = settings.boxJsKey || DEFAULT_BOXJS_KEY
    const curUrl = settings.boxJsUrl || DEFAULT_BOXJS_URL

    const choice = await Dialog.actionSheet({
      title: "代理缓存 (BoxJS)",
      message: `当前地址：${curUrl}\n当前键名：${curKey}`,
      cancelButton: true,
      actions: [
        { label: `一键读取 ${curKey} 并写入账户设置` },
        { label: "修改 BoxJS 地址" },
        { label: "修改 BoxJS 键名" },
      ],
    })
    if (choice === null || choice === undefined || choice < 0) return

    if (choice === 0) {
      setLoading(true)
      setStatusMsg(`正在从代理缓存读取 ${curKey}…`)
      try {
        const ckRes = await syncCookieFromBoxJs()
        setSettings(getUnicomSettings())
        if (!ckRes.ok) {
          setStatusMsg(ckRes.error || "读取代理缓存失败")
          await Dialog.alert({
            title: "读取代理缓存失败",
            message: ckRes.error || "未在 BoxJS 中找到联通 Cookie",
          })
          return
        }
        const res = await refreshUnicomData()
        setData(res.data)
        Widget.reloadAll()
        if (res.ok) {
          setStatusMsg(`已从 ${ckRes.source} 写入账户设置并同步成功`)
          await Dialog.alert({
            title: "代理缓存获取成功",
            message: `已写入账户设置（来源：${ckRes.source}）\n\n${res.data.feeTitle}：${res.data.feeBalance} ${res.data.feeUnit}\n${res.data.flowTitle}：${res.data.flowNumber} ${res.data.flowUnit}\n${res.data.voiceTitle}：${res.data.voiceNumber} ${res.data.voiceUnit}`,
          })
        } else {
          setStatusMsg(res.error || "已写入 Cookie，但联通接口请求失败")
          await Dialog.alert({
            title: "已写入 Cookie，但刷新失败",
            message: res.error || "Cookie 可能已失效，请重新抓取后再点「代理缓存」",
          })
        }
      } finally {
        setLoading(false)
      }
      return
    }

    if (choice === 1) {
      const input = await Dialog.prompt({
        title: "BoxJS 地址",
        message: "默认 https://boxjs.com（也可填 http://boxjs.net 或自建地址）",
        defaultValue: curUrl,
        placeholder: DEFAULT_BOXJS_URL,
        confirmLabel: "保存",
        cancelLabel: "取消",
      })
      if (input === null || input === undefined) return
      saveUnicomSettings({ boxJsUrl: input.trim() || DEFAULT_BOXJS_URL })
      setSettings(getUnicomSettings())
      setStatusMsg("已更新 BoxJS 地址")
      return
    }

    if (choice === 2) {
      const input = await Dialog.prompt({
        title: "BoxJS 键名",
        message: "与原 Scriptable 一致默认为 @YaYa_10010.cookie，也可改为 @ChinaUnicom.10010v4.cookie 等。",
        defaultValue: curKey,
        placeholder: DEFAULT_BOXJS_KEY,
        confirmLabel: "保存",
        cancelLabel: "取消",
      })
      if (input === null || input === undefined) return
      saveUnicomSettings({ boxJsKey: input.trim() || DEFAULT_BOXJS_KEY })
      setSettings(getUnicomSettings())
      setStatusMsg("已更新 BoxJS 键名")
    }
  }

  const toggleDataMode = async () => {
    const nextMode: UnicomDataMode =
      (settings.dataMode || "scriptable") === "scriptable" ? "generalOnly" : "scriptable"
    saveUnicomSettings({ dataMode: nextMode })
    setSettings(getUnicomSettings())
    await syncNow(false)
  }

  const editCustomTotals = async () => {
    const flowInput = await Dialog.prompt({
      title: "自定流量总量（可选）",
      message:
        "仅当联通接口未返回 persent 百分比时作为进度条分母（单位：GB）。填 0 或留空表示不启用。",
      defaultValue: settings.customFlowTotal ? String(settings.customFlowTotal) : "",
      placeholder: "例如 120（留空跳过）",
      confirmLabel: "下一步",
      cancelLabel: "取消",
    })
    if (flowInput === null || flowInput === undefined) return

    const voiceInput = await Dialog.prompt({
      title: "自定语音总量（可选）",
      message:
        "仅当联通接口未返回语音 persent 百分比时作为进度条分母（单位：分钟）。填 0 或留空表示不启用。",
      defaultValue: settings.customVoiceTotal ? String(settings.customVoiceTotal) : "",
      placeholder: "例如 1500（留空跳过）",
      confirmLabel: "保存并同步",
      cancelLabel: "取消",
    })
    if (voiceInput === null || voiceInput === undefined) return

    const f = Number(flowInput.trim())
    const v = Number(voiceInput.trim())
    saveUnicomSettings({
      customFlowTotal: Number.isFinite(f) && f > 0 ? f : 0,
      customVoiceTotal: Number.isFinite(v) && v > 0 ? v : 0,
    })
    setSettings(getUnicomSettings())
    await syncNow(false)
  }

  const handleClear = async () => {
    const ok = await Dialog.confirm({
      title: "清除缓存与账户 Cookie",
      message: "确定要清除本地数据缓存和账户设置里的 Cookie 吗？",
      confirmLabel: "清除",
      cancelLabel: "取消",
    })
    if (!ok) return
    saveUnicomSettings({ cookie: "" })
    clearUnicomCache()
    setSettings(getUnicomSettings())
    setData(getUnicomData())
    setStatusMsg("已清除缓存与账户 Cookie")
    Widget.reloadAll()
  }

  const modeLabel =
    (settings.dataMode || "scriptable") === "scriptable"
      ? "与 Scriptable 一致"
      : "仅通用流量"

  return (
    <NavigationStack>
      <List
        navigationTitle="中国联通"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="关闭" action={dismiss} />,
          primaryAction: (
            <Button
              title={loading ? "同步中…" : "刷新"}
              action={() => {
                syncNow(false)
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>账户与代理缓存</Text>}
          footer={
            <Text>
              操作方式与原 Scriptable 相同：先点「代理缓存」从 BoxJS（{settings.boxJsKey || DEFAULT_BOXJS_KEY}）获取 Cookie 写入「账户设置」，再刷新即可。
            </Text>
          }
        >
          <Button action={editAccountCookie}>
            <HStack spacing={10} alignment="center">
              <RowIcon systemName="person.badge.checkmark" bg="#FF5A4E" />
              <Text foregroundStyle={THEME.text}>账户设置</Text>
              <Spacer minLength={8} />
              <Text
                foregroundStyle={THEME.muted}
                font={13}
                lineLimit={1}
                monospacedDigit
              >
                {previewCookie(settings.cookie)}
              </Text>
              <Image
                systemName="chevron.right"
                font={{ name: "system", size: 12 }}
                foregroundStyle={THEME.dim}
              />
            </HStack>
          </Button>

          <Button action={pullProxyCache}>
            <HStack spacing={10} alignment="center">
              <RowIcon systemName="shippingbox.fill" bg="#F5B400" />
              <Text foregroundStyle={THEME.text}>代理缓存</Text>
              <Spacer minLength={8} />
              <Text foregroundStyle={THEME.muted} font={13} lineLimit={1}>
                {settings.boxJsKey || DEFAULT_BOXJS_KEY}
              </Text>
              <Image
                systemName="chevron.right"
                font={{ name: "system", size: 12 }}
                foregroundStyle={THEME.dim}
              />
            </HStack>
          </Button>
        </Section>

        <Section
          header={<Text>当前数据</Text>}
          footer={
            <Text>
              {statusMsg ||
                (data.synced
                  ? `上次更新：${formatTime(data.updatedAt)} · 来源：${data.cookieSource || "账户设置"}`
                  : "尚未同步真实数据")}
            </Text>
          }
        >
          <HStack>
            <Text>{data.feeTitle || "话费余额"}</Text>
            <Spacer />
            <Text foregroundStyle={THEME.red} fontWeight="bold" monospacedDigit>
              {`${data.feeBalance} ${data.feeUnit}`}
            </Text>
          </HStack>
          <HStack>
            <Text>{data.flowTitle || "剩余流量"}</Text>
            <Spacer />
            <Text monospacedDigit>
              {data.synced
                ? `${data.flowNumber} ${data.flowUnit}（${Math.round(data.flowRemainPct)}%）`
                : "--"}
            </Text>
          </HStack>
          <HStack>
            <Text>{data.voiceTitle || "剩余语音"}</Text>
            <Spacer />
            <Text monospacedDigit>
              {data.synced
                ? `${data.voiceNumber} ${data.voiceUnit}（${Math.round(data.voiceRemainPct)}%）`
                : "--"}
            </Text>
          </HStack>
          <HStack>
            <Text>{data.pointTitle || "可用积分"}</Text>
            <Spacer />
            <Text foregroundStyle={THEME.gold} monospacedDigit>
              {data.pointBalance}
            </Text>
          </HStack>
          {data.flowUsedDisplay ? (
            <HStack>
              <Text>本月已用流量</Text>
              <Spacer />
              <Text foregroundStyle={THEME.muted} monospacedDigit>
                {data.flowUsedDisplay}
              </Text>
            </HStack>
          ) : null}
        </Section>

        <Section header={<Text>组件配置</Text>}>
          <Button action={toggleDataMode}>
            <HStack>
              <Text foregroundStyle={THEME.text}>统计口径</Text>
              <Spacer />
              <Text foregroundStyle={THEME.muted} font={13}>
                {modeLabel}
              </Text>
            </HStack>
          </Button>
          <Button action={editCustomTotals}>
            <HStack>
              <Text foregroundStyle={THEME.text}>自定流量 / 自定语音</Text>
              <Spacer />
              <Text foregroundStyle={THEME.muted} font={13}>
                {settings.customFlowTotal || settings.customVoiceTotal ? "已设置" : "默认"}
              </Text>
            </HStack>
          </Button>
          <Button
            title={loading ? "正在同步…" : "立即同步并刷新桌面小组件"}
            action={() => {
              syncNow(false)
            }}
          />
        </Section>

        <Section>
          <Button
            title="清除缓存与账户 Cookie"
            role="destructive"
            action={handleClear}
          />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<MainView />)
  Script.exit()
}

run()
