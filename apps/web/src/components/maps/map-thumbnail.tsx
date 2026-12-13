import { Hint } from "@/components/ui/hint";
import { parseTmTags } from "@/lib/tmtags";
import { cn } from "@/lib/utils";
import { IconPhoto, IconUser } from "@tabler/icons-react";
import Image from "next/image";

// Map image with the name/author bar; responsive mode sizes from the nearest @container
export function MapThumbnail({
  name,
  authorNickname,
  thumbnailUrl,
  className,
  imageClassName,
  barClassName,
  responsive = true,
  fill = false,
  loading,
  priority,
}: {
  name: string;
  authorNickname: string;
  thumbnailUrl?: string | null;
  className?: string;
  imageClassName?: string;
  // Rounding for the name bar, to match the image corners
  barClassName?: string;
  // Off when no @container ancestor exists, so the fixed full-size look is used
  responsive?: boolean;
  // Stretch the image to the wrapper's height instead of a fixed one
  fill?: boolean;
  loading?: "eager" | "lazy";
  priority?: boolean;
}) {
  return (
    <div className={cn("relative", className)}>
      {thumbnailUrl ? (
        <Image
          src={thumbnailUrl}
          fill
          alt={name}
          className={cn(
            "static! object-cover",
            fill ? "h-full!" : responsive ? "h-32! @xs:h-40!" : "h-40!",
            imageClassName,
          )}
          loading={loading}
          priority={priority}
        />
      ) : (
        <div
          className={cn(
            "flex w-full items-center justify-center",
            fill ? "h-full" : responsive ? "h-32 @xs:h-40" : "h-40",
            imageClassName,
          )}
        >
          <IconPhoto
            className={cn(
              "text-gray-500",
              responsive ? "size-10 @xs:size-12" : "size-12",
            )}
          />
        </div>
      )}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-white/20 p-2 text-white backdrop-blur-sm dark:bg-black/40",
          !thumbnailUrl &&
            "bg-linear-to-t from-black/60 via-black/40 to-transparent",
          barClassName,
        )}
      >
        <h3
          className={cn(
            "min-w-0 flex-1 truncate font-semibold text-white",
            responsive ? "text-base @xs:text-lg" : "text-lg",
          )}
          title={name}
          dangerouslySetInnerHTML={{ __html: parseTmTags(name) }}
        ></h3>

        <div
          className={cn(
            "min-w-0 max-w-1/2 items-center gap-1.5",
            responsive ? "hidden @3xs:flex" : "flex",
          )}
        >
          <Hint label="Map author" wrap>
            <IconUser
              className={cn(
                "shrink-0",
                responsive ? "size-4! @xs:size-5!" : "size-5!",
              )}
            />
          </Hint>
          <span
            className="truncate text-sm"
            dangerouslySetInnerHTML={{ __html: parseTmTags(authorNickname) }}
          ></span>
        </div>
      </div>
    </div>
  );
}
