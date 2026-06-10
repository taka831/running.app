import { useState, useEffect, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/* ✅ Leafletピン表示修正 */
delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl:
    "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

/* 地図を現在地に移動 */
function ChangeMapView({ location }) {
  const map = useMap();

  useEffect(() => {
    if (!location) return;

    map.flyTo([location.lat, location.lng], 15);
  }, [location?.lat, location?.lng, map]);

  return null;
}

/* ✅ なぞるモードON/OFFに応じて地図操作を完全制御 */
function MapModeController({ drawMode }) {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();

    if (drawMode) {
      // ✅ ONにした瞬間から地図を固定
      map.dragging.disable();
      map.touchZoom.disable();
      map.doubleClickZoom.disable();
      map.scrollWheelZoom.disable();
      map.boxZoom.disable();
      map.keyboard.disable();

      if (map.tap) {
        map.tap.disable();
      }

      // ✅ スマホのブラウザ側ジェスチャーも止める
      container.style.touchAction = "none";
      container.style.cursor = "crosshair";
    } else {
      // ✅ OFFに戻したら地図操作復活
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
      map.scrollWheelZoom.enable();
      map.boxZoom.enable();
      map.keyboard.enable();

      if (map.tap) {
        map.tap.enable();
      }

      container.style.touchAction = "auto";
      container.style.cursor = "";
    }

    return () => {
      // ✅ アンマウント時は念のため復活
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
      map.scrollWheelZoom.enable();
      map.boxZoom.enable();
      map.keyboard.enable();

      if (map.tap) {
        map.tap.enable();
      }

      container.style.touchAction = "auto";
      container.style.cursor = "";
    };
  }, [drawMode, map]);

  return null;
}

/* 距離計算 */
function getDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;

  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* 1本の線の距離 */
function calcRouteDistance(route) {
  let total = 0;

  for (let i = 1; i < route.length; i++) {
    total += getDistance(
      route[i - 1].lat,
      route[i - 1].lng,
      route[i].lat,
      route[i].lng
    );
  }

  return total;
}

/* 全ストローク合計距離 */
function calcTotalDistance(strokes) {
  return strokes.reduce((sum, stroke) => {
    return sum + calcRouteDistance(stroke);
  }, 0);
}

/* ✏️ なぞる描画処理 */
function DrawHandler({
  setStrokes,
  undoSignal,
  clearSignal,
  drawMode,
}) {
  const map = useMap();

  const isDrawingRef = useRef(false);
  const currentLineRef = useRef(null);
  const currentLatLngsRef = useRef([]);
  const lineLayersRef = useRef([]);

  useEffect(() => {
    const container = map.getContainer();

    const stopEvent = (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.stopImmediatePropagation) {
        event.stopImmediatePropagation();
      }
    };

    const getLatLngFromPointerEvent = (event) => {
      const rect = container.getBoundingClientRect();

      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;

      return map.containerPointToLatLng([x, y]);
    };

    const startDrawing = (event) => {
      // ✅ OFFなら完全に描画しない
      if (!drawMode) return;

      // ✅ 左クリック/通常タッチ以外は無視
      if (event.button !== undefined && event.button !== 0) {
        return;
      }

      stopEvent(event);

      isDrawingRef.current = true;

      container.setPointerCapture?.(event.pointerId);

      const latlng = getLatLngFromPointerEvent(event);
      currentLatLngsRef.current = [latlng];

      const line = L.polyline(currentLatLngsRef.current, {
        color: "blue",
        weight: 5,
        opacity: 0.9,
        lineCap: "round",
        lineJoin: "round",
        interactive: false,
      }).addTo(map);

      currentLineRef.current = line;
    };

    const moveDrawing = (event) => {
      if (!drawMode || !isDrawingRef.current) return;

      stopEvent(event);

      const latlng = getLatLngFromPointerEvent(event);
      const points = currentLatLngsRef.current;

      const last = points[points.length - 1];

      if (last) {
        const lastPoint = map.latLngToContainerPoint(last);
        const newPoint = map.latLngToContainerPoint(latlng);
        const pixelDistance = lastPoint.distanceTo(newPoint);

        // ✅ 小さい揺れは拾わない
        if (pixelDistance < 2) {
          return;
        }
      }

      points.push(latlng);
      currentLineRef.current?.setLatLngs(points);
    };

    const finishDrawing = (event) => {
      if (!drawMode || !isDrawingRef.current) return;

      stopEvent(event);

      isDrawingRef.current = false;

      container.releasePointerCapture?.(event.pointerId);

      const points = currentLatLngsRef.current;
      const line = currentLineRef.current;

      if (!line || points.length < 2) {
        if (line) {
          map.removeLayer(line);
        }

        currentLineRef.current = null;
        currentLatLngsRef.current = [];
        return;
      }

      lineLayersRef.current.push(line);

      setStrokes((prev) => [
        ...prev,
        points.map((p) => ({
          lat: p.lat,
          lng: p.lng,
        })),
      ]);

      currentLineRef.current = null;
      currentLatLngsRef.current = [];
    };

    const cancelDrawing = (event) => {
      if (!isDrawingRef.current) return;

      finishDrawing(event);
    };

    container.addEventListener("pointerdown", startDrawing, {
      passive: false,
    });

    container.addEventListener("pointermove", moveDrawing, {
      passive: false,
    });

    container.addEventListener("pointerup", finishDrawing, {
      passive: false,
    });

    container.addEventListener("pointercancel", cancelDrawing, {
      passive: false,
    });

    container.addEventListener("pointerleave", cancelDrawing, {
      passive: false,
    });

    return () => {
      container.removeEventListener("pointerdown", startDrawing);
      container.removeEventListener("pointermove", moveDrawing);
      container.removeEventListener("pointerup", finishDrawing);
      container.removeEventListener("pointercancel", cancelDrawing);
      container.removeEventListener("pointerleave", cancelDrawing);

      if (currentLineRef.current) {
        map.removeLayer(currentLineRef.current);
      }

      currentLineRef.current = null;
      currentLatLngsRef.current = [];
    };
  }, [map, setStrokes, drawMode]);

  /* 直前の線を消す */
  useEffect(() => {
    if (undoSignal === 0) return;

    const lastLayer = lineLayersRef.current.pop();

    if (lastLayer) {
      map.removeLayer(lastLayer);
    }

    setStrokes((prev) => prev.slice(0, -1));
  }, [undoSignal, map, setStrokes]);

  /* 全部消す */
  useEffect(() => {
    if (clearSignal === 0) return;

    if (currentLineRef.current) {
      map.removeLayer(currentLineRef.current);
      currentLineRef.current = null;
    }

    lineLayersRef.current.forEach((layer) => {
      map.removeLayer(layer);
    });

    lineLayersRef.current = [];
    currentLatLngsRef.current = [];

    setStrokes([]);
  }, [clearSignal, map, setStrokes]);

  return null;
}

