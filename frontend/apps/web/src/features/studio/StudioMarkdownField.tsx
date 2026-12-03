'use client'

import type { LexicalEditor } from 'lexical'
import {
  $createParagraphNode,
  $getPreviousSelection,
  $getRoot,
  $getSelection,
  $isRangeSelection,
} from 'lexical'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { TextArea } from '~/components/ui/input'
import { MarkdownEditor } from '~/components/ui/markdown-editor'
import { $createArticleImage } from '~/components/ui/markdown-editor/ArticleImageNode'
import { clsxm } from '~/lib/helper'

import { draftLimits, exceedsMarkdownLimit, previewDraft } from './draft-api'
import { StudioLoading } from './StudioAccess'
import { StudioEditorToolbar } from './StudioEditorToolbar'
import { StudioImageUpload } from './StudioImageUpload'

type PreviewState =
  | { kind: 'loading' | 'error' | 'tooLong' }
  | { kind: 'ready'; html: string }

const modes = ['richText', 'markdownSource', 'preview'] as const
type EditorMode = (typeof modes)[number]

/** The Shiro editor exports Markdown. Preview uses the exact same source as save. */
export function StudioMarkdownField({
  value,
  onChange,
  readOnly,
  uploading,
  onBusyChange,
}: {
  value: string
  onChange: (markdown: string) => void
  readOnly: boolean
  uploading: boolean
  onBusyChange: (busy: boolean) => void
}) {
  const t = useTranslations('studio.editor')
  const images = useTranslations('studio.images')
  const account = useTranslations('account')
  const requestRef = useRef<AbortController | null>(null)
  const [editor, setEditor] = useState<LexicalEditor | null>(null)
  const [mode, setMode] = useState<EditorMode>('richText')
  const [richSnapshot, setRichSnapshot] = useState(value)
  const [preview, setPreview] = useState<PreviewState>({
    kind: 'ready',
    html: '',
  })

  useEffect(() => () => requestRef.current?.abort(), [])

  function insertImage(url: string, file: File) {
    const alt = file.name
      .replace(/\.[^.]+$/, '')
      .replaceAll(/[\r\n]/g, ' ')
      .trim()
      .slice(0, 120)
    editor?.update(() => {
      const selection = $getSelection() ?? $getPreviousSelection()
      const block = $isRangeSelection(selection)
        ? selection.focus.getNode().getTopLevelElement()
        : null
      // Insert a standalone image below the focused block, including lists and code blocks.
      const paragraph = $createParagraphNode().append(
        $createArticleImage(url, alt),
      )
      if (block) block.insertAfter(paragraph)
      else $getRoot().append(paragraph)
      paragraph.selectEnd()
    })
  }

  async function showPreview() {
    requestRef.current?.abort()
    const markdown = value
    if (exceedsMarkdownLimit(markdown)) {
      setPreview({ kind: 'tooLong' })
      return
    }
    if (!markdown.trim()) {
      setPreview({ kind: 'ready', html: '' })
      return
    }
    // Only the latest explicit preview can update the preview pane.
    const controller = new AbortController()
    requestRef.current = controller
    setPreview({ kind: 'loading' })
    try {
      const html = await previewDraft(markdown, controller.signal)
      if (!controller.signal.aborted) setPreview({ kind: 'ready', html })
    } catch {
      if (!controller.signal.aborted) setPreview({ kind: 'error' })
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{t('markdown')}</span>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {modes.map((item) => (
            <button
              key={item}
              type="button"
              disabled={uploading}
              aria-pressed={mode === item}
              className={clsxm(
                'rounded-md px-3 py-2 focus-visible:ring-2 focus-visible:ring-accent',
                mode === item
                  ? 'bg-accent/10 text-base-content'
                  : 'text-base-content/65 hover:bg-base-content/5',
              )}
              onClick={() => {
                if (mode === item) return
                if (item === 'markdownSource') setRichSnapshot(value)
                setMode(item)
                if (item === 'preview') void showPreview()
                else requestRef.current?.abort()
              }}
            >
              {t(item)}
            </button>
          ))}
        </div>
      </div>
      <div hidden={mode !== 'richText'}>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          <StudioEditorToolbar editor={editor} disabled={readOnly} />
          <StudioImageUpload
            label={images('insertImage')}
            disabled={readOnly || uploading || !editor}
            onBusyChange={onBusyChange}
            onUploaded={(image, file) => insertImage(image.url, file)}
          />
        </div>
        <MarkdownEditor
          value={mode === 'markdownSource' ? richSnapshot : value}
          onChange={onChange}
          ariaLabel={t('markdown')}
          readOnly={readOnly}
          supportImages
          onEditorReady={setEditor}
          contentClassName="min-h-[250px]! wrap-anywhere text-[16px] [&_pre]:overflow-x-auto"
        />
      </div>
      {mode === 'markdownSource' && (
        <TextArea
          aria-label={t('markdownSource')}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          rows={10}
          maxLength={draftLimits.markdown}
          spellCheck={false}
          className="block min-h-[280px] resize-y font-mono text-[16px] leading-7"
        />
      )}
      {mode === 'preview' && (
        <div className="min-h-[282px] min-w-0 rounded-xl border border-border px-4 py-3 sm:px-6">
          {preview.kind === 'loading' && (
            <StudioLoading>{t('previewLoading')}</StudioLoading>
          )}
          {preview.kind === 'tooLong' && (
            <p role="alert">{t('tooLong', { limit: draftLimits.markdown })}</p>
          )}
          {preview.kind === 'error' && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert">{t('previewFailed')}</p>
              <StyledButton
                type="button"
                variant="secondary"
                onClick={() => void showPreview()}
              >
                {account('retry')}
              </StyledButton>
            </div>
          )}
          {preview.kind === 'ready' &&
            (preview.html ? (
              // Only the HTML returned by Django's allowlisted Markdown renderer is inserted.
              <article
                className="prose w-full min-w-0 wrap-anywhere prose-pre:overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: preview.html }}
              />
            ) : (
              <p className="py-4 text-sm text-base-content/65">
                {t('previewEmpty')}
              </p>
            ))}
        </div>
      )}
    </div>
  )
}
