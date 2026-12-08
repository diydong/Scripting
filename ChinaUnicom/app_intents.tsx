import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { refreshUnicomData } from "./unicom"

export const RefreshUnicomWidgetIntent = AppIntentManager.register({
  name: "RefreshChinaUnicomStandaloneWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_param?: string) => {
    try {
      await refreshUnicomData().catch(() => null)
    } finally {
      Widget.reloadAll()
    }
  },
})
