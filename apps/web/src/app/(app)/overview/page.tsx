import { Card, Meter, Stat } from '@/components/ui';

/** Overview placeholder. Live balance and activity arrive in Phase 7 with the data layer. */
export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Overview</h1>
      <div className="grid gap-4 md:grid-cols-3">
        <Card glow className="md:col-span-2">
          <p className="text-sm text-muted">Available balance</p>
          <p className="mt-2 font-mono text-4xl">€0.00</p>
        </Card>
        <Stat label="Daily spend" value="€0.00" hint="Cap €250.00" />
        <Card className="md:col-span-3">
          <Meter label="Daily cap used" value={0} max={25000} />
        </Card>
      </div>
    </div>
  );
}
