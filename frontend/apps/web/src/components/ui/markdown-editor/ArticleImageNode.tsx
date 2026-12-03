import type { TextMatchTransformer } from '@lexical/markdown'
import type {
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { $applyNodeReplacement, DecoratorNode } from 'lexical'
import type { ReactNode } from 'react'

import {
  articleImageMarkdown,
  articleImagePathPattern,
  readArticleImageUrl,
} from '~/lib/article-images'

type SerializedImage = Spread<
  { src: string; alt: string },
  SerializedLexicalNode
>

/** Store local image references in Lexical so rich text and Markdown can round-trip. */
export class ArticleImageNode extends DecoratorNode<ReactNode> {
  constructor(
    readonly src: string,
    readonly alt: string,
    key?: NodeKey,
  ) {
    super(key)
  }

  static getType() {
    return 'article-image'
  }

  static clone(node: ArticleImageNode) {
    return new ArticleImageNode(node.src, node.alt, node.__key)
  }

  static importJSON(value: SerializedImage) {
    return $createArticleImage(value.src, value.alt)
  }

  exportJSON(): SerializedImage {
    return { ...super.exportJSON(), src: this.src, alt: this.alt }
  }

  createDOM() {
    return document.createElement('span')
  }

  updateDOM() {
    return false
  }

  decorate() {
    const src = readArticleImageUrl(this.src)
    if (!src) return this.alt
    // The browser needs its own session cookie to display unpublished uploads.
    return (
      <img
        src={src}
        alt={this.alt}
        className="my-3 max-h-80 max-w-full rounded-lg object-contain"
      />
    )
  }
}

export function $createArticleImage(src: string, alt: string) {
  return $applyNodeReplacement(new ArticleImageNode(src, alt))
}

// Place before Lexical's link transformer, whose syntax resembles image Markdown.
const markdownPattern = String.raw`!\[((?:\\.|[^\]\\])*)\]\((${articleImagePathPattern})\)`
export const articleImageTransformer: TextMatchTransformer = {
  type: 'text-match',
  dependencies: [ArticleImageNode],
  importRegExp: new RegExp(markdownPattern),
  regExp: new RegExp(`${markdownPattern}$`),
  trigger: ')',
  export(node: LexicalNode) {
    return node instanceof ArticleImageNode && readArticleImageUrl(node.src)
      ? articleImageMarkdown(node.src, node.alt)
      : null
  },
  replace(text, match) {
    const alt = match[1].replaceAll(/\\([\\[\]])/g, '$1')
    text.replace($createArticleImage(match[2], alt))
  },
}
