import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { CommandPaletteHost } from './CommandPaletteHost';
import { useAppStore } from '../../store/useAppStore';
import { useCommandPaletteStore } from '../../store/useCommandPaletteStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';

const Where: React.FC = () => <p data-testid="where">{useLocation().pathname}</p>;

const setup = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <CommandPaletteHost />
    </MemoryRouter>
  );

describe('command palette', () => {
  beforeEach(() => {
    useCommandPaletteStore.setState({ isOpen: false });
    useAppStore.setState({ activeTab: 'copilot' });
    usePreferencesStore.setState({ theme: 'dark' });
  });

  it('opens with Ctrl+K on any page, including the landing page', async () => {
    setup('/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(screen.getByRole('dialog', { name: 'Command menu' })).toBeInTheDocument();
  });

  it('opens with Cmd+K and closes with Escape', async () => {
    setup('/settings');
    await userEvent.keyboard('{Meta>}k{/Meta}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('jumps to the chosen workspace tab, not just to the workspace', async () => {
    setup('/');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.keyboard('export');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('where')).toHaveTextContent('/workspace');
    expect(useAppStore.getState().activeTab).toBe('export');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves with the arrow keys', async () => {
    setup('/');
    await userEvent.keyboard('{Control>}k{/Control}');
    // Overview, Dashboard, Data Quality, Layout Ideas, then Executive Insights: four steps down
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    expect(useAppStore.getState().activeTab).toBe('insights');
  });

  it('opens the copilot tab from the command menu', async () => {
    setup('/');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.keyboard('ask');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('where')).toHaveTextContent('/workspace');
    expect(useAppStore.getState().activeTab).toBe('copilot');
  });

  it('can switch the theme', async () => {
    setup('/');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.keyboard('light');
    await userEvent.keyboard('{Enter}');
    expect(usePreferencesStore.getState().theme).toBe('light');
  });

  it('says so when nothing matches', async () => {
    setup('/');
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.keyboard('zzzz');
    expect(screen.getByText('No matching commands.')).toBeInTheDocument();
  });
});

