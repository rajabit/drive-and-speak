import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Vite does not know this file type, and Safari opens its AR viewer only for it. nginx.conf does the same. */
const usdzType: Plugin = {
  name: 'usdz-type',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      if (request.url?.split('?')[0]?.endsWith('.usdz'))
        response.setHeader('Content-Type', 'model/vnd.usdz+zip')
      next()
    })
  },
}

// Browsers only allow the microphone, camera, gyroscope and WebXR on secure pages.
// localhost counts as secure; a phone on the same network does not, so it needs HTTPS.
export default defineConfig(({ mode }) => {
  const phone = mode === 'phone'
  return {
    plugins: [react(), tailwindcss(), usdzType, phone && basicSsl()],
    server: {
      host: phone ? true : 'localhost',
      port: Number(process.env.WEB_PORT ?? 5180) + (phone ? 1 : 0),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8790}` },
    },
  }
})
