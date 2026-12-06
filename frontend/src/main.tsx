import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import App from "./App";
import AuctionDetails from "./pages/AuctionDetails";

import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/auctions/:id" element={<AuctionDetails />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
