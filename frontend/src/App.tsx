import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRoutes } from './routes/AppRoutes';
import { CommandPaletteHost } from './components/ui/CommandPaletteHost';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      {/* reducedMotion="user": with the system setting on, framer-motion drops transform and layout animation everywhere. */}
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AppRoutes />
          <CommandPaletteHost />
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  );
};

export default App;
