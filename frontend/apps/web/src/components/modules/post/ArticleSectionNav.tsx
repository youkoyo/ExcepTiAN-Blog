import { Link } from '~/i18n/navigation'

import styles from './ArticleSectionNav.module.css'

/** Each section is a URL. The shared pill moves when navigation commits. */
export function ArticleSectionNav({
  label,
  sections,
  active,
}: {
  label: string
  sections: readonly [
    { label: string; href: string },
    { label: string; href: string },
  ]
  active: 0 | 1
}) {
  return (
    <nav aria-label={label} className={styles.nav} data-active={active}>
      <span className={styles.indicator} aria-hidden="true" />
      {sections.map(({ href, label: title }, index) => (
        <Link
          key={title}
          href={href}
          aria-current={index === active ? 'page' : undefined}
          className={styles.link}
        >
          {title}
        </Link>
      ))}
    </nav>
  )
}
