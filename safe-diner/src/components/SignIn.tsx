import { ShieldCheck } from 'lucide-react';
import { isFirebaseConfigured } from '../lib/firebase';

export default function SignIn({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="signin">
      <div className="signin-card">
        <div className="signin-icon">
          <ShieldCheck size={34} strokeWidth={2} />
        </div>
        <h1>Safe Diner</h1>
        <p className="muted">
          Springfield restaurants, ranked by county health inspections and what you like to eat.
        </p>
        <button className="btn btn-primary btn-lg" onClick={onSignIn}>
          {isFirebaseConfigured ? 'Continue with Google' : 'Try the demo'}
        </button>
      </div>
    </div>
  );
}
