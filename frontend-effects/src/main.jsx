import React from "react";
import { createRoot } from "react-dom/client";
import { GlobalCosmos } from "./StellarScene";
import "./stellar-scene.css";

const globalMount = document.getElementById("cosmicBackdropRoot");

function supportsWebGl() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

if (globalMount && supportsWebGl()) {
  createRoot(globalMount).render(<GlobalCosmos />);
} else if (globalMount) {
  globalMount.dataset.fallback = "true";
}
