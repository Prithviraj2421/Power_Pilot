import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AppRoutes } from './routes/AppRoutes';
import { CommandPaletteHost } from './components/ui/CommandPaletteHost';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppRoutes />
      <CommandPaletteHost />
    </BrowserRouter>
  );
};

export default App;
