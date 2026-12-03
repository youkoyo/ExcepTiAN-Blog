import { useTranslations } from 'next-intl'
import { type FormEvent, useEffect, useId, useRef, useState } from 'react'

import { StyledButton } from '~/components/ui/button'
import { TextArea } from '~/components/ui/input'

/** Share the text field and submission rules across comments, edits and replies. */
export function CommentComposer({
  initial,
  replyTo,
  busy,
  onSubmit,
  onCancel,
}: {
  initial?: string
  replyTo?: string
  busy: boolean
  onSubmit: (body: string) => Promise<unknown>
  onCancel?: () => void
}) {
  const t = useTranslations('common.django_comments')
  const [body, setBody] = useState(initial ?? '')
  const fieldId = useId()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const isReply = replyTo !== undefined
  const shouldFocus = Boolean(onCancel)
  useEffect(() => {
    if (shouldFocus) fieldRef.current?.focus()
  }, [shouldFocus])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !body.trim()) return
    try {
      await onSubmit(body.trim())
      if (initial === undefined) setBody('')
    } catch {
      // 错误交给写入状态显示，保留用户输入供重试。
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor={fieldId} className="block text-sm font-medium">
        {isReply
          ? t('reply_to', { author: replyTo })
          : t(initial === undefined ? 'body' : 'edit_body')}
      </label>
      <TextArea
        ref={fieldRef}
        id={fieldId}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        required
        maxLength={1000}
        rows={3}
        disabled={busy}
        className="w-full text-base"
      />
      <div className="flex flex-wrap gap-2">
        <StyledButton
          type="submit"
          className="min-h-10 text-neutral-950 disabled:text-base-content/70 dark:disabled:text-base-content/70"
          disabled={busy || !body.trim()}
          data-cursor-intent="positive"
        >
          {t(isReply ? 'send_reply' : initial === undefined ? 'send' : 'save')}
        </StyledButton>
        {onCancel && (
          <StyledButton
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onCancel}
          >
            {t('cancel')}
          </StyledButton>
        )}
      </div>
    </form>
  )
}
