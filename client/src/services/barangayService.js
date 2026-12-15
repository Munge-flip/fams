import api, { storeAuthToken } from './api';

// Public endpoint: the registration form needs the dropdown before an account exists.
export const getBarangays = async () => {
  const response = await api.get('/barangays');
  return response.data;
};

// Public barangay onboarding: creates the tenant and its administrator, signs the admin in,
// and sets the httpOnly session cookie in the same request.
export const registerBarangay = async (payload) => {
  const response = await api.post('/barangays/register', payload);
  await storeAuthToken(response.data.token);
  return response.data;
};
