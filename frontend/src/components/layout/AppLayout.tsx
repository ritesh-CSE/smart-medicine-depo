import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, BedDouble, Bell, ClipboardCheck, Megaphone, ScrollText, ClipboardList, Droplet, Droplets, Boxes, Cross, Gem, LayoutDashboard, LogOut, MapPinned, Menu, Pill, Search, TrendingUp, UserCircle, Users, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { publicService } from '../../services/publicService';
import { notificationService } from '../../services/accountService';
import { useAuth } from '../../context/AuthContext';
import { dashboardPath, roleLabels } from '../../lib/roles';
import type { Role } from '../../types/api';

function ApiStatusBadge() {
  const { data, isError, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: publicService.getHealth,
    refetchInterval: 60_000,
    retry: false,
  });
  const online = !isError && data?.status === 'ok';
  const label = isLoading ? 'Checking service…' : online ? 'Service online' : 'Service unavailable';
  return (
    <span className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 lg:inline-flex">
      <span aria-hidden className={`h-2 w-2 rounded-full ${isLoading ? 'bg-slate-300' : online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
      {label}
    </span>
  );
}

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const publicLinks: NavItem[] = [
  { to: '/search', label: 'Find medicines', icon: Search },
  { to: '/rare', label: 'Rare medicines', icon: Gem },
  { to: '/nearby', label: 'Nearby', icon: MapPinned },
  { to: '/blood', label: 'Blood', icon: Droplet },
  { to: '/beds', label: 'Beds', icon: BedDouble },
];

/** Role-specific links, shown in a second "workspace" row so the header stays readable for every role. */
function workspaceItemsFor(role: Role | null): NavItem[] {
  if (!role) return [];
  const items: NavItem[] = [{ to: dashboardPath[role], label: 'Dashboard', icon: LayoutDashboard }];
  if (role === 'PHARMACY_OWNER') {
    items.push({ to: '/owner/inventory', label: 'Inventory', icon: Boxes }, { to: '/owner/analytics', label: 'Analytics', icon: BarChart3 }, { to: '/owner/predictions', label: 'Shortage risk', icon: TrendingUp });
  }
  if (role === 'HOSPITAL_OPERATOR') items.push({ to: '/operator/beds', label: 'Manage beds', icon: ClipboardList }, { to: '/operator/blood', label: 'Blood stock', icon: Droplets });
  if (role === 'BLOOD_BANK_OPERATOR') items.push({ to: '/operator/blood', label: 'Blood stock', icon: Droplets });
  if (role === 'ADMIN') {
    items.push(
      { to: '/admin/approvals', label: 'Approvals', icon: ClipboardCheck },
      { to: '/admin/users', label: 'Users', icon: Users },
      { to: '/admin/medicines', label: 'Medicines', icon: Pill },
      { to: '/admin/predictions', label: 'Predictions', icon: TrendingUp },
      { to: '/admin/audit', label: 'Audit log', icon: ScrollText },
      { to: '/admin/broadcast', label: 'Broadcast', icon: Megaphone },
    );
  }
  return items;
}

function NotificationBell() {
  const { data } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => notificationService.list({ pageSize: 1, unreadOnly: true }),
    refetchInterval: 60_000,
  });
  const unread = data?.meta.unreadCount ?? 0;
  return (
    <NavLink
      to="/notifications"
      className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100 hover:text-navy-900"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
    >
      <Bell className="h-5 w-5" aria-hidden />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 min-w-[1.1rem] rounded-full bg-rose-600 px-1 text-center text-[10px] font-bold leading-[1.1rem] text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </NavLink>
  );
}

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
    isActive ? 'bg-navy-50 text-navy-900' : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
  }`;

function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/', { replace: true });
  };

  const workspace = workspaceItemsFor(user?.role ?? null);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-bold text-navy-900">
          <span className="rounded-lg bg-navy-800 p-1.5 text-teal-300" aria-hidden>
            <Cross className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline">Smart Medicine Locator</span>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 lg:flex">
          {publicLinks.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={navLinkClass}>
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ApiStatusBadge />
          {user ? (
            <>
              <NotificationBell />
              <NavLink to="/profile" className={navLinkClass} title={`${user.name} (${roleLabels[user.role]})`}>
                <UserCircle className="h-4 w-4" aria-hidden />
                <span className="hidden max-w-[10rem] truncate sm:inline">{user.name}</span>
              </NavLink>
              <button type="button" onClick={handleLogout} className="hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:inline-flex" aria-label="Log out">
                <LogOut className="h-5 w-5" aria-hidden />
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-secondary px-3 py-2">
                Log in
              </Link>
              <Link to="/register" className="btn-primary px-3 py-2">
                Sign up
              </Link>
            </>
          )}
          <button
            type="button"
            className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((open) => !open)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {workspace.length > 0 && (
        <nav aria-label="Workspace" className="hidden border-t border-slate-100 bg-slate-50/80 lg:block">
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
            {workspace.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={navLinkClass}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {mobileOpen && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-slate-200 px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-1" onClick={() => setMobileOpen(false)}>
            {[...workspace, ...publicLinks].map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={navLinkClass}>
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </NavLink>
            ))}
            {user && (
              <button type="button" onClick={handleLogout} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100">
                <LogOut className="h-4 w-4" aria-hidden /> Log out
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-6 text-xs leading-relaxed text-slate-500 sm:px-6">
          <p>
            Smart Medicine Locator is an availability discovery and information service. It does not provide medical
            diagnosis, treatment or substitution advice. Availability is reported by facilities and may change at any
            time: always confirm directly with the pharmacy, blood bank or hospital. In an emergency, call your local
            emergency number.
          </p>
        </div>
      </footer>
    </div>
  );
}
