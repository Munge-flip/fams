import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PasswordField from '../../components/PasswordField';
import { useAuth } from '../../context/AuthContext';
import { getBarangays } from '../../services/barangayService';
import { meetsPasswordRequirements } from '../../utils/password';

const initialForm = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
  barangay: '',
  contactNo: '',
  aidCategory: '',
};

export default function Register() {
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [barangays, setBarangays] = useState([]);
  const [loadingBarangays, setLoadingBarangays] = useState(true);
  const [barangayError, setBarangayError] = useState('');
  const { register } = useAuth();
  const navigate = useNavigate();

  const loadBarangays = useCallback(async () => {
    setLoadingBarangays(true);
    setBarangayError('');
    try {
      const response = await getBarangays();
      setBarangays(response.data || []);
    } catch {
      setBarangayError('Unable to load barangays. Check your connection and try again.');
    } finally {
      setLoadingBarangays(false);
    }
  }, []);

  useEffect(() => {
    loadBarangays();
  }, [loadBarangays]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const buildPayload = () => {
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      barangay: form.barangay,
    };

    if (form.contactNo.trim()) payload.contactNo = form.contactNo.trim();
    if (form.aidCategory.trim()) payload.aidCategory = form.aidCategory.trim();

    return payload;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');

    if (!form.name.trim() || !form.email.trim() || !form.password) {
      setError('Name, email, and password are required.');
      return;
    }

    if (!form.barangay) {
      setError('Select your barangay.');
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

    setSubmitting(true);
    try {
      await register(buildPayload());

      // Registration signs the account in immediately; there is no email code step.
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-gray-50 px-4 py-8 sm:px-6 lg:px-8">
      <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <Link className="inline-flex min-h-10 items-center text-sm font-semibold text-gray-700 hover:text-black" to="/">← Back to Home</Link>
        <p className="mt-4 text-sm font-semibold tracking-[0.2em] text-gray-600">FAMS</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-black">Create your account</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">Register as a barangay resident.</p>

        <form className="mt-7 space-y-5" onSubmit={handleSubmit} noValidate>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

          <Field label="Full name" name="name" value={form.name} onChange={handleChange} disabled={submitting} autoComplete="name" placeholder="e.g., Juan Dela Cruz" />
          <Field label="Email address" name="email" type="email" value={form.email} onChange={handleChange} disabled={submitting} autoComplete="email" placeholder="e.g., juan@example.com" />

          <label className="block text-sm font-medium text-gray-900" htmlFor="barangay">
            Barangay
            <select
              className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
              id="barangay"
              name="barangay"
              value={form.barangay}
              onChange={handleChange}
              disabled={submitting || loadingBarangays}
              required
            >
              {loadingBarangays
                ? <option value="" disabled>Loading barangays...</option>
                : <option value="">Select your barangay</option>}
              {barangays.map((barangay) => (
                <option key={barangay._id} value={barangay._id}>{barangay.name}</option>
              ))}
            </select>
          </label>
          {barangayError && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
              <p className="text-sm text-red-700" role="alert">{barangayError}</p>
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

          <div className="space-y-5 rounded-xl border border-gray-200 p-4">
            <p className="text-sm font-semibold text-gray-900">Resident profile <span className="font-normal text-gray-500">(optional)</span></p>
            <Field label="Contact number" name="contactNo" type="tel" value={form.contactNo} onChange={handleChange} disabled={submitting} autoComplete="tel" placeholder="e.g., 0917 123 4567" />
            <label className="block text-sm font-medium text-gray-900" htmlFor="aidCategory">
              Aid category
              <select
                className="mt-2 block w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-base text-gray-950 outline-none transition focus:border-black focus:ring-2 focus:ring-black/15 disabled:bg-gray-100"
                id="aidCategory"
                name="aidCategory"
                value={form.aidCategory}
                onChange={handleChange}
                disabled={submitting}
              >
                <option value="">Select a category</option>
                <option value="scholarship">Scholarship</option>
                <option value="barangay">Barangay</option>
                <option value="emergency">Emergency</option>
              </select>
            </label>
          </div>

          <PasswordField label="Password" name="password" value={form.password} onChange={handleChange} disabled={submitting} showRequirements={true} />
          <PasswordField label="Confirm password" name="confirmPassword" value={form.confirmPassword} onChange={handleChange} disabled={submitting} />
          <button className="w-full rounded-lg bg-black px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-gray-400" type="submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-gray-600">Already have an account? <Link className="font-semibold text-black underline underline-offset-4" to="/login">Sign in</Link></p>
      </section>
    </main>
  );
}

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
