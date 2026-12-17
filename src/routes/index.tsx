import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: EmptyRoute,
  ssr: false,
});

function EmptyRoute() {
  return null;
}
