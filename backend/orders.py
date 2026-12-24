
import math
from collections import defaultdict

from clock import clock
from db import q, tx
from warehouse import EPS, Shortage, available, consume, stock


def _ru(x):
 
    return f"{x:.2f}".rstrip("0").rstrip(".").replace(".", ",")


def recipes():
    r = defaultdict(list)
    for x in q("select i.dish_id,i.product_id,i.qty,p.name,p.unit from dish_ingredients i"
               " join products p on p.id=i.product_id"):
        r[x["dish_id"]].append(x)
    return r


def create_order(items):
    if not items:
        raise ValueError("Пустой заказ")
    portions = defaultdict(int)               
    for it in items:
        if it["qty"] < 1:
            raise ValueError("Неверное блюдо или количество")
        portions[it["dish_id"]] += it["qty"]
    with tx() as c:
        now = clock.now()                          
        need = defaultdict(float)                 
        for dish_id, count in portions.items():
            m = c.execute("select manual_stop from dishes where id=?", (dish_id,)).fetchone()
            rows = c.execute("select product_id,qty from dish_ingredients where dish_id=?", (dish_id,)).fetchall()
            if not m or not rows:
                raise ValueError("Неверное блюдо или количество")
            if m[0]:
                raise ValueError("Блюдо в ручном стопе")
            for r in rows:
                need[r["product_id"]] += r["qty"] * count
        missing = []
        for pid, n in need.items():
            have = available(c, pid, now)
            if have + EPS < n:
                p = c.execute("select name,unit from products where id=?", (pid,)).fetchone()
                missing.append({"product": p["name"], "unit": p["unit"], "need": round(n, 3), "have": round(have, 3)})
        if missing:
            raise Shortage(missing)
        oid = c.execute("insert into orders(created_at,status) values(?,'done')", (now,)).lastrowid
        for dish_id, count in portions.items():
            c.execute("insert into order_items values(?,?,?)", (oid, dish_id, count))
        for pid, n in need.items():
            consume(c, pid, n, oid, now)
    return oid


def dishes_state():
    av = {r["id"]: r["qty"] for r in stock()}
    rec, rt, out = recipes(), rates(), []
    for d in q("select * from dishes order by name"):
        ing = rec[d["id"]]
        portions = min((int(av[i["product_id"]] / i["qty"] + EPS) for i in ing), default=0)
        why = [f"нет {i['name']}: нужно {_ru(i['qty'])} {i['unit']}, есть {_ru(av[i['product_id']])}"
               for i in ing if av[i["product_id"]] + EPS < i["qty"]]
        if not ing:
            why.append("не задан состав")
        manual = bool(d["manual_stop"])
        if manual:
            why.append("ручной стоп")
        fc = [(av[i["product_id"]] - i["qty"]) / rt[i["product_id"]] for i in ing
              if rt.get(i["product_id"], 0) > 0 and av[i["product_id"]] >= i["qty"]]
        out.append({**d,
                    "forecast_hours": round(min(fc), 1) if fc and portions >= 1 and not manual else None,
                    "manual": manual, "max_portions": portions, "in_stop": portions < 1 or manual,
                    "reason": "; ".join(why),
                    "ingredients": [{"product": i["name"], "qty": i["qty"], "unit": i["unit"]} for i in ing]})
    return out


def hot_offers(H=72, K=10):
    """score = max(term) + 0.3*сумма(остальных); term = urgency * pressure / sqrt(число блюд с этим продуктом)."""
    now, rec = clock.now(), recipes()
    use = defaultdict(int)
    for lst in rec.values():
        for i in lst:
            use[i["product_id"]] += 1
    near = {}                                      
    for b in q("select id,product_id,qty_remaining,expires_at from batches where qty_remaining>0 and expires_at>?"
               " order by expires_at, id", (now,)):
        near.setdefault(b["product_id"], b)
    out = []
    for d in dishes_state():
        if d["in_stop"]:
            continue
        terms = []
        for i in rec[d["id"]]:
            b = near.get(i["product_id"])
            if not b:
                continue
            h = (b["expires_at"] - now) / 3600
            urg = max(0, min(1, 1 - h / H))
            pres = min(1, b["qty_remaining"] / (i["qty"] * K))
            comp = math.sqrt(use[i["product_id"]])
            terms.append({"value": urg * pres / comp, "i": i, "b": b, "h": h, "urg": urg, "pres": pres, "comp": comp})
        if not terms:
            continue
        terms.sort(key=lambda t: -t["value"])
        score = terms[0]["value"] + 0.3 * sum(t["value"] for t in terms[1:])
        if score < 0.01:
            continue
        top = terms[0]
        i, b = top["i"], top["b"]
        enough = int(b["qty_remaining"] / i["qty"] + EPS)
        tail = f"хватит на {enough} порц." if enough else "меньше одной порции"
        out.append({"id": d["id"], "name": d["name"], "price": d["price"], "score": round(score, 3),
                    "hours_left": round(top["h"], 1),
                    "terms": [{"product": t["i"]["name"], "urgency": round(t["urg"], 2), "pressure": round(t["pres"], 2),
                               "competition": round(t["comp"], 2), "value": round(t["value"], 3)} for t in terms],
                    "reason": f"{i['name']} (партия №{b['id']}) истекает через {top['h']:.0f} ч, "
                              f"осталось {_ru(b['qty_remaining'])} {i['unit']}, {tail}"})
    return sorted(out, key=lambda x: -x["score"])


def rates():
    
    now = clock.now()
    first = q("select min(at) t from movements where type='consume'")[0]["t"]
    if first is None:
        return {}
    hours = max(1.0, min(24.0, (now - first) / 3600))
    rows = q("select b.product_id pid,sum(m.qty) s from movements m join batches b on b.id=m.batch_id"
             " where m.type='consume' and m.at>? group by 1", (now - 86400,))
    return {r["pid"]: r["s"] / hours for r in rows}


def log_deficit(missing):
    with tx() as c:
        for m in missing:
            c.execute("insert into deficits(product,need,have,at) values(?,?,?,?)",
                      (m["product"], m["need"], m["have"], clock.now()))


def suggestions():
    rt, out = rates(), []
    for p in stock():
        r = rt.get(p["id"], 0)
        if r <= 0:
            continue
        left = p["qty"] / r
        if left < 12:
            out.append({"product": p["name"], "unit": p["unit"], "hours_left": round(left, 1),
                        "order_qty": round(max(r * 24 - p["qty"], 0), 2)})
    return sorted(out, key=lambda x: x["hours_left"])


def analytics():
    rt = rates()
    names = {r["id"]: f"{r['name']}, {r['unit']}" for r in q("select id,name,unit from products")}
    return {
        "writeoffs": q("select p.name || ', ' || p.unit name,round(sum(m.qty),2) qty from movements m join batches b on b.id=m.batch_id"
                       " join products p on p.id=b.product_id where m.type='writeoff' group by p.id order by 2 desc"),
        "deficit": suggestions(),
        "consumption": sorted([{"name": names[pid], "qty": round(r * 24, 2)} for pid, r in rt.items()],
                              key=lambda x: -x["qty"]),
        "rejections": q("select product,count(*) n from deficits group by product order by n desc"),
    }
