import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/app.css';
import { Ami } from './Ami';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Ami />
  </StrictMode>,
);
