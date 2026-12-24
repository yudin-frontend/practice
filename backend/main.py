
import asyncio
import logging
import os
import random
import sqlite3
import threading
import time
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import orders as o
import warehouse as w
from clock import clock
from db import conn, q, tx, version

log = logging.getLogger("freshstock")
em = {"on": True, "speed": 300.0}




class Strict(BaseModel):
    model_config = {"allow_inf_nan": False}   


class Item(Strict):
    product_id: int
    qty: float = Field(gt=0, le=1_000_000)
    shelf_hours: float | None = Field(None, gt=0, le=100_000)


class Delivery(Strict):
    number: str = Field(min_length=1, max_length=50)
    items: list[Item] = Field(min_length=1, max_length=200)


class OrderItem(Strict):
    dish_id: int
    qty: int = Field(1, ge=1, le=1000)


class Order(Strict):
    items: list[OrderItem] = Field(min_length=1, max_length=100)


class Emulator(Strict):
    on: bool
    speed: float = Field(300, ge=1, le=3600)   


class NewProduct(Strict):
    name: str = Field(min_length=1, max_length=80)
    unit: Literal["кг", "л", "шт"]
    shelf_hours: float = Field(gt=0, le=100_000)


class Ingredient(Strict):
    product_id: int
    qty: float = Field(gt=0, le=10_000)


class NewDish(Strict):
    name: str = Field(min_length=1, max_length=80)
    price: float = Field(ge=0, le=1_000_000)
    ingredients: list[Ingredient] = Field(min_length=1, max_length=50)
    category: str = Field("Основное", max_length=40)




def seed():
    products = [("Молоко", "л", 96), ("Сливки", "л", 72), ("Курица", "кг", 60), ("Томаты", "кг", 120),
                ("Сыр", "кг", 240), ("Мука", "кг", 2000), ("Яйца", "шт", 400), ("Салат", "кг", 48),
                ("Паста", "кг", 3000), ("Фарш говяжий", "кг", 72)]
    for name, unit, hours in products:
        conn.execute("insert into products(name,unit,shelf_hours) values(?,?,?)", (name, unit, hours))
    ids = {r["name"]: r["id"] for r in q("select * from products")}
    dishes = [
        ("Пицца Маргарита", 450, "Горячее", {"Мука": .25, "Томаты": .15, "Сыр": .2}),
        ("Паста карбонара", 420, "Горячее", {"Паста": .15, "Сливки": .1, "Яйца": 1}),
        ("Цезарь", 390, "Салаты", {"Курица": .15, "Салат": .1, "Яйца": 1, "Сыр": .03}),
        ("Болоньезе", 430, "Горячее", {"Паста": .15, "Фарш говяжий": .15, "Томаты": .1}),
        ("Омлет", 250, "Завтраки", {"Яйца": 3, "Молоко": .1}),
        ("Греческий салат", 330, "Салаты", {"Томаты": .2, "Салат": .1, "Сыр": .05}),
    ]
    for name, price, category, recipe in dishes:
        did = conn.execute("insert into dishes(name,price,category) values(?,?,?)", (name, price, category)).lastrowid
        for product, qty in recipe.items():
            conn.execute("insert into dish_ingredients values(?,?,?)", (did, ids[product], qty))
    first = {"Молоко": 6, "Сливки": 3, "Курица": 5, "Томаты": 6, "Сыр": 3, "Мука": 10, "Яйца": 60,
             "Салат": 3, "Паста": 8, "Фарш говяжий": 4}
    w.receive("П-001", [{"product_id": ids[k], "qty": v} for k, v in first.items()])
    w.receive("П-002", [{"product_id": ids[k], "qty": v, "shelf_hours": h} for k, v, h in
                        [("Сливки", 2, 10), ("Салат", 2, 20), ("Молоко", 4, 30), ("Томаты", 3, 40)]])


def background(stop: threading.Event):
    n = 0
    while not stop.wait(1):
        n += 1
        try:
            w.writeoff_expired()
            if em["on"] and n % 2 == 0:
                dishes = q("select id from dishes where manual_stop=0")
                chosen = random.sample(dishes, min(len(dishes), random.randint(1, 2)))
                if chosen:
                    try:
                        o.create_order([{"dish_id": d["id"], "qty": random.randint(1, 2)} for d in chosen])
                    except w.Shortage as e:
                        o.log_deficit(e.missing)
            if em["on"] and n % 20 == 0:
                all_products = q("select * from products")
                picked = random.sample(all_products, min(3, len(all_products)))
                w.receive(f"Э-{int(time.time())}-{n}",
                          [{"product_id": p["id"], "qty": round(random.uniform(2, 8), 1),
                            "shelf_hours": p["shelf_hours"] * random.uniform(.3, 1)} for p in picked])
        except Exception:
            log.exception("Ошибка фонового потока")


