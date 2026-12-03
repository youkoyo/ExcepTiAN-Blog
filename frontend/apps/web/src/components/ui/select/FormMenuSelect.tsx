'use client'

import { useId, useState } from 'react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu'
import { popoverSurfaceClassName } from '~/components/ui/popover-surface'
import { clsxm } from '~/lib/helper'

type MenuSelectProps = {
  label: string
  value: string
  options: ReadonlyArray<{ value: string; label: string }>
  className?: string
  onChange?: (value: string) => void
}
type FormMenuSelectProps = MenuSelectProps & { name: string }

/** 切换到新的 URL 筛选值时，同步重置控件里尚未提交的选择。 */
export function FormMenuSelect(props: FormMenuSelectProps) {
  return <FormMenuSelectControl key={props.value} {...props} />
}

function FormMenuSelectControl({
  name,
  value,
  onChange,
  ...menu
}: FormMenuSelectProps) {
  const [selected, setSelected] = useState(value)
  return (
    <>
      {/* 公开归档筛选还是走普通 GET 表单，只有提交时应用菜单选中的条件。 */}
      <input type="hidden" name={name} value={selected} />
      <MenuSelect
        {...menu}
        value={selected}
        onChange={(choice) => {
          setSelected(choice)
          onChange?.(choice)
        }}
      />
    </>
  )
}

/** Share the same Shiro menu when an explicit server response owns the selection. */
export function MenuSelect({
  label,
  value,
  options,
  className,
  onChange,
  disabled,
  hideLabel,
}: MenuSelectProps & { disabled?: boolean; hideLabel?: boolean }) {
  const labelId = useId()
  const valueId = useId()
  const selectedLabel = options.find((option) => option.value === value)?.label

  return (
    <div
      className={clsxm('grid min-w-26 max-w-full gap-1.5 text-sm', className)}
    >
      <span id={labelId} className={hideLabel ? 'sr-only' : undefined}>
        {label}
      </span>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-labelledby={`${labelId} ${valueId}`}
            className="group flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-base-100 px-2.5 text-left transition-colors hover:bg-zinc-100/70 focus-visible:ring-2 focus-visible:ring-accent/50 data-[state=open]:border-accent/50 dark:hover:bg-zinc-800/60"
          >
            <span id={valueId} className="truncate">
              {selectedLabel ?? value}
            </span>
            <i
              className="i-mingcute-down-line size-3.5 shrink-0 text-base-content/55 group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-labelledby={labelId}
          className={clsxm(
            popoverSurfaceClassName,
            'max-h-[var(--radix-dropdown-menu-content-available-height)] w-max min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[min(20rem,var(--radix-dropdown-menu-content-available-width))] overflow-y-auto overscroll-contain bg-white/95 p-1.5 drop-shadow-none dark:bg-neutral-900/95',
            'data-[state=closed]:animate-none data-[state=open]:animate-none',
          )}
        >
          <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
            {options.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                textValue={option.label}
                className="flex min-h-10 cursor-default items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 outline-hidden data-[highlighted]:bg-zinc-100 data-[state=checked]:font-medium dark:data-[highlighted]:bg-zinc-800"
              >
                <span className="min-w-0 wrap-anywhere">{option.label}</span>
                <span
                  className="flex size-4 shrink-0 items-center justify-center"
                  aria-hidden="true"
                >
                  <DropdownMenuItemIndicator>
                    <i className="i-mingcute-check-line block size-4 text-accent" />
                  </DropdownMenuItemIndicator>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
