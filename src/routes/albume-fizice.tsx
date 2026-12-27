import { createFileRoute, redirect } from "@tanstack/react-router";

// Physical album previews are now available only inside each client's private album link.
export const Route = createFileRoute("/albume-fizice")({
  beforeLoad: () => {
    throw redirect({ to: "/" });
  },
  component: () => null,
});
