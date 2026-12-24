import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight, ClipboardList } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api, OrderRow } from '../shared/api'
import { Badge, dt, Empty, Skeleton } from '../shared/ui'

export default function Orders() {
  const orders = useQuery({ queryKey: ['orders'], queryFn: () => api.get<OrderRow[]>('/orders') })
  const [open, setOpen] = useState<number[]>([])
  const data = orders.data
  if (!data) return <Skeleton error={orders.isError} />
  if (!data.length) return <Empty icon={<ClipboardList size={28} />} text="Заказов пока нет" />
  const toggle = (id: number) => setOpen(x => x.includes(id) ? x.filter(i => i !== id) : [...x, id])
  return <div className="card tw"><table>
    <thead><tr><th>Заказ</th><th>Дата</th><th>Состав</th><th className="r">Порций</th><th>Статус</th></tr></thead>
    <tbody>{data.map(o => <Fragment key={o.id}>
      <tr className="click" onClick={() => toggle(o.id)}>
        <td><button className="expander" aria-expanded={open.includes(o.id)} onClick={e => { e.stopPropagation(); toggle(o.id) }}>
          {open.includes(o.id) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}№ {o.id}</button></td>
        <td>{dt(o.created_at)}</td><td className="m clip">{o.items.map(i => i.dish).join(', ')}</td>
        <td className="r">{o.items.reduce((s, i) => s + i.qty, 0)}</td><td><Badge>Принят</Badge></td></tr>
      {open.includes(o.id) && <tr className="detail"><td colSpan={5} className="sub">{o.items.map(i => <div key={i.dish}>{i.dish} × {i.qty}</div>)}</td></tr>}
    </Fragment>)}</tbody></table></div>
}
