/** Estilos de botón compartidos por <Button> (cliente) y <ButtonLink> (servidor o cliente). */
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-chalk text-black hover:bg-white disabled:bg-chalk/50",
  secondary: "bg-raised text-chalk border border-line-strong hover:bg-hover hover:border-faint",
  ghost: "text-muted hover:text-chalk hover:bg-hover",
  danger: "bg-loss-soft text-loss border border-loss/30 hover:border-loss/60",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-7 px-2.5 text-sm gap-1.5",
  md: "h-9 px-3.5 text-base gap-2",
};

export function buttonClasses(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string) {
  return cn(
    "inline-flex items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-60",
    variants[variant],
    sizes[size],
    className,
  );
}
