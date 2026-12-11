import { createBrowserRouter, Navigate, RouterProvider, type RouteObject } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppLayout } from './components/layout/AppLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import { GuestOnlyRoute, ProtectedRoute } from './components/auth/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotificationsPage } from './pages/NotificationsPage';
import { UserDashboard } from './pages/dashboards/UserDashboard';
import { PharmacyOwnerDashboard } from './pages/dashboards/PharmacyOwnerDashboard';
import { HospitalOperatorDashboard } from './pages/dashboards/HospitalOperatorDashboard';
import { BloodBankOperatorDashboard } from './pages/dashboards/BloodBankOperatorDashboard';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { MedicineSearchPage } from './pages/search/MedicineSearchPage';
import { MedicineDetailsPage } from './pages/medicines/MedicineDetailsPage';
import { PharmacyDetailPage } from './pages/pharmacies/PharmacyDetailPage';
import { InventoryPage } from './pages/owner/InventoryPage';
import { PharmacyFormPage } from './pages/owner/PharmacyFormPage';
import { AnalyticsPage } from './pages/owner/AnalyticsPage';
import { AdminMedicinesPage } from './pages/admin/AdminMedicinesPage';
import { NearbyPage } from './pages/locator/NearbyPage';
import { RareLocatorPage } from './pages/locator/RareLocatorPage';
import { BloodSearchPage } from './pages/emergency/BloodSearchPage';
import { BedSearchPage } from './pages/emergency/BedSearchPage';
import { BloodBankDetailPage } from './pages/emergency/BloodBankDetailPage';
import { HospitalDetailPage } from './pages/emergency/HospitalDetailPage';
import { BloodStockPage } from './pages/operator/BloodStockPage';
import { BedManagementPage } from './pages/operator/BedManagementPage';
import { EmergencyFacilityFormPage } from './pages/operator/EmergencyFacilityFormPage';
import { OwnerPredictionsPage } from './pages/predictions/OwnerPredictionsPage';
import { AdminPredictionsPage } from './pages/predictions/AdminPredictionsPage';
import { AdminApprovalsPage } from './pages/admin/AdminApprovalsPage';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { AdminBroadcastPage } from './pages/admin/AdminBroadcastPage';
import { dashboardPath } from './lib/roles';

/** /dashboard sends each role to its own dashboard. */
function DashboardRedirect() {
  const { user } = useAuth();
  return user ? <Navigate to={dashboardPath[user.role]} replace /> : <Navigate to="/login" replace />;
}

export const routes: RouteObject[] = [
  {
    path: '/',
    element: (
      <AuthProvider>
        <ToastProvider>
          <AppLayout />
        </ToastProvider>
      </AuthProvider>
    ),
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'login', element: <GuestOnlyRoute><LoginPage /></GuestOnlyRoute> },
      { path: 'register', element: <GuestOnlyRoute><RegisterPage /></GuestOnlyRoute> },
      { path: 'dashboard', element: <ProtectedRoute><DashboardRedirect /></ProtectedRoute> },
      { path: 'dashboard/user', element: <ProtectedRoute roles={['USER']}><UserDashboard /></ProtectedRoute> },
      { path: 'dashboard/pharmacy', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><PharmacyOwnerDashboard /></ProtectedRoute> },
      { path: 'dashboard/hospital', element: <ProtectedRoute roles={['HOSPITAL_OPERATOR']}><HospitalOperatorDashboard /></ProtectedRoute> },
      { path: 'dashboard/blood-bank', element: <ProtectedRoute roles={['BLOOD_BANK_OPERATOR']}><BloodBankOperatorDashboard /></ProtectedRoute> },
      { path: 'admin', element: <ProtectedRoute roles={['ADMIN']}><AdminDashboard /></ProtectedRoute> },
      { path: 'admin/users', element: <ProtectedRoute roles={['ADMIN']}><AdminUsersPage /></ProtectedRoute> },
      { path: 'search', element: <MedicineSearchPage /> },
      { path: 'nearby', element: <NearbyPage /> },
      { path: 'rare', element: <RareLocatorPage /> },
      { path: 'rare/:id', element: <RareLocatorPage /> },
      { path: 'medicines/:id', element: <MedicineDetailsPage /> },
      { path: 'pharmacies/:id', element: <PharmacyDetailPage /> },
      { path: 'blood', element: <BloodSearchPage /> },
      { path: 'beds', element: <BedSearchPage /> },
      { path: 'blood-banks/:id', element: <BloodBankDetailPage /> },
      { path: 'hospitals/:id', element: <HospitalDetailPage /> },
      { path: 'operator/blood', element: <ProtectedRoute roles={['BLOOD_BANK_OPERATOR', 'HOSPITAL_OPERATOR']}><BloodStockPage /></ProtectedRoute> },
      { path: 'operator/blood-banks/new', element: <ProtectedRoute roles={['BLOOD_BANK_OPERATOR', 'HOSPITAL_OPERATOR']}><EmergencyFacilityFormPage kind="blood_bank" /></ProtectedRoute> },
      { path: 'operator/blood-banks/:id/edit', element: <ProtectedRoute roles={['BLOOD_BANK_OPERATOR', 'HOSPITAL_OPERATOR']}><EmergencyFacilityFormPage kind="blood_bank" /></ProtectedRoute> },
      { path: 'operator/beds', element: <ProtectedRoute roles={['HOSPITAL_OPERATOR']}><BedManagementPage /></ProtectedRoute> },
      { path: 'operator/hospitals/new', element: <ProtectedRoute roles={['HOSPITAL_OPERATOR']}><EmergencyFacilityFormPage kind="hospital" /></ProtectedRoute> },
      { path: 'operator/hospitals/:id/edit', element: <ProtectedRoute roles={['HOSPITAL_OPERATOR']}><EmergencyFacilityFormPage kind="hospital" /></ProtectedRoute> },
      { path: 'owner/inventory', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><InventoryPage /></ProtectedRoute> },
      { path: 'owner/analytics', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><AnalyticsPage /></ProtectedRoute> },
      { path: 'owner/pharmacies/new', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><PharmacyFormPage /></ProtectedRoute> },
      { path: 'owner/pharmacies/:id/edit', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><PharmacyFormPage /></ProtectedRoute> },
      { path: 'owner/predictions', element: <ProtectedRoute roles={['PHARMACY_OWNER']}><OwnerPredictionsPage /></ProtectedRoute> },
      { path: 'admin/predictions', element: <ProtectedRoute roles={['ADMIN']}><AdminPredictionsPage /></ProtectedRoute> },
      { path: 'admin/approvals', element: <ProtectedRoute roles={['ADMIN']}><AdminApprovalsPage /></ProtectedRoute> },
      { path: 'admin/audit', element: <ProtectedRoute roles={['ADMIN']}><AdminAuditPage /></ProtectedRoute> },
      { path: 'admin/broadcast', element: <ProtectedRoute roles={['ADMIN']}><AdminBroadcastPage /></ProtectedRoute> },
      { path: 'admin/medicines', element: <ProtectedRoute roles={['ADMIN']}><AdminMedicinesPage /></ProtectedRoute> },
      { path: 'profile', element: <ProtectedRoute><ProfilePage /></ProtectedRoute> },
      { path: 'notifications', element: <ProtectedRoute><NotificationsPage /></ProtectedRoute> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

const router = createBrowserRouter(routes, {
  future: { v7_relativeSplatPath: true },
});

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    },
  });
}

const queryClient = createQueryClient();

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
    </QueryClientProvider>
  );
}
