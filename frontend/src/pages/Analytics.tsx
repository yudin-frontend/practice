import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Analytics, api } from '../shared/api'
import { fh, n2, Panel, Skeleton } from '../shared/ui'

// горизонтальные столбцы: названия продуктов читаются целиком и не пропускаются
const chart = (rows: { name: string; qty: number }[], color: string, empty: string) => rows.length
  ? <ResponsiveContainer width="100%" height={rows.length * 34 + 30}>
    <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 12 }}>
      <CartesianGrid horizontal={false} stroke="rgba(42,44,65,.08)" />
      <XAxis type="number" stroke="rgba(42,44,65,.4)" fontSize={12} tickLine={false} axisLine={false} />
      <YAxis type="category" dataKey="name" width={124} stroke="#2A2C41" fontSize={12} tickLine={false} interval={0} />
      <Tooltip cursor={{ fill: 'rgba(42,44,65,.05)' }} formatter={v => [n2(Number(v)), 'Количество']}
        contentStyle={{ background: '#FFFFFF', border: '1px solid rgba(42,44,65,.15)', borderRadius: 8 }} />
      <Bar dataKey="qty" fill={color} barSize={14} radius={[0, 4, 4, 0]} isAnimationActive={false} />
    </BarChart></ResponsiveContainer>
  : <p className="m">{empty}</p>

export default function AnalyticsPage() {
  const q = useQuery({ queryKey: ['analytics'], queryFn: () => api.get<Analytics>('/analytics') })
  const data = q.data
  if (!data) return <Skeleton error={q.isError} />
  return <>
    <Panel title="Что пора докупить" note="Продукты, которых при текущем темпе хватит меньше чем на 12 часов" flush>
      {data.deficit.length ? <table><thead><tr><th>Продукт</th><th>Хватит на</th><th className="r">Заказать на сутки</th></tr></thead>
        <tbody>{data.deficit.map(s => <tr key={s.product}><td className="strong">{s.product}</td><td>{fh(s.hours_left)}</td><td className="r">≈ {n2(s.order_qty)} <span className="unit">{s.unit}</span></td></tr>)}</tbody></table>
        : <p className="m pad">Запасов достаточно</p>}
    </Panel>
    <div className="two">
      <Panel title="Расход за сутки" note="По текущему темпу, в единицах продукта">{chart(data.consumption, '#2A2C41', 'Данных пока нет')}</Panel>
      <Panel title="Списано из-за просрочки" note="За всё время, в единицах продукта">{chart(data.writeoffs, '#FF724C', 'Списаний не было')}</Panel>
    </div>
    <Panel title="Самые дефицитные ингредиенты" note="Сколько заказов отклонено из-за нехватки продукта" flush>
      {data.rejections.length ? <table><thead><tr><th>Продукт</th><th className="r">Отказов</th></tr></thead>
        <tbody>{data.rejections.map(r => <tr key={r.product}><td>{r.product}</td><td className="r">{r.n}</td></tr>)}</tbody></table>
        : <p className="m pad">Отказов пока не было</p>}
    </Panel>
  </>
}
