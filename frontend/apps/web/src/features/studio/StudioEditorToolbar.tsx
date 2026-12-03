'use client'

import {
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
} from '@lexical/list'
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  type LexicalEditor,
} from 'lexical'
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'

const formats = [
  { value: 'bold', icon: 'i-mingcute-bold-line' },
  { value: 'italic', icon: 'i-mingcute-italic-line' },
  { value: 'code', icon: 'i-mingcute-code-line' },
] as const

const lists = [
  {
    label: 'bulletList',
    icon: 'i-mingcute-list-check-line',
    command: INSERT_UNORDERED_LIST_COMMAND,
  },
  {
    label: 'numberedList',
    icon: 'i-mingcute-list-ordered-line',
    command: INSERT_ORDERED_LIST_COMMAND,
  },
] as const

const buttonClass =
  'inline-flex size-9 items-center justify-center rounded-md text-base-content/75 hover:bg-base-content/5 focus-visible:ring-2 focus-visible:ring-accent aria-pressed:bg-accent/10 aria-pressed:text-base-content disabled:opacity-50'

/** Shiro icons dispatch Lexical commands while the current text selection stays in place. */
export function StudioEditorToolbar({
  editor,
  disabled,
}: {
  editor: LexicalEditor | null
  disabled: boolean
}) {
  const t = useTranslations('studio.editor')
  const [formatsMask, setFormatsMask] = useState(0)

  useEffect(
    () =>
      editor?.registerUpdateListener(({ editorState }) => {
        const mask = editorState.read(() => {
          const selection = $getSelection()
          if (!$isRangeSelection(selection)) return 0
          return formats.reduce(
            (value, item, index) =>
              selection.hasFormat(item.value) ? value | (1 << index) : value,
            0,
          )
        })
        setFormatsMask(mask)
      }),
    [editor],
  )

  return (
    <div
      role="group"
      aria-label={t('formatting')}
      className="flex flex-wrap items-center gap-1"
    >
      {formats.map(({ value, icon }, index) => (
        <button
          key={value}
          type="button"
          aria-label={t(value)}
          title={t(value)}
          aria-pressed={Boolean(formatsMask & (1 << index))}
          disabled={!editor || disabled}
          className={buttonClass}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.dispatchCommand(FORMAT_TEXT_COMMAND, value)}
        >
          <i className={`${icon} size-4`} aria-hidden="true" />
        </button>
      ))}
      {lists.map(({ label, icon, command }) => (
        <button
          key={label}
          type="button"
          aria-label={t(label)}
          title={t(label)}
          disabled={!editor || disabled}
          className={buttonClass}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            // eslint-disable-next-line unicorn/no-useless-undefined -- Lexical requires a payload argument for void commands.
            editor?.dispatchCommand(command, undefined)
          }}
        >
          <i className={`${icon} size-4`} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
