import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import maplibregl from "maplibre-gl";
import {
  Activity, Cloud, CloudRain, CloudSun, Compass, Droplets, Gauge, Layers3,
  LocateFixed, MapPin, Minus, Pause, Play, Plus, Search, Settings2, Sun,
  Thermometer, Wind, X
} from "lucide-react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";

const API = "https://api.open-meteo.com/v1/forecast";
const GEOCODE = "https://geocoding-api.open-meteo.com/v1/search";
const LAYERS = [
  { id: "temperature_2m", label: "Temperature", unit: "°C", icon: Thermometer, min: -5, max: 40, colors: ["#3657a8","#36a9d6","#65c88b","#f4d35e","#ef7d45","#cb3b55"] },
  { id: "precipitation", label: "Precipitation", unit: "mm", icon: CloudRain, min: 0, max: 15, colors: ["#8cc9e8","#3c91d5","#2457b8","#8b4cc2","#d43c83"] },
  { id: "wind_speed_10m", label: "Wind speed", unit: "km/h", icon: Wind, min: 0, max: 80, colors: ["#8dd7c2","#4bb59c","#f0d45d","#ed914a","#d64b5b"] },
  { id: "relative_humidity_2m", label: "Humidity", unit: "%", icon: Droplets, min: 0, max: 100, colors: ["#f3d46a","#91c87a","#3dadd0","#426cc1","#7949a8"] },
  { id: "cloud_cover", label: "Cloud cover", unit: "%", icon: Cloud, min: 0, max: 100, colors: ["#f5e8a8","#c6d5dc","#8ea7bd","#607c9c","#394e70"] },
  { id: "surface_pressure", label: "Surface pressure", unit: "hPa", min: 970, max: 1040, icon: Gauge, colors: ["#7452ad","#4f86c6","#56b7ad","#e6c85c","#d66d4e"] }
];
const HOURLY = LAYERS.map(x => x.id).concat(["wind_direction_10m"]);
const REGIONS = [
  { name: "World", center: [12, 18], zoom: 1.65 },
  { name: "Africa", center: [18, 2], zoom: 3.15 },
  { name: "Europe", center: [15, 51], zoom: 3.3 },
  { name: "Asia", center: [105, 30], zoom: 2.6 },
  { name: "North America", center: [-100, 42], zoom: 2.5 },
  { name: "South America", center: [-62, -15], zoom: 2.8 }
];

