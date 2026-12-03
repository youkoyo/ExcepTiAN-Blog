'use client'

import type { FC } from 'react'

import { AuthorLink } from '~/components/modules/author/AuthorLink'
import { PublicationCover } from '~/components/modules/post/PublicationCover'
import { Link } from '~/i18n/navigation'
import { clsxm } from '~/lib/helper'
import { routeBuilder, Routes } from '~/lib/route-builder'

import { ProjectIcon } from './ProjectIcon'

export type Project = {
  id: string
  avatar?: string
  name: string
  description?: string
  coverUrl?: string
  inlineImageUrl?: string
  author?: string
  authorId?: string
}

/** Preview media sits under the original project identity inside the existing grid. */
export const ProjectList: FC<{ projects: Project[] }> = (props) => (
  <section key="list" className="text-center">
    <div className="grid min-w-0 grid-cols-2 gap-12 lg:grid-cols-3 xl:grid-cols-4">
      {props.projects.map((project) => {
        const thumbnail = project.coverUrl || project.inlineImageUrl
        return (
          <article
            key={project.id}
            className="group relative flex min-w-0 flex-col gap-3 rounded-xl"
          >
            <div className="flex min-w-0 flex-col items-center gap-4 md:grid md:grid-cols-[60px_minmax(0,1fr)]">
              <ProjectIcon
                className="size-16 transition-transform duration-200 group-hover:shadow-out-sm motion-safe:group-hover:-translate-y-2 md:size-auto"
                avatar={project.avatar}
                name={project.name}
              />
              <div className="flex min-w-0 flex-col gap-2">
                <h2 className="m-0 text-center text-base font-medium text-balance wrap-anywhere md:text-left">
                  <Link
                    href={routeBuilder(Routes.Project, { id: project.id })}
                    className="after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent focus-visible:after:ring-offset-4"
                  >
                    {project.name}
                  </Link>
                </h2>
                <p className="line-clamp-5 text-center text-sm text-balance wrap-anywhere md:line-clamp-4 md:text-left lg:line-clamp-2">
                  {project.description}
                </p>
                {project.author && (
                  <div className="flex justify-center text-xs text-base-content/70 md:justify-start">
                    {/* Keep the author link above the project's card-wide hit area. */}
                    <span
                      className={project.authorId ? 'relative z-10' : undefined}
                    >
                      <AuthorLink id={project.authorId} name={project.author} />
                    </span>
                  </div>
                )}
              </div>
            </div>
            {thumbnail && (
              <PublicationCover
                src={thumbnail}
                className={clsxm(
                  'mt-auto w-full',
                  !project.coverUrl && 'object-contain',
                )}
              />
            )}
          </article>
        )
      })}
    </div>
  </section>
)
