// The trigger ID has to survive a change in the surrounding render tree.
import { renderToString } from 'react-dom/server'
import { expect, it } from 'vitest'

import { LanguageSelector } from './LanguageSelector'

it('uses the supplied trigger ID in different server render positions', () => {
  const selector = (
    <LanguageSelector
      triggerId="footer-language-trigger"
      languages={[
        { code: 'zh', label: '简体中文' },
        { code: 'en', label: 'English' },
      ]}
      currentLanguage="zh"
      onLanguageChange={() => {}}
    />
  )

  expect(renderToString(selector)).toContain('id="footer-language-trigger"')
  expect(
    renderToString(
      <footer>
        <span>RSS</span>
        {selector}
      </footer>,
    ),
  ).toContain('id="footer-language-trigger"')
})
