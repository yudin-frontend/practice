import { createContext, ReactNode, useCallback, useContext, useState } from 'react'
import { CakeSlice, CircleAlert, CircleCheck, Coffee, Leaf, Soup, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import type { Level } from './api'

export const n2 = (x: number) => x.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
export const rub = (x: number) => n2(x) + ' ₽'
export const fh = (h: number) => h < 1 ? Math.round(h * 60) + ' мин' : h < 48 ? n2(Math.round(h * 10) / 10) + ' ч' : n2(Math.round(h / 2.4) / 10) + ' дн'
export const dt = (sec: number) => new Date(sec * 1000).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

const CATEGORY_ICONS: Record<string, LucideIcon> = { Завтраки: Coffee, Салаты: Leaf, Горячее: Soup, Десерты: CakeSlice }
export const CatIcon = ({ cat }: { cat: string }) => { const I = CATEGORY_ICONS[cat] ?? UtensilsCrossed; return <I size={14} /> }

export type Tone = 'plain' | 'warn' | 'crit' | 'soft' | 'ink'
export const Badge = ({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) => <span className={'badge ' + tone}>{children}</span>
const LEVEL: Record<Level, [Tone, string]> = { ok: ['plain', 'В норме'], warn: ['warn', 'Скоро истекает'], crit: ['crit', 'Критично'] }
export const LevelBadge = ({ l }: { l: Level }) => <Badge tone={LEVEL[l][0]}>{LEVEL[l][1]}</Badge>
export const Life = ({ level, hours }: { level: Level; hours: number }) =>
  <span className="life"><span className="prog"><i className={level} style={{ width: Math.max(4, Math.min(100, hours / 72 * 100)) + '%' }} /></span>{fh(hours)}</span>

export const Panel = ({ title, note, children, flush }: { title?: ReactNode; note?: ReactNode; children: ReactNode; flush?: boolean }) =>
  <section className="card">
    {title && <div className="card-head"><h2>{title}</h2>{note && <p>{note}</p>}</div>}
    <div className={flush ? 'tw' : 'card-body'}>{children}</div>
  </section>

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return <div className="tabs" role="tablist">{items.map(([k, t]) =>
    <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{t}</button>)}</div>
}

export const Skeleton = ({ error, rows = 5 }: { error?: boolean; rows?: number }) => error
  ? <Empty icon={<CircleAlert size={28} />} text="Нет связи с сервером. Проверьте, что бэкенд запущен." />
  : <div className="card card-body" aria-label="Загрузка">{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" />)}</div>
export const Empty = ({ icon, text }: { icon: ReactNode; text: string }) => <div className="card empty"><div className="big">{icon}</div>{text}</div>

// Toast-уведомления (вместо alert)
type Kind = 'ok' | 'err'
const ToastCtx = createContext<(t: string, k?: Kind) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ id: number; text: string; kind: Kind }[]>([])
  const push = useCallback((text: string, kind: Kind = 'ok') => {
    const id = Date.now() + Math.random()
    setList(l => [...l.slice(-2), { id, text, kind }])
    setTimeout(() => setList(l => l.filter(x => x.id !== id)), 4000)
  }, [])
  return <ToastCtx.Provider value={push}>{children}
    <div className="toasts" aria-live="polite">{list.map(t => <div key={t.id} className={'toast ' + t.kind}>
      {t.kind === 'ok' ? <CircleCheck size={17} /> : <CircleAlert size={17} />}{t.text}</div>)}</div>
  </ToastCtx.Provider>
}

// Корзина общая для «Горячих предложений» и «Нового заказа»
interface CartT { cart: Record<number, number>; add: (id: number, d?: number) => void; clear: () => void }
const CartCtx = createContext<CartT>({ cart: {}, add: () => {}, clear: () => {} })
export const useCart = () => useContext(CartCtx)
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Record<number, number>>({})
  const add = (id: number, d = 1) => setCart(c => {
    const r = { ...c }, n = (c[id] || 0) + d
    if (n > 0) r[id] = n; else delete r[id]
    return r
  })
  return <CartCtx.Provider value={{ cart, add, clear: () => setCart({}) }}>{children}</CartCtx.Provider>
}
