import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AboutRobVoxModal } from '../components/AboutRobVoxModal';

interface AboutModalContextValue {
  isOpen: boolean;
  openAboutModal: () => void;
  closeAboutModal: () => void;
}

const AboutModalContext = createContext<AboutModalContextValue | null>(null);

export function AboutModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);

  const openAboutModal = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeAboutModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo(
    () => ({ isOpen, openAboutModal, closeAboutModal }),
    [isOpen, openAboutModal, closeAboutModal]
  );

  return (
    <AboutModalContext.Provider value={value}>
      {children}
      <AboutRobVoxModal open={isOpen} onClose={closeAboutModal} />
    </AboutModalContext.Provider>
  );
}

export function useAboutModal(): AboutModalContextValue {
  const ctx = useContext(AboutModalContext);
  if (!ctx) {
    return {
      isOpen: false,
      openAboutModal: () => {},
      closeAboutModal: () => {},
    };
  }
  return ctx;
}
