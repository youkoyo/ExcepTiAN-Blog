'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import { UserArrowLeftIcon } from '~/components/icons/user-arrow-left'
import { AuthorAvatar } from '~/components/modules/author/AuthorAvatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { popoverSurfaceClassName } from '~/components/ui/popover-surface'
import { signOut } from '~/features/account/browser-auth'
import {
  LOGIN_PATH,
  RECOMMENDATIONS_PATH,
  REPLY_INBOX_PATH,
  SETTINGS_PATH,
} from '~/features/account/paths'
import {
  sessionQuery,
  updateCachedSession,
} from '~/features/account/session-query'
import { profileQuery } from '~/features/account/settings-api'
import { replyInboxQuery } from '~/features/comments/reply-inbox-api'
import { LIBRARY_PATH } from '~/features/library/paths'
import { STUDIO_PATH } from '~/features/studio/paths'
import { useBeforeUnload } from '~/hooks/common/use-before-unload'
import { Link, useRouter } from '~/i18n/navigation'
import { clsxm } from '~/lib/helper'

import { HeaderActionButton } from './HeaderActionButton'

const accountMenuItemClassName =
  'min-h-[44px] gap-2 rounded-lg px-2 focus:bg-accent/10'

/** 在 Shiro 页头用 Django 的同一份浏览器会话显示登录与退出。 */
export function HeaderAccount() {
  const t = useTranslations('account')
  const common = useTranslations('common')
  const library = useTranslations('library')
  const recommendations = useTranslations('recommendations')
  const studio = useTranslations('studio')
  const replies = useTranslations('common.reply_inbox')
  const router = useRouter()
  const session = useQuery(sessionQuery)
  const avatar = useQuery({
    // 和个人设置订阅同一条账号缓存，保存或移除后，页头立即收到结果。
    ...profileQuery(session.data?.email ?? ''),
    enabled: Boolean(session.data),
    select: (profile) => profile.avatar?.url,
  })
  const client = useQueryClient()
  const inbox = useQuery({
    ...replyInboxQuery(session.data?.email ?? ''),
    enabled: Boolean(session.data),
    select: (data) => data.unread,
    refetchInterval: 60_000,
  })
  const unread = inbox.data ?? 0
  const logout = useMutation({
    mutationFn: signOut,
    onSuccess: () => updateCachedSession(client, null),
    onError: () => session.refetch(),
  })

  if (session.isPending) return null
  if (!session.data) {
    return (
      <Link
        href={LOGIN_PATH}
        className="flex size-12 items-center justify-center rounded-full bg-base-100 ring-1 ring-zinc-900/5 dark:ring-white/10"
        aria-label={t('login.title')}
      >
        <UserArrowLeftIcon className="size-4" aria-hidden="true" />
      </Link>
    )
  }

  const { email, canAccessAdmin } = session.data

  return (
    // 账号菜单是页头浮层，页面在菜单打开时仍可滚动。
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <HeaderActionButton
          aria-label={
            unread
              ? `${t('menu.label')} · ${replies('unread_count', { count: unread })}`
              : t('menu.label')
          }
          className="relative size-12"
        >
          <AuthorAvatar
            name={email}
            src={avatar.data}
            className="absolute inset-0 size-full border-0 bg-transparent text-base"
          />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-0 right-0 size-2.5 rounded-full bg-accent ring-2 ring-base-100"
            />
          )}
        </HeaderActionButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        sideOffset={8}
        align="end"
        collisionPadding={12}
        className={clsxm(
          popoverSurfaceClassName,
          'w-[220px] max-w-[calc(100vw-24px)] bg-white/95 p-1.5 drop-shadow-none dark:bg-neutral-900/95',
          // 小菜单即时开合，保留菜单项自身的聚焦反馈。
          'data-[state=closed]:animate-none data-[state=open]:animate-none',
        )}
      >
        <DropdownMenuLabel className="flex min-w-0 items-start gap-2.5 px-2 py-2 font-normal">
          <AuthorAvatar
            name={email}
            src={avatar.data}
            className="size-11 border-0 bg-zinc-100 text-sm font-semibold dark:bg-zinc-800"
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs text-base-content/65">
              {common('auth_account')}
            </span>
            <bdi dir="auto" className="text-sm leading-5 wrap-anywhere">
              {email}
            </bdi>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="mx-2 my-1 bg-border" />
        <DropdownMenuItem
          className={accountMenuItemClassName}
          onSelect={() =>
            useBeforeUnload.ensureSafeNavigation(() =>
              router.push(REPLY_INBOX_PATH),
            )
          }
        >
          <i
            className="i-mingcute-notification-line size-4"
            aria-hidden="true"
          />
          {replies('title')}
          {unread > 0 && (
            <span
              aria-label={replies('unread_count', { count: unread })}
              className="ml-auto rounded-full bg-accent/10 px-2 text-xs tabular-nums"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={accountMenuItemClassName}
          onSelect={() =>
            useBeforeUnload.ensureSafeNavigation(() => router.push(STUDIO_PATH))
          }
        >
          <i className="i-mingcute-quill-pen-line size-4" aria-hidden="true" />
          {studio('title')}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={accountMenuItemClassName}
          onSelect={() =>
            useBeforeUnload.ensureSafeNavigation(() =>
              router.push(RECOMMENDATIONS_PATH),
            )
          }
        >
          <i className="i-mingcute-star-line size-4" aria-hidden="true" />
          {recommendations('title')}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={accountMenuItemClassName}
          onSelect={() =>
            useBeforeUnload.ensureSafeNavigation(() =>
              router.push(LIBRARY_PATH),
            )
          }
        >
          <i className="i-mingcute-bookmark-line size-4" aria-hidden="true" />
          {library('title')}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={accountMenuItemClassName}
          onSelect={() =>
            useBeforeUnload.ensureSafeNavigation(() =>
              router.push(SETTINGS_PATH),
            )
          }
        >
          <i className="i-mingcute-settings-3-line size-4" aria-hidden="true" />
          {t('settings.title')}
        </DropdownMenuItem>
        {canAccessAdmin && (
          <DropdownMenuItem asChild className={accountMenuItemClassName}>
            {/* Django 渲染后台页面，使用浏览器的同源链接直接导航。 */}
            <a href="/admin/">
              <i
                className="i-mingcute-safety-certificate-line size-4 shrink-0"
                aria-hidden="true"
              />
              {t('menu.admin')}
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          className={accountMenuItemClassName}
          disabled={logout.isPending}
          onSelect={(event) => {
            // 退出失败时保留菜单和重试入口，成功后会话更新会移除菜单。
            event.preventDefault()
            useBeforeUnload.ensureSafeNavigation(() => logout.mutate())
          }}
        >
          <i className="i-mingcute-exit-line size-4" aria-hidden="true" />
          {t(logout.isPending ? 'menu.signingOut' : 'menu.signOut')}
        </DropdownMenuItem>
        {logout.isError && (
          <p role="alert" className="px-2 py-1 text-sm text-error">
            {t('menu.signOutFailed')}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
