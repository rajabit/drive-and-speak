---

name: phone-performance
description: Performance limits for 3D, 360° video and AR on phones. Use when writing or reviewing anything that renders with three.js or plays video.
---

# Phone performance limits

Target: 60 fps on a laptop, never below 30 fps on a mid-range Android or an iPhone 12.

- **Draw calls under 120**, triangles in view under 200k, one shadow-casting light at most.
- Pixel ratio capped at 2, and at 1.5 while a video sphere is on screen.
- No post-processing on phones. Get the look from materials, HDRI and baked shadow.
- Nothing allocated inside `useFrame`: reuse vectors. No React state changes per frame.
- Pause rendering when the page is hidden and when nothing moves (`frameloop="demand"` in viewers).
- **360° video:** 4096×2048 at most on phones. One playing video, one preloading. Release a video by
  removing `src` and calling `load()`; iPhones limit how many can exist.
- Video must start from a tap, be `muted` and `playsInline`. Always show the still picture first and
  keep it if playback fails.
- Dispose what you create. React Three Fiber disposes only what it created in JSX.
- iPhone needs `DeviceOrientationEvent.requestPermission()` from a tap. Offer drag to look as well.
- First screen under 200 kB of gzipped JavaScript. three.js loads only on 3D pages.

Measure with the `chrome-devtools` tools: 4× CPU slowdown, 375×812, 10 s trace.
