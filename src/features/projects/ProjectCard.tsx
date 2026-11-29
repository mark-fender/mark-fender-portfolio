import ExternalLink from '@/components/ExternalLink';
import SurfaceCard from '@/components/SurfaceCard';
import TagList from '@/components/TagList';
import type { Project } from '@/content/projects';
import { ui } from '@/content/ui';
import type { Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const SummaryText = ({
  summary,
  link,
  locale,
}: {
  summary: string;
  link: Project['link'];
  locale: Locale;
}) => {
  const at = link ? summary.indexOf(link.label) : -1;
  if (!link || at < 0) return summary;
  return (
    <>
      {summary.slice(0, at)}
      <ExternalLink
        href={link.href}
        locale={locale}
        newTab={ui[locale].newTab}
        className='font-medium text-primary underline decoration-1 underline-offset-4 hover:decoration-2'>
        {link.label}
      </ExternalLink>
      {summary.slice(at + link.label.length)}
    </>
  );
};

type Props = { project: Project; locale: Locale };

const ProjectCard = ({ project, locale }: Props) => {
  const copy = ui[locale].projects;
  const label = [project.domain[locale], project.client, project.featured && copy.current];
  return (
    <SurfaceCard interactive className='flex rounded-2xl shadow-card'>
      <div className='flex min-w-0 flex-1 flex-col gap-3.5 p-5 min-[920px]:flex-row min-[920px]:gap-12 min-[920px]:p-8 min-[920px]:*:flex-1 min-[920px]:*:last:flex-2'>
        <div className='flex flex-col gap-3.5'>
          <span
            className={cn(
              'font-mono text-caption',
              project.featured ? 'text-primary' : 'text-muted-foreground',
            )}>
            {label.filter(Boolean).join(', ')}
          </span>
          <h3 className='text-feature'>{project.title}</h3>
        </div>
        <div className='flex flex-1 flex-col gap-3.5'>
          <p
            id={`project-${project.slug}`}
            className='max-w-measure text-body/[1.65] text-muted-foreground'>
            <SummaryText summary={project.summary[locale]} link={project.link} locale={locale} />
          </p>
          <TagList tags={project.tags} className='mt-auto' />
        </div>
      </div>
    </SurfaceCard>
  );
};

export default ProjectCard;
