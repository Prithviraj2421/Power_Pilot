import React from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LayoutDashboard, FileText, Settings, ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../utils/cn';

const NAV_ITEMS = [
  { label: 'Dataset Upload', path: '/', icon: <FileText className="w-4 h-4" /> },
  { label: 'Intelligence Workspace', path: '/workspace', icon: <LayoutDashboard className="w-4 h-4" /> },
  { label: 'Settings', path: '/settings', icon: <Settings className="w-4 h-4" /> },
];

export const Sidebar: React.FC = () => {
  const { sidebarCollapsed, toggleSidebar } = useAppStore();

  return (
    <aside
      className={cn(
        'h-screen bg-card border-r border-border flex flex-col transition-all duration-300 relative z-30 sticky top-0',
        sidebarCollapsed ? 'w-16' : 'w-64'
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

      <nav aria-label="Main" className="flex-1 p-3 space-y-1.5">
        {NAV_ITEMS.map((item) => (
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
                    layoutId="nav-pill"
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
        ))}
      </nav>

      <div className="p-3 border-t border-border">
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="w-full flex items-center justify-center p-2 text-fg-muted hover:text-fg hover:bg-fg/5 rounded-xl transition-colors cursor-pointer"
        >
          {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
};
