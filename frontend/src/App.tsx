import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './Layout'
import Stock from './pages/Stock'
import Deliveries from './pages/Deliveries'
import NewOrder from './pages/NewOrder'
import Orders from './pages/Orders'
import StopList from './pages/StopList'
import Offers from './pages/Offers'
import Dishes from './pages/Dishes'
import AnalyticsPage from './pages/Analytics'
export default function App() {
  return <Routes><Route element={<Layout />}>
    <Route path="/dashboard/stock" element={<Stock />} /><Route path="/dashboard/deliveries" element={<Deliveries />} />
    <Route path="/dashboard/orders/new" element={<NewOrder />} /><Route path="/dashboard/orders" element={<Orders />} />
    <Route path="/dashboard/stop-list" element={<StopList />} /><Route path="/dashboard/offers" element={<Offers />} />
    <Route path="/dashboard/analytics" element={<AnalyticsPage />} /><Route path="/dashboard/dishes" element={<Dishes />} /><Route path="*" element={<Navigate to="/dashboard/stock" replace />} /></Route></Routes>
}