/* メインUI */
export default function DrawRoute() {
  const [strokes, setStrokes] = useState([]);
  const [location, setLocation] = useState(null);
  const [undoSignal, setUndoSignal] = useState(0);
  const [clearSignal, setClearSignal] = useState(0);
  const [drawMode, setDrawMode] = useState(false);

  const distance = calcTotalDistance(strokes);

  const buttonStyle = {
    background: "#ffffff",
    color: "#111",
    border: "1px solid #999",
    borderRadius: 8,
    padding: "10px 14px",
    fontWeight: "bold",
    cursor: "pointer",
  };

  const getLocation = () => {
    if (!navigator.geolocation) {
      alert("このブラウザは現在地取得に対応していません");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        alert("現在地を取得できませんでした。位置情報の許可を確認してください。");
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const toggleDrawMode = () => {
    setDrawMode((prev) => !prev);
  };

  return (
    <div style={{ padding: 16 }}>
      <h1 style={{ textAlign: "center" }}>
        なぞって距離計測
      </h1>

      <div
        style={{
          display: "flex",
          justifyContent: "center",
          gap: 10,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <button onClick={getLocation} style={buttonStyle}>
          現在地取得
        </button>

        <button
          onClick={() => setUndoSignal((v) => v + 1)}
          style={buttonStyle}
        >
          元に戻す
        </button>

        <button
          onClick={() => setClearSignal((v) => v + 1)}
          style={buttonStyle}
        >
          クリア
        </button>
      </div>

      <div
        style={{
          textAlign: "center",
          marginBottom: 10,
          padding: 10,
          background: "#f0f8ff",
          border: "1px solid #8ecae6",
          borderRadius: 8,
          fontSize: 18,
          fontWeight: "bold",
          color: "#0077b6",
        }}
      >
        距離：{distance.toFixed(2)} km
      </div>

      <MapContainer
        center={location ? [location.lat, location.lng] : [35.68, 139.76]}
        zoom={14}
        dragging={!drawMode}
        touchZoom={!drawMode}
        doubleClickZoom={!drawMode}
        scrollWheelZoom={!drawMode}
        boxZoom={!drawMode}
        keyboard={!drawMode}
        style={{
          height: "70vh",
          width: "100%",
          borderRadius: 10,
          overflow: "hidden",
        }}
      >
        <TileLayer
          attribution="© OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {location && <ChangeMapView location={location} />}

        {location && (
          <Marker position={[location.lat, location.lng]} />
        )}

        <MapModeController drawMode={drawMode} />

        <DrawHandler
          setStrokes={setStrokes}
          undoSignal={undoSignal}
          clearSignal={clearSignal}
          drawMode={drawMode}
        />
      </MapContainer>

      <div style={{ textAlign: "center", marginTop: 12 }}>
        <button
          onClick={toggleDrawMode}
          style={{
            ...buttonStyle,
            minWidth: 220,
            background: drawMode ? "#ffe1e1" : "#ffffff",
            border: drawMode ? "2px solid #e63946" : "1px solid #999",
          }}
        >
          {drawMode ? "なぞるモード ON" : "なぞるモード OFF"}
        </button>

        <div
          style={{
            marginTop: 8,
            fontSize: 14,
            color: drawMode ? "#e63946" : "#555",
            fontWeight: "bold",
          }}
        >
          {drawMode
            ? "地図固定中：画面をなぞると距離を測定します"
            : "通常モード：地図の移動・拡大縮小ができます"}
        </div>
      </div>
    </div>
  );
}