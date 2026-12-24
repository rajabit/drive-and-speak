import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Browsers only allow the microphone, camera, gyroscope and WebXR on secure pages.
// localhost counts as secure; a phone on the same network does not, so it needs HTTPS.
export default defineConfig(({ mode }) => {
  const phone = mode === 'phone'
  return {
    plugins: [react(), tailwindcss(), phone && basicSsl()],
    server: {
      host: phone ? true : 'localhost',
      port: Number(process.env.WEB_PORT ?? 5180) + (phone ? 1 : 0),
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8790}` },
    },
  }
})
