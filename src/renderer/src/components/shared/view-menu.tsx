// How a list is filtered, grouped and sorted, and its refresh: one icon at the end of a toolbar.
// Each choice sits in its own submenu with what is chosen beside it, so the bar stays empty until
// it is wanted. The icon takes the accent while something is narrowed.
import { ArrowsRotate, Filter } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/i18n'

export interface MenuPart {
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

interface ViewMenuProps {
  /** The control's name: what it changes. */
  label: string
  parts: MenuPart[]
  narrowed: boolean
  loading: boolean
  onRefresh: () => void
}

export function ViewMenu({ label, parts, narrowed, loading, onRefresh }: ViewMenuProps) {
  const { t } = useI18n()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label} className={narrowed ? 'text-primary' : 'text-muted-foreground'}>
          <Filter aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          {parts.map((part) => {
            const chosen = part.options.find((o) => o.value === part.value)
            return (
              <DropdownMenuSub key={part.label}>
                <DropdownMenuSubTrigger>
                  <span className="flex-1">{part.label}</span>
                  <span className="truncate text-muted-foreground">{chosen ? t(chosen.label) : part.value}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="min-w-44">
                  <DropdownMenuRadioGroup value={part.value} onValueChange={part.onChange}>
                    {part.options.map((o) => <DropdownMenuRadioItem key={o.value} value={o.value}>{t(o.label)}</DropdownMenuRadioItem>)}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={loading} onSelect={onRefresh}><ArrowsRotate aria-hidden="true" />{t('Refresh')}</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
