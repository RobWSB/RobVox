/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { isPrivacyPolicyPath } from './utils/appRoutes';
import { logAppAuthorshipSignature } from './utils/appAuthorship';
import { bootstrapSavedThemeBeforeRender } from './utils/themePalette';
import './index.css';

bootstrapSavedThemeBeforeRender();
logAppAuthorshipSignature();

function RootRouter() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const syncPath = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  if (isPrivacyPolicyPath(pathname)) {
    return <PrivacyPolicyPage />;
  }

  return <App />;
}

createRoot(document.getElementById('root')!).render(<RootRouter />);
