'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'
import { type FormEvent, useEffect, useRef, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { DeclarativeModal } from '~/components/ui/modal/stacked/declarative-modal'
import { FormMenuSelect } from '~/components/ui/select/FormMenuSelect'
import { useBeforeUnload } from '~/hooks/common/use-before-unload'
import { Link, useRouter } from '~/i18n/navigation'
import type { ArticleImageAsset } from '~/lib/article-images'
import { HttpError } from '~/lib/django-browser'
import type { DjangoTag } from '~/lib/django-public/types'
import { publicationPath } from '~/lib/publication-path'
import { toast } from '~/lib/toast'

import {
  createStudioContent,
  deleteStudioDraft,
  draftLimits,
  exceedsMarkdownLimit,
  saveStudioRevision,
  type StudioDraftDetail,
  studioDraftKey,
  transitionStudioDraft,
} from './draft-api'
import { DraftTags } from './DraftTags'
import { STUDIO_NEW_PATH, STUDIO_PATH } from './paths'
import type { NewDraftInput } from './schema'
import { studioKinds, studioListKey } from './studio-list'
import { StudioAccess } from './StudioAccess'
import { StudioCoverField } from './StudioCoverField'
import { StudioMarkdownField } from './StudioMarkdownField'

const labelClassName = 'grid min-w-0 gap-1.5 text-sm font-medium'
const inputClassName = 'block h-10 w-full text-[16px]'
const draftToastId = 'studio-editor-result'

type Danger = 'archive' | 'delete'
type DraftAction =
  | { kind: 'draft' | 'submit'; fields: NewDraftInput }
  | { kind: Danger }
const actionMessage = {
  draft: 'saved',
  submit: 'submitted',
  archive: 'archived',
  delete: 'deleted',
} as const

/** Unsaved form data belongs to the mounted author session only. */
export function NewDraftForm({ tags }: { tags: DjangoTag[] | null }) {
  return (
    <StudioAccess destination={STUDIO_NEW_PATH}>
      {(email) => <StudioDraftForm key={email} email={email} tags={tags} />}
    </StudioAccess>
  )
}

export function StudioDraftForm({
  email,
  tags,
  detail,
  onReload,
}: {
  email: string
  tags: DjangoTag[] | null
  detail?: StudioDraftDetail
  onReload?: () => void
}) {
  const t = useTranslations('studio.editor')
  const studio = useTranslations('studio')
  const account = useTranslations('account')
  const router = useRouter()
  const cache = useQueryClient()
  const [isProject, setIsProject] = useState(detail?.kind === 'project')
  const [dirty, setDirty] = useState(false)
  const [markdown, setMarkdown] = useState(detail?.markdown ?? '')
  const [cover, setCover] = useState<ArticleImageAsset | null>(
    detail?.cover ?? null,
  )
  const [uploading, setUploading] = useState(false)
  const [pendingAction, setPendingAction] = useState<
    DraftAction['kind'] | null
  >(null)
  const [danger, setDanger] = useState<Danger | null>(null)
  const saving = pendingAction !== null
  const [issue, setIssue] = useState<
    | 'titleRequired'
    | 'bodyRequired'
    | 'tooLong'
    | 'invalid'
    | 'saveFailed'
    | 'submitFailed'
    | 'conflict'
    | 'actionFailed'
    | 'access'
    | 'rate'
    | null
  >(null)
  const submittedRef = useRef(false)
  const activeRef = useRef(true)
  useBeforeUnload(dirty, t('discardChanges'))

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittedRef.current || uploading) return
    const submitter =
      event.nativeEvent instanceof SubmitEvent
        ? event.nativeEvent.submitter
        : null
    const submitForReview = submitter?.getAttribute('value') === 'submit'
    const fields = new FormData(event.currentTarget)
    const title = String(fields.get('title') ?? '').trim()
    const kind =
      detail?.kind ?? studioKinds.find((item) => item === fields.get('kind'))
    if (!title || !kind) {
      setIssue(!title ? 'titleRequired' : 'invalid')
      return
    }
    if (submitForReview && !markdown.trim()) {
      setIssue('bodyRequired')
      return
    }
    if (exceedsMarkdownLimit(markdown)) {
      setIssue('tooLong')
      return
    }

    await perform({
      kind: submitForReview ? 'submit' : 'draft',
      fields: {
        title,
        kind,
        summary: String(fields.get('summary') ?? '').trim(),
        cover_image_id: cover?.id ?? null,
        markdown,
        tags: tags ? fields.getAll('tags').map(Number) : undefined,
        demo_url: String(fields.get('demo_url') ?? '').trim(),
        source_url: String(fields.get('source_url') ?? '').trim(),
        submit_for_review: submitForReview,
      },
    })
  }

  async function perform(action: DraftAction) {
    if (submittedRef.current) return
    submittedRef.current = true
    const { kind } = action
    setPendingAction(kind)
    setIssue(null)
    try {
      let updated: StudioDraftDetail | undefined
      let createdStatus:
        | Awaited<ReturnType<typeof createStudioContent>>
        | undefined
      if ('fields' in action) {
        if (!detail) {
          createdStatus = await createStudioContent(action.fields)
        } else if (kind === 'submit' && !dirty) {
          updated = await transitionStudioDraft(detail.id, {
            version: detail.version,
            action: 'submit',
          })
        } else {
          const { kind: _kind, ...patch } = action.fields
          updated = await saveStudioRevision(detail.id, {
            ...patch,
            version: detail.version,
          })
        }
      } else if (detail) {
        if (kind === 'delete')
          await deleteStudioDraft(detail.id, detail.version)
        else
          updated = await transitionStudioDraft(detail.id, {
            version: detail.version,
            action: 'archive',
          })
      }

      // Refresh every filter view and mount the confirmed server revision on edit pages.
      void cache.invalidateQueries({ queryKey: studioListKey(email) })
      if (activeRef.current) {
        setDirty(false)
        const message =
          kind === 'submit' &&
          (updated?.status ?? createdStatus) === 'published'
            ? 'published'
            : actionMessage[kind]
        toast.success(t(message), { id: draftToastId })
        if (updated)
          cache.setQueryData(studioDraftKey(email, updated.id), updated)
        else router.replace(STUDIO_PATH)
      }
    } catch (error) {
      if (!activeRef.current) return
      const status = error instanceof HttpError ? error.status : undefined
      setIssue(
        status === 403 || status === 401
          ? 'access'
          : status === 429
            ? 'rate'
            : status === 409
              ? 'conflict'
              : status === 400
                ? 'invalid'
                : kind === 'submit'
                  ? 'submitFailed'
                  : kind === 'draft'
                    ? 'saveFailed'
                    : 'actionFailed',
      )
      submittedRef.current = false
      setPendingAction(null)
    }
  }

  function confirmDanger(action: Danger) {
    // 窄屏底部的提示会遮到确认按钮，打开确认时收起上一条编辑结果。
    toast.dismiss(draftToastId)
    setDanger(action)
  }

  return (
    <>
      {detail && (
        <div className="mb-6 space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-sm text-base-content/70">
            <span>{studio(`states.${detail.status}`)}</span>
            <span className="tabular-nums">
              {t('version', { version: detail.version })}
            </span>
            {detail.hasPublicVersion && (
              <Link
                className="shiro-link--underline"
                href={publicationPath(detail)}
              >
                {studio('viewPublic')}
              </Link>
            )}
          </div>
          {detail.reviewNote && (
            <div className="rounded-lg border border-border px-3 py-2 text-sm">
              <h2 className="font-medium">{t('reviewNote')}</h2>
              <p className="whitespace-pre-wrap wrap-anywhere">
                {detail.reviewNote}
              </p>
            </div>
          )}
        </div>
      )}
      <form
        onSubmit={save}
        onChangeCapture={(event) => {
          // 图片成功加入封面或正文后才算编辑。选择无效文件不应让稿件进入未保存状态。
          if (
            event.target instanceof HTMLInputElement &&
            event.target.type === 'file'
          )
            return
          setDirty(true)
        }}
      >
        <fieldset disabled={saving} className="min-w-0 space-y-6">
          <div className="grid items-end gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
            {detail ? (
              <div className={labelClassName}>
                <span>{studio('type')}</span>
                <span className="inline-flex h-10 items-center">
                  {studio(`kinds.${detail.kind}`)}
                </span>
              </div>
            ) : (
              <FormMenuSelect
                label={studio('type')}
                name="kind"
                value="article"
                options={studioKinds.map((kind) => ({
                  value: kind,
                  label: studio(`kinds.${kind}`),
                }))}
                onChange={(kind) => {
                  setIsProject(kind === 'project')
                  setDirty(true)
                }}
              />
            )}
            <label className={labelClassName}>
              {t('name')}
              <Input
                name="title"
                className={inputClassName}
                maxLength={draftLimits.title}
                defaultValue={detail?.title}
                required
              />
            </label>
          </div>
          <label className={labelClassName}>
            {t('summary')}
            <Input
              name="summary"
              className={inputClassName}
              maxLength={draftLimits.summary}
              defaultValue={detail?.summary}
            />
          </label>
          <StudioCoverField
            cover={cover}
            disabled={saving || uploading}
            onBusyChange={setUploading}
            onChange={(image) => {
              setCover(image)
              setDirty(true)
            }}
          />
          <StudioMarkdownField
            value={markdown}
            readOnly={saving}
            uploading={uploading}
            onBusyChange={setUploading}
            onChange={(next) => {
              setMarkdown(next)
              setDirty(true)
            }}
          />
          <DraftTags tags={tags} selectedTags={detail?.tags} />
          <fieldset hidden={!isProject} disabled={!isProject}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClassName}>
                {t('demoUrl')}
                <Input
                  name="demo_url"
                  type="url"
                  className={inputClassName}
                  maxLength={draftLimits.url}
                  defaultValue={detail?.demoUrl}
                />
              </label>
              <label className={labelClassName}>
                {t('sourceUrl')}
                <Input
                  name="source_url"
                  type="url"
                  className={inputClassName}
                  maxLength={draftLimits.url}
                  defaultValue={detail?.sourceUrl}
                />
              </label>
            </div>
          </fieldset>
          <div className="space-y-3 border-t border-border pt-5">
            {issue && (
              <p role="alert" className="text-sm text-error">
                {issue === 'access'
                  ? studio('accessDenied')
                  : issue === 'rate'
                    ? account('errors.tooManyRequests')
                    : issue === 'tooLong'
                      ? t('tooLong', { limit: draftLimits.markdown })
                      : t(issue)}
              </p>
            )}
            {issue === 'conflict' && onReload && (
              <StyledButton
                type="button"
                variant="secondary"
                onClick={() => useBeforeUnload.ensureSafeNavigation(onReload)}
              >
                {t('reloadLatest')}
              </StyledButton>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <StyledButton
                type="submit"
                value="draft"
                variant="secondary"
                disabled={saving || uploading || Boolean(detail && !dirty)}
                className="min-h-[44px] focus-visible:ring-2 focus-visible:ring-accent"
              >
                {t(pendingAction === 'draft' ? 'saving' : 'save')}
              </StyledButton>
              <StyledButton
                type="submit"
                value="submit"
                disabled={
                  saving ||
                  uploading ||
                  Boolean(
                    detail &&
                    !dirty &&
                    (detail.status === 'pending' ||
                      detail.status === 'published'),
                  )
                }
                className="min-h-[44px] text-zinc-950 focus-visible:ring-2 focus-visible:ring-accent dark:text-zinc-950"
              >
                <i className="i-mingcute-send-plane-line" aria-hidden="true" />
                {t(pendingAction === 'submit' ? 'submitting' : 'submit')}
              </StyledButton>
              <p className="text-sm text-base-content/65">{t('reviewHint')}</p>
            </div>
            {detail && (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {detail.hasPublicVersion && (
                  <StyledButton
                    type="button"
                    variant="secondary"
                    disabled={uploading}
                    onClick={() => confirmDanger('archive')}
                  >
                    {t('archive')}
                  </StyledButton>
                )}
                <button
                  type="button"
                  disabled={uploading}
                  className="rounded-md px-3 py-2 text-sm text-red-700 hover:bg-red-500/10 focus-visible:ring-2 focus-visible:ring-red-500 dark:text-red-300"
                  onClick={() => confirmDanger('delete')}
                >
                  {t('delete')}
                </button>
              </div>
            )}
          </div>
        </fieldset>
      </form>
      {detail && (
        <DeclarativeModal
          open={danger !== null}
          modalClassName="w-md"
          onOpenChange={(open) => {
            if (!open) setDanger(null)
          }}
          title={danger === 'archive' ? t('archive') : t('delete')}
        >
          <div className="space-y-2 px-4 pb-4 text-sm">
            <p className="font-medium wrap-anywhere">
              {t(danger === 'archive' ? 'archiveQuestion' : 'deleteQuestion', {
                title: detail.title,
              })}
            </p>
            <p>{t(danger === 'archive' ? 'archiveEffect' : 'deleteEffect')}</p>
            {dirty && <p>{t('discardOnAction')}</p>}
            <DeclarativeModal.FooterAction>
              <StyledButton
                type="button"
                variant="secondary"
                autoFocus
                onClick={() => setDanger(null)}
              >
                {t('cancel')}
              </StyledButton>
              <StyledButton
                type="button"
                className="bg-red-700 text-white dark:bg-red-400 dark:text-zinc-950"
                onClick={() => {
                  if (!danger) return
                  void perform({ kind: danger })
                  setDanger(null)
                }}
              >
                {danger === 'archive' ? t('archive') : t('delete')}
              </StyledButton>
            </DeclarativeModal.FooterAction>
          </div>
        </DeclarativeModal>
      )}
    </>
  )
}
