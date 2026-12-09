
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 20000,
          groups: [
            { name: 'react-vendor', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 20 },
            { name: 'firebase-auth', test: /[\\/]node_modules[\\/](?:firebase[\\/]auth|@firebase[\\/]auth)[\\/]/, priority: 20 },
            { name: 'firebase-firestore', test: /[\\/]node_modules[\\/](?:firebase[\\/]firestore|@firebase[\\/]firestore)[\\/]/, priority: 20 },
            { name: 'firebase-functions', test: /[\\/]node_modules[\\/](?:firebase[\\/]functions|@firebase[\\/]functions)[\\/]/, priority: 20 },
            { name: 'firebase-shared', test: /[\\/]node_modules[\\/](?:firebase|@firebase)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
})
