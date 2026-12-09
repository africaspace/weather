# ATMOS — Weather Intelligence Platform

A responsive interactive weather visualization frontend built with React, MapLibre GL JS and the Open-Meteo Forecast API.

## Features

- Interactive MapLibre map with pan, zoom, navigation controls and regional presets.
- Weather grid overlay rendered as WebGL circle features.
- Switchable layers: 2 m temperature, precipitation, 10 m wind speed, relative humidity, cloud cover and surface pressure.
- 72-hour hourly forecast timeline with play/pause animation and manual timestep scrubbing.
- Location search using Open-Meteo Geocoding.
- Weather details panel, dynamic legend, grid-point inspection and responsive layout.
- Viewport-based data fetching, debouncing, request cancellation and in-memory data handling.

## Requirements

- Node.js 18 or newer
- Internet connection (map tiles, Google Fonts and Open-Meteo API are remote)

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173).

## Production build

```bash
npm run build
npm run preview
```

The production files are generated in `dist/`.

## Data and map providers

- Weather forecast: [Open-Meteo](https://open-meteo.com/)
- Geocoding: [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api)
- Basemap style/tiles: [CARTO](https://carto.com/) dark-matter basemap
- Map renderer: [MapLibre GL JS](https://maplibre.org/)

Review each provider's attribution, usage limits and licensing terms before production deployment.

## Important implementation notes

The map currently samples a 7 × 5 point grid over the visible viewport. Each grid point requests hourly forecast values, and the active weather field is drawn as a color-coded WebGL circle layer. The grid is intentionally modest to keep browser requests and rendering costs reasonable.

For operational meteorological use, replace or supplement the sampled point layer with forecast-model raster/vector tiles (for example, a WMTS/XYZ tile service, cloud-optimized GeoTIFF pipeline, or server-generated vector tiles). For very large datasets, use deck.gl or custom MapLibre WebGL layers, server-side tiling, viewport filtering, caching, and incremental updates. The current app is a functional frontend foundation, not a certified forecasting system.

The current units are metric. The UI includes a unit preference state foundation; implement conversions before exposing alternate units in a production release.
