import { useCallback, useEffect, useMemo, useState } from 'react';
import { checkoutSubscription, getAdminSubscription } from '../../services/subscriptionService';
import {
  PAYMENT_METHODS,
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
  normalizeMaxPrograms,
  normalizeMaxResidents,
} from '../../utils/subscription';

const paymentMethods = PAYMENT_METHODS;
const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (value) => (value ? new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
}).format(new Date(value)) : 'Not set');

const requestError = (error, fallback) => (error.response?.status >= 500 ? fallback : error.response?.data?.message || fallback);

const planLabel = (plan) => (plan === 'standard' ? 'Barangay Standard' : '7-Day Free Trial');

const statusLabel = (subscription) => {
  if (!subscription) return '';
  if (!subscription.isActive) return 'Expired';
  return subscription.subscriptionStatus === 'active' ? 'Active' : 'Trialing';
};

const statusClasses = {
  Active: 'bg-green-100 text-green-800',
  Trialing: 'bg-blue-100 text-blue-800',
  Expired: 'bg-red-100 text-red-800',
};

function LimitStepper({ label, value, unit, minValue, step, stepPrice, stepLabel, onDecrease, onIncrease, disabled }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-black">{label}</p>
        <p className="text-sm font-bold text-black">{value} {unit}</p>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black transition hover:border-black disabled:cursor-not-allowed disabled:opacity-40"
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={onDecrease}
          disabled={disabled || value <= minValue}
        >
          −
        </button>
        <span className="text-xs text-gray-600">+{formatPeso(stepPrice)}/mo per +{step} {stepLabel}</span>
        <button
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black transition hover:border-black disabled:cursor-not-allowed disabled:opacity-40"
          type="button"
          aria-label={`Increase ${label}`}
          onClick={onIncrease}
          disabled={disabled}
        >
          +
        </button>
      </div>
    </div>
  );
}

function UsageMeter({ label, used, limit }) {
  const atLimit = used >= limit;

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
      <p className="text-sm font-semibold text-black">{label}: {used} / {limit}</p>
      <p className={`mt-1 text-xs font-semibold ${atLimit ? 'text-red-700' : 'text-gray-600'}`}>
        {atLimit ? 'Limit reached' : `${Math.max(0, limit - used)} remaining`}
      </p>
    </div>
  );
}

