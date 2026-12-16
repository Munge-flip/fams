import { Navigate, Route, Routes } from 'react-router-dom';
import VerificationProfile from './pages/profile/VerificationProfile';
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards';
import AdminLayout from './components/AdminLayout';
import Login from './pages/auth/Login';
import Register from './pages/auth/Register';
import RegisterBarangay from './pages/auth/RegisterBarangay';
import Landing from './pages/Landing';
import Pricing from './pages/Pricing';
import Dashboard from './pages/dashboard/Dashboard';
import Programs from './pages/programs/Programs';
import Apply from './pages/apply/Apply';
import Applications from './pages/applications/Applications';
import ApplicationDetail from './pages/applications/ApplicationDetail';
import Profile from './pages/profile/Profile';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminPrograms from './pages/admin/AdminPrograms';
import AdminApplications from './pages/admin/AdminApplications';
import AdminApplicationDetail from './pages/admin/AdminApplicationDetail';
import AdminUsers from './pages/admin/AdminUsers';
import AdminUserDetail from './pages/admin/AdminUserDetail';
import AdminProgramBeneficiaries from './pages/admin/AdminProgramBeneficiaries';
import AdminSubscription from './pages/admin/AdminSubscription';
import Settings from './pages/settings/Settings';

export default function App() {
  return (
    <>
      <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/" element={<Landing />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/register-barangay" element={<RegisterBarangay />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/apply" element={<Apply />} />
        <Route path="/applications" element={<Applications />} />
        <Route path="/applications/:id" element={<ApplicationDetail />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings withBottomNav />} />
        <Route path="/verification-profile" element={<VerificationProfile />} />
      </Route>
      <Route element={<ProtectedRoute adminOnly />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="programs" element={<AdminPrograms />} />
          <Route path="programs/:programId/beneficiaries" element={<AdminProgramBeneficiaries />} />
          <Route path="applications" element={<AdminApplications />} />
          <Route path="applications/:id" element={<AdminApplicationDetail />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="users/:id" element={<AdminUserDetail />} />
          <Route path="subscription" element={<AdminSubscription />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </>
  );
}
