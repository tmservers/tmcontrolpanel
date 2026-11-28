import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";

export default function StatCard({
  title,
  value,
  children,
}: {
  title: string;
  value: React.ReactNode;
  // Secondary line or badge under the value
  children?: React.ReactNode;
}) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="px-4">
        <CardDescription>{title}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-4">
        <div className="text-2xl font-semibold tabular-nums">{value}</div>
        {children}
      </CardContent>
    </Card>
  );
}
