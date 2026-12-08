import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshMagpieUsage } from "./data"

export const RefreshMagpieUsageIntent = AppIntentManager.register({
  name: "RefreshMagpieUsageIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (period?: string) => {
    await refreshMagpieUsage(period)
    Widget.reloadAll()
  },
})
