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
import type { LegalDocumentKind } from '../utils/legalContent';

interface AboutModalContextValue {
  isOpen: boolean;
  openAboutModal: () => void;
  closeAboutModal: () => void;
  privacyOpen: boolean;
  openPrivacyModal: () => void;
  closePrivacyModal: () => void;
  termsOpen: boolean;
  openTermsModal: () => void;
  closeTermsModal: () => void;
}

const AboutModalContext = createContext<AboutModalContextValue | null>(null);

export function AboutModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [legalKind, setLegalKind] = useState<LegalDocumentKind | null>(null);

  const openAboutModal = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeAboutModal = useCallback(() => {
    setIsOpen(false);
  }, []);

  const openPrivacyModal = useCallback(() => {
    setLegalKind('privacy');
  }, []);

  const closePrivacyModal = useCallback(() => {
    setLegalKind((prev) => (prev === 'privacy' ? null : prev));
  }, []);

  const openTermsModal = useCallback(() => {
    setLegalKind('terms');
  }, []);

  const closeTermsModal = useCallback(() => {
    setLegalKind((prev) => (prev === 'terms' ? null : prev));
  }, []);

  const privacyOpen = legalKind === 'privacy';
  const termsOpen = legalKind === 'terms';

  const value = useMemo(
    () => ({
      isOpen,
      openAboutModal,
      closeAboutModal,
      privacyOpen,
      openPrivacyModal,
      closePrivacyModal,
      termsOpen,
      openTermsModal,
      closeTermsModal,
    }),
    [
      isOpen,
      openAboutModal,
      closeAboutModal,
      privacyOpen,
      openPrivacyModal,
      closePrivacyModal,
      termsOpen,
      openTermsModal,
      closeTermsModal,
    ]
  );

  return (
    <AboutModalContext.Provider value={value}>
      {children}
      <AboutRobVoxModal
        open={isOpen}
        onClose={closeAboutModal}
        onOpenTerms={openTermsModal}
        onOpenPrivacy={openPrivacyModal}
      />
      <LegalDocumentModal kind={legalKind} onClose={() => setLegalKind(null)} />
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
      termsOpen: false,
      openTermsModal: () => {},
      closeTermsModal: () => {},
    };
  }
  return ctx;
}
