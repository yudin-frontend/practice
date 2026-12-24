
import contextlib
import sqlite3
import threading

LOCK = threading.RLock()
version = [0]   

conn = sqlite3.connect(":memory:", check_same_thread=False, isolation_level=None)
conn.row_factory = sqlite3.Row
conn.executescript("""
create table products(id integer primary key, name text unique, unit text, shelf_hours real check(shelf_hours > 0));
create table deliveries(id text primary key, number text unique, created_at real);
create table batches(id integer primary key, delivery_id text, product_id int, qty_initial real check(qty_initial > 0),
  qty_remaining real check(qty_remaining >= 0), received_at real, expires_at real);
create index ix_b on batches(product_id, expires_at);
create table dishes(id integer primary key, name text, price real, manual_stop int default 0, category text default 'Основное');
create table dish_ingredients(dish_id int, product_id int, qty real check(qty > 0), unique(dish_id, product_id));
create table orders(id integer primary key, created_at real, status text);
create table order_items(order_id int, dish_id int, qty int);
create table deficits(id integer primary key, product text, need real, have real, at real);
create table movements(id integer primary key, batch_id int, type text, qty real, order_id int, at real);
create index ix_m on movements(type, at);
""")


@contextlib.contextmanager
def tx():
   
    with LOCK:
        conn.execute("BEGIN IMMEDIATE")
        try:
            yield conn
            conn.execute("COMMIT")
            version[0] += 1
        except BaseException:
            conn.execute("ROLLBACK")
            raise


def q(sql, args=()):
    with LOCK:
        return [dict(r) for r in conn.execute(sql, args).fetchall()]
