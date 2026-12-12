import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { Organisation, UserProfile } from '../../types.ts';
import { Button } from '../ui/Primitives.tsx';

export type NavSection =
  | 'overview'
  | 'projects'
  | 'create-project'
  | 'project-details'
  | 'leak-investigation'
  | 'settings';

interface SidebarShellProps {
  activeNav: NavSection;
  breadcrumb: string[];
  user: UserProfile;
  organisation: Organisation;
  onNavigate: (section: NavSection) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function SidebarShell({
  activeNav,
  breadcrumb,
  user,
  organisation,
  onNavigate,
  onLogout,
  children,
}: SidebarShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: NavSection; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'projects', label: 'Projects' },
    { id: 'create-project', label: 'Create Project' },
    { id: 'leak-investigation', label: 'Leak Investigation' },
    { id: 'settings', label: 'Settings' },
  ];

  function handleSelect(id: NavSection) {
    onNavigate(id);
    setMobileOpen(false);
  }

  const isNavItemActive = (id: NavSection) => {
    if (id === 'projects' && activeNav === 'project-details') return true;
    return activeNav === id;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-gray-300">
      <div className="h-12 px-4 flex items-center border-b border-gray-300 shrink-0">
        <span className="text-sm font-bold tracking-tight text-gray-900 whitespace-nowrap">
          TraceGuard
        </span>
      </div>

      <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
        <p className="text-[11px] font-medium text-gray-500">Organisation</p>
        <p className="text-xs font-semibold text-gray-900 truncate mt-0.5">{organisation.name}</p>
      </div>

      <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-y-auto" aria-label="Primary navigation">
        {navItems.map((item) => {
          const active = isNavItemActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full text-left px-3 py-2 text-sm rounded cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200'
                  : 'text-gray-700 hover:bg-gray-100 border border-transparent'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-gray-300 space-y-2 shrink-0 bg-gray-50">
        <div className="px-1">
          <p className="text-xs font-semibold text-gray-900 truncate">{user.fullName}</p>
          <p className="text-[11px] text-gray-500 truncate">{user.role}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full text-left px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:text-red-700 hover:bg-red-50 border border-gray-300 bg-white rounded cursor-pointer whitespace-nowrap"
        >
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-56 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/35"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-60 max-w-[80vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-2.5 right-2.5 p-1 rounded text-gray-600 hover:bg-gray-100"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-12 bg-white border-b border-gray-300 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 -ml-1.5 text-gray-600 hover:text-gray-900 rounded hover:bg-gray-100"
            >
              <Menu className="w-4 h-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0 truncate">
              {breadcrumb.map((part, idx) => {
                const isLast = idx === breadcrumb.length - 1;
                return (
                  <React.Fragment key={`${part}-${idx}`}>
                    {idx > 0 && <span className="text-gray-400">/</span>}
                    <span className={isLast ? 'font-semibold text-gray-900 truncate' : 'text-gray-500 truncate'}>
                      {part}
                    </span>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          {activeNav !== 'create-project' && (
            <Button size="sm" onClick={() => onNavigate('create-project')}>
              Create Project
            </Button>
          )}
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1200px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
