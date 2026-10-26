import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { useAppStore } from '../../store/useAppStore';

const shell = (path = '/workspace') => (
  <MemoryRouter initialEntries={[path]}>
    <Navbar />
    <Sidebar />
    <Routes>
      <Route path="*" element={null} />
    </Routes>
  </MemoryRouter>
);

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
