'use client';

import { useActionState } from 'react';

import { startDemo, type DemoState } from '@/app/demo-actions';

const INITIAL: DemoState = { error: null };

/** "Try the live demo": a real form posting to a server action, so it works before hydration too. */
export function DemoButton({
  label = 'Try the live demo',
  className = '',
  inverse = false,
}: {
  label?: string;
  className?: string;
  /** Light button for dark (Deep Olive) sections. */
  inverse?: boolean;
}) {
  const [state, action, pending] = useActionState(startDemo, INITIAL);
  return (
    <form action={action} className="flex flex-col gap-2">
      <button
        type="submit"
        disabled={pending}
        className={`inline-flex min-h-11 items-center justify-center rounded-control px-5 font-medium transition hover:brightness-125 ${inverse ? 'bg-limestone text-olive hover:brightness-105' : 'bg-cyan text-bg'} disabled:opacity-60 ${className}`}
      >
        {pending ? 'Opening the demo…' : label}
      </button>
      {state.error !== null && (
        <p role="alert" className={`text-sm ${inverse ? 'text-[#f0b49a]' : 'text-coral'}`}>
          {state.error}
        </p>
      )}
    </form>
  );
}
