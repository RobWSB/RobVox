import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AboutRobVoxModal } from '../components/AboutRobVoxModal';
import { LegalDocumentModal } from '../components/LegalDocumentModal';

interface AboutModalContextValue {
  isOpen: boolean;
  openAboutModal: () => void;
  closeAboutModal: () => void;
  privacyOpen: boolean;
  openPrivacyModal: () => void;
  closePrivacyModal: () => void;
}

const AboutModalContext = createContext<AboutModalContextValue | null>(null);

export function AboutModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const openAboutModal = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeAboutModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  const openPrivacyModal = useCallback(() => {
    setPrivacyOpen(true);
  }, []);

  const closePrivacyModal = useCallback(() => {
    setPrivacyOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      isOpen,
      openAboutModal,
      closeAboutModal,
      privacyOpen,
      openPrivacyModal,
      closePrivacyModal,
    }),
    [isOpen, openAboutModal, closeAboutModal, privacyOpen, openPrivacyModal, closePrivacyModal]
  );

  return (
    <AboutModalContext.Provider value={value}>
      {children}
      <AboutRobVoxModal open={isOpen} onClose={closeAboutModal} />
      <LegalDocumentModal kind={privacyOpen ? 'privacy' : null} onClose={closePrivacyModal} />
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
      privacyOpen: false,
      openPrivacyModal: () => {},
      closePrivacyModal: () => {},
    };
  }
  return ctx;
}
