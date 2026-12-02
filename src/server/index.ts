import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { ClientToServerEvents, ServerToClientEvents } from '../shared/types.js';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: '*',
  },
  pingInterval: 10000,
  pingTimeout: 8000,
});

// Health endpoint for Render/Heroku & smoke checks
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, game: 'NEON BLUR', uptimeSec: Math.round(process.uptime()) });
});

// Serve built Vite client from /dist
const distDir = path.resolve(__dirname, '../../dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const roomManager = new RoomManager(io);
io.on('connection', (socket) => {
  roomManager.registerSocket(socket);
});

function getLocalLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const name of Object.keys(nets)) {
    const ifaceList = nets[name];
    if (!ifaceList) continue;
    for (const net of ifaceList) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', () => {
  const lanIps = getLocalLanAddresses();
  console.log('');
  console.log('======================================================');
  console.log('   NEON BLUR // 3D Multiplayer Combat Racing Server   ');
  console.log('======================================================');
  console.log(`   Local:   http://localhost:${PORT}`);
  if (lanIps.length > 0) {
    for (const ip of lanIps) {
      console.log(`   LAN IP:  http://${ip}:${PORT}   <-- Share on Wi-Fi!`);
    }
  } else {
    console.log('   LAN IP:  (No external IPv4 interface detected)');
  }
  console.log('======================================================');
  console.log('');
});
