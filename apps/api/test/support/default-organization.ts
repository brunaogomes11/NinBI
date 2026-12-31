import type { INestApplication } from '@nestjs/common'
import { ORGANIZATION_HEADER } from '@ninbi/contracts'
import type { NextFunction, Request, Response } from 'express'
import { TEST_ORGANIZATION_ID } from '../db'

/** Quem não manda o cabeçalho age na organização de teste, como a tela aberta nela faria. */
export function useTestOrganization(app: INestApplication): void {
  app.use((req: Request, _res: Response, next: NextFunction) => {
    req.headers[ORGANIZATION_HEADER] ??= TEST_ORGANIZATION_ID
    next()
  })
}
