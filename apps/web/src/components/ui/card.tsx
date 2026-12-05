import type { HTMLAttributes } from 'react';

/** Panel card with the 18px radius. `glow` adds the cyan edge used for the balance hero. */
export function Card({
  glow = false,
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement> & { glow?: boolean }) {
  return (
    <div
      className={`rounded-card border border-line bg-panel p-5 ${glow ? 'shadow-[0_0_40px_-12px_var(--color-cyan)]' : ''} ${className}`}
      {...props}
    />
  );
}
