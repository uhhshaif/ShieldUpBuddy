import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { firebaseApp } from './firebase.js';
import './styles.css';

void firebaseApp;

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
