'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { ArchiveFilterBar } from '~/components/modules/post/ArchiveFilterBar'
import { StyledButton } from '~/components/ui/button'
import { FormMenuSelect } from '~/components/ui/select/FormMenuSelect'
import { Link } from '~/i18n/navigation'

import { STUDIO_PATH } from './paths'
import { type StudioFilters, studioKinds, studioStates } from './studio-list'

const studioSelectClassName = 'flex-1 sm:min-w-36 sm:flex-none'

/** 工作台和文章共用筛选菜单。提交表单时省略页码，自然回到第一页。 */
export function StudioFiltersForm({
  filters,
  formAction,
  count,
  action,
}: {
  filters: StudioFilters
  formAction: string
  count?: number
  action?: ReactNode
}) {
  const t = useTranslations('studio')
  return (
    <ArchiveFilterBar
      action={formAction}
      footer={
        <div className="flex min-h-5 w-full flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {count !== undefined && (
            <p className="text-base-content/65">{t('count', { count })}</p>
          )}
          {(filters.type || filters.status) && (
            <Link href={STUDIO_PATH} className="shiro-link--underline">
              {t('reset')}
            </Link>
          )}
          {action}
        </div>
      }
    >
      <FormMenuSelect
        label={t('type')}
        name="type"
        value={filters.type ?? ''}
        className={studioSelectClassName}
        options={[
          { value: '', label: t('allTypes') },
          ...studioKinds.map((kind) => ({
            value: kind,
            label: t(`kinds.${kind}`),
          })),
        ]}
      />
      <FormMenuSelect
        label={t('status')}
        name="status"
        value={filters.status ?? ''}
        className={studioSelectClassName}
        options={[
          { value: '', label: t('allStatuses') },
          ...studioStates.map((state) => ({
            value: state,
            label: t(`states.${state}`),
          })),
        ]}
      />
      <StyledButton
        type="submit"
        className="min-h-10 focus-visible:ring-2 focus-visible:ring-accent"
      >
        <i className="i-mingcute-filter-line size-4" aria-hidden="true" />
        {t('filter')}
      </StyledButton>
    </ArchiveFilterBar>
  )
}
