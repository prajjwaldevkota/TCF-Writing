const KNOWN_USERS_STORAGE_KEY = 'tcf_known_users_list';

export function recordUserEmail(email: string): void {
  if (!email || !email.includes('@')) return;
  const normalized = email.trim().toLowerCase();
  try {
    const stored = JSON.parse(localStorage.getItem(KNOWN_USERS_STORAGE_KEY) || '[]');
    const users = Array.isArray(stored) ? stored : [];
    if (!users.includes(normalized)) {
      localStorage.setItem(KNOWN_USERS_STORAGE_KEY, JSON.stringify([...users, normalized]));
    }
  } catch { /* The local email list is optional. */ }
}
