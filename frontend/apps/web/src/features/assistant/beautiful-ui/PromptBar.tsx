import type { FormEventHandler, ReactNode } from 'react'

import styles from '../AgentConversation.module.css'

/** Beautiful UI Prompt Bar (MIT) with text above the compact tools and send action. */
export function PromptBar({
  input,
  tools,
  action,
  onSubmit,
}: {
  input: ReactNode
  tools: ReactNode
  action: ReactNode
  onSubmit: FormEventHandler<HTMLFormElement>
}) {
  return (
    <form className={styles.composerDock} onSubmit={onSubmit}>
      <div className={styles.composerSurface}>
        {input}
        <div className={styles.composerTools}>
          {tools}
          {action}
        </div>
      </div>
    </form>
  )
}
