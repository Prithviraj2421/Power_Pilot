import React from 'react';
import { cn } from '../../utils/cn';

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
  icon?: React.ReactNode;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  className?: string;
  /** From the `lg` breakpoint up the tabs stack in a panel (the page puts it on the left); below it they stay a horizontal strip. */
  sidePanel?: boolean;
}

export const Tabs: React.FC<TabsProps> = ({ tabs, activeTab, onChange, className, sidePanel = false }) => {
  return (
    <div
      role="tablist"
      className={cn(
        'flex items-center gap-1.5 p-1.5 bg-card border border-border rounded-2xl overflow-x-auto',
        sidePanel && 'lg:flex-col lg:items-stretch lg:gap-1 lg:overflow-x-visible lg:w-60 lg:flex-shrink-0 lg:sticky lg:top-4 lg:self-start',
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl transition-all duration-200 whitespace-nowrap cursor-pointer',
              sidePanel && 'lg:w-full lg:text-left lg:py-2.5',
              isActive
                ? 'bg-primary text-on-primary border border-primary/40 font-bold'
                : 'text-fg-muted hover:text-fg hover:bg-fg/5 border border-transparent'
            )}
          >
            {tab.icon && <span className="w-3.5 h-3.5 flex-shrink-0 [&>svg]:w-3.5 [&>svg]:h-3.5">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={cn(
                  'px-1.5 py-0.5 text-[10px] rounded-full font-bold transition-colors',
                  sidePanel && 'lg:ml-auto',
                  isActive ? 'bg-on-primary/20 text-on-primary' : 'bg-surface text-fg-muted'
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
