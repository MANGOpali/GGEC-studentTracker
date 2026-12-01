import * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[80px] w-full rounded-xl border border-[#E6E8F0] bg-white px-3 py-2 text-sm ring-offset-background hover:border-[#D5D8E4] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-[#4F46E5] focus-visible:ring-4 focus-visible:ring-[#4F46E5]/10 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
