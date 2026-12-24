import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import useAuthStore from './store/authStore';
import Layout from './components/Layout';
import { Loading } from './components/ui';
import Login from './pages/Login';
import Matches from './pages/Matches';
import Match from './pages/Match';
import Team from './pages/Team';
import Picks from './pages/Picks';
import Simulate from './pages/Simulate';
import Coupons from './pages/Coupons';
import Settings from './pages/Settings';

export default function App() {
  const { user, loading, checkSession } = useAuthStore();

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  if (!user) return loading ? <Loading /> : <Login />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Matches />} />
        <Route path="/match/:id" element={<Match />} />
        <Route path="/team/:id" element={<Team />} />
        <Route path="/picks" element={<Picks />} />
        <Route path="/simulate" element={<Simulate />} />
        <Route path="/coupons" element={<Coupons />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
