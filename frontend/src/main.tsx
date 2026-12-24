import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { CartProvider, ToastProvider } from './shared/ui'
import './styles.css'
const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } })
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={qc}><BrowserRouter><ToastProvider><CartProvider><App /></CartProvider></ToastProvider></BrowserRouter></QueryClientProvider>)
