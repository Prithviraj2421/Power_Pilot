import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LayoutDashboard, FileText, Settings, ChevronLeft, ChevronRight, Zap, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { WORKSPACE_SECTIONS, workspaceBadges } from '../../pages/workspaceSections';
import { cn } from '../../utils/cn';

const NAV_ITEMS = [
  { label: 'Dataset Upload', path: '/', icon: <FileText className="w-4 h-4" /> },
  { label: 'Intelligence Workspace', path: '/workspace', icon: <LayoutDashboard className="w-4 h-4" /> },
  { label: 'Settings', path: '/settings', icon: <Settings className="w-4 h-4" /> },
];

/** The navigation itself. `drawer` is the narrow-screen version: always open and full width, with a close button. */
const SidebarBody: React.FC<{ drawer?: boolean }> = ({ drawer = false }) => {
  const { sidebarCollapsed: railCollapsed, toggleSidebar, setMobileNavOpen, activeTab, setActiveTab } = useAppStore();
  const sidebarCollapsed = drawer ? false : railCollapsed;
  const result = useAnalysisStore((s) => s.intelligenceResult);
  const { pathname } = useLocation();
  // the workspace's sections live here, under "Intelligence Workspace", once an analysis is open
  const showSections = pathname.startsWith('/workspace') && !!result?.dataset_profile;
  const badges = workspaceBadges(result);

  return (
    <aside
      className={cn(
        'bg-card border-r border-border flex flex-col',
        drawer ? 'h-full w-72 max-w-[85vw] shadow-glass' : 'hidden md:flex h-screen transition-all duration-300 relative z-30 sticky top-0',
        !drawer && (sidebarCollapsed ? 'w-16' : 'w-64')
      )}
    >
      <div className="h-16 flex items-center justify-between px-4 border-b border-border">
        {!sidebarCollapsed ? (
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-primary-muted text-primary rounded-xl border border-primary/30">
              <Zap className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="font-extrabold text-base text-fg tracking-tight">
                Power<span className="text-primary">Pilot</span>
              </span>
              <span className="text-[10px] text-fg-subtle font-mono tracking-widest uppercase">Every number, proven</span>
            </div>
          </div>
        ) : (
          <div className="mx-auto p-1.5 bg-primary-muted text-primary rounded-xl border border-primary/30">
            <Zap className="w-4 h-4" aria-label="PowerPilot" />
          </div>
        )}
      </div>

      <nav aria-label="Main" className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => (
          <React.Fragment key={item.path}>
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            aria-label={sidebarCollapsed ? item.label : undefined}
            title={sidebarCollapsed ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors relative group',
                isActive ? 'text-primary' : 'text-fg-muted hover:text-fg hover:bg-fg/5'
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId={drawer ? "nav-pill-drawer" : "nav-pill"}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-xl bg-primary-muted border border-primary/40"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <span className="flex-shrink-0 relative">{item.icon}</span>
                {!sidebarCollapsed && <span className="relative">{item.label}</span>}
              </>
            )}
          </NavLink>
          {item.path === '/workspace' && showSections && (
            <ul aria-label="Workspace sections" className={cn('space-y-0.5 pb-1', !sidebarCollapsed && 'ml-5 pl-2.5 border-l border-border')}>
              {WORKSPACE_SECTIONS.map((section) => {
                const active = activeTab === section.id;
                const badge = badges[section.id];
                return (
                  <li key={section.id}>
                    <button
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      aria-label={sidebarCollapsed ? section.label : undefined}
                      title={sidebarCollapsed ? section.label : undefined}
                      onClick={() => {
                        setActiveTab(section.id);
                        setMobileNavOpen(false);
                      }}
                      className={cn(
                        'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left',
                        sidebarCollapsed && 'justify-center',
                        active ? 'bg-primary-muted text-primary font-semibold' : 'text-fg-muted hover:text-fg hover:bg-fg/5'
                      )}
                    >
                      <span className="w-3.5 h-3.5 flex-shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5">{section.icon}</span>
                      {!sidebarCollapsed && <span className="truncate">{section.label}</span>}
                      {!sidebarCollapsed && badge !== undefined && (
                        <span className={cn('ml-auto px-1.5 py-0.5 text-[10px] rounded-full font-bold', active ? 'bg-primary/20 text-primary' : 'bg-surface text-fg-muted')}>{badge}</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          </React.Fragment>
        ))}
      </nav>

      <div className="p-3 border-t border-border">
        {drawer ? (
          <button type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close the menu" className="w-full flex items-center justify-center gap-2 p-2 text-fg-muted hover:text-fg hover:bg-fg/5 rounded-xl transition-colors cursor-pointer">
            <X className="w-4 h-4" /> Close
          </button>
        ) : (
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="w-full flex items-center justify-center p-2 text-fg-muted hover:text-fg hover:bg-fg/5 rounded-xl transition-colors cursor-pointer"
        >
          {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        )}
      </div>
    </aside>
  );
};

export const Sidebar: React.FC = () => {
  const mobileNavOpen = useAppStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const { pathname } = useLocation();

  // going somewhere closes the drawer; so does Escape
  useEffect(() => setMobileNavOpen(false), [pathname, setMobileNavOpen]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMobileNavOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <>
      <SidebarBody />
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex bg-scrim md:hidden" onMouseDown={(event) => event.target === event.currentTarget && setMobileNavOpen(false)} data-testid="mobile-nav">
          <SidebarBody drawer />
        </div>
      )}
    </>
  );
};
