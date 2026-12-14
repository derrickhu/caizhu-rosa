#!/usr/bin/env python3
"""
Batch runner for 《彩珠五连》 14 Colab Hunyuan3D-2 assets.

Usage after starting colab_hunyuan3d.ipynb on Colab (L4 GPU recommended):
  1) Save endpoint & check texture_ready == true:
     HTTPS_PROXY=http://127.0.0.1:7897 python3 tools/blender_studio/run_colab_hy3d_batch.py \
       --endpoint "https://xxxx.trycloudflare.com" --token "<TOKEN>"
  2) Re-run cleanly anytime (auto-skips already downloaded .glb files):
     HTTPS_PROXY=http://127.0.0.1:7897 python3 tools/blender_studio/run_colab_hy3d_batch.py
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
HY3D_CLI = Path("/Users/rosa/rosa_games/game-skills/skills/10-dev/03-art-audio/colab-gpu-studio/scripts/hunyuan3d_cli.py")
IN_DIR = PROJECT_ROOT / "docs" / "art_wip" / "colab_inputs"
OUT_DIR = PROJECT_ROOT / "docs" / "art_wip" / "colab_glbs"
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
BAKE_SCRIPT = PROJECT_ROOT / "tools" / "blender_studio" / "bake_glb_batch.py"


def main() -> int:
    ap = argparse.ArgumentParser(description="Batch generate 14 Caizhu 3D GLBs via Colab Hunyuan3D-2")
    ap.add_argument("--endpoint", default="", help="Colab cloudflared URL")
    ap.add_argument("--token", default="", help="Colab HY3D_TOKEN")
    ap.add_argument("--octree", type=int, default=256, help="256 (~90-120s/item) or 320 (~160s/item on L4)")
    ap.add_argument("--max-faces", type=int, default=20000)
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--input-dir", default=str(IN_DIR), help="Directory of input PNGs")
    ap.add_argument("--only", default="", help="Optional comma-separated filename prefix filter, e.g. 01,02")
    ap.add_argument("--force", action="store_true", help="Overwrite existing GLBs instead of skipping")
    ap.add_argument("--skip-blender", action="store_true", help="Do not auto-run local Blender batch baker afterwards")
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    in_dir = Path(args.input_dir)

    if args.endpoint and args.token:
        subprocess.run(
            [sys.executable, str(HY3D_CLI), "--save-endpoint", args.endpoint, "--token", args.token],
            check=True,
        )

    # Assert texture_ready == true before wasting any GPU time!
    health_out = subprocess.check_output(
        [sys.executable, str(HY3D_CLI), "--health"], text=True
    )
    print("[health]", health_out.strip())
    info = json.loads(health_out)
    if not info.get("texture_ready", False):
        print("❌ 远端 texture_ready=False，已中止以防生成纯白模！请先排查 Colab 贴图插件编译。", file=sys.stderr)
        return 2

    inputs = sorted(in_dir.glob("*.png"))
    if args.only:
        prefixes = [p.strip() for p in args.only.split(",") if p.strip()]
        inputs = [p for p in inputs if any(p.name.startswith(pref) for pref in prefixes)]

    print(f"🚀 准备批量生成 {len(inputs)} 个 3D 模型（in={in_dir.name}, octree={args.octree}, max_faces={args.max_faces}）...")
    for idx, img in enumerate(inputs, 1):
        out_glb = OUT_DIR / f"{img.stem}.glb"
        if not args.force and out_glb.is_file() and out_glb.stat().st_size > 10_000:
            print(f"[{idx:02d}/{len(inputs):02d}] ⏭️ 已存在跳过: {out_glb.name}")
            continue
        print(f"\n[{idx:02d}/{len(inputs):02d}] 🔨 生成 {img.name} -> {out_glb.name}")
        subprocess.run(
            [
                sys.executable, str(HY3D_CLI),
                "--image", str(img),
                "--output", str(out_glb),
                "--octree", str(args.octree),
                "--max-faces", str(args.max_faces),
                "--steps", str(args.steps),
            ],
            check=True,
        )

    print("\n✅ 全部 Colab GLB 资产下载完成！可以关闭 Colab 释放 GPU 了。")
    if not args.skip_blender:
        print("🎬 启动本地 Blender 5.2.1 统一摄影棚批量烘焙...")
        subprocess.run([BLENDER, "--background", "--python", str(BAKE_SCRIPT)], check=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
