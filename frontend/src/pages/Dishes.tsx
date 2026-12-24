import { FormEvent, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, Dish, Ingredient } from '../shared/api'
import { n2, Panel, rub, Skeleton, Tabs, useToast } from '../shared/ui'

const emptyRow = () => ({ product_id: '', qty: '' })
const CATEGORIES = ['Горячее', 'Салаты', 'Завтраки', 'Десерты', 'Основное']

export default function Dishes() {
  const ing = useQuery({ queryKey: ['products'], queryFn: () => api.get<Ingredient[]>('/products') })
  const dishes = useQuery({ queryKey: ['dishes'], queryFn: () => api.get<Dish[]>('/dishes') })
  const qc = useQueryClient(), toast = useToast()
  const [tab, setTab] = useState<'i' | 'd'>('i')
  const [iname, setIname] = useState(''), [unit, setUnit] = useState('кг'), [shelf, setShelf] = useState('72')
  const [dname, setDname] = useState(''), [price, setPrice] = useState(''), [category, setCategory] = useState(CATEGORIES[0]), [rows, setRows] = useState([emptyRow()])
  const ok = () => { toast('Сохранено'); qc.invalidateQueries() }, err = (e: Error) => toast(e.message, 'err')
  const addI = useMutation({ mutationFn: () => api.post('/products', { name: iname, unit, shelf_hours: +shelf }), onSuccess: () => { ok(); setIname('') }, onError: err })
  const addD = useMutation({
    mutationFn: () => api.post('/dishes', { name: dname, price: +price, category, ingredients: rows.map(r => ({ product_id: +(r.product_id || ing.data?.[0]?.id || 0), qty: +r.qty })) }),
    onSuccess: () => { ok(); setDname(''); setPrice(''); setRows([emptyRow()]) }, onError: err,
  })
  if (!ing.data || !dishes.data) return <Skeleton error={ing.isError || dishes.isError} />
  const upd = (i: number, k: 'product_id' | 'qty', v: string) => setRows(x => x.map((y, j) => j === i ? { ...y, [k]: v } : y))
  const send = (f: () => void) => (e: FormEvent) => { e.preventDefault(); f() }

  return <>
    <Tabs<'i' | 'd'> value={tab} onChange={setTab} items={[['i', 'Ингредиенты'], ['d', 'Блюда']]} />
    {tab === 'i' ? <>
      <Panel title="Новый ингредиент">
        <form className="line" onSubmit={send(() => addI.mutate())}>
          <label className="field grow">Название<input required value={iname} onChange={e => setIname(e.target.value)} /></label>
          <label className="field">Единица<select value={unit} onChange={e => setUnit(e.target.value)}><option>кг</option><option>л</option><option>шт</option></select></label>
          <label className="field">Срок годности, ч<input required type="number" min="0" step="any" value={shelf} onChange={e => setShelf(e.target.value)} /></label>
          <button className="primary" disabled={addI.isPending}>Добавить</button>
        </form>
      </Panel>
      <div className="card tw"><table><thead><tr><th>Название</th><th>Единица</th><th className="r">Срок по умолчанию, ч</th></tr></thead>
        <tbody>{ing.data.map(i => <tr key={i.id}><td className="strong">{i.name}</td><td>{i.unit}</td><td className="r">{n2(i.shelf_hours)}</td></tr>)}</tbody></table></div>
    </> : <>
      <Panel title="Новое блюдо" note="Количество указывается на одну порцию">
        <form onSubmit={send(() => addD.mutate())}>
          <div className="line">
            <label className="field grow">Название<input required value={dname} onChange={e => setDname(e.target.value)} /></label>
            <label className="field">Категория<select value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
            <label className="field">Цена, ₽<input required type="number" min="0" value={price} onChange={e => setPrice(e.target.value)} /></label>
          </div>
          {rows.map((r, i) => <div className="line" key={i}>
            <label className="field grow">Ингредиент<select value={r.product_id} onChange={e => upd(i, 'product_id', e.target.value)}>
              {ing.data.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}</select></label>
            <label className="field">Количество<input required type="number" min="0" step="any" value={r.qty} onChange={e => upd(i, 'qty', e.target.value)} /></label>
            <button type="button" className="icon" aria-label="Удалить ингредиент" disabled={rows.length === 1} onClick={() => setRows(x => x.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
          </div>)}
          <div className="actions">
            <button type="button" onClick={() => setRows(x => [...x, emptyRow()])}><Plus size={16} />Добавить ингредиент</button>
            <button className="primary" disabled={addD.isPending}>Создать блюдо</button>
          </div>
        </form>
      </Panel>
      <div className="card tw"><table><thead><tr><th>Блюдо</th><th>Категория</th><th className="r">Цена</th><th>Состав</th></tr></thead>
        <tbody>{dishes.data.map(d => <tr key={d.id}><td className="dname">{d.name}</td><td>{d.category}</td><td className="r">{rub(d.price)}</td>
          <td className="m">{d.ingredients.map(i => `${i.product} ${n2(i.qty)} ${i.unit}`).join(' · ')}</td></tr>)}</tbody></table></div>
    </>}
  </>
}
