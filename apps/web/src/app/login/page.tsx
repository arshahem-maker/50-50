import { Button, Card } from '@/components/ui';

/** Dark, centred, minimal. Magic link and password sign-in are wired in Phase 7 with the auth actions. */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <h1 className="text-xl font-medium">Sign in</h1>
        <form className="mt-6 flex flex-col gap-4" action="#">
          <label className="flex flex-col gap-1 text-sm text-muted">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              className="min-h-11 rounded-control border border-line bg-panel2 px-3 text-text"
            />
          </label>
          <Button type="submit">Send magic link</Button>
        </form>
      </Card>
    </main>
  );
}
