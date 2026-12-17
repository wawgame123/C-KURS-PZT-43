import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/classrooms")({
  component: EmptyRoute,
  ssr: false,
});

function EmptyRoute() {
  return null;
}
