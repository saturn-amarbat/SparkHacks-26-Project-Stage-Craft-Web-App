import { cn } from '@/lib/utils';

interface StageCraftLogoProps {
  size?: 'sm' | 'md';
  className?: string;
}

export function StageCraftLogo({
  size = 'md',
  className,
}: StageCraftLogoProps) {
  const isSmall = size === 'sm';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-[3px] border-x-[2px] border-[#0F172A]',
        isSmall ? 'h-4 w-4' : 'h-[20px] w-[20px]',
        className,
      )}
    >
      <span
        className={cn(
          'rotate-45 rounded-[1px] bg-[#7C3AED] transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100',
          isSmall ? 'h-[4.5px] w-[4.5px]' : 'h-[6px] w-[6px]',
        )}
      />
    </span>
  );
}
