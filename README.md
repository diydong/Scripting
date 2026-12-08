# Scripting Widgets

iOS [Scripting](https://scripting.fun) 桌面小组件源码合集（已做脱敏处理，所有敏感凭据与运行时缓存均保存在设备本地 Keychain / App Group，不包含在仓库源码中）。

## 包含组件

| 目录 | 说明 | 尺寸支持 | 凭据存储方式 |
|---|---|---|---|
| `MoviePilot Top7/` | MoviePilot 订阅日程 Top7（按追更、季终、评分、地区加权，SwiftUI 原生绘制 15° 倾斜海报堆叠与倒计时列表，支持透明背景） | 小 / 中 / 大 | App Group (`moviepilot_top7/config.json`) |
| `ChinaUnicom/` | 中国联通营业厅小组件（话费余额、剩余流量、剩余语音、可用积分，支持手填 Cookie / BoxJS / 10010v4 实时获取与小组件内一键刷新） | 小 / 中 / 大 | Keychain + App Group |
| `Magpie-Usage/` | Magpie 网关供应商与模型用量看板（Tokens、费用、额度、TTFT/TPS 性能、热力图及供应商明细） | 小 / 中 / 大 | Keychain |

## 一键导入（推荐）

仓库根目录提供三个 `.scripting` 单文件安装包，可直接在 Scripting App 中导入或远程订阅：

| 组件 | 安装包 |
|---|---|
| MoviePilot Top7 | [`MoviePilot Top7.scripting`](./MoviePilot%20Top7.scripting) |
| ChinaUnicom | [`ChinaUnicom.scripting`](./ChinaUnicom.scripting) |
| Magpie-Usage | [`Magpie-Usage.scripting`](./Magpie-Usage.scripting) |

> `.scripting` 本质就是一个 ZIP，内部是脚本项目文件（`script.json` + `index.tsx` 等），因此也支持用 `scripting://import_scripts?urls=[...]` 一次导入多个。

## 导入方式

**方式一（一键）**：点开会话中的 raw 链接安装，或在 Scripting App 里用「从 URL 导入脚本」填写 raw 地址。

**方式二（手动）**：将对应目录（如 `MoviePilot Top7/`、`ChinaUnicom/`、`Magpie-Usage/`）复制到 Scripting App 的 `scripts/` 目录下，在 App 内打开脚本完成一次参数配置，随后在 iOS 桌面添加 Scripting 小组件并选择对应脚本即可。
