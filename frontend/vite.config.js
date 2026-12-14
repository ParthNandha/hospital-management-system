import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const PORTS = { patient: 3000, superadmin: 3001, admin: 3002, doctor: 3003, staff: 3004 };

// Each panel is the same codebase started with a different --mode, on its own port.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { port: PORTS[mode] || 3000, strictPort: true },
  preview: { port: PORTS[mode] || 3000, strictPort: true },
  build: { outDir: `dist/${mode}`, emptyOutDir: true, chunkSizeWarningLimit: 2500 },
}));
