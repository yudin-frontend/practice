
import math
import uuid

from clock import clock
from db import q, tx

CRIT, WARN = 12, 48   # пороги в часах
EPS = 1e-9


class Shortage(Exception):
  
    def __init__(s, missing):
        super().__init__("Не хватает продуктов")
        s.missing = missing


def level(h):
    return "crit" if h < CRIT else "warn" if h < WARN else "ok"


def _positive(value, what):
    value = float(value)
    if not math.isfinite(value) or value <= 0:
        raise ValueError(f"{what}: нужно число больше нуля")
    return value


def _dec(r, now):
    r["hours_left"] = (r["expires_at"] - now) / 3600
    r["level"] = level(r["hours_left"])
    return r


def receive(number, items):
    number = (number or "").strip()
    if not number or not items:
        raise ValueError("Нужен номер поставки и хотя бы одна позиция")
    with tx() as c:
        if c.execute("select 1 from deliveries where number=?", (number,)).fetchone():
            raise ValueError("Поставка с таким номером уже есть")
        now = clock.now()
        did = str(uuid.uuid4())
        c.execute("insert into deliveries values(?,?,?)", (did, number, now))
        for it in items:
            p = c.execute("select * from products where id=?", (it["product_id"],)).fetchone()
            if not p:
                raise ValueError("Неверная позиция: продукт не найден")
            qty = _positive(it["qty"], "Количество")
        
            h = it.get("shelf_hours")
            h = _positive(p["shelf_hours"] if h is None else h, "Срок годности")
            cur = c.execute("insert into batches(delivery_id,product_id,qty_initial,qty_remaining,received_at,expires_at)"
                            " values(?,?,?,?,?,?)", (did, p["id"], qty, qty, now, now + h * 3600))
            c.execute("insert into movements(batch_id,type,qty,at) values(?,'receipt',?,?)", (cur.lastrowid, qty, now))
    return did


def available(c, pid, now=None):
    now = clock.now() if now is None else now
    return c.execute("select coalesce(sum(qty_remaining),0) from batches where product_id=? and expires_at>?",
                     (pid, now)).fetchone()[0]


def consume(c, pid, qty, order_id=None, now=None):
    
    now = clock.now() if now is None else now
    left = qty
    rows = c.execute("select id,qty_remaining from batches where product_id=? and expires_at>? and qty_remaining>0"
                     " order by expires_at, id", (pid, now)).fetchall()
    for b in rows:
        t = min(left, b["qty_remaining"])
        rest = b["qty_remaining"] - t
        rest = 0 if rest < EPS else round(rest, 9)  
        c.execute("update batches set qty_remaining=? where id=?", (rest, b["id"]))
        c.execute("insert into movements(batch_id,type,qty,order_id,at) values(?,'consume',?,?,?)",
                  (b["id"], t, order_id, now))
        left -= t
        if left <= EPS:
            return
    p = c.execute("select name,unit from products where id=?", (pid,)).fetchone()
    raise Shortage([{"product": p["name"], "unit": p["unit"], "need": round(qty, 3), "have": round(qty - left, 3)}])


def stock():
    now = clock.now()
    rows = q("select p.id,p.name,p.unit,coalesce(sum(b.qty_remaining),0) qty,min(b.expires_at) next_expiry,"
             " count(b.id) batches_count,"
             " (select coalesce(sum(m.qty),0) from movements m join batches b3 on b3.id=m.batch_id"
             "  where b3.product_id=p.id and m.type='writeoff') written_off"
             " from products p left join batches b on b.product_id=p.id and b.expires_at>? and b.qty_remaining>0"
             " group by p.id order by p.name", (now,))
    for r in rows:
        if r["next_expiry"]:
            r["hours_left"] = (r["next_expiry"] - now) / 3600
            r["level"] = level(r["hours_left"])
    return rows


def batches(pid):
    now = clock.now()
    return [_dec(r, now) for r in q(
        "select b.id,d.number,b.qty_initial,b.qty_remaining,b.received_at,b.expires_at from batches b"
        " join deliveries d on d.id=b.delivery_id where b.product_id=? and b.qty_remaining>0 and b.expires_at>?"
        " order by b.expires_at, b.id", (pid, now))]


def expiring(hours):
    now = clock.now()
    return [_dec(r, now) for r in q(
        "select b.id,p.name,p.unit,b.qty_remaining,b.expires_at from batches b join products p on p.id=b.product_id"
        " where b.qty_remaining>0 and b.expires_at>? and b.expires_at<=? order by b.expires_at",
        (now, now + hours * 3600))]


def writeoff_expired():
    n = clock.now()
    if not q("select 1 from batches where expires_at<=? and qty_remaining>0 limit 1", (n,)):
        return 0
    with tx() as c:
        rows = c.execute("select id,qty_remaining from batches where expires_at<=? and qty_remaining>0", (n,)).fetchall()
        for b in rows:
            c.execute("insert into movements(batch_id,type,qty,at) values(?,'writeoff',?,?)",
                      (b["id"], b["qty_remaining"], n))
            c.execute("update batches set qty_remaining=0 where id=?", (b["id"],))
    return len(rows)
