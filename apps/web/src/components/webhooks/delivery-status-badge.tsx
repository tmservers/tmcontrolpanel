import { Badge } from "@/components/ui/badge";
import type { ComponentProps } from "react";

const VARIANTS: Record<string, ComponentProps<typeof Badge>["variant"]> = {
  success: "default",
  pending: "secondary",
  sending: "outline",
  failed: "destructive",
};

export default function DeliveryStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={VARIANTS[status] ?? "outline"} className="capitalize">
      {status}
    </Badge>
  );
}
