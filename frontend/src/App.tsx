import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Shell from "./components/Shell";
import { Loading } from "./components/ui";
import Account from "./pages/Account";
import Admin from "./pages/Admin";
import Advice from "./pages/Advice";
import { Forgot, Login, Register, Reset, Verify } from "./pages/AuthPages";
import CheckInPage from "./pages/CheckInPage";
import Diary from "./pages/Diary";
import ForecastPage from "./pages/ForecastPage";
import Landing from "./pages/Landing";
import Notifications from "./pages/Notifications";
import Onboarding from "./pages/Onboarding";
import PlanPage from "./pages/PlanPage";
import Today from "./pages/Today";

function Private({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { me, ready } = useAuth();
  if (!ready) return <div className="landing"><Loading /></div>;
  if (!me) return <Navigate to="/login" replace />;
  if (admin && me.role !== "ADMIN") return <Navigate to="/today" replace />;
  return <>{children}</>;
}

function NeedsPlan({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  if (me && !me.has_active_plan && me.role !== "ADMIN") return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />
      <Route path="/verify" element={<Verify />} />
      <Route path="/forgot" element={<Forgot />} />
      <Route path="/reset" element={<Reset />} />
      <Route path="/onboarding" element={<Private><Onboarding /></Private>} />
      <Route element={<Private><Shell /></Private>}>
        <Route path="/today" element={<NeedsPlan><Today /></NeedsPlan>} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/diary" element={<Diary />} />
        <Route path="/checkin" element={<CheckInPage />} />
        <Route path="/checkin/:id" element={<CheckInPage />} />
        <Route path="/forecast" element={<ForecastPage />} />
        <Route path="/advice" element={<Advice />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/account" element={<Account />} />
        <Route path="/admin" element={<Private admin><Admin /></Private>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
