"""Sound for render_chat.mjs: python3 chat_sound.py events.json out.wav

Every sound is synthesised here from maths: no samples, no music library, no third-party
audio, so no licence applies and there is nothing for Content ID to claim.
"""
import json
import math
import random
import struct
import sys
import wave

SR = 48000


class Track:
    def __init__(self, seconds, seed):
        self.n = int(SR * seconds)
        self.buf = [0.0] * self.n
        self.rng = random.Random(seed)

    def add(self, t0, samples, gain=1.0):
        i0 = int(t0 * SR)
        for i, s in enumerate(samples):
            j = i0 + i
            if 0 <= j < self.n:
                self.buf[j] += s * gain

    def env(self, n, a, tau):
        na = max(1, int(a * SR))
        out = []
        for i in range(n):
            e = (i / na) if i < na else math.exp(-(i - na) / (tau * SR))
            if i > n - 240:
                e *= (n - i) / 240
            out.append(e)
        return out

    def tone(self, f0, dur, tau, f1=None, harm=((1, 1.0),), a=0.004):
        n = int(dur * SR)
        e = self.env(n, a, tau)
        ph = 0.0
        out = []
        for i in range(n):
            f = f0 if f1 is None else f0 + (f1 - f0) * min(1.0, i / (0.05 * SR))
            ph += 2 * math.pi * f / SR
            out.append(sum(g * math.sin(h * ph) for h, g in harm) * e[i])
        return out

    def noise(self, dur, tau, lo, hi, a=0.001):
        n = int(dur * SR)
        e = self.env(n, a, tau)
        l1 = l2 = 0.0
        out = []
        for i in range(n):
            x = self.rng.uniform(-1, 1)
            l1 += hi * (x - l1)
            l2 += lo * 0.2 * (l1 - l2)
            out.append((l1 - l2) * e[i])
        return out

    def pluck(self, freq, dur, bright, damp):
        """Karplus-Strong string."""
        p = int(SR / freq)
        line = [self.rng.uniform(-1, 1) for _ in range(p)]
        for k in range(1, p):
            line[k] = bright * line[k] + (1 - bright) * line[k - 1]
        n = int(dur * SR)
        out = []
        for i in range(n):
            s = line[i % p]
            line[i % p] = damp * 0.5 * (s + line[(i + 1) % p])
            if i < 96:
                s *= i / 96
            if i > n - 960:
                s *= (n - i) / 960
            out.append(s)
        return out

    def bell(self, t, f, gain, tau):
        self.add(t, self.tone(f, 1.1, tau, harm=((1, 1.0), (2.76, 0.28), (5.4, 0.08))), gain)

    def tick(self, t, gain):
        self.add(t, self.noise(0.025, 0.004, 0.9, 0.7), gain * self.rng.uniform(0.7, 1.15))

    def thud(self, t, gain):
        self.add(t, self.tone(110, 0.3, 0.07, f1=58, harm=((1, 1.0), (2, 0.35))), gain)
        self.add(t, self.noise(0.05, 0.012, 0.5, 0.4), gain * 0.5)

    def write(self, path):
        peak = max(abs(x) for x in self.buf) or 1.0
        g = 0.89 / peak
        with wave.open(path, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, x * g)) * 32767)) for x in self.buf))


def score(spec):
    k = Track(spec["seconds"], spec["seed"])
    for e in spec["events"]:
        t, kind = e["t"], e["k"]
        if kind == "msg":
            p = e.get("pitch", 1.0)
            k.bell(t, 660 * p, 0.16, 0.12)
            k.bell(t + 0.09, 880 * p, 0.13, 0.14)
        elif kind == "send":
            k.add(t, k.noise(0.28, 0.09, 0.3, 0.35, a=0.10), 0.40)
            k.add(t + 0.05, k.tone(520, 0.16, 0.035, f1=880, harm=((1, 1.0), (2, 0.18))), 0.30)
        elif kind == "banner":
            k.bell(t, 988.0, 0.18, 0.2)
            k.bell(t + 0.12, 1319.0, 0.15, 0.25)
        elif kind == "typing":
            at = t + 0.04
            while at < e["to"] - 0.06:
                k.tick(at, 0.18)
                at += k.rng.uniform(0.09, 0.17)
        elif kind == "key":
            k.tick(t, 0.24)
        elif kind == "tap":
            k.tick(t, 0.3)
            k.bell(t + 0.02, 784.0, 0.08, 0.1)
        elif kind == "bed":
            # chat: a slow low pulse; app: a warmer plucked figure
            if e["mood"] == "chat":
                at, i = t, 0
                while at < e["to"] - 0.3:
                    k.add(at, k.pluck(55.0 if i % 2 == 0 else 51.9, 1.6, 0.25, 0.996), 0.20)
                    k.thud(at + 0.60, 0.14)
                    at += 1.2
                    i += 1
            else:
                notes = [196.0, 261.6, 329.6, 261.6]
                at, i = t + 0.1, 0
                while at < e["to"] - 0.2:
                    k.add(at, k.pluck(notes[i % 4], 0.9, 0.35, 0.995), 0.14)
                    if i % 4 == 0:
                        k.add(at, k.pluck(98.0, 1.6, 0.25, 0.996), 0.14)
                    at += 0.5
                    i += 1
        elif kind == "end":
            for n, f in enumerate((261.6, 329.6, 392.0)):
                k.add(t + 0.10 + 0.20 * n, k.pluck(f, 2.0, 0.35, 0.995), 0.16)
        else:
            raise SystemExit("unknown sound event: " + kind)
    return k


if __name__ == "__main__":
    with open(sys.argv[1]) as f:
        score(json.load(f)).write(sys.argv[2])
