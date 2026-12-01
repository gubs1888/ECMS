import axios from 'axios';

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();
const apiBaseURL = configuredApiBaseUrl
  ? configuredApiBaseUrl.replace(/\/+$/, '')
  : '/api';

const api = axios.create({
  baseURL: apiBaseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ecms_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 responses
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('ecms_token');
      localStorage.removeItem('ecms_user');
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const maxUploadMiB = import.meta.env.VITE_MAX_UPLOAD_MIB === '4' ? 4 : 10;

export async function downloadAttachment(path: string, fallbackFilename: string): Promise<void> {
  const response = await api.get<Blob>(path, { responseType: 'blob' });
  const disposition = response.headers['content-disposition'] || '';
  const utf8Filename = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const filename = utf8Filename
    ? decodeURIComponent(utf8Filename)
    : /filename="([^"]+)"/.exec(disposition)?.[1] || fallbackFilename;
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default api;
