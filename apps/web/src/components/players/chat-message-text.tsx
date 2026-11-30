import { Badge } from "@/components/ui/badge";
import type { ChatMessage } from "@/services/database/chat-messages";

// Message text, marked when it was a whisper so it isn't read as public chat
export function ChatMessageText({
  entry,
}: {
  entry: Pick<ChatMessage, "message" | "recipient">;
}) {
  return (
    <p className="whitespace-pre-wrap wrap-anywhere">
      {entry.recipient && (
        <Badge variant="outline" className="mr-2 align-middle">
          Whisper to {entry.recipient}
        </Badge>
      )}
      {entry.message}
    </p>
  );
}
