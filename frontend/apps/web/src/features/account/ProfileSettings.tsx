'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

import { AuthorAvatar } from '~/components/modules/author/AuthorAvatar'
import { StyledButton } from '~/components/ui/button'
import { TextArea } from '~/components/ui/input'
import { LabelSwitch } from '~/components/ui/switch'
import { StudioImageUpload } from '~/features/studio/StudioImageUpload'
import { useBeforeUnload } from '~/hooks/common/use-before-unload'
import { Link } from '~/i18n/navigation'
import { profileLinkUrl, profilePlatforms } from '~/lib/profile-links'

import { AccountLoading } from './AccountAccess'
import { AccountField } from './AccountControls'
import { ProfileLinkFields } from './ProfileLinkFields'
import { ProfilePinField } from './ProfilePinField'
import { sessionQuery } from './session-query'
import {
  profileLimits,
  profileQuery,
  type ProfileValues,
  saveProfile,
} from './settings-api'
import { SettingsPanel, SettingsReadError } from './SettingsPanel'

/** Load the public-facing fields separately from recommendation preferences. */
export function ProfileSettings({ email }: { email: string }) {
  const t = useTranslations('account')
  const profile = useQuery(profileQuery(email))
  return (
    <SettingsPanel
      title={t('settings.profile.title')}
      description={t('settings.profile.description')}
    >
      {profile.isPending ? (
        <AccountLoading>{t('settings.loading')}</AccountLoading>
      ) : profile.isError ? (
        <SettingsReadError
          error={profile.error}
          pending={profile.isFetching}
          retry={() => void profile.refetch()}
        />
      ) : (
        <ProfileForm email={email} saved={profile.data} />
      )}
    </SettingsPanel>
  )
}

