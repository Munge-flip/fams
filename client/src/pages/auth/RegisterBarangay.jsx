import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PasswordField from '../../components/PasswordField';
import { useAuth } from '../../context/AuthContext';
import { getBarangays } from '../../services/barangayService';
import { meetsPasswordRequirements } from '../../utils/password';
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

const baseForm = {
  province: 'Surigao del Norte',
  city: 'Surigao City',
  barangayId: '',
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

const buildInitialForm = (searchParams) => ({
  ...baseForm,
  selectedPlan: searchParams.get('plan') === 'standard' ? 'standard' : 'trial',
  maxResidents: normalizeMaxResidents(searchParams.get('residents')),
  maxPrograms: normalizeMaxPrograms(searchParams.get('programs')),
});

const paymentMethods = PAYMENT_METHODS;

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

const citiesForProvince = (barangays, province) => {
  const cities = [...new Set(
    barangays
      .filter((barangay) => barangay.province === province)
      .map((barangay) => barangay.city)
      .filter(Boolean),
  )].sort((first, second) => first.localeCompare(second));

  if (cities.length === 0) {
    return ['Surigao City'];
  }

  return cities;
};

export default function RegisterBarangay() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState(() => buildInitialForm(searchParams));
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [barangays, setBarangays] = useState([]);
  const [loadingBarangays, setLoadingBarangays] = useState(true);
  const [barangayLoadError, setBarangayLoadError] = useState('');
  const { registerBarangay } = useAuth();
  const navigate = useNavigate();

  const loadBarangays = useCallback(async () => {
    setLoadingBarangays(true);
    setBarangayLoadError('');
    try {
      const response = await getBarangays();
      setBarangays(response.data || []);
    } catch {
      setBarangayLoadError('Unable to load barangays. Check your connection and try again.');
    } finally {
      setLoadingBarangays(false);
    }
  }, []);

  useEffect(() => {
    loadBarangays();
  }, [loadBarangays]);

  const provinces = useMemo(() => {
    const available = new Set(barangays.map((barangay) => barangay.province).filter(Boolean));
    if (available.size === 0) available.add('Surigao del Norte');
    return [...available].sort((first, second) => first.localeCompare(second));
  }, [barangays]);

  const cities = useMemo(
    () => citiesForProvince(barangays, form.province),
    [barangays, form.province],
  );

  const filteredBarangays = useMemo(
    () => barangays
      .filter((barangay) => barangay.province === form.province && barangay.city === form.city)
      .sort((first, second) => first.name.localeCompare(second.name)),
    [barangays, form.province, form.city],
  );

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleProvinceChange = (event) => {
    const province = event.target.value;
    const availableCities = citiesForProvince(barangays, province);
    const nextCity = availableCities.includes('Surigao City') ? 'Surigao City' : availableCities[0];
    setForm((current) => ({
      ...current,
      province,
      city: nextCity,
      barangayId: '',
    }));
  };

  const handleCityChange = (event) => {
    const city = event.target.value;
    setForm((current) => ({ ...current, city, barangayId: '' }));
  };

  const standardPrice = useMemo(
    () => calculateStandardPrice({
      maxResidents: form.maxResidents,
      maxPrograms: form.maxPrograms,
    }),
    [form.maxResidents, form.maxPrograms],
  );

  const adjustResidents = (delta) => {
    setForm((current) => ({
      ...current,
      maxResidents: Math.max(STANDARD_BASE_RESIDENTS, current.maxResidents + delta * RESIDENT_STEP),
    }));
  };

  const adjustPrograms = (delta) => {
    setForm((current) => ({
      ...current,
      maxPrograms: Math.max(STANDARD_BASE_PROGRAMS, current.maxPrograms + delta * PROGRAM_STEP),
    }));
  };

  const selectPlan = (plan) => {
    setForm((current) => ({ ...current, selectedPlan: plan }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.province || !form.city) {
      setError('Select your province and city/municipality.');
      return;
    }
    if (!form.barangayId) {
      setError('Select your barangay.');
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
      barangayId: form.barangayId,
      city: form.city,
      province: form.province,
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
      payload.maxResidents = form.maxResidents;
      payload.maxPrograms = form.maxPrograms;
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
        <Link className="inline-flex min-h-10 items-center text-sm font-semibold text-gray-700 hover:text-black" to="/">← Back to Home</Link>
        <p className="mt-4 text-sm font-semibold tracking-[0.2em] text-gray-600">FAMS</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-black">Register your barangay</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">Create your barangay administrator account and choose a subscription plan. You will be signed in immediately after registration.</p>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

          <fieldset className="space-y-4 rounded-xl border border-gray-200 p-4 sm:p-5">
            <legend className="px-1 text-sm font-bold text-black">Barangay information</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-gray-900" htmlFor="province">
                Province
                <select
                  className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
                  id="province"
                  name="province"
                  value={form.province}
                  onChange={handleProvinceChange}
                  disabled={submitting}
                  required
                >
                  {provinces.map((province) => (
                    <option key={province} value={province}>{province}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-gray-900" htmlFor="city">
                City / Municipality
                <select
                  className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
                  id="city"
                  name="city"
                  value={form.city}
                  onChange={handleCityChange}
                  disabled={submitting}
                  required
                >
                  {cities.map((city) => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium text-gray-900" htmlFor="barangayId">
              Barangay
              <select
                className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
                id="barangayId"
                name="barangayId"
                value={form.barangayId}
                onChange={handleChange}
                disabled={submitting || loadingBarangays}
                required
              >
                {loadingBarangays ? (
                  <option value="" disabled>Loading barangays...</option>
                ) : (
                  <>
                    <option value="">Select your barangay</option>
                    {filteredBarangays.map((barangay) => (
                      <option key={barangay._id} value={barangay._id} disabled={barangay.hasAdmin}>
                        {barangay.hasAdmin ? `${barangay.name} — Admin already registered` : barangay.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>
            {barangayLoadError && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                <p className="text-sm text-red-700" role="alert">{barangayLoadError}</p>
                <button
                  className="min-h-8 rounded-lg border border-red-300 px-2 text-xs font-bold text-red-700 disabled:opacity-60"
                  type="button"
                  onClick={loadBarangays}
                  disabled={loadingBarangays}
                >
                  Retry
                </button>
              </div>
            )}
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
                <p className="text-sm font-bold">7-Day Free Trial</p>
                <p className="mt-1 text-2xl font-bold">₱0<span className="text-sm font-medium"> / 7 days</span></p>
                <p className={`mt-1 text-xs leading-5 ${form.selectedPlan === 'trial' ? 'text-gray-300' : 'text-gray-600'}`}>Up to {TRIAL_MAX_RESIDENTS} resident users and {TRIAL_MAX_PROGRAMS} active aid programs. No payment details needed.</p>
              </button>
              <button
                className={`rounded-xl border p-4 text-left transition ${form.selectedPlan === 'standard' ? 'border-black bg-black text-white' : 'border-gray-300 bg-white text-black hover:border-gray-500'}`}
                type="button"
                onClick={() => selectPlan('standard')}
                disabled={submitting}
                aria-pressed={form.selectedPlan === 'standard'}
              >
                <p className="text-sm font-bold">Barangay Standard</p>
                <p className="mt-1 text-2xl font-bold">{formatPeso(standardPrice)}<span className="text-sm font-medium"> / month</span></p>
                <p className={`mt-1 text-xs leading-5 ${form.selectedPlan === 'standard' ? 'text-gray-300' : 'text-gray-600'}`}>Starts at ₱299/month with 50 resident users and 3 active aid programs. Active for 30 days immediately after checkout.</p>
              </button>
            </div>

            {form.selectedPlan === 'standard' && (
              <>
              <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4">
                <div>
                  <h2 className="text-sm font-bold text-black">Plan limits</h2>
                  <p className="mt-1 text-xs text-gray-600">Adjust capacity before checkout.</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-black">Resident User Limit</p>
                    <p className="text-sm font-bold text-black">{form.maxResidents} resident users</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <button
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
                      type="button"
                      aria-label="Decrease Resident User Limit"
                      onClick={() => adjustResidents(-1)}
                      disabled={submitting || form.maxResidents <= STANDARD_BASE_RESIDENTS}
                    >
                      −
                    </button>
                    <span className="text-xs text-gray-600">+₱{RESIDENT_STEP_PRICE}/mo per +{RESIDENT_STEP} users</span>
                    <button
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black"
                      type="button"
                      aria-label="Increase Resident User Limit"
                      onClick={() => adjustResidents(1)}
                      disabled={submitting}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-black">Active Aid Programs</p>
                    <p className="text-sm font-bold text-black">{form.maxPrograms} active aid programs</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <button
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
                      type="button"
                      aria-label="Decrease Active Aid Programs"
                      onClick={() => adjustPrograms(-1)}
                      disabled={submitting || form.maxPrograms <= STANDARD_BASE_PROGRAMS}
                    >
                      −
                    </button>
                    <span className="text-xs text-gray-600">+₱{PROGRAM_STEP_PRICE}/mo per +{PROGRAM_STEP} program</span>
                    <button
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-gray-300 bg-white text-lg font-bold text-black"
                      type="button"
                      aria-label="Increase Active Aid Programs"
                      onClick={() => adjustPrograms(1)}
                      disabled={submitting}
                    >
                      +
                    </button>
                  </div>
                </div>
                <p className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm font-bold text-black" aria-live="polite">
                  Monthly total: {formatPeso(standardPrice)}
                </p>
              </div>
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
                <p className="text-xs text-gray-500">Amount due today: {formatPeso(standardPrice)} for 30 days of Barangay Standard.</p>
              </div>
              </>
            )}
          </fieldset>

          <button className="w-full rounded-lg bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-400" type="submit" disabled={submitting || loadingBarangays}>
            {submitting ? 'Creating barangay account…' : form.selectedPlan === 'standard' ? `Pay ${formatPeso(standardPrice)} and create account` : 'Start 7-day free trial'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">
          Already have an account? <Link className="font-semibold text-black underline underline-offset-4" to="/login">Sign in</Link>
        </p>
        <p className="mt-2 text-center text-sm text-gray-600">
          Barangay resident? <Link className="font-semibold text-black underline underline-offset-4" to="/register">Create a resident account</Link>
        </p>
      </section>
    </main>
  );
}
