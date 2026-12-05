import { createServerSupabase } from '@/lib/supabase-server';
import { Card, Pill } from '@/components/ui';
import { AgentsManager } from './agents-manager';

/** Agents: list, create (key shown once), revoke, last seen. */
export default async function AgentsPage() {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from('agents')
    .select('id, name, status, last_seen_at')
    .order('created_at', { ascending: false });
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Agents</h1>
      <AgentsManager initial={(data ?? []) as AgentRow[]} />
      {(data ?? []).length === 0 && <Card>No agents yet. Create one to get an API key.</Card>}
      <p className="sr-only">
        Status: <Pill>active</Pill>
      </p>
    </div>
  );
}

export interface AgentRow {
  id: string;
  name: string;
  status: 'active' | 'revoked';
  last_seen_at: string | null;
}
