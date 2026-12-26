import React from "react";
import { RouterProvider } from "react-router-dom";

// By default, React Router 7 defers navigations as transitions. The URL would
// then lag behind the list of known servers, and ServerManagement would add a
// server that was just removed or edited again, because it is still in the URL.
export default function AppRouterProvider({ router }) {
  return <RouterProvider router={router} useTransitions={false} />;
}
