import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("The page has no #root element");
}

createRoot(container).render(
  <StrictMode>
    <h1 className="p-10 text-title font-semibold">LedgerX</h1>
  </StrictMode>,
);
