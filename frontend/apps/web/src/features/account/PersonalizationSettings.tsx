'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useRef } from 'react'

import { StyledButton } from '~/components/ui/button'
import { LabelSwitch } from '~/components/ui/switch'
import { recommendationsKey } from '~/features/recommendations/recommendation-api'

import { AccountLoading } from './AccountAccess'
import { sessionQuery } from './session-query'
import {
  clearInterests,
  preferencesQuery,
  savePersonalization,
} from './settings-api'
import { SettingsPanel, SettingsReadError } from './SettingsPanel'

/** Keep opt-in and the one-time clear action independent, as they are on the server. */
export function PersonalizationSettings({ email }: { email: string }) {
  const t = useTranslations('account.settings.personalization')
  return (
    <SettingsPanel title={t('title')} description={t('description')}>
      <PreferencesSwitch email={email} />
      <InterestControls email={email} />
    </SettingsPanel>
  )
}

function PreferencesSwitch({ email }: { email: string }) {
  const t = useTranslations('account.settings')
  const client = useQueryClient()
  const query = preferencesQuery(email)
  const preferences = useQuery(query)
  const save = useMutation({
    mutationFn: savePersonalization,
    onSuccess: (value) => {
      if (client.getQueryData(sessionQuery.queryKey)?.email !== email) return
      client.setQueryData(query.queryKey, value)
      void client.invalidateQueries({ queryKey: query.queryKey })
      // Reset cached reasons so a return to recommendations uses the new preference immediately.
      void client.resetQueries({ queryKey: recommendationsKey(email) })
    },
  })

  if (preferences.isPending)
    return <AccountLoading>{t('loading')}</AccountLoading>
  if (preferences.isError) {
    return (
      <SettingsReadError
        error={preferences.error}
        pending={preferences.isFetching}
        retry={() => void preferences.refetch()}
      />
    )
  }

  return (
    <div className="space-y-1">
      <LabelSwitch
        className="min-h-11"
        label={t('personalization.switchLabel')}
        // Show the chosen position while saving. If the write fails, fall back to the stored value.
        checked={save.isPending ? save.variables : preferences.data}
        disabled={save.isPending}
        onCheckedChange={(checked) => {
          if (!save.isPending) save.mutate(checked)
        }}
      />
      {save.isPending && (
        <p role="status" className="text-sm text-base-content/75">
          {t('personalization.saving')}
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="text-sm text-base-content/75">
          {t('personalization.saved')}
        </p>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-error">
          {t('personalization.saveFailed')}
        </p>
      )}
    </div>
  )
}

function InterestControls({ email }: { email: string }) {
  const t = useTranslations('account.settings.personalization')
  const client = useQueryClient()
  const disclosureRef = useRef<HTMLDetailsElement>(null)
  const summaryRef = useRef<HTMLElement>(null)

  function closeConfirmation() {
    if (disclosureRef.current) disclosureRef.current.open = false
    summaryRef.current?.focus()
  }

  const clear = useMutation({
    mutationFn: clearInterests,
    onSuccess: () => {
      closeConfirmation()
      void client.resetQueries({ queryKey: recommendationsKey(email) })
    },
  })

  return (
    <div className="border-t border-border pt-3">
      <details ref={disclosureRef}>
        <summary
          ref={summaryRef}
          data-cursor-intent="warning"
          className="min-h-11 cursor-pointer rounded py-3 text-sm font-medium text-error focus-visible:ring-2 focus-visible:ring-accent"
        >
          {t('clear')}
        </summary>
        <div className="space-y-3 pb-2">
          <p className="text-sm leading-6 text-base-content/75">
            {t('confirmDescription')}
          </p>
          <div className="flex flex-wrap gap-3">
            <StyledButton
              type="button"
              variant="secondary"
              disabled={clear.isPending}
              onClick={closeConfirmation}
            >
              {t('cancel')}
            </StyledButton>
            <StyledButton
              type="button"
              variant="secondary"
              className="text-error"
              data-cursor-intent="warning"
              disabled={clear.isPending}
              onClick={() => {
                if (!clear.isPending) clear.mutate()
              }}
            >
              {t(clear.isPending ? 'clearing' : 'confirm')}
            </StyledButton>
          </div>
        </div>
      </details>
      {clear.isSuccess && (
        <p role="status" className="pb-2 text-sm text-base-content/75">
          {t('cleared')}
        </p>
      )}
      {clear.isError && (
        <p role="alert" className="pb-2 text-sm text-error">
          {t('clearFailed')}
        </p>
      )}
    </div>
  )
}
