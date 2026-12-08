import { Widget } from "scripting"
import { UnicomCard } from "./cards"
import { getUnicomData, getUnicomSyncMeta, refreshUnicomData } from "./unicom"

const REFRESH_INTERVAL_MINUTES = 30
const FRESH_TTL_MS = 10 * 60 * 1000

async function main() {
  let lastAttemptOk = true
  try {
    const cur = getUnicomData()
    const lastTs = cur.updatedAt ? Date.parse(cur.updatedAt) || 0 : 0
    const elapsed = Date.now() - lastTs

    // 未同步过（!cur.synced 或 updatedAt 为空）或缓存已过期时，立即拉取最新数据
    if (!cur.synced || !lastTs || elapsed > FRESH_TTL_MS) {
      const res = await refreshUnicomData().catch(() => null)
      lastAttemptOk = res ? res.ok : false
    } else {
      // 本次不联网，沿用上一次同步结果（失败则继续提示，避免旧数据被误认为新数据）
      const meta = getUnicomSyncMeta()
      lastAttemptOk = meta ? meta.ok : true
    }
  } catch {
    lastAttemptOk = false
  }

  const view = (
    <UnicomCard
      data={getUnicomData()}
      family={Widget.family}
      syncFailed={!lastAttemptOk}
    />
  )
  Widget.present(view, {
    policy: "after",
    date: new Date(Date.now() + REFRESH_INTERVAL_MINUTES * 60 * 1000),
  })
}

main()