export default function AdminSubscription() {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [maxResidents, setMaxResidents] = useState(STANDARD_BASE_RESIDENTS);
  const [maxPrograms, setMaxPrograms] = useState(STANDARD_BASE_PROGRAMS);
  const [modalOpen, setModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('GCash');
  const [referenceNo, setReferenceNo] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [checkingOut, setCheckingOut] = useState(false);

  const loadSubscription = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError('');
    try {
      const response = await getAdminSubscription();
      const data = response.data;
      setSubscription(data);
      setMaxResidents(
        Math.max(
          STANDARD_BASE_RESIDENTS,
          Number.isInteger(data.maxResidents) ? normalizeMaxResidents(data.maxResidents) : STANDARD_BASE_RESIDENTS,
        ),
      );
      setMaxPrograms(
        Math.max(
          STANDARD_BASE_PROGRAMS,
          Number.isInteger(data.maxPrograms) ? normalizeMaxPrograms(data.maxPrograms) : STANDARD_BASE_PROGRAMS,
        ),
      );
    } catch (requestErrorValue) {
      setError(requestError(requestErrorValue, 'Unable to load subscription details. Please try again.'));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const invoices = useMemo(() => subscription?.invoices || [], [subscription]);

  const daysRemaining = useMemo(() => {
    if (!subscription?.trialEndsAt) return null;
    return Math.max(0, Math.ceil((new Date(subscription.trialEndsAt).getTime() - Date.now()) / DAY_MS));
  }, [subscription]);

  const monthlyTotal = useMemo(
    () => calculateStandardPrice({ maxResidents, maxPrograms }),
    [maxResidents, maxPrograms],
  );

  const openCheckout = () => {
    setPaymentMethod('GCash');
    setReferenceNo('');
    setCheckoutError('');
    setModalOpen(true);
  };

  const closeCheckout = () => {
    if (checkingOut) return;
    setModalOpen(false);
    setCheckoutError('');
  };

  const handleCheckout = async (event) => {
    event.preventDefault();
    setCheckoutError('');

    if (!referenceNo.trim()) {
      setCheckoutError('Enter the payment reference number.');
      return;
    }

    setCheckingOut(true);
    try {
      await checkoutSubscription({
        maxResidents,
        maxPrograms,
        paymentMethod,
        referenceNo: referenceNo.trim(),
      });
      await loadSubscription(false);
      setModalOpen(false);
      setSuccess('Barangay Standard is active. Your subscription has been updated.');
      window.dispatchEvent(new Event('fams:subscription-updated'));
    } catch (requestErrorValue) {
      setCheckoutError(requestError(requestErrorValue, 'Unable to complete checkout. Please try again.'));
    } finally {
      setCheckingOut(false);
    }
  };

  const status = statusLabel(subscription);
  const isStandard = subscription?.plan === 'standard';
  const periodEnd = subscription?.currentPeriodEnd;
  const currentLimits = {
    maxResidents: subscription?.maxResidents ?? (isStandard ? STANDARD_BASE_RESIDENTS : TRIAL_MAX_RESIDENTS),
    maxPrograms: subscription?.maxPrograms ?? (isStandard ? STANDARD_BASE_PROGRAMS : TRIAL_MAX_PROGRAMS),
  };

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-[0.16em] text-gray-500">BILLING</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-black">Subscription &amp; Billing</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">Manage your barangay portal plan, adjust resident and program limits, and review payment history.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="min-h-11 rounded-lg border border-gray-300 bg-white px-4 text-sm font-bold text-gray-800 disabled:cursor-not-allowed disabled:opacity-60" type="button" onClick={() => loadSubscription()} disabled={loading}>Refresh</button>
        </div>
      </section>

      {error && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          <span>{error}</span>
          <button className="min-h-10 rounded-lg border border-red-300 px-3 font-semibold" type="button" onClick={() => loadSubscription()}>Retry</button>
        </div>
      )}

      {success && (
        <p className="mt-6 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">{success}</p>
      )}

      {loading && !subscription && (
        <section className="mt-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm" role="status">
          <p className="text-sm text-gray-600">Loading subscription details…</p>
        </section>
      )}

      {subscription && (
        <section className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]" aria-label="Current subscription">
          <article className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-gray-500">Current plan</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-black">{planLabel(subscription.plan)}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${isStandard ? 'bg-black text-white' : 'bg-gray-200 text-gray-800'}`}>{planLabel(subscription.plan)}</span>
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${statusClasses[status] || statusClasses.Expired}`}>{status}</span>
              </div>
            </div>

            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {subscription.subscriptionStatus === 'active' ? 'Next billing date' : 'Trial ends'}
                </dt>
                <dd className="mt-1 text-base font-semibold text-black">
                  {subscription.subscriptionStatus === 'active' ? formatDate(periodEnd) : formatDate(subscription.trialEndsAt)}
                </dd>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Time remaining</dt>
                <dd className="mt-1 text-base font-semibold text-black">
                  {status === 'Expired' && 'Subscription expired'}
                  {status === 'Active' && `${Math.max(0, Math.ceil((new Date(periodEnd).getTime() - Date.now()) / DAY_MS))} day(s) left`}
                  {status === 'Trialing' && `${daysRemaining ?? 0} day(s) left`}
                </dd>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Monthly price</dt>
                <dd className="mt-1 text-base font-semibold text-black">
                  {isStandard ? `${formatPeso(subscription.monthlyPrice || 0)} / month` : '₱0 during trial'}
                </dd>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Status</dt>
                <dd className="mt-1 text-base font-semibold text-black">{status}</dd>
              </div>
            </dl>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <UsageMeter label="Residents" used={subscription.residentCount ?? 0} limit={currentLimits.maxResidents} />
              <UsageMeter label="Active Programs" used={subscription.activeProgramCount ?? 0} limit={currentLimits.maxPrograms} />
            </div>

            {!subscription.isActive && (
              <p className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                Your 7-day free trial has expired. Subscribe to Barangay Standard (₱299/month) to create programs and update applications.
              </p>
            )}
          </article>

          <aside className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="adjust-plan-heading">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-gray-500">Barangay Standard</p>
            <h2 className="mt-1 text-lg font-bold text-black" id="adjust-plan-heading">Adjust Plan Limits &amp; Billing</h2>
            <p className="mt-2 text-3xl font-bold tracking-tight text-black">{formatPeso(monthlyTotal)}<span className="text-base font-medium text-gray-600"> / month</span></p>
            <p className="mt-2 text-sm leading-6 text-gray-600">Activating or renewing adds 30 days of access and applies the selected limits.</p>

            <div className="mt-4 space-y-3">
              <LimitStepper
                label="Resident User Limit"
                value={maxResidents}
                unit="resident users"
                minValue={STANDARD_BASE_RESIDENTS}
                step={RESIDENT_STEP}
                stepPrice={RESIDENT_STEP_PRICE}
                stepLabel="users"
                onDecrease={() => setMaxResidents((current) => Math.max(STANDARD_BASE_RESIDENTS, current - RESIDENT_STEP))}
                onIncrease={() => setMaxResidents((current) => current + RESIDENT_STEP)}
                disabled={checkingOut}
              />
              <LimitStepper
                label="Active Aid Program Limit"
                value={maxPrograms}
                unit="active aid programs"
                minValue={STANDARD_BASE_PROGRAMS}
                step={PROGRAM_STEP}
                stepPrice={PROGRAM_STEP_PRICE}
                stepLabel="program"
                onDecrease={() => setMaxPrograms((current) => Math.max(STANDARD_BASE_PROGRAMS, current - PROGRAM_STEP))}
                onIncrease={() => setMaxPrograms((current) => current + PROGRAM_STEP)}
                disabled={checkingOut}
              />
            </div>

            <p className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm font-bold text-black" aria-live="polite">
              Monthly total: {formatPeso(monthlyTotal)}
            </p>

            <button className="mt-4 min-h-12 w-full rounded-lg bg-black px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400" type="button" onClick={openCheckout} disabled={checkingOut}>
              Continue to Checkout
            </button>
            <p className="mt-3 text-xs text-gray-500">Simulated checkout for demo: choose GCash, Maya, or Bank Transfer and enter a reference number.</p>
          </aside>
        </section>
      )}

      <section className="mt-8 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm" aria-labelledby="billing-history-heading">
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <h2 className="text-lg font-bold text-black" id="billing-history-heading">Billing History</h2>
          <p className="mt-1 text-sm text-gray-600">All paid subscription invoices, newest first.</p>
        </div>

        {loading && invoices.length === 0 && <p className="p-6 text-sm text-gray-600" role="status">Loading invoices…</p>}
        {!loading && !error && invoices.length === 0 && (
          <p className="p-6 text-sm text-gray-600">No billing history yet. Subscribe to Barangay Standard to generate your first invoice.</p>
        )}
        {invoices.length > 0 && (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 text-left">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-5 py-3 font-semibold sm:px-6" scope="col">Invoice</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Paid on</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Period</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Limits</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Method</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Reference</th>
                  <th className="px-5 py-3 font-semibold" scope="col">Amount</th>
                  <th className="px-5 py-3 font-semibold sm:px-6" scope="col">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-sm">
                {invoices.map((invoice) => (
                  <tr className="bg-white" key={invoice._id || invoice.invoiceNumber}>
                    <td className="whitespace-nowrap px-5 py-4 font-semibold text-black sm:px-6">{invoice.invoiceNumber}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-gray-700">{formatDate(invoice.paidAt)}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-gray-700">{formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-gray-700">{invoice.maxResidents ?? '-'} residents / {invoice.maxPrograms ?? '-'} programs</td>
                    <td className="whitespace-nowrap px-5 py-4 text-gray-700">{invoice.paymentMethod}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-gray-700">{invoice.referenceNo}</td>
                    <td className="whitespace-nowrap px-5 py-4 font-semibold text-black">{formatPeso(invoice.amount)}</td>
                    <td className="px-5 py-4 sm:px-6"><span className="inline-flex rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold capitalize text-green-800">{invoice.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="subscription-modal-heading">
          <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-black" id="subscription-modal-heading">Subscribe / Renew</h2>
                <p className="mt-1 text-sm text-gray-600">Barangay Standard — {formatPeso(monthlyTotal)} for 30 days.</p>
              </div>
              <button className="min-h-9 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-700" type="button" onClick={closeCheckout} disabled={checkingOut}>
                Close
              </button>
            </div>

            <p className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-5 text-gray-700">
              Selected limits: {maxResidents} resident users, {maxPrograms} active aid programs.
            </p>

            <form className="mt-5 space-y-5" onSubmit={handleCheckout} noValidate>
              {checkoutError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{checkoutError}</p>}

              <fieldset>
                <legend className="text-sm font-semibold text-gray-900">Payment method</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {paymentMethods.map((method) => (
                    <button
                      className={`min-h-11 rounded-lg border px-3 text-sm font-semibold transition ${paymentMethod === method ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-gray-800 hover:border-gray-500'}`}
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      disabled={checkingOut}
                      aria-pressed={paymentMethod === method}
                    >
                      {method}
                    </button>
                  ))}
                </div>
              </fieldset>

              <label className="block text-sm font-semibold text-gray-900" htmlFor="subscription-reference-no">
                {paymentMethod} reference number
                <input
                  className="mt-2 block min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
                  id="subscription-reference-no"
                  name="referenceNo"
                  value={referenceNo}
                  onChange={(event) => setReferenceNo(event.target.value)}
                  disabled={checkingOut}
                  placeholder={paymentMethod === 'Bank Transfer' ? 'e.g., BDO-2026-000123' : 'e.g., GCASH-2026-000123'}
                />
              </label>

              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs leading-5 text-gray-600">
                Simulated payment: no real charge is made. Enter any reference number to record the {formatPeso(monthlyTotal)} invoice.
              </div>

              <button className="min-h-12 w-full rounded-lg bg-black px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400" type="submit" disabled={checkingOut}>
                {checkingOut ? 'Processing payment…' : `Pay ${formatPeso(monthlyTotal)} via ${paymentMethod}`}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
