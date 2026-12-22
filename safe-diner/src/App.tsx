import { useEffect, useMemo, useState } from 'react';
import { ListChecks, LogOut, Plus, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { useAuth } from './lib/hooks/useAuth';
import { useOnline } from './lib/hooks/useOnline';
import { useInspections } from './lib/hooks/useInspections';
import { RatingSyncError, useRestaurants, type RestaurantDraft } from './lib/hooks/useRestaurants';
import { useRatings } from './lib/hooks/useRatings';
import { useFlagNotifications } from './lib/hooks/useFlagNotifications';
import { isFirebaseConfigured } from './lib/firebase';
import { rankRestaurants } from './lib/restaurants';
import type { InspectedEstablishment, Restaurant } from './types';
import SignIn from './components/SignIn';
import Recommendations from './components/Recommendations';
import WeeklyReports from './components/WeeklyReports';
import Preferences from './components/Preferences';
import RestaurantForm from './components/RestaurantForm';
import SourceNote from './components/SourceNote';

type Tab = 'for-you' | 'this-week' | 'preferences';

const TABS: { value: Tab; label: string; icon: typeof Sparkles }[] = [
  { value: 'for-you', label: 'For You', icon: Sparkles },
  { value: 'this-week', label: 'This Week', icon: ListChecks },
  { value: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
];

type FormState = { restaurant?: Restaurant; establishment?: InspectedEstablishment } | null;

export default function App() {
  const { user, loading, signIn, signOut } = useAuth();
  const { restaurants, preferences, saveRestaurant, deleteRestaurant, savePreferences } = useRestaurants(user);
  const linkedIds = useMemo(
    () => restaurants.map((r) => r.establishmentId).filter((id): id is string => Boolean(id)),
    [restaurants],
  );
  const inspections = useInspections(user, linkedIds);
  const ratings = useRatings(user, restaurants);
  const online = useOnline();
  const [tab, setTab] = useState<Tab>('for-you');
  const [form, setForm] = useState<FormState>(null);

  const asOf = useMemo(
    () => (inspections.status ? new Date(inspections.status.updatedAt) : new Date()),
    [inspections.status],
  );
  const flagNotifications = useFlagNotifications(
    user,
    restaurants,
    inspections.establishments,
    asOf,
    inspections.loading,
  );
  const ranked = useMemo(
    () => rankRestaurants(restaurants, inspections.establishments, preferences, asOf),
    [restaurants, inspections.establishments, preferences, asOf],
  );
  const savedIds = useMemo(() => new Set(linkedIds), [linkedIds]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  if (loading) return <div className="splash">Safe Diner</div>;
  if (!user) return <SignIn onSignIn={() => signIn().catch((e) => toast.error(e.message))} />;

  const handleSave = async (draft: RestaurantDraft) => {
    try {
      await saveRestaurant(draft);
      if (draft.establishmentId) await inspections.requestBackfill(draft.establishmentId).catch(() => {});
      toast.success(draft.id ? 'Restaurant updated' : 'Restaurant added');
      setForm(null);
    } catch (e: any) {
      if (e instanceof RatingSyncError) {
        toast.warning(`Saved, but your rating couldn't be shared: ${e.message}`);
        setForm(null);
        return;
      }
      toast.error(`Couldn't save: ${e.message}`);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteRestaurant(id);
      toast.success('Restaurant removed');
      setForm(null);
    } catch (e: any) {
      if (e instanceof RatingSyncError) {
        toast.warning(`Removed, but your shared rating couldn't be cleared: ${e.message}`);
        setForm(null);
        return;
      }
      toast.error(`Couldn't remove: ${e.message}`);
    }
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <ShieldCheck size={22} strokeWidth={2.2} />
          <span>Safe Diner</span>
        </div>
        <div className="header-actions">
          <button className="btn btn-primary btn-sm" onClick={() => setForm({})}>
            <Plus size={16} /> Add
          </button>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {!online && <div className="banner banner-offline">You're offline. Showing your saved data.</div>}
      {!isFirebaseConfigured && (
        <div className="banner">Demo mode: your restaurants are saved on this device only.</div>
      )}

      <main className="content">
        {tab === 'for-you' && (
          <Recommendations
            ranked={ranked}
            preferences={preferences}
            ratings={ratings}
            onAdd={() => setForm({})}
            onEdit={(restaurant) => setForm({ restaurant })}
            onBrowse={() => setTab('this-week')}
          />
        )}
        {tab === 'this-week' && (
          <WeeklyReports
            establishments={Object.values(inspections.establishments)}
            asOf={asOf}
            loading={inspections.loading}
            error={inspections.error}
            savedIds={savedIds}
            onAdd={(establishment) => setForm({ establishment })}
          />
        )}
        {tab === 'preferences' && (
          <Preferences
            preferences={preferences}
            userEmail={user.email ?? undefined}
            browserAlerts={{
              supported: flagNotifications.browserSupported,
              permission: flagNotifications.permission,
              enabled: flagNotifications.browserAlertsEnabled,
              onToggle: flagNotifications.toggleBrowserAlerts,
            }}
            onSave={async (draft) => {
              try {
                await savePreferences(draft);
                toast.success('Preferences saved');
              } catch (e: any) {
                toast.error(`Couldn't save: ${e.message}`);
              }
            }}
          />
        )}
        <SourceNote status={inspections.status} />
      </main>

      <nav className="tab-bar" aria-label="Main navigation">
        {TABS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            className={`tab${tab === value ? ' tab-active' : ''}`}
            aria-current={tab === value ? 'page' : undefined}
            onClick={() => setTab(value)}
          >
            <Icon size={20} strokeWidth={tab === value ? 2.25 : 1.75} />
            {label}
          </button>
        ))}
      </nav>

      {form && (
        <RestaurantForm
          restaurant={form.restaurant}
          establishment={form.establishment}
          establishments={inspections.establishments}
          ratings={ratings}
          search={inspections.search}
          onSave={handleSave}
          onDelete={handleDelete}
          onClose={() => setForm(null)}
        />
      )}
      <Toaster position="top-center" />
    </div>
  );
}
