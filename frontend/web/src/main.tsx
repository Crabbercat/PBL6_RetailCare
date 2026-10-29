import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { applyTheme, getStoredTheme } from './theme';
import './index.css';
import { AuthProvider } from './auth/AuthContext';
import { CartProvider } from './cart/CartContext';

// Áp màu trước khi render để tránh nháy sáng/tối
applyTheme(getStoredTheme());

ReactDOM.createRoot(document.getElementById('root')!).render(
	<React.StrictMode>
		<BrowserRouter>
			<AuthProvider><CartProvider><App /></CartProvider></AuthProvider>
		</BrowserRouter>
	</React.StrictMode>,
);
