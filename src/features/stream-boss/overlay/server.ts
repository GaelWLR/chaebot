import { timingSafeEqual } from 'crypto';
import { createReadStream } from 'fs';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import type { AddressInfo } from 'net';
import { join } from 'path';
import { pipeline } from 'stream';

import type { BossEngine } from '../boss/engine.js';
import { AttackView, BossDefinition, BossState, Platform, SupportView, Victory } from '../boss/types.js';
import type { Identity } from '../database/repositories.js';
import { localize, translate } from '../translate.js';
import type { AvatarSwitch } from './avatarSwitch.js';

const CLOSE_DELAY_MS = 500;
const PAGE_PATH = join(process.cwd(), 'overlay', 'index.html');
const PING_INTERVAL_MS = 20_000;
const VIEWER_PATH = join(process.cwd(), 'overlay', 'viewer.svg');

/**
 * Serve the OBS page and stream the fight to it
 */
export async function startOverlayServer({
  avatars,
  catalog,
  engine,
  getAvatarUrl = async () => null,
  getLanguage,
  port,
  token,
}: {
  avatars: AvatarSwitch;
  catalog: Map<string, BossDefinition>;
  engine: BossEngine;
  getAvatarUrl?: (player: Identity) => Promise<string | null>;
  getLanguage: () => string;
  port: number;
  token: string;
}): Promise<{ close: () => Promise<void>; port: number }> {
  const clients = new Set<ServerResponse>();

  const broadcast = (event: string, data: unknown) => {
    for (const client of clients) {
      send(client, event, data);
    }
  };

  const getAvatarPath = (platform: Platform, userId: string | null) =>
    userId && avatars.isEnabled() ? `/avatars/${platform}/${userId}` : null;

  const toView = ({ definition, enraged, hp, id, maxHp }: BossState) => ({
    enraged,
    hp,
    id,
    image: `/bosses/${definition.key}/image.svg`,
    maxHp,
    name: localize(getLanguage(), definition.name),
  });

  const onAttacked = (state: BossState, { userId, ...attack }: AttackView) =>
    broadcast('attack', {
      attack: {
        ...attack,
        avatar: getAvatarPath(attack.platform, userId),
        label: attack.outcome === 'hit' ? null : translate(getLanguage(), `boss_${attack.outcome}`),
      },
      state: toView(state),
    });
  const onAvatarsChanged = (enabled: boolean) => broadcast('avatars', { enabled });
  const onCancelled = () => broadcast('state', null);
  const onDefeated = (state: BossState, { comboCount, finisher, participants }: Victory) =>
    broadcast('defeated', {
      combo: comboCount ? translate(getLanguage(), 'boss_combo_count', { count: comboCount }) : null,
      finisher: finisher ?? translate(getLanguage(), 'support_anonymous'),
      label: translate(getLanguage(), 'boss_defeated'),
      line: localize(getLanguage(), state.definition.lines.defeat),
      participants: participants.join(', '),
      state: toView(state),
    });
  const onStarted = (state: BossState) =>
    broadcast('started', { line: localize(getLanguage(), state.definition.lines.spawn), state: toView(state) });
  const onSupported = (state: BossState, support: SupportView) =>
    broadcast('support', {
      state: toView(state),
      support: {
        avatar: getAvatarPath('twitch', support.userId),
        characters: support.characters,
        critical: support.type === 'gift' || support.type === 'sub',
        damage: support.damage,
        displayName: support.displayName ?? translate(getLanguage(), 'support_anonymous'),
        label: translate(getLanguage(), `support_${support.type}`, 'count' in support ? { count: support.count } : {}),
        type: support.type,
      },
    });

  const sendAvatar = async (response: ServerResponse, player: Identity) => {
    try {
      const location = avatars.isEnabled() && (await getAvatarUrl(player));

      if (location) {
        return response.writeHead(302, { 'Cache-Control': 'private, max-age=3600', Location: location }).end();
      }
    } catch (error) {
      console.error('Avatar not found:', error);
    }

    return sendNotFound(response);
  };

  const handle = (request: IncomingMessage, response: ServerResponse) => {
    const url = parseUrl(request.url);

    if (request.method !== 'GET' || !url) {
      return sendNotFound(response);
    }

    if (url.pathname === '/health') {
      return response.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok');
    }

    const image = url.pathname.match(/^\/bosses\/([^/]+)\/image\.svg$/);

    if (image) {
      const boss = catalog.get(image[1]);

      return boss ? sendFile(response, boss.imagePath, 'image/svg+xml') : sendNotFound(response);
    }

    if (url.pathname === '/overlay/viewer.svg') {
      return sendFile(response, VIEWER_PATH, 'image/svg+xml');
    }

    if (!isSameToken(url.searchParams.get('token') ?? '', token)) {
      return sendNotFound(response);
    }

    const avatar = url.pathname.match(/^\/avatars\/(discord|twitch)\/(\w+)$/);

    if (avatar) {
      return sendAvatar(response, { platform: avatar[1] as Platform, userId: avatar[2] });
    }

    if (url.pathname === '/overlay') {
      return sendFile(response, PAGE_PATH, 'text/html; charset=utf-8');
    }

    if (url.pathname === '/overlay/events') {
      const state = engine.getState();

      response.writeHead(200, {
        'Cache-Control': 'no-cache',
        'Content-Type': 'text/event-stream',
        'X-Accel-Buffering': 'no',
      });
      response.on('close', () => clients.delete(response));
      clients.add(response);

      return send(response, 'state', state && toView(state));
    }

    return sendNotFound(response);
  };

  const server = createServer((request, response) => {
    try {
      handle(request, response);
    } catch (error) {
      console.error('Overlay request failed:', error);
      response.writeHead(500, { 'Content-Type': 'text/plain' }).end('Internal error');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });

  avatars.on(onAvatarsChanged);
  engine.on('boss-attacked', onAttacked);
  engine.on('boss-cancelled', onCancelled);
  engine.on('boss-defeated', onDefeated);
  engine.on('boss-started', onStarted);
  engine.on('boss-supported', onSupported);

  const ping = setInterval(() => clients.forEach((client) => client.write(': ping\n\n')), PING_INTERVAL_MS);

  return {
    close: () => {
      clearInterval(ping);
      avatars.off(onAvatarsChanged);
      engine.off('boss-attacked', onAttacked);
      engine.off('boss-cancelled', onCancelled);
      engine.off('boss-defeated', onDefeated);
      engine.off('boss-started', onStarted);
      engine.off('boss-supported', onSupported);
      clients.forEach((client) => client.end());

      return new Promise((resolve) => {
        const timer = setTimeout(() => server.closeAllConnections(), CLOSE_DELAY_MS);

        server.close(() => {
          clearTimeout(timer);
          resolve();
        });
        server.closeIdleConnections();
      });
    },
    port: (server.address() as AddressInfo).port,
  };
}

function isSameToken(received: string, expected: string): boolean {
  const [a, b] = [Buffer.from(received), Buffer.from(expected)];

  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

function parseUrl(path = '/'): URL | null {
  return URL.parse(`http://localhost${path}`);
}

function send(response: ServerResponse, event: string, data: unknown): void {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sendFile(response: ServerResponse, path: string, contentType: string): void {
  const file = createReadStream(path);

  file.once('open', () => response.writeHead(200, { 'Cache-Control': 'no-cache', 'Content-Type': contentType }));
  pipeline(file, response, (error) => {
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.error(`File not sent: ${path}`, error);
    }
  });
}

function sendNotFound(response: ServerResponse): void {
  response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
}
