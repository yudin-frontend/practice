export type Level = 'ok' | 'warn' | 'crit'
export interface Ingredient { id: number; name: string; unit: string; shelf_hours: number }
export interface StockRow { id: number; name: string; unit: string; qty: number; hours_left?: number; level?: Level; batches_count: number; written_off: number }
export interface Batch { id: number; number: string; qty_initial: number; qty_remaining: number; hours_left: number; level: Level }
export interface Dish { category: string; forecast_hours: number | null; id: number; name: string; price: number; max_portions: number; in_stop: boolean; manual: boolean; reason: string; ingredients: { product: string; qty: number; unit: string }[] }
export interface Offer { id: number; name: string; price: number; score: number; hours_left: number; reason: string; terms: { product: string; urgency: number; pressure: number; competition: number; value: number }[] }
export interface Expiring { id: number; name: string; unit: string; qty_remaining: number; hours_left: number; level: Level }
export interface Analytics { writeoffs: { name: string; qty: number }[]; deficit: { product: string; unit: string; hours_left: number; order_qty: number }[]; consumption: { name: string; qty: number }[]; rejections: { product: string; n: number }[] }
export interface DeliveryRow { number: string; created_at: number; items: number; total_qty: number }
export interface OrderRow { id: number; created_at: number; status: string; items: { dish: string; qty: number }[] }
export interface Emulator { on: boolean; speed: number }
export class ApiError extends Error {
  constructor(public status: number, public data: any) {
    super(data?.error || (typeof data?.detail === 'string' ? data.detail : 'Ошибка запроса'))
  }
}
async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch('/api' + url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
  const data = await r.json().catch(() => null)
  if (!r.ok) throw new ApiError(r.status, data)
  return data as T
}
export const api = {
  get: <T,>(u: string) => call<T>('GET', u),
  post: <T,>(u: string, b: unknown) => call<T>('POST', u, b),
  put: <T,>(u: string) => call<T>('PUT', u),
  del: <T,>(u: string) => call<T>('DELETE', u),
}
