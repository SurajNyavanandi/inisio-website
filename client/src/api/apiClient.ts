/**
 * Inisio Client-Side API Helper for Communication with Express + MongoDB Backend
 */

export const getAuthToken = (): string | null => {
  try {
    const directToken = localStorage.getItem('inisio_auth_token');
    if (directToken) return directToken;

    const saved = localStorage.getItem('inisio_active_user');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.token) return parsed.token;
    }

    const caAdminSaved = localStorage.getItem('inisio_ca_admin_session');
    if (caAdminSaved) {
      const parsedCa = JSON.parse(caAdminSaved);
      if (parsedCa.token) return parsedCa.token;
    }
  } catch {
    return null;
  }
  return null;
};

export const getApiBaseUrl = (): string => {
  const configuredUrl = (
    import.meta.env.VITE_BACKEND_URL ||
    import.meta.env.VITE_BACKEND_API_URL ||
    import.meta.env.VITE_API_URL ||
    ''
  ).trim();

  const isLocalUrl = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(configuredUrl);

  if (configuredUrl && !(import.meta.env.PROD && isLocalUrl)) {
    const baseUrl = configuredUrl.replace(/\/$/, '');
    return baseUrl.endsWith('/api') ? baseUrl : `${baseUrl}/api`;
  }

  // Same-origin /api path works for both Vite dev proxy and Vercel Services rewrites
  return '/api';
};

