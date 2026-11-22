import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { useAppStore } from '../../store/useAppStore';
import { useAnalysisStore } from '../../store/useAnalysisStore';
import { WORKSPACE_SECTIONS } from '../../pages/workspaceSections';
import type { MasterIntelligenceResult } from '../../types/master';

const shell = (path = '/workspace') => (
  <MemoryRouter initialEntries={[path]}>
    <Navbar />
    <Sidebar />
    <Routes>
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>
);

describe('workspace sections in the sidebar', () => {
  const result = {
    dataset_profile: {},
    quality_report: { total_issues_count: 18 },
    insight_report: { insights: [{}, {}, {}] },
    kpi_report: { primary_kpis: [{}, {}] },
  } as unknown as MasterIntelligenceResult;

  beforeEach(() => {
    useAppStore.setState({ mobileNavOpen: false, sidebarCollapsed: false, activeTab: 'overview' });
    useAnalysisStore.setState({ intelligenceResult: result });
  });
  afterEach(() => useAnalysisStore.setState({ intelligenceResult: null }));

  it('lists every section under Intelligence Workspace, with its count, once an analysis is open', () => {
    render(shell('/workspace'));

    const list = screen.getByRole('list', { name: 'Workspace sections' });
    expect(within(list).getAllByRole('button')).toHaveLength(WORKSPACE_SECTIONS.length);
    expect(within(list).getByRole('button', { name: /Data Quality/ })).toHaveTextContent('18');
    expect(within(list).getByRole('button', { name: /Overview/ })).toHaveAttribute('aria-current', 'page');
  });

  it('switches the section when one is clicked', async () => {
    render(shell('/workspace'));

    await userEvent.click(within(screen.getByRole('list', { name: 'Workspace sections' })).getByRole('button', { name: /Executive Insights/ }));

    expect(useAppStore.getState().activeTab).toBe('insights');
  });

  it('is not shown away from the workspace, or without an analysis', () => {
    const { unmount } = render(shell('/settings'));
    expect(screen.queryByRole('list', { name: 'Workspace sections' })).not.toBeInTheDocument();
    unmount();

    useAnalysisStore.setState({ intelligenceResult: null });
    render(shell('/workspace'));
    expect(screen.queryByRole('list', { name: 'Workspace sections' })).not.toBeInTheDocument();
  });
});

describe('navigation on a narrow screen', () => {
  beforeEach(() => useAppStore.setState({ mobileNavOpen: false, sidebarCollapsed: false }));

  it('has a menu button in the navbar that opens the sidebar as a drawer and a button that closes it', async () => {
    const user = userEvent.setup();
    render(shell());
    expect(screen.queryByTestId('mobile-nav')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    const drawer = screen.getByTestId('mobile-nav');
    expect(drawer).toBeInTheDocument();
    expect(drawer.querySelectorAll('a')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Close the menu' }));
    expect(screen.queryByTestId('mobile-nav')).not.toBeInTheDocument();
  });

  it('closes with Escape and when you click outside it', async () => {
    const user = userEvent.setup();
    render(shell());
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('mobile-nav')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    await user.click(screen.getByTestId('mobile-nav'));
    expect(screen.queryByTestId('mobile-nav')).not.toBeInTheDocument();
  });

  it('closes when you go somewhere', async () => {
    const user = userEvent.setup();
    render(shell());
    await user.click(screen.getByRole('button', { name: 'Open the menu' }));
    await user.click(screen.getAllByRole('link', { name: 'Settings' }).at(-1)!);
    expect(screen.queryByTestId('mobile-nav')).not.toBeInTheDocument();
  });
});
