import api from './api';

// Public endpoint: the registration form needs the dropdown before an account exists.
export const getBarangays = async () => {
  const response = await api.get('/barangays');
  return response.data;
};
