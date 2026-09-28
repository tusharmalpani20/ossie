import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Blocks, BookOpen, PlaySquare } from "lucide-react";
import { Button } from "@ossie/ui/components/button";

type Health = "checking" | "online" | "offline";

export function App() {
  const [health, setHealth] = useState<Health>("checking");
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    fetch("/api/health")
      .then((response) => setHealth(response.ok ? "online" : "offline"))
      .catch(() => setHealth("offline"));
  }, []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <img className="brand-mark" src="/brand/ossie-app-icon-64.png" alt="" />
        <span className="brand-name">Ossie</span>
        <span className="header-spacer" />
        <span className="status-pill" data-status={health}>
          <span className="status-dot" />
          {health === "checking" ? "Checking server" : health === "online" ? "Server online" : "Server offline"}
        </span>
      </header>

      <main className="welcome-layout">
        <div className="eyebrow"><Blocks size={16} aria-hidden="true" /> A clearer way to show how work gets done</div>
        <motion.h1
          initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.32, ease: "easeOut" }}
        >Capture once.<br /><span>Show it beautifully.</span></motion.h1>
        <p className="lead">Ossie turns real workflows into documents people can follow and guided demos they can explore.</p>
        <div className="welcome-actions">
          <Button type="button" disabled>Get started <ArrowRight size={18} aria-hidden="true" /></Button>
          <span>Account setup is the first product workflow to build.</span>
        </div>

        <section className="feature-grid" aria-label="What Ossie will create">
          <article className="feature-card">
            <span className="feature-icon"><BookOpen size={23} aria-hidden="true" /></span>
            <h2>Documents</h2>
            <p>Step-by-step instructions with captured images and clear annotations.</p>
          </article>
          <article className="feature-card feature-card-accent">
            <span className="feature-icon"><PlaySquare size={23} aria-hidden="true" /></span>
            <h2>Guided demos</h2>
            <p>Interactive product walkthroughs built from a real capture.</p>
          </article>
        </section>
      </main>
    </div>
  );
}
