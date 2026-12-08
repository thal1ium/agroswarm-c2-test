import type { StyleSpecification } from 'maplibre-gl'

/**
 * Minimal dark basemap on OpenFreeMap vector tiles (OpenMapTiles schema, no API key).
 * A mid-grey basemap, lighter than the UI panels, so the map reads as its own plane.
 * It stays neutral so it never competes with operational layers; the accent is reserved for our own data.
 */
const C = {
  ground: '#3b424b',
  farmland: '#3e4741',
  forest: '#3b473e',
  grass: '#3f4842',
  residential: '#434a53',
  water: '#344c62',
  waterLine: '#43617b',
  building: '#4b535e',
  roadMinor: '#58616d',
  roadMajor: '#6a7480',
  roadCase: '#2a3038',
  rail: '#5e6773',
  boundary: '#737d89',
  label: '#c3cad3',
  labelStrong: '#dfe3e8',
  halo: '#2a3038',
}

export const darkStyle: StyleSpecification = {
  version: 8,
  name: 'AgroSwarm Dark',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap contributors · OpenFreeMap' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': C.ground } },
    {
      id: 'landcover',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landcover',
      paint: {
        'fill-color': ['match', ['get', 'class'], 'farmland', C.farmland, 'wood', C.forest, 'grass', C.grass, C.ground],
      },
    },
    {
      id: 'landuse',
      type: 'fill',
      source: 'omt',
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'farmyard', 'industrial', 'commercial']]],
      paint: { 'fill-color': C.residential },
    },
    { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': C.forest } },
    { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': C.water } },
    {
      id: 'waterway',
      type: 'line',
      source: 'omt',
      'source-layer': 'waterway',
      paint: { 'line-color': C.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 2] },
    },
    {
      id: 'building',
      type: 'fill',
      source: 'omt',
      'source-layer': 'building',
      minzoom: 13,
      paint: { 'fill-color': C.building },
    },
    {
      id: 'road-minor',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service', 'track', 'path']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': C.roadMinor,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.6, 16, 3],
        'line-dasharray': ['case', ['==', ['get', 'class'], 'track'], ['literal', [2, 2]], ['literal', [1, 0]]],
      },
    },
    {
      id: 'road-major',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': C.roadMajor, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 16, 6] },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'omt',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'rail'],
      paint: { 'line-color': C.rail, 'line-width': 1, 'line-dasharray': [3, 3] },
    },
    {
      id: 'boundary',
      type: 'line',
      source: 'omt',
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 6],
      paint: { 'line-color': C.boundary, 'line-width': 1, 'line-dasharray': [4, 3] },
    },
    {
      id: 'road-label',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'transportation_name',
      minzoom: 13,
      layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'ref'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 10 },
      paint: { 'text-color': C.label, 'text-halo-color': C.halo, 'text-halo-width': 1.2 },
    },
    {
      id: 'place-label',
      type: 'symbol',
      source: 'omt',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'hamlet']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:uk'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['match', ['get', 'class'], 'city', 14, 'town', 12, 11],
      },
      paint: { 'text-color': C.labelStrong, 'text-halo-color': C.halo, 'text-halo-width': 1.4 },
    },
  ],
}