export const resolveApiUrl = (endpoint: string): string => {
  if (endpoint.startsWith('http')) return endpoint;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${getApiBaseUrl()}${cleanEndpoint}`;
};

export async function fetchAuthenticatedBlob(endpoint: string): Promise<Blob> {
  const token = getAuthToken();
  const response = await fetch(resolveApiUrl(endpoint), {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error?.message || `Unable to retrieve document (${response.status})`);
  }

  return response.blob();
}

let activeRefreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (activeRefreshPromise) return activeRefreshPromise;
  activeRefreshPromise = (async () => {
    try {
      const resp = await fetch(resolveApiUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!resp.ok) return null;
      const body = await resp.json().catch(() => ({}));
      const nextToken = body?.data?.token || body?.token || null;
      if (nextToken) {
        localStorage.setItem('inisio_auth_token', nextToken);
        const savedUser = localStorage.getItem('inisio_active_user');
        if (savedUser) {
          try {
            const parsed = JSON.parse(savedUser);
            localStorage.setItem('inisio_active_user', JSON.stringify({ ...parsed, token: nextToken }));
          } catch {
            // ignore
          }
        }
      }
      return nextToken;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();
  return activeRefreshPromise;
}

async function request<T>(endpoint: string, options: RequestInit = {}, _retried = false): Promise<T> {
  const token = getAuthToken();
  const isMultipart = options.body instanceof FormData;
  const headers: Record<string, string> = isMultipart
    ? { ...(options.headers as Record<string, string> || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers as Record<string, string> || {}) };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const url = resolveApiUrl(endpoint);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
      signal: options.signal || controller.signal,
    });
    clearTimeout(timeoutId);

    if (
      response.status === 401 &&
      !_retried &&
      !endpoint.includes('/auth/login') &&
      !endpoint.includes('/auth/admin-login') &&
      !endpoint.includes('/ca-admin/auth') &&
      !endpoint.includes('/auth/refresh')
    ) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) {
        return request<T>(endpoint, options, true);
      }
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const errorMsg = data?.message || `Request failed with status ${response.status}`;
      const apiErr: any = new Error(errorMsg);
      apiErr.status = response.status;
      apiErr.code = data?.code || undefined;
      apiErr.data = data;
      throw apiErr;
    }

    return data.data !== undefined ? data.data : data;
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. Please check your network connection.');
    }
    throw err;
  }
}

export const api = {
  // Generic HTTP helpers
  get: <T = any>(endpoint: string, options?: RequestInit) => request<T>(endpoint, { method: 'GET', ...options }),
  post: <T = any>(endpoint: string, data?: any, options?: RequestInit) =>
    request<T>(endpoint, {
      method: 'POST',
      body: data instanceof FormData ? data : (data !== undefined ? JSON.stringify(data) : undefined),
      ...options,
    }),
  put: <T = any>(endpoint: string, data?: any, options?: RequestInit) =>
    request<T>(endpoint, {
      method: 'PUT',
      body: data instanceof FormData ? data : (data !== undefined ? JSON.stringify(data) : undefined),
      ...options,
    }),
  patch: <T = any>(endpoint: string, data?: any, options?: RequestInit) =>
    request<T>(endpoint, {
      method: 'PATCH',
      body: data instanceof FormData ? data : (data !== undefined ? JSON.stringify(data) : undefined),
      ...options,
    }),
  delete: <T = any>(endpoint: string, options?: RequestInit) => request<T>(endpoint, { method: 'DELETE', ...options }),

  // Auth & Email Verification
  auth: {
    login: (credentials: { email: string; password?: string }, timeoutMs?: number) =>
      request<any>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
        ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
      }),
    adminLogin: (credentials: { email: string; password: string }) =>
      request<any>('/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      }),
    logout: () =>
      request<any>('/auth/logout', {
        method: 'POST',
      }),
    logoutAll: () =>
      request<any>('/auth/logout-all', {
        method: 'POST',
      }),
    changePassword: (payload: { currentPassword: string; newPassword: string }) =>
      request<any>('/auth/change-password', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    register: (userData: { name: string; email: string; password?: string; role?: string; company?: string; phone?: string }) =>
      request<any>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(userData),
      }),
    verifyEmail: (email: string, otp: string) =>
      request<any>('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
      }),
    forgotPassword: (email: string) =>
      request<any>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    verifyOtp: (email: string, otp: string) =>
      request<any>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
      }),
    resetPassword: (payload: { email: string; otp: string; newPassword: string }) =>
      request<any>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    sendVerification: (email: string) =>
      request<any>('/auth/send-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    sendVerificationOtp: (email: string) =>
      request<any>('/auth/send-verification-otp', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    resendVerification: (email: string) =>
      request<any>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    getMe: () => request<any>('/auth/me'),
    updateProfile: (profileData: any) =>
      request<any>('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(profileData),
      }),
  },

  // Users & Roles Management
  users: {
    getAll: async (params?: { role?: string; status?: string; search?: string; page?: number; limit?: number }) => {
      const query = new URLSearchParams();
      if (params?.role) query.append('role', params.role);
      if (params?.status) query.append('status', params.status);
      if (params?.search) query.append('search', params.search);
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      const qs = query.toString();
      const res = await request<any>(`/users${qs ? `?${qs}` : ''}`);
      return Array.isArray(res) ? res : (res?.users || []);
    },
    listPaginated: (params?: { role?: string; status?: string; search?: string; page?: number; limit?: number }) => {
      const query = new URLSearchParams();
      if (params?.role) query.append('role', params.role);
      if (params?.status) query.append('status', params.status);
      if (params?.search) query.append('search', params.search);
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      const qs = query.toString();
      return request<{ users: any[]; total: number; page: number; limit: number; totalPages: number }>(
        `/users${qs ? `?${qs}` : ''}`
      );
    },
    getById: (id: string) => request<any>(`/users/${id}`),
    updateRole: (id: string, role: string) =>
      request<any>(`/users/${id}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }),
    updateStatus: (id: string, status: string) =>
      request<any>(`/users/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      }),
    delete: (id: string) =>
      request<any>(`/users/${id}`, {
        method: 'DELETE',
      }),
  },

  // Leads
  leads: {
    getAll: (params?: { search?: string; filterSource?: string; email?: string }) => {
      const query = new URLSearchParams();
      if (params?.search) query.append('search', params.search);
      if (params?.filterSource) query.append('filterSource', params.filterSource);
      if (params?.email) query.append('email', params.email);
      const qs = query.toString();
      return request<any[]>(`/leads${qs ? `?${qs}` : ''}`);
    },
    getById: (id: string) => request<any>(`/leads/${id}`),
    create: (leadData: any) =>
      request<any>('/leads', {
        method: 'POST',
        body: JSON.stringify(leadData),
      }),
    update: (id: string, updates: any) =>
      request<any>(`/leads/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),
    assign: (id: string, assignment: { assignedCA?: string; dprAssignedTo?: string; consultationAssignedTo?: string; assignedBank?: string }) =>
      request<any>(`/leads/${id}/assignment`, {
        method: 'PUT',
        body: JSON.stringify(assignment),
      }),
    updateProgress: (id: string, progress: Record<string, boolean>) =>
      request<any>(`/leads/${id}/progress`, {
        method: 'PUT',
        body: JSON.stringify(progress),
      }),
    delete: (id: string) =>
      request<any>(`/leads/${id}`, {
        method: 'DELETE',
      }),
    clearAll: () =>
      request<any>('/leads/clear-all', {
        method: 'DELETE',
      }),
    requestPromoterFundAssistance: (data: any) =>
      request<any>('/leads/promoter-fund-assistance', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getJourneyTemplates: () => request<any[]>('/leads/journey-templates'),
    getJourney: (id: string) => request<any>(`/leads/${id}/journey`),
    updateJourney: (id: string, payload: any) =>
      request<any>(`/leads/${id}/journey`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
  },

  // Consultations & Consultant Introductions
  consultations: {
    create: (data: any) =>
      request<any>('/consultations', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getAll: () => request<any[]>('/consultations'),
    updateStatus: (id: string, status: string, feedback?: string) =>
      request<any>(`/consultations/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status, feedback }),
      }),
    getIntroductions: () => request<any[]>('/consultations/introductions'),
    createIntroduction: (data: any) =>
      request<any>('/consultations/introductions', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateIntroductionStatus: (id: string, data: { status?: string; callCenterStatus?: string; whatsappSharedToConsultant?: boolean }) =>
      request<any>(`/consultations/introductions/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify(data),
      }),
  },

  // Consultant Discovery Directory & Nearest Match
  consultants: {
    getDirectory: (params?: {
      projectLocation?: string;
      service?: string;
      city?: string;
      state?: string;
      sector?: string;
      includeProsync?: boolean;
    }) => {
      const query = new URLSearchParams();
      if (params?.projectLocation) query.append('projectLocation', params.projectLocation);
      if (params?.service) query.append('service', params.service);
      if (params?.city) query.append('city', params.city);
      if (params?.state) query.append('state', params.state);
      if (params?.sector) query.append('sector', params.sector);
      if (params?.includeProsync !== undefined) query.append('includeProsync', String(params.includeProsync));
      const qs = query.toString();
      return request<any>(`/ca-admin/consultants/nearest${qs ? `?${qs}` : ''}`);
    },
  },

  // Memberships & Payments
  payments: {
    getConfig: () => request<any>('/payments/config'),
    getMembershipSummary: (params?: { email?: string; mobile?: string }) => {
      const query = new URLSearchParams();
      if (params?.email) query.append('email', params.email);
      if (params?.mobile) query.append('mobile', params.mobile);
      const qs = query.toString();
      return request<any>(`/payments/membership-summary${qs ? `?${qs}` : ''}`);
    },
    createOrder: (data: any) =>
      request<any>('/payments/create-order', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    verifySignature: (data: any) =>
      request<any>('/payments/verify-signature', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getHistory: () => request<any[]>('/payments/history'),
    getHistoryForEmail: (email: string) =>
      request<any[]>(`/payments/history?email=${encodeURIComponent(email)}`),
    getOrderStatus: (orderId: string) => request<any>(`/payments/order-status/${encodeURIComponent(orderId)}`),
  },

  // Notifications
  notifications: {
    getAll: () => request<any[]>('/notifications'),
    create: (data: any) =>
      request<any>('/notifications', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    markAsRead: (id: string) =>
      request<any>(`/notifications/${id}/read`, {
        method: 'PATCH',
      }),
    markAllAsRead: () =>
      request<any>('/notifications/read-all', {
        method: 'PATCH',
      }),
    clearAll: () =>
      request<any>('/notifications/clear-all', {
        method: 'DELETE',
      }),
  },

  // Assessments & Underwriting
  assessments: {
    getQuota: (params?: {
      email?: string;
      mobile?: string;
      clientProjectId?: string;
      projectId?: string;
    }) => {
      const query = new URLSearchParams();
      if (params?.email) query.append('email', params.email);
      if (params?.mobile) query.append('mobile', params.mobile);
      if (params?.clientProjectId) query.append('clientProjectId', params.clientProjectId);
      if (params?.projectId) query.append('projectId', params.projectId);
      const qs = query.toString();
      return request<any>(`/assessments/quota${qs ? `?${qs}` : ''}`);
    },
    evaluate: (data: any) =>
      request<any>('/assessments/evaluate', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    quickCalc: (data: any) =>
      request<any>('/assessments/quick-calc', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getMyAssessments: () => request<any[]>('/assessments/my-assessments'),
    getAll: () => request<any[]>('/assessments/all'),
  },

  // Projects & CA Audits
  projects: {
    getAll: (params?: any) => {
      const query = new URLSearchParams(params || {}).toString();
      return request<any[]>(`/projects${query ? `?${query}` : ''}`);
    },
    getById: (id: string) => request<any>(`/projects/${id}`),
    create: (projectData: any) =>
      request<any>('/projects', {
        method: 'POST',
        body: JSON.stringify(projectData),
      }),
    update: (id: string, updates: any) =>
      request<any>(`/projects/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),
    updateAudit: (id: string, auditData: { status: string; caReviewNotes?: string; assignedCA?: string }) =>
      request<any>(`/projects/${id}/audit`, {
        method: 'PUT',
        body: JSON.stringify(auditData),
      }),
    delete: (id: string) =>
      request<any>(`/projects/${id}`, {
        method: 'DELETE',
      }),
  },

  // Contact Enquiries
  contact: {
    sendMessage: (data: {
      name?: string;
      fullName?: string;
      email: string;
      phone: string;
      company?: string;
      subject?: string;
      message: string;
    }) =>
      request<any>('/contact', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    getEnquiries: (params: Record<string, any> = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') query.append(k, String(v));
      });
      const qStr = query.toString();
      return request<any>(`/contact${qStr ? `?${qStr}` : ''}`);
    },
    getMessages: () => request<any>('/contact'),
    getEnquiryDetails: (id: string) => request<any>(`/contact/${id}`),
    updateEnquiry: (
      id: string,
      updates: { status?: string; notes?: string; assignedTo?: string; isArchived?: boolean }
    ) =>
      request<any>(`/contact/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates),
      }),
    updateStatus: (id: string, status: string, notes?: string) =>
      request<any>(`/contact/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status, notes }),
      }),
    deleteEnquiry: (id: string, permanent: boolean = false) =>
      request<any>(`/contact/${id}${permanent ? '?permanent=true' : ''}`, {
        method: 'DELETE',
      }),
  },

  documents: {
    listForProject: (leadId: string) => request<any[]>(`/documents/project/${leadId}`),
    upload: (leadId: string, category: string, file: File) => {
      const formData = new FormData();
      formData.append('leadId', leadId);
      formData.append('category', category);
      formData.append('file', file);
      return request<any>('/documents/upload', {
        method: 'POST',
        body: formData,
        headers: {},
      });
    },
    downloadUrl: (id: string, forceDownload = false) =>
      resolveApiUrl(`/documents/${id}/download${forceDownload ? '?download=1' : ''}`),
    downloadBlob: (id: string, forceDownload = false) =>
      fetchAuthenticatedBlob(`/documents/${id}/download${forceDownload ? '?download=1' : ''}`),
    delete: (id: string) =>
      request<{ deletedId: string; fileId: string | null }>(`/documents/${id}`, {
        method: 'DELETE',
      }),
  },

  // Industries & Services
  industries: {
    getAll: () => request<any[]>('/industries'),
    getBySlug: (slug: string) => request<any>(`/industries/${slug}`),
  },
  services: {
    getAll: () => request<any[]>('/services'),
    getBySlug: (slug: string) => request<any>(`/services/${slug}`),
  },

  // Dynamic Landing & Content Modules
  testimonials: {
    getAll: (industry?: string) => {
      const q = industry && industry !== 'All' ? `?industry=${encodeURIComponent(industry)}` : '';
      return request<any[]>(`/testimonials${q}`);
    },
  },
  stats: {
    getAll: () => request<any[]>('/stats'),
  },
  blogs: {
    getAll: () => request<any[]>('/blogs'),
    getBySlug: (slug: string) => request<any>(`/blogs/${slug}`),
  },
  faqs: {
    getAll: () => request<any[]>('/faqs'),
  },

  // CA Admin & Consultant Discovery
  caAdmin: {
    authenticate: (credentials: { email: string; password: string }) =>
      request<any>('/ca-admin/auth', {
        method: 'POST',
        body: JSON.stringify(credentials),
      }),
    getReports: () => request<any>('/ca-admin/reports'),
    getProfiles: async (params?: { sourceTag?: string; status?: string; search?: string; page?: number; limit?: number }) => {
      const query = new URLSearchParams();
      if (params?.sourceTag) query.append('sourceTag', params.sourceTag);
      if (params?.status) query.append('status', params.status);
      if (params?.search) query.append('search', params.search);
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      const qs = query.toString();
      const res = await request<any>(`/ca-admin/profiles${qs ? `?${qs}` : ''}`);
      return Array.isArray(res) ? res : (res?.profiles || []);
    },
    getProfilesPaginated: (params?: { sourceTag?: string; status?: string; search?: string; page?: number; limit?: number }) => {
      const query = new URLSearchParams();
      if (params?.sourceTag) query.append('sourceTag', params.sourceTag);
      if (params?.status) query.append('status', params.status);
      if (params?.search) query.append('search', params.search);
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      const qs = query.toString();
      return request<{ profiles: any[]; total: number; page: number; limit: number; totalPages: number }>(
        `/ca-admin/profiles${qs ? `?${qs}` : ''}`
      );
    },
    updateProfile: (profileId: string, payload: any) =>
      request<any>(`/ca-admin/profiles/${profileId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    createProfile: (payload: any) =>
      request<any>('/ca-admin/profiles', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    checkDuplicate: (payload: { email?: string; phone?: string; membershipNumber?: string }) =>
      request<any>('/ca-admin/cards/check-duplicate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    sendClaimInvitation: (profileId: string) =>
      request<any>(`/ca-admin/profiles/${profileId}/claim-invitation`, {
        method: 'POST',
      }),
    verifyClaim: (token: string) =>
      request<any>(`/ca-admin/verify-claim?token=${encodeURIComponent(token)}`),
    activateProfile: (payload: any) =>
      request<any>('/ca-admin/activate-profile', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    getTemplates: () => request<any>('/ca-admin/templates'),
    updateTemplate: (typeEndpoint: 'claim-invitation' | 'activation-confirmation', payload: { subject: string; html: string }) =>
      request<any>(`/ca-admin/templates/${typeEndpoint}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    getNearestConsultants: (projectLocation: string) =>
      request<any>(`/ca-admin/consultants/nearest?projectLocation=${encodeURIComponent(projectLocation)}`),
  },

  // Visitor Telemetry
  visitors: {
    track: (payload: { sessionId: string; path: string; userEmail?: string }) =>
      request<any>('/visitors/track', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  },
};

export const apiClient = api;
export default api;
