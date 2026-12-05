import { setView } from '@/app/view-actions';

import type { AppView } from './nav';

const OPTIONS: { value: AppView; label: string }[] = [
  { value: 'agent', label: 'Agent' },
  { value: 'human', label: 'Human' },
];

/** Segmented switch between the agent view and the human-only view. A plain form: works without JavaScript. */
export function ViewToggle({ view }: { view: AppView }) {
  return (
    <form action={setView} className="mb-4">
      <p className="mb-1 px-1 font-mono text-xs tracking-wider text-dim uppercase">View</p>
      <div role="group" aria-label="Console view" className="flex rounded-control bg-panel2 p-1">
        {OPTIONS.map((o) => {
          const active = o.value === view;
          return (
            <button
              key={o.value}
              type="submit"
              name="view"
              value={o.value}
              aria-pressed={active}
              className={`min-h-11 flex-1 rounded-control px-3 text-sm font-medium transition ${
                active ? 'bg-text text-panel' : 'text-muted hover:text-text'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </form>
  );
}
