import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isFirebaseConfigured, signInWithGoogle, signOutUser } from '../firebase';
import type { AppUser } from '../../types';

const DEMO_KEY = 'safe_diner_demo_user';
const DEMO_USER: AppUser = { uid: 'demo', displayName: 'Demo diner', isDemo: true };

export function useAuth() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth) {
      setUser(localStorage.getItem(DEMO_KEY) ? DEMO_USER : null);
      setLoading(false);
      return;
    }
    return onAuthStateChanged(auth, (u) => {
      setUser(u ? { uid: u.uid, displayName: u.displayName, email: u.email, isDemo: false } : null);
      setLoading(false);
    });
  }, []);

  const signIn = async () => {
    if (isFirebaseConfigured) {
      await signInWithGoogle();
    } else {
      localStorage.setItem(DEMO_KEY, '1');
      setUser(DEMO_USER);
    }
  };

  const signOut = async () => {
    localStorage.removeItem(DEMO_KEY);
    setUser(null);
    await signOutUser();
  };

  return { user, loading, signIn, signOut };
}
