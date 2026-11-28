import { createClient } from '@supabase/supabase-js';

const STORAGE_URL_KEY = 'https://tmeziwqrnxjbjarwzzpb.supabase.co';
const STORAGE_ANON_KEY = 'sb_publishable_2HWEs1EYEczjFmXsktuQUg_zWS1yiIM';

export const APPLICANT_BUCKET = 'applicant-images';

let cachedClient = null;
let cachedSignature = '';

/**
 * Escapes HTML special characters to prevent XSS when rendering safe markup.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Allows only safe http(s) or relative root asset URLs.
 */
export function sanitizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Extracts 1-2 uppercase initials from a full name for clean avatar fallbacks.
 */
export function getInitials(name) {
  if (!name || typeof name !== 'string') return 'CA';
  const cleaned = name.replace(/^Demo Applicant\s*[—-]\s*/i, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Inspects a JWT-style Supabase key client-side to block accidental service_role input.
 */
function isServiceRoleKey(key) {
  if (!key || typeof key !== 'string') return false;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64);
    const payload = JSON.parse(json);
    return payload && payload.role === 'service_role';
  } catch {
    return false;
  }
}

/**
 * Reads Supabase configuration from localStorage overrides or Vite env variables.
 */
export function getSupabaseConfig() {
  let savedUrl = '';
  let savedKey = '';

  try {
    savedUrl = (window.localStorage.getItem(STORAGE_URL_KEY) || '').trim();
    savedKey = (window.localStorage.getItem(STORAGE_ANON_KEY) || '').trim();
  } catch {
    // Storage access unavailable
  }

  const envUrl = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
  const envKey = (import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();

  const validEnvUrl = envUrl && !envUrl.includes('YOUR_PROJECT_ID') ? envUrl : '';
  const validEnvKey = envKey && !envKey.includes('YOUR_SUPABASE_ANON_KEY') ? envKey : '';

  return {
    url: savedUrl || validEnvUrl,
    anonKey: savedKey || validEnvKey,
    source: savedUrl && savedKey ? 'browser' : validEnvUrl && validEnvKey ? 'env' : 'none',
  };
}

export function isSupabaseConfigured() {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url && anonKey);
}

/**
 * Validates and persists Supabase Project URL and public anon/publishable key.
 */
export function saveSupabaseConfig(url, anonKey) {
  const cleanUrl = (url || '').trim().replace(/\/+$/, '');
  const cleanKey = (anonKey || '').trim();

  if (!cleanUrl || !cleanKey) {
    throw new Error('Both Supabase Project URL and Anon / Publishable Key are required.');
  }

  let parsed;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    throw new Error('Please enter a valid Supabase Project URL (e.g. https://xyz.supabase.co).');
  }

  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error('Supabase Project URL must use HTTPS.');
  }

  if (isServiceRoleKey(cleanKey)) {
    throw new Error(
      'Security Warning: Never enter a service_role key in the browser. Use your public anon or publishable key only.'
    );
  }

  window.localStorage.setItem(STORAGE_URL_KEY, cleanUrl);
  window.localStorage.setItem(STORAGE_ANON_KEY, cleanKey);
  cachedClient = null;
  cachedSignature = '';
}

export function clearSupabaseConfig() {
  try {
    window.localStorage.removeItem(STORAGE_URL_KEY);
    window.localStorage.removeItem(STORAGE_ANON_KEY);
  } catch {
    // Ignore storage errors
  }
  cachedClient = null;
  cachedSignature = '';
}

/**
 * Returns a memoized Supabase JS client or null if not yet configured.
 */
export function getSupabaseClient() {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey) return null;

  const signature = `${url}::${anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 5,
      },
    },
  });
  cachedSignature = signature;
  return cachedClient;
}

/**
 * Formats an ISO timestamp into a clean human-readable date string.
 */
export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Normalizes status values and returns display metadata.
 */
export function getStatusMeta(status) {
  const normalized = (status || 'pending').toLowerCase();
  if (normalized === 'confirmed') {
    return { key: 'confirmed', label: 'Confirmed', symbol: '✓' };
  }
  if (normalized === 'rejected') {
    return { key: 'rejected', label: 'Rejected', symbol: '✕' };
  }
  return { key: 'pending', label: 'Pending', symbol: '•' };
}
