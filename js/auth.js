import { getSupabaseClient } from './supabase.js';

/**
 * Verifies that the authenticated user has an authorized entry in public.admin_profiles.
 */
export async function verifyAdminProfile(supabase, userId) {
  if (!supabase || !userId) return null;

  const { data, error } = await supabase
    .from('admin_profiles')
    .select('id, email, role, created_at')
    .eq('id', userId)
    .in('role', ['admin', 'super_admin'])
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Failed to verify administrator privileges.');
  }
  return data;
}

/**
 * Signs in with email and password via Supabase Auth and verifies admin_profiles authorization.
 */
export async function signInAdmin(email, password) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase credentials are not configured.');
  }

  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Please enter both your email address and password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) {
    throw new Error(error.message || 'Authentication failed. Check your email and password.');
  }

  if (!data?.user) {
    throw new Error('Unable to establish an authenticated session.');
  }

  try {
    const profile = await verifyAdminProfile(supabase, data.user.id);
    if (!profile) {
      await supabase.auth.signOut();
      throw new Error(
        'Access denied: Your account is not listed as an authorized administrator in admin_profiles.'
      );
    }
    return { user: data.user, profile, session: data.session };
  } catch (err) {
    await supabase.auth.signOut();
    throw err;
  }
}

/**
 * Checks current Supabase session and validates admin role on page load.
 */
export async function getVerifiedAdminSession() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !sessionData?.session) {
    return null;
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData?.user) {
    return null;
  }

  try {
    const profile = await verifyAdminProfile(supabase, userData.user.id);
    if (!profile) {
      await supabase.auth.signOut();
      return null;
    }
    return { user: userData.user, profile, session: sessionData.session };
  } catch {
    return null;
  }
}

/**
 * Signs out the current administrator.
 */
export async function signOutAdmin() {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message || 'Failed to sign out.');
  }
}

/**
 * Subscribes to Supabase auth state changes.
 */
export function subscribeAuthChanges(callback) {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return data?.subscription || null;
}
