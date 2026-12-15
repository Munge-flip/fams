import { useCallback, useEffect, useMemo, useState } from 'react';
import { checkoutSubscription, getAdminSubscription } from '../../services/subscriptionService';

const paymentMethods = ['GCash', 'Maya', 'Bank Transfer'];
const DAY_MS = 24 * 60 * 60 * 1000;

const formatDate = (value) => (value ? new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
}).format(new Date(value)) : 'Not set');

const formatPeso = (value) => `₱${Number(value || 0).toLocaleString('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const requestError = (error, fallback) => (error.response?.status >= 500 ? fallback : error.response?.data?.message || fallback);

const planLabel = (plan) => (plan === 'standard' ? 'Barangay Standard' : '14-Day Free Trial');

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

export default function AdminSubscription() {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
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
      setSubscription(response.data);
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
      await checkoutSubscription({ paymentMethod, referenceNo: referenceNo.trim() });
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

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-[0.16em] text-gray-500">BILLING</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-black">Subscription &amp; Billing</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-600">Manage your barangay portal plan, renew Barangay Standard, and review payment history.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="min-h-11 rounded-lg border border-gray-300 bg-white px-4 text-sm font-bold text-gray-800 disabled:cursor-not-allowed disabled:opacity-60" type="button" onClick={() => loadSubscription()} disabled={loading}>Refresh</button>
          <button className="min-h-11 rounded-lg bg-black px-4 text-sm font-bold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400" type="button" onClick={openCheckout} disabled={!subscription || checkingOut}>
            Subscribe / Renew (₱250/mo)
          </button>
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
                <dd className="mt-1 text-base font-semibold text-black">{isStandard ? '₱250 / month' : '₱0 during trial'}</dd>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
                <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">Status</dt>
                <dd className="mt-1 text-base font-semibold text-black">{status}</dd>
              </div>
            </dl>

            {!subscription.isActive && (
              <p className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                Your 14-day free trial has expired. Subscribe to Barangay Standard (₱250/month) to create programs and update applications.
              </p>
            )}
          </article>

          <aside className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-gray-500">Barangay Standard</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-black">₱250<span className="text-base font-medium text-gray-600"> / month</span></p>
            <p className="mt-3 text-sm leading-6 text-gray-600">Activating or renewing adds 30 days of full access to programs, applications, beneficiary verification, and reports.</p>
            <button className="mt-5 min-h-12 w-full rounded-lg bg-black px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400" type="button" onClick={openCheckout} disabled={checkingOut}>
              Subscribe / Renew (₱250/mo)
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
                <p className="mt-1 text-sm text-gray-600">Barangay Standard — ₱250 for 30 days.</p>
              </div>
              <button className="min-h-9 rounded-lg border border-gray-300 px-3 text-sm font-semibold text-gray-700" type="button" onClick={closeCheckout} disabled={checkingOut}>
                Close
              </button>
            </div>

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
                Simulated payment: no real charge is made. Enter any reference number to record the ₱250 invoice.
              </div>

              <button className="min-h-12 w-full rounded-lg bg-black px-4 text-sm font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-400" type="submit" disabled={checkingOut}>
                {checkingOut ? 'Processing payment…' : `Pay ₱250 via ${paymentMethod}`}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
