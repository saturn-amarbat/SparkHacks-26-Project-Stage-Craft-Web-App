import Link from 'next/link';
import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface ProductCardProps {
  product: {
    id: string;
    name: string;
    description: string;
    category: string;
    rental_price_per_day: number;
    purchase_price?: number | null;
    image_url: string;
    available: boolean | null;
  };
}

export function ProductCard({ product }: ProductCardProps) {
  const isCostume = product.category === 'Costume';

  return (
    <Link href={`/marketplace/${product.id}`} className="group block h-full">
      <article className="sc-card-lift relative h-full flex flex-col bg-card rounded-2xl overflow-hidden border border-border hover:shadow-md hover:border-foreground/25">
        {/* Image Container */}
        <div className="relative aspect-[4/3] overflow-hidden bg-muted border-b border-border/60">
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            className={cn(
              'object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]',
              isCostume ? 'object-top' : 'object-center',
            )}
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
          />

          {!product.available && (
            <div className="absolute top-3 right-3 z-10">
              <Badge className="bg-foreground text-background border-0">
                Unavailable
              </Badge>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="p-5 flex flex-col flex-1">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Badge
              variant="secondary"
              className="text-xs font-medium text-foreground"
            >
              {product.category}
            </Badge>
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                product.available
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                  : 'bg-secondary text-muted-foreground border-border',
              )}
            >
              {product.available ? 'Available' : 'Reserved'}
            </span>
          </div>

          <div className="mb-4 flex-1">
            <h3 className="font-semibold text-base tracking-tight leading-snug mb-1.5 text-foreground group-hover:text-violet-700 transition-colors">
              {product.name}
            </h3>
            <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
              {product.description}
            </p>
          </div>

          <div className="flex items-baseline justify-between pt-3.5 border-t border-border">
            <p className="text-lg font-bold tracking-tight text-foreground tabular-nums">
              ${product.rental_price_per_day}
              <span className="text-xs font-normal text-muted-foreground ml-1">
                / day
              </span>
            </p>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">
              View{' '}
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-150 group-hover:translate-x-0.5"
              >
                →
              </span>
            </span>
          </div>
        </div>
      </article>
    </Link>
  );
}
