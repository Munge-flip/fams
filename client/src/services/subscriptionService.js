import api from './api';

export const getAdminSubscription = async () => {
  const response = await api.get('/admin/subscription');
  return response.data;
};

export const checkoutSubscription = async (payload) => {
  const response = await api.post('/admin/subscription/checkout', payload);
  return response.data;
};
