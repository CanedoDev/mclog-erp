import React, { useEffect, useRef, useState, useMemo } from 'react';
import ConfirmPermanentDelete from '../components/common/ConfirmPermanentDelete';
import { AttachmentDialog } from '../components/common/AttachmentPanel';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { routeApi } from '../services/api';
import {
  MapPin,
  Fuel,
  Calculator,
  Download,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  Plus,
  X,
  Search,
  Share2,
  ExternalLink,
  Copy,
  Wrench,
  Truck,
  Layers,
  Filter,
  Trash2,
  ArrowRight,
  ArrowLeftRight,
  Route as RouteIcon,
  Compass,
  Check,
  ChevronDown,
  Info,
  Clock,
  Sparkles
} from 'lucide-react';

// Metadados claros de categorias com cores amigáveis e ícones fáceis de reconhecer
const CATEGORY_META = {
  POSTO: { label: 'Posto de Combustível', short: 'Posto Diesel S10', color: '#2563eb', bg: '#eff6ff', emoji: '⛽' },
  OFICINA: { label: 'Oficina Mecânica Pesada', short: 'Oficina Mecânica', color: '#ea580c', bg: '#fff7ed', emoji: '🔧' },
  BORRACHARIA: { label: 'Borracharia 24 Horas', short: 'Borracharia', color: '#4f46e5', bg: '#eef2ff', emoji: '🛞' },
  AUTO_ELETRICA: { label: 'Auto Elétrica Diesel', short: 'Auto Elétrica', color: '#ca8a04', bg: '#fefce8', emoji: '⚡' },
  PONTO_APOIO: { label: 'Pátio / Ponto de Apoio', short: 'Ponto de Apoio', color: '#059669', bg: '#ecfdf5', emoji: '🛑' },
  RESTAURANTE: { label: 'Restaurante / Parada', short: 'Restaurante', color: '#db2777', bg: '#fdf2f8', emoji: '🍽️' }
};

// Cidades conhecidas pré-carregadas para busca e rotas instantâneas (sem latência)
const COMMON_LOCATIONS = {
  'sao paulo': { name: 'São Paulo, SP', lat: -23.55052, lng: -46.633308 },
  'curitiba': { name: 'Curitiba, PR', lat: -25.4284, lng: -49.2733 },
  'belo horizonte': { name: 'Belo Horizonte, MG', lat: -19.9167, lng: -43.9345 },
  'rio de janeiro': { name: 'Rio de Janeiro, RJ', lat: -22.9068, lng: -43.1729 },
  'campinas': { name: 'Campinas, SP', lat: -22.9099, lng: -47.0626 },
  'santos': { name: 'Santos, SP (Porto)', lat: -23.9608, lng: -46.3336 },
  'registro': { name: 'Registro, SP (Vale do Ribeira)', lat: -24.4875, lng: -47.8436 },
  'betim': { name: 'Betim, MG', lat: -19.9678, lng: -44.1983 },
  'joinville': { name: 'Joinville, SC', lat: -26.3045, lng: -48.8487 },
  'florianopolis': { name: 'Florianópolis, SC', lat: -27.5954, lng: -48.5480 },
  'porto alegre': { name: 'Porto Alegre, RS', lat: -30.0346, lng: -51.2177 }
};

// Fórmula Haversine para calcular distância real em km
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Distância mínima de um ponto a uma polilinha da rota em km
function getDistanceToPolylineKm(pLat, pLng, polylineCoords) {
  if (!polylineCoords || polylineCoords.length === 0) return Infinity;
  let minD = Infinity;
  // Amostragem de precisão sobre os vértices da rota
  const step = Math.max(1, Math.floor(polylineCoords.length / 500));
  for (let i = 0; i < polylineCoords.length; i += step) {
    const [vLat, vLng] = polylineCoords[i];
    const d = haversineKm(pLat, pLng, vLat, vLng);
    if (d < minD) minD = d;
  }
  return Number(minD.toFixed(1));
}

// Sanitização estrita contra XSS para inserções dinâmicas no DOM e popups do Leaflet
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

// Criação de pin claro, grande e fácil de clicar no mapa
function createLogisticsPin(category = 'POSTO', isDraft = false, sequenceBadge = null) {
  const meta = CATEGORY_META[category] || CATEGORY_META.POSTO;
  const bgColor = isDraft ? '#dc2626' : meta.color;
  const badgeHtml = sequenceBadge !== null
    ? `<span style="position:absolute;top:-8px;right:-8px;background:#0f172a;color:#ffffff;font-size:11px;font-weight:800;width:22px;height:22px;border-radius:999px;display:flex;align-items:center;justify-content:center;border:2px solid #ffffff;box-shadow:0 2px 5px rgba(0,0,0,0.3);">${sequenceBadge}</span>`
    : '';

  return L.divIcon({
    className: 'custom-logistics-pin',
    html: `
      <div style="position:relative;width:40px;height:40px;border-radius:999px;background:${bgColor};border:3px solid #ffffff;box-shadow:0 4px 14px rgba(15,23,42,0.3);display:flex;align-items:center;justify-content:center;font-size:18px;cursor:pointer;transition:transform 0.15s ease;">
        <span>${isDraft ? '📍' : meta.emoji}</span>
        ${badgeHtml}
      </div>
    `,
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    popupAnchor: [0, -22]
  });
}

// Pin de Origem (Verde Waze) e Destino (Vermelho Bandeira)
function createEndpointPin(type = 'ORIGIN') {
  const isOrigin = type === 'ORIGIN';
  const color = isOrigin ? '#10b981' : '#ef4444';
  const label = isOrigin ? 'A' : 'B';
  return L.divIcon({
    className: 'custom-endpoint-pin',
    html: `
      <div style="position:relative;width:38px;height:38px;border-radius:999px;background:${color};border:3px solid #ffffff;box-shadow:0 4px 14px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:16px;font-weight:900;cursor:pointer;">
        ${label}
      </div>
    `,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -20]
  });
}

