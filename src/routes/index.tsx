import { createFileRoute } from "@tanstack/react-router";
import { HardDrawn } from "@/components/hard-drawn";

export const Route = createFileRoute("/")({
  component: HardDrawn,
});
