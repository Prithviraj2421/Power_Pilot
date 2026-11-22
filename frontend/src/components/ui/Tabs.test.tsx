import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs } from './Tabs';

const tabs = [
  { id: 'a', label: 'Overview', badge: 2 },
  { id: 'b', label: 'Insights' },
];

describe('Tabs', () => {
  it('is a single tab list that stacks in a side panel from the lg breakpoint when asked to', () => {
    render(<Tabs tabs={tabs} activeTab="a" onChange={() => {}} sidePanel />);

    const list = screen.getByRole('tablist');
    expect(screen.getAllByRole('tablist')).toHaveLength(1); // not one list per layout
    expect(list.className).toContain('lg:flex-col');
    expect(screen.getByRole('tab', { name: /Overview/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('stays a horizontal strip by default', () => {
    render(<Tabs tabs={tabs} activeTab="a" onChange={() => {}} />);

    expect(screen.getByRole('tablist').className).not.toContain('lg:flex-col');
  });

  it('reports the tab that was clicked', async () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs} activeTab="a" onChange={onChange} sidePanel />);

    await userEvent.click(screen.getByRole('tab', { name: 'Insights' }));

    expect(onChange).toHaveBeenCalledWith('b');
  });
});
