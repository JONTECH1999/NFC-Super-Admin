import React from "react";
import ReactDOM from "react-dom/client";
import CorporateWave from "../themes/corporate-wave/CorporateWavePublic";
import "../themes/elegance/elegance.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <CorporateWave
      layout="elegance"
      embeddedCard
      startupSplash={new URLSearchParams(window.location.search).get("startup") === "1"}
    />
  </React.StrictMode>,
);
