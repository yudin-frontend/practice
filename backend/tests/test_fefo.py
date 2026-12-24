import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pytest, db, warehouse as w
from clock import clock
def mk(n): return db.conn.execute("insert into products(name,unit,shelf_hours) values(?,?,100)", (n, "кг")).lastrowid
def test_fefo_spans_two_batches():
    p = mk("a"); w.receive("T1", [{"product_id": p, "qty": 2, "shelf_hours": 10}]); w.receive("T2", [{"product_id": p, "qty": 2, "shelf_hours": 50}])
    with db.tx() as c: w.consume(c, p, 3)
    assert [round(r["qty_remaining"], 2) for r in w.batches(p)] == [1.0]
def test_expired_batch_ignored_and_written_off():
    p = mk("b"); w.receive("T3", [{"product_id": p, "qty": 1, "shelf_hours": 1}]); clock.shift(7200)
    assert [r for r in w.stock() if r["id"] == p][0]["qty"] == 0
    assert w.writeoff_expired() >= 1
def test_shortage_rolls_back():
    p = mk("c"); w.receive("T4", [{"product_id": p, "qty": 1}])
    with pytest.raises(w.Shortage):
        with db.tx() as c: w.consume(c, p, 5)
    assert w.batches(p)[0]["qty_remaining"] == 1
