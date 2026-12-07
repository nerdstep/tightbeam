import { ColorSchemeMenu } from '@nerdstep/medina/shell/color-scheme-menu'
import {
  AutoUpdateItem,
  CheckForUpdatesItem,
  StartAtLoginItem,
} from '@nerdstep/medina/shell/settings-items'
import { Button } from '@nerdstep/medina/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@nerdstep/medina/ui/dropdown-menu'
import { Settings2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { api, type Prefs } from '@/api'
import { run, setUpdate } from '@/store'

/**
 * Checks now. A found update shows the update bar. A failure shows in the notice banner, and the
 * item goes back to "Check for updates".
 */
async function checkForUpdates() {
  const found = await run(api.checkForUpdates())
  if (found === undefined) return undefined
  if (found) setUpdate(found)
  return found !== null
}

/** The gear menu in the header. `onUnpair` adds an Unpair item (chat screen only). */
export function SettingsMenu({ onUnpair }: { onUnpair?: () => void }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [version, setVersion] = useState('')

  useEffect(() => {
    void run(api.getPrefs()).then((p) => p && setPrefs(p))
    void run(api.version()).then((v) => v && setVersion(v))
  }, [])

  const update = (change: Partial<Prefs>, save: Promise<void>) => {
    setPrefs((p) => p && { ...p, ...change })
    // Put it back if saving failed (the error shows in the notice banner).
    void run(save.then(() => true)).then(
      (ok) => !ok && void run(api.getPrefs()).then((p) => p && setPrefs(p)),
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Settings" />}>
        <Settings2Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuCheckboxItem
          checked={prefs?.notifications ?? false}
          disabled={!prefs}
          onCheckedChange={(on) => update({ notifications: on }, api.setNotifications(on))}
        >
          Notifications
        </DropdownMenuCheckboxItem>
        {prefs?.start_at_login != null && (
          <StartAtLoginItem
            checked={prefs.start_at_login}
            onChange={(on) => update({ start_at_login: on }, api.setStartAtLogin(on))}
          />
        )}
        {prefs?.panel != null && (
          <DropdownMenuCheckboxItem
            checked={prefs.panel}
            onCheckedChange={(on) => update({ panel: on }, api.setPanel(on))}
          >
            Panel on the desktop
          </DropdownMenuCheckboxItem>
        )}
        <ColorSchemeMenu />
        {prefs?.updates != null && (
          <>
            <DropdownMenuSeparator />
            <AutoUpdateItem
              checked={prefs.updates}
              onChange={(on) => update({ updates: on }, api.setAutoUpdates(on))}
            />
            <CheckForUpdatesItem onCheck={checkForUpdates} />
          </>
        )}
        {onUnpair && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onUnpair}>
              Unpair…
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void run(api.quit())}>Quit Tightbeam</DropdownMenuItem>
        {version && (
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-xs font-normal">
              Tightbeam {version}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
