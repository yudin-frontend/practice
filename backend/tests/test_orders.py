import os
import sys
import threading

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest

import db
import orders as o
import warehouse as w
from clock import clock


def product(name, hours=100):
    return db.conn.execute("insert into products(name,unit,shelf_hours) values(?,?,?)", (name, "кг", hours)).lastrowid


def dish(name, pid, qty):
    did = db.conn.execute("insert into dishes(name,price) values(?,1)", (name,)).lastrowid
    db.conn.execute("insert into dish_ingredients values(?,?,?)", (did, pid, qty))
    return did


@pytest.mark.parametrize("item", [{"qty": float("nan")}, {"qty": float("inf")}, {"qty": 0},
                                  {"qty": 1, "shelf_hours": -5}, {"qty": 1, "shelf_hours": 0}])
def test_bad_delivery_writes_nothing(item):
    pid = product(f"bad-{item}")
    with pytest.raises(ValueError):
        w.receive(f"BAD-{item}", [{"product_id": pid, **item}])
    assert w.batches(pid) == []
    assert not db.q("select 1 from deliveries where number=?", (f"BAD-{item}",))


def test_parallel_consume_never_oversells():
    pid = product("parallel")
    w.receive("PAR", [{"product_id": pid, "qty": 10}])
    did = dish("parallel-dish", pid, 1)
    ok, short = [], []

    def order():
        try:
            ok.append(o.create_order([{"dish_id": did, "qty": 1}]))
        except w.Shortage:
            short.append(1)

    threads = [threading.Thread(target=order) for _ in range(20)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert (len(ok), len(short)) == (10, 10)
    assert w.batches(pid) == []


def test_same_dish_twice_is_one_position():
    pid = product("merge")
    w.receive("MRG", [{"product_id": pid, "qty": 5}])
    did = dish("merge-dish", pid, 1)
    oid = o.create_order([{"dish_id": did, "qty": 1}, {"dish_id": did, "qty": 2}])
    assert db.q("select qty from order_items where order_id=?", (oid,)) == [{"qty": 3}]


def test_batch_expiring_during_order_is_consistent(monkeypatch):
    pid = product("race")
    w.receive("RACE", [{"product_id": pid, "qty": 1, "shelf_hours": 1}])
    did = dish("race-dish", pid, 1)
    real = o.available

    def slow(*args):
        result = real(*args)
        clock.shift(7200)   # время ушло вперёд между проверкой и списанием
        return result

    monkeypatch.setattr(o, "available", slow)
    assert o.create_order([{"dish_id": did, "qty": 1}])


def test_dish_without_ingredients_does_not_break_menu():
    did = db.conn.execute("insert into dishes(name,price) values('empty',1)").lastrowid
    state = next(d for d in o.dishes_state() if d["id"] == did)
    assert state["in_stop"] and state["max_portions"] == 0
