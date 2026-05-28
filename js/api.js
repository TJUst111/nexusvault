// ═══════════════════════════════════════
// NexusVault — API Client
// Centralized HTTP client with JWT auth & Supabase support
// ═══════════════════════════════════════

const NexusVaultAPI = (() => {
  let accessToken = null;
  let config = null;
  let supabaseClient = null;
  let initPromise = null;

  /**
   * Initialize configuration and Supabase client if not in demo mode
   */
  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        const res = await fetch('/api/config');
        const data = await res.json();
        config = data;
        if (!config.usingDemo && window.supabase) {
          const { createClient } = window.supabase;
          supabaseClient = createClient(config.supabaseUrl, config.supabaseAnonKey);
        }
        return config;
      } catch (err) {
        console.error('Failed to load api config:', err);
        config = { usingDemo: true };
        return config;
      }
    })();
    return initPromise;
  }

  /**
   * Set the access token (after login/refresh)
   */
  function setToken(token) {
    accessToken = token;
  }

  /**
   * Get current access token
   */
  function getToken() {
    return accessToken;
  }

  /**
   * Clear the access token (logout)
   */
  function clearToken() {
    accessToken = null;
  }

  /**
   * Internal fetch wrapper with auth headers and error handling
   */
  async function request(url, options = {}) {
    await init();
    
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers
    };

    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    const configObj = {
      ...options,
      headers,
      credentials: 'include' // Include cookies for refresh token (needed for demo mode)
    };

    try {
      let response = await fetch(url, configObj);

      // If 401 and we have a token, try refreshing
      if (response.status === 401 && accessToken) {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          // Retry original request with new token
          headers['Authorization'] = `Bearer ${accessToken}`;
          response = await fetch(url, { ...configObj, headers });
        } else {
          // Refresh failed — redirect to login
          handleAuthFailure();
          throw new Error('Session expired. Please log in again.');
        }
      }

      const data = await response.json();

      if (!response.ok) {
        throw { status: response.status, message: data.message || 'Request failed', details: data.details };
      }

      return data;
    } catch (err) {
      if (err.status) throw err;
      throw { status: 0, message: err.message || 'Network error' };
    }
  }

  /**
   * Register a user using local API (demo) or Supabase client (prod)
   */
  async function register(email, password, fullName) {
    const cfg = await init();
    if (cfg.usingDemo) {
      return post('/api/auth/register', { email, password, full_name: fullName });
    } else {
      if (!supabaseClient) throw new Error('Supabase client not initialized');
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName
          }
        }
      });
      if (error) throw error;
      return {
        data: {
          user: {
            id: data.user.id,
            email: data.user.email,
            full_name: fullName
          },
          accessToken: data.session?.access_token || null,
          requiresVerification: !data.session
        }
      };
    }
  }

  /**
   * Log in a user using local API (demo) or Supabase client (prod)
   */
  async function login(email, password) {
    const cfg = await init();
    if (cfg.usingDemo) {
      return post('/api/auth/login', { email, password });
    } else {
      if (!supabaseClient) throw new Error('Supabase client not initialized');
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;

      setToken(data.session.access_token);

      try {
        const profileRes = await get('/api/user/profile');
        return {
          data: {
            user: profileRes.data,
            accessToken: data.session.access_token
          }
        };
      } catch (profileErr) {
        return {
          data: {
            user: {
              id: data.user.id,
              email: data.user.email,
              full_name: data.user.user_metadata?.full_name || 'User',
              kyc_status: 'pending'
            },
            accessToken: data.session.access_token
          }
        };
      }
    }
  }

  /**
   * Refresh the access token using httpOnly refresh cookie (demo) or Supabase session (prod)
   */
  async function refreshAccessToken() {
    const cfg = await init();
    if (cfg.usingDemo) {
      try {
        const response = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include'
        });

        if (!response.ok) return false;

        const data = await response.json();
        if (data.data && data.data.accessToken) {
          accessToken = data.data.accessToken;
          // Update stored user info
          if (data.data.user) {
            sessionStorage.setItem('nv_user', JSON.stringify(data.data.user));
          }
          return true;
        }
        return false;
      } catch {
        return false;
      }
    } else {
      if (!supabaseClient) return false;
      const { data: { session }, error } = await supabaseClient.auth.getSession();
      if (error || !session) return false;
      accessToken = session.access_token;
      return true;
    }
  }

  /**
   * Handle auth failure — clear state and redirect
   */
  function handleAuthFailure() {
    accessToken = null;
    sessionStorage.removeItem('nv_user');
    const path = window.location.pathname;
    if (!path.includes('login') && !path.includes('register') && !path.includes('index')) {
      window.location.href = '/login.html';
    }
  }

  /**
   * GET request
   */
  function get(url) {
    return request(url, { method: 'GET' });
  }

  /**
   * POST request
   */
  function post(url, body) {
    return request(url, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  /**
   * PUT request
   */
  function put(url, body) {
    return request(url, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  /**
   * DELETE request
   */
  function del(url) {
    return request(url, { method: 'DELETE' });
  }

  /**
   * Logout — clear tokens and redirect
   */
  async function logout() {
    const cfg = await init();
    if (cfg.usingDemo) {
      try {
        await post('/api/auth/logout', {});
      } catch {
        // Logout even if API fails
      }
    } else {
      if (supabaseClient) {
        try {
          await supabaseClient.auth.signOut();
        } catch (err) {
          console.error('Supabase signout error:', err);
        }
      }
    }
    clearToken();
    sessionStorage.removeItem('nv_user');
    window.location.href = '/login.html';
  }

  /**
   * Check if user is authenticated
   * Tries to restore session from refresh token if no access token
   */
  async function checkAuth() {
    const cfg = await init();
    if (cfg.usingDemo) {
      if (accessToken) return true;
      const refreshed = await refreshAccessToken();
      return refreshed;
    } else {
      if (!supabaseClient) return false;
      const { data: { session }, error } = await supabaseClient.auth.getSession();
      if (error || !session) return false;

      accessToken = session.access_token;

      // Ensure local user profile is synced
      if (!sessionStorage.getItem('nv_user')) {
        try {
          const profileRes = await get('/api/user/profile');
          sessionStorage.setItem('nv_user', JSON.stringify(profileRes.data));
        } catch (e) {
          sessionStorage.setItem('nv_user', JSON.stringify({
            id: session.user.id,
            email: session.user.email,
            full_name: session.user.user_metadata?.full_name || 'User',
            kyc_status: 'pending'
          }));
        }
      }
      return true;
    }
  }

  /**
   * Get stored user info
   */
  function getUser() {
    try {
      return JSON.parse(sessionStorage.getItem('nv_user'));
    } catch {
      return null;
    }
  }

  // Public API
  return {
    get,
    post,
    put,
    delete: del,
    register,
    login,
    setToken,
    getToken,
    clearToken,
    logout,
    checkAuth,
    getUser,
    refreshAccessToken,
    init
  };
})();

// Make available globally
window.NexusVaultAPI = NexusVaultAPI;
