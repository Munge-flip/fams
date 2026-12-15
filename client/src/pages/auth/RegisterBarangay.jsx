import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PasswordField from '../../components/PasswordField';
import { useAuth } from '../../context/AuthContext';
import { meetsPasswordRequirements } from '../../utils/password';

const initialForm = {
  barangayName: '',
  city: 'Surigao City',
  province: 'Surigao del Norte',
  adminName: '',
  email: '',
  password: '',
  confirmPassword: '',
  office: '',
  contactNo: '',
  selectedPlan: 'trial',
  paymentMethod: 'GCash',
  referenceNo: '',
};

const paymentMethods = ['GCash', 'Maya', 'Bank Transfer'];

function Field({ label, name, type = 'text', ...inputProps }) {
  return (
    <label className="block text-sm font-medium text-gray-900" htmlFor={name}>
      {label}
      <input
        className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
        id={name}
        name={name}
        type={type}
        {...inputProps}
      />
    </label>
  );
}

export default function RegisterBarangay() {
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { registerBarangay } = useAuth();
  const navigate = useNavigate();

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const selectPlan = (plan) => {
    setForm((current) => ({ ...current, selectedPlan: plan }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.barangayName.trim()) {
      setError('Barangay name is required.');
      return;
    }
    if (!form.city.trim() || !form.province.trim()) {
      setError('City and province are required.');
      return;
    }
    if (!form.adminName.trim() || !form.email.trim()) {
      setError('Administrator name and email are required.');
      return;
    }
    if (!meetsPasswordRequirements(form.password)) {
      setError('Your password does not meet the minimum requirements.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('The passwords you entered do not match.');
      return;
    }
    if (form.selectedPlan === 'standard' && !form.referenceNo.trim()) {
      setError('Enter the payment reference number for your Barangay Standard subscription.');
      return;
    }

    const payload = {
      barangayName: form.barangayName.trim(),
      city: form.city.trim(),
      province: form.province.trim(),
      adminName: form.adminName.trim(),
      email: form.email.trim(),
      password: form.password,
      office: form.office.trim(),
      contactNo: form.contactNo.trim(),
      selectedPlan: form.selectedPlan,
    };

    if (form.selectedPlan === 'standard') {
      payload.paymentMethod = form.paymentMethod;
      payload.referenceNo = form.referenceNo.trim();
    }

    setSubmitting(true);
    try {
      await registerBarangay(payload);
      navigate('/admin', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8 sm:px-6 lg:px-8">
      <section className="mx-auto w-full max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <Link className="text-sm font-semibold tracking-[0.2em] text-gray-600" to="/">FAMS</Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-black">Register your barangay</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">Create your barangay administrator account and choose a subscription plan. You will be signed in immediately after registration.</p>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

          <fieldset className="space-y-4 rounded-xl border border-gray-200 p-4 sm:p-5">
            <legend className="px-1 text-sm font-bold text-black">Barangay information</legend>
            <Field label="Barangay name" name="barangayName" value={form.barangayName} onChange={handleChange} disabled={submitting} placeholder="e.g., Washington" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="City" name="city" value={form.city} onChange={handleChange} disabled={submitting} />
              <Field label="Province" name="province" value={form.province} onChange={handleChange} disabled={submitting} />
            </div>
          </fieldset>

          <fieldset className="space-y-4 rounded-xl border border-gray-200 p-4 sm:p-5">
            <legend className="px-1 text-sm font-bold text-black">Administrator account</legend>
            <Field label="Full name" name="adminName" value={form.adminName} onChange={handleChange} disabled={submitting} autoComplete="name" placeholder="e.g., Maria Santos" />
            <Field label="Email address" name="email" type="email" value={form.email} onChange={handleChange} disabled={submitting} autoComplete="email" placeholder="e.g., admin@barangay.gov.ph" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Office" name="office" value={form.office} onChange={handleChange} disabled={submitting} placeholder="e.g., Barangay Hall" />
              <Field label="Contact number" name="contactNo" type="tel" value={form.contactNo} onChange={handleChange} disabled={submitting} autoComplete="tel" placeholder="e.g., 0917 123 4567" />
            </div>
            <PasswordField label="Password" name="password" value={form.password} onChange={handleChange} disabled={submitting} showRequirements={true} />
            <PasswordField label="Confirm password" name="confirmPassword" value={form.confirmPassword} onChange={handleChange} disabled={submitting} />
          </fieldset>

          <fieldset className="space-y-4 rounded-xl border border-gray-200 p-4 sm:p-5">
            <legend className="px-1 text-sm font-bold text-black">Choose your plan</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                className={`rounded-xl border p-4 text-left transition ${form.selectedPlan === 'trial' ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-black hover:border-gray-500'}`}
                type="button"
                onClick={() => selectPlan('trial')}
                disabled={submitting}
                aria-pressed={form.selectedPlan === 'trial'}
              >
                <p className="text-sm font-bold">14-Day Free Trial</p>
                <p className="mt-1 text-2xl font-bold">₱0</p>
                <p className={`mt-1 text-xs leading-5 ${form.selectedPlan === 'trial' ? 'text-gray-300' : 'text-gray-600'}`}>Full access for 14 days. No payment details needed.</p>
              </button>
              <button
                className={`rounded-xl border p-4 text-left transition ${form.selectedPlan === 'standard' ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-black hover:border-gray-500'}`}
                type="button"
                onClick={() => selectPlan('standard')}
                disabled={submitting}
                aria-pressed={form.selectedPlan === 'standard'}
              >
                <p className="text-sm font-bold">Barangay Standard</p>
                <p className="mt-1 text-2xl font-bold">₱250<span className="text-sm font-medium"> / month</span></p>
                <p className={`mt-1 text-xs leading-5 ${form.selectedPlan === 'standard' ? 'text-gray-300' : 'text-gray-600'}`}>Active for 30 days immediately after checkout.</p>
              </button>
            </div>

            {form.selectedPlan === 'standard' && (
              <div className="space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
                <div>
                  <h2 className="text-sm font-bold text-black">Payment method</h2>
                  <p className="mt-1 text-xs text-gray-600">Simulated checkout for demo purposes. Choose a method and enter a reference number.</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {paymentMethods.map((method) => (
                    <button
                      className={`min-h-11 rounded-lg border px-3 text-sm font-semibold transition ${form.paymentMethod === method ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-gray-800 hover:border-gray-500'}`}
                      key={method}
                      type="button"
                      onClick={() => setForm((current) => ({ ...current, paymentMethod: method }))}
                      disabled={submitting}
                      aria-pressed={form.paymentMethod === method}
                    >
                      {method}
                    </button>
                  ))}
                </div>
                <Field
                  label={`${form.paymentMethod} reference number`}
                  name="referenceNo"
                  value={form.referenceNo}
                  onChange={handleChange}
                  disabled={submitting}
                  placeholder={form.paymentMethod === 'Bank Transfer' ? 'e.g., BDO-2026-000123' : 'e.g., GCASH-2026-000123'}
                />
                <p className="text-xs text-gray-500">Amount due today: ₱250.00 for 30 days of Barangay Standard.</p>
              </div>
            )}
          </fieldset>

          <button className="w-full rounded-lg bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-400" type="submit" disabled={submitting}>
            {submitting ? 'Creating barangay account…' : form.selectedPlan === 'standard' ? 'Pay ₱250 and create account' : 'Start 14-day free trial'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">
          Already have an account? <Link className="font-semibold text-black underline underline-offset-4" to="/login">Sign in</Link>
        </p>
        <p className="mt-2 text-center text-sm text-gray-600">
          Student or resident? <Link className="font-semibold text-black underline underline-offset-4" to="/register">Create a beneficiary account</Link>
        </p>
      </section>
    </main>
  );
}
