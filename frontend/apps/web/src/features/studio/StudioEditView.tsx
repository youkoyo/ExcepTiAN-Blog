'use client'

import { useQuery } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { StyledButton } from '~/components/ui/button'
import { HttpError } from '~/lib/django-browser'
import type { DjangoTag } from '~/lib/django-public/types'

import { fetchStudioDraft, studioDraftKey } from './draft-api'
import { studioEditPath } from './paths'
import { StudioAccess, StudioLoading } from './StudioAccess'
import { StudioDraftForm } from './StudioDraftForm'

type EditProps = { id: number; tags: DjangoTag[] | null }

/** Fetch the editable revision only after the browser identifies the current author. */
export function StudioEditView(props: EditProps) {
  return (
    <StudioAccess destination={studioEditPath(props.id)}>
      {(email) => <AuthorEditView key={email} email={email} {...props} />}
    </StudioAccess>
  )
}

function AuthorEditView({ id, email, tags }: EditProps & { email: string }) {
  const t = useTranslations('studio')
  const account = useTranslations('account')
  const draft = useQuery({
    queryKey: studioDraftKey(email, id),
    queryFn: ({ signal }) => fetchStudioDraft(id, signal),
    staleTime: 0,
    // 自动取回更新的版本会重置表单。保留本地输入，交给作者确认何时加载。
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    meta: { persist: false },
  })
  const status =
    draft.error instanceof HttpError ? draft.error.status : undefined
  if (draft.isPending) return <StudioLoading>{t('loading')}</StudioLoading>

  // Django returns the same 404 for an absent record and another author's record.
  if (status === 404 || status === 403 || status === 401 || !draft.data) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p role="alert">
          {t(
            status === 404
              ? 'editor.missingDraft'
              : status === 403 || status === 401
                ? 'accessDenied'
                : 'loadFailed',
          )}
        </p>
        {status !== 404 && (
          <StyledButton
            type="button"
            variant="secondary"
            onClick={() => void draft.refetch()}
          >
            {account('retry')}
          </StyledButton>
        )}
      </div>
    )
  }
  return (
    <>
      {draft.isRefetchError && (
        <p role="alert" className="mb-4 text-sm text-error">
          {t('loadFailed')}
        </p>
      )}
      <StudioDraftForm
        key={`${id}:${draft.data.version}`}
        email={email}
        tags={tags}
        detail={draft.data}
        onReload={() => void draft.refetch()}
      />
    </>
  )
}
