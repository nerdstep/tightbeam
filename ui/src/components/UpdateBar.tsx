import { UpdateBar as Bar } from '@nerdstep/medina/shell/update-bar'
import { useSelector } from '@tanstack/react-store'

import { api } from '@/api'
import { run, store } from '@/store'

const RELEASES = 'https://github.com/nerdstep/tightbeam/releases/tag/v'

/** A downloaded update, above every screen until the person restarts into it. */
export function UpdateBar() {
  const update = useSelector(store, (s) => s.update)
  if (!update) return null

  return (
    <Bar
      name="Tightbeam"
      version={update.version}
      // On success the app quits and comes back as the new version. A failure shows in the banner.
      onInstall={() => run(api.installUpdate())}
      // In the default browser, never in the app's window.
      onWhatsNew={() => void run(api.openLink(RELEASES + update.version))}
    />
  )
}
