import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs } from './Tabs';

const tabs = [
  { id: 'a', label: 'Overview', badge: 2 },
  { id: 'b', label: 'Insights' },
];

describe('Tabs', () => {
  it('marks the active tab and shows a badge', () => {
    render(<Tabs tabs={tabs} activeTab="a" onChange={() => {}} />);

    expect(screen.getByRole('tab', { name: /Overview/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Insights' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: /Overview/ })).toHaveTextContent('2');
  });

  it('takes extra classes, so a page can hide the strip where the sidebar already lists the sections', () => {
    render(<Tabs tabs={tabs} activeTab="a" onChange={() => {}} className="md:hidden" />);

    expect(screen.getByRole('tablist').className).toContain('md:hidden');
  });

  it('reports the tab that was clicked', async () => {
    const onChange = vi.fn();
    render(<Tabs tabs={tabs} activeTab="a" onChange={onChange} />);

    await userEvent.click(screen.getByRole('tab', { name: 'Insights' }));

    expect(onChange).toHaveBeenCalledWith('b');
  });
});
