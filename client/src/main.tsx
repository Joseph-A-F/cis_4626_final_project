/**
 * @file main.tsx
 * @description Application bootstrap entry point for the client-side React single-page application.
 * 
 * Purpose:
 * Locates the root DOM element in `index.html` and mounts the React application tree within `React.StrictMode`.
 * 
 * How it accomplishes this:
 * 1. Imports React, ReactDOM client renderer, global CSS styles, and the root `App` component.
 * 2. Uses `ReactDOM.createRoot()` targeting the `#root` element in the DOM.
 * 3. Renders `<App />` wrapped in `<React.StrictMode>` for development-time checks and warnings.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Locate the mount element and render the root React tree in StrictMode.
const rootElement = document.getElementById('root') as HTMLElement;
const reactRoot = ReactDOM.createRoot(rootElement);
reactRoot.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
