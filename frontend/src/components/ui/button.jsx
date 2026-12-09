import * as React from "react";
import { cn } from "@/lib/utils";

const VARIANT_CLASSES = {
  primary:
    "bg-[#0F1E46] text-white hover:bg-[#1E3A8A] shadow-sm focus-visible:ring-[#1E3A8A]",
  emerald:
    "bg-[#059669] text-white hover:bg-[#047857] shadow-sm focus-visible:ring-[#10B981]",
  amber:
    "bg-[#D97706] text-white hover:bg-[#B45309] shadow-sm focus-visible:ring-[#D97706]",
  outline:
    "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:ring-slate-400",
  ghost:
    "bg-transparent text-slate-700 hover:bg-slate-100 focus-visible:ring-slate-300",
  danger:
    "bg-[#EF4444] text-white hover:bg-red-600 shadow-sm focus-visible:ring-red-500",
};

const SIZE_CLASSES = {
  sm: "h-8 px-3 text-xs rounded-lg",
  md: "h-10 px-4 text-sm rounded-xl",
  lg: "h-11 px-5 text-sm rounded-xl",
  icon: "h-9 w-9 rounded-xl",
};

export const Button = React.forwardRef(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.99]",
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";
