import React from 'react';
import { CalendarDays, ExternalLink, FileText, Pin, ZoomIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAnnouncementFileUrl } from '@/hooks/useAnnouncements';
import { CATEGORY_LABELS, type Announcement } from '@/lib/announcements';
import { cn, formatDateDisplay } from '@/lib/utils';

/** Materiais do comunicado: PDF e link sempre à mão. */
export const AnnouncementMaterials: React.FC<{ item: Announcement; compact?: boolean }> = ({ item, compact }) => {
  const attachment = useAnnouncementFileUrl(item.attachment_path);
  if (!item.attachment_path && !item.link_url) return null;
  return (
    <div className={cn('flex min-w-0 flex-wrap', compact ? 'gap-1.5' : 'gap-2')}>
      {item.attachment_path && (
        <Button asChild variant="outline" size="sm" className={compact ? 'h-7 px-2 text-xs' : undefined} disabled={!attachment.data}>
          <a href={attachment.data ?? undefined} target="_blank" rel="noopener noreferrer">
            <FileText className={compact ? 'mr-1.5 h-3.5 w-3.5' : 'mr-2 h-4 w-4'} /> {attachment.isError ? 'Anexo indisponível' : 'Abrir PDF'}
          </a>
        </Button>
      )}
      {item.link_url && (
        <Button asChild variant="outline" size="sm" className={compact ? 'h-7 px-2 text-xs' : undefined}>
          <a href={item.link_url} target="_blank" rel="noopener noreferrer">
            <ExternalLink className={compact ? 'mr-1.5 h-3.5 w-3.5' : 'mr-2 h-4 w-4'} /> Abrir link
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
  const [expanded, setExpanded] = React.useState(false);
  const [canExpand, setCanExpand] = React.useState(false);
  const descriptionRef = React.useRef<HTMLParagraphElement>(null);

  React.useLayoutEffect(() => {
    if (expanded) return;
    const paragraph = descriptionRef.current;
    if (!paragraph) return;
    const measure = () => setCanExpand(paragraph.scrollHeight > paragraph.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [expanded, item.description]);

  const collapsible = canExpand;
  return (
    <article
      aria-label={item.title}
      className={cn(
        'flex max-w-full flex-col overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm sm:flex-row',
        featured && 'border-primary/40',
      )}
    >
      <AnnouncementImage
        path={item.image_path}
        title={item.title}
        onZoom={onZoom}
        className="w-full min-w-0 max-h-[150px] sm:w-[20%] sm:shrink-0 sm:self-center"
        imgClassName="max-h-[150px]"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.pinned && <Badge className="h-5 gap-1 px-2 py-0 text-[11px] leading-4"><Pin className="h-2.5 w-2.5" /> Destaque</Badge>}
          <Badge variant="secondary" className="h-5 px-2 py-0 text-[11px] leading-4">{CATEGORY_LABELS[item.category]}</Badge>
        </div>
        <h3 className="break-words text-lg font-bold leading-tight">{item.title}</h3>
        {item.description && (
          <div className="min-w-0">
            <p
              ref={descriptionRef}
              className={cn(
                'whitespace-pre-line break-words text-sm leading-5',
                !expanded && 'line-clamp-3',
              )}
            >
              {item.description}
            </p>
            {collapsible && (
              <Button variant="link" size="sm" className="h-auto px-0 pt-0.5 text-xs" onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Mostrar menos' : 'Ler mais'}
              </Button>
            )}
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 border-t pt-1.5">
          <p className="inline-flex items-center gap-1 text-xs font-medium">
            <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" />
            Vigência: {formatDateDisplay(item.starts_on)} a {formatDateDisplay(item.ends_on)}
          </p>
          <AnnouncementMaterials item={item} compact />
        </div>
      </div>
    </article>
  );
};
