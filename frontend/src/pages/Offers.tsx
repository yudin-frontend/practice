import { useState } from 'react'
import { ChevronDown, ChevronUp, Leaf, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, Offer } from '../shared/api'
import { Empty, n2, rub, Skeleton, useCart, useToast } from '../shared/ui'

export default function Offers() {
  const offers = useQuery({ queryKey: ['offers'], queryFn: () => api.get<Offer[]>('/hot-offers') })
  const { add } = useCart(), toast = useToast(), nav = useNavigate()
  const [open, setOpen] = useState<number[]>([])
  const data = offers.data
  if (!data) return <Skeleton error={offers.isError} />
  if (!data.length) return <Empty icon={<Leaf size={28} />} text="Пока нечего продвигать: все продукты свежие" />
  return <ol className="offers">{data.map((o, n) => {
    const priority = Math.min(100, Math.round(o.score * 100)), shown = open.includes(o.id)
    return <li className={'card offer' + (n === 0 ? ' first' : '')} key={o.id}>
      <span className="rank">{n + 1}</span>
      <div className="offer-main">
        <h2>{o.name}</h2><p>{o.reason}</p>
        <button className="link" aria-expanded={shown} onClick={() => setOpen(x => shown ? x.filter(i => i !== o.id) : [...x, o.id])}>
          {shown ? <ChevronUp size={14} /> : <ChevronDown size={14} />}{shown ? 'Скрыть расчёт' : 'Как посчитан приоритет'}</button>
      </div>
      <div className="meter"><span className="m">Приоритет</span><b>{priority}</b><span className="bar"><i style={{ width: priority + '%' }} /></span></div>
      <div className="offer-act"><span className="price">{rub(o.price)}</span>
        <button className={n === 0 ? 'primary' : ''} onClick={() => { add(o.id); toast(o.name + ': добавлено в заказ'); nav('/dashboard/orders/new') }}><Plus size={16} />В заказ</button></div>
      {shown && <div className="calc">
        <div className="tw"><table className="inner">
          <thead><tr><th>Продукт</th><th className="r">Срочность</th><th className="r">Давление</th><th className="r">Конкуренция</th><th className="r">Вклад</th></tr></thead>
          <tbody>{o.terms.map(t => <tr key={t.product}><td>{t.product}</td><td className="r">{n2(t.urgency)}</td><td className="r">{n2(t.pressure)}</td><td className="r">{n2(t.competition)}</td><td className="r">{t.value.toLocaleString('ru-RU', { maximumFractionDigits: 3 })}</td></tr>)}</tbody></table></div>
        <p className="m">Вклад = срочность × давление ÷ конкуренция. Срочность растёт по мере приближения срока ближайшей партии. Давление показывает, сколько продукта в партии относительно порции. Конкуренция равна корню из числа блюд с этим продуктом. Итог: лучший вклад плюс 0,3 от суммы остальных.</p>
      </div>}
    </li>
  })}</ol>
}
