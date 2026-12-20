import axios from 'axios';

// Central Axios client
const api = axios.create({
  baseURL: '/api/v1',
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

// CSRF Token Management
let currentCsrfToken = sessionStorage.getItem('mclog_csrf_token') || null;

export function setCsrfToken(token) {
  currentCsrfToken = token;
  if (token) {
    sessionStorage.setItem('mclog_csrf_token', token);
  } else {
    sessionStorage.removeItem('mclog_csrf_token');
  }
}

export function getCsrfToken() {
  return currentCsrfToken;
}

// Request Interceptor: Inject CSRF Token
api.interceptors.request.use((config) => {
  if (currentCsrfToken && !['get', 'head', 'options'].includes(config.method.toLowerCase())) {
    config.headers['x-csrf-token'] = currentCsrfToken;
  }
  return config;
}, (error) => Promise.reject(error));

// Response Interceptor: Extract new CSRF token and format errors
api.interceptors.response.use(
  (response) => {
    if (response.data && response.data.csrfToken) {
      setCsrfToken(response.data.csrfToken);
    }
    return response;
  },
  (error) => {
    const errorData = error.response?.data?.error;
    const formattedError = {
      code: errorData?.code || 'UNKNOWN_ERROR',
      message: errorData?.message || error.message || 'Erro de conexão com o servidor',
      details: errorData?.details || null,
      status: error.response?.status || 500
    };

    if (formattedError.status === 401 && !window.location.pathname.includes('/login')) {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    }

    return Promise.reject(formattedError);
  }
);

// ----------------------------------------------------
// API MODULES
// ----------------------------------------------------

export const authApi = {
  health: () => api.get('/health').then(res => res.data),
  getCsrf: () => api.get('/auth/csrf').then(res => res.data.csrfToken),
  login: (credentials) => api.post('/auth/login', credentials).then(res => res.data),
  logout: () => api.post('/auth/logout').then(res => res.data),
  me: () => api.get('/auth/me').then(res => res.data)
};

export const clientApi = {
  list: (params) => api.get('/clients', { params }).then(res => res.data),
  getById: (id) => api.get(`/clients/${id}`).then(res => res.data),
  create: (data) => api.post('/clients', data).then(res => res.data),
  update: (id, data) => api.patch(`/clients/${id}`, data).then(res => res.data)
};

export const crmApi = {
  listOpportunities: (params) => api.get('/crm/opportunities', { params }).then(res => res.data),
  createOpportunity: (data) => api.post('/crm/opportunities', data).then(res => res.data),
  updateStage: (id, data) => api.patch(`/crm/opportunities/${id}/stage`, data).then(res => res.data),
  addActivity: (id, data) => api.post(`/crm/opportunities/${id}/activities`, data).then(res => res.data)
};

export const proposalApi = {
  list: (params) => api.get('/proposals', { params }).then(res => res.data),
  getById: (id) => api.get(`/proposals/${id}`).then(res => res.data),
  create: (data) => api.post('/proposals', data).then(res => res.data),
  revise: (id, data) => api.post(`/proposals/${id}/revise`, data).then(res => res.data),
  acceptAndConvert: (id, data, idempotencyKey) => {
    const headers = idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {};
    return api.post(`/proposals/${id}/accept-and-convert`, data, { headers }).then(res => res.data);
  }
};

export const serviceApi = {
  list: (params) => api.get('/services', { params }).then(res => res.data),
  getById: (id) => api.get(`/services/${id}`).then(res => res.data)
};

export const consultingApi = {
  addFinding: (projectId, data) => api.post(`/consulting/projects/${projectId}/findings`, data).then(res => res.data),
  addAction: (findingId, data) => api.post(`/consulting/findings/${findingId}/actions`, data).then(res => res.data),
  updateAction: (actionId, data) => api.patch(`/consulting/actions/${actionId}`, data).then(res => res.data),
  addMeasurement: (projectId, data) => api.post(`/consulting/projects/${projectId}/measurements`, data).then(res => res.data),
  updateProgress: (projectId, data) => api.patch(`/consulting/projects/${projectId}/progress`, data).then(res => res.data)
};

export const orderApi = {
  list: (params) => api.get('/orders', { params }).then(res => res.data),
  getById: (id) => api.get(`/orders/${id}`).then(res => res.data),
  create: (data) => api.post('/orders', data).then(res => res.data),
  updateStatus: (id, data) => api.patch(`/orders/${id}/status`, data).then(res => res.data)
};

export const fleetApi = {
  listVehicles: (params) => api.get('/fleet/vehicles', { params }).then(res => res.data),
  createVehicle: (data) => api.post('/fleet/vehicles', data).then(res => res.data),
  listDrivers: (params) => api.get('/fleet/drivers', { params }).then(res => res.data),
  createDriver: (data) => api.post('/fleet/drivers', data).then(res => res.data),
  checkConflicts: (params) => api.get('/fleet/conflicts', { params }).then(res => res.data)
};

export const tripApi = {
  list: (params) => api.get('/trips', { params }).then(res => res.data),
  getById: (id) => api.get(`/trips/${id}`).then(res => res.data),
  create: (data) => api.post('/trips', data).then(res => res.data),
  allocateOrder: (id, data) => api.post(`/trips/${id}/allocations`, data).then(res => res.data),
  checkCapacity: (id) => api.get(`/trips/${id}/capacity-check`).then(res => res.data),
  updateStatus: (id, data) => api.patch(`/trips/${id}/status`, data).then(res => res.data),
  getPdfUrl: (id) => `/api/v1/trips/${id}/pdf`
};

export const custodyApi = {
  listLocations: () => api.get('/custody/locations').then(res => res.data),
  createLocation: (data) => api.post('/custody/locations', data).then(res => res.data),
  listInventory: (params) => api.get('/custody/inventory', { params }).then(res => res.data),
  listMovements: (params) => api.get('/custody/movements', { params }).then(res => res.data),
  receiveCargo: (data) => api.post('/custody/receive', data).then(res => res.data),
  transferPosition: (itemId, data) => api.patch(`/custody/items/${itemId}/transfer`, data).then(res => res.data),
  dispatchCargo: (itemId, data) => api.post(`/custody/items/${itemId}/dispatch`, data).then(res => res.data),
  adjustItem: (itemId, data) => api.post(`/custody/items/${itemId}/adjust`, data).then(res => res.data)
};

export const routeApi = {
  listTemplates: () => api.get('/routes/templates').then(res => res.data),
  createTemplate: (data) => api.post('/routes/templates', data).then(res => res.data),
  listStations: () => api.get('/routes/stations').then(res => res.data),
  createStation: (data) => api.post('/routes/stations', data).then(res => res.data),
  linkStationToRoute: (stationId, data) => api.post(`/routes/stations/${stationId}/link-route`, data).then(res => res.data),
  deleteStation: (stationId) => api.delete(`/routes/stations/${stationId}`).then(res => res.data),
  recordPrice: (stationId, data) => api.post(`/routes/stations/${stationId}/prices`, data).then(res => res.data),
  compareEconomy: (data) => api.post('/routes/fuel-economy-compare', data).then(res => res.data),
  getCsvUrl: (id) => `/api/v1/routes/templates/${id}/csv`
};

export const financialApi = {
  listAccounts: () => api.get('/financial/accounts').then(res => res.data),
  createAccount: (data) => api.post('/financial/accounts', data).then(res => res.data),
  transfer: (data) => api.post('/financial/accounts/transfer', data).then(res => res.data),
  listTitles: (params) => api.get('/financial/titles', { params }).then(res => res.data),
  createTitle: (data) => api.post('/financial/titles', data).then(res => res.data),
  settleTitle: (id, data) => api.post(`/financial/titles/${id}/settle`, data).then(res => res.data),
  listEconomicEntries: (params) => api.get('/financial/economic-entries', { params }).then(res => res.data),
  createEconomicEntry: (data) => api.post('/financial/economic-entries', data).then(res => res.data),
  getEconomicResult: (tripId) => api.get(`/financial/trips/${tripId}/economic-result`).then(res => res.data)
};

export const advanceApi = {
  grantAdvance: (data) => api.post('/advances/grant', data).then(res => res.data),
  submitExpense: (data) => api.post('/advances/expense-claim', data).then(res => res.data),
  recordFueling: (data) => api.post('/advances/fueling', data).then(res => res.data),
  closeoutTrip: (tripId, data, idempotencyKey) => {
    const headers = idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {};
    return api.post(`/advances/trips/${tripId}/closeout`, data, { headers }).then(res => res.data);
  }
};

export const reportApi = {
  getManagement: (params) => api.get('/reports/management', { params }).then(res => res.data),
  saveGoal: (data, id) => (id ? api.put(`/reports/goals/${id}`, data) : api.post('/reports/goals', data)).then(res => res.data),
  deleteGoal: (id) => api.delete(`/reports/goals/${id}`),
  getDashboard: (params) => api.get('/reports/dashboard', { params }).then(res => res.data),
  getServiceLines: (params) => api.get('/reports/service-lines', { params }).then(res => res.data),
  getFleet: (params) => api.get('/reports/fleet', { params }).then(res => res.data)
};

const manualIndicatorsPath = '/reports/manual-indicators';
const entriesPath = indicatorId => manualIndicatorsPath + '/' + encodeURIComponent(indicatorId) + '/entries';

export const manualIndicatorApi = {
  list: (params) => api.get(manualIndicatorsPath, { params }).then(res => res.data),
  get: (id) => api.get(manualIndicatorsPath + '/' + encodeURIComponent(id)).then(res => res.data),
  create: (data) => api.post(manualIndicatorsPath, data).then(res => res.data),
  update: (id, data) => api.patch(manualIndicatorsPath + '/' + encodeURIComponent(id), data).then(res => res.data),
  remove: (id) => api.delete(manualIndicatorsPath + '/' + encodeURIComponent(id)),
  listEntries: (indicatorId, params) => api.get(entriesPath(indicatorId), { params }).then(res => res.data),
  createEntry: (indicatorId, data) => api.post(entriesPath(indicatorId), data).then(res => res.data),
  updateEntry: (indicatorId, entryId, data) => api.patch(entriesPath(indicatorId) + '/' + encodeURIComponent(entryId), data).then(res => res.data),
  removeEntry: (indicatorId, entryId) => api.delete(entriesPath(indicatorId) + '/' + encodeURIComponent(entryId))
};

export const collaboratorApi = {
  list: (params) => api.get('/collaborators', { params }).then(res => res.data),
  get: (id) => api.get('/collaborators/' + encodeURIComponent(id)).then(res => res.data),
  linkableUsers: () => api.get('/collaborators/linkable-users').then(res => res.data),
  create: (data) => api.post('/collaborators', data).then(res => res.data),
  update: (id, data) => api.patch('/collaborators/' + encodeURIComponent(id), data).then(res => res.data)
};

export const attachmentApi = {
  list: (params) => api.get('/attachments', { params }).then(res => res.data),
  upload: (formData, onUploadProgress) => api.post('/attachments/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress
  }).then(res => res.data),
  getDownloadUrl: (id) => `/api/v1/attachments/${id}/download`
};

export const actionLogApi = {
  list: params => api.get('/actions', { params }).then(res => res.data)
};

export default api;
