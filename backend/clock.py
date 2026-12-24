
import threading
import time


class Clock:
    def __init__(s):
        s.speed = 1.0
        s.t0 = time.time()
        s.v0 = s.t0
        s._lock = threading.RLock()  

    def now(s):
        with s._lock:
            return s.v0 + (time.time() - s.t0) * s.speed

    def set_speed(s, k):
        with s._lock:
            s.v0 = s.now()
            s.t0 = time.time()
            s.speed = float(k)

    def shift(s, sec):

        with s._lock:
            s.v0 += sec


clock = Clock()
