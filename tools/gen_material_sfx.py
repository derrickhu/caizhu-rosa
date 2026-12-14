"""
Physical-modeled tactile Foley SFX generator for 《彩珠五连》 (zero-latency 0.0ms attack,
96kbps mono gapless MP3 via ffmpeg — material-matched per PiecePack!).

Outputs into minigame/subpkg_audio/audio/:
  - sfx_pvc_pop.mp3      (Blindbox vinyl/rubber Q-bounce tactile pop on land/tap)
  - sfx_glass_clink.mp3  (Crystal marble clear glass modal clink on land/tap)
  - sfx_wood_tap.mp3     (Harbor wood/ceramic hollow crisp tap)
  - sfx_gacha_roll.mp3   (3-orb dispenser tumble-roll cascade)
  - sfx_mascot_cheer.mp3 (Joyful ascending marimba-bell sparkle chord on 5-in-a-line)
"""
import math
import os
import struct
import subprocess
import tempfile
import wave

SR = 44100
OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "minigame", "subpkg_audio", "audio"))
os.makedirs(OUT_DIR, exist_ok=True)


def save_mp3(samples, out_name):
    # Normalize peak to -2.0 dBFS (~0.794) with crisp zero-latency start
    peak = max((abs(s) for s in samples), default=1e-6)
    gain = 0.79 / max(peak, 1e-6)
    n = len(samples)
    fade_out = min(int(SR * 0.015), n // 4)
    pcm = bytearray()
    for i, s in enumerate(samples):
        v = s * gain
        if i >= n - fade_out:
            v *= (n - 1 - i) / max(1, fade_out)
        iv = max(-32767, min(32767, int(round(v * 32767.0))))
        pcm.extend(struct.pack("<h", iv))

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(bytes(pcm))
        out_mp3 = os.path.join(OUT_DIR, out_name)
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-ac", "1", "-ar", "44100", "-b:a", "96k", out_mp3],
            check=True,
        )
        print(f"[sfx] Generated {out_name} ({os.path.getsize(out_mp3)/1024:.1f} KB)")
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def gen_pvc_pop():
    """Bouncy vinyl-toy upward bubble pop (0.18s, crisp instant attack)."""
    n = int(SR * 0.18)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 310.0 + 540.0 * (1.0 - math.exp(-t * 36.0))
        phase += 2.0 * math.pi * freq / SR
        env = (1.0 - math.exp(-t * 450.0)) * math.exp(-t * 28.0)
        body = math.sin(phase) + 0.25 * math.sin(phase * 2.02) * math.exp(-t * 45.0)
        # Tiny tactile click transient in first 4ms
        click = math.sin(2.0 * math.pi * 2400.0 * t) * math.exp(-t * 420.0) * 0.35
        out.append(env * body + click)
    return out


def gen_glass_clink():
    """Crisp crystalline glass marble clink using real glass modal partials (0.24s)."""
    n = int(SR * 0.24)
    modes = [
        (2680.0, 1.00, 26.0),
        (4190.0, 0.62, 34.0),
        (5840.0, 0.40, 44.0),
        (7620.0, 0.22, 60.0),
        (1420.0, 0.32, 38.0),
    ]
    out = []
    for i in range(n):
        t = i / SR
        attack = 1.0 - math.exp(-t * 1400.0)
        s = 0.0
        for f, a, d in modes:
            s += a * math.sin(2.0 * math.pi * f * t) * math.exp(-t * d)
        out.append(attack * s)
    return out


def gen_wood_tap():
    """Warm hollow wooden/ceramic coastal tap (0.19s)."""
    n = int(SR * 0.19)
    modes = [
        (580.0, 1.00, 32.0),
        (1190.0, 0.55, 42.0),
        (2150.0, 0.28, 65.0),
    ]
    out = []
    for i in range(n):
        t = i / SR
        attack = 1.0 - math.exp(-t * 900.0)
        s = 0.0
        for f, a, d in modes:
            s += a * math.sin(2.0 * math.pi * f * t) * math.exp(-t * d)
        out.append(attack * s)
    return out


def gen_gacha_roll():
    """3-bead quick tumbling drop inside glass gacha tube (0.36s)."""
    n = int(SR * 0.36)
    out = [0.0] * n
    hits = [(0.00, 440.0, 0.72), (0.095, 554.37, 0.85), (0.19, 659.25, 1.00)]
    for t0, f0, amp in hits:
        i0 = int(t0 * SR)
        for j in range(int(SR * 0.16)):
            idx = i0 + j
            if idx >= n:
                break
            t = j / SR
            env = (1.0 - math.exp(-t * 800.0)) * math.exp(-t * 28.0)
            s = (math.sin(2.0 * math.pi * f0 * t)
                 + 0.42 * math.sin(2.0 * math.pi * f0 * 2.0 * t) * math.exp(-t * 42.0)
                 + 0.18 * math.sin(2.0 * math.pi * f0 * 3.01 * t) * math.exp(-t * 58.0))
            out[idx] += amp * env * s
    return out


def gen_mascot_cheer():
    """Bright joyful C-major pentatonic marimba-bell arpeggio sparkle (0.52s)."""
    n = int(SR * 0.52)
    out = [0.0] * n
    notes = [(0.00, 523.25, 0.75), (0.07, 659.25, 0.82), (0.14, 783.99, 0.90), (0.21, 1046.50, 1.00)]
    for t0, f0, amp in notes:
        i0 = int(t0 * SR)
        for j in range(int(SR * 0.30)):
            idx = i0 + j
            if idx >= n:
                break
            t = j / SR
            env = (1.0 - math.exp(-t * 700.0)) * math.exp(-t * 14.0)
            s = (math.sin(2.0 * math.pi * f0 * t)
                 + 0.32 * math.sin(2.0 * math.pi * f0 * 2.0 * t) * math.exp(-t * 26.0)
                 + 0.14 * math.sin(2.0 * math.pi * f0 * 3.0 * t) * math.exp(-t * 40.0))
            out[idx] += amp * env * s
    return out


if __name__ == "__main__":
    save_mp3(gen_pvc_pop(), "sfx_pvc_pop.mp3")
    save_mp3(gen_glass_clink(), "sfx_glass_clink.mp3")
    save_mp3(gen_wood_tap(), "sfx_wood_tap.mp3")
    save_mp3(gen_gacha_roll(), "sfx_gacha_roll.mp3")
    save_mp3(gen_mascot_cheer(), "sfx_mascot_cheer.mp3")
