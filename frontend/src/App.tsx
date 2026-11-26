import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './routes/AppRoutes';
import { CommandPaletteHost } from './components/ui/CommandPaletteHost';
import { AccessGate } from './features/access/AccessGate';

export const App: React.FC = () => {
  return (
    <AccessGate>
      <BrowserRouter>
        <AppRoutes />
        <CommandPaletteHost />
      </BrowserRouter>
    </AccessGate>
  );
};

export default App;
