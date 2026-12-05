import { Card } from '@/components/ui';

/** Plain-language rules. These mirror the tier thresholds in packages/core/src/tiers.ts. */
export function HowItWorks() {
  return (
    <Card>
      <details>
        <summary className="min-h-11 cursor-pointer text-lg font-medium">How it works</summary>
        <div className="mt-3 flex flex-col gap-2 text-sm text-muted">
          <p>Every purchase and transfer is scored before it moves.</p>
          <ul className="list-disc pl-5">
            <li>Below 0.35, the action can run silently within your limits.</li>
            <li>From 0.35 to 0.79, it asks for your tap in Approvals.</li>
            <li>0.80 and above, it is blocked.</li>
            <li>
              If the risk service is slow or down, anything above your silent limit asks for your tap.
            </li>
          </ul>
          <p>
            The model advises. Your limits and the rules above decide. The model&apos;s reasons about
            your habits describe the history it was trained on, which may not match yours.
          </p>
        </div>
      </details>
    </Card>
  );
}
