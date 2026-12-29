// biome-ignore-all lint/suspicious/noExplicitAny: three.js is loaded inside the page
/**
 * Runs in the page before the app: gives the real AR engine a room to find its place in. The camera
 * films a drawn floor from 1.4 m up, as a phone that is moved gently and then held still, and the motion
 * sensors report the same movement. Needs the development server, whose copy of three.js it uses.
 */
export function simulateRoom() {
  let picture: Promise<HTMLCanvasElement> | undefined
  // A new stream each time: on iPhones the engine closes the first one to choose the right lens.
  navigator.mediaDevices.getUserMedia = async () => {
    picture ??= film()
    return (await picture).captureStream(30)
  }

  async function film() {
    const url = performance
      .getEntriesByType('resource')
      .map((entry) => entry.name)
      .find((name) => /\/deps\/three\.js/.test(name))
    const three = await import(/* @vite-ignore */ url as string)

    // Plenty of shapes to recognise, the same ones every time.
    const pattern = document.createElement('canvas')
    pattern.width = pattern.height = 1024
    const paint = pattern.getContext('2d') as CanvasRenderingContext2D
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    paint.fillStyle = '#998877'
    paint.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 900; i++) {
      paint.fillStyle = `hsl(${random() * 360} 45% ${15 + random() * 70}%)`
      const width = 6 + random() * 46
      paint.fillRect(random() * 1024, random() * 1024, width, width * (0.3 + random()))
    }
    const map = new three.CanvasTexture(pattern)
    map.wrapS = map.wrapT = three.RepeatWrapping
    map.repeat.set(15, 15)
    const floor = new three.Mesh(
      new three.PlaneGeometry(30, 30),
      new three.MeshBasicMaterial({ map }),
    )
    floor.rotation.x = -Math.PI / 2
    const scene = new three.Scene().add(floor)
    scene.background = new three.Color('#9999aa')
    const camera = new three.PerspectiveCamera(66, 480 / 640, 0.05, 60)
    camera.rotation.order = 'YXZ'
    // Kept after drawing: a cleared picture would be filmed as a black room.
    const renderer = new three.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setSize(480, 640, false)

    const began = performance.now()
    /** Degrees below level: the car, a few metres away, is then in the middle of the screen. */
    const down = 28
    const poseAt = (seconds: number) => {
      const moving = Math.min(1, seconds) * Math.min(1, Math.max(0, 5 - seconds))
      const swing = 2 * Math.PI * 0.25 * seconds
      return new three.Vector3(
        0.06 * Math.sin(swing) * moving,
        1.4 + 0.02 * Math.sin(swing * 1.3) * moving,
        0.05 * (Math.cos(swing) - 1) * moving,
      )
    }
    const draw = () => {
      camera.position.copy(poseAt((performance.now() - began) / 1000))
      camera.rotation.set((-down * Math.PI) / 180, 0, 0)
      renderer.render(scene, camera)
      requestAnimationFrame(draw)
    }
    draw()

    const send = (type: string, values: object) => {
      const event = new Event(type)
      for (const [key, value] of Object.entries(values))
        Object.defineProperty(event, key, { value })
      window.dispatchEvent(event)
    }
    setInterval(() => {
      const now = (performance.now() - began) / 1000
      const step = 0.01
      const toPhone = camera.quaternion.clone().invert()
      const push = poseAt(now - step)
        .add(poseAt(now + step))
        .addScaledVector(poseAt(now), -2)
        .divideScalar(step * step)
        .applyQuaternion(toPhone)
      // iPhones report gravity as a pull downwards; other phones the other way round.
      const pull = new three.Vector3(0, -9.81, 0).applyQuaternion(toPhone).add(push)
      send('devicemotion', {
        acceleration: push,
        accelerationIncludingGravity: pull,
        rotationRate: { alpha: 0, beta: 0, gamma: 0 },
        interval: 1 / 60,
      })
      send('deviceorientation', { alpha: 0, beta: 90 - down, gamma: 0, absolute: false })
    }, 16)
    return renderer.domElement as HTMLCanvasElement
  }
}
