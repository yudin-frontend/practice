import { useState } from 'react'
import { Clock, Minus, Plus, Trash2 } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiError, Dish } from '../shared/api'
import { Badge, CatIcon, fh, n2, rub, Skeleton, useCart, useToast } from '../shared/ui'

interface Miss { product: string; unit: string; need: number; have: number }

export default function NewOrder() {
  const dishes = useQuery({ queryKey: ['dishes'], queryFn: () => api.get<Dish[]>('/dishes') })
  const { cart, add, clear } = useCart(), toast = useToast(), qc = useQueryClient()
  const [miss, setMiss] = useState<Miss[] | null>(null), [cat, setCat] = useState('Все')
  const m = useMutation({
    mutationFn: () => api.post<{ id: number }>('/orders', { items: Object.entries(cart).map(([i, q]) => ({ dish_id: +i, qty: q })) }),
    onSuccess: r => { toast('Заказ № ' + r.id + ' оформлен'); clear(); setMiss(null); qc.invalidateQueries() },
    onError: (e: Error) => { if (e instanceof ApiError && e.status === 409) setMiss(e.data.missing); else toast(e.message, 'err') },
  })
  const data = dishes.data
  if (!data) return <Skeleton error={dishes.isError} />
  const lines = Object.entries(cart).flatMap(([i, q]) => { const d = data.find(x => x.id === +i); return d ? [{ d, q }] : [] })
  const change = (id: number, delta: number) => { setMiss(null); add(id, delta) }
  return <div className="split">
    <div>
      <div className="filters"><div className="seg">{['Все', ...new Set(data.map(x => x.category))].map(c =>
        <button key={c} className={c === cat ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}</div></div>
      <div className="grid">{data.filter(x => cat === 'Все' || x.category === cat).map(d =>
        <button key={d.id} className={'dish' + (d.in_stop ? ' stop' : '') + (cart[d.id] ? ' picked' : '')} disabled={d.in_stop} onClick={() => change(d.id, 1)}>
          <span className="eyebrow"><CatIcon cat={d.category} />{d.category}{d.in_stop && <Badge tone="crit">Стоп</Badge>}{!!cart[d.id] && <Badge tone="ink">В заказе: {cart[d.id]}</Badge>}</span>
          <span className="title">{d.name}</span>
          <span className="m">{d.ingredients.map(i => `${i.product} ${n2(i.qty)} ${i.unit}`).join(' · ')}</span>
          {d.in_stop && <span className="why">{d.reason}</span>}
          {!d.in_stop && d.forecast_hours != null && <span className="m icon-line"><Clock size={13} />При текущем расходе хватит на {fh(d.forecast_hours)}</span>}
          <span className="dish-foot"><span className="price">{rub(d.price)}</span><span className="m">{d.in_stop ? 'Недоступно' : 'Порций: ' + d.max_portions}</span></span>
        </button>)}</div>
    </div>
    <aside className="card cartbox">
      <div className="card-head"><h2>Заказ</h2>{!!lines.length && <button className="link" onClick={() => { clear(); setMiss(null) }}>Очистить</button>}</div>
      <div className="card-body">
        {lines.map(({ d, q }) => <div className="cartrow" key={d.id}>
          <div><div className="strong">{d.name}</div><div className="m">{rub(d.price * q)}</div></div>
          <div className="stepper">
            <button aria-label="Меньше" onClick={() => change(d.id, -1)}><Minus size={14} /></button><span>{q}</span>
            <button aria-label="Больше" onClick={() => change(d.id, 1)}><Plus size={14} /></button>
            <button aria-label="Удалить" className="ghost" onClick={() => change(d.id, -q)}><Trash2 size={14} /></button>
          </div></div>)}
        {!lines.length && <p className="m">Выберите блюдо из меню, чтобы добавить его в заказ.</p>}
        <div className="total"><span>Итого</span><b>{rub(lines.reduce((s, l) => s + l.d.price * l.q, 0))}</b></div>
        <button className="primary wide" disabled={!lines.length || m.isPending} onClick={() => m.mutate()}>Оформить заказ</button>
        {miss && <div className="banner"><b>Не хватает продуктов</b>
          <table className="inner"><thead><tr><th>Ингредиент</th><th className="r">Нужно</th><th className="r">Есть</th></tr></thead>
            <tbody>{miss.map(x => <tr key={x.product}><td>{x.product}, {x.unit}</td><td className="r">{n2(x.need)}</td><td className="r">{n2(x.have)}</td></tr>)}</tbody></table>
          <button onClick={() => setMiss(null)}>Понятно</button></div>}
      </div>
    </aside>
  </div>
}
