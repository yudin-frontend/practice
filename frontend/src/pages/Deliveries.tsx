import { FormEvent, useState } from 'react'
import { Plus, Trash2, Truck, X } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, DeliveryRow, Ingredient } from '../shared/api'
import { dt, Empty, n2, Panel, Skeleton, useToast } from '../shared/ui'

interface Row { product_id: string; qty: string; hours: string }
const blank = (): Row => ({ product_id: '', qty: '', hours: '' })
const newNumber = () => 'П-' + Date.now().toString().slice(-6)

export default function Deliveries() {
  const list = useQuery({ queryKey: ['deliveries'], queryFn: () => api.get<DeliveryRow[]>('/deliveries') })
  const ing = useQuery({ queryKey: ['products'], queryFn: () => api.get<Ingredient[]>('/products') })
  const qc = useQueryClient(), toast = useToast()
  const [show, setShow] = useState(false), [num, setNum] = useState(newNumber), [rows, setRows] = useState<Row[]>([blank()])
  const upd = (i: number, k: keyof Row, v: string) => setRows(r => r.map((x, j) => j === i ? { ...x, [k]: v } : x))
  const m = useMutation({
    mutationFn: () => api.post('/deliveries', { number: num, items: rows.map(r => ({ product_id: +(r.product_id || ing.data?.[0]?.id || 0), qty: +r.qty, shelf_hours: r.hours === '' ? null : +r.hours })) }),
    onSuccess: () => { toast('Поставка ' + num + ' принята'); setShow(false); setRows([blank()]); setNum(newNumber()); qc.invalidateQueries() },
    onError: (e: Error) => toast(e.message, 'err'),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!num.trim()) return toast('Укажите номер поставки', 'err')
    if (rows.some(r => !(+r.qty > 0) || (r.hours !== '' && !(+r.hours > 0)))) return toast('Количество и срок должны быть больше нуля', 'err')
    m.mutate()
  }
  return <>
    <div className="filters">
      <button className={show ? '' : 'primary'} onClick={() => setShow(!show)}>{show ? <X size={16} /> : <Plus size={16} />}{show ? 'Закрыть форму' : 'Новая поставка'}</button>
    </div>
    {show && <Panel title="Приём поставки" note="Пустой срок годности означает срок по умолчанию для продукта">
      <form onSubmit={submit} noValidate>
        <label className="field narrow">Номер поставки<input value={num} onChange={e => setNum(e.target.value)} /></label>
        {rows.map((r, i) => <div className="line" key={i}>
          <label className="field grow">Продукт<select value={r.product_id} onChange={e => upd(i, 'product_id', e.target.value)}>
            {ing.data?.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</select></label>
          <label className="field">Количество<input type="number" step="any" min="0" value={r.qty} onChange={e => upd(i, 'qty', e.target.value)} /></label>
          <label className="field">Срок годности, ч<input type="number" step="any" min="0" placeholder="по умолчанию" value={r.hours} onChange={e => upd(i, 'hours', e.target.value)} /></label>
          <button type="button" className="icon" aria-label="Удалить позицию" disabled={rows.length === 1} onClick={() => setRows(x => x.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
        </div>)}
        <div className="actions">
          <button type="button" onClick={() => setRows(x => [...x, blank()])}><Plus size={16} />Добавить позицию</button>
          <button className="primary" disabled={m.isPending || !ing.data?.length}>Принять поставку</button>
        </div>
      </form>
    </Panel>}
    {!list.data ? <Skeleton error={list.isError} /> : list.data.length ? <div className="card tw"><table>
      <thead><tr><th>Номер</th><th>Дата приёма</th><th className="r">Позиций</th><th className="r">Суммарное количество</th></tr></thead>
      <tbody>{list.data.map(d => <tr key={d.number}><td className="strong">{d.number}</td><td>{dt(d.created_at)}</td><td className="r">{d.items}</td><td className="r">{n2(d.total_qty)}</td></tr>)}</tbody>
    </table></div> : <Empty icon={<Truck size={28} />} text="Поставок пока нет" />}
  </>
}
