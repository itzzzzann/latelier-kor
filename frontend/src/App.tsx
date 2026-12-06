import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import Shell from "./components/Shell";
import { Loading } from "./components/ui";
import Account from "./pages/Account";
import Admin from "./pages/Admin";
import { Forgot, Login, Register, Reset, Verify } from "./pages/AuthPages";
import CheckInPage from "./pages/CheckInPage";
import Feedback from "./pages/Feedback";
import Landing from "./pages/Landing";
import Onboarding from "./pages/Onboarding";
import PlanPage from "./pages/PlanPage";
import Progress from "./pages/Progress";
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
        <Route path="/progress" element={<Progress />} />
        <Route path="/checkin" element={<CheckInPage />} />
        <Route path="/checkin/:id" element={<CheckInPage />} />
        <Route path="/profile" element={<Account />} />
        <Route path="/feedback" element={<Feedback />} />
        {/* старі адреси зі сповіщень і листів */}
        <Route path="/forecast" element={<Navigate to="/progress" replace />} />
        <Route path="/advice" element={<Navigate to="/progress?tab=advice" replace />} />
        <Route path="/diary" element={<Navigate to="/today" replace />} />
        <Route path="/notifications" element={<Navigate to="/today" replace />} />
        <Route path="/account" element={<Navigate to="/profile" replace />} />
        <Route path="/admin" element={<Private admin><Admin /></Private>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
