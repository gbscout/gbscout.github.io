import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import './styles.css';
import { render } from 'preact';
import { App } from './App.tsx';
import { start } from './store.ts';

const root = document.getElementById('app')!;
root.replaceChildren();
render(<App />, root);
void start();
