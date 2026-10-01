import React from "react";
import { createRoot } from "react-dom/client";
import { Popup } from "./Popup";
import "@ossie/ui/styles.css";
import "./popup.css";

if (location.pathname.endsWith("/sidepanel.html"))
  document.documentElement.classList.add("extension-sidepanel");

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Popup />
  </React.StrictMode>,
);
