import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, BookOpen, ChartColumn, ClipboardList, Flame, Package, Pause, Play, ShoppingBag, Truck, type LucideIcon } from 'lucide-react'
import { api, Emulator, Expiring } from './shared/api'
import { fh, useToast } from './shared/ui'

const NAV: [string, LucideIcon, string, string][] = [
  ['/dashboard/stock', Package, 'Остатки', 'Склад по продуктам и партиям, расход по правилу FEFO'],
  ['/dashboard/deliveries', Truck, 'Поставки', 'Приём продуктов и регистрация партий'],
  ['/dashboard/orders/new', ShoppingBag, 'Новый заказ', 'Наличие ингредиентов проверяется при оформлении'],
  ['/dashboard/orders', ClipboardList, 'Заказы', 'Последние 50 оформленных заказов'],
  ['/dashboard/stop-list', Ban, 'Стоп-лист', 'Блюда, недоступные для заказа'],
  ['/dashboard/offers', Flame, 'Горячие предложения', 'Что продать в первую очередь, чтобы не списывать'],
  ['/dashboard/analytics', ChartColumn, 'Аналитика', 'Расход, списания и закупки'],
  ['/dashboard/dishes', BookOpen, 'Справочник', 'Ингредиенты и состав блюд']]

export default function Layout() {
  const qc = useQueryClient(), loc = useLocation(), toast = useToast()
  const [live, setLive] = useState(true)
  const page = NAV.find(x => x[0] === loc.pathname)
  const urg = useQuery({ queryKey: ['expiring12'], queryFn: () => api.get<Expiring[]>('/expiring?hours=12') })
  const emu = useQuery({ queryKey: ['emulator'], queryFn: () => api.get<Emulator>('/emulator') })
  const toggle = useMutation({
    mutationFn: (e: Emulator) => api.post('/emulator', e),
    onSuccess: () => qc.invalidateQueries(), onError: (e: Error) => toast(e.message, 'err'),
  })

  const emulator = emu.data

  // уведомление, когда партия впервые попадает в критическую зону (меньше 12 часов)
  const seen = useRef<Set<number> | null>(null)
  useEffect(() => {
    if (!urg.data) return
    if (seen.current) {
      const fresh = urg.data.filter(x => !seen.current!.has(x.id))
      if (fresh.length > 2) toast(`Партий с истекающим сроком: ещё ${fresh.length}`, 'err')
      else fresh.forEach(x => toast(`${x.name}: срок партии истекает через ${fh(x.hours_left)}`, 'err'))
    }
    seen.current = new Set(urg.data.map(x => x.id))
  }, [urg.data, toast])

  // один SSE-канал на всё приложение: любое изменение обновляет активные запросы
  useEffect(() => {
    const es = new EventSource('/api/events')
    es.onopen = () => setLive(true)
    es.onerror = () => setLive(false)
    es.onmessage = () => { setLive(true); qc.invalidateQueries() }
    return () => es.close()
  }, [qc])

  useEffect(() => { document.title = page ? `${page[2]} · FreshStock` : 'FreshStock' }, [page])

  return <div className="app">
    <aside>
      <div className="logo">FreshStock<span>Учёт склада ресторана</span></div>
      <nav>{NAV.map(([to, Icon, t]) =>
        <NavLink key={to} to={to} end className={({ isActive }) => 'nav' + (isActive ? ' on' : '')}><Icon size={18} />{t}</NavLink>)}</nav>
      <div className="side-foot">
        {!live && <div className="offline">Нет соединения с сервером</div>}
        {emulator && <button onClick={() => toggle.mutate({ ...emulator, on: !emulator.on })} disabled={toggle.isPending}
          title="Эмулятор создаёт заказы и поставки для демонстрации">
          {emulator.on ? <Pause size={15} /> : <Play size={15} />}{emulator.on ? 'Остановить эмулятор' : 'Запустить эмулятор'}</button>}
      </div>
    </aside>
    <div className="col">
      <main>
        <header><h1>{page?.[2]}</h1><p>{page?.[3]}</p></header>
        <Outlet />
      </main>
    </div>
  </div>
}
