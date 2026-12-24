import { Fragment, useState } from 'react'
import { ChevronDown, ChevronRight, ChevronUp, Package, Search, TriangleAlert } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api, Batch, Expiring, StockRow } from '../shared/api'
import { Empty, fh, LevelBadge, Life, n2, Skeleton } from '../shared/ui'

function Batches({ id, unit }: { id: number; unit: string }) {
  const { data } = useQuery({ queryKey: ['batches', id], queryFn: () => api.get<Batch[]>(`/stock/${id}/batches`) })
  const [asc, setAsc] = useState(true)
  if (!data) return <span className="m">Загрузка…</span>
  if (!data.length) return <span className="m">Активных партий нет</span>
  const rows = [...data].sort((a, b) => asc ? a.hours_left - b.hours_left : b.hours_left - a.hours_left)
  return <table className="inner">
    <thead><tr><th>Партия</th><th>Поставка</th><th className="r">Остаток</th>
      <th><button className="th-sort" onClick={() => setAsc(!asc)}>Осталось {asc ? <ChevronUp size={13} /> : <ChevronDown size={13} />}</button></th>
      <th>Статус</th></tr></thead>
    <tbody>{rows.map(b => <tr key={b.id}>
      <td>№ {b.id}</td><td>{b.number}</td><td className="r">{n2(b.qty_remaining)} <span className="unit">{unit}</span></td>
      <td><Life level={b.level} hours={b.hours_left} /></td><td><LevelBadge l={b.level} /></td></tr>)}</tbody>
  </table>
}

type Filter = 'all' | 'valid' | 'expiring' | 'written'

export default function Stock() {
  const st = useQuery({ queryKey: ['stock'], queryFn: () => api.get<StockRow[]>('/stock') })
  const ex = useQuery({ queryKey: ['expiring24'], queryFn: () => api.get<Expiring[]>('/expiring?hours=24') })
  const urg = useQuery({ queryKey: ['expiring12'], queryFn: () => api.get<Expiring[]>('/expiring?hours=12') })
  const [q, setQ] = useState(''), [f, setF] = useState<Filter>('all'), [open, setOpen] = useState<number[]>([])
  if (!st.data) return <Skeleton error={st.isError} />
  const d = st.data
  const soon = (r: StockRow) => r.level === 'warn' || r.level === 'crit'
  const rows = d.filter(r => r.name.toLowerCase().includes(q.trim().toLowerCase()) &&
    (f === 'all' || (f === 'valid' && r.level === 'ok') || (f === 'expiring' && soon(r)) || (f === 'written' && r.written_off > 0)))
  const kpi: [string, number, boolean][] = [
    ['Ингредиентов', d.length, false],
    ['Партий на складе', d.reduce((s, r) => s + r.batches_count, 0), false],
    ['Партий истекает за 24 ч', ex.data?.length ?? 0, !!ex.data?.length],
    ['Позиций со списаниями', d.filter(r => r.written_off > 0).length, false]]
  const toggle = (id: number) => setOpen(o => o.includes(id) ? o.filter(x => x !== id) : [...o, id])

  return <>
    <dl className="kpis card">{kpi.map(([t, v, alert]) => <div className={alert ? 'alert' : ''} key={t}><dt>{t}</dt><dd>{v}</dd></div>)}</dl>
    {!!urg.data?.length && <section className="urgent">
      <h2><TriangleAlert size={18} />Срочно: истекают в ближайшие 12 часов <span className="count">{urg.data.length}</span></h2>
      <ul>{urg.data.slice(0, 6).map(x => <li key={x.id}><span>{x.name}</span><span className="m">{n2(x.qty_remaining)} {x.unit}</span><b>{fh(x.hours_left)}</b></li>)}</ul>
    </section>}
    <div className="filters">
      <label className="search"><Search size={16} /><input placeholder="Поиск по названию" value={q} onChange={e => setQ(e.target.value)} /></label>
      <div className="seg">{([['all', 'Все'], ['valid', 'В норме'], ['expiring', 'Истекают'], ['written', 'Со списаниями']] as [Filter, string][]).map(([k, t]) =>
        <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{t}</button>)}</div>
    </div>
    {rows.length ? <div className="card tw"><table>
      <thead><tr><th>Продукт</th><th className="r">Доступно</th><th className="r">Списано</th><th>Ближайший срок</th><th>Статус</th><th className="r">Партий</th></tr></thead>
      <tbody>{rows.map(r => <Fragment key={r.id}>
        <tr className="click" onClick={() => toggle(r.id)}>
          <td><button className="expander" aria-expanded={open.includes(r.id)} onClick={e => { e.stopPropagation(); toggle(r.id) }}>
            {open.includes(r.id) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{r.name}</button></td>
          <td className="r strong">{n2(r.qty)} <span className="unit">{r.unit}</span></td>
          <td className="r">{r.written_off ? n2(r.written_off) : <span className="unit">0</span>}</td>
          <td>{r.level && r.hours_left != null ? <Life level={r.level} hours={r.hours_left} /> : <span className="unit">—</span>}</td>
          <td>{r.level ? <LevelBadge l={r.level} /> : <span className="badge soft">Нет в наличии</span>}</td>
          <td className="r">{r.batches_count}</td></tr>
        {open.includes(r.id) && <tr className="detail"><td colSpan={6} className="sub"><Batches id={r.id} unit={r.unit} /></td></tr>}
      </Fragment>)}</tbody></table></div>
      : <Empty icon={<Package size={28} />} text="Ничего не найдено" />}
  </>
}
