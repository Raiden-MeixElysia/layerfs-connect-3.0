import { CheckCircle2, ServerOff } from 'lucide-react'

import { PageHeader } from '@/components/motion/page-header'
import { AsyncBanner, LoadError, Loading } from '@/components/projects/states'
import { useHostBridgeState } from '@/components/shared/host-status-badge'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { host } from '@/host/client'
import { useHostQuery } from '@/host/use-host'
import { useI18n, type Locale } from '@/i18n'

const LANGUAGES: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
]

export function SettingsPage({ back }: { back?: { label: string; onBack: () => void } }) {
  const { t, locale, setLocale } = useI18n()
  const bridge = useHostBridgeState()
  const status = useHostQuery(() => host.status(), [bridge.state])
  const info = status.data
  const cliAvailable = Boolean(info?.settings.cli)

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
      <PageHeader sticky className="page-header-solid" size="lg" width="max-w-4xl" title={t('Settings')} back={back} />
      <div className="w-full min-w-0 flex-1">
        <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-4 px-6 pt-1 pb-12 @min-[56rem]/workspace:px-8">
          {bridge.state === 'reconnecting' && <AsyncBanner kind="reconnecting" />}
          <Card className="gap-0 py-0">
            <CardHeader className="px-4 py-3.5">
              <CardTitle>{t('Language')}</CardTitle>
              <CardAction>
                <Select value={locale} onValueChange={(value) => setLocale(value as Locale)}>
                  <SelectTrigger className="w-44" aria-label={t('Interface language')} data-testid="language-switcher">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {LANGUAGES.map((language) => (
                        <SelectItem key={language.value} value={language.value} lang={language.value}>{language.label}</SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </CardAction>
            </CardHeader>
          </Card>
          <Card className="gap-0 py-0">
            <CardHeader className="border-b px-4 py-3">
              <CardTitle>{t('LayerFS runtime')}</CardTitle>
              {info ? (
                <CardAction>
                  {cliAvailable ? (
                    <Badge variant="outline" className="border-success/30 font-normal text-success"><CheckCircle2 aria-hidden="true" />{t('Available')}</Badge>
                  ) : (
                    <Badge variant="outline" className="font-normal text-muted-foreground"><ServerOff aria-hidden="true" />{t('Unavailable')}</Badge>
                  )}
                </CardAction>
              ) : null}
            </CardHeader>
            <CardContent className="p-4">
                {status.loading && !info ? (
                  <Loading label={t('Loading…')} />
                ) : status.error && !info ? (
                  <LoadError error={status.error} what={t('LayerFS runtime')} onRetry={status.reload} />
                ) : info ? (
                  <>
                    {status.error && (
                      <LoadError error={status.error} what={t('LayerFS runtime')} onRetry={status.reload} className="mb-4" />
                    )}
                    <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                      <Fact label={t('LayerFS version')}>
                        <span className="font-mono text-sm">{info.layerfs ?? '—'}</span>
                      </Fact>
                      <Fact label={t('Stores')}>
                        <span className="font-sans text-sm tabular-nums">{info.stores}</span>
                      </Fact>
                      <Fact label={t('LayerFS CLI')}>
                        {info.settings.cli
                          ? <span className="block font-mono text-sm break-all" title={info.settings.cli}>{info.settings.cli}</span>
                          : <span className="font-sans text-sm text-muted-foreground">{t('Unavailable')}</span>}
                      </Fact>
                      <Fact label={t('LayerFS home')}>
                        <span className="block font-mono text-sm break-all" title={info.settings.home}>{info.settings.home}</span>
                      </Fact>
                      <Fact label={t('State directory')}>
                        <span className="block font-mono text-sm break-all" title={info.settings.state}>{info.settings.state}</span>
                      </Fact>
                      {info.daemon && (
                        <Fact label={t('Native daemon')}>
                          <Badge variant="outline" className="font-normal text-muted-foreground">
                            {info.daemon.recorded ? <CheckCircle2 aria-hidden="true" /> : <ServerOff aria-hidden="true" />}
                            {info.daemon.recorded ? t('Recorded') : t('Not recorded')}
                          </Badge>
                        </Fact>
                      )}
                    </dl>
                  </>
                ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 font-sans text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-sans">{children}</dd>
    </div>
  )
}
