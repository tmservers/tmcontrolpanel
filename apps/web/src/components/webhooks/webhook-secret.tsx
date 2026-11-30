import { Button } from "@/components/ui/button";
import { Copy } from "@/components/ui/copy";
import { IconAlertTriangle } from "@tabler/icons-react";

// A signing secret right after it was generated; the panel cannot show it again
export default function WebhookSecret({
  secret,
  onDone,
}: {
  secret: string;
  onDone: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="flex gap-2 text-sm text-muted-foreground">
        <IconAlertTriangle className="size-5 shrink-0 text-amber-500" />
        This is the only time the secret is shown. Store it with the receiver
        now; if it is lost, rotate it to get a new one.
      </p>
      <Copy
        text={secret}
        copyMessage="Signing secret copied"
        className="max-w-full font-mono text-xs"
        aria-label="Copy signing secret"
      />
      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <p>Receivers verify each request by checking this header:</p>
        <code className="text-xs break-all">
          X-TMCP-Signature: sha256=HMAC_SHA256(secret,
          &quot;&lt;X-TMCP-Timestamp&gt;.&lt;raw body&gt;&quot;)
        </code>
      </div>
      <Button onClick={onDone}>Done</Button>
    </div>
  );
}
