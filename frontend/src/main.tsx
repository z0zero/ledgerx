import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router/dom";
import { Providers } from "@/app/providers";
import { createRouter } from "@/app/router";
import "@/styles/index.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("The page has no #root element");
}

const router = createRouter();

createRoot(container).render(
  <StrictMode>
    <Providers openStartPage={() => router.navigate("/", { replace: true })}>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
