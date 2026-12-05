'use client';

import { useCallback, useState } from 'react';

import { ApprovalCard, type ApprovalView } from '@/components/approval-card';
import { Card } from '@/components/ui';
import { useRealtimeApprovals } from '@/lib/use-realtime-approvals';

/** Holds the list. New approvals arrive over Realtime; decided or expired ones leave the list. */
export function ApprovalsList({ initial }: { initial: ApprovalView[] }) {
  const [items, setItems] = useState(initial);

  const onInsert = useCallback((row: ApprovalView) => {
    setItems((prev) => (prev.some((p) => p.id === row.id) ? prev : [...prev, row]));
  }, []);
  const onUpdate = useCallback((row: { id: string; status: string }) => {
    if (row.status !== 'pending') setItems((prev) => prev.filter((p) => p.id !== row.id));
  }, []);
  useRealtimeApprovals(onInsert, onUpdate);

  if (items.length === 0) {
    return (
      <Card>Nothing waiting for you. Approvals appear here when an agent needs a decision.</Card>
    );
  }
  return (
    <ul className="flex flex-col gap-4" aria-label="Pending approvals" aria-live="polite">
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