function colorFor(value, layer) {
  if (value == null || Number.isNaN(Number(value))) return "#64748b";
  const t = Math.max(0, Math.min(0.999, (Number(value) - layer.min) / (layer.max - layer.min)));
  return layer.colors[Math.floor(t * layer.colors.length)];
}
function fmt(value, unit) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return `${Math.round(Number(value) * 10) / 10}${unit === "%" ? "%" : ` ${unit}`}`;
}
function App() {
  const mapEl = useRef(null), mapRef = useRef(null), abortRef = useRef(null), timerRef = useRef(null);
  const [activeLayer, setActiveLayer] = useState("temperature_2m");
  const [mapReady, setMapReady] = useState(false);
  const [grid, setGrid] = useState([]);
  const [hourIndex, setHourIndex] = useState(0);
  const [times, setTimes] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [matches, setMatches] = useState([]);
  const [selected, setSelected] = useState({ name: "Abuja", latitude: 9.0765, longitude: 7.3986 });
  const [pointInfo, setPointInfo] = useState(null);
  const [enabledLayers, setEnabledLayers] = useState(["temperature_2m"]);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [showPanel, setShowPanel] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [current, setCurrent] = useState(null);
  const selectedRef = useRef(selected);
  useEffect(() => { selectedRef.current = selected; }, [selected]);

  const layer = useMemo(() => LAYERS.find(l => l.id === activeLayer), [activeLayer]);
  const currentTime = times[hourIndex] || null;

  const mapData = useMemo(() => ({
    type: "FeatureCollection",
    features: grid.map((p, i) => {
      const value = p.hourly?.[activeLayer]?.[hourIndex];
      return {
        type: "Feature",
        properties: { value: value ?? 0, color: colorFor(value, layer), label: p.name || "", index: i },
        geometry: { type: "Point", coordinates: [p.longitude, p.latitude] }
      };
    }).filter(f => Number.isFinite(f.geometry.coordinates[0]) && Number.isFinite(f.geometry.coordinates[1]))
  }), [grid, activeLayer, hourIndex, layer]);

  const loadGrid = useCallback(async (bounds) => {
    if (!bounds) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true); setError("");
    try {
      const west = Math.max(-179, bounds.getWest()), east = Math.min(179, bounds.getEast());
      const south = Math.max(-75, bounds.getSouth()), north = Math.min(80, bounds.getNorth());
      const nx = 7, ny = 5, coords = [];
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
        coords.push({
          latitude: south + (north - south) * (y + 0.5) / ny,
          longitude: west + (east - west) * (x + 0.5) / nx
        });
      }
      const params = new URLSearchParams({
        latitude: coords.map(p => p.latitude.toFixed(3)).join(","),
        longitude: coords.map(p => p.longitude.toFixed(3)).join(","),
        hourly: HOURLY.join(","),
        forecast_days: "3",
        timezone: "UTC"
      });
      const response = await fetch(`${API}?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
      const result = await response.json();
      const list = Array.isArray(result) ? result : [result];
      const normalized = list.map((r, i) => ({ ...coords[i], ...r }));
      setGrid(normalized);
      const t = normalized[0]?.hourly?.time || [];
      setTimes(t);
      setHourIndex(i => Math.min(i, Math.max(0, t.length - 1)));
      setUpdatedAt(new Date());
      const focus = selectedRef.current;
      if (focus?.latitude != null) {
        const near = normalized.reduce((best, p) => {
          const d = (p.latitude-focus.latitude)**2 + (p.longitude-focus.longitude)**2;
          return !best || d < best.d ? {p,d} : best;
        }, null)?.p;
        if (near) setCurrent(near);
      }
    } catch (e) {
      if (e.name !== "AbortError") setError("Unable to load weather data. Check your connection and try again.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!mapEl.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: mapEl.current,
      style: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
      center: [7.5, 9.1], zoom: 3.4, minZoom: 1.5, maxZoom: 11,
      attributionControl: true
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
    map.on("load", () => {
      map.addSource("weather-grid", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "weather-points", type: "circle", source: "weather-grid",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 9, 5, 17, 9, 24],
          "circle-color": ["get", "color"], "circle-opacity": 0.76,
          "circle-stroke-color": "#e7f3ff", "circle-stroke-width": 1.2,
          "circle-blur": 0.12
        }
      });
      map.on("click", "weather-points", e => {
        const f = e.features?.[0]; if (!f) return;
        const c = f.geometry.coordinates;
        setPointInfo({ longitude: c[0], latitude: c[1], value: f.properties.value });
      });
      map.on("mouseenter", "weather-points", () => map.getCanvas().style.cursor = "pointer");
      map.on("mouseleave", "weather-points", () => map.getCanvas().style.cursor = "");
      setMapReady(true);
      loadGrid(map.getBounds());
      map.on("moveend", () => {
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => loadGrid(map.getBounds()), 550);
      });
    });
    mapRef.current = map;
    return () => { clearTimeout(timerRef.current); abortRef.current?.abort(); map.remove(); mapRef.current = null; };
  }, [loadGrid]);

  useEffect(() => {
    const source = mapRef.current?.getSource("weather-grid");
    if (source) source.setData(mapData);
    const visibility = showGrid ? "visible" : "none";
    if (mapRef.current?.getLayer("weather-points")) mapRef.current.setLayoutProperty("weather-points", "visibility", visibility);
  }, [mapData, showGrid, mapReady]);

  useEffect(() => {
    if (!playing || !times.length) return;
    const id = setInterval(() => setHourIndex(i => (i + 1) % times.length), 650);
    return () => clearInterval(id);
  }, [playing, times.length]);

  const flyToRegion = (region) => mapRef.current?.flyTo({ center: region.center, zoom: region.zoom, duration: 1100 });
  const goToLocation = (loc) => {
    setSelected(loc); setSearch(loc.name);
    mapRef.current?.flyTo({ center: [loc.longitude, loc.latitude], zoom: 6, duration: 1200 });
    setPointInfo(null);
  };
  const runSearch = async (e) => {
    e?.preventDefault();
    if (!search.trim()) return;
    try {
      const r = await fetch(`${GEOCODE}?name=${encodeURIComponent(search)}&count=6&language=en&format=json`);
      const j = await r.json(); setMatches(j.results || []);
    } catch { setMatches([]); }
  };
  const selectedWeather = current?.hourly;
  const selectedIndex = Math.max(0, current?.hourly?.time?.indexOf(currentTime) ?? hourIndex);
  const metricValue = (id) => selectedWeather?.[id]?.[selectedIndex];
  const toggleLayer = (id) => {
    setActiveLayer(id);
    setEnabledLayers(prev => prev.includes(id) ? prev : [...prev, id]);
  };
  const timeLabel = currentTime ? new Date(currentTime).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric" }) : "Loading forecast…";

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><CloudSun size={22}/></div><div><div className="brand-name">ATMOS<span>.</span></div><div className="brand-sub">WEATHER INTELLIGENCE</div></div></div>
      <div className="top-center"><span className="live-dot"></span> GLOBAL WEATHER MONITOR <span className="top-divider">/</span> FORECAST MODEL</div>
      <div className="top-actions"><span className="status"><span className="status-dot"></span> {loading ? "UPDATING" : "SYSTEM ONLINE"}</span><button className="icon-btn" title="Toggle data panel" onClick={() => setShowPanel(v=>!v)}><Settings2 size={18}/></button></div>
    </header>

    <main className="workspace">
      <aside className="sidebar">
        <div className="side-heading">MAP WORKSPACE</div>
        <form className="search-box" onSubmit={runSearch}><Search size={16}/><input value={search} onChange={e=>{setSearch(e.target.value);setMatches([])}} placeholder="Search a location…" aria-label="Search location"/><button aria-label="Submit search"><span>↵</span></button></form>
        {matches.length>0 && <div className="search-results">{matches.map((m,i)=><button key={i} onClick={()=>{goToLocation(m);setMatches([])}}><MapPin size={14}/><span>{m.name}, {m.admin1 || m.country}</span></button>)}</div>}
        <div className="side-section"><div className="section-label">REGIONAL VIEWS</div><div className="region-grid">{REGIONS.map(r=><button key={r.name} onClick={()=>flyToRegion(r)} className="region-btn">{r.name}</button>)}</div></div>
        <div className="side-section"><div className="section-label">WEATHER LAYERS <span className="count">{LAYERS.length}</span></div>
          <div className="layer-list">{LAYERS.map(l=>{const Icon=l.icon;return <button key={l.id} className={`layer-btn ${activeLayer===l.id?"selected":""}`} onClick={()=>toggleLayer(l.id)}><span className="layer-icon"><Icon size={17}/></span><span className="layer-name">{l.label}</span><span className={`layer-check ${activeLayer===l.id?"checked":""}`}>{activeLayer===l.id?"✓":""}</span></button>})}</div>
        </div>
        <div className="side-section"><div className="section-label">DISPLAY</div>
          <label className="switch-row"><span>Weather data overlay</span><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)}/><i/></label>
          <label className="switch-row"><span>Show data panel</span><input type="checkbox" checked={showPanel} onChange={e=>setShowPanel(e.target.checked)}/><i/></label>
        </div>
        <div className="sidebar-footer"><div className="provider-mark">◎</div><div><b>DATA: OPEN-METEO</b><small>Forecast API · Global models</small></div></div>
      </aside>

      <section className="map-stage">
        <div ref={mapEl} className="map-canvas" aria-label="Interactive weather map"/>
        <div className="map-topline"><div className="map-location"><span className="eyebrow">CURRENT VIEW</span><strong>{selected?.name || "Global overview"}</strong></div><div className="map-time"><span className="live-dot"></span>{timeLabel}</div></div>
        <div className="map-tools">
          <button onClick={()=>mapRef.current?.flyTo({center:[selected.longitude,selected.latitude],zoom:6})} title="Return to selected location"><LocateFixed size={17}/></button>
          <button onClick={()=>mapRef.current?.zoomIn()} title="Zoom in"><Plus size={17}/></button>
          <button onClick={()=>mapRef.current?.zoomOut()} title="Zoom out"><Minus size={17}/></button>
        </div>
        <div className="layer-legend"><div className="legend-title">{layer.label.toUpperCase()} <span>{layer.unit}</span></div><div className="legend-gradient" style={{background:`linear-gradient(90deg,${layer.colors.join(",")})`}}/><div className="legend-values"><span>{layer.min}{layer.unit==="%"?"":" "+layer.unit}</span><span>{layer.max}{layer.unit==="%"?"":" "+layer.unit}</span></div></div>
        {pointInfo && <div className="point-popup"><button className="popup-close" onClick={()=>setPointInfo(null)}><X size={14}/></button><small>GRID POINT</small><b>{pointInfo.latitude.toFixed(2)}°, {pointInfo.longitude.toFixed(2)}°</b><strong>{fmt(pointInfo.value,layer.unit)}</strong><span>{layer.label}</span></div>}
        {error && <div className="error-toast">{error}<button onClick={()=>loadGrid(mapRef.current?.getBounds())}>Retry</button></div>}
        <div className="map-attribution">Interactive map · Weather grid visualization</div>
      </section>

      {showPanel && <aside className="data-panel">
        <div className="panel-head"><div><div className="eyebrow">WEATHER CONDITIONS</div><h2>Live overview</h2></div><button className="icon-btn" onClick={()=>setShowPanel(false)} aria-label="Close panel"><X size={17}/></button></div>
        <div className="place-card"><div className="place-icon"><CloudSun size={25}/></div><div className="place-info"><b>{selected?.name || "Selected location"}</b><span>{selected?.latitude?.toFixed(2)}° N / {selected?.longitude?.toFixed(2)}° E</span></div><span className="place-tag">FOCUS</span></div>
        <div className="temperature-card"><div><span className="eyebrow">AIR TEMPERATURE</span><div className="big-temp">{fmt(metricValue("temperature_2m"),"°C")}</div><div className="temp-caption">2 metres above ground</div></div><div className="sun-icon"><Sun size={43}/></div></div>
        <div className="metrics-grid">
          <Metric icon={Droplets} label="Precipitation" value={fmt(metricValue("precipitation"),"mm")}/>
          <Metric icon={Wind} label="Wind speed" value={fmt(metricValue("wind_speed_10m"),"km/h")}/>
          <Metric icon={Cloud} label="Cloud cover" value={fmt(metricValue("cloud_cover"),"%")}/>
          <Metric icon={Activity} label="Humidity" value={fmt(metricValue("relative_humidity_2m"),"%")}/>
          <Metric icon={Gauge} label="Pressure" value={fmt(metricValue("surface_pressure"),"hPa")}/>
          <Metric icon={Compass} label="Wind direction" value={metricValue("wind_direction_10m") == null ? "—" : `${Math.round(metricValue("wind_direction_10m"))}°`}/>
        </div>
        <div className="panel-divider"/>
        <div className="forecast-head"><div><div className="eyebrow">MODEL OUTPUT</div><h3>Forecast details</h3></div><span className="forecast-badge">HOURLY</span></div>
        <div className="forecast-row"><span>Selected timestep</span><b>{timeLabel}</b></div>
        <div className="forecast-row"><span>Forecast horizon</span><b>72 hours</b></div>
        <div className="forecast-row"><span>Data resolution</span><b>Sampled grid · 7 × 5</b></div>
        <div className="data-note"><Activity size={15}/><span>Values update when you move or zoom the map. Grid points are sampled from the forecast API.</span></div>
        <div className="panel-bottom"><span>LAST UPDATED</span><b>{updatedAt ? updatedAt.toLocaleTimeString() : "Waiting for data"}</b></div>
      </aside>}
    </main>

    <footer className="timeline">
      <div className="timeline-top"><div className="timeline-title"><span className="timeline-icon"><Activity size={16}/></span><div><b>FORECAST TIMELINE</b><small>Explore changing weather conditions</small></div></div><div className="timeline-controls"><span className="model-label">OPEN-METEO · 72H</span><button className="play-btn" onClick={()=>setPlaying(v=>!v)} disabled={!times.length} aria-label={playing?"Pause animation":"Play animation"}>{playing?<Pause size={16}/>:<Play size={16} fill="currentColor"/>}{playing?"PAUSE":"PLAY"}</button></div></div>
      <div className="slider-wrap"><div className="time-labels"><span>NOW</span><span>+24 HOURS</span><span>+48 HOURS</span><span>+72 HOURS</span></div><input type="range" min="0" max={Math.max(0,times.length-1)} value={Math.min(hourIndex,Math.max(0,times.length-1))} onChange={e=>{setPlaying(false);setHourIndex(Number(e.target.value))}} aria-label="Forecast timestep"/></div>
      <div className="timeline-bottom"><span>{times.length ? new Date(times[0]).toLocaleString([], {weekday:"short",month:"short",day:"numeric",hour:"numeric"}) : "Loading…"}</span><b>{timeLabel}</b><span>{times.length ? new Date(times[times.length-1]).toLocaleString([], {weekday:"short",month:"short",day:"numeric",hour:"numeric"}) : "72-hour forecast"}</span></div>
    </footer>
  </div>;
}
function Metric({icon:Icon,label,value}) { return <div className="metric"><div className="metric-icon"><Icon size={16}/></div><div><span>{label}</span><b>{value}</b></div></div>; }

createRoot(document.getElementById("root")).render(<React.StrictMode><App/></React.StrictMode>);
