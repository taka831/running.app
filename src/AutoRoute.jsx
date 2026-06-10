import { useState, useEffect } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

/* 🗺 地図移動 */
function ChangeMapView({ center }) {
  const map = useMap();

  useEffect(() => {
    map.flyTo(center, 14);
  }, [center, map]);

  return null;
}

/* 🖱 クリックでスタート変更 */
function ClickHandler({
  selectingStart,
  setLocation,
  setSelectingStart,
}) {
  useMapEvents({
    click(e) {
      if (!selectingStart) return;

      const { lat, lng } = e.latlng;

      setLocation({ lat, lng });
      setSelectingStart(false);
    },
  });

  return null;
}

/* 🚗 ルート取得 */
async function getRoute(points) {
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");

  const url =
    `https://router.project-osrm.org/route/v1/foot/` +
    `${coords}?overview=simplified&geometries=geojson`;

  const res = await fetch(url);
  if (!res.ok) return [];

  const data = await res.json();

  if (!data.routes || data.routes.length === 0) return [];

  return data.routes[0].geometry.coordinates.map((c) => ({
    lat: c[1],
    lng: c[0],
  }));
}

/* 📏 距離計算 */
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

/* 🎯 並列処理でルート生成 */
async function generateCandidates(location, km) {
  let base = km / 111 / 2;

  const LOOP_COUNT = 3;
  const NUM = 30;
  const BATCH_SIZE = 5;

  let allRoutes = [];

  for (let loop = 0; loop < LOOP_COUNT; loop++) {
    const results = [];

    for (let i = 0; i < NUM; i += BATCH_SIZE) {
      const promises = [];

      for (let j = i; j < i + BATCH_SIZE && j < NUM; j++) {
        const angle1 = Math.random() * Math.PI * 2;
        const angle2 = angle1 + Math.PI / 2;
        const angle3 = angle1 + Math.PI;

        const randomFactor = 0.92 + Math.random() * 0.16;

        const p1 = {
          lat:
            location.lat +
            base * randomFactor * Math.cos(angle1),
          lng:
            location.lng +
            base * randomFactor * Math.sin(angle1),
        };

        const p2 = {
          lat:
            location.lat +
            base * randomFactor * Math.cos(angle2),
          lng:
            location.lng +
            base * randomFactor * Math.sin(angle2),
        };

        const p3 = {
          lat:
            location.lat +
            base * randomFactor * Math.cos(angle3),
          lng:
            location.lng +
            base * randomFactor * Math.sin(angle3),
        };

        promises.push(
          getRoute([location, p1, p2, p3, location])
        );
      }

      const routes = await Promise.all(promises);

      routes.forEach((route) => {
        if (route.length > 0) {
          results.push(route);
          allRoutes.push(route);
        }
      });
    }

    if (results.length === 0) continue;

    const best = results.reduce((a, b) => {
      const da = calcRouteDistance(a);
      const db = calcRouteDistance(b);

      return Math.abs(da - km) < Math.abs(db - km) ? a : b;
    });

    const dist = calcRouteDistance(best);
    base *= km / dist;
  }

  return allRoutes;
}

/* 🧠 メインUI */
export default function AutoRoute() {
  const [location, setLocation] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [recommended, setRecommended] = useState(null);
  const [inputKm, setInputKm] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectingStart, setSelectingStart] =
    useState(false);

  const getLocation = () => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => alert("現在地取得失敗")
    );
  };

  const createRoutes = async () => {
    const km = parseFloat(inputKm);

    if (!location) {
      alert("スタート地点を設定してください");
      return;
    }

    if (isNaN(km) || km <= 0) {
      alert("距離を入力してください");
      return;
    }

    setIsLoading(true);

    try {
      const routes = await generateCandidates(
        location,
        km
      );

      const sorted = routes
        .map((r) => ({
          route: r,
          dist: calcRouteDistance(r),
        }))
        .sort(
          (a, b) =>
            Math.abs(a.dist - km) -
            Math.abs(b.dist - km)
        );

      const top4 = sorted.slice(0, 4);

      setCandidates(top4);
      setRecommended(top4[0].route);
      setSelectedRoute(top4[0].route);
    } catch (e) {
      console.error(e);
      alert("エラー発生");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ padding: 16 }}>
      <h1>ランニングコース生成</h1>

      {/* 🔘 現在地 */}
      <button
        onClick={getLocation}
        disabled={isLoading}
        style={{
          color: "#111",
          background: "#fff",
          border: "1px solid #999",
          padding: "8px 12px",
          borderRadius: 6,
        }}
      >
        現在地取得
      </button>

      {/* 🔘 手動指定 */}
      <button
        onClick={() => setSelectingStart(true)}
        disabled={isLoading}
        style={{
          marginLeft: 8,
          color: "#111",
          background: selectingStart ? "#ffd6d6" : "#fff",
          border: "1px solid #999",
          padding: "8px 12px",
          borderRadius: 6,
        }}
      >
        スタート位置を選択
      </button>

      {selectingStart && (
        <div style={{ color: "red", marginTop: 8 }}>
          地図をクリックしてください
        </div>
      )}

      {/* 距離入力 */}
      {location && (
        <div style={{ marginTop: 10 }}>
          <input
            type="number"
            value={inputKm}
            onChange={(e) =>
              setInputKm(e.target.value)
            }
            placeholder="距離（km）"
            style={{
              color: "#111",
              background: "#fff",
              border: "1px solid #999",
              padding: "8px 10px",
              marginRight: 8,
              borderRadius: 6,
            }}
          />

          <button
            onClick={createRoutes}
            style={{
              color: "#111",
              background: "#fff",
              border: "1px solid #999",
              padding: "8px 12px",
              borderRadius: 6,
            }}
          >
            {isLoading ? "生成中..." : "生成"}
          </button>
        </div>
      )}

      {/* 地図 */}
      <MapContainer
        center={
          location || [35.681236, 139.767125]
        }
        zoom={14}
        style={{
          height: "500px",
          marginTop: 12,
        }}
      >
        {location && (
          <ChangeMapView
            center={[location.lat, location.lng]}
          />
        )}

        <ClickHandler
          selectingStart={selectingStart}
          setLocation={setLocation}
          setSelectingStart={setSelectingStart}
        />

        <TileLayer
          attribution="© OpenStreetMap"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {location && (
          <Marker
            position={[location.lat, location.lng]}
          >
            <Popup>スタート</Popup>
          </Marker>
        )}

        {selectedRoute && (
          <Polyline
            positions={selectedRoute}
            pathOptions={{
              color: "green",
              weight: 6,
            }}
          />
        )}
      </MapContainer>

      {/* 結果 */}
      {candidates.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <h3>最適コース（上位4）</h3>

          {candidates.map((item, i) => {
            const isBest =
              item.route === recommended;

            return (
              <button
                key={i}
                onClick={() =>
                  setSelectedRoute(item.route)
                }
                style={{
                  display: "block",
                  marginBottom: 8,
                  color: "#111",
                  background: isBest
                    ? "#eaffea"
                    : "#fff",
                  border: "1px solid #999",
                  padding: "8px 12px",
                  borderRadius: 6,
                }}
              >
                コース {i + 1}（
                {item.dist.toFixed(2)} km）
                {isBest && " ⭐"}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}