import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)/ },
            { name: 'icons-vendor', test: /node_modules[\\/]lucide-react/ },
            { name: 'game-data-upgrades', test: /packages[\\/]data[\\/]upgrades\.json/ },
            { name: 'game-data-combat', test: /packages[\\/]data[\\/](combat|id-map|discounts)\.json/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
