import medina from '@nerdstep/medina/config/vite'

// Tauri's `devUrl` in tauri.conf.json names the same port.
export default medina({ port: 1420 })
