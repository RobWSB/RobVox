/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { logAppAuthorshipSignature } from './utils/appAuthorship';
import './index.css';

logAppAuthorshipSignature();

createRoot(document.getElementById('root')!).render(<App />);
