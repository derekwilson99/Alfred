import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ApiError, api } from './api';
import { Icon, type IconName, Loading } from './components/ui';
import { CheckEmail, ConfirmEmail, ForgotPassword, Join, NewHousehold, ResetPassword, SignIn, SignUp } from './pages/Account';
import { CalendarPage } from './pages/Calendar';
import { GroceriesPage } from './pages/Groceries';
import { HouseholdPage } from './pages/Household';
import { EditRecipePage, NewRecipePage, RecipePage, RecipesPage } from './pages/Recipes';

export interface Me {
  user: {
    id: number; name: string; email: string; emailConfirmed: boolean;
    /** Only while unconfirmed. */
    confirmationSent?: boolean; linksArePrinted?: boolean;
  };
  household: { name: string; isOwner: boolean; today: string } | null;
}

const NAV: [string, string, IconName][] = [
  ['/', 'Calendar', 'calendar'], ['/recipes', 'Recipes', 'recipes'],
  ['/groceries', 'Groceries', 'groceries'], ['/household', 'Household', 'household'],
];

export function App() {
  const [me, setMe] = useState<Me | null | undefined>();
  const [error, setError] = useState<string>();
  const { pathname } = useLocation();
  const refresh = useCallback(async () => {
    setError(undefined);
    try { setMe(await api<Me>('GET', '/me')); } catch (e) {
      if ((e as ApiError).status === 401) setMe(null); else setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const signedOut = () => setMe(null);
    window.addEventListener('signed-out', signedOut);
    return () => window.removeEventListener('signed-out', signedOut);
  }, [refresh]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  if (me === undefined) return <main className="narrow"><Loading error={error} retry={refresh} /></main>;

  if (!me?.household || /^\/(join|reset|confirm)\//.test(pathname)) {
    const waiting = me && !me.user.emailConfirmed;
    return (
      <main className="narrow">
        <Link to="/" className="brand"><img src="/icon.svg" alt="" width="32" height="32" />Alfred</Link>
        <Routes>
          <Route path="/join/:token" element={waiting ? <CheckEmail me={me} refresh={refresh} /> : <Join me={me} refresh={refresh} />} />
          <Route path="/confirm/:token" element={<ConfirmEmail me={me} refresh={refresh} />} />
          <Route path="/reset/:token" element={<ResetPassword refresh={refresh} />} />
          {waiting ? <Route path="*" element={<CheckEmail me={me} refresh={refresh} />} /> : me ? <Route path="*" element={<NewHousehold me={me} refresh={refresh} />} /> : <>
            <Route path="/forgot" element={<ForgotPassword />} />
            <Route path="/signup" element={<SignUp refresh={refresh} />} />
            <Route path="*" element={<SignIn refresh={refresh} />} />
          </>}
        </Routes>
      </main>
    );
  }
  return (
    <div className="shell">
      <nav aria-label="Main">
        <Link to="/" className="brand" aria-label="Alfred home"><img src="/icon.svg" alt="" width="28" height="28" /><span>{me.household.name}</span></Link>
        <ul>{NAV.map(([to, label, icon]) => (
          <li key={to}><NavLink to={to} end={to === '/'}><Icon name={icon} />{label}</NavLink></li>
        ))}</ul>
      </nav>
      <main>
        <Routes>
          <Route path="/" element={<CalendarPage today={me.household.today} />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/new" element={<NewRecipePage />} />
          <Route path="/recipes/:id" element={<RecipePage />} />
          <Route path="/recipes/:id/edit" element={<EditRecipePage />} />
          <Route path="/groceries" element={<GroceriesPage />} />
          <Route path="/household" element={<HouseholdPage me={me} refresh={refresh} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}
