import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { createBrowserRouter, Outlet, ScrollRestoration, useLocation } from "react-router";
import { RouterProvider } from "react-router/dom";
import { retryDelay, shouldRetry } from "../api/client.ts";
import { CrashScreen } from "../screens/CrashScreen.tsx";
import { AbilitiesScreen } from "../screens/AbilitiesScreen.tsx";
import { AccessScreen } from "../screens/AccessScreen.tsx";
import { CrewScreen } from "../screens/CrewScreen.tsx";
import { NotFoundScreen } from "../screens/NotFoundScreen.tsx";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";
import { PlaceScreen } from "../screens/PlaceScreen.tsx";
import { PlanetsScreen } from "../screens/PlanetsScreen.tsx";
import { PrivacyScreen } from "../screens/PrivacyScreen.tsx";
import { RecruitsScreen } from "../screens/RecruitsScreen.tsx";
import { SystemsScreen } from "../screens/SystemsScreen.tsx";
import { PUBLIC_PATH, Shell } from "./Shell.tsx";

const queries = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry, retryDelay } } });

/** Al navegar, el foco va al título; desde Sistemas, al encabezado del grupo; al volver de un lugar, a su fila. */
function Root() {
  const { key, hash, pathname } = useLocation();
  const previous = useRef({ key, pathname });
  useEffect(() => {
    const from = previous.current;
    if (from.key === key) return;
    previous.current = { key, pathname };
    const place = /^\/lugares\/(.+)$/.exec(from.pathname)?.[1];
    const row = place && pathname === "/" ? document.getElementById(`lugar-${place}`) : null;
    const group = hash ? document.getElementById(hash.slice(1)) : null;
    (group?.querySelector("h2") ?? row ?? document.querySelector("h1"))?.focus({ preventScroll: true });
  }, [key, hash, pathname]);
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  );
}

const router = createBrowserRouter([
  {
    Component: Root,
    ErrorBoundary: CrashScreen,
    children: [
      { path: "/acceso", Component: AccessScreen },
      {
        Component: Shell,
        children: [
          { path: "/", Component: PlanetsScreen },
          { path: "/lugares/:placeId", Component: PlaceScreen },
          { path: "/sistemas", Component: SystemsScreen },
          { path: "/tripulacion", Component: CrewScreen },
          { path: "/tripulacion/reclutas", Component: RecruitsScreen },
          { path: "/tripulacion/habilidades", Component: AbilitiesScreen },
          { path: "/ajustes", Component: SettingsScreen },
          { path: PUBLIC_PATH, Component: PrivacyScreen },
        ],
      },
      { path: "*", Component: NotFoundScreen },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queries}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
