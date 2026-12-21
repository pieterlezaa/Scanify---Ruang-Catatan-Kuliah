import { supabase, data } from './supabaseClient.js';

const redirectTo = () => window.location.origin;
export const auth = {
  session: () => data(supabase.auth.getSession()),
  subscribe: callback => supabase.auth.onAuthStateChange(callback).data.subscription,
  register: (full_name, email, password) => data(supabase.auth.signUp({
    email, password, options: { data: { full_name }, emailRedirectTo: redirectTo() },
  })),
  login: (email, password) => data(supabase.auth.signInWithPassword({ email, password })),
  verify: (token_hash, type) => data(supabase.auth.verifyOtp({ token_hash, type })),
  forgot: email => data(supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo() })),
  resend: email => data(supabase.auth.resend({ email, type: 'signup', options: { emailRedirectTo: redirectTo() } })),
  password: (password, currentPassword) => data(supabase.auth.updateUser({ password, ...(currentPassword ? { currentPassword } : {}) })),
  logout: () => data(supabase.auth.signOut({ scope: 'local' })),
};
