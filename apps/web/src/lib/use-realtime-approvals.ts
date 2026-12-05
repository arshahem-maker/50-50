'use client';

import { useEffect } from 'react';

import type { ApprovalView } from '@/components/approval-card';

import { browserSupabase } from './session';

/**
 * Subscribes to new approvals for the signed-in user (RLS filters the stream to their own rows).
 * New pending approvals are added to the list; decided ones are removed. Cleans up on unmount.
 */
export function useRealtimeApprovals(
  onInsert: (row: ApprovalView) => void,
  onUpdate: (row: { id: string; status: string }) => void,
) {
  useEffect(() => {
    const supabase = browserSupabase();
    const channel = supabase
      .channel('approvals-feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'approvals' },
        (payload) => {
          const row = payload.new as ApprovalView & { status: string };
          if (row.status === 'pending') onInsert(row);
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'approvals' },
        (payload) => {
          const row = payload.new as { id: string; status: string };
          onUpdate(row);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onInsert, onUpdate]);
}
