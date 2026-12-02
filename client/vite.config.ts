import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiProxyTarget = (env.VITE_BACKEND_URL || process.env.VITE_BACKEND_URL || 'http://127.0.0.1:5000').replace(/\/$/, '')
  const parsedPort = Number(env.VITE_PORT || process.env.VITE_PORT)
  const serverPort = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 5173

  return {
    plugins: [react(), tailwindcss()],
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-router': ['react-router-dom'],
            'vendor-motion': ['motion'],
            'vendor-icons': ['lucide-react'],
            'vendor-docs': ['jspdf', 'docx', 'file-saver'],
            'vendor-ocr': ['tesseract.js', 'jsqr'],
            'vendor-radix': [
              '@radix-ui/react-accordion',
              '@radix-ui/react-checkbox',
              '@radix-ui/react-dialog',
              '@radix-ui/react-select',
              '@radix-ui/react-toast',
            ],
          },
        },
      },
    },
    server: {
      port: serverPort,
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
        },
      },
    },
  }
})
