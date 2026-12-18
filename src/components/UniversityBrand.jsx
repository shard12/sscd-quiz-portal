import { cn } from '@/lib/utils';

export function UniversityBrand({ compact = false, dark = false, className }) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <img
        src="/assets/sharnbasva-emblem.jpg"
        alt="Sharnbasva University Official Emblem"
        className={cn(
          'shrink-0 rounded-full border border-gold-500/50 bg-white object-contain p-0.5 shadow-sm',
          compact ? 'h-9 w-9' : 'h-11 w-11'
        )}
      />
      <div className="min-w-0">
        <p
          className={cn(
            'truncate text-xs font-bold uppercase tracking-wider',
            dark ? 'text-gold-100' : 'text-gold-600 dark:text-gold-400'
          )}
        >
          Sharnbasva University
        </p>
        <h1
          className={cn(
            'truncate font-bold leading-tight',
            compact ? 'text-sm' : 'text-base',
            dark ? 'text-white' : 'text-navy-900 dark:text-white'
          )}
        >
          SSCD Quiz Portal
        </h1>
        {!compact && (
          <p className={cn('truncate text-[11px]', dark ? 'text-navy-200' : 'text-slate-500 dark:text-slate-400')}>
            Subject: SSCD • SSCD Quiz Activity
          </p>
        )}
      </div>
    </div>
  );
}
