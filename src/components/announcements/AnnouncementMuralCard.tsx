import React from 'react';
import { CalendarDays, ExternalLink, FileText, Pin, ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAnnouncementFileUrl } from '@/hooks/useAnnouncements';
import { CATEGORY_LABELS, type Announcement } from '@/lib/announcements';
import { cn, formatDateDisplay } from '@/lib/utils';

const LONG_DESCRIPTION = 900;

/** Materiais do comunicado: PDF e link sempre à mão. */
export const AnnouncementMaterials: React.FC<{ item: Announcement; compact?: boolean }> = ({ item, compact }) => {
  const attachment = useAnnouncementFileUrl(item.attachment_path);
  if (!item.attachment_path && !item.link_url) return null;
  return (
    <div className={cn('flex min-w-0 flex-wrap', compact ? 'gap-1.5' : 'gap-2')}>
      {item.attachment_path && (
        <Button asChild variant="outline" size="sm" className={compact ? 'h-8 px-3 text-xs' : undefined} disabled={!attachment.data}>
          <a href={attachment.data ?? undefined} target="_blank" rel="noopener noreferrer">
            <FileText className="mr-2 h-4 w-4" /> {attachment.isError ? 'Anexo indisponível' : 'Abrir PDF'}
          </a>
        </Button>
      )}
      {item.link_url && (
        <Button asChild variant="outline" size="sm" className={compact ? 'h-8 px-3 text-xs' : undefined}>
          <a href={item.link_url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="mr-2 h-4 w-4" /> Abrir link
          </a>
        </Button>
      )}
    </div>
  );
};

/** Imagem inteira (sem corte) que amplia ao clicar. */
export const AnnouncementImage: React.FC<{
  path: string | null; title: string; className?: string; imgClassName?: string;
  onZoom: (image: { url: string; title: string }) => void;
}> = ({ path, title, className, imgClassName, onZoom }) => {
  const { data: url, isLoading } = useAnnouncementFileUrl(path);
  if (!path) return null;
  if (!url) return isLoading ? <div className={cn('min-h-40 animate-pulse bg-muted', className)} aria-hidden /> : null;
  return (
    <button
      type="button"
      onClick={() => onZoom({ url, title })}
      aria-label={`Ampliar imagem: ${title}`}
      className={cn('group relative flex items-center justify-center bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', className)}
    >
      <img src={url} alt={title} loading="lazy" className={cn('h-auto w-full object-contain', imgClassName)} />
      <span className="pointer-events-none absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-xs font-medium text-foreground shadow-sm">
        <ZoomIn className="h-3.5 w-3.5" /> Ampliar
      </span>
    </button>
  );
};

export const AnnouncementMuralCard: React.FC<{
  item: Announcement; featured?: boolean; onZoom: (image: { url: string; title: string }) => void;
}> = ({ item, featured, onZoom }) => {
  const long = item.description.length > LONG_DESCRIPTION;
  const [expanded, setExpanded] = React.useState(false);
  const [canExpand, setCanExpand] = React.useState(false);
  const descriptionRef = React.useRef<HTMLParagraphElement>(null);

  React.useLayoutEffect(() => {
    if (!featured || expanded) return;
    const paragraph = descriptionRef.current;
    if (!paragraph) return;
    const measure = () => setCanExpand(paragraph.scrollHeight > paragraph.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [expanded, featured, item.description]);

  const collapsible = featured ? canExpand : long;
  return (
    <article
      aria-label={item.title}
      className={cn(
        'flex max-w-full flex-col overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm',
        featured && 'border-primary/40 lg:flex-row',
      )}
    >
      <AnnouncementImage
        path={item.image_path}
        title={item.title}
        onZoom={onZoom}
        className={cn('w-full min-w-0', featured && 'max-h-[200px] lg:w-[30%] lg:shrink-0 lg:self-start')}
        imgClassName={featured ? 'max-h-[200px]' : 'max-h-[26rem]'}
      />
      <div className={cn('flex min-w-0 flex-1 flex-col', featured ? 'gap-2 p-3 sm:p-4' : 'gap-3 p-4 sm:p-6')}>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.pinned && <Badge className="gap-1"><Pin className="h-3 w-3" /> Destaque</Badge>}
          <Badge variant="secondary">{CATEGORY_LABELS[item.category]}</Badge>
        </div>
        <h3 className={cn('break-words font-bold leading-tight', featured ? 'text-[21px]' : 'text-xl sm:text-2xl')}>{item.title}</h3>
        {item.description && (
          <div className="min-w-0">
            <p
              ref={descriptionRef}
              className={cn(
                'whitespace-pre-line break-words text-sm',
                featured ? 'leading-5' : 'leading-relaxed sm:text-base',
                !expanded && (featured ? 'line-clamp-4' : long && 'line-clamp-[12]'),
              )}
            >
              {item.description}
            </p>
            {collapsible && (
              <Button variant="link" size="sm" className={cn('h-auto px-0 pt-1', featured && 'text-xs')} onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Mostrar menos' : featured ? 'Ler mais' : 'Ler descrição completa'}
              </Button>
            )}
          </div>
        )}
        <div className={cn('mt-auto flex flex-wrap items-center justify-between border-t', featured ? 'gap-2 pt-2' : 'gap-3 pt-3')}>
          <p className={cn('inline-flex items-center gap-1.5 font-medium', featured ? 'text-xs sm:text-sm' : 'text-sm')}>
            <CalendarDays className="h-4 w-4 shrink-0 text-primary" />
            Vigência: {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)}
          </p>
          <AnnouncementMaterials item={item} compact={featured} />
        </div>
      </div>
    </article>
  );
};
