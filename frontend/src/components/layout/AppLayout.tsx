import React from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { ToastContainer } from '../ui/Toast';

/**
 * The route fades in over 160 ms and rises 8 px. The app wraps everything in MotionConfig reducedMotion="user", so with the system's
 * reduced-motion setting on, the movement is dropped and only the opacity change remains.
 */
export const AppLayout: React.FC = () => {
  const location = useLocation();
  const outlet = useOutlet();

  return (
    // reducedMotion="user": with the system setting on, framer-motion drops transform and layout animation (this layout is where framer-motion lives)
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-screen bg-background text-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-on-primary"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Navbar />
        <main id="main" className="flex-1 overflow-y-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <ToastContainer />
    </div>
    </MotionConfig>
  );
};
