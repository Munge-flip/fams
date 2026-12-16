import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PROGRAM_STEP,
  PROGRAM_STEP_PRICE,
  RESIDENT_STEP,
  RESIDENT_STEP_PRICE,
  STANDARD_BASE_PROGRAMS,
  STANDARD_BASE_RESIDENTS,
  TRIAL_MAX_PROGRAMS,
  TRIAL_MAX_RESIDENTS,
  calculateStandardPrice,
  formatPeso,
} from '../utils/subscription';

function Stepper({ label, value, unit, minValue, step, stepPrice, stepLabel, onDecrease, onIncrease }) {
  return (
    <div className="rounded-xl border border-gray-700 bg-gray-900 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <dt className="text-sm font-semibold text-white">{label}</dt>
        <dd className="text-sm font-bold text-white">{value} {unit}</dd>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-600 bg-white text-lg font-bold text-black transition hover:border-white disabled:cursor-not-allowed disabled:opacity-40"
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={onDecrease}
          disabled={value <= minValue}
        >
          −
        </button>
        <span className="text-xs text-gray-300">+{formatPeso(stepPrice)}/mo per +{step} {stepLabel}</span>
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-600 bg-white text-lg font-bold text-black transition hover:border-white"
          type="button"
          aria-label={`Increase ${label}`}
          onClick={onIncrease}
        >
          +
        </button>
      </div>
    </div>
  );
}

export default function Pricing() {
  const [maxResidents, setMaxResidents] = useState(STANDARD_BASE_RESIDENTS);
  const [maxPrograms, setMaxPrograms] = useState(STANDARD_BASE_PROGRAMS);

  const monthlyTotal = useMemo(
    () => calculateStandardPrice({ maxResidents, maxPrograms }),
    [maxResidents, maxPrograms],
  );

  return (
    <main className="min-h-screen bg-white text-black">
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link className="text-sm font-bold tracking-[0.2em] text-black" to="/">FAMS</Link>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Public navigation">
            <Link className="inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold text-gray-700 hover:text-black" to="/login">Sign in</Link>
            <Link className="inline-flex min-h-10 items-center rounded-lg border border-black px-3 text-sm font-semibold text-black" to="/register">Resident sign-up</Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <Link className="inline-flex min-h-10 items-center text-sm font-semibold text-gray-700 hover:text-black" to="/">← Back to Home</Link>
        <div className="mt-6 max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-gray-500">Pricing</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-black sm:text-4xl">Plans for your barangay portal.</h1>
          <p className="mt-3 text-sm leading-6 text-gray-600">Start with a 7-day free trial, then choose Barangay Standard and adjust capacity as needed.</p>
        </div>

        <div className="mt-8 grid gap-5 lg:grid-cols-2">
          <article className="flex flex-col rounded-2xl border border-gray-200 bg-white p-6 text-black shadow-sm sm:p-8" aria-labelledby="trial-plan-heading">
            <h2 className="text-xl font-bold" id="trial-plan-heading">7-Day Free Trial</h2>
            <div className="mt-6 flex items-end gap-2">
              <span className="text-4xl font-bold tracking-tight sm:text-5xl">₱0</span>
              <span className="pb-1 text-sm font-medium text-gray-600">/ 7 days</span>
            </div>
            <dl className="mt-6 flex-1 space-y-3">
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Plan Price</dt>
                <dd className="mt-1 text-sm font-bold text-black">₱0 / 7 days</dd>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Resident User Limit</dt>
                <dd className="mt-1 text-sm font-bold text-black">Up to {TRIAL_MAX_RESIDENTS} resident users</dd>
              </div>
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Active Aid Programs</dt>
                <dd className="mt-1 text-sm font-bold text-black">Up to {TRIAL_MAX_PROGRAMS} active aid programs</dd>
              </div>
            </dl>
            <Link
              className="mt-8 inline-flex min-h-12 items-center justify-center rounded-lg bg-black px-5 text-sm font-semibold text-white transition hover:bg-gray-800"
              to="/register-barangay?plan=trial"
            >
              Start 7-day free trial
            </Link>
          </article>

          <article className="flex flex-col rounded-2xl border border-black bg-black p-6 text-white shadow-sm sm:p-8" aria-labelledby="standard-plan-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold" id="standard-plan-heading">Barangay Standard</h2>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-black">Starts at ₱299 / month</span>
            </div>
            <div className="mt-6 flex items-end gap-2">
              <span className="text-4xl font-bold tracking-tight sm:text-5xl">{formatPeso(monthlyTotal)}</span>
              <span className="pb-1 text-sm font-medium text-gray-300">/ month</span>
            </div>
            <dl className="mt-6 flex-1 space-y-3">
              <div className="rounded-xl border border-gray-700 bg-gray-900 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-400">Plan Price</dt>
                <dd className="mt-1 text-sm font-bold text-white">{formatPeso(monthlyTotal)} / month</dd>
              </div>
              <Stepper
                label="Resident User Limit"
                value={maxResidents}
                unit="resident users"
                minValue={STANDARD_BASE_RESIDENTS}
                step={RESIDENT_STEP}
                stepPrice={RESIDENT_STEP_PRICE}
                stepLabel="users"
                onDecrease={() => setMaxResidents((current) => Math.max(STANDARD_BASE_RESIDENTS, current - RESIDENT_STEP))}
                onIncrease={() => setMaxResidents((current) => current + RESIDENT_STEP)}
              />
              <Stepper
                label="Active Aid Programs"
                value={maxPrograms}
                unit="active aid programs"
                minValue={STANDARD_BASE_PROGRAMS}
                step={PROGRAM_STEP}
                stepPrice={PROGRAM_STEP_PRICE}
                stepLabel="program"
                onDecrease={() => setMaxPrograms((current) => Math.max(STANDARD_BASE_PROGRAMS, current - PROGRAM_STEP))}
                onIncrease={() => setMaxPrograms((current) => current + PROGRAM_STEP)}
              />
            </dl>
            <p className="mt-5 rounded-xl border border-gray-700 bg-gray-900 p-4 text-sm font-semibold text-white" aria-live="polite">
              Monthly total: {formatPeso(monthlyTotal)}
            </p>
            <Link
              className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-white px-5 text-sm font-semibold text-black transition hover:bg-gray-200"
              to={`/register-barangay?plan=standard&residents=${maxResidents}&programs=${maxPrograms}`}
            >
              Choose Barangay Standard
            </Link>
          </article>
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
