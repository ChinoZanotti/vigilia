import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { createBrowserRouter, Outlet, ScrollRestoration, useLocation } from "react-router";
import { RouterProvider } from "react-router/dom";
import { retryDelay, shouldRetry } from "../api/client.ts";
import { AccessScreen } from "../screens/AccessScreen.tsx";
import { NotFoundScreen } from "../screens/NotFoundScreen.tsx";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";
import { PlanetsScreen } from "../screens/PlanetsScreen.tsx";
import { SystemsScreen } from "../screens/SystemsScreen.tsx";
import { Shell } from "./Shell.tsx";

const queries = new QueryClient({ defaultOptions: { queries: { retry: shouldRetry, retryDelay } } });

/** Al navegar, el foco va al título de la pantalla o, desde Sistemas, al encabezado del grupo. */
function Root() {
  const { key, hash } = useLocation();
  const previous = useRef(key);
  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    const group = hash ? document.getElementById(hash.slice(1)) : null;
    (group?.querySelector("h2") ?? document.querySelector("h1"))?.focus({ preventScroll: true });
  }, [key, hash]);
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
    children: [
      { path: "/acceso", Component: AccessScreen },
      {
        Component: Shell,
        children: [
          { path: "/", Component: PlanetsScreen },
          { path: "/sistemas", Component: SystemsScreen },
          { path: "/ajustes", Component: SettingsScreen },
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
