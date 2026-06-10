import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import AutoRoute from "./AutoRoute";
import DrawRoute from "./DrawRoute";

function App() {
  return (
    <BrowserRouter>
      <div style={{ padding: 10 }}>
        <Link to="/auto">🏃 自動生成</Link> |{" "}
        <Link to="/draw">✏️ なぞる</Link>
      </div>

      <Routes>
        <Route path="/" element={<AutoRoute />} />
        <Route path="/auto" element={<AutoRoute />} />
        <Route path="/draw" element={<DrawRoute />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;