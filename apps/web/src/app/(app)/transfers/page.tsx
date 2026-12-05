import { TransferForm } from './transfer-form';

/** Send money to a handle. Shows the exact request before sending, and supports a dry run. */
export default function TransfersPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">Transfers</h1>
      <TransferForm />
    </div>
  );
}
