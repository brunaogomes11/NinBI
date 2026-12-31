import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'

// A sidebar de toda tela autenticada busca `GET /api/sidebar`: por padrão ela vem vazia.
export const server = setupServer(
  http.get('/api/invitations', () => HttpResponse.json([])),
  http.get('/api/users/usage', () => HttpResponse.json({ used: 1, max: 25 })),
  http.get('/api/teams', () => HttpResponse.json([])),
  http.get('/api/mcp/connections', () => HttpResponse.json([])),
  http.get('/api/map-config', () =>
    HttpResponse.json({
      tileUrl: 'https://tiles.teste/{z}/{x}/{y}.png',
      attribution: '© Teste',
    }),
  ),
  http.get('/api/llm-config', () => HttpResponse.json({ configured: false })),
  http.get('/api/ai/status', () => HttpResponse.json({ configured: false })),
  http.get('/api/dashboards/:dashboardId/assistant/messages', () =>
    HttpResponse.json([]),
  ),
  http.get('/api/sidebar', () => HttpResponse.json({ items: [], shared: [] })),
  http.get('/api/oauth/mcp-info', () =>
    HttpResponse.json({ enabled: true, url: 'https://bi.teste/mcp' }),
  ),
  http.get('/api/oauth/grants', () => HttpResponse.json([])),
)
