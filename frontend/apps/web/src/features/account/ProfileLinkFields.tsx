import { useTranslations } from 'next-intl'

import {
  type ProfileLinks,
  profileLinkUrl,
  type ProfilePlatform,
  profilePlatforms,
} from '~/lib/profile-links'

import { AccountField } from './AccountControls'

/** Every supported platform is editable using the same optional URL field and validation. */
export function ProfileLinkFields({
  links,
  disabled,
  onChange,
}: {
  links: ProfileLinks
  disabled: boolean
  onChange: (key: ProfilePlatform, value: string) => void
}) {
  const t = useTranslations('account.settings.profile')

  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-border px-3 pb-4">
      <legend className="px-1 text-sm font-medium">{t('socialLinks')}</legend>
      <p className="text-xs text-base-content/70">{t('linkHint')}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {profilePlatforms.map(({ key }) => {
          const value = links[key] ?? ''
          const invalid = Boolean(value.trim() && !profileLinkUrl(key, value))
          const errorId = `profile-link-${key}-error`
          return (
            <div key={key} className="min-w-0 space-y-1">
              <AccountField
                id={`profile-link-${key}`}
                type="url"
                autoComplete={key === 'website' ? 'url' : 'off'}
                label={t(`platforms.${key}`)}
                maxLength={200}
                value={value}
                readOnly={disabled}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? errorId : undefined}
                onChange={(event) => onChange(key, event.currentTarget.value)}
              />
              {invalid && (
                <p id={errorId} className="text-xs text-error">
                  {t('invalidLink')}
                </p>
              )}
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
