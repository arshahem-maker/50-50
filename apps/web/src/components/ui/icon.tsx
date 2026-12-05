/** Inline stroke icons (no emoji, per the design). Names map to the sidebar and actions. */
const paths: Record<string, string> = {
  overview: 'M3 12l9-8 9 8M5 10v10h14V10',
  transfers: 'M7 7h13M7 7l3-3M7 7l3 3M17 17H4M17 17l-3-3M17 17l-3 3',
  market: 'M4 7h16l-2 12H6L4 7zM9 7a3 3 0 016 0',
  ledger: 'M5 4h14v16H5zM8 9h8M8 13h8M8 17h5',
  agents: 'M12 3l7 4v6c0 4-3 7-7 8-4-1-7-4-7-8V7l7-4z',
  approvals: 'M5 12l4 4 10-10',
  risk: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h12M20 18h0M15 4v4M9 10v4M18 16v4',
  account: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2',
  fraud: 'M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7l7-4zM8.5 12h2l1.5-3 2 6 1.5-3h1',
};

export function Icon({
  name,
  className = 'h-5 w-5',
}: {
  name: keyof typeof paths;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
