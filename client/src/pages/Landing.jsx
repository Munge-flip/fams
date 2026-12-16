import { Link } from 'react-router-dom';

const capabilities = [
  {
    title: 'Program discovery',
    description: 'Barangay residents find barangay and emergency cash and food assistance programs in one centralized portal.',
  },
  {
    title: 'Digital applications',
    description: 'Three-step application wizard with document uploads, Certificate of Indigency and valid ID verification, and real-time status tracking.',
  },
  {
    title: 'Barangay administration',
    description: 'Barangay administrators manage programs, review applications, verify residents, and generate reports from one dashboard.',
  },
];

const plans = [
  {
    name: '7-Day Free Trial',
    price: '₱0',
    cadence: '/ 7 days',
    description: 'Try the full barangay portal with every core feature enabled.',
    features: [
      'Up to 15 resident users',
      'Up to 2 active aid programs',
      'Full admin dashboard access',
      'Application review and tracking',
      'No card required',
    ],
    cta: 'Start free trial',
    to: '/register-barangay?plan=trial',
    emphasis: false,
  },
  {
    name: 'Barangay Standard',
    price: '₱299',
    cadence: '/ month',
    description: 'Keep your barangay portal running after the trial ends.',
    features: [
      'Up to 50 resident users',
      'Up to 3 active aid programs',
      'Additional capacity at ₱50 per step',
      'GCash, Maya, or Bank Transfer billing',
      'Monthly renewal, cancel anytime',
    ],
    cta: 'Choose Barangay Standard',
    to: '/pricing',
    emphasis: true,
  },
];

export default function Landing() {
  return (
    <main className="min-h-screen bg-white text-black">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link className="text-sm font-bold tracking-[0.2em] text-black" to="/">FAMS</Link>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Public navigation">
            <Link className="hidden min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-gray-700 hover:text-black sm:inline-flex" to="/pricing">Pricing</Link>
            <Link className="hidden min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-gray-700 hover:text-black sm:inline-flex" to="/login">Sign in</Link>
            <Link className="inline-flex min-h-10 items-center rounded-lg border border-black px-3 text-sm font-semibold text-black" to="/register">Resident sign-up</Link>
            <Link className="hidden min-h-10 items-center rounded-lg bg-black px-3 text-sm font-semibold text-white sm:inline-flex" to="/register-barangay">Register barangay</Link>
          </nav>
        </div>
      </header>

      <section className="border-b border-gray-200 bg-gray-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 sm:py-20 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-gray-500">Financial Assistance Management System</p>
            <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight text-black sm:text-5xl lg:text-6xl">
              One portal for every barangay financial-aid program.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-gray-600 sm:text-lg">
              FAMS helps barangays, barangay administrators, and residents replace paper forms and scattered announcements with centralized discovery, digital applications, and real-time aid tracking.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link className="inline-flex min-h-12 items-center justify-center rounded-lg bg-black px-5 text-sm font-semibold text-white transition hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2" to="/register-barangay">
                Register your barangay
              </Link>
              <Link className="inline-flex min-h-12 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2" to="/login">
                Sign in
              </Link>
              <Link className="inline-flex min-h-12 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2" to="/register">
                Resident sign-up
              </Link>
            </div>
            <p className="mt-4 text-sm text-gray-500">Start with a 7-day free trial. Barangay Standard starts at ₱299 per month.</p>
          </div>

          <aside className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" aria-label="FAMS workflow summary">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gray-500">How it works</p>
            <ol className="mt-5 space-y-4">
              {[
                'Barangay registers and activates a trial or Standard plan.',
                'Administrators publish aid programs and review applications.',
                'Residents apply, upload their Certificate of Indigency and valid ID, and track status.',
              ].map((step, index) => (
                <li className="flex gap-3" key={step}>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black text-xs font-bold text-white">{index + 1}</span>
                  <p className="pt-0.5 text-sm leading-6 text-gray-700">{step}</p>
                </li>
              ))}
            </ol>
            <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <p className="text-sm font-semibold text-black">Designed for Surigao City barangays</p>
              <p className="mt-1 text-xs leading-5 text-gray-600">Tenant-isolated barangay records, Philippine peso assistance amounts, and cloud-based web access for barangay offices and residents.</p>
            </div>
          </aside>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-gray-500">Capabilities</p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-black sm:text-4xl">Everything a barangay aid office needs.</h2>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
          {capabilities.map((capability) => (
            <article className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm" key={capability.title}>
              <h3 className="text-base font-bold text-black">{capability.title}</h3>
              <p className="mt-2 text-sm leading-6 text-gray-600">{capability.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-gray-200 bg-gray-50" id="pricing">
        <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-gray-500">Pricing</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-black sm:text-4xl">Simple pricing for barangay portals.</h2>
            <p className="mt-3 text-sm leading-6 text-gray-600">Start free for 7 days, then continue with Barangay Standard from ₱299 per month.</p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            {plans.map((plan) => (
              <article
                className={`flex flex-col rounded-2xl border p-6 shadow-sm sm:p-8 ${plan.emphasis ? 'border-black bg-black text-white' : 'border-gray-200 bg-white text-black'}`}
                key={plan.name}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xl font-bold">{plan.name}</h3>
                  {plan.emphasis && <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-black">Most popular</span>}
                </div>
                <p className={`mt-3 text-sm leading-6 ${plan.emphasis ? 'text-gray-300' : 'text-gray-600'}`}>{plan.description}</p>
                <div className="mt-6 flex items-end gap-2">
                  <span className="text-4xl font-bold tracking-tight sm:text-5xl">{plan.price}</span>
                  <span className={`pb-1 text-sm font-medium ${plan.emphasis ? 'text-gray-300' : 'text-gray-600'}`}>{plan.cadence}</span>
                </div>
                <ul className="mt-6 flex-1 space-y-3">
                  {plan.features.map((feature) => (
                    <li className="flex gap-2 text-sm" key={feature}>
                      <span aria-hidden="true">✓</span>
                      <span className={plan.emphasis ? 'text-gray-200' : 'text-gray-700'}>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  className={`mt-8 inline-flex min-h-12 items-center justify-center rounded-lg px-5 text-sm font-semibold transition ${plan.emphasis ? 'bg-white text-black hover:bg-gray-200' : 'bg-black text-white hover:bg-gray-800'}`}
                  to={plan.to}
                >
                  {plan.cta}
                </Link>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link className="inline-flex min-h-11 items-center justify-center rounded-lg border border-black px-4 text-sm font-semibold text-black transition hover:bg-white" to="/pricing">
              Compare plans and adjust limits
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-4 rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
            <span>Resident looking for assistance?</span>
            <Link className="font-semibold text-black underline underline-offset-4" to="/register">Create a resident account</Link>
            <span className="hidden text-gray-300 sm:inline">|</span>
            <Link className="font-semibold text-black underline underline-offset-4" to="/login">Sign in to FAMS</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>FAMS — Financial Assistance Management System</p>
          <p>Surigao del Norte State University capstone project</p>
        </div>
      </footer>
    </main>
  );
}
