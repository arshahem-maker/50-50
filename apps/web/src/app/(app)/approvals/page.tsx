import { createServerSupabase } from '@/lib/supabase-server';
import { Card } from '@/components/ui';
import { ApprovalsList } from './approvals-list';

/** Pending one-tap approvals for the signed-in user. Live updates use Realtime in the list component. */
export default async function ApprovalsPage() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from('approvals')
    .select('id, action, reason_codes, risk_score, expires_at')
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Approvals</h1>
      {error !== null ? (
        <Card>Could not load approvals.</Card>
      ) : (
        <ApprovalsList initial={(data ?? []) as never} />
      )}
    </div>
  );
}
