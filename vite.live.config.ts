import {defineConfig} from 'vite';

export default defineConfig({
  base: '/app/',
  preview: {
    host: '127.0.0.1',
    port: 3000,
    strictPort: true,
    cors: false,
    proxy: {
      '^/api(?:/|\\?|$)': {
        target: 'https://mdt.polytronx.com',
        changeOrigin: true,
      },
      '^/ws(?:\\?|$)': {
        target: 'wss://mdt.polytronx.com',
        changeOrigin: true,
        ws: true,
      },
    },
  },
});
