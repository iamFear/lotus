"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { AuthField } from "@/components/AuthField";

type Props = Omit<ComponentProps<typeof AuthField>, "type" | "trailing">;

/** Campo de contraseña con botón mostrar/ocultar (≥ 44 px, aria-pressed). */
export function PasswordField(props: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <AuthField
      {...props}
      type={visible ? "text" : "password"}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          className="grid size-11 place-items-center rounded-lg text-slate-700 hover:bg-[#F5F3FF] hover:text-[#5B21B6] focus-visible:outline-2 focus-visible:outline-[#7C3AED]"
        >
          {visible ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
        </button>
      }
    />
  );
}
