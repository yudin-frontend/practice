import { useState } from 'react'
import { Ban, CircleCheck, TrendingDown } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, Dish } from '../shared/api'
import { Badge, Empty, fh, Skeleton, Tabs, useToast } from '../shared/ui'

type Tab = 'auto' | 'manual' | 'soon'

export default function StopList() {
  const dishes = useQuery({ queryKey: ['dishes'], queryFn: () => api.get<Dish[]>('/dishes') })
  const qc = useQueryClient(), toast = useToast()
  const [tab, setTab] = useState<Tab>('auto'), [sel, setSel] = useState(''), [sure, setSure] = useState(false)
  const m = useMutation({
    mutationFn: (v: { id: number; on: boolean }) => v.on ? api.put(`/stoplist/${v.id}`) : api.del(`/stoplist/${v.id}`),
    onSuccess: () => { qc.invalidateQueries(); setSure(false); setSel('') }, onError: (e: Error) => toast(e.message, 'err'),
  })
  const data = dishes.data
  if (!data) return <Skeleton error={dishes.isError} />
  const rows = data.filter(d => d.in_stop && (tab === 'manual' ? d.manual : !d.manual))
  const free = data.filter(d => !d.manual), id = +(sel || free[0]?.id || 0)
  const soon = data.filter(d => !d.in_stop && d.forecast_hours != null).sort((a, b) => a.forecast_hours! - b.forecast_hours!)

  return <>
    <Tabs<Tab> value={tab} onChange={v => { setTab(v); setSure(false) }} items={[['auto', 'Автоматический'], ['manual', 'Ручной'], ['soon', 'Прогноз']]} />
    {tab === 'soon' ? (soon.length ? <div className="card">
      <div className="tw"><table>
        <thead><tr><th>Блюдо</th><th className="r">Порций сейчас</th><th>Уйдёт в стоп примерно через</th></tr></thead>
        <tbody>{soon.map(d => <tr key={d.id}><td className="dname">{d.name}</td><td className="r">{d.max_portions}</td>
          <td><Badge tone={d.forecast_hours! < 3 ? 'crit' : d.forecast_hours! < 12 ? 'warn' : 'plain'}>{fh(d.forecast_hours!)}</Badge></td></tr>)}</tbody></table></div>
      <p className="m foot">Остаток ингредиента делится на средний расход за последние 24 часа, учитывается самый быстро заканчивающийся.</p>
    </div> : <Empty icon={<TrendingDown size={28} />} text="Пока мало данных для прогноза: нужны заказы" />) : <>
      {tab === 'manual' && <div className="filters">
        <select aria-label="Блюдо" value={sel} onChange={e => { setSel(e.target.value); setSure(false) }}>{free.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        {sure ? <><button className="primary" onClick={() => m.mutate({ id, on: true })}>Подтвердить стоп</button><button onClick={() => setSure(false)}>Отмена</button></>
          : <button onClick={() => setSure(true)} disabled={!id}><Ban size={16} />Поставить в стоп</button>}
      </div>}
      {rows.length ? <div className="card tw"><table>
        <thead><tr><th>Блюдо</th><th>Тип</th><th>Причина</th><th /></tr></thead>
        <tbody>{rows.map(d => <tr key={d.id}><td className="dname">{d.name}</td>
          <td><Badge tone={d.manual ? 'ink' : 'crit'}>{d.manual ? 'Ручной' : 'Нет продуктов'}</Badge></td><td>{d.reason}</td>
          <td className="r">{d.manual && <button onClick={() => m.mutate({ id: d.id, on: false })}>Снять</button>}</td></tr>)}</tbody></table></div>
        : <Empty icon={<CircleCheck size={28} />} text={tab === 'auto' ? 'Все блюда обеспечены продуктами' : 'Ручных стопов нет'} />}
    </>}
  </>
}
