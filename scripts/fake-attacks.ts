import { createServer } from 'http';
import { AddressInfo } from 'net';
import { join } from 'path';
import { setTimeout as sleep } from 'timers/promises';

import { loadCatalog } from '../src/features/stream-boss/boss/catalog.js';
import { BossEngine } from '../src/features/stream-boss/boss/engine.js';
import { SupportKind } from '../src/features/stream-boss/boss/types.js';
import { openDatabase } from '../src/features/stream-boss/database/database.js';
import {
  BossRepository,
  LinkRepository,
  SettingRepository,
} from '../src/features/stream-boss/database/repositories.js';
import { AvatarSwitch } from '../src/features/stream-boss/overlay/avatarSwitch.js';
import { startOverlayServer } from '../src/features/stream-boss/overlay/server.js';

const NAMES = ['alice', 'bob_ttv', 'Le_Grand_Chevalier_Noir', '<img src=x onerror=alert(1)>', 'zoé'];
const SUPPORTS: SupportKind[] = [
  { type: 'follow' },
  { type: 'sub' },
  { count: 5, type: 'gift' },
  { count: 300, type: 'bits' },
  { count: 8, type: 'raid' },
  { count: 120, type: 'raid' },
];
const database = openDatabase(':memory:');
const catalog = loadCatalog(join(process.cwd(), 'bosses'));
const engine = new BossEngine({
  bosses: new BossRepository(database),
  catalog,
  database,
  links: new LinkRepository(database),
});
const avatarServer = createServer((request, response) => {
  const hue = (Number(request.url?.slice(1)) * 71) % 360;

  response.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300">
      <rect width="100" height="100" fill="hsl(${hue} 60% 35%)" />
      <circle cx="50" cy="42" r="20" fill="hsl(${hue} 80% 80%)" />
      <ellipse cx="50" cy="95" rx="36" ry="30" fill="hsl(${hue} 80% 80%)" />
    </svg>`);
}).listen(0, '127.0.0.1');
const { port } = await startOverlayServer({
  avatars: new AvatarSwitch(new SettingRepository(database)),
  catalog,
  engine,
  getAvatarUrl: async ({ userId }) =>
    Number(userId) % 5 ? `http://127.0.0.1:${(avatarServer.address() as AddressInfo).port}/${userId}` : null,
  getLanguage: () => 'fr',
  port: Number(process.env.OVERLAY_PORT) || 3000,
  token: 'test',
});
let count = 0;

const attack = () => {
  count++;

  return engine.attack({ displayName: NAMES[count % NAMES.length], platform: 'twitch', userId: `${count}` });
};

console.log(`Active page: http://localhost:${port}/overlay?token=test`);
console.log(`Idle page: http://localhost:${port}/overlay?token=test&view=idle`);
engine.setPhase('live');

while (true) {
  await sleep(4000);
  engine.start({ hp: 230, startedBy: 'test' });
  await sleep(11_000);

  for (let i = 0; i < 2; i++) {
    attack();
    await sleep(7000);
  }

  for (const support of SUPPORTS) {
    count++;
    engine.support({ ...support, displayName: NAMES[count % NAMES.length], eventId: `${count}`, userId: `${count}` });
    await sleep(7000);
  }

  for (let i = 0; i < 15; i++) {
    attack();
    await sleep(50);
  }

  await sleep(18_000);

  while (engine.getState()) {
    attack();
    attack();
    await sleep(7000);
  }

  await sleep(8000);
}
