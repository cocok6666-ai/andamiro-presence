// 안다미로 현재 접속자 수 - Cloudflare Worker + Durable Object
// 앱이 열려 있는 동안 WebSocket 연결 1개 = 접속자 1명 (이름·위치 등 개인정보는 받지 않아요)

const ALLOWED_ORIGINS = [
  'https://cocok6666-ai.github.io',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      const origin = request.headers.get('Origin') || '';
      if (!ALLOWED_ORIGINS.includes(origin)) {
        return new Response('forbidden', { status: 403 });
      }
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('expected websocket', { status: 426 });
      }
      const stub = env.ROOM.get(env.ROOM.idFromName('global'));
      return stub.fetch(request);
    }
    return new Response('andamiro presence', { status: 200 });
  },
};

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    // 앱이 보내는 'ping'에 서버가 깨어나지 않고 'pong'으로 자동 응답
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    await this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  count(except) {
    return this.ctx.getWebSockets().filter((s) => s !== except && s.readyState === 1).length;
  }

  // 현재 접속자 수(n)와 누적 사용자 수(t)를 모든 연결에 알려 줌
  async broadcast(except) {
    const t = (await this.ctx.storage.get('total')) || 0;
    const msg = JSON.stringify({ n: this.count(except), t });
    for (const s of this.ctx.getWebSockets()) {
      if (s === except || s.readyState !== 1) continue;
      try { s.send(msg); } catch (e) {}
    }
  }

  // 처음 사용하는 기기가 'new'를 한 번 보내면 누적 사용자 +1 (기기 번호 등은 받지 않음)
  async webSocketMessage(ws, message) {
    if (message === 'new') {
      const t = ((await this.ctx.storage.get('total')) || 0) + 1;
      await this.ctx.storage.put('total', t);
      await this.broadcast();
    }
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch (e) {}
    await this.broadcast(ws);
  }

  async webSocketError(ws) {
    try { ws.close(); } catch (e) {}
    await this.broadcast(ws);
  }
}
