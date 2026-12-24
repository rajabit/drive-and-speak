"""Finds faces and number plates in a 360° clip with Meta's EgoBlur (Gen1) models.

The detector expects ordinary pictures, so the panorama is cut into overlapping
flat views first and the boxes are carried back. Needs ffmpeg, torch, torchvision.

  detect.py INPUT OUT.json --start S --duration S --fps N \
            --face ego_blur_face_gen1.jit --plate ego_blur_lp_gen1.jit

OUT.json: {"frames": [[[x0, y0, x1, y1], ...], ...]} as fractions of the frame.
"""

import argparse
import json
import math
import subprocess
import sys

# Source frames are scaled to this before the views are cut.
SOURCE_W, SOURCE_H = 5760, 2880
VIEW = 1440
FOV = 90.0
PITCH = -10.0
YAWS = [0, 60, 120, 180, 240, 300]


def direction(x, y, yaw, pitch):
    """Ray for view point (x, y) in -1..1, x right and y down; returns lon, lat in radians."""
    t = math.tan(math.radians(FOV) / 2)
    dx, dy, dz = x * t, y * t, 1.0
    p = math.radians(pitch)
    dy, dz = dy * math.cos(p) - dz * math.sin(p), dy * math.sin(p) + dz * math.cos(p)
    lon = math.atan2(dx, dz) + math.radians(yaw)
    lat = math.atan2(-dy, math.hypot(dx, dz))
    return lon, lat


def to_equirect(box, yaw, pitch=PITCH):
    """Box in view pixels to fractions of the panorama; x may pass 0 or 1 at the seam."""
    x0, y0, x1, y1 = (2 * v / VIEW - 1 for v in box)

    def uv(x, y):
        lon, lat = direction(x, y, yaw, pitch)
        return lon / (2 * math.pi) + 0.5, 0.5 - lat / math.pi

    centre = uv((x0 + x1) / 2, (y0 + y1) / 2)[0]
    steps = [i / 4 for i in range(5)]
    edge = [(x0 + (x1 - x0) * s, y) for s in steps for y in (y0, y1)]
    edge += [(x, y0 + (y1 - y0) * s) for s in steps for x in (x0, x1)]
    points = [uv(x, y) for x, y in edge]
    across = [(u - centre + 0.5) % 1 - 0.5 for u, _ in points]
    centre %= 1
    return [
        round(centre + min(across), 5),
        round(min(v for _, v in points), 5),
        round(centre + max(across), 5),
        round(max(v for _, v in points), 5),
    ]


def sampling_grid(torch, yaw, device):
    """The grid_sample coordinates that cut one flat view out of the panorama."""
    t = math.tan(math.radians(FOV) / 2)
    line = (torch.arange(VIEW, device=device, dtype=torch.float32) + 0.5) / VIEW * 2 - 1
    y, x = torch.meshgrid(line * t, line * t, indexing="ij")
    z = torch.ones_like(x)
    p = math.radians(PITCH)
    y, z = y * math.cos(p) - z * math.sin(p), y * math.sin(p) + z * math.cos(p)
    lon = torch.atan2(x, z) + math.radians(yaw)
    lat = torch.atan2(-y, torch.hypot(x, z))
    u = torch.remainder(lon / (2 * math.pi) + 0.5, 1.0)
    return torch.stack((u * 2 - 1, -lat / (math.pi / 2)), dim=-1).unsqueeze(0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--start", type=float, default=0)
    parser.add_argument("--duration", type=float, required=True)
    parser.add_argument("--fps", type=int, default=30)
    parser.add_argument("--face", required=True)
    parser.add_argument("--plate", required=True)
    # Low on purpose: a needless blur costs nothing, a missed face does.
    parser.add_argument("--score", type=float, default=0.4)
    args = parser.parse_args()

    import torch
    import torchvision

    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cpu":
        print("No GPU: detection will take a very long time.", file=sys.stderr)
    models = [torch.jit.load(path, map_location="cpu").to(device).eval() for path in (args.face, args.plate)]
    grids = [sampling_grid(torch, yaw, device) for yaw in YAWS]

    decoder = subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-nostdin", "-ss", str(args.start), "-t", str(args.duration),
         "-i", args.input, "-vf", f"fps={args.fps},scale={SOURCE_W}:{SOURCE_H}",
         "-pix_fmt", "bgr24", "-f", "rawvideo", "-"],
        stdout=subprocess.PIPE,
    )
    size = SOURCE_W * SOURCE_H * 3
    frames = []
    while True:
        data = decoder.stdout.read(size)
        if len(data) < size:
            break
        picture = torch.frombuffer(bytearray(data), dtype=torch.uint8).to(device)
        picture = picture.view(SOURCE_H, SOURCE_W, 3).permute(2, 0, 1).unsqueeze(0).float()
        boxes = []
        with torch.no_grad():
            for yaw, grid in zip(YAWS, grids):
                view = torch.nn.functional.grid_sample(picture, grid, align_corners=False)
                view = view[0].round().clamp(0, 255).to(torch.uint8)
                for model in models:
                    found, _, scores, _ = model(view)
                    keep = torchvision.ops.nms(found, scores, 0.3)
                    boxes += [to_equirect(found[i].tolist(), yaw) for i in keep if scores[i] >= args.score]
        frames.append(boxes)
        if len(frames) % args.fps == 0:
            print(f"detected {len(frames) // args.fps} s", file=sys.stderr)
    if decoder.wait() != 0 or not frames:
        sys.exit("Could not read the video")
    with open(args.output, "w") as out:
        json.dump({"frames": frames}, out)


if __name__ == "__main__":
    main()
