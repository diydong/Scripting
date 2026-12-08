import { Script, Widget } from "scripting"
import {
  loadPosterImageMap,
  loadTop7WithCache,
  nextRefreshDate,
  readConfig
} from "./service"
import { MessageWidgetView, Top7WidgetView } from "./widget_view"
import type { Top7Config } from "./types"

async function runWidget() {
  let config: Top7Config | null = null
  try {
    config = await readConfig()
    const reloadPolicy = {
      policy: "after" as const,
      date: nextRefreshDate(config)
    }

    // 允许通过 queryParameters 临时覆盖透明背景（用于预览调试）
    const override = Script.queryParameters?.transparent
    const forceTransparent =
      override === true || override === "true"
        ? true
        : override === false || override === "false"
          ? false
          : undefined

    const transparent =
      forceTransparent !== undefined
        ? forceTransparent
        : (config?.transparentBackground ?? false)

    if (!config) {
      Widget.present(
        <MessageWidgetView
          title="请先配置 MoviePilot Top7"
          subtitle="在 Scripting App 内打开脚本，填写 MoviePilot 地址与 API Token。"
          transparent={transparent}
        />,
        reloadPolicy
      )
      return
    }

    const result = await loadTop7WithCache(config)

    if (!result.payload) {
      Widget.present(
        <MessageWidgetView
          title="MoviePilot Top7 加载失败"
          subtitle={(result.error ?? "未知错误").slice(0, 120)}
          transparent={transparent}
        />,
        reloadPolicy
      )
      return
    }

    const posters = await loadPosterImageMap(result.payload.top7ByScore)

    Widget.present(
      <Top7WidgetView
        payload={result.payload}
        posters={posters}
        config={config}
        family={Widget.family}
        transparent={transparent}
      />,
      reloadPolicy
    )
  } catch (e) {
    Widget.present(
      <MessageWidgetView
        title="MoviePilot Top7 加载失败"
        subtitle={String(e).slice(0, 120)}
      />,
      {
        policy: "after",
        date: nextRefreshDate(config)
      }
    )
  } finally {
    Script.exit()
  }
}

runWidget()
