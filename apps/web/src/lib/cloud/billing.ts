import type { CloudProviderKind } from "./types";

// Cost notes shown next to the plan picker; prices are AWS list prices in USD
export function billingNote(provider: CloudProviderKind): string | null {
  switch (provider) {
    case "lightsail":
      return "Lightsail bills from creation. The panel adds a static IP, which is free while attached.";
    case "ec2":
      return "EC2 bills per second while running. The Elastic IP (about $3.65/month) and the 20 GB disk (about $1.60/month) are also billed while stopped, and traffic beyond 100 GB/month costs about $0.09/GB. t3 and t3a plans throttle under sustained load; pick c6a or c7a for busy servers.";
    default:
      return null;
  }
}
