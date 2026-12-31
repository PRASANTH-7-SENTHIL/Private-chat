import axios, { type AxiosError } from 'axios';
import { useAuthStore } from '../store/authStore';

export const getApiBaseUrl = (): string => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/$/, '');
  }
  if (typeof window !== 'undefined') {
    const custom = window.localStorage.getItem('CUSTOM_API_BASE_URL');
    if (custom) return custom.replace(/\/$/, '');

    // On Render: if frontend is on private-chat-frontend-xxxx.onrender.com,
    // the backend is on private-chat-backend-xxxx.onrender.com
    const host = window.location.hostname;
    if (host.includes('.onrender.com') && host.includes('private-chat-frontend')) {
      const backendHost = host.replace('private-chat-frontend', 'private-chat-backend');
      return `https://${backendHost}`;
    }
  }
  return '';
};

export const API_BASE = getApiBaseUrl();

const api = axios.create({
  baseURL: `${API_BASE}/api/v1`,
  withCredentials: true,
  timeout: 45000, // 45s timeout to allow Render free tier cold-start wake up
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let isRefreshing = false;
let queue: Array<{ resolve: (v: string) => void; reject: (e: unknown) => void }> = [];

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (typeof error.config) & { _retry?: boolean };
    const url = original?.url || '';
    const isAuthRoute =
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout');

    if (error.response?.status === 401 && !original?._retry && !isAuthRoute) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          queue.push({
            resolve: (token) => {
              original!.headers!['Authorization'] = `Bearer ${token}`;
              resolve(api(original!));
            },
            reject,
          });
        });
      }
      original._retry = true;
      isRefreshing = true;
      try {
        const { data } = await axios.post(`${API_BASE}/api/v1/auth/refresh`, {}, { withCredentials: true });
        const newToken: string = data.access_token;
        useAuthStore.getState().setAccessToken(newToken);
        if (data.user) {
          useAuthStore.getState().setUser(data.user);
        }
        queue.forEach((p) => p.resolve(newToken));
        queue = [];
        original!.headers!['Authorization'] = `Bearer ${newToken}`;
        return api(original!);
      } catch (e) {
        queue.forEach((p) => p.reject(e));
        queue = [];
        useAuthStore.getState().clearAuth();
        return Promise.reject(e);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);

export default api;

export const authApi = {
  register: (data: { username?: string; login_id?: string; password: string }) =>
    api.post('/auth/register', data),
  login: (data: { login_id: string; password: string }) =>
    api.post('/auth/login', data),
  refresh: () => api.post('/auth/refresh'),
  logout: () => api.post('/auth/logout'),
  logoutAll: () => api.post('/auth/logout-all'),
  getWsTicket: () => api.post<{ ticket: string; expires_in: number }>('/auth/ws-ticket'),
};

export const usersApi = {
  me: () => api.get('/users/me'),
  updateMe: (username: string) => api.patch('/users/me', { username }),
  search: (loginId: string) =>
    api.get(`/users/search?login_id=${encodeURIComponent(loginId)}`),
  searchQuery: (q: string) =>
    api.get(`/users/search?q=${encodeURIComponent(q)}`),
};

export const contactsApi = {
  sendRequest: (recipientId: string) =>
    api.post('/contacts/requests', { recipient_id: recipientId }),
  getRequests: () => api.get('/contacts/requests'),
  acceptRequest: (id: string) => api.post(`/contacts/requests/${id}/accept`),
  rejectRequest: (id: string) => api.post(`/contacts/requests/${id}/reject`),
  getContacts: () => api.get('/contacts'),
  removeContact: (id: string) => api.delete(`/contacts/${id}`),
  getBlocked: () => api.get('/contacts/blocked'),
  blockContact: (id: string) => api.post(`/contacts/${id}/block`),
  unblockContact: (id: string) => api.post(`/contacts/${id}/unblock`),
};

export const conversationsApi = {
  create: (participantId: string) =>
    api.post('/conversations', { participant_id: participantId }),
  list: () => api.get('/conversations'),
  get: (id: string) => api.get(`/conversations/${id}`),
  getMessages: (id: string, cursor?: number) =>
    api.get(`/conversations/${id}/messages${cursor ? `?cursor=${cursor}` : ''}`),
};

export const devicesApi = {
  list: () => api.get('/devices'),
  register: (data: {
    identity_public_key: string;
    signed_prekey: string;
    signed_prekey_signature: string;
    one_time_prekeys?: string[];
  }) => api.post('/devices', data),
  revoke: (id: string) => api.delete(`/devices/${id}`),
  getKeyBundle: (userId: string) => api.get(`/users/${userId}/key-bundle`),
};

export const attachmentsApi = {
  upload: (conversationId: string, file: File) => {
    const form = new FormData();
    form.append('conversation_id', conversationId);
    form.append('file', file);
    return api.post('/attachments', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  downloadUrl: (attachmentId: string) => `${API_BASE}/api/v1/attachments/${attachmentId}`,
};

export const translateApi = {
  translate: (text: string, target = 'ta') =>
    api.post<{ translated: string; target: string }>('/translate', { text, target }),
};