@asynccontextmanager
async def lifespan(_: FastAPI):
    seed()
    clock.set_speed(em["speed"])
    stop = threading.Event()
    threading.Thread(target=background, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(title="FreshStock", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
def invalid_request(_, __):
    # интерфейс ждёт строку, а не список ошибок pydantic
    return JSONResponse({"error": "Проверьте заполнение полей: значения должны быть положительными числами"}, 400)


def run(f, *args):
    try:
        return f(*args)
    except ValueError as e:
        raise HTTPException(400, str(e))




@app.post("/api/deliveries")
def post_delivery(d: Delivery):
    return {"id": run(w.receive, d.number, [i.model_dump() for i in d.items])}


@app.get("/api/deliveries")
def get_deliveries():
    return q("select d.number,d.created_at,count(b.id) items,coalesce(sum(b.qty_initial),0) total_qty"
             " from deliveries d left join batches b on b.delivery_id=d.id"
             " group by d.id order by d.created_at desc limit 30")


@app.get("/api/products")
def products():
    return q("select * from products order by name")


@app.post("/api/products")
def add_product(p: NewProduct):
    name = p.name.strip()
    if not name:
        raise HTTPException(400, "Укажите название ингредиента")
    try:
        with tx() as c:
            pid = c.execute("insert into products(name,unit,shelf_hours) values(?,?,?)",
                            (name, p.unit, p.shelf_hours)).lastrowid
    except sqlite3.IntegrityError:
        raise HTTPException(400, "Такой ингредиент уже есть")
    return {"id": pid}


@app.get("/api/stock")
def stock():
    return w.stock()


@app.get("/api/stock/{pid}/batches")
def batches(pid: int):
    return w.batches(pid)


@app.get("/api/expiring")
def expiring(hours: float = 48):
    return w.expiring(hours)




@app.get("/api/dishes")
def dishes():
    return o.dishes_state()


@app.post("/api/dishes")
def add_dish(d: NewDish):
    name = d.name.strip()
    ids = [i.product_id for i in d.ingredients]
    if not name:
        raise HTTPException(400, "Укажите название блюда")
    if len(ids) != len(set(ids)):
        raise HTTPException(400, "Ингредиент указан дважды")
    with tx() as c:
        if any(not c.execute("select 1 from products where id=?", (i,)).fetchone() for i in ids):
            raise HTTPException(400, "Ингредиент не найден")
        did = c.execute("insert into dishes(name,price,category) values(?,?,?)", (name, d.price, d.category)).lastrowid
        for i in d.ingredients:
            c.execute("insert into dish_ingredients values(?,?,?)", (did, i.product_id, i.qty))
    return {"id": did}


@app.post("/api/orders")
def post_order(r: Order):
    try:
        return {"id": o.create_order([i.model_dump() for i in r.items])}
    except w.Shortage as e:
        o.log_deficit(e.missing)
        return JSONResponse({"error": "Не хватает продуктов", "missing": e.missing}, 409)
    except ValueError as e:
        raise HTTPException(400, str(e))


@app.get("/api/orders")
def list_orders():
    rows = q("select id,created_at,status from orders order by id desc limit 50")
    for r in rows:
        r["items"] = q("select d.name dish,i.qty from order_items i join dishes d on d.id=i.dish_id"
                       " where i.order_id=?", (r["id"],))
    return rows




@app.get("/api/stoplist")
def stoplist():
    return [d for d in o.dishes_state() if d["in_stop"]]


def _manual(did, value):
    with tx() as c:
        if not c.execute("update dishes set manual_stop=? where id=?", (value, did)).rowcount:
            raise HTTPException(404, "Блюдо не найдено")
    return {"ok": True}


@app.put("/api/stoplist/{did}")
def stop_on(did: int):
    return _manual(did, 1)


@app.delete("/api/stoplist/{did}")
def stop_off(did: int):
    return _manual(did, 0)


@app.get("/api/hot-offers")
def hot():
    return o.hot_offers()


@app.get("/api/suggestions")
def suggestions():
    return o.suggestions()


@app.get("/api/analytics")
def analytics():
    return o.analytics()


@app.get("/api/emulator")
def get_emulator():
    return em


@app.post("/api/emulator")
def set_emulator(e: Emulator):
    em.update(on=e.on, speed=e.speed)
    clock.set_speed(e.speed)
    return em


@app.get("/api/events")
async def events():
    async def gen():
        last, idle = None, 0
        while True:
            idle += 1

            if version[0] != last or idle >= 10:
                last, idle = version[0], 0
                yield f"data: {last}\n\n"
            else:
                yield ": ping\n\n"
            await asyncio.sleep(1)
    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


class SPA(StaticFiles):  
    async def get_response(self, path, scope):
        if path.startswith("api/"):
            return JSONResponse({"error": "Не найдено"}, 404)
        try:
            return await super().get_response(path, scope)
        except Exception:
            return await super().get_response("index.html", scope)


DIST = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.isdir(DIST):  
    app.mount("/", SPA(directory=DIST, html=True))
