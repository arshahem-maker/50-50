'use client';

import { useState } from 'react';

import { ApprovalCard, type ApprovalView } from '@/components/approval-card';
import { Card } from '@/components/ui';

/** Holds the list; cards remove themselves once decided. Realtime inserts are merged in by the realtime hook (Phase 7). */
export function ApprovalsList({ initial }: { initial: ApprovalView[] }) {
  const [items, setItems] = useState(initial);
  if (items.length === 0) {
    return (
      <Card>Nothing waiting for you. Approvals appear here when an agent needs a decision.</Card>
    );
  }
  return (
    <ul className="flex flex-col gap-4" aria-label="Pending approvals">
      {items.map((a) => (
        <li key={a.id}>
          <ApprovalCard
            approval={a}
            onDone={(id) => setItems((prev) => prev.filter((p) => p.id !== id))}
          />
        </li>
      ))}
    </ul>
  );
}