function ProfileForm({
  email,
  saved,
}: {
  email: string
  saved: ProfileValues
}) {
  const t = useTranslations('account.settings.profile')
  const client = useQueryClient()
  const [draft, setDraft] = useState<ProfileValues | null>(null)
  const [uploading, setUploading] = useState(false)
  const fields = draft ?? saved
  const dirty =
    fields.displayName !== saved.displayName ||
    fields.bio !== saved.bio ||
    fields.showBio !== saved.showBio ||
    profilePlatforms.some(
      ({ key }) => (fields.links[key] ?? '') !== (saved.links[key] ?? ''),
    ) ||
    fields.avatar?.id !== saved.avatar?.id ||
    fields.pinnedArticleId !== saved.pinnedArticleId ||
    fields.pinnedProjectId !== saved.pinnedProjectId
  const nameTooLong =
    [...fields.displayName.trim()].length > profileLimits.displayName
  const bioTooLong = [...fields.bio.trim()].length > profileLimits.bio
  const linkInvalid = profilePlatforms.some(({ key }) => {
    const value = fields.links[key]?.trim()
    return value && !profileLinkUrl(key, value)
  })
  const canSave =
    dirty && !uploading && !nameTooLong && !bioTooLong && !linkInvalid

  useBeforeUnload(dirty, t('unsaved'))

  const save = useMutation({
    mutationFn: saveProfile,
    onSuccess: (profile) => {
      // A write can finish after logout. Never repopulate a previous account's cache.
      if (client.getQueryData(sessionQuery.queryKey)?.email !== email) return
      const { queryKey } = profileQuery(email)
      client.setQueryData(queryKey, profile)
      setDraft(null)
      void client.invalidateQueries({ queryKey })
      void client.invalidateQueries({
        queryKey: ['public-author', profile.publicId],
      })
    },
  })

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave && !save.isPending) save.mutate(fields)
      }}
    >
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border p-3">
        <AuthorAvatar
          name={fields.displayName || '?'}
          src={fields.avatar?.url}
          className="size-18 text-2xl"
        />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StudioImageUpload
              label={t('uploadAvatar')}
              disabled={save.isPending}
              onBusyChange={setUploading}
              onUploaded={(avatar) =>
                setDraft((current) => ({ ...(current ?? saved), avatar }))
              }
            />
            {fields.avatar && (
              <StyledButton
                type="button"
                variant="secondary"
                disabled={save.isPending || uploading}
                onClick={() => setDraft({ ...fields, avatar: null })}
              >
                {t('removeAvatar')}
              </StyledButton>
            )}
          </div>
          <p className="text-xs text-base-content/70">{t('avatarHint')}</p>
        </div>
      </div>
      <AccountField
        id="profile-display-name"
        name="display_name"
        autoComplete="nickname"
        label={t('displayName')}
        value={fields.displayName}
        readOnly={save.isPending}
        aria-invalid={nameTooLong || undefined}
        aria-describedby={nameTooLong ? 'profile-name-limit' : undefined}
        onChange={(event) =>
          setDraft({ ...fields, displayName: event.currentTarget.value })
        }
      />
      {nameTooLong && (
        <p id="profile-name-limit" className="text-sm text-error">
          {t('limit', { count: profileLimits.displayName })}
        </p>
      )}
      <div className="grid gap-2">
        <label htmlFor="profile-bio" className="text-sm font-medium">
          {t('bio')}
        </label>
        <TextArea
          id="profile-bio"
          name="bio"
          rows={4}
          value={fields.bio}
          readOnly={save.isPending}
          className="text-[16px]"
          aria-invalid={bioTooLong || undefined}
          aria-describedby={bioTooLong ? 'profile-bio-limit' : undefined}
          onChange={(event) =>
            setDraft({ ...fields, bio: event.currentTarget.value })
          }
        />
        {bioTooLong && (
          <p id="profile-bio-limit" className="text-sm text-error">
            {t('limit', { count: profileLimits.bio })}
          </p>
        )}
      </div>
      <LabelSwitch
        label={t('showBio')}
        checked={fields.showBio}
        disabled={save.isPending}
        onCheckedChange={(showBio) => setDraft({ ...fields, showBio })}
      />
      <ProfileLinkFields
        links={fields.links}
        disabled={save.isPending}
        onChange={(key, value) =>
          setDraft((current) => {
            const profile = current ?? saved
            return { ...profile, links: { ...profile.links, [key]: value } }
          })
        }
      />
      {saved.canPreview && (
        <fieldset className="grid gap-4 rounded-xl border border-border px-3 pb-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">{t('pins')}</legend>
          <ProfilePinField
            authorId={fields.publicId}
            kind="article"
            selected={fields.pinnedArticleId}
            disabled={save.isPending}
            onChange={(pinnedArticleId) =>
              setDraft({ ...fields, pinnedArticleId })
            }
          />
          <ProfilePinField
            authorId={fields.publicId}
            kind="project"
            selected={fields.pinnedProjectId}
            disabled={save.isPending}
            onChange={(pinnedProjectId) =>
              setDraft({ ...fields, pinnedProjectId })
            }
          />
        </fieldset>
      )}
      <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
        <StyledButton
          type="submit"
          data-cursor-intent="positive"
          className="min-h-10 text-neutral-950"
          disabled={!canSave || save.isPending}
        >
          {t(save.isPending ? 'saving' : 'save')}
        </StyledButton>
        {saved.canPreview ? (
          <Link
            href={`/people/${saved.publicId}`}
            prefetch={false}
            className="shiro-link--underline text-sm"
          >
            {t('preview')}
          </Link>
        ) : (
          <p className="text-xs text-base-content/70">
            {t('previewUnavailable')}
          </p>
        )}
        {save.isSuccess && !dirty && (
          <p role="status" className="text-sm text-base-content/75">
            {t('saved')}
          </p>
        )}
        {save.isError && (
          <p role="alert" className="text-sm text-error">
            {t('saveFailed')}
          </p>
        )}
      </div>
    </form>
  )
}
