'use client'

import './MarkdownEditor.css'

import { CodeNode } from '@lexical/code'
import { AutoLinkNode, LinkNode } from '@lexical/link'
import { ListItemNode, ListNode } from '@lexical/list'
import type { Transformer } from '@lexical/markdown'
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  TRANSFORMERS,
} from '@lexical/markdown'
import { LexicalComposer } from '@lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { ContentEditable } from '@lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin'
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin'
import { ListPlugin } from '@lexical/react/LexicalListPlugin'
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin'
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import type { EditorState, LexicalEditor } from 'lexical'
import { $getRoot, COMMAND_PRIORITY_HIGH, KEY_ENTER_COMMAND } from 'lexical'
import type { MutableRefObject, ReactNode } from 'react'
import { useEffect, useMemo, useRef } from 'react'

import { clsxm } from '~/lib/helper'

import { ArticleImageNode, articleImageTransformer } from './ArticleImageNode'

type MarkdownEditorProps = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  onSubmit?: () => void
  autoFocus?: boolean
  scrollIntoView?: boolean
  className?: string
  contentClassName?: string
  actions?: ReactNode
  onEditorReady?: (editor: LexicalEditor | null) => void
  ariaLabel?: string
  readOnly?: boolean
  supportImages?: boolean
}

const markdownSyncTag = 'external-markdown'

const editorNodes = [
  HeadingNode,
  QuoteNode,
  ListNode,
  ListItemNode,
  LinkNode,
  AutoLinkNode,
  CodeNode,
]
const imageTransformers = [articleImageTransformer, ...TRANSFORMERS]

export const MarkdownEditor = ({
  value,
  onChange,
  placeholder,
  onSubmit,
  autoFocus,
  scrollIntoView,
  className,
  contentClassName,
  actions,
  onEditorReady,
  ariaLabel = 'Markdown editor',
  readOnly = false,
  supportImages = false,
}: MarkdownEditorProps) => {
  const initialValueRef = useRef(value)
  const lastMarkdownRef = useRef(value)
  // Studio opts into image nodes. Comment editors keep their existing Markdown subset.
  const transformers = supportImages ? imageTransformers : TRANSFORMERS

  const initialConfig = useMemo(
    () => ({
      namespace: 'markdown-editor',
      nodes: supportImages ? [...editorNodes, ArticleImageNode] : editorNodes,
      onError(error: Error) {
        throw error
      },
      editorState: () => {
        if (!initialValueRef.current) return
        $convertFromMarkdownString(
          initialValueRef.current,
          transformers,
          undefined,
          true,
        )
      },
    }),
    [supportImages, transformers],
  )

  return (
    <LexicalComposer initialConfig={initialConfig}>
      <div className={clsxm('markdown-editor', className)}>
        <RichTextPlugin
          ErrorBoundary={LexicalErrorBoundary}
          contentEditable={
            <ContentEditable
              spellCheck
              aria-label={ariaLabel}
              className={clsxm('markdown-editor__content', contentClassName)}
            />
          }
          placeholder={
            placeholder ? (
              <span className="markdown-editor__placeholder">
                {placeholder}
              </span>
            ) : null
          }
        />

        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin />
        <MarkdownShortcutPlugin transformers={transformers} />
        <OnChangePlugin
          onChange={(editorState: EditorState, _editor, tags) => {
            if (tags.has(markdownSyncTag)) return
            editorState.read(() => {
              const markdown = $convertToMarkdownString(
                transformers,
                undefined,
                true,
              )
              if (markdown === lastMarkdownRef.current) return
              lastMarkdownRef.current = markdown
              onChange(markdown)
            })
          }}
        />
        <EditorRefPlugin onEditorReady={onEditorReady} readOnly={readOnly} />
        <MarkdownSyncPlugin
          lastMarkdownRef={lastMarkdownRef}
          value={value}
          transformers={transformers}
        />
        {!!onSubmit && <SubmitShortcutPlugin onSubmit={onSubmit} />}
        {!!autoFocus && (
          <AutoFocusPlugin
            autoFocus={autoFocus}
            scrollIntoView={scrollIntoView}
          />
        )}

        {actions}
      </div>
    </LexicalComposer>
  )
}

const EditorRefPlugin = ({
  onEditorReady,
  readOnly,
}: {
  onEditorReady?: (editor: LexicalEditor | null) => void
  readOnly: boolean
}) => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => editor.setEditable(!readOnly), [editor, readOnly])
  useEffect(() => {
    onEditorReady?.(editor)
    return () => {
      onEditorReady?.(null)
    }
  }, [editor, onEditorReady])
  return null
}

const SubmitShortcutPlugin = ({ onSubmit }: { onSubmit: () => void }) => {
  const [editor] = useLexicalComposerContext()
  useEffect(
    () =>
      editor.registerCommand<KeyboardEvent>(
        KEY_ENTER_COMMAND,
        (event) => {
          if (!(event.metaKey || event.ctrlKey)) return false
          event.preventDefault()
          onSubmit()
          return true
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor, onSubmit],
  )
  return null
}

const MarkdownSyncPlugin = ({
  value,
  lastMarkdownRef,
  transformers,
}: {
  value: string
  lastMarkdownRef: MutableRefObject<string>
  transformers: Transformer[]
}) => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    if (value === lastMarkdownRef.current) return
    lastMarkdownRef.current = value
    // Importing a prop (for example a switch from source mode) is not a user edit.
    editor.update(
      () => {
        const root = $getRoot()
        root.clear()
        if (!value) return
        $convertFromMarkdownString(value, transformers, undefined, true)
      },
      { tag: markdownSyncTag, discrete: true },
    )
  }, [editor, lastMarkdownRef, transformers, value])
  return null
}

const AutoFocusPlugin = ({
  autoFocus,
  scrollIntoView,
}: {
  autoFocus: boolean
  scrollIntoView?: boolean
}) => {
  const [editor] = useLexicalComposerContext()
  useEffect(() => {
    if (!autoFocus) return
    editor.focus()
    if (scrollIntoView) {
      const rootElement = editor.getRootElement()
      rootElement?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [editor, autoFocus, scrollIntoView])
  return null
}
