import { createBrowserRouter, type RouteObject } from "react-router";
import { AppLayout } from "@/app/app-layout";
import { PageStart } from "@/app/page-start";
import { RouteError } from "@/app/route-error";
import { StartingPage } from "@/features/auth/startup-page";

/** Every page is a chunk of its own, so the first visit only loads what it shows. */
export const routes: RouteObject[] = [
  {
    Component: PageStart,
    HydrateFallback: StartingPage,
    children: [
      {
        Component: AppLayout,
        children: [
          {
            ErrorBoundary: RouteError,
            children: [
              { index: true, lazy: () => import("@/features/overview/overview-page") },
              { path: "wallets", lazy: () => import("@/features/wallets/wallets-page") },
              { path: "playground", lazy: () => import("@/features/playground/playground-page") },
              { path: "ledger", lazy: () => import("@/features/ledger/ledger-page") },
              { path: "system", lazy: () => import("@/features/system/system-page") },
              { path: "*", lazy: () => import("@/app/not-found-page") },
            ],
          },
        ],
      },
      {
        ErrorBoundary: RouteError,
        children: [
          { path: "sign-in", lazy: () => import("@/features/auth/sign-in-page") },
          { path: "register", lazy: () => import("@/features/auth/register-page") },
        ],
      },
    ],
  },
];

export function createRouter() {
  return createBrowserRouter(routes);
}
