# Scripting Widgets

iOS [Scripting](https://scripting.fun) 桌面小组件源码合集（已做脱敏处理，所有敏感凭据与运行时缓存均保存在设备本地 Keychain / App Group，不包含在仓库源码中）。

## 包含组件

| 目录 | 说明 | 尺寸支持 | 凭据存储方式 |
|---|---|---|---|
| `MoviePilot Top7/` | MoviePilot 订阅日程 Top7（按追更、季终、评分、地区加权，SwiftUI 原生绘制 15° 倾斜海报堆叠与倒计时列表，支持透明背景） | 小 / 中 / 大 | App Group (`moviepilot_top7/config.json`) |
| `ChinaUnicom/` | 中国联通营业厅小组件（话费余额、剩余流量、剩余语音、可用积分，支持手填 Cookie / BoxJS / 10010v4 实时获取与小组件内一键刷新） | 小 / 中 / 大 | Keychain + App Group |
| `Magpie-Usage/` | Magpie 网关供应商与模型用量看板（Tokens、费用、额度、TTFT/TPS 性能、热力图及供应商明细） | 小 / 中 / 大 | Keychain |

## 安装包下载地址（raw 直链）

`.scripting` 是单文件脚本项目包（ZIP，内部为 `script.json` + `index.tsx` 等源文件，条目按官方导出格式以 STORED 方式存储）。

| 组件 | raw 直链 |
|---|---|
| MoviePilot Top7 | `https://raw.githubusercontent.com/diydong/Scripting/main/MoviePilot%20Top7.scripting` |
| ChinaUnicom | `https://raw.githubusercontent.com/diydong/Scripting/main/ChinaUnicom.scripting` |
| Magpie-Usage | `https://raw.githubusercontent.com/diydong/Scripting/main/Magpie-Usage.scripting` |

## 导入方式

**方式一（推荐：从 URL 导入）**

1. 复制上面表格里对应组件的 raw 直链；
2. 打开 Scripting App → 脚本列表右上角 `+` → 「从 URL 导入脚本」（或脚本设置里的远程安装入口），粘贴链接确认；
3. 导入完成后打开脚本，完成一次参数配置，即可在 iOS 桌面添加 Scripting 小组件并选择该脚本。

> 注意：**必须使用 `raw.githubusercontent.com` 的直链**。仓库里 `xxx.scripting` 的 GitHub 文件页面（`github.com/.../blob/...`）返回的是 HTML 页面，点击不会有任何导入反应；`github.com/.../raw/...` 会 302 跳转到 raw，也可以但建议直接用 raw 直链。

**方式二（手动）**

将对应目录（如 `MoviePilot Top7/`、`ChinaUnicom/`、`Magpie-Usage/`）复制到 Scripting App 的 `scripts/` 目录下，在 App 内打开脚本完成一次参数配置，随后在 iOS 桌面添加 Scripting 小组件并选择对应脚本即可。

## 重新打包

仓库根目录的 `.scripting` 与各目录源码保持一致。修改源码后重新打包：

```python
# 用 ZIP_STORED（不压缩）写入，与 Scripting App 官方导出格式一致
# script.json 中 remoteResource 置为 null，避免包内自引用
```

打包后记得把 `.scripting` 一起提交，远程订阅（`remoteResource.autoUpdateInterval`）才会拉到新版本。
