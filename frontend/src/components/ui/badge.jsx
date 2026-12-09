import { cn } from "@/lib/utils";

const VARIANT_CLASSES = {
  default: "border-indigo-200 bg-indigo-50 text-[#1E3A8A]",
  navy: "border-[#0F1E46] bg-[#0F1E46] text-white",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-300 bg-amber-50 text-amber-800",
  danger: "border-red-200 bg-red-50 text-red-700",
  outline: "border-slate-300 bg-white text-slate-700",
  muted: "border-slate-200 bg-slate-100 text-slate-600",
};

export function Badge({ className, variant = "default", ...props }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.default,
        className
      )}
      {...props}
    />
  );
}
