import { LogOut } from 'lucide-react';
import Logo from './components/Logo';
import SignIn from './components/SignIn';
import { useAuth } from './lib/useAuth';
import { signOutOfSafeDiner } from './lib/firebase';

export default function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-cream">
        <Logo className="h-16 w-16 animate-pulse" />
      </div>
    );
  }

  if (!user) return <SignIn />;

  return (
    <div className="min-h-[100dvh] bg-cream">
      <header className="flex h-14 items-center justify-between border-b border-orange-100 bg-white px-4">
        <div className="flex items-center gap-2.5">
          <Logo className="h-8 w-8" />
          <span className="text-lg font-bold tracking-tight">Safe Diner</span>
        </div>
        <button
          type="button"
          onClick={() => signOutOfSafeDiner()}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand-dark"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </header>
      <main className="mx-auto max-w-xl p-6">
        <h2 className="text-2xl font-bold tracking-tight">
          Welcome{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">Signed in as {user.email}</p>
      </main>
    </div>
  );
}
