import React from "react";
import { createRoot } from "react-dom/client";
import { Camera, ArrowUpRight } from "lucide-react";
import { Button } from "@ossie/ui/components/button";
import "@ossie/ui/styles.css";
import "./popup.css";

function Popup() {
  return (
    <main className="extension-popup">
      <div className="extension-brand"><img className="extension-mark" src="/icons/ossie-48.png" alt="" /> Ossie</div>
      <span className="extension-icon"><Camera size={24} aria-hidden="true" /></span>
      <h1>Show the steps,<br />not just the result.</h1>
      <p>Capture setup is coming next. Open the portal to prepare your workspace.</p>
      <Button type="button" onClick={() => window.open("http://localhost:5173", "_blank", "noopener,noreferrer")}>Open portal <ArrowUpRight size={17} aria-hidden="true" /></Button>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><Popup /></React.StrictMode>);
