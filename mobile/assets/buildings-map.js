export const mapHtmlString = `<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <link href="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.css" rel="stylesheet" />
    <script src="https://api.mapbox.com/mapbox-gl-js/v3.0.1/mapbox-gl.js"></script>
    <style>
        * { box-sizing: border-box; }
        html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            background-color: #f3f4f6;
            overflow: hidden;
            -webkit-user-select: none;
            user-select: none;
        }
        #map {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            width: 100%;
            height: 100%;
        }
        
        .custom-dept-marker { background: transparent; border: none; }
        .user-marker-container {
            position: relative;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: transform 0.4s ease-out;
            pointer-events: none;
        }
        .user-marker-pulse {
            position: absolute;
            width: 28px;
            height: 28px;
            border-radius: 50%;
            background-color: rgba(66, 133, 244, 0.35);
            animation: userPulse 2s infinite ease-out;
        }
        .user-marker-dot {
            position: absolute;
            width: 14px;
            height: 14px;
            border-radius: 50%;
            background-color: #1A73E8;
            border: 2.5px solid #ffffff;
            box-shadow: 0 2px 6px rgba(0,0,0,0.35);
            z-index: 2;
        }
        .user-marker-heading {
            position: absolute;
            top: -6px;
            width: 0;
            height: 0;
            border-left: 5px solid transparent;
            border-right: 5px solid transparent;
            border-bottom: 8px solid #1A73E8;
            z-index: 1;
            transition: transform 0.2s ease-out;
        }
        .user-marker-label {
            position: absolute;
            bottom: calc(100% + 4px);
            left: 50%;
            transform: translateX(-50%);
            background: #1A73E8;
            color: #ffffff;
            font-size: 10px;
            font-weight: 700;
            padding: 2px 7px;
            border-radius: 12px;
            white-space: nowrap;
            box-shadow: 0 2px 6px rgba(0,0,0,0.35);
            pointer-events: none;
            letter-spacing: 0.3px;
            z-index: 10;
            line-height: 14px;
        }
        .user-marker-label::after {
            content: '';
            position: absolute;
            top: 100%;
            left: 50%;
            transform: translateX(-50%);
            border-width: 4px;
            border-style: solid;
            border-color: #1A73E8 transparent transparent transparent;
        }
        @keyframes userPulse {
            0% { transform: scale(0.6); opacity: 0.9; }
            70% { transform: scale(1.6); opacity: 0; }
            100% { transform: scale(1.6); opacity: 0; }
        }

        @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: .5; transform: scale(1.1); }
        }

        .maintenance-icon {
            background-color: #f97316; width: 32px; height: 32px; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            border: 2px solid white; box-shadow: 0 0 15px rgba(249, 115, 22, 0.8);
            animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
        }

        .building-label {
            background: rgba(255, 255, 255, 0.92);
            border: 1px solid rgba(0, 0, 0, 0.08);
            color: #111827;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-weight: 700;
            font-size: 11px;
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.12);
            padding: 3px 8px;
            border-radius: 6px;
            margin-bottom: 4px;
            text-align: center;
            white-space: nowrap;
        }

        .maintenance-label {
            color: #f97316;
        }

        .mapboxgl-ctrl-top-right {
            top: 75px !important;
            right: 12px !important;
        }

        .map-turn-badge {
            background: #B21830;
            color: #FFFFFF;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-weight: 800;
            font-size: 11px;
            letter-spacing: 0.5px;
            padding: 5px 10px;
            border-radius: 16px;
            border: 2px solid #FFFFFF;
            box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
            display: flex;
            align-items: center;
            gap: 4px;
            white-space: nowrap;
            pointer-events: none;
            animation: turnPulse 1.2s ease-in-out infinite alternate;
        }

        .map-turn-badge-arrived {
            background: #16A34A;
        }

        @keyframes turnPulse {
            0% { transform: scale(1); }
            100% { transform: scale(1.08); }
        }
    </style>
</head>
<body>
    <div id="map"></div>

    <script>
        const DEFAULT_MAPBOX_TOKEN = "__MAPBOX_TOKEN__";
        let ARQUEST_API_BASE = "__ARQUEST_API_BASE__";
        let ARQUEST_AUTH_TOKEN = "__ARQUEST_AUTH_TOKEN__";
        const WMSU_CENTER = [122.0605, 6.9122]; // Lng, Lat
        // Strict WMSU camera panning bounds (SW, NE) matching admin web bounds
        const WMSU_BOUNDS = [
            [122.0545, 6.9075], // SW [lng, lat]
            [122.0675, 6.9175], // NE [lng, lat]
        ];

        // Default campus perimeter fallback (used until API responds)
        const DEFAULT_WMSU_PERIMETER = [
            [122.0570, 6.9092],
            [122.0570, 6.9162],
            [122.0655, 6.9162],
            [122.0655, 6.9092],
            [122.0570, 6.9092]
        ];

        // Mutable perimeter coords (updated from API or RN Bridge)
        let WMSU_CAMPUS_PERIMETER = DEFAULT_WMSU_PERIMETER.map(c => [...c]);

        // Helper to update Mapbox mask & stroke layers with given perimeter config
        function applyPerimeterToMap(perimeterData) {
            if (!perimeterData || !Array.isArray(perimeterData.coordinates) || perimeterData.coordinates.length < 4) return;
            WMSU_CAMPUS_PERIMETER = perimeterData.coordinates;

            // Update mask source
            if (map && map.getSource('wmsu-mask')) {
                map.getSource('wmsu-mask').setData({
                    type: 'FeatureCollection',
                    features: [{
                        type: 'Feature',
                        properties: {},
                        geometry: {
                            type: 'Polygon',
                            coordinates: [
                                [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]],
                                WMSU_CAMPUS_PERIMETER
                            ]
                        }
                    }]
                });
            }

            // Update boundary stroke source
            if (map && map.getSource('wmsu-boundary')) {
                map.getSource('wmsu-boundary').setData({
                    type: 'FeatureCollection',
                    features: [{
                        type: 'Feature',
                        properties: {},
                        geometry: {
                            type: 'LineString',
                            coordinates: WMSU_CAMPUS_PERIMETER
                        }
                    }]
                });
            }

            // Update fill and stroke styles dynamically if provided
            if (map && map.getLayer('wmsu-mask-fill') && perimeterData.fill_opacity != null) {
                map.setPaintProperty('wmsu-mask-fill', 'fill-opacity', perimeterData.fill_opacity);
            }
            if (map && map.getLayer('wmsu-mask-fill') && perimeterData.fill_color) {
                map.setPaintProperty('wmsu-mask-fill', 'fill-color', perimeterData.fill_color);
            }
            if (map && map.getLayer('wmsu-boundary-line') && perimeterData.stroke_color) {
                map.setPaintProperty('wmsu-boundary-line', 'line-color', perimeterData.stroke_color);
            }
            if (map && map.getLayer('wmsu-boundary-line') && perimeterData.stroke_width != null) {
                map.setPaintProperty('wmsu-boundary-line', 'line-width', perimeterData.stroke_width);
            }
        }

        // Fetch the campus perimeter from backend and update Mapbox sources
        async function fetchAndApplyPerimeter() {
            try {
                let baseUrl = (typeof ARQUEST_API_BASE === 'string' && ARQUEST_API_BASE && ARQUEST_API_BASE !== '__ARQUEST_API_BASE__')
                    ? (ARQUEST_API_BASE.endsWith('/') ? ARQUEST_API_BASE.slice(0, -1) : ARQUEST_API_BASE)
                    : '';
                if (!baseUrl) {
                    return;
                }
                const fetchHeaders = { 'Content-Type': 'application/json' };
                if (typeof ARQUEST_AUTH_TOKEN === 'string' && ARQUEST_AUTH_TOKEN && ARQUEST_AUTH_TOKEN !== '__ARQUEST_AUTH_TOKEN__') {
                    fetchHeaders['Authorization'] = 'Bearer ' + ARQUEST_AUTH_TOKEN;
                }
                const resp = await fetch(baseUrl + '/api/navigation/perimeter/', { headers: fetchHeaders });
                if (!resp.ok) return;
                const json = await resp.json();
                const perimeterData = (json && json.data) ? json.data : json;
                applyPerimeterToMap(perimeterData);
            } catch (e) {
                console.log('[ARQuest] Perimeter fetch notice:', e.message);
            }
        }


        let map = null;
        let markers = [];
        let userMarkerObj = null;
        let mapInitialized = false;
        let hasInitialCentered = false;
        
        let targetBuildingId = null;
        let sourceBuildingId = null;
        let activeFullRouteCoords = null;
        let activeTargetId = null;
        let shouldRefitRoute = false;

        // Bridge logging helper
        function sendBridgeLog(level, message) {
            if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                    type: "log",
                    payload: { level: level, message: message },
                    correlationId: "log_" + Date.now(),
                    source: "WEBVIEW"
                }));
            }
        }

        window.onerror = function(msg, url, line, col, error) {
            sendBridgeLog("error", msg + " (" + url + ":" + line + ":" + col + ")");
        };

        function sliceRouteFromUser(coords, userCoords) {
            if (!coords || coords.length < 2) return coords;
            var px = userCoords[0], py = userCoords[1];
            var bestDist2 = Infinity;
            var bestIdx = 0;
            var bestQ = coords[0];
            var bestT = 0;

            for (var i = 0; i < coords.length - 1; i++) {
                var ax = coords[i][0], ay = coords[i][1];
                var bx = coords[i + 1][0], by = coords[i + 1][1];
                var dx = bx - ax, dy = by - ay;
                var ab2 = dx * dx + dy * dy;
                var t = 0;
                if (ab2 > 0) {
                    t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / ab2));
                }
                var qx = ax + t * dx, qy = ay + t * dy;
                var dist2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
                if (dist2 < bestDist2) {
                    bestDist2 = dist2;
                    bestIdx = i;
                    bestQ = [qx, qy];
                    bestT = t;
                }
            }

            var approxDistMeters = Math.sqrt(bestDist2) * 111000;
            if (approxDistMeters > 45) {
                return null;
            }

            var remaining = [userCoords];
            if (bestT < 0.95) {
                remaining.push(bestQ);
            }
            for (var j = bestIdx + 1; j < coords.length; j++) {
                remaining.push(coords[j]);
            }
            return remaining;
        }

        function sendBridgeEvent(type, payload) {
            if (window.ARBridge && window.ARBridge.sendMessage) {
                window.ARBridge.sendMessage(type, payload);
            } else if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                    type: type,
                    payload: payload,
                    correlationId: "bridge_" + Date.now(),
                    source: "WEBVIEW"
                }));
            }
        }

        function calculateBearing(lng1, lat1, lng2, lat2) {
            var dLng = (lng2 - lng1) * Math.PI / 180;
            var lat1Rad = lat1 * Math.PI / 180;
            var lat2Rad = lat2 * Math.PI / 180;
            var y = Math.sin(dLng) * Math.cos(lat2Rad);
            var x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLng);
            return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        }

        var activeTurnMarker = null;

        function showMapTurnMarker(lng, lat, turnType, label) {
            if (activeTurnMarker) {
                activeTurnMarker.remove();
                activeTurnMarker = null;
            }
            if (!map) return;
            var el = document.createElement('div');
            el.className = 'map-turn-badge' + (turnType === 'ARRIVED' ? ' map-turn-badge-arrived' : '');
            var icon = turnType === 'LEFT' ? '⬅️' : (turnType === 'RIGHT' ? '➡️' : '🎯');
            el.innerHTML = '<span>' + icon + '</span> <span>' + label + '</span>';
            activeTurnMarker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
                .setLngLat([lng, lat])
                .addTo(map);
        }

        function clearMapTurnMarker() {
            if (activeTurnMarker) {
                activeTurnMarker.remove();
                activeTurnMarker = null;
            }
        }

        var lastTurnKey = "";
        function checkTurnInstruction(sliced) {
            if (!sliced || sliced.length < 2) return;
            var uLng = sliced[0][0], uLat = sliced[0][1];
            var nextLng = sliced[1][0], nextLat = sliced[1][1];

            var dx = (nextLng - uLng) * 111000 * Math.cos(uLat * Math.PI / 180);
            var dy = (nextLat - uLat) * 111000;
            var distMeters = Math.sqrt(dx * dx + dy * dy);

            // Arrived at destination
            if (sliced.length === 2 && distMeters <= 14) {
                if (lastTurnKey !== "ARRIVED") {
                    lastTurnKey = "ARRIVED";
                    showMapTurnMarker(nextLng, nextLat, "ARRIVED", "Arrived!");
                    sendBridgeEvent("turn_instruction", {
                        turn: "ARRIVED",
                        distance: 0,
                        instruction: "You have arrived at your destination!"
                    });
                }
                return;
            }

            // Upcoming turn (when 3 or more points exist)
            if (sliced.length >= 3 && distMeters <= 18) {
                var afterLng = sliced[2][0], afterLat = sliced[2][1];
                var b1 = calculateBearing(uLng, uLat, nextLng, nextLat);
                var b2 = calculateBearing(nextLng, nextLat, afterLng, afterLat);
                var delta = (b2 - b1 + 540) % 360 - 180;

                var turnType = "STRAIGHT";
                var instruction = "Continue straight ahead";
                if (delta < -25) {
                    turnType = "LEFT";
                    instruction = "Turn left ahead";
                } else if (delta > 25) {
                    turnType = "RIGHT";
                    instruction = "Turn right ahead";
                }

                var turnKey = turnType + "_" + Math.round(nextLng * 10000) + "_" + Math.round(nextLat * 10000);
                if (turnType !== "STRAIGHT" && lastTurnKey !== turnKey) {
                    lastTurnKey = turnKey;
                    showMapTurnMarker(nextLng, nextLat, turnType, turnType === "LEFT" ? "Turn Left" : "Turn Right");
                    sendBridgeEvent("turn_instruction", {
                        turn: turnType,
                        distance: Math.max(5, Math.round(distMeters)),
                        instruction: instruction
                    });
                } else if (turnType === "STRAIGHT" && lastTurnKey !== "") {
                    lastTurnKey = "";
                    clearMapTurnMarker();
                }
            }
        }

        function initializeMap(token) {
            if (map) return;
            const activeToken = token || DEFAULT_MAPBOX_TOKEN;
            mapboxgl.accessToken = activeToken;

            // Try satellite first, fallback to streets if token doesn't have access
            const tryStyle = (styleUrl, isFallback) => {
                try {
                    map = new mapboxgl.Map({
                        container: 'map',
                        style: styleUrl,
                        center: WMSU_CENTER,
                        zoom: 16.5,
                        minZoom: 15.2,
                        maxZoom: 19.5,
                        maxBounds: WMSU_BOUNDS,
                        pitch: 45,
                        bearing: -15,
                        attributionControl: false
                    });

                    map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
                    map.addControl(new mapboxgl.NavigationControl({ showCompass: true, showZoom: true }), 'top-right');

                    map.on('error', (e) => {
                        if (!isFallback && e.error && (e.error.message.includes('403') || e.error.message.includes('401') || e.error.message.includes('Failed to fetch'))) {
                            sendBridgeLog("warn", "Style load failed, falling back to streets: " + e.error.message);
                            map.remove();
                            map = null;
                            tryStyle('mapbox://styles/mapbox/streets-v12', true);
                        } else {
                            sendBridgeLog("error", "Mapbox internal error: " + (e.error ? e.error.message : JSON.stringify(e)));
                        }
                    });

                    map.on('load', () => {
                        mapInitialized = true;
                        sendBridgeLog("info", "Mapbox map loaded successfully");
                    
                    // Add 3D building extrusions
                    try {
                        const layers = map.getStyle().layers;
                        const labelLayerId = layers && layers.find(
                            (layer) => layer.type === 'symbol' && layer.layout && layer.layout['text-field']
                        )?.id;

                        if (map.getSource('composite')) {
                            map.addLayer(
                                {
                                    'id': '3d-buildings',
                                    'source': 'composite',
                                    'source-layer': 'building',
                                    'filter': ['==', 'extrude', 'true'],
                                    'type': 'fill-extrusion',
                                    'minzoom': 15,
                                    'paint': {
                                        'fill-extrusion-color': '#d1d5db',
                                        'fill-extrusion-height': [
                                            'interpolate',
                                            ['linear'],
                                            ['zoom'],
                                            15,
                                            0,
                                            15.05,
                                            ['get', 'height']
                                        ],
                                        'fill-extrusion-base': [
                                            'interpolate',
                                            ['linear'],
                                            ['zoom'],
                                            15,
                                            0,
                                            15.05,
                                            ['get', 'min_height']
                                        ],
                                        'fill-extrusion-opacity': 0.65
                                    }
                                },
                                labelLayerId
                            );
                        }
                    } catch (e) {
                        console.log('3D buildings layer notice:', e);
                    }

                    // Gray out / mask all areas outside WMSU campus boundaries
                    if (!map.getSource('wmsu-mask')) {
                        map.addSource('wmsu-mask', {
                            type: 'geojson',
                            data: {
                                type: 'FeatureCollection',
                                features: [{
                                    type: 'Feature',
                                    properties: {},
                                    geometry: {
                                        type: 'Polygon',
                                        coordinates: [
                                            // Outer globe ring
                                            [
                                                [-180, -90],
                                                [180, -90],
                                                [180, 90],
                                                [-180, 90],
                                                [-180, -90]
                                            ],
                                            // Inner WMSU campus hole
                                            WMSU_CAMPUS_PERIMETER
                                        ]
                                    }
                                }]
                            }
                        });
                    }

                    if (!map.getLayer('wmsu-mask-fill')) {
                        map.addLayer({
                            id: 'wmsu-mask-fill',
                            type: 'fill',
                            source: 'wmsu-mask',
                            paint: {
                                'fill-color': '#111827',
                                'fill-opacity': 0.60
                            }
                        });
                    }

                    // Institutional red boundary line around WMSU perimeter
                    if (!map.getSource('wmsu-boundary')) {
                        map.addSource('wmsu-boundary', {
                            type: 'geojson',
                            data: {
                                type: 'FeatureCollection',
                                features: [{
                                    type: 'Feature',
                                    properties: {},
                                    geometry: {
                                        type: 'LineString',
                                        coordinates: WMSU_CAMPUS_PERIMETER
                                    }
                                }]
                            }
                        });
                    }

                    if (!map.getLayer('wmsu-boundary-line')) {
                        map.addLayer({
                            id: 'wmsu-boundary-line',
                            type: 'line',
                            source: 'wmsu-boundary',
                            paint: {
                                'line-color': '#B21830',
                                'line-width': 2.5,
                                'line-dasharray': [3, 2]
                            }
                        });
                    }

                    // Sync perimeter from admin server (updates mask & stroke)
                    fetchAndApplyPerimeter();

                    // Add route sources and layers

                    if (!map.getSource('route')) {
                        map.addSource('route', {
                            type: 'geojson',
                            data: { type: 'FeatureCollection', features: [] }
                        });
                    }

                    if (!map.getLayer('route-line-casing')) {
                        map.addLayer({
                            id: 'route-line-casing',
                            type: 'line',
                            source: 'route',
                            layout: {
                                'line-join': 'round',
                                'line-cap': 'round'
                            },
                            paint: {
                                'line-color': '#FFFFFF',
                                'line-width': 8,
                            }
                        });
                    }

                    if (!map.getLayer('route-line')) {
                        map.addLayer({
                            id: 'route-line',
                            type: 'line',
                            source: 'route',
                            layout: {
                                'line-join': 'round',
                                'line-cap': 'round'
                            },
                            paint: {
                                'line-color': '#B21830',
                                'line-width': 5,
                            }
                        });
                    }

                    // Notify React Native that map is ready to receive data
                    if (window.ReactNativeWebView) {
                        window.ReactNativeWebView.postMessage(JSON.stringify({
                            type: "map_ready",
                            payload: {},
                            correlationId: "map_load_" + Date.now(),
                            source: "WEBVIEW"
                        }));
                    }

                    if (window.lastMapData) {
                        processUpdateMap(window.lastMapData);
                    }
                });
            } catch (err) {
                sendBridgeLog("error", "Failed to construct mapboxgl.Map: " + err.message);
            }
        };

        // Start with satellite, will auto-fallback to streets if token lacks access
        tryStyle('mapbox://styles/mapbox/satellite-v9', false);
    }

        function processUpdateMap(data) {
            if (!mapInitialized || !map) return;
            
            const buildings = data.buildings || [];
            const unlockedIds = data.unlockedIds || [];
            const missionBuildingIds = (data.missionBuildingIds || []).map(id => id ? id.toString() : "");
            const userLocation = data.userLocation || null;
            
            // Clear existing markers
            markers.forEach(m => m.remove());
            markers = [];

            let boundsCoords = [];

            if (userLocation) {
                const uLat = (userLocation.latitude !== undefined && userLocation.latitude !== null)
                    ? parseFloat(userLocation.latitude)
                    : (userLocation.coords && parseFloat(userLocation.coords.latitude));
                const uLng = (userLocation.longitude !== undefined && userLocation.longitude !== null)
                    ? parseFloat(userLocation.longitude)
                    : (userLocation.coords && parseFloat(userLocation.coords.longitude));

                if (!isNaN(uLat) && !isNaN(uLng)) {
                    const userCoords = [uLng, uLat];
                    
                    if (!userMarkerObj) {
                        const el = document.createElement('div');
                        el.className = 'user-marker-container';
                        el.innerHTML = '<div class="user-marker-label">You&#39;re here</div><div class="user-marker-pulse"></div><div class="user-marker-dot"></div><div class="user-marker-heading" style="display:none;"></div>';
                        
                        userMarkerObj = new mapboxgl.Marker({ element: el, anchor: 'center' })
                            .setLngLat(userCoords)
                            .addTo(map);
                    } else {
                        userMarkerObj.setLngLat(userCoords);
                    }

                    const heading = userLocation.coords ? userLocation.coords.heading : userLocation.heading;
                    if (heading !== undefined && heading !== null && heading >= 0) {
                        const headingEl = userMarkerObj.getElement().querySelector('.user-marker-heading');
                        if (headingEl) {
                            headingEl.style.display = 'block';
                            headingEl.style.transformOrigin = 'center 16px';
                            headingEl.style.transform = 'rotate(' + heading + 'deg)';
                        }
                    }

                    if (uLng >= WMSU_BOUNDS[0][0] && uLng <= WMSU_BOUNDS[1][0] &&
                        uLat >= WMSU_BOUNDS[0][1] && uLat <= WMSU_BOUNDS[1][1]) {
                        boundsCoords.push(userCoords);
                    }
                }
            }

            buildings.forEach(b => {
                const isUnlocked = unlockedIds.includes(b.id);
                const hasMission = missionBuildingIds.includes(b.id.toString());
                const lng = parseFloat(b.longitude);
                const lat = parseFloat(b.latitude);
                if (isNaN(lng) || isNaN(lat)) return;
                
                const coords = [lng, lat];
                if (isUnlocked) {
                    boundsCoords.push(coords);
                }

                const iconColor = isUnlocked ? "#B21830" : "#6B7280";

                const el = document.createElement('div');
                el.style.display = 'flex';
                el.style.flexDirection = 'column';
                el.style.alignItems = 'center';
                el.style.cursor = 'pointer';

                let labelClassName = "building-label";
                if (b.status === 'MAINTENANCE') {
                    labelClassName += " maintenance-label";
                }
                
                const labelStr = \`<div class="\${labelClassName}">\${b.name}</div>\`;
                
                let missionBadgeHtml = hasMission ? \`
                    <div style="position: absolute; top: -14px; right: -12px; background: #B21830; border: 1.5px solid #EBBC26; border-radius: 50%; width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; font-size: 10px; box-shadow: 0 2px 5px rgba(0,0,0,0.4); z-index: 5;">
                        🎯
                    </div>\` : '';

                let iconHtml = '';
                if (b.status === 'MAINTENANCE') {
                    iconHtml = \`
                    <div style="position: relative; display: flex; align-items: center; justify-content: center;">
                        <div class="maintenance-icon">
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>
                        </div>
                        \${missionBadgeHtml}
                    </div>\`;
                } else {
                    iconHtml = \`
                    <div style="position: relative; display: flex; align-items: center; justify-content: center;">
                        <div style="width: 16px; height: 16px; background-color: \${iconColor}; border-radius: 50%; border: 2.5px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.35);"></div>
                        \${missionBadgeHtml}
                    </div>\`;
                }

                el.innerHTML = labelStr + iconHtml;

                const marker = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
                    .setLngLat(coords)
                    .addTo(map);

                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (window.ARBridge && window.ARBridge.sendMessage) {
                        window.ARBridge.sendMessage("building_click", {
                            buildingId: b.id,
                            isUnlocked: isUnlocked,
                            name: b.name,
                        });
                    } else if (window.ReactNativeWebView) {
                        window.ReactNativeWebView.postMessage(
                            JSON.stringify({
                                type: "building_click",
                                payload: {
                                    buildingId: b.id,
                                    isUnlocked: isUnlocked,
                                    name: b.name,
                                },
                                correlationId: "map_marker_" + Date.now(),
                                source: "WEBVIEW"
                            })
                        );
                    }
                });

                markers.push(marker);
            });

            // Routing
            let sourceLat = null;
            let sourceLng = null;

            if (sourceBuildingId) {
                const sourceBuilding = buildings.find(b => b.id == sourceBuildingId);
                if (sourceBuilding) {
                    sourceLat = parseFloat(sourceBuilding.latitude);
                    sourceLng = parseFloat(sourceBuilding.longitude);
                }
            } else if (userLocation) {
                sourceLat = (userLocation.latitude !== undefined && userLocation.latitude !== null)
                    ? parseFloat(userLocation.latitude)
                    : (userLocation.coords && parseFloat(userLocation.coords.latitude));
                sourceLng = (userLocation.longitude !== undefined && userLocation.longitude !== null)
                    ? parseFloat(userLocation.longitude)
                    : (userLocation.coords && parseFloat(userLocation.coords.longitude));
            }

            // Fallback: If userLocation is not locked yet, default to campus center so route is ALWAYS visible
            if ((sourceLat === null || isNaN(sourceLat)) && targetBuildingId) {
                sourceLng = WMSU_CENTER[0];
                sourceLat = WMSU_CENTER[1];
            }

            if (targetBuildingId && sourceLat !== null && sourceLng !== null && !isNaN(sourceLat) && !isNaN(sourceLng)) {
                const targetBuilding = buildings.find(b => b.id == targetBuildingId);
                if (targetBuilding) {
                    const targetLat = parseFloat(targetBuilding.latitude);
                    const targetLng = parseFloat(targetBuilding.longitude);

                    let slicedCoords = null;
                    if (activeFullRouteCoords && activeTargetId == targetBuildingId && !sourceBuildingId) {
                        slicedCoords = sliceRouteFromUser(activeFullRouteCoords, [sourceLng, sourceLat]);
                    }

                    if (slicedCoords && slicedCoords.length >= 2) {
                        checkTurnInstruction(slicedCoords);
                        if (map.getSource('route')) {
                            map.getSource('route').setData({
                                type: 'FeatureCollection',
                                features: [{
                                    type: 'Feature',
                                    properties: {},
                                    geometry: {
                                        type: 'LineString',
                                        coordinates: slicedCoords
                                    }
                                }]
                            });
                        }
                    } else if (activeFullRouteCoords && activeFullRouteCoords.length >= 2 && activeTargetId == targetBuildingId) {
                        // Render full pre-calculated pedestrian walkway network
                        checkTurnInstruction(activeFullRouteCoords);
                        if (map.getSource('route')) {
                            map.getSource('route').setData({
                                type: 'FeatureCollection',
                                features: [{
                                    type: 'Feature',
                                    properties: {},
                                    geometry: {
                                        type: 'LineString',
                                        coordinates: activeFullRouteCoords
                                    }
                                }]
                            });
                        }
                    } else {
                        // Fetch walking route from ARQuest Campus Navigation API
                        const routeUrl = ARQUEST_API_BASE + '/api/navigation/route/?from_lat=' + sourceLat + '&from_lng=' + sourceLng + '&to_building_id=' + targetBuildingId;
                        const routeHeaders = { 'Content-Type': 'application/json' };
                        if (ARQUEST_AUTH_TOKEN && ARQUEST_AUTH_TOKEN !== '__ARQUEST_AUTH_TOKEN__') {
                            routeHeaders['Authorization'] = 'Bearer ' + ARQUEST_AUTH_TOKEN;
                        }
                        fetch(routeUrl, {
                            headers: routeHeaders
                        })
                            .then(res => res.json())
                            .then(routeData => {
                                let geojson = { type: 'FeatureCollection', features: [] };
                                if (routeData && routeData.success && routeData.data && routeData.data.features && routeData.data.features.length > 0) {
                                    activeFullRouteCoords = routeData.data.features[0].geometry.coordinates;
                                    activeTargetId = targetBuildingId;

                                    const initialSlice = !sourceBuildingId ? sliceRouteFromUser(activeFullRouteCoords, [sourceLng, sourceLat]) : null;
                                    const coordsToRender = (initialSlice && initialSlice.length >= 2) ? initialSlice : activeFullRouteCoords;

                                    checkTurnInstruction(coordsToRender);

                                    geojson.features.push({
                                        type: 'Feature',
                                        properties: {},
                                        geometry: {
                                            type: 'LineString',
                                            coordinates: coordsToRender
                                        }
                                    });

                                    if (shouldRefitRoute) {
                                        shouldRefitRoute = false;
                                        const routeBounds = new mapboxgl.LngLatBounds();
                                        activeFullRouteCoords.forEach(c => routeBounds.extend(c));
                                        map.fitBounds(routeBounds, {
                                            padding: { top: 140, bottom: 140, left: 40, right: 40 },
                                            maxZoom: 17,
                                            duration: 600
                                        });
                                    }
                                } else {
                                    // Fallback: straight line if no route graph exists yet
                                    activeFullRouteCoords = null;
                                    geojson.features.push({
                                        type: 'Feature',
                                        properties: {},
                                        geometry: {
                                            type: 'LineString',
                                            coordinates: [[sourceLng, sourceLat], [targetLng, targetLat]]
                                        }
                                    });

                                    if (shouldRefitRoute) {
                                        shouldRefitRoute = false;
                                        const routeBounds = new mapboxgl.LngLatBounds([sourceLng, sourceLat], [sourceLng, sourceLat]);
                                        routeBounds.extend([targetLng, targetLat]);
                                        map.fitBounds(routeBounds, {
                                            padding: { top: 140, bottom: 140, left: 40, right: 40 },
                                            maxZoom: 17,
                                            duration: 600
                                        });
                                    }
                                }
                                if (map.getSource('route')) {
                                    map.getSource('route').setData(geojson);
                                }
                            })
                            .catch(err => {
                                console.error('ARQuest route fetch error:', err);
                                if (map.getSource('route')) {
                                    map.getSource('route').setData({
                                        type: 'FeatureCollection',
                                        features: [{
                                            type: 'Feature',
                                            properties: {},
                                            geometry: {
                                                type: 'LineString',
                                                coordinates: [[sourceLng, sourceLat], [targetLng, targetLat]]
                                            }
                                        }]
                                    });
                                }
                            });
                    }

                    // If route was already available and slicedCoords or activeFullRouteCoords was used, fit once
                    if (shouldRefitRoute && (slicedCoords || activeFullRouteCoords)) {
                        shouldRefitRoute = false;
                        const coords = (slicedCoords && slicedCoords.length >= 2) ? slicedCoords : activeFullRouteCoords;
                        if (coords && coords.length >= 2) {
                            const routeBounds = new mapboxgl.LngLatBounds();
                            coords.forEach(c => routeBounds.extend(c));
                            map.fitBounds(routeBounds, {
                                padding: { top: 140, bottom: 140, left: 40, right: 40 },
                                maxZoom: 17,
                                duration: 600
                            });
                        }
                    }
                }
            } else {
                if (map.getSource('route')) {
                    map.getSource('route').setData({ type: 'FeatureCollection', features: [] });
                }
                if (!hasInitialCentered && boundsCoords.length > 0) {
                    hasInitialCentered = true;
                    const bounds = new mapboxgl.LngLatBounds(boundsCoords[0], boundsCoords[0]);
                    for (const coord of boundsCoords) bounds.extend(coord);
                    map.fitBounds(bounds, { padding: 60, maxZoom: 17.5 });
                }
            }
        }

        window.updateMap = function (data) {
            window.lastMapData = data;
            
            if (data && data.mapboxToken && mapboxgl && mapboxgl.accessToken !== data.mapboxToken) {
                mapboxgl.accessToken = data.mapboxToken;
            }
            if (data && data.apiBase) {
                const prevBase = ARQUEST_API_BASE;
                ARQUEST_API_BASE = data.apiBase;
                if (prevBase !== data.apiBase && mapInitialized) {
                    fetchAndApplyPerimeter();
                }
            }
            if (data && data.authToken) {
                ARQUEST_AUTH_TOKEN = data.authToken;
            }
            if (data && data.perimeter && mapInitialized) {
                applyPerimeterToMap(data.perimeter);
            }

            if (!map) {
                initializeMap((data && data.mapboxToken) || DEFAULT_MAPBOX_TOKEN);
            } else if (mapInitialized) {
                processUpdateMap(data || {});
            }
        };

        const handleRNMessage = (event) => {
            try {
                let data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
                const payloadData = (data && data.payload) ? data.payload : data;

                if (!data) return;

                if (data.type === "init" || data.type === "update") {
                    window.updateMap(payloadData);
                } else if (data.type === "draw_route") {
                    if (payloadData && payloadData.apiBase) {
                        ARQUEST_API_BASE = payloadData.apiBase;
                    }
                    if (payloadData && payloadData.authToken) {
                        ARQUEST_AUTH_TOKEN = payloadData.authToken;
                    }
                    if (targetBuildingId != payloadData.buildingId || sourceBuildingId != payloadData.sourceBuildingId) {
                        activeFullRouteCoords = null;
                        activeTargetId = null;
                    }
                    targetBuildingId = payloadData.buildingId;
                    sourceBuildingId = payloadData.sourceBuildingId || null;

                    if (payloadData && Array.isArray(payloadData.coordinates) && payloadData.coordinates.length >= 2) {
                        activeFullRouteCoords = payloadData.coordinates;
                        activeTargetId = payloadData.buildingId;
                    }

                    shouldRefitRoute = true;
                    if (window.lastMapData) processUpdateMap(window.lastMapData);
                } else if (data.type === "clear_route") {
                    targetBuildingId = null;
                    sourceBuildingId = null;
                    activeFullRouteCoords = null;
                    activeTargetId = null;
                    shouldRefitRoute = false;
                    lastTurnKey = "";
                    clearMapTurnMarker();
                    sendBridgeEvent("turn_clear", {});
                    if (mapInitialized && map && map.getSource('route')) {
                        map.getSource('route').setData({ type: 'FeatureCollection', features: [] });
                    }
                } else if (data.type === "set_style") {
                    if (mapInitialized && map && payloadData && payloadData.style) {
                        // Mapbox style versions: streets-v12, satellite-v9
                        const styleVersion = payloadData.style === 'satellite' ? 'v9' : 'v12';
                        const styleUrl = 'mapbox://styles/mapbox/' + payloadData.style + '-' + styleVersion;

                        // Helper to re-add perimeter layers after style change
                        function reapplyPerimeterLayers() {
                            // Gray out / mask all areas outside WMSU campus boundaries
                            if (!map.getSource('wmsu-mask')) {
                                map.addSource('wmsu-mask', {
                                    type: 'geojson',
                                    data: {
                                        type: 'FeatureCollection',
                                        features: [{
                                            type: 'Feature',
                                            properties: {},
                                            geometry: {
                                                type: 'Polygon',
                                                coordinates: [
                                                    // Outer globe ring
                                                    [
                                                        [-180, -90],
                                                        [180, -90],
                                                        [180, 90],
                                                        [-180, 90],
                                                        [-180, -90]
                                                    ],
                                                    // Inner WMSU campus hole
                                                    WMSU_CAMPUS_PERIMETER
                                                ]
                                            }
                                        }]
                                    }
                                });
                            }

                            if (!map.getLayer('wmsu-mask-fill')) {
                                map.addLayer({
                                    id: 'wmsu-mask-fill',
                                    type: 'fill',
                                    source: 'wmsu-mask',
                                    paint: {
                                        'fill-color': '#111827',
                                        'fill-opacity': 0.60
                                    }
                                });
                            }

                            // Institutional red boundary line around WMSU perimeter
                            if (!map.getSource('wmsu-boundary')) {
                                map.addSource('wmsu-boundary', {
                                    type: 'geojson',
                                    data: {
                                        type: 'FeatureCollection',
                                        features: [{
                                            type: 'Feature',
                                            properties: {},
                                            geometry: {
                                                type: 'LineString',
                                                coordinates: WMSU_CAMPUS_PERIMETER
                                            }
                                        }]
                                    }
                                });
                            }

                            if (!map.getLayer('wmsu-boundary-line')) {
                                map.addLayer({
                                    id: 'wmsu-boundary-line',
                                    type: 'line',
                                    source: 'wmsu-boundary',
                                    paint: {
                                        'line-color': '#B21830',
                                        'line-width': 2.5,
                                        'line-dasharray': [3, 2]
                                    }
                                });
                            }

                            // 3D building extrusions (also lost on style change)
                            try {
                                const layers = map.getStyle().layers;
                                const labelLayerId = layers && layers.find(
                                    (layer) => layer.type === 'symbol' && layer.layout && layer.layout['text-field']
                                )?.id;

                                if (map.getSource('composite')) {
                                    map.addLayer(
                                        {
                                            'id': '3d-buildings',
                                            'source': 'composite',
                                            'source-layer': 'building',
                                            'filter': ['==', 'extrude', 'true'],
                                            'type': 'fill-extrusion',
                                            'minzoom': 15,
                                            'paint': {
                                                'fill-extrusion-color': '#d1d5db',
                                                'fill-extrusion-height': [
                                                    'interpolate',
                                                    ['linear'],
                                                    ['zoom'],
                                                    15,
                                                    0,
                                                    15.05,
                                                    ['get', 'height']
                                                ],
                                                'fill-extrusion-base': [
                                                    'interpolate',
                                                    ['linear'],
                                                    ['zoom'],
                                                    15,
                                                    0,
                                                    15.05,
                                                    ['get', 'min_height']
                                                ],
                                                'fill-extrusion-opacity': 0.65
                                            }
                                        },
                                        labelLayerId
                                    );
                                }
                            } catch (e) {
                                console.log('3D buildings layer notice:', e);
                            }
                        }

                        map.once('error', (e) => {
                            if (e.error && (e.error.message.includes('403') || e.error.message.includes('401') || e.error.message.includes('Failed to fetch') || e.error.message.includes('Style not found'))) {
                                sendBridgeLog("warn", "Style " + payloadData.style + " not accessible, falling back to streets");
                                map.setStyle('mapbox://styles/mapbox/streets-v12');
                                // Re-apply perimeter after fallback style loads
                                map.once('style.load', reapplyPerimeterLayers);
                            }
                        });

                        map.setStyle(styleUrl);
                        // Re-apply perimeter layers after new style loads
                        map.once('style.load', reapplyPerimeterLayers);
                        sendBridgeLog("info", "Map style changed to: " + payloadData.style);
                    }
                }
            } catch (e) {
                console.error("Parse error", e);
                sendBridgeLog("error", "Failed to handle RN message: " + e.message);
            }
        };

        window.addEventListener("message", handleRNMessage);
        document.addEventListener("message", handleRNMessage);

        // Immediate map start
        if (typeof mapboxgl !== 'undefined') {
            initializeMap(DEFAULT_MAPBOX_TOKEN);
        } else {
            window.addEventListener('DOMContentLoaded', () => {
                if (typeof mapboxgl !== 'undefined') {
                    initializeMap(DEFAULT_MAPBOX_TOKEN);
                }
            });
        }
    </script>
</body>
</html>
`;