export default function RoutesStationsPage() {
  const [routes, setRoutes] = useState([]);
  const [documentRouteId, setDocumentRouteId] = useState('');
  const [routeDocumentsOpen, setRouteDocumentsOpen] = useState(false);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedbackMsg, setFeedbackMsg] = useState(null);
  const [stationToDelete, setStationToDelete] = useState(null);
  const [stationDeleteBusy, setStationDeleteBusy] = useState(false);
  const [stationDeleteError, setStationDeleteError] = useState("");

  // Estados da Rota estilo Waze
  const [originInput, setOriginInput] = useState('São Paulo, SP');
  const [destinationInput, setDestinationInput] = useState('Curitiba, PR');
  const [calculatingRoute, setCalculatingRoute] = useState(false);
  const [wazeRouteOptions, setWazeRouteOptions] = useState([]); // Opções de rota estilo Waze
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0); // Rota ativa
  const [routeBufferKm, setRouteBufferKm] = useState(15); // Raio de proximidade da rota (km)

  // Mapa e Layers
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const markersLayerRef = useRef(null);
  const activeRouteLayerRef = useRef(null);
  const altRouteLayerRef = useRef(null);
  const endpointMarkersRef = useRef(null);
  const draftMarkerRef = useRef(null);

  const [mapStyle, setMapStyle] = useState('ROADMAP'); // ROADMAP | SATELLITE | OSM

  // Barra de Pesquisa Geral no Mapa
  const [mapSearchText, setMapSearchText] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState([]);
  const [isSearchingMap, setIsSearchingMap] = useState(false);

  // Filtros de Categoria e Sentido
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [selectedDirectionFilter, setSelectedDirectionFilter] = useState('ALL');
  const [onlyAlongRouteFilter, setOnlyAlongRouteFilter] = useState(true);

  // Paradas selecionadas para a viagem do caminhoneiro
  const [selectedTripStops, setSelectedTripStops] = useState([]);

  // Modo de clique no mapa
  const [mapClickMode, setMapClickMode] = useState('PIN'); // PIN | SET_ORIGIN | SET_DESTINATION

  // Formulário de Cadastro do Ponto
  const [stationForm, setStationForm] = useState({
    name: '',
    category: 'POSTO',
    brand: '',
    highway: '',
    kmPost: '',
    direction: 'AMBOS',
    routeTemplateId: '',
    deviationKm: 0,
    isPreferred: true,
    initialDieselPrice: '',
    paymentCondition: 'A_VISTA',
    phone: '',
    accessInfo: 'Pátio espaçoso para manobra de carretas',
    isTruckFriendly: true,
    lat: -23.55052,
    lng: -46.633308,
    address: '',
    city: 'São Paulo',
    state: 'SP',
    notes: ''
  });

  // Modais de Criação de Rota Fixa e Cotação de Preço
  const [showSaveRouteModal, setShowSaveRouteModal] = useState(false);
  const [priceModalStation, setPriceModalStation] = useState(null);
  const [priceForm, setPriceForm] = useState({
    fuelType: 'DIESEL_S10',
    pricePerLiter: 5.89,
    paymentCondition: 'A_VISTA'
  });

  // Calculadora Operacional de Combustível
  const [calcInput, setCalcInput] = useState({
    liters: 200,
    priceDiscount: 0.15,
    deviationKm: 12,
    consumptionKmL: 2.5,
    currentFuelPrice: 6.00
  });
  const [calcResult, setCalcResult] = useState(null);

  // Carregar dados iniciais
  const loadData = async () => {
    try {
      const [routesData, stationsData] = await Promise.all([
        routeApi.listTemplates(),
        routeApi.listStations()
      ]);
      setRoutes(routesData || []);
      setStations(stationsData || []);
      if (routesData?.length > 0 && !stationForm.routeTemplateId) {
        setStationForm(prev => ({ ...prev, routeTemplateId: routesData[0].id }));
      }
    } catch (err) {
      console.error('Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    handleRunCalculator();
  }, []);

  // Coordenadas da rota ativa atualmente selecionada
  const activeRouteGeometry = useMemo(() => {
    if (wazeRouteOptions.length === 0) return null;
    return wazeRouteOptions[selectedRouteIndex] || wazeRouteOptions[0] || null;
  }, [wazeRouteOptions, selectedRouteIndex]);

  // Lista de postos/estabelecimentos com cálculo de distância até a rota ativa
  const stationsWithDistance = useMemo(() => {
    const coords = activeRouteGeometry?.coordinates;
    return stations.map(st => {
      let distKm = null;
      if (coords && st.lat && st.lng) {
        distKm = getDistanceToPolylineKm(Number(st.lat), Number(st.lng), coords);
      }
      return {
        ...st,
        distanceToActiveRouteKm: distKm
      };
    });
  }, [stations, activeRouteGeometry]);

  // Filtragem inteligente: por categoria, sentido e proximidade da rota
  const visibleStations = useMemo(() => {
    return stationsWithDistance.filter(st => {
      // Filtro de categoria
      if (selectedCategoryFilter !== 'ALL' && (st.category || 'POSTO') !== selectedCategoryFilter) {
        return false;
      }
      // Filtro de sentido
      if (selectedDirectionFilter !== 'ALL') {
        const dir = (st.direction || 'AMBOS').toUpperCase();
        if (dir !== selectedDirectionFilter && dir !== 'AMBOS') {
          return false;
        }
      }
      // Filtro de proximidade da rota ativa (estilo Waze)
      if (activeRouteGeometry && onlyAlongRouteFilter) {
        if (st.distanceToActiveRouteKm !== null && st.distanceToActiveRouteKm > routeBufferKm) {
          return false;
        }
      }
      return true;
    });
  }, [stationsWithDistance, selectedCategoryFilter, selectedDirectionFilter, activeRouteGeometry, onlyAlongRouteFilter, routeBufferKm]);

  // Inicialização do Mapa Leaflet
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [-23.85, -47.15],
      zoom: 7,
      zoomControl: true
    });

    const tileLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      attribution: '© Google Maps / OpenStreetMap'
    }).addTo(map);

    const markersGroup = L.layerGroup().addTo(map);
    const altRouteGroup = L.layerGroup().addTo(map);
    const activeRouteGroup = L.layerGroup().addTo(map);
    const endpointGroup = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    tileLayerRef.current = tileLayer;
    markersLayerRef.current = markersGroup;
    altRouteLayerRef.current = altRouteGroup;
    activeRouteLayerRef.current = activeRouteGroup;
    endpointMarkersRef.current = endpointGroup;

    // Clique no mapa para marcar lugares ou definir pontos
    map.on('click', async (e) => {
      const { lat, lng } = e.latlng;
      handleMapClick(lat, lng);
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // Alternar tipo de mapa (Google Claro, Satélite ou OSM)
  useEffect(() => {
    if (!mapInstanceRef.current || !tileLayerRef.current) return;
    let url = 'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}';
    if (mapStyle === 'SATELLITE') {
      url = 'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}';
    } else if (mapStyle === 'OSM') {
      url = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    }
    tileLayerRef.current.setUrl(url);
  }, [mapStyle]);

  // Função para lidar com clique no mapa
  const handleMapClick = async (lat, lng) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));

    if (mapClickMode === 'SET_ORIGIN') {
      setOriginInput(`${roundedLat}, ${roundedLng}`);
      setFeedbackMsg({ type: 'success', text: `Ponto de Partida definido nas coordenadas (${roundedLat}, ${roundedLng}).` });
      setMapClickMode('PIN');
      return;
    }

    if (mapClickMode === 'SET_DESTINATION') {
      setDestinationInput(`${roundedLat}, ${roundedLng}`);
      setFeedbackMsg({ type: 'success', text: `Ponto de Destino definido nas coordenadas (${roundedLat}, ${roundedLng}).` });
      setMapClickMode('PIN');
      return;
    }

    // Modo Padrão: Marcar Estabelecimento
    if (mapInstanceRef.current) {
      if (draftMarkerRef.current) {
        draftMarkerRef.current.setLatLng([roundedLat, roundedLng]);
      } else {
        draftMarkerRef.current = L.marker([roundedLat, roundedLng], {
          icon: createLogisticsPin(stationForm.category, true)
        }).addTo(mapInstanceRef.current);
      }
      draftMarkerRef.current.bindPopup(`
        <div style="font-family:Inter,sans-serif;padding:4px;">
          <strong style="font-size:14px;color:#1e293b;">📍 Novo Ponto Selecionado</strong>
          <p style="font-size:12px;color:#64748b;margin-top:2px;">Complete os dados no formulário abaixo do mapa para salvar.</p>
        </div>
      `).openPopup();
    }

    setStationForm(prev => ({
      ...prev,
      lat: roundedLat,
      lng: roundedLng
    }));

    // Geocodificação reversa para preencher endereço e rodovia
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${roundedLat}&lon=${roundedLng}&accept-language=pt-BR`);
      if (res.ok) {
        const data = await res.json();
        const addr = data.address || {};
        const road = addr.road || addr.highway || '';
        const city = addr.city || addr.town || addr.municipality || '';
        const state = addr.state_code || addr.state || '';
        setStationForm(prev => ({
          ...prev,
          name: prev.name || data.name || (road ? `Posto / Parada na ${road}` : 'Novo Ponto'),
          highway: road || prev.highway,
          city: city || prev.city,
          state: state ? String(state).slice(0, 2).toUpperCase() : prev.state,
          address: data.display_name || ''
        }));
      }
    } catch {
      // fallback silencioso
    }
  };

  // Traçar Rotas no Estilo Waze com Alternativas Reais
  const handleCalculateWazeRoutes = async (e) => {
    if (e) e.preventDefault();
    if (!originInput.trim() || !destinationInput.trim()) {
      setFeedbackMsg({ type: 'error', text: 'Por favor, informe a cidade ou endereço de Partida e de Destino.' });
      return;
    }

    setCalculatingRoute(true);
    setFeedbackMsg(null);

    try {
      // 1. Resolver coordenadas de Origem
      let origCoords = resolveCoords(originInput);
      if (!origCoords) {
        origCoords = await geocodeAddress(originInput);
      }

      // 2. Resolver coordenadas de Destino
      let destCoords = resolveCoords(destinationInput);
      if (!destCoords) {
        destCoords = await geocodeAddress(destinationInput);
      }

      if (!origCoords || !destCoords) {
        throw new Error('Não foi possível localizar o endereço de partida ou chegada. Tente usar o nome da cidade (Ex: São Paulo, SP).');
      }

      // 3. Consultar OSRM com alternativas reais
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origCoords.lng},${origCoords.lat};${destCoords.lng},${destCoords.lat}?overview=full&geometries=geojson&alternatives=true`;
      const res = await fetch(osrmUrl);
      const data = await res.json();

      if (!data.routes || data.routes.length === 0) {
        throw new Error('Nenhuma rota rodoviária encontrada entre estes pontos.');
      }

      // 4. Mapear as opções encontradas no estilo Waze
      const parsedOptions = data.routes.map((rt, idx) => {
        const km = Number((rt.distance / 1000).toFixed(0));
        const totalMinutes = Math.round(rt.duration / 60);
        const hours = Math.floor(totalMinutes / 60);
        const mins = totalMinutes % 60;
        const durationFormatted = hours > 0 ? `${hours}h ${mins}min` : `${mins} min`;

        // Tentar obter o nome da principal rodovia ou trecho
        const roadName = rt.legs?.[0]?.summary || (idx === 0 ? 'Trajeto Principal Mais Rápido' : `Opção Alternativa ${idx + 1}`);

        // Converter GeoJSON [lng, lat] para [lat, lng]
        const latLngList = (rt.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);

        return {
          id: `waze-route-${idx}`,
          title: idx === 0 ? 'Rota Principal (Mais Rápida)' : `Opção Alternativa ${idx + 1}`,
          distanceKm: km,
          durationText: durationFormatted,
          roadSummary: roadName,
          coordinates: latLngList,
          originCoords: origCoords,
          destCoords: destCoords
        };
      });

      setWazeRouteOptions(parsedOptions);
      setSelectedRouteIndex(0);
      setFeedbackMsg({
        type: 'success',
        text: `Encontramos ${parsedOptions.length} ${parsedOptions.length > 1 ? 'opções de caminho' : 'caminho'}! A rota ativa está destacada em azul no mapa.`
      });

    } catch (err) {
      console.error('Erro ao traçar rota:', err);
      setFeedbackMsg({ type: 'error', text: err.message || 'Erro ao calcular trajeto.' });
    } finally {
      setCalculatingRoute(false);
    }
  };

  // Auxiliar: resolver cidades conhecidas ou coordenadas diretas
  const resolveCoords = (text) => {
    const clean = text.trim().toLowerCase();
    // Se digitou coordenadas: -23.55, -46.63
    const match = clean.match(/^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/);
    if (match) {
      return { lat: Number(match[1]), lng: Number(match[2]) };
    }
    // Se está no dicionário comum
    for (const [key, val] of Object.entries(COMMON_LOCATIONS)) {
      if (clean.includes(key)) {
        return { lat: val.lat, lng: val.lng };
      }
    }
    return null;
  };

  // Geocodificação via Nominatim
  const geocodeAddress = async (text) => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=1&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { headers: { 'Accept-Language': 'pt-BR' } });
    if (!res.ok) return null;
    const items = await res.json();
    if (items && items.length > 0) {
      return { lat: Number(items[0].lat), lng: Number(items[0].lon) };
    }
    return null;
  };

  // Inverter Origem e Destino
  const handleSwapEndpoints = () => {
    const temp = originInput;
    setOriginInput(destinationInput);
    setDestinationInput(temp);
  };

  // Desenhar rotas, paradas e marcadores no mapa sempre que as opções ou filtros mudarem
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    const altRouteGroup = altRouteLayerRef.current;
    const activeRouteGroup = activeRouteLayerRef.current;
    const endpointGroup = endpointMarkersRef.current;

    if (!map || !markersGroup || !altRouteGroup || !activeRouteGroup || !endpointGroup) return;

    // Limpar camadas anteriores
    markersGroup.clearLayers();
    altRouteGroup.clearLayers();
    activeRouteGroup.clearLayers();
    endpointGroup.clearLayers();

    // 1. Desenhar Rotas no Estilo Waze
    if (wazeRouteOptions.length > 0) {
      // Desenhar primeiro as rotas alternativas (cinza suave por baixo)
      wazeRouteOptions.forEach((option, idx) => {
        if (idx !== selectedRouteIndex && option.coordinates?.length > 0) {
          const altLine = L.polyline(option.coordinates, {
            color: '#94a3b8',
            weight: 6,
            opacity: 0.75,
            lineCap: 'round',
            lineJoin: 'round'
          }).addTo(altRouteGroup);

          altLine.on('click', () => {
            setSelectedRouteIndex(idx);
          });
          altLine.bindTooltip(`Clique para escolher: ${escapeHtml(option.title)} (${escapeHtml(option.distanceKm)} km, ${escapeHtml(option.durationText)})`, { sticky: true });
        }
      });

      // Desenhar a Rota Ativa (Azul Waze vibrante com halo branco por cima)
      const activeOption = wazeRouteOptions[selectedRouteIndex] || wazeRouteOptions[0];
      if (activeOption && activeOption.coordinates?.length > 0) {
        // Halo de contraste (branco/cinza claro mais grosso por trás)
        L.polyline(activeOption.coordinates, {
          color: '#ffffff',
          weight: 11,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(activeRouteGroup);

        // Linha Azul Waze principal
        const activeLine = L.polyline(activeOption.coordinates, {
          color: '#0070f3', // Azul Waze clássico e vibrante
          weight: 7,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(activeRouteGroup);

        activeLine.bindTooltip(`<b>Rota Ativa:</b> ${escapeHtml(activeOption.distanceKm)} km • ${escapeHtml(activeOption.durationText)}`, { sticky: true });

        // Ajustar visualização do mapa para abraçar toda a rota
        map.fitBounds(activeLine.getBounds(), { padding: [50, 50] });

        // Marcadores de Início (A) e Fim (B)
        if (activeOption.originCoords) {
          L.marker([activeOption.originCoords.lat, activeOption.originCoords.lng], {
            icon: createEndpointPin('ORIGIN')
          }).bindPopup(`<b>Ponto de Partida:</b><br/>${escapeHtml(originInput)}`).addTo(endpointGroup);
        }
        if (activeOption.destCoords) {
          L.marker([activeOption.destCoords.lat, activeOption.destCoords.lng], {
            icon: createEndpointPin('DESTINATION')
          }).bindPopup(`<b>Ponto de Chegada:</b><br/>${escapeHtml(destinationInput)}`).addTo(endpointGroup);
        }
      }
    }

    // 2. Desenhar os Pins dos Estabelecimentos Filtrados no Mapa
    visibleStations.forEach((st) => {
      if (!st.lat || !st.lng) return;

      const isTripStop = selectedTripStops.some(s => s.id === st.id);
      const stopSequence = isTripStop ? selectedTripStops.findIndex(s => s.id === st.id) + 1 : null;

      const marker = L.marker([st.lat, st.lng], {
        icon: createLogisticsPin(st.category || 'POSTO', false, stopSequence)
      });

      const meta = CATEGORY_META[st.category || 'POSTO'] || CATEGORY_META.POSTO;
      const latestPrice = st.priceObservations?.[0];
      const distInfo = st.distanceToActiveRouteKm !== null
        ? `<div style="font-size:12px;font-weight:700;color:#0070f3;background:#eff6ff;padding:5px 8px;border-radius:6px;margin:6px 0;">📍 A ${escapeHtml(st.distanceToActiveRouteKm)} km da rota ativa</div>`
        : '';

      const safeGoogleMapsUrl = sanitizeUrl(st.googleMapsUrl);

      const popupContent = document.createElement('div');
      popupContent.style.minWidth = '260px';
      popupContent.style.fontFamily = 'Inter, sans-serif';
      popupContent.innerHTML = `
        <div style="font-size:12px;font-weight:700;color:${meta.color};text-transform:uppercase;margin-bottom:2px;">
          ${meta.emoji} ${escapeHtml(meta.label)}
        </div>
        <div style="font-size:16px;font-weight:800;color:#0f172a;line-height:1.2;margin-bottom:4px;">
          ${escapeHtml(st.name)}
        </div>
        <div style="font-size:13px;color:#475569;margin-bottom:6px;">
          ${escapeHtml(st.highway || 'Rodovia')} ${st.kmPost ? `• Km ${escapeHtml(st.kmPost)}` : ''} ${st.city ? `• ${escapeHtml(st.city)}` : ''}
        </div>
        ${distInfo}
        ${latestPrice ? `<div style="font-size:13px;color:#059669;font-weight:700;margin-bottom:8px;">Diesel S10: R$ ${Number(latestPrice.pricePerLiter).toFixed(3)}/L (${escapeHtml(latestPrice.paymentCondition)})</div>` : ''}

        <div style="display:flex;gap:6px;margin-top:8px;">
          ${safeGoogleMapsUrl ? `<a href="${escapeHtml(safeGoogleMapsUrl)}" target="_blank" rel="noopener noreferrer" style="flex:1;text-align:center;background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;padding:8px 10px;border-radius:8px;font-size:12px;font-weight:700;text-decoration:none;">
            Google Maps
          </a>` : ''}
          <button type="button" class="select-trip-stop-btn" style="flex:1;background:#2563eb;color:#ffffff;border:none;padding:8px 10px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">
            ${isTripStop ? '✓ Na Viagem' : '+ Incluir Parada'}
          </button>
        </div>
      `;

      const btn = popupContent.querySelector('.select-trip-stop-btn');
      if (btn) {
        btn.addEventListener('click', () => {
          handleToggleTripStop(st);
          marker.closePopup();
        });
      }

      marker.bindPopup(popupContent);
      marker.addTo(markersGroup);
    });

  }, [wazeRouteOptions, selectedRouteIndex, visibleStations, selectedTripStops]);

  // Alternar parada na viagem do caminhoneiro
  const handleToggleTripStop = (station) => {
    setSelectedTripStops(prev => {
      const exists = prev.some(s => s.id === station.id);
      if (exists) return prev.filter(s => s.id !== station.id);
      return [...prev, station];
    });
  };

  // Barra de Pesquisa Geral de Lugares no Mapa
  const handleMapSearch = async (e) => {
    e.preventDefault();
    if (!mapSearchText.trim()) return;

    setIsSearchingMap(true);
    setMapSearchResults([]);

    try {
      const q = mapSearchText.trim().toLowerCase();

      // 1. Buscar nos estabelecimentos já cadastrados
      const localMatches = stations.filter(st => {
        const text = [st.name, st.brand, st.highway, st.kmPost, st.city, st.address].filter(Boolean).join(' ').toLowerCase();
        return text.includes(q);
      }).map(st => ({
        id: st.id,
        isStation: true,
        name: st.name,
        subtitle: `${st.highway || ''} ${st.kmPost ? `Km ${st.kmPost}` : ''} • ${st.city || ''}`,
        category: st.category || 'POSTO',
        lat: Number(st.lat),
        lng: Number(st.lng),
        rawStation: st
      }));

      // 2. Buscar online via Nominatim (Cidades, bairros, estabelecimentos)
      const onlineUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=br&limit=5&q=${encodeURIComponent(mapSearchText)}`;
      const res = await fetch(onlineUrl, { headers: { 'Accept-Language': 'pt-BR' } });
      let onlineMatches = [];
      if (res.ok) {
        const items = await res.json();
        onlineMatches = items.map(item => ({
          id: `online-${item.place_id}`,
          isStation: false,
          name: item.name || item.display_name?.split(',')[0],
          subtitle: item.display_name,
          category: 'LOCAL',
          lat: Number(item.lat),
          lng: Number(item.lon)
        }));
      }

      const combined = [...localMatches, ...onlineMatches];
      setMapSearchResults(combined);

      // Se encontrou ao menos 1, centralizar suavemente no primeiro
      if (combined.length > 0 && mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([combined[0].lat, combined[0].lng], 14, { duration: 1.0 });
      }

    } catch (err) {
      console.error('Erro na pesquisa do mapa:', err);
    } finally {
      setIsSearchingMap(false);
    }
  };

  // Selecionar um resultado da pesquisa
  const handleSelectSearchResult = (result) => {
    if (mapInstanceRef.current && result.lat && result.lng) {
      mapInstanceRef.current.flyTo([result.lat, result.lng], 15, { duration: 1.0 });
      if (!result.isStation) {
        handleMapClick(result.lat, result.lng);
      }
    }
    setMapSearchResults([]);
  };

  // Link do Google Maps para o motorista
  const driverGoogleMapsUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('api', '1');
    params.set('origin', originInput);
    params.set('destination', destinationInput);

    if (selectedTripStops.length > 0) {
      const stopsStr = selectedTripStops.map(s => `${s.lat},${s.lng}`).slice(0, 9).join('|');
      params.set('waypoints', stopsStr);
    }
    params.set('travelmode', 'driving');
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [originInput, destinationInput, selectedTripStops]);

  const handleCopyRoute = async () => {
    const stopsList = selectedTripStops.map((s, idx) => `  ${idx + 1}. ${s.name} (${CATEGORY_META[s.category]?.short || 'Parada'})`).join('\n');
    const msg = [
      `🚛 *MC Logistics — Rota e Paradas Homologadas*`,
      `📍 *Partida:* ${originInput}`,
      `🏁 *Destino:* ${destinationInput}`,
      selectedTripStops.length > 0 ? `\n🛑 *Paradas e Postos Homologados:*\n${stopsList}\n` : '',
      `👉 *Clique no link abaixo para abrir a rota no Google Maps e iniciar a viagem:*`,
      driverGoogleMapsUrl
    ].join('\n');

    try {
      await navigator.clipboard.writeText(msg);
      setFeedbackMsg({ type: 'success', text: 'Trajeto copiado.' });
    } catch {
      setFeedbackMsg({ type: 'error', text: 'Não foi possível copiar o trajeto neste navegador.' });
    }
  };

  // Salvar novo posto/oficina
  const handleSaveStation = async (e) => {
    e.preventDefault();
    try {
      const created = await routeApi.createStation({
        ...stationForm,
        lat: Number(stationForm.lat),
        lng: Number(stationForm.lng),
        deviationKm: Number(stationForm.deviationKm || 0),
        initialDieselPrice: stationForm.initialDieselPrice ? Number(stationForm.initialDieselPrice) : undefined
      });
      setFeedbackMsg({ type: 'success', text: `Ponto "${created.name}" salvo com sucesso no mapa e na lista!` });
      setStationForm(prev => ({
        ...prev,
        name: '',
        brand: '',
        kmPost: '',
        initialDieselPrice: '',
        notes: ''
      }));
      if (draftMarkerRef.current && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(draftMarkerRef.current);
        draftMarkerRef.current = null;
      }
      await loadData();
    } catch (err) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Erro ao salvar ponto.' });
    }
  };

  async function handleDeleteStation() {
    const { id, name } = stationToDelete;
    setStationDeleteBusy(true);
    setStationDeleteError('');
    try {
      await routeApi.deleteStation(id);
      setStationToDelete(null);
      setSelectedTripStops(previous => previous.filter(station => station.id !== id));
      setFeedbackMsg({ type: 'success', text: 'Ponto “' + name + '” excluído permanentemente.' });
      await loadData();
    } catch (error) {
      setStationDeleteError(error.message || 'Não foi possível excluir o ponto.');
    } finally {
      setStationDeleteBusy(false);
    }
  }

  // Calculadora operacional
  const handleRunCalculator = async (e) => {
    if (e) e.preventDefault();
    try {
      const res = await routeApi.compareEconomy({
        liters: Number(calcInput.liters),
        priceDiscount: Number(calcInput.priceDiscount),
        deviationKm: Number(calcInput.deviationKm),
        consumptionKmL: Number(calcInput.consumptionKmL),
        currentFuelPrice: Number(calcInput.currentFuelPrice)
      });
      setCalcResult(res);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-8 pb-16 font-sans">
      {/* Título Principal Limpo e Confortável */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700 mb-2">
            <Compass size={14} />
            <span>Navegador de Rotas & Corredores Rodoviários</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
            Mapa de Rotas, Postos & Oficinas
          </h1>
          <p className="text-base text-slate-600 mt-1 max-w-3xl">
            Planeje o trajeto no estilo Waze, escolha a melhor opção de rota, veja apenas os postos e oficinas no caminho e envie o trajeto completo para o celular do caminhoneiro.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyRoute}
          className="btn-primary py-3.5 px-6 text-sm md:text-base font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center gap-2.5 shrink-0"
        >
          <Share2 size={20} />
          <span>Copiar trajeto</span>
        </button>
      </div>

      {stationToDelete && (
        <ConfirmPermanentDelete item={stationToDelete.name} busy={stationDeleteBusy} error={stationDeleteError}
          onCancel={() => setStationToDelete(null)} onConfirm={handleDeleteStation} />
      )}

      {feedbackMsg && (
        <div role={feedbackMsg.type === 'error' ? 'alert' : 'status'} className={`p-4 rounded-xl border flex items-center justify-between text-sm font-semibold ${
          feedbackMsg.type === 'error'
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}>
          <span>{feedbackMsg.text}</span>
          <button onClick={() => setFeedbackMsg(null)} className="p-1 hover:opacity-75">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Documentos vinculados a um modelo de rota existente */}
      <section className="glass-panel space-y-3 p-4 sm:p-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Documentos da rota</h2>
          <p className="text-sm text-slate-700">Vincule notas fiscais e outros documentos a um modelo de rota cadastrado.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-full max-w-sm space-y-1 text-sm font-semibold">
            Rota cadastrada
            <select className="input-field" value={documentRouteId} onChange={event => setDocumentRouteId(event.target.value)} disabled={!routes.length}>
              <option value="">Selecione uma rota</option>
              {routes.map(route => <option key={route.id} value={route.id}>{route.name || route.code}</option>)}
            </select>
          </label>
          <button type="button" className="btn-secondary" disabled={!documentRouteId} onClick={() => setRouteDocumentsOpen(true)}>Ver e anexar documentos</button>
        </div>
        {!loading && !routes.length && <p className="text-sm text-slate-600">Nenhum modelo de rota cadastrado.</p>}
      </section>
      {routeDocumentsOpen && <AttachmentDialog title="Documentos da rota" entityType="ROUTE_TEMPLATE" entityId={documentRouteId} onClose={() => setRouteDocumentsOpen(false)} />}

      {/* SEÇÃO 1: Traçador de Rota Estilo Waze com Opções de Trajeto */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-lg">
            1
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">
              Traçar Rota no Mapa (Partida e Chegada)
            </h2>
            <p className="text-sm text-slate-500">
              Digite as cidades ou endereços para calcular as opções de caminho na rodovia
            </p>
          </div>
        </div>

        <form onSubmit={handleCalculateWazeRoutes} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            {/* Campo Origem */}
            <div className="md:col-span-5">
              <label className="block text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 inline-block" />
                Ponto de Partida (Origem)
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  className="input-field text-base py-3 px-4 font-medium"
                  placeholder="Ex: São Paulo, SP ou Galpão Base"
                  value={originInput}
                  onChange={e => setOriginInput(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setMapClickMode('SET_ORIGIN')}
                  className={`absolute right-2 top-2 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    mapClickMode === 'SET_ORIGIN' ? 'bg-emerald-600 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title="Clicar no mapa para marcar a partida"
                >
                  Marcar no Mapa
                </button>
              </div>
            </div>

            {/* Botão de Inversão ⇄ */}
            <div className="md:col-span-2 flex justify-center pt-2 md:pt-6">
              <button
                type="button"
                onClick={handleSwapEndpoints}
                className="w-11 h-11 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 flex items-center justify-center transition-colors shadow-xs"
                title="Inverter Ponto de Partida e Chegada"
              >
                <ArrowLeftRight size={18} />
              </button>
            </div>

            {/* Campo Destino */}
            <div className="md:col-span-5">
              <label className="block text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-rose-500 inline-block" />
                Ponto de Chegada (Destino)
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  className="input-field text-base py-3 px-4 font-medium"
                  placeholder="Ex: Curitiba, PR ou Cliente Final"
                  value={destinationInput}
                  onChange={e => setDestinationInput(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setMapClickMode('SET_DESTINATION')}
                  className={`absolute right-2 top-2 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    mapClickMode === 'SET_DESTINATION' ? 'bg-rose-600 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title="Clicar no mapa para marcar a chegada"
                >
                  Marcar no Mapa
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2 text-xs md:text-sm text-slate-600">
              <span className="font-semibold text-slate-700">Sugestões rápidas:</span>
              <button
                type="button"
                onClick={() => { setOriginInput('São Paulo, SP'); setDestinationInput('Curitiba, PR'); }}
                className="underline hover:text-blue-600"
              >
                SP ↔ Curitiba
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => { setOriginInput('São Paulo, SP'); setDestinationInput('Belo Horizonte, MG'); }}
                className="underline hover:text-blue-600"
              >
                SP ↔ BH
              </button>
              <span>•</span>
              <button
                type="button"
                onClick={() => { setOriginInput('São Paulo, SP'); setDestinationInput('Rio de Janeiro, RJ'); }}
                className="underline hover:text-blue-600"
              >
                SP ↔ Rio
              </button>
            </div>

            <button
              type="submit"
              disabled={calculatingRoute}
              className="btn-primary py-3 px-8 text-base font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-2"
            >
              {calculatingRoute ? (
                <>
                  <div className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  <span>Calculando Caminho...</span>
                </>
              ) : (
                <>
                  <RouteIcon size={20} />
                  <span>Traçar Rotas no Mapa</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* OPÇÕES DE ROTA ESTILO WAZE (Cards Grandes e Clicáveis) */}
        {wazeRouteOptions.length > 0 && (
          <div className="mt-6 pt-6 border-t border-slate-100 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-blue-600" />
                Escolha a Rota Desejada ({wazeRouteOptions.length} opções encontradas):
              </h3>
              <span className="text-xs font-semibold text-slate-500">
                A rota ativa está pintada em azul no mapa
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {wazeRouteOptions.map((opt, idx) => {
                const isSelected = selectedRouteIndex === idx;
                return (
                  <div
                    key={opt.id}
                    onClick={() => setSelectedRouteIndex(idx)}
                    className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/70 shadow-md ring-2 ring-blue-600/20'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <span className={`text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md ${
                        isSelected ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {opt.title}
                      </span>
                      {isSelected && (
                        <span className="flex items-center gap-1 text-xs font-bold text-blue-700">
                          <Check size={16} /> Rota Ativa
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline gap-2">
                      <span className="text-2xl font-black text-slate-900 font-mono">
                        {opt.distanceKm} km
                      </span>
                      <span className="text-sm font-semibold text-slate-600 flex items-center gap-1">
                        <Clock size={14} className="text-slate-400" />
                        {opt.durationText}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-2 line-clamp-1">
                      Via: <strong>{opt.roadSummary}</strong>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* SEÇÃO 2: Mapa Visual Grande com Barra de Pesquisa de Lugares */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-lg">
              2
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-bold text-slate-900">
                Visualização no Mapa & Pesquisa de Lugares
              </h2>
              <p className="text-sm text-slate-500">
                Identifique postos, mecânicas, ruas ou clique diretamente no mapa para marcar um local
              </p>
            </div>
          </div>

          {/* Seletor de Estilo de Mapa (Google Claro vs Satélite) */}
          <div className="flex items-center gap-1 bg-slate-100 p-1.5 rounded-xl border border-slate-200 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setMapStyle('ROADMAP')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mapStyle === 'ROADMAP' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🗺️ Mapa Claro
            </button>
            <button
              type="button"
              onClick={() => setMapStyle('SATELLITE')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mapStyle === 'SATELLITE' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🛰️ Satélite
            </button>
            <button
              type="button"
              onClick={() => setMapStyle('OSM')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mapStyle === 'OSM' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              OpenStreetMap
            </button>
          </div>
        </div>

        {/* BARRA DE PESQUISA GRANDE PARA IDENTIFICAR LUGARES NO MAPA */}
        <form onSubmit={handleMapSearch} className="relative">
          <div className="flex items-center gap-3 bg-slate-50 p-2 rounded-2xl border-2 border-slate-200 focus-within:border-blue-600 transition-colors">
            <Search size={22} className="text-slate-400 ml-3 shrink-0" />
            <input
              type="text"
              className="w-full bg-transparent text-base md:text-lg font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
              placeholder="Pesquisar cidade, posto, oficina, mecânica, rodovia ou endereço..."
              value={mapSearchText}
              onChange={e => setMapSearchText(e.target.value)}
            />
            {mapSearchText && (
              <button
                type="button"
                onClick={() => { setMapSearchText(''); setMapSearchResults([]); }}
                className="p-1.5 text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            )}
            <button
              type="submit"
              disabled={isSearchingMap}
              className="btn-primary py-2.5 px-6 text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white shrink-0"
            >
              {isSearchingMap ? 'Localizando...' : 'Buscar no Mapa'}
            </button>
          </div>

          {/* Resultados da Pesquisa do Mapa */}
          {mapSearchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 z-[1000] bg-white border border-slate-200 rounded-2xl shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
              {mapSearchResults.map(res => (
                <div
                  key={res.id}
                  onClick={() => handleSelectSearchResult(res)}
                  className="p-3.5 hover:bg-blue-50 cursor-pointer flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xl">
                      {res.isStation ? CATEGORY_META[res.category]?.emoji || '📍' : '🏙️'}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{res.name}</h4>
                      <p className="text-xs text-slate-500 line-clamp-1">{res.subtitle}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-blue-600 shrink-0">
                    Ir até o local →
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* CONTAINER DO MAPA LEAFLET */}
        <div className="relative rounded-2xl overflow-hidden border-2 border-slate-200 shadow-inner" style={{ height: '540px' }}>
          <div ref={mapContainerRef} className="w-full h-full" />

          {/* Selo Flutuante de Instrução Amigável */}
          <div className="absolute bottom-4 left-4 z-[400] bg-white/95 backdrop-blur-sm px-4 py-2.5 rounded-xl border border-slate-300 shadow-md text-xs md:text-sm text-slate-700 flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-blue-600 shrink-0" />
            <span><strong>Dica:</strong> A rota ativa está em azul. Clique nos postos para adicioná-los à viagem.</span>
          </div>
        </div>

        {/* FILTROS DE PROXIMIDADE DA ROTA & CATEGORIAS (Grandes e Espaçados) */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <span className="text-sm font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <Filter size={16} className="text-blue-600" />
              Filtrar Pontos no Mapa & Trajeto
            </span>

            {/* Toggle: Apenas perto da rota */}
            {activeRouteGeometry && (
              <div className="flex items-center gap-3 bg-white px-3.5 py-2 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  id="along-route-check"
                  checked={onlyAlongRouteFilter}
                  onChange={e => setOnlyAlongRouteFilter(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <label htmlFor="along-route-check" className="text-xs md:text-sm font-bold text-slate-800 cursor-pointer">
                  Mostrar apenas lugares próximos desta rota
                </label>
                {onlyAlongRouteFilter && (
                  <select
                    value={routeBufferKm}
                    onChange={e => setRouteBufferKm(Number(e.target.value))}
                    className="ml-2 text-xs font-bold border border-slate-300 rounded-lg px-2 py-1 bg-slate-50"
                  >
                    <option value={5}>Raio de até 5 km</option>
                    <option value={15}>Raio de até 15 km (Padrão)</option>
                    <option value={30}>Raio de até 30 km</option>
                    <option value={50}>Raio de até 50 km</option>
                  </select>
                )}
              </div>
            )}
          </div>

          {/* Botões Grandes de Categorias */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('ALL')}
              className={`px-4 py-2.5 rounded-xl text-sm font-bold border transition-all ${
                selectedCategoryFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              Todos os Estabelecimentos ({stations.length})
            </button>

            {Object.entries(CATEGORY_META).map(([key, meta]) => {
              const count = stations.filter(s => (s.category || 'POSTO') === key).length;
              const isSelected = selectedCategoryFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedCategoryFilter(isSelected ? 'ALL' : key)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold border flex items-center gap-2 transition-all ${
                    isSelected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span>{meta.emoji}</span>
                  <span>{meta.short}</span>
                  <span className="text-xs opacity-75">({count})</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* SEÇÃO 3: Lista de Lugares na Rota Selecionada & Envio para o Caminhoneiro */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-lg">
              3
            </div>
            <div>
              <h2 className="text-lg md:text-xl font-bold text-slate-900">
                Postos, Oficinas & Paradas na Rota ({visibleStations.length})
              </h2>
              <p className="text-sm text-slate-500">
                Selecione os locais onde o motorista deve parar para abastecer ou fazer manutenção
              </p>
            </div>
          </div>

          {selectedTripStops.length > 0 && (
            <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-200 p-2.5 px-4 rounded-xl">
              <span className="text-sm font-bold text-emerald-800">
                {selectedTripStops.length} {selectedTripStops.length === 1 ? 'parada selecionada' : 'paradas selecionadas'}
              </span>
              <button
                type="button"
                onClick={handleCopyRoute}
                className="btn-primary py-2 px-4 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Copiar trajeto
              </button>
            </div>
          )}
        </div>

        {/* Tabela Limpa e Espaçada de Estabelecimentos */}
        <div className="overflow-x-auto">
          <table data-record-table role="table" className="w-full text-left border-collapse">
            <thead role="rowgroup">
              <tr role="row" className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider">
                <th scope="col" role="columnheader" className="py-4 px-4">Estabelecimento / Tipo</th>
                <th scope="col" role="columnheader" className="py-4 px-4">Localização / Rodovia</th>
                <th scope="col" role="columnheader" data-numeric="true" className="py-4 px-4">Distância da Rota</th>
                <th scope="col" role="columnheader" className="py-4 px-4">Diesel S10 / Contato</th>
                <th scope="col" role="columnheader" className="py-4 px-4 text-right">Ação para o Caminhoneiro</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-slate-100 text-sm md:text-base">
              {visibleStations.length === 0 ? (
                <tr role="row">
                  <td role="cell" data-table-wide colSpan={5} className="py-12 text-center text-slate-500 text-base">
                    Nenhum posto ou oficina encontrado para os filtros atuais na rota. Tente aumentar o raio de distância ou escolher outra categoria.
                  </td>
                </tr>
              ) : (
                visibleStations.map(st => {
                  const meta = CATEGORY_META[st.category || 'POSTO'] || CATEGORY_META.POSTO;
                  const isSelectedForTrip = selectedTripStops.some(s => s.id === st.id);
                  const stopNumber = isSelectedForTrip ? selectedTripStops.findIndex(s => s.id === st.id) + 1 : null;
                  const latestPrice = st.priceObservations?.[0];
                  const safeGoogleMapsUrl = sanitizeUrl(st.googleMapsUrl);

                  return (
                    <tr role="row" key={st.id} className="hover:bg-slate-50/80 transition-colors">
                      <td role="cell" data-column={"Estabelecimento / Tipo"} data-table-wide className="py-4 px-4">
                        <div className="flex items-start gap-3">
                          <span
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 border"
                            style={{ backgroundColor: meta.bg, borderColor: `${meta.color}33` }}
                          >
                            {meta.emoji}
                          </span>
                          <div>
                            <div className="font-extrabold text-slate-900 text-base">{st.name}</div>
                            <div className="text-xs text-slate-500 font-semibold" style={{ color: meta.color }}>
                              {meta.label} {st.brand ? `• ${st.brand}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td role="cell" data-column={"Localização / Rodovia"} data-table-wide className="py-4 px-4">
                        <div className="font-bold text-slate-800 text-sm">
                          {st.highway || 'Rodovia'} {st.kmPost ? `• Km ${st.kmPost}` : ''}
                        </div>
                        <div className="text-xs text-slate-500">
                          {st.city ? `${st.city}${st.state ? ` - ${st.state}` : ''}` : st.accessInfo}
                        </div>
                      </td>

                      <td role="cell" data-column={"Distância da Rota"} data-numeric="true" className="py-4 px-4">
                        {st.distanceToActiveRouteKm !== null ? (
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            st.distanceToActiveRouteKm <= 1
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            📍 {st.distanceToActiveRouteKm} km da rota
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">Rota não calculada</span>
                        )}
                      </td>

                      <td role="cell" data-column={"Diesel S10 / Contato"} className="py-4 px-4">
                        {latestPrice ? (
                          <div>
                            <span className="font-mono font-bold text-emerald-700 text-base">
                              R$ {Number(latestPrice.pricePerLiter).toFixed(3)}/L
                            </span>
                            <div className="text-xs text-slate-500">{latestPrice.paymentCondition}</div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">{st.phone || 'Sem cotação'}</span>
                        )}
                      </td>

                      <td role="cell" data-column={"Ação para o Caminhoneiro"} data-table-wide className="py-4 px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleTripStop(st)}
                            className={`py-2 px-3.5 rounded-xl font-bold text-xs md:text-sm border transition-all ${
                              isSelectedForTrip
                                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-blue-500'
                            }`}
                          >
                            {isSelectedForTrip ? `✓ Parada #${stopNumber}` : '+ Parar Aqui'}
                          </button>

                          {safeGoogleMapsUrl && (
                            <a
                              href={safeGoogleMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-secondary py-2 px-3 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border-blue-200"
                              title="Abrir no Google Maps"
                            >
                              <ExternalLink size={14} />
                              Google Maps
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => { setStationDeleteError(''); setStationToDelete(st); }}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                            title="Excluir ponto"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SEÇÃO 4: Formulário Simples para Cadastrar Novo Estabelecimento */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-lg">
            4
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-slate-900">
              Cadastrar Novo Posto ou Oficina no Mapa
            </h2>
            <p className="text-sm text-slate-500">
              Clique no mapa para marcar o local exato ou preencha as informações abaixo
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveStation} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">
                Tipo de Estabelecimento *
              </label>
              <select
                className="input-field text-base py-2.5 font-semibold"
                value={stationForm.category}
                onChange={e => setStationForm({ ...stationForm, category: e.target.value })}
              >
                {Object.entries(CATEGORY_META).map(([key, meta]) => (
                  <option key={key} value={key}>{meta.emoji} {meta.label}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-sm font-bold text-slate-800 mb-1">
                Nome do Posto / Mecânica / Estabelecimento *
              </label>
              <input
                type="text"
                required
                className="input-field text-base py-2.5"
                placeholder="Ex: Posto Graal Petropen ou Mecânica Scania"
                value={stationForm.name}
                onChange={e => setStationForm({ ...stationForm, name: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Rodovia / Estrada</label>
              <input
                type="text"
                className="input-field text-base py-2.5"
                placeholder="Ex: BR-116 ou SP-330"
                value={stationForm.highway}
                onChange={e => setStationForm({ ...stationForm, highway: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Km / Número</label>
              <input
                type="text"
                className="input-field text-base py-2.5 font-mono"
                placeholder="Ex: 460"
                value={stationForm.kmPost}
                onChange={e => setStationForm({ ...stationForm, kmPost: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Cidade / Estado</label>
              <input
                type="text"
                className="input-field text-base py-2.5"
                placeholder="Ex: Registro, SP"
                value={stationForm.city}
                onChange={e => setStationForm({ ...stationForm, city: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Preço Diesel S10 (Opcional)</label>
              <input
                type="number"
                step="0.001"
                className="input-field text-base py-2.5 font-mono"
                placeholder="Ex: 5.890"
                value={stationForm.initialDieselPrice}
                onChange={e => setStationForm({ ...stationForm, initialDieselPrice: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Latitude</label>
              <input
                type="number"
                step="0.000001"
                required
                className="input-field text-sm font-mono"
                value={stationForm.lat}
                onChange={e => setStationForm({ ...stationForm, lat: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Longitude</label>
              <input
                type="number"
                step="0.000001"
                required
                className="input-field text-sm font-mono"
                value={stationForm.lng}
                onChange={e => setStationForm({ ...stationForm, lng: e.target.value })}
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="btn-primary py-3 px-8 text-base font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
            >
              <Plus size={18} />
              Salvar Estabelecimento no Mapa
            </button>
          </div>
        </form>
      </div>

      {/* SEÇÃO 5: Calculadora Operacional de Economia de Combustível */}
      <div className="bg-white p-6 md:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
              <Calculator size={22} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Calculadora de Desvio para Abastecer</h3>
              <p className="text-sm text-slate-500">Descubra se o desconto do diesel compensa os quilômetros a mais de desvio da rota</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleRunCalculator} className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-2">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Litros a Abastecer</label>
            <input
              type="number"
              className="input-field text-sm font-mono"
              value={calcInput.liters}
              onChange={e => setCalcInput({ ...calcInput, liters: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Desconto por Litro (R$)</label>
            <input
              type="number"
              step="0.01"
              className="input-field text-sm font-mono"
              value={calcInput.priceDiscount}
              onChange={e => setCalcInput({ ...calcInput, priceDiscount: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Desvio Total (km)</label>
            <input
              type="number"
              step="0.5"
              className="input-field text-sm font-mono"
              value={calcInput.deviationKm}
              onChange={e => setCalcInput({ ...calcInput, deviationKm: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Consumo (km/L)</label>
            <input
              type="number"
              step="0.1"
              className="input-field text-sm font-mono"
              value={calcInput.consumptionKmL}
              onChange={e => setCalcInput({ ...calcInput, consumptionKmL: e.target.value })}
            />
          </div>
          <div className="flex items-end">
            <button type="submit" className="w-full btn-primary py-2.5 text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white">
              Calcular
            </button>
          </div>
        </form>

        {calcResult && (
          <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-xs text-slate-500 font-bold uppercase">Economia no Combustível:</span>
              <p className="text-base font-black text-slate-900 font-mono">R$ {calcResult.grossSavings.toFixed(2)}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500 font-bold uppercase">Custo do Desvio (Km rodado):</span>
              <p className="text-base font-black text-rose-600 font-mono">R$ {calcResult.deviationCost.toFixed(2)}</p>
            </div>
            <div>
              <span className="text-xs text-slate-500 font-bold uppercase">Resultado Líquido:</span>
              <p className={`text-lg font-black font-mono ${calcResult.isAdvantageous ? 'text-emerald-700' : 'text-rose-600'}`}>
                R$ {calcResult.netEconomy.toFixed(2)} — {calcResult.isAdvantageous ? 'COMPENSA DESVIAR' : 'NÃO COMPENSA'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
