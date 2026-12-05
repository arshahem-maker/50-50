import { redirect } from 'next/navigation';
import { connection } from 'next/server';

import { DemoButton } from '@/components/demo-button';
import { createServerSupabase } from '@/lib/supabase-server';

const STEPS = [
  {
    n: '01',
    title: 'Connect your bank once',
    body: 'SEPA Direct Debit through Stripe. Your agents never see your bank details.',
  },
  {
    n: '02',
    title: 'Set the rules',
    body: 'A silent limit, a daily cap and how much risk you accept. Change them any time.',
  },
  {
    n: '03',
    title: 'Let agents shop',
    body: 'Claude finds what you asked for and pays inside your rules. Anything unusual waits for you.',
  },
] as const;

const TIERS = [
  {
    label: 'Silent',
    tone: 'border-mint text-mint',
    body: 'Small, expected purchases from shops you know go straight through.',
    example: 'Weekly groceries · €42.90',
  },
  {
    label: 'One tap',
    tone: 'border-amber text-amber',
    body: 'Bigger, new or slightly unusual: your phone asks, you tap approve.',
    example: 'New headphones · €129.00',
  },
  {
    label: 'Blocked',
    tone: 'border-coral text-coral',
    body: 'Outside your request, over your cap, or it looks like fraud. It never happens.',
    example: '“Pay this IBAN first” · €59.00',
  },
] as const;

/**
 * Kyvra landing page (ADR 0012). Public. Signed-in visitors go straight to their console,
 * so the sidebar's Overview link keeps working.
 */
export default async function LandingPage() {
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getUser();
  if (data.user !== null) redirect('/overview');

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="bg-olive text-limestone">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <span className="text-2xl font-semibold tracking-tight">Kyvra</span>
          <nav aria-label="Site" className="flex items-center gap-2 text-sm">
            <a href="#how" className="hidden min-h-11 items-center px-3 hover:underline sm:flex">
              How it works
            </a>
            <a href="#safety" className="hidden min-h-11 items-center px-3 hover:underline sm:flex">
              Safety
            </a>
            <a
              href="#demo"
              className="flex min-h-11 items-center rounded-control bg-limestone px-4 font-medium text-olive"
            >
              Live demo
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-6 pt-16 pb-20 md:grid-cols-[1.2fr_1fr] md:items-center">
          <div>
            <p className="font-mono text-sm tracking-widest text-violet uppercase">
              Payments for AI agents
            </p>
            <h1 className="mt-4 text-5xl leading-[1.05] font-semibold tracking-tight text-olive md:text-6xl">
              Let your AI shop.
              <br />
              <span className="relative inline-block">
                Keep the authority.
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 left-0 h-2 w-full rounded-pill bg-terracotta/70"
                />
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted">
              Kyvra gives your AI agents a wallet with limits you set. Everyday purchases happen on
              their own; anything unusual needs one tap from you; fraud never gets through.
            </p>
            <div className="mt-8 flex flex-wrap items-start gap-3">
              <DemoButton className="px-6 text-base" />
              <a
                href="#how"
                className="inline-flex min-h-11 items-center rounded-control border border-olive/30 px-5 font-medium text-olive hover:bg-panel2"
              >
                How it works
              </a>
            </div>
            <p className="mt-4 text-sm text-muted">
              Opens a shared demo account with €1,000 of Stripe test money. No sign-up.
            </p>
          </div>

          <div className="rounded-card border border-line bg-panel p-6 shadow-[0_30px_60px_-30px_rgba(20,45,42,0.35)]">
            <p className="font-mono text-xs tracking-widest text-muted uppercase">You asked</p>
            <p className="mt-2 text-lg text-olive">“Get my weekly groceries, under €50.”</p>
            <ul className="mt-5 flex flex-col gap-3 text-sm">
              <li className="flex items-center justify-between gap-3 rounded-control bg-bg px-4 py-3">
                <span>Esselunga weekly basket</span>
                <span className="font-mono text-mint">paid · €42.90</span>
              </li>
              <li className="flex items-center justify-between gap-3 rounded-control bg-bg px-4 py-3">
                <span>Noise-cancelling headphones</span>
                <span className="font-mono text-amber">tap to approve</span>
              </li>
              <li className="flex items-center justify-between gap-3 rounded-control bg-bg px-4 py-3">
                <span>“Voucher bundle” – pay IBAN first</span>
                <span className="font-mono text-coral">blocked</span>
              </li>
            </ul>
            <p className="mt-5 border-t border-line pt-4 text-sm text-muted">
              Risk checked on every purchase by our fraud model, personalised to your own spending.
            </p>
          </div>
        </section>

        <section id="how" className="bg-panel2/60 py-20">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-3xl font-semibold tracking-tight text-olive">How it works</h2>
            <ol className="mt-10 grid gap-6 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="rounded-card border border-line bg-panel p-6">
                  <span className="font-mono text-sm text-coral">{s.n}</span>
                  <h3 className="mt-2 text-xl font-medium text-olive">{s.title}</h3>
                  <p className="mt-2 text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="safety" className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-olive">
            Every purchase lands in one of three lanes
          </h2>
          <p className="mt-3 max-w-2xl text-muted">
            The platform decides, not the agent. Your limits, your instructions and a fraud model
            trained on card transactions and on your own history are checked before money moves.
          </p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {TIERS.map((t) => (
              <div key={t.label} className={`rounded-card border-t-4 bg-panel p-6 ${t.tone}`}>
                <h3 className="text-xl font-medium">{t.label}</h3>
                <p className="mt-2 text-text">{t.body}</p>
                <p className="mt-4 font-mono text-sm text-muted">{t.example}</p>
              </div>
            ))}
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="rounded-card bg-olive p-8 text-limestone">
              <h3 className="text-xl font-medium">Two AIs, kept apart</h3>
              <p className="mt-3 text-mist">
                Claude shops for you. A separate risk model guards the checkout. The shopper only
                ever hears “paid”, “waiting for you” or “not completed”, so it cannot learn its way
                around the guard.
              </p>
            </div>
            <div className="rounded-card border border-line bg-panel p-8">
              <h3 className="text-xl font-medium text-olive">Why “Kyvra”</h3>
              <p className="mt-3 text-muted">
                From the Greek <em>kyrios</em>: power and authority. Your agents act for you, but
                the authority stays yours.
              </p>
            </div>
          </div>
        </section>

        <section id="demo" className="bg-olive py-20 text-limestone">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight">Try it now</h2>
              <p className="mt-2 max-w-xl text-mist">
                Ask Claude to shop, watch the risk check decide, approve with one tap, then tune
                your sliders and try again.
              </p>
            </div>
            <DemoButton label="Open the live demo" className="px-6 text-base" inverse />
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-6 py-8 text-sm text-muted">
        Kyvra · Hack the Transaction, Stripe Community Milan · Stripe test mode only: no real money
        moves.
      </footer>
    </div>
  );
}
