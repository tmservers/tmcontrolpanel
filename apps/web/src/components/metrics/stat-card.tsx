import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { InfoHint } from "@/components/ui/hint";

export default function StatCard({
  title,
  hint,
  value,
  children,
}: {
  title: string;
  // Explains the metric in an info tooltip
  hint?: string;
  value: React.ReactNode;
  // Secondary line or badge under the value
  children?: React.ReactNode;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription className="flex items-center gap-1">
          {title}
          {hint && <InfoHint text={hint} label={`About ${title}`} />}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {children}
      </CardContent>
    </Card>
  );
}
