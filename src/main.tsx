import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyUiThemeToDocument, readStoredUiTheme} from './simulation/themes';

applyUiThemeToDocument(readStoredUiTheme());

createRoot(document.getElementById('root')!).render(<App />);
