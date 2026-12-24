import { MESSAGES, type WidgetSize } from '@ninbi/contracts'
import L from 'leaflet'
import { useEffect, useMemo, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
  ZoomControl,
} from 'react-leaflet'
import { formatNumber } from '@/lib/format'
import { type MapPoint, mapViewport } from '../mapping/simple-data'
import { type RowInteraction, rowHtmlProps } from '../row-interaction'
import { WidgetNote } from '../WidgetMessage'
import { useMapConfig } from './useMapConfig'

const FIT_PADDING: L.PointTuple = [24, 24]
/** Num mapa baixo (o do P) a folga menor evita que os pontos se amontoem. */
const FIT_PADDING_SMALL: L.PointTuple = [8, 8]
const SMALL_MAP_HEIGHT = 160
const FIT_MAX_ZOOM = 12

/** Marcador em forma de chip com o rótulo; sem rótulo, um ponto (MAP-02). */
function markerIcon(
  label: string | null,
  dataIndex: number,
  interaction?: RowInteraction,
): L.DivIcon {
  // O clique chega pelo marcador do Leaflet; aqui só ficam os atributos e o destaque.
  const {
    onClick: _click,
    onKeyDown: _key,
    ...attrs
  } = rowHtmlProps(interaction, dataIndex) as Record<string, unknown>
  const html = renderToStaticMarkup(
    label === null ? (
      <span
        {...attrs}
        className="block size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-primary"
      />
    ) : (
      <span
        {...attrs}
        className="inline-block -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-border bg-card-elevated px-2 py-0.5 text-xs font-medium text-foreground shadow"
      >
        {label}
      </span>
    ),
  )
  return L.divIcon({
    className: 'ninbi-map-marker',
    html,
    iconSize: undefined,
  })
}

/** Mantém o atributo `data-zoom` do contêiner igual ao zoom do mapa (MAP-07). */
function ZoomTracker() {
  const map = useMap()
  useEffect(() => {
    map.getContainer().setAttribute('data-zoom', String(map.getZoom()))
  }, [map])
  useMapEvents({
    zoomend: () =>
      map.getContainer().setAttribute('data-zoom', String(map.getZoom())),
  })
  return null
}

/** Enquadra todos os marcadores, também quando o card muda de tamanho (MAP-05). */
function FitViewport({ points }: { points: MapPoint[] }) {
  const map = useMap()
  useEffect(() => {
    const frame = () => {
      const viewport = mapViewport(points)
      const { clientHeight: available } = map.getContainer()
      const small = available > 0 && available < SMALL_MAP_HEIGHT
      if ('bounds' in viewport) {
        map.fitBounds(viewport.bounds, {
          padding: small ? FIT_PADDING_SMALL : FIT_PADDING,
          maxZoom: FIT_MAX_ZOOM,
          animate: false,
        })
      } else {
        map.setView(viewport.center, viewport.zoom, { animate: false })
      }
    }
    // Um mapa recriado na troca de tamanho pode ter lido o card antes de ele encolher.
    map.invalidateSize({ animate: false })
    frame()
    if (typeof ResizeObserver === 'undefined') return
    const container = map.getContainer()
    let { clientWidth: width, clientHeight: height } = container
    // O Leaflet só acompanha a janela: a troca de tamanho do card passa por aqui.
    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = container
      if (clientWidth === width && clientHeight === height) return
      width = clientWidth
      height = clientHeight
      map.invalidateSize({ animate: false })
      frame()
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [map, points])
  return null
}

function TileFailureNotice() {
  return (
    <p
      role="status"
      className="absolute top-2 left-2 z-[1000] rounded-control border border-border bg-card-elevated px-2 py-1 text-xs text-muted-foreground"
    >
      {MESSAGES.mapTilesFailed}
    </p>
  )
}

export interface MapViewProps {
  points: MapPoint[]
  notice?: string
  interaction?: RowInteraction
  density?: WidgetSize
}

/** No P o mapa é uma figura: sem arrasto nem zoom. */
const STATIC_MAP = {
  dragging: false,
  scrollWheelZoom: false,
  doubleClickZoom: false,
  touchZoom: false,
  boxZoom: false,
  keyboard: false,
} as const

const LIVE_MAP = { dragging: true, scrollWheelZoom: true } as const

function PointTooltip({ point }: { point: MapPoint }) {
  return (
    <Tooltip direction="top">
      <div className="flex flex-col text-xs">
        {point.sameSpotLabels.map((label, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: rótulos na ordem do resultado
            key={i}
            className="font-medium"
          >
            {label}
          </span>
        ))}
        <span>{`${formatNumber(point.lat)}, ${formatNumber(point.lon)}`}</span>
      </div>
    </Tooltip>
  )
}

/** Mapa de tiles com um marcador por ponto, zoom e arrasto (MAP-01 a MAP-09, TAM-15). */
export function MapView({
  points,
  notice,
  interaction,
  density = 'G',
}: MapViewProps) {
  const mini = density === 'P'
  const labelled = density === 'G'
  const config = useMapConfig()
  const [tilesFailed, setTilesFailed] = useState(false)
  const icons = useMemo(
    () =>
      points.map((point, index) =>
        markerIcon(labelled ? point.label : null, index, interaction),
      ),
    [points, interaction, labelled],
  )
  const first = mapViewport(points)
  const initial =
    'center' in first
      ? { center: first.center, zoom: first.zoom }
      : { center: first.bounds[0], zoom: 4 }

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-1">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-control">
        <MapContainer
          // As opções de arrasto e zoom do Leaflet só valem na criação do mapa.
          key={mini ? 'static' : 'live'}
          center={initial.center}
          zoom={initial.zoom}
          zoomControl={false}
          {...(mini ? STATIC_MAP : LIVE_MAP)}
          className="h-full w-full"
        >
          {!mini && (
            <ZoomControl
              zoomInTitle="Aumentar zoom"
              zoomOutTitle="Diminuir zoom"
            />
          )}
          <ZoomTracker />
          <FitViewport points={points} />
          {config.data && (
            <TileLayer
              url={config.data.tileUrl}
              attribution={config.data.attribution}
              className="ninbi-map-tiles"
              crossOrigin="anonymous"
              eventHandlers={{ tileerror: () => setTilesFailed(true) }}
            />
          )}
          {points.map((point, index) => (
            <Marker
              // biome-ignore lint/suspicious/noArrayIndexKey: pontos do resultado não têm identidade própria
              key={index}
              position={[point.lat, point.lon]}
              icon={icons[index]}
              eventHandlers={
                interaction
                  ? {
                      click: () =>
                        interaction.onRowClick(
                          interaction.rows[index] ?? index,
                        ),
                    }
                  : undefined
              }
            >
              {!mini && <PointTooltip point={point} />}
            </Marker>
          ))}
        </MapContainer>
        {(tilesFailed || config.isError) && <TileFailureNotice />}
      </div>
      {mini && <WidgetNote>{MESSAGES.mapPoints(points.length)}</WidgetNote>}
      {notice && <WidgetNote density={density}>{notice}</WidgetNote>}
    </div>
  )
}
