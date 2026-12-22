import { Inject, Injectable } from '@nestjs/common'
import type { DashboardFilter, QueryParamValue } from '@ninbi/contracts'
import { errorText } from '../ai/widget-prompt'
import type { SessionUser } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { QueryService } from '../queries/query.service'
import type { PromptDialect } from '../sources/source'
import type { DraftWidget } from './dashboard-operations'

/** No máximo esta quantidade de widgets é executada por chamada; os demais voltam `skipped` (AD-145). */
export const MAX_PROBES = 20

/** Prazo total da sondagem de uma chamada: o que não couber volta `skipped`, e o que estiver rodando é cancelado. */
export const PROBE_BUDGET_MS = Symbol('PROBE_BUDGET_MS')
export const DEFAULT_PROBE_BUDGET_MS = 30_000

export type WidgetProbe =
  | { widgetId: string; title: string; columns: string[] }
  | {
      widgetId: string
      title: string
      error: { code: string; message: string }
    }
  | { widgetId: string; title: string; skipped: true }

function dateParam(value: unknown): QueryParamValue {
  return typeof value === 'string' && value ? { kind: 'date', value } : null
}

/** Valor padrão de cada parâmetro dos filtros, como o painel usa ao abrir. */
function defaultParams(
  filters: DashboardFilter[],
): Record<string, QueryParamValue> {
  const params: Record<string, QueryParamValue> = {}
  for (const filter of filters) {
    const value = filter.defaultValue as unknown
    if (filter.type === 'DATE_RANGE') {
      const range = (value ?? {}) as { start?: unknown; end?: unknown }
      params[`${filter.parameter}_inicio`] = dateParam(range.start)
      params[`${filter.parameter}_fim`] = dateParam(range.end)
    } else if (filter.type === 'DATE') {
      params[filter.parameter] = dateParam(value)
    } else {
      params[filter.parameter] = (value ?? null) as QueryParamValue
    }
  }
  return params
}

/** O erro como pode chegar à IA do cliente: sem valores do banco (MCPS-26, FIX-04). */
function probeError(
  error: unknown,
  dialect: PromptDialect,
): { code: string; message: string } {
  if (!(error instanceof AppError)) {
    return { code: 'QUERY_FAILED', message: 'A consulta falhou' }
  }
  return {
    code: error.code,
    message: errorText(
      { code: error.code, message: error.message, dbCode: error.dbCode },
      dialect,
    ),
  }
}

/** Executa uma vez cada widget criado ou alterado e devolve só as colunas ou o erro, nunca linhas (MCPS-26). */
@Injectable()
export class WidgetProbeService {
  constructor(
    @Inject(QueryService) private readonly queries: QueryService,
    @Inject(PROBE_BUDGET_MS) private readonly budgetMs: number,
  ) {}

  async probe(
    user: SessionUser,
    connection: { id: string; dialect: PromptDialect } | null,
    widgets: DraftWidget[],
    filters: DashboardFilter[],
  ): Promise<WidgetProbe[]> {
    const params = defaultParams(filters)
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(), this.budgetMs)
    try {
      const probes: WidgetProbe[] = []
      for (const [position, widget] of widgets.entries()) {
        const skip =
          position >= MAX_PROBES ||
          widget.cypher === null ||
          connection === null ||
          deadline.signal.aborted
        probes.push(
          skip
            ? { widgetId: widget.id, title: widget.title, skipped: true }
            : await this.run(user, connection, widget, params, deadline.signal),
        )
      }
      return probes
    } finally {
      clearTimeout(timer)
    }
  }

  private async run(
    user: SessionUser,
    connection: { id: string; dialect: PromptDialect },
    widget: DraftWidget,
    params: Record<string, QueryParamValue>,
    signal: AbortSignal,
  ): Promise<WidgetProbe> {
    const base = { widgetId: widget.id, title: widget.title }
    try {
      const result = await this.queries.run({
        userId: user.id,
        connectionId: connection.id,
        cypher: widget.cypher as string,
        params,
        widgetId: widget.id,
        maxRows: 1,
        signal,
      })
      return { ...base, columns: result.columns }
    } catch (error) {
      // Cancelada pelo prazo total: não é erro da consulta.
      if (signal.aborted) return { ...base, skipped: true }
      return { ...base, error: probeError(error, connection.dialect) }
    }
  }
}
