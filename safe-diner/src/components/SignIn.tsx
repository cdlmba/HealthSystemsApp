import { useState } from 'react';
import { LogIn } from 'lucide-react';
import Logo from './Logo';
import { isFirebaseConfigured, signInWithGoogle } from '../lib/firebase';

export default function SignIn() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setPending(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Safe Diner sign-in failed:', err);
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="min-h-[100dvh] flex items-center justify-center p-6 bg-cream">
      <div className="w-full max-w-sm rounded-3xl bg-white p-10 text-center shadow-xl shadow-orange-900/5 ring-1 ring-orange-100">
        <Logo className="mx-auto mb-6 h-20 w-20 drop-shadow-sm" />
        <h1 className="text-3xl font-bold tracking-tight text-ink">Safe Diner</h1>
        <p className="mt-2 text-sm text-ink-muted">Eat out with confidence.</p>

        <div className="my-8 h-px bg-orange-100" />

        {isFirebaseConfigured ? (
          <button
            type="button"
            onClick={handleSignIn}
            disabled={pending}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand font-semibold text-white transition-colors hover:bg-brand-dark disabled:opacity-60"
          >
            <LogIn className="h-5 w-5" />
            {pending ? 'Signing in…' : 'Sign in with Google'}
          </button>
        ) : (
          <p className="rounded-xl bg-brand-soft p-4 text-left text-sm text-brand-dark">
            Sign-in isn't available yet: Safe Diner's Firebase project hasn't been configured. Add its
            web app config to <code className="font-mono">safe-diner/.env.local</code>.
          </p>
        )}

        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
