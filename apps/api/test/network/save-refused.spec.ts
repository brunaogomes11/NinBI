import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { llmSettings, mcpConnections } from '../../src/database/schema'
import { createTestApp } from '../harness'
import { signInAs } from '../support/sign-in'

const NOT_ALLOWED = 'Este endereço não é permitido'

// O app de teste libera só o loopback: 10.0.0.5 é um endereço interno qualquer.
describe('salvar um endereço interno', () => {
  let test: Awaited<ReturnType<typeof createTestApp>>
  let admin: Awaited<ReturnType<typeof signInAs>>

  beforeAll(async () => {
    test = await createTestApp()
    admin = await signInAs(test.app, test.db, 'ADMIN', 'admin@x.com')
  }, 120_000)
  afterAll(async () => test?.close())

  it('SEG-01 servidor MCP é recusado ao criar e ao editar, no campo do endereço', async () => {
    const route = '/api/mcp/connections'
    const internal = { name: 'Interno', endpoint: 'http://10.0.0.5/mcp' }
    const refused = await admin.agent.post(route).send(internal).expect(400)
    expect(refused.body.fieldErrors).toEqual({ endpoint: NOT_ALLOWED })
    expect(await test.db.select().from(mcpConnections)).toEqual([])

    const { body } = await admin.agent
      .post(route)
      .send({ name: 'Público', endpoint: 'https://mcp.example/' })
      .expect(201)
    await admin.agent
      .patch(`${route}/${body.id}`)
      .send({ endpoint: internal.endpoint })
      .expect(400)
    const [stored] = await test.db.select().from(mcpConnections)
    expect(stored?.endpoint).toBe('https://mcp.example/')
  })

  it('SEG-01 URL do LLM é recusada no campo da URL', async () => {
    const refused = await admin.agent
      .put('/api/llm-config')
      .send({
        provider: 'OLLAMA',
        model: 'm',
        baseUrl: 'http://10.0.0.5:11434',
      })
      .expect(400)
    expect(refused.body.fieldErrors).toEqual({ baseUrl: NOT_ALLOWED })
    expect(await test.db.select().from(llmSettings)).toEqual([])
  })
})
